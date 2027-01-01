import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { PATCH as patchDynamicMenu } from '../../app/api/owner/tenants/[restaurantId]/menu/[itemId]/dynamic/route';
import { POST as placeOrderPost } from '../../app/api/orders/route';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from './featureGuard';
import {
  applyLocalDynamicOverridesToMenu,
  computeComboSavings,
  filterMenuItemsSmart,
  formatComboSummary,
  resetLocalDynamicMenuOverrides,
} from './dynamicMenu';
import { resolveEffectiveFeature } from './featureFlags';
import {
  OrderValidationError,
  validateAndPriceOrder,
} from './security';
import { createSeedData } from '../data/seed';
import { dataService } from '../services/dataService';
import type { CartByRestaurant } from '../types';

function makeDynamicPatchReq(
  restaurantId: string,
  itemId: string,
  body: Record<string, unknown>
): NextRequest {
  return new NextRequest(
    `http://localhost:3000/api/owner/tenants/${restaurantId}/menu/${itemId}/dynamic`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
}

function makeOrderRequest(body: Record<string, unknown>, ip: string): NextRequest {
  return new NextRequest('http://localhost:3000/api/orders', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: JSON.stringify(body),
  });
}

test('PATCH dynamic menu enforces feature flag, cross-tenant scope, and strict allowlists', async () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const brew = seed.restaurants.find((r) => r.id === 'rest_brew_crumb')!;
  const spiceDish = seed.menuItems.find(
    (m) => m.restaurantId === spice.id && !m.isCombo
  )!;
  const brewDish = seed.menuItems.find(
    (m) => m.restaurantId === brew.id && !m.isCombo
  )!;

  resetLocalTenantFeatures(spice.id);
  resetLocalDynamicMenuOverrides(spice.id);

  try {
    // 1. Cross-tenant itemId rejected with 403 TENANT_SCOPE_VIOLATION
    const crossRes = await patchDynamicMenu(
      makeDynamicPatchReq(spice.id, brewDish.id, { inStock: false }),
      { params: Promise.resolve({ restaurantId: spice.id, itemId: brewDish.id }) }
    );
    assert.equal(crossRes.status, 403);
    const crossJson = (await crossRes.json()) as { code?: string };
    assert.equal(crossJson.code, 'TENANT_SCOPE_VIOLATION');

    // 2. Invalid allergen rejected with 400
    const badAllergenRes = await patchDynamicMenu(
      makeDynamicPatchReq(spice.id, spiceDish.id, { allergens: ['peanut_butter'] }),
      { params: Promise.resolve({ restaurantId: spice.id, itemId: spiceDish.id }) }
    );
    assert.equal(badAllergenRes.status, 400);
    assert.equal(((await badAllergenRes.json()) as { code?: string }).code, 'INVALID_ALLERGEN');

    // 3. Invalid dietary tag rejected with 400
    const badTagRes = await patchDynamicMenu(
      makeDynamicPatchReq(spice.id, spiceDish.id, { dietaryTags: ['keto_magic'] }),
      { params: Promise.resolve({ restaurantId: spice.id, itemId: spiceDish.id }) }
    );
    assert.equal(badTagRes.status, 400);
    assert.equal(((await badTagRes.json()) as { code?: string }).code, 'INVALID_DIETARY_TAG');

    // 4. Invalid spice level rejected with 400
    const badSpiceRes = await patchDynamicMenu(
      makeDynamicPatchReq(spice.id, spiceDish.id, { spiceLevel: 'nuclear' }),
      { params: Promise.resolve({ restaurantId: spice.id, itemId: spiceDish.id }) }
    );
    assert.equal(badSpiceRes.status, 400);
    assert.equal(((await badSpiceRes.json()) as { code?: string }).code, 'INVALID_SPICE_LEVEL');

    // 5. Valid dynamic update succeeds (200)
    const okRes = await patchDynamicMenu(
      makeDynamicPatchReq(spice.id, spiceDish.id, {
        inStock: false,
        allergens: ['dairy', 'nuts'],
        dietaryTags: ['veg', 'jain'],
        spiceLevel: 'medium',
      }),
      { params: Promise.resolve({ restaurantId: spice.id, itemId: spiceDish.id }) }
    );
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as {
      item: {
        inStock: boolean;
        allergens: string[];
        dietaryTags: string[];
        spiceLevel: string;
      };
    };
    assert.equal(okJson.item.inStock, false);
    assert.deepEqual(okJson.item.allergens, ['dairy', 'nuts']);
    assert.deepEqual(okJson.item.dietaryTags, ['veg', 'jain']);
    assert.equal(okJson.item.spiceLevel, 'medium');

    // 6. Turning menu_dynamic OFF blocks PATCH with 403 FEATURE_DISABLED without mutating state
    updateLocalTenantFeatures(spice.id, spice.planTier ?? 'growth', {
      menu_dynamic: false,
    });
    const blockedRes = await patchDynamicMenu(
      makeDynamicPatchReq(spice.id, spiceDish.id, { inStock: true }),
      { params: Promise.resolve({ restaurantId: spice.id, itemId: spiceDish.id }) }
    );
    assert.equal(blockedRes.status, 403);
    const blockedJson = (await blockedRes.json()) as { code?: string; featureKey?: string };
    assert.equal(blockedJson.code, 'FEATURE_DISABLED');
    assert.equal(blockedJson.featureKey, 'menu_dynamic');

    // Verify previously saved dynamic fields were untouched
    const afterOff = applyLocalDynamicOverridesToMenu(spice.id, [spiceDish])[0];
    assert.equal(afterOff.inStock, false);
    assert.deepEqual(afterOff.allergens, ['dairy', 'nuts']);
    assert.deepEqual(afterOff.dietaryTags, ['veg', 'jain']);
    assert.equal(afterOff.spiceLevel, 'medium');
  } finally {
    resetLocalTenantFeatures(spice.id);
    resetLocalDynamicMenuOverrides(spice.id);
  }
});

