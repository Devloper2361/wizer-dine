'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Printer,
  QrCode,
  Store,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  Plus,
  Trash2,
  Power,
  KeyRound,
  PauseCircle,
  CreditCard,
  Percent,
} from 'lucide-react';
import {
  buildTableOrderingUrl,
  hexToRgba,
} from '@/src/lib/billing';
import {
  buildSecureTableOrderingUrl,
  generateDineInPin,
} from '@/src/lib/security';
import { RestaurantMonogram } from '@/src/components/shared/FoodIndicators';
import type { Restaurant, RestaurantTable } from '@/src/types';

interface QrPostersTabProps {
  restaurant: Restaurant;
  tables?: RestaurantTable[];
  dineInEnabled?: boolean;
  onCreateTable?: (tableNumber: string) => Promise<void> | void;
  onRegenerateTableToken?: (tableId: string) => Promise<void> | void;
  onToggleTableActive?: (tableId: string, isActive: boolean) => Promise<void> | void;
  onDeleteTable?: (tableId: string) => Promise<void> | void;
  onUpdateRestaurant?: (patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>) => void;
}

function formatTableBadge(tableNum: string): string {
  const trimmed = tableNum.trim();
  if (/^\d+$/.test(trimmed)) {
    return `TABLE ${trimmed.padStart(2, '0')}`;
  }
  return `TABLE ${trimmed.toUpperCase()}`;
}

