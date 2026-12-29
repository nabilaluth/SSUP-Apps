import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Bookmark,
  BookmarkCheck,
  Check,
  ExternalLink,
  Headphones,
  ListPlus,
  Loader2,
  Mic2,
  Play,
  Pause,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  PLAYBACK_RATES,
  type PlayerPreferences,
  type SortOption,
  type VideoItem,
} from '../types/video';
import {
  findActiveLyricIndex,
  formatDuration,
  getSafeThumbnailUrl,
  sortVideos,
  type LyricLine,
} from '../utils/youtube';

interface MusicPodcastViewProps {
  items: VideoItem[];
  linkedAudioItems: VideoItem[];
  currentTrack: VideoItem | null;
  isPlaying: boolean;
  isMuted: boolean;
  currentTime: number;
  duration: number;
  bookmarks: VideoItem[];
  queue: VideoItem[];
  preferences: PlayerPreferences;
  onPlayAudio: (video: VideoItem) => void;
  onSeek: (seconds: number) => void;
  onTogglePlayPause: () => void;
  onToggleMute: () => void;
  onVolumeChange: (volume: number) => void;
  onStop?: () => void;
  onPlayPrev: () => void;
  onPlayNext: () => void;
  onSwitchToVideo: (video: VideoItem) => void;
  onToggleSave: (video: VideoItem) => void;
  onAddToQueue: (video: VideoItem) => void;
  onUpdatePreferences: (patch: Partial<PlayerPreferences>) => void;
}

interface LyricsState {
  loading: boolean;
  lines: LyricLine[];
  synced: boolean;
  source: 'lrclib' | 'youtube' | 'lyricsovh' | 'none';
  matchedTrack?: string;
  unavailableReason?: string;
  availableLanguages: Array<{ code: string; name: string }>;
}

