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
  Heart,
  RotateCcw,
  Wallet,
  Gift,
  Copy,
  Share2,
  Tag,
  CalendarDays,
} from 'lucide-react';
import { dataService } from '@/src/services/dataService';
import {
  DEMO_REGULAR_PHONE,
  normalizeCustomerPhone,
} from '@/src/lib/customerQuickReorder';
import {
  buildWhatsAppReferralShareUrl,
} from '@/src/lib/loyaltyWallet';
import {
  buildOffersOverview,
  formatHhmm12Hour,
} from '@/src/lib/couponsEngine';
import { resolveActiveTableByToken } from '@/src/lib/security';
import {
  formatINR,
  formatOrderDate,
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
import { ReservationModal } from '@/src/components/storefront/ReservationModal';
import { PwaInstallBanner } from '@/src/components/pwa/PwaInstallBanner';
import ImpersonationBanner from '@/src/components/shared/ImpersonationBanner';
import type {
  Allergen,
  CartItem,
  Category,
  Coupon,
  CustomerProfileOrderSummary,
  CustomerSavedAddress,
  DietaryTag,
  ImpersonationSession,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  ReconciledReorderItem,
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
  onApplyReconciledReorder?: (items: ReconciledReorderItem[]) => void;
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
    referralCode?: string;
    referralDiscount?: number;
    loyaltyRedeemed?: number;
    isScheduled?: boolean;
    scheduledFor?: string;
    whatsappOptIn?: boolean;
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
  customerQuickReorderEnabled?: boolean;
  loyaltyWalletEnabled?: boolean;
  couponsAutoDiscountsEnabled?: boolean;
  feedbackShieldEnabled?: boolean;
  crmCustomerDbEnabled?: boolean;
  reservationsEnabled?: boolean;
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
  customerQuickReorderEnabled = true,
  loyaltyWalletEnabled = true,
  couponsAutoDiscountsEnabled = true,
  feedbackShieldEnabled = true,
  crmCustomerDbEnabled = true,
  reservationsEnabled = true,
  initialTableToken,
  hasLegacyTableParam = false,
  hasTopSwitcher = true,
  trackedOrder,
  onUpdateCartQty,
  onUpdateCartQtyById,
  onAddCustomizedCartItem,
  onUpdateCartLineQty,
  onReorderItems,
  onApplyReconciledReorder,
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
  const [reservationModalOpen, setReservationModalOpen] = useState(false);
  const [tableTabOpen, setTableTabOpen] = useState(false);
  const [tableTabMap, setTableTabMap] = useState<Record<string, string[]>>({});
  const [cloudVerifyState, setCloudVerifyState] = useState<{
    token: string;
    status: 'loading' | 'valid' | 'invalid';
    table: VerifiedTableContext | null;
  } | null>(null);

  // Module #14: One-Tap Reorder, Saved Multi-Address Book & Favourite Dishes
  const [quickPhoneInput, setQuickPhoneInput] = useState('');
  const [linkedPhone, setLinkedPhone] = useState('');
  const [quickProfileLoading, setQuickProfileLoading] = useState(false);
  const [quickProfileError, setQuickProfileError] = useState('');
  const [recentOrders, setRecentOrders] = useState<CustomerProfileOrderSummary[]>([]);
  const [savedAddresses, setSavedAddresses] = useState<CustomerSavedAddress[]>([]);
  const [favoriteItemIds, setFavoriteItemIds] = useState<string[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [reorderingOrderId, setReorderingOrderId] = useState<string | null>(null);
  const [reorderNotice, setReorderNotice] = useState<{
    tone: 'info' | 'warning';
    text: string;
  } | null>(null);
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const [phonePromptHighlight, setPhonePromptHighlight] = useState(false);
  const quickPhoneStorageKey = `thalidesk_quick_phone_${restaurant.id}`;

  // Module #15: Loyalty Wallet, Cashback Points & Referral Credits
  const [loyaltySummary, setLoyaltySummary] = useState<
    import('@/src/types').CustomerLoyaltySummary | null
  >(null);
  const [loyaltyLoading, setLoyaltyLoading] = useState(false);
  const [loyaltyError, setLoyaltyError] = useState('');
  const [loyaltyLedgerOpen, setLoyaltyLedgerOpen] = useState(false);
  const [referralCopied, setReferralCopied] = useState(false);
  const [walletPhoneInput, setWalletPhoneInput] = useState('');
  const [copiedOfferCode, setCopiedOfferCode] = useState<string | null>(null);
  const [pendingPromoCode, setPendingPromoCode] = useState<string>('');

  const storefrontOffers = useMemo(() => {
    if (!couponsAutoDiscountsEnabled) {
      return {
        activeOffers: [],
        upcomingHappyHours: [],
        bestAutoDiscount: null,
        nextAutoDiscountHint: null,
      };
    }
    return buildOffersOverview({
      coupons,
      subtotal: cartItems.reduce((sum, c) => sum + c.price * c.qty, 0),
    });
  }, [couponsAutoDiscountsEnabled, coupons, cartItems]);

  const handleCopyOrApplyOffer = (code: string) => {
    try {
      navigator.clipboard?.writeText(code);
    } catch {
      // Ignore clipboard failures
    }
    setCopiedOfferCode(code);
    setPendingPromoCode(code);
    window.setTimeout(() => {
      setCopiedOfferCode((curr) => (curr === code ? null : curr));
    }, 1800);
  };

  const loadCustomerLoyaltySummary = React.useCallback(
    async (rawPhone: string, options?: { silent?: boolean }) => {
      if (!loyaltyWalletEnabled) return;
      const normalized = normalizeCustomerPhone(rawPhone);
      if (!normalized) {
        if (!options?.silent) {
          setLoyaltyError('Enter a valid 10-digit Indian mobile number.');
        }
        return;
      }
      setLoyaltyLoading(true);
      if (!options?.silent) setLoyaltyError('');
      try {
        const summary = await dataService.fetchCustomerLoyaltySummary(
          restaurant.id,
          normalized
        );
        setLoyaltySummary(summary);
        setLoyaltyError('');
        if (!linkedPhone) {
          setLinkedPhone(summary.phone);
          setWalletPhoneInput(summary.phone);
        }
      } catch (err) {
        if (!options?.silent) {
          setLoyaltyError(
            err instanceof Error ? err.message : 'Could not load loyalty wallet.'
          );
        }
      } finally {
        setLoyaltyLoading(false);
      }
    },
    [loyaltyWalletEnabled, restaurant.id, linkedPhone]
  );

  useEffect(() => {
    if (!loyaltyWalletEnabled) return;
    if (!linkedPhone) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        void loadCustomerLoyaltySummary(linkedPhone, { silent: true });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loyaltyWalletEnabled, linkedPhone, loadCustomerLoyaltySummary]);

  const handleCopyReferralCode = async (code: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(code);
      }
      setReferralCopied(true);
      setTimeout(() => setReferralCopied(false), 2000);
    } catch {
      setReferralCopied(false);
    }
  };

  const loadCustomerQuickProfile = React.useCallback(
    async (rawPhone: string, options?: { silent?: boolean }) => {
      if (!customerQuickReorderEnabled) return;
      const normalized = normalizeCustomerPhone(rawPhone);
      if (!normalized) {
        if (!options?.silent) {
          setQuickProfileError('Enter a valid 10-digit Indian mobile number.');
        }
        return;
      }
      setQuickProfileLoading(true);
      if (!options?.silent) setQuickProfileError('');
      try {
        const profile = await dataService.fetchCustomerQuickProfile(
          restaurant.id,
          normalized
        );
        setLinkedPhone(profile.phone);
        setQuickPhoneInput(profile.phone);
        setRecentOrders(profile.recentOrders);
        setSavedAddresses(profile.savedAddresses);
        setFavoriteItemIds(profile.favoriteItemIds);
        setQuickProfileError('');
        try {
          window.localStorage.setItem(quickPhoneStorageKey, profile.phone);
        } catch {
          // Ignore storage quota / private mode
        }
      } catch (err) {
        if (!options?.silent) {
          setQuickProfileError(
            err instanceof Error
              ? err.message
              : 'Could not load your saved profile.'
          );
        }
      } finally {
        setQuickProfileLoading(false);
      }
    },
    [customerQuickReorderEnabled, restaurant.id, quickPhoneStorageKey]
  );

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setTableTabMap(readStoredTableTabMap());
      if (customerQuickReorderEnabled && typeof window !== 'undefined') {
        try {
          const saved = window.localStorage.getItem(quickPhoneStorageKey);
          if (saved && normalizeCustomerPhone(saved)) {
            void loadCustomerQuickProfile(saved, { silent: true });
          } else {
            setLinkedPhone('');
            setQuickPhoneInput('');
            setRecentOrders([]);
            setSavedAddresses([]);
            setFavoriteItemIds([]);
          }
        } catch {
          // Ignore storage errors
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [customerQuickReorderEnabled, quickPhoneStorageKey, loadCustomerQuickProfile]);

  const handleUnlinkQuickPhone = () => {
    setLinkedPhone('');
    setQuickPhoneInput('');
    setRecentOrders([]);
    setSavedAddresses([]);
    setFavoriteItemIds([]);
    setFavoritesOnly(false);
    setQuickProfileError('');
    setReorderNotice(null);
    try {
      window.localStorage.removeItem(quickPhoneStorageKey);
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleFavoriteDish = async (item: MenuItem) => {
    if (!customerQuickReorderEnabled) return;
    if (!linkedPhone) {
      setPhonePromptHighlight(true);
      setQuickProfileError('Link your 10-digit mobile number to save favourite dishes.');
      const inputEl =
        typeof document !== 'undefined'
          ? (document.getElementById('quick-phone-input') as HTMLInputElement | null)
          : null;
      inputEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      inputEl?.focus();
      setTimeout(() => setPhonePromptHighlight(false), 1800);
      return;
    }
    setFavoriteBusyId(item.id);
    try {
      const res = await dataService.toggleCustomerFavorite(
        restaurant.id,
        linkedPhone,
        item.id
      );
      setFavoriteItemIds(res.favoriteItemIds);
    } catch (err) {
      setQuickProfileError(
        err instanceof Error ? err.message : 'Could not update favourite dish.'
      );
    } finally {
      setFavoriteBusyId(null);
    }
  };

  const handleQuickReorderOrder = async (order: CustomerProfileOrderSummary) => {
    if (!customerQuickReorderEnabled || !linkedPhone) return;
    setReorderingOrderId(order.id);
    setReorderNotice(null);
    try {
      const result = await dataService.reconcileCustomerReorder(
        restaurant.id,
        linkedPhone,
        order.id
      );
      if (result.itemsToAdd.length === 0) {
        setReorderNotice({
          tone: 'warning',
          text:
            result.skippedItems.length > 0
              ? `Could not reorder ${order.id}: ${result.skippedItems
                  .map((s) => `${s.name} (${s.reason})`)
                  .join(', ')}.`
              : `No available dishes left to reorder from ${order.id}.`,
        });
        return;
      }
      if (onApplyReconciledReorder) {
        onApplyReconciledReorder(result.itemsToAdd);
      } else if (onReorderItems) {
        onReorderItems(order.items);
      }
      const notes: string[] = [];
      if (result.skippedItems.length > 0) {
        const skippedList = result.skippedItems
          .map((s) => `${s.name} (${s.reason})`)
          .join(', ');
        notes.push(`Skipped ${skippedList}`);
      }
      if (result.priceChanged) {
        notes.push("updated to today's live menu prices");
      }
      setReorderNotice({
        tone: result.skippedItems.length > 0 ? 'warning' : 'info',
        text:
          notes.length > 0
            ? `Added ${result.itemsToAdd.length} ${result.itemsToAdd.length === 1 ? 'dish' : 'dishes'} from ${order.id} — ${notes.join(' · ')}.`
            : `Added ${result.itemsToAdd.length} ${result.itemsToAdd.length === 1 ? 'dish' : 'dishes'} from ${order.id} to your cart.`,
      });
    } catch (err) {
      setReorderNotice({
        tone: 'warning',
        text:
          err instanceof Error
            ? err.message
            : 'Could not reorder that meal right now.',
      });
    } finally {
      setReorderingOrderId(null);
    }
  };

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

  const favoriteIdSet = useMemo(
    () => new Set(favoriteItemIds),
    [favoriteItemIds]
  );

  const filteredItems = useMemo(() => {
    const base = filterMenuItemsSmart({
      items: menuItems,
      searchQuery,
      activeCategoryId,
      vegOnly,
      dietaryFilters,
      combosOnly,
      excludedAllergens,
      menuDynamicEnabled,
    });
    if (customerQuickReorderEnabled && favoritesOnly) {
      return base.filter((m) => favoriteIdSet.has(m.id));
    }
    return base;
  }, [
    menuItems,
    searchQuery,
    activeCategoryId,
    vegOnly,
    dietaryFilters,
    combosOnly,
    excludedAllergens,
    menuDynamicEnabled,
    customerQuickReorderEnabled,
    favoritesOnly,
    favoriteIdSet,
  ]);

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
            {reservationsEnabled && restaurant.reservationsEnabled !== false && (
              <>
                <span aria-hidden="true" className="text-stone-300">·</span>
                <button
                  type="button"
                  onClick={() => setReservationModalOpen(true)}
                  data-testid="reserve-table-btn"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors border"
                  style={{
                    backgroundColor: hexToRgba(accent, 0.08),
                    borderColor: hexToRgba(accent, 0.3),
                    color: accent,
                  }}
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  Reserve a Table
                </button>
              </>
            )}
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

            {customerQuickReorderEnabled && (favoriteItemIds.length > 0 || linkedPhone) && (
              <button
                type="button"
                data-testid="favorites-filter-pill"
                onClick={() => setFavoritesOnly((prev) => !prev)}
                aria-pressed={favoritesOnly}
                className={`h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-200 whitespace-nowrap shrink-0 shadow-[0_1px_3px_rgba(0,0,0,0.03)] ${
                  favoritesOnly
                    ? 'border-rose-500 bg-rose-50 text-rose-800'
                    : 'border-stone-200/80 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${
                    favoritesOnly || favoriteItemIds.length > 0
                      ? 'fill-rose-500 text-rose-500'
                      : 'text-stone-400'
                  }`}
                />
                Favourites ({favoriteItemIds.length})
              </button>
            )}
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
        {customerQuickReorderEnabled && (
          <section
            data-testid="quick-reorder-saved-card"
            className={`rounded-3xl border bg-white p-4 sm:p-5 shadow-[0_2px_14px_rgba(0,0,0,0.04)] transition-all space-y-3.5 ${
              phonePromptHighlight
                ? 'border-rose-400 ring-2 ring-rose-200'
                : 'border-stone-200/80'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-zinc-800 shrink-0" />
                  <h2 className="text-sm font-bold text-zinc-900">
                    Quick Reorder &amp; Saved
                  </h2>
                  {linkedPhone && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[10px] font-semibold text-emerald-800 font-mono">
                      +91 {linkedPhone}
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  {linkedPhone
                    ? `${recentOrders.length} recent ${recentOrders.length === 1 ? 'order' : 'orders'} · ${savedAddresses.length} saved ${savedAddresses.length === 1 ? 'address' : 'addresses'} · ${favoriteItemIds.length} ${favoriteItemIds.length === 1 ? 'favourite' : 'favourites'}`
                    : 'Enter your mobile number to reorder past meals, use saved addresses, and heart favourite dishes.'}
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadCustomerQuickProfile(quickPhoneInput);
                }}
                className="flex flex-wrap items-center gap-2 shrink-0"
              >
                <input
                  id="quick-phone-input"
                  type="tel"
                  inputMode="numeric"
                  data-testid="quick-phone-input"
                  value={quickPhoneInput}
                  onChange={(e) => setQuickPhoneInput(e.target.value)}
                  placeholder="10-digit mobile"
                  aria-label="Mobile number for saved orders and favourites"
                  className="h-9 w-36 sm:w-40 px-3 rounded-xl border border-stone-200 bg-stone-50/70 text-xs font-mono text-zinc-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                />
                <button
                  type="submit"
                  disabled={quickProfileLoading}
                  data-testid="load-saved-profile-button"
                  className="h-9 px-3.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap transition-colors"
                >
                  {quickProfileLoading ? 'Loading...' : 'Load Saved'}
                </button>
                {!cloudMode && !linkedPhone && (
                  <button
                    type="button"
                    data-testid="demo-regular-button"
                    onClick={() => {
                      setQuickPhoneInput(DEMO_REGULAR_PHONE);
                      void loadCustomerQuickProfile(DEMO_REGULAR_PHONE);
                    }}
                    className="h-9 px-3 rounded-xl border border-amber-300/80 bg-amber-50 text-amber-900 text-[11px] font-semibold hover:bg-amber-100 whitespace-nowrap transition-colors"
                  >
                    Demo Regular
                  </button>
                )}
                {linkedPhone && (
                  <button
                    type="button"
                    onClick={handleUnlinkQuickPhone}
                    className="h-9 px-2.5 rounded-xl border border-stone-200 text-[11px] font-medium text-stone-600 hover:bg-stone-50 whitespace-nowrap"
                  >
                    Switch
                  </button>
                )}
              </form>
            </div>

            {quickProfileError && (
              <p
                data-testid="quick-profile-error"
                className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200/80 rounded-xl px-3 py-2"
              >
                {quickProfileError}
              </p>
            )}

            {reorderNotice && (
              <div
                data-testid="reorder-notice-banner"
                className={`rounded-xl border px-3 py-2 flex items-start justify-between gap-2 text-[11px] font-medium ${
                  reorderNotice.tone === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <span>{reorderNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setReorderNotice(null)}
                  aria-label="Dismiss reorder notice"
                  className="p-0.5 rounded hover:bg-black/5 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {linkedPhone && recentOrders.length > 0 && (
              <div
                data-testid="quick-recent-orders-list"
                className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1"
              >
                {recentOrders.map((order) => (
                  <div
                    key={order.id}
                    data-testid={`quick-order-card-${order.id}`}
                    className="rounded-2xl border border-stone-200/80 bg-stone-50/50 p-3 flex flex-col justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-medium text-stone-500">
                        <span className="font-mono text-zinc-700 font-semibold">
                          {order.id}
                        </span>
                        <span className="tabular-nums">
                          {formatOrderDate(order.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-zinc-800 line-clamp-2 leading-snug">
                        {order.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-200/60">
                      <span className="text-xs font-bold text-zinc-900 tabular-nums">
                        {formatINR(order.grandTotal)}
                      </span>
                      <button
                        type="button"
                        disabled={Boolean(orderingBlockedReason) || reorderingOrderId === order.id}
                        onClick={() => void handleQuickReorderOrder(order)}
                        data-testid={`quick-reorder-order-${order.id}`}
                        className="h-7 px-3 rounded-lg bg-zinc-900 text-white text-[11px] font-semibold hover:bg-zinc-800 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {reorderingOrderId === order.id ? 'Adding...' : 'Reorder'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {linkedPhone && recentOrders.length === 0 && !quickProfileLoading && (
              <p className="text-[11px] text-stone-500 bg-stone-50 border border-stone-200/70 rounded-xl px-3 py-2">
                No past orders found yet for <span className="font-mono">+91 {linkedPhone}</span> at{' '}
                {restaurant.name}. Tap the heart on any dish to save it for next time!
              </p>
            )}
          </section>
        )}

        {/* Module #16: Live Offers & Happy Hours horizontal strip (hidden when OFF) */}
        {couponsAutoDiscountsEnabled &&
          (storefrontOffers.activeOffers.length > 0 ||
            storefrontOffers.upcomingHappyHours.length > 0) && (
            <section
              data-testid="storefront-offers-strip"
              className="space-y-2"
            >
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-zinc-700" />
                  <h2 className="text-xs font-bold tracking-tight text-zinc-900">
                    Live Offers &amp; Happy Hours
                  </h2>
                </div>
                <span className="text-[10px] font-medium text-stone-500">
                  Tap to copy code · IST times
                </span>
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-none">
                {storefrontOffers.activeOffers.map((offer) => (
                  <button
                    key={offer.id}
                    type="button"
                    onClick={() => handleCopyOrApplyOffer(offer.code)}
                    data-testid={`offer-banner-${offer.code}`}
                    className={`shrink-0 w-[235px] text-left rounded-2xl border p-3 transition-all shadow-[0_2px_10px_rgba(0,0,0,0.03)] ${
                      offer.isHappyHour
                        ? 'border-amber-200/90 bg-gradient-to-br from-amber-50 to-orange-50/60 hover:border-amber-300'
                        : offer.isAutoApply
                          ? 'border-emerald-200/90 bg-gradient-to-br from-emerald-50 to-teal-50/50 hover:border-emerald-300'
                          : 'border-stone-200/80 bg-white hover:border-stone-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          offer.isHappyHour
                            ? 'text-amber-800'
                            : offer.isAutoApply
                              ? 'text-emerald-800'
                              : 'text-zinc-700'
                        }`}
                      >
                        {offer.isHappyHour
                          ? `Happy Hour · Ends ${formatHhmm12Hour(offer.happyHourEnd)} IST`
                          : offer.isAutoApply
                            ? 'Auto-Applied'
                            : offer.code}
                      </span>
                      {copiedOfferCode === offer.code ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 text-stone-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs font-bold text-zinc-900 mt-1 truncate">
                      {offer.discountLabel}
                    </p>
                    <p className="text-[11px] text-stone-600 mt-0.5 truncate">
                      {offer.title || offer.description}
                    </p>
                    <p className="text-[10px] font-mono text-stone-500 mt-1">
                      {offer.minOrderAmount > 0
                        ? `Min ₹${Math.round(offer.minOrderAmount)} · `
                        : ''}
                      {copiedOfferCode === offer.code
                        ? 'Copied for checkout!'
                        : offer.isAutoApply
                          ? 'Applies automatically'
                          : `Code: ${offer.code}`}
                    </p>
                  </button>
                ))}
                {storefrontOffers.upcomingHappyHours.map((offer) => (
                  <div
                    key={offer.id}
                    data-testid={`upcoming-hh-${offer.code}`}
                    className="shrink-0 w-[235px] text-left rounded-2xl border border-dashed border-stone-300 bg-stone-50/90 p-3"
                  >
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-500">
                      <Clock className="w-3 h-3" />
                      Starts {formatHhmm12Hour(offer.happyHourStart)} IST
                    </div>
                    <p className="text-xs font-bold text-zinc-800 mt-1 truncate">
                      {offer.discountLabel}
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5 truncate">
                      {offer.title}
                    </p>
                    <p className="text-[10px] font-mono text-stone-400 mt-1">
                      {formatHhmm12Hour(offer.happyHourStart)}–{formatHhmm12Hour(offer.happyHourEnd)} IST
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

        {/* Module #15: Loyalty Wallet & Refer-a-Friend Strip (hidden completely when OFF) */}
        {loyaltyWalletEnabled && (
          <section
            data-testid="storefront-loyalty-wallet-section"
            className="bg-white border border-stone-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-3xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: hexToRgba(accent, 0.12),
                    color: accent,
                  }}
                >
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-zinc-900">
                      Loyalty Wallet &amp; Refer-a-Friend
                    </h2>
                    {(loyaltySummary?.loyaltyEnabled ?? restaurant.loyaltyEnabled !== false) && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/70 tabular-nums">
                        Earn {loyaltySummary?.loyaltyPercent ?? restaurant.loyaltyPercent ?? 5}% cashback on every order
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    {linkedPhone && loyaltySummary
                      ? `Linked to +91 ${linkedPhone} · Redeem up to ${loyaltySummary.maxRedemptionPercent}% of any order subtotal.`
                      : 'Enter your mobile number to view your cashback wallet balance and personal referral code.'}
                  </p>
                </div>
              </div>

              {!linkedPhone && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadCustomerLoyaltySummary(walletPhoneInput);
                  }}
                  className="flex items-center gap-2 shrink-0"
                >
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={walletPhoneInput}
                    onChange={(e) => setWalletPhoneInput(e.target.value)}
                    placeholder="10-digit mobile"
                    data-testid="loyalty-wallet-phone-input"
                    className="h-9 w-36 sm:w-40 px-3 rounded-xl border border-stone-200 bg-stone-50 text-xs font-mono text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  />
                  <button
                    type="submit"
                    disabled={loyaltyLoading}
                    data-testid="loyalty-wallet-load-btn"
                    className="h-9 px-3.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    {loyaltyLoading ? 'Loading...' : 'View Wallet'}
                  </button>
                  {!cloudMode && (
                    <button
                      type="button"
                      onClick={() => void loadCustomerLoyaltySummary(DEMO_REGULAR_PHONE)}
                      className="h-9 px-3 rounded-xl border border-stone-200 bg-stone-50 text-[11px] font-semibold text-zinc-700 hover:bg-stone-100 whitespace-nowrap"
                    >
                      Try Demo
                    </button>
                  )}
                </form>
              )}
            </div>

            {loyaltyError && (
              <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200/80 rounded-xl px-3 py-2">
                {loyaltyError}
              </p>
            )}

            {linkedPhone && loyaltySummary && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  {/* Balance tile */}
                  <div className="md:col-span-4 rounded-2xl border border-stone-200/80 bg-stone-50/70 p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                        Wallet Balance
                      </p>
                      <p
                        data-testid="storefront-loyalty-balance"
                        className="text-2xl font-extrabold text-zinc-900 tabular-nums mt-0.5"
                      >
                        {formatINR(loyaltySummary.balance)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLoyaltyLedgerOpen((v) => !v)}
                      data-testid="toggle-loyalty-ledger-btn"
                      className="h-8 px-2.5 rounded-xl border border-stone-200 bg-white text-[11px] font-semibold text-zinc-700 hover:bg-stone-50 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      {loyaltyLedgerOpen ? (
                        <>
                          Hide <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          History <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>

                  {/* Refer-a-Friend tile */}
                  {loyaltySummary.referralEnabled && (
                    <div className="md:col-span-8 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-950">
                          <Gift className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          Invite friends — they get {formatINR(loyaltySummary.referralRefereeCredit)} off, you earn {formatINR(loyaltySummary.referralReferrerCredit)}!
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                          <span
                            data-testid="storefront-referral-code"
                            className="font-mono text-sm font-extrabold tracking-wider px-2.5 py-0.5 rounded-lg bg-white border border-amber-300/80 text-zinc-900"
                          >
                            {loyaltySummary.referralCode}
                          </span>
                          <span className="text-[11px] text-amber-900/80 tabular-nums">
                            {loyaltySummary.totalReferrals} referred · {formatINR(loyaltySummary.totalReferralEarned)} earned
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyReferralCode(loyaltySummary.referralCode)}
                          data-testid="copy-referral-code-btn"
                          className="h-8 px-3 rounded-xl border border-stone-200 bg-white text-[11px] font-semibold text-zinc-800 hover:bg-stone-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          {referralCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy Code
                            </>
                          )}
                        </button>
                        <a
                          href={buildWhatsAppReferralShareUrl({
                            restaurantName: restaurant.name,
                            referralCode: loyaltySummary.referralCode,
                            refereeCredit: loyaltySummary.referralRefereeCredit,
                            storefrontUrl:
                              typeof window !== 'undefined'
                                ? `${window.location.origin}/r/${restaurant.slug}`
                                : undefined,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="whatsapp-referral-share-btn"
                          className="h-8 px-3 rounded-xl bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  )}
                </div>

                {loyaltyLedgerOpen && (
                  <div
                    data-testid="storefront-loyalty-ledger"
                    className="rounded-2xl border border-stone-200/80 bg-stone-50/40 divide-y divide-stone-200/70 overflow-hidden"
                  >
                    {loyaltySummary.recentTransactions.length === 0 ? (
                      <p className="text-[11px] text-stone-500 px-3.5 py-3">
                        No wallet activity yet. Place your first order to start earning cashback!
                      </p>
                    ) : (
                      loyaltySummary.recentTransactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-zinc-900 truncate">
                              {tx.note || tx.txType.replace(/_/g, ' ')}
                            </p>
                            <p className="text-[10px] text-stone-500 tabular-nums">
                              {formatOrderDate(tx.createdAt)} · Balance after: {formatINR(tx.balanceAfter)}
                            </p>
                          </div>
                          <span
                            className={`font-bold tabular-nums shrink-0 ${
                              tx.amount < 0
                                ? 'text-rose-700'
                                : tx.amount > 0
                                  ? 'text-emerald-700'
                                  : 'text-stone-500'
                            }`}
                          >
                            {tx.amount > 0 ? `+${formatINR(tx.amount)}` : tx.amount < 0 ? `−${formatINR(Math.abs(tx.amount))}` : 'Applied'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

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
              favoritesOnly ||
              activeCategoryId !== 'all' ||
              dietaryFilters.length > 0 ||
              combosOnly ||
              excludedAllergens.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setVegOnly(false);
                  setFavoritesOnly(false);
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
                          {customerQuickReorderEnabled && (
                            <button
                              type="button"
                              disabled={favoriteBusyId === item.id}
                              onClick={() => void handleToggleFavoriteDish(item)}
                              aria-label={
                                favoriteIdSet.has(item.id)
                                  ? `Remove ${item.name} from favourites`
                                  : `Save ${item.name} to favourites`
                              }
                              aria-pressed={favoriteIdSet.has(item.id)}
                              data-testid={`favorite-toggle-${item.id}`}
                              className="absolute top-1.5 right-1.5 z-10 w-7 h-7 rounded-full bg-white/95 backdrop-blur-sm border border-stone-200/80 shadow-sm flex items-center justify-center hover:scale-105 active:scale-95 disabled:opacity-50 transition-transform"
                            >
                              <Heart
                                className={`w-3.5 h-3.5 transition-colors ${
                                  favoriteIdSet.has(item.id)
                                    ? 'fill-rose-500 text-rose-500'
                                    : 'text-stone-500 hover:text-rose-500'
                                }`}
                              />
                            </button>
                          )}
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
        feedbackShieldEnabled={feedbackShieldEnabled}
        paymentsSplitEnabled={paymentsSplitEnabled}
        customerQuickReorderEnabled={customerQuickReorderEnabled}
        loyaltyWalletEnabled={loyaltyWalletEnabled}
        couponsAutoDiscountsEnabled={couponsAutoDiscountsEnabled}
        crmCustomerDbEnabled={crmCustomerDbEnabled}
        prefillCouponCode={pendingPromoCode}
        linkedPhone={linkedPhone}
        savedAddresses={savedAddresses}
        onSavedAddressesChange={setSavedAddresses}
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
          if (loyaltyWalletEnabled && (linkedPhone || params.customerPhone)) {
            void loadCustomerLoyaltySummary(linkedPhone || params.customerPhone, { silent: true });
          }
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

      {reservationsEnabled && restaurant.reservationsEnabled !== false && (
        <ReservationModal
          open={reservationModalOpen}
          onClose={() => setReservationModalOpen(false)}
          restaurant={restaurant}
        />
      )}
    </div>
  );
}