test('POST /api/orders enforces 409 ITEM_OUT_OF_STOCK when ON and 403 for combos/variants/add-ons when OFF', async () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const baseDish = seed.menuItems.find(
    (m) => m.restaurantId === spice.id && !m.isCombo && m.inStock
  )!;
  const comboDish = seed.menuItems.find(
    (m) => m.restaurantId === spice.id && m.isCombo === true
  )!;
  const variantDish = seed.menuItems.find(
    (m) =>
      m.restaurantId === spice.id &&
      !m.isCombo &&
      Array.isArray(m.variants) &&
      m.variants.length > 0
  )!;
  const addonDish = seed.menuItems.find(
    (m) =>
      m.restaurantId === spice.id &&
      !m.isCombo &&
      Array.isArray(m.addons) &&
      m.addons.length > 0
  )!;

  assert.ok(comboDish, 'Seeded restaurant should include a combo bundle');
  assert.ok(variantDish, 'Seeded restaurant should include a dish with variants');
  assert.ok(addonDish, 'Seeded restaurant should include a dish with add-ons');

  resetLocalTenantFeatures(spice.id);
  resetLocalDynamicMenuOverrides(spice.id);

  try {
    // Toggle baseDish Sold Out while menu_dynamic is ON -> POST /api/orders must return 409
    const toggleRes = await patchDynamicMenu(
      makeDynamicPatchReq(spice.id, baseDish.id, { inStock: false }),
      { params: Promise.resolve({ restaurantId: spice.id, itemId: baseDish.id }) }
    );
    assert.equal(toggleRes.status, 200);

    const oosRes = await placeOrderPost(
      makeOrderRequest(
        {
          restaurantId: spice.id,
          orderType: 'pickup',
          customerName: 'Riya Kapoor',
          customerPhone: '9845022233',
          paymentMethod: 'counter_cash',
          items: [{ menuItemId: baseDish.id, qty: 1 }],
        },
        '203.0.113.101'
      )
    );
    assert.equal(oosRes.status, 409);
    const oosJson = (await oosRes.json()) as {
      code?: string;
      itemId?: string;
      error?: string;
    };
    assert.equal(oosJson.code, 'ITEM_OUT_OF_STOCK');
    assert.equal(oosJson.itemId, baseDish.id);
    assert.ok(oosJson.error?.includes(baseDish.name));

    // Restore baseDish stock, then turn menu_dynamic OFF
    await patchDynamicMenu(
      makeDynamicPatchReq(spice.id, baseDish.id, { inStock: true }),
      { params: Promise.resolve({ restaurantId: spice.id, itemId: baseDish.id }) }
    );
    updateLocalTenantFeatures(spice.id, spice.planTier ?? 'growth', {
      menu_dynamic: false,
    });

    // Combo order -> 403 FEATURE_DISABLED
    const comboRes = await placeOrderPost(
      makeOrderRequest(
        {
          restaurantId: spice.id,
          orderType: 'pickup',
          customerName: 'Riya Kapoor',
          customerPhone: '9845022233',
          paymentMethod: 'counter_cash',
          items: [{ menuItemId: comboDish.id, qty: 1 }],
        },
        '203.0.113.102'
      )
    );
    assert.equal(comboRes.status, 403);
    assert.equal(((await comboRes.json()) as { code?: string }).code, 'FEATURE_DISABLED');

    // Variant order -> 403 FEATURE_DISABLED
    const varRes = await placeOrderPost(
      makeOrderRequest(
        {
          restaurantId: spice.id,
          orderType: 'pickup',
          customerName: 'Riya Kapoor',
          customerPhone: '9845022233',
          paymentMethod: 'counter_cash',
          items: [
            {
              menuItemId: variantDish.id,
              qty: 1,
              selectedVariantName: variantDish.variants![0].name,
            },
          ],
        },
        '203.0.113.103'
      )
    );
    assert.equal(varRes.status, 403);
    assert.equal(((await varRes.json()) as { code?: string }).code, 'FEATURE_DISABLED');

    // Add-on order -> 403 FEATURE_DISABLED
    const addonRes = await placeOrderPost(
      makeOrderRequest(
        {
          restaurantId: spice.id,
          orderType: 'pickup',
          customerName: 'Riya Kapoor',
          customerPhone: '9845022233',
          paymentMethod: 'counter_cash',
          items: [
            {
              menuItemId: addonDish.id,
              qty: 1,
              selectedAddonNames: [addonDish.addons![0].name],
            },
          ],
        },
        '203.0.113.104'
      )
    );
    assert.equal(addonRes.status, 403);
    assert.equal(((await addonRes.json()) as { code?: string }).code, 'FEATURE_DISABLED');

    // Standard base item order succeeds (200) even when menu_dynamic is OFF
    const baseOkRes = await placeOrderPost(
      makeOrderRequest(
        {
          restaurantId: spice.id,
          orderType: 'pickup',
          customerName: 'Riya Kapoor',
          customerPhone: '9845022233',
          paymentMethod: 'counter_cash',
          items: [{ menuItemId: baseDish.id, qty: 1 }],
        },
        '203.0.113.105'
      )
    );
    assert.equal(baseOkRes.status, 200);
  } finally {
    resetLocalTenantFeatures(spice.id);
    resetLocalDynamicMenuOverrides(spice.id);
  }
});

