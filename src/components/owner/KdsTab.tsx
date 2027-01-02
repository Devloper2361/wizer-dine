'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  Printer,
  RotateCcw,
  Settings,
  ShoppingBag,
  Truck,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { formatOrderTime, hexToRgba } from '@/src/lib/billing';
import {
  buildKdsTickets,
  formatElapsedTimer,
  type KdsActionPayload,
} from '@/src/lib/kdsEngine';
import { FoodTypeBadge } from '@/src/components/shared/FoodIndicators';
import { KotPrintModal } from '@/src/components/owner/KotPrintModal';
import { KdsSettingsModal } from '@/src/components/owner/KdsSettingsModal';
import type {
  KdsSlaLevel,
  KdsStationStatus,
  MenuItem,
  Order,
  OrderType,
  Restaurant,
} from '@/src/types';

interface KdsTabProps {
  restaurant: Restaurant;
  menuItems: MenuItem[];
  orders: Order[];
  kdsEnabled?: boolean;
  kdsBlockedByPos?: boolean;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  onKdsAction: (
    orderId: string,
    payload: KdsActionPayload
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onSaveKdsSettings: (next: {
    stations: string[];
    warnMinutes: number;
    overdueMinutes: number;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onRefresh?: () => void;
}

const SLA_STYLES: Record<KdsSlaLevel, { bar: string; timer: string; border: string }> = {
  fresh: {
    bar: 'bg-emerald-600 text-white',
    timer: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    border: 'border-slate-200',
  },
  warning: {
    bar: 'bg-amber-500 text-slate-950',
    timer: 'bg-amber-50 text-amber-900 border-amber-300',
    border: 'border-amber-300',
  },
  overdue: {
    bar: 'bg-rose-600 text-white',
    timer: 'bg-rose-50 text-rose-800 border-rose-300',
    border: 'border-rose-400 ring-1 ring-rose-300/70',
  },
  ready: {
    bar: 'bg-sky-600 text-white',
    timer: 'bg-sky-50 text-sky-800 border-sky-200',
    border: 'border-sky-300',
  },
};

const STATION_STATUS_STYLES: Record<KdsStationStatus, { chip: string; label: string }> = {
  pending: {
    chip: 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200',
    label: 'Queued',
  },
  preparing: {
    chip: 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200',
    label: 'Cooking',
  },
  ready: {
    chip: 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-slate-100 hover:text-slate-700',
    label: 'Done',
  },
};

function playKitchenChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [659.25, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore Web Audio blocks before first user gesture
  }
}

function channelIcon(orderType: OrderType) {
  if (orderType === 'delivery') return Truck;
  if (orderType === 'dine_in') return UtensilsCrossed;
  return ShoppingBag;
}

function channelShortLabel(order: Order): string {
  if (order.orderType === 'dine_in') {
    return order.tableNumber ? `Table ${order.tableNumber}` : 'Dine-In';
  }
  if (order.orderType === 'delivery') return 'Delivery';
  return order.pickupCode ? `Pickup · ${order.pickupCode}` : 'Takeaway';
}

export function KdsTab({
  restaurant,
  menuItems,
  orders,
  kdsEnabled = true,
  kdsBlockedByPos = false,
  soundEnabled = true,
  onToggleSound,
  onKdsAction,
  onSaveKdsSettings,
  onRefresh,
}: KdsTabProps) {
  const accent = restaurant.primaryColor || '#b91c1c';
  const boardRef = useRef<HTMLDivElement | null>(null);
  const seenTicketIdsRef = useRef<Set<string> | null>(null);

  const [stationFilter, setStationFilter] = useState<string>('all');
  const [orderTypeFilter, setOrderTypeFilter] = useState<OrderType | 'all'>('all');
  const [showAllDay, setShowAllDay] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [kotOrder, setKotOrder] = useState<Order | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!kdsEnabled) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [kdsEnabled]);

  useEffect(() => {
    if (!kdsEnabled || !onRefresh) return;
    const interval = window.setInterval(() => onRefresh(), 5000);
    return () => window.clearInterval(interval);
  }, [kdsEnabled, onRefresh]);

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const kdsSnapshot = useMemo(
    () =>
      buildKdsTickets({
        orders,
        menuItems,
        restaurant,
        stationFilter: stationFilter === 'all' ? undefined : stationFilter,
        orderTypeFilter,
        includeReady: true,
        now: nowMs,
      }),
    [orders, menuItems, restaurant, stationFilter, orderTypeFilter, nowMs]
  );

