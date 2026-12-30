import {
  formatINR,
  roundCurrency,
  sanitizeWhatsAppPhone,
} from './billing';
import type {
  CartItem,
  Category,
  Coupon,
  CustomerRecord,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Order,
  Restaurant,
} from '../types';

export function isCustomizableMenuItem(item: MenuItem): boolean {
  return Boolean(
    (Array.isArray(item.variants) && item.variants.length > 0) ||
      (Array.isArray(item.addons) && item.addons.length > 0)
  );
}

export function computeCustomizedUnitPrice(
  basePrice: number,
  selectedVariant?: MenuItemVariant,
  selectedAddons?: MenuItemAddon[]
): number {
  const variantBase = selectedVariant ? selectedVariant.price : basePrice;
  const addonsTotal = (selectedAddons ?? []).reduce(
    (sum, addon) => sum + (Number.isFinite(addon.price) ? addon.price : 0),
    0
  );
  return Math.max(0, roundCurrency(variantBase + addonsTotal));
}

export function buildCartLineKey(params: {
  menuItemId: string;
  selectedVariant?: MenuItemVariant;
  selectedAddons?: MenuItemAddon[];
  cookingNote?: string;
}): string {
  const variantKey = params.selectedVariant
    ? `v:${params.selectedVariant.name.trim().toLowerCase()}`
    : 'v:base';
  const addonsKey = (params.selectedAddons ?? [])
    .map((a) => a.name.trim().toLowerCase())
    .sort()
    .join('|');
  const noteKey = (params.cookingNote ?? '').trim().toLowerCase();
  if (!params.selectedVariant && !addonsKey && !noteKey) {
    return params.menuItemId;
  }
  return `${params.menuItemId}__${variantKey}__a:${addonsKey}__n:${noteKey}`;
}

export function getCartLineKey(item: Pick<CartItem, 'cartKey' | 'menuItemId' | 'selectedVariant' | 'selectedAddons' | 'cookingNote'>): string {
  if (item.cartKey) return item.cartKey;
  return buildCartLineKey({
    menuItemId: item.menuItemId,
    selectedVariant: item.selectedVariant,
    selectedAddons: item.selectedAddons,
    cookingNote: item.cookingNote,
  });
}

export function formatCustomizationSummary(item: {
  selectedVariant?: MenuItemVariant;
  selectedAddons?: MenuItemAddon[];
  cookingNote?: string;
}): string {
  const parts: string[] = [];
  if (item.selectedVariant?.name) parts.push(item.selectedVariant.name);
  if (item.selectedAddons && item.selectedAddons.length > 0) {
    parts.push(item.selectedAddons.map((a) => `+ ${a.name}`).join(', '));
  }
  if (item.cookingNote && item.cookingNote.trim()) {
    parts.push(`Note: ${item.cookingNote.trim()}`);
  }
  return parts.join(' · ');
}

export function getDishStartingPrice(item: MenuItem): number {
  if (item.variants && item.variants.length > 0) {
    const prices = item.variants.map((v) => v.price).filter((p) => Number.isFinite(p) && p > 0);
    if (prices.length > 0) return Math.min(...prices);
  }
  return item.price;
}

export function normalizeCouponCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

export interface CouponValidationResult {
  valid: boolean;
  discount: number;
  reason: string | null;
}

export function validateAndCalculateCoupon(
  coupon: Coupon | null | undefined,
  subtotal: number
): CouponValidationResult {
  if (!coupon) {
    return { valid: false, discount: 0, reason: 'Coupon code not found.' };
  }
  if (!coupon.isActive) {
    return { valid: false, discount: 0, reason: `Coupon ${coupon.code} is currently paused.` };
  }
  const safeSubtotal = Math.max(0, roundCurrency(subtotal));
  if (safeSubtotal <= 0) {
    return { valid: false, discount: 0, reason: 'Add items to your cart to apply a coupon.' };
  }
  if (safeSubtotal < coupon.minOrderAmount) {
    const diff = roundCurrency(coupon.minOrderAmount - safeSubtotal);
    return {
      valid: false,
      discount: 0,
      reason: `Add ${formatINR(diff)} more to unlock ${coupon.code} (min order ${formatINR(
        coupon.minOrderAmount
      )}).`,
    };
  }

  const rawDiscount =
    coupon.discountType === 'percent'
      ? (safeSubtotal * Math.min(100, Math.max(0, coupon.value))) / 100
      : Math.max(0, coupon.value);

  const discount = Math.min(safeSubtotal, roundCurrency(rawDiscount));
  return { valid: discount > 0, discount, reason: discount > 0 ? null : 'Coupon gives ₹0 discount.' };
}

