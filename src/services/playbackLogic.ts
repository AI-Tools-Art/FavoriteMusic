import type { PlayMode } from '../types/music';

export const PLAY_MODE_ORDER: PlayMode[] = [
  'sequential',
  'repeat-one',
  'repeat-all',
  'shuffle',
];

export const PLAY_MODE_LABELS: Record<PlayMode, { label: string; short: string; desc: string }> = {
  sequential: {
    label: '顺序播放',
    short: '顺序',
    desc: '按列表顺序依次播放，播完最后一首自动停止',
  },
  'repeat-one': {
    label: '单曲循环',
    short: '单曲',
    desc: '持续循环播放当前歌曲',
  },
  'repeat-all': {
    label: '列表循环',
    short: '循环',
    desc: '按顺序播放并在播完后回到第一首继续',
  },
  shuffle: {
    label: '随机播放',
    short: '随机',
    desc: '在当前播放队列中随机切换下一首',
  },
};

export function cyclePlayMode(current: PlayMode): PlayMode {
  const idx = PLAY_MODE_ORDER.indexOf(current);
  return PLAY_MODE_ORDER[(idx + 1) % PLAY_MODE_ORDER.length];
}

export function getNextTrackIndex(
  queueLength: number,
  currentIndex: number,
  mode: PlayMode,
  trigger: 'ended' | 'manual-next',
  randomFn: () => number = Math.random,
): number | null {
  if (queueLength <= 0) return null;
  if (currentIndex < 0 || currentIndex >= queueLength) return 0;

  if (trigger === 'ended') {
    if (mode === 'repeat-one') {
      return currentIndex;
    }
    if (mode === 'sequential') {
      return currentIndex + 1 < queueLength ? currentIndex + 1 : null;
    }
    if (mode === 'repeat-all') {
      return (currentIndex + 1) % queueLength;
    }
    // shuffle
    if (queueLength === 1) return 0;
    let next = Math.floor(randomFn() * queueLength);
    if (next === currentIndex) {
      next = (currentIndex + 1) % queueLength;
    }
    return next;
  }

  // manual-next: always advance so user isn't stuck on repeat-one when tapping Next
  if (mode === 'shuffle') {
    if (queueLength === 1) return 0;
    let next = Math.floor(randomFn() * queueLength);
    if (next === currentIndex) {
      next = (currentIndex + 1) % queueLength;
    }
    return next;
  }

  if (mode === 'sequential') {
    return currentIndex + 1 < queueLength ? currentIndex + 1 : 0;
  }

  return (currentIndex + 1) % queueLength;
}

export function getPrevTrackIndex(
  queueLength: number,
  currentIndex: number,
  mode: PlayMode,
  randomFn: () => number = Math.random,
): number | null {
  if (queueLength <= 0) return null;
  if (currentIndex < 0 || currentIndex >= queueLength) return 0;

  if (mode === 'shuffle' && queueLength > 1) {
    let prev = Math.floor(randomFn() * queueLength);
    if (prev === currentIndex) {
      prev = (currentIndex - 1 + queueLength) % queueLength;
    }
    return prev;
  }

  return (currentIndex - 1 + queueLength) % queueLength;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let unitIdx = 0;
  while (val >= 1024 && unitIdx < units.length - 1) {
    val /= 1024;
    unitIdx += 1;
  }
  return `${val >= 100 || unitIdx === 0 ? Math.round(val) : val.toFixed(1)} ${units[unitIdx]}`;
}
