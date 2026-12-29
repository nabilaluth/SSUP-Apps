import { useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import type { VideoItem } from '../types/video';
import { VideoThumbnail } from './VideoThumbnail';

interface HistoryViewProps {
  history: VideoItem[];
  onPlayVideo: (video: VideoItem) => void;
  onRemoveItem: (videoId: string) => void;
  onClearHistory: () => void;
  onBrowse: () => void;
}

function formatWatchedTime(timestamp?: number): string {
  if (!timestamp) return 'Just now';
  const diffMin = Math.floor((Date.now() - timestamp) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  return new Date(timestamp).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function HistoryView({
  history,
  onPlayVideo,
  onRemoveItem,
  onClearHistory,
  onBrowse,
}: HistoryViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <section className="mx-auto max-w-[1120px] px-4 py-8 sm:px-6 lg:px-10 pb-28">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-black/[0.08] pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F] sm:text-3xl">History</h1>
          <p className="mt-1 text-sm text-[#6E6E73]">
            Watch and listening history stays strictly local on your device.
          </p>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="rounded-lg bg-[#A52A2A] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#8B2020] transition-colors"
                >
                  Confirm Clear All
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-black/[0.1] bg-white px-3.5 py-2 text-sm font-medium text-[#48484A] hover:bg-[#F5F5F7] transition-colors"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="rounded-lg border border-black/[0.1] bg-white px-3.5 py-2 text-sm font-medium text-[#48484A] hover:bg-[#F5F5F7] hover:text-[#1D1D1F] transition-colors"
              >
                Clear History
              </button>
            )}
          </div>
        )}
      </div>

      {history.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.14] bg-white py-20 px-6 text-center">
          <History className="h-10 w-10 text-[#86868B]" aria-hidden="true" />
          <h2 className="mt-4 text-base font-semibold text-[#1D1D1F]">No watch history yet</h2>
          <p className="mt-1.5 max-w-md text-sm text-[#6E6E73]">
            Videos, music sessions, and podcasts you play will appear here to resume anytime.
          </p>
          <button
            type="button"
            onClick={onBrowse}
            className="mt-5 rounded-lg bg-[#A52A2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8B2020] transition-colors"
          >
            Explore Home
          </button>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-black/[0.07]">
          {history.map((video) => (
            <li
              key={`${video.id}-${video.watchedAt ?? 0}`}
              className="group flex flex-col gap-4 py-4 sm:flex-row sm:items-center"
            >
              <button
                type="button"
                onClick={() => onPlayVideo(video)}
                className="w-full shrink-0 sm:w-44 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A] rounded-xl"
                aria-label={`Replay ${video.title}`}
              >
                <VideoThumbnail src={video.thumbnail} alt={video.title} duration={video.duration} />
              </button>

              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => onPlayVideo(video)} className="text-left focus-visible:underline">
                  <h3 className="line-clamp-2 text-base font-semibold text-[#1D1D1F] group-hover:text-[#A52A2A] transition-colors">
                    {video.title}
                  </h3>
                </button>
                <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-[#6E6E73]">
                  <span>{video.channel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{video.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatWatchedTime(video.watchedAt)}</span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => onRemoveItem(video.id)}
                aria-label={`Remove ${video.title} from history`}
                className="self-start rounded-lg p-2 text-[#6E6E73] hover:bg-[#A52A2A]/10 hover:text-[#A52A2A] sm:self-center transition-colors"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
