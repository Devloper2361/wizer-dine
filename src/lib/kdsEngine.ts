import { sanitizeText } from '@/src/lib/security';
import type {
  KdsAllDayCountItem,
  KdsGroupedStationItems,
  KdsMetrics,
  KdsPriority,
  KdsSlaLevel,
  KdsStationStatus,
  KdsTicket,
  KdsTicketAction,
  MenuItem,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  Restaurant,
  TrackingEvent,
} from '@/src/types';

export const KDS_FLAG_KEY = 'pos_kds_display' as const;

export const DEFAULT_KDS_STATIONS: readonly string[] = [
  'Hot Kitchen',
  'Tandoor & Grill',
  'Beverages & Bar',
  'Packing',
] as const;

export const DEFAULT_KDS_WARN_MINUTES = 10;
export const DEFAULT_KDS_OVERDUE_MINUTES = 20;
export const DEFAULT_PREP_STATION = 'Hot Kitchen';
export const DEFAULT_ESTIMATED_PREP_MINUTES = 12;

export const KDS_MAX_STATIONS = 8;
export const KDS_MAX_STATION_LENGTH = 28;
export const KDS_VALID_STATION_STATUSES: readonly KdsStationStatus[] = [
  'pending',
  'preparing',
  'ready',
] as const;

export function normalizeKdsStationStatus(value: unknown): KdsStationStatus {
  if (value === 'preparing' || value === 'ready' || value === 'pending') {
    return value;
  }
  return 'pending';
}

export function normalizeKdsPriority(value: unknown): KdsPriority {
  return value === 'rush' ? 'rush' : 'normal';
}

export function normalizeKdsStationStatusMap(
  raw: unknown
): Record<string, KdsStationStatus> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, KdsStationStatus> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = sanitizeText(key, KDS_MAX_STATION_LENGTH);
    if (!cleanKey) continue;
    result[cleanKey] = normalizeKdsStationStatus(val);
  }
  return result;
}

export function normalizeEstimatedPrepMinutes(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_ESTIMATED_PREP_MINUTES;
  return Math.min(120, Math.max(1, Math.round(num)));
}

export function normalizePrepStation(
  value: unknown,
  fallback: string = DEFAULT_PREP_STATION
): string {
  const clean = typeof value === 'string' ? sanitizeText(value, KDS_MAX_STATION_LENGTH) : '';
  return clean || fallback;
}

