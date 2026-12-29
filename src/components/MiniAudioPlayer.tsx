import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { PlayerPreferences, VideoItem } from '../types/video';
import { buildNoCookieEmbedUrl, formatDuration, getSafeThumbnailUrl } from '../utils/youtube';
import {
  buildMediaArtwork,
  safeSetMediaActionHandler,
  safeSetMediaPositionState,
} from '../utils/mediaSession';

interface MiniAudioPlayerProps {
  track: VideoItem;
  isPlaying: boolean;
  isMuted: boolean;
  preferences: PlayerPreferences;
  currentTime: number;
  duration: number;
  seekRequest: { seconds: number; nonce: number } | null;
  onProgress: (currentTime: number, duration: number) => void;
  onSeek: (seconds: number) => void;
  onTogglePlayPause: () => void;
  onStop: () => void;
  onToggleMute: () => void;
  onVolumeChange: (volume: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenFullAudio: () => void;
  onOpenVideo: () => void;
  onClose: () => void;
  onStateChange: (playing: boolean) => void;
}

/**
 * Persistent Apple Music–style bottom audio bar.
 * Guarantees Play / Pause / Stop / Seek / Volume always work by combining YouTube IFrame
 * postMessage commands with an immediate iframe reload fallback when needed.
 */
export function MiniAudioPlayer({
  track,
  isPlaying,
  isMuted,
  preferences,
  currentTime,
  duration,
  seekRequest,
  onProgress,
  onSeek,
  onTogglePlayPause,
  onStop,
  onToggleMute,
  onVolumeChange,
  onPrev,
  onNext,
  onOpenFullAudio,
  onOpenVideo,
  onClose,
  onStateChange,
}: MiniAudioPlayerProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const readyRef = useRef(false);
  const startOffsetRef = useRef<number>(track.startSeconds ?? 0);
  const loadedTrackIdRef = useRef<string>(track.id);
  const bootTrackIdRef = useRef<string>(track.id);
  const switchingTrackUntilRef = useRef<number>(0);
  const endedForTrackIdRef = useRef<string | null>(null);
  const playRetryTimerRef = useRef<number | null>(null);
  const latestRef = useRef({
    trackId: track.id,
    isPlaying,
    isMuted,
    currentTime,
    duration,
    preferences,
    onProgress,
    onNext,
    onStateChange,
  });
  latestRef.current = {
    trackId: track.id,
    isPlaying,
    isMuted,
    currentTime,
    duration,
    preferences,
    onProgress,
    onNext,
    onStateChange,
  };

  const [iframeMounted, setIframeMounted] = useState(isPlaying);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [dragValue, setDragValue] = useState<number | null>(null);

  const isLive = track.duration.toUpperCase() === 'LIVE';
  const effectiveDuration = !isLive
    ? duration > 0
      ? duration
      : track.durationSeconds ?? 0
    : 0;
  const displayTime = dragValue !== null ? dragValue : currentTime;

  const embedUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    return buildNoCookieEmbedUrl(bootTrackIdRef.current, {
      autoplay: true,
      loop: preferences.loopVideo,
      startSeconds: Math.max(0, Math.floor(startOffsetRef.current)),
      enableJsApi: true,
      origin,
    });
  }, [preferences.loopVideo, reloadNonce]);

  const sendCommand = (func: string, args: unknown[] = []): boolean => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return false;
    win.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      'https://www.youtube-nocookie.com'
    );
    return readyRef.current;
  };

  const applyPlayerSettings = () => {
    const p = latestRef.current.preferences;
    sendCommand('setVolume', [p.volume]);
    sendCommand(latestRef.current.isMuted || p.volume === 0 ? 'mute' : 'unMute');
    if (p.playbackRate !== 1) {
      sendCommand('setPlaybackRate', [p.playbackRate]);
    }
  };

  // Clear any pending play retry timer on unmount
  useEffect(() => {
    return () => {
      if (playRetryTimerRef.current !== null) {
        window.clearTimeout(playRetryTimerRef.current);
      }
    };
  }, []);

  // Handle Play / Pause without double-reloading the iframe
  useEffect(() => {
    if (isPlaying) {
      if (!iframeMounted) {
        bootTrackIdRef.current = track.id;
        loadedTrackIdRef.current = track.id;
        readyRef.current = false;
        switchingTrackUntilRef.current = Date.now() + 2000;
        setIframeMounted(true);
        setReloadNonce((n) => n + 1);
      } else if (loadedTrackIdRef.current === track.id) {
        sendCommand('playVideo');
      }
    } else if (iframeMounted) {
      switchingTrackUntilRef.current = 0;
      const acked = sendCommand('pauseVideo');
      if (!acked) {
        setIframeMounted(false);
        readyRef.current = false;
      }
    }
  }, [isPlaying, iframeMounted, track.id]);

  // Instant track switching via loadVideoById when player iframe is already booted
  useEffect(() => {
    if (loadedTrackIdRef.current === track.id) return;
    startOffsetRef.current = track.startSeconds ?? 0;
    endedForTrackIdRef.current = null;
    setDragValue(null);

    if (playRetryTimerRef.current !== null) {
      window.clearTimeout(playRetryTimerRef.current);
      playRetryTimerRef.current = null;
    }

    if (isPlaying && iframeMounted && readyRef.current) {
      const startSec = Math.max(0, Math.floor(startOffsetRef.current));
      loadedTrackIdRef.current = track.id;
      switchingTrackUntilRef.current = Date.now() + 2000;
      sendCommand('loadVideoById', [track.id, startSec]);
      sendCommand('playVideo');
      applyPlayerSettings();
      const targetTrackId = track.id;
      playRetryTimerRef.current = window.setTimeout(() => {
        if (loadedTrackIdRef.current === targetTrackId && latestRef.current.isPlaying) {
          sendCommand('playVideo');
        }
      }, 250);
      return;
    }

    bootTrackIdRef.current = track.id;
    loadedTrackIdRef.current = track.id;
    readyRef.current = false;
    if (isPlaying) {
      switchingTrackUntilRef.current = Date.now() + 2000;
      setIframeMounted(true);
      setReloadNonce((n) => n + 1);
    } else {
      switchingTrackUntilRef.current = 0;
      setIframeMounted(false);
    }
  }, [track.id, track.startSeconds, isPlaying, iframeMounted]);

  // Apply explicit seek requests from either MiniAudioPlayer, MusicPodcastView, or Lyrics click
  useEffect(() => {
    if (!seekRequest) return;
    const target = Math.max(0, Math.floor(seekRequest.seconds));
    startOffsetRef.current = target;
    endedForTrackIdRef.current = null;
    if (readyRef.current && iframeMounted) {
      sendCommand('seekTo', [target, true]);
      if (isPlaying) sendCommand('playVideo');
    } else if (isPlaying) {
      bootTrackIdRef.current = track.id;
      loadedTrackIdRef.current = track.id;
      readyRef.current = false;
      switchingTrackUntilRef.current = Date.now() + 2000;
      setIframeMounted(true);
      setReloadNonce((n) => n + 1);
    }
  }, [seekRequest?.nonce]);

  // Register YouTube postMessage listener once to avoid churn on every playback tick
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube-nocookie.com') return;
      let payload: Record<string, unknown>;
      try {
        payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (!payload || typeof payload !== 'object') return;

      const cur = latestRef.current;

      if (payload.event === 'onReady' || payload.event === 'initialDelivery') {
        readyRef.current = true;
        if (cur.isPlaying) {
          sendCommand('playVideo');
        } else {
          sendCommand('pauseVideo');
        }
        applyPlayerSettings();
      }

      if (payload.event === 'infoDelivery' && payload.info && typeof payload.info === 'object') {
        readyRef.current = true;
        const info = payload.info as Record<string, unknown>;
        const nextTime =
          typeof info.currentTime === 'number' && Number.isFinite(info.currentTime)
            ? info.currentTime
            : undefined;
        const nextDur =
          typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0
            ? info.duration
            : undefined;
        if (nextTime !== undefined || nextDur !== undefined) {
          cur.onProgress(nextTime ?? cur.currentTime, nextDur ?? cur.duration);
        }
        if (typeof info.playerState === 'number') {
          if (info.playerState === 1) {
            switchingTrackUntilRef.current = 0;
            endedForTrackIdRef.current = null;
            cur.onStateChange(true);
          } else if (info.playerState === 5 && cur.isPlaying) {
            // Video cued after track switch: force immediate playback
            sendCommand('playVideo');
          } else if (info.playerState === 2) {
            // Ignore transient paused event emitted by YouTube during loadVideoById track swap
            if (Date.now() < switchingTrackUntilRef.current && cur.isPlaying) {
              sendCommand('playVideo');
            } else {
              cur.onStateChange(false);
            }
          } else if (
            info.playerState === 0 &&
            !cur.preferences.loopVideo &&
            cur.preferences.autoplayNext &&
            endedForTrackIdRef.current !== cur.trackId
          ) {
            endedForTrackIdRef.current = cur.trackId;
            cur.onNext();
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    sendCommand('setVolume', [preferences.volume]);
    sendCommand(isMuted || preferences.volume === 0 ? 'mute' : 'unMute');
  }, [isMuted, preferences.volume]);

  useEffect(() => {
    sendCommand('setPlaybackRate', [preferences.playbackRate]);
  }, [preferences.playbackRate]);

  // Lock screen & notification center Media Session controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.channel,
      album: 'ssup Audio',
      artwork: buildMediaArtwork(track.coverArt || track.thumbnail),
    });

    safeSetMediaActionHandler('play', () => {
      if (!iframeMounted) {
        setIframeMounted(true);
      } else {
        sendCommand('playVideo');
      }
      onStateChange(true);
    });
    safeSetMediaActionHandler('pause', () => {
      sendCommand('pauseVideo');
      onStateChange(false);
    });
    safeSetMediaActionHandler('stop', () => {
      readyRef.current = false;
      startOffsetRef.current = 0;
      setIframeMounted(false);
      onProgress(0, effectiveDuration);
      onStop();
    });
    safeSetMediaActionHandler('previoustrack', () => onPrev());
    safeSetMediaActionHandler('nexttrack', () => onNext());
    safeSetMediaActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        onSeek(Math.max(0, details.seekTime));
      }
    });
    safeSetMediaActionHandler('seekbackward', (details) => {
      const step = details.seekOffset ?? 10;
      onSeek(Math.max(0, currentTime - step));
    });
    safeSetMediaActionHandler('seekforward', (details) => {
      const step = details.seekOffset ?? 10;
      const target = effectiveDuration > 0 ? Math.min(effectiveDuration, currentTime + step) : currentTime + step;
      onSeek(Math.max(0, target));
    });

    return () => {
      safeSetMediaActionHandler('play', null);
      safeSetMediaActionHandler('pause', null);
      safeSetMediaActionHandler('stop', null);
      safeSetMediaActionHandler('previoustrack', null);
      safeSetMediaActionHandler('nexttrack', null);
      safeSetMediaActionHandler('seekto', null);
      safeSetMediaActionHandler('seekbackward', null);
      safeSetMediaActionHandler('seekforward', null);
    };
  }, [
    track.id,
    track.title,
    track.channel,
    track.coverArt,
    track.thumbnail,
    iframeMounted,
    currentTime,
    effectiveDuration,
    onPrev,
    onNext,
    onSeek,
    onStop,
    onProgress,
    onStateChange,
  ]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [isPlaying]);

  useEffect(() => {
    if (isLive || effectiveDuration <= 0) return;
    safeSetMediaPositionState(effectiveDuration, currentTime, preferences.playbackRate);
  }, [isLive, effectiveDuration, currentTime, preferences.playbackRate]);

  const handleStopClick = () => {
    readyRef.current = false;
    startOffsetRef.current = 0;
    setIframeMounted(false);
    onProgress(0, effectiveDuration);
    onStop();
  };

  const commitSeek = (value: number) => {
    setDragValue(null);
    onSeek(value);
  };

  return (
    <div
      role="region"
      aria-label="Audio player bar"
      className="fixed bottom-0 left-0 right-0 lg:left-[244px] z-40 border-t border-black/[0.08] bg-white/95 backdrop-blur-2xl shadow-[0_-8px_30px_rgba(0,0,0,0.06)]"
    >
      {/* Slim interactive scrub bar across the top edge of the audio dock */}
      {effectiveDuration > 0 && (
        <div className="group/scrub relative flex h-2 items-center px-0">
          <input
            type="range"
            min={0}
            max={Math.floor(effectiveDuration)}
            step={1}
            value={Math.min(Math.floor(displayTime), Math.floor(effectiveDuration))}
            aria-label="Seek audio position"
            onChange={(e) => {
              const nextVal = Number(e.target.value);
              setDragValue(nextVal);
            }}
            onMouseUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
            onTouchEnd={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
            className="h-1.5 w-full cursor-pointer appearance-none bg-black/[0.08] accent-[#A52A2A] transition-all hover:h-2 focus-visible:outline-none"
          />
        </div>
      )}

      {/* Keep a real-sized audio engine mounted near the viewport corner so Chrome never suspends it */}
      {iframeMounted && (
        <iframe
          ref={iframeRef}
          key={reloadNonce}
          src={embedUrl}
          title={`${track.title} audio engine`}
          onLoad={() => {
            const ping = () => {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'listening', id: latestRef.current.trackId }),
                'https://www.youtube-nocookie.com'
              );
            };
            ping();
            window.setTimeout(ping, 250);
            window.setTimeout(ping, 800);
          }}
          allow="autoplay; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
          className="pointer-events-none fixed bottom-0 right-0 h-[120px] w-[200px] opacity-[0.001] z-0"
        />
      )}

      <div className="mx-auto flex h-[66px] sm:h-[68px] max-w-[1440px] items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8">
        {/* Track Info */}
        <button
          type="button"
          onClick={onOpenFullAudio}
          className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A]"
        >
          <img
            src={getSafeThumbnailUrl(track.coverArt || track.thumbnail)}
            alt={track.title}
            referrerPolicy="no-referrer"
            className="h-10 w-10 sm:h-11 sm:w-11 shrink-0 rounded-lg border border-black/[0.08] object-cover bg-[#F5F5F7] shadow-xs"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] sm:text-sm font-semibold text-[#1D1D1F]">
              {track.title}
            </p>
            <p className="truncate text-[11px] sm:text-xs text-[#6E6E73] tabular-nums">
              {track.channel} ·{' '}
              {isLive
                ? 'LIVE'
                : effectiveDuration > 0
                ? `${formatDuration(displayTime)} / ${formatDuration(effectiveDuration)}`
                : isPlaying
                ? 'Playing'
                : 'Paused'}
            </p>
          </div>
        </button>

        {/* Center Apple Music Transport Controls: Prev / Play-Pause / Stop / Next */}
        <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous audio track"
            className="hidden sm:inline-flex rounded-full p-2 text-[#48484A] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
          >
            <SkipBack className="h-4 w-4 fill-current" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPlaying) {
                setIframeMounted(true);
              }
              onTogglePlayPause();
            }}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-[#A52A2A] text-white hover:bg-[#8B2020] transition-colors shadow-md shadow-[#A52A2A]/25"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={handleStopClick}
            aria-label="Stop audio"
            title="Stop audio"
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.06] text-[#1D1D1F] hover:bg-black/[0.12] transition-colors"
          >
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Next audio track"
            className="inline-flex rounded-full p-1.5 sm:p-2 text-[#48484A] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
          >
            <SkipForward className="h-4 w-4 fill-current" aria-hidden="true" />
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1.5 rounded-lg bg-[#F5F5F7] px-2 py-1 border border-black/[0.06]">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted || preferences.volume === 0 ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex rounded p-0.5 text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
            >
              {isMuted || preferences.volume === 0 ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={isMuted ? 0 : preferences.volume}
              aria-label="Audio volume"
              title={`Volume: ${isMuted ? 0 : preferences.volume}%`}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="h-1.5 w-20 cursor-pointer appearance-none rounded-full bg-black/[0.14] accent-[#A52A2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A]/30"
            />
          </div>

          <button
            type="button"
            onClick={onOpenVideo}
            aria-label="Switch to video player"
            className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-[#F5F5F7] p-2 md:px-2.5 md:py-1.5 text-xs font-medium text-[#1D1D1F] hover:bg-black/[0.06] transition-colors"
          >
            <Video className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Video</span>
          </button>

          <button
            type="button"
            onClick={() => {
              handleStopClick();
              onClose();
            }}
            aria-label="Close audio player"
            className="rounded-lg p-1.5 sm:p-2 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
