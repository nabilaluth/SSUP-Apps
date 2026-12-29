import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  hasMiniDock?: boolean;
}

export function OfflineIndicator({ hasMiniDock = false }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-4 lg:left-[264px] z-50 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/95 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-lg backdrop-blur-md ${
        hasMiniDock ? 'bottom-20' : 'bottom-5'
      }`}
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
      <span>Offline — Cached shell active</span>
    </div>
  );
}