  useEffect(() => {
    if (!kdsEnabled) return;
    const currentActiveIds = new Set(
      orders
        .filter(
          (o) =>
            !o.kdsBumpedAt &&
            o.status !== 'delivered' &&
            o.status !== 'cancelled' &&
            o.status !== 'out_for_delivery'
        )
        .map((o) => o.id)
    );
    if (seenTicketIdsRef.current === null) {
      seenTicketIdsRef.current = currentActiveIds;
      return;
    }
    let hasNew = false;
    for (const id of currentActiveIds) {
      if (!seenTicketIdsRef.current.has(id)) {
        hasNew = true;
        break;
      }
    }
    seenTicketIdsRef.current = currentActiveIds;
    if (hasNew && soundEnabled) {
      playKitchenChime();
    }
  }, [orders, kdsEnabled, soundEnabled]);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (boardRef.current?.requestFullscreen) {
        await boardRef.current.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked in sandboxed iframes
    }
  };

  const runAction = async (orderId: string, payload: KdsActionPayload) => {
    setBusyOrderId(orderId);
    setActionError(null);
    try {
      const res = await onKdsAction(orderId, payload);
      if (!res.ok) setActionError(res.error || 'Could not update kitchen ticket.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update kitchen ticket.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleRecallLatest = () => {
    const latest = kdsSnapshot.recentlyBumped[0];
    if (!latest) return;
    void runAction(latest.id, { action: 'recall' });
  };

  if (!kdsEnabled) {
    return (
      <section
        data-testid="kds-soft-disabled"
        className="rounded-3xl border border-slate-200 bg-white p-8 sm:p-12 text-center max-w-2xl mx-auto shadow-xs"
      >
        <div className="mx-auto mb-4 w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          Kitchen Display System (KDS) is disabled
        </h2>
        <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
          {kdsBlockedByPos ? (
            <>
              Enable <strong className="text-slate-900">Cloud POS &amp; Counter Billing</strong>{' '}
              (<code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">pos_cloud_billing</code>)
              and <strong className="text-slate-900">Kitchen Display System</strong> (
              <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">pos_kds_display</code>)
              in Super Admin to launch the live kitchen ticket board.
            </>
          ) : (
            <>
              Turn on <strong className="text-slate-900">Kitchen Display System</strong> (
              <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">pos_kds_display</code>)
              in Super Admin to activate station routing, SLA timers, and batch counters.
            </>
          )}
        </p>
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 text-left">
          All saved station assignments, menu prep times, SLA thresholds, and kitchen timestamps
          are safely preserved. Standard <strong>Live Orders</strong>, <strong>Counter POS</strong>,
          thermal <strong>KOT printing</strong>, and customer ordering remain fully operational.
        </div>
      </section>
    );
  }

  const { tickets, recentlyBumped, allDayCounts, metrics, stations, warnMinutes, overdueMinutes } =
    kdsSnapshot;

  return (
    <div
      ref={boardRef}
      data-testid="kds-board"
      className={`space-y-4 ${isFullscreen ? 'bg-slate-950 p-4 sm:p-6 min-h-screen overflow-y-auto' : ''}`}
    >
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Active Tickets
            </p>
            <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {metrics.activeTickets}
            </p>
          </div>
          <span className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 inline-flex items-center justify-center">
            <ChefHat className="w-5 h-5" />
          </span>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-white px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
              Preparing
            </p>
            <p className="text-2xl font-extrabold text-amber-900 tabular-nums mt-0.5">
              {metrics.preparingCount}
            </p>
          </div>
          <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 inline-flex items-center justify-center">
            <Flame className="w-5 h-5" />
          </span>
        </div>

        <div
          className={`rounded-2xl border px-4 py-3 flex items-center justify-between ${
            metrics.overdueCount > 0 ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-white'
          }`}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
              Overdue ({overdueMinutes}m+)
            </p>
            <p className="text-2xl font-extrabold text-rose-800 tabular-nums mt-0.5">
              {metrics.overdueCount}
            </p>
          </div>
          <span className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 inline-flex items-center justify-center">
            <AlertTriangle className={`w-5 h-5 ${metrics.overdueCount > 0 ? 'animate-pulse' : ''}`} />
          </span>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-white px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Ready
            </p>
            <p className="text-2xl font-extrabold text-emerald-800 tabular-nums mt-0.5">
              {metrics.readyCount}
            </p>
          </div>
          <span className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 inline-flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 flex items-center justify-between col-span-2 sm:col-span-1">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Avg Prep Time
            </p>
            <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {metrics.avgPrepMinutes > 0 ? `${metrics.avgPrepMinutes}m` : '—'}
            </p>
          </div>
          <span className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 inline-flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by kitchen station">
            <button
              type="button"
              onClick={() => setStationFilter('all')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition border ${
                stationFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              All Stations
            </button>
            {stations.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStationFilter(st)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition border ${
                  stationFilter === st
                    ? 'text-white border-transparent'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
                style={stationFilter === st ? { backgroundColor: accent } : undefined}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAllDay((prev) => !prev)}
              data-testid="kds-all-day-toggle"
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                showAllDay
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              All-Day Prep
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                  showAllDay ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {allDayCounts.reduce((sum, item) => sum + item.qty, 0)}
              </span>
            </button>

            {onToggleSound && (
              <button
                type="button"
                onClick={onToggleSound}
                title={soundEnabled ? 'Mute new-ticket chime' : 'Enable new-ticket chime'}
                aria-label={soundEnabled ? 'Mute new-ticket chime' : 'Enable new-ticket chime'}
                className={`w-9 h-9 rounded-xl border inline-flex items-center justify-center transition ${
                  soundEnabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={handleRecallLatest}
              disabled={recentlyBumped.length === 0 || busyOrderId !== null}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:pointer-events-none inline-flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Recall
              {recentlyBumped.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold tabular-nums">
                  {recentlyBumped.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              data-testid="kds-settings-button"
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 transition"
            >
              <Settings className="w-3.5 h-3.5" />
              Stations &amp; SLA
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen kitchen view'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen kitchen view'}
              className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center transition"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by order channel">
            {(
              [
                { id: 'all', label: 'All Channels' },
                { id: 'delivery', label: 'Delivery' },
                { id: 'pickup', label: 'Takeaway' },
                { id: 'dine_in', label: 'Dine-In' },
              ] as const
            ).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setOrderTypeFilter(ch.id)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition ${
                  orderTypeFilter === ch.id
                    ? 'bg-slate-200 text-slate-900'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              &lt;{warnMinutes}m
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              {warnMinutes}–{overdueMinutes - 1}m
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              {overdueMinutes}m+
            </span>
          </div>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 flex items-center justify-between gap-2"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-700 font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {showAllDay && (
        <section
          data-testid="kds-all-day-panel"
          className="rounded-2xl border border-slate-800 bg-slate-950 text-white p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                All-Day Production Counter{' '}
                {stationFilter !== 'all' ? `· ${stationFilter}` : '· All Stations'}
              </h3>
            </div>
            <span className="text-[11px] text-zinc-400">
              Total active dishes to prep right now
            </span>
          </div>

          {allDayCounts.length === 0 ? (
            <p className="text-xs text-zinc-400 py-2">
              No queued or cooking items match the active filters.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {allDayCounts.map((item) => (
                <div
                  key={item.key}
                  className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <FoodTypeBadge isVeg={item.isVeg} size="sm" />
                      <p className="text-xs font-semibold text-white truncate">
                        {item.name}
                      </p>
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {item.variantName ? `${item.variantName} · ` : ''}
                      {item.station}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-sm font-extrabold tabular-nums shrink-0">
                    {item.qty}×
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tickets.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white py-16 px-6 text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Kitchen queue is clear</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {stationFilter !== 'all' || orderTypeFilter !== 'all'
              ? 'No active tickets match your current station or channel filter.'
              : 'New delivery, takeaway, and QR dine-in orders will appear here instantly with live SLA timers.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {tickets.map((ticket) => {
            const { order, slaLevel, stations: groupedStations } = ticket;
            const style = SLA_STYLES[slaLevel];
            const ChannelIcon = channelIcon(order.orderType);
            const isRush = order.kdsPriority === 'rush';
            const isBusy = busyOrderId === order.id;

            return (
              <article
                key={order.id}
                data-testid={`kds-ticket-${order.id}`}
                className={`rounded-2xl border bg-white overflow-hidden shadow-xs flex flex-col ${style.border}`}
              >
                <div className={`px-4 py-2.5 flex items-center justify-between gap-2 ${style.bar}`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-extrabold tracking-tight tabular-nums">
                      #{order.id.replace(/^ORD-/, '')}
                    </span>
                    {isRush && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-950 text-amber-300 text-[10px] font-extrabold uppercase tracking-wider">
                        <Zap className="w-2.5 h-2.5" />
                        Rush
                      </span>
                    )}
                    <span className="text-[11px] font-semibold opacity-90 truncate">
                      {formatOrderTime(order.createdAt)}
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-extrabold tabular-nums shrink-0 ${
                      slaLevel === 'overdue'
                        ? 'bg-white text-rose-700 border-white animate-pulse'
                        : style.timer
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {formatElapsedTimer(order.createdAt, nowMs)}
                  </span>
                </div>

                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-white border border-slate-200 inline-flex items-center justify-center text-slate-600 shrink-0">
                      <ChannelIcon className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {channelShortLabel(order)}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {order.customerName}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void runAction(order.id, {
                        action: 'set_priority',
                        priority: isRush ? 'normal' : 'rush',
                      })
                    }
                    className={`h-7 px-2 rounded-lg text-[10px] font-bold uppercase tracking-wider border transition shrink-0 ${
                      isRush
                        ? 'bg-amber-400 text-slate-950 border-amber-500'
                        : 'bg-white text-slate-500 border-slate-200 hover:border-amber-300 hover:text-amber-800'
                    }`}
                  >
                    {isRush ? 'Rush On' : 'Rush'}
                  </button>
                </div>

                <div className="p-4 space-y-3.5 flex-1">
                  {groupedStations.map((group) => {
                    const stStyle = STATION_STATUS_STYLES[group.status];
                    const nextStationStatus: KdsStationStatus =
                      group.status === 'pending'
                        ? 'preparing'
                        : group.status === 'preparing'
                          ? 'ready'
                          : 'pending';

                    return (
                      <div key={group.station} className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                            {group.station}
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void runAction(order.id, {
                                action: 'station_update',
                                station: group.station,
                                stationStatus: nextStationStatus,
                              })
                            }
                            className={`h-6 px-2.5 rounded-md border text-[10px] font-bold uppercase tracking-wide transition shrink-0 ${stStyle.chip}`}
                          >
                            {stStyle.label}
                          </button>
                        </div>

                        <ul className="space-y-1.5">
                          {group.items.map((item, idx) => (
                            <li
                              key={`${order.id}-${group.station}-${idx}`}
                              className="flex items-start gap-2.5 text-sm"
                            >
                              <span
                                className="min-w-[26px] h-6 px-1.5 rounded-md text-xs font-extrabold tabular-nums inline-flex items-center justify-center shrink-0 mt-0.5"
                                style={{
                                  backgroundColor: hexToRgba(accent, 0.12),
                                  color: accent,
                                }}
                              >
                                {item.qty}×
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <FoodTypeBadge isVeg={item.isVeg !== false} size="sm" />
                                  <span
                                    className={`font-semibold text-slate-900 leading-snug ${
                                      group.status === 'ready' ? 'line-through text-slate-400' : ''
                                    }`}
                                  >
                                    {item.name}
                                  </span>
                                </div>
                                {item.selectedVariant?.name && (
                                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                                    Size: {item.selectedVariant.name}
                                  </p>
                                )}
                                {item.selectedAddons && item.selectedAddons.length > 0 && (
                                  <p className="text-[11px] text-slate-500 mt-0.5">
                                    + {item.selectedAddons.map((a) => a.name).join(', ')}
                                  </p>
                                )}
                                {item.cookingNote && (
                                  <p className="mt-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                    Note: {item.cookingNote}
                                  </p>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}

                  {order.deliveryInstructions && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 font-medium">
                      <span className="font-bold uppercase tracking-wider text-[10px] text-amber-800 block mb-0.5">
                        Order Note
                      </span>
                      {order.deliveryInstructions}
                    </div>
                  )}
                </div>

                <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center gap-2">
                  {(order.status === 'pending' || order.status === 'accepted') && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runAction(order.id, { action: 'start' })}
                      className="flex-1 h-10 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold hover:bg-amber-400 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Start Prep
                    </button>
                  )}

                  {order.status === 'preparing' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runAction(order.id, { action: 'ready' })}
                      className="flex-1 h-10 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-500 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Ready
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void runAction(order.id, { action: 'bump' })}
                    className={`${
                      order.status === 'ready'
                        ? 'flex-1 bg-sky-600 text-white hover:bg-sky-500'
                        : 'px-3.5 bg-slate-900 text-white hover:bg-slate-800'
                    } h-10 rounded-xl text-xs font-bold disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition`}
                  >
                    Bump
                  </button>

                  <button
                    type="button"
                    onClick={() => setKotOrder(order)}
                    title="Print Thermal KOT"
                    aria-label={`Print KOT for ${order.id}`}
                    className="w-10 h-10 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center shrink-0 transition"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {settingsOpen && (
        <KdsSettingsModal
          initialStations={stations}
          initialWarnMinutes={warnMinutes}
          initialOverdueMinutes={overdueMinutes}
          accentColor={accent}
          onClose={() => setSettingsOpen(false)}
          onSave={onSaveKdsSettings}
        />
      )}

      <KotPrintModal
        order={kotOrder}
        restaurant={restaurant}
        onClose={() => setKotOrder(null)}
      />
    </div>
  );
}
