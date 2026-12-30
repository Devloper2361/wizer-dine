import type { Session } from '@supabase/supabase-js';
import { createSeedData } from '@/src/data/seed';
import {
  calculateBill,
  DEFAULT_RECEIPT_FOOTER_NOTE,
  filterByRestaurant,
  generateDraftOrderId,
  getCartForRestaurant,
  getInitialPaymentStatus,
  normalizeGstin,
  normalizeHexColor,
  normalizePaymentModes,
  normalizeReceiptPaperSize,
  roundCurrency,
  sanitizeSlug,
  setCartForRestaurant,
} from '@/src/lib/billing';
import {
  buildCartLineKey,
  getCartLineKey,
  getCustomerProfileByPhone,
  normalizeCouponCode,
  validateAndCalculateCoupon,
} from '@/src/lib/growth';
import {
  generateDineInPin,
  generatePublicBillToken,
  generateSecureTableToken,
  isValidDineInPin,
  maskPhoneNumber,
  sanitizeCustomerName,
  sanitizeDineInPin,
  sanitizeFeedbackComment,
  sanitizeIndianPhone,
  sanitizeOrderId,
  sanitizeTableNumber,
  validateAndPriceOrder,
} from '@/src/lib/security';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  uploadRestaurantAsset,
} from '@/src/lib/supabase';
import {
  mapCategoryFromRow,
  mapCouponFromRow,
  mapCustomerFeedbackFromRow,
  mapMenuItemFromRow,
  mapMenuItemPatchToRow,
  mapOrderFromRow,
  mapOrderToInsertRow,
  mapRestaurantFromRow,
  mapRestaurantPatchToRow,
  mapRestaurantTableFromRow,
  type CategoryRow,
  type CouponRow,
  type CustomerFeedbackRow,
  type MenuItemRow,
  type OrderRow,
  type RestaurantRow,
  type RestaurantTableRow,
  type StaffRow,
} from '@/src/lib/supabaseMappers';
import type {
  BulkMenuImportItem,
  CartByRestaurant,
  CartItem,
  Category,
  Coupon,
  CouponDiscountType,
  CreateRestaurantInput,
  CustomerFeedback,
  DataMode,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  PlatformData,
  Restaurant,
  RestaurantTable,
  StaffMembership,
} from '@/src/types';

const DATA_STORAGE_KEY = 'thalidesk_v1_data';
const CART_STORAGE_KEY = 'thalidesk_v1_carts';

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function isValidPlatformData(value: unknown): value is PlatformData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    Array.isArray(candidate.restaurants) &&
    Array.isArray(candidate.categories) &&
    Array.isArray(candidate.menuItems) &&
    Array.isArray(candidate.orders)
  );
}

/**
 * Ensures older localStorage records saved before UPI fields were added
 * remain fully compatible without crashing or wiping user data.
 */
function migratePlatformData(raw: PlatformData): PlatformData {
  const seed = createSeedData();
  const seedRestaurants = new Map(seed.restaurants.map((r) => [r.id, r]));
  const seedItems = new Map(seed.menuItems.map((m) => [m.id, m]));

  const restaurants: Restaurant[] = raw.restaurants.map((r) => {
    const seedFallback = seedRestaurants.get(r.id);
    return {
      ...r,
      upiId:
        typeof r.upiId === 'string'
          ? r.upiId
          : seedFallback?.upiId ?? '',
      upiQrImageUrl:
        typeof r.upiQrImageUrl === 'string' ? r.upiQrImageUrl : '',
      paymentModes: normalizePaymentModes(r.paymentModes),
      loyaltyPercent:
        typeof r.loyaltyPercent === 'number' && Number.isFinite(r.loyaltyPercent)
          ? r.loyaltyPercent
          : seedFallback?.loyaltyPercent ?? 5,
      loyaltyEnabled:
        typeof r.loyaltyEnabled === 'boolean' ? r.loyaltyEnabled : true,
      googleReviewUrl:
        typeof r.googleReviewUrl === 'string'
          ? r.googleReviewUrl
          : seedFallback?.googleReviewUrl ?? '',
      openingTime:
        typeof r.openingTime === 'string' && r.openingTime.trim()
          ? r.openingTime
          : seedFallback?.openingTime ?? '11:00',
      closingTime:
        typeof r.closingTime === 'string' && r.closingTime.trim()
          ? r.closingTime
          : seedFallback?.closingTime ?? '23:00',
      overrideHours:
        typeof r.overrideHours === 'boolean'
          ? r.overrideHours
          : seedFallback?.overrideHours ?? false,
      gstin:
        typeof r.gstin === 'string'
          ? normalizeGstin(r.gstin)
          : seedFallback?.gstin ?? '',
      fssaiNumber:
        typeof r.fssaiNumber === 'string'
          ? r.fssaiNumber.trim()
          : seedFallback?.fssaiNumber ?? '',
      receiptPaperSize: normalizeReceiptPaperSize(
        r.receiptPaperSize ?? seedFallback?.receiptPaperSize
      ),
      receiptFooterNote:
        typeof r.receiptFooterNote === 'string'
          ? r.receiptFooterNote
          : seedFallback?.receiptFooterNote ?? DEFAULT_RECEIPT_FOOTER_NOTE,
      requireDineInPin:
        typeof r.requireDineInPin === 'boolean'
          ? r.requireDineInPin
          : seedFallback?.requireDineInPin ?? false,
      dineInPin:
        typeof r.dineInPin === 'string' && isValidDineInPin(r.dineInPin)
          ? r.dineInPin
          : seedFallback?.dineInPin ?? '4829',
    };
  });

  // Backfill demo dish variants/addons if an older localStorage snapshot lacked them
  const menuItems: MenuItem[] = raw.menuItems.map((m) => {
    const seedItem = seedItems.get(m.id);
    return {
      ...m,
      variants:
        Array.isArray(m.variants)
          ? m.variants
          : seedItem?.variants,
      addons:
        Array.isArray(m.addons)
          ? m.addons
          : seedItem?.addons,
    };
  });

  const orders: Order[] = raw.orders.map((o) => {
    const method: PaymentMethod =
      o.paymentMethod === 'upi_qr' || o.paymentMethod === 'counter_cash'
        ? o.paymentMethod
        : 'counter_cash';
    const paymentStatus: PaymentStatus =
      o.paymentStatus === 'unpaid' ||
      o.paymentStatus === 'pending_verification' ||
      o.paymentStatus === 'paid'
        ? o.paymentStatus
        : o.status === 'delivered'
          ? 'paid'
          : getInitialPaymentStatus(method);
    return {
      ...o,
      paymentMethod: method,
      paymentStatus,
      upiRef: typeof o.upiRef === 'string' ? o.upiRef : undefined,
      publicBillToken:
        typeof o.publicBillToken === 'string' && o.publicBillToken.trim().length >= 16
          ? o.publicBillToken.trim()
          : generatePublicBillToken(),
    };
  });

  const coupons: Coupon[] = Array.isArray(raw.coupons)
    ? raw.coupons
    : seed.coupons ?? [];

  const customerFeedback: CustomerFeedback[] = Array.isArray(raw.customerFeedback)
    ? raw.customerFeedback
    : seed.customerFeedback ?? [];

  const tables: RestaurantTable[] = Array.isArray(raw.tables)
    ? raw.tables
    : seed.tables ?? [];

  return {
    ...raw,
    restaurants,
    menuItems,
    orders,
    coupons,
    customerFeedback,
    tables,
  };
}

