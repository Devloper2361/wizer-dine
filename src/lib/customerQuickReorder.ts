import { roundCurrency } from '@/src/lib/billing';
import { computeCustomizedUnitPrice } from '@/src/lib/growth';
import type {
  AddressLabel,
  CustomerFavorite,
  CustomerProfileOrderSummary,
  CustomerSavedAddress,
  MenuItem,
  Order,
  OrderItem,
  ReconcileReorderResult,
  ReconciledReorderItem,
  ReorderSkippedItem,
} from '@/src/types';

export const ALLOWED_ADDRESS_LABELS: readonly AddressLabel[] = [
  'Home',
  'Work',
  'Other',
] as const;

export const MAX_SAVED_ADDRESSES_PER_CUSTOMER = 5;

export const DEMO_REGULAR_PHONE = '9876500001';

const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const INDIAN_PINCODE_RE = /^\d{6}$/;

function sanitizeCleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(0, maxLen));
}

/**
 * Strips formatting, spaces, +91 / 91 / leading 0 prefixes and validates a
 * 10-digit Indian mobile number starting with 6–9. Returns null if invalid.
 */
export function normalizeCustomerPhone(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const digits = String(raw).replace(/\D/g, '');
  let normalized = digits;
  if (normalized.length === 12 && normalized.startsWith('91')) {
    normalized = normalized.slice(2);
  } else if (normalized.length === 11 && normalized.startsWith('0')) {
    normalized = normalized.slice(1);
  }
  if (!INDIAN_MOBILE_RE.test(normalized)) {
    return null;
  }
  return normalized;
}

export function isValidAddressLabel(value: unknown): value is AddressLabel {
  return (
    typeof value === 'string' &&
    (ALLOWED_ADDRESS_LABELS as readonly string[]).includes(value)
  );
}

export interface SavedAddressValidationSuccess {
  ok: true;
  value: {
    label: AddressLabel;
    addressLine: string;
    landmark: string;
    pincode: string;
    isDefault?: boolean;
  };
}

export interface SavedAddressValidationFailure {
  ok: false;
  code: string;
  error: string;
}

export function validateSavedAddressInput(raw: {
  label?: unknown;
  addressLine?: unknown;
  landmark?: unknown;
  pincode?: unknown;
  isDefault?: unknown;
}): SavedAddressValidationSuccess | SavedAddressValidationFailure {
  const labelRaw =
    typeof raw.label === 'string' ? raw.label.trim() : 'Home';
  const normalizedLabel =
    labelRaw.toLowerCase() === 'home'
      ? 'Home'
      : labelRaw.toLowerCase() === 'work'
        ? 'Work'
        : labelRaw.toLowerCase() === 'other'
          ? 'Other'
          : labelRaw;

  if (!isValidAddressLabel(normalizedLabel)) {
    return {
      ok: false,
      code: 'INVALID_ADDRESS_LABEL',
      error: 'Address label must be Home, Work, or Other.',
    };
  }

  const addressLine = sanitizeCleanString(raw.addressLine, 240);
  if (addressLine.length < 5) {
    return {
      ok: false,
      code: 'INVALID_ADDRESS_LINE',
      error: 'Please enter a complete delivery address (at least 5 characters).',
    };
  }

  const landmark = sanitizeCleanString(raw.landmark, 120);
  const rawPincode =
    typeof raw.pincode === 'string' || typeof raw.pincode === 'number'
      ? String(raw.pincode).trim()
      : '';
  const cleanPincode = rawPincode.replace(/\D/g, '');
  if (rawPincode && (!/^\d+$/.test(rawPincode.replace(/\s+/g, '')) || !INDIAN_PINCODE_RE.test(cleanPincode))) {
    return {
      ok: false,
      code: 'INVALID_PINCODE',
      error: 'PIN code must be a valid 6-digit Indian PIN code.',
    };
  }

  return {
    ok: true,
    value: {
      label: normalizedLabel,
      addressLine,
      landmark,
      pincode: rawPincode ? cleanPincode : '',
      isDefault: typeof raw.isDefault === 'boolean' ? raw.isDefault : undefined,
    },
  };
}

