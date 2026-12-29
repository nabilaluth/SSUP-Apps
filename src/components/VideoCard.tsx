import { BadgeCheck, Bookmark, BookmarkCheck, Headphones, ListPlus, Check } from 'lucide-react';
import type { VideoItem } from '../types/video';
import { VideoThumbnail } from './VideoThumbnail';

interface VideoCardProps {
  video: VideoItem;
  isSaved: boolean;
  isQueued: boolean;
  onPlay: (video: VideoItem) => void;
  onPlayAudio?: (video: VideoItem) => void;
  onToggleSave: (video: VideoItem) => void;
  onAddToQueue: (video: VideoItem) => void;
  compact?: boolean;
}

export function VideoCard({
  video,
  isSaved,
  isQueued,
  onPlay,
  onPlayAudio,
  onToggleSave,
  onAddToQueue,
  compact = false,
}: VideoCardProps) {
  return (
    <article
      className={`group flex flex-col gap-3 ${
        compact ? 'w-[280px] sm:w-[300px] shrink-0 snap-start' : 'w-full'
      }`}
    >
      <button
        type="button"
        onClick={() => onPlay(video)}
        className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A] rounded-xl"
        aria-label={`Play ${video.title}`}
      >
        <VideoThumbnail src={video.thumbnail} alt={video.title} duration={video.duration} />
      </button>

      <div className="flex flex-col gap-1.5 px-0.5">
        <button
          type="button"
          onClick={() => onPlay(video)}
          className="text-left focus-visible:outline-none focus-visible:underline"
        >
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug tracking-tight text-[#1D1D1F] group-hover:text-[#A52A2A] transition-colors">
            {video.title}
          </h3>
        </button>

        {/* Unboxed single-line metadata with typographic separators */}
        <p className="flex items-center gap-1 truncate text-[13px] text-[#6E6E73]">
          <span className="truncate font-medium text-[#48484A]">{video.channel}</span>
          {(video.isOfficialArtist || video.isVerified) && (
            <BadgeCheck
              className="h-3.5 w-3.5 shrink-0 text-[#A52A2A]"
              aria-label={video.isOfficialArtist ? 'Official Artist' : 'Verified'}
            />
          )}
          {video.isTopicTrack ? (
            <span className="shrink-0 text-[#A52A2A] font-medium">· Topic</span>
          ) : null}
          {video.views ? <span className="shrink-0">· {video.views}</span> : null}
          {video.published &&
          /(ago|day|week|month|year|hour|minute|streamed|premiered|\d{4})/i.test(video.published) ? (
            <span className="shrink-0">· {video.published}</span>
          ) : null}
        </p>

        {/* Quiet action controls */}
        <div className="mt-0.5 flex items-center gap-3 text-xs">
          <button
            type="button"
            onClick={() => onAddToQueue(video)}
            aria-label={isQueued ? `Remove ${video.title} from queue` : `Add ${video.title} to queue`}
            title={isQueued ? 'Click to remove from queue' : 'Add to queue'}
            className={`inline-flex items-center gap-1 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A] rounded px-1 py-0.5 -ml-1 ${
              isQueued ? 'text-[#A52A2A] font-medium hover:text-[#7A1C1C]' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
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
            onClick={() => onToggleSave(video)}
            aria-label={isSaved ? `Remove ${video.title} from library` : `Save ${video.title} to library`}
            className={`inline-flex items-center gap-1 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A] rounded px-1 py-0.5 ${
              isSaved ? 'text-[#A52A2A] font-medium' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            {isSaved ? (
              <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isSaved ? 'Saved' : 'Save'}</span>
          </button>

          {onPlayAudio && (
            <button
              type="button"
              onClick={() => onPlayAudio(video)}
              aria-label={`Listen to ${video.title} in audio mode`}
              className="inline-flex items-center gap-1 whitespace-nowrap text-[#6E6E73] hover:text-[#A52A2A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A] rounded px-1 py-0.5"
            >
              <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Audio</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
