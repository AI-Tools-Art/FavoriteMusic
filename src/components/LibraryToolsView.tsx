import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderUp,
  Link2,
  Loader2,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { useMusic } from '../context/MusicContext';
import type { PWAStatus } from '../hooks/usePWAInstall';

interface LibraryToolsViewProps {
  pwa: PWAStatus;
}

export const LibraryToolsView: React.FC<LibraryToolsViewProps> = ({ pwa }) => {
  const { importFiles, addDirectUrl, pushToast, favoriteFolders } = useMusic();
  const defaultFolderName = favoriteFolders[0]?.name ?? '心动';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [favOnImport, setFavOnImport] = useState(true);

  // Direct URL form
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [artistInput, setArtistInput] = useState('');
  const [artworkInput, setArtworkInput] = useState('');
  const [autoCacheUrl, setAutoCacheUrl] = useState(true);
  const [favUrl, setFavUrl] = useState(true);
  const [isAddingUrl, setIsAddingUrl] = useState(false);

  const handleFilesSelected = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setIsImporting(true);
    try {
      await importFiles(files, favOnImport);
    } catch (err) {
      pushToast(`导入失败：${(err as Error).message}`, 'error');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  const handleAddUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setIsAddingUrl(true);
    try {
      await addDirectUrl({
        url: urlInput,
        title: titleInput,
        artist: artistInput,
        artworkUrl: artworkInput,
        addToFavorites: favUrl,
        autoCache: autoCacheUrl,
      });
      setUrlInput('');
      setTitleInput('');
      setArtistInput('');
      setArtworkInput('');
    } catch (err) {
      pushToast((err as Error).message || '添加音频直链失败', 'error');
    } finally {
      setIsAddingUrl(false);
    }
  };

  const handleInstallClick = async () => {
    const outcome = await pwa.promptInstall();
    if (outcome === 'accepted') {
      pushToast('正在安装 FavoriteMusic 到主屏幕！', 'success');
    } else if (outcome === 'unavailable') {
      pushToast('请点击 Chrome 右上角菜单 → 选择「添加到主屏幕 / 安装应用」', 'info');
    }
  };

  return (
    <div className="view-container">
      {/* PWA Install Card */}
      <section className="panel-card">
        <div className="section-head">
          <h2 className="section-title">
            <Smartphone size={19} color="var(--accent)" />
            安装为离线 App (Add to Home Screen)
          </h2>
          <span
            className={`status-pill ${pwa.isInstalled ? 'online' : ''}`}
          >
            {pwa.isInstalled ? '已作为独立 App 运行' : '浏览器模式'}
          </span>
        </div>

        <p className="hero-sub">
          FavoriteMusic 采用 Workbox Service Worker 预缓存应用壳 + IndexedDB 持久化音频缓存。添加到主屏幕后可全屏运行，断网照常打开并播放已下载音乐。
        </p>

        <div className="hero-actions">
          {!pwa.isInstalled && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleInstallClick()}
            >
              <Download size={16} />
              {pwa.canPromptInstall ? '一键安装到主屏幕' : '查看 Chrome 安装步骤'}
            </button>
          )}
          <button
            type="button"
            className="btn-secondary offline-accent"
            disabled={pwa.isRefreshingVersion}
            onClick={async () => {
              pushToast('正在从 GitHub 拉取最新版本…', 'info');
              const res = await pwa.forceRefreshLatest();
              if (!res.ok && res.reason) pushToast(res.reason, 'error');
            }}
          >
            <RefreshCw
              size={15}
              className={pwa.isRefreshingVersion ? 'spinner' : ''}
            />
            {pwa.isRefreshingVersion ? '正在更新…' : '强制拉取 GitHub 最新版'}
          </button>
          <span className="badge badge-source tabular-nums" style={{ padding: '6px 10px', fontSize: 12 }}>
            版本 {pwa.buildId}
          </span>
          {pwa.offlineReady && (
            <span className="badge badge-offline" style={{ padding: '6px 10px', fontSize: 12 }}>
              <CheckCircle2 size={13} />
              App 离线核心已就绪
            </span>
          )}
        </div>

        {!pwa.isInstalled && (
          <ol className="guide-steps">
            <li>
              <strong>Android Chrome：</strong>点击右上角 <strong>⋮</strong> 菜单 → 选择
              <strong>「添加到主屏幕」</strong>或<strong>「安装应用」</strong>。
            </li>
            <li>
              <strong>桌面 Chrome / Edge：</strong>点击地址栏右侧的<strong>安装图标</strong>，即可作为独立窗口应用使用。
            </li>
            <li>
              <strong>iOS Safari：</strong>点击底部分享按钮 → 选择<strong>「添加到主屏幕」</strong>。
            </li>
          </ol>
        )}
      </section>

      {/* Local Audio Import */}
      <section className="panel-card">
        <div className="section-head">
          <h2 className="section-title">
            <FolderUp size={19} color="var(--offline)" />
            导入本地音乐文件（直接离线保存）
          </h2>
        </div>

        <p className="hero-sub">
          支持 MP3、M4A、FLAC、WAV、OGG、AAC 等格式，自动读取 ID3 歌名、艺人、专辑及内嵌封面图，完整保存在 App 内部离线空间。
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg,.aac,.opus"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void handleFilesSelected(e.target.files);
          }}
        />

        <div
          className={`dropzone ${isDragging ? 'drag-over' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <div className="dropzone-icon">
            {isImporting ? (
              <Loader2 size={24} className="spinner" />
            ) : (
              <FolderUp size={24} />
            )}
          </div>
          <strong>{isImporting ? '正在解析并缓存音频…' : '点击选择音频文件，或拖拽到此处'}</strong>
          <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            支持一次多选批量导入 · 文件仅保存在本机浏览器，不上传任何服务器
          </span>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={favOnImport}
            onChange={(e) => setFavOnImport(e.target.checked)}
          />
          导入后自动加入「我的最爱 · {defaultFolderName}」
        </label>
      </section>

      {/* Direct Audio URL Import */}
      <section className="panel-card">
        <div className="section-head">
          <h2 className="section-title">
            <Link2 size={19} color="#38bdf8" />
            添加自定义音频直链
          </h2>
        </div>

        <p className="hero-sub">
          粘贴任意公开可访问的 HTTPS 音频直链（如个人网盘直链、播客 MP3 或自建音乐文件链接），可在线播放并尝试下载缓存到本地。
        </p>

        <form className="form-grid" onSubmit={handleAddUrlSubmit}>
          <input
            type="url"
            required
            className="field-input"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="音频 URL（必填，如 https://example.com/song.mp3）"
          />
          <div className="form-row-2">
            <input
              type="text"
              className="field-input"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="歌曲名称（选填，留空自动识别）"
            />
            <input
              type="text"
              className="field-input"
              value={artistInput}
              onChange={(e) => setArtistInput(e.target.value)}
              placeholder="艺人 / 歌手（选填）"
            />
          </div>
          <input
            type="url"
            className="field-input"
            value={artworkInput}
            onChange={(e) => setArtworkInput(e.target.value)}
            placeholder="封面图片 URL（选填）"
          />

          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={favUrl}
                onChange={(e) => setFavUrl(e.target.checked)}
              />
              加入最爱
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={autoCacheUrl}
                onChange={(e) => setAutoCacheUrl(e.target.checked)}
              />
              添加后立即尝试下载离线缓存
            </label>
          </div>

          <div>
            <button type="submit" className="btn-primary" disabled={isAddingUrl}>
              {isAddingUrl ? <Loader2 size={16} className="spinner" /> : <Link2 size={16} />}
              添加到曲库
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
