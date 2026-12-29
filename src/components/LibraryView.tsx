import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Bookmark,
  Check,
  CheckSquare,
  Copy,
  Folder,
  FolderPlus,
  ListMusic,
  ListPlus,
  Loader2,
  Play,
  Plus,
  ShieldBan,
  Shuffle,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { CustomPlaylist, SortOption, VideoItem } from '../types/video';
import type { LinkedYouTubePlaylist } from '../services/youtubeAuth';
import { parseBatchYouTubeLinks, sortVideos } from '../utils/youtube';
import { ConfirmDialog } from './ConfirmDialog';
import { VideoCard } from './VideoCard';
import { VideoThumbnail } from './VideoThumbnail';

interface LibraryViewProps {
  bookmarks: VideoItem[];
  queue: VideoItem[];
  playlists: CustomPlaylist[];
  initialTab?: 'bookmarks' | 'playlists';
  initialPlaylistId?: string | null;
  onPlayVideo: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onPlayCollection?: (videos: VideoItem[], shuffle: boolean) => void;
  onToggleSave: (video: VideoItem) => void;
  onRemoveBookmarksBatch: (videoIds: string[]) => void;
  onAddBookmarksBatch: (videos: VideoItem[]) => void;
  onAddToQueue: (video: VideoItem) => void;
  onCreatePlaylist: (name: string) => void;
  onCreatePlaylistWithVideos?: (name: string, videos: VideoItem[]) => string;
  onDeletePlaylist: (playlistId: string) => void;
  onRemoveFromPlaylist: (playlistId: string, videoId: string) => void;
  onRemoveFromPlaylistBatch: (playlistId: string, videoIds: string[]) => void;
  onAddToPlaylist: (playlistId: string, video: VideoItem) => void;
  onAddToPlaylistBatch: (playlistId: string, videos: VideoItem[]) => void;
  onNotify?: (message: string) => void;
  onBrowse: () => void;
  linkedPlaylists?: LinkedYouTubePlaylist[];
  importingPlaylistId?: string | null;
  onImportLinkedPlaylist?: (playlist: LinkedYouTubePlaylist) => void;
}

type ConfirmState =
  | { kind: 'saved-single'; video: VideoItem }
  | { kind: 'saved-bulk'; ids: string[] }
  | { kind: 'playlist-delete'; playlist: CustomPlaylist }
  | { kind: 'playlist-item-single'; playlistId: string; video: VideoItem }
  | { kind: 'playlist-item-bulk'; playlistId: string; ids: string[] };

