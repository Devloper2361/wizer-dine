import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  assertTenantFeatureEnabled,
  isTenantFeatureEnabled,
  isValidTenantId,
  readServerSupabaseConfig,
} from '@/src/lib/featureGuard';
import {
  buildRecipeDishSummaries,
  classifyStockStatus,
  cleanTextInput,
  computeInventorySummary,
  computeOrderDeductions,
  enrichInventoryItems,
  findAuto86MenuItemIds,
  fromMilli,
  INVENTORY_FLAG_KEY,
  roundCost,
  roundQty,
  toMilli,
  type ValidatedInventoryItemInput,
} from '@/src/lib/inventoryShared';
import {
  assertStaffShiftPermission,
  resolveCloudOrLocalStaffActor,
} from '@/src/lib/staffRbac';
import {
  mapInventoryItemFromRow,
  mapInventoryTransactionFromRow,
  mapMenuItemRecipeFromRow,
  type InventoryItemRow,
  type InventoryTransactionRow,
  type MenuItemRecipeRow,
} from '@/src/lib/supabaseMappers';
import type {
  InventoryItem,
  InventoryStockStatus,
  InventoryTransaction,
  InventoryTxType,
  MenuItem,
  MenuItemRecipe,
  OrderItem,
  StaffPermission,
} from '@/src/types';

export * from '@/src/lib/inventoryShared';

const LOCAL_INVENTORY_ITEMS_KEY = '__thalideskLocalInventoryItems';
const LOCAL_INVENTORY_RECIPES_KEY = '__thalideskLocalInventoryRecipes';
const LOCAL_INVENTORY_TXS_KEY = '__thalideskLocalInventoryTxs';
const LOCAL_AUTO86_MENU_IDS_KEY = '__thalideskLocalAuto86MenuIds';

function getGlobalStore() {
  return globalThis as unknown as Record<string, unknown>;
}

function getLocalInventoryItemsMap(): Map<string, InventoryItem[]> {
  const g = getGlobalStore();
  if (!g[LOCAL_INVENTORY_ITEMS_KEY]) {
    const map = new Map<string, InventoryItem[]>();
    const seed = createSeedData();
    for (const item of seed.inventoryItems ?? []) {
      const list = map.get(item.restaurantId) ?? [];
      list.push({ ...item });
      map.set(item.restaurantId, list);
    }
    g[LOCAL_INVENTORY_ITEMS_KEY] = map;
  }
  return g[LOCAL_INVENTORY_ITEMS_KEY] as Map<string, InventoryItem[]>;
}

function getLocalRecipesMap(): Map<string, MenuItemRecipe[]> {
  const g = getGlobalStore();
  if (!g[LOCAL_INVENTORY_RECIPES_KEY]) {
    const map = new Map<string, MenuItemRecipe[]>();
    const seed = createSeedData();
    for (const r of seed.menuItemRecipes ?? []) {
      const list = map.get(r.restaurantId) ?? [];
      list.push({ ...r });
      map.set(r.restaurantId, list);
    }
    g[LOCAL_INVENTORY_RECIPES_KEY] = map;
  }
  return g[LOCAL_INVENTORY_RECIPES_KEY] as Map<string, MenuItemRecipe[]>;
}

function getLocalTransactionsMap(): Map<string, InventoryTransaction[]> {
  const g = getGlobalStore();
  if (!g[LOCAL_INVENTORY_TXS_KEY]) {
    const map = new Map<string, InventoryTransaction[]>();
    const seed = createSeedData();
    for (const tx of seed.inventoryTransactions ?? []) {
      const list = map.get(tx.restaurantId) ?? [];
      list.push({ ...tx });
      map.set(tx.restaurantId, list);
    }
    g[LOCAL_INVENTORY_TXS_KEY] = map;
  }
  return g[LOCAL_INVENTORY_TXS_KEY] as Map<string, InventoryTransaction[]>;
}

function getLocalAuto86Map(): Map<string, Set<string>> {
  const g = getGlobalStore();
  if (!g[LOCAL_AUTO86_MENU_IDS_KEY]) {
    g[LOCAL_AUTO86_MENU_IDS_KEY] = new Map<string, Set<string>>();
  }
  return g[LOCAL_AUTO86_MENU_IDS_KEY] as Map<string, Set<string>>;
}

