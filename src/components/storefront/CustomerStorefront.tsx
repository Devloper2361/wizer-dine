'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  MapPin,
  Phone,
  ShoppingBag,
  Plus,
  Minus,
  AlertTriangle,
  Clock,
  UtensilsCrossed,
  X,
  ClipboardCheck,
  Utensils,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  PauseCircle,
  ChevronDown,
  ChevronUp,
  Receipt,
  Flame,
  Leaf,
  Package,
  ShieldAlert,
  Check,
} from 'lucide-react';
import { resolveActiveTableByToken } from '@/src/lib/security';
import {
  formatINR,
  getContrastTextColor,
  hexToRgba,
  isSafeImageUrl,
} from '@/src/lib/billing';
import {
  formatTime12Hour,
  getCartLineKey,
  getDishStartingPrice,
  getStoreAvailability,
  isCustomizableMenuItem,
} from '@/src/lib/growth';
import {
  ALLERGENS,
  ALLERGEN_LABELS,
  SPICE_LEVEL_LABELS,
  computeComboSavings,
  filterMenuItemsSmart,
  formatComboSummary,
} from '@/src/lib/dynamicMenu';
import {
  FoodTypeBadge,
  RestaurantMonogram,
  SafeFoodImage,
} from '@/src/components/shared/FoodIndicators';
import { CheckoutDrawer } from '@/src/components/storefront/CheckoutDrawer';
import { DishCustomizeModal } from '@/src/components/storefront/DishCustomizeModal';
import { PwaInstallBanner } from '@/src/components/pwa/PwaInstallBanner';
import ImpersonationBanner from '@/src/components/shared/ImpersonationBanner';
import type {
  Allergen,
  CartItem,
  Category,
  Coupon,
  DietaryTag,
  ImpersonationSession,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  Restaurant,
  RestaurantTable,
} from '@/src/types';

export interface VerifiedTableContext {
  tableNumber: string;
  qrToken: string;
  requireDineInPin: boolean;
}

interface CustomerStorefrontProps {
  restaurant: Restaurant;
  categories: Category[];
  menuItems: MenuItem[];
  cartItems: CartItem[];
  orders?: Order[];
  coupons?: Coupon[];
  tables?: RestaurantTable[];
  cloudMode?: boolean;
  initialTableToken?: string;
  hasLegacyTableParam?: boolean;
  hasTopSwitcher?: boolean;
  trackedOrder?: Order | null;
  onUpdateCartQty: (item: MenuItem, delta: number) => void;
  onUpdateCartQtyById: (menuItemId: string, delta: number) => void;
  onAddCustomizedCartItem?: (
    item: MenuItem,
    options: {
      unitPrice: number;
      qty?: number;
      selectedVariant?: MenuItemVariant;
      selectedAddons?: MenuItemAddon[];
      cookingNote?: string;
    }
  ) => void;
  onUpdateCartLineQty?: (cartKey: string, delta: number) => void;
  onReorderItems?: (items: OrderItem[]) => void;
  onClearCart: () => void;
  onPlaceOrder: (params: {
    orderId: string;
    customerName: string;
    customerPhone: string;
    deliveryAddress?: string;
    deliveryLandmark?: string;
    deliveryPincode?: string;
    deliveryInstructions?: string;
    orderType: OrderType;
    tableNumber?: string;
    tableToken?: string;
    dineInPin?: string;
    paymentMethod: PaymentMethod;
    upiRef?: string;
    couponCode?: string;
    loyaltyRedeemed?: number;
    isScheduled?: boolean;
    scheduledFor?: string;
  }) => Order | Promise<Order>;
  onSubmitOrderRating?: (params: {
    orderId: string;
    customerName: string;
    customerPhone: string;
    rating: number;
    comment: string;
  }) => Promise<void> | void;
  onViewOrdersInOwnerPanel?: () => void;
  impersonationSession?: ImpersonationSession | null;
  exitingImpersonation?: boolean;
  onExitImpersonation?: () => void;
  deliveryEnabled?: boolean;
  takeawayEnabled?: boolean;
  dineInEnabled?: boolean;
  menuDynamicEnabled?: boolean;
  orderLiveTrackingEnabled?: boolean;
  paymentsSplitEnabled?: boolean;
}

const TABLE_TAB_STORAGE_KEY = 'thalidesk_table_tab_v1';

