import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  DEMO_REGULAR_PHONE,
  MAX_SAVED_ADDRESSES_PER_CUSTOMER,
  normalizeCustomerPhone,
  reconcileReorderItems,
  resetLocalQuickReorderStore,
  validateSavedAddressInput,
} from '@/src/lib/customerQuickReorder';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from '@/src/lib/featureGuard';
import { resolveEffectiveFeature } from '@/src/lib/featureFlags';
import { createSeedData } from '@/src/data/seed';
import { GET as getCustomerProfileRoute } from '@/app/api/tenants/[restaurantId]/customer-profile/route';
import { POST as upsertAddressRoute } from '@/app/api/tenants/[restaurantId]/customer-profile/addresses/route';
import { DELETE as deleteAddressRoute } from '@/app/api/tenants/[restaurantId]/customer-profile/addresses/[addressId]/route';
import { POST as toggleFavoriteRoute } from '@/app/api/tenants/[restaurantId]/customer-profile/favorites/toggle/route';
import { POST as reorderRoute } from '@/app/api/tenants/[restaurantId]/customer-profile/reorder/route';
import type { MenuItem, OrderItem } from '@/src/types';

const REST_A = 'rest_spice_route';
const REST_B = 'rest_brew_crumb';
const REGULAR_PHONE = DEMO_REGULAR_PHONE;

function makeLiveMenuItem(overrides: Partial<MenuItem> & { id: string }): MenuItem {
  return {
    restaurantId: REST_A,
    categoryId: 'cat_1',
    name: 'Test Dish',
    description: '',
    price: 200,
    isVeg: true,
    inStock: true,
    imageUrl: '',
    ...overrides,
  };
}

