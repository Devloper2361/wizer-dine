import { afterEach, describe, expect, test } from 'bun:test';
import { NextRequest } from 'next/server';
import { createSeedData } from '@/src/data/seed';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from '@/src/lib/featureGuard';
import {
  applyKdsActionToOrder,
  buildKdsTickets,
  buildMenuItemsByIdMap,
  classifyTicketSla,
  computeAllDayProductionCounts,
  computeTicketAgeMinutes,
  deriveOrderStatusFromStations,
  formatElapsedTimer,
  resetLocalKdsState,
  sanitizeKdsStations,
  validateKdsThresholds,
} from '@/src/lib/kdsEngine';
import { GET as getKdsTickets } from '@/app/api/owner/tenants/[restaurantId]/kds/tickets/route';
import { PATCH as patchKdsTicket } from '@/app/api/owner/tenants/[restaurantId]/kds/tickets/[orderId]/route';
import { PATCH as patchKdsSettings } from '@/app/api/owner/tenants/[restaurantId]/kds-settings/route';

afterEach(() => {
  resetLocalTenantFeatures();
  resetLocalKdsState();
});

describe('KDS pure engine helpers', () => {
  test('sanitizeKdsStations trims, deduplicates case-insensitively, and enforces limits', () => {
    const ok = sanitizeKdsStations(['  Hot Kitchen ', 'hot kitchen', 'Tandoor', '  ', 'Packing']);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.stations).toEqual(['Hot Kitchen', 'Tandoor', 'Packing']);
    expect(sanitizeKdsStations(['   ', '']).ok).toBe(false);
    expect(sanitizeKdsStations(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9']).ok).toBe(false);
    expect(sanitizeKdsStations(['A'.repeat(29)]).ok).toBe(false);
  });

  test('validateKdsThresholds enforces integer bounds and strict warn < overdue', () => {
    expect(validateKdsThresholds(10, 20).ok).toBe(true);
    expect(validateKdsThresholds(20, 20).ok).toBe(false);
    expect(validateKdsThresholds(25, 20).ok).toBe(false);
    expect(validateKdsThresholds(0, 10).ok).toBe(false);
    expect(validateKdsThresholds(10, 121).ok).toBe(false);
    expect(validateKdsThresholds(10.5, 20).ok).toBe(false);
  });

  test('computeTicketAgeMinutes clamps clock skew at 0 and formatElapsedTimer handles hours', () => {
    const now = Date.parse('2027-01-01T12:00:00Z');
    expect(computeTicketAgeMinutes('2027-01-01T12:05:00Z', now)).toBe(0);
    expect(computeTicketAgeMinutes('2027-01-01T11:47:00Z', now)).toBe(13);
    expect(formatElapsedTimer('2027-01-01T11:55:30Z', now)).toBe('04:30');
    expect(formatElapsedTimer('2027-01-01T10:55:05Z', now)).toBe('1:04:55');
  });

  test('classifyTicketSla classifies fresh, warning, overdue, and ready accurately', () => {
    expect(classifyTicketSla({ ageMinutes: 5, warnMinutes: 10, overdueMinutes: 20, orderStatus: 'pending' })).toBe('fresh');
    expect(classifyTicketSla({ ageMinutes: 10, warnMinutes: 10, overdueMinutes: 20, orderStatus: 'preparing' })).toBe('warning');
    expect(classifyTicketSla({ ageMinutes: 21, warnMinutes: 10, overdueMinutes: 20, orderStatus: 'preparing' })).toBe('overdue');
    expect(classifyTicketSla({ ageMinutes: 45, warnMinutes: 10, overdueMinutes: 20, orderStatus: 'ready' })).toBe('ready');
  });

  test('deriveOrderStatusFromStations rolls up station states correctly', () => {
    expect(deriveOrderStatusFromStations({ 'Hot Kitchen': 'pending', Tandoor: 'pending' })).toBe('pending');
    expect(deriveOrderStatusFromStations({ 'Hot Kitchen': 'preparing', Tandoor: 'pending' })).toBe('preparing');
    expect(deriveOrderStatusFromStations({ 'Hot Kitchen': 'ready', Tandoor: 'pending' })).toBe('preparing');
    expect(deriveOrderStatusFromStations({ 'Hot Kitchen': 'ready', Tandoor: 'ready' })).toBe('ready');
  });

  test('computeAllDayProductionCounts aggregates active items and excludes bumped orders', () => {
    const seed = createSeedData();
    const restId = 'rest_spice_route';
    const menuById = buildMenuItemsByIdMap(seed.menuItems.filter((m) => m.restaurantId === restId));
    const activeSample = seed.orders.filter(
      (o) => o.restaurantId === restId && (o.id === 'ORD-1101' || o.id === 'ORD-1102')
    );
    const bumpedCopy = activeSample.map((o, idx) =>
      idx === 0 ? { ...o, kdsBumpedAt: new Date().toISOString() } : o
    );
    const all = computeAllDayProductionCounts(activeSample, undefined, menuById);
    const afterBump = computeAllDayProductionCounts(bumpedCopy, undefined, menuById);
    const sumQty = (rows: typeof all) => rows.reduce((acc, r) => acc + r.qty, 0);
    expect(sumQty(all)).toBeGreaterThan(sumQty(afterBump));
    expect(all.every((r, idx, arr) => idx === 0 || arr[idx - 1].qty >= r.qty)).toBe(true);
  });

  test('applyKdsActionToOrder handles lifecycle and respects trackingEnabled=false', () => {
    const seed = createSeedData();
    const order = seed.orders.find((o) => o.id === 'ORD-1101')!;
    const menuById = buildMenuItemsByIdMap(
      seed.menuItems.filter((m) => m.restaurantId === order.restaurantId)
    );
    const initialEventsLen = order.trackingEvents?.length ?? 0;

    const started = applyKdsActionToOrder({
      order,
      payload: { action: 'start' },
      menuItemsById: menuById,
      nowIso: '2027-01-01T12:00:00Z',
      trackingEnabled: false,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.updatedOrder.status).toBe('preparing');
    expect(started.updatedOrder.trackingEvents?.length ?? 0).toBe(initialEventsLen);

    const bumped = applyKdsActionToOrder({
      order: started.updatedOrder,
      payload: { action: 'bump' },
      menuItemsById: menuById,
      nowIso: '2027-01-01T12:12:00Z',
      trackingEnabled: true,
    });
    expect(bumped.ok).toBe(true);
    if (!bumped.ok) return;
    expect(bumped.updatedOrder.status).toBe('ready');

    const recalled = applyKdsActionToOrder({
      order: bumped.updatedOrder,
      payload: { action: 'recall' },
      menuItemsById: menuById,
      nowIso: '2027-01-01T12:13:00Z',
    });
    expect(recalled.ok).toBe(true);
    if (!recalled.ok) return;
    expect(recalled.updatedOrder.kdsBumpedAt).toBeNull();
    expect(recalled.updatedOrder.status).toBe('preparing');

    const badRecall = applyKdsActionToOrder({
      order: recalled.updatedOrder,
      payload: { action: 'recall' },
      menuItemsById: menuById,
    });
    expect(badRecall.ok).toBe(false);
    if (!badRecall.ok) {
      expect(badRecall.status).toBe(409);
      expect(badRecall.code).toBe('INVALID_KDS_TRANSITION');
    }
  });

  test('buildKdsTickets sorts rush tickets ahead of normal tickets', () => {
    const seed = createSeedData();
    const rest = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
    const snapshot = buildKdsTickets({
      orders: seed.orders.filter((o) => o.restaurantId === rest.id),
      menuItems: seed.menuItems.filter((m) => m.restaurantId === rest.id),
      restaurant: rest,
    });
    expect(snapshot.tickets.length).toBeGreaterThanOrEqual(3);
    expect(snapshot.tickets[0].order.kdsPriority).toBe('rush');
  });
});

describe('KDS API routes (Local Prototype Mode)', () => {
  test('enforces pos_kds_display OFF -> 403 FEATURE_DISABLED and parent pos_cloud_billing OFF -> 403 FEATURE_DEPENDENCY_DISABLED', async () => {
    updateLocalTenantFeatures('rest_spice_route', 'growth', { pos_kds_display: false });

    const getRes = await getKdsTickets(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds/tickets'),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route' }) }
    );
    expect(getRes.status).toBe(403);
    expect((await getRes.json()).code).toBe('FEATURE_DISABLED');

    const patchRes = await patchKdsTicket(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds/tickets/ORD-1101', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' }),
      }),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route', orderId: 'ORD-1101' }) }
    );
    expect(patchRes.status).toBe(403);
    expect((await patchRes.json()).code).toBe('FEATURE_DISABLED');

    const settingsRes = await patchKdsSettings(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ warnMinutes: 8, overdueMinutes: 16 }),
      }),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route' }) }
    );
    expect(settingsRes.status).toBe(403);
    expect((await settingsRes.json()).code).toBe('FEATURE_DISABLED');

    updateLocalTenantFeatures('rest_spice_route', 'growth', {
      pos_cloud_billing: false,
      pos_kds_display: true,
    });
    const blockedRes = await getKdsTickets(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds/tickets'),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route' }) }
    );
    expect(blockedRes.status).toBe(403);
    expect((await blockedRes.json()).code).toBe('FEATURE_DEPENDENCY_DISABLED');
  });

  test('enforces cross-tenant scope violation and invalid threshold validation', async () => {
    const crossRes = await patchKdsTicket(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds/tickets/ORD-2101', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' }),
      }),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route', orderId: 'ORD-2101' }) }
    );
    expect(crossRes.status).toBe(403);
    expect((await crossRes.json()).code).toBe('TENANT_SCOPE_VIOLATION');

    const badThresholdRes = await patchKdsSettings(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ warnMinutes: 25, overdueMinutes: 20 }),
      }),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route' }) }
    );
    expect(badThresholdRes.status).toBe(400);
    expect((await badThresholdRes.json()).code).toBe('INVALID_KDS_THRESHOLDS');
  });

  test('preserves saved KDS settings and ticket timestamps across OFF -> ON soft-disable round-trip', async () => {
    const saveRes = await patchKdsSettings(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stations: ['Curry Line', 'Clay Oven', 'Expo'],
          warnMinutes: 8,
          overdueMinutes: 18,
        }),
      }),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route' }) }
    );
    expect(saveRes.status).toBe(200);

    const startRes = await patchKdsTicket(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds/tickets/ORD-1101', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' }),
      }),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route', orderId: 'ORD-1101' }) }
    );
    expect(startRes.status).toBe(200);
    const startedOrder = (await startRes.json()).order;
    expect(startedOrder.kitchenStartedAt).toBeTruthy();

    updateLocalTenantFeatures('rest_spice_route', 'growth', { pos_kds_display: false });
    const offRes = await getKdsTickets(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds/tickets'),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route' }) }
    );
    expect(offRes.status).toBe(403);

    updateLocalTenantFeatures('rest_spice_route', 'growth', { pos_kds_display: true });
    const onRes = await getKdsTickets(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds/tickets'),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route' }) }
    );
    expect(onRes.status).toBe(200);
    const body = await onRes.json();
    expect(body.stations).toEqual(['Curry Line', 'Clay Oven', 'Expo']);
    expect(body.warnMinutes).toBe(8);
    expect(body.overdueMinutes).toBe(18);
    const ticket = body.tickets.find((t: { order: { id: string } }) => t.order.id === 'ORD-1101');
    expect(ticket?.order.kitchenStartedAt).toBe(startedOrder.kitchenStartedAt);
  });

  test('rejects invalid KDS transitions on delivered orders', async () => {
    const res = await patchKdsTicket(
      new NextRequest('http://localhost:3000/api/owner/tenants/rest_spice_route/kds/tickets/ORD-1104', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' }),
      }),
      { params: Promise.resolve({ restaurantId: 'rest_spice_route', orderId: 'ORD-1104' }) }
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('INVALID_KDS_TRANSITION');
  });
});
