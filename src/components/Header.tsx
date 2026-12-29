import { ListPlus } from 'lucide-react';
import type { ActiveView } from '../types/video';

interface HeaderProps {
  activeView: ActiveView;
  queueCount: number;
  savedCount: number;
  onNavigate: (view: ActiveView) => void;
  onOpenBatchModal: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveView; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'music', label: 'Music' },
  { id: 'queue', label: 'Queue' },
  { id: 'library', label: 'Library' },
  { id: 'history', label: 'History' },
];

export function Header({
  activeView,
  queueCount,
  savedCount,
  onNavigate,
  onOpenBatchModal,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 h-16 border-b border-blue-950/60 bg-[#030712]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8 lg:px-10">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="whitespace-nowrap shrink-0 text-left text-lg font-extrabold tracking-tight text-white hover:text-blue-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-sm"
        >
          LayarBebas
        </button>

        {/* Zone 2: 5 clean single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive =
              activeView === item.id || (activeView === 'watch' && item.id === 'home');
            const count =
              item.id === 'queue' ? queueCount : item.id === 'library' ? savedCount : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative whitespace-nowrap shrink-0 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-sm ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                {count > 0 && (
                  <>
                    {' '}
                    <span className="ml-0.5 font-mono text-[11px] tabular-nums text-blue-400/90">
                      {count}
                    </span>
                  </>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-[21px] left-0 right-0 h-[2px] bg-gradient-to-r from-[#2563EB] to-[#60A5FA]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenBatchModal}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] focus-visible:ring-offset-2 focus-visible:ring-offset-[#030712]"
          >
            <ListPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Add Links</span>
          </button>
        </div>
      </div>
    </header>
  );
}

export function MobileNavBar({
  activeView,
  queueCount,
  savedCount,
  onNavigate,
}: Pick<HeaderProps, 'activeView' | 'queueCount' | 'savedCount' | 'onNavigate'>) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden sticky top-16 z-30 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-blue-950/60 bg-[#030712]/90 px-4 py-2 backdrop-blur-xl"
    >
      {NAV_ITEMS.map((item) => {
        const isActive =
          activeView === item.id || (activeView === 'watch' && item.id === 'home');
        const count =
          item.id === 'queue' ? queueCount : item.id === 'library' ? savedCount : 0;

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              isActive
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-400 hover:bg-blue-950/60 hover:text-white'
            }`}
          >
            {item.label}
            {count > 0 && (
              <>
                {' '}
                <span className="ml-0.5 font-mono text-[11px] tabular-nums opacity-80">
                  {count}
                </span>
              </>
            )}
          </button>
        );
      })}
    </nav>
  );
}