describe('Module #14: customer_quick_reorder engine, APIs, tenant isolation & soft-disable', () => {
  beforeEach(() => {
    resetLocalTenantFeatures();
    resetLocalQuickReorderStore();
  });

  it('resolves customer_quick_reorder plan defaults cleanly (off on starter, on for growth+)', () => {
    assert.equal(
      resolveEffectiveFeature('customer_quick_reorder', 'starter', {}).effective,
      false
    );
    assert.equal(
      resolveEffectiveFeature('customer_quick_reorder', 'growth', {}).effective,
      true
    );
    assert.equal(
      resolveEffectiveFeature('customer_quick_reorder', 'pro', {}).effective,
      true
    );
    assert.equal(
      resolveEffectiveFeature('customer_quick_reorder', 'enterprise', {}).effective,
      true
    );
  });

  it('normalizes valid Indian mobile numbers and rejects invalid ones', () => {
    assert.equal(normalizeCustomerPhone('+91 98765 00001'), '9876500001');
    assert.equal(normalizeCustomerPhone('098765-00001'), '9876500001');
    assert.equal(normalizeCustomerPhone('919876500001'), '9876500001');
    assert.equal(normalizeCustomerPhone('1234567890'), null);
    assert.equal(normalizeCustomerPhone('98765'), null);
    assert.equal(normalizeCustomerPhone(''), null);
  });

  it('validates saved address inputs including labels, lengths, and optional 6-digit PIN', () => {
    const ok = validateSavedAddressInput({
      label: 'Work',
      addressLine: 'Tower B, Cyber Park, Gomti Nagar',
      landmark: 'Opposite Metro Gate 2',
      pincode: '226010',
      isDefault: true,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.value.label, 'Work');
      assert.equal(ok.value.pincode, '226010');
      assert.equal(ok.value.isDefault, true);
    }

    const badPin = validateSavedAddressInput({
      label: 'Home',
      addressLine: '12 MG Road, Hazratganj',
      pincode: '22601',
    });
    assert.equal(badPin.ok, false);

    const badLabel = validateSavedAddressInput({
      label: 'SecretBase',
      addressLine: '12 MG Road, Hazratganj',
    });
    assert.equal(badLabel.ok, false);

    const tooShort = validateSavedAddressInput({
      label: 'Other',
      addressLine: 'Hi',
    });
    assert.equal(tooShort.ok, false);
  });

  it('reconciles reorders using live prices, skips out-of-stock/removed/combo-when-disabled, and ignores cross-tenant items', () => {
    const liveMenu: MenuItem[] = [
      makeLiveMenuItem({
        id: 'dish_live',
        name: 'Paneer Tikka',
        price: 340,
        variants: [{ name: 'Full', price: 420 }],
        addons: [{ name: 'Extra Cheese', price: 60 }],
      }),
      makeLiveMenuItem({
        id: 'dish_oos',
        name: 'Seasonal Soup',
        price: 180,
        inStock: false,
      }),
      makeLiveMenuItem({
        id: 'dish_combo',
        name: 'Family Feast Combo',
        price: 699,
        isCombo: true,
      }),
      makeLiveMenuItem({
        id: 'dish_other_tenant',
        restaurantId: REST_B,
        name: 'Cross-tenant Croissant',
        price: 155,
      }),
    ];

    const pastItems: OrderItem[] = [
      {
        menuItemId: 'dish_live',
        name: 'Paneer Tikka',
        price: 250, // stale historical price
        qty: 2,
        isVeg: true,
        selectedVariant: { name: 'Full', price: 310 }, // stale variant price
        selectedAddons: [{ name: 'Extra Cheese', price: 40 }], // stale addon price
      },
      {
        menuItemId: 'dish_oos',
        name: 'Seasonal Soup',
        price: 180,
        qty: 1,
        isVeg: true,
      },
      {
        menuItemId: 'dish_combo',
        name: 'Family Feast Combo',
        price: 699,
        qty: 1,
        isVeg: true,
      },
      {
        menuItemId: 'dish_removed',
        name: 'Retired Dish',
        price: 220,
        qty: 1,
        isVeg: false,
      },
      {
        menuItemId: 'dish_other_tenant',
        name: 'Cross-tenant Croissant',
        price: 155,
        qty: 1,
        isVeg: true,
      },
    ];

    const resDynamic = reconcileReorderItems(pastItems, liveMenu, {
      menuDynamicEnabled: true,
      restaurantId: REST_A,
    });

    assert.equal(resDynamic.itemsToAdd.length, 2);
    const liveReconciled = resDynamic.itemsToAdd.find((i) => i.menuItemId === 'dish_live');
    assert.ok(liveReconciled);
    assert.equal(liveReconciled.unitPrice, 480); // 420 live variant + 60 live addon
    assert.equal(resDynamic.priceChanged, true);

    assert.equal(resDynamic.skippedItems.length, 3);
    const reasonByName = new Map(resDynamic.skippedItems.map((s) => [s.name, s.reason]));
    assert.equal(reasonByName.get('Seasonal Soup'), 'Sold Out');
    assert.equal(reasonByName.get('Retired Dish'), 'Removed from menu');
    assert.equal(reasonByName.get('Cross-tenant Croissant'), 'Removed from menu');

    // When menu_dynamic is OFF, combos are cleanly skipped and base live price is used
    const resStatic = reconcileReorderItems(pastItems, liveMenu, {
      menuDynamicEnabled: false,
      restaurantId: REST_A,
    });
    const staticReasonByName = new Map(resStatic.skippedItems.map((s) => [s.name, s.reason]));
    assert.equal(staticReasonByName.get('Family Feast Combo'), 'Combo temporarily unavailable');
    const staticLive = resStatic.itemsToAdd.find((i) => i.menuItemId === 'dish_live');
    assert.ok(staticLive);
    assert.equal(staticLive.unitPrice, 340);
  });

  it('returns seeded quick profile and enforces 403 FEATURE_DISABLED across all 5 routes on soft-disable', async () => {
    const profileReq = new NextRequest(
      `http://localhost/api/tenants/${REST_A}/customer-profile?phone=${REGULAR_PHONE}`
    );
    const profileRes = await getCustomerProfileRoute(profileReq, {
      params: Promise.resolve({ restaurantId: REST_A }),
    });
    assert.equal(profileRes.status, 200);
    const profileJson = (await profileRes.json()) as {
      recentOrders: { id: string }[];
      savedAddresses: { id: string }[];
      favoriteItemIds: string[];
    };
    assert.ok(profileJson.recentOrders.length >= 2);
    assert.equal(profileJson.savedAddresses.length, 2);
    assert.ok(profileJson.favoriteItemIds.length >= 3);

    const savedAddrCount = profileJson.savedAddresses.length;
    const savedFavIds = [...profileJson.favoriteItemIds];

    // Disable customer_quick_reorder for REST_A
    updateLocalTenantFeatures(REST_A, 'growth', { customer_quick_reorder: false });

    const r1 = await getCustomerProfileRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile?phone=${REGULAR_PHONE}`),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(r1.status, 403);
    assert.equal(((await r1.json()) as { code: string }).code, 'FEATURE_DISABLED');

    const r2 = await upsertAddressRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile/addresses`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: REGULAR_PHONE,
          label: 'Other',
          addressLine: '99 Test Lane, Lucknow',
          pincode: '226001',
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(r2.status, 403);
    assert.equal(((await r2.json()) as { code: string }).code, 'FEATURE_DISABLED');

    const r3 = await deleteAddressRoute(
      new NextRequest(
        `http://localhost/api/tenants/${REST_A}/customer-profile/addresses/addr_sr_home_1?phone=${REGULAR_PHONE}`,
        { method: 'DELETE' }
      ),
      { params: Promise.resolve({ restaurantId: REST_A, addressId: 'addr_sr_home_1' }) }
    );
    assert.equal(r3.status, 403);
    assert.equal(((await r3.json()) as { code: string }).code, 'FEATURE_DISABLED');

    const r4 = await toggleFavoriteRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile/favorites/toggle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: REGULAR_PHONE,
          menuItemId: 'item_sr_paneer_tikka',
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(r4.status, 403);
    assert.equal(((await r4.json()) as { code: string }).code, 'FEATURE_DISABLED');

    const r5 = await reorderRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile/reorder`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: REGULAR_PHONE,
          orderId: 'ORD-1291',
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(r5.status, 403);
    assert.equal(((await r5.json()) as { code: string }).code, 'FEATURE_DISABLED');

    // Re-enable and verify soft-disable preserved all saved addresses and favourites intact
    updateLocalTenantFeatures(REST_A, 'growth', { customer_quick_reorder: null });
    const afterRes = await getCustomerProfileRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile?phone=${REGULAR_PHONE}`),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(afterRes.status, 200);
    const afterJson = (await afterRes.json()) as {
      savedAddresses: { id: string }[];
      favoriteItemIds: string[];
    };
    assert.equal(afterJson.savedAddresses.length, savedAddrCount);
    assert.deepEqual(afterJson.favoriteItemIds.sort(), savedFavIds.sort());
  });

  it('enforces 5-address cap, single default promotion on delete, and strict cross-tenant isolation', async () => {
    const freshPhone = '9811122334';

    // Save 5 distinct addresses
    const createdIds: string[] = [];
    for (let i = 1; i <= MAX_SAVED_ADDRESSES_PER_CUSTOMER; i++) {
      const res = await upsertAddressRoute(
        new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile/addresses`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            phone: freshPhone,
            label: i === 1 ? 'Home' : i === 2 ? 'Work' : 'Other',
            addressLine: `Plot ${i}, Vibhuti Khand, Lucknow`,
            pincode: '226010',
            isDefault: i === 1,
          }),
        }),
        { params: Promise.resolve({ restaurantId: REST_A }) }
      );
      assert.equal(res.status, 201);
      const data = (await res.json()) as {
        address: { id: string; isDefault: boolean };
        savedAddresses: { id: string; isDefault: boolean }[];
      };
      createdIds.push(data.address.id);
      assert.equal(data.savedAddresses.filter((a) => a.isDefault).length, 1);
    }

    // 6th address fails with MAX_ADDRESSES_REACHED
    const capRes = await upsertAddressRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile/addresses`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: freshPhone,
          label: 'Other',
          addressLine: 'Plot 6, Vibhuti Khand, Lucknow',
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(capRes.status, 400);
    assert.equal(((await capRes.json()) as { code: string }).code, 'MAX_ADDRESSES_REACHED');

    // Deleting current default promotes another remaining address to default
    const delRes = await deleteAddressRoute(
      new NextRequest(
        `http://localhost/api/tenants/${REST_A}/customer-profile/addresses/${createdIds[0]}?phone=${freshPhone}`,
        { method: 'DELETE' }
      ),
      { params: Promise.resolve({ restaurantId: REST_A, addressId: createdIds[0] }) }
    );
    assert.equal(delRes.status, 200);
    const delJson = (await delRes.json()) as {
      savedAddresses: { id: string; isDefault: boolean }[];
    };
    assert.equal(delJson.savedAddresses.length, 4);
    assert.equal(delJson.savedAddresses.filter((a) => a.isDefault).length, 1);

    // Cross-tenant address edit/delete rejected with 403 TENANT_SCOPE_VIOLATION
    const crossEditRes = await upsertAddressRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_B}/customer-profile/addresses`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: createdIds[1],
          phone: freshPhone,
          label: 'Home',
          addressLine: 'Hijacked Address',
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_B }) }
    );
    assert.equal(crossEditRes.status, 403);
    assert.equal(
      ((await crossEditRes.json()) as { code: string }).code,
      'TENANT_SCOPE_VIOLATION'
    );

    const crossDelRes = await deleteAddressRoute(
      new NextRequest(
        `http://localhost/api/tenants/${REST_B}/customer-profile/addresses/${createdIds[1]}?phone=${freshPhone}`,
        { method: 'DELETE' }
      ),
      { params: Promise.resolve({ restaurantId: REST_B, addressId: createdIds[1] }) }
    );
    assert.equal(crossDelRes.status, 403);
    assert.equal(
      ((await crossDelRes.json()) as { code: string }).code,
      'TENANT_SCOPE_VIOLATION'
    );

    // Cross-tenant favourite dish toggle rejected with 403 TENANT_SCOPE_VIOLATION
    const crossFavRes = await toggleFavoriteRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile/favorites/toggle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: freshPhone,
          menuItemId: 'item_bc_croissant',
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(crossFavRes.status, 403);
    assert.equal(
      ((await crossFavRes.json()) as { code: string }).code,
      'TENANT_SCOPE_VIOLATION'
    );

    // Cross-tenant reorder rejected with 403 TENANT_SCOPE_VIOLATION
    const crossReorderRes = await reorderRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile/reorder`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: REGULAR_PHONE,
          orderId: 'ORD-2291', // belongs to REST_B
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(crossReorderRes.status, 403);
    assert.equal(
      ((await crossReorderRes.json()) as { code: string }).code,
      'TENANT_SCOPE_VIOLATION'
    );

    // Wrong customer phone on same-tenant order returns 404
    const wrongPhoneRes = await reorderRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile/reorder`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: freshPhone,
          orderId: 'ORD-1291', // belongs to REGULAR_PHONE
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(wrongPhoneRes.status, 404);
  });

  it('returns live-priced items on same-tenant reorder and seeds all 3 demo restaurants', async () => {
    const seed = createSeedData();
    assert.ok((seed.customerSavedAddresses ?? []).length >= 6);
    assert.ok((seed.customerFavorites ?? []).length >= 9);

    const res = await reorderRoute(
      new NextRequest(`http://localhost/api/tenants/${REST_A}/customer-profile/reorder`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: REGULAR_PHONE,
          orderId: 'ORD-1291',
        }),
      }),
      { params: Promise.resolve({ restaurantId: REST_A }) }
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      itemsToAdd: { menuItemId: string; unitPrice: number; qty: number }[];
      skippedItems: unknown[];
    };
    assert.ok(json.itemsToAdd.length >= 1);
    assert.ok(json.itemsToAdd.every((i) => i.unitPrice > 0 && i.qty >= 1));
  });
});
