import React, { useEffect, useState } from 'react';
import {
  Download,
  FolderPlus,
  HardDrive,
  Heart,
  RefreshCw,
  Search,
  WifiOff,
  X,
} from 'lucide-react';
import type { ActiveTab } from './types/music';
import { MusicProvider, useMusic } from './context/MusicContext';
import { usePWAInstall } from './hooks/usePWAInstall';
import { formatBytes } from './services/playbackLogic';
import { DiscoverView } from './components/DiscoverView';
import { FavoritesView } from './components/FavoritesView';
import { OfflineCacheView } from './components/OfflineCacheView';
import { LibraryToolsView } from './components/LibraryToolsView';
import { MiniPlayer } from './components/MiniPlayer';
import { FullPlayerModal } from './components/FullPlayerModal';
import { QueueSheet } from './components/QueueSheet';
import { FavoriteFolderModal } from './components/FavoriteFolderModal';
import { ToastContainer } from './components/ToastContainer';

const AppShell: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('discover');
  const pwa = usePWAInstall();
  const {
    favoriteTracks,
    cachedTracks,
    storageStats,
    currentTrack,
    pushToast,
  } = useMusic();

  useEffect(() => {
    if (pwa.justRefreshed) {
      pushToast(`已刷新至 GitHub 最新版本 (${pwa.buildId})`, 'success');
    }
  }, [pwa.justRefreshed, pwa.buildId, pushToast]);

  const handleForceRefresh = async () => {
    pushToast('正在从 GitHub 拉取最新版本…', 'info');
    const result = await pwa.forceRefreshLatest();
    if (!result.ok && result.reason) {
      pushToast(result.reason, 'error');
    }
  };

  const handleInstall = async () => {
    const res = await pwa.promptInstall();
    if (res === 'accepted') {
      pushToast('FavoriteMusic 已开始安装到主屏幕！', 'success');
    } else if (res === 'unavailable') {
      setActiveTab('library');
      pushToast('请查看 Chrome 添加到主屏幕步骤', 'info');
    }
  };

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    { id: 'discover', label: '搜索发现', icon: <Search size={20} /> },
    {
      id: 'favorites',
      label: '我的最爱',
      icon: <Heart size={20} />,
      badge: favoriteTracks.length,
    },
    {
      id: 'offline',
      label: '离线缓存',
      icon: <HardDrive size={20} />,
      badge: cachedTracks.length,
    },
    { id: 'library', label: '导入/安装', icon: <FolderPlus size={20} /> },
  ];

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="desktop-sidebar" aria-label="主导航">
        <div className="brand-group">
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt="FavoriteMusic Logo"
            className="brand-logo"
          />
          <div className="brand-text">
            <div className="brand-title-row">
              <h1 className="brand-title">FavoriteMusic</h1>
              <button
                type="button"
                className={`refresh-version-btn ${pwa.needRefresh ? 'has-update' : ''}`}
                disabled={pwa.isRefreshingVersion}
                title={`拉取 GitHub 最新版本（当前构建 ${pwa.buildId}，不影响本地已缓存歌曲）`}
                aria-label="刷新获取 GitHub 最新版本"
                onClick={() => void handleForceRefresh()}
              >
                <RefreshCw
                  size={13}
                  className={pwa.isRefreshingVersion ? 'spinner' : ''}
                />
                <span>{pwa.isRefreshingVersion ? '更新中' : '刷新'}</span>
              </button>
            </div>
            <div className="brand-subtitle">Offline-first PWA</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`sidebar-nav-btn ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => setActiveTab(item.id)}
            >
              <span className="sidebar-nav-left">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="sidebar-count tabular-nums">{item.badge}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>离线已缓存</span>
            <strong style={{ color: 'var(--offline)' }} className="tabular-nums">
              {storageStats.cachedCount} 首 · {formatBytes(storageStats.cachedBytes)}
            </strong>
          </div>
          {pwa.canPromptInstall && (
            <button
              type="button"
              className="btn-primary"
              style={{ height: 36, fontSize: 12.5, width: '100%' }}
              onClick={() => void handleInstall()}
            >
              <Download size={14} />
              安装到主屏幕
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className={`app-body ${currentTrack ? '' : 'no-player'}`}>
        <header className="top-header">
          <div className="brand-group">
            <img
              src={`${import.meta.env.BASE_URL}favicon.svg`}
              alt="FavoriteMusic"
              className="brand-logo"
            />
            <div className="brand-text">
              <div className="brand-title-row">
                <h1 className="brand-title">FavoriteMusic</h1>
                <button
                  type="button"
                  className={`refresh-version-btn ${pwa.needRefresh ? 'has-update' : ''}`}
                  disabled={pwa.isRefreshingVersion}
                  title={`拉取 GitHub 最新版本（当前构建 ${pwa.buildId}，不影响本地已缓存歌曲）`}
                  aria-label="刷新获取 GitHub 最新版本"
                  onClick={() => void handleForceRefresh()}
                >
                  <RefreshCw
                    size={12}
                    className={pwa.isRefreshingVersion ? 'spinner' : ''}
                  />
                  <span>{pwa.isRefreshingVersion ? '更新中' : '刷新'}</span>
                </button>
              </div>
              <div className="brand-subtitle">离线优先音乐 App</div>
            </div>
          </div>

          <h2 className="desktop-page-title">
            {navItems.find((n) => n.id === activeTab)?.label}
          </h2>

          <div className="header-actions">
            {pwa.canPromptInstall && (
              <button
                type="button"
                className="install-chip"
                onClick={() => void handleInstall()}
              >
                <Download size={13} />
                安装 App
              </button>
            )}

            <span className={`status-pill ${pwa.isOnline ? 'online' : 'offline'}`}>
              {pwa.isOnline ? (
                <>
                  <span className="status-dot" />
                  在线
                </>
              ) : (
                <>
                  <WifiOff size={12} />
                  离线模式
                </>
              )}
            </span>
          </div>
        </header>

        {/* Update available prompt */}
        {pwa.needRefresh && (
          <div className="pwa-banner">
            <div className="pwa-banner-text">
              <strong>发现新版本</strong>
              <span>刷新即可启用最新的离线缓存与功能优化</span>
            </div>
            <button
              type="button"
              className="btn-secondary offline-accent"
              onClick={() => void handleForceRefresh()}
            >
              <RefreshCw size={14} />
              立即更新
            </button>
          </div>
        )}

        {/* Chrome Add to Home Screen prompt */}
        {pwa.canPromptInstall && !pwa.bannerDismissed && (
          <div className="pwa-banner">
            <div className="pwa-banner-text">
              <strong>安装 FavoriteMusic 到主屏幕</strong>
              <span>获得原生独立全屏体验，断网也能一键启动播放缓存歌曲</span>
            </div>
            <div className="pwa-banner-actions">
              <button
                type="button"
                className="install-chip"
                onClick={() => void handleInstall()}
              >
                立即安装
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 30, height: 30 }}
                aria-label="关闭安装提示"
                onClick={pwa.dismissInstallBanner}
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        <main>
          {activeTab === 'discover' && <DiscoverView isOnline={pwa.isOnline} />}
          {activeTab === 'favorites' && <FavoritesView onNavigate={setActiveTab} />}
          {activeTab === 'offline' && <OfflineCacheView onNavigate={setActiveTab} />}
          {activeTab === 'library' && <LibraryToolsView pwa={pwa} />}
        </main>
      </div>

      {/* Persistent Player & Modals */}
      <MiniPlayer />
      <FullPlayerModal />
      <QueueSheet />
      <FavoriteFolderModal />
      <ToastContainer />

      {/* Mobile Bottom Navigation */}
      <nav className="bottom-nav" aria-label="底部导航">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {typeof item.badge === 'number' && item.badge > 0 && (
              <span className="nav-badge tabular-nums">
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </button>
        ))}
      </nav>
    </div>
  );
};

export function App() {
  return (
    <MusicProvider>
      <AppShell />
    </MusicProvider>
  );
}

export default App;
