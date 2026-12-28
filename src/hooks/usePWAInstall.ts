import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export interface RefreshResult {
  ok: boolean;
  reason?: string;
}

export interface PWAStatus {
  isOnline: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  canPromptInstall: boolean;
  offlineReady: boolean;
  needRefresh: boolean;
  isRefreshingVersion: boolean;
  justRefreshed: boolean;
  buildId: string;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  applyUpdate: () => void;
  forceRefreshLatest: () => Promise<RefreshResult>;
  dismissInstallBanner: () => void;
  bannerDismissed: boolean;
}

const DISMISS_KEY = 'fm_install_banner_dismissed';
const REFRESHED_SESSION_KEY = 'fm_just_refreshed';

export function usePWAInstall(): PWAStatus {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const standaloneMedia = window.matchMedia?.('(display-mode: standalone)').matches;
    const iosStandalone = (window.navigator as Navigator & { standalone?: boolean })
      .standalone;
    return Boolean(standaloneMedia || iosStandalone);
  });
  const [offlineReady, setOfflineReady] = useState(false);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [isRefreshingVersion, setIsRefreshingVersion] = useState(false);
  const [justRefreshed, setJustRefreshed] = useState(false);
  const [updateSWFn, setUpdateSWFn] = useState<((reload?: boolean) => Promise<void>) | null>(
    null,
  );
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  const isIOS =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

  const buildId =
    typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

  useEffect(() => {
    // Clean temporary cache-buster query param after forced version refresh
    try {
      const currentUrl = new URL(window.location.href);
      if (currentUrl.searchParams.has('_v')) {
        currentUrl.searchParams.delete('_v');
        const cleaned =
          currentUrl.pathname +
          (currentUrl.searchParams.toString() ? `?${currentUrl.searchParams.toString()}` : '') +
          currentUrl.hash;
        window.history.replaceState({}, '', cleaned);
      }
      if (sessionStorage.getItem(REFRESHED_SESSION_KEY) === '1') {
        sessionStorage.removeItem(REFRESHED_SESSION_KEY);
        setJustRefreshed(true);
      }
    } catch {
      // ignore URL/sessionStorage errors
    }

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) setIsInstalled(true);
    };
    mediaQuery?.addEventListener?.('change', handleDisplayChange);

    // Register Workbox Service Worker for Offline-first PWA shell caching
    const updateSW = registerSW({
      immediate: true,
      onOfflineReady() {
        setOfflineReady(true);
      },
      onNeedRefresh() {
        setNeedRefresh(true);
      },
    });
    setUpdateSWFn(() => updateSW);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery?.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'unavailable'
  > => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
    return outcome;
  }, [deferredPrompt]);

  /**
   * Guarantees fetching the latest GitHub Pages deployment by:
   * 1. Verifying live connectivity to index.html (cache: 'no-store') before touching local shell cache.
   * 2. Unregistering old Service Workers and purging Cache Storage ONLY (IndexedDB music & favorites stay untouched).
   * 3. Reloading via a cache-busting query param to bypass GitHub Pages HTTP max-age cache.
   */
  const forceRefreshLatest = useCallback(async (): Promise<RefreshResult> => {
    if (!navigator.onLine) {
      return { ok: false, reason: '当前处于离线状态，联网后可刷新获取最新版本' };
    }

    setIsRefreshingVersion(true);
    try {
      const bust = String(Date.now());
      const probeUrl = `${import.meta.env.BASE_URL}index.html?_v=${bust}`;
      const res = await fetch(probeUrl, {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) {
        setIsRefreshingVersion(false);
        return { ok: false, reason: `无法连接 GitHub Pages (HTTP ${res.status})` };
      }

      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
      }

      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)));
      }

      try {
        sessionStorage.setItem(REFRESHED_SESSION_KEY, '1');
      } catch {
        // ignore
      }

      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('_v', bust);
      window.location.replace(nextUrl.toString());
      return { ok: true };
    } catch {
      setIsRefreshingVersion(false);
      return { ok: false, reason: '网络连接失败，请稍后重试' };
    }
  }, []);

  const applyUpdate = useCallback(() => {
    if (updateSWFn) {
      void updateSWFn(true);
    } else {
      void forceRefreshLatest();
    }
  }, [updateSWFn, forceRefreshLatest]);

  const dismissInstallBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  return {
    isOnline,
    isInstalled,
    isIOS,
    canPromptInstall: Boolean(deferredPrompt) && !isInstalled,
    offlineReady,
    needRefresh,
    isRefreshingVersion,
    justRefreshed,
    buildId,
    promptInstall,
    applyUpdate,
    forceRefreshLatest,
    dismissInstallBanner,
    bannerDismissed,
  };
}