export function resetLocalInventoryState(restaurantId?: string): void {
  const g = getGlobalStore();
  if (!restaurantId) {
    delete g[LOCAL_INVENTORY_ITEMS_KEY];
    delete g[LOCAL_INVENTORY_RECIPES_KEY];
    delete g[LOCAL_INVENTORY_TXS_KEY];
    delete g[LOCAL_AUTO86_MENU_IDS_KEY];
    return;
  }
  const seed = createSeedData();
  getLocalInventoryItemsMap().set(
    restaurantId,
    (seed.inventoryItems ?? []).filter((i) => i.restaurantId === restaurantId).map((i) => ({ ...i }))
  );
  getLocalRecipesMap().set(
    restaurantId,
    (seed.menuItemRecipes ?? []).filter((r) => r.restaurantId === restaurantId).map((r) => ({ ...r }))
  );
  getLocalTransactionsMap().set(
    restaurantId,
    (seed.inventoryTransactions ?? []).filter((t) => t.restaurantId === restaurantId).map((t) => ({ ...t }))
  );
  getLocalAuto86Map().delete(restaurantId);
}

export function getLocalInventoryItems(restaurantId: string): InventoryItem[] {
  const list = getLocalInventoryItemsMap().get(restaurantId) ?? [];
  return list.map((item) => ({ ...item }));
}

export function getLocalInventoryItemById(
  restaurantId: string,
  ingredientId: string
): InventoryItem | null {
  const list = getLocalInventoryItemsMap().get(restaurantId) ?? [];
  const found = list.find((i) => i.id === ingredientId);
  return found ? { ...found } : null;
}

export function findLocalInventoryItemAcrossTenants(
  ingredientId: string
): InventoryItem | null {
  for (const list of getLocalInventoryItemsMap().values()) {
    const found = list.find((i) => i.id === ingredientId);
    if (found) return { ...found };
  }
  return null;
}

export function getLocalRecipes(restaurantId: string): MenuItemRecipe[] {
  const list = getLocalRecipesMap().get(restaurantId) ?? [];
  return list.map((r) => ({ ...r }));
}

export function getLocalInventoryTransactions(
  restaurantId: string
): InventoryTransaction[] {
  const list = getLocalTransactionsMap().get(restaurantId) ?? [];
  return [...list]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((tx) => ({ ...tx }));
}

export function getLocalAuto86MenuItemIds(restaurantId: string): string[] {
  return [...(getLocalAuto86Map().get(restaurantId) ?? new Set<string>())];
}

function getLocalSeedMenuItems(restaurantId: string): MenuItem[] {
  const seed = createSeedData();
  return seed.menuItems.filter((m) => m.restaurantId === restaurantId);
}

