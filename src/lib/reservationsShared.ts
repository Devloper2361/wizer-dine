import type {
  FloorSummary,
  PublicTableReservation,
  ReservationOccasion,
  ReservationSettings,
  ReservationSlotAvailability,
  ReservationSource,
  ReservationStatus,
  Restaurant,
  RestaurantTable,
  TableFloorStatus,
  TableReservation,
  TableShape,
  WaitlistStatus,
  WalkinWaitlistEntry,
} from '@/src/types';

export const RESERVATIONS_FLAG_KEY = 'table_reservations' as const;
export const RESERVATIONS_DEPENDENCY_FLAG_KEY = 'channel_qr_dinein' as const;

export const RESERVATION_OCCASIONS: readonly ReservationOccasion[] = [
  '',
  'birthday',
  'anniversary',
  'business',
  'family',
] as const;

export const RESERVATION_OCCASION_LABELS: Record<ReservationOccasion, string> = {
  '': 'No Special Occasion',
  birthday: 'Birthday',
  anniversary: 'Anniversary',
  business: 'Business Dining',
  family: 'Family Gathering',
};

export const RESERVATION_STATUSES: readonly ReservationStatus[] = [
  'pending',
  'confirmed',
  'seated',
  'completed',
  'cancelled',
  'no_show',
] as const;

export const ACTIVE_RESERVATION_STATUSES: readonly ReservationStatus[] = [
  'pending',
  'confirmed',
  'seated',
] as const;

export const RESERVATION_SOURCES: readonly ReservationSource[] = [
  'online',
  'walk_in',
  'phone',
] as const;

export const WAITLIST_STATUSES: readonly WaitlistStatus[] = [
  'waiting',
  'notified',
  'seated',
  'cancelled',
  'no_show',
] as const;

export const TABLE_SHAPES: readonly TableShape[] = ['square', 'round', 'rect'] as const;

export const TABLE_FLOOR_STATUSES: readonly TableFloorStatus[] = [
  'available',
  'occupied',
  'reserved',
  'cleaning',
  'blocked',
] as const;

export const SLOT_MINUTE_OPTIONS: readonly (15 | 30 | 45 | 60)[] = [15, 30, 45, 60] as const;

export const RESERVATION_LEAD_BUFFER_MINUTES = 15;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PHONE_RE = /^\d{10,12}$/;

export const DEFAULT_RESERVATION_SETTINGS: ReservationSettings = {
  reservationsEnabled: true,
  reservationSlotMinutes: 30,
  reservationAvgTurnMinutes: 75,
  reservationOpenTime: '11:30',
  reservationCloseTime: '22:30',
  reservationMaxPartySize: 12,
  reservationAdvanceDays: 14,
  reservationAutoConfirm: true,
};

export const RESERVATION_STATUS_TRANSITIONS: Record<
  ReservationStatus,
  readonly ReservationStatus[]
> = {
  pending: ['confirmed', 'seated', 'cancelled', 'no_show'],
  confirmed: ['seated', 'cancelled', 'no_show', 'completed'],
  seated: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  no_show: ['confirmed', 'seated'],
};

export const WAITLIST_STATUS_TRANSITIONS: Record<
  WaitlistStatus,
  readonly WaitlistStatus[]
> = {
  waiting: ['notified', 'seated', 'cancelled', 'no_show'],
  notified: ['seated', 'waiting', 'cancelled', 'no_show'],
  seated: [],
  cancelled: [],
  no_show: ['waiting'],
};

