import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.m4a',
  '.flac',
  '.wav',
  '.ogg',
  '.aac',
  '.opus',
  '.webm',
]);

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

interface CatalogOverride {
  file: string;
  title?: string;
  artist?: string;
  album?: string;
  artwork?: string;
  duration?: number;
  genre?: string;
}

interface RepoMusicEntry {
  file: string;
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  duration?: number;
  genre?: string;
  size: number;
}

function parseNameFallback(filename: string): { title: string; artist: string } {
  const withoutExt = filename.replace(/\.[^/.]+$/, '').trim();
  const parts = withoutExt.split(/\s+[-–—]\s+/);
  if (parts.length >= 2 && parts[0].trim() && parts[1].trim()) {
    return {
      artist: parts[0].trim(),
      title: parts.slice(1).join(' - ').trim(),
    };
  }
  return {
    title: withoutExt || '未知曲目',
    artist: '仓库预存',
  };
}

function scanPublicMusicDir(musicDir: string): RepoMusicEntry[] {
  if (!fs.existsSync(musicDir)) return [];

  let overrides = new Map<string, CatalogOverride>();
  const catalogPath = path.join(musicDir, 'catalog.json');
  if (fs.existsSync(catalogPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (item && typeof item.file === 'string') {
            overrides.set(item.file.replace(/\\/g, '/'), item as CatalogOverride);
          }
        }
      }
    } catch {
      // Ignore malformed optional catalog.json
    }
  }

  const entries: RepoMusicEntry[] = [];

  function walk(dir: string) {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of items) {
      if (item.name.startsWith('.')) continue;
      const fullPath = path.join(dir, item.name);
      if (item.isDirectory()) {
        walk(fullPath);
        continue;
      }
      const ext = path.extname(item.name).toLowerCase();
      if (!AUDIO_EXTENSIONS.has(ext)) continue;

      const relPath = path.relative(musicDir, fullPath).replace(/\\/g, '/');
      const stats = fs.statSync(fullPath);
      const fallback = parseNameFallback(item.name);
      const override = overrides.get(relPath) ?? overrides.get(item.name);

      // Auto-detect matching sidecar artwork image if not specified in catalog.json
      let artwork = override?.artwork;
      if (!artwork) {
        const baseNoExt = fullPath.slice(0, -ext.length);
        for (const imgExt of IMAGE_EXTENSIONS) {
          if (fs.existsSync(`${baseNoExt}${imgExt}`)) {
            artwork = `${relPath.slice(0, -ext.length)}${imgExt}`;
            break;
          }
        }
      }

      entries.push({
        file: relPath,
        title: override?.title?.trim() || fallback.title,
        artist: override?.artist?.trim() || fallback.artist,
        album: override?.album?.trim() || undefined,
        artwork,
        duration:
          typeof override?.duration === 'number' && override.duration > 0
            ? override.duration
            : undefined,
        genre: override?.genre?.trim() || undefined,
        size: stats.size,
      });
    }
  }

  walk(musicDir);
  entries.sort((a, b) => a.file.localeCompare(b.file, 'zh-CN'));
  return entries;
}

/**
 * Automatically scans `public/music/` during dev and build to produce `music/manifest.json`.
 * Users simply commit audio files into `public/music/` and push to GitHub.
 */
function repoMusicCatalogPlugin(basePath: string): Plugin {
  const musicDir = path.resolve(process.cwd(), 'public/music');

  return {
    name: 'favorite-music-repo-catalog',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0];
        if (
          cleanUrl === `${basePath}music/manifest.json` ||
          cleanUrl === '/music/manifest.json'
        ) {
          const payload = JSON.stringify(
            { tracks: scanPublicMusicDir(musicDir) },
            null,
            2,
          );
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(payload);
          return;
        }
        next();
      });
    },
    generateBundle() {
      const payload = JSON.stringify(
        { tracks: scanPublicMusicDir(musicDir) },
        null,
        2,
      );
      this.emitFile({
        type: 'asset',
        fileName: 'music/manifest.json',
        source: payload,
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  const base = env.VITE_BASE_PATH || '/FavoriteMusic/';
  const buildId = new Date()
    .toISOString()
    .replace(/[-:T]/g, '')
    .slice(0, 12);

  return {
    base,
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      repoMusicCatalogPlugin(base),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        manifest: {
          id: base,
          name: 'FavoriteMusic · 离线音乐播放器',
          short_name: 'FavoriteMusic',
          description:
            'Offline-first 音乐 PWA：支持仓库预存与本地音乐、Audius & Jamendo 完整曲目、iTunes 试听、收藏最爱、单曲循环与顺序播放、离线缓存随时畅听。',
          lang: 'zh-CN',
          start_url: base,
          scope: base,
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'portrait',
          theme_color: '#090a0f',
          background_color: '#090a0f',
          categories: ['music', 'entertainment'],
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          globIgnores: ['music/**'],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: 'index.html',
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/.*\.(?:jpg|jpeg|png|webp)(?:\?.*)?$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'music-artwork-cache',
                expiration: {
                  maxEntries: 160,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    build: {
      target: 'es2022',
      sourcemap: false,
    },
  };
});
