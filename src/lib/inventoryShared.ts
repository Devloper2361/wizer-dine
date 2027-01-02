import type {
  FoodCostBand,
  FoodCostMetrics,
  InventoryCategory,
  InventoryItem,
  InventoryItemWithMeta,
  InventoryStockStatus,
  InventorySummary,
  InventoryTransaction,
  InventoryUnit,
  MenuItem,
  MenuItemRecipe,
  OrderItem,
  RecipeDishSummary,
  RecipeLineWithMeta,
} from '@/src/types';

export const INVENTORY_FLAG_KEY = 'inventory_recipes' as const;
export const INVENTORY_PARENT_FLAG_KEY = 'inventory_basic' as const;

export const INVENTORY_CATEGORIES: readonly InventoryCategory[] = [
  'produce',
  'dairy',
  'spices',
  'protein',
  'bakery',
  'beverage',
  'packaging',
  'other',
] as const;

export const INVENTORY_CATEGORY_LABELS: Record<InventoryCategory, string> = {
  produce: 'Produce',
  dairy: 'Dairy',
  spices: 'Spices',
  protein: 'Protein',
  bakery: 'Bakery',
  beverage: 'Beverage',
  packaging: 'Packaging',
  other: 'Other',
};

export const INVENTORY_UNITS: readonly InventoryUnit[] = [
  'g',
  'kg',
  'ml',
  'l',
  'pcs',
] as const;

export const INVENTORY_TX_TYPES = [
  'purchase_restock',
  'order_deduction',
  'order_cancel_restore',
  'wastage',
  'manual_adjustment',
] as const;

export const INVENTORY_TX_TYPE_LABELS: Record<InventoryTransaction['txType'], string> = {
  purchase_restock: 'Restock',
  order_deduction: 'Order Deduction',
  order_cancel_restore: 'Cancel Restore',
  wastage: 'Wastage',
  manual_adjustment: 'Adjustment',
};

export const MAX_WASTE_FACTOR_PERCENT = 50;
export const MAX_RECIPE_LINES_PER_DISH = 60;
const MILLI_SCALE = 1000;
const PAISE_SCALE = 100;

export function toMilli(qty: number): number {
  if (!Number.isFinite(qty)) return 0;
  return Math.round(qty * MILLI_SCALE);
}

export function fromMilli(milli: number): number {
  if (!Number.isFinite(milli)) return 0;
  return Math.round(milli) / MILLI_SCALE;
}

export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * PAISE_SCALE);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / PAISE_SCALE;
}

export function roundQty(qty: number): number {
  return fromMilli(toMilli(qty));
}

export function roundCost(cost: number): number {
  if (!Number.isFinite(cost)) return 0;
  return Math.round(cost * 10000) / 10000;
}

