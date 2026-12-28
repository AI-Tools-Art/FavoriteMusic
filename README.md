# FavoriteMusic · Offline-first Music PWA

一款基于 **React + Vite + TypeScript** 构建、部署于 **GitHub Pages** 的离线优先音乐播放器 PWA，可通过 Chrome **Add to Home Screen（添加到主屏幕）** 安装为独立移动/桌面 App。

## 核心特性

- **Offline-first PWA 架构**：使用 `vite-plugin-pwa` (Workbox) 预缓存完整应用壳，并配置 `manifest.webmanifest` 与自适应图标，支持 Chrome 添加到主屏幕全屏运行。
- **多音源搜索与发现**：
  - **Audius 完整曲库**：免费免 Key、CORS 友好，支持热门发现与关键词搜索完整音频。
  - **iTunes 主流曲库**：通过 JSONP 搜索主流华语/欧美曲库（30 秒试听片段，同样可离线缓存）。
  - **本地音乐文件导入**：支持 MP3 / M4A / FLAC / WAV / OGG / AAC 批量导入，内置 ID3v2 解析歌名/艺人/专辑/内嵌封面并直接离线保存。
  - **自定义音频直链**：支持添加公开 HTTPS 音频直链并尝试下载离线缓存。
  - **离线站内搜索**：断网时仍可直接检索已收藏和已缓存曲库。
- **收藏最爱歌单**：一键收藏/取消收藏，支持「仅看离线可播」筛选以及「一键全部离线缓存」。
- **完整播放模式**：支持 **顺序播放**、**单曲循环**（原生 `audio.loop` 锁屏友好）、**列表循环**、**随机播放**，以及 Android/macOS 锁屏媒体控制（Media Session API）。
- **App 内离线下载缓存**：通过浏览器 IndexedDB 持久化存储音频与封面二进制数据，实时显示下载进度与占用空间；播放时**优先读取本地缓存**，断网直接零流量秒播。

## 本地开发与构建

```bash
npm install
npm run dev      # 本地开发 (http://localhost:5173/FavoriteMusic/)
npm test         # 运行单元测试
npm run build    # 构建生产版本至 dist/
npm run preview  # 本地预览生产构建
```

## 部署说明

仓库已内置 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)，推送至 `main` 分支即自动执行测试、构建并部署到 GitHub Pages (`https://ai-tools-art.github.io/FavoriteMusic/`)。