export function LibraryView({
  bookmarks,
  queue,
  playlists,
  initialTab = 'bookmarks',
  initialPlaylistId = null,
  onPlayVideo,
  onPlayAudio,
  onPlayCollection,
  onToggleSave,
  onRemoveBookmarksBatch,
  onAddBookmarksBatch,
  onAddToQueue,
  onCreatePlaylist,
  onCreatePlaylistWithVideos,
  onDeletePlaylist,
  onRemoveFromPlaylist,
  onRemoveFromPlaylistBatch,
  onAddToPlaylist,
  onAddToPlaylistBatch,
  onNotify,
  onBrowse,
  linkedPlaylists = [],
  importingPlaylistId = null,
  onImportLinkedPlaylist,
}: LibraryViewProps) {
  const [tab, setTab] = useState<'bookmarks' | 'playlists'>(initialTab);
  const [playlistName, setPlaylistName] = useState('');
  const [formError, setFormError] = useState('');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(initialPlaylistId);
  const [savedSort, setSavedSort] = useState<SortOption>('default');
  const [folderSort, setFolderSort] = useState<SortOption>('default');

  // Multi-select state for Saved items
  const [selectSavedMode, setSelectSavedMode] = useState(false);
  const [selectedSavedIds, setSelectedSavedIds] = useState<string[]>([]);

  // Multi-select state for items inside the active Playlist
  const [selectPlMode, setSelectPlMode] = useState(false);
  const [selectedPlIds, setSelectedPlIds] = useState<string[]>([]);

  // Add Listing modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addTarget, setAddTarget] = useState<'saved' | 'new-playlist' | string>('saved');
  const [rawLinks, setRawLinks] = useState('');
  const [addError, setAddError] = useState('');
  const [isResolvingAdd, setIsResolvingAdd] = useState(false);

  // Delete confirmation popup modal
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialPlaylistId) {
      setSelectedPlaylistId(initialPlaylistId);
      setTab('playlists');
    }
  }, [initialPlaylistId]);

  const activePlaylist = playlists.find((p) => p.id === selectedPlaylistId) ?? playlists[0] ?? null;

  const sortedBookmarks = useMemo(() => sortVideos(bookmarks, savedSort), [bookmarks, savedSort]);
  const sortedFolderVideos = useMemo(
    () => (activePlaylist ? sortVideos(activePlaylist.videos, folderSort) : []),
    [activePlaylist, folderSort]
  );

  // Reset playlist multi-select when switching playlists
  useEffect(() => {
    setSelectPlMode(false);
    setSelectedPlIds([]);
  }, [activePlaylist?.id]);

  // Close popups on Escape
  useEffect(() => {
    if (!confirmState && !isAddModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmState) setConfirmState(null);
        else if (isAddModalOpen) setIsAddModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [confirmState, isAddModalOpen]);

  const parsedAdd = useMemo(() => parseBatchYouTubeLinks(rawLinks), [rawLinks]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playlistName.trim();
    if (!trimmed) {
      setFormError('Playlist name cannot be empty.');
      return;
    }
    onCreatePlaylist(trimmed);
    setPlaylistName('');
    setFormError('');
  };

  const toggleSavedId = (id: string) => {
    setSelectedSavedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const togglePlId = (id: string) => {
    setSelectedPlIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleOpenAddModal = (target: 'saved' | string) => {
    setAddTarget(target);
    setRawLinks('');
    setAddError('');
    setIsAddModalOpen(true);
  };

  const handleCopyPlaylistLinks = async (playlist: CustomPlaylist) => {
    const links = playlist.videos.map((v) => `https://www.youtube.com/watch?v=${v.id}`).join('\n');
    try {
      await navigator.clipboard.writeText(links);
      onNotify?.(`Copied ${playlist.videos.length} link(s) from "${playlist.name}".`);
    } catch {
      onNotify?.('Could not copy playlist links.');
    }
  };

  const handleConfirmAddListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawLinks.trim()) {
      setAddError('Paste a YouTube link, YouTube playlist URL, or Spotify playlist/album URL.');
      return;
    }
    if (parsedAdd.valid.length === 0 && parsedAdd.playlists.length === 0) {
      setAddError(
        parsedAdd.shortsBlocked.length > 0
          ? 'YouTube Shorts are blocked. Please paste standard full-length video or playlist links.'
          : 'No valid links found. Use youtube.com/watch?v=..., youtube.com/playlist?list=..., or open.spotify.com/playlist/...'
      );
      return;
    }

    setIsResolvingAdd(true);
    setAddError('');
    try {
      const resolvedDirect: VideoItem[] = await Promise.all(
        parsedAdd.valid.slice(0, 30).map(async (item): Promise<VideoItem> => {
          let title = `YouTube Video (${item.videoId})`;
          let channel = 'YouTube';
          try {
            const res = await fetch(`/api/oembed?videoId=${encodeURIComponent(item.videoId)}`);
            if (res.ok) {
              const data = await res.json();
              if (data.title) title = data.title;
              if (data.channel) channel = data.channel;
            }
          } catch {
            // Keep ID-based title fallback
          }
          return {
            id: item.videoId,
            title,
            channel,
            duration: 'HD',
            category: 'Documentaries',
            mediaFormat: 'video',
            thumbnail: `https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`,
            startSeconds: item.startSeconds,
            source: 'batch',
          };
        })
      );

      const collected: VideoItem[] = [...resolvedDirect];
      const seenIds = new Set(collected.map((v) => v.id));
      const importedFolders: Array<{ title: string; videos: VideoItem[] }> = [];
      const importErrors: string[] = [];

      for (const pl of parsedAdd.playlists) {
        try {
          const res = await fetch(
            `/api/import-playlist?url=${encodeURIComponent(pl.canonicalUrl)}`
          );
          const data = await res.json();
          if (!res.ok || !Array.isArray(data?.videos) || data.videos.length === 0) {
            importErrors.push(data?.error || `Could not import ${pl.platform} playlist.`);
            continue;
          }
          const playlistItems = (data.videos as VideoItem[]).map((vid) => ({
            ...vid,
            source: 'batch' as const,
          }));
          const folderTitle =
            typeof data.title === 'string' && data.title.trim()
              ? data.title.trim()
              : pl.platform === 'spotify'
              ? 'Spotify Playlist'
              : 'YouTube Playlist';
          importedFolders.push({ title: folderTitle, videos: playlistItems });

          for (const vid of playlistItems) {
            if (!seenIds.has(vid.id)) {
              seenIds.add(vid.id);
              collected.push(vid);
            }
          }
        } catch {
          importErrors.push(`Failed to reach ${pl.platform} playlist importer.`);
        }
      }

      if (collected.length === 0) {
        setAddError(importErrors[0] || 'Could not import any playable videos from those links.');
        return;
      }

      // Always auto-create named Library folder(s) when importing playlist links unless user explicitly picked an existing folder
      if (
        importedFolders.length > 0 &&
        onCreatePlaylistWithVideos &&
        (addTarget === 'new-playlist' || addTarget === 'saved')
      ) {
        let lastCreatedId = '';
        for (const folder of importedFolders) {
          lastCreatedId = onCreatePlaylistWithVideos(folder.title, folder.videos);
        }
        if (resolvedDirect.length > 0) {
          onAddBookmarksBatch(resolvedDirect);
        }
        setTab('playlists');
        if (lastCreatedId) setSelectedPlaylistId(lastCreatedId);
      } else if (addTarget === 'new-playlist' && onCreatePlaylistWithVideos) {
        const newId = onCreatePlaylistWithVideos('Imported Folder', collected);
        setTab('playlists');
        setSelectedPlaylistId(newId);
      } else if (addTarget === 'saved') {
        onAddBookmarksBatch(collected);
        setTab('bookmarks');
      } else {
        onAddToPlaylistBatch(addTarget, collected);
        setTab('playlists');
        setSelectedPlaylistId(addTarget);
      }

      setIsAddModalOpen(false);
      setRawLinks('');
    } finally {
      setIsResolvingAdd(false);
    }
  };

  const handleConfirmDelete = () => {
    if (!confirmState) return;
    if (confirmState.kind === 'saved-single') {
      onToggleSave(confirmState.video);
      setSelectedSavedIds((prev) => prev.filter((id) => id !== confirmState.video.id));
    } else if (confirmState.kind === 'saved-bulk') {
      onRemoveBookmarksBatch(confirmState.ids);
      setSelectedSavedIds([]);
      setSelectSavedMode(false);
    } else if (confirmState.kind === 'playlist-delete') {
      onDeletePlaylist(confirmState.playlist.id);
      if (selectedPlaylistId === confirmState.playlist.id) {
        setSelectedPlaylistId(null);
      }
    } else if (confirmState.kind === 'playlist-item-single') {
      onRemoveFromPlaylist(confirmState.playlistId, confirmState.video.id);
      setSelectedPlIds((prev) => prev.filter((id) => id !== confirmState.video.id));
    } else if (confirmState.kind === 'playlist-item-bulk') {
      onRemoveFromPlaylistBatch(confirmState.playlistId, confirmState.ids);
      setSelectedPlIds([]);
      setSelectPlMode(false);
    }
    setConfirmState(null);
  };

  const confirmCopy = (() => {
    if (!confirmState) return null;
    switch (confirmState.kind) {
      case 'saved-single':
        return {
          title: 'Remove saved item?',
          body: `"${confirmState.video.title}" will be removed from your Saved library.`,
          action: 'Delete',
        };
      case 'saved-bulk':
        return {
          title: `Delete ${confirmState.ids.length} selected item(s)?`,
          body: 'These videos will be permanently removed from your Saved library on this device.',
          action: `Delete (${confirmState.ids.length})`,
        };
      case 'playlist-delete':
        return {
          title: `Delete playlist "${confirmState.playlist.name}"?`,
          body: `This will remove the playlist and its ${confirmState.playlist.videos.length} listed item(s).`,
          action: 'Delete Playlist',
        };
      case 'playlist-item-single':
        return {
          title: 'Remove item from playlist?',
          body: `"${confirmState.video.title}" will be removed from this playlist.`,
          action: 'Remove',
        };
      case 'playlist-item-bulk':
        return {
          title: `Remove ${confirmState.ids.length} selected item(s)?`,
          body: 'These selected items will be removed from the current playlist.',
          action: `Remove (${confirmState.ids.length})`,
        };
    }
  })();

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 pb-28">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-black/[0.08] pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F] sm:text-3xl">Library</h1>
          <p className="mt-1 text-sm text-[#6E6E73]">
            Saved videos, music, podcasts, and custom playlists stored privately on your device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              handleOpenAddModal(
                tab === 'playlists' && activePlaylist ? activePlaylist.id : 'saved'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#A52A2A] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#8B2020] transition-colors shadow-xs"
          >
            <ListPlus className="h-4 w-4" aria-hidden="true" />
            <span>Add Listing</span>
          </button>

          <div
            role="tablist"
            aria-label="Library sections"
            className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-[#F5F5F7] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'bookmarks'}
              onClick={() => setTab('bookmarks')}
              className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                tab === 'bookmarks'
                  ? 'bg-white text-[#1D1D1F] shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              Saved ({bookmarks.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'playlists'}
              onClick={() => setTab('playlists')}
              className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                tab === 'playlists'
                  ? 'bg-white text-[#1D1D1F] shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              Folders ({playlists.length})
            </button>
          </div>
        </div>
      </div>

      {tab === 'bookmarks' ? (
        bookmarks.length === 0 ? (
          <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.14] bg-white py-20 px-6 text-center">
            <Bookmark className="h-10 w-10 text-[#86868B]" aria-hidden="true" />
            <h2 className="mt-4 text-base font-semibold text-[#1D1D1F]">No saved items yet</h2>
            <p className="mt-1.5 max-w-md text-sm text-[#6E6E73]">
              Add YouTube links directly with Add Listing or bookmark videos from Home.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => handleOpenAddModal('saved')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#A52A2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8B2020] transition-colors"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Listing</span>
              </button>
              <button
                type="button"
                onClick={onBrowse}
                className="rounded-lg border border-black/[0.1] bg-white px-4 py-2 text-sm font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors"
              >
                Explore Home
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            {/* Bulk select toolbar for Saved */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {selectSavedMode ? (
                <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 shadow-xs">
                  <span className="text-sm font-semibold text-[#1D1D1F] tabular-nums">
                    {selectedSavedIds.length} selected
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedSavedIds(
                        selectedSavedIds.length === bookmarks.length
                          ? []
                          : bookmarks.map((b) => b.id)
                      )
                    }
                    className="rounded-lg border border-black/[0.1] px-2.5 py-1 text-xs font-medium text-[#48484A] hover:bg-[#F5F5F7]"
                  >
                    {selectedSavedIds.length === bookmarks.length ? 'Unselect All' : 'Select All'}
                  </button>
                  <button
                    type="button"
                    disabled={selectedSavedIds.length === 0}
                    onClick={() =>
                      setConfirmState({ kind: 'saved-bulk', ids: selectedSavedIds })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#A52A2A] px-3 py-1 text-xs font-semibold text-white hover:bg-[#8B2020] disabled:opacity-40 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete Selected</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectSavedMode(false);
                      setSelectedSavedIds([]);
                    }}
                    className="px-2 py-1 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectSavedMode(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-3 py-1.5 text-xs font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors shadow-xs"
                  >
                    <CheckSquare className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                    <span>Select Multiple</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onPlayCollection
                        ? onPlayCollection(sortedBookmarks, false)
                        : onPlayVideo(sortedBookmarks[0])
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#A52A2A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#8B2020] transition-colors shadow-xs"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Play In Order</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onPlayCollection
                        ? onPlayCollection(sortedBookmarks, true)
                        : onPlayVideo(sortedBookmarks[Math.floor(Math.random() * sortedBookmarks.length)])
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-3 py-1.5 text-xs font-semibold text-[#1D1D1F] hover:border-[#A52A2A] hover:text-[#A52A2A] transition-colors shadow-xs"
                  >
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Shuffle Play</span>
                  </button>
                </div>
              )}

              <div className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1.5 shadow-xs">
                <ArrowUpDown className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                <label htmlFor="saved-sort-select" className="sr-only">
                  Sort saved items
                </label>
                <select
                  id="saved-sort-select"
                  value={savedSort}
                  onChange={(e) => setSavedSort(e.target.value as SortOption)}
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

            <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {sortedBookmarks.map((video) => {
                const isSelected = selectedSavedIds.includes(video.id);
                return (
                  <div key={video.id} className="relative">
                    {selectSavedMode ? (
                      <div
                        role="checkbox"
                        aria-checked={isSelected}
                        tabIndex={0}
                        onClick={() => toggleSavedId(video.id)}
                        onKeyDown={(e) => {
                          if (e.key === ' ' || e.key === 'Enter') {
                            e.preventDefault();
                            toggleSavedId(video.id);
                          }
                        }}
                        className={`cursor-pointer rounded-2xl border p-2 transition-all ${
                          isSelected
                            ? 'border-[#A52A2A] bg-[#FAF1F1] ring-2 ring-[#A52A2A]/20'
                            : 'border-black/[0.08] bg-white hover:border-black/20'
                        }`}
                      >
                        <div className="mb-2 flex items-center justify-between px-1">
                          <span
                            className={`inline-flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                              isSelected
                                ? 'border-[#A52A2A] bg-[#A52A2A] text-white'
                                : 'border-black/20 bg-white text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span className="text-[11px] font-medium text-[#6E6E73]">
                            {isSelected ? 'Selected' : 'Tap to select'}
                          </span>
                        </div>
                        <div className="pointer-events-none">
                          <VideoCard
                            video={video}
                            isSaved={true}
                            isQueued={queue.some((q) => q.id === video.id)}
                            onPlay={onPlayVideo}
                            onPlayAudio={onPlayAudio}
                            onToggleSave={() => {}}
                            onAddToQueue={() => {}}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="group/item relative">
                        <VideoCard
                          video={video}
                          isSaved={true}
                          isQueued={queue.some((q) => q.id === video.id)}
                          onPlay={onPlayVideo}
                          onPlayAudio={onPlayAudio}
                          onToggleSave={(v) => setConfirmState({ kind: 'saved-single', video: v })}
                          onAddToQueue={onAddToQueue}
                        />
                        <button
                          type="button"
                          onClick={() => setConfirmState({ kind: 'saved-single', video })}
                          aria-label={`Delete ${video.title} from saved`}
                          title="Remove from Saved"
                          className="absolute right-2 top-2 z-10 rounded-full bg-white/92 p-1.5 text-[#6E6E73] opacity-90 shadow-md ring-1 ring-black/[0.08] hover:bg-[#A52A2A] hover:text-white transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="space-y-5">
            <form
              onSubmit={handleCreate}
              className="rounded-xl border border-black/[0.08] bg-white p-4 space-y-3 shadow-xs"
            >
              <label htmlFor="new-playlist-name" className="block text-sm font-semibold text-[#1D1D1F]">
                Create New Folder
              </label>
              <div className="flex gap-2">
                <input
                  id="new-playlist-name"
                  type="text"
                  value={playlistName}
                  onChange={(e) => {
                    setPlaylistName(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder="e.g. Late Night Focus"
                  className="min-w-0 flex-1 rounded-lg border border-black/[0.12] bg-[#F5F5F7] px-3 py-2 text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#A52A2A] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Create folder"
                  className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#A52A2A] px-3 py-2 text-sm font-medium text-white hover:bg-[#8B2020] transition-colors"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {formError && (
                <p role="alert" className="text-xs text-rose-600">
                  {formError}
                </p>
              )}
            </form>

            {playlists.length === 0 ? (
              <p className="text-sm text-[#6E6E73]">
                No folders yet. Create one above or import a YouTube / Spotify playlist link.
              </p>
            ) : (
              <ul className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.08] bg-white shadow-xs">
                {playlists.map((pl) => {
                  const isActive = activePlaylist?.id === pl.id;
                  return (
                    <li key={pl.id} className="flex items-center justify-between gap-2 p-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPlaylistId(pl.id)}
                        className={`flex flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${
                          isActive
                            ? 'bg-[#A52A2A] text-white'
                            : 'text-[#1D1D1F] hover:bg-[#F5F5F7]'
                        }`}
                      >
                        <Folder
                          className={`h-4 w-4 shrink-0 ${isActive ? 'text-white/90' : 'text-[#A52A2A]'}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{pl.name}</p>
                          <p className={`mt-0.5 text-xs tabular-nums ${isActive ? 'text-white/85' : 'text-[#6E6E73]'}`}>
                            {pl.videos.length} items
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmState({ kind: 'playlist-delete', playlist: pl })}
                        aria-label={`Delete playlist ${pl.name}`}
                        className="rounded-lg p-2 text-[#6E6E73] hover:bg-[#A52A2A]/10 hover:text-[#A52A2A] transition-colors"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {linkedPlaylists.length > 0 && onImportLinkedPlaylist && (
              <div className="rounded-xl border border-black/[0.08] bg-white p-3.5 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-1.5">
                    <ListMusic className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                    <p className="text-xs font-semibold text-[#1D1D1F]">
                      Your YouTube / Music Playlists
                    </p>
                  </div>
                  <span className="text-[11px] text-[#86868B] tabular-nums">
                    {linkedPlaylists.length}
                  </span>
                </div>
                <ul className="divide-y divide-black/[0.06] max-h-64 overflow-y-auto">
                  {linkedPlaylists.map((pl) => {
                    const isImporting = importingPlaylistId === pl.id;
                    return (
                      <li key={pl.id} className="flex items-center justify-between gap-2 py-2 px-1">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-[#1D1D1F]">{pl.title}</p>
                          <p className="text-[11px] text-[#6E6E73] tabular-nums">
                            {pl.itemCount} items
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(importingPlaylistId)}
                          onClick={() => onImportLinkedPlaylist(pl)}
                          className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] hover:border-[#A52A2A]/40 hover:bg-[#FAF1F1] hover:text-[#A52A2A] disabled:opacity-50 transition-colors"
                        >
                          {isImporting ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{isImporting ? 'Importing...' : 'Import'}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          <div>
            {!activePlaylist ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.14] bg-white py-20 px-6 text-center">
                <FolderPlus className="h-10 w-10 text-[#86868B]" aria-hidden="true" />
                <h2 className="mt-4 text-base font-semibold text-[#1D1D1F]">
                  Select or create a playlist
                </h2>
                <p className="mt-1.5 max-w-md text-sm text-[#6E6E73]">
                  Organize long-form videos, music mixes, and podcast episodes into custom collections.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-[#1D1D1F]">{activePlaylist.name}</h2>
                    <p className="text-sm text-[#6E6E73] tabular-nums">
                      {activePlaylist.videos.length} saved items
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenAddModal(activePlaylist.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-3 py-2 text-xs font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors shadow-xs"
                    >
                      <ListPlus className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                      <span>Add Listing</span>
                    </button>
                    {activePlaylist.videos.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleCopyPlaylistLinks(activePlaylist)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-3 py-2 text-xs font-semibold text-[#48484A] hover:bg-[#F5F5F7] hover:text-[#1D1D1F] transition-colors shadow-xs"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy Links</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectPlMode) {
                              setSelectPlMode(false);
                              setSelectedPlIds([]);
                            } else {
                              setSelectPlMode(true);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-3 py-2 text-xs font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors shadow-xs"
                        >
                          <CheckSquare className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                          <span>{selectPlMode ? 'Cancel Select' : 'Select'}</span>
                        </button>
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1.5 shadow-xs">
                          <ArrowUpDown className="h-3.5 w-3.5 text-[#A52A2A]" aria-hidden="true" />
                          <label htmlFor="folder-sort-select" className="sr-only">
                            Sort folder items
                          </label>
                          <select
                            id="folder-sort-select"
                            value={folderSort}
                            onChange={(e) => setFolderSort(e.target.value as SortOption)}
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
                          onClick={() =>
                            onPlayCollection
                              ? onPlayCollection(sortedFolderVideos, false)
                              : onPlayVideo(sortedFolderVideos[0])
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#A52A2A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#8B2020] transition-colors shadow-xs"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          <span>Play In Order</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onPlayCollection
                              ? onPlayCollection(sortedFolderVideos, true)
                              : onPlayVideo(
                                  sortedFolderVideos[
                                    Math.floor(Math.random() * sortedFolderVideos.length)
                                  ]
                                )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-3 py-2 text-xs font-semibold text-[#1D1D1F] hover:border-[#A52A2A] hover:text-[#A52A2A] transition-colors shadow-xs"
                        >
                          <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Shuffle Play</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {selectPlMode && activePlaylist.videos.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 shadow-xs">
                    <span className="text-sm font-semibold text-[#1D1D1F] tabular-nums">
                      {selectedPlIds.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPlIds(
                          selectedPlIds.length === activePlaylist.videos.length
                            ? []
                            : activePlaylist.videos.map((v) => v.id)
                        )
                      }
                      className="rounded-lg border border-black/[0.1] px-2.5 py-1 text-xs font-medium text-[#48484A] hover:bg-[#F5F5F7]"
                    >
                      {selectedPlIds.length === activePlaylist.videos.length
                        ? 'Unselect All'
                        : 'Select All'}
                    </button>
                    <button
                      type="button"
                      disabled={selectedPlIds.length === 0}
                      onClick={() =>
                        setConfirmState({
                          kind: 'playlist-item-bulk',
                          playlistId: activePlaylist.id,
                          ids: selectedPlIds,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[#A52A2A] px-3 py-1 text-xs font-semibold text-white hover:bg-[#8B2020] disabled:opacity-40 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete Selected</span>
                    </button>
                  </div>
                )}

                {activePlaylist.videos.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-black/[0.14] bg-white p-8 text-center">
                    <p className="text-sm text-[#6E6E73]">
                      This folder is empty. Click Add Listing above or add items from Saved below.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-black/[0.07] rounded-2xl border border-black/[0.08] bg-white px-4 shadow-xs">
                    {sortedFolderVideos.map((video) => {
                      const isSelected = selectedPlIds.includes(video.id);
                      return (
                        <li
                          key={video.id}
                          onClick={() => {
                            if (selectPlMode) togglePlId(video.id);
                          }}
                          className={`flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center ${
                            selectPlMode ? 'cursor-pointer' : ''
                          }`}
                        >
                          {selectPlMode && (
                            <button
                              type="button"
                              aria-label={isSelected ? `Unselect ${video.title}` : `Select ${video.title}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                togglePlId(video.id);
                              }}
                              className="shrink-0 text-[#A52A2A]"
                            >
                              {isSelected ? (
                                <CheckSquare className="h-5 w-5" aria-hidden="true" />
                              ) : (
                                <Square className="h-5 w-5 text-[#C7C7CC]" aria-hidden="true" />
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              if (selectPlMode) {
                                e.stopPropagation();
                                togglePlId(video.id);
                                return;
                              }
                              onPlayVideo(video);
                            }}
                            className="w-full shrink-0 sm:w-40 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A]"
                          >
                            <VideoThumbnail src={video.thumbnail} alt={video.title} duration={video.duration} />
                          </button>

                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                if (selectPlMode) {
                                  e.stopPropagation();
                                  togglePlId(video.id);
                                  return;
                                }
                                onPlayVideo(video);
                              }}
                              className="text-left focus-visible:underline"
                            >
                              <h3 className="line-clamp-2 text-sm font-semibold text-[#1D1D1F] hover:text-[#A52A2A] transition-colors">
                                {video.title}
                              </h3>
                            </button>
                            <p className="mt-1 text-xs text-[#6E6E73]">
                              {video.channel} · {video.category}
                            </p>
                          </div>

                          {!selectPlMode && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({
                                  kind: 'playlist-item-single',
                                  playlistId: activePlaylist.id,
                                  video,
                                })
                              }
                              aria-label={`Remove ${video.title} from ${activePlaylist.name}`}
                              className="self-start rounded-lg p-2 text-[#6E6E73] hover:bg-[#A52A2A]/10 hover:text-[#A52A2A] sm:self-center transition-colors"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {bookmarks.some((b) => !activePlaylist.videos.some((v) => v.id === b.id)) && (
                  <div className="border-t border-black/[0.08] pt-5">
                    <h3 className="text-sm font-medium text-[#48484A]">Quick-add from Saved</h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {bookmarks
                        .filter((b) => !activePlaylist.videos.some((v) => v.id === b.id))
                        .slice(0, 6)
                        .map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => onAddToPlaylist(activePlaylist.id, b)}
                            className="inline-flex max-w-[260px] items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-3 py-1.5 text-xs text-[#1D1D1F] hover:border-[#A52A2A] hover:text-[#A52A2A] transition-colors shadow-xs"
                          >
                            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{b.title}</span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Listing Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-listing-title"
          onClick={() => setIsAddModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-black/[0.08] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="add-listing-title" className="text-lg font-bold tracking-tight text-[#1D1D1F]">
                  Add Listing to Library
                </h2>
                <p className="mt-1 text-sm text-[#6E6E73]">
                  Paste YouTube video links, YouTube playlists, or Spotify playlist/album links. Shorts are strictly blocked.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Close add listing dialog"
                className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmAddListing(e)} className="mt-4 space-y-4">
              <div>
                <label htmlFor="add-listing-dest" className="block text-xs font-semibold text-[#48484A]">
                  Destination
                </label>
                <select
                  id="add-listing-dest"
                  value={addTarget}
                  onChange={(e) => setAddTarget(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-black/[0.12] bg-[#F5F5F7] px-3 py-2 text-sm text-[#1D1D1F] focus:border-[#A52A2A] focus:bg-white focus:outline-none"
                >
                  <option value="saved">Auto (New Folder for Playlist / Saved)</option>
                  {onCreatePlaylistWithVideos && (
                    <option value="new-playlist">New Folder (auto-named)</option>
                  )}
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      Folder: {pl.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="add-listing-links" className="block text-xs font-semibold text-[#48484A]">
                  Video or Playlist Links (YouTube / Spotify)
                </label>
                <textarea
                  id="add-listing-links"
                  rows={4}
                  autoFocus
                  value={rawLinks}
                  onChange={(e) => {
                    setRawLinks(e.target.value);
                    if (addError) setAddError('');
                  }}
                  placeholder={`https://www.youtube.com/playlist?list=...\nhttps://open.spotify.com/playlist/...\nhttps://youtu.be/aqz-KE-bpKQ`}
                  className="mt-1 w-full rounded-xl border border-black/[0.12] bg-[#F5F5F7] px-3.5 py-2.5 font-mono text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#A52A2A] focus:bg-white focus:outline-none"
                />
              </div>

              {(parsedAdd.valid.length > 0 ||
                parsedAdd.playlists.length > 0 ||
                parsedAdd.shortsBlocked.length > 0) && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {parsedAdd.valid.length > 0 && (
                    <span className="font-medium text-emerald-700 tabular-nums">
                      {parsedAdd.valid.length} ready to add
                    </span>
                  )}
                  {parsedAdd.playlists.map((pl) => (
                    <span
                      key={`${pl.platform}:${pl.id}`}
                      className={`inline-flex items-center gap-1 font-medium ${
                        pl.platform === 'spotify' ? 'text-emerald-700' : 'text-[#A52A2A]'
                      }`}
                    >
                      <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />
                      {pl.platform === 'spotify'
                        ? `Spotify ${pl.entityType} detected`
                        : 'YouTube playlist detected'}
                    </span>
                  ))}
                  {parsedAdd.shortsBlocked.length > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-700 tabular-nums">
                      <ShieldBan className="h-3.5 w-3.5" aria-hidden="true" />
                      {parsedAdd.shortsBlocked.length} Short(s) blocked
                    </span>
                  )}
                </div>
              )}

              {addError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>{addError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isResolvingAdd}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#A52A2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8B2020] disabled:opacity-60 transition-colors"
                >
                  {isResolvingAdd && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {parsedAdd.playlists.length > 0 ? 'Import & Add' : 'Add to Library'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Popup Modal */}
      <ConfirmDialog
        isOpen={confirmState !== null && confirmCopy !== null}
        title={confirmCopy?.title ?? ''}
        body={confirmCopy?.body ?? ''}
        confirmLabel={confirmCopy?.action ?? 'Delete'}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmState(null)}
      />
    </section>
  );
}
