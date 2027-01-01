export const DEFAULT_ESTIMATED_PICKUP_MINS = 20;
export const DEFAULT_PREORDER_SLOT_INTERVAL_MINS = 30;
export const DEFAULT_PREORDER_MAX_DAYS_AHEAD = 2;
export const ALLOWED_PREORDER_INTERVALS = [15, 30, 60] as const;

export type PreorderSlotIntervalMins = (typeof ALLOWED_PREORDER_INTERVALS)[number];

/** Indian Standard Time (UTC+05:30) fixed offset in milliseconds (no DST). */
const IST_OFFSET_MS = 330 * 60 * 1000;
const MS_PER_MINUTE = 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface PickupSlotOption {
  /** ISO-8601 UTC timestamp for authoritative server/DB storage. */
  iso: string;
  /** Readable IST wall-clock time label, e.g. "7:30 PM". */
  label: string;
  /** 24h IST wall-clock value, e.g. "19:30". */
  time24: string;
  /** IST calendar date key, e.g. "2026-12-30". */
  dateKey: string;
  /** Friendly day heading, e.g. "Today", "Tomorrow", or "Thu, 31 Dec". */
  dayLabel: string;
}

export interface PickupDayGroup {
  dateKey: string;
  dayLabel: string;
  dayOffset: number;
  slots: PickupSlotOption[];
}

export interface GeneratePickupSlotsParams {
  openingTime?: string | null;
  closingTime?: string | null;
  estimatedPickupMins?: number | null;
  slotIntervalMins?: number | null;
  maxDaysAhead?: number | null;
  now?: Date;
}

export interface ValidateScheduledPickupSlotParams extends GeneratePickupSlotsParams {
  scheduledForIso?: string | null;
}

export type SlotValidationResult =
  | { valid: true; normalizedIso: string }
  | { valid: false; code: 'INVALID_SCHEDULE_SLOT'; error: string };

export interface NormalizedPickupConfig {
  estimatedPickupMins: number;
  allowScheduledPreorders: boolean;
  preorderSlotIntervalMins: PreorderSlotIntervalMins;
  preorderMaxDaysAhead: number;
  pickupInstructions: string;
}

interface IstWallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  minutesOfDay: number;
  dateKey: string;
  dayEpoch: number;
}

function toIstParts(date: Date): IstWallParts {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const dayEpoch = Math.floor(Date.UTC(year, month, day) / MS_PER_DAY);
  return {
    year,
    month,
    day,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    dateKey: `${year}-${mm}-${dd}`,
    dayEpoch,
  };
}

function istWallToUtcDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number
): Date {
  return new Date(Date.UTC(year, month, day, hour, minute, 0, 0) - IST_OFFSET_MS);
}

