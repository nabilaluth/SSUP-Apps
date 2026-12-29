import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ListMusic,
  ListPlus,
  Loader2,
  Play,
  ShieldBan,
  X,
} from 'lucide-react';
import { parseBatchYouTubeLinks } from '../utils/youtube';
import type { VideoItem } from '../types/video';

interface BatchQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddBatchToQueue: (videos: VideoItem[], playFirst: boolean) => void;
  onImportedPlaylists?: (imported: Array<{ title: string; videos: VideoItem[] }>) => void;
}

interface ResolvedPreview {
  videoId: string;
  startSeconds: number;
  title: string;
  channel: string;
  thumbnail: string;
}

export function BatchQueueModal({
  isOpen,
  onClose,
  onAddBatchToQueue,
  onImportedPlaylists,
}: BatchQueueModalProps) {
  const [rawLinks, setRawLinks] = useState('');
  const [isResolving, setIsResolving] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [previews, setPreviews] = useState<ResolvedPreview[]>([]);
  const [error, setError] = useState('');

  const parsed = useMemo(() => parseBatchYouTubeLinks(rawLinks), [rawLinks]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isImporting, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    if (parsed.valid.length === 0) {
      setPreviews([]);
      setIsResolving(false);
      return;
    }

    let cancelled = false;
    setIsResolving(true);

    const timer = window.setTimeout(async () => {
      const targetItems = parsed.valid.slice(0, 25);
      const resolved = await Promise.all(
        targetItems.map(async (item): Promise<ResolvedPreview> => {
          try {
            const res = await fetch(`/api/oembed?videoId=${encodeURIComponent(item.videoId)}`);
            if (res.ok) {
              const data = await res.json();
              return {
                videoId: item.videoId,
                startSeconds: item.startSeconds,
                title: data.title || `YouTube Video (${item.videoId})`,
                channel: data.channel || 'YouTube',
                thumbnail: `https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`,
              };
            }
          } catch {
            // Fall through to ID-based preview
          }
          return {
            videoId: item.videoId,
            startSeconds: item.startSeconds,
            title: `YouTube Video (${item.videoId})`,
            channel: 'YouTube',
            thumbnail: `https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`,
          };
        })
      );

      if (!cancelled) {
        setPreviews(resolved);
        setIsResolving(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, rawLinks, parsed.valid.length]);

  if (!isOpen) return null;

  const totalActionable = parsed.valid.length + parsed.playlists.length;

  const buildDirectVideos = (): VideoItem[] => {
    const map = new Map(previews.map((p) => [p.videoId, p]));
    return parsed.valid.map((item) => {
      const meta = map.get(item.videoId);
      return {
        id: item.videoId,
        title: meta?.title || `YouTube Video (${item.videoId})`,
        channel: meta?.channel || 'YouTube',
        duration: 'HD',
        category: 'Documentaries',
        mediaFormat: 'video',
        thumbnail: `https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`,
        startSeconds: item.startSeconds,
        source: 'batch',
      };
    });
  };

  const handleAction = async (playFirst: boolean) => {
    if (!rawLinks.trim()) {
      setError('Paste a YouTube link, YouTube playlist URL, or Spotify playlist/album URL.');
      return;
    }

    if (totalActionable === 0) {
      if (parsed.shortsBlocked.length > 0) {
        setError('YouTube Shorts are blocked. Please paste standard video or playlist links.');
      } else {
        setError(
          'No valid links found. Use youtube.com/watch?v=..., youtube.com/playlist?list=..., or open.spotify.com/playlist/...'
        );
      }
      return;
    }

    setError('');
    setIsImporting(true);
    try {
      const collected: VideoItem[] = [...buildDirectVideos()];
      const seenIds = new Set(collected.map((v) => v.id));
      const importErrors: string[] = [];
      const importedPlaylists: Array<{ title: string; videos: VideoItem[] }> = [];

      for (const pl of parsed.playlists) {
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
          const title =
            typeof data.title === 'string' && data.title.trim()
              ? data.title.trim()
              : pl.platform === 'spotify'
              ? 'Spotify Playlist'
              : 'YouTube Playlist';
          importedPlaylists.push({ title, videos: playlistItems });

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
        setError(importErrors[0] || 'Could not import any playable videos from those links.');
        return;
      }

      if (importedPlaylists.length > 0 && onImportedPlaylists) {
        onImportedPlaylists(importedPlaylists);
      }

      onAddBatchToQueue(collected, playFirst);
      setRawLinks('');
      setPreviews([]);
      setError('');
      onClose();
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-modal-title"
      onClick={() => {
        if (!isImporting) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-black/[0.08] bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="batch-modal-title"
              className="text-lg font-bold tracking-tight text-[#1D1D1F]"
            >
              Add Links or Import Playlist
            </h2>
            <p className="mt-1 text-sm text-[#6E6E73]">
              Paste YouTube video links, YouTube playlists, or Spotify playlist/album links. Shorts are automatically blocked.
            </p>
          </div>
          <button
            type="button"
            disabled={isImporting}
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] disabled:opacity-40 transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="batch-youtube-links"
              className="block text-sm font-medium text-[#1D1D1F]"
            >
              YouTube Videos, YouTube Playlists, or Spotify Playlist Links
            </label>
            <textarea
              id="batch-youtube-links"
              rows={5}
              autoFocus
              value={rawLinks}
              disabled={isImporting}
              onChange={(e) => {
                setRawLinks(e.target.value);
                if (error) setError('');
              }}
              placeholder={`https://www.youtube.com/playlist?list=...\nhttps://open.spotify.com/playlist/...\nhttps://youtu.be/rFZHOHl-L8A`}
              className="mt-1.5 w-full rounded-xl border border-black/[0.12] bg-[#F5F5F7] px-3.5 py-3 font-mono text-xs leading-relaxed text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#A52A2A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#A52A2A]/20 disabled:opacity-60"
            />
          </div>

          {/* Live parsing summary */}
          {(parsed.valid.length > 0 ||
            parsed.playlists.length > 0 ||
            parsed.shortsBlocked.length > 0 ||
            parsed.invalid.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              {parsed.valid.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium tabular-nums">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {parsed.valid.length} video(s) ready
                </span>
              )}
              {parsed.playlists.map((pl) => (
                <span
                  key={`${pl.platform}:${pl.id}`}
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    pl.platform === 'spotify' ? 'text-emerald-700' : 'text-[#A52A2A]'
                  }`}
                >
                  <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />
                  {pl.platform === 'spotify'
                    ? `Spotify ${pl.entityType} detected`
                    : 'YouTube playlist detected'}
                </span>
              ))}
              {parsed.shortsBlocked.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium tabular-nums">
                  <ShieldBan className="h-3.5 w-3.5" aria-hidden="true" />
                  {parsed.shortsBlocked.length} Short(s) blocked
                </span>
              )}
              {parsed.duplicatesSkipped > 0 && (
                <span className="text-[#6E6E73] tabular-nums">
                  {parsed.duplicatesSkipped} duplicate(s) skipped
                </span>
              )}
              {parsed.invalid.length > 0 && (
                <span className="text-rose-600 tabular-nums">
                  {parsed.invalid.length} unrecognized
                </span>
              )}
            </div>
          )}

          {isImporting && (
            <div className="flex items-center gap-2 rounded-xl border border-black/[0.08] bg-[#FBFBFD] px-3.5 py-2.5 text-xs text-[#48484A]">
              <Loader2 className="h-4 w-4 animate-spin text-[#A52A2A]" aria-hidden="true" />
              <span>
                Importing playlist tracks (Spotify tracks are matched to ad-free YouTube audio)...
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Resolved Video Preview */}
          {(isResolving || previews.length > 0) && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-black/[0.08] bg-[#FBFBFD] divide-y divide-black/[0.06]">
              {isResolving && previews.length === 0 ? (
                <div className="flex items-center gap-2 p-4 text-xs text-[#6E6E73]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#A52A2A]" aria-hidden="true" />
                  <span>Loading video titles...</span>
                </div>
              ) : (
                previews.map((item, idx) => (
                  <div key={item.videoId} className="flex items-center gap-3 p-2.5">
                    <span className="w-5 shrink-0 font-mono text-xs tabular-nums text-[#86868B] text-center">
                      {idx + 1}
                    </span>
                    <PreviewThumb videoId={item.videoId} src={item.thumbnail} alt={item.title} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#1D1D1F]">{item.title}</p>
                      <p className="truncate text-[11px] text-[#6E6E73]">
                        {item.channel}
                        {item.startSeconds > 0 ? ` · starts at ${item.startSeconds}s` : ''}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={isImporting}
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] disabled:opacity-40 transition-colors"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={isImporting}
              onClick={() => void handleAction(false)}
              className="inline-flex items-center gap-2 rounded-lg border border-black/[0.12] bg-[#F5F5F7] px-4 py-2 text-sm font-semibold text-[#1D1D1F] hover:bg-black/[0.08] disabled:opacity-50 transition-colors"
            >
              <ListPlus className="h-4 w-4" aria-hidden="true" />
              <span>
                {parsed.playlists.length > 0 ? 'Import & Queue' : 'Add All to Queue'}
                {parsed.valid.length > 0 && parsed.playlists.length === 0
                  ? ` (${parsed.valid.length})`
                  : ''}
              </span>
            </button>

            <button
              type="button"
              disabled={isImporting}
              onClick={() => void handleAction(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#A52A2A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#8B2020] disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A]"
            >
              {isImporting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              )}
              <span>Play First &amp; Queue Rest</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PreviewThumb({
  videoId,
  src,
  alt,
}: {
  videoId: string;
  src: string;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        aria-label={`${alt} (${videoId})`}
        className="flex h-10 w-16 shrink-0 items-center justify-center rounded border border-black/[0.08] bg-[#EBEBEF] text-[#6E6E73]"
      >
        <Play className="h-3.5 w-3.5 fill-current ml-0.5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      onLoad={(e) => {
        const img = e.currentTarget;
        if (img.naturalWidth > 0 && img.naturalWidth <= 120 && img.naturalHeight <= 90) {
          setFailed(true);
        }
      }}
      className="h-10 w-16 shrink-0 rounded object-cover bg-[#EBEBEF]"
    />
  );
}
