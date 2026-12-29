import { useState } from 'react';
import { Play } from 'lucide-react';
import { getSafeThumbnailUrl } from '../utils/youtube';

interface VideoThumbnailProps {
  src: string;
  alt: string;
  duration?: string;
  className?: string;
  priority?: boolean;
}

export function VideoThumbnail({
  src,
  alt,
  duration,
  className = '',
  priority = false,
}: VideoThumbnailProps) {
  const [fallbackStage, setFallbackStage] = useState<'primary' | 'mq' | 'box'>('primary');
  const safeSrc = getSafeThumbnailUrl(src);
  const resolvedSrc =
    fallbackStage === 'mq' && safeSrc.includes('/maxresdefault.jpg')
      ? safeSrc.replace('/maxresdefault.jpg', '/mqdefault.jpg')
      : safeSrc;

  const handleImgError = () => {
    if (fallbackStage === 'primary' && safeSrc.includes('/maxresdefault.jpg')) {
      setFallbackStage('mq');
    } else {
      setFallbackStage('box');
    }
  };

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-xl bg-[#EBEBEF] shadow-xs ring-1 ring-black/[0.06] ${className}`}
    >
      {fallbackStage !== 'box' && resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          referrerPolicy="no-referrer"
          onError={handleImgError}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalWidth <= 120 && img.naturalHeight <= 90) {
              handleImgError();
            }
          }}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#F5F5F7] to-[#E5E5EA] p-4 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#A52A2A] shadow-xs">
            <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
          </div>
          <span className="line-clamp-2 max-w-[85%] text-xs font-medium text-[#48484A]">
            {alt}
          </span>
        </div>
      )}

      {/* Subtle hover play cue */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-200 group-hover:bg-black/35"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#A52A2A] text-white shadow-lg shadow-black/50">
          <Play className="h-5 w-5 fill-current ml-0.5" />
        </div>
      </div>

      {duration && (
        <span
          className={`absolute bottom-2.5 right-2.5 rounded px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums tracking-tight ${
            duration === 'LIVE'
              ? 'bg-[#A52A2A] text-white'
              : 'bg-black/80 text-zinc-100 backdrop-blur-xs'
          }`}
        >
          {duration}
        </span>
      )}
    </div>
  );
}
