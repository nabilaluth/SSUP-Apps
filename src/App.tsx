import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowUpDown,
  Heart,
  Loader2,
  Play,
  Search,
  ShieldBan,
} from 'lucide-react';
import {
  VIDEO_CATEGORIES,
  type ActiveView,
  type CustomPlaylist,
  type PlayerPreferences,
  type SortOption,
  type VideoCategory,
  type VideoItem,
} from './types/video';
import {
  CURATED_VIDEOS,
  MUSIC_ITEMS,
  PODCAST_ITEMS,
} from './data/curatedVideos';
import {
  detectPlaylistUrl,
  extractYouTubeId,
  filterVideos,
  getSafeThumbnailUrl,
  isShortUrl,
  isShortVideo,
  parseStartSeconds,
  reorderArray,
  sortVideos,
} from './utils/youtube';
import {
  loadBookmarks,
  loadHistory,
  loadPlaylists,
  loadPreferences,
  loadQueue,
  saveBookmarks,
  saveHistory,
  savePlaylists,
  savePreferences,
  saveQueue,
} from './utils/storage';
import {
  fetchLinkedYouTubeData,
  getInMemoryAccessToken,
  initYouTubeAuth,
  signInWithYouTube,
  signOutYouTube,
  type LinkedYouTubeRecommendations,
} from './services/youtubeAuth';
import { Sidebar, TopSearchBar } from './components/Sidebar';
import { VideoCard } from './components/VideoCard';
import { ContentCarousel } from './components/ContentCarousel';
import { MusicPodcastView } from './components/MusicPodcastView';
import { MiniAudioPlayer } from './components/MiniAudioPlayer';
import { WatchView } from './components/WatchView';
import { QueueView } from './components/QueueView';
import { LibraryView } from './components/LibraryView';
import { HistoryView } from './components/HistoryView';
import { BatchQueueModal } from './components/BatchQueueModal';
import { ShortcutsModal } from './components/ShortcutsModal';

