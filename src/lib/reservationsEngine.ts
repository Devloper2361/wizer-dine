import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  computeEstimatedWaitMinutes,
  findNonOverlappingTables,
  generateBookingCode,
  getReservationSettings,
  getTableCapacity,
  normalizeTableFloorStatus,
  normalizeTableShape,
  RESERVATIONS_FLAG_KEY,
  sanitizeReservationForClient,
  type ValidatedReservationInput,
  type ValidatedWaitlistInput,
} from '@/src/lib/reservationsShared';
import {
  assertStaffShiftPermission,
  resolveCloudOrLocalStaffActor,
} from '@/src/lib/staffRbac';
import type {
  PublicTableReservation,
  ReservationSettings,
  ReservationStatus,
  Restaurant,
  RestaurantTable,
  StaffPermission,
  TableFloorStatus,
  TableReservation,
  TableShape,
  WaitlistStatus,
  WalkinWaitlistEntry,
} from '@/src/types';

export * from '@/src/lib/reservationsShared';

const LOCAL_TABLES_KEY = '__thalideskLocalFloorTables';
const LOCAL_RESERVATIONS_KEY = '__thalideskLocalTableReservations';
const LOCAL_WAITLIST_KEY = '__thalideskLocalWalkinWaitlist';
const LOCAL_RES_RESTAURANTS_KEY = '__thalideskLocalReservationRestaurants';
const RATE_LIMIT_KEY = '__thalideskReservationRateLimits';

export function generateRawLookupToken(): string {
  return randomBytes(18).toString('base64url');
}

export function hashLookupToken(rawToken: string, saltHex?: string): string {
  const token = String(rawToken || '').trim();
  const salt =
    saltHex && /^[a-f0-9]{16,64}$/i.test(saltHex)
      ? saltHex.toLowerCase()
      : randomBytes(16).toString('hex');
  const digest = createHash('sha256').update(`${salt}:${token}`).digest('hex');
  return `sha256:${salt}:${digest}`;
}

