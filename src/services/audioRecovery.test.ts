import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_BLOB_REFRESH_MS,
  BUFFERED_STREAM_STALL_THRESHOLD_MS,
  CACHE_STALL_THRESHOLD_MS,
  computeResumeTime,
  evaluatePlaybackStall,
  playAudioWithTimeout,
  shouldHardReloadOnResume,
  UNBUFFERED_STREAM_STALL_THRESHOLD_MS,
} from './audioRecovery';

describe('audioRecovery', () => {
  it('detects normal playback progress when currentTime advances', () => {
    expect(
      evaluatePlaybackStall({
        isPlayingExpected: true,
        isLoadingInFlight: false,
        currentTime: 120.8,
        lastObservedTime: 120.0,
        msSinceLastProgress: 800,
        readyState: 4,
        isFromCache: true,
        isOnline: true,
        hasAudioError: false,
        recoveryAttempts: 0,
      }),
    ).toBe('progress');
  });

  it('triggers stage-1 reset then stage-2 recreate then give-up for frozen cached audio', () => {
    const base = {
      isPlayingExpected: true,
      isLoadingInFlight: false,
      currentTime: 175.2,
      lastObservedTime: 175.2,
      msSinceLastProgress: CACHE_STALL_THRESHOLD_MS,
      readyState: 4,
      isFromCache: true,
      isOnline: true,
      hasAudioError: false,
    };

    expect(evaluatePlaybackStall({ ...base, msSinceLastProgress: 800, recoveryAttempts: 0 })).toBe(
      'ok',
    );
    expect(evaluatePlaybackStall({ ...base, recoveryAttempts: 0 })).toBe('recover-reset');
    expect(evaluatePlaybackStall({ ...base, recoveryAttempts: 1 })).toBe('recover-recreate');
    expect(evaluatePlaybackStall({ ...base, recoveryAttempts: 2 })).toBe('give-up');
  });

  it('allows longer buffering window for unbuffered online streams, but recovers quickly if buffered', () => {
    const unbuffered = {
      isPlayingExpected: true,
      isLoadingInFlight: false,
      currentTime: 42,
      lastObservedTime: 42,
      readyState: 2,
      isFromCache: false,
      isOnline: true,
      hasAudioError: false,
      recoveryAttempts: 0,
    };

    expect(evaluatePlaybackStall({ ...unbuffered, msSinceLastProgress: 3000 })).toBe('ok');
    expect(
      evaluatePlaybackStall({
        ...unbuffered,
        msSinceLastProgress: UNBUFFERED_STREAM_STALL_THRESHOLD_MS,
      }),
    ).toBe('recover-reset');

    expect(
      evaluatePlaybackStall({
        ...unbuffered,
        readyState: 3,
        msSinceLastProgress: BUFFERED_STREAM_STALL_THRESHOLD_MS,
      }),
    ).toBe('recover-reset');

    expect(
      evaluatePlaybackStall({
        ...unbuffered,
        isOnline: false,
        msSinceLastProgress: 500,
      }),
    ).toBe('give-up');
  });

  it('ignores stall checks while paused or while a load is already in flight', () => {
    expect(
      evaluatePlaybackStall({
        isPlayingExpected: false,
        isLoadingInFlight: false,
        currentTime: 10,
        lastObservedTime: 10,
        msSinceLastProgress: 9999,
        readyState: 4,
        isFromCache: true,
        isOnline: true,
        hasAudioError: false,
        recoveryAttempts: 0,
      }),
    ).toBe('ok');

    expect(
      evaluatePlaybackStall({
        isPlayingExpected: true,
        isLoadingInFlight: true,
        currentTime: 10,
        lastObservedTime: 10,
        msSinceLastProgress: 9999,
        readyState: 0,
        isFromCache: true,
        isOnline: true,
        hasAudioError: false,
        recoveryAttempts: 0,
      }),
    ).toBe('ok');
  });

  it('requires hard reload on resume after interruption, error, empty state, or long backgrounded blob', () => {
    const healthy = {
      hasSrc: true,
      hasError: false,
      readyState: 4,
      needsHardReload: false,
      wasBackgroundedMs: 0,
      isFromCache: true,
    };

    expect(shouldHardReloadOnResume(healthy)).toBe(false);
    expect(shouldHardReloadOnResume({ ...healthy, needsHardReload: true })).toBe(true);
    expect(shouldHardReloadOnResume({ ...healthy, readyState: 0 })).toBe(true);
    expect(shouldHardReloadOnResume({ ...healthy, hasError: true })).toBe(true);
    expect(shouldHardReloadOnResume({ ...healthy, hasSrc: false })).toBe(true);
    expect(
      shouldHardReloadOnResume({
        ...healthy,
        wasBackgroundedMs: BACKGROUND_BLOB_REFRESH_MS,
      }),
    ).toBe(true);
    expect(
      shouldHardReloadOnResume({
        ...healthy,
        isFromCache: false,
        wasBackgroundedMs: BACKGROUND_BLOB_REFRESH_MS * 2,
      }),
    ).toBe(false);
  });

  it('computes safe resume timestamps without overshooting track duration', () => {
    expect(computeResumeTime(175.4, 170, 241)).toBe(175.4);
    expect(computeResumeTime(0, 175.4, 241)).toBe(175.4);
    expect(computeResumeTime(241, 240, 241)).toBe(240.5);
    expect(computeResumeTime(0, 0, 241)).toBe(0);
  });

  it('rejects with PlayTimeoutError if audio.play() hangs without settling', async () => {
    const hangingAudio = {
      play: () => new Promise<void>(() => {}),
    };
    await expect(playAudioWithTimeout(hangingAudio, 30)).rejects.toMatchObject({
      name: 'PlayTimeoutError',
    });

    const healthyAudio = {
      play: () => Promise.resolve(),
    };
    await expect(playAudioWithTimeout(healthyAudio, 200)).resolves.toBeUndefined();
  });
});
