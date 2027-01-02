'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  LayoutGrid,
  ListChecks,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Users,
  X,
} from 'lucide-react';
import {
  buildWaitlistReadyWhatsAppLink,
  DEFAULT_RESERVATION_SETTINGS,
  formatDateFriendly,
  formatTime12Hour,
  getIstTodayIso,
  RESERVATION_OCCASION_LABELS,
  RESERVATION_OCCASIONS,
  SLOT_MINUTE_OPTIONS,
  TABLE_FLOOR_STATUSES,
  TABLE_SHAPES,
} from '@/src/lib/reservationsShared';
import { formatINR } from '@/src/lib/billing';
import type {
  FloorSummary,
  PublicTableReservation,
  ReservationOccasion,
  ReservationSettings,
  ReservationStatus,
  Restaurant,
  RestaurantTable,
  StaffShiftInfo,
  TableFloorStatus,
  TableShape,
  WalkinWaitlistEntry,
} from '@/src/types';

interface FloorMapTable extends RestaurantTable {
  nextReservation: PublicTableReservation | null;
  activeOrder: { orderId: string; total: number; status: string; itemsCount: number } | null;
}

interface ReservationsTabProps {
  restaurant: Restaurant;
  reservationsEnabled: boolean;
  reservationsBlockedByDineIn?: boolean;
  activeShift?: StaffShiftInfo | null;
  authToken?: string | null;
}

type SubTab = 'floor' | 'bookings' | 'waitlist' | 'settings';

const FLOOR_STATUS_STYLE: Record<
  TableFloorStatus,
  { label: string; card: string; badge: string; dot: string }
> = {
  available: {
    label: 'Available',
    card: 'border-emerald-200 bg-emerald-50/70 hover:border-emerald-400',
    badge: 'bg-emerald-100 text-emerald-800',
    dot: 'bg-emerald-500',
  },
  occupied: {
    label: 'Occupied',
    card: 'border-rose-200 bg-rose-50/70 hover:border-rose-400',
    badge: 'bg-rose-100 text-rose-800',
    dot: 'bg-rose-500',
  },
  reserved: {
    label: 'Reserved',
    card: 'border-amber-200 bg-amber-50/70 hover:border-amber-400',
    badge: 'bg-amber-100 text-amber-800',
    dot: 'bg-amber-500',
  },
  cleaning: {
    label: 'Cleaning',
    card: 'border-sky-200 bg-sky-50/70 hover:border-sky-400',
    badge: 'bg-sky-100 text-sky-800',
    dot: 'bg-sky-500',
  },
  blocked: {
    label: 'Blocked',
    card: 'border-slate-300 bg-slate-100 hover:border-slate-400',
    badge: 'bg-slate-200 text-slate-700',
    dot: 'bg-slate-500',
  },
};

const RES_STATUS_BADGE: Record<ReservationStatus, string> = {
  pending: 'bg-amber-100 text-amber-800',
  confirmed: 'bg-emerald-100 text-emerald-800',
  seated: 'bg-sky-100 text-sky-800',
  completed: 'bg-slate-100 text-slate-700',
  cancelled: 'bg-rose-100 text-rose-700',
  no_show: 'bg-zinc-200 text-zinc-700',
};

