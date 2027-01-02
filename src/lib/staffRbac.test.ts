import { afterEach, describe, expect, it } from 'bun:test';
import { NextRequest } from 'next/server';
import {
  DEMO_STAFF_PIN_HASHES,
  getLocalStaffMembers,
  hashStaffPin,
  isValidStaffPin,
  PIN_MAX_FAILED_ATTEMPTS,
  resetLocalStaffState,
  resolveEffectivePermissions,
  signStaffShiftToken,
  STAFF_RBAC_FLAG_KEY,
  verifyStaffPin,
  verifyStaffShiftToken,
} from '@/src/lib/staffRbac';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from '@/src/lib/featureGuard';
import { GET as getStaffRoute, POST as createStaffRoute } from '@/app/api/owner/tenants/[restaurantId]/staff/route';
import {
  DELETE as deleteStaffRoute,
  PATCH as patchStaffRoute,
} from '@/app/api/owner/tenants/[restaurantId]/staff/[staffId]/route';
import { POST as pinLoginRoute } from '@/app/api/owner/tenants/[restaurantId]/staff/pin-login/route';
import { POST as pinLogoutRoute } from '@/app/api/owner/tenants/[restaurantId]/staff/pin-logout/route';
import { GET as getStaffActivityRoute } from '@/app/api/owner/tenants/[restaurantId]/staff/activity/route';
import { GET as getKdsTicketsRoute } from '@/app/api/owner/tenants/[restaurantId]/kds/tickets/route';
import { PATCH as patchKdsSettingsRoute } from '@/app/api/owner/tenants/[restaurantId]/kds-settings/route';
import { GET as getCouponsRoute } from '@/app/api/owner/tenants/[restaurantId]/coupons/route';
import { GET as getCrmCustomersRoute } from '@/app/api/owner/tenants/[restaurantId]/crm/customers/route';

const SR_ID = 'rest_spice_route';
const BC_ID = 'rest_brew_crumb';

function makeReq(url: string, init?: RequestInit): NextRequest {
  const headers = new Headers(init?.headers);
  if (!headers.has('host')) {
    headers.set('host', 'localhost:3000');
  }
  return new NextRequest(url, {
    ...init,
    headers,
    signal: init?.signal ?? undefined,
  });
}

function extractCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0]?.trim() ?? '';
}

afterEach(() => {
  resetLocalStaffState();
  resetLocalTenantFeatures();
});

