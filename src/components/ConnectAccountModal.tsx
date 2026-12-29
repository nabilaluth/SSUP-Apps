import { useEffect } from 'react';
import { Check, Heart, Lock, X } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface ConnectAccountModalProps {
  isOpen: boolean;
  isLoading: boolean;
  onClose: () => void;
  onConnect: () => void;
}

export function ConnectAccountModal({
  isOpen,
  isLoading,
  onClose,
  onConnect,
}: ConnectAccountModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const benefits = [
    'Get personalized Home recommendations with zero Shorts.',
    'Browse your YouTube liked videos and subscriptions in one place.',
    'Import your YouTube and YouTube Music playlists directly into Library.',
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-yt-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md max-h-[90dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-black/[0.1] bg-white shadow-2xl"
      >
        {/* Clean Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-1.5">
            <Heart
              className="h-4 w-4 shrink-0 fill-[#A52A2A] text-[#A52A2A]"
              aria-hidden="true"
            />
            <span className="font-brand text-[16px] font-extrabold leading-none text-[#1D1D1F]">
              ssup
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body for Portrait & Landscape Phones */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 space-y-4">
          <div className="space-y-1">
            <h2
              id="connect-yt-title"
              className="text-base sm:text-lg font-bold tracking-tight text-[#1D1D1F] leading-snug"
            >
              Connect with your YouTube Account
            </h2>
            <p className="text-[13px] sm:text-sm leading-relaxed text-[#6E6E73]">
              Sign in with Google to tailor ssup around what you actually watch and listen to.
            </p>
          </div>

          <ul className="space-y-2.5 text-[13px] sm:text-sm text-[#48484A]">
            {benefits.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FAF1F1]">
                  <Check className="h-3 w-3 text-[#A52A2A]" aria-hidden="true" />
                </span>
                <span className="leading-snug">{item}</span>
              </li>
            ))}
          </ul>

          <div className="flex items-start gap-2.5 rounded-2xl bg-[#F5F5F7] px-3.5 py-2.5 text-xs leading-relaxed text-[#6E6E73]">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#48484A]" aria-hidden="true" />
            <span>
              Read-only YouTube access. Your sign-in token stays in memory only and is never saved on our server.
            </span>
          </div>
        </div>

        {/* Sticky Action Footer with Safe-Area Bottom Padding */}
        <div className="shrink-0 border-t border-black/[0.06] bg-white px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4 space-y-2">
          <GoogleSignInButton
            onClick={() => {
              onClose();
              onConnect();
            }}
            isLoading={isLoading}
            label="Connect with Google"
            className="w-full"
          />
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl py-2 text-xs font-semibold text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F] transition-colors"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
