import { beforeEach, describe, expect, test } from 'bun:test';
import { NextRequest } from 'next/server';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from '@/src/lib/featureGuard';
import {
  addDaysToDateIso,
  buildAvailabilityGrid,
  computeEstimatedWaitMinutes,
  DEFAULT_RESERVATION_SETTINGS,
  doTimeWindowsOverlap,
  findNonOverlappingTables,
  generateRawLookupToken,
  generateReservationSlots,
  getIstTodayIso,
  hashLookupToken,
  resetLocalReservationsState,
  verifyLookupToken,
} from '@/src/lib/reservationsEngine';
import {
  getStaffShiftCookieName,
  resetLocalStaffState,
  signStaffShiftToken,
} from '@/src/lib/staffRbac';
import { GET as availabilityGET } from '@/app/api/tenants/[restaurantId]/reservations/availability/route';
import { POST as publicCreatePOST } from '@/app/api/tenants/[restaurantId]/reservations/route';
import { POST as publicLookupPOST } from '@/app/api/tenants/[restaurantId]/reservations/lookup/route';
import { POST as publicCancelPOST } from '@/app/api/tenants/[restaurantId]/reservations/[reservationId]/cancel/route';
import { GET as floorMapGET } from '@/app/api/owner/tenants/[restaurantId]/floor-map/route';
import { PATCH as floorTablePATCH } from '@/app/api/owner/tenants/[restaurantId]/floor-map/[tableId]/route';
import {
  GET as ownerReservationsGET,
  POST as ownerReservationsPOST,
} from '@/app/api/owner/tenants/[restaurantId]/reservations/route';
import { PATCH as ownerReservationPATCH } from '@/app/api/owner/tenants/[restaurantId]/reservations/[reservationId]/route';
import {
  GET as ownerWaitlistGET,
  POST as ownerWaitlistPOST,
} from '@/app/api/owner/tenants/[restaurantId]/waitlist/route';
import { PATCH as ownerWaitlistPATCH } from '@/app/api/owner/tenants/[restaurantId]/waitlist/[waitlistId]/route';
import { PATCH as settingsPATCH } from '@/app/api/owner/tenants/[restaurantId]/reservation-settings/route';
import type { RestaurantTable, TableReservation, WalkinWaitlistEntry } from '@/src/types';

const TENANT_ID = 'rest_spice_route';
const OTHER_TENANT_ID = 'rest_brew_crumb';
const TEST_DATE_A = addDaysToDateIso(getIstTodayIso(), 3);
const TEST_DATE_B = addDaysToDateIso(getIstTodayIso(), 5);
const SR_OWNER_ID = '11111111-1111-4111-8111-111111110001';
const SR_CASHIER_ID = '11111111-1111-4111-8111-111111110003';
const SR_CHEF_ID = '11111111-1111-4111-8111-111111110004';
const SR_WAITER_ID = '11111111-1111-4111-8111-111111110005';

function makeShiftCookie(staffId: string, role: 'owner' | 'manager' | 'cashier' | 'chef' | 'waiter', displayName: string): string {
  const token = signStaffShiftToken({
    restaurantId: TENANT_ID,
    staffId,
    role,
    displayName,
  });
  return `${getStaffShiftCookieName(TENANT_ID)}=${token}`;
}

