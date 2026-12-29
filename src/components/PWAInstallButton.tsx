import { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'compact' | 'footer';
  className?: string;
}

export function PWAInstallButton({
  variant = 'sidebar',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  const isAndroid =
    typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

  // Hide on Android and when the app cannot be installed
  if (isAndroid || isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleTrigger = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const label = isInstallable ? 'Install App' : 'Add to Home Screen';

  const buttonClasses =
    variant === 'compact'
      ? 'inline-flex items-center justify-center rounded-full border border-black/[0.08] bg-[#F5F5F7] p-2 text-[#48484A] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors'
      : variant === 'footer'
      ? 'inline-flex items-center gap-1.5 font-medium text-[#48484A] hover:text-[#A52A2A] transition-colors'
      : 'flex w-full items-center justify-center gap-2 rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-xs font-semibold text-[#1D1D1F] shadow-xs hover:bg-black/[0.04] transition-colors';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleTrigger()}
        aria-label={label}
        title={label}
        className={`${buttonClasses} ${className}`.trim()}
      >
        {isInstallable ? (
          <Download className="h-3.5 w-3.5 shrink-0 text-[#A52A2A]" aria-hidden="true" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#A52A2A]" aria-hidden="true" />
        )}
        {variant !== 'compact' && <span>{label}</span>}
      </button>

      {showGuide && isIOS && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-black/[0.08] bg-white p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2
                id="pwa-guide-title"
                className="text-base font-bold tracking-tight text-[#1D1D1F]"
              >
                Add to Home Screen
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="rounded-lg p-1 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F]">
              <Share className="h-4 w-4 text-[#A52A2A]" aria-hidden="true" />
              <span>iPhone &amp; iPad (Safari)</span>
            </div>
            <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[#48484A]">
              <li>
                Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
              </li>
              <li>
                Choose <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong>.
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl bg-[#A52A2A] py-2 text-sm font-semibold text-white hover:bg-[#8B2020] transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
