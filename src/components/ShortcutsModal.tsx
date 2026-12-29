import { useEffect } from 'react';
import { X } from 'lucide-react';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: '/', desc: 'Focus search bar' },
  { key: 'K / Space', desc: 'Play or pause active video/audio' },
  { key: 'M', desc: 'Mute or unmute audio' },
  { key: 'C', desc: 'Toggle subtitles / captions' },
  { key: 'T', desc: 'Toggle theater mode' },
  { key: 'N', desc: 'Skip to next item in queue' },
  { key: '?', desc: 'Open keyboard shortcuts' },
  { key: 'Esc', desc: 'Close active dialog' },
];

export function ShortcutsModal({ isOpen, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-black/[0.08] bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="shortcuts-title" className="text-lg font-bold tracking-tight text-[#1D1D1F]">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <dl className="mt-4 divide-y divide-black/[0.07]">
          {SHORTCUTS.map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-4 py-3 text-sm">
              <dt className="text-[#48484A]">{item.desc}</dt>
              <dd className="shrink-0 rounded border border-black/[0.1] bg-[#F5F5F7] px-2 py-0.5 font-mono text-xs text-[#1D1D1F]">
                {item.key}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