export function buildLocalInventoryDashboardPayload(
  restaurantId: string,
  filters?: { search?: string; category?: string; status?: string }
) {
  const rawItems = getLocalInventoryItems(restaurantId);
  const recipes = getLocalRecipes(restaurantId);
  const txs = getLocalInventoryTransactions(restaurantId);
  const summary = computeInventorySummary(rawItems, txs);
  const enrichedAll = enrichInventoryItems(rawItems, recipes);
  const lowStockItems = enrichedAll.filter(
    (i) => i.isActive && (i.stockStatus === 'low_stock' || i.stockStatus === 'out_of_stock')
  );

  const search = (filters?.search ?? '').trim().toLowerCase();
  const category = (filters?.category ?? '').trim().toLowerCase();
  const status = (filters?.status ?? '').trim().toLowerCase() as InventoryStockStatus | 'all' | '';

  const items = enrichedAll.filter((item) => {
    if (category && category !== 'all' && item.category !== category) return false;
    if (status && status !== 'all' && item.stockStatus !== status) return false;
    if (search) {
      const hay = `${item.name} ${item.sku} ${item.supplierName} ${item.category}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return {
    summary,
    items,
    lowStockItems,
    auto86MenuItemIds: getLocalAuto86MenuItemIds(restaurantId),
  };
}

export function createLocalInventoryItem(
  restaurantId: string,
  input: ValidatedInventoryItemInput,
  actorName: string
): InventoryItem {
  const now = new Date().toISOString();
  const item: InventoryItem = {
    id: `inv_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId,
    name: input.name,
    sku: input.sku,
    category: input.category,
    unit: input.unit,
    currentStock: roundQty(input.currentStock),
    parLevel: roundQty(input.parLevel),
    unitCost: roundCost(input.unitCost),
    supplierName: input.supplierName,
    auto86MenuItems: Boolean(input.auto86MenuItems),
    isActive: input.isActive !== false,
    createdAt: now,
    updatedAt: now,
  };

  const map = getLocalInventoryItemsMap();
  const list = map.get(restaurantId) ?? [];
  list.push(item);
  map.set(restaurantId, list);

  if (item.currentStock > 0) {
    const txMap = getLocalTransactionsMap();
    const txList = txMap.get(restaurantId) ?? [];
    txList.unshift({
      id: `itx_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      restaurantId,
      inventoryItemId: item.id,
      orderId: null,
      txType: 'manual_adjustment',
      quantityDelta: item.currentStock,
      stockAfter: item.currentStock,
      unitCostSnapshot: item.unitCost,
      note: 'Opening stock',
      actorName: cleanTextInput(actorName, 80) || 'Owner',
      createdAt: now,
    });
    txMap.set(restaurantId, txList);
  }

  return { ...item };
}

export function updateLocalInventoryItem(
  restaurantId: string,
  ingredientId: string,
  patch: Partial<ValidatedInventoryItemInput>
):
  | { ok: true; item: InventoryItem }
  | { ok: false; code: 'NOT_FOUND' | 'TENANT_SCOPE_VIOLATION'; error: string } {
  const map = getLocalInventoryItemsMap();
  const list = map.get(restaurantId) ?? [];
  const idx = list.findIndex((i) => i.id === ingredientId);
  if (idx === -1) {
    const cross = findLocalInventoryItemAcrossTenants(ingredientId);
    if (cross) {
      return {
        ok: false,
        code: 'TENANT_SCOPE_VIOLATION',
        error: 'Ingredient belongs to another restaurant.',
      };
    }
    return { ok: false, code: 'NOT_FOUND', error: 'Ingredient not found.' };
  }

  const prev = list[idx];
  const updated: InventoryItem = {
    ...prev,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.sku !== undefined ? { sku: patch.sku } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
    ...(patch.parLevel !== undefined ? { parLevel: roundQty(patch.parLevel) } : {}),
    ...(patch.unitCost !== undefined ? { unitCost: roundCost(patch.unitCost) } : {}),
    ...(patch.supplierName !== undefined ? { supplierName: patch.supplierName } : {}),
    ...(patch.auto86MenuItems !== undefined ? { auto86MenuItems: Boolean(patch.auto86MenuItems) } : {}),
    ...(patch.isActive !== undefined ? { isActive: Boolean(patch.isActive) } : {}),
    updatedAt: new Date().toISOString(),
  };
  list[idx] = updated;
  map.set(restaurantId, list);
  return { ok: true, item: { ...updated } };
}

export function deleteOrDeactivateLocalInventoryItem(
  restaurantId: string,
  ingredientId: string
):
  | { ok: true; action: 'deleted' | 'deactivated'; item?: InventoryItem }
  | { ok: false; code: 'NOT_FOUND' | 'TENANT_SCOPE_VIOLATION'; error: string } {
  const map = getLocalInventoryItemsMap();
  const list = map.get(restaurantId) ?? [];
  const idx = list.findIndex((i) => i.id === ingredientId);
  if (idx === -1) {
    const cross = findLocalInventoryItemAcrossTenants(ingredientId);
    if (cross) {
      return {
        ok: false,
        code: 'TENANT_SCOPE_VIOLATION',
        error: 'Ingredient belongs to another restaurant.',
      };
    }
    return { ok: false, code: 'NOT_FOUND', error: 'Ingredient not found.' };
  }

  const recipes = getLocalRecipesMap().get(restaurantId) ?? [];
  const txs = getLocalTransactionsMap().get(restaurantId) ?? [];
  const referenced =
    recipes.some((r) => r.inventoryItemId === ingredientId) ||
    txs.some((t) => t.inventoryItemId === ingredientId);

  if (referenced) {
    const updated: InventoryItem = {
      ...list[idx],
      isActive: false,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    map.set(restaurantId, list);
    return { ok: true, action: 'deactivated', item: { ...updated } };
  }

  list.splice(idx, 1);
  map.set(restaurantId, list);
  return { ok: true, action: 'deleted' };
}

export function adjustLocalInventoryStock(params: {
  restaurantId: string;
  ingredientId: string;
  txType: 'purchase_restock' | 'wastage' | 'manual_adjustment';
  quantityDelta: number;
  unitCost?: number;
  note?: string;
  actorName: string;
  menuDynamicEnabled?: boolean;
}):
  | {
      ok: true;
      item: InventoryItem;
      transaction: InventoryTransaction;
      clamped: boolean;
      auto86MenuItemIds: string[];
    }
  | { ok: false; code: 'NOT_FOUND' | 'TENANT_SCOPE_VIOLATION'; error: string } {
  const map = getLocalInventoryItemsMap();
  const list = map.get(params.restaurantId) ?? [];
  const idx = list.findIndex((i) => i.id === params.ingredientId);
  if (idx === -1) {
    const cross = findLocalInventoryItemAcrossTenants(params.ingredientId);
    if (cross) {
      return {
        ok: false,
        code: 'TENANT_SCOPE_VIOLATION',
        error: 'Ingredient belongs to another restaurant.',
      };
    }
    return { ok: false, code: 'NOT_FOUND', error: 'Ingredient not found.' };
  }

  const prev = list[idx];
  const rawAfterMilli = toMilli(prev.currentStock) + toMilli(params.quantityDelta);
  const clamped = rawAfterMilli < 0;
  const nextStock = fromMilli(Math.max(0, rawAfterMilli));
  const effectiveDelta = fromMilli(toMilli(nextStock) - toMilli(prev.currentStock));
  const nextUnitCost =
    params.unitCost !== undefined && params.unitCost >= 0
      ? roundCost(params.unitCost)
      : prev.unitCost;
  const now = new Date().toISOString();

  const updated: InventoryItem = {
    ...prev,
    currentStock: nextStock,
    unitCost: nextUnitCost,
    updatedAt: now,
  };
  list[idx] = updated;
  map.set(params.restaurantId, list);

  const noteBase = cleanTextInput(params.note ?? '', 200);
  const note = clamped
    ? [noteBase || 'Stock adjusted', `Clamped at 0 (requested delta ${params.quantityDelta})`]
        .join(' — ')
        .slice(0, 240)
    : noteBase;

  const tx: InventoryTransaction = {
    id: `itx_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId: params.restaurantId,
    inventoryItemId: updated.id,
    orderId: null,
    txType: params.txType,
    quantityDelta: effectiveDelta,
    stockAfter: nextStock,
    unitCostSnapshot: nextUnitCost,
    note,
    actorName: cleanTextInput(params.actorName, 80) || 'Owner',
    createdAt: now,
  };

  const txMap = getLocalTransactionsMap();
  const txList = txMap.get(params.restaurantId) ?? [];
  txList.unshift(tx);
  txMap.set(params.restaurantId, txList);

  const auto86Ids = syncLocalAuto86(params.restaurantId, Boolean(params.menuDynamicEnabled));

  return {
    ok: true,
    item: { ...updated },
    transaction: { ...tx },
    clamped,
    auto86MenuItemIds: auto86Ids,
  };
}

function syncLocalAuto86(restaurantId: string, menuDynamicEnabled: boolean): string[] {
  const auto86Map = getLocalAuto86Map();
  if (!menuDynamicEnabled) {
    return [...(auto86Map.get(restaurantId) ?? new Set<string>())];
  }
  const items = getLocalInventoryItems(restaurantId);
  const byId = new Map(items.map((i) => [i.id, i]));
  const recipes = getLocalRecipes(restaurantId);
  const menuItems = getLocalSeedMenuItems(restaurantId);
  const blocked = findAuto86MenuItemIds(menuItems, recipes, byId);
  auto86Map.set(restaurantId, new Set(blocked));
  return blocked;
}

export function replaceLocalDishRecipe(
  restaurantId: string,
  menuItemId: string,
  lines: Array<{
    inventoryItemId: string;
    quantityPerServing: number;
    wasteFactorPercent: number;
  }>
):
  | { ok: true; dish: ReturnType<typeof buildRecipeDishSummaries>[number] }
  | { ok: false; code: 'NOT_FOUND' | 'TENANT_SCOPE_VIOLATION'; error: string } {
  const seed = createSeedData();
  const dish = seed.menuItems.find((m) => m.id === menuItemId);
  if (!dish) {
    return { ok: false, code: 'NOT_FOUND', error: 'Menu item not found.' };
  }
  if (dish.restaurantId !== restaurantId) {
    return {
      ok: false,
      code: 'TENANT_SCOPE_VIOLATION',
      error: 'Menu item belongs to another restaurant.',
    };
  }

  const tenantItems = getLocalInventoryItemsMap().get(restaurantId) ?? [];
  const tenantIds = new Set(tenantItems.map((i) => i.id));
  for (const line of lines) {
    if (!tenantIds.has(line.inventoryItemId)) {
      const cross = findLocalInventoryItemAcrossTenants(line.inventoryItemId);
      if (cross) {
        return {
          ok: false,
          code: 'TENANT_SCOPE_VIOLATION',
          error: 'One or more ingredients belong to another restaurant.',
        };
      }
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Ingredient ${line.inventoryItemId} was not found.`,
      };
    }
  }

  const now = new Date().toISOString();
  const recipeMap = getLocalRecipesMap();
  const existing = (recipeMap.get(restaurantId) ?? []).filter(
    (r) => r.menuItemId !== menuItemId
  );
  const nextLines: MenuItemRecipe[] = lines.map((line) => ({
    id: `rcp_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    restaurantId,
    menuItemId,
    inventoryItemId: line.inventoryItemId,
    quantityPerServing: roundQty(line.quantityPerServing),
    wasteFactorPercent: Math.round(line.wasteFactorPercent * 100) / 100,
    updatedAt: now,
  }));
  recipeMap.set(restaurantId, [...existing, ...nextLines]);

  const summaries = buildRecipeDishSummaries(
    [dish],
    recipeMap.get(restaurantId) ?? [],
    tenantItems
  );
  return { ok: true, dish: summaries[0] };
}

export async function applyLocalOrderInventoryDeductions(params: {
  restaurantId: string;
  orderId: string;
  orderItems: ReadonlyArray<Pick<OrderItem, 'menuItemId' | 'qty'>>;
  actorName?: string;
}): Promise<{
  skipped: boolean;
  reason?: string;
  deductedCount: number;
  auto86MenuItemIds: string[];
}> {
  const enabled = await isTenantFeatureEnabled(params.restaurantId, INVENTORY_FLAG_KEY);
  if (!enabled) {
    return { skipped: true, reason: 'flag_off', deductedCount: 0, auto86MenuItemIds: [] };
  }

  const txMap = getLocalTransactionsMap();
  const txList = txMap.get(params.restaurantId) ?? [];
  const alreadyDeducted = txList.some(
    (t) => t.orderId === params.orderId && t.txType === 'order_deduction'
  );
  if (alreadyDeducted) {
    return { skipped: true, reason: 'already_deducted', deductedCount: 0, auto86MenuItemIds: [] };
  }

  const recipes = getLocalRecipesMap().get(params.restaurantId) ?? [];
  if (recipes.length === 0 || params.orderItems.length === 0) {
    return { skipped: true, reason: 'no_recipes', deductedCount: 0, auto86MenuItemIds: [] };
  }

  const recipesByDish = new Map<string, MenuItemRecipe[]>();
  for (const r of recipes) {
    const arr = recipesByDish.get(r.menuItemId);
    if (arr) arr.push(r);
    else recipesByDish.set(r.menuItemId, [r]);
  }

  const deductionsMilli = computeOrderDeductions(params.orderItems, recipesByDish);
  if (deductionsMilli.size === 0) {
    return { skipped: true, reason: 'no_matched_recipes', deductedCount: 0, auto86MenuItemIds: [] };
  }

  const itemMap = getLocalInventoryItemsMap();
  const items = itemMap.get(params.restaurantId) ?? [];
  const now = new Date().toISOString();
  let deductedCount = 0;

  for (const [ingredientId, reqMilli] of deductionsMilli.entries()) {
    const idx = items.findIndex((i) => i.id === ingredientId);
    if (idx === -1 || reqMilli <= 0) continue;
    const ing = items[idx];
    const beforeMilli = toMilli(ing.currentStock);
    const rawAfterMilli = beforeMilli - reqMilli;
    const clamped = rawAfterMilli < 0;
    const nextStock = fromMilli(Math.max(0, rawAfterMilli));
    const appliedDelta = -fromMilli(reqMilli);

    items[idx] = {
      ...ing,
      currentStock: nextStock,
      updatedAt: now,
    };

    txList.unshift({
      id: `itx_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      restaurantId: params.restaurantId,
      inventoryItemId: ing.id,
      orderId: params.orderId,
      txType: 'order_deduction',
      quantityDelta: appliedDelta,
      stockAfter: nextStock,
      unitCostSnapshot: ing.unitCost,
      note: clamped
        ? `Order ${params.orderId} deduction (shortfall clamped at 0)`
        : `Order ${params.orderId} deduction`,
      actorName: cleanTextInput(params.actorName ?? 'System', 80) || 'System',
      createdAt: now,
    });
    deductedCount += 1;
  }

  itemMap.set(params.restaurantId, items);
  txMap.set(params.restaurantId, txList);

  const menuDynamicEnabled = await isTenantFeatureEnabled(params.restaurantId, 'menu_dynamic');
  const auto86MenuItemIds = syncLocalAuto86(params.restaurantId, menuDynamicEnabled);

  return { skipped: false, deductedCount, auto86MenuItemIds };
}

export async function restoreLocalOrderInventoryOnCancel(params: {
  restaurantId: string;
  orderId: string;
  actorName?: string;
}): Promise<{
  skipped: boolean;
  reason?: string;
  restoredCount: number;
  auto86MenuItemIds: string[];
}> {
  const enabled = await isTenantFeatureEnabled(params.restaurantId, INVENTORY_FLAG_KEY);
  if (!enabled) {
    return { skipped: true, reason: 'flag_off', restoredCount: 0, auto86MenuItemIds: [] };
  }

  const txMap = getLocalTransactionsMap();
  const txList = txMap.get(params.restaurantId) ?? [];
  const alreadyRestored = txList.some(
    (t) => t.orderId === params.orderId && t.txType === 'order_cancel_restore'
  );
  if (alreadyRestored) {
    return { skipped: true, reason: 'already_restored', restoredCount: 0, auto86MenuItemIds: [] };
  }

  const deductions = txList.filter(
    (t) => t.orderId === params.orderId && t.txType === 'order_deduction'
  );
  if (deductions.length === 0) {
    return { skipped: true, reason: 'no_deductions_found', restoredCount: 0, auto86MenuItemIds: [] };
  }

  const itemMap = getLocalInventoryItemsMap();
  const items = itemMap.get(params.restaurantId) ?? [];
  const now = new Date().toISOString();
  let restoredCount = 0;

  for (const ded of deductions) {
    const idx = items.findIndex((i) => i.id === ded.inventoryItemId);
    if (idx === -1) continue;
    const ing = items[idx];
    const restoreQtyMilli = Math.abs(toMilli(ded.quantityDelta));
    if (restoreQtyMilli <= 0) continue;
    const nextStock = fromMilli(toMilli(ing.currentStock) + restoreQtyMilli);

    items[idx] = {
      ...ing,
      currentStock: nextStock,
      updatedAt: now,
    };

    txList.unshift({
      id: `itx_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      restaurantId: params.restaurantId,
      inventoryItemId: ing.id,
      orderId: params.orderId,
      txType: 'order_cancel_restore',
      quantityDelta: fromMilli(restoreQtyMilli),
      stockAfter: nextStock,
      unitCostSnapshot: ded.unitCostSnapshot,
      note: `Restored from cancelled order ${params.orderId}`,
      actorName: cleanTextInput(params.actorName ?? 'System', 80) || 'System',
      createdAt: now,
    });
    restoredCount += 1;
  }

  itemMap.set(params.restaurantId, items);
  txMap.set(params.restaurantId, txList);

  const menuDynamicEnabled = await isTenantFeatureEnabled(params.restaurantId, 'menu_dynamic');
  const auto86MenuItemIds = syncLocalAuto86(params.restaurantId, menuDynamicEnabled);

  return { skipped: false, restoredCount, auto86MenuItemIds };
}

function getCloudWriteClient(fallbackClient?: SupabaseClient): SupabaseClient | null {
  const cfg = readServerSupabaseConfig();
  if (!cfg) return fallbackClient ?? null;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return createClient(cfg.url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return fallbackClient ?? null;
}

export async function applyCloudOrderInventoryDeductions(params: {
  supabase?: SupabaseClient;
  restaurantId: string;
  orderId: string;
  orderItems: ReadonlyArray<Pick<OrderItem, 'menuItemId' | 'qty'>>;
  actorName?: string;
}): Promise<{ skipped: boolean; deductedCount: number; auto86MenuItemIds: string[] }> {
  const enabled = await isTenantFeatureEnabled(params.restaurantId, INVENTORY_FLAG_KEY);
  if (!enabled) return { skipped: true, deductedCount: 0, auto86MenuItemIds: [] };

  const client = getCloudWriteClient(params.supabase);
  if (!client) return { skipped: true, deductedCount: 0, auto86MenuItemIds: [] };

  const { data: existingTx } = await client
    .from('inventory_transactions')
    .select('id')
    .eq('restaurant_id', params.restaurantId)
    .eq('order_id', params.orderId)
    .eq('tx_type', 'order_deduction')
    .limit(1);
  if (existingTx && existingTx.length > 0) {
    return { skipped: true, deductedCount: 0, auto86MenuItemIds: [] };
  }

  const { data: recipeRows } = await client
    .from('menu_item_recipes')
    .select('*')
    .eq('restaurant_id', params.restaurantId);
  const recipes = ((recipeRows ?? []) as MenuItemRecipeRow[]).map(mapMenuItemRecipeFromRow);
  if (recipes.length === 0) {
    return { skipped: true, deductedCount: 0, auto86MenuItemIds: [] };
  }

  const recipesByDish = new Map<string, MenuItemRecipe[]>();
  for (const r of recipes) {
    const arr = recipesByDish.get(r.menuItemId);
    if (arr) arr.push(r);
    else recipesByDish.set(r.menuItemId, [r]);
  }
  const deductionsMilli = computeOrderDeductions(params.orderItems, recipesByDish);
  if (deductionsMilli.size === 0) {
    return { skipped: true, deductedCount: 0, auto86MenuItemIds: [] };
  }

  const ingIds = [...deductionsMilli.keys()];
  const { data: ingRows } = await client
    .from('inventory_items')
    .select('*')
    .eq('restaurant_id', params.restaurantId)
    .in('id', ingIds);
  const items = ((ingRows ?? []) as InventoryItemRow[]).map(mapInventoryItemFromRow);

  const now = new Date().toISOString();
  let deductedCount = 0;
  for (const ing of items) {
    const reqMilli = deductionsMilli.get(ing.id) ?? 0;
    if (reqMilli <= 0) continue;
    const rawAfterMilli = toMilli(ing.currentStock) - reqMilli;
    const clamped = rawAfterMilli < 0;
    const nextStock = fromMilli(Math.max(0, rawAfterMilli));
    await client
      .from('inventory_items')
      .update({ current_stock: nextStock, updated_at: now })
      .eq('id', ing.id)
      .eq('restaurant_id', params.restaurantId);

    await client.from('inventory_transactions').insert({
      id: `itx_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      restaurant_id: params.restaurantId,
      inventory_item_id: ing.id,
      order_id: params.orderId,
      tx_type: 'order_deduction',
      quantity_delta: -fromMilli(reqMilli),
      stock_after: nextStock,
      unit_cost_snapshot: ing.unitCost,
      note: clamped
        ? `Order ${params.orderId} deduction (shortfall clamped at 0)`
        : `Order ${params.orderId} deduction`,
      actor_name: cleanTextInput(params.actorName ?? 'System', 80) || 'System',
      created_at: now,
    });
    deductedCount += 1;
  }

  let auto86MenuItemIds: string[] = [];
  const menuDynamicEnabled = await isTenantFeatureEnabled(params.restaurantId, 'menu_dynamic');
  if (menuDynamicEnabled) {
    const [{ data: allIngRows }, { data: menuRows }] = await Promise.all([
      client.from('inventory_items').select('*').eq('restaurant_id', params.restaurantId),
      client.from('menu_items').select('id, restaurant_id, in_stock').eq('restaurant_id', params.restaurantId),
    ]);
    const allIngs = ((allIngRows ?? []) as InventoryItemRow[]).map(mapInventoryItemFromRow);
    const byId = new Map(allIngs.map((i) => [i.id, i]));
    const simpleMenu = (menuRows ?? []).map((m) => ({
      id: String((m as Record<string, unknown>).id),
      restaurantId: String((m as Record<string, unknown>).restaurant_id),
      inStock: Boolean((m as Record<string, unknown>).in_stock),
    }));
    auto86MenuItemIds = findAuto86MenuItemIds(simpleMenu, recipes, byId);
    if (auto86MenuItemIds.length > 0) {
      await client
        .from('menu_items')
        .update({ in_stock: false })
        .eq('restaurant_id', params.restaurantId)
        .in('id', auto86MenuItemIds);
    }
  }

  return { skipped: false, deductedCount, auto86MenuItemIds };
}

export async function restoreCloudOrderInventoryOnCancel(params: {
  supabase?: SupabaseClient;
  restaurantId: string;
  orderId: string;
  actorName?: string;
}): Promise<{ skipped: boolean; restoredCount: number }> {
  const enabled = await isTenantFeatureEnabled(params.restaurantId, INVENTORY_FLAG_KEY);
  if (!enabled) return { skipped: true, restoredCount: 0 };

  const client = getCloudWriteClient(params.supabase);
  if (!client) return { skipped: true, restoredCount: 0 };

  const { data: existingRestores } = await client
    .from('inventory_transactions')
    .select('id')
    .eq('restaurant_id', params.restaurantId)
    .eq('order_id', params.orderId)
    .eq('tx_type', 'order_cancel_restore')
    .limit(1);
  if (existingRestores && existingRestores.length > 0) {
    return { skipped: true, restoredCount: 0 };
  }

  const { data: deductionRows } = await client
    .from('inventory_transactions')
    .select('*')
    .eq('restaurant_id', params.restaurantId)
    .eq('order_id', params.orderId)
    .eq('tx_type', 'order_deduction');
  const deductions = ((deductionRows ?? []) as InventoryTransactionRow[]).map(
    mapInventoryTransactionFromRow
  );
  if (deductions.length === 0) return { skipped: true, restoredCount: 0 };

  const now = new Date().toISOString();
  let restoredCount = 0;
  for (const ded of deductions) {
    const restoreQtyMilli = Math.abs(toMilli(ded.quantityDelta));
    if (restoreQtyMilli <= 0) continue;
    const { data: ingRow } = await client
      .from('inventory_items')
      .select('id, current_stock')
      .eq('id', ded.inventoryItemId)
      .eq('restaurant_id', params.restaurantId)
      .maybeSingle();
    if (!ingRow) continue;
    const nextStock = fromMilli(
      toMilli(Number((ingRow as Record<string, unknown>).current_stock ?? 0)) + restoreQtyMilli
    );
    await client
      .from('inventory_items')
      .update({ current_stock: nextStock, updated_at: now })
      .eq('id', ded.inventoryItemId)
      .eq('restaurant_id', params.restaurantId);
    await client.from('inventory_transactions').insert({
      id: `itx_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      restaurant_id: params.restaurantId,
      inventory_item_id: ded.inventoryItemId,
      order_id: params.orderId,
      tx_type: 'order_cancel_restore',
      quantity_delta: fromMilli(restoreQtyMilli),
      stock_after: nextStock,
      unit_cost_snapshot: ded.unitCostSnapshot,
      note: `Restored from cancelled order ${params.orderId}`,
      actor_name: cleanTextInput(params.actorName ?? 'System', 80) || 'System',
      created_at: now,
    });
    restoredCount += 1;
  }

  return { skipped: false, restoredCount };
}

export async function authorizeInventoryRequest(
  req: Request,
  restaurantId: string,
  requiredPermission: StaffPermission
): Promise<
  | {
      ok: true;
      mode: 'local' | 'supabase';
      actorName: string;
      actorRole: string;
    }
  | { ok: false; response: NextResponse }
> {
  if (!isValidTenantId(restaurantId)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid restaurant ID.', code: 'INVALID_TENANT_ID' },
        { status: 400 }
      ),
    };
  }

  const flagCheck = await assertTenantFeatureEnabled(restaurantId, INVENTORY_FLAG_KEY);
  if (!flagCheck.allowed) {
    return { ok: false, response: flagCheck.response };
  }

  const actor = await resolveCloudOrLocalStaffActor(req, restaurantId);
  if (!actor.ok) {
    return { ok: false, response: actor.response };
  }

  const shiftCheck = await assertStaffShiftPermission(req, restaurantId, requiredPermission, {
    resource: 'inventory',
  });
  if (!shiftCheck.allowed) {
    return { ok: false, response: shiftCheck.response };
  }

  return {
    ok: true,
    mode: actor.mode,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
  };
}

export function createCloudAuthedSupabase(req: Request): SupabaseClient | null {
  const cfg = readServerSupabaseConfig();
  if (!cfg) return null;
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(bearer ? { global: { headers: { Authorization: `Bearer ${bearer}` } } } : {}),
  });
}

