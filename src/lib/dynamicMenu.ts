import type {
  Allergen,
  ComboItem,
  DietaryTag,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  SpiceLevel,
} from '@/src/types';

export const DIETARY_TAGS = [
  'veg',
  'non_veg',
  'egg',
  'vegan',
  'jain',
  'gluten_free',
] as const satisfies readonly DietaryTag[];

export const ALLERGENS = [
  'dairy',
  'nuts',
  'gluten',
  'soy',
  'shellfish',
  'sesame',
  'egg',
] as const satisfies readonly Allergen[];

export const SPICE_LEVELS = [
  'none',
  'mild',
  'medium',
  'spicy',
] as const satisfies readonly SpiceLevel[];

export const DIETARY_TAG_LABELS: Record<DietaryTag, string> = {
  veg: 'Veg',
  non_veg: 'Non-Veg',
  egg: 'Egg',
  vegan: 'Vegan',
  jain: 'Jain',
  gluten_free: 'Gluten-Free',
};

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  dairy: 'Dairy',
  nuts: 'Nuts',
  gluten: 'Gluten',
  soy: 'Soy',
  shellfish: 'Shellfish',
  sesame: 'Sesame',
  egg: 'Egg',
};

export const SPICE_LEVEL_LABELS: Record<SpiceLevel, string> = {
  none: 'No Spice',
  mild: 'Mild',
  medium: 'Medium',
  spicy: 'Spicy',
};

const DIETARY_TAG_SET = new Set<string>(DIETARY_TAGS);
const ALLERGEN_SET = new Set<string>(ALLERGENS);
const SPICE_LEVEL_SET = new Set<string>(SPICE_LEVELS);

export function isValidDietaryTag(value: unknown): value is DietaryTag {
  return typeof value === 'string' && DIETARY_TAG_SET.has(value.trim().toLowerCase());
}

export function isValidAllergen(value: unknown): value is Allergen {
  return typeof value === 'string' && ALLERGEN_SET.has(value.trim().toLowerCase());
}

export function isValidSpiceLevel(value: unknown): value is SpiceLevel {
  return typeof value === 'string' && SPICE_LEVEL_SET.has(value.trim().toLowerCase());
}

export function normalizeDietaryTags(raw: unknown): DietaryTag[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<DietaryTag>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const normalized = entry.trim().toLowerCase();
    if (DIETARY_TAG_SET.has(normalized)) {
      seen.add(normalized as DietaryTag);
    }
  }
  return Array.from(seen);
}

export function normalizeAllergens(raw: unknown): Allergen[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<Allergen>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const normalized = entry.trim().toLowerCase();
    if (ALLERGEN_SET.has(normalized)) {
      seen.add(normalized as Allergen);
    }
  }
  return Array.from(seen);
}

export function normalizeSpiceLevel(raw: unknown): SpiceLevel {
  if (typeof raw !== 'string') return 'none';
  const normalized = raw.trim().toLowerCase();
  return SPICE_LEVEL_SET.has(normalized) ? (normalized as SpiceLevel) : 'none';
}

export function normalizeComboItems(raw: unknown): ComboItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ComboItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 120) : '';
    const quantity = Math.floor(Number(rec.quantity));
    if (!name || !Number.isFinite(quantity) || quantity < 1 || quantity > 50) continue;
    const menuItemId =
      typeof rec.menuItemId === 'string' && rec.menuItemId.trim()
        ? rec.menuItemId.trim().slice(0, 80)
        : undefined;
    out.push(menuItemId ? { menuItemId, name, quantity } : { name, quantity });
    if (out.length >= 25) break;
  }
  return out;
}

