import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BadgeCheck,
  Bookmark,
  BookmarkCheck,
  Check,
  Headphones,
  Heart,
  ListMusic,
  ListPlus,
  Maximize2,
  Mic2,
  Minimize2,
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
  formatDuration,
  getSafeThumbnailUrl,
  sortVideos,
} from '../utils/youtube';
import { LyricsPanel } from './LyricsPanel';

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
  isPopupOpen: boolean;
  onSetPopupOpen: (open: boolean) => void;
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
  musicSearchQuery?: string;
  musicSearchResults?: VideoItem[] | null;
  isMusicSearching?: boolean;
  musicSearchError?: string;
  onMusicSearch?: (query: string, type: 'all' | 'music' | 'podcast') => void;
  onClearMusicSearch?: () => void;
  onClearSearchInput?: () => void;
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
  isPopupOpen,
  onSetPopupOpen,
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
  musicSearchQuery = '',
  musicSearchResults = null,
  isMusicSearching = false,
  musicSearchError = '',
  onMusicSearch,
  onClearMusicSearch,
  onClearSearchInput,
}: MusicPodcastViewProps) {
  const [filter, setFilter] = useState<'all' | 'music' | 'podcast'>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [lyricsOnly, setLyricsOnly] = useState(false);
  const [dragSeek, setDragSeek] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'lyrics' | 'queue'>('lyrics');
  const [isLyricsExpanded, setIsLyricsExpanded] = useState(false);

  const MUSIC_GENRES: Array<{ id: string; label: string; query: string; type: 'music' | 'podcast' }> = [
    { id: 'All', label: 'All', query: '', type: 'music' },
    { id: 'Pop', label: 'Pop', query: 'pop hits official audio', type: 'music' },
    { id: 'Indo', label: 'Indo', query: 'lagu indonesia populer', type: 'music' },
    { id: 'K-Pop', label: 'K-Pop', query: 'kpop hits official audio', type: 'music' },
    { id: 'Indie', label: 'Indie', query: 'indie music official audio', type: 'music' },
    { id: 'Rock', label: 'Rock', query: 'rock classics official audio', type: 'music' },
    { id: 'R&B', label: 'R&B', query: 'rnb soul official audio', type: 'music' },
    { id: 'Hip-Hop', label: 'Hip-Hop', query: 'hip hop official audio', type: 'music' },
    { id: 'Lo-fi', label: 'Lo-fi', query: 'lofi chill beats', type: 'music' },
    { id: 'Jazz', label: 'Jazz', query: 'jazz music official audio', type: 'music' },
    { id: 'Acoustic', label: 'Acoustic', query: 'acoustic covers official audio', type: 'music' },
    { id: 'Classical', label: 'Classical', query: 'classical music piano', type: 'music' },
    { id: 'Podcast', label: 'Podcast', query: 'popular podcast full episode', type: 'podcast' },
  ];

  const combinedItems = useMemo(
    () =>
      [...linkedAudioItems, ...items].filter(
        (item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx
      ),
    [linkedAudioItems, items]
  );

  const filteredItems = useMemo(() => {
    const sourcePool = musicSearchResults !== null ? musicSearchResults : combinedItems;
    const base = sourcePool.filter((item) => {
      if (lyricsOnly && !item.hasLyrics) return false;
      if (filter === 'all') return true;
      return (
        item.mediaFormat === filter ||
        (filter === 'music' ? item.category === 'Music' : item.category === 'Podcasts')
      );
    });
    return sortBy === 'default' ? base : sortVideos(base, sortBy);
  }, [musicSearchResults, combinedItems, filter, sortBy, lyricsOnly]);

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

  // Close popup on Escape key (collapse expanded lyrics first)
  useEffect(() => {
    if (!isPopupOpen) {
      setIsLyricsExpanded(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isLyricsExpanded) setIsLyricsExpanded(false);
        else onSetPopupOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPopupOpen, isLyricsExpanded, onSetPopupOpen]);

  // Reset lyrics filter when a new search runs
  useEffect(() => {
    setLyricsOnly(false);
    if (!musicSearchQuery) {
      setSelectedGenre('All');
    }
  }, [musicSearchQuery]);

  const commitSeek = (seconds: number) => {
    setDragSeek(null);
    if (!spotlight) return;
    onSeek(seconds);
  };

  const handleOpenAudio = (item: VideoItem) => {
    onPlayAudio(item);
  };

  const lyricsMatchCount = useMemo(() => {
    const pool = musicSearchResults !== null ? musicSearchResults : combinedItems;
    return pool.filter((item) => {
      if (filter !== 'all') {
        const matchesType =
          item.mediaFormat === filter ||
          (filter === 'music' ? item.category === 'Music' : item.category === 'Podcasts');
        if (!matchesType) return false;
      }
      return Boolean(item.hasLyrics);
    }).length;
  }, [musicSearchResults, combinedItems, filter]);

  return (
    <section className="mx-auto max-w-[1440px] space-y-6 px-4 py-5 sm:px-6 lg:px-8 pb-16">
      {/* YouTube Music–style Genre Chips (matches Home category chip row) */}
      <div
        role="tablist"
        aria-label="Music and podcast genres"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
      >
        {MUSIC_GENRES.map((genre) => {
          const active = selectedGenre === genre.id;
          return (
            <button
              key={genre.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSelectedGenre(genre.id);
                onClearSearchInput?.();
                if (genre.id === 'All') {
                  setFilter('all');
                  onClearMusicSearch?.();
                  return;
                }
                setFilter(genre.type);
                onMusicSearch?.(genre.query, genre.type);
              }}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#A52A2A] text-white shadow-xs'
                  : 'bg-[#F5F5F7] text-[#48484A] hover:bg-black/[0.08] hover:text-[#1D1D1F]'
              }`}
            >
              {genre.label}
            </button>
          );
        })}
      </div>

      {musicSearchError && (
        <p role="alert" className="text-xs text-amber-800">
          {musicSearchError}
        </p>
      )}

      {/* Clean Header & Controls Row matching Home */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-[#1D1D1F] sm:text-xl">
              Music &amp; Podcasts
            </h1>
            <div
              role="tablist"
              aria-label="Audio format filter"
              className="inline-flex items-center gap-1 rounded-lg bg-[#F5F5F7] p-0.5 border border-black/[0.07]"
            >
              {[
                { id: 'all', label: 'All' },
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
                    onClick={() => {
                      const nextFilter = tab.id as 'all' | 'music' | 'podcast';
                      setFilter(nextFilter);
                      if (musicSearchQuery) {
                        onMusicSearch?.(musicSearchQuery, nextFilter);
                      }
                    }}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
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
            {isMusicSearching && (
              <span className="text-xs text-[#86868B]">Searching...</span>
            )}
            {musicSearchResults !== null && !isMusicSearching && onClearMusicSearch && (
              <button
                type="button"
                onClick={() => {
                  setSelectedGenre('All');
                  onClearMusicSearch();
                }}
                className="text-xs font-semibold text-[#A52A2A] hover:underline whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filter !== 'podcast' && (
              <button
                type="button"
                onClick={() => setLyricsOnly((prev) => !prev)}
                aria-pressed={lyricsOnly}
                title={
                  lyricsMatchCount > 0
                    ? `${lyricsMatchCount} tracks with verified lyrics`
                    : 'Filter tracks with verified lyrics'
                }
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-colors ${
                  lyricsOnly
                    ? 'border-[#A52A2A] bg-[#A52A2A] text-white'
                    : 'border-black/[0.1] bg-white text-[#48484A] hover:bg-[#F5F5F7] hover:text-[#1D1D1F]'
                }`}
              >
                <Mic2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  With Lyrics{lyricsMatchCount > 0 ? ` (${lyricsMatchCount})` : ''}
                </span>
              </button>
            )}
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1.5 shadow-xs">
              <ArrowUpDown className="h-3.5 w-3.5 text-[#A52A2A] shrink-0" aria-hidden="true" />
              <label htmlFor="audio-sort-select" className="sr-only">
                Sort audio items
              </label>
              <select
                id="audio-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="bg-transparent text-xs font-medium text-[#1D1D1F] focus:outline-none cursor-pointer"
              >
                <option value="default">Sort: Best Match</option>
                <option value="views">Most Viewed</option>
                <option value="longest">Longest</option>
                <option value="shortest">Shortest</option>
                <option value="title">Title A–Z</option>
              </select>
            </div>
          </div>
        </div>

        {isMusicSearching ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div key={idx} className="space-y-2 animate-pulse">
                <div className="aspect-square w-full rounded-xl bg-black/[0.06]" />
                <div className="h-3.5 w-4/5 rounded bg-black/[0.06]" />
                <div className="h-3 w-1/2 rounded bg-black/[0.04]" />
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.14] bg-white py-14 px-4 text-center">
            <Headphones className="h-9 w-9 text-[#86868B]" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-[#1D1D1F]">
              {lyricsOnly
                ? musicSearchResults === null
                  ? 'Search a song or pick a genre to filter tracks with confirmed lyrics.'
                  : 'No confirmed lyrics tracks in this batch.'
                : 'No audio items in this filter'}
            </p>
            {lyricsOnly && (
              <button
                type="button"
                onClick={() => setLyricsOnly(false)}
                className="mt-3 text-xs font-semibold text-[#A52A2A] hover:underline"
              >
                Show all tracks
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filteredItems.map((item) => {
              const isActive = currentTrack?.id === item.id;
              const isSaved = bookmarks.some((b) => b.id === item.id);
              const isQueued = queue.some((q) => q.id === item.id);

              return (
                <article key={item.id} className="group flex flex-col gap-2">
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
                      className={`absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-[#A52A2A] text-white shadow-lg transition-opacity ${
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
                        className={`line-clamp-2 text-[13px] sm:text-sm font-semibold leading-snug transition-colors ${
                          isActive ? 'text-[#A52A2A]' : 'text-[#1D1D1F] group-hover:text-[#A52A2A]'
                        }`}
                      >
                        {item.title}
                      </h3>
                    </button>
                    <p className="flex items-center gap-1 truncate text-[11px] sm:text-xs text-[#6E6E73]">
                      <span className="truncate">{item.channel}</span>
                      {(item.isOfficialArtist || item.isVerified) && (
                        <BadgeCheck
                          className="h-3.5 w-3.5 shrink-0 text-[#A52A2A]"
                          aria-label={item.isOfficialArtist ? 'Official Artist' : 'Verified'}
                        />
                      )}
                      {item.isTopicTrack && (
                        <span className="shrink-0 text-[#A52A2A] font-medium">· Topic</span>
                      )}
                      <span className="shrink-0 tabular-nums">· {item.duration}</span>
                    </p>
                    {(item.hasSyncedLyrics || item.hasLyrics) && (
                      <p className="flex items-center gap-1 text-[11px] font-medium text-[#A52A2A]">
                        <Mic2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{item.hasSyncedLyrics ? 'Synced Lyrics' : 'Lyrics available'}</span>
                      </p>
                    )}
                    <div className="flex items-center gap-3 pt-0.5 text-[11px] text-[#6E6E73]">
                      <button
                        type="button"
                        onClick={() => onAddToQueue(item)}
                        aria-label={
                          isQueued ? `Remove ${item.title} from queue` : `Add ${item.title} to queue`
                        }
                        title={isQueued ? 'Click to remove from queue' : 'Add to queue'}
                        className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-[#1D1D1F] ${
                          isQueued ? 'text-[#A52A2A] font-medium hover:text-[#7A1C1C]' : ''
                        }`}
                      >
                        {isQueued ? (
                          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <ListPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{isQueued ? 'Queued' : 'Queue'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSave(item)}
                        className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-[#1D1D1F] ${
                          isSaved ? 'text-[#A52A2A] font-medium' : ''
                        }`}
                      >
                        {isSaved ? (
                          <BookmarkCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Bookmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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

      {/* Pop-up Player Modal: compact 2-col card on phone landscape/desktop + Spotify-style expandable lyrics on mobile portrait */}
      {isPopupOpen && spotlight && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`ssup audio player: ${spotlight.title}`}
          onClick={() => onSetPopupOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-md p-0 sm:p-3.5 md:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex flex-col w-full max-w-5xl max-h-[92dvh] sm:max-h-[90dvh] md:max-h-[88vh] overflow-hidden rounded-t-3xl sm:rounded-3xl border border-black/[0.1] bg-white shadow-2xl"
          >
            {/* Dedicated Top Header Bar */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.07] bg-white/95 px-4 sm:px-5 py-2.5 sm:py-3">
              <div className="min-w-0">
                {isLyricsExpanded ? (
                  <>
                    <p className="truncate text-xs font-bold text-[#1D1D1F]">{spotlight.title}</p>
                    <p className="truncate text-[11px] text-[#6E6E73]">{spotlight.channel}</p>
                  </>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <Heart
                      className="h-4 w-4 shrink-0 fill-[#A52A2A] text-[#A52A2A]"
                      aria-hidden="true"
                    />
                    <span className="font-brand text-[16px] font-extrabold leading-none text-[#1D1D1F]">
                      ssup
                    </span>
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {isLyricsExpanded && (
                  <button
                    type="button"
                    onClick={() => setIsLyricsExpanded(false)}
                    aria-label="Collapse lyrics"
                    className="rounded-full p-1.5 text-[#6E6E73] hover:bg-black/[0.07] hover:text-[#1D1D1F] transition-colors"
                  >
                    <Minimize2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsLyricsExpanded(false);
                    onSetPopupOpen(false);
                  }}
                  aria-label="Close audio player pop-up"
                  className="rounded-full p-1.5 text-[#6E6E73] hover:bg-black/[0.07] hover:text-[#1D1D1F] transition-colors"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Body: scrollable mobile portrait OR compact 2-column horizontal card on landscape phone / tablet / desktop */}
            <div className="flex-1 min-h-0 overflow-y-auto sm:overflow-hidden sm:grid sm:grid-cols-[260px_minmax(0,1fr)] md:grid-cols-[336px_minmax(0,1fr)]">
              {/* Left Column: Cover Art & Controls (hidden when lyrics are expanded) */}
              {!isLyricsExpanded && (
                <div className="flex flex-col justify-between gap-3 sm:gap-2.5 md:gap-4 bg-gradient-to-b from-[#FAF1F1] via-white to-[#F5F5F7] p-4 sm:p-3.5 md:p-6 border-b sm:border-b-0 sm:border-r border-black/[0.07] sm:overflow-y-auto">
                  {/* Compact side-by-side art+title on short landscape phones, stacked on portrait/desktop */}
                  <div className="flex flex-col sm:flex-row md:flex-col items-center gap-3 md:gap-3.5">
                    <div className="mx-auto sm:mx-0 md:mx-auto w-[156px] sm:w-[76px] md:w-[208px] shrink-0 aspect-square overflow-hidden rounded-2xl sm:rounded-xl md:rounded-2xl border border-black/[0.08] bg-[#F5F5F7] shadow-md md:shadow-lg shadow-black/15">
                      <img
                        src={getSafeThumbnailUrl(spotlight.coverArt || spotlight.thumbnail)}
                        alt={spotlight.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>

                    <div className="min-w-0 flex-1 text-center sm:text-left md:text-center space-y-0.5">
                      <h2 className="text-base sm:text-sm md:text-lg font-bold tracking-tight text-[#1D1D1F] line-clamp-2">
                        {spotlight.title}
                      </h2>
                      <p className="text-xs md:text-sm text-[#6E6E73] truncate">{spotlight.channel}</p>
                    </div>
                  </div>

                  <div className="space-y-2.5 md:space-y-3">
                    {/* Timeline Scrubber */}
                    {isLive ? (
                      <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#A52A2A]">
                        <span className="h-2 w-2 rounded-full bg-[#A52A2A]" aria-hidden="true" />
                        <span>LIVE Broadcast</span>
                      </div>
                    ) : effectiveDuration > 0 ? (
                      <div className="space-y-1">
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
                          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-black/[0.12] accent-[#A52A2A]"
                        />
                        <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#6E6E73]">
                          <span>{formatDuration(displayedTime)}</span>
                          <span>-{formatDuration(Math.max(0, effectiveDuration - displayedTime))}</span>
                        </div>
                      </div>
                    ) : null}

                    {/* Transport buttons */}
                    <div className="flex items-center justify-center gap-1.5 md:gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdatePreferences({ shuffleQueue: !preferences.shuffleQueue })}
                        aria-pressed={preferences.shuffleQueue}
                        aria-label="Toggle shuffle"
                        className={`rounded-full p-1.5 md:p-2 transition-colors ${
                          preferences.shuffleQueue
                            ? 'bg-[#A52A2A]/12 text-[#A52A2A]'
                            : 'text-[#6E6E73] hover:bg-black/[0.06]'
                        }`}
                      >
                        <Shuffle className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={onPlayPrev}
                        aria-label="Previous track"
                        className="rounded-full p-1.5 md:p-2 text-[#1D1D1F] hover:bg-black/[0.06]"
                      >
                        <SkipBack className="h-4 w-4 md:h-5 md:w-5 fill-current" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={onTogglePlayPause}
                        aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                        className="inline-flex h-10 w-10 md:h-12 md:w-12 items-center justify-center rounded-full bg-[#A52A2A] text-white hover:bg-[#8B2020] shadow-lg shadow-[#A52A2A]/25"
                      >
                        {isPlaying ? (
                          <Pause className="h-4 w-4 md:h-5 md:w-5 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="h-4 w-4 md:h-5 md:w-5 fill-current ml-0.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={onPlayNext}
                        aria-label="Next track"
                        className="rounded-full p-1.5 md:p-2 text-[#1D1D1F] hover:bg-black/[0.06]"
                      >
                        <SkipForward className="h-4 w-4 md:h-5 md:w-5 fill-current" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdatePreferences({ loopVideo: !preferences.loopVideo })}
                        aria-pressed={preferences.loopVideo}
                        aria-label="Toggle repeat"
                        className={`rounded-full p-1.5 md:p-2 transition-colors ${
                          preferences.loopVideo
                            ? 'bg-[#A52A2A]/12 text-[#A52A2A]'
                            : 'text-[#6E6E73] hover:bg-black/[0.06]'
                        }`}
                      >
                        <Repeat className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
                      </button>
                    </div>

                    {/* Volume + Speed */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5 flex-1">
                        <button
                          type="button"
                          onClick={onToggleMute}
                          aria-label={isMuted || preferences.volume === 0 ? 'Unmute audio' : 'Mute audio'}
                          className="text-[#6E6E73] hover:text-[#1D1D1F]"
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
                          onChange={(e) => onVolumeChange(Number(e.target.value))}
                          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-black/[0.12] accent-[#A52A2A]"
                        />
                      </div>
                      <select
                        aria-label="Playback speed"
                        value={preferences.playbackRate}
                        onChange={(e) => onUpdatePreferences({ playbackRate: Number(e.target.value) })}
                        className="rounded-lg border border-black/[0.1] bg-white px-2 py-1 font-mono text-xs tabular-nums text-[#1D1D1F] shrink-0"
                      >
                        {PLAYBACK_RATES.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}x
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsLyricsExpanded(false);
                          onSetPopupOpen(false);
                          onSwitchToVideo(spotlight);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 md:py-2 text-xs font-semibold text-[#1D1D1F] hover:border-[#A52A2A] hover:text-[#A52A2A] transition-colors"
                      >
                        <Video className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Watch Video</span>
                      </button>
                      {onStop && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsLyricsExpanded(false);
                            onStop();
                            onSetPopupOpen(false);
                          }}
                          className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 md:py-2 text-xs font-semibold text-[#6E6E73] hover:text-[#A52A2A] transition-colors"
                        >
                          <Square className="h-3 w-3 fill-current shrink-0" aria-hidden="true" />
                          <span>Stop</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Right Column / Spotify-style Expandable Lyrics Card on Mobile Portrait */}
              <div
                className={`flex flex-col min-h-0 ${
                  isLyricsExpanded
                    ? 'sm:col-span-2 h-[78dvh] sm:h-full p-4 sm:p-5 md:p-6 bg-[#FAF1F1]/40'
                    : 'm-3 sm:m-0 rounded-2xl sm:rounded-none border border-black/[0.08] sm:border-0 bg-[#FAF1F1]/65 sm:bg-white p-3.5 sm:p-4 md:p-6 max-h-[260px] sm:max-h-none sm:h-full'
                }`}
              >
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-black/[0.08] pb-2.5 sm:pb-3">
                  <div className="inline-flex items-center gap-1 rounded-xl bg-white/80 sm:bg-[#F5F5F7] p-1 border border-black/[0.07]">
                    <button
                      type="button"
                      onClick={() => setActiveTab('lyrics')}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                        activeTab === 'lyrics'
                          ? 'bg-[#A52A2A] text-white shadow-xs'
                          : 'text-[#48484A] hover:text-[#1D1D1F]'
                      }`}
                    >
                      <Mic2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Lyrics</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('queue')}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                        activeTab === 'queue'
                          ? 'bg-[#A52A2A] text-white shadow-xs'
                          : 'text-[#48484A] hover:text-[#1D1D1F]'
                      }`}
                    >
                      <ListMusic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Queue ({queue.length})</span>
                    </button>
                  </div>

                  {/* Spotify-style Expand / Collapse pill button */}
                  <button
                    type="button"
                    onClick={() => setIsLyricsExpanded((prev) => !prev)}
                    aria-label={isLyricsExpanded ? 'Collapse lyrics view' : 'Expand lyrics view'}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-black/[0.08] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#1D1D1F] hover:bg-[#A52A2A] hover:text-white transition-colors"
                  >
                    <span>{isLyricsExpanded ? 'Less' : 'More'}</span>
                    {isLyricsExpanded ? (
                      <Minimize2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <Maximize2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {activeTab === 'lyrics' ? (
                  <LyricsPanel
                    track={spotlight}
                    currentTime={displayedTime}
                    onSeek={commitSeek}
                    active={isPopupOpen && activeTab === 'lyrics'}
                    showGoogleLink
                    className="mt-3 flex-1 min-h-0"
                  />
                ) : (
                  <div className="mt-3 flex-1 overflow-y-auto pr-1.5 space-y-1.5">
                    {queue.length === 0 ? (
                      <div className="py-10 text-center space-y-2">
                        <ListMusic className="mx-auto h-8 w-8 text-[#C7C7CC]" aria-hidden="true" />
                        <p className="text-sm font-medium text-[#1D1D1F]">Your queue is empty</p>
                        <p className="text-xs text-[#6E6E73]">
                          Add tracks from the Audio Library to line them up here.
                        </p>
                      </div>
                    ) : (
                      queue.map((item) => {
                        const isCurrent = item.id === spotlight.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onPlayAudio(item)}
                            className={`flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors ${
                              isCurrent
                                ? 'bg-[#FAF1F1] ring-1 ring-[#A52A2A]/25'
                                : 'hover:bg-[#F5F5F7]'
                            }`}
                          >
                            <img
                              src={getSafeThumbnailUrl(item.coverArt || item.thumbnail)}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="h-11 w-11 shrink-0 rounded-lg object-cover border border-black/[0.06]"
                            />
                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate text-sm font-semibold ${
                                  isCurrent ? 'text-[#A52A2A]' : 'text-[#1D1D1F]'
                                }`}
                              >
                                {item.title}
                              </p>
                              <p className="truncate text-xs text-[#6E6E73]">
                                {item.channel} · {item.duration}
                              </p>
                            </div>
                            {isCurrent && (
                              <span className="shrink-0 text-[10px] font-bold uppercase text-[#A52A2A]">
                                Playing
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                {/* Compact playback strip at bottom when Lyrics are expanded */}
                {isLyricsExpanded && (
                  <div className="mt-3 flex shrink-0 items-center justify-between gap-3 border-t border-black/[0.08] pt-2.5">
                    <span className="font-mono text-[11px] tabular-nums text-[#6E6E73]">
                      {isLive ? 'LIVE' : formatDuration(displayedTime)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onPlayPrev}
                        aria-label="Previous track"
                        className="rounded-full p-1.5 text-[#1D1D1F] hover:bg-black/[0.06]"
                      >
                        <SkipBack className="h-4 w-4 fill-current" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={onTogglePlayPause}
                        aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#A52A2A] text-white hover:bg-[#8B2020]"
                      >
                        {isPlaying ? (
                          <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={onPlayNext}
                        aria-label="Next track"
                        className="rounded-full p-1.5 text-[#1D1D1F] hover:bg-black/[0.06]"
                      >
                        <SkipForward className="h-4 w-4 fill-current" aria-hidden="true" />
                      </button>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-[#6E6E73]">
                      {isLive ? '' : formatDuration(effectiveDuration)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