test('Server-side combo pricing rejects tampered client prices and computes exact savings', () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const combo = seed.menuItems.find(
    (m) => m.restaurantId === spice.id && m.isCombo === true
  )!;

  assert.ok(combo.compareAtPrice && combo.compareAtPrice > combo.price);
  assert.equal(
    computeComboSavings(combo.price, combo.compareAtPrice),
    Math.round((combo.compareAtPrice - combo.price) * 100) / 100
  );
  assert.equal(computeComboSavings(500, 400), 0);
  assert.ok(formatComboSummary(combo.comboItems).length > 0);

  // Tampered combo price must be rejected
  assert.throws(
    () =>
      validateAndPriceOrder({
        restaurant: spice,
        menuItems: seed.menuItems,
        coupons: [],
        request: {
          restaurantId: spice.id,
          customerName: 'Vikram Singh',
          customerPhone: '9845033344',
          orderType: 'pickup',
          paymentMethod: 'counter_cash',
          items: [
            {
              menuItemId: combo.id,
              qty: 1,
              submittedPrice: 1,
            },
          ],
        },
      }),
    (err: unknown) => err instanceof OrderValidationError && err.code === 'PRICE_TAMPERING'
  );

  // Legitimate combo order computes authoritative server subtotal
  const validOrder = validateAndPriceOrder({
    restaurant: spice,
    menuItems: seed.menuItems,
    coupons: [],
    request: {
      restaurantId: spice.id,
      customerName: 'Vikram Singh',
      customerPhone: '9845033344',
      orderType: 'pickup',
      paymentMethod: 'counter_cash',
      items: [{ menuItemId: combo.id, qty: 2 }],
    },
  });
  assert.equal(validOrder.subtotal, Math.round(combo.price * 2 * 100) / 100);
});