export function sanitizeKdsStations(
  rawStations: unknown
):
  | { ok: true; stations: string[] }
  | { ok: false; error: string; code: 'INVALID_KDS_STATIONS' } {
  if (!Array.isArray(rawStations)) {
    return {
      ok: false,
      error: 'Stations must be a list of 1 to 8 station names.',
      code: 'INVALID_KDS_STATIONS',
    };
  }

  const seen = new Set<string>();
  const stations: string[] = [];

  for (const entry of rawStations) {
    if (typeof entry !== 'string') continue;
    const cleaned = entry.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    if (cleaned.length > KDS_MAX_STATION_LENGTH) {
      return {
        ok: false,
        error: `Station name "${cleaned.slice(0, 20)}..." exceeds ${KDS_MAX_STATION_LENGTH} characters.`,
        code: 'INVALID_KDS_STATIONS',
      };
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    stations.push(cleaned);
    if (stations.length > KDS_MAX_STATIONS) {
      return {
        ok: false,
        error: `Maximum ${KDS_MAX_STATIONS} kitchen stations are allowed.`,
        code: 'INVALID_KDS_STATIONS',
      };
    }
  }

  if (stations.length === 0) {
    return {
      ok: false,
      error: 'At least 1 kitchen station is required.',
      code: 'INVALID_KDS_STATIONS',
    };
  }

  return { ok: true, stations };
}

export function getRestaurantKdsStations(
  restaurant?: Pick<Restaurant, 'kdsStations'> | null
): string[] {
  const checked = sanitizeKdsStations(restaurant?.kdsStations);
  if (checked.ok) return checked.stations;
  return [...DEFAULT_KDS_STATIONS];
}

export function getRestaurantKdsThresholds(
  restaurant?: Pick<Restaurant, 'kdsWarnMinutes' | 'kdsOverdueMinutes'> | null
): { warnMinutes: number; overdueMinutes: number } {
  const rawWarn = Number(restaurant?.kdsWarnMinutes ?? DEFAULT_KDS_WARN_MINUTES);
  const rawOverdue = Number(
    restaurant?.kdsOverdueMinutes ?? DEFAULT_KDS_OVERDUE_MINUTES
  );
  const warnMinutes = Number.isFinite(rawWarn)
    ? Math.min(60, Math.max(1, Math.round(rawWarn)))
    : DEFAULT_KDS_WARN_MINUTES;
  const overdueCandidate = Number.isFinite(rawOverdue)
    ? Math.min(120, Math.max(2, Math.round(rawOverdue)))
    : DEFAULT_KDS_OVERDUE_MINUTES;
  const overdueMinutes =
    overdueCandidate > warnMinutes
      ? overdueCandidate
      : Math.min(120, warnMinutes + 10);
  return { warnMinutes, overdueMinutes };
}

export function validateKdsThresholds(
  warnMinutes: unknown,
  overdueMinutes: unknown
):
  | { ok: true; warnMinutes: number; overdueMinutes: number }
  | { ok: false; error: string; code: 'INVALID_KDS_THRESHOLDS' } {
  const warn = Number(warnMinutes);
  const overdue = Number(overdueMinutes);
  if (
    !Number.isFinite(warn) ||
    !Number.isFinite(overdue) ||
    !Number.isInteger(warn) ||
    !Number.isInteger(overdue)
  ) {
    return {
      ok: false,
      error: 'Warning and overdue thresholds must be whole minutes.',
      code: 'INVALID_KDS_THRESHOLDS',
    };
  }
  if (warn < 1 || warn > 60) {
    return {
      ok: false,
      error: 'Warning threshold must be between 1 and 60 minutes.',
      code: 'INVALID_KDS_THRESHOLDS',
    };
  }
  if (overdue < 2 || overdue > 120) {
    return {
      ok: false,
      error: 'Overdue threshold must be between 2 and 120 minutes.',
      code: 'INVALID_KDS_THRESHOLDS',
    };
  }
  if (warn >= overdue) {
    return {
      ok: false,
      error: 'Warning minutes must be strictly less than overdue minutes.',
      code: 'INVALID_KDS_THRESHOLDS',
    };
  }
  return { ok: true, warnMinutes: warn, overdueMinutes: overdue };
}

export function computeTicketAgeMinutes(
  createdAt: string,
  now: Date | number | string = Date.now()
): number {
  const createdMs = Date.parse(createdAt);
  const nowMs =
    typeof now === 'number'
      ? now
      : now instanceof Date
        ? now.getTime()
        : Date.parse(now);
  if (!Number.isFinite(createdMs) || !Number.isFinite(nowMs)) return 0;
  const elapsedMs = nowMs - createdMs;
  if (elapsedMs <= 0) return 0;
  return Math.floor(elapsedMs / 60_000);
}

export function formatElapsedTimer(
  createdAt: string,
  now: Date | number | string = Date.now()
): string {
  const createdMs = Date.parse(createdAt);
  const nowMs =
    typeof now === 'number'
      ? now
      : now instanceof Date
        ? now.getTime()
        : Date.parse(now);
  if (!Number.isFinite(createdMs) || !Number.isFinite(nowMs)) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function classifyTicketSla(params: {
  ageMinutes: number;
  warnMinutes: number;
  overdueMinutes: number;
  orderStatus: OrderStatus;
}): KdsSlaLevel {
  if (
    params.orderStatus === 'ready' ||
    params.orderStatus === 'out_for_delivery' ||
    params.orderStatus === 'delivered'
  ) {
    return 'ready';
  }
  const age = Math.max(0, Number(params.ageMinutes) || 0);
  if (age >= params.overdueMinutes) return 'overdue';
  if (age >= params.warnMinutes) return 'warning';
  return 'fresh';
}

export function groupOrderItemsByStation(
  orderItems: readonly OrderItem[],
  menuItemsById:
    | ReadonlyMap<string, Pick<MenuItem, 'prepStation'>>
    | Record<string, Pick<MenuItem, 'prepStation'>>,
  fallbackStation: string = DEFAULT_PREP_STATION
): Record<string, OrderItem[]> {
  const groups: Record<string, OrderItem[]> = {};
  const lookup = (id: string): Pick<MenuItem, 'prepStation'> | undefined => {
    if ('get' in menuItemsById && typeof menuItemsById.get === 'function') {
      return (menuItemsById as ReadonlyMap<string, Pick<MenuItem, 'prepStation'>>).get(id);
    }
    return (menuItemsById as Record<string, Pick<MenuItem, 'prepStation'>>)[id];
  };

  for (const item of orderItems) {
    const meta = item.menuItemId ? lookup(item.menuItemId) : undefined;
    const station = normalizePrepStation(meta?.prepStation, fallbackStation);
    if (!groups[station]) {
      groups[station] = [];
    }
    groups[station].push(item);
  }
  return groups;
}

export function deriveOrderStatusFromStations(
  stationStatusMap: Record<string, KdsStationStatus>
): 'pending' | 'preparing' | 'ready' {
  const values = Object.values(stationStatusMap);
  if (values.length === 0) return 'pending';
  if (values.every((s) => s === 'ready')) return 'ready';
  if (values.some((s) => s === 'preparing' || s === 'ready')) return 'preparing';
  return 'pending';
}

export function buildMenuItemsByIdMap(
  menuItems: readonly MenuItem[]
): Map<string, MenuItem> {
  const map = new Map<string, MenuItem>();
  for (const item of menuItems) {
    map.set(item.id, item);
  }
  return map;
}

export function buildInitialStationStatusMap(
  order: Pick<Order, 'items' | 'status' | 'kdsStationStatus'>,
  menuItemsById: ReadonlyMap<string, Pick<MenuItem, 'prepStation'>>,
  fallbackStation: string = DEFAULT_PREP_STATION
): Record<string, KdsStationStatus> {
  const grouped = groupOrderItemsByStation(order.items, menuItemsById, fallbackStation);
  const existing = normalizeKdsStationStatusMap(order.kdsStationStatus);
  const defaultStatus: KdsStationStatus =
    order.status === 'ready' ||
    order.status === 'out_for_delivery' ||
    order.status === 'delivered'
      ? 'ready'
      : order.status === 'preparing'
        ? 'preparing'
        : 'pending';

  const result: Record<string, KdsStationStatus> = {};
  for (const station of Object.keys(grouped)) {
    result[station] = existing[station] ?? defaultStatus;
  }
  return result;
}

export function computeAllDayProductionCounts(
  activeOrders: readonly Order[],
  stationFilter?: string,
  menuItemsById?: ReadonlyMap<string, Pick<MenuItem, 'prepStation'>>,
  fallbackStation: string = DEFAULT_PREP_STATION
): KdsAllDayCountItem[] {
  const normalizedFilter = stationFilter?.trim().toLowerCase() || '';
  const filterActive = normalizedFilter !== '' && normalizedFilter !== 'all';
  const buckets = new Map<string, KdsAllDayCountItem>();

  for (const order of activeOrders) {
    if (order.kdsBumpedAt) continue;
    if (order.status !== 'pending' && order.status !== 'accepted' && order.status !== 'preparing') {
      continue;
    }

    for (const item of order.items) {
      const station = normalizePrepStation(
        menuItemsById?.get(item.menuItemId)?.prepStation,
        fallbackStation
      );
      if (filterActive && station.toLowerCase() !== normalizedFilter) {
        continue;
      }
      const variantName = item.selectedVariant?.name?.trim() ?? '';
      const key = `${station.toLowerCase()}::${item.name.trim().toLowerCase()}::${variantName.toLowerCase()}`;
      const existing = buckets.get(key);
      const qty = Math.max(1, Math.floor(Number(item.qty) || 1));
      if (existing) {
        existing.qty += qty;
      } else {
        buckets.set(key, {
          key,
          name: item.name.trim(),
          variantName,
          station,
          qty,
          isVeg: item.isVeg !== false,
        });
      }
    }
  }

  return Array.from(buckets.values()).sort((a, b) => {
    if (b.qty !== a.qty) return b.qty - a.qty;
    return a.name.localeCompare(b.name);
  });
}

export function computeKdsMetrics(
  orders: readonly Order[],
  now: Date | number | string,
  thresholds: { warnMinutes: number; overdueMinutes: number }
): KdsMetrics {
  let activeTickets = 0;
  let pendingCount = 0;
  let preparingCount = 0;
  let overdueCount = 0;
  let readyCount = 0;
  let rushCount = 0;
  let prepDurationSum = 0;
  let prepDurationCount = 0;

  for (const order of orders) {
    if (order.kitchenStartedAt && order.kitchenReadyAt) {
      const startMs = Date.parse(order.kitchenStartedAt);
      const readyMs = Date.parse(order.kitchenReadyAt);
      if (Number.isFinite(startMs) && Number.isFinite(readyMs) && readyMs >= startMs) {
        prepDurationSum += (readyMs - startMs) / 60_000;
        prepDurationCount += 1;
      }
    }

    if (
      order.status === 'cancelled' ||
      order.status === 'delivered' ||
      order.status === 'out_for_delivery' ||
      order.kdsBumpedAt
    ) {
      continue;
    }

    activeTickets += 1;
    if (order.kdsPriority === 'rush') rushCount += 1;

    if (order.status === 'pending' || order.status === 'accepted') {
      pendingCount += 1;
    } else if (order.status === 'preparing') {
      preparingCount += 1;
    } else if (order.status === 'ready') {
      readyCount += 1;
    }

    const ageMinutes = computeTicketAgeMinutes(order.createdAt, now);
    const sla = classifyTicketSla({
      ageMinutes,
      warnMinutes: thresholds.warnMinutes,
      overdueMinutes: thresholds.overdueMinutes,
      orderStatus: order.status,
    });
    if (sla === 'overdue') overdueCount += 1;
  }

  return {
    activeTickets,
    pendingCount,
    preparingCount,
    overdueCount,
    readyCount,
    rushCount,
    avgPrepMinutes:
      prepDurationCount > 0
        ? Math.round((prepDurationSum / prepDurationCount) * 10) / 10
        : 0,
  };
}

export function validateKdsTransition(params: {
  currentStatus: OrderStatus;
  action: KdsTicketAction;
  kdsBumpedAt?: string | null;
}):
  | { ok: true }
  | { ok: false; error: string; code: 'INVALID_KDS_TRANSITION' } {
  const { currentStatus, action, kdsBumpedAt } = params;
  const isTerminal = currentStatus === 'delivered' || currentStatus === 'cancelled';

  if (action === 'recall') {
    if (!kdsBumpedAt) {
      return {
        ok: false,
        error: 'Only bumped tickets can be recalled back to the active board.',
        code: 'INVALID_KDS_TRANSITION',
      };
    }
    if (isTerminal) {
      return {
        ok: false,
        error: `Cannot recall a ${currentStatus} order.`,
        code: 'INVALID_KDS_TRANSITION',
      };
    }
    return { ok: true };
  }

  if (isTerminal) {
    return {
      ok: false,
      error: `Cannot perform "${action}" on a ${currentStatus} order.`,
      code: 'INVALID_KDS_TRANSITION',
    };
  }

  return { ok: true };
}

export function buildKdsTickets(params: {
  orders: readonly Order[];
  menuItems: readonly MenuItem[];
  restaurant?: Pick<Restaurant, 'kdsStations' | 'kdsWarnMinutes' | 'kdsOverdueMinutes'> | null;
  stationFilter?: string;
  orderTypeFilter?: OrderType | 'all';
  includeReady?: boolean;
  now?: Date | number | string;
}): {
  tickets: KdsTicket[];
  recentlyBumped: Order[];
  allDayCounts: KdsAllDayCountItem[];
  metrics: KdsMetrics;
  stations: string[];
  warnMinutes: number;
  overdueMinutes: number;
} {
  const now = params.now ?? Date.now();
  const stations = getRestaurantKdsStations(params.restaurant);
  const thresholds = getRestaurantKdsThresholds(params.restaurant);
  const fallbackStation = stations[0] ?? DEFAULT_PREP_STATION;
  const menuItemsById = buildMenuItemsByIdMap(params.menuItems);
  const includeReady = params.includeReady !== false;
  const stationFilter = params.stationFilter?.trim() || '';
  const stationFilterLower =
    stationFilter.toLowerCase() === 'all' ? '' : stationFilter.toLowerCase();
  const orderTypeFilter =
    params.orderTypeFilter && params.orderTypeFilter !== 'all'
      ? params.orderTypeFilter
      : '';

  const metrics = computeKdsMetrics(params.orders, now, thresholds);

  const recentlyBumped = params.orders
    .filter(
      (o) =>
        Boolean(o.kdsBumpedAt) &&
        o.status !== 'delivered' &&
        o.status !== 'cancelled'
    )
    .sort((a, b) => Date.parse(b.kdsBumpedAt || '') - Date.parse(a.kdsBumpedAt || ''))
    .slice(0, 12);

  const activeEligible = params.orders.filter((o) => {
    if (o.kdsBumpedAt) return false;
    if (o.status === 'delivered' || o.status === 'cancelled' || o.status === 'out_for_delivery') {
      return false;
    }
    if (!includeReady && o.status === 'ready') return false;
    if (orderTypeFilter && o.orderType !== orderTypeFilter) return false;
    return true;
  });

  const allDayCounts = computeAllDayProductionCounts(
    activeEligible,
    stationFilterLower || undefined,
    menuItemsById,
    fallbackStation
  );

  const tickets: KdsTicket[] = [];
  for (const order of activeEligible) {
    const grouped = groupOrderItemsByStation(order.items, menuItemsById, fallbackStation);
    const stationStatusMap = buildInitialStationStatusMap(order, menuItemsById, fallbackStation);
    const groupedList: KdsGroupedStationItems[] = Object.entries(grouped).map(
      ([station, items]) => ({
        station,
        status: stationStatusMap[station] ?? 'pending',
        items,
      })
    );

    if (stationFilterLower) {
      const hasStation = groupedList.some(
        (g) => g.station.toLowerCase() === stationFilterLower
      );
      if (!hasStation) continue;
    }

    const ageMinutes = computeTicketAgeMinutes(order.createdAt, now);
    const slaLevel = classifyTicketSla({
      ageMinutes,
      warnMinutes: thresholds.warnMinutes,
      overdueMinutes: thresholds.overdueMinutes,
      orderStatus: order.status,
    });

    const estimatedPrepMinutes = order.items.reduce((max, item) => {
      const est = normalizeEstimatedPrepMinutes(
        menuItemsById.get(item.menuItemId)?.estimatedPrepMinutes
      );
      return Math.max(max, est);
    }, 0);

    tickets.push({
      order: {
        ...order,
        kdsStationStatus: stationStatusMap,
        kdsPriority: normalizeKdsPriority(order.kdsPriority),
      },
      ageMinutes,
      slaLevel,
      stations: groupedList,
      estimatedPrepMinutes: estimatedPrepMinutes || DEFAULT_ESTIMATED_PREP_MINUTES,
    });
  }

  tickets.sort((a, b) => {
    const rushA = a.order.kdsPriority === 'rush' ? 0 : 1;
    const rushB = b.order.kdsPriority === 'rush' ? 0 : 1;
    if (rushA !== rushB) return rushA - rushB;
    return Date.parse(a.order.createdAt) - Date.parse(b.order.createdAt);
  });

  return {
    tickets,
    recentlyBumped,
    allDayCounts,
    metrics,
    stations,
    warnMinutes: thresholds.warnMinutes,
    overdueMinutes: thresholds.overdueMinutes,
  };
}

export interface KdsActionPayload {
  action: KdsTicketAction;
  station?: string;
  stationStatus?: KdsStationStatus;
  priority?: KdsPriority;
}

export function applyKdsActionToOrder(params: {
  order: Order;
  payload: KdsActionPayload;
  menuItemsById: ReadonlyMap<string, Pick<MenuItem, 'prepStation'>>;
  fallbackStation?: string;
  nowIso?: string;
  trackingEnabled?: boolean;
}):
  | { ok: true; updatedOrder: Order }
  | { ok: false; status: number; code: string; error: string } {
  const { order, payload, menuItemsById } = params;
  const fallbackStation = params.fallbackStation ?? DEFAULT_PREP_STATION;
  const nowIso = params.nowIso ?? new Date().toISOString();

  const transitionCheck = validateKdsTransition({
    currentStatus: order.status,
    action: payload.action,
    kdsBumpedAt: order.kdsBumpedAt,
  });
  if (!transitionCheck.ok) {
    return {
      ok: false,
      status: 409,
      code: transitionCheck.code,
      error: transitionCheck.error,
    };
  }

  const stationMap = buildInitialStationStatusMap(order, menuItemsById, fallbackStation);
  const trackingEvents: TrackingEvent[] = Array.isArray(order.trackingEvents)
    ? [...order.trackingEvents]
    : [];

  const appendEvent = (status: string, label: string) => {
    if (!params.trackingEnabled) return;
    trackingEvents.push({ status, label, timestamp: nowIso });
  };

  let nextStatus: OrderStatus = order.status;
  let nextPriority: KdsPriority = normalizeKdsPriority(order.kdsPriority);
  let nextStartedAt: string | null = order.kitchenStartedAt ?? null;
  let nextReadyAt: string | null = order.kitchenReadyAt ?? null;
  let nextBumpedAt: string | null = order.kdsBumpedAt ?? null;

  if (payload.action === 'start') {
    for (const st of Object.keys(stationMap)) {
      if (stationMap[st] === 'pending') stationMap[st] = 'preparing';
    }
    nextStatus = 'preparing';
    if (!nextStartedAt) nextStartedAt = nowIso;
    nextBumpedAt = null;
    appendEvent('preparing', 'Kitchen started preparing your order');
  } else if (payload.action === 'ready') {
    for (const st of Object.keys(stationMap)) {
      stationMap[st] = 'ready';
    }
    nextStatus = 'ready';
    if (!nextStartedAt) nextStartedAt = nowIso;
    if (!nextReadyAt) nextReadyAt = nowIso;
    appendEvent('ready', 'Order is freshly packed and ready');
  } else if (payload.action === 'station_update') {
    const cleanStation = normalizePrepStation(payload.station, '');
    if (!cleanStation) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_STATION',
        error: 'A valid kitchen station name is required.',
      };
    }
    const matchedKey = Object.keys(stationMap).find(
      (k) => k.toLowerCase() === cleanStation.toLowerCase()
    );
    const targetKey = matchedKey ?? cleanStation;
    const prevState: KdsStationStatus = stationMap[targetKey] ?? 'pending';
    const nextState: KdsStationStatus =
      payload.stationStatus && KDS_VALID_STATION_STATUSES.includes(payload.stationStatus)
        ? payload.stationStatus
        : prevState === 'pending'
          ? 'preparing'
          : 'ready';

    stationMap[targetKey] = nextState;
    const derived = deriveOrderStatusFromStations(stationMap);
    nextStatus = derived;

    if ((derived === 'preparing' || derived === 'ready') && !nextStartedAt) {
      nextStartedAt = nowIso;
    }
    if (derived === 'ready' && !nextReadyAt) {
      nextReadyAt = nowIso;
      appendEvent('ready', 'All kitchen stations completed your order');
    } else if (derived === 'preparing' && order.status === 'pending') {
      appendEvent('preparing', `${targetKey} started preparing your order`);
    }
  } else if (payload.action === 'bump') {
    nextBumpedAt = nowIso;
    if (!nextStartedAt) nextStartedAt = nowIso;
    if (order.status !== 'ready' && order.status !== 'out_for_delivery') {
      nextStatus = 'ready';
      for (const st of Object.keys(stationMap)) {
        stationMap[st] = 'ready';
      }
      if (!nextReadyAt) nextReadyAt = nowIso;
      appendEvent('ready', 'Order bumped from kitchen display and ready');
    }
  } else if (payload.action === 'recall') {
    nextBumpedAt = null;
    if (order.status === 'ready') {
      nextStatus = 'preparing';
    }
  } else if (payload.action === 'set_priority') {
    nextPriority = normalizeKdsPriority(payload.priority);
  }

  return {
    ok: true,
    updatedOrder: {
      ...order,
      status: nextStatus,
      kdsStationStatus: stationMap,
      kdsPriority: nextPriority,
      kitchenStartedAt: nextStartedAt,
      kitchenReadyAt: nextReadyAt,
      kdsBumpedAt: nextBumpedAt,
      trackingEvents,
    },
  };
}

