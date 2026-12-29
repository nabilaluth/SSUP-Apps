import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  ListPlus,
  ListVideo,
  Play,
  Trash2,
} from 'lucide-react';
import type { VideoItem } from '../types/video';
import { ConfirmDialog } from './ConfirmDialog';
import { VideoThumbnail } from './VideoThumbnail';

interface QueueViewProps {
  queue: VideoItem[];
  onPlayVideo: (video: VideoItem) => void;
  onMoveItem: (fromIndex: number, toIndex: number) => void;
  onRemoveItem: (videoId: string) => void;
  onClearQueue: () => void;
  onOpenBatchModal: () => void;
  onBrowse: () => void;
  onNotify?: (message: string) => void;
}

type QueueConfirmState =
  | { kind: 'remove-single'; video: VideoItem }
  | { kind: 'clear-all' };

export function QueueView({
  queue,
  onPlayVideo,
  onMoveItem,
  onRemoveItem,
  onClearQueue,
  onOpenBatchModal,
  onBrowse,
  onNotify,
}: QueueViewProps) {
  const [confirmState, setConfirmState] = useState<QueueConfirmState | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const handleConfirm = () => {
    if (!confirmState) return;
    if (confirmState.kind === 'remove-single') {
      onRemoveItem(confirmState.video.id);
    } else if (confirmState.kind === 'clear-all') {
      onClearQueue();
    }
    setConfirmState(null);
  };

  const handleCopyAllLinks = async () => {
    const links = queue.map((v) => `https://www.youtube.com/watch?v=${v.id}`).join('\n');
    try {
      await navigator.clipboard.writeText(links);
      onNotify?.(`Copied ${queue.length} queue link(s) to clipboard.`);
    } catch {
      onNotify?.('Could not copy queue links.');
    }
  };

  return (
    <section className="mx-auto max-w-[1120px] px-4 py-8 sm:px-6 lg:px-10 pb-28">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-black/[0.08] pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F] sm:text-3xl">Queue</h1>
          <p className="mt-1 text-sm text-[#6E6E73]">
            Drag rows to reorder, paste YouTube links, or import full YouTube &amp; Spotify playlists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenBatchModal}
            className="inline-flex items-center gap-2 rounded-lg border border-black/[0.1] bg-white px-3.5 py-2 text-sm font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors shadow-xs"
          >
            <ListPlus className="h-4 w-4 text-[#A52A2A]" aria-hidden="true" />
            <span>Add Links / Playlist</span>
          </button>

          {queue.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => void handleCopyAllLinks()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.1] bg-white px-3.5 py-2 text-sm font-medium text-[#48484A] hover:bg-[#F5F5F7] hover:text-[#1D1D1F] transition-colors"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>Copy All</span>
              </button>
              <button
                type="button"
                onClick={() => onPlayVideo(queue[0])}
                className="inline-flex items-center gap-2 rounded-lg bg-[#A52A2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8B2020] transition-colors shadow-xs"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Play All</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmState({ kind: 'clear-all' })}
                className="rounded-lg border border-black/[0.1] bg-white px-3.5 py-2 text-sm font-medium text-[#48484A] hover:border-[#A52A2A]/40 hover:bg-[#FAF1F1] hover:text-[#A52A2A] transition-colors"
              >
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      {queue.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.14] bg-white py-20 px-6 text-center">
          <ListVideo className="h-10 w-10 text-[#86868B]" aria-hidden="true" />
          <h2 className="mt-4 text-base font-semibold text-[#1D1D1F]">Your queue is empty</h2>
          <p className="mt-1.5 max-w-md text-sm text-[#6E6E73]">
            Paste multiple YouTube links or drop a YouTube / Spotify playlist link to build a continuous ad-free queue.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenBatchModal}
              className="rounded-lg bg-[#A52A2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8B2020] transition-colors"
            >
              Add Links or Playlist
            </button>
            <button
              type="button"
              onClick={onBrowse}
              className="rounded-lg border border-black/[0.1] bg-white px-4 py-2 text-sm font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors"
            >
              Browse Home
            </button>
          </div>
        </div>
      ) : (
        <ol className="mt-6 space-y-2">
          {queue.map((video, idx) => {
            const isDragging = dragIndex === idx;
            const isDragOver = dragOverIndex === idx && dragIndex !== idx;
            return (
              <li
                key={video.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  if (dragIndex === null) return;
                  e.preventDefault();
                  setDragOverIndex(idx);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null && dragIndex !== idx) {
                    onMoveItem(dragIndex, idx);
                  }
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                className={`group flex flex-col gap-4 rounded-xl border p-3 transition-colors sm:flex-row sm:items-center ${
                  isDragOver
                    ? 'border-[#A52A2A] bg-[#FAF1F1]'
                    : isDragging
                    ? 'border-black/[0.12] bg-[#F5F5F7] opacity-60'
                    : 'border-transparent hover:border-black/[0.06] hover:bg-[#FBFBFD]'
                }`}
              >
                <div className="hidden items-center gap-1.5 sm:flex shrink-0">
                  <span
                    aria-hidden="true"
                    title="Drag to reorder"
                    className="cursor-grab active:cursor-grabbing text-[#C7C7CC] group-hover:text-[#6E6E73] transition-colors"
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>
                  <span className="w-5 font-mono text-sm tabular-nums text-[#86868B]">
                    {idx + 1}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onPlayVideo(video)}
                  className="w-full shrink-0 sm:w-44 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A] rounded-xl"
                  aria-label={`Play ${video.title}`}
                >
                  <VideoThumbnail src={video.thumbnail} alt={video.title} duration={video.duration} />
                </button>

                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onPlayVideo(video)}
                    className="text-left focus-visible:outline-none focus-visible:underline"
                  >
                    <h3 className="line-clamp-2 text-base font-semibold text-[#1D1D1F] group-hover:text-[#A52A2A] transition-colors">
                      {video.title}
                    </h3>
                  </button>
                  <p className="mt-1 text-sm text-[#6E6E73]">
                    {video.channel} <span aria-hidden="true">·</span> {video.category}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveItem(idx, idx - 1)}
                    aria-label={`Move ${video.title} up`}
                    className="rounded-lg p-2 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] disabled:opacity-30 disabled:pointer-events-none transition-colors"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === queue.length - 1}
                    onClick={() => onMoveItem(idx, idx + 1)}
                    aria-label={`Move ${video.title} down`}
                    className="rounded-lg p-2 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] disabled:opacity-30 disabled:pointer-events-none transition-colors"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmState({ kind: 'remove-single', video })}
                    aria-label={`Remove ${video.title} from queue`}
                    className="rounded-lg p-2 text-[#6E6E73] hover:bg-[#A52A2A]/10 hover:text-[#A52A2A] transition-colors"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <ConfirmDialog
        isOpen={confirmState !== null}
        title={
          confirmState?.kind === 'clear-all'
            ? `Clear all ${queue.length} items from queue?`
            : 'Remove item from queue?'
        }
        body={
          confirmState?.kind === 'clear-all'
            ? 'Every video currently waiting in your queue will be removed.'
            : confirmState?.kind === 'remove-single'
            ? `"${confirmState.video.title}" will be removed from your queue.`
            : ''
        }
        confirmLabel={confirmState?.kind === 'clear-all' ? 'Clear Queue' : 'Remove'}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmState(null)}
      />
    </section>
  );
}