test('Soft-disable preserves dynamic data, blocks child flags, and gates smart filters cleanly', () => {
  const seed = createSeedData();
  const spice = seed.restaurants.find((r) => r.id === 'rest_spice_route')!;
  const spiceMenu = seed.menuItems.filter((m) => m.restaurantId === spice.id);
  const spiceCombos = spiceMenu.filter((m) => m.isCombo);
  const allCombos = seed.menuItems.filter((m) => m.isCombo);

  assert.equal(allCombos.length, 6, 'Expected 2 combo bundles per seeded restaurant (6 total)');
  assert.equal(spiceCombos.length, 2);

  // Dependent child flags must become dependency_blocked when menu_dynamic is OFF
  const overridesOff = { menu_dynamic: false };
  for (const childKey of ['ai_menu_studio', 'ai_dynamic_pricing', 'seo_menu_engine'] as const) {
    const resolved = resolveEffectiveFeature(childKey, 'enterprise', overridesOff);
    assert.equal(resolved.effective, false);
    assert.equal(resolved.source, 'dependency_blocked');
    assert.ok((resolved.blockedBy ?? []).includes('menu_dynamic'));
  }

  // Smart filter hides combos when OFF without removing them from underlying array
  const staticView = filterMenuItemsSmart({
    items: spiceMenu,
    menuDynamicEnabled: false,
  });
  assert.equal(staticView.some((m) => m.isCombo), false);
  assert.equal(spiceMenu.filter((m) => m.isCombo).length, 2);

  // Smart filter excludes allergens and filters combos when ON
  const combosOnly = filterMenuItemsSmart({
    items: spiceMenu,
    combosOnly: true,
    menuDynamicEnabled: true,
  });
  assert.equal(combosOnly.length, 2);

  const noDairy = filterMenuItemsSmart({
    items: spiceMenu,
    excludedAllergens: ['dairy'],
    menuDynamicEnabled: true,
  });
  assert.equal(
    noDairy.some((m) => (m.allergens ?? []).includes('dairy')),
    false
  );

  // Local dataService.placeOrder blocks combo orders when menu_dynamic is OFF
  const comboItem = spiceCombos[0];
  const offData = {
    ...seed,
    tenantFeatureOverrides: [
      ...(seed.tenantFeatureOverrides ?? []),
      {
        id: 'ovr_test_menu_off',
        restaurantId: spice.id,
        featureKey: 'menu_dynamic',
        isEnabled: false,
        updatedBy: 'super_admin',
        updatedAt: new Date().toISOString(),
      },
    ],
  };
  const comboCart: CartByRestaurant = {
    [spice.id]: [
      {
        cartKey: comboItem.id,
        restaurantId: spice.id,
        menuItemId: comboItem.id,
        name: comboItem.name,
        price: comboItem.price,
        qty: 1,
        isVeg: comboItem.isVeg,
        imageUrl: comboItem.imageUrl,
      },
    ],
  };
  assert.throws(
    () =>
      dataService.placeOrder(offData, comboCart, {
        restaurant: spice,
        customerName: 'Ananya Rao',
        customerPhone: '9845044455',
        orderType: 'pickup',
        paymentMethod: 'counter_cash',
      }),
    /Dynamic menu options are currently disabled/i
  );

  // Round-trip back ON: all saved dynamic attributes remain intact
  const restoredView = filterMenuItemsSmart({
    items: spiceMenu,
    combosOnly: true,
    menuDynamicEnabled: true,
  });
  assert.equal(restoredView.length, 2);
  assert.ok((restoredView[0].comboItems ?? []).length > 0);
  assert.ok((restoredView[0].allergens ?? []).length > 0);
});