export function normalizeCompareAtPrice(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

export function computeComboSavings(price: number, compareAtPrice?: number): number {
  const safePrice = Number(price);
  const safeCompare = Number(compareAtPrice ?? 0);
  if (!Number.isFinite(safePrice) || !Number.isFinite(safeCompare)) return 0;
  if (safeCompare <= safePrice) return 0;
  return Math.round((safeCompare - safePrice) * 100) / 100;
}

export function formatComboSummary(comboItems?: ComboItem[]): string {
  if (!Array.isArray(comboItems) || comboItems.length === 0) return '';
  return comboItems.map((ci) => `${ci.quantity}x ${ci.name}`).join(' + ');
}

export interface DynamicMenuPatchInput {
  inStock?: boolean;
  allergens?: Allergen[];
  dietaryTags?: DietaryTag[];
  spiceLevel?: SpiceLevel;
  variants?: MenuItemVariant[];
  addons?: MenuItemAddon[];
  isCombo?: boolean;
  comboItems?: ComboItem[];
  compareAtPrice?: number;
}

export function validateDynamicMenuPatch(
  rawBody: unknown
):
  | { ok: true; value: DynamicMenuPatchInput }
  | { ok: false; error: string; code: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return {
      ok: false,
      error: 'Invalid JSON payload.',
      code: 'INVALID_PAYLOAD',
    };
  }

  const body = rawBody as Record<string, unknown>;
  const patch: DynamicMenuPatchInput = {};
  let hasAny = false;

  if (body.inStock !== undefined) {
    if (typeof body.inStock !== 'boolean') {
      return {
        ok: false,
        error: 'inStock must be a boolean.',
        code: 'INVALID_IN_STOCK',
      };
    }
    patch.inStock = body.inStock;
    hasAny = true;
  }

  if (body.allergens !== undefined) {
    if (!Array.isArray(body.allergens)) {
      return {
        ok: false,
        error: 'allergens must be an array.',
        code: 'INVALID_ALLERGEN',
      };
    }
    const cleanAllergens: Allergen[] = [];
    const seen = new Set<Allergen>();
    for (const raw of body.allergens) {
      if (!isValidAllergen(raw)) {
        return {
          ok: false,
          error: `Invalid allergen "${String(raw)}". Allowed: ${ALLERGENS.join(', ')}.`,
          code: 'INVALID_ALLERGEN',
        };
      }
      const norm = raw.trim().toLowerCase() as Allergen;
      if (!seen.has(norm)) {
        seen.add(norm);
        cleanAllergens.push(norm);
      }
    }
    patch.allergens = cleanAllergens;
    hasAny = true;
  }

  if (body.dietaryTags !== undefined) {
    if (!Array.isArray(body.dietaryTags)) {
      return {
        ok: false,
        error: 'dietaryTags must be an array.',
        code: 'INVALID_DIETARY_TAG',
      };
    }
    const cleanTags: DietaryTag[] = [];
    const seen = new Set<DietaryTag>();
    for (const raw of body.dietaryTags) {
      if (!isValidDietaryTag(raw)) {
        return {
          ok: false,
          error: `Invalid dietaryTag "${String(raw)}". Allowed: ${DIETARY_TAGS.join(', ')}.`,
          code: 'INVALID_DIETARY_TAG',
        };
      }
      const norm = raw.trim().toLowerCase() as DietaryTag;
      if (!seen.has(norm)) {
        seen.add(norm);
        cleanTags.push(norm);
      }
    }
    patch.dietaryTags = cleanTags;
    hasAny = true;
  }

  if (body.spiceLevel !== undefined) {
    if (!isValidSpiceLevel(body.spiceLevel)) {
      return {
        ok: false,
        error: `Invalid spiceLevel "${String(body.spiceLevel)}". Allowed: ${SPICE_LEVELS.join(', ')}.`,
        code: 'INVALID_SPICE_LEVEL',
      };
    }
    patch.spiceLevel = body.spiceLevel.trim().toLowerCase() as SpiceLevel;
    hasAny = true;
  }

  if (body.variants !== undefined) {
    if (!Array.isArray(body.variants) || body.variants.length > 25) {
      return {
        ok: false,
        error: 'variants must be an array with up to 25 options.',
        code: 'INVALID_VARIANTS',
      };
    }
    const cleanVariants: MenuItemVariant[] = [];
    for (const v of body.variants) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) {
        return { ok: false, error: 'Each variant must be an object.', code: 'INVALID_VARIANTS' };
      }
      const rec = v as Record<string, unknown>;
      const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
      const price = Number(rec.price);
      if (!name || !Number.isFinite(price) || price <= 0 || price > 100000) {
        return {
          ok: false,
          error: 'Each variant must have a valid name and price > 0.',
          code: 'INVALID_VARIANTS',
        };
      }
      cleanVariants.push({ name, price: Math.round(price * 100) / 100 });
    }
    patch.variants = cleanVariants;
    hasAny = true;
  }

  if (body.addons !== undefined) {
    if (!Array.isArray(body.addons) || body.addons.length > 30) {
      return {
        ok: false,
        error: 'addons must be an array with up to 30 options.',
        code: 'INVALID_ADDONS',
      };
    }
    const cleanAddons: MenuItemAddon[] = [];
    for (const a of body.addons) {
      if (!a || typeof a !== 'object' || Array.isArray(a)) {
        return { ok: false, error: 'Each add-on must be an object.', code: 'INVALID_ADDONS' };
      }
      const rec = a as Record<string, unknown>;
      const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
      const price = Number(rec.price);
      if (!name || !Number.isFinite(price) || price < 0 || price > 100000) {
        return {
          ok: false,
          error: 'Each add-on must have a valid name and price >= 0.',
          code: 'INVALID_ADDONS',
        };
      }
      cleanAddons.push({ name, price: Math.round(price * 100) / 100 });
    }
    patch.addons = cleanAddons;
    hasAny = true;
  }

  if (body.isCombo !== undefined) {
    if (typeof body.isCombo !== 'boolean') {
      return { ok: false, error: 'isCombo must be a boolean.', code: 'INVALID_COMBO' };
    }
    patch.isCombo = body.isCombo;
    hasAny = true;
  }

  if (body.comboItems !== undefined) {
    if (!Array.isArray(body.comboItems) || body.comboItems.length > 25) {
      return {
        ok: false,
        error: 'comboItems must be an array with up to 25 items.',
        code: 'INVALID_COMBO_ITEMS',
      };
    }
    const cleanComboItems: ComboItem[] = [];
    for (const ci of body.comboItems) {
      if (!ci || typeof ci !== 'object' || Array.isArray(ci)) {
        return {
          ok: false,
          error: 'Each combo item must be an object.',
          code: 'INVALID_COMBO_ITEMS',
        };
      }
      const rec = ci as Record<string, unknown>;
      const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 120) : '';
      const quantity = Number(rec.quantity);
      if (!name || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
        return {
          ok: false,
          error: 'Each combo item requires a name and whole quantity (1–50).',
          code: 'INVALID_COMBO_ITEMS',
        };
      }
      const menuItemId =
        typeof rec.menuItemId === 'string' && rec.menuItemId.trim()
          ? rec.menuItemId.trim().slice(0, 80)
          : undefined;
      cleanComboItems.push(menuItemId ? { menuItemId, name, quantity } : { name, quantity });
    }
    patch.comboItems = cleanComboItems;
    hasAny = true;
  }

  if (body.compareAtPrice !== undefined) {
    const num = Number(body.compareAtPrice);
    if (!Number.isFinite(num) || num < 0 || num > 1000000) {
      return {
        ok: false,
        error: 'compareAtPrice must be a non-negative number.',
        code: 'INVALID_COMPARE_AT_PRICE',
      };
    }
    patch.compareAtPrice = Math.round(num * 100) / 100;
    hasAny = true;
  }

  if (!hasAny) {
    return {
      ok: false,
      error: 'Provide at least one dynamic menu field to update.',
      code: 'EMPTY_PATCH',
    };
  }

  return { ok: true, value: patch };
}