export function cleanTextInput(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function isValidInventoryCategory(value: unknown): value is InventoryCategory {
  return (
    typeof value === 'string' &&
    (INVENTORY_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isValidInventoryUnit(value: unknown): value is InventoryUnit {
  return (
    typeof value === 'string' &&
    (INVENTORY_UNITS as readonly string[]).includes(value)
  );
}

export function classifyStockStatus(
  currentStock: number,
  parLevel: number
): InventoryStockStatus {
  const stockMilli = toMilli(currentStock);
  const parMilli = toMilli(Math.max(0, parLevel));
  if (stockMilli <= 0) return 'out_of_stock';
  if (stockMilli <= parMilli) return 'low_stock';
  return 'healthy';
}

export function computeEffectiveServingQtyMilli(
  qtyPerServing: number,
  wasteFactorPercent: number = 0
): number {
  const safeQty = Math.max(0, Number(qtyPerServing) || 0);
  const safeWaste = Math.max(0, Math.min(MAX_WASTE_FACTOR_PERCENT, Number(wasteFactorPercent) || 0));
  return Math.round(safeQty * MILLI_SCALE * (1 + safeWaste / 100));
}

export function computeLineCostPaise(
  effectiveQtyMilli: number,
  unitCost: number
): number {
  const safeMilli = Math.max(0, Number(effectiveQtyMilli) || 0);
  const safeCost = Math.max(0, Number(unitCost) || 0);
  // cost in ₹ = (safeMilli / 1000) * safeCost -> paise = safeMilli * safeCost / 10
  return Math.round((safeMilli * safeCost) / 10);
}

export function computeRecipeCostPaise(
  recipeLines: ReadonlyArray<Pick<MenuItemRecipe, 'inventoryItemId' | 'quantityPerServing' | 'wasteFactorPercent'>>,
  inventoryById: ReadonlyMap<string, Pick<InventoryItem, 'id' | 'unitCost'>>
): number {
  let totalPaise = 0;
  for (const line of recipeLines) {
    const ing = inventoryById.get(line.inventoryItemId);
    if (!ing) continue;
    const effMilli = computeEffectiveServingQtyMilli(
      line.quantityPerServing,
      line.wasteFactorPercent
    );
    totalPaise += computeLineCostPaise(effMilli, ing.unitCost);
  }
  return Math.max(0, Math.round(totalPaise));
}

export function computeFoodCostMetrics(
  sellingPrice: number,
  plateCostPaise: number
): FoodCostMetrics {
  const pricePaise = Math.max(0, toPaise(Number(sellingPrice) || 0));
  const safeCostPaise = Math.max(0, Math.round(plateCostPaise));
  const marginPaise = pricePaise - safeCostPaise;

  const foodCostPercent =
    pricePaise > 0
      ? Math.round((safeCostPaise / pricePaise) * 10000) / 100
      : 0;
  const marginPercent =
    pricePaise > 0
      ? Math.round((marginPaise / pricePaise) * 10000) / 100
      : 0;

  let band: FoodCostBand = 'ideal';
  if (foodCostPercent > 40) band = 'high';
  else if (foodCostPercent > 30) band = 'watch';

  return {
    plateCost: fromPaise(safeCostPaise),
    grossMarginAmount: fromPaise(marginPaise),
    foodCostPercent,
    marginPercent,
    band,
  };
}

export function computeOrderDeductions(
  orderItems: ReadonlyArray<Pick<OrderItem, 'menuItemId' | 'qty'>>,
  recipesByMenuItemId: ReadonlyMap<string, ReadonlyArray<Pick<MenuItemRecipe, 'inventoryItemId' | 'quantityPerServing' | 'wasteFactorPercent'>>>
): Map<string, number> {
  const totalsMilli = new Map<string, number>();
  for (const item of orderItems) {
    const qty = Math.max(0, Math.floor(Number(item.qty) || 0));
    if (qty <= 0) continue;
    const recipe = recipesByMenuItemId.get(item.menuItemId);
    if (!recipe || recipe.length === 0) continue;
    for (const line of recipe) {
      const perServingMilli = computeEffectiveServingQtyMilli(
        line.quantityPerServing,
        line.wasteFactorPercent
      );
      if (perServingMilli <= 0) continue;
      const prev = totalsMilli.get(line.inventoryItemId) ?? 0;
      totalsMilli.set(line.inventoryItemId, prev + perServingMilli * qty);
    }
  }
  return totalsMilli;
}

export function findAuto86MenuItemIds(
  menuItems: ReadonlyArray<Pick<MenuItem, 'id' | 'restaurantId' | 'inStock'>>,
  recipes: ReadonlyArray<Pick<MenuItemRecipe, 'restaurantId' | 'menuItemId' | 'inventoryItemId' | 'quantityPerServing' | 'wasteFactorPercent'>>,
  inventoryById: ReadonlyMap<string, Pick<InventoryItem, 'id' | 'restaurantId' | 'currentStock' | 'auto86MenuItems' | 'isActive'>>
): string[] {
  const blockedIds = new Set<string>();
  const menuIds = new Set(menuItems.map((m) => m.id));
  for (const line of recipes) {
    if (!menuIds.has(line.menuItemId)) continue;
    const ing = inventoryById.get(line.inventoryItemId);
    if (!ing || !ing.isActive || !ing.auto86MenuItems) continue;
    const requiredMilli = computeEffectiveServingQtyMilli(
      line.quantityPerServing,
      line.wasteFactorPercent
    );
    const availableMilli = Math.max(0, toMilli(ing.currentStock));
    if (availableMilli < requiredMilli) {
      blockedIds.add(line.menuItemId);
    }
  }
  return [...blockedIds];
}

export function computeInventorySummary(
  items: ReadonlyArray<InventoryItem>,
  transactions: ReadonlyArray<InventoryTransaction> = [],
  nowMs: number = Date.now()
): InventorySummary {
  let totalSkus = 0;
  let stockValuePaise = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const item of items) {
    if (!item.isActive) continue;
    totalSkus += 1;
    const status = classifyStockStatus(item.currentStock, item.parLevel);
    if (status === 'out_of_stock') outOfStockCount += 1;
    else if (status === 'low_stock') lowStockCount += 1;
    const stockMilli = Math.max(0, toMilli(item.currentStock));
    stockValuePaise += computeLineCostPaise(stockMilli, item.unitCost);
  }

  const thirtyDaysAgoMs = nowMs - 30 * 24 * 60 * 60 * 1000;
  let wastagePaise = 0;
  for (const tx of transactions) {
    if (tx.txType !== 'wastage') continue;
    const ts = Date.parse(tx.createdAt);
    if (Number.isFinite(ts) && ts < thirtyDaysAgoMs) continue;
    const absMilli = Math.abs(toMilli(tx.quantityDelta));
    wastagePaise += computeLineCostPaise(absMilli, tx.unitCostSnapshot);
  }

  return {
    totalSkus,
    totalStockValue: fromPaise(stockValuePaise),
    lowStockCount,
    outOfStockCount,
    recentWastageCost: fromPaise(wastagePaise),
  };
}

export function enrichInventoryItems(
  items: ReadonlyArray<InventoryItem>,
  recipes: ReadonlyArray<MenuItemRecipe>
): InventoryItemWithMeta[] {
  const dishSets = new Map<string, Set<string>>();
  for (const r of recipes) {
    let set = dishSets.get(r.inventoryItemId);
    if (!set) {
      set = new Set<string>();
      dishSets.set(r.inventoryItemId, set);
    }
    set.add(r.menuItemId);
  }
  return items.map((item) => {
    const stockMilli = Math.max(0, toMilli(item.currentStock));
    return {
      ...item,
      stockStatus: classifyStockStatus(item.currentStock, item.parLevel),
      linkedDishCount: dishSets.get(item.id)?.size ?? 0,
      stockValue: fromPaise(computeLineCostPaise(stockMilli, item.unitCost)),
    };
  });
}

export function buildRecipeDishSummaries(
  menuItems: ReadonlyArray<MenuItem>,
  recipes: ReadonlyArray<MenuItemRecipe>,
  inventoryItems: ReadonlyArray<InventoryItem>
): RecipeDishSummary[] {
  const invById = new Map<string, InventoryItem>();
  for (const item of inventoryItems) {
    invById.set(item.id, item);
  }
  const recipesByDish = new Map<string, MenuItemRecipe[]>();
  for (const r of recipes) {
    const list = recipesByDish.get(r.menuItemId);
    if (list) list.push(r);
    else recipesByDish.set(r.menuItemId, [r]);
  }

  return menuItems.map((dish) => {
    const dishRecipes = recipesByDish.get(dish.id) ?? [];
    const lines: RecipeLineWithMeta[] = [];
    let servingsAvailable: number | null = null;

    for (const r of dishRecipes) {
      const ing = invById.get(r.inventoryItemId);
      if (!ing) continue;
      const effMilli = computeEffectiveServingQtyMilli(
        r.quantityPerServing,
        r.wasteFactorPercent
      );
      const lineCostPaise = computeLineCostPaise(effMilli, ing.unitCost);
      lines.push({
        id: r.id,
        inventoryItemId: ing.id,
        ingredientName: ing.name,
        unit: ing.unit,
        unitCost: ing.unitCost,
        currentStock: ing.currentStock,
        quantityPerServing: r.quantityPerServing,
        wasteFactorPercent: r.wasteFactorPercent,
        effectiveQtyPerServing: fromMilli(effMilli),
        lineCost: fromPaise(lineCostPaise),
      });
      if (effMilli > 0) {
        const possible = Math.floor(Math.max(0, toMilli(ing.currentStock)) / effMilli);
        servingsAvailable = servingsAvailable === null ? possible : Math.min(servingsAvailable, possible);
      }
    }

    const plateCostPaise = computeRecipeCostPaise(dishRecipes, invById);
    const metrics = computeFoodCostMetrics(dish.price, plateCostPaise);
    return {
      menuItemId: dish.id,
      name: dish.name,
      price: dish.price,
      isVeg: dish.isVeg,
      inStock: dish.inStock,
      categoryId: dish.categoryId,
      lines,
      ...metrics,
      servingsAvailable,
    };
  });
}

export interface ValidatedInventoryItemInput {
  name: string;
  sku: string;
  category: InventoryCategory;
  unit: InventoryUnit;
  currentStock: number;
  parLevel: number;
  unitCost: number;
  supplierName: string;
  auto86MenuItems: boolean;
  isActive: boolean;
}

export function validateInventoryItemInput(
  raw: unknown,
  options: { partial?: boolean } = {}
):
  | { ok: true; value: Partial<ValidatedInventoryItemInput> }
  | { ok: false; error: string; code: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid JSON payload.', code: 'INVALID_PAYLOAD' };
  }
  const body = raw as Record<string, unknown>;
  const out: Partial<ValidatedInventoryItemInput> = {};

  if (!options.partial || body.name !== undefined) {
    const name = cleanTextInput(body.name, 80);
    if (name.length < 2) {
      return {
        ok: false,
        error: 'Ingredient name must be at least 2 characters.',
        code: 'INVALID_NAME',
      };
    }
    out.name = name;
  }

  if (body.sku !== undefined) {
    out.sku = cleanTextInput(body.sku, 40).toUpperCase();
  } else if (!options.partial) {
    out.sku = '';
  }

  if (!options.partial || body.category !== undefined) {
    const cat = body.category ?? 'other';
    if (!isValidInventoryCategory(cat)) {
      return { ok: false, error: 'Invalid inventory category.', code: 'INVALID_CATEGORY' };
    }
    out.category = cat;
  }

  if (!options.partial || body.unit !== undefined) {
    const unit = body.unit;
    if (!isValidInventoryUnit(unit)) {
      return {
        ok: false,
        error: 'Unit must be one of g, kg, ml, l, or pcs.',
        code: 'INVALID_UNIT',
      };
    }
    out.unit = unit;
  }

  if (!options.partial || body.currentStock !== undefined) {
    const val = Number(body.currentStock ?? 0);
    if (!Number.isFinite(val) || val < 0 || val > 1_000_000) {
      return {
        ok: false,
        error: 'Current stock must be between 0 and 1,000,000.',
        code: 'INVALID_STOCK',
      };
    }
    out.currentStock = roundQty(val);
  }

  if (!options.partial || body.parLevel !== undefined) {
    const val = Number(body.parLevel ?? 0);
    if (!Number.isFinite(val) || val < 0 || val > 1_000_000) {
      return {
        ok: false,
        error: 'Par level must be between 0 and 1,000,000.',
        code: 'INVALID_PAR_LEVEL',
      };
    }
    out.parLevel = roundQty(val);
  }

  if (!options.partial || body.unitCost !== undefined) {
    const val = Number(body.unitCost ?? 0);
    if (!Number.isFinite(val) || val < 0 || val > 100_000) {
      return {
        ok: false,
        error: 'Unit cost must be between ₹0 and ₹100,000.',
        code: 'INVALID_UNIT_COST',
      };
    }
    out.unitCost = roundCost(val);
  }

  if (body.supplierName !== undefined) {
    out.supplierName = cleanTextInput(body.supplierName, 100);
  } else if (!options.partial) {
    out.supplierName = '';
  }

  if (body.auto86MenuItems !== undefined) {
    out.auto86MenuItems = Boolean(body.auto86MenuItems);
  } else if (!options.partial) {
    out.auto86MenuItems = false;
  }

  if (body.isActive !== undefined) {
    out.isActive = Boolean(body.isActive);
  } else if (!options.partial) {
    out.isActive = true;
  }

  return { ok: true, value: out };
}

export function validateStockAdjustmentInput(
  raw: unknown
):
  | {
      ok: true;
      txType: 'purchase_restock' | 'wastage' | 'manual_adjustment';
      quantityDelta: number;
      unitCost?: number;
      note: string;
    }
  | { ok: false; error: string; code: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid JSON payload.', code: 'INVALID_PAYLOAD' };
  }
  const body = raw as Record<string, unknown>;
  const txType = body.txType;
  if (
    txType !== 'purchase_restock' &&
    txType !== 'wastage' &&
    txType !== 'manual_adjustment'
  ) {
    return {
      ok: false,
      error: 'txType must be purchase_restock, wastage, or manual_adjustment.',
      code: 'INVALID_TX_TYPE',
    };
  }

  const rawQty = Number(body.quantity ?? body.quantityDelta);
  if (!Number.isFinite(rawQty) || rawQty === 0 || Math.abs(rawQty) > 1_000_000) {
    return {
      ok: false,
      error: 'Quantity must be a non-zero number within safe limits.',
      code: 'INVALID_QUANTITY',
    };
  }

  let quantityDelta: number;
  if (txType === 'purchase_restock') {
    if (rawQty <= 0) {
      return { ok: false, error: 'Restock quantity must be positive.', code: 'INVALID_QUANTITY' };
    }
    quantityDelta = roundQty(rawQty);
  } else if (txType === 'wastage') {
    if (rawQty <= 0) {
      return { ok: false, error: 'Wastage quantity must be positive.', code: 'INVALID_QUANTITY' };
    }
    quantityDelta = -roundQty(rawQty);
  } else {
    quantityDelta = roundQty(rawQty);
  }

  let unitCost: number | undefined;
  if (body.unitCost !== undefined && body.unitCost !== null && body.unitCost !== '') {
    const c = Number(body.unitCost);
    if (!Number.isFinite(c) || c < 0 || c > 100_000) {
      return { ok: false, error: 'Invalid unit cost.', code: 'INVALID_UNIT_COST' };
    }
    unitCost = roundCost(c);
  }

  const note = cleanTextInput(body.note, 240);
  return { ok: true, txType, quantityDelta, unitCost, note };
}

export function validateRecipeLinesInput(
  raw: unknown
):
  | {
      ok: true;
      lines: Array<{
        inventoryItemId: string;
        quantityPerServing: number;
        wasteFactorPercent: number;
      }>;
    }
  | { ok: false; error: string; code: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Recipe lines must be an array.', code: 'INVALID_RECIPE' };
  }
  if (raw.length > MAX_RECIPE_LINES_PER_DISH) {
    return {
      ok: false,
      error: `A dish can map at most ${MAX_RECIPE_LINES_PER_DISH} ingredients.`,
      code: 'TOO_MANY_RECIPE_LINES',
    };
  }
  const seen = new Set<string>();
  const lines: Array<{
    inventoryItemId: string;
    quantityPerServing: number;
    wasteFactorPercent: number;
  }> = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      return { ok: false, error: 'Each recipe line must be an object.', code: 'INVALID_RECIPE_LINE' };
    }
    const obj = entry as Record<string, unknown>;
    const inventoryItemId = cleanTextInput(obj.inventoryItemId, 80);
    if (!inventoryItemId) {
      return { ok: false, error: 'inventoryItemId is required.', code: 'INVALID_INGREDIENT_ID' };
    }
    if (seen.has(inventoryItemId)) {
      return {
        ok: false,
        error: 'Duplicate ingredient in recipe BOM.',
        code: 'DUPLICATE_RECIPE_INGREDIENT',
      };
    }
    seen.add(inventoryItemId);

    const qty = Number(obj.quantityPerServing);
    if (!Number.isFinite(qty) || qty <= 0 || qty > 100_000) {
      return {
        ok: false,
        error: 'quantityPerServing must be greater than 0.',
        code: 'INVALID_RECIPE_QTY',
      };
    }
    const waste = Number(obj.wasteFactorPercent ?? 0);
    if (!Number.isFinite(waste) || waste < 0 || waste > MAX_WASTE_FACTOR_PERCENT) {
      return {
        ok: false,
        error: `wasteFactorPercent must be between 0 and ${MAX_WASTE_FACTOR_PERCENT}.`,
        code: 'INVALID_WASTE_FACTOR',
      };
    }
    lines.push({
      inventoryItemId,
      quantityPerServing: roundQty(qty),
      wasteFactorPercent: Math.round(waste * 100) / 100,
    });
  }

  return { ok: true, lines };
}

export function formatStockQuantity(qty: number, unit: InventoryUnit): string {
  const safe = roundQty(qty);
  const formatted = Number.isInteger(safe)
    ? safe.toLocaleString('en-IN')
    : safe.toLocaleString('en-IN', { maximumFractionDigits: 3 });
  return `${formatted} ${unit}`;
}