export function verifyLookupToken(rawToken: string, storedHash: string): boolean {
  if (!rawToken || typeof rawToken !== 'string' || !storedHash || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'sha256') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[a-f0-9]+$/i.test(expectedHex)) return false;
  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = Buffer.from(
      createHash('sha256').update(`${salt}:${rawToken.trim()}`).digest('hex'),
      'hex'
    );
    if (actualBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function checkReservationRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const g = globalThis as unknown as Record<string, Map<string, number[]> | undefined>;
  if (!g[RATE_LIMIT_KEY]) g[RATE_LIMIT_KEY] = new Map<string, number[]>();
  const map = g[RATE_LIMIT_KEY]!;
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (map.get(bucketKey) ?? []).filter((ts) => ts > cutoff);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] ?? now;
    map.set(bucketKey, timestamps);
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)) };
  }
  timestamps.push(now);
  map.set(bucketKey, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

export function getClientRateKey(req: Request, scope: string, restaurantId: string): string {
  const xff = req.headers.get('x-forwarded-for') || '';
  const ip = xff.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
  return `${scope}:${restaurantId}:${ip}`;
}

function getTablesMap(): Map<string, RestaurantTable[]> {
  const g = globalThis as unknown as Record<string, Map<string, RestaurantTable[]> | undefined>;
  if (!g[LOCAL_TABLES_KEY]) {
    const map = new Map<string, RestaurantTable[]>();
    const seed = createSeedData();
    for (const tbl of seed.tables ?? []) {
      const list = map.get(tbl.restaurantId) ?? [];
      list.push({ ...tbl });
      map.set(tbl.restaurantId, list);
    }
    g[LOCAL_TABLES_KEY] = map;
  }
  return g[LOCAL_TABLES_KEY]!;
}

function getReservationsMap(): Map<string, TableReservation[]> {
  const g = globalThis as unknown as Record<string, Map<string, TableReservation[]> | undefined>;
  if (!g[LOCAL_RESERVATIONS_KEY]) {
    const map = new Map<string, TableReservation[]>();
    const seed = createSeedData();
    for (const r of seed.tableReservations ?? []) {
      const list = map.get(r.restaurantId) ?? [];
      list.push({ ...r });
      map.set(r.restaurantId, list);
    }
    g[LOCAL_RESERVATIONS_KEY] = map;
  }
  return g[LOCAL_RESERVATIONS_KEY]!;
}

function getWaitlistMap(): Map<string, WalkinWaitlistEntry[]> {
  const g = globalThis as unknown as Record<string, Map<string, WalkinWaitlistEntry[]> | undefined>;
  if (!g[LOCAL_WAITLIST_KEY]) {
    const map = new Map<string, WalkinWaitlistEntry[]>();
    const seed = createSeedData();
    for (const w of seed.walkinWaitlist ?? []) {
      const list = map.get(w.restaurantId) ?? [];
      list.push({ ...w });
      map.set(w.restaurantId, list);
    }
    g[LOCAL_WAITLIST_KEY] = map;
  }
  return g[LOCAL_WAITLIST_KEY]!;
}

function getRestaurantsMap(): Map<string, Restaurant> {
  const g = globalThis as unknown as Record<string, Map<string, Restaurant> | undefined>;
  if (!g[LOCAL_RES_RESTAURANTS_KEY]) {
    const map = new Map<string, Restaurant>();
    const seed = createSeedData();
    for (const r of seed.restaurants) map.set(r.id, { ...r });
    g[LOCAL_RES_RESTAURANTS_KEY] = map;
  }
  return g[LOCAL_RES_RESTAURANTS_KEY]!;
}

export function resetLocalReservationsState(restaurantId?: string): void {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!restaurantId) {
    delete g[LOCAL_TABLES_KEY];
    delete g[LOCAL_RESERVATIONS_KEY];
    delete g[LOCAL_WAITLIST_KEY];
    delete g[LOCAL_RES_RESTAURANTS_KEY];
    delete g[RATE_LIMIT_KEY];
    return;
  }
  const seed = createSeedData();
  getTablesMap().set(restaurantId, (seed.tables ?? []).filter((t) => t.restaurantId === restaurantId).map((t) => ({ ...t })));
  getReservationsMap().set(restaurantId, (seed.tableReservations ?? []).filter((r) => r.restaurantId === restaurantId).map((r) => ({ ...r })));
  getWaitlistMap().set(restaurantId, (seed.walkinWaitlist ?? []).filter((w) => w.restaurantId === restaurantId).map((w) => ({ ...w })));
  const seededRest = seed.restaurants.find((r) => r.id === restaurantId);
  if (seededRest) getRestaurantsMap().set(restaurantId, { ...seededRest });
}

export function getLocalReservationRestaurant(restaurantId: string): Restaurant | null {
  const r = getRestaurantsMap().get(restaurantId);
  return r ? { ...r } : null;
}

export function updateLocalReservationSettings(
  restaurantId: string,
  patch: Partial<ReservationSettings>
): ReservationSettings | null {
  const map = getRestaurantsMap();
  const existing = map.get(restaurantId);
  if (!existing) return null;
  const updated: Restaurant = { ...existing, ...patch };
  map.set(restaurantId, updated);
  return getReservationSettings(updated);
}

export function getLocalFloorTables(restaurantId: string): RestaurantTable[] {
  const list = getTablesMap().get(restaurantId) ?? [];
  return [...list]
    .sort((a, b) => {
      const sy = (a.floorY ?? 0) - (b.floorY ?? 0);
      if (sy !== 0) return sy;
      const sx = (a.floorX ?? 0) - (b.floorX ?? 0);
      if (sx !== 0) return sx;
      return String(a.tableNumber).localeCompare(String(b.tableNumber), undefined, { numeric: true });
    })
    .map((t) => ({ ...t }));
}