export function filterMenuItemsSmart(params: {
  items: MenuItem[];
  searchQuery?: string;
  activeCategoryId?: string;
  vegOnly?: boolean;
  dietaryFilters?: DietaryTag[];
  combosOnly?: boolean;
  excludedAllergens?: Allergen[];
  menuDynamicEnabled?: boolean;
}): MenuItem[] {
  const {
    items,
    searchQuery = '',
    activeCategoryId = 'all',
    vegOnly = false,
    dietaryFilters = [],
    combosOnly = false,
    excludedAllergens = [],
    menuDynamicEnabled = true,
  } = params;

  const q = searchQuery.trim().toLowerCase();

  return items.filter((item) => {
    // Soft-disable: hide combo bundles when menu_dynamic is OFF without deleting them
    if (!menuDynamicEnabled && item.isCombo) {
      return false;
    }
    if (vegOnly && !item.isVeg) {
      return false;
    }
    if (activeCategoryId !== 'all' && item.categoryId !== activeCategoryId) {
      return false;
    }

    if (menuDynamicEnabled) {
      if (combosOnly && !item.isCombo) {
        return false;
      }
      if (dietaryFilters.length > 0) {
        const itemTags = new Set(item.dietaryTags ?? []);
        if (item.isVeg) itemTags.add('veg');
        for (const reqTag of dietaryFilters) {
          if (!itemTags.has(reqTag)) return false;
        }
      }
      if (excludedAllergens.length > 0) {
        const itemAllergens = item.allergens ?? [];
        for (const excluded of excludedAllergens) {
          if (itemAllergens.includes(excluded)) return false;
        }
      }
    }

    if (!q) return true;
    const comboText =
      menuDynamicEnabled && Array.isArray(item.comboItems)
        ? item.comboItems.map((c) => c.name).join(' ')
        : '';
    return (
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      comboText.toLowerCase().includes(q)
    );
  });
}