function makeReq(
  url: string,
  options?: { method?: string; body?: unknown; cookie?: string }
): NextRequest {
  const headers: Record<string, string> = {
    'x-forwarded-for': '127.0.0.1',
  };
  if (options?.body !== undefined) headers['content-type'] = 'application/json';
  if (options?.cookie) headers.cookie = options.cookie;
  return new NextRequest(url, {
    method: options?.method ?? 'GET',
    headers,
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

describe('Table Reservations, Waitlist & Live Floor Map', () => {
  beforeEach(() => {
    resetLocalTenantFeatures();
    resetLocalReservationsState();
    resetLocalStaffState();
  });

  test('generates daytime and overnight IST slots with 15-minute lead buffer', () => {
    // 2027-02-10 12:00 IST == 06:30 UTC
    const noonIst = new Date('2027-02-10T06:30:00.000Z');
    const daytime = generateReservationSlots(
      {
        ...DEFAULT_RESERVATION_SETTINGS,
        reservationOpenTime: '11:30',
        reservationCloseTime: '14:00',
        reservationSlotMinutes: 30,
      },
      '2027-02-10',
      noonIst
    );
    expect(daytime).toEqual(['12:30', '13:00', '13:30']);

    const overnight = generateReservationSlots(
      {
        ...DEFAULT_RESERVATION_SETTINGS,
        reservationOpenTime: '22:00',
        reservationCloseTime: '01:00',
        reservationSlotMinutes: 60,
      },
      '2027-02-11',
      noonIst
    );
    expect(overnight).toEqual(['22:00', '23:00', '00:00']);
  });

  test('handles half-open interval overlap and best-fit table assignment', () => {
    expect(doTimeWindowsOverlap('19:00', 60, '20:00', 60, '11:30')).toBe(false);
    expect(doTimeWindowsOverlap('19:00', 75, '20:00', 60, '11:30')).toBe(true);
    expect(doTimeWindowsOverlap('23:30', 60, '00:15', 45, '18:00')).toBe(true);

    const tables: RestaurantTable[] = [
      { id: 't_big', restaurantId: TENANT_ID, tableNumber: '1', qrToken: 'a', isActive: true, section: 'Main Hall', capacity: 6, floorStatus: 'available', createdAt: '' },
      { id: 't_fit', restaurantId: TENANT_ID, tableNumber: '2', qrToken: 'b', isActive: true, section: 'Window', capacity: 2, floorStatus: 'available', createdAt: '' },
      { id: 't_blk', restaurantId: TENANT_ID, tableNumber: '3', qrToken: 'c', isActive: true, section: 'Main Hall', capacity: 2, floorStatus: 'blocked', createdAt: '' },
    ];
    const open = findNonOverlappingTables({
      tables,
      existingReservations: [],
      dateIso: '2027-02-15',
      slotTime: '19:30',
      durationMinutes: 75,
      partySize: 2,
      openTime: '11:30',
    });
    expect(open.map((t) => t.id)).toEqual(['t_fit', 't_big']);

    const grid = buildAvailabilityGrid({
      tables,
      existingReservations: [] as TableReservation[],
      settings: {
        ...DEFAULT_RESERVATION_SETTINGS,
        reservationOpenTime: '19:00',
        reservationCloseTime: '20:00',
        reservationSlotMinutes: 30,
      },
      dateIso: '2027-02-15',
      partySize: 2,
    });
    expect(grid.length).toBe(2);
    expect(grid[0]?.availableTablesCount).toBe(2);
  });

  test('computes deterministic wait time estimate', () => {
    const tables: RestaurantTable[] = [
      { id: 't1', restaurantId: TENANT_ID, tableNumber: '1', qrToken: 'a', isActive: true, section: 'Main Hall', capacity: 4, floorStatus: 'occupied', createdAt: '' },
      { id: 't2', restaurantId: TENANT_ID, tableNumber: '2', qrToken: 'b', isActive: true, section: 'Main Hall', capacity: 4, floorStatus: 'occupied', createdAt: '' },
    ];
    const wait = computeEstimatedWaitMinutes({
      tables,
      waitlist: [{ id: 'w1', restaurantId: TENANT_ID, customerName: 'A', customerPhone: '9876543210', partySize: 4, seatingPreference: '', quotedWaitMinutes: 20, positionNumber: 1, status: 'waiting', assignedTableId: null, note: '', notifiedAt: null, seatedAt: null, createdAt: '', updatedAt: '' }] as WalkinWaitlistEntry[],
      partySize: 4,
      avgTurnMinutes: 75,
    });
    expect(wait).toBe(35);

    const openWait = computeEstimatedWaitMinutes({
      tables: [{ ...tables[0], floorStatus: 'available' }],
      waitlist: [],
      partySize: 2,
      avgTurnMinutes: 75,
    });
    expect(openWait).toBe(0);
  });

  test('verifies salted SHA-256 lookup tokens with constant-time compare', () => {
    const raw = generateRawLookupToken();
    const h1 = hashLookupToken(raw);
    const h2 = hashLookupToken(raw);
    expect(h1).not.toBe(h2);
    expect(verifyLookupToken(raw, h1)).toBe(true);
    expect(verifyLookupToken(`${raw}x`, h1)).toBe(false);
    expect(verifyLookupToken(raw, 'invalid')).toBe(false);
  });

  test('enforces table_reservations flag and channel_qr_dinein dependency with 403', async () => {
    updateLocalTenantFeatures(TENANT_ID, 'growth', { table_reservations: false });
    const res1 = await availabilityGET(
      makeReq(`http://localhost:3000/api/tenants/${TENANT_ID}/reservations/availability?date=${TEST_DATE_A}&partySize=2`),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(res1.status).toBe(403);

    const resFloor = await floorMapGET(
      makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/floor-map`, {
        cookie: makeShiftCookie(SR_OWNER_ID, 'owner', 'Owner'),
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(resFloor.status).toBe(403);

    // Re-enable flag but disable required parent channel_qr_dinein
    updateLocalTenantFeatures(TENANT_ID, 'growth', { table_reservations: true, channel_qr_dinein: false });
    const resDep = await availabilityGET(
      makeReq(`http://localhost:3000/api/tenants/${TENANT_ID}/reservations/availability?date=${TEST_DATE_A}&partySize=2`),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(resDep.status).toBe(403);

    // Other tenant stays unaffected
    const resOther = await availabilityGET(
      makeReq(`http://localhost:3000/api/tenants/${OTHER_TENANT_ID}/reservations/availability?date=${TEST_DATE_A}&partySize=2`),
      { params: Promise.resolve({ restaurantId: OTHER_TENANT_ID }) }
    );
    expect(resOther.status).toBe(200);
  });

  test('returns zero PII from availability and handles create, lookup (uniform 404), and self-cancel', async () => {
    const availRes = await availabilityGET(
      makeReq(`http://localhost:3000/api/tenants/${TENANT_ID}/reservations/availability?date=${TEST_DATE_A}&partySize=2`),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(availRes.status).toBe(200);
    const availJson = (await availRes.json()) as { slots: Array<{ time: string; available: boolean }> };
    const text = JSON.stringify(availJson);
    expect(text.includes('customerName')).toBe(false);
    expect(text.includes('customerPhone')).toBe(false);
    expect(text.includes('lookupTokenHash')).toBe(false);

    const openSlot = availJson.slots.find((s) => s.available)?.time ?? '19:30';
    const createRes = await publicCreatePOST(
      makeReq(`http://localhost:3000/api/tenants/${TENANT_ID}/reservations`, {
        method: 'POST',
        body: {
          customerName: 'Ananya Verma',
          customerPhone: '9876501234',
          partySize: 2,
          reservationDate: TEST_DATE_A,
          slotTime: openSlot,
          occasion: 'birthday',
        },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { reservation: { id: string; bookingCode: string; lookupTokenHash?: string }; lookupToken: string };
    expect(created.reservation.lookupTokenHash).toBeUndefined();
    expect(created.lookupToken.length).toBeGreaterThan(10);

    // Bad lookup yields uniform 404
    const badLookup = await publicLookupPOST(
      makeReq(`http://localhost:3000/api/tenants/${TENANT_ID}/reservations/lookup`, {
        method: 'POST',
        body: { bookingCode: created.reservation.bookingCode, customerPhone: '9999999999' },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(badLookup.status).toBe(404);
    const badJson = (await badLookup.json()) as { code: string };
    expect(badJson.code).toBe('RESERVATION_NOT_FOUND');

    // Valid lookup works
    const okLookup = await publicLookupPOST(
      makeReq(`http://localhost:3000/api/tenants/${TENANT_ID}/reservations/lookup`, {
        method: 'POST',
        body: { bookingCode: created.reservation.bookingCode, customerPhone: '9876501234' },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(okLookup.status).toBe(200);

    // Self-cancel with token works
    const cancelRes = await publicCancelPOST(
      makeReq(`http://localhost:3000/api/tenants/${TENANT_ID}/reservations/${created.reservation.id}/cancel`, {
        method: 'POST',
        body: { lookupToken: created.lookupToken },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID, reservationId: created.reservation.id }) }
    );
    expect(cancelRes.status).toBe(200);
    const cancelledJson = (await cancelRes.json()) as { reservation: { status: string } };
    expect(cancelledJson.reservation.status).toBe('cancelled');
  });

  test('prevents overlapping double-booking (409), allows back-to-back, and syncs floor status', async () => {
    const ownerCookie = makeShiftCookie(SR_OWNER_ID, 'owner', 'Owner');
    const create1 = await ownerReservationsPOST(
      makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/reservations`, {
        method: 'POST',
        cookie: ownerCookie,
        body: {
          customerName: 'Guest One',
          customerPhone: '9811112222',
          partySize: 2,
          reservationDate: TEST_DATE_B,
          slotTime: '19:00',
          durationMinutes: 60,
          tableId: 'tbl_sr_1',
          source: 'phone',
        },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(create1.status).toBe(201);
    const r1 = (await create1.json()) as { reservation: { id: string } };

    // Overlapping slot on same table fails with 409
    const conflict = await ownerReservationsPOST(
      makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/reservations`, {
        method: 'POST',
        cookie: ownerCookie,
        body: {
          customerName: 'Guest Overlap',
          customerPhone: '9811113333',
          partySize: 2,
          reservationDate: TEST_DATE_B,
          slotTime: '19:30',
          durationMinutes: 60,
          tableId: 'tbl_sr_1',
        },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(conflict.status).toBe(409);

    // Back-to-back slot at 20:00 succeeds
    const backToBack = await ownerReservationsPOST(
      makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/reservations`, {
        method: 'POST',
        cookie: ownerCookie,
        body: {
          customerName: 'Guest Next',
          customerPhone: '9811114444',
          partySize: 2,
          reservationDate: TEST_DATE_B,
          slotTime: '20:00',
          durationMinutes: 60,
          tableId: 'tbl_sr_1',
        },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(backToBack.status).toBe(201);

    // Seating syncs floor table to occupied; completing moves to cleaning
    const seatRes = await ownerReservationPATCH(
      makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/reservations/${r1.reservation.id}`, {
        method: 'PATCH',
        cookie: ownerCookie,
        body: { status: 'seated' },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID, reservationId: r1.reservation.id }) }
    );
    expect(seatRes.status).toBe(200);

    const floorAfterSeat = (await (
      await floorMapGET(
        makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/floor-map?date=${TEST_DATE_B}`, { cookie: ownerCookie }),
        { params: Promise.resolve({ restaurantId: TENANT_ID }) }
      )
    ).json()) as { tables: Array<{ id: string; floorStatus: string }> };
    expect(floorAfterSeat.tables.find((t) => t.id === 'tbl_sr_1')?.floorStatus).toBe('occupied');

    const completeRes = await ownerReservationPATCH(
      makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/reservations/${r1.reservation.id}`, {
        method: 'PATCH',
        cookie: ownerCookie,
        body: { status: 'completed' },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID, reservationId: r1.reservation.id }) }
    );
    expect(completeRes.status).toBe(200);

    const floorAfterComplete = (await (
      await floorMapGET(
        makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/floor-map?date=${TEST_DATE_B}`, { cookie: ownerCookie }),
        { params: Promise.resolve({ restaurantId: TENANT_ID }) }
      )
    ).json()) as { tables: Array<{ id: string; floorStatus: string }> };
    expect(floorAfterComplete.tables.find((t) => t.id === 'tbl_sr_1')?.floorStatus).toBe('cleaning');
  });

  test('enforces RBAC for chef, cashier, and waiter across floor, waitlist, bookings, and settings', async () => {
    const chefCookie = makeShiftCookie(SR_CHEF_ID, 'chef', 'Chef');
    const cashierCookie = makeShiftCookie(SR_CASHIER_ID, 'cashier', 'Cashier');
    const waiterCookie = makeShiftCookie(SR_WAITER_ID, 'waiter', 'Waiter');

    // Chef blocked from viewing
    expect(
      (await floorMapGET(makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/floor-map`, { cookie: chefCookie }), { params: Promise.resolve({ restaurantId: TENANT_ID }) })).status
    ).toBe(403);

    // Cashier can view, cannot mutate
    expect(
      (await ownerReservationsGET(makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/reservations`, { cookie: cashierCookie }), { params: Promise.resolve({ restaurantId: TENANT_ID }) })).status
    ).toBe(200);
    expect(
      (await floorTablePATCH(makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/floor-map/tbl_sr_1`, { method: 'PATCH', cookie: cashierCookie, body: { floorStatus: 'cleaning' } }), { params: Promise.resolve({ restaurantId: TENANT_ID, tableId: 'tbl_sr_1' }) })).status
    ).toBe(403);

    // Waiter can manage floor & waitlist, but cannot edit settings
    expect(
      (await floorTablePATCH(makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/floor-map/tbl_sr_1`, { method: 'PATCH', cookie: waiterCookie, body: { floorStatus: 'cleaning' } }), { params: Promise.resolve({ restaurantId: TENANT_ID, tableId: 'tbl_sr_1' }) })).status
    ).toBe(200);
    const wlCreate = await ownerWaitlistPOST(
      makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/waitlist`, {
        method: 'POST',
        cookie: waiterCookie,
        body: { customerName: 'Walkin Guest', customerPhone: '9822223333', partySize: 3 },
      }),
      { params: Promise.resolve({ restaurantId: TENANT_ID }) }
    );
    expect(wlCreate.status).toBe(201);
    const wlJson = (await wlCreate.json()) as { entry: { id: string } };
    expect(
      (await ownerWaitlistGET(makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/waitlist`, { cookie: waiterCookie }), { params: Promise.resolve({ restaurantId: TENANT_ID }) })).status
    ).toBe(200);
    expect(
      (await ownerWaitlistPATCH(makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/waitlist/${wlJson.entry.id}`, { method: 'PATCH', cookie: waiterCookie, body: { status: 'notified' } }), { params: Promise.resolve({ restaurantId: TENANT_ID, waitlistId: wlJson.entry.id }) })).status
    ).toBe(200);
    expect(
      (await settingsPATCH(makeReq(`http://localhost:3000/api/owner/tenants/${TENANT_ID}/reservation-settings`, { method: 'PATCH', cookie: waiterCookie, body: { reservationMaxPartySize: 20 } }), { params: Promise.resolve({ restaurantId: TENANT_ID }) })).status
    ).toBe(403);
  });
});
