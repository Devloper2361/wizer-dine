import assert from 'node:assert/strict';
import { describe, it, beforeEach } from 'node:test';
import { createSeedData } from '@/src/data/seed';
import {
  aggregateTenantCrmCustomers,
  buildCrmCustomersCsv,
  classifyRfmSegment,
  escapeCsvCell,
  renderWinbackMessage,
  resetLocalCrmStore,
  setLocalWhatsappOptIn,
  getLocalCrmProfiles,
} from '@/src/lib/crmEngine';
import {
  assertTenantFeatureEnabled,
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from '@/src/lib/featureGuard';

describe('Module #18: CRM Engine, RFM Segmentation, CSV Safety & Feature Cascade', () => {
  beforeEach(() => {
    resetLocalCrmStore();
    resetLocalTenantFeatures('rest_spice_route');
  });

  it('classifies all 5 RFM segments accurately', () => {
    assert.equal(classifyRfmSegment({ totalOrders: 5, totalSpent: 3200, daysSinceLastOrder: 2 }), 'vip');
    assert.equal(classifyRfmSegment({ totalOrders: 2, totalSpent: 950, daysSinceLastOrder: 18 }), 'regular');
    assert.equal(classifyRfmSegment({ totalOrders: 1, totalSpent: 480, daysSinceLastOrder: 4 }), 'new');
    assert.equal(classifyRfmSegment({ totalOrders: 2, totalSpent: 1200, daysSinceLastOrder: 42 }), 'at_risk');
    assert.equal(classifyRfmSegment({ totalOrders: 1, totalSpent: 640, daysSinceLastOrder: 75 }), 'churned');
  });

  it('aggregates all 5 RFM segments for every seeded demo restaurant with strict tenant isolation', () => {
    const seed = createSeedData();
    for (const restaurant of seed.restaurants) {
      const { customers, summary } = aggregateTenantCrmCustomers({
        restaurantId: restaurant.id,
        orders: seed.orders,
        profiles: seed.customerCrmProfiles ?? [],
        favorites: seed.customerFavorites ?? [],
        addresses: seed.customerSavedAddresses ?? [],
        loyaltyTransactions: seed.loyaltyTransactions ?? [],
        feedback: seed.customerFeedback ?? [],
      });

      assert.ok(customers.length >= 5, `${restaurant.id} should have >= 5 CRM customers`);
      assert.ok(summary.segmentCounts.vip >= 1, `${restaurant.id} missing vip segment`);
      assert.ok(summary.segmentCounts.regular >= 1, `${restaurant.id} missing regular segment`);
      assert.ok(summary.segmentCounts.new >= 1, `${restaurant.id} missing new segment`);
      assert.ok(summary.segmentCounts.at_risk >= 1, `${restaurant.id} missing at_risk segment`);
      assert.ok(summary.segmentCounts.churned >= 1, `${restaurant.id} missing churned segment`);
      assert.ok(
        customers.every((c) => c.restaurantId === restaurant.id),
        `${restaurant.id} leaked cross-tenant customer`
      );
    }
  });

  it('neutralizes CSV formula injection and emits UTF-8 BOM', () => {
    assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
    assert.equal(escapeCsvCell('+919876500001'), `"'+919876500001"`);
    assert.equal(escapeCsvCell('-100'), `"'-100"`);
    assert.equal(escapeCsvCell('@SUM(A1)'), `"'@SUM(A1)"`);

    const seed = createSeedData();
    const { customers } = aggregateTenantCrmCustomers({
      restaurantId: 'rest_spice_route',
      orders: seed.orders,
      profiles: seed.customerCrmProfiles ?? [],
    });
    const csv = buildCrmCustomersCsv(customers);
    assert.ok(csv.startsWith('\uFEFF'), 'CSV should include UTF-8 BOM');
    assert.ok(csv.includes('Total Spent (INR)'));
    assert.ok(csv.includes('WhatsApp Opt-In'));
  });

  it('renders win-back templates safely and respects DPDP opt-out updates', () => {
    const rendered = renderWinbackMessage({
      template: 'Hi {name}, miss you at {restaurant}! Use {coupon}.',
      customerName: 'Ananya',
      restaurantName: 'Spice Route Kitchen',
      couponCode: 'spice15',
    });
    assert.equal(rendered, 'Hi Ananya, miss you at Spice Route Kitchen! Use SPICE15.');

    setLocalWhatsappOptIn({
      restaurantId: 'rest_spice_route',
      customerPhone: '9876501103',
      whatsappOptIn: false,
    });
    const profile = getLocalCrmProfiles('rest_spice_route').find(
      (p) => p.customerPhone === '9876501103'
    );
    assert.equal(profile?.whatsappOptIn, false);
    assert.ok(profile?.whatsappOptOutAt);
  });

  it('enforces parent soft-disable cascade to loyalty_wallet without deleting data', async () => {
    const beforeProfiles = getLocalCrmProfiles('rest_spice_route').length;
    updateLocalTenantFeatures('rest_spice_route', 'growth', { crm_customer_db: false });

    const crmGate = await assertTenantFeatureEnabled('rest_spice_route', 'crm_customer_db');
    assert.equal(crmGate.allowed, false);
    if (!crmGate.allowed) {
      assert.equal(crmGate.response.status, 403);
      const crmBody = (await crmGate.response.json()) as { code?: string };
      assert.equal(crmBody.code, 'FEATURE_DISABLED');
    }

    const loyaltyGate = await assertTenantFeatureEnabled('rest_spice_route', 'loyalty_wallet');
    assert.equal(loyaltyGate.allowed, false);
    if (!loyaltyGate.allowed) {
      assert.equal(loyaltyGate.response.status, 403);
      const loyaltyBody = (await loyaltyGate.response.json()) as {
        code?: string;
        blockedBy?: string[];
      };
      assert.equal(loyaltyBody.code, 'FEATURE_DEPENDENCY_DISABLED');
      assert.ok(loyaltyBody.blockedBy?.includes('crm_customer_db'));
    }

    // Data remains untouched (strict soft-disable)
    assert.equal(getLocalCrmProfiles('rest_spice_route').length, beforeProfiles);

    // Restore
    updateLocalTenantFeatures('rest_spice_route', 'growth', { crm_customer_db: null });
    const restoredGate = await assertTenantFeatureEnabled('rest_spice_route', 'crm_customer_db');
    assert.equal(restoredGate.allowed, true);
  });
});