export function MusicPodcastView({
  items,
  linkedAudioItems,
  currentTrack,
  isPlaying,
  isMuted,
  currentTime,
  duration,
  bookmarks,
  queue,
  preferences,
  onPlayAudio,
  onSeek,
  onTogglePlayPause,
  onToggleMute,
  onVolumeChange,
  onStop,
  onPlayPrev,
  onPlayNext,
  onSwitchToVideo,
  onToggleSave,
  onAddToQueue,
  onUpdatePreferences,
}: MusicPodcastViewProps) {
  const [filter, setFilter] = useState<'all' | 'music' | 'podcast'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [dragSeek, setDragSeek] = useState<number | null>(null);
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [showLyrics, setShowLyrics] = useState(true);
  const [lyricsSourcePref, setLyricsSourcePref] = useState<'auto' | 'youtube'>('auto');
  const [lyricsLang, setLyricsLang] = useState('en');
  const [lyrics, setLyrics] = useState<LyricsState>({
    loading: false,
    lines: [],
    synced: false,
    source: 'none',
    availableLanguages: [],
  });
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  const combinedItems = useMemo(
    () =>
      [...linkedAudioItems, ...items].filter(
        (item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx
      ),
    [linkedAudioItems, items]
  );

  const filteredItems = useMemo(() => {
    const base = combinedItems.filter((item) => {
      if (filter === 'all') return true;
      return (
        item.mediaFormat === filter ||
        (filter === 'music' ? item.category === 'Music' : item.category === 'Podcasts')
      );
    });
    return sortVideos(base, sortBy);
  }, [combinedItems, filter, sortBy]);

  const spotlight = currentTrack ?? null;
  const isSpotlightActive = Boolean(spotlight);
  const isLive = Boolean(spotlight && spotlight.duration.toUpperCase() === 'LIVE');
  const effectiveDuration =
    spotlight && !isLive
      ? duration > 0
        ? duration
        : spotlight.durationSeconds ?? 0
      : 0;
  const displayedTime = isSpotlightActive
    ? dragSeek !== null
      ? dragSeek
      : currentTime
    : 0;

  useEffect(() => {
    setDragSeek(null);
  }, [spotlight?.id]);

  // Close popup on Escape key
  useEffect(() => {
    if (!isPopupOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPopupOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPopupOpen]);

  // Fetch synced lyrics (LRCLIB) or YouTube subtitles/captions when popup is open
  useEffect(() => {
    if (!spotlight || !showLyrics || !isPopupOpen) return;
    let cancelled = false;
    setLyrics((prev) => ({ ...prev, loading: true, unavailableReason: undefined }));

    const params = new URLSearchParams({
      videoId: spotlight.id,
      title: spotlight.title,
      artist: spotlight.channel,
      lang: lyricsLang,
    });
    if (lyricsSourcePref === 'youtube' || spotlight.mediaFormat === 'podcast') {
      params.set('source', 'youtube');
    }

    fetch(`/api/lyrics?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (!data || !Array.isArray(data.lines)) {
          setLyrics({
            loading: false,
            lines: [],
            synced: false,
            source: 'none',
            availableLanguages: [],
            unavailableReason: 'Could not load lyrics or subtitles for this track right now.',
          });
          return;
        }
        setLyrics({
          loading: false,
          lines: data.lines as LyricLine[],
          synced: Boolean(data.synced),
          source: (data.source as 'lrclib' | 'youtube' | 'lyricsovh' | 'none') ?? 'none',
          matchedTrack: typeof data.matchedTrack === 'string' ? data.matchedTrack : undefined,
          unavailableReason:
            typeof data.unavailableReason === 'string' ? data.unavailableReason : undefined,
          availableLanguages: Array.isArray(data.availableLanguages)
            ? data.availableLanguages
            : [],
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLyrics({
            loading: false,
            lines: [],
            synced: false,
            source: 'none',
            availableLanguages: [],
            unavailableReason: 'Could not reach lyrics service right now.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [spotlight?.id, spotlight?.title, spotlight?.channel, showLyrics, isPopupOpen, lyricsSourcePref, lyricsLang]);

  const activeLyricIdx = useMemo(() => {
    if (!isSpotlightActive || !lyrics.synced) return -1;
    return findActiveLyricIndex(lyrics.lines, displayedTime);
  }, [isSpotlightActive, lyrics.synced, lyrics.lines, displayedTime]);

  useEffect(() => {
    if (activeLyricIdx >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeLyricIdx]);

  const commitSeek = (seconds: number) => {
    setDragSeek(null);
    if (!spotlight) return;
    onSeek(seconds);
  };

  const handleOpenAudio = (item: VideoItem) => {
    onPlayAudio(item);
    setIsPopupOpen(true);
  };

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 pb-28">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-black/[0.08] pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F] sm:text-3xl">
            Music &amp; Podcasts
          </h1>
          <p className="mt-1 text-sm text-[#6E6E73]">
            Click any track to open the audio player pop-up with synced lyrics &amp; subtitles.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Audio format filter"
          className="inline-flex items-center gap-1 rounded-lg bg-[#F5F5F7] p-1 border border-black/[0.07]"
        >
          {[
            { id: 'all', label: 'All Audio' },
            { id: 'music', label: 'Music' },
            { id: 'podcast', label: 'Podcasts' },
          ].map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id as 'all' | 'music' | 'podcast')}
                className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#A52A2A] text-white shadow-xs'
                    : 'text-[#48484A] hover:text-[#1D1D1F]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Square Album & Podcast Shelf */}
      <div className="mt-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold tracking-tight text-[#1D1D1F]">
            {filter === 'music'
              ? 'Music & Live Radio'
              : filter === 'podcast'
              ? 'Podcasts & Deep Dives'
              : 'Audio Library'}
          </h2>
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1.5 shadow-xs">
            <ArrowUpDown className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
            <label htmlFor="audio-sort-select" className="sr-only">
              Sort audio items
            </label>
            <select
              id="audio-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="bg-transparent text-xs font-medium text-[#1D1D1F] focus:outline-none cursor-pointer"
            >
              <option value="default">Sort: Default</option>
              <option value="views">Most Viewed</option>
              <option value="longest">Longest</option>
              <option value="shortest">Shortest</option>
              <option value="title">Title A–Z</option>
            </select>
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.14] bg-white py-16 text-center">
            <Headphones className="h-10 w-10 text-[#86868B]" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-[#1D1D1F]">No audio items in this filter</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filteredItems.map((item) => {
              const isActive = currentTrack?.id === item.id;
              const isSaved = bookmarks.some((b) => b.id === item.id);
              const isQueued = queue.some((q) => q.id === item.id);

              return (
                <article key={item.id} className="group flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleOpenAudio(item)}
                    className={`relative aspect-square w-full overflow-hidden rounded-xl border bg-[#F5F5F7] text-left shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A] transition-all ${
                      isActive
                        ? 'border-[#A52A2A] ring-2 ring-[#A52A2A]/20'
                        : 'border-black/[0.07] group-hover:shadow-md'
                    }`}
                    aria-label={`Play audio ${item.title}`}
                  >
                    <img
                      src={getSafeThumbnailUrl(item.coverArt || item.thumbnail)}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                    <span
                      aria-hidden="true"
                      className={`absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#A52A2A] text-white shadow-lg transition-opacity ${
                        isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {isActive && isPlaying ? (
                        <Pause className="h-4 w-4 fill-current" />
                      ) : (
                        <Play className="h-4 w-4 fill-current ml-0.5" />
                      )}
                    </span>
                  </button>

                  <div className="min-w-0 space-y-0.5 px-0.5">
                    <button
                      type="button"
                      onClick={() => handleOpenAudio(item)}
                      className="block w-full text-left"
                    >
                      <h3
                        className={`line-clamp-2 text-sm font-semibold leading-snug transition-colors ${
                          isActive ? 'text-[#A52A2A]' : 'text-[#1D1D1F] group-hover:text-[#A52A2A]'
                        }`}
                      >
                        {item.title}
                      </h3>
                    </button>
                    <p className="truncate text-xs text-[#6E6E73]">
                      {item.channel} · <span className="tabular-nums">{item.duration}</span>
                    </p>
                    <div className="flex items-center gap-3 pt-1 text-[11px] text-[#6E6E73]">
                      <button
                        type="button"
                        onClick={() => onAddToQueue(item)}
                        aria-label={
                          isQueued ? `Remove ${item.title} from queue` : `Add ${item.title} to queue`
                        }
                        title={isQueued ? 'Click to remove from queue' : 'Add to queue'}
                        className={`inline-flex items-center gap-1 hover:text-[#1D1D1F] ${
                          isQueued ? 'text-[#A52A2A] font-medium hover:text-[#7A1C1C]' : ''
                        }`}
                      >
                        {isQueued ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{isQueued ? 'Queued' : 'Queue'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSave(item)}
                        className={`inline-flex items-center gap-1 hover:text-[#1D1D1F] ${
                          isSaved ? 'text-[#A52A2A] font-medium' : ''
                        }`}
                      >
                        {isSaved ? (
                          <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{isSaved ? 'Saved' : 'Save'}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Pop-up Audio Player Modal */}
      {isPopupOpen && spotlight && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Now playing: ${spotlight.title}`}
          onClick={() => setIsPopupOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-black/[0.1] bg-white p-5 shadow-2xl sm:p-7"
          >
            <button
              type="button"
              onClick={() => setIsPopupOpen(false)}
              aria-label="Close audio player pop-up"
              className="absolute right-4 top-4 rounded-full p-2 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-[220px_minmax(0,1fr)] md:items-center">
              <div className="mx-auto w-48 sm:w-56 md:mx-0">
                <div className="aspect-square w-full overflow-hidden rounded-2xl border border-black/[0.08] bg-[#F5F5F7] shadow-lg shadow-black/10">
                  <img
                    src={getSafeThumbnailUrl(spotlight.coverArt || spotlight.thumbnail)}
                    alt={spotlight.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 pr-6">
                <p className="text-xs font-semibold tracking-wide text-[#A52A2A]">
                  {spotlight.mediaFormat === 'podcast' ? 'Podcast Episode' : 'Now Listening'} · Ad-Free Audio
                </p>
                <h2 className="text-xl font-bold tracking-tight text-[#1D1D1F] sm:text-2xl text-balance">
                  {spotlight.title}
                </h2>
                <p className="text-sm text-[#48484A]">
                  <span className="font-semibold text-[#1D1D1F]">{spotlight.channel}</span>
                  <span aria-hidden="true" className="mx-2 text-[#C7C7CC]">·</span>
                  <span className="tabular-nums">{spotlight.duration}</span>
                  <span aria-hidden="true" className="mx-2 text-[#C7C7CC]">·</span>
                  <span>{spotlight.category}</span>
                </p>

                {/* Timeline Scrubber */}
                <div className="mt-1 space-y-1.5">
                  {isLive ? (
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#A52A2A]">
                      <span className="h-2 w-2 rounded-full bg-[#A52A2A]" aria-hidden="true" />
                      <span>LIVE Broadcast</span>
                    </div>
                  ) : effectiveDuration > 0 ? (
                    <>
                      <input
                        type="range"
                        min={0}
                        max={Math.floor(effectiveDuration)}
                        step={1}
                        value={Math.min(Math.floor(displayedTime), Math.floor(effectiveDuration))}
                        aria-label="Scrub audio timeline"
                        onChange={(e) => setDragSeek(Number(e.target.value))}
                        onMouseUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
                        onTouchEnd={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
                        onKeyUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
                        className="h-2 w-full cursor-pointer appearance-none rounded-full bg-black/[0.1] accent-[#A52A2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A]/30"
                      />
                      <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#6E6E73]">
                        <span>{formatDuration(displayedTime)}</span>
                        <span>-{formatDuration(Math.max(0, effectiveDuration - displayedTime))}</span>
                        <span>{formatDuration(effectiveDuration)}</span>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-[#86868B]">Press play to enable timeline scrubbing.</p>
                  )}
                </div>

                {/* Transport controls */}
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdatePreferences({ shuffleQueue: !preferences.shuffleQueue })}
                    aria-pressed={preferences.shuffleQueue}
                    aria-label="Toggle shuffle"
                    className={`rounded-full p-2 transition-colors ${
                      preferences.shuffleQueue
                        ? 'bg-[#A52A2A]/12 text-[#A52A2A]'
                        : 'text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <Shuffle className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={onPlayPrev}
                    aria-label="Previous track"
                    className="rounded-full p-2 text-[#48484A] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
                  >
                    <SkipBack className="h-5 w-5 fill-current" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={onTogglePlayPause}
                    aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#A52A2A] text-white hover:bg-[#8B2020] transition-colors shadow-lg shadow-[#A52A2A]/25"
                  >
                    {isPlaying ? (
                      <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
                    ) : (
                      <Play className="h-5 w-5 fill-current ml-0.5" aria-hidden="true" />
                    )}
                  </button>

                  {onStop && (
                    <button
                      type="button"
                      onClick={() => {
                        onStop();
                        setIsPopupOpen(false);
                      }}
                      aria-label="Stop audio"
                      title="Stop"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.1] bg-white text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors shadow-xs"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onPlayNext}
                    aria-label="Next track"
                    className="rounded-full p-2 text-[#48484A] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
                  >
                    <SkipForward className="h-5 w-5 fill-current" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdatePreferences({ loopVideo: !preferences.loopVideo })}
                    aria-pressed={preferences.loopVideo}
                    aria-label="Toggle repeat"
                    className={`rounded-full p-2 transition-colors ${
                      preferences.loopVideo
                        ? 'bg-[#A52A2A]/12 text-[#A52A2A]'
                        : 'text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <Repeat className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div className="h-5 w-px bg-black/[0.1] mx-0.5 hidden sm:block" aria-hidden="true" />

                  <select
                    aria-label="Playback speed"
                    value={preferences.playbackRate}
                    onChange={(e) => onUpdatePreferences({ playbackRate: Number(e.target.value) })}
                    className="rounded-lg border border-black/[0.1] bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-[#1D1D1F] focus:border-[#A52A2A] focus:outline-none shadow-xs"
                  >
                    {PLAYBACK_RATES.map((rate) => (
                      <option key={rate} value={rate}>
                        {rate}x
                      </option>
                    ))}
                  </select>

                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-2 py-1.5 shadow-xs">
                    <button
                      type="button"
                      onClick={onToggleMute}
                      aria-label={isMuted || preferences.volume === 0 ? 'Unmute audio' : 'Mute audio'}
                      className="text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                    >
                      {isMuted || preferences.volume === 0 ? (
                        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={isMuted ? 0 : preferences.volume}
                      aria-label="Audio volume"
                      onChange={(e) => onVolumeChange(Number(e.target.value))}
                      className="h-1.5 w-16 cursor-pointer appearance-none rounded-full bg-black/[0.12] accent-[#A52A2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A]/30"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowLyrics((prev) => !prev)}
                    aria-pressed={showLyrics}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors shadow-xs ${
                      showLyrics
                        ? 'border-[#A52A2A]/40 bg-[#FAF1F1] text-[#A52A2A]'
                        : 'border-black/[0.1] bg-white text-[#1D1D1F] hover:border-[#A52A2A] hover:text-[#A52A2A]'
                    }`}
                  >
                    <Mic2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Lyrics</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPopupOpen(false);
                      onSwitchToVideo(spotlight);
                    }}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-black/[0.1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1D1D1F] hover:border-[#A52A2A] hover:text-[#A52A2A] transition-colors shadow-xs"
                  >
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Watch Video</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Lyrics & Subtitles inside Pop-up */}
            {showLyrics && (
              <div className="mt-6 rounded-xl border border-black/[0.08] bg-[#FBFBFD] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.07] pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#1D1D1F]">Lyrics &amp; Subtitles</h3>
                    <p className="mt-0.5 text-xs text-[#6E6E73]">
                      {lyrics.loading
                        ? 'Searching synced lyrics, YouTube subtitles, and web sources...'
                        : lyrics.lines.length > 0
                        ? lyrics.source === 'lrclib'
                          ? `${lyrics.synced ? 'Synced lyrics' : 'Lyrics'} via LRCLIB${
                              lyrics.matchedTrack ? ` · ${lyrics.matchedTrack}` : ''
                            }`
                          : lyrics.source === 'lyricsovh'
                          ? `Lyrics via Lyrics.ovh${lyrics.matchedTrack ? ` · ${lyrics.matchedTrack}` : ''}`
                          : `Subtitles via YouTube (${lyricsLang.toUpperCase()})`
                        : 'Automatic lyrics lookup & YouTube subtitle fallback'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Lyrics source"
                      value={lyricsSourcePref}
                      onChange={(e) => setLyricsSourcePref(e.target.value as 'auto' | 'youtube')}
                      className="rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-xs text-[#1D1D1F] focus:border-[#A52A2A] focus:outline-none"
                    >
                      <option value="auto">Auto (Lyrics + YT + Web)</option>
                      <option value="youtube">YouTube Subtitles</option>
                    </select>

                    {lyrics.availableLanguages.length > 1 && (
                      <select
                        aria-label="Subtitle language"
                        value={lyricsLang}
                        onChange={(e) => setLyricsLang(e.target.value)}
                        className="rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-xs text-[#1D1D1F] focus:border-[#A52A2A] focus:outline-none"
                      >
                        {lyrics.availableLanguages.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <a
                      href={`https://www.google.com/search?q=${encodeURIComponent(
                        `${spotlight.title} ${spotlight.channel} lyrics`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-xs font-medium text-[#1D1D1F] hover:border-[#A52A2A] hover:text-[#A52A2A] transition-colors"
                    >
                      <span>Google</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>

                <div className="mt-3 max-h-60 overflow-y-auto pr-2">
                  {lyrics.loading ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#6E6E73]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#A52A2A]" aria-hidden="true" />
                      <span>Loading lyrics &amp; subtitles...</span>
                    </div>
                  ) : lyrics.lines.length === 0 ? (
                    <div className="py-6 text-center space-y-2">
                      <p className="text-xs text-[#6E6E73]">
                        {lyrics.unavailableReason ||
                          'No lyrics or subtitles found for this track.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {lyrics.lines.map((line, idx) => {
                        const isActiveLine = idx === activeLyricIdx;
                        const canSeek = lyrics.synced && line.start >= 0;
                        return canSeek ? (
                          <button
                            key={`${idx}-${line.start}`}
                            ref={isActiveLine ? activeLineRef : undefined}
                            type="button"
                            onClick={() => commitSeek(line.start)}
                            className={`flex w-full items-baseline gap-3 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                              isActiveLine
                                ? 'bg-[#FAF1F1] text-[#A52A2A] font-bold'
                                : 'text-[#48484A] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                            }`}
                          >
                            <span className="w-11 shrink-0 font-mono text-[11px] tabular-nums text-[#86868B]">
                              {formatDuration(line.start)}
                            </span>
                            <span className="text-sm leading-relaxed">{line.text}</span>
                          </button>
                        ) : (
                          <p
                            key={idx}
                            className="px-2.5 py-1 text-sm leading-relaxed text-[#48484A]"
                          >
                            {line.text}
                          </p>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
