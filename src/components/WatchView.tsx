import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  FolderPlus,
  Gauge,
  GripVertical,
  Headphones,
  Keyboard,
  Link2,
  ListMusic,
  ListPlus,
  Maximize2,
  Mic2,
  Minimize2,
  PanelBottom,
  Play,
  Plus,
  Repeat,
  SkipForward,
  Subtitles,
  Trash2,
} from 'lucide-react';
import {
  PLAYBACK_RATES,
  SPONSOR_CATEGORY_COLORS,
  SPONSOR_CATEGORY_LABELS,
  type CustomPlaylist,
  type PlayerPreferences,
  type SponsorCategory,
  type SponsorSegment,
  type VideoItem,
} from '../types/video';
import {
  buildNoCookieEmbedUrl,
  detectPlaylistUrl,
  extractYouTubeId,
  findActiveSponsorSegment,
  formatDuration,
  isShortUrl,
  parseStartSeconds,
} from '../utils/youtube';
import { ConfirmDialog } from './ConfirmDialog';
import { LyricsPanel } from './LyricsPanel';
import { VideoThumbnail } from './VideoThumbnail';
import {
  buildMediaArtwork,
  safeSetMediaActionHandler,
  safeSetMediaPositionState,
} from '../utils/mediaSession';

interface WatchViewProps {
  video: VideoItem;
  queue: VideoItem[];
  recommendedVideos: VideoItem[];
  playlists: CustomPlaylist[];
  preferences: PlayerPreferences;
  isSaved: boolean;
  onBack: () => void;
  onPlayVideo: (video: VideoItem) => void;
  onSwitchToAudio: (video: VideoItem, currentSeconds: number, target?: 'card' | 'bar') => void;
  onTimeChange?: (seconds: number) => void;
  onPlayNext: () => void;
  onToggleSave: (video: VideoItem) => void;
  onAddToQueue: (video: VideoItem) => void;
  onAddBatchToQueue?: (videos: VideoItem[], playFirst: boolean) => void;
  onCreatePlaylistWithVideos?: (name: string, videos: VideoItem[]) => string;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onRemoveFromQueue: (videoId: string) => void;
  onAddToPlaylist: (playlistId: string, video: VideoItem) => void;
  onCreatePlaylist: (name: string) => void;
  onUpdatePreferences: (patch: Partial<PlayerPreferences>) => void;
  onOpenShortcuts: () => void;
  onNotify: (message: string) => void;
}

const SPONSOR_CATEGORIES: SponsorCategory[] = [
  'sponsor',
  'intro',
  'outro',
  'interaction',
  'selfpromo',
];

