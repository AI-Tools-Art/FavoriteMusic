import { describe, expect, it } from 'vitest';
import {
  cyclePlayMode,
  formatBytes,
  formatTime,
  getNextTrackIndex,
  getPrevTrackIndex,
} from './playbackLogic';

describe('playbackLogic', () => {
  it('handles sequential playback on track ended and stops after last track', () => {
    expect(getNextTrackIndex(3, 0, 'sequential', 'ended')).toBe(1);
    expect(getNextTrackIndex(3, 1, 'sequential', 'ended')).toBe(2);
    expect(getNextTrackIndex(3, 2, 'sequential', 'ended')).toBeNull();
  });

  it('handles single-track repeat (repeat-one) on track ended', () => {
    expect(getNextTrackIndex(3, 1, 'repeat-one', 'ended')).toBe(1);
    expect(getNextTrackIndex(1, 0, 'repeat-one', 'ended')).toBe(0);
  });

  it('advances track when user manually presses Next even in repeat-one', () => {
    expect(getNextTrackIndex(3, 1, 'repeat-one', 'manual-next')).toBe(2);
    expect(getNextTrackIndex(3, 2, 'repeat-one', 'manual-next')).toBe(0);
  });

  it('loops around in repeat-all mode', () => {
    expect(getNextTrackIndex(3, 2, 'repeat-all', 'ended')).toBe(0);
    expect(getPrevTrackIndex(3, 0, 'repeat-all')).toBe(2);
  });

  it('avoids immediate repeat in shuffle mode when queue has >1 items', () => {
    expect(getNextTrackIndex(4, 2, 'shuffle', 'ended', () => 0.5)).toBe(3);
    expect(getNextTrackIndex(1, 0, 'shuffle', 'ended')).toBe(0);
  });

  it('cycles play modes in expected order', () => {
    expect(cyclePlayMode('sequential')).toBe('repeat-one');
    expect(cyclePlayMode('repeat-one')).toBe('repeat-all');
    expect(cyclePlayMode('repeat-all')).toBe('shuffle');
    expect(cyclePlayMode('shuffle')).toBe('sequential');
  });

  it('formats durations and byte sizes cleanly', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(3605)).toBe('60:05');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024 * 1024 * 4.25)).toBe('4.3 MB');
  });
});
