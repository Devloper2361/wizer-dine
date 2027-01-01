import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  IMPERSONATION_COOKIE_NAME,
  getActiveImpersonationSession,
  isImpersonationExpired,
  listLocalAuditLogs,
  resetLocalSuperAdminState,
  serializeImpersonationCookie,
  setLocalBillingState,
  startLocalImpersonation,
} from './impersonation';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from './featureGuard';
import { createSeedData } from '../data/seed';
import { dataService } from '../services/dataService';
import {
  POST as impersonatePost,
  DELETE as impersonateDelete,
} from '../../app/api/admin/tenants/[restaurantId]/impersonate/route';
import { GET as impersonationGet } from '../../app/api/admin/impersonation/route';
import { PATCH as billingStatusPatch } from '../../app/api/admin/tenants/[restaurantId]/billing-status/route';
import { GET as auditLogsGet } from '../../app/api/admin/audit-logs/route';
import { POST as ordersPost } from '../../app/api/orders/route';
import { POST as feedbackPost } from '../../app/api/feedback/route';

const TEST_TENANT = 'rest_spice_route';

function makeIpHeaders(ip: string): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-forwarded-for': ip,
  };
}

describe('Module #6: superadmin_controls (Impersonation & Billing Suspension)', () => {
  beforeEach(() => {
    resetLocalSuperAdminState();
    resetLocalTenantFeatures();
    delete process.env.NEXT_PUBLIC_USE_SUPABASE;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  it('blocks impersonation and billing-status updates with 403 FEATURE_DISABLED when superadmin_controls is OFF (preserving data & logs)', async () => {
    // Seed an existing audit log first so we verify soft-disable never deletes logs
    startLocalImpersonation({
      tenantId: TEST_TENANT,
      restaurantName: 'The Spice Route',
      slug: 'spice-route',
    });
    const logsBefore = listLocalAuditLogs(TEST_TENANT).length;
    assert.equal(logsBefore, 1);

    updateLocalTenantFeatures(TEST_TENANT, 'growth', {
      superadmin_controls: false,
    });

    const impReq = new NextRequest(
      `http://localhost:3000/api/admin/tenants/${TEST_TENANT}/impersonate`,
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }
    );
    const impRes = await impersonatePost(impReq, {
      params: Promise.resolve({ restaurantId: TEST_TENANT }),
    });
    assert.equal(impRes.status, 403);
    const impJson = (await impRes.json()) as { code?: string };
    assert.equal(impJson.code, 'FEATURE_DISABLED');

    const billReq = new NextRequest(
      `http://localhost:3000/api/admin/tenants/${TEST_TENANT}/billing-status`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          billingStatus: 'suspended',
          reason: 'Overdue invoice test',
        }),
      }
    );
    const billRes = await billingStatusPatch(billReq, {
      params: Promise.resolve({ restaurantId: TEST_TENANT }),
    });
    assert.equal(billRes.status, 403);
    const billJson = (await billRes.json()) as { code?: string };
    assert.equal(billJson.code, 'FEATURE_DISABLED');

    // Audit logs remain untouched
    assert.equal(listLocalAuditLogs(TEST_TENANT).length, logsBefore);
  });

  it('requires a non-empty reason to suspend and enforces kill-switch on /api/orders and /api/feedback while preserving all tenant data', async () => {
    const seed = createSeedData();
    const rest = seed.restaurants.find((r) => r.id === TEST_TENANT)!;
    const item = seed.menuItems.find((m) => m.restaurantId === TEST_TENANT && m.inStock)!;
    const ordersBefore = seed.orders.filter((o) => o.restaurantId === TEST_TENANT).length;
    const menuBefore = seed.menuItems.filter((m) => m.restaurantId === TEST_TENANT).length;

    // 1. Missing reason -> 400 SUSPEND_REASON_REQUIRED
    const missingReasonReq = new NextRequest(
      `http://localhost:3000/api/admin/tenants/${TEST_TENANT}/billing-status`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ billingStatus: 'suspended', reason: '   ' }),
      }
    );
    const missingReasonRes = await billingStatusPatch(missingReasonReq, {
      params: Promise.resolve({ restaurantId: TEST_TENANT }),
    });
    assert.equal(missingReasonRes.status, 400);
    const missingJson = (await missingReasonRes.json()) as { code?: string };
    assert.equal(missingJson.code, 'SUSPEND_REASON_REQUIRED');

    // 2. Suspend with reason -> 200
    const suspendReq = new NextRequest(
      `http://localhost:3000/api/admin/tenants/${TEST_TENANT}/billing-status`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          billingStatus: 'suspended',
          reason: 'Invoice #TD-104 overdue',
        }),
      }
    );
    const suspendRes = await billingStatusPatch(suspendReq, {
      params: Promise.resolve({ restaurantId: TEST_TENANT }),
    });
    assert.equal(suspendRes.status, 200);

    // 3. /api/orders rejects suspended tenant with 403 TENANT_BILLING_SUSPENDED
    const suspendedOrderReq = new NextRequest('http://localhost:3000/api/orders', {
      method: 'POST',
      headers: makeIpHeaders('203.0.113.10'),
      body: JSON.stringify({
        restaurantId: TEST_TENANT,
        customerName: 'Aarav Sharma',
        customerPhone: '9876543210',
        orderType: 'pickup',
        paymentMethod: 'counter_cash',
        items: [{ menuItemId: item.id, qty: 1 }],
      }),
    });
    const suspendedOrderRes = await ordersPost(suspendedOrderReq);
    assert.equal(suspendedOrderRes.status, 403);
    const suspendedOrderJson = (await suspendedOrderRes.json()) as { code?: string };
    assert.equal(suspendedOrderJson.code, 'TENANT_BILLING_SUSPENDED');

    // 4. /api/feedback rejects suspended tenant with 403 TENANT_BILLING_SUSPENDED
    const suspendedFbReq = new NextRequest('http://localhost:3000/api/feedback', {
      method: 'POST',
      headers: makeIpHeaders('203.0.113.11'),
      body: JSON.stringify({
        restaurantId: TEST_TENANT,
        orderId: 'ORD-1001',
        customerName: 'Aarav Sharma',
        customerPhone: '9876543210',
        rating: 2,
        comment: 'Cold food',
      }),
    });
    const suspendedFbRes = await feedbackPost(suspendedFbReq);
    assert.equal(suspendedFbRes.status, 403);
    const suspendedFbJson = (await suspendedFbRes.json()) as { code?: string };
    assert.equal(suspendedFbJson.code, 'TENANT_BILLING_SUSPENDED');

    // 5. Local dataService.placeOrder also refuses suspended tenant
    assert.throws(() => {
      dataService.placeOrder(
        seed,
        {
          [TEST_TENANT]: [
            {
              menuItemId: item.id,
              restaurantId: TEST_TENANT,
              name: item.name,
              price: item.price,
              qty: 1,
              isVeg: item.isVeg,
              imageUrl: item.imageUrl,
            },
          ],
        },
        {
          restaurant: { ...rest, billingStatus: 'suspended' },
          customerName: 'Aarav Sharma',
          customerPhone: '9876543210',
          orderType: 'pickup',
          paymentMethod: 'counter_cash',
        }
      );
    }, /temporarily unavailable/i);

    // 6. past_due allows orders & feedback
    setLocalBillingState(TEST_TENANT, {
      billingStatus: 'past_due',
      suspendedReason: 'Grace period',
    });
    const pastDueOrderReq = new NextRequest('http://localhost:3000/api/orders', {
      method: 'POST',
      headers: makeIpHeaders('203.0.113.12'),
      body: JSON.stringify({
        restaurantId: TEST_TENANT,
        customerName: 'Aarav Sharma',
        customerPhone: '9876543210',
        orderType: 'pickup',
        paymentMethod: 'counter_cash',
        items: [{ menuItemId: item.id, qty: 1 }],
      }),
    });
    const pastDueOrderRes = await ordersPost(pastDueOrderReq);
    assert.equal(pastDueOrderRes.status, 200);

    // 7. Reactivate preserves all orders, menu items, and creates audit entries
    const reactivateReq = new NextRequest(
      `http://localhost:3000/api/admin/tenants/${TEST_TENANT}/billing-status`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ billingStatus: 'active', reason: 'Paid via NEFT' }),
      }
    );
    const reactivateRes = await billingStatusPatch(reactivateReq, {
      params: Promise.resolve({ restaurantId: TEST_TENANT }),
    });
    assert.equal(reactivateRes.status, 200);

    const updatedLocal = dataService.updateBillingStatusLocal(seed, TEST_TENANT, {
      billingStatus: 'suspended',
      reason: 'Check preservation',
    });
    const reactivatedLocal = dataService.updateBillingStatusLocal(
      updatedLocal,
      TEST_TENANT,
      { billingStatus: 'active', reason: 'Paid' }
    );
    assert.equal(
      reactivatedLocal.orders.filter((o) => o.restaurantId === TEST_TENANT).length,
      ordersBefore
    );
    assert.equal(
      reactivatedLocal.menuItems.filter((m) => m.restaurantId === TEST_TENANT).length,
      menuBefore
    );

    const logsRes = await auditLogsGet(
      new NextRequest(
        `http://localhost:3000/api/admin/audit-logs?restaurantId=${TEST_TENANT}`
      )
    );
    assert.equal(logsRes.status, 200);
    const logsJson = (await logsRes.json()) as { logs: Array<{ action: string }> };
    assert.ok(logsJson.logs.some((l) => l.action === 'billing_suspend'));
    assert.ok(logsJson.logs.some((l) => l.action === 'billing_reactivate'));
  });

  it('logs impersonate_start and impersonate_end and auto-clears expired sessions', async () => {
    const startReq = new NextRequest(
      `http://localhost:3000/api/admin/tenants/${TEST_TENANT}/impersonate`,
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }
    );
    const startRes = await impersonatePost(startReq, {
      params: Promise.resolve({ restaurantId: TEST_TENANT }),
    });
    assert.equal(startRes.status, 200);
    const startJson = (await startRes.json()) as {
      session: { tenantId: string; slug: string; expiresAt: string };
      auditLog: { action: string };
    };
    assert.equal(startJson.session.tenantId, TEST_TENANT);
    assert.equal(startJson.auditLog.action, 'impersonate_start');

    const getRes = await impersonationGet(
      new NextRequest('http://localhost:3000/api/admin/impersonation')
    );
    assert.equal(getRes.status, 200);
    const getJson = (await getRes.json()) as { session: { tenantId: string } | null };
    assert.equal(getJson.session?.tenantId, TEST_TENANT);

    const delRes = await impersonateDelete(
      new NextRequest(
        `http://localhost:3000/api/admin/tenants/${TEST_TENANT}/impersonate`,
        { method: 'DELETE' }
      ),
      { params: Promise.resolve({ restaurantId: TEST_TENANT }) }
    );
    assert.equal(delRes.status, 200);
    const delJson = (await delRes.json()) as { auditLog: { action: string } };
    assert.equal(delJson.auditLog.action, 'impersonate_end');

    // Expired cookie session must be rejected and auto-cleared
    const expiredSession = {
      tenantId: TEST_TENANT,
      restaurantName: 'The Spice Route',
      slug: 'spice-route',
      startedAt: '2020-01-01T00:00:00.000Z',
      expiresAt: '2020-01-01T00:30:00.000Z',
      actorId: 'local_super_admin',
    };
    assert.equal(isImpersonationExpired(expiredSession), true);
    assert.equal(getActiveImpersonationSession(expiredSession), null);

    const expiredReq = new NextRequest('http://localhost:3000/api/admin/impersonation', {
      headers: {
        cookie: `${IMPERSONATION_COOKIE_NAME}=${serializeImpersonationCookie(expiredSession)}`,
      },
    });
    const expiredRes = await impersonationGet(expiredReq);
    const expiredJson = (await expiredRes.json()) as { session: null };
    assert.equal(expiredJson.session, null);
    const setCookieHeader = expiredRes.headers.get('set-cookie') || '';
    assert.ok(setCookieHeader.includes('Max-Age=0'));
  });

  it('enforces 401 UNAUTHORIZED in Cloud Mode when Authorization header is missing', async () => {
    process.env.NEXT_PUBLIC_USE_SUPABASE = 'true';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'a'.repeat(40);

    try {
      const impRes = await impersonatePost(
        new NextRequest(
          `http://localhost:3000/api/admin/tenants/${TEST_TENANT}/impersonate`,
          { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }
        ),
        { params: Promise.resolve({ restaurantId: TEST_TENANT }) }
      );
      assert.equal(impRes.status, 401);

      const billRes = await billingStatusPatch(
        new NextRequest(
          `http://localhost:3000/api/admin/tenants/${TEST_TENANT}/billing-status`,
          {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ billingStatus: 'suspended', reason: 'Unpaid' }),
          }
        ),
        { params: Promise.resolve({ restaurantId: TEST_TENANT }) }
      );
      assert.equal(billRes.status, 401);

      const auditRes = await auditLogsGet(
        new NextRequest('http://localhost:3000/api/admin/audit-logs')
      );
      assert.equal(auditRes.status, 401);
    } finally {
      delete process.env.NEXT_PUBLIC_USE_SUPABASE;
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    }
  });
});
