import { beforeEach, describe, expect, test } from 'bun:test';
import { NextRequest } from 'next/server';
import {
  resetLocalTenantFeatures,
  updateLocalTenantFeatures,
} from '@/src/lib/featureGuard';
import {
  applyLocalOrderInventoryDeductions,
  computeEffectiveServingQtyMilli,
  computeFoodCostMetrics,
  computeLineCostPaise,
  computeRecipeCostPaise,
  findAuto86MenuItemIds,
  getLocalInventoryItemById,
  getLocalInventoryItems,
  getLocalInventoryTransactions,
  getLocalRecipes,
  INVENTORY_FLAG_KEY,
  resetLocalInventoryState,
  restoreLocalOrderInventoryOnCancel,
} from '@/src/lib/inventoryEngine';
import {
  getStaffShiftCookieName,
  resetLocalStaffState,
  signStaffShiftToken,
} from '@/src/lib/staffRbac';
import { GET as getInventory, POST as postInventory } from '@/app/api/owner/tenants/[restaurantId]/inventory/route';
import { PATCH as patchIngredient } from '@/app/api/owner/tenants/[restaurantId]/inventory/[ingredientId]/route';
import { POST as postAdjust } from '@/app/api/owner/tenants/[restaurantId]/inventory/[ingredientId]/adjust/route';
import { GET as getRecipes } from '@/app/api/owner/tenants/[restaurantId]/inventory/recipes/route';
import { PUT as putRecipe } from '@/app/api/owner/tenants/[restaurantId]/inventory/recipes/[menuItemId]/route';
import { GET as getLedger } from '@/app/api/owner/tenants/[restaurantId]/inventory/ledger/route';
import { POST as postCancelOrder } from '@/app/api/owner/tenants/[restaurantId]/orders/[orderId]/cancel/route';

const SR = 'rest_spice_route';
const BC = 'rest_brew_crumb';
const CHEF_SR_ID = '11111111-1111-4111-8111-111111110004';