function maskToken(token: string): string {
  if (!token || token.length < 10) return token;
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

export function QrPostersTab({
  restaurant,
  tables = [],
  dineInEnabled = true,
  onCreateTable,
  onRegenerateTableToken,
  onToggleTableActive,
  onDeleteTable,
  onUpdateRestaurant,
}: QrPostersTabProps) {
  const [origin, setOrigin] = useState('https://thalidesk.app');
  const [includeMainPoster, setIncludeMainPoster] = useState(true);
  const [includeTablePosters, setIncludeTablePosters] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [newTableNumber, setNewTableNumber] = useState('');
  const [tableError, setTableError] = useState('');
  const [busyTableId, setBusyTableId] = useState<string | null>(null);
  const [creatingTable, setCreatingTable] = useState(false);
  const [serviceChargeDraft, setServiceChargeDraft] = useState(() =>
    String(Math.min(15, Math.max(0, Number(restaurant.dineInServiceChargePercent ?? 0))))
  );
  const [serviceChargeSaved, setServiceChargeSaved] = useState(false);
  const [settingsError, setSettingsError] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      queueMicrotask(() => {
        setOrigin(window.location.origin);
      });
    }
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-qr-posters');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-qr-posters');
    };
  }, []);

  const accent = restaurant.primaryColor;

  const sortedTables = useMemo(() => {
    return [...tables].sort((a, b) =>
      a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true })
    );
  }, [tables]);

  const activeTables = useMemo(
    () => (includeTablePosters ? sortedTables.filter((t) => t.isActive) : []),
    [includeTablePosters, sortedTables]
  );

  const mainUrl = useMemo(
    () => buildTableOrderingUrl(origin, restaurant.slug),
    [origin, restaurant.slug]
  );

  const totalPosters = (includeMainPoster ? 1 : 0) + activeTables.length;
  const requirePin = Boolean(restaurant.requireDineInPin);
  const currentPin = restaurant.dineInPin || '----';

  const handlePrint = () => {
    if (totalPosters === 0) return;
    document.body.classList.remove('printing-kot');
    document.body.classList.add('printing-qr-posters');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-qr-posters');
      }, 400);
    }, 80);
  };

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard?.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl((c) => (c === url ? null : c)), 1800);
    } catch {
      // Ignore clipboard restrictions cleanly
    }
  };

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateTable || creatingTable) return;
    const trimmed = newTableNumber.trim();
    if (!trimmed) {
      setTableError('Enter a table number or label (e.g., 7, A1).');
      return;
    }
    setTableError('');
    setCreatingTable(true);
    try {
      await onCreateTable(trimmed);
      setNewTableNumber('');
    } catch (err) {
      setTableError(err instanceof Error ? err.message : 'Could not add table.');
    } finally {
      setCreatingTable(false);
    }
  };

  const handleRegenerate = async (tableId: string) => {
    if (!onRegenerateTableToken || busyTableId) return;
    setBusyTableId(tableId);
    try {
      await onRegenerateTableToken(tableId);
    } finally {
      setBusyTableId(null);
    }
  };

  const handleToggleActive = async (table: RestaurantTable) => {
    if (!onToggleTableActive || busyTableId) return;
    setBusyTableId(table.id);
    try {
      await onToggleTableActive(table.id, !table.isActive);
    } finally {
      setBusyTableId(null);
    }
  };

  const handleDelete = async (tableId: string) => {
    if (!onDeleteTable || busyTableId) return;
    setBusyTableId(tableId);
    try {
      await onDeleteTable(tableId);
    } finally {
      setBusyTableId(null);
    }
  };

  const handleToggleRequirePin = () => {
    if (!onUpdateRestaurant) return;
    const nextValue = !requirePin;
    onUpdateRestaurant({
      requireDineInPin: nextValue,
      ...(nextValue && !/^\d{4}$/.test(restaurant.dineInPin || '')
        ? { dineInPin: generateDineInPin() }
        : {}),
    });
  };

  const handleRotatePin = () => {
    if (!onUpdateRestaurant) return;
    onUpdateRestaurant({ dineInPin: generateDineInPin() });
  };

  const payAtTable = restaurant.dineInPayAtTable !== false;
  const payAtCounter = restaurant.dineInPayAtCounter !== false;

  const handleTogglePayAtTable = () => {
    if (!onUpdateRestaurant) return;
    const nextValue = !payAtTable;
    if (!nextValue && !payAtCounter) {
      setSettingsError('At least one dine-in payment option must stay enabled.');
      return;
    }
    setSettingsError('');
    onUpdateRestaurant({ dineInPayAtTable: nextValue });
  };

  const handleTogglePayAtCounter = () => {
    if (!onUpdateRestaurant) return;
    const nextValue = !payAtCounter;
    if (!nextValue && !payAtTable) {
      setSettingsError('At least one dine-in payment option must stay enabled.');
      return;
    }
    setSettingsError('');
    onUpdateRestaurant({ dineInPayAtCounter: nextValue });
  };

  const handleSaveServiceCharge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateRestaurant) return;
    const parsed = Number(serviceChargeDraft);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 15) {
      setSettingsError('Service charge must be between 0% and 15%.');
      return;
    }
    const clamped = Math.round(parsed * 100) / 100;
    setSettingsError('');
    setServiceChargeDraft(String(clamped));
    onUpdateRestaurant({ dineInServiceChargePercent: clamped });
    setServiceChargeSaved(true);
    window.setTimeout(() => setServiceChargeSaved(false), 1800);
  };

  if (!dineInEnabled) {
    return (
      <div className="space-y-6">
        <section
          data-testid="qr-dinein-disabled-card"
          className="bg-white border border-amber-200/90 shadow-sm rounded-2xl p-6 sm:p-8"
        >
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-700 shrink-0">
              <PauseCircle className="w-5 h-5" />
            </div>
            <div className="space-y-2 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-zinc-900">
                  QR Dine-In &amp; Pay-at-Table Paused · {restaurant.name}
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200/80 text-[10px] font-bold text-amber-800 uppercase tracking-wider">
                  Soft-Disabled
                </span>
              </div>
              <p className="text-xs text-zinc-600 leading-relaxed max-w-2xl">
                QR Dine-In &amp; Pay-at-Table is turned OFF by Platform Admin. Your saved tables,
                QR tokens, PIN settings, and historical dine-in orders are safely preserved.
              </p>
              <div className="pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl">
                <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Saved Tables
                  </p>
                  <p className="text-lg font-bold text-zinc-900 tabular-nums mt-0.5">
                    {sortedTables.length}
                  </p>
                </div>
                <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Daily PIN Guard
                  </p>
                  <p className="text-sm font-bold text-zinc-900 mt-1">
                    {requirePin ? 'Preserved (ON)' : 'Preserved (OFF)'}
                  </p>
                </div>
                <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Counter POS
                  </p>
                  <p className="text-sm font-bold text-emerald-700 mt-1">
                    Still Active
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Controls Bar (hidden in print) */}
      <section className="print-hide bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-zinc-900">
                Tamper-Proof Table QR Tent Cards · {restaurant.name}
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-[10px] font-bold text-emerald-800">
                <ShieldCheck className="w-3 h-3" />
                Token Protected
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-1">
              Each dine-in table encodes a unique secret token (
              <code className="font-mono text-zinc-700">/r/{restaurant.slug}?t=…</code>
              ). Guests cannot spoof another table by editing the URL.
            </p>
          </div>

          <button
            type="button"
            onClick={handlePrint}
            disabled={totalPosters === 0}
            data-testid="print-qr-posters-button"
            className="h-10 px-4 rounded-xl bg-[#0F1115] text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap self-start sm:self-auto shadow-sm transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save as PDF ({totalPosters})
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-zinc-100">
          {/* Poster Types */}
          <div className="lg:col-span-6 space-y-2.5">
            <span className="text-xs font-semibold text-zinc-900 block">
              Include Posters
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIncludeMainPoster((v) => !v)}
                aria-pressed={includeMainPoster}
                className={`h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-between transition-colors ${
                  includeMainPoster
                    ? 'border-[#0F1115] bg-[#0F1115] text-white'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5" />
                  Takeaway / Main
                </span>
                <span className="text-[10px] opacity-80">
                  {includeMainPoster ? 'On' : 'Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIncludeTablePosters((v) => !v)}
                aria-pressed={includeTablePosters}
                className={`h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-between transition-colors ${
                  includeTablePosters
                    ? 'border-[#0F1115] bg-[#0F1115] text-white'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5" />
                  Active Tables ({sortedTables.filter((t) => t.isActive).length})
                </span>
                <span className="text-[10px] opacity-80">
                  {includeTablePosters ? 'On' : 'Off'}
                </span>
              </button>
            </div>
          </div>

          {/* Daily Dine-in PIN Control */}
          <div className="lg:col-span-6 space-y-2.5">
            <span className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-zinc-500" />
              Daily Dine-In Table PIN (Anti-Prank Guard)
            </span>
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={requirePin}
                  data-testid="toggle-require-dine-in-pin"
                  onClick={handleToggleRequirePin}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    requirePin ? 'bg-emerald-600' : 'bg-zinc-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      requirePin ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-900">
                    {requirePin ? 'PIN Required at Checkout' : 'PIN Disabled'}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {requirePin
                      ? 'Guests must enter this 4-digit PIN before ordering.'
                      : 'Optional extra check for remote QR photo leaks.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  data-testid="current-dine-in-pin"
                  className="px-3 py-1.5 rounded-lg bg-white border border-zinc-200 text-sm font-mono font-black tracking-[0.22em] text-zinc-900 tabular-nums"
                >
                  {currentPin}
                </span>
                <button
                  type="button"
                  onClick={handleRotatePin}
                  data-testid="generate-new-pin-button"
                  className="h-9 px-3 rounded-lg border border-zinc-200 bg-white text-xs font-semibold text-zinc-800 hover:bg-zinc-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Generate New PIN
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dine-In Pay-at-Table Settings (hidden in print) */}
      <section
        data-testid="dinein-pay-at-table-settings"
        className="print-hide bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-zinc-500" />
              Dine-In Pay-at-Table Settings
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Choose how table QR guests pay and configure optional dine-in service charge (0%–15%, taxed with GST). Packaging and delivery fees are always ₹0 for dine-in.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Pay at Table (UPI QR) */}
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-900">Pay at Table (UPI QR)</p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {payAtTable && !payAtCounter
                  ? 'Locked ON — at least one mode is required.'
                  : 'Let guests pay directly via UPI at checkout.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={payAtTable}
              disabled={payAtTable && !payAtCounter}
              data-testid="toggle-dinein-pay-at-table"
              onClick={handleTogglePayAtTable}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                payAtTable ? 'bg-emerald-600' : 'bg-zinc-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  payAtTable ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Pay at Counter (Cash) */}
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-900">Pay at Counter / Cash</p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {payAtCounter && !payAtTable
                  ? 'Locked ON — at least one mode is required.'
                  : 'Let guests settle the table tab at the counter.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={payAtCounter}
              disabled={payAtCounter && !payAtTable}
              data-testid="toggle-dinein-pay-at-counter"
              onClick={handleTogglePayAtCounter}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                payAtCounter ? 'bg-emerald-600' : 'bg-zinc-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  payAtCounter ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Service Charge % */}
          <form
            onSubmit={handleSaveServiceCharge}
            className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 flex items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1">
              <label
                htmlFor="dinein-service-charge-input"
                className="text-xs font-semibold text-zinc-900 flex items-center gap-1"
              >
                <Percent className="w-3 h-3 text-zinc-500" />
                Service Charge (%)
              </label>
              <p className="text-[11px] text-zinc-500 mt-0.5">0% to 15% (dine-in only)</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                id="dinein-service-charge-input"
                type="number"
                min={0}
                max={15}
                step={0.5}
                value={serviceChargeDraft}
                onChange={(e) => {
                  setServiceChargeDraft(e.target.value);
                  if (serviceChargeSaved) setServiceChargeSaved(false);
                  if (settingsError) setSettingsError('');
                }}
                data-testid="dinein-service-charge-input"
                className="w-20 h-9 px-2.5 rounded-lg border border-zinc-200 bg-white text-xs font-mono font-semibold text-zinc-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
              <button
                type="submit"
                data-testid="save-dinein-service-charge-button"
                className="h-9 px-3 rounded-lg bg-[#0F1115] text-white text-xs font-semibold hover:bg-zinc-800 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                {serviceChargeSaved ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Saved
                  </>
                ) : (
                  'Save'
                )}
              </button>
            </div>
          </form>
        </div>

        {settingsError && (
          <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200/80 rounded-xl px-3 py-2">
            {settingsError}
          </p>
        )}
      </section>

      {/* Manage Tables & Token Rotation (hidden in print) */}
      <section className="print-hide bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Manage Tables ({sortedTables.length})
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Regenerating a table token instantly invalidates any previously printed or photographed QR code.
            </p>
          </div>

          {onCreateTable && (
            <form onSubmit={handleAddTable} className="flex items-center gap-2">
              <input
                type="text"
                value={newTableNumber}
                onChange={(e) => {
                  setNewTableNumber(e.target.value);
                  if (tableError) setTableError('');
                }}
                placeholder="Table # (e.g. 7, A1)"
                maxLength={16}
                aria-label="New table number"
                data-testid="new-table-number-input"
                className="w-40 h-9 px-3 rounded-xl border border-zinc-200 text-xs font-mono text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
              <button
                type="submit"
                disabled={creatingTable}
                data-testid="add-table-button"
                className="h-9 px-3.5 rounded-xl bg-[#0F1115] text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Table
              </button>
            </form>
          )}
        </div>

        {tableError && (
          <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200/80 rounded-xl px-3 py-2">
            {tableError}
          </p>
        )}

        {sortedTables.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 py-8 px-4 text-center">
            <QrCode className="w-6 h-6 text-zinc-300 mx-auto mb-2" />
            <p className="text-xs font-semibold text-zinc-700">No tables configured yet</p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Add your first table above to generate a tamper-proof QR token.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-zinc-200/80 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50/90 border-b border-zinc-200/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4">Table</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Active Token</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {sortedTables.map((table) => {
                  const tableUrl = buildSecureTableOrderingUrl(
                    origin,
                    restaurant.slug,
                    table.qrToken
                  );
                  const isBusy = busyTableId === table.id;
                  return (
                    <tr
                      key={table.id}
                      data-testid={`manage-table-row-${table.tableNumber}`}
                      className="hover:bg-zinc-50/60 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-zinc-900 whitespace-nowrap tabular-nums">
                        {formatTableBadge(table.tableNumber)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            table.isActive
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                              : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              table.isActive ? 'bg-emerald-500' : 'bg-zinc-400'
                            }`}
                          />
                          {table.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <code className="px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200/70 font-mono text-[11px] text-zinc-700">
                          {maskToken(table.qrToken)}
                        </code>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleCopy(tableUrl)}
                            className="h-8 px-2.5 rounded-lg border border-zinc-200 bg-white text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            {copiedUrl === tableUrl ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-700" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copy Link
                              </>
                            )}
                          </button>

                          {onRegenerateTableToken && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRegenerate(table.id)}
                              data-testid={`regenerate-token-${table.tableNumber}`}
                              className="h-8 px-2.5 rounded-lg border border-amber-200 bg-amber-50 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`}
                              />
                              Regenerate QR Token
                            </button>
                          )}

                          {onToggleTableActive && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleActive(table)}
                              aria-label={
                                table.isActive
                                  ? `Disable Table ${table.tableNumber}`
                                  : `Enable Table ${table.tableNumber}`
                              }
                              className="h-8 px-2 rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 inline-flex items-center justify-center"
                              title={table.isActive ? 'Disable table' : 'Enable table'}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {onDeleteTable && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(table.id)}
                              aria-label={`Delete Table ${table.tableNumber}`}
                              className="h-8 px-2 rounded-lg border border-zinc-200 bg-white text-zinc-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50 inline-flex items-center justify-center"
                              title="Delete table"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Printable Grid of Luxury Café Table Tent QR Posters */}
      {totalPosters === 0 ? (
        <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl py-16 px-6 text-center">
          <QrCode className="w-8 h-8 text-zinc-300 mx-auto mb-2.5" />
          <p className="text-sm font-semibold text-zinc-900">No posters selected</p>
          <p className="text-xs text-zinc-500 mt-1">
            Enable Takeaway / Main or add an active Dine-In table above to generate printable QR cards.
          </p>
        </div>
      ) : (
        <div
          className="qr-posters-print-target grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 print:grid-cols-2 print:gap-5"
          data-testid="qr-posters-grid"
        >
          {/* Main Storefront / Takeaway Luxury Tent Card */}
          {includeMainPoster && (
            <article
              data-testid="qr-poster-main"
              className="qr-poster-card bg-white border border-zinc-200/90 rounded-2xl overflow-hidden shadow-[0_8px_28px_rgba(15,17,21,0.08)] flex flex-col"
            >
              <div
                className="relative px-5 pt-6 pb-5 text-center text-white overflow-hidden"
                style={{
                  background: `radial-gradient(circle at top center, ${hexToRgba(accent, 0.35)} 0%, #0F1115 68%)`,
                }}
              >
                <div className="relative z-10 flex flex-col items-center space-y-2.5">
                  <div className="bg-white p-1 rounded-2xl shadow-lg">
                    <div className="rounded-xl overflow-hidden">
                      <RestaurantMonogram
                        name={restaurant.name}
                        logoUrl={restaurant.logoUrl}
                        primaryColor={accent}
                        size="md"
                      />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-bold tracking-tight text-white">
                      {restaurant.name}
                    </h3>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-amber-300/90 font-semibold mt-0.5">
                      Digital Menu &amp; Ordering
                    </p>
                  </div>
                </div>
              </div>

              <div
                className="h-1 w-full shrink-0"
                style={{
                  background: `linear-gradient(90deg, ${accent}, #D4AF37, ${accent})`,
                }}
              />

              <div className="px-6 py-6 flex-1 flex flex-col items-center justify-center text-center bg-gradient-to-b from-[#FAF9F6] to-white">
                <div className="relative p-3.5 rounded-2xl bg-white border border-zinc-200/80 shadow-[0_6px_20px_rgba(0,0,0,0.05)]">
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 left-1.5 w-3 h-3 border-t-2 border-l-2 rounded-tl-sm border-[#D4AF37]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-3 h-3 border-t-2 border-r-2 rounded-tr-sm border-[#D4AF37]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1.5 left-1.5 w-3 h-3 border-b-2 border-l-2 rounded-bl-sm border-[#D4AF37]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1.5 right-1.5 w-3 h-3 border-b-2 border-r-2 rounded-br-sm border-[#D4AF37]"
                  />
                  <QRCodeSVG
                    value={mainUrl}
                    size={164}
                    level="M"
                    includeMargin={false}
                  />
                </div>

                <p className="text-xs font-bold text-zinc-900 mt-4 tracking-tight">
                  Scan to View Menu &amp; Order
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Instant Checkout · Zero-Fee UPI
                </p>

                <div className="mt-4 inline-flex items-center justify-center px-5 py-2 rounded-xl bg-[#0F1115] text-white border border-amber-400/30 shadow-sm">
                  <span className="text-sm font-black tracking-[0.18em] font-mono">
                    TAKEAWAY
                  </span>
                </div>
                <p className="text-[10px] font-mono text-zinc-400 mt-2.5 break-all">
                  /r/{restaurant.slug}
                </p>
              </div>

              <div className="print-hide px-4 py-2.5 bg-zinc-50 border-t border-zinc-200/70 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-500 truncate">
                  Main Storefront Stand
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(mainUrl)}
                  className="h-7 px-2.5 rounded-lg border border-zinc-200 bg-white text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 inline-flex items-center gap-1 shrink-0 transition-colors"
                >
                  {copiedUrl === mainUrl ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-700" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy Link
                    </>
                  )}
                </button>
              </div>
            </article>
          )}

          {/* Token-Protected Dine-In Table Stand QR Cards */}
          {activeTables.map((table) => {
            const tableUrl = buildSecureTableOrderingUrl(
              origin,
              restaurant.slug,
              table.qrToken
            );
            const tableBadge = formatTableBadge(table.tableNumber);
            return (
              <article
                key={table.id}
                data-testid={`qr-poster-table-${table.tableNumber}`}
                className="qr-poster-card bg-white border border-zinc-200/90 rounded-2xl overflow-hidden shadow-[0_8px_28px_rgba(15,17,21,0.08)] flex flex-col"
              >
                <div
                  className="relative px-5 pt-6 pb-5 text-center text-white overflow-hidden"
                  style={{
                    background: `radial-gradient(circle at top center, ${hexToRgba(accent, 0.35)} 0%, #0F1115 68%)`,
                  }}
                >
                  <div className="relative z-10 flex flex-col items-center space-y-2.5">
                    <div className="bg-white p-1 rounded-2xl shadow-lg">
                      <div className="rounded-xl overflow-hidden">
                        <RestaurantMonogram
                          name={restaurant.name}
                          logoUrl={restaurant.logoUrl}
                          primaryColor={accent}
                          size="md"
                        />
                      </div>
                    </div>
                    <div>
                      <h3 className="text-lg font-bold tracking-tight text-white">
                        {restaurant.name}
                      </h3>
                      <p className="text-[10px] uppercase tracking-[0.2em] text-amber-300/90 font-semibold mt-0.5">
                        Dine-In Table Service
                      </p>
                    </div>
                  </div>
                </div>

                <div
                  className="h-1 w-full shrink-0"
                  style={{
                    background: `linear-gradient(90deg, ${accent}, #D4AF37, ${accent})`,
                  }}
                />

                <div className="px-6 py-6 flex-1 flex flex-col items-center justify-center text-center bg-gradient-to-b from-[#FAF9F6] to-white">
                  <div className="relative p-3.5 rounded-2xl bg-white border border-zinc-200/80 shadow-[0_6px_20px_rgba(0,0,0,0.05)]">
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 left-1.5 w-3 h-3 border-t-2 border-l-2 rounded-tl-sm border-[#D4AF37]"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 w-3 h-3 border-t-2 border-r-2 rounded-tr-sm border-[#D4AF37]"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1.5 left-1.5 w-3 h-3 border-b-2 border-l-2 rounded-bl-sm border-[#D4AF37]"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1.5 right-1.5 w-3 h-3 border-b-2 border-r-2 rounded-br-sm border-[#D4AF37]"
                    />
                    <QRCodeSVG
                      value={tableUrl}
                      size={164}
                      level="M"
                      includeMargin={false}
                    />
                  </div>

                  <p className="text-xs font-bold text-zinc-900 mt-4 tracking-tight">
                    Scan to View Menu &amp; Order
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-600" />
                    Verified Table QR · Pay via UPI
                  </p>

                  <div className="mt-4 inline-flex items-center justify-center px-5 py-2 rounded-xl bg-[#0F1115] text-white border border-amber-400/30 shadow-sm">
                    <span className="text-base font-black tracking-[0.16em] font-mono tabular-nums">
                      {tableBadge}
                    </span>
                  </div>
                  <p className="text-[10px] font-mono text-zinc-400 mt-2.5 break-all">
                    /r/{restaurant.slug}?t={maskToken(table.qrToken)}
                  </p>
                </div>

                <div className="print-hide px-4 py-2.5 bg-zinc-50 border-t border-zinc-200/70 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-zinc-500 tabular-nums">
                    {tableBadge}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(tableUrl)}
                    className="h-7 px-2.5 rounded-lg border border-zinc-200 bg-white text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 inline-flex items-center gap-1 shrink-0 transition-colors"
                  >
                    {copiedUrl === tableUrl ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-700" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy Link
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
