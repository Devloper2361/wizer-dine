'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  BarChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  BarChart3,
  Clock,
  Download,
  Edit2,
  IndianRupee,
  Loader2,
  Plus,
  ReceiptIndianRupee,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { formatINR } from '@/src/lib/billing';
import { FoodTypeBadge } from '@/src/components/shared/FoodIndicators';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_PAYMENT_LABELS,
  EXPENSE_PAYMENT_METHODS,
  toIstDateString,
  type ComputedPnlReport,
  type PnlChannelFilter,
  type ResolvedDateRange,
} from '@/src/lib/pnlAnalyticsShared';
import type {
  ExpenseCategory,
  ExpensePaymentMethod,
  MenuEngineeringQuadrant,
  Order,
  PnlDateRangeKey,
  Restaurant,
  RestaurantExpense,
  StaffShiftInfo,
} from '@/src/types';

interface AnalyticsTabProps {
  restaurant: Restaurant;
  orders: Order[];
  analyticsEnabled?: boolean;
  analyticsExportEnabled?: boolean;
  activeShift?: StaffShiftInfo | null;
  authToken?: string | null;
}

interface PnlApiResponse extends ComputedPnlReport {
  mode: 'local' | 'supabase';
  range: ResolvedDateRange;
  deltas: {
    operatingRevenuePct: number | null;
    grossProfitPct: number | null;
    operatingExpensesPct: number | null;
    netProfitPct: number | null;
    ordersPct: number | null;
  };
  expenses: RestaurantExpense[];
  restaurantName: string;
  restaurantSlug: string;
}

type AnalyticsSubTab = 'overview' | 'menu_matrix' | 'expenses';

interface ExpenseFormState {
  id: string | null;
  title: string;
  category: ExpenseCategory;
  amount: string;
  expenseDate: string;
  paymentMethod: ExpensePaymentMethod;
  isRecurringMonthly: boolean;
  vendorName: string;
  note: string;
}

const DATE_RANGE_OPTIONS: { id: PnlDateRangeKey; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'this_month', label: 'This Month' },
  { id: 'custom', label: 'Custom' },
];

const CHANNEL_OPTIONS: { id: PnlChannelFilter; label: string }[] = [
  { id: 'all', label: 'All Channels' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'pickup', label: 'Takeaway' },
  { id: 'dine_in', label: 'QR Dine-In' },
  { id: 'counter_pos', label: 'Counter POS' },
];

const QUADRANT_META: Record<
  MenuEngineeringQuadrant,
  { label: string; badgeClass: string; desc: string }
> = {
  star: {
    label: 'Star',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    desc: 'High sales · High margin',
  },
  plowhorse: {
    label: 'Plowhorse',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    desc: 'High sales · Lower margin',
  },
  puzzle: {
    label: 'Puzzle',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    desc: 'Lower sales · High margin',
  },
  dog: {
    label: 'Dog',
    badgeClass: 'bg-zinc-100 text-zinc-600 border-zinc-200',
    desc: 'Lower sales · Lower margin',
  },
};