export default function App() {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const videoTimeRef = useRef<number>(0);
  const audioTimeRef = useRef<number>(0);
  const libraryPoolRef = useRef<VideoItem[]>([]);

  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [playbackOrigin, setPlaybackOrigin] = useState<'home' | 'library' | 'music'>('home');
  const [selectedCategory, setSelectedCategory] = useState<VideoCategory>('All');
  const [homeSort, setHomeSort] = useState<SortOption>('default');
  const [searchInput, setSearchInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [searchResults, setSearchResults] = useState<VideoItem[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [feedByCategory, setFeedByCategory] = useState<Record<string, VideoItem[]>>({});
  const [isLoadingFeed, setIsLoadingFeed] = useState(false);
  const [feedLimit, setFeedLimit] = useState(40);

  const [currentVideo, setCurrentVideo] = useState<VideoItem | null>(null);
  const [audioTrack, setAudioTrack] = useState<VideoItem | null>(null);
  const [isAudioPopupOpen, setIsAudioPopupOpen] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioSeekRequest, setAudioSeekRequest] = useState<{
    seconds: number;
    nonce: number;
  } | null>(null);

  const [bookmarks, setBookmarks] = useState<VideoItem[]>(() => loadBookmarks());
  const [history, setHistory] = useState<VideoItem[]>(() => loadHistory());
  const [queue, setQueue] = useState<VideoItem[]>(() => loadQueue());
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>(() => loadPlaylists());
  const [preferences, setPreferences] = useState<PlayerPreferences>(() => loadPreferences());

  // YouTube Account OAuth state (token kept strictly in memory by youtubeAuth.ts)
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [linkedData, setLinkedData] = useState<LinkedYouTubeRecommendations | null>(null);
  const [isLoadingLinked, setIsLoadingLinked] = useState(false);
  const [linkedError, setLinkedError] = useState('');

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedLibraryTab, setSelectedLibraryTab] = useState<'bookmarks' | 'playlists'>('bookmarks');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Persist user libraries locally (never OAuth tokens)
  useEffect(() => saveBookmarks(bookmarks), [bookmarks]);
  useEffect(() => saveHistory(history), [history]);
  useEffect(() => saveQueue(queue), [queue]);
  useEffect(() => savePlaylists(playlists), [playlists]);
  useEffect(() => savePreferences(preferences), [preferences]);

  const loadRecommendationsForToken = useCallback(async (token: string) => {
    setIsLoadingLinked(true);
    setLinkedError('');
    try {
      const data = await fetchLinkedYouTubeData(token);
      setLinkedData(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        setLinkedError('Your Google session expired. Please reconnect to refresh recommendations.');
        setLinkedData(null);
      } else {
        setLinkedError('Could not load YouTube account recommendations right now. Please retry.');
      }
    } finally {
      setIsLoadingLinked(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initYouTubeAuth(
      (user, token) => {
        setAuthUser(user);
        void loadRecommendationsForToken(token);
      },
      () => {
        setAuthUser(null);
        setLinkedData(null);
        setLinkedError('');
      }
    );
    return unsubscribe;
  }, [loadRecommendationsForToken]);

  const handleConnectYouTube = useCallback(async () => {
    setIsAuthLoading(true);
    setLinkedError('');
    try {
      const { user, accessToken } = await signInWithYouTube();
      setAuthUser(user);
      showToast('YouTube account connected.');
      await loadRecommendationsForToken(accessToken);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (!message.includes('popup-closed-by-user')) {
        setLinkedError('Could not connect your Google account. Please try again.');
      }
    } finally {
      setIsAuthLoading(false);
    }
  }, [loadRecommendationsForToken, showToast]);

  const handleDisconnectYouTube = useCallback(async () => {
    try {
      await signOutYouTube();
    } catch {
      // Clear local state regardless
    }
    setAuthUser(null);
    setLinkedData(null);
    setLinkedError('');
    showToast('YouTube account disconnected.');
  }, [showToast]);

  const handleRefreshLinked = useCallback(() => {
    const token = getInMemoryAccessToken();
    if (!token) {
      void handleConnectYouTube();
      return;
    }
    void loadRecommendationsForToken(token);
  }, [handleConnectYouTube, loadRecommendationsForToken]);

  // Load 24-48 live non-Short YouTube recommendations for Home & category tabs
  useEffect(() => {
    if (activeView !== 'home' || submittedQuery) return;
    if (feedByCategory[selectedCategory]) return;

    let cancelled = false;
    setIsLoadingFeed(true);
    fetch(`/api/feed?category=${encodeURIComponent(selectedCategory)}&limit=48`)
      .then((res) => (res.ok ? res.json() : { videos: [] }))
      .then((data) => {
        if (cancelled) return;
        const rawList = Array.isArray(data?.videos) ? (data.videos as VideoItem[]) : [];
        const clean = rawList.filter((item) => !isShortVideo(item));
        setFeedByCategory((prev) => ({
          ...prev,
          [selectedCategory]: clean,
        }));
      })
      .catch(() => {
        if (!cancelled) {
          setFeedByCategory((prev) => ({
            ...prev,
            [selectedCategory]: [],
          }));
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingFeed(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeView, selectedCategory, submittedQuery, feedByCategory]);

  // Global keyboard shortcuts ('/' search, '?' help)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (e.key === '/' && !isEditable && !isBatchModalOpen && !isShortcutsOpen) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '?' && !isEditable) {
        e.preventDefault();
        setIsShortcutsOpen(true);
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isBatchModalOpen, isShortcutsOpen]);

  const recordHistory = useCallback((video: VideoItem) => {
    const stamped: VideoItem = { ...video, watchedAt: Date.now() };
    setHistory((prev) => [stamped, ...prev.filter((item) => item.id !== video.id)].slice(0, 60));
  }, []);

  const handlePlayVideo = useCallback(
    (video: VideoItem, origin?: 'home' | 'library' | 'music') => {
      if (isShortVideo(video)) {
        showToast('YouTube Shorts are blocked in ssup.');
        return;
      }
      if (origin) {
        setPlaybackOrigin(origin);
      } else if (activeView === 'library') {
        setPlaybackOrigin('library');
        if (libraryPoolRef.current.length === 0) {
          libraryPoolRef.current = bookmarks;
        }
      } else if (activeView === 'home') {
        setPlaybackOrigin('home');
      } else if (activeView === 'music') {
        setPlaybackOrigin('music');
      }
      videoTimeRef.current = video.startSeconds ?? 0;
      setIsAudioPlaying(false);
      setAudioTrack(null);
      setCurrentVideo(video);
      setActiveView('watch');
      recordHistory(video);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeView, bookmarks, recordHistory, showToast]
  );

  const handlePlayAudio = useCallback(
    (video: VideoItem) => {
      if (isShortVideo(video)) {
        showToast('YouTube Shorts are blocked in ssup.');
        return;
      }
      const start = Math.max(0, video.startSeconds ?? 0);
      audioTimeRef.current = start;
      setAudioTrack(video);
      setAudioCurrentTime(start);
      setAudioDuration(video.durationSeconds ?? 0);
      setAudioSeekRequest(null);
      setIsAudioPlaying(true);
      setPreferences((prev) => ({ ...prev, audioMode: true }));
      recordHistory(video);
    },
    [recordHistory, showToast]
  );

  const handleSeekAudio = useCallback((seconds: number) => {
    const safeSec = Math.max(0, seconds);
    audioTimeRef.current = safeSec;
    setAudioCurrentTime(safeSec);
    setAudioSeekRequest({ seconds: safeSec, nonce: Date.now() + Math.random() });
  }, []);

  const handleAudioProgress = useCallback((time: number, dur: number) => {
    audioTimeRef.current = time;
    setAudioCurrentTime(time);
    if (dur > 0) setAudioDuration(dur);
  }, []);

  const handleVolumeChange = useCallback((nextVolume: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVolume)));
    setPreferences((prev) => ({ ...prev, volume: clamped }));
    if (clamped === 0) {
      setIsAudioMuted(true);
    } else {
      setIsAudioMuted(false);
    }
  }, []);

  const handleSwitchVideoToAudio = useCallback((video: VideoItem, currentSeconds?: number) => {
    const rawTime =
      typeof currentSeconds === 'number' && Number.isFinite(currentSeconds) && currentSeconds >= 0
        ? currentSeconds
        : videoTimeRef.current || video.startSeconds || 0;
    const startSec = Math.floor(rawTime);
    audioTimeRef.current = rawTime;
    setAudioTrack({ ...video, startSeconds: startSec });
    setAudioCurrentTime(rawTime);
    setAudioDuration(video.durationSeconds ?? 0);
    setAudioSeekRequest(
      startSec > 0 ? { seconds: startSec, nonce: Date.now() + Math.random() } : null
    );
    setIsAudioPlaying(true);
    setPreferences((prev) => ({ ...prev, audioMode: true }));
    setCurrentVideo(null);
    setActiveView('music');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSwitchAudioToVideo = useCallback(
    (video: VideoItem) => {
      const exactSeconds = Math.max(0, Math.floor(audioTimeRef.current || audioCurrentTime || 0));
      handlePlayVideo({ ...video, startSeconds: exactSeconds }, 'music');
    },
    [audioCurrentTime, handlePlayVideo]
  );

  const handleToggleSave = useCallback(
    (video: VideoItem) => {
      setBookmarks((prev) => {
        const exists = prev.some((item) => item.id === video.id);
        if (exists) {
          showToast('Removed from Library.');
          return prev.filter((item) => item.id !== video.id);
        }
        showToast('Saved to Library.');
        return [video, ...prev];
      });
    },
    [showToast]
  );

  const handleAddToQueue = useCallback(
    (video: VideoItem) => {
      if (isShortVideo(video)) {
        showToast('YouTube Shorts cannot be added to the queue.');
        return;
      }
      setQueue((prev) => {
        if (prev.some((item) => item.id === video.id)) {
          showToast('Removed from queue.');
          return prev.filter((item) => item.id !== video.id);
        }
        showToast('Added to queue.');
        return [...prev, video];
      });
    },
    [showToast]
  );

  const handlePlayCollection = useCallback(
    (videos: VideoItem[], shuffle: boolean) => {
      const clean = videos.filter((v) => !isShortVideo(v));
      if (clean.length === 0) {
        showToast('No playable videos in this folder.');
        return;
      }
      libraryPoolRef.current = clean;
      setPlaybackOrigin('library');
      const ordered = shuffle
        ? [...clean].sort(() => Math.random() - 0.5)
        : [...clean];
      const [first, ...rest] = ordered;
      setPreferences((prev) => ({ ...prev, shuffleQueue: shuffle }));
      setQueue(rest);
      handlePlayVideo(first, 'library');
      showToast(
        shuffle
          ? `Shuffling ${clean.length} item(s).`
          : `Playing ${clean.length} item(s) in order.`
      );
    },
    [handlePlayVideo, showToast]
  );

  const handleAddBatchToQueue = useCallback(
    (videos: VideoItem[], playFirst: boolean) => {
      const cleanVideos = videos.filter((v) => !isShortVideo(v));
      if (cleanVideos.length === 0) {
        showToast('No full-length videos were added (Shorts are blocked).');
        return;
      }

      if (playFirst) {
        const [first, ...rest] = cleanVideos;
        setQueue((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          existingIds.add(first.id);
          const uniqueRest = rest.filter((item) => !existingIds.has(item.id));
          return [...uniqueRest, ...prev];
        });
        handlePlayVideo(first);
        showToast(
          rest.length > 0
            ? `Playing first link and queued ${rest.length} more.`
            : 'Playing pasted video ad-free.'
        );
      } else {
        setQueue((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const uniqueNew = cleanVideos.filter((item) => !existingIds.has(item.id));
          if (uniqueNew.length === 0) {
            showToast('All pasted videos are already in your queue.');
            return prev;
          }
          showToast(`Added ${uniqueNew.length} video(s) to queue.`);
          return [...prev, ...uniqueNew];
        });
      }
    },
    [handlePlayVideo, showToast]
  );

  const handleRemoveFromQueue = useCallback((videoId: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== videoId));
  }, []);

  const handleMoveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    setQueue((prev) => reorderArray(prev, fromIndex, toIndex));
  }, []);

  const handleClearQueue = useCallback(() => {
    setQueue([]);
    showToast('Queue cleared.');
  }, [showToast]);

  const handlePlayNext = useCallback(() => {
    // 1. Jika masih ada isi di Queue, selalu ambil dari Queue dulu
    if (queue.length > 0) {
      const candidatePool = queue.filter((item) => item.id !== currentVideo?.id);
      if (candidatePool.length > 0) {
        const nextVideo = preferences.shuffleQueue
          ? candidatePool[Math.floor(Math.random() * candidatePool.length)]
          : candidatePool[0];
        setQueue((prev) => prev.filter((item) => item.id !== nextVideo.id));
        setCurrentVideo(nextVideo);
        recordHistory(nextVideo);
        return;
      }
    }

    // 2. Jika Queue sudah habis, tentukan berdasarkan mode asal (Library vs Home)
    if (playbackOrigin === 'library') {
      const pool =
        libraryPoolRef.current.length > 0
          ? libraryPoolRef.current
          : bookmarks.length > 0
          ? bookmarks
          : CURATED_VIDEOS;

      // Utamakan video/lagu lain dengan kategori atau channel yang sama (related random)
      const related = pool.filter(
        (item) =>
          item.id !== currentVideo?.id &&
          (item.category === currentVideo?.category || item.channel === currentVideo?.channel)
      );
      const fallback = pool.filter((item) => item.id !== currentVideo?.id);
      const pickPool = related.length > 0 ? related : fallback.length > 0 ? fallback : pool;
      const nextVideo = pickPool[Math.floor(Math.random() * pickPool.length)];
      if (nextVideo) {
        setCurrentVideo(nextVideo);
        recordHistory(nextVideo);
      }
      return;
    }

    // 3. Mode Home (atau default): next random dari feed Home / curated
    const homePool = [
      ...(feedByCategory[selectedCategory] ?? []),
      ...(linkedData?.recommendedVideos ?? []),
      ...CURATED_VIDEOS,
    ].filter((item) => !isShortVideo(item) && item.id !== currentVideo?.id);

    if (homePool.length > 0) {
      const nextVideo = homePool[Math.floor(Math.random() * homePool.length)];
      setCurrentVideo(nextVideo);
      recordHistory(nextVideo);
    }
  }, [
    bookmarks,
    currentVideo?.category,
    currentVideo?.channel,
    currentVideo?.id,
    feedByCategory,
    linkedData?.recommendedVideos,
    playbackOrigin,
    preferences.shuffleQueue,
    queue,
    recordHistory,
    selectedCategory,
  ]);

  const linkedAudioItems = useMemo(() => {
    if (!linkedData) return [];
    const pool = [...linkedData.recommendedVideos, ...linkedData.likedVideos];
    return pool.filter((item) => item.category === 'Music' || item.category === 'Podcasts');
  }, [linkedData]);

  const audioCatalog = useMemo(() => {
    const combined = [...linkedAudioItems, ...MUSIC_ITEMS, ...PODCAST_ITEMS];
    return combined.filter(
      (item, idx, arr) => !isShortVideo(item) && arr.findIndex((x) => x.id === item.id) === idx
    );
  }, [linkedAudioItems]);

  const stepAudioTrack = useCallback(
    (direction: 'next' | 'prev') => {
      const pool = queue.length > 0 ? queue : audioCatalog;
      if (pool.length === 0) return;
      if (preferences.shuffleQueue && pool.length > 1) {
        const candidates = pool.filter((item) => item.id !== audioTrack?.id);
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        handlePlayAudio(pick);
        return;
      }
      const currentIdx = audioTrack ? pool.findIndex((i) => i.id === audioTrack.id) : -1;
      const nextIdx =
        direction === 'next'
          ? (currentIdx + 1) % pool.length
          : currentIdx <= 0
          ? pool.length - 1
          : currentIdx - 1;
      handlePlayAudio(pool[nextIdx]);
    },
    [audioCatalog, audioTrack, handlePlayAudio, preferences.shuffleQueue, queue]
  );

  const handleCreatePlaylist = useCallback(
    (name: string) => {
      const newPlaylist: CustomPlaylist = {
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        createdAt: Date.now(),
        videos: [],
      };
      setPlaylists((prev) => [newPlaylist, ...prev]);
      showToast(`Playlist "${name}" created.`);
    },
    [showToast]
  );

  const handleCreatePlaylistWithVideos = useCallback(
    (name: string, videos: VideoItem[]): string => {
      const id = `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const safeVideos = videos.filter((v) => !isShortVideo(v));
      const newPlaylist: CustomPlaylist = {
        id,
        name: name.trim() || 'Imported Playlist',
        createdAt: Date.now(),
        videos: safeVideos,
      };
      setPlaylists((prev) => [newPlaylist, ...prev]);
      showToast(`Imported "${newPlaylist.name}" (${safeVideos.length} items).`);
      return id;
    },
    [showToast]
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      showToast('Playlist deleted.');
    },
    [showToast]
  );

  const handleAddToPlaylist = useCallback(
    (playlistId: string, video: VideoItem) => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.videos.some((v) => v.id === video.id)) {
            showToast(`Already in "${pl.name}".`);
            return pl;
          }
          showToast(`Added to "${pl.name}".`);
          return { ...pl, videos: [video, ...pl.videos] };
        })
      );
    },
    [showToast]
  );

  const handleRemoveFromPlaylist = useCallback((playlistId: string, videoId: string) => {
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId ? { ...pl, videos: pl.videos.filter((v) => v.id !== videoId) } : pl
      )
    );
  }, []);

  const handleRemoveFromPlaylistBatch = useCallback(
    (playlistId: string, videoIds: string[]) => {
      const idSet = new Set(videoIds);
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId ? { ...pl, videos: pl.videos.filter((v) => !idSet.has(v.id)) } : pl
        )
      );
      showToast(`Removed ${videoIds.length} item(s) from playlist.`);
    },
    [showToast]
  );

  const handleAddToPlaylistBatch = useCallback(
    (playlistId: string, videos: VideoItem[]) => {
      const clean = videos.filter((v) => !isShortVideo(v));
      if (clean.length === 0) return;
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const existingIds = new Set(pl.videos.map((v) => v.id));
          const unique = clean.filter((v) => !existingIds.has(v.id));
          showToast(
            unique.length > 0
              ? `Added ${unique.length} listing(s) to "${pl.name}".`
              : `All pasted videos are already in "${pl.name}".`
          );
          return { ...pl, videos: [...unique, ...pl.videos] };
        })
      );
    },
    [showToast]
  );

  const handleRemoveBookmarksBatch = useCallback(
    (videoIds: string[]) => {
      const idSet = new Set(videoIds);
      setBookmarks((prev) => prev.filter((item) => !idSet.has(item.id)));
      showToast(`Deleted ${videoIds.length} item(s) from Library.`);
    },
    [showToast]
  );

  const handleAddBookmarksBatch = useCallback(
    (videos: VideoItem[]) => {
      const clean = videos.filter((v) => !isShortVideo(v));
      if (clean.length === 0) return;
      setBookmarks((prev) => {
        const existingIds = new Set(prev.map((v) => v.id));
        const unique = clean.filter((v) => !existingIds.has(v.id));
        showToast(
          unique.length > 0
            ? `Added ${unique.length} listing(s) to Saved Library.`
            : 'All pasted videos are already saved.'
        );
        return [...unique, ...prev];
      });
    },
    [showToast]
  );

  const handleUpdatePreferences = useCallback((patch: Partial<PlayerPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleRemoveHistoryItem = useCallback((videoId: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== videoId));
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    showToast('Watch history cleared.');
  }, [showToast]);

  const executeLiveSearch = useCallback(async (query: string) => {
    setActiveView('home');
    setSubmittedQuery(query);
    setSelectedCategory('All');
    setIsSearching(true);
    setSearchResults(null);
    setSearchError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not reach YouTube search right now.');
      }
      // Server returns `{ videos: [...], source: 'youtube' }` (keep `results` fallback just in case)
      const list = Array.isArray(data.videos)
        ? data.videos
        : Array.isArray(data.results)
        ? data.results
        : [];
      const filtered = (list as VideoItem[]).filter((item) => !isShortVideo(item));
      setSearchResults(filtered);
      if (filtered.length === 0 && typeof data.message === 'string' && data.message) {
        setSearchError(data.message);
      }
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Unable to complete search. Please try again.'
      );
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  }, []);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchInput.trim();
    setSearchError('');

    if (!raw) {
      setSubmittedQuery('');
      setSearchResults(null);
      return;
    }

    if (isShortUrl(raw)) {
      setActiveView('home');
      setSearchError('YouTube Shorts URLs are blocked. Please search or paste a full-length video.');
      return;
    }

    const playlistInfo = detectPlaylistUrl(raw);
    if (playlistInfo) {
      setActiveView('home');
      setIsSearching(true);
      setSearchError('');
      showToast(
        playlistInfo.platform === 'spotify'
          ? 'Importing Spotify playlist tracks...'
          : 'Importing YouTube playlist...'
      );
      try {
        const res = await fetch(
          `/api/import-playlist?url=${encodeURIComponent(playlistInfo.canonicalUrl)}`
        );
        const data = await res.json();
        if (!res.ok || !Array.isArray(data?.videos) || data.videos.length === 0) {
          setSearchError(data?.error || 'Could not import that playlist URL.');
          return;
        }
        const imported = (data.videos as VideoItem[]).map((v) => ({
          ...v,
          source: 'batch' as const,
        }));
        const folderTitle =
          typeof data.title === 'string' && data.title.trim()
            ? data.title.trim()
            : playlistInfo.platform === 'spotify'
            ? 'Spotify Playlist'
            : 'YouTube Playlist';
        handleCreatePlaylistWithVideos(folderTitle, imported);
        handleAddBatchToQueue(imported, true);
        setSearchInput('');
      } catch {
        setSearchError('Could not reach playlist importer right now.');
      } finally {
        setIsSearching(false);
      }
      return;
    }

    const directId = extractYouTubeId(raw);
    if (directId) {
      const startSeconds = parseStartSeconds(raw);
      let title = `YouTube Video (${directId})`;
      let channel = 'YouTube';
      try {
        const res = await fetch(`/api/oembed?videoId=${encodeURIComponent(directId)}`);
        if (res.ok) {
          const meta = await res.json();
          if (meta.title) title = meta.title;
          if (meta.channel) channel = meta.channel;
        }
      } catch {
        // Fallback to ID title
      }
      handlePlayVideo({
        id: directId,
        title,
        channel,
        duration: 'HD',
        category: 'Documentaries',
        mediaFormat: 'video',
        thumbnail: `https://i.ytimg.com/vi/${directId}/mqdefault.jpg`,
        startSeconds,
        source: 'search',
      });
      return;
    }

    await executeLiveSearch(raw);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setSubmittedQuery('');
    setSearchResults(null);
    setSearchError('');
  };

  const handleNavigate = (view: ActiveView) => {
    setActiveView(view);
    if (view === 'home') {
      setSearchError('');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCategoryClick = (category: VideoCategory) => {
    setSelectedCategory(category);
    setFeedLimit(40);
    if (searchResults !== null) {
      setSearchResults(null);
      setSubmittedQuery('');
      setSearchInput('');
    }
  };

  const homeFeedPool = useMemo(() => {
    const curatedFiltered = filterVideos(CURATED_VIDEOS, selectedCategory, '');
    const liveItems = feedByCategory[selectedCategory] ?? [];
    const seen = new Set<string>();
    const merged: VideoItem[] = [];
    for (const item of [...curatedFiltered, ...liveItems]) {
      if (isShortVideo(item) || seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
    return merged;
  }, [selectedCategory, feedByCategory]);

  const filteredHomeVideos = useMemo(() => {
    const base =
      searchResults !== null
        ? filterVideos(searchResults, selectedCategory, '')
        : homeFeedPool.slice(0, feedLimit);
    return sortVideos(base, homeSort);
  }, [searchResults, selectedCategory, homeFeedPool, feedLimit, homeSort]);

  const handleOpenPlaylist = useCallback((playlistId: string) => {
    setSelectedPlaylistId(playlistId);
    setSelectedLibraryTab('playlists');
    setActiveView('library');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const linkedSummary = linkedData
    ? `${linkedData.subscriptions.length} subs · ${linkedData.likedVideos.length} likes`
    : undefined;

  const hasMiniDock = Boolean(audioTrack && activeView !== 'watch');

  return (
    <div className="app-cinema-bg flex min-h-screen text-[#1D1D1F]">
      {/* Apple Music–style Fixed Sidebar + Mobile Drawer */}
      <Sidebar
        activeView={activeView}
        queueCount={queue.length}
        savedCount={bookmarks.length}
        playlists={playlists}
        authUser={authUser}
        isAuthLoading={isAuthLoading}
        isLoadingLinked={isLoadingLinked}
        linkedSummary={linkedSummary}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onNavigate={handleNavigate}
        onOpenPlaylist={handleOpenPlaylist}
        onCreatePlaylist={handleCreatePlaylist}
        onOpenBatchModal={() => setIsBatchModalOpen(true)}
        onConnectYouTube={handleConnectYouTube}
        onRefreshLinked={handleRefreshLinked}
        onDisconnectYouTube={handleDisconnectYouTube}
      />

      {/* Main Content Workspace beside the Sidebar */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[244px]">
        <TopSearchBar
          searchInput={searchInput}
          searchInputRef={searchInputRef}
          onSearchInputChange={(val) => {
            setSearchInput(val);
            if (searchError) setSearchError('');
          }}
          onSearchSubmit={handleSearchSubmit}
          onClearSearch={handleClearSearch}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenBatchModal={() => setIsBatchModalOpen(true)}
          onNavigateHome={() => handleNavigate('home')}
        />

        <main className={`flex-1 ${hasMiniDock ? 'pb-24' : ''}`}>
          {activeView === 'home' && (
            <div className="mx-auto max-w-[1440px] space-y-8 px-4 py-5 sm:px-6 lg:px-8 pb-16">
              {/* YouTube-style Category Chips */}
              <div
                role="tablist"
                aria-label="Content categories"
                className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
              >
                {VIDEO_CATEGORIES.map((category) => {
                  const active = selectedCategory === category && !submittedQuery;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleCategoryClick(category)}
                      className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#A52A2A] text-white shadow-xs'
                          : 'bg-[#F5F5F7] text-[#48484A] hover:bg-black/[0.08] hover:text-[#1D1D1F]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>

              {searchError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
                >
                  <ShieldBan className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>{searchError}</span>
                </div>
              )}

              {linkedError && !submittedQuery && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800"
                >
                  <span className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                    {linkedError}
                  </span>
                  <button
                    type="button"
                    onClick={handleRefreshLinked}
                    className="text-xs font-semibold underline hover:text-rose-950"
                  >
                    Reconnect
                  </button>
                </div>
              )}

              {/* Live Search Results or YouTube-style Home Video Feed */}
              {submittedQuery ? (
                <section aria-label="YouTube search results" className="space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-4 border-b border-black/[0.08] pb-3">
                    <div>
                      <h1 className="text-xl font-bold tracking-tight text-[#1D1D1F] sm:text-2xl">
                        Search results for &ldquo;{submittedQuery}&rdquo;
                      </h1>
                      <p className="mt-0.5 text-xs text-[#6E6E73]">
                        {isSearching
                          ? 'Searching YouTube (Shorts automatically excluded)...'
                          : `${filteredHomeVideos.length} full-length video(s) found · Zero Shorts`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1.5 shadow-xs">
                        <ArrowUpDown className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                        <label htmlFor="search-sort-select" className="sr-only">
                          Sort search results
                        </label>
                        <select
                          id="search-sort-select"
                          value={homeSort}
                          onChange={(e) => setHomeSort(e.target.value as SortOption)}
                          className="bg-transparent text-xs font-medium text-[#1D1D1F] focus:outline-none cursor-pointer"
                        >
                          <option value="default">Sort: Default</option>
                          <option value="views">Most Viewed</option>
                          <option value="longest">Longest</option>
                          <option value="shortest">Shortest</option>
                          <option value="title">Title A–Z</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        className="rounded-lg border border-black/[0.1] bg-white px-3 py-1.5 text-xs font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors shadow-xs"
                      >
                        Clear Search
                      </button>
                    </div>
                  </div>

                  {isSearching ? (
                    <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {Array.from({ length: 8 }).map((_, idx) => (
                        <div key={idx} className="space-y-3 animate-pulse">
                          <div className="aspect-video w-full rounded-xl bg-black/[0.07]" />
                          <div className="h-4 w-4/5 rounded bg-black/[0.07]" />
                          <div className="h-3 w-1/2 rounded bg-black/[0.05]" />
                        </div>
                      ))}
                    </div>
                  ) : filteredHomeVideos.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.14] bg-white py-20 px-6 text-center">
                      <Search className="h-9 w-9 text-[#A52A2A]/70" aria-hidden="true" />
                      <h2 className="mt-4 text-base font-semibold text-[#1D1D1F]">
                        No matching full-length videos
                      </h2>
                      <p className="mt-1.5 max-w-md text-sm text-[#6E6E73]">
                        Try a different search keyword or paste YouTube links directly into your queue.
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsBatchModalOpen(true)}
                        className="mt-5 rounded-xl bg-[#A52A2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8B2020] transition-colors"
                      >
                        Add Links Manually
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {filteredHomeVideos.map((video) => (
                        <VideoCard
                          key={video.id}
                          video={video}
                          isSaved={bookmarks.some((b) => b.id === video.id)}
                          isQueued={queue.some((q) => q.id === video.id)}
                          onPlay={handlePlayVideo}
                          onPlayAudio={handlePlayAudio}
                          onToggleSave={handleToggleSave}
                          onAddToQueue={handleAddToQueue}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ) : (
                <>
                  {/* Personalized Account Feed (when signed in to Google/YouTube) */}
                  {authUser && isLoadingLinked && !linkedData && (
                    <div className="flex items-center gap-2.5 text-sm text-[#48484A]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#A52A2A]" aria-hidden="true" />
                      <span>Loading videos from your YouTube account...</span>
                    </div>
                  )}

                  {linkedData &&
                    (linkedData.recommendedVideos.length > 0 ||
                      linkedData.likedVideos.length > 0) &&
                    selectedCategory === 'All' && (
                      <section className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-lg font-bold tracking-tight text-[#1D1D1F]">
                            From Your YouTube Account
                          </h2>
                          <span className="text-xs text-[#6E6E73]">Shorts filtered out</span>
                        </div>
                        <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                          {[...linkedData.recommendedVideos, ...linkedData.likedVideos]
                            .filter(
                              (v, idx, arr) => arr.findIndex((x) => x.id === v.id) === idx
                            )
                            .slice(0, 8)
                            .map((video) => (
                              <VideoCard
                                key={video.id}
                                video={video}
                                isSaved={bookmarks.some((b) => b.id === video.id)}
                                isQueued={queue.some((q) => q.id === video.id)}
                                onPlay={handlePlayVideo}
                                onPlayAudio={handlePlayAudio}
                                onToggleSave={handleToggleSave}
                                onAddToQueue={handleAddToQueue}
                              />
                            ))}
                        </div>
                      </section>
                    )}

                  {/* Main YouTube-style Responsive Video Grid (20-50 recommendations) */}
                  <section aria-label="Home video feed" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-baseline gap-2.5">
                        <h1 className="text-lg font-bold tracking-tight text-[#1D1D1F] sm:text-xl">
                          {selectedCategory === 'All' ? 'Recommended' : selectedCategory}
                        </h1>
                        <span className="text-xs font-medium text-[#86868B] tabular-nums">
                          {isLoadingFeed
                            ? 'Loading more...'
                            : `${filteredHomeVideos.length} videos`}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1.5 shadow-xs">
                          <ArrowUpDown className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                          <label htmlFor="home-sort-select" className="sr-only">
                            Sort videos
                          </label>
                          <select
                            id="home-sort-select"
                            value={homeSort}
                            onChange={(e) => setHomeSort(e.target.value as SortOption)}
                            className="bg-transparent text-xs font-medium text-[#1D1D1F] focus:outline-none cursor-pointer"
                          >
                            <option value="default">Sort: Default</option>
                            <option value="views">Most Viewed</option>
                            <option value="longest">Longest</option>
                            <option value="shortest">Shortest</option>
                            <option value="title">Title A–Z</option>
                          </select>
                        </div>
                        {selectedCategory !== 'All' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchInput(selectedCategory);
                              void executeLiveSearch(selectedCategory);
                            }}
                            className="text-xs font-semibold text-[#A52A2A] hover:underline"
                          >
                            Search more {selectedCategory} on YouTube
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {filteredHomeVideos.map((video) => (
                        <VideoCard
                          key={video.id}
                          video={video}
                          isSaved={bookmarks.some((b) => b.id === video.id)}
                          isQueued={queue.some((q) => q.id === video.id)}
                          onPlay={handlePlayVideo}
                          onPlayAudio={handlePlayAudio}
                          onToggleSave={handleToggleSave}
                          onAddToQueue={handleAddToQueue}
                        />
                      ))}

                      {isLoadingFeed &&
                        filteredHomeVideos.length < 24 &&
                        Array.from({ length: 8 }).map((_, idx) => (
                          <div key={`feed-skel-${idx}`} className="space-y-2.5 animate-pulse">
                            <div className="aspect-video w-full rounded-xl bg-black/[0.06]" />
                            <div className="h-3.5 w-4/5 rounded bg-black/[0.06]" />
                            <div className="h-3 w-1/2 rounded bg-black/[0.04]" />
                          </div>
                        ))}
                    </div>

                    {homeFeedPool.length > filteredHomeVideos.length && (
                      <div className="flex justify-center pt-2">
                        <button
                          type="button"
                          onClick={() => setFeedLimit((prev) => prev + 16)}
                          className="rounded-full border border-black/[0.12] bg-white px-6 py-2 text-sm font-semibold text-[#1D1D1F] hover:border-[#A52A2A] hover:text-[#A52A2A] transition-colors shadow-xs"
                        >
                          Show More ({homeFeedPool.length - filteredHomeVideos.length} more)
                        </button>
                      </div>
                    )}
                  </section>

                  {/* Apple Music–style Music & Podcasts Square Shelf */}
                  {selectedCategory === 'All' && (
                    <ContentCarousel
                      title="Music & Podcasts"
                      subtitle="Listen ad-free with square covers, shuffle, and speed controls"
                      action={
                        <button
                          type="button"
                          onClick={() => handleNavigate('music')}
                          className="text-xs font-semibold text-[#A52A2A] hover:underline"
                        >
                          Open Hub
                        </button>
                      }
                    >
                      {[...MUSIC_ITEMS, ...PODCAST_ITEMS].map((item) => (
                        <article
                          key={item.id}
                          className="group w-[180px] sm:w-[204px] shrink-0 snap-start space-y-2"
                        >
                          <button
                            type="button"
                            onClick={() => handlePlayAudio(item)}
                            aria-label={`Play audio ${item.title}`}
                            className="relative aspect-square w-full overflow-hidden rounded-xl border border-black/[0.07] bg-[#F5F5F7] shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A]"
                          >
                            <img
                              src={getSafeThumbnailUrl(item.coverArt || item.thumbnail)}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                            />
                            <span
                              aria-hidden="true"
                              className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#A52A2A] text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100"
                            >
                              <Play className="h-4 w-4 fill-current ml-0.5" />
                            </span>
                          </button>
                          <div className="min-w-0 px-0.5">
                            <h3 className="line-clamp-1 text-sm font-semibold text-[#1D1D1F] group-hover:text-[#A52A2A] transition-colors">
                              {item.title}
                            </h3>
                            <p className="truncate text-xs text-[#6E6E73]">
                              {item.channel} · <span className="tabular-nums">{item.duration}</span>
                            </p>
                          </div>
                        </article>
                      ))}
                    </ContentCarousel>
                  )}
                </>
              )}
            </div>
          )}

          {activeView === 'music' && (
            <MusicPodcastView
              isPopupOpen={isAudioPopupOpen}
              onSetPopupOpen={setIsAudioPopupOpen}
              items={audioCatalog}
              linkedAudioItems={linkedAudioItems}
              currentTrack={audioTrack}
              isPlaying={isAudioPlaying}
              isMuted={isAudioMuted}
              currentTime={audioCurrentTime}
              duration={audioDuration}
              bookmarks={bookmarks}
              queue={queue}
              preferences={preferences}
              onPlayAudio={handlePlayAudio}
              onSeek={handleSeekAudio}
              onTogglePlayPause={() => setIsAudioPlaying((prev) => !prev)}
              onToggleMute={() => setIsAudioMuted((prev) => !prev)}
              onVolumeChange={handleVolumeChange}
              onStop={() => {
                setIsAudioPlaying(false);
                audioTimeRef.current = 0;
                setAudioCurrentTime(0);
              }}
              onPlayPrev={() => stepAudioTrack('prev')}
              onPlayNext={() => stepAudioTrack('next')}
              onSwitchToVideo={handleSwitchAudioToVideo}
              onToggleSave={handleToggleSave}
              onAddToQueue={handleAddToQueue}
              onUpdatePreferences={handleUpdatePreferences}
            />
          )}

          {activeView === 'watch' && currentVideo && (
            <WatchView
              video={currentVideo}
              queue={queue}
              recommendedVideos={[...(linkedData?.recommendedVideos ?? []), ...CURATED_VIDEOS]}
              playlists={playlists}
              preferences={preferences}
              isSaved={bookmarks.some((b) => b.id === currentVideo.id)}
              onBack={() => handleNavigate('home')}
              onPlayVideo={handlePlayVideo}
              onSwitchToAudio={handleSwitchVideoToAudio}
              onTimeChange={(sec) => {
                videoTimeRef.current = sec;
              }}
              onPlayNext={handlePlayNext}
              onToggleSave={handleToggleSave}
              onAddToQueue={handleAddToQueue}
              onAddBatchToQueue={handleAddBatchToQueue}
              onCreatePlaylistWithVideos={handleCreatePlaylistWithVideos}
              onReorderQueue={handleMoveQueueItem}
              onRemoveFromQueue={handleRemoveFromQueue}
              onAddToPlaylist={handleAddToPlaylist}
              onCreatePlaylist={handleCreatePlaylist}
              onUpdatePreferences={handleUpdatePreferences}
              onOpenShortcuts={() => setIsShortcutsOpen(true)}
              onNotify={showToast}
            />
          )}

          {activeView === 'queue' && (
            <QueueView
              queue={queue}
              onPlayVideo={handlePlayVideo}
              onMoveItem={handleMoveQueueItem}
              onRemoveItem={handleRemoveFromQueue}
              onClearQueue={handleClearQueue}
              onOpenBatchModal={() => setIsBatchModalOpen(true)}
              onBrowse={() => handleNavigate('home')}
              onNotify={showToast}
            />
          )}

          {activeView === 'library' && (
            <LibraryView
              bookmarks={bookmarks}
              queue={queue}
              playlists={playlists}
              initialTab={selectedLibraryTab}
              initialPlaylistId={selectedPlaylistId}
              onPlayVideo={handlePlayVideo}
              onPlayAudio={handlePlayAudio}
              onPlayCollection={handlePlayCollection}
              onToggleSave={handleToggleSave}
              onRemoveBookmarksBatch={handleRemoveBookmarksBatch}
              onAddBookmarksBatch={handleAddBookmarksBatch}
              onAddToQueue={handleAddToQueue}
              onCreatePlaylist={handleCreatePlaylist}
              onCreatePlaylistWithVideos={handleCreatePlaylistWithVideos}
              onDeletePlaylist={handleDeletePlaylist}
              onRemoveFromPlaylist={handleRemoveFromPlaylist}
              onRemoveFromPlaylistBatch={handleRemoveFromPlaylistBatch}
              onAddToPlaylist={handleAddToPlaylist}
              onAddToPlaylistBatch={handleAddToPlaylistBatch}
              onNotify={showToast}
              onBrowse={() => handleNavigate('home')}
            />
          )}

          {activeView === 'history' && (
            <HistoryView
              history={history}
              onPlayVideo={handlePlayVideo}
              onRemoveItem={handleRemoveHistoryItem}
              onClearHistory={handleClearHistory}
              onBrowse={() => handleNavigate('home')}
            />
          )}
        </main>

        <footer className="border-t border-black/[0.07] bg-white/80 px-4 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 text-xs text-[#6E6E73]">
            <p className="flex flex-wrap items-center gap-1.5">
              <Heart className="h-3.5 w-3.5 fill-[#A52A2A] text-[#A52A2A]" aria-hidden="true" />
              <span className="font-brand text-sm font-extrabold text-[#1D1D1F]">ssup</span>
              <span>· Ad-free YouTube, music &amp; podcasts · Zero Shorts · Subtitles, speed &amp; quality controls</span>
            </p>
            <button
              type="button"
              onClick={() => setIsShortcutsOpen(true)}
              className="font-medium text-[#48484A] hover:text-[#A52A2A] transition-colors"
            >
              Keyboard Shortcuts
            </button>
          </div>
        </footer>
      </div>

      {/* Persistent Apple Music–style Bottom Audio Dock */}
      {hasMiniDock && audioTrack && (
        <MiniAudioPlayer
          track={audioTrack}
          isPlaying={isAudioPlaying}
          isMuted={isAudioMuted}
          preferences={preferences}
          currentTime={audioCurrentTime}
          duration={audioDuration}
          seekRequest={audioSeekRequest}
          onProgress={handleAudioProgress}
          onSeek={handleSeekAudio}
          onTogglePlayPause={() => setIsAudioPlaying((prev) => !prev)}
          onStop={() => {
            setIsAudioPlaying(false);
            audioTimeRef.current = 0;
            setAudioCurrentTime(0);
          }}
          onToggleMute={() => setIsAudioMuted((prev) => !prev)}
          onVolumeChange={handleVolumeChange}
          onPrev={() => stepAudioTrack('prev')}
          onNext={() => stepAudioTrack('next')}
          onOpenFullAudio={() => {
            handleNavigate('music');
            setIsAudioPopupOpen(true);
          }}
          onOpenVideo={() => handleSwitchAudioToVideo(audioTrack)}
          onClose={() => {
          setIsAudioPopupOpen(false);
          setIsAudioPlaying(false);
          setAudioTrack(null);
          audioTimeRef.current = 0;
          setAudioCurrentTime(0);
          setAudioDuration(0);
        }}
          onStateChange={setIsAudioPlaying}
        />
      )}

      <BatchQueueModal
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        onAddBatchToQueue={handleAddBatchToQueue}
        onImportedPlaylists={(imported) => {
          for (const pl of imported) {
            handleCreatePlaylistWithVideos(pl.title, pl.videos);
          }
        }}
      />

      <ShortcutsModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 z-50 rounded-xl border border-black/[0.08] bg-[#1D1D1F]/95 px-4 py-2.5 text-sm font-medium text-white shadow-xl backdrop-blur-md ${
            hasMiniDock ? 'bottom-20' : 'bottom-5'
          }`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