function normalizeRestaurantInput(
  input: CreateRestaurantInput,
  existingSlugs: string[]
): Restaurant {
  const baseSlug = sanitizeSlug(input.slug || input.name) || `store-${Date.now()}`;
  const slugSet = new Set(existingSlugs);
  let finalSlug = baseSlug;
  let suffix = 2;
  while (slugSet.has(finalSlug)) {
    finalSlug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return {
    id: generateId('rest'),
    slug: finalSlug,
    name: input.name.trim(),
    tagline: input.tagline.trim() || 'Freshly prepared, delivered hot',
    logoUrl: input.logoUrl.trim(),
    bannerUrl: input.bannerUrl.trim(),
    primaryColor: normalizeHexColor(input.primaryColor, '#C2410C'),
    phone: input.phone.trim() || '+91 98000 00000',
    address: input.address.trim() || 'India',
    isOpen: true,
    isActive: true,
    deliveryFee: Math.max(0, roundCurrency(input.deliveryFee)),
    packagingFee: Math.max(0, roundCurrency(input.packagingFee)),
    gstPercent: Math.max(0, Math.min(28, roundCurrency(input.gstPercent))),
    minOrderAmount: Math.max(0, roundCurrency(input.minOrderAmount)),
    upiId: input.upiId.trim(),
    upiQrImageUrl: input.upiQrImageUrl.trim(),
    paymentModes: normalizePaymentModes(input.paymentModes),
    loyaltyPercent: Math.max(0, Math.min(50, roundCurrency(input.loyaltyPercent ?? 5))),
    loyaltyEnabled: input.loyaltyEnabled !== false,
    googleReviewUrl: (input.googleReviewUrl ?? '').trim(),
    openingTime: (input.openingTime ?? '11:00').trim() || '11:00',
    closingTime: (input.closingTime ?? '23:00').trim() || '23:00',
    overrideHours: Boolean(input.overrideHours ?? false),
    gstin: normalizeGstin(input.gstin),
    fssaiNumber: (input.fssaiNumber ?? '').trim(),
    receiptPaperSize: normalizeReceiptPaperSize(input.receiptPaperSize),
    receiptFooterNote:
      (input.receiptFooterNote ?? '').trim() || DEFAULT_RECEIPT_FOOTER_NOTE,
    requireDineInPin: Boolean(input.requireDineInPin ?? false),
    dineInPin: isValidDineInPin(input.dineInPin)
      ? sanitizeDineInPin(input.dineInPin)
      : generateDineInPin(),
    createdAt: new Date().toISOString(),
  };
}

function sanitizeRestaurantPatch(
  patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>,
  fallback?: Restaurant
): Partial<Omit<Restaurant, 'id' | 'createdAt'>> {
  const out: Partial<Omit<Restaurant, 'id' | 'createdAt'>> = { ...patch };
  if (patch.slug !== undefined) {
    out.slug = sanitizeSlug(patch.slug) || fallback?.slug;
  }
  if (patch.name !== undefined) out.name = patch.name.trim();
  if (patch.tagline !== undefined) out.tagline = patch.tagline.trim();
  if (patch.logoUrl !== undefined) out.logoUrl = patch.logoUrl.trim();
  if (patch.bannerUrl !== undefined) out.bannerUrl = patch.bannerUrl.trim();
  if (patch.phone !== undefined) out.phone = patch.phone.trim();
  if (patch.address !== undefined) out.address = patch.address.trim();
  if (patch.primaryColor !== undefined) {
    out.primaryColor = normalizeHexColor(
      patch.primaryColor,
      fallback?.primaryColor ?? '#C2410C'
    );
  }
  if (patch.deliveryFee !== undefined) {
    out.deliveryFee = Math.max(0, roundCurrency(patch.deliveryFee));
  }
  if (patch.packagingFee !== undefined) {
    out.packagingFee = Math.max(0, roundCurrency(patch.packagingFee));
  }
  if (patch.gstPercent !== undefined) {
    out.gstPercent = Math.max(0, Math.min(28, roundCurrency(patch.gstPercent)));
  }
  if (patch.minOrderAmount !== undefined) {
    out.minOrderAmount = Math.max(0, roundCurrency(patch.minOrderAmount));
  }
  if (patch.upiId !== undefined) out.upiId = patch.upiId.trim();
  if (patch.upiQrImageUrl !== undefined) out.upiQrImageUrl = patch.upiQrImageUrl.trim();
  if (patch.paymentModes !== undefined) {
    out.paymentModes = normalizePaymentModes(patch.paymentModes);
  }
  if (patch.loyaltyPercent !== undefined) {
    out.loyaltyPercent = Math.max(0, Math.min(50, roundCurrency(patch.loyaltyPercent)));
  }
  if (patch.googleReviewUrl !== undefined) {
    out.googleReviewUrl = patch.googleReviewUrl.trim();
  }
  if (patch.openingTime !== undefined) out.openingTime = patch.openingTime.trim();
  if (patch.closingTime !== undefined) out.closingTime = patch.closingTime.trim();
  if (patch.gstin !== undefined) out.gstin = normalizeGstin(patch.gstin);
  if (patch.fssaiNumber !== undefined) out.fssaiNumber = patch.fssaiNumber.trim();
  if (patch.receiptPaperSize !== undefined) {
    out.receiptPaperSize = normalizeReceiptPaperSize(patch.receiptPaperSize);
  }
  if (patch.receiptFooterNote !== undefined) {
    out.receiptFooterNote = patch.receiptFooterNote.trim();
  }
  if (patch.requireDineInPin !== undefined) {
    out.requireDineInPin = Boolean(patch.requireDineInPin);
  }
  if (patch.dineInPin !== undefined) {
    const cleanPin = sanitizeDineInPin(patch.dineInPin);
    if (isValidDineInPin(cleanPin)) {
      out.dineInPin = cleanPin;
    }
  }
  return out;
}

export interface OrderRealtimeEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  order?: Order;
  orderId?: string;
}