export interface LocalKdsSettingsEntry {
  kdsStations: string[];
  kdsWarnMinutes: number;
  kdsOverdueMinutes: number;
}

const LOCAL_KDS_SETTINGS_KEY = '__thalideskLocalKdsSettings';
const LOCAL_KDS_ORDERS_KEY = '__thalideskLocalKdsOrders';

function getLocalKdsSettingsStore(): Map<string, LocalKdsSettingsEntry> {
  const host = globalThis as unknown as Record<
    string,
    Map<string, LocalKdsSettingsEntry> | undefined
  >;
  if (!host[LOCAL_KDS_SETTINGS_KEY]) {
    host[LOCAL_KDS_SETTINGS_KEY] = new Map<string, LocalKdsSettingsEntry>();
  }
  return host[LOCAL_KDS_SETTINGS_KEY]!;
}

function getLocalKdsOrdersStore(): Map<string, Order> {
  const host = globalThis as unknown as Record<string, Map<string, Order> | undefined>;
  if (!host[LOCAL_KDS_ORDERS_KEY]) {
    host[LOCAL_KDS_ORDERS_KEY] = new Map<string, Order>();
  }
  return host[LOCAL_KDS_ORDERS_KEY]!;
}

export function getLocalKdsSettingsOverride(
  restaurantId: string
): LocalKdsSettingsEntry | undefined {
  return getLocalKdsSettingsStore().get(restaurantId);
}