export function buildLocalLedgerEntries(
  restaurantId: string,
  filters?: { ingredientId?: string; txType?: InventoryTxType | 'all' | ''; limit?: number }
) {
  const items = getLocalInventoryItems(restaurantId);
  const byId = new Map(items.map((i) => [i.id, i]));
  const limit = Math.max(1, Math.min(200, Math.floor(filters?.limit ?? 50) || 50));
  return getLocalInventoryTransactions(restaurantId)
    .filter((tx) => {
      if (filters?.ingredientId && tx.inventoryItemId !== filters.ingredientId) return false;
      if (filters?.txType && filters.txType !== 'all' && tx.txType !== filters.txType) return false;
      return true;
    })
    .slice(0, limit)
    .map((tx) => {
      const ing = byId.get(tx.inventoryItemId);
      return {
        ...tx,
        ingredientName: ing?.name ?? 'Archived Ingredient',
        ingredientUnit: ing?.unit ?? 'pcs',
        ingredientSku: ing?.sku ?? '',
      };
    });
}

export function buildLocalRecipeSummaries(restaurantId: string) {
  const menuItems = getLocalSeedMenuItems(restaurantId);
  const recipes = getLocalRecipes(restaurantId);
  const inventoryItems = getLocalInventoryItems(restaurantId);
  const auto86Ids = new Set(getLocalAuto86MenuItemIds(restaurantId));
  return buildRecipeDishSummaries(menuItems, recipes, inventoryItems).map((dish) => ({
    ...dish,
    inStock: auto86Ids.has(dish.menuItemId) ? false : dish.inStock,
    stockStatus: classifyStockStatus(dish.servingsAvailable ?? 10, 2),
  }));
}