/**
 * Reconciles items from a past order against the restaurant's CURRENT live menu.
 * - Strictly tenant-scoped: ignores any liveMenuItem whose restaurantId doesn't match.
 * - Uses CURRENT live dish / variant / add-on prices (never trusts historical prices).
 * - Skips removed items, out-of-stock items (when menuDynamicEnabled is true),
 *   and combo-only items while menuDynamicEnabled is false.
 */
export function reconcileReorderItems(
  pastOrderItems: readonly OrderItem[],
  liveMenuItems: readonly MenuItem[],
  options: { menuDynamicEnabled?: boolean; restaurantId?: string } = {}
): ReconcileReorderResult {
  const menuDynamicEnabled = options.menuDynamicEnabled !== false;
  const liveById = new Map<string, MenuItem>();

  for (const item of liveMenuItems) {
    if (options.restaurantId && item.restaurantId !== options.restaurantId) {
      continue;
    }
    liveById.set(item.id, item);
  }

  const itemsToAdd: ReconciledReorderItem[] = [];
  const skippedItems: ReorderSkippedItem[] = [];
  let priceChanged = false;

  for (const pastItem of pastOrderItems) {
    const qty = Math.max(1, Math.min(25, Math.round(Number(pastItem.qty) || 1)));
    const liveDish = liveById.get(pastItem.menuItemId);

    if (!liveDish) {
      skippedItems.push({
        name: pastItem.name || 'Unavailable dish',
        reason: 'Removed from menu',
      });
      continue;
    }

    if (liveDish.isCombo && !menuDynamicEnabled) {
      skippedItems.push({
        name: liveDish.name,
        reason: 'Combo temporarily unavailable',
      });
      continue;
    }

    if (menuDynamicEnabled && !liveDish.inStock) {
      skippedItems.push({
        name: liveDish.name,
        reason: 'Sold Out',
      });
      continue;
    }

    let matchedVariant = undefined;
    if (menuDynamicEnabled && pastItem.selectedVariant?.name) {
      const target = pastItem.selectedVariant.name.trim().toLowerCase();
      const foundVariant = (liveDish.variants ?? []).find(
        (v) => v.name.trim().toLowerCase() === target
      );
      if (foundVariant) {
        matchedVariant = {
          name: foundVariant.name,
          price: roundCurrency(Number(foundVariant.price)),
        };
      }
    }

    const matchedAddons = [];
    if (menuDynamicEnabled && Array.isArray(pastItem.selectedAddons)) {
      const seen = new Set<string>();
      for (const pastAddon of pastItem.selectedAddons) {
        const key = (pastAddon?.name || '').trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        const foundAddon = (liveDish.addons ?? []).find(
          (a) => a.name.trim().toLowerCase() === key
        );
        if (foundAddon) {
          seen.add(key);
          matchedAddons.push({
            name: foundAddon.name,
            price: roundCurrency(Number(foundAddon.price)),
          });
        }
      }
    }

    const liveUnitPrice = menuDynamicEnabled
      ? computeCustomizedUnitPrice(
          roundCurrency(Number(liveDish.price)),
          matchedVariant,
          matchedAddons
        )
      : roundCurrency(Number(liveDish.price));

    const previousUnitPrice = roundCurrency(Number(pastItem.price));
    if (Math.abs(liveUnitPrice - previousUnitPrice) > 0.01) {
      priceChanged = true;
    }

    itemsToAdd.push({
      menuItemId: liveDish.id,
      name: liveDish.name,
      qty,
      isVeg: Boolean(liveDish.isVeg),
      imageUrl: liveDish.imageUrl || '',
      unitPrice: liveUnitPrice,
      previousPrice: previousUnitPrice,
      selectedVariant: matchedVariant,
      selectedAddons: matchedAddons.length > 0 ? matchedAddons : undefined,
      cookingNote: pastItem.cookingNote || undefined,
    });
  }

  return {
    itemsToAdd,
    skippedItems,
    priceChanged,
  };
}