export function updateLocalFloorTable(
  restaurantId: string,
  tableId: string,
  patch: {
    floorStatus?: TableFloorStatus;
    currentPartyName?: string;
    section?: string;
    capacity?: number;
    shape?: TableShape;
    floorX?: number;
    floorY?: number;
    isActive?: boolean;
  }
): RestaurantTable | null {
  const map = getTablesMap();
  const list = map.get(restaurantId) ?? [];
  const idx = list.findIndex((t) => t.id === tableId && t.restaurantId === restaurantId);
  if (idx === -1) return null;
  const current = list[idx];
  const nextStatus = patch.floorStatus
    ? normalizeTableFloorStatus(patch.floorStatus)
    : normalizeTableFloorStatus(current.floorStatus);
  const shouldClearParty = nextStatus === 'available' || nextStatus === 'cleaning' || nextStatus === 'blocked';
  const nextPartyName = shouldClearParty
    ? ''
    : patch.currentPartyName !== undefined
      ? patch.currentPartyName.trim().slice(0, 80)
      : (current.currentPartyName ?? '');
  let nextSeatedAt: string | null = current.seatedAt ?? null;
  if (shouldClearParty || nextStatus === 'reserved') nextSeatedAt = null;
  else if (nextStatus === 'occupied' && current.floorStatus !== 'occupied') nextSeatedAt = new Date().toISOString();

  const updated: RestaurantTable = {
    ...current,
    floorStatus: nextStatus,
    currentPartyName: nextPartyName,
    seatedAt: nextSeatedAt,
    section: patch.section !== undefined ? patch.section.trim().slice(0, 40) || 'Main Hall' : current.section,
    capacity: patch.capacity !== undefined ? Math.min(24, Math.max(1, Math.round(patch.capacity))) : getTableCapacity(current),
    shape: patch.shape !== undefined ? normalizeTableShape(patch.shape) : normalizeTableShape(current.shape),
    floorX: patch.floorX !== undefined ? Math.min(20, Math.max(0, Math.round(patch.floorX))) : (current.floorX ?? 0),
    floorY: patch.floorY !== undefined ? Math.min(20, Math.max(0, Math.round(patch.floorY))) : (current.floorY ?? 0),
    isActive: patch.isActive !== undefined ? Boolean(patch.isActive) : current.isActive,
  };
  list[idx] = updated;
  map.set(restaurantId, list);
  return { ...updated };
}