describe('Staff RBAC core & API enforcement', () => {
  it('validates 4-6 digit numeric PINs strictly', () => {
    expect(isValidStaffPin('1234')).toBe(true);
    expect(isValidStaffPin('123456')).toBe(true);
    expect(isValidStaffPin('123')).toBe(false);
    expect(isValidStaffPin('1234567')).toBe(false);
    expect(isValidStaffPin('12ab')).toBe(false);
    expect(isValidStaffPin('')).toBe(false);
  });

  it('hashes PINs with random salted scrypt and verifies demo hashes in constant time', () => {
    const h1 = hashStaffPin('4829');
    const h2 = hashStaffPin('4829');
    expect(h1.startsWith('scrypt:')).toBe(true);
    expect(h2.startsWith('scrypt:')).toBe(true);
    expect(h1).not.toBe(h2);
    expect(verifyStaffPin('4829', h1)).toBe(true);
    expect(verifyStaffPin('9999', h1)).toBe(false);
    expect(verifyStaffPin('1111', DEMO_STAFF_PIN_HASHES.owner)).toBe(true);
    expect(verifyStaffPin('2222', DEMO_STAFF_PIN_HASHES.manager)).toBe(true);
    expect(verifyStaffPin('3333', DEMO_STAFF_PIN_HASHES.cashier)).toBe(true);
    expect(verifyStaffPin('4444', DEMO_STAFF_PIN_HASHES.chef)).toBe(true);
    expect(verifyStaffPin('5555', DEMO_STAFF_PIN_HASHES.waiter)).toBe(true);
  });

  it('blocks privilege escalation overrides for frontline roles', () => {
    const chefPerms = resolveEffectivePermissions('chef', {
      'staff:manage': true,
      'settings:edit': true,
      'pos:use': true,
    });
    expect(chefPerms.includes('kds:use')).toBe(true);
    expect(chefPerms.includes('pos:use')).toBe(true);
    expect(chefPerms.includes('staff:manage')).toBe(false);
    expect(chefPerms.includes('settings:edit')).toBe(false);
  });

  it('signs HMAC shift tokens and rejects tampered or expired tokens', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const valid = signStaffShiftToken({
      staffId: '11111111-1111-4111-8111-111111110004',
      restaurantId: SR_ID,
      role: 'chef',
      displayName: 'Chef Vikram',
      exp: nowSec + 300,
    });
    expect(verifyStaffShiftToken(valid, nowSec)?.role).toBe('chef');

    const [encoded, sig] = valid.split('.');
    const tampered = `${encoded}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`;
    expect(verifyStaffShiftToken(tampered, nowSec)).toBeNull();

    const expired = signStaffShiftToken({
      staffId: '11111111-1111-4111-8111-111111110004',
      restaurantId: SR_ID,
      role: 'chef',
      displayName: 'Chef Vikram',
      exp: nowSec - 10,
    });
    expect(verifyStaffShiftToken(expired, nowSec)).toBeNull();
  });

  it('returns 403 FEATURE_DISABLED on staff routes when core_role_access is OFF while KDS keeps working', async () => {
    updateLocalTenantFeatures(SR_ID, 'pro', { [STAFF_RBAC_FLAG_KEY]: false });

    const staffRes = await getStaffRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff`),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(staffRes.status).toBe(403);
    const staffJson = await staffRes.json();
    expect(staffJson.code).toBe('FEATURE_DISABLED');

    const kdsRes = await getKdsTicketsRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/kds/tickets`),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(kdsRes.status).toBe(200);
  });

  it('never leaks pinHash and enforces 5-attempt PIN lockout with 429 and Retry-After', async () => {
    const listRes = await getStaffRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff`),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(listRes.status).toBe(200);
    const listText = await listRes.text();
    expect(listText.includes('pinHash')).toBe(false);
    expect(listText.includes('scrypt:')).toBe(false);

    const parsed = JSON.parse(listText);
    const chef = parsed.staff.find((m: { role: string }) => m.role === 'chef');
    expect(chef).toBeDefined();

    for (let i = 1; i < PIN_MAX_FAILED_ATTEMPTS; i++) {
      const badRes = await pinLoginRoute(
        makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff/pin-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ staffId: chef.id, pin: '9999' }),
        }),
        { params: Promise.resolve({ restaurantId: SR_ID }) }
      );
      expect(badRes.status).toBe(401);
    }

    const lockRes = await pinLoginRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff/pin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId: chef.id, pin: '9999' }),
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(lockRes.status).toBe(429);
    expect(Number(lockRes.headers.get('Retry-After'))).toBeGreaterThan(0);
    const lockJson = await lockRes.json();
    expect(lockJson.code).toBe('PIN_LOCKED_OUT');

    // Even correct PIN is rejected while locked
    const blockedGood = await pinLoginRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff/pin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId: chef.id, pin: '4444' }),
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(blockedGood.status).toBe(429);
  });

  it('enforces Chef scope, cross-tenant cookie denial, manager escalation block, last owner protection, and logout cookie clear', async () => {
    // 1. Chef login
    const chefLogin = await pinLoginRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff/pin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '4444' }),
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(chefLogin.status).toBe(200);
    const chefCookie = extractCookiePair(chefLogin.headers.get('Set-Cookie'));
    const chefBody = await chefLogin.text();
    expect(chefBody.includes('pinHash')).toBe(false);
    expect(chefCookie.length).toBeGreaterThan(10);

    // Allowed: KDS tickets
    const kdsOk = await getKdsTicketsRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/kds/tickets`, {
        headers: { cookie: chefCookie },
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(kdsOk.status).toBe(200);

    // Denied: Coupons, KDS settings, CRM, Staff
    const couponsDenied = await getCouponsRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/coupons`, {
        headers: { cookie: chefCookie },
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(couponsDenied.status).toBe(403);
    expect((await couponsDenied.json()).code).toBe('INSUFFICIENT_STAFF_PERMISSION');

    const kdsSettingsDenied = await patchKdsSettingsRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/kds-settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: chefCookie },
        body: JSON.stringify({ warnMinutes: 10, overdueMinutes: 20 }),
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(kdsSettingsDenied.status).toBe(403);

    const crmDenied = await getCrmCustomersRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/crm/customers`, {
        headers: { cookie: chefCookie },
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(crmDenied.status).toBe(403);

    const staffDenied = await getStaffRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff`, {
        headers: { cookie: chefCookie },
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(staffDenied.status).toBe(403);

    // 2. Cross-tenant cookie rejected with 403 TENANT_SCOPE_VIOLATION
    const crossTenant = await getKdsTicketsRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${BC_ID}/kds/tickets`, {
        headers: { cookie: chefCookie },
      }),
      { params: Promise.resolve({ restaurantId: BC_ID }) }
    );
    expect(crossTenant.status).toBe(403);
    expect((await crossTenant.json()).code).toBe('TENANT_SCOPE_VIOLATION');

    // 3. Manager login -> blocked from creating an Owner
    const mgrLogin = await pinLoginRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff/pin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '2222' }),
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(mgrLogin.status).toBe(200);
    const mgrCookie = extractCookiePair(mgrLogin.headers.get('Set-Cookie'));

    const escalateRes = await createStaffRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: mgrCookie },
        body: JSON.stringify({
          displayName: 'Rogue Owner',
          phone: '+919876500111',
          role: 'owner',
          pin: '7777',
        }),
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(escalateRes.status).toBe(403);
    expect((await escalateRes.json()).code).toBe('PRIVILEGE_ESCALATION_BLOCKED');

    // 4. Last active owner cannot be deleted or deactivated
    const owner = getLocalStaffMembers(SR_ID).find((m) => m.role === 'owner');
    expect(owner).toBeDefined();

    const delOwnerRes = await deleteStaffRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff/${owner!.id}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ restaurantId: SR_ID, staffId: owner!.id }) }
    );
    expect(delOwnerRes.status).toBe(409);
    expect((await delOwnerRes.json()).code).toBe('LAST_OWNER_PROTECTED');

    const deactivateOwnerRes = await patchStaffRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff/${owner!.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: false }),
      }),
      { params: Promise.resolve({ restaurantId: SR_ID, staffId: owner!.id }) }
    );
    expect(deactivateOwnerRes.status).toBe(409);

    // 5. Logout clears cookie with Max-Age=0
    const logoutRes = await pinLogoutRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff/pin-logout`, {
        method: 'POST',
        headers: { cookie: chefCookie },
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('Set-Cookie') ?? '').toContain('Max-Age=0');
  });

  it('preserves saved staff members and activity logs across OFF -> ON soft-disable round-trip', async () => {
    const createRes = await createStaffRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: 'Meera Joshi',
          phone: '+919988776655',
          email: 'meera.joshi.test@spiceroute.in',
          role: 'cashier',
          pin: '6789',
        }),
      }),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();

    updateLocalTenantFeatures(SR_ID, 'pro', { [STAFF_RBAC_FLAG_KEY]: false });
    const offRes = await getStaffRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff`),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(offRes.status).toBe(403);

    updateLocalTenantFeatures(SR_ID, 'pro', { [STAFF_RBAC_FLAG_KEY]: true });
    const onRes = await getStaffRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff`),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(onRes.status).toBe(200);
    const onData = await onRes.json();
    expect(onData.staff.some((m: { id: string }) => m.id === created.member.id)).toBe(true);

    const activityRes = await getStaffActivityRoute(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR_ID}/staff/activity?limit=10`),
      { params: Promise.resolve({ restaurantId: SR_ID }) }
    );
    expect(activityRes.status).toBe(200);
    const actData = await activityRes.json();
    expect(actData.logs.some((l: { action: string }) => l.action === 'staff_created')).toBe(true);
  });
});
