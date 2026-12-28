# 仓库预存音乐目录 (`public/music/`)

把想提前预存到 App 里的音频文件直接放入本目录，提交并推送到 GitHub 即可。

## 使用方法

1. **直接放入音频文件**
   - 支持格式：`.mp3`、`.m4a`、`.flac`、`.wav`、`.ogg`、`.aac`、`.opus`
   - 推荐命名格式：`歌手 - 歌名.mp3`（例如：`周杰伦 - 七里香.mp3`），构建时会自动解析艺人名与曲名。
   - 也可以按子目录分类存放（例如 `public/music/lofi/Night Rain.mp3`），构建时会自动递归扫描。

2. **可选：放一张同名封面图**
   - 例如音频为 `周杰伦 - 七里香.mp3`，同目录放入 `周杰伦 - 七里香.jpg`（或 `.png` / `.webp`），会自动关联为该曲目封面。

3. **可选：自定义元数据 (`catalog.json`)**
   - 如需手动指定标题、歌手、专辑或外部封面链接，可在 [catalog.json](./catalog.json) 中按文件名覆盖：
   ```json
   [
     {
       "file": "周杰伦 - 七里香.mp3",
       "title": "七里香",
       "artist": "周杰伦",
       "album": "七里香",
       "artwork": "周杰伦 - 七里香.jpg"
     }
   ]
   ```

4. **推送上线**
   - `git add public/music && git commit -m "feat: add preloaded songs" && git push`
   - GitHub Actions 会自动扫描本目录生成 `music/manifest.json` 并部署到 GitHub Pages。
   - 在手机 App 中点击顶部 **FavoriteMusic 右侧的「刷新」按钮**，新曲目就会自动出现在第一顺位的 **「本地已存曲库」** 中，可在线直播或一键缓存到本机离线播放。