export function getLocalReservations(
  restaurantId: string,
  filters?: { date?: string; status?: string; search?: string }
): TableReservation[] {
  const list = getReservationsMap().get(restaurantId) ?? [];
  const q = (filters?.search || '').trim().toLowerCase();
  return [...list]
    .filter((r) => {
      if (filters?.date && filters.date !== 'all' && r.reservationDate !== filters.date) return false;
      if (filters?.status && filters.status !== 'all' && r.status !== filters.status) return false;
      if (q && !`${r.bookingCode} ${r.customerName} ${r.customerPhone} ${r.seatingPreference}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => (a.reservationDate !== b.reservationDate ? a.reservationDate.localeCompare(b.reservationDate) : a.slotTime.localeCompare(b.slotTime)))
    .map((r) => ({ ...r }));
}

export function findLocalReservationById(restaurantId: string, reservationId: string): TableReservation | null {
  const found = (getReservationsMap().get(restaurantId) ?? []).find(
    (r) => r.id === reservationId && r.restaurantId === restaurantId
  );
  return found ? { ...found } : null;
}

export function createLocalReservation(args: {
  restaurantId: string;
  input: ValidatedReservationInput;
  settings: ReservationSettings;
  actorName?: string;
  isStaff?: boolean;
}):
  | { ok: true; reservation: TableReservation; publicReservation: PublicTableReservation; lookupToken: string }
  | { ok: false; error: string; code: string; status: number } {
  const tables = getLocalFloorTables(args.restaurantId);
  const existing = getLocalReservations(args.restaurantId);
  const openTables = findNonOverlappingTables({
    tables,
    existingReservations: existing,
    dateIso: args.input.reservationDate,
    slotTime: args.input.slotTime,
    durationMinutes: args.input.durationMinutes,
    partySize: args.input.partySize,
    seatingPreference: args.input.seatingPreference,
    openTime: args.settings.reservationOpenTime,
  });

  let assignedTable: RestaurantTable | null = null;
  if (args.input.preferredTableId) {
    const requested = tables.find((t) => t.id === args.input.preferredTableId);
    if (!requested) {
      return { ok: false, error: 'Selected table does not belong to this outlet.', code: 'TABLE_NOT_FOUND', status: 404 };
    }
    if (!openTables.some((t) => t.id === requested.id)) {
      return {
        ok: false,
        error: 'Selected table already has a conflicting booking in that time window or is too small/blocked.',
        code: 'TABLE_TIME_CONFLICT',
        status: 409,
      };
    }
    assignedTable = requested;
  } else {
    assignedTable = openTables[0] ?? null;
  }

  if (!assignedTable) {
    return {
      ok: false,
      error: 'No tables are available for that party size and time slot. Please try another slot.',
      code: 'TABLE_TIME_CONFLICT',
      status: 409,
    };
  }

  const rawToken = generateRawLookupToken();
  const lookupTokenHash = hashLookupToken(rawToken);
  const now = new Date().toISOString();
  const existingCodes = new Set(existing.map((r) => r.bookingCode.toUpperCase()));
  let bookingCode = generateBookingCode();
  for (let i = 0; i < 8 && existingCodes.has(bookingCode); i++) bookingCode = generateBookingCode();

  const status: ReservationStatus = args.isStaff
    ? 'confirmed'
    : args.settings.reservationAutoConfirm
      ? 'confirmed'
      : 'pending';

  const reservation: TableReservation = {
    id: `res_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId: args.restaurantId,
    tableId: assignedTable.id,
    bookingCode,
    customerName: args.input.customerName,
    customerPhone: args.input.customerPhone,
    partySize: args.input.partySize,
    reservationDate: args.input.reservationDate,
    slotTime: args.input.slotTime,
    durationMinutes: args.input.durationMinutes,
    seatingPreference: args.input.seatingPreference,
    occasion: args.input.occasion,
    specialRequest: args.input.specialRequest,
    status,
    source: args.input.source,
    lookupTokenHash,
    assignedBy: args.actorName || (args.isStaff ? 'Host' : 'Auto-Assign'),
    seatedAt: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const map = getReservationsMap();
  const list = map.get(args.restaurantId) ?? [];
  list.push(reservation);
  map.set(args.restaurantId, list);

  return {
    ok: true,
    reservation: { ...reservation },
    publicReservation: sanitizeReservationForClient(reservation, new Map(tables.map((t) => [t.id, t]))),
    lookupToken: rawToken,
  };
}

export function updateLocalReservation(args: {
  restaurantId: string;
  reservationId: string;
  patch: {
    status?: ReservationStatus;
    tableId?: string | null;
    slotTime?: string;
    reservationDate?: string;
    specialRequest?: string;
  };
  settings: ReservationSettings;
  actorName?: string;
}):
  | { ok: true; reservation: TableReservation; publicReservation: PublicTableReservation }
  | { ok: false; error: string; code: string; status: number } {
  const map = getReservationsMap();
  const list = map.get(args.restaurantId) ?? [];
  const idx = list.findIndex((r) => r.id === args.reservationId && r.restaurantId === args.restaurantId);
  if (idx === -1) return { ok: false, error: 'Reservation not found.', code: 'RESERVATION_NOT_FOUND', status: 404 };

  const current = list[idx];
  const tables = getLocalFloorTables(args.restaurantId);
  const nextDate = args.patch.reservationDate ?? current.reservationDate;
  const nextSlot = args.patch.slotTime ?? current.slotTime;
  const nextTableId = args.patch.tableId !== undefined ? args.patch.tableId : current.tableId;
  const nextStatus = args.patch.status ?? current.status;

  if (
    nextTableId &&
    (nextStatus === 'pending' || nextStatus === 'confirmed' || nextStatus === 'seated') &&
    (args.patch.tableId !== undefined || args.patch.slotTime !== undefined || args.patch.reservationDate !== undefined)
  ) {
    const targetTable = tables.find((t) => t.id === nextTableId);
    if (!targetTable) return { ok: false, error: 'Table not found.', code: 'TABLE_NOT_FOUND', status: 404 };
    const openTables = findNonOverlappingTables({
      tables: [targetTable],
      existingReservations: list,
      dateIso: nextDate,
      slotTime: nextSlot,
      durationMinutes: current.durationMinutes,
      partySize: current.partySize,
      excludeReservationId: current.id,
      openTime: args.settings.reservationOpenTime,
    });
    if (openTables.length === 0) {
      return {
        ok: false,
        error: 'Target table conflicts with another booking or lacks capacity.',
        code: 'TABLE_TIME_CONFLICT',
        status: 409,
      };
    }
  }

  const now = new Date().toISOString();
  const updated: TableReservation = {
    ...current,
    tableId: nextTableId,
    reservationDate: nextDate,
    slotTime: nextSlot,
    status: nextStatus,
    specialRequest: args.patch.specialRequest !== undefined ? args.patch.specialRequest.trim().slice(0, 240) : current.specialRequest,
    assignedBy: args.actorName || current.assignedBy,
    seatedAt: nextStatus === 'seated' ? (current.seatedAt || now) : current.seatedAt,
    cancelledAt: nextStatus === 'cancelled' ? now : current.cancelledAt,
    updatedAt: now,
  };
  list[idx] = updated;
  map.set(args.restaurantId, list);

  if (updated.tableId) {
    if (nextStatus === 'seated') {
      updateLocalFloorTable(args.restaurantId, updated.tableId, {
        floorStatus: 'occupied',
        currentPartyName: updated.customerName,
      });
    } else if (nextStatus === 'completed' && current.status === 'seated') {
      updateLocalFloorTable(args.restaurantId, updated.tableId, { floorStatus: 'cleaning' });
    } else if ((nextStatus === 'cancelled' || nextStatus === 'no_show') && current.status === 'seated') {
      updateLocalFloorTable(args.restaurantId, updated.tableId, { floorStatus: 'available' });
    } else if (nextStatus === 'cancelled' || nextStatus === 'no_show') {
      const tbl = tables.find((t) => t.id === updated.tableId);
      if (tbl && tbl.floorStatus === 'reserved' && (tbl.currentPartyName || '').toLowerCase() === updated.customerName.toLowerCase()) {
        updateLocalFloorTable(args.restaurantId, updated.tableId, { floorStatus: 'available' });
      }
    }
  }

  const latestTables = getLocalFloorTables(args.restaurantId);
  return {
    ok: true,
    reservation: { ...updated },
    publicReservation: sanitizeReservationForClient(updated, new Map(latestTables.map((t) => [t.id, t]))),
  };
}

export function getLocalWaitlist(restaurantId: string, includeClosed = false): WalkinWaitlistEntry[] {
  return [...(getWaitlistMap().get(restaurantId) ?? [])]
    .filter((w) => (includeClosed ? true : w.status === 'waiting' || w.status === 'notified'))
    .sort((a, b) => {
      if (a.status === 'notified' && b.status !== 'notified') return -1;
      if (b.status === 'notified' && a.status !== 'notified') return 1;
      return a.positionNumber - b.positionNumber;
    })
    .map((w) => ({ ...w }));
}

export function createLocalWaitlistEntry(
  restaurantId: string,
  input: ValidatedWaitlistInput,
  settings: ReservationSettings
): WalkinWaitlistEntry {
  const map = getWaitlistMap();
  const list = map.get(restaurantId) ?? [];
  const active = list.filter((w) => w.status === 'waiting' || w.status === 'notified');
  const nextPos = active.reduce((m, w) => Math.max(m, w.positionNumber), 0) + 1;
  const quotedWaitMinutes =
    input.quotedWaitMinutes !== undefined
      ? input.quotedWaitMinutes
      : computeEstimatedWaitMinutes({
          tables: getLocalFloorTables(restaurantId),
          waitlist: active,
          partySize: input.partySize,
          avgTurnMinutes: settings.reservationAvgTurnMinutes,
          seatingPreference: input.seatingPreference,
        });
  const now = new Date().toISOString();
  const entry: WalkinWaitlistEntry = {
    id: `wl_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    partySize: input.partySize,
    seatingPreference: input.seatingPreference,
    quotedWaitMinutes,
    positionNumber: nextPos,
    status: 'waiting',
    assignedTableId: null,
    note: input.note,
    notifiedAt: null,
    seatedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  list.push(entry);
  map.set(restaurantId, list);
  return { ...entry };
}

export function updateLocalWaitlistEntry(
  restaurantId: string,
  waitlistId: string,
  patch: { status?: WaitlistStatus; assignedTableId?: string | null; note?: string; quotedWaitMinutes?: number }
): { ok: true; entry: WalkinWaitlistEntry } | { ok: false; error: string; code: string; status: number } {
  const map = getWaitlistMap();
  const list = map.get(restaurantId) ?? [];
  const idx = list.findIndex((w) => w.id === waitlistId && w.restaurantId === restaurantId);
  if (idx === -1) return { ok: false, error: 'Waitlist entry not found.', code: 'WAITLIST_NOT_FOUND', status: 404 };
  const current = list[idx];
  const nextStatus = patch.status ?? current.status;
  const nextTableId = patch.assignedTableId !== undefined ? patch.assignedTableId : current.assignedTableId;
  if (nextStatus === 'seated' && nextTableId) {
    if (!getLocalFloorTables(restaurantId).some((t) => t.id === nextTableId)) {
      return { ok: false, error: 'Assigned table not found.', code: 'TABLE_NOT_FOUND', status: 404 };
    }
    updateLocalFloorTable(restaurantId, nextTableId, {
      floorStatus: 'occupied',
      currentPartyName: current.customerName,
    });
  }
  const now = new Date().toISOString();
  const updated: WalkinWaitlistEntry = {
    ...current,
    status: nextStatus,
    assignedTableId: nextTableId,
    note: patch.note !== undefined ? patch.note.trim().slice(0, 200) : current.note,
    quotedWaitMinutes: patch.quotedWaitMinutes !== undefined ? Math.min(240, Math.max(0, Math.round(patch.quotedWaitMinutes))) : current.quotedWaitMinutes,
    notifiedAt: nextStatus === 'notified' ? (current.notifiedAt || now) : current.notifiedAt,
    seatedAt: nextStatus === 'seated' ? now : current.seatedAt,
    updatedAt: now,
  };
  list[idx] = updated;
  map.set(restaurantId, list);
  return { ok: true, entry: { ...updated } };
}

export function getLocalActiveOrderSummaryByTable(
  restaurantId: string
): Map<string, { orderId: string; total: number; status: string; itemsCount: number }> {
  const seed = createSeedData();
  const tblByNumber = new Map(getLocalFloorTables(restaurantId).map((t) => [String(t.tableNumber).trim(), t.id]));
  const result = new Map<string, { orderId: string; total: number; status: string; itemsCount: number }>();
  for (const order of seed.orders) {
    if (order.restaurantId !== restaurantId || order.orderType !== 'dine_in') continue;
    if (order.status === 'delivered' || order.status === 'cancelled') continue;
    const tid = tblByNumber.get(String(order.tableNumber || '').trim());
    if (!tid) continue;
    result.set(tid, {
      orderId: order.id,
      total: Number(order.grandTotal ?? 0),
      status: order.status,
      itemsCount: order.items.reduce((s, i) => s + i.qty, 0),
    });
  }
  return result;
}

export async function authorizeReservationsRequest(
  req: Request,
  restaurantId: string,
  requiredPermission: StaffPermission
): Promise<{ ok: true; mode: 'local' | 'supabase'; actorName: string; actorRole: string } | { ok: false; response: NextResponse }> {
  if (!isValidTenantId(restaurantId)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid restaurant ID.', code: 'INVALID_TENANT_ID' }, { status: 400 }),
    };
  }
  const flagCheck = await assertTenantFeatureEnabled(restaurantId, RESERVATIONS_FLAG_KEY);
  if (!flagCheck.allowed) return { ok: false, response: flagCheck.response };

  const actor = await resolveCloudOrLocalStaffActor(req, restaurantId);
  if (!actor.ok) return { ok: false, response: actor.response };

  const shiftCheck = await assertStaffShiftPermission(req, restaurantId, requiredPermission, {
    resource: requiredPermission === 'settings:edit' ? 'reservation_settings' : 'reservations',
  });
  if (!shiftCheck.allowed) return { ok: false, response: shiftCheck.response };

  return { ok: true, mode: actor.mode, actorName: actor.actorName, actorRole: actor.actorRole };
}

export function createReservationsAuthedSupabase(req: Request): SupabaseClient | null {
  const cfg = readServerSupabaseConfig();
  if (!cfg) return null;
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(bearer ? { global: { headers: { Authorization: `Bearer ${bearer}` } } } : {}),
  });
}
