# FavoriteMusic · Offline-first Music PWA

> **在线访问 / 安装入口**：[https://ai-tools-art.github.io/FavoriteMusic/](https://ai-tools-art.github.io/FavoriteMusic/)

一款基于 **React + Vite + TypeScript** 构建、部署于 **GitHub Pages** 的离线优先音乐播放器 PWA，可通过 Chrome / Safari **Add to Home Screen（添加到主屏幕）** 安装为独立移动或桌面 App。

## 核心特性

- **Offline-first PWA 架构**：使用 `vite-plugin-pwa`（Workbox）预缓存应用壳与图标，顶部导航采用全宽不透明固定栏（适配 iPhone / iOS 26+ Liquid Glass 无顶部模糊），并内置 **FavoriteMusic 右侧一键「刷新」版本按钮**，随时强制拉取 GitHub Pages 最新版本且保留本地所有已缓存歌曲。
- **多音源搜索与仓库预存曲库**：
  - **本地已存曲库（第一顺位）**：自动展示 GitHub 仓库 [`public/music/`](public/music/README.md) 预存音频、本机导入文件及已收藏/缓存曲目，断网也可离线检索。
  - **Audius 完整曲目**：免费免 Key、CORS 友好，支持热门发现与搜索完整音频。
  - **Jamendo 完整曲目**：Creative Commons 免版权完整 MP3 曲库，支持在线直播与一键下载离线缓存。
  - **iTunes 主流曲库**：支持华语/欧美主流曲目 30 秒试听（三层容错：CORS 直连 → JSONP → Deezer 兜底），同样支持离线缓存。
  - **本地文件与直链导入**：支持批量导入本地 `MP3 / M4A / FLAC / WAV / OGG / AAC`（内置 ID3v2 解析歌名/艺人/专辑/内嵌封面）及自定义 HTTPS 音频直链。
- **收藏最爱歌单**：一键收藏/取消收藏，支持「仅看离线可播」筛选、顺序播放以及「一键全部离线缓存」。
- **完整播放控制**：支持 **顺序播放**、**单曲循环**（原生 `audio.loop` 锁屏稳定循环）、**列表循环**、**随机播放**、播放队列管理、Media Session 锁屏控制，以及随时点击底部播放条右侧 **×** 按钮停止并关闭播放条。
- **App 内离线下载缓存**：通过 IndexedDB 持久化存储音频与封面二进制数据，播放时**优先读取本地缓存**，断网零流量秒播。

## 通过 GitHub 仓库提前预存曲目

只需将 `.mp3` / `.m4a` / `.flac` / `.wav` / `.ogg` 等音频文件放入 [`public/music/`](public/music/README.md) 目录（推荐命名 `歌手 - 歌名.mp3`，可选放同名 `.jpg/.png` 封面图或配置 [`public/music/catalog.json`](public/music/catalog.json)），提交并推送到 GitHub：

```bash
git add public/music
git commit -m "feat: add preloaded music tracks"
git push
```

GitHub Actions 构建时会自动扫描 `public/music/` 生成 `music/manifest.json` 并部署上线；在手机 App 中点击 **FavoriteMusic 右侧的「刷新」** 即可看到新预存的歌曲。

## 本地开发与构建

```bash
npm install
npm run dev      # 本地开发 (http://localhost:5173/FavoriteMusic/)
npm test         # 运行单元测试
npm run build    # 构建生产版本至 dist/
npm run preview  # 本地预览生产构建
```

## 部署说明

仓库已内置 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)，推送至 `main` 分支即自动执行测试、构建并部署到 [https://ai-tools-art.github.io/FavoriteMusic/](https://ai-tools-art.github.io/FavoriteMusic/)。