function readStoredTableTabMap(): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TABLE_TAB_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (Array.isArray(value)) {
        clean[key] = value.filter((id): id is string => typeof id === 'string');
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeStoredTableTabMap(map: Record<string, string[]>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TABLE_TAB_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

const BESTSELLER_ITEM_IDS = new Set<string>([
  'item_sr_paneer',
  'item_sr_butter_chicken',
  'item_sr_chicken_biryani',
  'item_bc_spanish_latte',
  'item_bc_croissant',
  'item_bc_avo_toast',
]);

export function CustomerStorefront({
  restaurant,
  categories,
  menuItems,
  cartItems,
  orders = [],
  coupons = [],
  tables = [],
  cloudMode = false,
  deliveryEnabled = true,
  takeawayEnabled = true,
  dineInEnabled = true,
  menuDynamicEnabled = true,
  orderLiveTrackingEnabled = true,
  paymentsSplitEnabled = true,
  initialTableToken,
  hasLegacyTableParam = false,
  hasTopSwitcher = true,
  trackedOrder,
  onUpdateCartQty,
  onUpdateCartQtyById,
  onAddCustomizedCartItem,
  onUpdateCartLineQty,
  onReorderItems,
  onClearCart,
  onPlaceOrder,
  onSubmitOrderRating,
  onViewOrdersInOwnerPanel,
  impersonationSession = null,
  exitingImpersonation = false,
  onExitImpersonation,
}: CustomerStorefrontProps) {
  const [activeCategoryId, setActiveCategoryId] = useState<string>('all');
  const [vegOnly, setVegOnly] = useState(false);
  const [dietaryFilters, setDietaryFilters] = useState<DietaryTag[]>([]);
  const [combosOnly, setCombosOnly] = useState(false);
  const [excludedAllergens, setExcludedAllergens] = useState<Allergen[]>([]);
  const [allergenPopoverOpen, setAllergenPopoverOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'cart' | 'tracker'>('cart');
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [tableTabOpen, setTableTabOpen] = useState(false);
  const [tableTabMap, setTableTabMap] = useState<Record<string, string[]>>({});
  const [cloudVerifyState, setCloudVerifyState] = useState<{
    token: string;
    status: 'loading' | 'valid' | 'invalid';
    table: VerifiedTableContext | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setTableTabMap(readStoredTableTabMap());
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Validate table QR token in Demo Mode synchronously against scoped tables (skip when dineInEnabled is OFF)
  const localVerifiedTable = useMemo<VerifiedTableContext | null>(() => {
    if (!dineInEnabled || cloudMode || !initialTableToken) return null;
    const match = resolveActiveTableByToken({
      tables,
      restaurantId: restaurant.id,
      tableToken: initialTableToken,
    });
    if (!match) return null;
    return {
      tableNumber: match.tableNumber,
      qrToken: match.qrToken,
      requireDineInPin: Boolean(restaurant.requireDineInPin),
    };
  }, [dineInEnabled, cloudMode, initialTableToken, tables, restaurant.id, restaurant.requireDineInPin]);

  // Validate table QR token in Live Cloud mode via server endpoint (never call when dineInEnabled is OFF)
  useEffect(() => {
    if (!dineInEnabled || !cloudMode || !initialTableToken) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setCloudVerifyState({ token: initialTableToken, status: 'loading', table: null });
      }
    });

    fetch(
      `/api/tables/verify?restaurantId=${encodeURIComponent(restaurant.id)}&t=${encodeURIComponent(initialTableToken)}`
    )
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          valid?: boolean;
          table?: { tableNumber: string; requireDineInPin?: boolean };
        } | null;
        if (cancelled) return;
        if (res.ok && json?.valid && json.table?.tableNumber) {
          setCloudVerifyState({
            token: initialTableToken,
            status: 'valid',
            table: {
              tableNumber: json.table.tableNumber,
              qrToken: initialTableToken,
              requireDineInPin: Boolean(
                json.table.requireDineInPin ?? restaurant.requireDineInPin
              ),
            },
          });
        } else {
          setCloudVerifyState({ token: initialTableToken, status: 'invalid', table: null });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCloudVerifyState({ token: initialTableToken, status: 'invalid', table: null });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dineInEnabled, cloudMode, initialTableToken, restaurant.id, restaurant.requireDineInPin]);

  const verifiedTable: VerifiedTableContext | null = !dineInEnabled
    ? null
    : cloudMode
      ? cloudVerifyState &&
        cloudVerifyState.token === initialTableToken &&
        cloudVerifyState.status === 'valid'
        ? cloudVerifyState.table
        : null
      : localVerifiedTable;

  const verifyingTableQr = Boolean(
    dineInEnabled &&
      cloudMode &&
      initialTableToken &&
      (!cloudVerifyState ||
        cloudVerifyState.token !== initialTableToken ||
        cloudVerifyState.status === 'loading')
  );

  const dineInPausedWithQr = Boolean(
    !dineInEnabled && (initialTableToken || hasLegacyTableParam)
  );

  const invalidTableQr = Boolean(
    dineInEnabled &&
      (hasLegacyTableParam ||
        (initialTableToken && !verifyingTableQr && !verifiedTable))
  );

  const activeTableTabKey = verifiedTable
    ? `${restaurant.id}:${verifiedTable.qrToken}`
    : '';
  const tableTabOrders = useMemo(() => {
    if (!dineInEnabled || !verifiedTable || !activeTableTabKey) return [];
    const ids = new Set(tableTabMap[activeTableTabKey] ?? []);
    if (ids.size === 0) return [];
    return orders.filter(
      (o) =>
        o.restaurantId === restaurant.id &&
        o.orderType === 'dine_in' &&
        ids.has(o.id)
    );
  }, [dineInEnabled, verifiedTable, activeTableTabKey, tableTabMap, orders, restaurant.id]);
  const tableTabTotal = useMemo(
    () =>
      tableTabOrders
        .filter((o) => o.status !== 'cancelled')
        .reduce((sum, o) => sum + (Number(o.grandTotal) || 0), 0),
    [tableTabOrders]
  );

  const accent = restaurant.primaryColor;
  const accentFg = getContrastTextColor(accent);

  // Sync browser/mobile status bar theme-color to active restaurant brand color
  useEffect(() => {
    if (typeof document === 'undefined') return;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    const previousColor = meta.content;
    meta.content = accent;
    return () => {
      if (meta) {
        meta.content = previousColor || '#0F172A';
      }
    };
  }, [accent]);

  const availability = useMemo(
    () => getStoreAvailability(restaurant),
    [restaurant]
  );
  const orderingBlockedReason = availability.reason;
  const canPreorderWhenClosed = Boolean(
    orderingBlockedReason &&
      restaurant.isActive &&
      restaurant.billingStatus !== 'suspended' &&
      takeawayEnabled &&
      restaurant.allowScheduledPreorders !== false
  );
  const allChannelsUnavailable =
    !deliveryEnabled && !takeawayEnabled && (!dineInEnabled || !verifiedTable);
  const disableMenuOrdering =
    allChannelsUnavailable || (Boolean(orderingBlockedReason) && !canPreorderWhenClosed);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const qtyByItemId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of cartItems) {
      map[c.menuItemId] = (map[c.menuItemId] || 0) + c.qty;
    }
    return map;
  }, [cartItems]);

  const handleDishAddClick = (item: MenuItem) => {
    if (menuDynamicEnabled && isCustomizableMenuItem(item) && onAddCustomizedCartItem) {
      setCustomizingItem(item);
      return;
    }
    onUpdateCartQty(item, 1);
  };

  const handleDishDecrementClick = (item: MenuItem) => {
    const matchingLines = cartItems.filter((c) => c.menuItemId === item.id);
    if (matchingLines.length > 0 && onUpdateCartLineQty) {
      const target = matchingLines[matchingLines.length - 1];
      onUpdateCartLineQty(getCartLineKey(target), -1);
      return;
    }
    onUpdateCartQty(item, -1);
  };

  const totalCartItems = useMemo(
    () => cartItems.reduce((sum, c) => sum + c.qty, 0),
    [cartItems]
  );

  const cartSubtotal = useMemo(
    () => cartItems.reduce((sum, c) => sum + c.price * c.qty, 0),
    [cartItems]
  );

  // Up to 3 unique dishes with valid images for overlapping thumbnails in bottom cart bar
  const cartPreviewThumbs = useMemo(() => {
    const seen = new Set<string>();
    const thumbs: { id: string; name: string; imageUrl: string }[] = [];
    for (const c of cartItems) {
      if (seen.has(c.menuItemId)) continue;
      const dish = menuItems.find((m) => m.id === c.menuItemId);
      const img = dish?.imageUrl || c.imageUrl || '';
      if (img && isSafeImageUrl(img)) {
        seen.add(c.menuItemId);
        thumbs.push({ id: c.menuItemId, name: c.name, imageUrl: img });
        if (thumbs.length >= 3) break;
      }
    }
    return thumbs;
  }, [cartItems, menuItems]);

  const toggleDietaryFilter = (tag: DietaryTag) => {
    setDietaryFilters((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const toggleExcludedAllergen = (allergen: Allergen) => {
    setExcludedAllergens((prev) =>
      prev.includes(allergen)
        ? prev.filter((a) => a !== allergen)
        : [...prev, allergen]
    );
  };

  const visibleMenuItems = useMemo(
    () => (menuDynamicEnabled ? menuItems : menuItems.filter((m) => !m.isCombo)),
    [menuItems, menuDynamicEnabled]
  );

  const comboCount = useMemo(
    () => menuItems.filter((m) => m.isCombo).length,
    [menuItems]
  );

  const outOfStockCartItems = useMemo(() => {
    if (!menuDynamicEnabled) return [];
    const byId = new Map(menuItems.map((m) => [m.id, m]));
    return cartItems.filter((line) => {
      const live = byId.get(line.menuItemId);
      return live ? !live.inStock : false;
    });
  }, [cartItems, menuItems, menuDynamicEnabled]);

  const filteredItems = useMemo(
    () =>
      filterMenuItemsSmart({
        items: menuItems,
        searchQuery,
        activeCategoryId,
        vegOnly,
        dietaryFilters,
        combosOnly,
        excludedAllergens,
        menuDynamicEnabled,
      }),
    [
      menuItems,
      searchQuery,
      activeCategoryId,
      vegOnly,
      dietaryFilters,
      combosOnly,
      excludedAllergens,
      menuDynamicEnabled,
    ]
  );

  // Group filtered dishes by category for authentic Swiggy/Zomato browse rhythm
  const groupedSections = useMemo(() => {
    const groups: { category: Category; items: MenuItem[] }[] = [];
    for (const cat of sortedCategories) {
      const items = filteredItems.filter((m) => m.categoryId === cat.id);
      if (items.length > 0) {
        groups.push({ category: cat, items });
      }
    }
    const knownCatIds = new Set(sortedCategories.map((c) => c.id));
    const orphans = filteredItems.filter((m) => !knownCatIds.has(m.categoryId));
    if (orphans.length > 0) {
      groups.push({
        category: {
          id: 'other',
          restaurantId: restaurant.id,
          name: 'More Items',
          sortOrder: 999,
        },
        items: orphans,
      });
    }
    return groups;
  }, [sortedCategories, filteredItems, restaurant.id]);

  const hasBanner = isSafeImageUrl(restaurant.bannerUrl);
  const isBillingSuspended = restaurant.billingStatus === 'suspended';
  const isImpersonatingThisTenant = Boolean(
    impersonationSession && impersonationSession.tenantId === restaurant.id
  );

  if (isBillingSuspended) {
    return (
      <div
        data-testid="storefront-paused-screen"
        className={`${hasTopSwitcher ? 'min-h-[calc(100vh-48px)]' : 'min-h-screen'} bg-[#F7F5F0] flex flex-col`}
      >
        {isImpersonatingThisTenant && impersonationSession && onExitImpersonation ? (
          <ImpersonationBanner
            session={impersonationSession}
            onExit={onExitImpersonation}
            exiting={exitingImpersonation}
            isSuspendedOverride
          />
        ) : null}

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white shadow-xl p-8 text-center">
            <div className="mx-auto mb-4 flex justify-center">
              <div className="rounded-2xl overflow-hidden border border-stone-200 p-1 bg-white shadow-sm">
                <RestaurantMonogram
                  name={restaurant.name}
                  logoUrl={restaurant.logoUrl}
                  primaryColor={accent}
                  size="lg"
                />
              </div>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-stone-900">
              {restaurant.name}
            </h1>
            <div className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-semibold text-amber-900">
              <PauseCircle className="w-4 h-4 shrink-0" />
              <span>Online Ordering Temporarily Paused</span>
            </div>
            <p className="mt-3 text-sm text-stone-600 leading-relaxed">
              We are temporarily not accepting online orders right now. Please check
              back shortly or contact the restaurant directly.
            </p>
            <div className="mt-6 pt-5 border-t border-stone-100 space-y-2 text-xs text-stone-500">
              {restaurant.address ? (
                <p className="inline-flex items-center justify-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{restaurant.address}</span>
                </p>
              ) : null}
              {restaurant.phone ? (
                <p className="flex items-center justify-center gap-1.5 font-medium text-stone-700">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span>{restaurant.phone}</span>
                </p>
              ) : null}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className={`${hasTopSwitcher ? 'min-h-[calc(100vh-48px)]' : 'min-h-screen'} bg-[#F7F5F0] pb-32`}>
      {isImpersonatingThisTenant && impersonationSession && onExitImpersonation ? (
        <ImpersonationBanner
          session={impersonationSession}
          onExit={onExitImpersonation}
          exiting={exitingImpersonation}
        />
      ) : null}
      {/* Dark-Toned Patterned Desktop Backdrop + Restaurant Hero Banner */}
      <div className="relative sm:bg-[#14161A] sm:pb-6 sm:pt-6">
        <div
          aria-hidden="true"
          className="hidden sm:block absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `radial-gradient(circle at 20% 0%, ${hexToRgba(accent, 0.24)} 0%, transparent 50%), radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)`,
            backgroundSize: '100% 100%, 22px 22px',
          }}
        />
        <div className="relative max-w-5xl mx-auto sm:px-6">
          <div className="relative h-60 sm:h-72 md:h-80 w-full overflow-hidden rounded-b-3xl sm:rounded-3xl bg-zinc-900 shadow-[0_14px_40px_rgba(0,0,0,0.22)] ring-1 ring-white/10">
          {hasBanner ? (
            <img
              src={restaurant.bannerUrl}
              alt={`${restaurant.name} dining spread`}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div
              className="absolute inset-0 w-full h-full"
              style={{
                background: `linear-gradient(135deg, ${accent} 0%, ${hexToRgba(accent, 0.72)} 100%)`,
              }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/15" />

          {/* Top floating status & table pills */}
          <div className="absolute top-4 left-4 right-4 z-10 flex items-center justify-between gap-2">
            <span
              data-testid="store-status-badge"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-white/95 backdrop-blur-md text-zinc-900 shadow-[0_2px_10px_rgba(0,0,0,0.12)]"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  !restaurant.isActive
                    ? 'bg-rose-500'
                    : availability.isOpenNow
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-amber-500'
                }`}
                aria-hidden="true"
              />
              {!restaurant.isActive
                ? 'Suspended'
                : availability.isOpenNow
                  ? 'Open Now'
                  : availability.opensAtLabel
                    ? `Opens ${availability.opensAtLabel}`
                    : 'Closed'}
            </span>

            {verifiedTable && (
              <span
                data-testid="table-ordering-banner"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-600 text-white shadow-[0_2px_12px_rgba(5,150,105,0.35)]"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                Table {verifiedTable.tableNumber} • QR Verified
              </span>
            )}
          </div>

          <div className="h-full px-5 sm:px-7 flex flex-col justify-end pb-5 sm:pb-7 relative z-10">
            <div className="flex items-end gap-4">
              <div className="bg-white p-1 rounded-2xl shadow-[0_6px_20px_rgba(0,0,0,0.18)] shrink-0">
                <div className="rounded-xl overflow-hidden">
                  <RestaurantMonogram
                    name={restaurant.name}
                    logoUrl={restaurant.logoUrl}
                    primaryColor={accent}
                    size="lg"
                  />
                </div>
              </div>

              <div className="min-w-0 flex-1 text-white pb-0.5">
                <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-white drop-shadow-xs">
                  {restaurant.name}
                </h1>
                <p className="text-xs sm:text-sm text-white/90 mt-1 line-clamp-2 max-w-2xl leading-relaxed">
                  {restaurant.tagline}
                </p>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Storefront Metadata Strip */}
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 mt-4 sm:-mt-3">
        <div className="bg-white border border-stone-200/80 rounded-2xl shadow-[0_4px_16px_rgba(0,0,0,0.05)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-stone-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <span className="truncate max-w-[240px] sm:max-w-md">{restaurant.address}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <span className="font-mono tabular-nums">{restaurant.phone}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 font-medium text-stone-800 tabular-nums flex-wrap">
            {restaurant.openingTime && restaurant.closingTime && (
              <>
                <span className="inline-flex items-center gap-1 text-stone-600">
                  <Clock className="w-3.5 h-3.5 text-stone-400" />
                  {formatTime12Hour(restaurant.openingTime)}–{formatTime12Hour(restaurant.closingTime)}
                </span>
                <span aria-hidden="true" className="text-stone-300">·</span>
              </>
            )}
            <span>Min {formatINR(restaurant.minOrderAmount)}</span>
            <span aria-hidden="true" className="text-stone-300">·</span>
            <span>Delivery {formatINR(restaurant.deliveryFee)}</span>
            <span aria-hidden="true" className="text-stone-300">·</span>
            <span>GST {restaurant.gstPercent}%</span>
          </div>
        </div>
      </div>

      {/* Dismissible PWA Install App Banner */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 mt-3">
        <PwaInstallBanner
          key={restaurant.id}
          restaurantName={restaurant.name}
          primaryColor={accent}
        />
      </div>

      {/* Verified Dine-In Context / Soft-Disabled Notice / Invalid QR Warning Banner */}
      {verifiedTable ? (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 mt-3 space-y-2">
          <div
            data-testid="verified-table-strip"
            className="px-4 py-2.5 rounded-xl border border-emerald-200/90 bg-emerald-50 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-emerald-950"
          >
            <span className="inline-flex items-center gap-2 font-bold text-emerald-800">
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600" />
              Table {verifiedTable.tableNumber} • QR Verified
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] text-emerald-800 tabular-nums">
                {verifiedTable.requireDineInPin
                  ? '4-digit Table PIN required at checkout · ₹0 delivery & packaging'
                  : 'Dine-In locked to this table · ₹0 delivery & packaging'}
              </span>
              {tableTabOrders.length > 0 && (
                <button
                  type="button"
                  data-testid="toggle-table-tab-button"
                  onClick={() => setTableTabOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors"
                >
                  <Receipt className="w-3 h-3" />
                  My Table Tab ({tableTabOrders.length}) · {formatINR(tableTabTotal)}
                  {tableTabOpen ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              )}
            </div>
          </div>

          {tableTabOpen && tableTabOrders.length > 0 && (
            <div
              data-testid="my-table-tab-drawer"
              className="rounded-2xl border border-emerald-200/90 bg-white shadow-[0_4px_16px_rgba(0,0,0,0.05)] overflow-hidden"
            >
              <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-100 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-emerald-950">
                    My Table Tab — Table {verifiedTable.tableNumber}
                  </h3>
                  <p className="text-[11px] text-emerald-800">
                    Orders placed from this device during your visit
                  </p>
                </div>
                <span className="text-sm font-bold text-emerald-900 tabular-nums">
                  {formatINR(tableTabTotal)}
                </span>
              </div>
              <div className="divide-y divide-stone-100">
                {tableTabOrders.map((order) => (
                  <div
                    key={order.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-zinc-900">
                          {order.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                            order.status === 'cancelled'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : order.status === 'ready' || order.status === 'delivered'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {order.status}
                        </span>
                        <span className="text-[10px] font-medium text-stone-500 capitalize">
                          {order.paymentStatus.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 truncate">
                        {order.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-bold text-zinc-900 tabular-nums">
                        {formatINR(order.grandTotal)}
                      </span>
                      <a
                        href={`/bill/${encodeURIComponent(order.publicBillToken || order.id)}`}
                        data-testid={`table-tab-bill-${order.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 transition-colors"
                      >
                        <Receipt className="w-3 h-3" />
                        Pay / e-Bill
                      </a>
                    </div>
                  </div>
                ))}
              </div>
              <div className="px-4 py-2.5 bg-stone-50 border-t border-stone-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-stone-500">
                  Hungry for another round?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTableTabOpen(false);
                    document
                      .querySelector('main')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white px-3 py-1.5 text-[11px] font-semibold transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  Add More Items
                </button>
              </div>
            </div>
          )}
        </div>
      ) : dineInPausedWithQr ? (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 mt-3">
          <div
            data-testid="dinein-paused-banner"
            className="px-4 py-3 rounded-2xl border border-amber-200/90 bg-amber-50 flex items-start gap-2.5 text-xs sm:text-sm font-medium text-amber-950 shadow-[0_2px_10px_rgba(0,0,0,0.03)]"
          >
            <PauseCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
            <span>
              Table QR dine-in ordering is currently paused. Please order with our staff, or use Delivery/Takeaway below.
            </span>
          </div>
        </div>
      ) : invalidTableQr ? (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 mt-3">
          <div
            data-testid="invalid-table-qr-banner"
            className="px-4 py-3 rounded-2xl border border-rose-200/90 bg-rose-50 flex items-start gap-2.5 text-xs sm:text-sm font-medium text-rose-900 shadow-[0_2px_10px_rgba(0,0,0,0.03)]"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
            <span>
              Invalid or expired table QR. Please scan the QR code on your table.
            </span>
          </div>
        </div>
      ) : null}

      {/* Ordering Blocked Banner (Closed / Suspended / No channels) */}
      {(orderingBlockedReason || allChannelsUnavailable) && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 mt-3">
          <div
            data-testid="ordering-blocked-banner"
            className={`px-4 py-3 rounded-2xl border flex items-start gap-3 shadow-[0_2px_12px_rgba(0,0,0,0.03)] ${
              !restaurant.isActive || allChannelsUnavailable
                ? 'border-rose-200/80 bg-rose-50 text-rose-900'
                : canPreorderWhenClosed
                  ? 'border-emerald-200/80 bg-emerald-50 text-emerald-950'
                  : 'border-amber-200/80 bg-amber-50 text-amber-900'
            }`}
          >
            {!restaurant.isActive || allChannelsUnavailable ? (
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
            ) : (
              <Clock
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  canPreorderWhenClosed ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
            )}
            <div className="text-xs sm:text-sm font-medium">
              {allChannelsUnavailable
                ? 'Online ordering is currently unavailable. Please order at the counter or scan a table QR.'
                : canPreorderWhenClosed
                  ? `${orderingBlockedReason} You can still schedule a Pickup Pre-Order for when the kitchen opens.`
                  : orderingBlockedReason}
            </div>
          </div>
        </div>
      )}

      {/* Sticky Glassmorphic Filter Bar */}
      <div className={`sticky ${hasTopSwitcher ? 'top-12' : 'top-0'} z-30 bg-[#F7F5F0]/92 backdrop-blur-md border-b border-stone-200/80 mt-4`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search dishes in ${restaurant.name}...`}
                aria-label="Search dishes"
                className="w-full h-10 pl-10 pr-8 rounded-xl border border-stone-200/80 bg-white text-sm text-zinc-900 placeholder:text-stone-400 shadow-[0_1px_3px_rgba(0,0,0,0.03)] focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-stone-300 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear dish search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setVegOnly((prev) => !prev)}
              aria-pressed={vegOnly}
              className={`h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-all duration-200 whitespace-nowrap shrink-0 shadow-[0_1px_3px_rgba(0,0,0,0.03)] ${
                vegOnly
                  ? 'border-emerald-600/80 bg-emerald-50 text-emerald-900'
                  : 'border-stone-200/80 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <FoodTypeBadge isVeg={true} size="sm" />
              Veg Only
            </button>
          </div>

          {/* Module #10: Smart Dietary / Combos / Allergen Exclusion Bar (hidden when menu_dynamic is OFF) */}
          {menuDynamicEnabled && (
            <div
              data-testid="smart-menu-filter-bar"
              className="flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 min-w-0">
                {(
                  [
                    { tag: 'jain' as DietaryTag, label: 'Jain' },
                    { tag: 'vegan' as DietaryTag, label: 'Vegan' },
                    { tag: 'gluten_free' as DietaryTag, label: 'Gluten-Free' },
                  ] as const
                ).map(({ tag, label }) => {
                  const active = dietaryFilters.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      data-testid={`dietary-chip-${tag}`}
                      onClick={() => toggleDietaryFilter(tag)}
                      aria-pressed={active}
                      className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border whitespace-nowrap shrink-0 transition-all ${
                        active
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                          : 'bg-white text-stone-700 border-stone-200/90 hover:bg-stone-50'
                      }`}
                    >
                      <Leaf className="w-3 h-3" />
                      {label}
                    </button>
                  );
                })}
                {comboCount > 0 && (
                  <button
                    type="button"
                    data-testid="combos-filter-chip"
                    onClick={() => setCombosOnly((prev) => !prev)}
                    aria-pressed={combosOnly}
                    className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border whitespace-nowrap shrink-0 transition-all ${
                      combosOnly
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-amber-50/70 text-amber-900 border-amber-200/90 hover:bg-amber-50'
                    }`}
                  >
                    <Package className="w-3 h-3" />
                    Combos ({comboCount})
                  </button>
                )}
              </div>

              <div className="relative shrink-0">
                <button
                  type="button"
                  data-testid="exclude-allergens-button"
                  onClick={() => setAllergenPopoverOpen((prev) => !prev)}
                  aria-expanded={allergenPopoverOpen}
                  className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border whitespace-nowrap transition-all ${
                    excludedAllergens.length > 0
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-white text-stone-700 border-stone-200/90 hover:bg-stone-50'
                  }`}
                >
                  <ShieldAlert className="w-3 h-3" />
                  Exclude Allergens
                  {excludedAllergens.length > 0 && (
                    <span className="ml-0.5 px-1.5 rounded-full bg-white/25 text-[10px] font-bold">
                      {excludedAllergens.length}
                    </span>
                  )}
                </button>

                {allergenPopoverOpen && (
                  <div
                    data-testid="exclude-allergens-popover"
                    className="absolute right-0 mt-2 w-60 rounded-2xl border border-stone-200 bg-white shadow-xl p-3 z-40 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-zinc-900">
                        Hide dishes containing:
                      </span>
                      {excludedAllergens.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setExcludedAllergens([])}
                          className="text-[10px] font-semibold text-rose-600 hover:text-rose-700"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGENS.map((allergen) => {
                        const hidden = excludedAllergens.includes(allergen);
                        return (
                          <button
                            key={allergen}
                            type="button"
                            data-testid={`exclude-allergen-${allergen}`}
                            onClick={() => toggleExcludedAllergen(allergen)}
                            aria-pressed={hidden}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors ${
                              hidden
                                ? 'bg-rose-50 text-rose-800 border-rose-300'
                                : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                            }`}
                          >
                            {hidden && <Check className="w-3 h-3" />}
                            Hide {ALLERGEN_LABELS[allergen]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {sortedCategories.length > 0 && (
            <div
              className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
              role="group"
              aria-label="Filter menu by category"
            >
              <button
                type="button"
                onClick={() => setActiveCategoryId('all')}
                className="px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-200 border"
                style={
                  activeCategoryId === 'all'
                    ? {
                        backgroundColor: accent,
                        borderColor: accent,
                        color: accentFg,
                        boxShadow: `0 4px 12px ${hexToRgba(accent, 0.25)}`,
                      }
                    : {
                        backgroundColor: '#FFFFFF',
                        borderColor: 'rgba(231, 229, 228, 0.9)',
                        color: '#44403C',
                      }
                }
              >
                All ({visibleMenuItems.length})
              </button>
              {sortedCategories.map((cat) => {
                const isSelected = activeCategoryId === cat.id;
                const count = visibleMenuItems.filter((m) => m.categoryId === cat.id).length;
                if (count === 0) return null;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategoryId(cat.id)}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-200 border"
                    style={
                      isSelected
                        ? {
                            backgroundColor: accent,
                            borderColor: accent,
                            color: accentFg,
                            boxShadow: `0 4px 12px ${hexToRgba(accent, 0.25)}`,
                          }
                        : {
                            backgroundColor: '#FFFFFF',
                            borderColor: 'rgba(231, 229, 228, 0.9)',
                            color: '#44403C',
                          }
                    }
                  >
                    {cat.name} ({count})
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Editorial Menu Grid */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-7 space-y-9">
        {menuDynamicEnabled && outOfStockCartItems.length > 0 && (
          <div
            data-testid="cart-oos-warning"
            className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs font-medium text-rose-900 shadow-xs"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
            <span>
              <strong>Item went out of stock:</strong>{' '}
              {outOfStockCartItems.map((c) => c.name).join(', ')}. Please remove{' '}
              {outOfStockCartItems.length === 1 ? 'it' : 'them'} from your cart before checking out.
            </span>
          </div>
        )}

        {groupedSections.length === 0 ? (
          <div className="bg-white border border-stone-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-3xl py-16 px-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-stone-100 flex items-center justify-center mx-auto mb-4">
              <UtensilsCrossed className="w-6 h-6 text-stone-400" />
            </div>
            <h2 className="text-base font-bold text-zinc-900">
              {visibleMenuItems.length === 0 ? 'Menu coming soon' : 'No matching dishes'}
            </h2>
            <p className="text-xs text-stone-500 mt-1.5 max-w-sm mx-auto leading-relaxed">
              {visibleMenuItems.length === 0
                ? `Add categories and dishes from the ${restaurant.name} Owner Panel to populate this storefront.`
                : 'Try clearing your search term, dietary chips, allergen exclusions, or choosing All categories.'}
            </p>
            {(searchQuery ||
              vegOnly ||
              activeCategoryId !== 'all' ||
              dietaryFilters.length > 0 ||
              combosOnly ||
              excludedAllergens.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setVegOnly(false);
                  setDietaryFilters([]);
                  setCombosOnly(false);
                  setExcludedAllergens([]);
                  setActiveCategoryId('all');
                }}
                className="mt-5 px-4 py-2 rounded-xl border border-stone-200/80 bg-white text-xs font-semibold text-zinc-800 hover:bg-stone-50 transition-colors"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          groupedSections.map(({ category, items }) => (
            <section key={category.id} className="space-y-4">
              <div className="flex items-baseline justify-between border-b border-stone-200/80 pb-2.5">
                <h2 className="text-lg sm:text-xl font-bold text-zinc-900 tracking-tight">
                  {category.name}
                </h2>
                <span className="text-xs font-medium text-stone-500 tabular-nums">
                  {items.length} {items.length === 1 ? 'dish' : 'dishes'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                {items.map((item) => {
                  const qty = qtyByItemId[item.id] || 0;
                  const unavailable = !item.inStock || disableMenuOrdering;
                  const isBestseller = BESTSELLER_ITEM_IDS.has(item.id);
                  const isCustom = menuDynamicEnabled && isCustomizableMenuItem(item);
                  const savings =
                    menuDynamicEnabled && item.isCombo
                      ? computeComboSavings(item.price, item.compareAtPrice)
                      : 0;
                  const comboSummary =
                    menuDynamicEnabled && item.isCombo
                      ? formatComboSummary(item.comboItems)
                      : '';
                  const spiceLevel =
                    menuDynamicEnabled && item.spiceLevel && item.spiceLevel !== 'none'
                      ? item.spiceLevel
                      : null;
                  const extraDietaryTags = menuDynamicEnabled
                    ? (item.dietaryTags ?? []).filter(
                        (t) => t === 'jain' || t === 'vegan' || t === 'gluten_free'
                      )
                    : [];
                  const dishAllergens = menuDynamicEnabled ? item.allergens ?? [] : [];

                  return (
                    <article
                      key={item.id}
                      data-testid={`dish-card-${item.id}`}
                      className={`rounded-2xl p-4 sm:p-5 flex gap-4 justify-between shadow-[0_2px_12px_rgba(0,0,0,0.04)] transition-all duration-200 border ${
                        !item.inStock
                          ? 'bg-stone-50/70 border-stone-200/80'
                          : menuDynamicEnabled && item.isCombo
                            ? 'bg-amber-50/25 border-amber-200/90 hover:-translate-y-0.5 hover:shadow-md hover:border-amber-300'
                            : 'bg-white border-stone-200/80 hover:-translate-y-0.5 hover:shadow-md hover:border-stone-300/90'
                      }`}
                    >
                      {/* Left: Editorial Dish Details */}
                      <div className="flex-1 min-w-0 flex flex-col">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                          <FoodTypeBadge isVeg={item.isVeg} size="sm" />
                          {menuDynamicEnabled && item.isCombo && (
                            <span
                              data-testid={`combo-badge-${item.id}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300/80"
                            >
                              <Package className="w-2.5 h-2.5" />
                              {savings > 0 ? `COMBO • Save ${formatINR(savings)}` : 'COMBO'}
                            </span>
                          )}
                          {isBestseller && item.inStock && !item.isCombo && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80">
                              <Sparkles className="w-2.5 h-2.5 text-amber-600" />
                              Bestseller
                            </span>
                          )}
                          {spiceLevel && (
                            <span
                              data-testid={`spice-badge-${item.id}`}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                spiceLevel === 'spicy'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : spiceLevel === 'medium'
                                    ? 'bg-orange-50 text-orange-700 border-orange-200'
                                    : 'bg-amber-50/70 text-amber-700 border-amber-200/70'
                              }`}
                            >
                              <Flame className="w-2.5 h-2.5" />
                              {SPICE_LEVEL_LABELS[spiceLevel]}
                            </span>
                          )}
                          {extraDietaryTags.map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80"
                            >
                              {tag === 'gluten_free' ? 'GF' : tag === 'jain' ? 'Jain' : 'Vegan'}
                            </span>
                          ))}
                          {!item.inStock && (
                            <span
                              data-testid={`sold-out-badge-${item.id}`}
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-200/80 text-stone-600"
                            >
                              Sold Out
                            </span>
                          )}
                        </div>
                        <h3
                          className={`text-[15px] font-bold leading-snug tracking-tight ${
                            item.inStock ? 'text-zinc-900' : 'text-stone-500'
                          }`}
                        >
                          {item.name}
                        </h3>
                        <p className="text-xs text-stone-500 leading-relaxed mt-1.5 line-clamp-2">
                          {item.description}
                        </p>
                        {comboSummary && (
                          <p
                            data-testid={`combo-summary-${item.id}`}
                            className="text-[11px] font-medium text-amber-900/90 mt-1.5 bg-amber-50/90 border border-amber-200/60 rounded-lg px-2 py-1 leading-snug"
                          >
                            Includes: {comboSummary}
                          </p>
                        )}
                        {dishAllergens.length > 0 && (
                          <p
                            data-testid={`allergen-info-${item.id}`}
                            className="text-[10px] font-medium text-stone-500 mt-1.5"
                          >
                            Contains:{' '}
                            {dishAllergens.map((a) => ALLERGEN_LABELS[a]).join(', ')}
                          </p>
                        )}
                        <div className="mt-auto pt-3 flex flex-wrap items-center gap-2">
                          <div className="flex items-baseline gap-1.5">
                            <p
                              className={`text-sm font-bold tabular-nums ${
                                item.inStock ? 'text-zinc-900' : 'text-stone-400'
                              }`}
                            >
                              {menuDynamicEnabled && item.variants && item.variants.length > 0
                                ? `From ${formatINR(getDishStartingPrice(item))}`
                                : formatINR(item.price)}
                            </p>
                            {savings > 0 && item.compareAtPrice && (
                              <span className="text-[11px] text-stone-400 line-through tabular-nums">
                                {formatINR(item.compareAtPrice)}
                              </span>
                            )}
                          </div>
                          {isCustom && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-stone-100 text-stone-600 border border-stone-200/70">
                              Customizable
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Right: Crisp rounded-2xl photo + Floating ADD / Stepper */}
                      <div className="w-28 shrink-0 flex flex-col items-center pb-2">
                        <div
                          className={`relative w-28 h-28 rounded-2xl overflow-hidden border border-stone-200/70 bg-stone-100 ${
                            !item.inStock ? 'grayscale opacity-75' : ''
                          }`}
                        >
                          <SafeFoodImage
                            src={item.imageUrl}
                            alt={item.name}
                            accentColor={accent}
                            compact
                          />
                        </div>

                        <div className="-mt-4 relative z-10 w-[96px]">
                          {!item.inStock ? (
                            <button
                              type="button"
                              disabled
                              aria-label={`${item.name} is out of stock`}
                              className="w-full h-8 rounded-full border border-stone-200 bg-white/95 text-stone-500 text-[11px] font-semibold cursor-not-allowed shadow-[0_4px_12px_rgba(0,0,0,0.08)]"
                            >
                              Sold Out
                            </button>
                          ) : qty > 0 ? (
                            <div
                              className="w-full h-8 rounded-full flex items-center justify-between shadow-[0_4px_14px_rgba(0,0,0,0.16)] overflow-hidden"
                              style={{ backgroundColor: accent, color: accentFg }}
                            >
                              <button
                                type="button"
                                disabled={disableMenuOrdering}
                                onClick={() => handleDishDecrementClick(item)}
                                aria-label={`Remove one ${item.name}`}
                                className="w-8 h-full flex items-center justify-center hover:bg-black/10 disabled:opacity-50 transition-colors"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span
                                data-testid={`qty-${item.id}`}
                                className="text-xs font-bold tabular-nums"
                              >
                                {qty}
                              </span>
                              <button
                                type="button"
                                disabled={disableMenuOrdering}
                                onClick={() => handleDishAddClick(item)}
                                aria-label={`Add one more ${item.name}`}
                                className="w-8 h-full flex items-center justify-center hover:bg-black/10 disabled:opacity-50 transition-colors"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={unavailable}
                              onClick={() => handleDishAddClick(item)}
                              aria-label={`Add ${item.name} to cart`}
                              className="w-full h-8 rounded-full bg-white border font-bold text-xs shadow-[0_4px_14px_rgba(0,0,0,0.09)] transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                              style={{
                                borderColor: unavailable ? '#D6D3D1' : hexToRgba(accent, 0.35),
                                color: unavailable ? '#78716C' : accent,
                              }}
                            >
                              ADD
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </main>

      {/* Floating Pill Bottom Cart / Live Order Tracker Bar */}
      <AnimatePresence>
        {(totalCartItems > 0 || trackedOrder) && (
          <motion.div
            key={totalCartItems > 0 ? 'cart-bar' : 'tracker-bar'}
            initial={{ y: 28, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="fixed bottom-4 left-0 right-0 z-40 px-4 pointer-events-none"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            <div className="max-w-lg mx-auto">
              {totalCartItems > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerMode('cart');
                    setDrawerOpen(true);
                  }}
                  data-testid="open-cart-button"
                  className="w-full pointer-events-auto h-15 pl-3.5 pr-2.5 rounded-full bg-[#0F1115] text-white border border-white/10 shadow-[0_14px_36px_rgba(0,0,0,0.28)] flex items-center justify-between gap-3 transition-transform active:scale-[0.985]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {cartPreviewThumbs.length > 0 ? (
                      <div className="flex items-center shrink-0" aria-hidden="true">
                        {cartPreviewThumbs.map((thumb) => (
                          <div
                            key={thumb.id}
                            className="w-8 h-8 rounded-full border-2 border-[#0F1115] overflow-hidden -ml-2.5 first:ml-0 bg-zinc-800 shadow-sm"
                          >
                            <img
                              src={thumb.imageUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/10 shrink-0">
                        <ShoppingBag className="w-4 h-4" />
                      </span>
                    )}
                    <div className="text-left min-w-0">
                      <div className="text-sm font-bold tabular-nums leading-tight truncate">
                        {totalCartItems} {totalCartItems === 1 ? 'item' : 'items'}
                        <span className="mx-1.5 text-zinc-500">|</span>
                        {formatINR(cartSubtotal)}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {verifiedTable
                          ? `Table ${verifiedTable.tableNumber} • QR Verified`
                          : 'Plus taxes & fees'}
                      </div>
                    </div>
                  </div>
                  <div
                    className="h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0 shadow-sm"
                    style={{ backgroundColor: accent, color: accentFg }}
                  >
                    View Cart
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              ) : trackedOrder ? (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerMode('tracker');
                    setDrawerOpen(true);
                  }}
                  data-testid="reopen-tracker-button"
                  className="w-full pointer-events-auto h-13 px-5 rounded-full bg-zinc-900 text-white shadow-[0_12px_32px_rgba(0,0,0,0.22)] flex items-center justify-between gap-4 transition-transform active:scale-[0.985]"
                >
                  <div className="inline-flex items-center gap-2.5 text-xs font-semibold truncate">
                    <ClipboardCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      Track {trackedOrder.id} ·{' '}
                      <span className="capitalize text-emerald-300">
                        {trackedOrder.status}
                      </span>
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap shrink-0">
                    Live Status
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              ) : null}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Slide-over Checkout Drawer / Live Order Tracker */}
      <CheckoutDrawer
        key={`${restaurant.id}-${verifiedTable?.qrToken || 'default'}-${invalidTableQr ? 'invalid' : 'ok'}`}
        open={drawerOpen}
        mode={drawerMode}
        restaurant={restaurant}
        cartItems={cartItems}
        menuItems={menuItems}
        categories={categories}
        orders={orders}
        coupons={coupons}
        verifiedTable={verifiedTable}
        invalidTableQr={invalidTableQr}
        verifyingTableQr={verifyingTableQr}
        trackedOrder={trackedOrder}
        deliveryEnabled={deliveryEnabled}
        takeawayEnabled={takeawayEnabled}
        dineInEnabled={dineInEnabled}
        orderLiveTrackingEnabled={orderLiveTrackingEnabled}
        paymentsSplitEnabled={paymentsSplitEnabled}
        orderingBlockedReason={orderingBlockedReason}
        onClose={() => setDrawerOpen(false)}
        onSwitchToTracker={() => setDrawerMode('tracker')}
        onUpdateQty={onUpdateCartQtyById}
        onUpdateLineQty={onUpdateCartLineQty}
        onAddUpsellItem={handleDishAddClick}
        onReorderItems={onReorderItems}
        onClearCart={onClearCart}
        onPlaceOrder={async (params) => {
          const order = await onPlaceOrder(params);
          if (order.orderType === 'dine_in' && activeTableTabKey) {
            setTableTabMap((prev) => {
              const current = prev[activeTableTabKey] ?? [];
              const updatedIds = current.includes(order.id)
                ? current
                : [order.id, ...current];
              const next = { ...prev, [activeTableTabKey]: updatedIds };
              writeStoredTableTabMap(next);
              return next;
            });
          }
          setDrawerMode('tracker');
          return order;
        }}
        onSubmitOrderRating={onSubmitOrderRating}
        onViewInOwnerPanel={onViewOrdersInOwnerPanel}
      />

      {/* Dish Customization Bottom Sheet (Variants, Add-ons & Cooking Notes) */}
      <DishCustomizeModal
        item={customizingItem}
        accentColor={accent}
        onClose={() => setCustomizingItem(null)}
        onConfirm={({ item, unitPrice, qty, selectedVariant, selectedAddons, cookingNote }) => {
          if (onAddCustomizedCartItem) {
            onAddCustomizedCartItem(item, {
              unitPrice,
              qty,
              selectedVariant,
              selectedAddons,
              cookingNote,
            });
          } else {
            onUpdateCartQty(item, qty);
          }
        }}
      />
    </div>
  );
}
