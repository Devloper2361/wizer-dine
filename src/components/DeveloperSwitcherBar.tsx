'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Store,
  Smartphone,
  ChevronDown,
  Cloud,
  HardDrive,
  LogOut,
  Lock,
} from 'lucide-react';
import type { DataMode, PortalView, Restaurant } from '@/src/types';

interface DeveloperSwitcherBarProps {
  activePortal: PortalView;
  onChangePortal: (portal: PortalView) => void;
  restaurants: Restaurant[];
  selectedRestaurantId: string;
  onSelectRestaurant: (restaurantId: string) => void;
  dataMode: DataMode;
  userEmail?: string | null;
  onSignOut?: () => void;
  impersonationLocked?: boolean;
}

const PORTALS: {
  id: PortalView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'admin', label: 'Super Admin Panel', shortLabel: 'Admin', icon: ShieldCheck },
  { id: 'owner', label: 'Restaurant Owner Panel', shortLabel: 'Owner', icon: Store },
  { id: 'storefront', label: 'Customer Storefront', shortLabel: 'Storefront', icon: Smartphone },
];

export function DeveloperSwitcherBar({
  activePortal,
  onChangePortal,
  restaurants,
  selectedRestaurantId,
  onSelectRestaurant,
  dataMode,
  userEmail,
  onSignOut,
  impersonationLocked = false,
}: DeveloperSwitcherBarProps) {
  const activeRestaurant = restaurants.find((r) => r.id === selectedRestaurantId);
  const isCloud = dataMode === 'supabase';

  return (
    <div
      className="sticky top-0 z-50 bg-slate-950 text-white border-b border-slate-800"
      role="region"
      aria-label="Portal Switcher"
    >
      <div className="max-w-[1440px] mx-auto px-2.5 sm:px-6 h-12 flex items-center justify-between gap-1.5 sm:gap-3">
        {/* Left: Platform Wordmark + Data Mode Badge */}
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/"
            className="hidden sm:inline-flex text-sm font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-slate-200 transition-colors"
          >
            ThaliDesk
          </Link>
          <span
            data-testid="data-mode-badge"
            title={isCloud ? 'Live Cloud (Supabase)' : 'Demo Mode (Local)'}
            aria-label={isCloud ? 'Live Cloud (Supabase)' : 'Demo Mode (Local)'}
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded border text-[10px] sm:text-[11px] font-medium whitespace-nowrap shrink-0 ${
              isCloud
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            {isCloud ? (
              <Cloud className="w-3 h-3 shrink-0" />
            ) : (
              <HardDrive className="w-3 h-3 shrink-0" />
            )}
            <span className="hidden md:inline">
              {isCloud ? 'Live Cloud (Supabase)' : 'Demo Mode (Local)'}
            </span>
            <span className="hidden sm:inline md:hidden">
              {isCloud ? 'Live Cloud' : 'Demo Mode'}
            </span>
            <span className="sm:hidden">{isCloud ? 'Cloud' : 'Demo'}</span>
          </span>
        </div>

        {/* Center: 3-Portal Switcher */}
        <nav
          className="flex items-center gap-0.5 sm:gap-1 bg-slate-900 p-0.5 sm:p-1 rounded-lg border border-slate-800 shrink-0"
          aria-label="Switch portal view"
        >
          {PORTALS.map((portal) => {
            const Icon = portal.icon;
            const isActive = activePortal === portal.id;
            return (
              <button
                key={portal.id}
                type="button"
                onClick={() => onChangePortal(portal.id)}
                aria-pressed={isActive}
                className={`px-1.5 sm:px-3 py-1 rounded-md text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline">{portal.label}</span>
                <span className="xl:hidden hidden sm:inline">{portal.shortLabel}</span>
                <span className="sm:hidden">{portal.id === 'storefront' ? 'Shop' : portal.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Active Restaurant Tenant Selector + Optional Sign Out */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-none justify-end">
          <div className="relative flex items-center min-w-0 w-full max-w-[116px] sm:max-w-[210px]">
            {activeRestaurant && (
              <span
                className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-sm absolute left-2 sm:left-2.5 pointer-events-none shrink-0"
                style={{ backgroundColor: activeRestaurant.primaryColor }}
                aria-hidden="true"
              />
            )}
            <select
              aria-label="Active restaurant tenant"
              value={selectedRestaurantId}
              disabled={impersonationLocked}
              title={
                impersonationLocked
                  ? 'Tenant locked during active Super Admin impersonation'
                  : undefined
              }
              onChange={(e) => onSelectRestaurant(e.target.value)}
              className={`h-8 pl-5 sm:pl-7 pr-5 sm:pr-7 rounded-md bg-slate-900 border border-slate-700 text-[11px] sm:text-xs font-medium text-white appearance-none focus:outline-none focus:ring-2 focus:ring-white/30 truncate w-full ${
                impersonationLocked
                  ? 'opacity-75 cursor-not-allowed'
                  : 'cursor-pointer'
              }`}
            >
              {restaurants.length === 0 ? (
                <option value="" className="bg-slate-900 text-slate-300">
                  No stores
                </option>
              ) : (
                restaurants.map((r) => (
                  <option key={r.id} value={r.id} className="bg-slate-900 text-white">
                    {r.name}
                  </option>
                ))
              )}
            </select>
            {impersonationLocked ? (
              <Lock
                className="w-3 h-3 text-amber-400 absolute right-2 pointer-events-none"
                aria-hidden="true"
              />
            ) : (
              <ChevronDown
                className="w-3.5 h-3.5 text-slate-400 absolute right-1.5 sm:right-2 pointer-events-none"
                aria-hidden="true"
              />
            )}
          </div>

          {isCloud && userEmail && onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              title={`Sign out (${userEmail})`}
              aria-label={`Sign out ${userEmail}`}
              className="h-8 w-8 rounded-md border border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800 inline-flex items-center justify-center shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