export function formatCouponLabel(coupon: Coupon): string {
  return coupon.discountType === 'percent'
    ? `${coupon.value}% OFF`
    : `${formatINR(coupon.value)} OFF`;
}

// -----------------------------------------------------------------------------
// Kitchen Hours & Store Availability
// -----------------------------------------------------------------------------

export function isValidTimeHHMM(value: string | undefined): boolean {
  if (!value) return false;
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value.trim());
}

export function parseTimeMinutes(hhmm: string): number {
  const [h, m] = hhmm.trim().split(':').map(Number);
  return h * 60 + m;
}

export function formatTime12Hour(hhmm: string | undefined): string {
  if (!isValidTimeHHMM(hhmm)) return hhmm || '';
  const [h, m] = hhmm!.trim().split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function isWithinKitchenHours(
  openingTime: string | undefined,
  closingTime: string | undefined,
  now: Date = new Date()
): boolean {
  if (!isValidTimeHHMM(openingTime) || !isValidTimeHHMM(closingTime)) {
    return true;
  }
  const openMin = parseTimeMinutes(openingTime!);
  const closeMin = parseTimeMinutes(closingTime!);
  if (openMin === closeMin) return true; // 24-hour kitchen

  const currentMin = now.getHours() * 60 + now.getMinutes();
  if (openMin < closeMin) {
    return currentMin >= openMin && currentMin < closeMin;
  }
  // Overnight schedule (e.g., 18:00 to 02:00)
  return currentMin >= openMin || currentMin < closeMin;
}

export interface StoreAvailability {
  isOpenNow: boolean;
  isOutsideHours: boolean;
  reason: string | null;
  opensAtLabel: string | null;
}

export function getStoreAvailability(
  restaurant: Pick<
    Restaurant,
    'name' | 'isActive' | 'isOpen' | 'openingTime' | 'closingTime' | 'overrideHours'
  >,
  now: Date = new Date()
): StoreAvailability {
  if (!restaurant.isActive) {
    return {
      isOpenNow: false,
      isOutsideHours: false,
      reason: `${restaurant.name} is temporarily suspended and not accepting orders.`,
      opensAtLabel: null,
    };
  }

  if (!restaurant.isOpen) {
    const opensLabel = isValidTimeHHMM(restaurant.openingTime)
      ? formatTime12Hour(restaurant.openingTime)
      : null;
    return {
      isOpenNow: false,
      isOutsideHours: false,
      reason: opensLabel
        ? `${restaurant.name} is currently closed. Opens at ${opensLabel}.`
        : `${restaurant.name} is currently closed. Ordering resumes when the store reopens.`,
      opensAtLabel: opensLabel,
    };
  }

  const withinHours = isWithinKitchenHours(
    restaurant.openingTime,
    restaurant.closingTime,
    now
  );

  if (!withinHours && !restaurant.overrideHours) {
    const opensLabel = formatTime12Hour(restaurant.openingTime);
    return {
      isOpenNow: false,
      isOutsideHours: true,
      reason: `Kitchen is currently closed · Opens at ${opensLabel}`,
      opensAtLabel: opensLabel,
    };
  }

  return {
    isOpenNow: true,
    isOutsideHours: !withinHours,
    reason: null,
    opensAtLabel: null,
  };
}

// -----------------------------------------------------------------------------
// Customer CRM, Loyalty Points & 1-Tap Reorder
// -----------------------------------------------------------------------------

export function normalizeCustomerPhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function buildCustomerCrmList(
  orders: Order[],
  restaurantId: string,
  loyaltyPercent = 5
): CustomerRecord[] {
  const scopedOrders = orders
    .filter((o) => o.restaurantId === restaurantId && o.status !== 'cancelled')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const byPhone = new Map<string, CustomerRecord>();
  const pct = Math.max(0, Math.min(50, loyaltyPercent));

  for (const order of scopedOrders) {
    const key = normalizeCustomerPhoneKey(order.customerPhone);
    if (!key) continue;

    const earned =
      typeof order.loyaltyEarned === 'number'
        ? Math.max(0, roundCurrency(order.loyaltyEarned))
        : pct > 0
          ? roundCurrency(
              (Math.max(0, order.subtotal - (order.discountAmount ?? 0)) * pct) / 100
            )
          : 0;
    const redeemed = Math.max(0, roundCurrency(order.loyaltyRedeemed ?? 0));

    const existing = byPhone.get(key);
    if (!existing) {
      byPhone.set(key, {
        phoneKey: key,
        phone: order.customerPhone,
        name: order.customerName,
        totalOrders: 1,
        totalSpent: roundCurrency(order.grandTotal),
        loyaltyEarned: earned,
        loyaltyRedeemed: redeemed,
        loyaltyBalance: roundCurrency(Math.max(0, earned - redeemed)),
        lastOrderDate: order.createdAt,
        lastOrderId: order.id,
        lastOrderItems: order.items,
      });
    } else {
      existing.totalOrders += 1;
      existing.totalSpent = roundCurrency(existing.totalSpent + order.grandTotal);
      existing.loyaltyEarned = roundCurrency(existing.loyaltyEarned + earned);
      existing.loyaltyRedeemed = roundCurrency(existing.loyaltyRedeemed + redeemed);
      existing.loyaltyBalance = roundCurrency(
        Math.max(0, existing.loyaltyEarned - existing.loyaltyRedeemed)
      );
    }
  }

  return Array.from(byPhone.values()).sort((a, b) => b.totalSpent - a.totalSpent);
}

export function getCustomerProfileByPhone(
  orders: Order[],
  restaurantId: string,
  rawPhone: string,
  loyaltyPercent = 5
): CustomerRecord | null {
  const key = normalizeCustomerPhoneKey(rawPhone);
  if (key.length < 10) return null;
  const list = buildCustomerCrmList(orders, restaurantId, loyaltyPercent);
  return list.find((c) => c.phoneKey === key) ?? null;
}

// -----------------------------------------------------------------------------
// Smart Upsell Picker ("Complete Your Meal")
// -----------------------------------------------------------------------------

const UPSELL_KEYWORDS = [
  'drink',
  'beverage',
  'coffee',
  'tea',
  'lassi',
  'dessert',
  'sweet',
  'bread',
  'naan',
  'side',
  'bakery',
  'cake',
  'jamun',
  'croissant',
];

export function pickUpsellItems(
  menuItems: MenuItem[],
  cartItems: CartItem[],
  categories: Category[],
  limit = 3
): MenuItem[] {
  const inCartIds = new Set(cartItems.map((c) => c.menuItemId));
  const categoryNameById = new Map(
    categories.map((c) => [c.id, c.name.toLowerCase()])
  );

  const candidates = menuItems.filter((m) => m.inStock && !inCartIds.has(m.id));
  const scored = candidates.map((item) => {
    const catName = categoryNameById.get(item.categoryId) ?? '';
    const hay = `${catName} ${item.name.toLowerCase()}`;
    const matchesKeyword = UPSELL_KEYWORDS.some((kw) => hay.includes(kw));
    const score = (matchesKeyword ? 1000 : 0) - item.price;
    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((entry) => entry.item);
}

// -----------------------------------------------------------------------------
// Safe External URL & WhatsApp Offer Builder
// -----------------------------------------------------------------------------

export function isSafeExternalUrl(url: string | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildWhatsAppOfferUrl(params: {
  customerPhone: string;
  customerName: string;
  restaurantName: string;
  coupon?: Coupon | null;
  storefrontUrl?: string;
}): string {
  const sanitizedPhone = sanitizeWhatsAppPhone(params.customerPhone);
  const firstName = params.customerName.trim().split(/\s+/)[0] || 'there';
  const lines = [`Hi ${firstName}! We miss you at ${params.restaurantName}.`];

  if (params.coupon && params.coupon.isActive) {
    lines.push(
      `Enjoy ${formatCouponLabel(params.coupon)} on your next order with code *${params.coupon.code}*` +
        (params.coupon.minOrderAmount > 0
          ? ` (min order ${formatINR(params.coupon.minOrderAmount)}).`
          : '.')
    );
  } else {
    lines.push(`Order directly from our website today for 0% extra fees and freshly prepared dishes.`);
  }

  if (params.storefrontUrl) {
    lines.push(`Order here: ${params.storefrontUrl}`);
  }

  const encoded = encodeURIComponent(lines.join(' '));
  return sanitizedPhone
    ? `https://wa.me/${sanitizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