export const dataService = {
  getDataMode(): DataMode {
    return isSupabaseConfigured() ? 'supabase' : 'local';
  },

  // ---------------------------------------------------------------------------
  // Local synchronous helpers (Demo Mode & cart persistence)
  // ---------------------------------------------------------------------------
  loadPlatformData(): PlatformData {
    if (!canUseStorage()) {
      return createSeedData();
    }
    try {
      const raw = window.localStorage.getItem(DATA_STORAGE_KEY);
      if (!raw) {
        const seed = createSeedData();
        window.localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!isValidPlatformData(parsed)) {
        const seed = createSeedData();
        window.localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
      return migratePlatformData(parsed);
    } catch {
      return createSeedData();
    }
  },

  savePlatformData(data: PlatformData): void {
    if (!canUseStorage()) return;
    try {
      window.localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Gracefully ignore storage quota errors so UI remains usable
    }
  },

  loadCarts(): CartByRestaurant {
    if (!canUseStorage()) return {};
    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {};
      }
      return parsed as CartByRestaurant;
    } catch {
      return {};
    }
  },

  saveCarts(carts: CartByRestaurant): void {
    if (!canUseStorage()) return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(carts));
    } catch {
      // Ignore quota errors
    }
  },

  resetDemoData(): { data: PlatformData; carts: CartByRestaurant } {
    const seed = createSeedData();
    const carts: CartByRestaurant = {};
    this.savePlatformData(seed);
    this.saveCarts(carts);
    return { data: seed, carts };
  },

  createRestaurant(
    data: PlatformData,
    input: CreateRestaurantInput
  ): { data: PlatformData; restaurant: Restaurant } {
    const restaurant = normalizeRestaurantInput(
      input,
      data.restaurants.map((r) => r.slug)
    );
    const next: PlatformData = {
      ...data,
      restaurants: [restaurant, ...data.restaurants],
    };
    this.savePlatformData(next);
    return { data: next, restaurant };
  },

  updateRestaurant(
    data: PlatformData,
    restaurantId: string,
    patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>
  ): PlatformData {
    const nextRestaurants = data.restaurants.map((r) => {
      if (r.id !== restaurantId) return r;
      const clean = sanitizeRestaurantPatch(patch, r);
      return {
        ...r,
        ...clean,
      };
    });

    const next: PlatformData = { ...data, restaurants: nextRestaurants };
    this.savePlatformData(next);
    return next;
  },

  createCategory(data: PlatformData, restaurantId: string, name: string): PlatformData {
    const scoped = filterByRestaurant(data.categories, restaurantId);
    const maxOrder = scoped.reduce((max, c) => Math.max(max, c.sortOrder), 0);
    const category: Category = {
      id: generateId('cat'),
      restaurantId,
      name: name.trim(),
      sortOrder: maxOrder + 1,
    };
    const next: PlatformData = {
      ...data,
      categories: [...data.categories, category],
    };
    this.savePlatformData(next);
    return next;
  },

  updateCategory(
    data: PlatformData,
    restaurantId: string,
    categoryId: string,
    name: string
  ): PlatformData {
    const nextCategories = data.categories.map((c) =>
      c.id === categoryId && c.restaurantId === restaurantId
        ? { ...c, name: name.trim() }
        : c
    );
    const next: PlatformData = { ...data, categories: nextCategories };
    this.savePlatformData(next);
    return next;
  },

  deleteCategory(
    data: PlatformData,
    restaurantId: string,
    categoryId: string
  ): PlatformData {
    const next: PlatformData = {
      ...data,
      categories: data.categories.filter(
        (c) => !(c.id === categoryId && c.restaurantId === restaurantId)
      ),
      menuItems: data.menuItems.filter(
        (m) => !(m.categoryId === categoryId && m.restaurantId === restaurantId)
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  createMenuItem(
    data: PlatformData,
    restaurantId: string,
    input: Omit<MenuItem, 'id' | 'restaurantId'>
  ): PlatformData {
    const item: MenuItem = {
      ...input,
      id: generateId('item'),
      restaurantId,
      name: input.name.trim(),
      description: input.description.trim(),
      price: Math.max(0, roundCurrency(input.price)),
      imageUrl: input.imageUrl.trim(),
    };
    const next: PlatformData = {
      ...data,
      menuItems: [...data.menuItems, item],
    };
    this.savePlatformData(next);
    return next;
  },

  updateMenuItem(
    data: PlatformData,
    restaurantId: string,
    menuItemId: string,
    patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
  ): PlatformData {
    const nextItems = data.menuItems.map((m) => {
      if (m.id !== menuItemId || m.restaurantId !== restaurantId) return m;
      return {
        ...m,
        ...patch,
        price:
          patch.price !== undefined
            ? Math.max(0, roundCurrency(patch.price))
            : m.price,
      };
    });
    const next: PlatformData = { ...data, menuItems: nextItems };
    this.savePlatformData(next);
    return next;
  },

  deleteMenuItem(
    data: PlatformData,
    restaurantId: string,
    menuItemId: string
  ): PlatformData {
    const next: PlatformData = {
      ...data,
      menuItems: data.menuItems.filter(
        (m) => !(m.id === menuItemId && m.restaurantId === restaurantId)
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  bulkImportMenu(
    data: PlatformData,
    restaurantId: string,
    items: BulkMenuImportItem[]
  ): { data: PlatformData; createdCategories: number; createdItems: number } {
    const existingCategories = filterByRestaurant(data.categories, restaurantId);
    const catIdByName = new Map<string, string>();
    for (const c of existingCategories) {
      catIdByName.set(c.name.trim().toLowerCase(), c.id);
    }

    let nextOrder = existingCategories.reduce(
      (max, c) => Math.max(max, c.sortOrder),
      0
    );
    const newCategories: Category[] = [];
    const newMenuItems: MenuItem[] = [];

    for (const item of items) {
      const catName = item.categoryName.trim();
      const catKey = catName.toLowerCase();
      let categoryId = catIdByName.get(catKey);
      if (!categoryId) {
        nextOrder += 1;
        categoryId = generateId('cat');
        catIdByName.set(catKey, categoryId);
        newCategories.push({
          id: categoryId,
          restaurantId,
          name: catName,
          sortOrder: nextOrder,
        });
      }
      newMenuItems.push({
        id: generateId('item'),
        restaurantId,
        categoryId,
        name: item.name.trim(),
        description: item.description.trim(),
        price: Math.max(0, roundCurrency(item.price)),
        imageUrl: item.imageUrl.trim(),
        isVeg: Boolean(item.isVeg),
        inStock: Boolean(item.inStock),
      });
    }

    const next: PlatformData = {
      ...data,
      categories: [...data.categories, ...newCategories],
      menuItems: [...data.menuItems, ...newMenuItems],
    };
    this.savePlatformData(next);
    return {
      data: next,
      createdCategories: newCategories.length,
      createdItems: newMenuItems.length,
    };
  },

  placeOrder(
    data: PlatformData,
    carts: CartByRestaurant,
    params: {
      orderId?: string;
      restaurant: Restaurant;
      customerName: string;
      customerPhone: string;
      deliveryAddress?: string;
      orderType: OrderType;
      tableNumber?: string;
      tableToken?: string;
      dineInPin?: string;
      paymentMethod: PaymentMethod;
      upiRef?: string;
      couponCode?: string;
      loyaltyRedeemed?: number;
    }
  ): { data: PlatformData; carts: CartByRestaurant; order: Order } {
    const { restaurant } = params;
    const cartItems = getCartForRestaurant(carts, restaurant.id);
    const loyaltyPct =
      restaurant.loyaltyEnabled === false ? 0 : restaurant.loyaltyPercent ?? 5;
    const customerProfile = getCustomerProfileByPhone(
      data.orders,
      restaurant.id,
      params.customerPhone,
      loyaltyPct
    );

    const validated = validateAndPriceOrder({
      restaurant,
      menuItems: data.menuItems,
      coupons: data.coupons ?? [],
      tables: data.tables ?? [],
      availableLoyaltyBalance: customerProfile?.loyaltyBalance ?? 0,
      request: {
        orderId: params.orderId,
        restaurantId: restaurant.id,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        deliveryAddress: params.deliveryAddress,
        orderType: params.orderType,
        tableToken: params.tableToken,
        dineInPin: params.dineInPin,
        paymentMethod: params.paymentMethod,
        upiRef: params.upiRef,
        couponCode: params.couponCode,
        loyaltyRedeemed: params.loyaltyRedeemed ?? 0,
        items: cartItems.map((c) => ({
          menuItemId: c.menuItemId,
          qty: c.qty,
          selectedVariantName: c.selectedVariant?.name,
          selectedAddonNames: c.selectedAddons?.map((a) => a.name),
          cookingNote: c.cookingNote,
          submittedPrice: c.price,
        })),
      },
    });

    const order: Order = {
      id: validated.orderId || generateDraftOrderId(),
      restaurantId: validated.restaurantId,
      customerName: validated.customerName,
      customerPhone: validated.customerPhone,
      deliveryAddress: validated.deliveryAddress,
      orderType: validated.orderType,
      tableNumber: validated.tableNumber,
      items: validated.items,
      subtotal: validated.subtotal,
      deliveryFee: validated.deliveryFee,
      packagingFee: validated.packagingFee,
      gstAmount: validated.gstAmount,
      grandTotal: validated.grandTotal,
      couponCode: validated.couponCode,
      discountAmount:
        validated.discountAmount > 0 ? validated.discountAmount : undefined,
      loyaltyRedeemed:
        validated.loyaltyRedeemed > 0 ? validated.loyaltyRedeemed : undefined,
      loyaltyEarned:
        validated.loyaltyEarned > 0 ? validated.loyaltyEarned : undefined,
      status: 'pending',
      paymentMethod: validated.paymentMethod,
      paymentStatus: validated.paymentStatus,
      upiRef: validated.upiRef,
      publicBillToken: generatePublicBillToken(),
      createdAt: new Date().toISOString(),
    };

    const nextData: PlatformData = {
      ...data,
      orders: [order, ...data.orders],
    };
    const nextCarts = setCartForRestaurant(carts, restaurant.id, []);

    this.savePlatformData(nextData);
    this.saveCarts(nextCarts);
    return { data: nextData, carts: nextCarts, order };
  },

  /**
   * Creates a walk-in / takeaway / phone order from the Owner Counter POS tab
   * strictly scoped to restaurant.id without disturbing the Customer Storefront cart.
   */
  createDirectOrder(
    data: PlatformData,
    params: {
      orderId?: string;
      restaurant: Restaurant;
      items: CartItem[];
      customerName?: string;
      customerPhone?: string;
      deliveryAddress?: string;
      orderType: OrderType;
      tableNumber?: string;
      paymentMethod: PaymentMethod;
      paymentStatus: PaymentStatus;
      upiRef?: string;
      status?: OrderStatus;
    }
  ): { data: PlatformData; order: Order } {
    const { restaurant } = params;
    const isolatedItems = params.items.filter(
      (item) => item.restaurantId === restaurant.id && item.qty > 0
    );
    if (isolatedItems.length === 0) {
      throw new Error('Add at least one dish to create an order.');
    }

    const subtotal = roundCurrency(
      isolatedItems.reduce((sum, item) => sum + item.price * item.qty, 0)
    );
    const bill = calculateBill({
      subtotal,
      deliveryFee: restaurant.deliveryFee,
      packagingFee: restaurant.packagingFee,
      gstPercent: restaurant.gstPercent,
      orderType: params.orderType,
    });

    const trimmedRef = params.upiRef?.trim();
    const order: Order = {
      id: params.orderId?.trim() || generateDraftOrderId(),
      restaurantId: restaurant.id,
      customerName: params.customerName?.trim() || 'Walk-in Guest',
      customerPhone: params.customerPhone?.trim() || '',
      deliveryAddress:
        params.orderType === 'delivery'
          ? params.deliveryAddress?.trim() || undefined
          : undefined,
      orderType: params.orderType,
      tableNumber:
        params.orderType === 'dine_in'
          ? params.tableNumber?.trim() || undefined
          : undefined,
      items: isolatedItems.map((c) => ({
        menuItemId: c.menuItemId,
        name: c.name,
        price: c.price,
        qty: c.qty,
        isVeg: c.isVeg,
        selectedVariant: c.selectedVariant,
        selectedAddons: c.selectedAddons,
        cookingNote: c.cookingNote?.trim() || undefined,
      })),
      subtotal: bill.subtotal,
      deliveryFee: bill.deliveryFee,
      packagingFee: bill.packagingFee,
      gstAmount: bill.gstAmount,
      grandTotal: bill.grandTotal,
      status: params.status ?? 'accepted',
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentStatus,
      upiRef:
        params.paymentMethod === 'upi_qr' && trimmedRef ? trimmedRef : undefined,
      publicBillToken: generatePublicBillToken(),
      createdAt: new Date().toISOString(),
    };

    const nextData: PlatformData = {
      ...data,
      orders: [order, ...data.orders],
    };
    this.savePlatformData(nextData);
    return { data: nextData, order };
  },

  updateOrderStatus(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    status: OrderStatus
  ): PlatformData {
    const nextOrders = data.orders.map((o) =>
      o.id === orderId && o.restaurantId === restaurantId ? { ...o, status } : o
    );
    const next: PlatformData = { ...data, orders: nextOrders };
    this.savePlatformData(next);
    return next;
  },

  updateOrderPaymentStatus(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    paymentStatus: PaymentStatus
  ): PlatformData {
    const nextOrders = data.orders.map((o) =>
      o.id === orderId && o.restaurantId === restaurantId
        ? { ...o, paymentStatus }
        : o
    );
    const next: PlatformData = { ...data, orders: nextOrders };
    this.savePlatformData(next);
    return next;
  },

  markOrderEBillSent(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    customerPhone?: string
  ): PlatformData {
    const sentAt = new Date().toISOString();
    const cleanPhone = customerPhone?.trim();
    const nextOrders = data.orders.map((o) =>
      o.id === orderId && o.restaurantId === restaurantId
        ? {
            ...o,
            ebillSentAt: sentAt,
            customerPhone: cleanPhone ? cleanPhone : o.customerPhone,
          }
        : o
    );
    const next: PlatformData = { ...data, orders: nextOrders };
    this.savePlatformData(next);
    return next;
  },

  createCoupon(
    data: PlatformData,
    restaurantId: string,
    input: {
      code: string;
      discountType: CouponDiscountType;
      value: number;
      minOrderAmount: number;
      isActive: boolean;
    }
  ): PlatformData {
    const coupon: Coupon = {
      id: generateId('cpn'),
      restaurantId,
      code: normalizeCouponCode(input.code),
      discountType: input.discountType,
      value:
        input.discountType === 'percent'
          ? Math.max(1, Math.min(100, roundCurrency(input.value)))
          : Math.max(1, roundCurrency(input.value)),
      minOrderAmount: Math.max(0, roundCurrency(input.minOrderAmount)),
      isActive: Boolean(input.isActive),
      createdAt: new Date().toISOString(),
    };
    const next: PlatformData = {
      ...data,
      coupons: [coupon, ...(data.coupons ?? [])],
    };
    this.savePlatformData(next);
    return next;
  },

  updateCoupon(
    data: PlatformData,
    restaurantId: string,
    couponId: string,
    patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
  ): PlatformData {
    const nextCoupons = (data.coupons ?? []).map((c) => {
      if (c.id !== couponId || c.restaurantId !== restaurantId) return c;
      const discountType = patch.discountType ?? c.discountType;
      const nextValue = patch.value !== undefined ? patch.value : c.value;
      return {
        ...c,
        ...patch,
        code: patch.code !== undefined ? normalizeCouponCode(patch.code) : c.code,
        discountType,
        value:
          discountType === 'percent'
            ? Math.max(1, Math.min(100, roundCurrency(nextValue)))
            : Math.max(1, roundCurrency(nextValue)),
        minOrderAmount:
          patch.minOrderAmount !== undefined
            ? Math.max(0, roundCurrency(patch.minOrderAmount))
            : c.minOrderAmount,
      };
    });
    const next: PlatformData = { ...data, coupons: nextCoupons };
    this.savePlatformData(next);
    return next;
  },

  deleteCoupon(
    data: PlatformData,
    restaurantId: string,
    couponId: string
  ): PlatformData {
    const next: PlatformData = {
      ...data,
      coupons: (data.coupons ?? []).filter(
        (c) => !(c.id === couponId && c.restaurantId === restaurantId)
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  submitOrderRatingFeedback(
    data: PlatformData,
    restaurantId: string,
    params: {
      orderId: string;
      customerName: string;
      customerPhone: string;
      rating: number;
      comment: string;
    }
  ): PlatformData {
    const clampedRating = Math.max(1, Math.min(5, Math.round(params.rating)));
    const safeOrderId = sanitizeOrderId(params.orderId);
    const nextOrders = data.orders.map((o) =>
      o.id === safeOrderId && o.restaurantId === restaurantId
        ? { ...o, customerRating: clampedRating }
        : o
    );

    const nextFeedback = [...(data.customerFeedback ?? [])];
    if (clampedRating <= 3) {
      const fb: CustomerFeedback = {
        id: generateId('fb'),
        restaurantId,
        orderId: safeOrderId,
        customerName: sanitizeCustomerName(params.customerName),
        customerPhone: sanitizeIndianPhone(params.customerPhone),
        rating: clampedRating,
        comment: sanitizeFeedbackComment(params.comment),
        createdAt: new Date().toISOString(),
      };
      nextFeedback.unshift(fb);
    }

    const next: PlatformData = {
      ...data,
      orders: nextOrders,
      customerFeedback: nextFeedback,
    };
    this.savePlatformData(next);
    return next;
  },

  createRestaurantTable(
    data: PlatformData,
    restaurantId: string,
    tableNumberRaw: string
  ): { data: PlatformData; table: RestaurantTable } {
    const tableNumber = sanitizeTableNumber(tableNumberRaw);
    if (!tableNumber) {
      throw new Error('Please enter a valid table number or label (e.g., 7, A1).');
    }
    const existing = (data.tables ?? []).find(
      (t) =>
        t.restaurantId === restaurantId &&
        t.tableNumber.toLowerCase() === tableNumber.toLowerCase()
    );
    if (existing) {
      throw new Error(`Table "${tableNumber}" already exists.`);
    }
    const table: RestaurantTable = {
      id: generateId('tbl'),
      restaurantId,
      tableNumber,
      qrToken: generateSecureTableToken(16),
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const next: PlatformData = {
      ...data,
      tables: [...(data.tables ?? []), table],
    };
    this.savePlatformData(next);
    return { data: next, table };
  },

  regenerateTableToken(
    data: PlatformData,
    restaurantId: string,
    tableId: string
  ): { data: PlatformData; table: RestaurantTable | null } {
    let updated: RestaurantTable | null = null;
    const nextTables = (data.tables ?? []).map((t) => {
      if (t.id === tableId && t.restaurantId === restaurantId) {
        updated = { ...t, qrToken: generateSecureTableToken(16) };
        return updated;
      }
      return t;
    });
    const next: PlatformData = { ...data, tables: nextTables };
    this.savePlatformData(next);
    return { data: next, table: updated };
  },

  toggleTableActive(
    data: PlatformData,
    restaurantId: string,
    tableId: string,
    isActive: boolean
  ): PlatformData {
    const next: PlatformData = {
      ...data,
      tables: (data.tables ?? []).map((t) =>
        t.id === tableId && t.restaurantId === restaurantId
          ? { ...t, isActive: Boolean(isActive) }
          : t
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  deleteRestaurantTable(
    data: PlatformData,
    restaurantId: string,
    tableId: string
  ): PlatformData {
    const next: PlatformData = {
      ...data,
      tables: (data.tables ?? []).filter(
        (t) => !(t.id === tableId && t.restaurantId === restaurantId)
      ),
    };
    this.savePlatformData(next);
    return next;
  },

  updateCartItemQty(
    carts: CartByRestaurant,
    restaurantId: string,
    item: MenuItem,
    delta: number
  ): CartByRestaurant {
    if (item.restaurantId !== restaurantId) return carts;
    const current = getCartForRestaurant(carts, restaurantId);
    const existingIndex = current.findIndex(
      (c) => getCartLineKey(c) === item.id
    );
    let nextItems: CartItem[];

    if (existingIndex === -1) {
      if (delta <= 0) return carts;
      nextItems = [
        ...current,
        {
          cartKey: item.id,
          menuItemId: item.id,
          restaurantId,
          name: item.name,
          price: item.price,
          qty: delta,
          isVeg: item.isVeg,
          imageUrl: item.imageUrl,
        },
      ];
    } else {
      const nextQty = current[existingIndex].qty + delta;
      if (nextQty <= 0) {
        nextItems = current.filter((_, idx) => idx !== existingIndex);
      } else {
        nextItems = current.map((c, idx) =>
          idx === existingIndex
            ? { ...c, qty: nextQty, price: item.price, name: item.name }
            : c
        );
      }
    }

    const nextCarts = setCartForRestaurant(carts, restaurantId, nextItems);
    this.saveCarts(nextCarts);
    return nextCarts;
  },

  addCustomizedCartItem(
    carts: CartByRestaurant,
    restaurantId: string,
    item: MenuItem,
    options: {
      unitPrice: number;
      qty?: number;
      selectedVariant?: MenuItemVariant;
      selectedAddons?: MenuItemAddon[];
      cookingNote?: string;
    }
  ): CartByRestaurant {
    if (item.restaurantId !== restaurantId) return carts;
    const qtyToAdd = Math.max(1, Math.floor(options.qty ?? 1));
    const trimmedNote = options.cookingNote?.trim() || undefined;
    const addons = options.selectedAddons?.length ? options.selectedAddons : undefined;
    const cartKey = buildCartLineKey({
      menuItemId: item.id,
      selectedVariant: options.selectedVariant,
      selectedAddons: addons,
      cookingNote: trimmedNote,
    });

    const current = getCartForRestaurant(carts, restaurantId);
    const existingIndex = current.findIndex((c) => getCartLineKey(c) === cartKey);

    let nextItems: CartItem[];
    if (existingIndex === -1) {
      nextItems = [
        ...current,
        {
          cartKey,
          menuItemId: item.id,
          restaurantId,
          name: item.name,
          price: Math.max(0, roundCurrency(options.unitPrice)),
          qty: qtyToAdd,
          isVeg: item.isVeg,
          imageUrl: item.imageUrl,
          selectedVariant: options.selectedVariant,
          selectedAddons: addons,
          cookingNote: trimmedNote,
        },
      ];
    } else {
      nextItems = current.map((c, idx) =>
        idx === existingIndex
          ? {
              ...c,
              qty: c.qty + qtyToAdd,
              price: Math.max(0, roundCurrency(options.unitPrice)),
            }
          : c
      );
    }

    const nextCarts = setCartForRestaurant(carts, restaurantId, nextItems);
    this.saveCarts(nextCarts);
    return nextCarts;
  },

  updateCartLineQty(
    carts: CartByRestaurant,
    restaurantId: string,
    cartKey: string,
    delta: number
  ): CartByRestaurant {
    const current = getCartForRestaurant(carts, restaurantId);
    const idx = current.findIndex((c) => getCartLineKey(c) === cartKey);
    if (idx === -1) return carts;

    const nextQty = current[idx].qty + delta;
    const nextItems =
      nextQty <= 0
        ? current.filter((_, i) => i !== idx)
        : current.map((c, i) => (i === idx ? { ...c, qty: nextQty } : c));

    const nextCarts = setCartForRestaurant(carts, restaurantId, nextItems);
    this.saveCarts(nextCarts);
    return nextCarts;
  },

  reorderItemsToCart(
    carts: CartByRestaurant,
    restaurantId: string,
    orderItems: OrderItem[],
    menuItems: MenuItem[]
  ): CartByRestaurant {
    const menuById = new Map(
      menuItems.filter((m) => m.restaurantId === restaurantId).map((m) => [m.id, m])
    );
    let nextCarts = carts;
    for (const orderItem of orderItems) {
      const liveItem = menuById.get(orderItem.menuItemId);
      if (!liveItem || !liveItem.inStock) continue;
      nextCarts = this.addCustomizedCartItem(nextCarts, restaurantId, liveItem, {
        unitPrice: orderItem.price,
        qty: orderItem.qty,
        selectedVariant: orderItem.selectedVariant,
        selectedAddons: orderItem.selectedAddons,
        cookingNote: orderItem.cookingNote,
      });
    }
    return nextCarts;
  },

  clearRestaurantCart(
    carts: CartByRestaurant,
    restaurantId: string
  ): CartByRestaurant {
    const nextCarts = setCartForRestaurant(carts, restaurantId, []);
    this.saveCarts(nextCarts);
    return nextCarts;
  },

  // ---------------------------------------------------------------------------
  // Dual-mode async operations (Supabase when configured, else localStorage)
  // ---------------------------------------------------------------------------
  async fetchPlatformData(): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.loadPlatformData();
    }

    const [restRes, catRes, itemRes, couponRes, sessionRes] = await Promise.all([
      client.from('restaurants').select('*').order('created_at', { ascending: false }),
      client.from('categories').select('*').order('sort_order', { ascending: true }),
      client.from('menu_items').select('*').order('name', { ascending: true }),
      client.from('coupons').select('*').order('created_at', { ascending: false }),
      client.auth.getSession(),
    ]);

    if (restRes.error) throw new Error(restRes.error.message);
    if (catRes.error) throw new Error(catRes.error.message);
    if (itemRes.error) throw new Error(itemRes.error.message);

    const coupons: Coupon[] =
      !couponRes.error && couponRes.data
        ? (couponRes.data as CouponRow[]).map(mapCouponFromRow)
        : [];

    // Orders, customer feedback & table QR tokens are protected by RLS; fetch only when authenticated as staff.
    let orders: Order[] = [];
    let customerFeedback: CustomerFeedback[] = [];
    let tables: RestaurantTable[] = [];
    if (sessionRes.data.session) {
      const [orderRes, fbRes, tableRes] = await Promise.all([
        client.from('orders').select('*').order('created_at', { ascending: false }),
        client
          .from('customer_feedback')
          .select('*')
          .order('created_at', { ascending: false }),
        client
          .from('restaurant_tables')
          .select('*')
          .order('created_at', { ascending: true }),
      ]);
      if (!orderRes.error && orderRes.data) {
        orders = (orderRes.data as OrderRow[]).map(mapOrderFromRow);
      }
      if (!fbRes.error && fbRes.data) {
        customerFeedback = (fbRes.data as CustomerFeedbackRow[]).map(
          mapCustomerFeedbackFromRow
        );
      }
      if (!tableRes.error && tableRes.data) {
        tables = (tableRes.data as RestaurantTableRow[]).map(mapRestaurantTableFromRow);
      }
    }

    return {
      restaurants: ((restRes.data ?? []) as RestaurantRow[]).map(mapRestaurantFromRow),
      categories: ((catRes.data ?? []) as CategoryRow[]).map(mapCategoryFromRow),
      menuItems: ((itemRes.data ?? []) as MenuItemRow[]).map(mapMenuItemFromRow),
      orders,
      coupons,
      customerFeedback,
      tables,
    };
  },

  async createRestaurantAsync(
    data: PlatformData,
    input: CreateRestaurantInput
  ): Promise<{ data: PlatformData; restaurant: Restaurant }> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createRestaurant(data, input);
    }

    const restaurant = normalizeRestaurantInput(
      input,
      data.restaurants.map((r) => r.slug)
    );
    const { data: inserted, error } = await client
      .from('restaurants')
      .insert({
        id: restaurant.id,
        ...mapRestaurantPatchToRow({
          slug: restaurant.slug,
          name: restaurant.name,
          tagline: restaurant.tagline,
          logoUrl: restaurant.logoUrl,
          bannerUrl: restaurant.bannerUrl,
          primaryColor: restaurant.primaryColor,
          phone: restaurant.phone,
          address: restaurant.address,
          isOpen: restaurant.isOpen,
          isActive: restaurant.isActive,
          deliveryFee: restaurant.deliveryFee,
          packagingFee: restaurant.packagingFee,
          gstPercent: restaurant.gstPercent,
          minOrderAmount: restaurant.minOrderAmount,
          upiId: restaurant.upiId,
          upiQrImageUrl: restaurant.upiQrImageUrl,
          paymentModes: restaurant.paymentModes,
          loyaltyPercent: restaurant.loyaltyPercent,
          loyaltyEnabled: restaurant.loyaltyEnabled,
          googleReviewUrl: restaurant.googleReviewUrl,
          openingTime: restaurant.openingTime,
          closingTime: restaurant.closingTime,
          overrideHours: restaurant.overrideHours,
          gstin: restaurant.gstin,
          fssaiNumber: restaurant.fssaiNumber,
          receiptPaperSize: restaurant.receiptPaperSize,
          receiptFooterNote: restaurant.receiptFooterNote,
          requireDineInPin: restaurant.requireDineInPin,
          dineInPin: restaurant.dineInPin,
        }),
        created_at: restaurant.createdAt,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    const mapped = mapRestaurantFromRow(inserted as RestaurantRow);
    return {
      data: { ...data, restaurants: [mapped, ...data.restaurants] },
      restaurant: mapped,
    };
  },

  async updateRestaurantAsync(
    data: PlatformData,
    restaurantId: string,
    patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateRestaurant(data, restaurantId, patch);
    }

    const existing = data.restaurants.find((r) => r.id === restaurantId);
    const clean = sanitizeRestaurantPatch(patch, existing);
    const { data: updated, error } = await client
      .from('restaurants')
      .update(mapRestaurantPatchToRow(clean))
      .eq('id', restaurantId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    const mapped = mapRestaurantFromRow(updated as RestaurantRow);
    return {
      ...data,
      restaurants: data.restaurants.map((r) => (r.id === restaurantId ? mapped : r)),
    };
  },

  async createCategoryAsync(
    data: PlatformData,
    restaurantId: string,
    name: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createCategory(data, restaurantId, name);
    }

    const scoped = filterByRestaurant(data.categories, restaurantId);
    const maxOrder = scoped.reduce((max, c) => Math.max(max, c.sortOrder), 0);
    const payload = {
      id: generateId('cat'),
      restaurant_id: restaurantId,
      name: name.trim(),
      sort_order: maxOrder + 1,
    };

    const { data: inserted, error } = await client
      .from('categories')
      .insert(payload)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return {
      ...data,
      categories: [...data.categories, mapCategoryFromRow(inserted as CategoryRow)],
    };
  },

  async updateCategoryAsync(
    data: PlatformData,
    restaurantId: string,
    categoryId: string,
    name: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateCategory(data, restaurantId, categoryId, name);
    }

    const { data: updated, error } = await client
      .from('categories')
      .update({ name: name.trim() })
      .eq('id', categoryId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    const mapped = mapCategoryFromRow(updated as CategoryRow);
    return {
      ...data,
      categories: data.categories.map((c) =>
        c.id === categoryId && c.restaurantId === restaurantId ? mapped : c
      ),
    };
  },

  async deleteCategoryAsync(
    data: PlatformData,
    restaurantId: string,
    categoryId: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.deleteCategory(data, restaurantId, categoryId);
    }

    const { error } = await client
      .from('categories')
      .delete()
      .eq('id', categoryId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    return {
      ...data,
      categories: data.categories.filter(
        (c) => !(c.id === categoryId && c.restaurantId === restaurantId)
      ),
      menuItems: data.menuItems.filter(
        (m) => !(m.categoryId === categoryId && m.restaurantId === restaurantId)
      ),
    };
  },

  async createMenuItemAsync(
    data: PlatformData,
    restaurantId: string,
    input: Omit<MenuItem, 'id' | 'restaurantId'>
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createMenuItem(data, restaurantId, input);
    }

    const payload = {
      id: generateId('item'),
      restaurant_id: restaurantId,
      category_id: input.categoryId,
      name: input.name.trim(),
      description: input.description.trim(),
      price: Math.max(0, roundCurrency(input.price)),
      image_url: input.imageUrl.trim(),
      is_veg: Boolean(input.isVeg),
      in_stock: Boolean(input.inStock),
      variants: input.variants ?? [],
      addons: input.addons ?? [],
    };

    const { data: inserted, error } = await client
      .from('menu_items')
      .insert(payload)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return {
      ...data,
      menuItems: [...data.menuItems, mapMenuItemFromRow(inserted as MenuItemRow)],
    };
  },

  async updateMenuItemAsync(
    data: PlatformData,
    restaurantId: string,
    menuItemId: string,
    patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateMenuItem(data, restaurantId, menuItemId, patch);
    }

    const cleanPatch = {
      ...patch,
      ...(patch.price !== undefined
        ? { price: Math.max(0, roundCurrency(patch.price)) }
        : {}),
    };
    const { data: updated, error } = await client
      .from('menu_items')
      .update(mapMenuItemPatchToRow(cleanPatch))
      .eq('id', menuItemId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    const mapped = mapMenuItemFromRow(updated as MenuItemRow);
    return {
      ...data,
      menuItems: data.menuItems.map((m) =>
        m.id === menuItemId && m.restaurantId === restaurantId ? mapped : m
      ),
    };
  },

  async deleteMenuItemAsync(
    data: PlatformData,
    restaurantId: string,
    menuItemId: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.deleteMenuItem(data, restaurantId, menuItemId);
    }

    const { error } = await client
      .from('menu_items')
      .delete()
      .eq('id', menuItemId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    return {
      ...data,
      menuItems: data.menuItems.filter(
        (m) => !(m.id === menuItemId && m.restaurantId === restaurantId)
      ),
    };
  },

  async bulkImportMenuAsync(
    data: PlatformData,
    restaurantId: string,
    items: BulkMenuImportItem[]
  ): Promise<{ data: PlatformData; createdCategories: number; createdItems: number }> {
    const client = getSupabaseClient();
    if (!client) {
      return this.bulkImportMenu(data, restaurantId, items);
    }
    if (items.length === 0) {
      return { data, createdCategories: 0, createdItems: 0 };
    }

    const existingCategories = filterByRestaurant(data.categories, restaurantId);
    const catIdByName = new Map<string, string>();
    for (const c of existingCategories) {
      catIdByName.set(c.name.trim().toLowerCase(), c.id);
    }

    let nextOrder = existingCategories.reduce(
      (max, c) => Math.max(max, c.sortOrder),
      0
    );
    const missingCategoryRows: {
      id: string;
      restaurant_id: string;
      name: string;
      sort_order: number;
    }[] = [];

    for (const item of items) {
      const catName = item.categoryName.trim();
      const catKey = catName.toLowerCase();
      if (!catIdByName.has(catKey)) {
        nextOrder += 1;
        const newId = generateId('cat');
        catIdByName.set(catKey, newId);
        missingCategoryRows.push({
          id: newId,
          restaurant_id: restaurantId,
          name: catName,
          sort_order: nextOrder,
        });
      }
    }

    let insertedCategories: Category[] = [];
    if (missingCategoryRows.length > 0) {
      const { data: catData, error: catErr } = await client
        .from('categories')
        .insert(missingCategoryRows)
        .select();
      if (catErr) throw new Error(catErr.message);
      insertedCategories = ((catData ?? []) as CategoryRow[]).map(mapCategoryFromRow);
      for (const c of insertedCategories) {
        catIdByName.set(c.name.trim().toLowerCase(), c.id);
      }
    }

    const menuRows = items.map((item) => {
      const categoryId = catIdByName.get(item.categoryName.trim().toLowerCase()) || '';
      return {
        id: generateId('item'),
        restaurant_id: restaurantId,
        category_id: categoryId,
        name: item.name.trim(),
        description: item.description.trim(),
        price: Math.max(0, roundCurrency(item.price)),
        image_url: item.imageUrl.trim(),
        is_veg: Boolean(item.isVeg),
        in_stock: Boolean(item.inStock),
      };
    });

    const { data: itemData, error: itemErr } = await client
      .from('menu_items')
      .insert(menuRows)
      .select();
    if (itemErr) throw new Error(itemErr.message);
    const insertedItems = ((itemData ?? []) as MenuItemRow[]).map(mapMenuItemFromRow);

    return {
      data: {
        ...data,
        categories: [...data.categories, ...insertedCategories],
        menuItems: [...data.menuItems, ...insertedItems],
      },
      createdCategories: insertedCategories.length,
      createdItems: insertedItems.length,
    };
  },

  async placeOrderAsync(
    data: PlatformData,
    carts: CartByRestaurant,
    params: {
      orderId?: string;
      restaurant: Restaurant;
      customerName: string;
      customerPhone: string;
      deliveryAddress?: string;
      orderType: OrderType;
      tableNumber?: string;
      tableToken?: string;
      dineInPin?: string;
      paymentMethod: PaymentMethod;
      upiRef?: string;
      couponCode?: string;
      loyaltyRedeemed?: number;
    }
  ): Promise<{ data: PlatformData; carts: CartByRestaurant; order: Order }> {
    const { restaurant } = params;
    const cartItems = getCartForRestaurant(carts, restaurant.id);
    const loyaltyPct =
      restaurant.loyaltyEnabled === false ? 0 : restaurant.loyaltyPercent ?? 5;
    const customerProfile = getCustomerProfileByPhone(
      data.orders,
      restaurant.id,
      params.customerPhone,
      loyaltyPct
    );

    const client = getSupabaseClient();

    // In Demo Mode validate strictly against data.tables before calling /api/orders.
    // In Live Cloud mode, anon visitors cannot read restaurant_tables directly, so /api/orders
    // and place_public_order RPC perform authoritative tableToken + Dine-in PIN verification.
    const tablesForLocalCheck: RestaurantTable[] =
      !client
        ? data.tables ?? []
        : params.orderType === 'dine_in' && params.tableToken
          ? [
              {
                id: 'pending_server_check',
                restaurantId: restaurant.id,
                tableNumber: params.tableNumber || 'Verified',
                qrToken: params.tableToken,
                isActive: true,
                createdAt: '',
              },
            ]
          : [];

    const clientValidated = validateAndPriceOrder({
      restaurant,
      menuItems: data.menuItems,
      coupons: data.coupons ?? [],
      tables: tablesForLocalCheck,
      availableLoyaltyBalance: customerProfile?.loyaltyBalance ?? 0,
      request: {
        orderId: params.orderId,
        restaurantId: restaurant.id,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        deliveryAddress: params.deliveryAddress,
        orderType: params.orderType,
        tableToken: params.tableToken,
        dineInPin: params.dineInPin,
        paymentMethod: params.paymentMethod,
        upiRef: params.upiRef,
        couponCode: params.couponCode,
        loyaltyRedeemed: params.loyaltyRedeemed ?? 0,
        items: cartItems.map((c) => ({
          menuItemId: c.menuItemId,
          qty: c.qty,
          selectedVariantName: c.selectedVariant?.name,
          selectedAddonNames: c.selectedAddons?.map((a) => a.name),
          cookingNote: c.cookingNote,
          submittedPrice: c.price,
        })),
      },
    });

    // Always route public customer checkout through /api/orders for rate limiting,
    // server-side anti-tampering validation, tableToken + PIN check, and authoritative RPC insertion.
    const apiPayload = {
      orderId: clientValidated.orderId,
      restaurantId: clientValidated.restaurantId,
      customerName: clientValidated.customerName,
      customerPhone: clientValidated.customerPhone,
      deliveryAddress: clientValidated.deliveryAddress,
      orderType: clientValidated.orderType,
      tableToken: params.orderType === 'dine_in' ? params.tableToken : undefined,
      dineInPin: params.orderType === 'dine_in' ? params.dineInPin : undefined,
      paymentMethod: clientValidated.paymentMethod,
      upiRef: clientValidated.upiRef,
      couponCode: clientValidated.couponCode,
      loyaltyRedeemed: clientValidated.loyaltyRedeemed,
      submittedGrandTotal: clientValidated.grandTotal,
      items: cartItems.map((c) => ({
        menuItemId: c.menuItemId,
        qty: c.qty,
        selectedVariantName: c.selectedVariant?.name,
        selectedAddonNames: c.selectedAddons?.map((a) => a.name),
        cookingNote: c.cookingNote,
        submittedPrice: c.price,
      })),
    };

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      });
      const json = (await response.json().catch(() => null)) as
        | { mode?: string; order?: Order; error?: string }
        | null;

      if (!response.ok) {
        throw new Error(
          json?.error || 'Could not place your order right now. Please try again.'
        );
      }

      if (json?.mode === 'supabase' && json.order) {
        const nextCarts = setCartForRestaurant(carts, restaurant.id, []);
        this.saveCarts(nextCarts);
        const nextData: PlatformData = {
          ...data,
          orders: [
            json.order,
            ...data.orders.filter((o) => o.id !== json.order!.id),
          ],
        };
        return { data: nextData, carts: nextCarts, order: json.order };
      }

      if (!client) {
        return this.placeOrder(data, carts, params);
      }
    }

    if (!client) {
      return this.placeOrder(data, carts, params);
    }

    // Fallback when called outside browser fetch context in Live Cloud mode:
    // invoke the authoritative SECURITY DEFINER RPC directly (never raw INSERT).
    const { data: rpcOrder, error } = await client.rpc('place_public_order', {
      p_order_id: clientValidated.orderId ?? null,
      p_restaurant_id: clientValidated.restaurantId,
      p_customer_name: clientValidated.customerName,
      p_customer_phone: clientValidated.customerPhone,
      p_delivery_address: clientValidated.deliveryAddress ?? null,
      p_order_type: clientValidated.orderType,
      p_table_number: null,
      p_payment_method: clientValidated.paymentMethod,
      p_payment_status: null,
      p_upi_ref: clientValidated.upiRef ?? null,
      p_coupon_code: clientValidated.couponCode ?? null,
      p_loyalty_redeemed: clientValidated.loyaltyRedeemed,
      p_submitted_grand_total: clientValidated.grandTotal,
      p_table_token: params.orderType === 'dine_in' ? params.tableToken ?? null : null,
      p_dine_in_pin: params.orderType === 'dine_in' ? params.dineInPin ?? null : null,
      p_items: apiPayload.items,
    });
    if (error || !rpcOrder) {
      throw new Error(error?.message || 'Unable to place order at this time.');
    }

    const order = mapOrderFromRow(rpcOrder as OrderRow);
    const nextCarts = setCartForRestaurant(carts, restaurant.id, []);
    this.saveCarts(nextCarts);
    const nextData: PlatformData = {
      ...data,
      orders: [order, ...data.orders.filter((o) => o.id !== order.id)],
    };
    return { data: nextData, carts: nextCarts, order };
  },

  async createDirectOrderAsync(
    data: PlatformData,
    params: {
      orderId?: string;
      restaurant: Restaurant;
      items: CartItem[];
      customerName?: string;
      customerPhone?: string;
      deliveryAddress?: string;
      orderType: OrderType;
      tableNumber?: string;
      paymentMethod: PaymentMethod;
      paymentStatus: PaymentStatus;
      upiRef?: string;
      status?: OrderStatus;
    }
  ): Promise<{ data: PlatformData; order: Order }> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createDirectOrder(data, params);
    }

    const { restaurant } = params;
    const isolatedItems = params.items.filter(
      (item) => item.restaurantId === restaurant.id && item.qty > 0
    );
    if (isolatedItems.length === 0) {
      throw new Error('Add at least one dish to create an order.');
    }

    const subtotal = roundCurrency(
      isolatedItems.reduce((sum, item) => sum + item.price * item.qty, 0)
    );
    const bill = calculateBill({
      subtotal,
      deliveryFee: restaurant.deliveryFee,
      packagingFee: restaurant.packagingFee,
      gstPercent: restaurant.gstPercent,
      orderType: params.orderType,
    });

    const trimmedRef = params.upiRef?.trim();
    const order: Order = {
      id: params.orderId?.trim() || generateDraftOrderId(),
      restaurantId: restaurant.id,
      customerName: params.customerName?.trim() || 'Walk-in Guest',
      customerPhone: params.customerPhone?.trim() || '',
      deliveryAddress:
        params.orderType === 'delivery'
          ? params.deliveryAddress?.trim() || undefined
          : undefined,
      orderType: params.orderType,
      tableNumber:
        params.orderType === 'dine_in'
          ? params.tableNumber?.trim() || undefined
          : undefined,
      items: isolatedItems.map((c) => ({
        menuItemId: c.menuItemId,
        name: c.name,
        price: c.price,
        qty: c.qty,
        isVeg: c.isVeg,
        selectedVariant: c.selectedVariant,
        selectedAddons: c.selectedAddons,
        cookingNote: c.cookingNote?.trim() || undefined,
      })),
      subtotal: bill.subtotal,
      deliveryFee: bill.deliveryFee,
      packagingFee: bill.packagingFee,
      gstAmount: bill.gstAmount,
      grandTotal: bill.grandTotal,
      status: params.status ?? 'accepted',
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentStatus,
      upiRef:
        params.paymentMethod === 'upi_qr' && trimmedRef ? trimmedRef : undefined,
      publicBillToken: generatePublicBillToken(),
      createdAt: new Date().toISOString(),
    };

    const { error } = await client.from('orders').insert(mapOrderToInsertRow(order));
    if (error) throw new Error(error.message);

    const nextData: PlatformData = {
      ...data,
      orders: [order, ...data.orders.filter((o) => o.id !== order.id)],
    };
    return { data: nextData, order };
  },

  async updateOrderStatusAsync(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    status: OrderStatus
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateOrderStatus(data, restaurantId, orderId, status);
    }

    const { error } = await client
      .from('orders')
      .update({ status })
      .eq('id', orderId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    return {
      ...data,
      orders: data.orders.map((o) =>
        o.id === orderId && o.restaurantId === restaurantId ? { ...o, status } : o
      ),
    };
  },

  async updateOrderPaymentStatusAsync(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    paymentStatus: PaymentStatus
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateOrderPaymentStatus(data, restaurantId, orderId, paymentStatus);
    }

    const { error } = await client
      .from('orders')
      .update({ payment_status: paymentStatus })
      .eq('id', orderId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    return {
      ...data,
      orders: data.orders.map((o) =>
        o.id === orderId && o.restaurantId === restaurantId
          ? { ...o, paymentStatus }
          : o
      ),
    };
  },

  async markOrderEBillSentAsync(
    data: PlatformData,
    restaurantId: string,
    orderId: string,
    customerPhone?: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.markOrderEBillSent(data, restaurantId, orderId, customerPhone);
    }

    const sentAt = new Date().toISOString();
    const cleanPhone = customerPhone?.trim();
    const patch: Record<string, unknown> = { ebill_sent_at: sentAt };
    if (cleanPhone) patch.customer_phone = cleanPhone;

    const { error } = await client
      .from('orders')
      .update(patch)
      .eq('id', orderId)
      .eq('restaurant_id', restaurantId);

    if (error) throw new Error(error.message);
    return {
      ...data,
      orders: data.orders.map((o) =>
        o.id === orderId && o.restaurantId === restaurantId
          ? {
              ...o,
              ebillSentAt: sentAt,
              customerPhone: cleanPhone ? cleanPhone : o.customerPhone,
            }
          : o
      ),
    };
  },

  async fetchPublicInvoice(
    orderIdOrToken: string
  ): Promise<PublicInvoicePayload | null> {
    const cleanToken = (orderIdOrToken || '').trim();
    if (!cleanToken) return null;

    const client = getSupabaseClient();
    if (client) {
      let result = await client.rpc('get_public_order_receipt', {
        p_order_id: cleanToken,
      });
      if (result.error) {
        result = await client.rpc('get_public_invoice', {
          target_order_id: cleanToken,
        });
      }
      if (result.error || !result.data) return null;
      const payload = result.data as { order?: OrderRow; restaurant?: RestaurantRow };
      if (!payload.order || !payload.restaurant) return null;
      const mappedOrder = mapOrderFromRow(payload.order);
      return {
        order: {
          ...mappedOrder,
          customerPhone: maskPhoneNumber(mappedOrder.customerPhone),
          deliveryAddress: undefined,
        },
        restaurant: mapRestaurantFromRow(payload.restaurant),
      };
    }

    const localData = this.loadPlatformData();
    const order = localData.orders.find(
      (o) => (o.publicBillToken && o.publicBillToken === cleanToken) || o.id === cleanToken
    );
    if (!order) return null;
    const restaurant = localData.restaurants.find((r) => r.id === order.restaurantId);
    if (!restaurant) return null;
    return {
      order: {
        ...order,
        customerPhone: maskPhoneNumber(order.customerPhone),
        deliveryAddress: undefined,
      },
      restaurant,
    };
  },

  async createCouponAsync(
    data: PlatformData,
    restaurantId: string,
    input: {
      code: string;
      discountType: CouponDiscountType;
      value: number;
      minOrderAmount: number;
      isActive: boolean;
    }
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createCoupon(data, restaurantId, input);
    }

    const payload = {
      id: generateId('cpn'),
      restaurant_id: restaurantId,
      code: normalizeCouponCode(input.code),
      discount_type: input.discountType,
      value:
        input.discountType === 'percent'
          ? Math.max(1, Math.min(100, roundCurrency(input.value)))
          : Math.max(1, roundCurrency(input.value)),
      min_order_amount: Math.max(0, roundCurrency(input.minOrderAmount)),
      is_active: Boolean(input.isActive),
      created_at: new Date().toISOString(),
    };
    const { data: inserted, error } = await client
      .from('coupons')
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);

    return {
      ...data,
      coupons: [mapCouponFromRow(inserted as CouponRow), ...(data.coupons ?? [])],
    };
  },

  async updateCouponAsync(
    data: PlatformData,
    restaurantId: string,
    couponId: string,
    patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.updateCoupon(data, restaurantId, couponId, patch);
    }

    const row: Record<string, unknown> = {};
    if (patch.code !== undefined) row.code = normalizeCouponCode(patch.code);
    if (patch.discountType !== undefined) row.discount_type = patch.discountType;
    if (patch.value !== undefined) row.value = Math.max(1, roundCurrency(patch.value));
    if (patch.minOrderAmount !== undefined) {
      row.min_order_amount = Math.max(0, roundCurrency(patch.minOrderAmount));
    }
    if (patch.isActive !== undefined) row.is_active = Boolean(patch.isActive);

    const { data: updated, error } = await client
      .from('coupons')
      .update(row)
      .eq('id', couponId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const mapped = mapCouponFromRow(updated as CouponRow);
    return {
      ...data,
      coupons: (data.coupons ?? []).map((c) =>
        c.id === couponId && c.restaurantId === restaurantId ? mapped : c
      ),
    };
  },

  async deleteCouponAsync(
    data: PlatformData,
    restaurantId: string,
    couponId: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.deleteCoupon(data, restaurantId, couponId);
    }

    const { error } = await client
      .from('coupons')
      .delete()
      .eq('id', couponId)
      .eq('restaurant_id', restaurantId);
    if (error) throw new Error(error.message);
    return {
      ...data,
      coupons: (data.coupons ?? []).filter(
        (c) => !(c.id === couponId && c.restaurantId === restaurantId)
      ),
    };
  },

  async submitOrderRatingFeedbackAsync(
    data: PlatformData,
    restaurantId: string,
    params: {
      orderId: string;
      customerName: string;
      customerPhone: string;
      rating: number;
      comment: string;
    }
  ): Promise<PlatformData> {
    const clampedRating = Math.max(1, Math.min(5, Math.round(params.rating)));
    const safeOrderId = sanitizeOrderId(params.orderId);
    const safeName = sanitizeCustomerName(params.customerName);
    const safePhone = sanitizeIndianPhone(params.customerPhone);
    const safeComment = sanitizeFeedbackComment(params.comment);

    const client = getSupabaseClient();

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantId,
          orderId: safeOrderId,
          customerName: safeName,
          customerPhone: safePhone,
          rating: clampedRating,
          comment: safeComment,
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { mode?: string; feedback?: CustomerFeedback; error?: string }
        | null;
      if (!res.ok) {
        throw new Error(json?.error || 'Could not submit feedback right now.');
      }

      if (json?.mode === 'supabase') {
        const nextOrders = data.orders.map((o) =>
          o.id === safeOrderId && o.restaurantId === restaurantId
            ? { ...o, customerRating: clampedRating }
            : o
        );
        const nextFeedback = json.feedback
          ? [json.feedback, ...(data.customerFeedback ?? [])]
          : [...(data.customerFeedback ?? [])];
        return {
          ...data,
          orders: nextOrders,
          customerFeedback: nextFeedback,
        };
      }

      return this.submitOrderRatingFeedback(data, restaurantId, {
        orderId: safeOrderId,
        customerName: safeName,
        customerPhone: safePhone,
        rating: clampedRating,
        comment: safeComment,
      });
    }

    if (!client) {
      return this.submitOrderRatingFeedback(data, restaurantId, {
        orderId: safeOrderId,
        customerName: safeName,
        customerPhone: safePhone,
        rating: clampedRating,
        comment: safeComment,
      });
    }

    const nextOrders = data.orders.map((o) =>
      o.id === safeOrderId && o.restaurantId === restaurantId
        ? { ...o, customerRating: clampedRating }
        : o
    );

    const nextFeedback = [...(data.customerFeedback ?? [])];
    if (clampedRating <= 3) {
      const fb: CustomerFeedback = {
        id: generateId('fb'),
        restaurantId,
        orderId: safeOrderId,
        customerName: safeName,
        customerPhone: safePhone,
        rating: clampedRating,
        comment: safeComment,
        createdAt: new Date().toISOString(),
      };
      // Anon customers have INSERT-only RLS on customer_feedback; omit .select().
      const { error } = await client.from('customer_feedback').insert({
        id: fb.id,
        restaurant_id: fb.restaurantId,
        order_id: fb.orderId,
        customer_name: fb.customerName,
        customer_phone: fb.customerPhone,
        rating: fb.rating,
        comment: fb.comment,
        created_at: fb.createdAt,
      });
      if (error) throw new Error(error.message);
      nextFeedback.unshift(fb);
    }

    return {
      ...data,
      orders: nextOrders,
      customerFeedback: nextFeedback,
    };
  },

  async createRestaurantTableAsync(
    data: PlatformData,
    restaurantId: string,
    tableNumberRaw: string
  ): Promise<{ data: PlatformData; table: RestaurantTable }> {
    const client = getSupabaseClient();
    if (!client) {
      return this.createRestaurantTable(data, restaurantId, tableNumberRaw);
    }

    const tableNumber = sanitizeTableNumber(tableNumberRaw);
    if (!tableNumber) {
      throw new Error('Please enter a valid table number or label (e.g., 7, A1).');
    }

    const payload = {
      id: generateId('tbl'),
      restaurant_id: restaurantId,
      table_number: tableNumber,
      qr_token: generateSecureTableToken(16),
      is_active: true,
      created_at: new Date().toISOString(),
    };

    const { data: inserted, error } = await client
      .from('restaurant_tables')
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const mapped = mapRestaurantTableFromRow(inserted as RestaurantTableRow);
    return {
      data: {
        ...data,
        tables: [...(data.tables ?? []), mapped],
      },
      table: mapped,
    };
  },

  async regenerateTableTokenAsync(
    data: PlatformData,
    restaurantId: string,
    tableId: string
  ): Promise<{ data: PlatformData; table: RestaurantTable | null }> {
    const client = getSupabaseClient();
    if (!client) {
      return this.regenerateTableToken(data, restaurantId, tableId);
    }

    const nextToken = generateSecureTableToken(16);
    const { data: updated, error } = await client
      .from('restaurant_tables')
      .update({ qr_token: nextToken })
      .eq('id', tableId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const mapped = mapRestaurantTableFromRow(updated as RestaurantTableRow);
    return {
      data: {
        ...data,
        tables: (data.tables ?? []).map((t) =>
          t.id === tableId && t.restaurantId === restaurantId ? mapped : t
        ),
      },
      table: mapped,
    };
  },

  async toggleTableActiveAsync(
    data: PlatformData,
    restaurantId: string,
    tableId: string,
    isActive: boolean
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.toggleTableActive(data, restaurantId, tableId, isActive);
    }

    const { data: updated, error } = await client
      .from('restaurant_tables')
      .update({ is_active: Boolean(isActive) })
      .eq('id', tableId)
      .eq('restaurant_id', restaurantId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const mapped = mapRestaurantTableFromRow(updated as RestaurantTableRow);
    return {
      ...data,
      tables: (data.tables ?? []).map((t) =>
        t.id === tableId && t.restaurantId === restaurantId ? mapped : t
      ),
    };
  },

  async deleteRestaurantTableAsync(
    data: PlatformData,
    restaurantId: string,
    tableId: string
  ): Promise<PlatformData> {
    const client = getSupabaseClient();
    if (!client) {
      return this.deleteRestaurantTable(data, restaurantId, tableId);
    }

    const { error } = await client
      .from('restaurant_tables')
      .delete()
      .eq('id', tableId)
      .eq('restaurant_id', restaurantId);
    if (error) throw new Error(error.message);
    return {
      ...data,
      tables: (data.tables ?? []).filter(
        (t) => !(t.id === tableId && t.restaurantId === restaurantId)
      ),
    };
  },

  // ---------------------------------------------------------------------------
  // Storage Upload (Supabase Storage in Live Cloud, returns null in Demo Mode)
  // ---------------------------------------------------------------------------
  async uploadAsset(
    file: File,
    restaurantId: string,
    folder: 'logos' | 'banners' | 'dishes' | 'upi-qr'
  ): Promise<string | null> {
    if (!isSupabaseConfigured()) return null;
    return uploadRestaurantAsset({ file, restaurantId, folder });
  },

  // ---------------------------------------------------------------------------
  // Supabase Realtime Orders Subscription (strictly scoped by restaurant_id)
  // ---------------------------------------------------------------------------
  subscribeToRestaurantOrders(
    restaurantId: string,
    onEvent: (event: OrderRealtimeEvent) => void
  ): () => void {
    const client = getSupabaseClient();
    if (!client || !restaurantId) return () => {};

    const channel = client
      .channel(`orders:${restaurantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            onEvent({
              eventType: 'INSERT',
              order: mapOrderFromRow(payload.new as OrderRow),
            });
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            onEvent({
              eventType: 'UPDATE',
              order: mapOrderFromRow(payload.new as OrderRow),
            });
          } else if (payload.eventType === 'DELETE' && payload.old) {
            const oldRow = payload.old as Partial<OrderRow>;
            if (oldRow.id) {
              onEvent({
                eventType: 'DELETE',
                orderId: oldRow.id,
              });
            }
          }
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  },

  // ---------------------------------------------------------------------------
  // Supabase Auth & Staff Membership Helpers (Live Cloud mode)
  // ---------------------------------------------------------------------------
  async getSession(): Promise<Session | null> {
    const client = getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error) return null;
    return data.session;
  },

  async fetchStaffMemberships(userId: string): Promise<StaffMembership[]> {
    const client = getSupabaseClient();
    if (!client || !userId) return [];
    const { data, error } = await client
      .from('restaurant_staff')
      .select('id, user_id, restaurant_id, role')
      .eq('user_id', userId);
    if (error || !data) return [];
    return (data as StaffRow[]).map((row) => ({
      id: row.id,
      userId: row.user_id,
      restaurantId: row.restaurant_id,
      role: row.role,
    }));
  },

  async signInWithPassword(email: string, password: string): Promise<Session> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase is not configured in this environment.');
    }
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.session) {
      throw new Error(error?.message || 'Sign-in failed. Check your email and password.');
    }
    return data.session;
  },

  async signOut(): Promise<void> {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
  },

  onAuthStateChange(callback: (session: Session | null) => void): () => void {
    const client = getSupabaseClient();
    if (!client) return () => {};
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      callback(session);
    });
    return () => {
      data.subscription.unsubscribe();
    };
  },
};

export interface PublicInvoicePayload {
  order: Order;
  restaurant: Restaurant;
}