function formatCompactINR(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

function DeltaBadge({
  value,
  invertGood = false,
}: {
  value: number | null | undefined;
  invertGood?: boolean;
}) {
  if (value === null || value === undefined) {
    return (
      <span className="text-[11px] text-zinc-400 font-medium">vs prior period —</span>
    );
  }
  const positive = value >= 0;
  const good = invertGood ? !positive : positive;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
        good ? 'text-emerald-700' : 'text-rose-700'
      }`}
    >
      {positive ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : (
        <ArrowDownRight className="w-3 h-3" />
      )}
      {Math.abs(value).toFixed(1)}% vs prior
    </span>
  );
}

function buildEmptyExpenseForm(): ExpenseFormState {
  return {
    id: null,
    title: '',
    category: 'ingredients_direct',
    amount: '',
    expenseDate: toIstDateString(new Date()),
    paymentMethod: 'upi',
    isRecurringMonthly: false,
    vendorName: '',
    note: '',
  };
}

export function AnalyticsTab({
  restaurant,
  analyticsEnabled = true,
  analyticsExportEnabled = true,
  activeShift = null,
  authToken = null,
}: AnalyticsTabProps) {
  const defaultToday = useMemo(() => toIstDateString(new Date()), []);
  const defaultStart = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return toIstDateString(d);
  }, []);

  const [range, setRange] = useState<PnlDateRangeKey>('30d');
  const [customFrom, setCustomFrom] = useState(defaultStart);
  const [customTo, setCustomTo] = useState(defaultToday);
  const [channel, setChannel] = useState<PnlChannelFilter>('all');
  const [subTab, setSubTab] = useState<AnalyticsSubTab>('overview');
  const [refreshTick, setRefreshTick] = useState(0);

  const [report, setReport] = useState<PnlApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [quadrantFilter, setQuadrantFilter] = useState<MenuEngineeringQuadrant | 'all'>('all');
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<ExpenseCategory | 'all'>('all');

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState<ExpenseFormState>(buildEmptyExpenseForm);
  const [expenseSaving, setExpenseSaving] = useState(false);
  const [expenseFormError, setExpenseFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const canManageExpenses =
    !activeShift || activeShift.permissions.includes('expenses:manage');

  const buildAuthHeaders = useCallback(
    (includeJson = false): HeadersInit => {
      const headers: Record<string, string> = {};
      if (includeJson) headers['Content-Type'] = 'application/json';
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
      return headers;
    },
    [authToken]
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!analyticsEnabled) return;
    if (range === 'custom' && (!customFrom || !customTo || customFrom > customTo)) {
      return;
    }

    let active = true;
    const params = new URLSearchParams({ range, channel });
    if (range === 'custom') {
      params.set('from', customFrom);
      params.set('to', customTo);
    }

    (async () => {
      if (active) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await fetch(
          `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/analytics/pnl?${params.toString()}`,
          {
            method: 'GET',
            headers: buildAuthHeaders(false),
            cache: 'no-store',
          }
        );
        const body = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok) {
          setError(body?.error || 'Could not load Analytics & P&L statement.');
          setLoading(false);
          return;
        }
        setReport(body as PnlApiResponse);
        setLoading(false);
      } catch {
        if (!active) return;
        setError('Network error while loading Analytics & P&L.');
        setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [
    analyticsEnabled,
    restaurant.id,
    range,
    customFrom,
    customTo,
    channel,
    refreshTick,
    buildAuthHeaders,
  ]);

  const handleExportCsv = async () => {
    if (!analyticsExportEnabled || exporting) return;
    setExporting(true);
    try {
      const params = new URLSearchParams({ range, channel });
      if (range === 'custom') {
        params.set('from', customFrom);
        params.set('to', customTo);
      }
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/analytics/export?${params.toString()}`,
        {
          method: 'GET',
          headers: buildAuthHeaders(false),
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        setToast(err?.error || 'CSV export is unavailable right now.');
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const match = cd.match(/filename="([^"]+)"/);
      const filename = match?.[1] || `thalidesk-pnl-${restaurant.slug || 'store'}.csv`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setToast('P&L CSV exported.');
    } catch {
      setToast('Network error while exporting CSV.');
    } finally {
      setExporting(false);
    }
  };

  const openCreateExpense = () => {
    setExpenseForm(buildEmptyExpenseForm());
    setExpenseFormError(null);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (exp: RestaurantExpense) => {
    setExpenseForm({
      id: exp.id,
      title: exp.title,
      category: exp.category,
      amount: String(exp.amount),
      expenseDate: exp.expenseDate,
      paymentMethod: exp.paymentMethod,
      isRecurringMonthly: exp.isRecurringMonthly,
      vendorName: exp.vendorName || '',
      note: exp.note || '',
    });
    setExpenseFormError(null);
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseFormError(null);
    const amountNum = Number(expenseForm.amount);
    if (expenseForm.title.trim().length < 2) {
      setExpenseFormError('Please enter a descriptive expense title (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setExpenseFormError('Amount must be greater than ₹0.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseForm.expenseDate)) {
      setExpenseFormError('Please select a valid date.');
      return;
    }

    setExpenseSaving(true);
    try {
      const payload = {
        title: expenseForm.title.trim(),
        category: expenseForm.category,
        amount: amountNum,
        expenseDate: expenseForm.expenseDate,
        paymentMethod: expenseForm.paymentMethod,
        isRecurringMonthly: expenseForm.isRecurringMonthly,
        vendorName: expenseForm.vendorName.trim(),
        note: expenseForm.note.trim(),
      };
      const isEdit = Boolean(expenseForm.id);
      const url = isEdit
        ? `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/expenses/${encodeURIComponent(expenseForm.id!)}`
        : `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/expenses`;

      const res = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: buildAuthHeaders(true),
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setExpenseFormError(body?.error || 'Could not save expense.');
        return;
      }
      setExpenseModalOpen(false);
      setToast(isEdit ? 'Expense updated.' : 'Expense logged.');
      setRefreshTick((t) => t + 1);
    } catch {
      setExpenseFormError('Network error while saving expense.');
    } finally {
      setExpenseSaving(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    setDeletingId(expenseId);
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/expenses/${encodeURIComponent(expenseId)}`,
        {
          method: 'DELETE',
          headers: buildAuthHeaders(false),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setToast(body?.error || 'Could not delete expense.');
        return;
      }
      setToast('Expense deleted.');
      setRefreshTick((t) => t + 1);
    } catch {
      setToast('Network error while deleting expense.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredMenuMatrix = useMemo(() => {
    const rows = report?.menuMatrix ?? [];
    if (quadrantFilter === 'all') return rows;
    return rows.filter((r) => r.quadrant === quadrantFilter);
  }, [report?.menuMatrix, quadrantFilter]);

  const filteredExpenses = useMemo(() => {
    const list = report?.expenses ?? [];
    const q = expenseSearch.trim().toLowerCase();
    return list.filter((exp) => {
      if (expenseCategoryFilter !== 'all' && exp.category !== expenseCategoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${exp.title} ${exp.vendorName} ${exp.note} ${EXPENSE_CATEGORY_LABELS[exp.category]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report?.expenses, expenseCategoryFilter, expenseSearch]);

  const expenseCategoryTotals = useMemo(() => {
    const totals = new Map<ExpenseCategory, number>();
    for (const exp of report?.expenses ?? []) {
      totals.set(exp.category, (totals.get(exp.category) ?? 0) + exp.amount);
    }
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }, [report?.expenses]);

  const chartSeries = useMemo(
    () =>
      (report?.dailySeries ?? []).map((pt) => ({
        ...pt,
        totalCost: Math.round((pt.cogs + pt.expenses) * 100) / 100,
      })),
    [report?.dailySeries]
  );

  if (!analyticsEnabled) {
    return (
      <section
        data-testid="analytics-disabled-card"
        className="rounded-3xl border border-zinc-200/80 bg-white shadow-sm p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-4"
      >
        <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center">
          <BarChart3 className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h2 className="text-lg font-bold text-zinc-900">
            Analytics &amp; P&amp;L Dashboard is Paused
          </h2>
          <p className="text-sm text-zinc-600 leading-relaxed">
            Analytics &amp; P&amp;L Dashboard is turned OFF by Platform Admin. Saved
            operating expenses and historical sales data are safely preserved; live
            orders and billing continue normally.
          </p>
        </div>
      </section>
    );
  }

  const stmt = report?.statement;

  return (
    <div className="space-y-6" data-testid="analytics-tab-panel">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-[#0F1115] text-white px-4 py-2.5 text-xs font-semibold shadow-lg border border-white/10">
          {toast}
        </div>
      )}

      {/* Top Toolbar */}
      <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-zinc-900">
              Profit &amp; Loss, Expenses &amp; Menu Engineering
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {report
                ? `${report.range.from} to ${report.range.to} (IST) · ${report.range.days} day${report.range.days === 1 ? '' : 's'} · `
                : 'Loading IST reporting window · '}
              Excludes cancelled orders &amp; GST pass-through from net profit
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              aria-label="Refresh analytics"
              className="h-9 px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            {analyticsExportEnabled && (
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exporting || !report}
                data-testid="export-pnl-csv-button"
                className="h-9 px-4 rounded-xl bg-[#0F1115] text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm cursor-pointer"
              >
                {exporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Export P&amp;L CSV
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-zinc-100">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="P&L date range"
              className="inline-flex flex-wrap items-center p-1 rounded-xl bg-zinc-100/90 border border-zinc-200/60"
            >
              {DATE_RANGE_OPTIONS.map((opt) => {
                const active = range === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRange(opt.id)}
                    data-testid={`analytics-range-${opt.id}`}
                    aria-pressed={active}
                    className={`h-7 px-2.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-zinc-900 shadow-sm'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {range === 'custom' && (
              <div className="flex items-center gap-1.5 text-xs">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="Custom start date"
                  className="h-9 px-2.5 rounded-xl border border-zinc-200 bg-white text-zinc-800 text-xs"
                />
                <span className="text-zinc-400">to</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="Custom end date"
                  className="h-9 px-2.5 rounded-xl border border-zinc-200 bg-white text-zinc-800 text-xs"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {CHANNEL_OPTIONS.map((opt) => {
              const active = channel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChannel(opt.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-300 hover:text-zinc-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 6-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-4">
        <div
          data-testid="kpi-operating-revenue"
          className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Operating Revenue
            </span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
              <IndianRupee className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight tabular-nums text-zinc-900">
              {formatINR(stmt?.operatingRevenue ?? 0)}
            </div>
            <div className="mt-1 flex flex-col gap-0.5">
              <span className="text-[11px] text-zinc-500 tabular-nums">
                Ex-GST · {stmt?.completedOrdersCount ?? 0} orders
              </span>
              <DeltaBadge value={report?.deltas.operatingRevenuePct} />
            </div>
          </div>
        </div>

        <div
          data-testid="kpi-cogs-wastage"
          className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              COGS + Wastage
            </span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0">
              <ReceiptIndianRupee className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight tabular-nums text-zinc-900">
              {formatINR((stmt?.totalCogs ?? 0) + (stmt?.wastageCost ?? 0))}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500 tabular-nums space-y-0.5">
              <div>{stmt?.bomMappedRevenuePct.toFixed(0) ?? 0}% revenue BOM-mapped</div>
              {stmt && stmt.wastageCost > 0 && (
                <div className="text-amber-700">
                  Incl. {formatINR(stmt.wastageCost)} wastage
                </div>
              )}
            </div>
          </div>
        </div>

        <div
          data-testid="kpi-gross-profit"
          className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Gross Profit
            </span>
            <span className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-200/70 text-sky-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight tabular-nums text-zinc-900">
              {formatINR(stmt?.grossProfit ?? 0)}
            </div>
            <div className="mt-1 flex flex-col gap-0.5">
              <span className="text-[11px] text-zinc-500 tabular-nums">
                Margin: <strong className="text-zinc-800">{(stmt?.grossMarginPercent ?? 0).toFixed(1)}%</strong>
              </span>
              <DeltaBadge value={report?.deltas.grossProfitPct} />
            </div>
          </div>
        </div>

        <div
          data-testid="kpi-operating-expenses"
          className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Operating Expenses
            </span>
            <span className="w-8 h-8 rounded-xl bg-rose-50 border border-rose-200/70 text-rose-700 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight tabular-nums text-zinc-900">
              {formatINR(stmt?.operatingExpenses ?? 0)}
            </div>
            <div className="mt-1 flex flex-col gap-0.5">
              <span className="text-[11px] text-zinc-500 tabular-nums">
                {report?.expensesCount ?? 0} applied entries (prorated)
              </span>
              <DeltaBadge value={report?.deltas.operatingExpensesPct} invertGood />
            </div>
          </div>
        </div>

        <div
          data-testid="kpi-net-profit"
          className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Net Profit
            </span>
            <span
              className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                (stmt?.netProfit ?? 0) >= 0
                  ? 'bg-emerald-50 border-emerald-200/70 text-emerald-700'
                  : 'bg-rose-50 border-rose-200/70 text-rose-700'
              }`}
            >
              {(stmt?.netProfit ?? 0) >= 0 ? (
                <TrendingUp className="w-4 h-4" />
              ) : (
                <TrendingDown className="w-4 h-4" />
              )}
            </span>
          </div>
          <div>
            <div
              className={`text-xl font-bold tracking-tight tabular-nums ${
                (stmt?.netProfit ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatINR(stmt?.netProfit ?? 0)}
            </div>
            <div className="mt-1 flex flex-col gap-0.5">
              <span className="text-[11px] text-zinc-500 tabular-nums">
                Net margin: <strong className="text-zinc-800">{(stmt?.netMarginPercent ?? 0).toFixed(1)}%</strong>
              </span>
              <DeltaBadge value={report?.deltas.netProfitPct} />
            </div>
          </div>
        </div>

        <div
          data-testid="kpi-commission-saved"
          className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Aggregator Fee Saved
            </span>
            <span className="w-8 h-8 rounded-xl bg-violet-50 border border-violet-200/70 text-violet-700 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight tabular-nums text-zinc-900">
              {formatINR(report?.estimatedCommissionSaved.assumedAggregatorFee ?? 0)}
            </div>
            <p className="text-[11px] text-zinc-500 mt-1 leading-snug">
              Est. at {report?.estimatedCommissionSaved.commissionRatePercent ?? 28}% direct order commission
            </p>
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Analytics sections"
          className="inline-flex items-center p-1 rounded-xl bg-zinc-200/60 border border-zinc-200"
        >
          {(
            [
              { id: 'overview', label: 'P&L Overview' },
              { id: 'menu_matrix', label: 'Menu Profitability Matrix' },
              { id: 'expenses', label: 'Operating Expenses' },
            ] as const
          ).map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`analytics-subtab-${t.id}`}
                onClick={() => setSubTab(t.id)}
                className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {subTab === 'expenses' && canManageExpenses && (
          <button
            type="button"
            onClick={openCreateExpense}
            data-testid="log-expense-button"
            className="h-9 px-4 rounded-xl bg-[#0F1115] text-white text-xs font-semibold hover:bg-zinc-800 inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Expense
          </button>
        )}
      </div>

      {loading && !report ? (
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-14 flex flex-col items-center justify-center gap-3 text-zinc-500">
          <Loader2 className="w-6 h-6 animate-spin" />
          <p className="text-xs font-medium">Calculating P&amp;L statement…</p>
        </div>
      ) : null}

      {/* SUB-TAB 1: P&L OVERVIEW */}
      {subTab === 'overview' && report && stmt && (
        <div className="space-y-6">
          <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
              <div>
                <h3 className="text-sm font-bold text-zinc-900">
                  Daily Revenue vs Costs &amp; Net Profit
                </h3>
                <p className="text-xs text-zinc-500">
                  Operating revenue (ex-GST) compared against COGS + prorated expenses
                </p>
              </div>
              {stmt.breakEvenOrdersEstimate !== null && (
                <span className="text-xs font-medium text-zinc-600 bg-zinc-100 border border-zinc-200 rounded-lg px-2.5 py-1 tabular-nums whitespace-nowrap">
                  Break-even: ~{stmt.breakEvenOrdersEstimate} orders / period
                </span>
              )}
            </div>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#71717A' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactINR}
                    tick={{ fontSize: 11, fill: '#71717A' }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                  />
                  <Tooltip
                    formatter={(val) => formatINR(Number(val ?? 0))}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E4E4E7',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="operatingRevenue"
                    name="Operating Revenue"
                    fill="#10B981"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="totalCost"
                    name="COGS + Expenses"
                    fill="#F59E0B"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Line
                    type="monotone"
                    dataKey="netProfit"
                    name="Net Profit"
                    stroke="#0F1115"
                    strokeWidth={2.5}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-7 bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-zinc-900">
                  Profit &amp; Loss Waterfall Statement
                </h3>
                {stmt.estimatedCogsIncluded && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                    <AlertTriangle className="w-3 h-3" />
                    {stmt.unmappedDishCount} unmapped dish{stmt.unmappedDishCount === 1 ? '' : 'es'} using 32% est. cost
                  </span>
                )}
              </div>

              <div className="divide-y divide-zinc-100 text-xs">
                <StatementRow label="Gross Item Sales" value={stmt.grossItemSales} />
                <StatementRow label="Less: Coupon & Auto Discounts" value={-stmt.couponAndAutoDiscounts} muted />
                <StatementRow label="Less: Loyalty Wallet Redeemed" value={-stmt.loyaltyRedeemed} muted />
                <StatementRow label="Less: Referral Discounts" value={-stmt.referralDiscounts} muted />
                <StatementRow label="Net Food Revenue" value={stmt.netFoodRevenue} strong />
                <StatementRow label="Add: Service Charge Collected" value={stmt.serviceChargeCollected} muted />
                <StatementRow label="Add: Delivery Fees Collected" value={stmt.deliveryFeesCollected} muted />
                <StatementRow label="Add: Packaging Fees Collected" value={stmt.packagingFeesCollected} muted />
                <StatementRow label="Operating Revenue (ex-GST)" value={stmt.operatingRevenue} highlight />
                <StatementRow label="Less: Recipe BOM COGS" value={-stmt.bomCogs} muted />
                {stmt.estimatedCogs > 0 && (
                  <StatementRow label="Less: Est. Unmapped COGS (32%)" value={-stmt.estimatedCogs} muted />
                )}
                <StatementRow label="Less: Kitchen Wastage Cost" value={-stmt.wastageCost} muted />
                <StatementRow label={`Gross Profit (${stmt.grossMarginPercent.toFixed(1)}%)`} value={stmt.grossProfit} strong />

                {stmt.expensesByCategory.map((row) => (
                  <StatementRow
                    key={row.category}
                    label={`OpEx · ${row.label} (${row.count})`}
                    value={-row.amount}
                    muted
                  />
                ))}
                <StatementRow
                  label={`Total Operating Expenses (${stmt.expenseRatioPercent.toFixed(1)}% of rev)`}
                  value={-stmt.operatingExpenses}
                  strong
                />
                <StatementRow
                  label={`Net Profit / Loss (${stmt.netMarginPercent.toFixed(1)}%)`}
                  value={stmt.netProfit}
                  highlight
                  accent={stmt.netProfit >= 0 ? 'emerald' : 'rose'}
                />
              </div>

              <div className="pt-3 border-t border-dashed border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-zinc-500">
                  GST Collected (Pass-Through Tax Liability — excluded from Net Profit)
                </span>
                <span className="font-bold text-zinc-900 tabular-nums">
                  {formatINR(stmt.gstCollected)}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-500">
                <span>Total Customer Billed (Operating Revenue + GST)</span>
                <span className="font-semibold text-zinc-800 tabular-nums">
                  {formatINR(stmt.totalCustomerBilled)}
                </span>
              </div>
            </div>

            <div className="xl:col-span-5 space-y-5">
              <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-zinc-900">Channel Revenue Share</h3>
                <div className="space-y-3">
                  {report.byChannel.map((ch) => (
                    <div key={ch.channel} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-zinc-800">{ch.label}</span>
                        <span className="tabular-nums text-zinc-600">
                          <strong className="text-zinc-900">{formatINR(ch.revenue)}</strong> · {ch.orders} ord ({ch.sharePercent.toFixed(0)}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-zinc-900 transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, ch.sharePercent))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-zinc-900">Payment Mode Mix</h3>
                <p className="text-[11px] text-zinc-500 -mt-1">
                  Split-payment tenders attributed individually without double-counting
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {report.byPaymentMode.map((pm) => (
                    <div
                      key={pm.mode}
                      className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3"
                    >
                      <div className="text-[11px] font-medium text-zinc-500">{pm.label}</div>
                      <div className="text-sm font-bold text-zinc-900 tabular-nums mt-0.5">
                        {formatINR(pm.amount)}
                      </div>
                      <div className="text-[10px] text-zinc-500 tabular-nums">
                        {pm.sharePercent.toFixed(1)}% · {pm.count} leg{pm.count === 1 ? '' : 's'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-rose-200/80 bg-rose-50/70 p-4 flex items-start gap-3">
                <span className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Ban className="w-4 h-4" />
                </span>
                <div className="text-xs leading-relaxed">
                  <div className="font-bold text-rose-900">
                    Cancelled Orders Leakage: {formatINR(stmt.cancelledValue)} ({stmt.cancelledCount} order{stmt.cancelledCount === 1 ? '' : 's'})
                  </div>
                  <p className="text-rose-800/85 mt-0.5">
                    Excluded strictly from Operating Revenue, COGS, and Net Profit calculations.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6">
            <div className="flex items-center gap-2 mb-4">
              <Clock className="w-4 h-4 text-zinc-500" />
              <h3 className="text-sm font-bold text-zinc-900">Peak Hour Demand (IST)</h3>
            </div>
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.hourlyDemand} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: '#71717A' }}
                    interval={1}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#71717A' }}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <Tooltip
                    formatter={(val, name) =>
                      name === 'Revenue' ? formatINR(Number(val ?? 0)) : `${val} orders`
                    }
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E4E4E7',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="orders"
                    name="Orders"
                    fill="#0F1115"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={20}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: MENU PROFITABILITY MATRIX */}
      {subTab === 'menu_matrix' && report && (
        <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-zinc-900">
                Menu Engineering &amp; Contribution Margin Matrix
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Classified by median units sold and median contribution margin across ordered dishes
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'star', 'plowhorse', 'puzzle', 'dog'] as const).map((q) => {
                const active = quadrantFilter === q;
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuadrantFilter(q)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-300'
                    }`}
                  >
                    {q === 'all' ? 'All Dishes' : `${QUADRANT_META[q].label}s`}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredMenuMatrix.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-12 text-center text-xs text-zinc-500">
              No dishes match this filter in the selected date window.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-[11px] uppercase tracking-wider text-zinc-500">
                    <th className="py-2.5 pr-4 font-semibold">Dish</th>
                    <th className="py-2.5 px-3 font-semibold">Quadrant</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Units Sold</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Net Revenue</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Plate Cost</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Contribution</th>
                    <th className="py-2.5 pl-3 font-semibold text-right">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredMenuMatrix.map((row) => {
                    const meta = QUADRANT_META[row.quadrant];
                    return (
                      <tr key={row.menuItemId} className="hover:bg-zinc-50/70">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            <FoodTypeBadge isVeg={row.isVeg} size="sm" />
                            <span className="font-semibold text-zinc-900">{row.name}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                            title={meta.desc}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-zinc-800">
                          {row.unitsSold}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-medium text-zinc-900">
                          {formatINR(row.netRevenue)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <span className="text-zinc-800">{formatINR(row.unitPlateCost)}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                row.costSource === 'bom'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {row.costSource === 'bom' ? 'BOM' : 'Est. 32%'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold text-zinc-900">
                          {formatINR(row.contributionMargin)}
                        </td>
                        <td className="py-3 pl-3 text-right tabular-nums font-bold text-emerald-700">
                          {row.marginPercent.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: OPERATING EXPENSES */}
      {subTab === 'expenses' && report && (
        <div className="bg-white border border-zinc-200/80 shadow-sm rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setExpenseCategoryFilter('all')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                expenseCategoryFilter === 'all'
                  ? 'bg-zinc-900 text-white border-zinc-900'
                  : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
              }`}
            >
              All ({report.expenses.length})
            </button>
            {expenseCategoryTotals.map(([cat, total]) => {
              const active = expenseCategoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setExpenseCategoryFilter(active ? 'all' : cat)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                  }`}
                >
                  {EXPENSE_CATEGORY_LABELS[cat]} · {formatINR(total)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={expenseSearch}
                onChange={(e) => setExpenseSearch(e.target.value)}
                placeholder="Search title, vendor, or note…"
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-zinc-200 text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
              />
            </div>
            {!canManageExpenses && (
              <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                Read-only for current staff role (expenses:manage required to edit)
              </span>
            )}
          </div>

          {filteredExpenses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-12 text-center space-y-2">
              <p className="text-xs font-medium text-zinc-600">No operating expenses logged.</p>
              {canManageExpenses && (
                <button
                  type="button"
                  onClick={openCreateExpense}
                  className="h-8 px-3 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 cursor-pointer"
                >
                  + Log First Expense
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-[11px] uppercase tracking-wider text-zinc-500">
                    <th className="py-2.5 pr-3 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">Expense</th>
                    <th className="py-2.5 px-3 font-semibold">Category</th>
                    <th className="py-2.5 px-3 font-semibold">Vendor</th>
                    <th className="py-2.5 px-3 font-semibold">Method</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                    {canManageExpenses && (
                      <th className="py-2.5 pl-3 font-semibold text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-zinc-50/70">
                      <td className="py-3 pr-3 tabular-nums text-zinc-600 whitespace-nowrap">
                        {exp.expenseDate}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-zinc-900 flex items-center gap-1.5 flex-wrap">
                          <span>{exp.title}</span>
                          {exp.isRecurringMonthly && (
                            <span className="rounded bg-violet-50 border border-violet-200 px-1.5 py-0.5 text-[10px] font-bold text-violet-700">
                              Monthly
                            </span>
                          )}
                        </div>
                        {exp.note && (
                          <div className="text-[11px] text-zinc-500 truncate max-w-xs">
                            {exp.note}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-zinc-700 whitespace-nowrap">
                        {EXPENSE_CATEGORY_LABELS[exp.category]}
                      </td>
                      <td className="py-3 px-3 text-zinc-600">
                        {exp.vendorName || '—'}
                      </td>
                      <td className="py-3 px-3 text-zinc-600 whitespace-nowrap">
                        {EXPENSE_PAYMENT_LABELS[exp.paymentMethod]}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-bold text-zinc-900 whitespace-nowrap">
                        {formatINR(exp.amount)}
                      </td>
                      {canManageExpenses && (
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditExpense(exp)}
                              aria-label={`Edit ${exp.title}`}
                              className="w-7 h-7 rounded-lg border border-zinc-200 hover:bg-zinc-100 text-zinc-700 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(exp.id)}
                              disabled={deletingId === exp.id}
                              aria-label={`Delete ${exp.title}`}
                              className="w-7 h-7 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-700 inline-flex items-center justify-center disabled:opacity-50 cursor-pointer"
                            >
                              {deletingId === exp.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* LOG / EDIT EXPENSE MODAL */}
      {expenseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={expenseForm.id ? 'Edit operating expense' : 'Log operating expense'}
        >
          <form
            onSubmit={handleSaveExpense}
            className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-zinc-200 flex flex-col max-h-[90vh] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-zinc-900">
                {expenseForm.id ? 'Edit Operating Expense' : 'Log Operating Expense'}
              </h3>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-lg hover:bg-zinc-100 text-zinc-500 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {expenseFormError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {expenseFormError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Expense Title *
                </label>
                <input
                  type="text"
                  required
                  value={expenseForm.title}
                  onChange={(e) =>
                    setExpenseForm((p) => ({ ...p, title: e.target.value }))
                  }
                  placeholder="e.g., Commercial LPG Refill (19kg)"
                  className="w-full h-10 px-3 rounded-xl border border-zinc-200 text-xs text-zinc-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Category *
                  </label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm((p) => ({
                        ...p,
                        category: e.target.value as ExpenseCategory,
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-white"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {EXPENSE_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    max="10000000"
                    step="0.01"
                    value={expenseForm.amount}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, amount: e.target.value }))
                    }
                    placeholder="0.00"
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200 text-xs text-zinc-900 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Expense Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseForm.expenseDate}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, expenseDate: e.target.value }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200 text-xs text-zinc-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={expenseForm.paymentMethod}
                    onChange={(e) =>
                      setExpenseForm((p) => ({
                        ...p,
                        paymentMethod: e.target.value as ExpensePaymentMethod,
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-white"
                  >
                    {EXPENSE_PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {EXPENSE_PAYMENT_LABELS[pm]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Vendor / Payee
                </label>
                <input
                  type="text"
                  value={expenseForm.vendorName}
                  onChange={(e) =>
                    setExpenseForm((p) => ({ ...p, vendorName: e.target.value }))
                  }
                  placeholder="e.g., Indane Gas Agency"
                  className="w-full h-10 px-3 rounded-xl border border-zinc-200 text-xs text-zinc-900"
                />
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={expenseForm.isRecurringMonthly}
                  onChange={(e) =>
                    setExpenseForm((p) => ({
                      ...p,
                      isRecurringMonthly: e.target.checked,
                    }))
                  }
                  className="mt-0.5 rounded border-zinc-300"
                />
                <div className="text-xs leading-snug">
                  <div className="font-semibold text-zinc-900">Recurring Monthly Fixed Cost</div>
                  <p className="text-zinc-500 mt-0.5">
                    Automatically prorated across days in the selected P&amp;L date range
                    (e.g., rent, salaries, SaaS) without double-counting.
                  </p>
                </div>
              </label>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Note
                </label>
                <textarea
                  rows={2}
                  value={expenseForm.note}
                  onChange={(e) =>
                    setExpenseForm((p) => ({ ...p, note: e.target.value }))
                  }
                  placeholder="Optional invoice number or details"
                  className="w-full p-3 rounded-xl border border-zinc-200 text-xs text-zinc-900 resize-none"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-100 bg-zinc-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="h-9 px-4 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={expenseSaving}
                className="h-9 px-4 rounded-xl bg-[#0F1115] text-white hover:bg-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {expenseSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {expenseForm.id ? 'Save Changes' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function StatementRow({
  label,
  value,
  muted = false,
  strong = false,
  highlight = false,
  accent,
}: {
  label: string;
  value: number;
  muted?: boolean;
  strong?: boolean;
  highlight?: boolean;
  accent?: 'emerald' | 'rose';
}) {
  return (
    <div
      className={`py-2 px-2.5 flex items-center justify-between gap-4 rounded-lg ${
        highlight ? 'bg-zinc-100/90 my-1' : ''
      }`}
    >
      <span
        className={
          highlight || strong
            ? 'font-bold text-zinc-900'
            : muted
              ? 'text-zinc-500 pl-2'
              : 'text-zinc-800 font-medium'
        }
      >
        {label}
      </span>
      <span
        className={`tabular-nums whitespace-nowrap ${
          accent === 'emerald'
            ? 'font-bold text-emerald-700'
            : accent === 'rose'
              ? 'font-bold text-rose-700'
              : highlight || strong
                ? 'font-bold text-zinc-900'
                : value < 0
                  ? 'text-rose-700'
                  : 'text-zinc-800'
        }`}
      >
        {value < 0 ? `-${formatINR(Math.abs(value))}` : formatINR(value)}
      </span>
    </div>
  );
}