export function ReservationsTab({
  restaurant,
  reservationsEnabled,
  reservationsBlockedByDineIn = false,
  activeShift = null,
  authToken = null,
}: ReservationsTabProps) {
  const [subTab, setSubTab] = useState<SubTab>('floor');
  const todayIso = useMemo(() => getIstTodayIso(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [tables, setTables] = useState<FloorMapTable[]>([]);
  const [sections, setSections] = useState<string[]>([]);
  const [summary, setSummary] = useState<FloorSummary>({
    totalTables: 0,
    availableCount: 0,
    occupiedCount: 0,
    reservedCount: 0,
    cleaningCount: 0,
    blockedCount: 0,
    coversSeated: 0,
    pendingReservationsCount: 0,
    upcomingConfirmedCount: 0,
    waitingPartiesCount: 0,
    waitingCovers: 0,
    todayTotalCovers: 0,
  });
  const [bookings, setBookings] = useState<PublicTableReservation[]>([]);
  const [waitlist, setWaitlist] = useState<WalkinWaitlistEntry[]>([]);
  const [settings, setSettings] = useState<ReservationSettings>(DEFAULT_RESERVATION_SETTINGS);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [toast, setToast] = useState<string>('');
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const [activeTable, setActiveTable] = useState<FloorMapTable | null>(null);
  const [tablePartyDraft, setTablePartyDraft] = useState<string>('');
  const [tableCapacityDraft, setTableCapacityDraft] = useState<number>(4);
  const [tableSectionDraft, setTableSectionDraft] = useState<string>('Main Hall');
  const [tableShapeDraft, setTableShapeDraft] = useState<TableShape>('square');
  const [savingTable, setSavingTable] = useState<boolean>(false);

  const [newBookingOpen, setNewBookingOpen] = useState<boolean>(false);
  const [bkName, setBkName] = useState<string>('');
  const [bkPhone, setBkPhone] = useState<string>('');
  const [bkParty, setBkParty] = useState<number>(2);
  const [bkSlot, setBkSlot] = useState<string>('19:30');
  const [bkSection, setBkSection] = useState<string>('');
  const [bkOccasion, setBkOccasion] = useState<ReservationOccasion>('');
  const [bkNote, setBkNote] = useState<string>('');
  const [bkSaving, setBkSaving] = useState<boolean>(false);

  const [newWaitOpen, setNewWaitOpen] = useState<boolean>(false);
  const [wlName, setWlName] = useState<string>('');
  const [wlPhone, setWlPhone] = useState<string>('');
  const [wlParty, setWlParty] = useState<number>(2);
  const [wlSection, setWlSection] = useState<string>('');
  const [wlNote, setWlNote] = useState<string>('');
  const [wlSaving, setWlSaving] = useState<boolean>(false);

  const [settingsSaving, setSettingsSaving] = useState<boolean>(false);

  const canManage = !activeShift || activeShift.permissions.includes('reservations:manage');
  const canEditSettings = !activeShift || activeShift.permissions.includes('settings:edit');
  const isChefBlocked = Boolean(
    activeShift && !activeShift.permissions.includes('reservations:view')
  );

  const headers = useMemo<Record<string, string>>(() => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 3200);
  }, []);

  useEffect(() => {
    if (!reservationsEnabled || isChefBlocked) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
      const base = `/api/owner/tenants/${encodeURIComponent(restaurant.id)}`;
      const qs = new URLSearchParams({ date: selectedDate });
      const resQs = new URLSearchParams({ date: selectedDate });
      if (statusFilter !== 'all') resQs.set('status', statusFilter);
      if (searchQuery.trim()) resQs.set('search', searchQuery.trim());

      Promise.all([
        fetch(`${base}/floor-map?${qs.toString()}`, { headers }),
        fetch(`${base}/reservations?${resQs.toString()}`, { headers }),
        fetch(`${base}/waitlist`, { headers }),
      ])
        .then(async ([floorRes, listRes, waitRes]) => {
          if (cancelled) return;
          if (!floorRes.ok) {
            const errJson = (await floorRes.json().catch(() => ({}))) as { error?: string };
            setError(errJson.error || 'Could not load floor map.');
            return;
          }
          const floorData = (await floorRes.json()) as {
            tables?: FloorMapTable[];
            sections?: string[];
            summary?: FloorSummary;
            settings?: ReservationSettings;
          };
          const listData = listRes.ok
            ? ((await listRes.json()) as { reservations?: PublicTableReservation[] })
            : { reservations: [] };
          const waitData = waitRes.ok
            ? ((await waitRes.json()) as { waitlist?: WalkinWaitlistEntry[] })
            : { waitlist: [] };

          setTables(Array.isArray(floorData.tables) ? floorData.tables : []);
          setSections(Array.isArray(floorData.sections) ? floorData.sections : []);
          if (floorData.summary) setSummary(floorData.summary);
          if (floorData.settings) setSettings(floorData.settings);
          setBookings(Array.isArray(listData.reservations) ? listData.reservations : []);
          setWaitlist(Array.isArray(waitData.waitlist) ? waitData.waitlist : []);
        })
        .catch(() => {
          if (!cancelled) setError('Network error while loading reservations data.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [restaurant.id, reservationsEnabled, isChefBlocked, selectedDate, statusFilter, searchQuery, headers, refreshTick]);

  const filteredTables = useMemo(() => {
    if (sectionFilter === 'all') return tables;
    return tables.filter(
      (t) => (t.section || 'Main Hall').toLowerCase() === sectionFilter.toLowerCase()
    );
  }, [tables, sectionFilter]);

  const openTables = useMemo(
    () => tables.filter((t) => (t.floorStatus || 'available') === 'available' && t.isActive !== false),
    [tables]
  );

  function openTableDrawer(tbl: FloorMapTable) {
    setActiveTable(tbl);
    setTablePartyDraft(tbl.currentPartyName || '');
    setTableCapacityDraft(tbl.capacity || 4);
    setTableSectionDraft(tbl.section || 'Main Hall');
    setTableShapeDraft(tbl.shape || 'square');
  }

  async function updateTablePatch(
    tableId: string,
    patch: {
      floorStatus?: TableFloorStatus;
      currentPartyName?: string;
      capacity?: number;
      section?: string;
      shape?: TableShape;
    }
  ) {
    setSavingTable(true);
    setError('');
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/floor-map/${encodeURIComponent(tableId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify(patch),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not update table.');
        return;
      }
      setActiveTable(null);
      setRefreshTick((t) => t + 1);
      showToast('Floor table updated');
    } catch {
      setError('Network error while updating table.');
    } finally {
      setSavingTable(false);
    }
  }

  async function updateBooking(
    reservationId: string,
    patch: { status?: ReservationStatus; tableId?: string | null }
  ) {
    setError('');
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/reservations/${encodeURIComponent(reservationId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify(patch),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not update booking.');
        return;
      }
      setRefreshTick((t) => t + 1);
      showToast('Reservation updated');
    } catch {
      setError('Network error while updating booking.');
    }
  }

  async function createStaffBooking(e: React.FormEvent) {
    e.preventDefault();
    setBkSaving(true);
    setError('');
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/reservations`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            customerName: bkName.trim(),
            customerPhone: bkPhone.trim(),
            partySize: bkParty,
            reservationDate: selectedDate,
            slotTime: bkSlot,
            seatingPreference: bkSection,
            occasion: bkOccasion,
            specialRequest: bkNote.trim(),
            source: 'phone',
          }),
        }
      );
      const data = (await res.json()) as { error?: string; reservation?: PublicTableReservation };
      if (!res.ok || !data.reservation) {
        setError(data.error || 'Could not add reservation.');
        return;
      }
      setNewBookingOpen(false);
      setBkName('');
      setBkPhone('');
      setBkNote('');
      setRefreshTick((t) => t + 1);
      showToast(`Booked ${data.reservation.bookingCode}`);
    } catch {
      setError('Network error while creating booking.');
    } finally {
      setBkSaving(false);
    }
  }

  async function createWalkin(e: React.FormEvent) {
    e.preventDefault();
    setWlSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/owner/tenants/${encodeURIComponent(restaurant.id)}/waitlist`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          customerName: wlName.trim(),
          customerPhone: wlPhone.trim(),
          partySize: wlParty,
          seatingPreference: wlSection,
          note: wlNote.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string; entry?: WalkinWaitlistEntry };
      if (!res.ok || !data.entry) {
        setError(data.error || 'Could not add walk-in guest.');
        return;
      }
      setNewWaitOpen(false);
      setWlName('');
      setWlPhone('');
      setWlNote('');
      setRefreshTick((t) => t + 1);
      showToast(`Added #${data.entry.positionNumber} to waitlist`);
    } catch {
      setError('Network error while adding walk-in.');
    } finally {
      setWlSaving(false);
    }
  }

  async function updateWaitlist(
    waitlistId: string,
    patch: { status?: WalkinWaitlistEntry['status']; assignedTableId?: string | null }
  ) {
    setError('');
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/waitlist/${encodeURIComponent(waitlistId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify(patch),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not update waitlist entry.');
        return;
      }
      setRefreshTick((t) => t + 1);
      showToast('Waitlist updated');
    } catch {
      setError('Network error while updating waitlist.');
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSettingsSaving(true);
    setError('');
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/reservation-settings`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify(settings),
        }
      );
      const data = (await res.json()) as { error?: string; settings?: ReservationSettings };
      if (!res.ok || !data.settings) {
        setError(data.error || 'Could not save settings.');
        return;
      }
      setSettings(data.settings);
      showToast('Reservation settings saved');
    } catch {
      setError('Network error while saving settings.');
    } finally {
      setSettingsSaving(false);
    }
  }

  if (!reservationsEnabled) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 max-w-xl space-y-2">
        <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
          <Lock className="w-4 h-4" />
          Table Reservations Module Paused
        </div>
        <p className="text-xs text-amber-900 leading-relaxed">
          {reservationsBlockedByDineIn
            ? 'This module depends on QR Dine-In. Re-enable QR Dine-In in Super Admin Feature Flags to resume floor map and reservations.'
            : 'Table Reservations & Walk-In Waitlist is currently disabled for this outlet. All existing bookings, waitlist entries, and floor layouts are safely preserved.'}
        </p>
      </div>
    );
  }

  if (isChefBlocked) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 max-w-md space-y-2">
        <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <Lock className="w-4 h-4 text-slate-500" />
          Restricted Access
        </div>
        <p className="text-xs text-slate-600">
          Your current shift role does not have permission to view reservations or the floor map.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="reservations-tab">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Available Tables</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {summary.availableCount}
            <span className="text-xs font-medium text-slate-400"> / {summary.totalTables}</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Occupied / Seated</div>
          <div className="mt-1 text-2xl font-bold text-rose-700 tabular-nums">
            {summary.occupiedCount}
            <span className="text-xs font-medium text-slate-400"> · {summary.coversSeated} covers</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Booked Covers</div>
          <div className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
            {summary.todayTotalCovers}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Waiting Walk-Ins</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {summary.waitingPartiesCount}
            <span className="text-xs font-medium text-slate-400"> ({summary.waitingCovers} pax)</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 col-span-2 md:col-span-1">
          <div className="text-[11px] font-medium text-slate-500">Cleaning / Blocked</div>
          <div className="mt-1 text-2xl font-bold text-sky-700 tabular-nums">
            {summary.cleaningCount}
            <span className="text-xs font-medium text-slate-400"> / {summary.blockedCount}</span>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
          {[
            { id: 'floor' as SubTab, label: 'Live Floor Map', icon: LayoutGrid },
            { id: 'bookings' as SubTab, label: 'Reservations', icon: CalendarDays },
            { id: 'waitlist' as SubTab, label: 'Walk-In Waitlist', icon: ListChecks },
            { id: 'settings' as SubTab, label: 'Settings', icon: Settings2 },
          ].map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          />
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => setNewWaitOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900"
              >
                <Plus className="w-3.5 h-3.5" />
                Walk-In
              </button>
              <button
                type="button"
                onClick={() => setNewBookingOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                New Booking
              </button>
            </>
          )}
        </div>
      </div>

      {!canManage && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5" />
          Read-only access for your shift role. Switch to Owner, Manager, or Waiter to modify tables or bookings.
        </div>
      )}

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {toast}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* SUB-TAB 1: LIVE FLOOR MAP */}
      {subTab === 'floor' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSectionFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                sectionFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All Sections ({tables.length})
            </button>
            {sections.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSectionFilter(sec)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  sectionFilter === sec
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {sec}
              </button>
            ))}
          </div>

          {filteredTables.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              No floor tables found for this filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredTables.map((tbl) => {
                const status = (tbl.floorStatus || 'available') as TableFloorStatus;
                const st = FLOOR_STATUS_STYLE[status] ?? FLOOR_STATUS_STYLE.available;
                return (
                  <button
                    key={tbl.id}
                    type="button"
                    onClick={() => openTableDrawer(tbl)}
                    className={`text-left rounded-2xl border-2 p-4 transition-all shadow-xs ${st.card}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-base font-bold text-slate-900">
                          Table {tbl.tableNumber}
                        </div>
                        <div className="text-[11px] font-medium text-slate-600">
                          {tbl.section || 'Main Hall'} · {tbl.capacity || 4} seats · {tbl.shape || 'square'}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide ${st.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-black/5 space-y-1 text-xs">
                      {tbl.currentPartyName && (
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-slate-500" />
                          {tbl.currentPartyName}
                        </div>
                      )}
                      {tbl.activeOrder && (
                        <div className="text-slate-700 font-medium tabular-nums">
                          Open bill: {formatINR(tbl.activeOrder.total)} ({tbl.activeOrder.itemsCount} items)
                        </div>
                      )}
                      {tbl.nextReservation && (
                        <div className="text-amber-900 font-medium flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          Next: {formatTime12Hour(tbl.nextReservation.slotTime)} ·{' '}
                          {tbl.nextReservation.customerName} ({tbl.nextReservation.partySize}p)
                        </div>
                      )}
                      {!tbl.currentPartyName && !tbl.activeOrder && !tbl.nextReservation && (
                        <div className="text-slate-500">Ready for guests</div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: RESERVATIONS */}
      {subTab === 'bookings' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code, guest name, phone..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="seated">Seated</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
              <option value="no_show">No Show</option>
            </select>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="px-4 py-3">Code / Slot</th>
                  <th className="px-4 py-3">Guest</th>
                  <th className="px-4 py-3">Table</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No reservations for {formatDateFriendly(selectedDate)}.
                    </td>
                  </tr>
                ) : (
                  bookings.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">{r.bookingCode}</div>
                        <div className="text-[11px] text-slate-500">
                          {formatTime12Hour(r.slotTime)} · {r.durationMinutes}m
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {r.customerName}{' '}
                          <span className="font-normal text-slate-500">({r.partySize} pax)</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.customerPhone}
                          {r.occasion ? ` · ${RESERVATION_OCCASION_LABELS[r.occasion]}` : ''}
                        </div>
                        {r.specialRequest && (
                          <div className="text-[11px] text-amber-800 mt-0.5">{r.specialRequest}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700 font-medium">
                        {r.tableNumber ? `Table ${r.tableNumber}` : 'Unassigned'}
                        {r.tableSection ? (
                          <div className="text-[11px] font-normal text-slate-500">
                            {r.tableSection}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            RES_STATUS_BADGE[r.status]
                          }`}
                        >
                          {r.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        {canManage ? (
                          <div className="inline-flex items-center gap-1.5">
                            {r.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => void updateBooking(r.id, { status: 'confirmed' })}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                              >
                                Confirm
                              </button>
                            )}
                            {(r.status === 'pending' || r.status === 'confirmed') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void updateBooking(r.id, { status: 'seated' })}
                                  className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                                >
                                  Seat
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void updateBooking(r.id, { status: 'no_show' })}
                                  className="px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                >
                                  No-Show
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void updateBooking(r.id, { status: 'cancelled' })}
                                  className="px-2 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                            {r.status === 'seated' && (
                              <button
                                type="button"
                                onClick={() => void updateBooking(r.id, { status: 'completed' })}
                                className="px-2.5 py-1 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-700"
                              >
                                Complete
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">View only</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: WALK-IN WAITLIST */}
      {subTab === 'waitlist' && (
        <div className="space-y-3">
          {waitlist.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              Waitlist is empty. Click “Walk-In” above to add a waiting party.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {waitlist.map((w) => {
                const defaultTableId =
                  w.assignedTableId ||
                  openTables.find((t) => (t.capacity || 4) >= w.partySize)?.id ||
                  openTables[0]?.id ||
                  '';
                const assignedTbl = tables.find((t) => t.id === defaultTableId);
                return (
                  <div
                    key={w.id}
                    className={`rounded-2xl border bg-white p-4 space-y-3 ${
                      w.status === 'notified' ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-md bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center">
                            #{w.positionNumber}
                          </span>
                          <span className="text-sm font-bold text-slate-900">{w.customerName}</span>
                          <span className="text-xs font-semibold text-slate-500">
                            {w.partySize} pax
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {w.customerPhone} · Quoted ~{w.quotedWaitMinutes} min
                          {w.seatingPreference ? ` · ${w.seatingPreference}` : ''}
                        </div>
                        {w.note && <div className="text-[11px] text-slate-600 mt-1">{w.note}</div>}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          w.status === 'notified'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {w.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <a
                        href={buildWaitlistReadyWhatsAppLink({
                          restaurantName: restaurant.name,
                          entry: w,
                          tableNumber: assignedTbl?.tableNumber ?? null,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold px-2.5 py-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Notify WA
                      </a>
                      {canManage && (
                        <>
                          {w.status === 'waiting' && (
                            <button
                              type="button"
                              onClick={() => void updateWaitlist(w.id, { status: 'notified' })}
                              className="rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold px-2.5 py-1.5"
                            >
                              Mark Notified
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void updateWaitlist(w.id, {
                                status: 'seated',
                                assignedTableId: defaultTableId || null,
                              })
                            }
                            className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold px-2.5 py-1.5"
                          >
                            {assignedTbl ? `Seat @ T${assignedTbl.tableNumber}` : 'Mark Seated'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void updateWaitlist(w.id, { status: 'cancelled' })}
                            className="rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold px-2 py-1.5"
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 4: SETTINGS */}
      {subTab === 'settings' && (
        <form
          onSubmit={saveSettings}
          className="rounded-2xl border border-slate-200 bg-white p-5 max-w-2xl space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Reservation Policies</h3>
              <p className="text-xs text-slate-500">
                Configure slot intervals, operating hours, and auto-confirmation rules.
              </p>
            </div>
            {!canEditSettings && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Lock className="w-3.5 h-3.5" /> Owner/Manager only
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 col-span-full">
              <span className="font-semibold text-slate-800">Accept Online Reservations</span>
              <input
                type="checkbox"
                disabled={!canEditSettings}
                checked={settings.reservationsEnabled}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, reservationsEnabled: e.target.checked }))
                }
                className="w-4 h-4 accent-slate-900"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 col-span-full">
              <span className="font-semibold text-slate-800">Auto-Confirm Online Bookings</span>
              <input
                type="checkbox"
                disabled={!canEditSettings}
                checked={settings.reservationAutoConfirm}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, reservationAutoConfirm: e.target.checked }))
                }
                className="w-4 h-4 accent-slate-900"
              />
            </label>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Open Time (IST)</label>
              <input
                type="time"
                disabled={!canEditSettings}
                value={settings.reservationOpenTime}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, reservationOpenTime: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Close Time (IST)</label>
              <input
                type="time"
                disabled={!canEditSettings}
                value={settings.reservationCloseTime}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, reservationCloseTime: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Slot Interval</label>
              <select
                disabled={!canEditSettings}
                value={settings.reservationSlotMinutes}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    reservationSlotMinutes: Number(e.target.value) as 15 | 30 | 45 | 60,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              >
                {SLOT_MINUTE_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    Every {m} minutes
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Avg Dining Turn (mins)</label>
              <input
                type="number"
                min={30}
                max={240}
                disabled={!canEditSettings}
                value={settings.reservationAvgTurnMinutes}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    reservationAvgTurnMinutes: Number(e.target.value) || 75,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Max Party Size</label>
              <input
                type="number"
                min={2}
                max={40}
                disabled={!canEditSettings}
                value={settings.reservationMaxPartySize}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    reservationMaxPartySize: Number(e.target.value) || 12,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Advance Booking Days</label>
              <input
                type="number"
                min={1}
                max={90}
                disabled={!canEditSettings}
                value={settings.reservationAdvanceDays}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    reservationAdvanceDays: Number(e.target.value) || 14,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          {canEditSettings && (
            <div className="pt-2">
              <button
                type="submit"
                disabled={settingsSaving}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-5 py-2.5 disabled:opacity-60"
              >
                {settingsSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save Settings
              </button>
            </div>
          )}
        </form>
      )}

      {/* TABLE ACTION DRAWER */}
      {activeTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Manage Table {activeTable.tableNumber}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {activeTable.section || 'Main Hall'} · {activeTable.capacity || 4} seats
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTable(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700">Quick Status</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {TABLE_FLOOR_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={!canManage || savingTable}
                      onClick={() =>
                        void updateTablePatch(activeTable.id, {
                          floorStatus: st,
                          currentPartyName: st === 'occupied' ? tablePartyDraft : '',
                        })
                      }
                      className={`py-2 px-2 rounded-lg border text-[11px] font-semibold capitalize transition-colors ${
                        (activeTable.floorStatus || 'available') === st
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      } disabled:opacity-50`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Section</label>
                  <input
                    type="text"
                    disabled={!canManage}
                    value={tableSectionDraft}
                    onChange={(e) => setTableSectionDraft(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Seats</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    disabled={!canManage}
                    value={tableCapacityDraft}
                    onChange={(e) => setTableCapacityDraft(Number(e.target.value) || 2)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Shape</label>
                  <select
                    disabled={!canManage}
                    value={tableShapeDraft}
                    onChange={(e) => setTableShapeDraft(e.target.value as TableShape)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  >
                    {TABLE_SHAPES.map((sh) => (
                      <option key={sh} value={sh}>
                        {sh}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Current Party</label>
                  <input
                    type="text"
                    disabled={!canManage}
                    value={tablePartyDraft}
                    onChange={(e) => setTablePartyDraft(e.target.value)}
                    placeholder="Guest name"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>

              {canManage && (
                <button
                  type="button"
                  disabled={savingTable}
                  onClick={() =>
                    void updateTablePatch(activeTable.id, {
                      section: tableSectionDraft,
                      capacity: tableCapacityDraft,
                      shape: tableShapeDraft,
                      currentPartyName: tablePartyDraft,
                    })
                  }
                  className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 disabled:opacity-60"
                >
                  {savingTable ? 'Saving...' : 'Save Table Details'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NEW BOOKING MODAL */}
      {newBookingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={createStaffBooking}
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">New Host Booking</h3>
              <button type="button" onClick={() => setNewBookingOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  value={bkName}
                  onChange={(e) => setBkName(e.target.value)}
                  placeholder="Guest name *"
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  required
                  value={bkPhone}
                  onChange={(e) => setBkPhone(e.target.value)}
                  placeholder="10-digit phone *"
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min={1}
                  max={settings.reservationMaxPartySize}
                  value={bkParty}
                  onChange={(e) => setBkParty(Number(e.target.value) || 2)}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="time"
                  value={bkSlot}
                  onChange={(e) => setBkSlot(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={bkSection}
                  onChange={(e) => setBkSection(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                >
                  <option value="">Any Section</option>
                  {sections.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={bkOccasion}
                  onChange={(e) => setBkOccasion(e.target.value as ReservationOccasion)}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                >
                  {RESERVATION_OCCASIONS.map((o) => (
                    <option key={o || 'none'} value={o}>
                      {RESERVATION_OCCASION_LABELS[o]}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                value={bkNote}
                onChange={(e) => setBkNote(e.target.value)}
                placeholder="Special request (optional)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 resize-none"
              />
              <button
                type="submit"
                disabled={bkSaving}
                className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 disabled:opacity-60"
              >
                {bkSaving ? 'Saving...' : 'Confirm Booking'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* NEW WALK-IN MODAL */}
      {newWaitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={createWalkin}
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add Walk-In to Waitlist</h3>
              <button type="button" onClick={() => setNewWaitOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  value={wlName}
                  onChange={(e) => setWlName(e.target.value)}
                  placeholder="Guest name *"
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  required
                  value={wlPhone}
                  onChange={(e) => setWlPhone(e.target.value)}
                  placeholder="10-digit phone *"
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={wlParty}
                  onChange={(e) => setWlParty(Number(e.target.value) || 2)}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <select
                  value={wlSection}
                  onChange={(e) => setWlSection(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                >
                  <option value="">Any Section</option>
                  {sections.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <input
                value={wlNote}
                onChange={(e) => setWlNote(e.target.value)}
                placeholder="Note (e.g. near window, stroller)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
              <button
                type="submit"
                disabled={wlSaving}
                className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 disabled:opacity-60"
              >
                {wlSaving ? 'Adding...' : 'Add to Waitlist'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