export function WatchView({
  video,
  queue,
  recommendedVideos,
  playlists,
  preferences,
  isSaved,
  onBack,
  onPlayVideo,
  onSwitchToAudio,
  onTimeChange,
  onPlayNext,
  onToggleSave,
  onAddToQueue,
  onAddBatchToQueue,
  onCreatePlaylistWithVideos,
  onReorderQueue,
  onRemoveFromQueue,
  onAddToPlaylist,
  onCreatePlaylist,
  onUpdatePreferences,
  onOpenShortcuts,
  onNotify,
}: WatchViewProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastSkippedUuidRef = useRef<string | null>(null);
  const playerReadyRef = useRef(false);
  const hasEndedRef = useRef(false);
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;

  const [segments, setSegments] = useState<SponsorSegment[]>([]);
  const [loadingSegments, setLoadingSegments] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [skippedNotice, setSkippedNotice] = useState<string | null>(null);
  const [showPlaylistMenu, setShowPlaylistMenu] = useState(false);
  const [inlinePlaylistName, setInlinePlaylistName] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [isPausedHint, setIsPausedHint] = useState(false);
  const [isMutedHint, setIsMutedHint] = useState(false);

  // Up Next link paste + drag & drop state
  const [quickQueueLink, setQuickQueueLink] = useState('');
  const [isAddingLink, setIsAddingLink] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isLinkDragActive, setIsLinkDragActive] = useState(false);
  const [queueItemToRemove, setQueueItemToRemove] = useState<VideoItem | null>(null);
  const [sideTab, setSideTab] = useState<'queue' | 'lyrics'>(
    video.mediaFormat === 'music' || video.category === 'Music' ? 'lyrics' : 'queue'
  );

  // Sync default tab softly when switching between music and regular video
  useEffect(() => {
    setSideTab(video.mediaFormat === 'music' || video.category === 'Music' ? 'lyrics' : 'queue');
  }, [video.id, video.mediaFormat, video.category]);

  const [subtitleStartSec, setSubtitleStartSec] = useState<number>(video.startSeconds ?? 0);
  const [videoCaptionLangs, setVideoCaptionLangs] = useState<Array<{ code: string; name: string }>>([]);
  const [videoUploadDate, setVideoUploadDate] = useState<string | null>(null);
  const [loadingCaptionLangs, setLoadingCaptionLangs] = useState(false);
  const currentTimeRef = useRef<number>(video.startSeconds ?? 0);
  currentTimeRef.current = currentTime;

  useEffect(() => {
    setSubtitleStartSec(video.startSeconds ?? 0);
  }, [video.id, video.startSeconds]);

  useEffect(() => {
    let cancelled = false;
    setLoadingCaptionLangs(true);
    setVideoCaptionLangs([]);
    setVideoUploadDate(null);
    fetch(`/api/captions-info?videoId=${encodeURIComponent(video.id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.availableLanguages)) {
          setVideoCaptionLangs(data.availableLanguages);
        }
        if (typeof data.uploadDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.uploadDate)) {
          setVideoUploadDate(data.uploadDate);
        }
      })
      .catch(() => {
        if (!cancelled) setVideoCaptionLangs([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCaptionLangs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [video.id]);

  const subtitleOptions = useMemo(() => {
    const opts: Array<{ code: string; label: string }> = [
      { code: 'off', label: 'Off' },
      { code: 'auto', label: 'Auto' },
    ];
    for (const lang of videoCaptionLangs) {
      opts.push({ code: lang.code, label: lang.name });
    }
    return opts;
  }, [videoCaptionLangs]);

  const effectiveSubtitleLang = useMemo(() => {
    if (preferences.subtitleLang === 'off' || preferences.subtitleLang === 'auto') {
      return preferences.subtitleLang;
    }
    if (videoCaptionLangs.some((l) => l.code === preferences.subtitleLang)) {
      return preferences.subtitleLang;
    }
    return 'auto';
  }, [preferences.subtitleLang, videoCaptionLangs]);

  const embedUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    return buildNoCookieEmbedUrl(video.id, {
      autoplay: true,
      loop: preferences.loopVideo,
      startSeconds: subtitleStartSec,
      enableJsApi: true,
      origin,
      subtitleLang: effectiveSubtitleLang,
    });
  }, [video.id, subtitleStartSec, preferences.loopVideo, effectiveSubtitleLang]);

  const sendPlayerCommand = (func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      'https://www.youtube-nocookie.com'
    );
  };

  const applySubtitlePreference = (code: string) => {
    if (code === 'off') {
      sendPlayerCommand('unloadModule', ['captions']);
      sendPlayerCommand('setOption', ['captions', 'track', {}]);
    } else {
      sendPlayerCommand('loadModule', ['captions']);
      if (code !== 'auto') {
        sendPlayerCommand('setOption', ['captions', 'track', { languageCode: code }]);
      }
    }
  };

  useEffect(() => {
    const initial = video.startSeconds ?? 0;
    setCurrentTime(initial);
    onTimeChange?.(initial);
    setSkippedNotice(null);
    lastSkippedUuidRef.current = null;
    playerReadyRef.current = false;
    hasEndedRef.current = false;
    setIsPausedHint(false);

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube-nocookie.com') return;
      let payload: Record<string, unknown>;
      try {
        payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (!payload || typeof payload !== 'object') return;

      if (payload.event === 'onReady' || payload.event === 'initialDelivery') {
        playerReadyRef.current = true;
        sendPlayerCommand('playVideo');
        const p = prefsRef.current;
        if (p.playbackRate !== 1) {
          sendPlayerCommand('setPlaybackRate', [p.playbackRate]);
        }
        if (p.subtitleLang !== 'off') {
          applySubtitlePreference(p.subtitleLang);
        }
      }

      if (payload.event === 'infoDelivery' && payload.info && typeof payload.info === 'object') {
        playerReadyRef.current = true;
        const info = payload.info as Record<string, unknown>;
        if (typeof info.currentTime === 'number' && Number.isFinite(info.currentTime)) {
          setCurrentTime(info.currentTime);
          onTimeChange?.(info.currentTime);
        }
        if (typeof info.playerState === 'number') {
          if (info.playerState === 0) {
            if (
              !hasEndedRef.current &&
              prefsRef.current.autoplayNext &&
              !prefsRef.current.loopVideo
            ) {
              hasEndedRef.current = true;
              onPlayNext();
            }
          } else if (info.playerState === 5) {
            sendPlayerCommand('playVideo');
          } else if (info.playerState === 2) {
            setIsPausedHint(true);
          } else if (info.playerState === 1) {
            hasEndedRef.current = false;
            setIsPausedHint(false);
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [video.id, video.startSeconds, onPlayNext, onTimeChange]);

  useEffect(() => {
    if (!playerReadyRef.current) return;
    sendPlayerCommand('setPlaybackRate', [preferences.playbackRate]);
  }, [preferences.playbackRate]);

  useEffect(() => {
    if (!playerReadyRef.current) return;
    applySubtitlePreference(preferences.subtitleLang);
  }, [preferences.subtitleLang]);

  useEffect(() => {
    let cancelled = false;
    setLoadingSegments(true);
    setSegments([]);

    fetch(`/api/sponsorblock/${encodeURIComponent(video.id)}`)
      .then((res) => (res.ok ? res.json() : { segments: [] }))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.segments)) {
          setSegments(data.segments);
        }
      })
      .catch(() => {
        if (!cancelled) setSegments([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSegments(false);
      });

    return () => {
      cancelled = true;
    };
  }, [video.id]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !video) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title: video.title,
      artist: video.channel,
      album: 'ssup',
      artwork: buildMediaArtwork(video.coverArt || video.thumbnail),
    });

    safeSetMediaActionHandler('play', () => {
      sendPlayerCommand('playVideo');
      setIsPausedHint(false);
    });
    safeSetMediaActionHandler('pause', () => {
      sendPlayerCommand('pauseVideo');
      setIsPausedHint(true);
    });
    safeSetMediaActionHandler('nexttrack', () => {
      onPlayNext();
    });
    safeSetMediaActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        sendPlayerCommand('seekTo', [Math.max(0, details.seekTime), true]);
      }
    });
    safeSetMediaActionHandler('seekbackward', (details) => {
      const step = details.seekOffset ?? 10;
      sendPlayerCommand('seekTo', [Math.max(0, currentTime - step), true]);
    });
    safeSetMediaActionHandler('seekforward', (details) => {
      const step = details.seekOffset ?? 10;
      sendPlayerCommand('seekTo', [Math.max(0, currentTime + step), true]);
    });

    return () => {
      safeSetMediaActionHandler('play', null);
      safeSetMediaActionHandler('pause', null);
      safeSetMediaActionHandler('nexttrack', null);
      safeSetMediaActionHandler('seekto', null);
      safeSetMediaActionHandler('seekbackward', null);
      safeSetMediaActionHandler('seekforward', null);
    };
  }, [video, currentTime, onPlayNext]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = isPausedHint ? 'paused' : 'playing';
  }, [isPausedHint]);

  useEffect(() => {
    if (!video.durationSeconds || video.duration.toUpperCase() === 'LIVE') return;
    safeSetMediaPositionState(video.durationSeconds, currentTime, preferences.playbackRate);
  }, [video.durationSeconds, video.duration, currentTime, preferences.playbackRate]);

  useEffect(() => {
    if (!preferences.autoSkipSponsor || segments.length === 0) return;

    const active = findActiveSponsorSegment(
      currentTime,
      segments,
      preferences.enabledSponsorCategories
    );

    if (active && lastSkippedUuidRef.current !== active.uuid) {
      lastSkippedUuidRef.current = active.uuid;
      const targetEnd = active.segment[1];
      sendPlayerCommand('seekTo', [targetEnd, true]);
      const label = SPONSOR_CATEGORY_LABELS[active.category];
      setSkippedNotice(`Skipped ${label} segment to ${formatDuration(targetEnd)}`);
      window.setTimeout(() => setSkippedNotice(null), 4500);
    }
  }, [currentTime, segments, preferences.autoSkipSponsor, preferences.enabledSponsorCategories]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'k' || e.key === 'K' || e.code === 'Space') {
        e.preventDefault();
        if (isPausedHint) {
          sendPlayerCommand('playVideo');
          setIsPausedHint(false);
        } else {
          sendPlayerCommand('pauseVideo');
          setIsPausedHint(true);
        }
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        if (isMutedHint) {
          sendPlayerCommand('unMute');
          setIsMutedHint(false);
        } else {
          sendPlayerCommand('mute');
          setIsMutedHint(true);
        }
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        const nextSub = preferences.subtitleLang === 'off' ? 'auto' : 'off';
        onUpdatePreferences({ subtitleLang: nextSub });
        applySubtitlePreference(nextSub);
        onNotify(nextSub === 'off' ? 'Subtitles turned off.' : 'Subtitles enabled.');
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        onUpdatePreferences({ theaterMode: !preferences.theaterMode });
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        onPlayNext();
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    isPausedHint,
    isMutedHint,
    preferences.subtitleLang,
    preferences.theaterMode,
    onPlayNext,
    onUpdatePreferences,
    onNotify,
  ]);

  const handleCopyVideoUrl = async (videoId: string, label = 'Video link copied.') => {
    const cleanUrl = `https://www.youtube.com/watch?v=${videoId}`;
    try {
      await navigator.clipboard.writeText(cleanUrl);
      if (videoId === video.id) {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      }
      onNotify(label);
    } catch {
      onNotify('Could not copy link.');
    }
  };

  const handleAddDroppedOrPastedLink = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (isShortUrl(trimmed)) {
      onNotify('YouTube Shorts URLs are blocked and cannot be queued.');
      return;
    }

    const playlistInfo = detectPlaylistUrl(trimmed);
    if (playlistInfo) {
      setIsAddingLink(true);
      try {
        onNotify(
          playlistInfo.platform === 'spotify'
            ? 'Importing Spotify playlist tracks...'
            : 'Importing YouTube playlist...'
        );
        const res = await fetch(
          `/api/import-playlist?url=${encodeURIComponent(playlistInfo.canonicalUrl)}`
        );
        const data = await res.json();
        if (!res.ok || !Array.isArray(data?.videos) || data.videos.length === 0) {
          onNotify(data?.error || 'Could not import that playlist link.');
          return;
        }
        const imported = (data.videos as VideoItem[]).map((v) => ({ ...v, source: 'batch' as const }));
        const folderTitle =
          typeof data.title === 'string' && data.title.trim()
            ? data.title.trim()
            : playlistInfo.platform === 'spotify'
            ? 'Spotify Playlist'
            : 'YouTube Playlist';
        if (onCreatePlaylistWithVideos) {
          onCreatePlaylistWithVideos(folderTitle, imported);
        }
        if (onAddBatchToQueue) {
          onAddBatchToQueue(imported, false);
        } else {
          imported.forEach((v) => onAddToQueue(v));
        }
        setQuickQueueLink('');
      } catch {
        onNotify('Could not reach playlist importer.');
      } finally {
        setIsAddingLink(false);
      }
      return;
    }

    const id = extractYouTubeId(trimmed);
    if (!id) {
      onNotify('Paste a valid YouTube video, YouTube playlist, or Spotify playlist link.');
      return;
    }
    setIsAddingLink(true);
    try {
      let title = `YouTube Video (${id})`;
      let channel = 'YouTube';
      try {
        const res = await fetch(`/api/oembed?videoId=${encodeURIComponent(id)}`);
        if (res.ok) {
          const meta = await res.json();
          if (meta.title) title = meta.title;
          if (meta.channel) channel = meta.channel;
        }
      } catch {
        // Fallback to ID
      }
      onAddToQueue({
        id,
        title,
        channel,
        duration: 'HD',
        category: 'Documentaries',
        mediaFormat: 'video',
        thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        startSeconds: parseStartSeconds(trimmed),
        source: 'batch',
      });
      setQuickQueueLink('');
    } finally {
      setIsAddingLink(false);
    }
  };

  const handleInlineCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inlinePlaylistName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed);
    setInlinePlaylistName('');
  };

  const handleSubtitleChange = (code: string) => {
    const resumeAt = Math.max(0, Math.floor(currentTimeRef.current));
    setSubtitleStartSec(resumeAt);
    onUpdatePreferences({ subtitleLang: code });
    applySubtitlePreference(code);
    const label = subtitleOptions.find((s) => s.code === code)?.label ?? code;
    onNotify(code === 'off' ? 'Subtitles turned off.' : `Subtitles set to ${label}.`);
  };

  const handleSpeedChange = (rate: number) => {
    onUpdatePreferences({ playbackRate: rate });
    sendPlayerCommand('setPlaybackRate', [rate]);
    onNotify(`Playback speed set to ${rate}x.`);
  };

  const handleToggleCategory = (cat: SponsorCategory) => {
    onUpdatePreferences({
      enabledSponsorCategories: {
        ...preferences.enabledSponsorCategories,
        [cat]: !preferences.enabledSponsorCategories[cat],
      },
    });
  };

  const handleIframeLoad = () => {
    const subscribe = () => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening', id: video.id }),
        'https://www.youtube-nocookie.com'
      );
      const p = prefsRef.current;
      if (p.playbackRate !== 1) sendPlayerCommand('setPlaybackRate', [p.playbackRate]);
      if (p.subtitleLang !== 'off') applySubtitlePreference(p.subtitleLang);
    };
    window.setTimeout(subscribe, 600);
    window.setTimeout(subscribe, 1600);
  };

  const isUsingQueue = queue.length > 0;
  const upNextItems = isUsingQueue
    ? queue
    : recommendedVideos.filter((v) => v.id !== video.id).slice(0, 8);
  const subtitlesOn = preferences.subtitleLang !== 'off';

  return (
    <section
      aria-label="ssup ad-free video player"
      className="mx-auto max-w-[1440px] px-3.5 py-4 sm:px-6 sm:py-5 lg:px-8 pb-24"
    >
      <div
        className={`grid gap-5 sm:gap-6 ${
          preferences.theaterMode
            ? 'grid-cols-1'
            : 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px]'
        }`}
      >
        <div className="min-w-0 space-y-4">
          {/* Video Stage + Control Bar STRICTLY Beneath Video */}
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm">
            <div className="relative aspect-video w-full bg-black">
              <iframe
                ref={iframeRef}
                key={`${video.id}-${preferences.loopVideo ? 'loop' : 'once'}-${effectiveSubtitleLang}-${subtitleStartSec}`}
                src={embedUrl}
                title={video.title}
                onLoad={handleIframeLoad}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                referrerPolicy="strict-origin-when-cross-origin"
                className="h-full w-full border-0"
              />
            </div>

            {/* Subtitles / Speed / Audio Mode strictly beneath the video */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.07] bg-[#FBFBFD] px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Subtitles / CC */}
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 shadow-xs">
                  <button
                    type="button"
                    onClick={() => handleSubtitleChange(subtitlesOn ? 'off' : 'auto')}
                    aria-pressed={subtitlesOn}
                    className={`inline-flex items-center gap-1 text-xs font-semibold transition-colors ${
                      subtitlesOn ? 'text-[#A52A2A]' : 'text-[#48484A] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <Subtitles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>CC</span>
                  </button>
                  <label htmlFor="video-subtitle-lang" className="sr-only">
                    Subtitle language
                  </label>
                  <select
                    id="video-subtitle-lang"
                    value={effectiveSubtitleLang}
                    onChange={(e) => handleSubtitleChange(e.target.value)}
                    disabled={loadingCaptionLangs && videoCaptionLangs.length === 0}
                    className="max-w-[165px] bg-transparent text-xs text-[#1D1D1F] focus:outline-none cursor-pointer"
                  >
                    {subtitleOptions.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Playback Speed */}
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 shadow-xs">
                  <Gauge className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                  <label htmlFor="video-playback-speed" className="sr-only">
                    Playback speed
                  </label>
                  <select
                    id="video-playback-speed"
                    value={preferences.playbackRate}
                    onChange={(e) => handleSpeedChange(Number(e.target.value))}
                    className="bg-transparent font-mono text-xs tabular-nums text-[#1D1D1F] focus:outline-none cursor-pointer"
                  >
                    {PLAYBACK_RATES.map((rate) => (
                      <option key={rate} value={rate}>
                        {rate}x
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdatePreferences({ loopVideo: !preferences.loopVideo })}
                  aria-pressed={preferences.loopVideo}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    preferences.loopVideo
                      ? 'bg-[#A52A2A] text-white'
                      : 'border border-black/[0.1] bg-white text-[#48484A] hover:bg-[#F5F5F7]'
                  }`}
                >
                  <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Loop</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdatePreferences({ theaterMode: !preferences.theaterMode })}
                  aria-pressed={preferences.theaterMode}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    preferences.theaterMode
                      ? 'bg-[#A52A2A] text-white'
                      : 'border border-black/[0.1] bg-white text-[#48484A] hover:bg-[#F5F5F7]'
                  }`}
                >
                  {preferences.theaterMode ? (
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">Theater</span>
                </button>
              </div>
            </div>

            {skippedNotice && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 border-t border-black/[0.06] bg-[#FAF1F1] px-4 py-2 text-xs font-medium text-[#7A1C1C]"
              >
                <SkipForward className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                {skippedNotice}
              </div>
            )}
          </div>

          {/* Title & Metadata */}
          <div className="space-y-2 pt-1">
            <h1 className="text-xl font-bold tracking-tight text-[#1D1D1F] sm:text-2xl text-balance">
              {video.title}
            </h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#6E6E73]">
              <span className="font-semibold text-[#1D1D1F]">{video.channel}</span>
              {video.views && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{video.views}</span>
                </>
              )}
              {(() => {
                const relative =
                  video.published &&
                  /(ago|day|week|month|year|hour|minute|streamed|premiered|\d{4})/i.test(
                    video.published
                  )
                    ? video.published
                    : null;
                let formattedExact: string | null = null;
                if (videoUploadDate) {
                  const parsed = new Date(`${videoUploadDate}T00:00:00Z`);
                  if (!Number.isNaN(parsed.getTime())) {
                    formattedExact = parsed.toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      timeZone: 'UTC',
                    });
                  }
                }
                const combined =
                  formattedExact && relative
                    ? `${formattedExact} (${relative})`
                    : formattedExact || relative;
                return combined ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{combined}</span>
                  </>
                ) : null;
              })()}
            </p>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center gap-2 border-y border-black/[0.08] py-3">
            <button
              type="button"
              onClick={() => onToggleSave(video)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                isSaved
                  ? 'bg-[#FAF1F1] text-[#A52A2A] ring-1 ring-[#A52A2A]/30'
                  : 'border border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-[#F5F5F7]'
              }`}
            >
              {isSaved ? (
                <BookmarkCheck className="h-4 w-4 text-[#A52A2A]" aria-hidden="true" />
              ) : (
                <Bookmark className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={() => onAddToQueue(video)}
              aria-label={
                queue.some((q) => q.id === video.id)
                  ? `Remove ${video.title} from queue`
                  : `Add ${video.title} to queue`
              }
              title={
                queue.some((q) => q.id === video.id)
                  ? 'Click to remove from queue'
                  : 'Add to queue'
              }
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                queue.some((q) => q.id === video.id)
                  ? 'bg-[#FAF1F1] text-[#A52A2A] ring-1 ring-[#A52A2A]/30'
                  : 'border border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-[#F5F5F7]'
              }`}
            >
              {queue.some((q) => q.id === video.id) ? (
                <Check className="h-4 w-4 text-[#A52A2A]" aria-hidden="true" />
              ) : (
                <ListPlus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{queue.some((q) => q.id === video.id) ? 'Queued' : 'Queue'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowPlaylistMenu((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-sm font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors"
              >
                <FolderPlus className="h-4 w-4" aria-hidden="true" />
                <span>Playlist</span>
              </button>

              {showPlaylistMenu && (
                <div className="absolute left-0 top-full z-20 mt-2 w-64 rounded-xl border border-black/[0.1] bg-white p-2.5 shadow-xl space-y-2">
                  <form onSubmit={handleInlineCreatePlaylist} className="flex gap-1.5">
                    <input
                      type="text"
                      value={inlinePlaylistName}
                      onChange={(e) => setInlinePlaylistName(e.target.value)}
                      placeholder="New playlist..."
                      className="min-w-0 flex-1 rounded-lg border border-black/[0.12] bg-[#F5F5F7] px-2.5 py-1.5 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#A52A2A] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Create playlist"
                      className="shrink-0 rounded-lg bg-[#A52A2A] p-1.5 text-white hover:bg-[#8B2020]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </form>

                  <div className="max-h-48 overflow-y-auto divide-y divide-black/[0.06]">
                    {playlists.length === 0 ? (
                      <p className="px-2 py-2 text-xs text-[#6E6E73]">
                        Create your first playlist above.
                      </p>
                    ) : (
                      playlists.map((pl) => {
                        const already = pl.videos.some((v) => v.id === video.id);
                        return (
                          <button
                            key={pl.id}
                            type="button"
                            onClick={() => {
                              onAddToPlaylist(pl.id, video);
                              setShowPlaylistMenu(false);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors"
                          >
                            <span className="truncate">{pl.name}</span>
                            {already && (
                              <Check className="h-3.5 w-3.5 shrink-0 text-[#A52A2A]" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleCopyVideoUrl(video.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-sm font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors"
            >
              {copiedLink ? (
                <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Keyboard shortcuts"
              className="ml-auto inline-flex items-center justify-center rounded-xl border border-black/[0.08] bg-white p-2 text-[#48484A] hover:bg-[#F5F5F7] transition-colors"
            >
              <Keyboard className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {video.description && (
            <p className="max-w-3xl text-sm leading-relaxed text-[#48484A]">{video.description}</p>
          )}

          {/* SponsorBlock Section */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#1D1D1F]">Auto-Skip Sponsor Segments</h2>
                <p className="mt-0.5 text-xs text-[#6E6E73]">
                  {loadingSegments
                    ? 'Checking SponsorBlock database...'
                    : segments.length > 0
                    ? `${segments.length} segment(s) detected and ready to skip.`
                    : 'No sponsor segments reported for this video.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.autoSkipSponsor}
                onClick={() =>
                  onUpdatePreferences({ autoSkipSponsor: !preferences.autoSkipSponsor })
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  preferences.autoSkipSponsor
                    ? 'bg-[#A52A2A] text-white'
                    : 'bg-[#EBEBEF] text-[#48484A]'
                }`}
              >
                {preferences.autoSkipSponsor ? 'On' : 'Off'}
              </button>
            </div>

            <div className="mt-3.5 flex flex-wrap gap-2">
              {SPONSOR_CATEGORIES.map((cat) => {
                const active = preferences.enabledSponsorCategories[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleToggleCategory(cat)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#A52A2A]/40 bg-[#FAF1F1] text-[#A52A2A]'
                        : 'border-black/[0.1] text-[#6E6E73] hover:border-black/20 hover:text-[#1D1D1F]'
                    }`}
                  >
                    {SPONSOR_CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>

            {segments.length > 0 && (
              <div className="mt-4 divide-y divide-black/[0.06] border-t border-black/[0.06] pt-2">
                {segments.map((seg) => (
                  <div key={seg.uuid} className="flex items-center justify-between gap-4 py-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: SPONSOR_CATEGORY_COLORS[seg.category] }}
                      />
                      <span className="font-medium text-[#1D1D1F]">
                        {SPONSOR_CATEGORY_LABELS[seg.category]}
                      </span>
                      <span className="font-mono tabular-nums text-[#6E6E73]">
                        {formatDuration(seg.segment[0])} – {formatDuration(seg.segment[1])}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        sendPlayerCommand('seekTo', [seg.segment[1], true]);
                        onNotify(
                          `Skipped ${SPONSOR_CATEGORY_LABELS[seg.category]} to ${formatDuration(seg.segment[1])}`
                        );
                      }}
                      className="shrink-0 font-semibold text-[#A52A2A] hover:underline"
                    >
                      Skip
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Side Panel: Queue & Synced Lyrics Tabs (same experience as Audio player) */}
        <aside className="flex flex-col space-y-3.5 rounded-2xl border border-black/[0.08] bg-white p-4 shadow-xs self-start w-full">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.07] pb-3">
            <div className="inline-flex items-center gap-1 rounded-xl bg-[#F5F5F7] p-1 border border-black/[0.07]">
              <button
                type="button"
                onClick={() => setSideTab('lyrics')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  sideTab === 'lyrics'
                    ? 'bg-[#A52A2A] text-white shadow-xs'
                    : 'text-[#48484A] hover:text-[#1D1D1F]'
                }`}
              >
                <Mic2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Lyrics</span>
              </button>
              <button
                type="button"
                onClick={() => setSideTab('queue')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  sideTab === 'queue'
                    ? 'bg-[#A52A2A] text-white shadow-xs'
                    : 'text-[#48484A] hover:text-[#1D1D1F]'
                }`}
              >
                <ListMusic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Queue ({queue.length})</span>
              </button>
            </div>

            {sideTab === 'queue' && (
              <button
                type="button"
                onClick={() =>
                  onUpdatePreferences({ autoplayNext: !preferences.autoplayNext })
                }
                className="text-xs font-semibold text-[#A52A2A] hover:underline shrink-0 whitespace-nowrap"
              >
                Autoplay: {preferences.autoplayNext ? 'On' : 'Off'}
              </button>
            )}
          </div>

          {sideTab === 'lyrics' ? (
            <LyricsPanel
              track={video}
              currentTime={currentTime}
              onSeek={(sec) => {
                sendPlayerCommand('seekTo', [sec, true]);
                setCurrentTime(sec);
                onTimeChange?.(sec);
              }}
              active={sideTab === 'lyrics'}
              showGoogleLink
              className="max-h-[520px] xl:max-h-[600px]"
            />
          ) : (
            <>
              <p className="text-[11px] text-[#6E6E73]">
                {isUsingQueue
                  ? `${queue.length} queued · drag rows to reorder`
                  : 'Suggested next videos'}
              </p>

              {/* Drag-or-Paste YouTube Link Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsLinkDragActive(true);
                }}
                onDragLeave={() => setIsLinkDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsLinkDragActive(false);
                  const dropped =
                    e.dataTransfer.getData('text/uri-list') ||
                    e.dataTransfer.getData('text/plain');
                  if (dropped) {
                    void handleAddDroppedOrPastedLink(dropped);
                  }
                }}
                className={`rounded-xl border p-2.5 transition-colors ${
                  isLinkDragActive
                    ? 'border-[#A52A2A] bg-[#FAF1F1]'
                    : 'border-dashed border-black/[0.14] bg-[#F5F5F7]'
                }`}
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAddDroppedOrPastedLink(quickQueueLink);
                  }}
                  className="flex items-center gap-2"
                >
                  <Link2 className="h-4 w-4 shrink-0 text-[#86868B]" aria-hidden="true" />
                  <input
                    type="text"
                    value={quickQueueLink}
                    onChange={(e) => setQuickQueueLink(e.target.value)}
                    placeholder="Paste video, YT or Spotify playlist link..."
                    className="min-w-0 flex-1 bg-transparent text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isAddingLink || !quickQueueLink.trim()}
                    className="shrink-0 rounded-lg bg-[#A52A2A] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#8B2020] disabled:opacity-40 transition-colors"
                  >
                    {isAddingLink ? '...' : 'Add'}
                  </button>
                </form>
              </div>

              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={onPlayNext}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3 py-2 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.06] transition-colors"
                >
                  <Play className="h-3.5 w-3.5 fill-current text-[#A52A2A]" aria-hidden="true" />
                  <span>Play Next in Queue</span>
                </button>
              )}

              <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-0.5">
                {upNextItems.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[#6E6E73]">
                    No videos queued yet. Paste or drag a YouTube link above.
                  </p>
                ) : (
                  upNextItems.map((item, idx) => (
                    <div
                      key={item.id}
                      draggable={isUsingQueue}
                      onDragStart={() => {
                        if (isUsingQueue) setDragIndex(idx);
                      }}
                      onDragOver={(e) => {
                        if (!isUsingQueue || dragIndex === null) return;
                        e.preventDefault();
                        setDragOverIndex(idx);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (isUsingQueue && dragIndex !== null && dragIndex !== idx) {
                          onReorderQueue(dragIndex, idx);
                        }
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      className={`group flex items-start gap-2 rounded-xl border p-1.5 transition-colors ${
                        dragOverIndex === idx && dragIndex !== idx
                          ? 'border-[#A52A2A] bg-[#FAF1F1]'
                          : 'border-transparent hover:bg-[#F5F5F7]'
                      }`}
                    >
                      {isUsingQueue && (
                        <div
                          aria-hidden="true"
                          className="mt-5 shrink-0 cursor-grab text-[#C7C7CC] group-hover:text-[#6E6E73]"
                        >
                          <GripVertical className="h-4 w-4" />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => onPlayVideo(item)}
                        className="w-24 sm:w-28 shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A]"
                        aria-label={`Play ${item.title}`}
                      >
                        <VideoThumbnail
                          src={item.thumbnail}
                          alt={item.title}
                          duration={item.duration}
                        />
                      </button>

                      <div className="min-w-0 flex-1 py-0.5">
                        <button
                          type="button"
                          onClick={() => onPlayVideo(item)}
                          className="text-left focus-visible:outline-none focus-visible:underline"
                        >
                          <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-[#1D1D1F] group-hover:text-[#A52A2A] transition-colors">
                            {item.title}
                          </h3>
                        </button>
                        <p className="mt-0.5 truncate text-xs text-[#6E6E73]">{item.channel}</p>

                        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-[#6E6E73]">
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyVideoUrl(item.id, 'Copied link to clipboard.')
                            }
                            aria-label={`Copy link for ${item.title}`}
                            className="inline-flex items-center gap-1 hover:text-[#1D1D1F] transition-colors"
                          >
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            <span>Copy</span>
                          </button>

                          {!isUsingQueue ? (
                            <button
                              type="button"
                              onClick={() => onAddToQueue(item)}
                              className="inline-flex items-center gap-1 hover:text-[#1D1D1F] transition-colors"
                            >
                              <ListPlus className="h-3 w-3" aria-hidden="true" />
                              <span>Queue</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setQueueItemToRemove(item)}
                              aria-label={`Remove ${item.title} from queue`}
                              className="inline-flex items-center gap-1 hover:text-[#A52A2A] transition-colors"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Floating split quick switch to Audio Card or Bottom Bar */}
      <div
        role="group"
        aria-label="Switch to audio mode"
        className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-30 inline-flex items-center rounded-full bg-[#A52A2A] p-1 text-white shadow-lg shadow-[#A52A2A]/30"
      >
        <button
          type="button"
          onClick={() => onSwitchToAudio(video, currentTime, 'card')}
          aria-label="Open as Audio Card"
          title="Open Audio Card"
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold text-white hover:bg-white/15 active:bg-white/25 transition-colors"
        >
          <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Audio Card</span>
        </button>
        <span className="h-5 w-px bg-white/25 shrink-0" aria-hidden="true" />
        <button
          type="button"
          onClick={() => onSwitchToAudio(video, currentTime, 'bar')}
          aria-label="Minimize to Bottom Audio Bar"
          title="Switch to Bottom Audio Bar"
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold text-white hover:bg-white/15 active:bg-white/25 transition-colors"
        >
          <PanelBottom className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Bottom Bar</span>
        </button>
      </div>

      <ConfirmDialog
        isOpen={queueItemToRemove !== null}
        title="Remove item from queue?"
        body={
          queueItemToRemove
            ? `"${queueItemToRemove.title}" will be removed from your Up Next queue.`
            : ''
        }
        confirmLabel="Remove"
        onConfirm={() => {
          if (queueItemToRemove) {
            onRemoveFromQueue(queueItemToRemove.id);
          }
          setQueueItemToRemove(null);
        }}
        onCancel={() => setQueueItemToRemove(null)}
      />
    </section>
  );
}
