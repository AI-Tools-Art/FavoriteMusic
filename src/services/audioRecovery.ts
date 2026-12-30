export type AudioSessionType =
  | 'auto'
  | 'playback'
  | 'transient'
  | 'transient-solo'
  | 'ambient'
  | 'play-and-record';

export type AudioSessionState = 'active' | 'inactive' | 'interrupted';

export interface WebAudioSession extends EventTarget {
  type: AudioSessionType;
  readonly state?: AudioSessionState;
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: WebAudioSession;
}

export interface StallCheckInput {
  isPlayingExpected: boolean;
  isLoadingInFlight: boolean;
  currentTime: number;
  lastObservedTime: number;
  msSinceLastProgress: number;
  readyState: number;
  isFromCache: boolean;
  isOnline: boolean;
  hasAudioError: boolean;
  recoveryAttempts: number;
  maxRecoveryAttempts?: number;
}

export type StallDecision =
  | 'ok'
  | 'progress'
  | 'recover-reset'
  | 'recover-recreate'
  | 'give-up';

export interface ResumeCheckInput {
  hasSrc: boolean;
  hasError: boolean;
  readyState: number;
  needsHardReload: boolean;
  wasBackgroundedMs: number;
  isFromCache: boolean;
}

export const CACHE_STALL_THRESHOLD_MS = 1500;
export const BUFFERED_STREAM_STALL_THRESHOLD_MS = 2200;
export const UNBUFFERED_STREAM_STALL_THRESHOLD_MS = 8000;
export const BACKGROUND_BLOB_REFRESH_MS = 60_000;
export const DEFAULT_MAX_RECOVERY_ATTEMPTS = 2;

/**
 * Valid 204-byte 10ms 8kHz 16-bit mono silent PCM WAV used to synchronously
 * unlock HTMLAudioElement inside a user tap on iOS Safari / standalone PWA
 * before awaiting async IndexedDB reads.
 */
export const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

export function getAudioSession(): WebAudioSession | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as NavigatorWithAudioSession;
  return nav.audioSession ?? null;
}

/**
 * Configure iOS 16.4+ / Safari WebKit AudioSession for primary media playback.
 * When `forceReset` is true, toggling `'auto'` -> `'playback'` kicks WebKit's
 * AVAudioSession proxy after phone call / Siri / alarm interruptions.
 */
export function ensurePlaybackAudioSession(forceReset = false): void {
  const session = getAudioSession();
  if (!session) return;
  try {
    if (forceReset) {
      session.type = 'auto';
    }
    session.type = 'playback';
  } catch {
    // Ignore on browsers that partially expose audioSession
  }
}

/**
 * Evaluates whether an HTMLAudioElement that claims to be playing is actually
 * advancing, or is trapped in iOS WebKit's post-interruption silent-freeze state.
 */
export function evaluatePlaybackStall(input: StallCheckInput): StallDecision {
  const maxAttempts = input.maxRecoveryAttempts ?? DEFAULT_MAX_RECOVERY_ATTEMPTS;

  if (!input.isPlayingExpected || input.isLoadingInFlight) {
    return 'ok';
  }

  if (input.hasAudioError) {
    if (input.recoveryAttempts >= maxAttempts) return 'give-up';
    return input.recoveryAttempts === 0 ? 'recover-reset' : 'recover-recreate';
  }

  if (Math.abs(input.currentTime - input.lastObservedTime) >= 0.05) {
    return 'progress';
  }

  if (!input.isFromCache && input.readyState < 3 && !input.isOnline) {
    return 'give-up';
  }

  const thresholdMs = input.isFromCache
    ? CACHE_STALL_THRESHOLD_MS
    : input.readyState >= 3
      ? BUFFERED_STREAM_STALL_THRESHOLD_MS
      : UNBUFFERED_STREAM_STALL_THRESHOLD_MS;

  if (input.msSinceLastProgress < thresholdMs) {
    return 'ok';
  }

  if (input.recoveryAttempts >= maxAttempts) {
    return 'give-up';
  }

  return input.recoveryAttempts === 0 ? 'recover-reset' : 'recover-recreate';
}

/**
 * Decides whether pressing Play / resuming should perform a full pipeline reset
 * (re-fetching the IndexedDB Blob & purging the wedged AVPlayer) instead of a
 * plain `audio.play()`.
 */
export function shouldHardReloadOnResume(input: ResumeCheckInput): boolean {
  if (!input.hasSrc || input.hasError || input.readyState === 0) {
    return true;
  }
  if (input.needsHardReload) {
    return true;
  }
  if (input.isFromCache && input.wasBackgroundedMs >= BACKGROUND_BLOB_REFRESH_MS) {
    return true;
  }
  return false;
}

/**
 * Computes a safe resume timestamp, avoiding seeking past EOF.
 */
export function computeResumeTime(
  audioCurrentTime: number,
  lastKnownTime: number,
  duration: number,
): number {
  const candidate =
    Number.isFinite(audioCurrentTime) && audioCurrentTime > 0.1
      ? audioCurrentTime
      : Number.isFinite(lastKnownTime) && lastKnownTime > 0.1
        ? lastKnownTime
        : 0;

  if (candidate <= 0) return 0;

  if (Number.isFinite(duration) && duration > 1) {
    return Math.min(candidate, Math.max(0, duration - 0.5));
  }
  return candidate;
}

/**
 * Waits until an HTMLAudioElement has loaded metadata (HAVE_METADATA) so iOS
 * Safari accepts `audio.currentTime = ...` without silently ignoring it.
 */
export function waitForAudioReadyForSeek(
  audio: HTMLAudioElement,
  timeoutMs = 1800,
): Promise<void> {
  if (audio.readyState >= 1 && Number.isFinite(audio.duration) && audio.duration > 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      audio.removeEventListener('loadedmetadata', finish);
      audio.removeEventListener('canplay', finish);
      audio.removeEventListener('error', finish);
      resolve();
    };

    const timer = window.setTimeout(finish, timeoutMs);
    audio.addEventListener('loadedmetadata', finish, { once: true });
    audio.addEventListener('canplay', finish, { once: true });
    audio.addEventListener('error', finish, { once: true });
  });
}

/**
 * Guards `audio.play()` with a timeout so an iOS WebKit post-interruption
 * deadlock (where the play() Promise never settles) cannot freeze the player UI.
 */
export function playAudioWithTimeout(
  audio: Pick<HTMLAudioElement, 'play'>,
  timeoutMs = 3500,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = globalThis.setTimeout(() => {
      if (settled) return;
      settled = true;
      const err = new Error('Audio play timed out');
      err.name = 'PlayTimeoutError';
      reject(err);
    }, timeoutMs);

    Promise.resolve(audio.play()).then(
      () => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        resolve();
      },
      (err) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        reject(err);
      },
    );
  });
}
