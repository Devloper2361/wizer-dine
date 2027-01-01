'use client';

import React from 'react';
import { ShieldAlert, LogOut } from 'lucide-react';
import type { ImpersonationSession } from '@/src/types';

interface ImpersonationBannerProps {
  session: ImpersonationSession;
  onExit: () => void;
  exiting?: boolean;
  /** Optional extra note when inspecting a suspended tenant. */
  isSuspendedOverride?: boolean;
}

export default function ImpersonationBanner({
  session,
  onExit,
  exiting = false,
  isSuspendedOverride = false,
}: ImpersonationBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-50 w-full bg-amber-500 text-slate-950 border-b border-amber-600/40 shadow-md"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-950 text-amber-400">
            <ShieldAlert className="w-3.5 h-3.5" />
          </span>
          <span className="truncate">
            Super Admin Impersonation • Viewing as{' '}
            <strong className="font-bold">{session.restaurantName}</strong> (
            <span className="font-mono text-[11px] sm:text-xs">{session.slug}</span>) • Session
            active
            {isSuspendedOverride ? (
              <span className="ml-2 inline-flex items-center rounded bg-rose-700 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                Suspended Override
              </span>
            ) : null}
          </span>
        </div>

        <button
          type="button"
          onClick={onExit}
          disabled={exiting}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{exiting ? 'Exiting…' : 'Exit Impersonation'}</span>
        </button>
      </div>
    </div>
  );
}
