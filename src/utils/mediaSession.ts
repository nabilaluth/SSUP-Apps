import { getSafeThumbnailUrl } from './youtube';

export function resolveAbsoluteArtworkUrl(src?: string): string | null {
  if (!src) return null;
  const safe = getSafeThumbnailUrl(src);
  if (!safe || typeof window === 'undefined') return null;
  try {
    return new URL(safe, window.location.origin).href;
  } catch {
    return null;
  }
}

export function buildMediaArtwork(src?: string): MediaImage[] {
  const resolved = resolveAbsoluteArtworkUrl(src);
  if (!resolved) {
    const fallback =
      typeof window !== 'undefined'
        ? new URL('/pwa-512x512.png', window.location.origin).href
        : '/pwa-512x512.png';
    return [{ src: fallback, sizes: '512x512', type: 'image/png' }];
  }
  const type = resolved.endsWith('.png')
    ? 'image/png'
    : resolved.endsWith('.webp')
    ? 'image/webp'
    : 'image/jpeg';
  return [
    { src: resolved, sizes: '320x180', type },
    { src: resolved, sizes: '512x512', type },
  ];
}

export function safeSetMediaActionHandler(
  action: MediaSessionAction,
  handler: MediaSessionActionHandler | null
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.setActionHandler(action, handler);
  } catch {
    // Browser does not support this Media Session action
  }
}

export function safeSetMediaPositionState(
  duration: number,
  position: number,
  playbackRate = 1
): void {
  if (
    typeof navigator === 'undefined' ||
    !('mediaSession' in navigator) ||
    typeof navigator.mediaSession.setPositionState !== 'function'
  ) {
    return;
  }
  if (!Number.isFinite(duration) || duration <= 0) return;
  const clampedPosition = Math.max(0, Math.min(duration, Number.isFinite(position) ? position : 0));
  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      position: clampedPosition,
      playbackRate: safeRate,
    });
  } catch {
    // Ignore unsupported or transient state errors
  }
}
