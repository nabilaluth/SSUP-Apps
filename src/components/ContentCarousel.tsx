import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ContentCarouselProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}

export function ContentCarousel({ title, subtitle, action, children }: ContentCarouselProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = Math.max(el.clientWidth * 0.78, 320);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#1D1D1F] sm:text-xl">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-[#6E6E73] sm:text-sm">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2">
          {action}
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollByAmount('left')}
              aria-label={`Scroll ${title} left`}
              className="rounded-lg border border-black/[0.1] bg-white p-1.5 text-[#48484A] hover:bg-[#F5F5F7] hover:text-[#1D1D1F] transition-colors shadow-xs"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollByAmount('right')}
              aria-label={`Scroll ${title} right`}
              className="rounded-lg border border-black/[0.1] bg-white p-1.5 text-[#48484A] hover:bg-[#F5F5F7] hover:text-[#1D1D1F] transition-colors shadow-xs"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-2"
      >
        {children}
      </div>
    </section>
  );
}
