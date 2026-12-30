'use client';

import React, { useState } from 'react';
import { Download, Share, X, Smartphone, PlusSquare } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { getContrastTextColor, hexToRgba } from '@/src/lib/billing';

interface PwaInstallBannerProps {
  restaurantName: string;
  primaryColor: string;
}

export function PwaInstallBanner({
  restaurantName,
  primaryColor,
}: PwaInstallBannerProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || dismissed) return null;

  const accentFg = getContrastTextColor(primaryColor);

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide((prev) => !prev);
    } else {
      setShowIOSGuide((prev) => !prev);
    }
  };

  return (
    <div className="relative">
      <div
        data-testid="pwa-install-banner"
        className="px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3"
        style={{
          backgroundColor: hexToRgba(primaryColor, 0.06),
          borderColor: hexToRgba(primaryColor, 0.22),
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: primaryColor, color: accentFg }}
          >
            <Smartphone className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              Install {restaurantName} App
            </p>
            <p className="text-[11px] text-slate-600 truncate">
              {isIOS
                ? 'Tap Share → Add to Home Screen for 1-tap ordering'
                : 'Faster menu browsing & live order updates on your phone'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleAction()}
            data-testid="pwa-install-button"
            className="h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-opacity hover:opacity-90"
            style={{ backgroundColor: primaryColor, color: accentFg }}
          >
            {isInstallable ? (
              <>
                <Download className="w-3.5 h-3.5" />
                Install App
              </>
            ) : isIOS ? (
              <>
                <Share className="w-3.5 h-3.5" />
                How to Install
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Install App
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowIOSGuide(false);
              setDismissed(true);
            }}
            aria-label="Dismiss install app banner"
            data-testid="pwa-dismiss-button"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/70"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showIOSGuide && (
        <div
          data-testid="pwa-install-guide"
          role="dialog"
          aria-label="How to install app"
          className="mt-2 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg text-xs text-slate-700 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">
              {isIOS
                ? 'Install on iPhone / iPad (Safari)'
                : 'Add to Home Screen'}
            </span>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              aria-label="Close install instructions"
              className="p-1 rounded text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {isIOS ? (
            <ol className="space-y-1.5 text-[11px] leading-relaxed text-slate-600">
              <li className="flex items-center gap-2">
                <Share className="w-3.5 h-3.5 text-slate-900 shrink-0" />
                <span>
                  1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <PlusSquare className="w-3.5 h-3.5 text-slate-900 shrink-0" />
                <span>
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
            </ol>
          ) : (
            <p className="text-[11px] leading-relaxed text-slate-600">
              Open this page in Chrome or Edge on Android/Desktop and select{' '}
              <strong>Install App</strong> from the browser menu — or on iOS
              Safari, tap <strong>Share → Add to Home Screen</strong>.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