function makeReq(
  url: string,
  method: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
): NextRequest {
  const origin = 'http://localhost:3000';
  return new NextRequest(url, {
    method,
    headers: {
      origin,
      host: 'localhost:3000',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(extraHeaders ?? {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('Inventory Management, Recipe Costing (BOM) & Auto Stock Deduction', () => {
  beforeEach(() => {
    resetLocalTenantFeatures();
    resetLocalInventoryState();
    resetLocalStaffState();
  });

  test('1. feature flag OFF returns 403 FEATURE_DISABLED on all inventory routes and skips order deductions safely', async () => {
    updateLocalTenantFeatures(SR, 'growth', { [INVENTORY_FLAG_KEY]: false });

    const r1 = await getInventory(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(r1.status).toBe(403);
    expect(((await r1.json()) as { code: string }).code).toBe('FEATURE_DISABLED');

    const r2 = await postInventory(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory`, 'POST', {
        name: 'Test Spice',
        unit: 'g',
        category: 'spices',
        currentStock: 100,
        parLevel: 50,
        unitCost: 1,
      }),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(r2.status).toBe(403);

    const r3 = await postAdjust(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory/inv_sr_paneer/adjust`, 'POST', {
        txType: 'purchase_restock',
        quantity: 2,
      }),
      { params: Promise.resolve({ restaurantId: SR, ingredientId: 'inv_sr_paneer' }) }
    );
    expect(r3.status).toBe(403);

    const r4 = await getRecipes(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory/recipes`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(r4.status).toBe(403);

    const r5 = await putRecipe(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory/recipes/item_sr_paneer_tikka`, 'PUT', {
        lines: [],
      }),
      { params: Promise.resolve({ restaurantId: SR, menuItemId: 'item_sr_paneer_tikka' }) }
    );
    expect(r5.status).toBe(403);

    const r6 = await getLedger(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory/ledger`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(r6.status).toBe(403);

    const beforePaneer = getLocalInventoryItemById(SR, 'inv_sr_paneer')!.currentStock;
    const ded = await applyLocalOrderInventoryDeductions({
      restaurantId: SR,
      orderId: 'ORD-FLAG-OFF-1',
      orderItems: [{ menuItemId: 'item_sr_paneer_tikka', qty: 3 }],
    });
    expect(ded.skipped).toBe(true);
    expect(getLocalInventoryItemById(SR, 'inv_sr_paneer')!.currentStock).toBe(beforePaneer);

    const cancelRes = await postCancelOrder(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/orders/ORD-FLAG-OFF-1/cancel`, 'POST'),
      { params: Promise.resolve({ restaurantId: SR, orderId: 'ORD-FLAG-OFF-1' }) }
    );
    expect(cancelRes.status).toBe(200);
  });

  test('2. precision milli-unit and paise recipe costing math with wasteFactorPercent and food cost bands', () => {
    const effMilli = computeEffectiveServingQtyMilli(0.16, 5);
    expect(effMilli).toBe(168); // 0.16 kg + 5% = 0.168 kg

    const linePaise = computeLineCostPaise(effMilli, 380);
    expect(linePaise).toBe(6384); // ₹63.84 exact

    const ingMap = new Map([
      ['ing_1', { id: 'ing_1', unitCost: 380 }],
      ['ing_2', { id: 'ing_2', unitCost: 240 }],
    ]);
    const totalPaise = computeRecipeCostPaise(
      [
        { inventoryItemId: 'ing_1', quantityPerServing: 0.16, wasteFactorPercent: 5 },
        { inventoryItemId: 'ing_2', quantityPerServing: 0.03, wasteFactorPercent: 0 },
      ],
      ingMap
    );
    expect(totalPaise).toBe(7104); // ₹63.84 + ₹7.20 = ₹71.04

    const ideal = computeFoodCostMetrics(265, totalPaise);
    expect(ideal.plateCost).toBe(71.04);
    expect(ideal.grossMarginAmount).toBe(193.96);
    expect(ideal.foodCostPercent).toBe(26.81);
    expect(ideal.band).toBe('ideal');

    const watch = computeFoodCostMetrics(200, 7000);
    expect(watch.foodCostPercent).toBe(35);
    expect(watch.band).toBe('watch');

    const high = computeFoodCostMetrics(150, 7500);
    expect(high.foodCostPercent).toBe(50);
    expect(high.band).toBe('high');
  });

  test('3. auto-deduction, clamping at 0, idempotent cancel restore, and auto-86 detection', async () => {
    const initialChicken = getLocalInventoryItemById(SR, 'inv_sr_chicken')!.currentStock;
    expect(initialChicken).toBe(2.1);

    // 2x Butter Chicken consumes 2 * 0.2 * 1.05 = 0.42 kg chicken
    const ded = await applyLocalOrderInventoryDeductions({
      restaurantId: SR,
      orderId: 'ORD-INV-TEST-1',
      orderItems: [{ menuItemId: 'item_sr_butter_chicken', qty: 2 }],
      actorName: 'Guest',
    });
    expect(ded.skipped).toBe(false);
    expect(ded.deductedCount).toBeGreaterThan(0);
    expect(getLocalInventoryItemById(SR, 'inv_sr_chicken')!.currentStock).toBe(1.68);

    // Duplicate deduction for same orderId is ignored (idempotent)
    const ded2 = await applyLocalOrderInventoryDeductions({
      restaurantId: SR,
      orderId: 'ORD-INV-TEST-1',
      orderItems: [{ menuItemId: 'item_sr_butter_chicken', qty: 2 }],
    });
    expect(ded2.skipped).toBe(true);
    expect(getLocalInventoryItemById(SR, 'inv_sr_chicken')!.currentStock).toBe(1.68);

    // Cancel restore once -> exact 2.1 kg restored
    const rst1 = await restoreLocalOrderInventoryOnCancel({
      restaurantId: SR,
      orderId: 'ORD-INV-TEST-1',
      actorName: 'Owner',
    });
    expect(rst1.skipped).toBe(false);
    expect(getLocalInventoryItemById(SR, 'inv_sr_chicken')!.currentStock).toBe(2.1);

    // Cancel restore second time -> MUST NOT double-restore
    const rst2 = await restoreLocalOrderInventoryOnCancel({
      restaurantId: SR,
      orderId: 'ORD-INV-TEST-1',
      actorName: 'Owner',
    });
    expect(rst2.skipped).toBe(true);
    expect(getLocalInventoryItemById(SR, 'inv_sr_chicken')!.currentStock).toBe(2.1);

    // Large order depletes chicken & clamps at 0, flagging auto-86 dish
    const bigDed = await applyLocalOrderInventoryDeductions({
      restaurantId: SR,
      orderId: 'ORD-INV-CLAMP-1',
      orderItems: [{ menuItemId: 'item_sr_butter_chicken', qty: 20 }],
    });
    expect(bigDed.skipped).toBe(false);
    expect(getLocalInventoryItemById(SR, 'inv_sr_chicken')!.currentStock).toBe(0);
    expect(bigDed.auto86MenuItemIds).toContain('item_sr_butter_chicken');

    const blocked = findAuto86MenuItemIds(
      [{ id: 'item_sr_butter_chicken', restaurantId: SR, inStock: true }],
      getLocalRecipes(SR),
      new Map(getLocalInventoryItems(SR).map((i) => [i.id, i]))
    );
    expect(blocked).toContain('item_sr_butter_chicken');
  });

  test('4. cross-tenant isolation (403 TENANT_SCOPE_VIOLATION) and RBAC chef read-only enforcement', async () => {
    // Cross-tenant PATCH ingredient
    const crossPatch = await patchIngredient(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory/inv_bc_beans`, 'PATCH', {
        name: 'Hijacked Beans',
      }),
      { params: Promise.resolve({ restaurantId: SR, ingredientId: 'inv_bc_beans' }) }
    );
    expect(crossPatch.status).toBe(403);
    expect(((await crossPatch.json()) as { code: string }).code).toBe('TENANT_SCOPE_VIOLATION');

    // Cross-tenant ingredient inside recipe PUT
    const crossRecipe = await putRecipe(
      makeReq(
        `http://localhost:3000/api/owner/tenants/${SR}/inventory/recipes/item_sr_paneer_tikka`,
        'PUT',
        { lines: [{ inventoryItemId: 'inv_bc_beans', quantityPerServing: 10, wasteFactorPercent: 0 }] }
      ),
      { params: Promise.resolve({ restaurantId: SR, menuItemId: 'item_sr_paneer_tikka' }) }
    );
    expect(crossRecipe.status).toBe(403);
    expect(((await crossRecipe.json()) as { code: string }).code).toBe('TENANT_SCOPE_VIOLATION');

    // Cross-tenant dish inside recipe PUT
    const crossDish = await putRecipe(
      makeReq(
        `http://localhost:3000/api/owner/tenants/${SR}/inventory/recipes/item_bc_cappuccino`,
        'PUT',
        { lines: [] }
      ),
      { params: Promise.resolve({ restaurantId: SR, menuItemId: 'item_bc_cappuccino' }) }
    );
    expect(crossDish.status).toBe(403);
    expect(((await crossDish.json()) as { code: string }).code).toBe('TENANT_SCOPE_VIOLATION');

    // Chef shift cookie: allowed GET inventory, denied POST adjust & PUT recipe
    const chefToken = signStaffShiftToken({
      staffId: CHEF_SR_ID,
      restaurantId: SR,
      role: 'chef',
      displayName: 'Chef Ravi Kumar',
    });
    const cookieHeader = `${getStaffShiftCookieName(SR)}=${encodeURIComponent(chefToken)}`;

    const chefGet = await getInventory(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory`, 'GET', undefined, {
        cookie: cookieHeader,
      }),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(chefGet.status).toBe(200);

    const chefAdjust = await postAdjust(
      makeReq(
        `http://localhost:3000/api/owner/tenants/${SR}/inventory/inv_sr_paneer/adjust`,
        'POST',
        { txType: 'purchase_restock', quantity: 5 },
        { cookie: cookieHeader }
      ),
      { params: Promise.resolve({ restaurantId: SR, ingredientId: 'inv_sr_paneer' }) }
    );
    expect(chefAdjust.status).toBe(403);
    expect(((await chefAdjust.json()) as { code: string }).code).toBe('INSUFFICIENT_STAFF_PERMISSION');

    const chefRecipePut = await putRecipe(
      makeReq(
        `http://localhost:3000/api/owner/tenants/${SR}/inventory/recipes/item_sr_paneer_tikka`,
        'PUT',
        { lines: [] },
        { cookie: cookieHeader }
      ),
      { params: Promise.resolve({ restaurantId: SR, menuItemId: 'item_sr_paneer_tikka' }) }
    );
    expect(chefRecipePut.status).toBe(403);

    // Ensure Brew & Crumb data stayed completely untouched
    expect(getLocalInventoryItemById(BC, 'inv_bc_beans')?.name).toBe('Arabica Espresso Beans');
  });

  test('5. soft-disable OFF -> ON preserves all SKUs, recipes, unit costs, and stock ledger rows', async () => {
    const itemsBefore = getLocalInventoryItems(SR);
    const recipesBefore = getLocalRecipes(SR);
    const txsBefore = getLocalInventoryTransactions(SR);

    updateLocalTenantFeatures(SR, 'growth', { [INVENTORY_FLAG_KEY]: false });
    const blockedRes = await getInventory(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(blockedRes.status).toBe(403);

    updateLocalTenantFeatures(SR, 'growth', { [INVENTORY_FLAG_KEY]: true });
    const restoredRes = await getInventory(
      makeReq(`http://localhost:3000/api/owner/tenants/${SR}/inventory`, 'GET'),
      { params: Promise.resolve({ restaurantId: SR }) }
    );
    expect(restoredRes.status).toBe(200);
    const json = (await restoredRes.json()) as { items: Array<{ id: string; unitCost: number }> };
    expect(json.items.length).toBe(itemsBefore.length);
    expect(getLocalRecipes(SR).length).toBe(recipesBefore.length);
    expect(getLocalInventoryTransactions(SR).length).toBe(txsBefore.length);
    expect(json.items.find((i) => i.id === 'inv_sr_paneer')?.unitCost).toBe(380);
  });
});