function parseTimeToMinutes(value: string | null | undefined, fallback: number): number {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(trimmed);
  if (!match) return fallback;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatMinutes12h(minutesOfDay: number): string {
  const norm = ((minutesOfDay % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const min = norm % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(min).padStart(2, '0')} ${period}`;
}

function formatMinutes24h(minutesOfDay: number): string {
  const norm = ((minutesOfDay % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

function formatIstDayLabel(dayDate: Date, dayOffset: number): string {
  if (dayOffset === 0) return 'Today';
  if (dayOffset === 1) return 'Tomorrow';
  const shifted = new Date(dayDate.getTime() + IST_OFFSET_MS);
  const weekday = SHORT_WEEKDAYS[shifted.getUTCDay()];
  const day = shifted.getUTCDate();
  const month = SHORT_MONTHS[shifted.getUTCMonth()];
  return `${weekday}, ${day} ${month}`;
}

export function isMinuteWithinKitchenHours(
  minutesOfDay: number,
  openMin: number,
  closeMin: number
): boolean {
  if (openMin === closeMin) return true;
  if (openMin < closeMin) {
    return minutesOfDay >= openMin && minutesOfDay <= closeMin;
  }
  return minutesOfDay >= openMin || minutesOfDay <= closeMin;
}

export function normalizeSlotInterval(value: unknown): PreorderSlotIntervalMins {
  const num = Number(value);
  if (num === 15 || num === 30 || num === 60) return num;
  return DEFAULT_PREORDER_SLOT_INTERVAL_MINS;
}

export function normalizeEstimatedPickupMins(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_ESTIMATED_PICKUP_MINS;
  return Math.min(120, Math.max(5, Math.round(num)));
}

export function normalizePreorderMaxDaysAhead(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_PREORDER_MAX_DAYS_AHEAD;
  return Math.min(7, Math.max(0, Math.round(num)));
}

export function sanitizePickupInstructions(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

export function normalizePickupConfig(input?: {
  estimatedPickupMins?: number | null;
  allowScheduledPreorders?: boolean | null;
  preorderSlotIntervalMins?: number | null;
  preorderMaxDaysAhead?: number | null;
  pickupInstructions?: string | null;
}): NormalizedPickupConfig {
  return {
    estimatedPickupMins: normalizeEstimatedPickupMins(input?.estimatedPickupMins),
    allowScheduledPreorders: input?.allowScheduledPreorders !== false,
    preorderSlotIntervalMins: normalizeSlotInterval(input?.preorderSlotIntervalMins),
    preorderMaxDaysAhead: normalizePreorderMaxDaysAhead(input?.preorderMaxDaysAhead),
    pickupInstructions: sanitizePickupInstructions(input?.pickupInstructions),
  };
}

export function generatePickupSlots(
  params: GeneratePickupSlotsParams = {}
): PickupDayGroup[] {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const nowIst = toIstParts(now);

  const openMin = parseTimeToMinutes(params.openingTime, 11 * 60);
  const closeMin = parseTimeToMinutes(params.closingTime, 23 * 60);
  const estimatedPickupMins = normalizeEstimatedPickupMins(params.estimatedPickupMins);
  const interval = normalizeSlotInterval(params.slotIntervalMins);
  const maxDaysAhead = normalizePreorderMaxDaysAhead(params.maxDaysAhead);

  const minAllowedMs = nowMs + estimatedPickupMins * MS_PER_MINUTE;
  const groups: PickupDayGroup[] = [];

  for (let dayOffset = 0; dayOffset <= maxDaysAhead; dayOffset += 1) {
    const dayNoonUtc = istWallToUtcDate(
      nowIst.year,
      nowIst.month,
      nowIst.day + dayOffset,
      12,
      0
    );
    const dayParts = toIstParts(dayNoonUtc);
    const dayLabel = formatIstDayLabel(dayNoonUtc, dayOffset);
    const slots: PickupSlotOption[] = [];

    for (let m = 0; m < 1440; m += interval) {
      if (!isMinuteWithinKitchenHours(m, openMin, closeMin)) continue;
      const hour = Math.floor(m / 60);
      const minute = m % 60;
      const slotDate = istWallToUtcDate(
        dayParts.year,
        dayParts.month,
        dayParts.day,
        hour,
        minute
      );
      if (slotDate.getTime() < minAllowedMs) continue;

      slots.push({
        iso: slotDate.toISOString(),
        label: formatMinutes12h(m),
        time24: formatMinutes24h(m),
        dateKey: dayParts.dateKey,
        dayLabel,
      });
    }

    if (slots.length > 0) {
      groups.push({
        dateKey: dayParts.dateKey,
        dayLabel,
        dayOffset,
        slots,
      });
    }
  }

  return groups;
}

export function validateScheduledPickupSlot(
  params: ValidateScheduledPickupSlotParams
): SlotValidationResult {
  const raw = typeof params.scheduledForIso === 'string' ? params.scheduledForIso.trim() : '';
  if (!raw) {
    return {
      valid: false,
      code: 'INVALID_SCHEDULE_SLOT',
      error: 'Please select a scheduled pickup date and time slot.',
    };
  }

  const slotDate = new Date(raw);
  const slotMs = slotDate.getTime();
  if (Number.isNaN(slotMs)) {
    return {
      valid: false,
      code: 'INVALID_SCHEDULE_SLOT',
      error: 'Selected pickup time slot is invalid. Please choose another slot.',
    };
  }

  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const estimatedPickupMins = normalizeEstimatedPickupMins(params.estimatedPickupMins);
  const maxDaysAhead = normalizePreorderMaxDaysAhead(params.maxDaysAhead);
  const openMin = parseTimeToMinutes(params.openingTime, 11 * 60);
  const closeMin = parseTimeToMinutes(params.closingTime, 23 * 60);

  if (slotMs < nowMs) {
    return {
      valid: false,
      code: 'INVALID_SCHEDULE_SLOT',
      error: 'Scheduled pickup time cannot be in the past.',
    };
  }

  const minAllowedMs = nowMs + estimatedPickupMins * MS_PER_MINUTE;
  if (slotMs < minAllowedMs) {
    return {
      valid: false,
      code: 'INVALID_SCHEDULE_SLOT',
      error: `Please choose a pickup slot at least ${estimatedPickupMins} minutes from now.`,
    };
  }

  const nowIst = toIstParts(now);
  const slotIst = toIstParts(slotDate);
  const dayOffset = slotIst.dayEpoch - nowIst.dayEpoch;

  if (dayOffset < 0 || dayOffset > maxDaysAhead) {
    return {
      valid: false,
      code: 'INVALID_SCHEDULE_SLOT',
      error:
        maxDaysAhead === 0
          ? 'Scheduled pre-orders are only available for today.'
          : `Scheduled pre-orders can be placed up to ${maxDaysAhead} ${maxDaysAhead === 1 ? 'day' : 'days'} ahead.`,
    };
  }

  if (!isMinuteWithinKitchenHours(slotIst.minutesOfDay, openMin, closeMin)) {
    const openLabel = formatMinutes12h(openMin);
    const closeLabel = formatMinutes12h(closeMin);
    return {
      valid: false,
      code: 'INVALID_SCHEDULE_SLOT',
      error: `Selected slot is outside kitchen hours (${openLabel} – ${closeLabel}).`,
    };
  }

  return {
    valid: true,
    normalizedIso: slotDate.toISOString(),
  };
}

export function generatePickupCode(): string {
  let randomNum: number;
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    randomNum = 1000 + (buf[0] % 9000);
  } else {
    randomNum = 1000 + Math.floor(Math.random() * 9000);
  }
  return `PK-${randomNum}`;
}

export function isValidPickupCode(code: string | null | undefined): boolean {
  return typeof code === 'string' && /^PK-\d{4}$/.test(code.trim().toUpperCase());
}

export function formatScheduledSlotLabel(
  isoString: string | null | undefined,
  now: Date = new Date()
): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  const slotIst = toIstParts(date);
  const nowIst = toIstParts(now);
  const dayOffset = slotIst.dayEpoch - nowIst.dayEpoch;
  const dayLabel = formatIstDayLabel(date, dayOffset);
  const timeLabel = formatMinutes12h(slotIst.minutesOfDay);
  if (dayOffset === 0 || dayOffset === 1) {
    return `${dayLabel}, ${timeLabel}`;
  }
  return `${dayLabel} • ${timeLabel}`;
}