// ── In-memory Local Prototype Mode store shared across /api/owner/.../dynamic & /api/orders ──

const LOCAL_MENU_STORE_KEY = '__thalideskLocalMenuOverrides';

function getLocalMenuStore(): Map<string, DynamicMenuPatchInput> {
  const host = globalThis as unknown as Record<
    string,
    Map<string, DynamicMenuPatchInput> | undefined
  >;
  if (!host[LOCAL_MENU_STORE_KEY]) {
    host[LOCAL_MENU_STORE_KEY] = new Map<string, DynamicMenuPatchInput>();
  }
  return host[LOCAL_MENU_STORE_KEY]!;
}

function makeLocalKey(restaurantId: string, itemId: string): string {
  return `${restaurantId}::${itemId}`;
}

export function applyLocalDynamicMenuOverride(
  restaurantId: string,
  itemId: string,
  patch: DynamicMenuPatchInput
): DynamicMenuPatchInput {
  const store = getLocalMenuStore();
  const key = makeLocalKey(restaurantId, itemId);
  const existing = store.get(key) ?? {};
  const merged: DynamicMenuPatchInput = {
    ...existing,
    ...patch,
  };
  store.set(key, merged);
  return { ...merged };
}

export function getLocalDynamicMenuOverride(
  restaurantId: string,
  itemId: string
): DynamicMenuPatchInput | undefined {
  return getLocalMenuStore().get(makeLocalKey(restaurantId, itemId));
}

export function applyLocalDynamicOverridesToMenu(
  restaurantId: string,
  items: MenuItem[]
): MenuItem[] {
  const store = getLocalMenuStore();
  if (store.size === 0) return items;
  return items.map((item) => {
    if (item.restaurantId !== restaurantId) return item;
    const ovr = store.get(makeLocalKey(restaurantId, item.id));
    if (!ovr) return item;
    return {
      ...item,
      ...ovr,
    };
  });
}

export function resetLocalDynamicMenuOverrides(restaurantId?: string): void {
  const store = getLocalMenuStore();
  if (!restaurantId) {
    store.clear();
    return;
  }
  const prefix = `${restaurantId}::`;
  for (const key of Array.from(store.keys())) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}