export function setLocalKdsSettingsOverride(
  restaurantId: string,
  entry: LocalKdsSettingsEntry
): void {
  getLocalKdsSettingsStore().set(restaurantId, {
    kdsStations: [...entry.kdsStations],
    kdsWarnMinutes: entry.kdsWarnMinutes,
    kdsOverdueMinutes: entry.kdsOverdueMinutes,
  });
}

export function getLocalKdsOrderOverride(
  restaurantId: string,
  orderId: string
): Order | undefined {
  return getLocalKdsOrdersStore().get(`${restaurantId}::${orderId}`);
}

export function setLocalKdsOrderOverride(order: Order): void {
  getLocalKdsOrdersStore().set(`${order.restaurantId}::${order.id}`, order);
}

export function mergeLocalKdsOrderOverrides(
  restaurantId: string,
  orders: readonly Order[]
): Order[] {
  const store = getLocalKdsOrdersStore();
  return orders.map((order) => {
    if (order.restaurantId !== restaurantId) return order;
    return store.get(`${restaurantId}::${order.id}`) ?? order;
  });
}

export function resetLocalKdsState(restaurantId?: string): void {
  const settingsStore = getLocalKdsSettingsStore();
  const ordersStore = getLocalKdsOrdersStore();
  if (!restaurantId) {
    settingsStore.clear();
    ordersStore.clear();
    return;
  }
  settingsStore.delete(restaurantId);
  const prefix = `${restaurantId}::`;
  for (const key of Array.from(ordersStore.keys())) {
    if (key.startsWith(prefix)) {
      ordersStore.delete(key);
    }
  }
}