/**
 * Strips internal notes, staff fields, and other customers' details before returning
 * recent order summaries to the public quick-reorder panel.
 */
export function buildSanitizedOrderSummaries(
  orders: readonly Order[],
  restaurantId: string,
  normalizedPhone: string,
  limit = 3
): CustomerProfileOrderSummary[] {
  const matching = orders
    .filter((o) => {
      if (o.restaurantId !== restaurantId) return false;
      if (o.status === 'cancelled') return false;
      const phone = normalizeCustomerPhone(o.customerPhone);
      return phone === normalizedPhone;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, Math.max(1, Math.min(10, limit)));

  return matching.map((o) => ({
    id: o.id,
    createdAt: o.createdAt,
    orderType: o.orderType,
    status: o.status,
    grandTotal: roundCurrency(Number(o.grandTotal)),
    items: (o.items ?? []).map((item) => ({
      menuItemId: item.menuItemId,
      name: item.name,
      qty: Math.max(1, Math.round(Number(item.qty) || 1)),
      price: roundCurrency(Number(item.price)),
      isVeg: item.isVeg,
      selectedVariant: item.selectedVariant,
      selectedAddons: item.selectedAddons,
    })),
  }));
}

/**
 * Ensures at most one address is marked default for a (restaurantId, customerPhone) pair.
 * If none is marked default and the list is non-empty, promotes the most recently updated entry.
 */
export function normalizeSingleDefaultAddress(
  addresses: readonly CustomerSavedAddress[],
  preferredDefaultId?: string
): CustomerSavedAddress[] {
  if (addresses.length === 0) return [];
  let defaultId = preferredDefaultId
    ? addresses.find((a) => a.id === preferredDefaultId)?.id
    : undefined;
  if (!defaultId) {
    defaultId = addresses.find((a) => a.isDefault)?.id;
  }
  if (!defaultId) {
    const sorted = [...addresses].sort(
      (a, b) =>
        new Date(b.updatedAt || b.createdAt).getTime() -
        new Date(a.updatedAt || a.createdAt).getTime()
    );
    defaultId = sorted[0]?.id;
  }
  return addresses.map((a) => ({
    ...a,
    isDefault: a.id === defaultId,
  }));
}

// ---------------------------------------------------------------------------
// In-memory Local Prototype Mode Store (shared across API route handlers)
// ---------------------------------------------------------------------------

interface LocalQuickReorderState {
  initialized: boolean;
  addresses: CustomerSavedAddress[];
  favorites: CustomerFavorite[];
}

const LOCAL_STORE_KEY = '__thalideskLocalQuickReorderState';

function getLocalStore(seedFactory: () => {
  customerSavedAddresses?: CustomerSavedAddress[];
  customerFavorites?: CustomerFavorite[];
}): LocalQuickReorderState {
  const host = globalThis as unknown as Record<
    string,
    LocalQuickReorderState | undefined
  >;
  if (!host[LOCAL_STORE_KEY] || !host[LOCAL_STORE_KEY]!.initialized) {
    const seed = seedFactory();
    host[LOCAL_STORE_KEY] = {
      initialized: true,
      addresses: [...(seed.customerSavedAddresses ?? [])],
      favorites: [...(seed.customerFavorites ?? [])],
    };
  }
  return host[LOCAL_STORE_KEY]!;
}

export function resetLocalQuickReorderStore(): void {
  const host = globalThis as unknown as Record<
    string,
    LocalQuickReorderState | undefined
  >;
  delete host[LOCAL_STORE_KEY];
}

export function listLocalSavedAddresses(
  seedFactory: () => {
    customerSavedAddresses?: CustomerSavedAddress[];
    customerFavorites?: CustomerFavorite[];
  },
  restaurantId: string,
  normalizedPhone: string
): CustomerSavedAddress[] {
  const store = getLocalStore(seedFactory);
  return store.addresses
    .filter(
      (a) =>
        a.restaurantId === restaurantId &&
        normalizeCustomerPhone(a.customerPhone) === normalizedPhone
    )
    .sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
}

export function findLocalSavedAddressById(
  seedFactory: () => {
    customerSavedAddresses?: CustomerSavedAddress[];
    customerFavorites?: CustomerFavorite[];
  },
  addressId: string
): CustomerSavedAddress | null {
  const store = getLocalStore(seedFactory);
  return store.addresses.find((a) => a.id === addressId) ?? null;
}

export function upsertLocalSavedAddress(
  seedFactory: () => {
    customerSavedAddresses?: CustomerSavedAddress[];
    customerFavorites?: CustomerFavorite[];
  },
  params: {
    id?: string;
    restaurantId: string;
    customerPhone: string;
    label: AddressLabel;
    addressLine: string;
    landmark: string;
    pincode: string;
    isDefault?: boolean;
  }
):
  | { ok: true; address: CustomerSavedAddress; addresses: CustomerSavedAddress[] }
  | { ok: false; status: number; code: string; error: string } {
  const store = getLocalStore(seedFactory);
  const nowIso = new Date().toISOString();
  const scoped = store.addresses.filter(
    (a) =>
      a.restaurantId === params.restaurantId &&
      normalizeCustomerPhone(a.customerPhone) === params.customerPhone
  );
  const others = store.addresses.filter(
    (a) =>
      !(
        a.restaurantId === params.restaurantId &&
        normalizeCustomerPhone(a.customerPhone) === params.customerPhone
      )
  );

  let target: CustomerSavedAddress;
  let updatedScoped: CustomerSavedAddress[];

  if (params.id) {
    const existingAnywhere = store.addresses.find((a) => a.id === params.id);
    if (existingAnywhere && existingAnywhere.restaurantId !== params.restaurantId) {
      return {
        ok: false,
        status: 403,
        code: 'TENANT_SCOPE_VIOLATION',
        error: 'Cannot modify an address belonging to another restaurant.',
      };
    }
    const existing = scoped.find((a) => a.id === params.id);
    if (!existing) {
      return {
        ok: false,
        status: 404,
        code: 'ADDRESS_NOT_FOUND',
        error: 'Saved address not found.',
      };
    }
    target = {
      ...existing,
      label: params.label,
      addressLine: params.addressLine,
      landmark: params.landmark,
      pincode: params.pincode,
      isDefault: params.isDefault !== undefined ? params.isDefault : existing.isDefault,
      updatedAt: nowIso,
    };
    updatedScoped = scoped.map((a) => (a.id === existing.id ? target : a));
  } else {
    if (scoped.length >= MAX_SAVED_ADDRESSES_PER_CUSTOMER) {
      return {
        ok: false,
        status: 400,
        code: 'MAX_ADDRESSES_REACHED',
        error: `You can save up to ${MAX_SAVED_ADDRESSES_PER_CUSTOMER} addresses per restaurant. Delete an old address to add a new one.`,
      };
    }
    const newId = `addr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    target = {
      id: newId,
      restaurantId: params.restaurantId,
      customerPhone: params.customerPhone,
      label: params.label,
      addressLine: params.addressLine,
      landmark: params.landmark,
      pincode: params.pincode,
      isDefault: scoped.length === 0 ? true : Boolean(params.isDefault),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    updatedScoped = [target, ...scoped];
  }

  const normalized = normalizeSingleDefaultAddress(
    updatedScoped,
    target.isDefault ? target.id : undefined
  );
  store.addresses = [...others, ...normalized];

  const finalTarget = normalized.find((a) => a.id === target.id) ?? target;
  return {
    ok: true,
    address: finalTarget,
    addresses: normalized.sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    }),
  };
}

export function deleteLocalSavedAddress(
  seedFactory: () => {
    customerSavedAddresses?: CustomerSavedAddress[];
    customerFavorites?: CustomerFavorite[];
  },
  params: {
    restaurantId: string;
    customerPhone: string;
    addressId: string;
  }
):
  | { ok: true; addresses: CustomerSavedAddress[] }
  | { ok: false; status: number; code: string; error: string } {
  const store = getLocalStore(seedFactory);
  const existing = store.addresses.find((a) => a.id === params.addressId);
  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: 'ADDRESS_NOT_FOUND',
      error: 'Saved address not found.',
    };
  }
  if (existing.restaurantId !== params.restaurantId) {
    return {
      ok: false,
      status: 403,
      code: 'TENANT_SCOPE_VIOLATION',
      error: 'Cannot delete an address belonging to another restaurant.',
    };
  }
  if (normalizeCustomerPhone(existing.customerPhone) !== params.customerPhone) {
    return {
      ok: false,
      status: 404,
      code: 'ADDRESS_NOT_FOUND',
      error: 'Saved address not found for this phone number.',
    };
  }

  const remainingAll = store.addresses.filter((a) => a.id !== existing.id);
  const remainingScoped = remainingAll.filter(
    (a) =>
      a.restaurantId === params.restaurantId &&
      normalizeCustomerPhone(a.customerPhone) === params.customerPhone
  );
  const others = remainingAll.filter(
    (a) =>
      !(
        a.restaurantId === params.restaurantId &&
        normalizeCustomerPhone(a.customerPhone) === params.customerPhone
      )
  );
  const normalizedScoped = normalizeSingleDefaultAddress(remainingScoped);
  store.addresses = [...others, ...normalizedScoped];

  return {
    ok: true,
    addresses: normalizedScoped.sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    }),
  };
}

export function listLocalFavoriteItemIds(
  seedFactory: () => {
    customerSavedAddresses?: CustomerSavedAddress[];
    customerFavorites?: CustomerFavorite[];
  },
  restaurantId: string,
  normalizedPhone: string
): string[] {
  const store = getLocalStore(seedFactory);
  return store.favorites
    .filter(
      (f) =>
        f.restaurantId === restaurantId &&
        normalizeCustomerPhone(f.customerPhone) === normalizedPhone
    )
    .map((f) => f.menuItemId);
}

export function toggleLocalFavorite(
  seedFactory: () => {
    customerSavedAddresses?: CustomerSavedAddress[];
    customerFavorites?: CustomerFavorite[];
  },
  params: {
    restaurantId: string;
    customerPhone: string;
    menuItemId: string;
  }
): { favorited: boolean; favoriteItemIds: string[] } {
  const store = getLocalStore(seedFactory);
  const existingIdx = store.favorites.findIndex(
    (f) =>
      f.restaurantId === params.restaurantId &&
      normalizeCustomerPhone(f.customerPhone) === params.customerPhone &&
      f.menuItemId === params.menuItemId
  );

  let favorited: boolean;
  if (existingIdx >= 0) {
    store.favorites.splice(existingIdx, 1);
    favorited = false;
  } else {
    store.favorites.push({
      id: `fav_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      restaurantId: params.restaurantId,
      customerPhone: params.customerPhone,
      menuItemId: params.menuItemId,
      createdAt: new Date().toISOString(),
    });
    favorited = true;
  }

  return {
    favorited,
    favoriteItemIds: listLocalFavoriteItemIds(
      seedFactory,
      params.restaurantId,
      params.customerPhone
    ),
  };
}

export function countFavoritesByPhoneForRestaurant(
  favorites: readonly CustomerFavorite[] | undefined,
  restaurantId: string
): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!favorites) return counts;
  for (const fav of favorites) {
    if (fav.restaurantId !== restaurantId) continue;
    const phone = normalizeCustomerPhone(fav.customerPhone);
    if (!phone) continue;
    counts[phone] = (counts[phone] ?? 0) + 1;
  }
  return counts;
}
