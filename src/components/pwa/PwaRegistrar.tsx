'use client';

import { useEffect } from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/src/hooks/usePWAInstall';

export function PwaRegistrar() {
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((registration) => {
          registration.update().catch(() => undefined);
        })
        .catch(() => {
          // Silently ignore registration issues in restricted iframe/dev contexts
        });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
      return () => window.removeEventListener('load', register);
    }
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-indicator"
      className="fixed bottom-4 left-4 z-50 px-3.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold shadow-lg inline-flex items-center gap-2 print-hide"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      Offline Mode — Showing cached menu data
    </div>
  );
}