function sanitizePlainText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeIndianPhone(input: unknown): string {
  if (typeof input !== 'string') return '';
  const digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function isValidIndianPhone(phone: string): boolean {
  return PHONE_RE.test(phone);
}

export function isValidDateIso(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTimeHHMM(value: unknown): value is string {
  return typeof value === 'string' && HHMM_RE.test(value.trim());
}

export function parseTimeToMinutes(hhmm: string): number {
  if (!HHMM_RE.test(hhmm)) return 0;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12Hour(hhmm: string): string {
  if (!HHMM_RE.test(hhmm)) return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function getIstNowParts(now: Date = new Date()): {
  dateIso: string;
  timeHHMM: string;
  minutesSinceMidnight: number;
} {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  const hh = ist.getUTCHours();
  const mm = ist.getUTCMinutes();
  return {
    dateIso: `${y}-${m}-${d}`,
    timeHHMM: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    minutesSinceMidnight: hh * 60 + mm,
  };
}

export function getIstTodayIso(now: Date = new Date()): string {
  return getIstNowParts(now).dateIso;
}

export function addDaysToDateIso(dateIso: string, days: number): string {
  if (!isValidDateIso(dateIso)) return getIstTodayIso();
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function diffDaysDateIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function formatDateFriendly(dateIso: string, now: Date = new Date()): string {
  if (!isValidDateIso(dateIso)) return dateIso;
  const delta = diffDaysDateIso(getIstTodayIso(now), dateIso);
  if (delta === 0) return 'Today';
  if (delta === 1) return 'Tomorrow';
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function getReservationSettings(restaurant?: Partial<Restaurant> | null): ReservationSettings {
  const rawSlot = Number(restaurant?.reservationSlotMinutes ?? DEFAULT_RESERVATION_SETTINGS.reservationSlotMinutes);
  const reservationSlotMinutes: 15 | 30 | 45 | 60 =
    rawSlot === 15 || rawSlot === 30 || rawSlot === 45 || rawSlot === 60 ? rawSlot : 30;
  const rawTurn = Number(restaurant?.reservationAvgTurnMinutes ?? DEFAULT_RESERVATION_SETTINGS.reservationAvgTurnMinutes);
  const rawOpen = restaurant?.reservationOpenTime;
  const rawClose = restaurant?.reservationCloseTime;
  const rawMaxParty = Number(restaurant?.reservationMaxPartySize ?? DEFAULT_RESERVATION_SETTINGS.reservationMaxPartySize);
  const rawAdvance = Number(restaurant?.reservationAdvanceDays ?? DEFAULT_RESERVATION_SETTINGS.reservationAdvanceDays);
  return {
    reservationsEnabled: restaurant?.reservationsEnabled !== false,
    reservationSlotMinutes,
    reservationAvgTurnMinutes: Number.isFinite(rawTurn)
      ? Math.min(240, Math.max(30, Math.round(rawTurn)))
      : DEFAULT_RESERVATION_SETTINGS.reservationAvgTurnMinutes,
    reservationOpenTime: isValidTimeHHMM(rawOpen) ? rawOpen.trim() : DEFAULT_RESERVATION_SETTINGS.reservationOpenTime,
    reservationCloseTime: isValidTimeHHMM(rawClose) ? rawClose.trim() : DEFAULT_RESERVATION_SETTINGS.reservationCloseTime,
    reservationMaxPartySize: Number.isFinite(rawMaxParty)
      ? Math.min(40, Math.max(2, Math.round(rawMaxParty)))
      : DEFAULT_RESERVATION_SETTINGS.reservationMaxPartySize,
    reservationAdvanceDays: Number.isFinite(rawAdvance)
      ? Math.min(90, Math.max(1, Math.round(rawAdvance)))
      : DEFAULT_RESERVATION_SETTINGS.reservationAdvanceDays,
    reservationAutoConfirm: restaurant?.reservationAutoConfirm !== false,
  };
}

export function normalizeTableShape(value: unknown): TableShape {
  return value === 'round' || value === 'rect' || value === 'square' ? value : 'square';
}

export function normalizeTableFloorStatus(value: unknown): TableFloorStatus {
  return value === 'available' || value === 'occupied' || value === 'reserved' || value === 'cleaning' || value === 'blocked'
    ? value
    : 'available';
}

export function getTableSections(tables: RestaurantTable[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tables) {
    const sec = (t.section || 'Main Hall').trim();
    if (sec && !seen.has(sec.toLowerCase())) {
      seen.add(sec.toLowerCase());
      out.push(sec);
    }
  }
  return out;
}

export function getTableCapacity(table: RestaurantTable): number {
  const raw = Number(table.capacity ?? 4);
  return Number.isFinite(raw) ? Math.min(24, Math.max(1, Math.round(raw))) : 4;
}

export function getTableSection(table: RestaurantTable): string {
  return (table.section || 'Main Hall').trim() || 'Main Hall';
}

export function generateReservationSlots(
  settings: ReservationSettings,
  dateIso: string,
  now: Date = new Date()
): string[] {
  const openMin = parseTimeToMinutes(settings.reservationOpenTime);
  const rawCloseMin = parseTimeToMinutes(settings.reservationCloseTime);
  const step = settings.reservationSlotMinutes;
  const closeMin = rawCloseMin <= openMin ? rawCloseMin + 1440 : rawCloseMin;
  const istNow = getIstNowParts(now);
  const isToday = dateIso === istNow.dateIso;
  const minAllowedToday = istNow.minutesSinceMidnight + RESERVATION_LEAD_BUFFER_MINUTES;
  const lastStart = closeMin - step;
  if (lastStart < openMin) return [];
  const slots: string[] = [];
  for (let m = openMin; m <= lastStart; m += step) {
    if (isToday && m < minAllowedToday) continue;
    slots.push(formatMinutesToHHMM(m));
  }
  return slots;
}

export function doTimeWindowsOverlap(
  startA: string,
  durationA: number,
  startB: string,
  durationB: number,
  openTime?: string
): boolean {
  const pivot = openTime && isValidTimeHHMM(openTime) ? parseTimeToMinutes(openTime) : 0;
  const toLinear = (hhmm: string) => {
    const mins = parseTimeToMinutes(hhmm);
    return mins < pivot ? mins + 1440 : mins;
  };
  const aStart = toLinear(startA);
  const bStart = toLinear(startB);
  const aEnd = aStart + Math.max(15, Math.round(durationA));
  const bEnd = bStart + Math.max(15, Math.round(durationB));
  return aStart < bEnd && bStart < aEnd;
}

export function isTableBookableStatus(table: RestaurantTable): boolean {
  return table.isActive !== false && normalizeTableFloorStatus(table.floorStatus) !== 'blocked';
}

export function isTableAvailableForWindow(args: {
  table: RestaurantTable;
  dateIso: string;
  slotTime: string;
  durationMinutes: number;
  existingReservations: TableReservation[];
  excludeReservationId?: string;
  openTime?: string;
}): boolean {
  if (!isTableBookableStatus(args.table)) return false;
  for (const res of args.existingReservations) {
    if (args.excludeReservationId && res.id === args.excludeReservationId) continue;
    if (res.tableId !== args.table.id) continue;
    if (res.reservationDate !== args.dateIso) continue;
    if (!ACTIVE_RESERVATION_STATUSES.includes(res.status)) continue;
    if (doTimeWindowsOverlap(args.slotTime, args.durationMinutes, res.slotTime, res.durationMinutes, args.openTime)) {
      return false;
    }
  }
  return true;
}

export function findNonOverlappingTables(args: {
  tables: RestaurantTable[];
  existingReservations: TableReservation[];
  dateIso: string;
  slotTime: string;
  durationMinutes: number;
  partySize: number;
  seatingPreference?: string;
  excludeReservationId?: string;
  openTime?: string;
}): RestaurantTable[] {
  const pref = (args.seatingPreference || '').trim().toLowerCase();
  const candidates = args.tables.filter((t) => {
    if (getTableCapacity(t) < args.partySize) return false;
    return isTableAvailableForWindow({
      table: t,
      dateIso: args.dateIso,
      slotTime: args.slotTime,
      durationMinutes: args.durationMinutes,
      existingReservations: args.existingReservations,
      excludeReservationId: args.excludeReservationId,
      openTime: args.openTime,
    });
  });

  candidates.sort((a, b) => {
    if (pref) {
      const aMatch = getTableSection(a).toLowerCase() === pref ? 0 : 1;
      const bMatch = getTableSection(b).toLowerCase() === pref ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    const capDiff = getTableCapacity(a) - getTableCapacity(b);
    if (capDiff !== 0) return capDiff;
    return String(a.tableNumber).localeCompare(String(b.tableNumber), undefined, { numeric: true });
  });
  return candidates;
}

export function computeSlotAvailability(args: {
  tables: RestaurantTable[];
  existingReservations: TableReservation[];
  settings: ReservationSettings;
  dateIso: string;
  slotTime: string;
  partySize: number;
  seatingPreference?: string;
}): ReservationSlotAvailability {
  const openTables = findNonOverlappingTables({
    tables: args.tables,
    existingReservations: args.existingReservations,
    dateIso: args.dateIso,
    slotTime: args.slotTime,
    durationMinutes: args.settings.reservationAvgTurnMinutes,
    partySize: args.partySize,
    seatingPreference: args.seatingPreference,
    openTime: args.settings.reservationOpenTime,
  });
  return {
    time: args.slotTime,
    available: openTables.length > 0,
    availableTablesCount: openTables.length,
  };
}

export function buildAvailabilityGrid(args: {
  tables: RestaurantTable[];
  existingReservations: TableReservation[];
  settings: ReservationSettings;
  dateIso: string;
  partySize: number;
  seatingPreference?: string;
  now?: Date;
}): ReservationSlotAvailability[] {
  return generateReservationSlots(args.settings, args.dateIso, args.now).map((slotTime) =>
    computeSlotAvailability({
      tables: args.tables,
      existingReservations: args.existingReservations,
      settings: args.settings,
      dateIso: args.dateIso,
      slotTime,
      partySize: args.partySize,
      seatingPreference: args.seatingPreference,
    })
  );
}

export function computeEstimatedWaitMinutes(args: {
  tables: RestaurantTable[];
  waitlist: WalkinWaitlistEntry[];
  partySize: number;
  avgTurnMinutes: number;
  seatingPreference?: string;
}): number {
  const pref = (args.seatingPreference || '').trim().toLowerCase();
  const suitable = args.tables.filter((t) => {
    if (!isTableBookableStatus(t)) return false;
    if (getTableCapacity(t) < args.partySize) return false;
    if (pref && getTableSection(t).toLowerCase() !== pref) return false;
    return true;
  });
  const pool =
    suitable.length > 0
      ? suitable
      : args.tables.filter((t) => isTableBookableStatus(t) && getTableCapacity(t) >= args.partySize);

  const openNow = pool.filter((t) => normalizeTableFloorStatus(t.floorStatus) === 'available');
  const activeAhead = args.waitlist.filter(
    (w) => (w.status === 'waiting' || w.status === 'notified') && w.partySize <= args.partySize + 2
  ).length;

  if (openNow.length > activeAhead) return 0;
  const effectiveTables = Math.max(1, pool.length);
  const cleaningSoon = pool.filter((t) => normalizeTableFloorStatus(t.floorStatus) === 'cleaning').length;
  const turn = Math.min(180, Math.max(30, Math.round(args.avgTurnMinutes || 75)));
  const queueDepth = Math.max(1, activeAhead + 1 - openNow.length);
  if (cleaningSoon >= queueDepth) return 10;
  const rounds = Math.ceil((queueDepth - cleaningSoon) / effectiveTables);
  const raw = Math.round(rounds * (turn * 0.45));
  return Math.min(180, Math.max(10, Math.ceil(raw / 5) * 5));
}

export interface ValidatedReservationInput {
  customerName: string;
  customerPhone: string;
  partySize: number;
  reservationDate: string;
  slotTime: string;
  durationMinutes: number;
  seatingPreference: string;
  occasion: ReservationOccasion;
  specialRequest: string;
  source: ReservationSource;
  preferredTableId: string | null;
}

export function validateReservationInput(
  raw: unknown,
  settings: ReservationSettings,
  options?: { isStaff?: boolean; now?: Date }
): { ok: true; value: ValidatedReservationInput } | { ok: false; error: string; code: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid booking payload.', code: 'INVALID_BODY' };
  }
  const body = raw as Record<string, unknown>;
  const customerName = sanitizePlainText(body.customerName, 80);
  if (customerName.length < 2) {
    return { ok: false, error: 'Please enter guest name (min 2 characters).', code: 'INVALID_NAME' };
  }
  const customerPhone = normalizeIndianPhone(body.customerPhone);
  if (!isValidIndianPhone(customerPhone)) {
    return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' };
  }
  const partySize = Math.round(Number(body.partySize));
  if (!Number.isFinite(partySize) || partySize < 1 || partySize > settings.reservationMaxPartySize) {
    return {
      ok: false,
      error: `Party size must be between 1 and ${settings.reservationMaxPartySize} guests.`,
      code: 'INVALID_PARTY_SIZE',
    };
  }
  const reservationDate = typeof body.reservationDate === 'string' ? body.reservationDate.trim() : '';
  if (!isValidDateIso(reservationDate)) {
    return { ok: false, error: 'Please select a valid reservation date.', code: 'INVALID_DATE' };
  }
  const now = options?.now ?? new Date();
  const deltaDays = diffDaysDateIso(getIstTodayIso(now), reservationDate);
  if (deltaDays < 0) {
    return { ok: false, error: 'Cannot book a reservation in the past.', code: 'PAST_DATE' };
  }
  if (!options?.isStaff && deltaDays > settings.reservationAdvanceDays) {
    return {
      ok: false,
      error: `Bookings can be made up to ${settings.reservationAdvanceDays} days in advance.`,
      code: 'DATE_OUT_OF_RANGE',
    };
  }
  const slotTime = typeof body.slotTime === 'string' ? body.slotTime.trim() : '';
  if (!isValidTimeHHMM(slotTime)) {
    return { ok: false, error: 'Please select a valid time slot.', code: 'INVALID_SLOT' };
  }
  if (!options?.isStaff && !generateReservationSlots(settings, reservationDate, now).includes(slotTime)) {
    return { ok: false, error: 'Selected time slot is unavailable.', code: 'SLOT_UNAVAILABLE' };
  }
  const rawDuration = Number(body.durationMinutes ?? settings.reservationAvgTurnMinutes);
  const durationMinutes = Number.isFinite(rawDuration)
    ? Math.min(240, Math.max(30, Math.round(rawDuration)))
    : settings.reservationAvgTurnMinutes;
  const seatingPreference = sanitizePlainText(body.seatingPreference, 40);
  const rawOcc = typeof body.occasion === 'string' ? body.occasion.trim().toLowerCase() : '';
  const occasion: ReservationOccasion =
    rawOcc === 'birthday' || rawOcc === 'anniversary' || rawOcc === 'business' || rawOcc === 'family' ? rawOcc : '';
  const specialRequest = sanitizePlainText(body.specialRequest, 240);
  const rawSource = typeof body.source === 'string' ? body.source.trim().toLowerCase() : 'online';
  const source: ReservationSource =
    options?.isStaff && (rawSource === 'phone' || rawSource === 'walk_in' || rawSource === 'online')
      ? rawSource
      : 'online';
  const preferredTableId =
    options?.isStaff && typeof body.tableId === 'string' && body.tableId.trim()
      ? sanitizePlainText(body.tableId, 64)
      : null;

  return {
    ok: true,
    value: {
      customerName,
      customerPhone,
      partySize,
      reservationDate,
      slotTime,
      durationMinutes,
      seatingPreference,
      occasion,
      specialRequest,
      source,
      preferredTableId,
    },
  };
}

export interface ValidatedWaitlistInput {
  customerName: string;
  customerPhone: string;
  partySize: number;
  seatingPreference: string;
  quotedWaitMinutes?: number;
  note: string;
}

export function validateWaitlistInput(
  raw: unknown,
  maxPartySize: number
): { ok: true; value: ValidatedWaitlistInput } | { ok: false; error: string; code: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid waitlist payload.', code: 'INVALID_BODY' };
  }
  const body = raw as Record<string, unknown>;
  const customerName = sanitizePlainText(body.customerName, 80);
  if (customerName.length < 2) {
    return { ok: false, error: 'Please enter guest name.', code: 'INVALID_NAME' };
  }
  const customerPhone = normalizeIndianPhone(body.customerPhone);
  if (!isValidIndianPhone(customerPhone)) {
    return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.', code: 'INVALID_PHONE' };
  }
  const partySize = Math.round(Number(body.partySize));
  if (!Number.isFinite(partySize) || partySize < 1 || partySize > Math.max(20, maxPartySize)) {
    return { ok: false, error: 'Please enter a valid party size.', code: 'INVALID_PARTY_SIZE' };
  }
  const seatingPreference = sanitizePlainText(body.seatingPreference, 40);
  const note = sanitizePlainText(body.note, 200);
  let quotedWaitMinutes: number | undefined;
  if (body.quotedWaitMinutes !== undefined && body.quotedWaitMinutes !== null && body.quotedWaitMinutes !== '') {
    const q = Math.round(Number(body.quotedWaitMinutes));
    if (Number.isFinite(q) && q >= 0 && q <= 240) quotedWaitMinutes = q;
  }
  return {
    ok: true,
    value: { customerName, customerPhone, partySize, seatingPreference, quotedWaitMinutes, note },
  };
}

export function validateReservationStatusTransition(fromStatus: ReservationStatus, toStatus: ReservationStatus): boolean {
  if (fromStatus === toStatus) return true;
  return (RESERVATION_STATUS_TRANSITIONS[fromStatus] ?? []).includes(toStatus);
}

export function validateWaitlistStatusTransition(fromStatus: WaitlistStatus, toStatus: WaitlistStatus): boolean {
  if (fromStatus === toStatus) return true;
  return (WAITLIST_STATUS_TRANSITIONS[fromStatus] ?? []).includes(toStatus);
}

export function validateReservationSettingsPatch(
  raw: unknown
): { ok: true; value: Partial<ReservationSettings> } | { ok: false; error: string; code: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid settings payload.', code: 'INVALID_BODY' };
  }
  const body = raw as Record<string, unknown>;
  const patch: Partial<ReservationSettings> = {};
  if (body.reservationsEnabled !== undefined) {
    if (typeof body.reservationsEnabled !== 'boolean') return { ok: false, error: 'reservationsEnabled must be boolean.', code: 'INVALID_SETTING' };
    patch.reservationsEnabled = body.reservationsEnabled;
  }
  if (body.reservationSlotMinutes !== undefined) {
    const v = Number(body.reservationSlotMinutes);
    if (v !== 15 && v !== 30 && v !== 45 && v !== 60) return { ok: false, error: 'Slot interval must be 15, 30, 45, or 60 minutes.', code: 'INVALID_SETTING' };
    patch.reservationSlotMinutes = v;
  }
  if (body.reservationAvgTurnMinutes !== undefined) {
    const v = Math.round(Number(body.reservationAvgTurnMinutes));
    if (!Number.isFinite(v) || v < 30 || v > 240) return { ok: false, error: 'Average turn duration must be between 30 and 240 minutes.', code: 'INVALID_SETTING' };
    patch.reservationAvgTurnMinutes = v;
  }
  if (body.reservationOpenTime !== undefined) {
    if (!isValidTimeHHMM(body.reservationOpenTime)) return { ok: false, error: 'Open time must be in HH:MM format.', code: 'INVALID_SETTING' };
    patch.reservationOpenTime = body.reservationOpenTime.trim();
  }
  if (body.reservationCloseTime !== undefined) {
    if (!isValidTimeHHMM(body.reservationCloseTime)) return { ok: false, error: 'Close time must be in HH:MM format.', code: 'INVALID_SETTING' };
    patch.reservationCloseTime = body.reservationCloseTime.trim();
  }
  if (body.reservationMaxPartySize !== undefined) {
    const v = Math.round(Number(body.reservationMaxPartySize));
    if (!Number.isFinite(v) || v < 2 || v > 40) return { ok: false, error: 'Max party size must be between 2 and 40.', code: 'INVALID_SETTING' };
    patch.reservationMaxPartySize = v;
  }
  if (body.reservationAdvanceDays !== undefined) {
    const v = Math.round(Number(body.reservationAdvanceDays));
    if (!Number.isFinite(v) || v < 1 || v > 90) return { ok: false, error: 'Advance booking window must be 1 to 90 days.', code: 'INVALID_SETTING' };
    patch.reservationAdvanceDays = v;
  }
  if (body.reservationAutoConfirm !== undefined) {
    if (typeof body.reservationAutoConfirm !== 'boolean') return { ok: false, error: 'reservationAutoConfirm must be boolean.', code: 'INVALID_SETTING' };
    patch.reservationAutoConfirm = body.reservationAutoConfirm;
  }
  return { ok: true, value: patch };
}

export function sanitizeReservationForClient(
  res: TableReservation,
  tableById?: Map<string, RestaurantTable>
): PublicTableReservation {
  const { lookupTokenHash: _omit, ...rest } = res;
  void _omit;
  const tbl = res.tableId && tableById ? tableById.get(res.tableId) : undefined;
  return { ...rest, tableNumber: tbl?.tableNumber ?? null, tableSection: tbl ? getTableSection(tbl) : null };
}

export function computeFloorSummary(args: {
  tables: RestaurantTable[];
  reservations: TableReservation[];
  waitlist: WalkinWaitlistEntry[];
  dateIso: string;
}): FloorSummary {
  let availableCount = 0;
  let occupiedCount = 0;
  let reservedCount = 0;
  let cleaningCount = 0;
  let blockedCount = 0;
  let coversSeated = 0;
  for (const t of args.tables) {
    const status = normalizeTableFloorStatus(t.floorStatus);
    if (status === 'available') availableCount++;
    else if (status === 'occupied') {
      occupiedCount++;
      coversSeated += getTableCapacity(t);
    } else if (status === 'reserved') reservedCount++;
    else if (status === 'cleaning') cleaningCount++;
    else if (status === 'blocked') blockedCount++;
  }
  const todayRes = args.reservations.filter((r) => r.reservationDate === args.dateIso);
  const pendingReservationsCount = todayRes.filter((r) => r.status === 'pending').length;
  const upcomingConfirmedCount = todayRes.filter((r) => r.status === 'confirmed').length;
  const todayTotalCovers = todayRes
    .filter((r) => r.status === 'pending' || r.status === 'confirmed' || r.status === 'seated' || r.status === 'completed')
    .reduce((sum, r) => sum + r.partySize, 0);
  const activeWait = args.waitlist.filter((w) => w.status === 'waiting' || w.status === 'notified');
  return {
    totalTables: args.tables.length,
    availableCount,
    occupiedCount,
    reservedCount,
    cleaningCount,
    blockedCount,
    coversSeated,
    pendingReservationsCount,
    upcomingConfirmedCount,
    waitingPartiesCount: activeWait.length,
    waitingCovers: activeWait.reduce((sum, w) => sum + w.partySize, 0),
    todayTotalCovers,
  };
}

export function generateBookingCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `TR-${out}`;
}

export function buildReservationWhatsAppLink(args: {
  restaurantName: string;
  booking: PublicTableReservation;
  restaurantPhone?: string;
}): string {
  const phoneDigits = normalizeIndianPhone(args.restaurantPhone || args.booking.customerPhone);
  const waPhone = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;
  const lines = [
    `Hi ${args.restaurantName}, my table booking details:`,
    `Code: ${args.booking.bookingCode}`,
    `Guest: ${args.booking.customerName} (${args.booking.partySize} guests)`,
    `When: ${formatDateFriendly(args.booking.reservationDate)} at ${formatTime12Hour(args.booking.slotTime)}`,
  ];
  if (args.booking.tableNumber) {
    lines.push(`Table: ${args.booking.tableNumber}${args.booking.tableSection ? ` (${args.booking.tableSection})` : ''}`);
  }
  lines.push(`Status: ${args.booking.status.toUpperCase()}`);
  return waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(lines.join('\n'))}`
    : `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildWaitlistReadyWhatsAppLink(args: {
  restaurantName: string;
  entry: WalkinWaitlistEntry;
  tableNumber?: string | null;
}): string {
  const phoneDigits = normalizeIndianPhone(args.entry.customerPhone);
  const waPhone = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;
  const tableLabel = args.tableNumber ? `Table ${args.tableNumber}` : 'a table';
  const msg = `Hi ${args.entry.customerName}, ${tableLabel} for ${args.entry.partySize} is ready at ${args.restaurantName}! Please proceed to the host desk within 10 minutes.`;
  return waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}
