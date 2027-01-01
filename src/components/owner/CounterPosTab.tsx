'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  QrCode,
  Banknote,
  ReceiptIndianRupee,
  Printer,
  CheckCircle2,
  UtensilsCrossed,
  MessageCircle,
  Clock,
  CalendarClock,
  CreditCard,
  SplitSquareHorizontal,
} from 'lucide-react';
import {
  SPLIT_PAYMENT_METHOD_LABELS,
  fromPaise,
  toPaise,
  validateMixedTenderSplits,
} from '@/src/lib/paymentSplits';
import {
  getCouponLifecycleStatus,
  selectBestDiscount,
} from '@/src/lib/couponsEngine';
import {
  generatePickupSlots,
  normalizePickupConfig,
  validateScheduledPickupSlot,
} from '@/src/lib/pickupSlots';
import {
  calculateBill,
  computeGstSplit,
  formatINR,
  getContrastTextColor,
  roundCurrency,
} from '@/src/lib/billing';
import {
  buildCartLineKey,
  formatCustomizationSummary,
  getCartLineKey,
  getDishStartingPrice,
  isCustomizableMenuItem,
} from '@/src/lib/growth';
import {
  isPincodeServiceable,
  sanitizeDeliveryInstructions,
  sanitizeDeliveryLandmark,
  sanitizeDeliveryPincode,
} from '@/src/lib/security';
import { FoodTypeBadge, SafeFoodImage } from '@/src/components/shared/FoodIndicators';
import { DishCustomizeModal } from '@/src/components/storefront/DishCustomizeModal';
import { ThermalBillModal } from '@/src/components/owner/ThermalBillModal';
import type {
  CartItem,
  Category,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Order,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  Restaurant,
  Coupon,
} from '@/src/types';

export interface CreateDirectOrderPayload {
  items: CartItem[];
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryLandmark?: string;
  deliveryPincode?: string;
  deliveryInstructions?: string;
  orderType: OrderType;
  tableNumber?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  upiRef?: string;
  isScheduled?: boolean;
  scheduledFor?: string;
  couponCode?: string;
  paymentSplits?: Array<{
    label: string;
    paymentMethod: 'upi_qr' | 'card' | 'cash' | 'cod';
    amount: number;
    status?: 'pending' | 'paid' | 'failed';
    transactionRef?: string;
  }>;
}

interface CounterPosTabProps {
  restaurant: Restaurant;
  categories: Category[];
  menuItems: MenuItem[];
  deliveryEnabled?: boolean;
  takeawayEnabled?: boolean;
  dineInEnabled?: boolean;
  paymentsSplitEnabled?: boolean;
  coupons?: Coupon[];
  couponsAutoDiscountsEnabled?: boolean;
  onCreateDirectOrder: (payload: CreateDirectOrderPayload) => Promise<Order>;
  onMarkEBillSent?: (orderId: string, customerPhone?: string) => void;
}

export function CounterPosTab({
  restaurant,
  categories,
  menuItems,
  deliveryEnabled = true,
  takeawayEnabled = true,
  dineInEnabled = true,
  paymentsSplitEnabled = true,
  coupons = [],
  couponsAutoDiscountsEnabled = true,
  onCreateDirectOrder,
  onMarkEBillSent,
}: CounterPosTabProps) {
  const [selectedCouponCode, setSelectedCouponCode] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [activeCategoryId, setActiveCategoryId] = useState<string>('all');
  const [posCart, setPosCart] = useState<CartItem[]>([]);
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);

  const pickupConfig = useMemo(() => normalizePickupConfig(restaurant), [restaurant]);
  const pickupDayGroups = useMemo(() => {
    if (!takeawayEnabled || !pickupConfig.allowScheduledPreorders) return [];
    return generatePickupSlots({
      openingTime: restaurant.openingTime,
      closingTime: restaurant.closingTime,
      estimatedPickupMins: pickupConfig.estimatedPickupMins,
      slotIntervalMins: pickupConfig.preorderSlotIntervalMins,
      maxDaysAhead: pickupConfig.preorderMaxDaysAhead,
    });
  }, [
    takeawayEnabled,
    pickupConfig.allowScheduledPreorders,
    pickupConfig.estimatedPickupMins,
    pickupConfig.preorderSlotIntervalMins,
    pickupConfig.preorderMaxDaysAhead,
    restaurant.openingTime,
    restaurant.closingTime,
  ]);

  const [selectedOrderType, setSelectedOrderType] = useState<OrderType>('dine_in');
  const orderType: OrderType =
    !deliveryEnabled && selectedOrderType === 'delivery'
      ? 'dine_in'
      : !takeawayEnabled && selectedOrderType === 'pickup'
        ? 'dine_in'
        : selectedOrderType;
  const [pickupMode, setPickupMode] = useState<'asap' | 'scheduled'>('asap');
  const [selectedSlotDayKey, setSelectedSlotDayKey] = useState<string>('');
  const [selectedSlotIso, setSelectedSlotIso] = useState<string>('');

  const effectivePickupMode: 'asap' | 'scheduled' =
    !pickupConfig.allowScheduledPreorders || pickupDayGroups.length === 0
      ? 'asap'
      : pickupMode;

  const activeDayGroup = useMemo(() => {
    if (pickupDayGroups.length === 0) return null;
    return pickupDayGroups.find((g) => g.dateKey === selectedSlotDayKey) || pickupDayGroups[0];
  }, [pickupDayGroups, selectedSlotDayKey]);

  const effectiveSelectedSlotIso = useMemo(() => {
    if (effectivePickupMode !== 'scheduled' || pickupDayGroups.length === 0) return '';
    const allSlots = pickupDayGroups.flatMap((g) => g.slots);
    if (selectedSlotIso && allSlots.some((s) => s.iso === selectedSlotIso)) {
      return selectedSlotIso;
    }
    return activeDayGroup?.slots[0]?.iso || allSlots[0]?.iso || '';
  }, [effectivePickupMode, pickupDayGroups, selectedSlotIso, activeDayGroup]);

  const [tableNumber, setTableNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [deliveryPincode, setDeliveryPincode] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('counter_cash');
  const [splitTenderEnabled, setSplitTenderEnabled] = useState<boolean>(false);
  const [splitCash, setSplitCash] = useState<string>('');
  const [splitUpi, setSplitUpi] = useState<string>('');
  const [splitCard, setSplitCard] = useState<string>('');
  const [markAsPaid, setMarkAsPaid] = useState<boolean>(true);
  const [upiRef, setUpiRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [highlightWhatsApp, setHighlightWhatsApp] = useState(false);

  const accent = restaurant.primaryColor || '#C2410C';
  const accentText = getContrastTextColor(accent);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (item.restaurantId !== restaurant.id) return false;
      if (vegOnly && !item.isVeg) return false;
      if (activeCategoryId !== 'all' && item.categoryId !== activeCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [menuItems, restaurant.id, vegOnly, activeCategoryId, searchQuery]);

  const itemQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of posCart) {
      map.set(line.menuItemId, (map.get(line.menuItemId) ?? 0) + line.qty);
    }
    return map;
  }, [posCart]);

  const addSimpleItem = (item: MenuItem) => {
    if (!item.inStock || item.restaurantId !== restaurant.id) return;
    if (isCustomizableMenuItem(item)) {
      setCustomizingItem(item);
      return;
    }
    const lineKey = buildCartLineKey({ menuItemId: item.id });
    setPosCart((prev) => {
      const idx = prev.findIndex((line) => getCartLineKey(line) === lineKey);
      if (idx >= 0) {
        return prev.map((line, i) =>
          i === idx ? { ...line, qty: line.qty + 1 } : line
        );
      }
      return [
        ...prev,
        {
          cartKey: lineKey,
          menuItemId: item.id,
          restaurantId: restaurant.id,
          name: item.name,
          price: item.price,
          qty: 1,
          isVeg: item.isVeg,
          imageUrl: item.imageUrl,
        },
      ];
    });
    setError('');
  };

  const handleConfirmCustomized = (payload: {
    item: MenuItem;
    unitPrice: number;
    qty: number;
    selectedVariant?: MenuItemVariant;
    selectedAddons?: MenuItemAddon[];
    cookingNote?: string;
  }) => {
    const { item, unitPrice, qty, selectedVariant, selectedAddons, cookingNote } = payload;
    const cleanNote = cookingNote?.trim() || undefined;
    const lineKey = buildCartLineKey({
      menuItemId: item.id,
      selectedVariant,
      selectedAddons,
      cookingNote: cleanNote,
    });
    setPosCart((prev) => {
      const idx = prev.findIndex((line) => getCartLineKey(line) === lineKey);
      if (idx >= 0) {
        return prev.map((line, i) =>
          i === idx ? { ...line, qty: line.qty + qty } : line
        );
      }
      return [
        ...prev,
        {
          cartKey: lineKey,
          menuItemId: item.id,
          restaurantId: restaurant.id,
          name: item.name,
          price: unitPrice,
          qty,
          isVeg: item.isVeg,
          imageUrl: item.imageUrl,
          selectedVariant,
          selectedAddons,
          cookingNote: cleanNote,
        },
      ];
    });
    setError('');
    setCustomizingItem(null);
  };

  const updateLineQty = (lineKey: string, delta: number) => {
    setPosCart((prev) =>
      prev
        .map((line) =>
          getCartLineKey(line) === lineKey
            ? { ...line, qty: line.qty + delta }
            : line
        )
        .filter((line) => line.qty > 0)
    );
  };

  const removeLine = (lineKey: string) => {
    setPosCart((prev) => prev.filter((line) => getCartLineKey(line) !== lineKey));
  };

  const subtotal = useMemo(
    () =>
      roundCurrency(
        posCart.reduce((sum, line) => sum + line.price * line.qty, 0)
      ),
    [posCart]
  );

  const liveCoupons = useMemo(
    () =>
      couponsAutoDiscountsEnabled
        ? coupons.filter((c) => getCouponLifecycleStatus(c) === 'live')
        : [],
    [coupons, couponsAutoDiscountsEnabled]
  );

  const posDiscount = useMemo(() => {
    if (!couponsAutoDiscountsEnabled || subtotal <= 0) {
      return {
        appliedCoupon: null,
        discountPaise: 0,
        discountAmount: 0,
        autoDiscountApplied: false,
        appliedDiscountLabel: '',
        betterAutoAlternative: null,
        nextAutoDiscountHint: null,
      };
    }
    return selectBestDiscount({
      coupons,
      manualCode: selectedCouponCode || undefined,
      orderType,
      subtotal,
    });
  }, [coupons, couponsAutoDiscountsEnabled, selectedCouponCode, orderType, subtotal]);

  const bill = useMemo(
    () =>
      calculateBill({
        subtotal,
        discountAmount: posDiscount.discountAmount,
        deliveryFee: restaurant.deliveryFee,
        freeDeliveryAbove: restaurant.freeDeliveryAbove,
        packagingFee: restaurant.packagingFee,
        gstPercent: restaurant.gstPercent,
        serviceChargePercent: restaurant.dineInServiceChargePercent,
        orderType,
      }),
    [
      subtotal,
      posDiscount.discountAmount,
      restaurant.deliveryFee,
      restaurant.freeDeliveryAbove,
      restaurant.packagingFee,
      restaurant.gstPercent,
      restaurant.dineInServiceChargePercent,
      orderType,
    ]
  );

  const freeDeliveryThreshold = Math.max(0, Number(restaurant.freeDeliveryAbove ?? 0));
  const deliveryWaivedByThreshold =
    orderType === 'delivery' &&
    freeDeliveryThreshold > 0 &&
    subtotal >= freeDeliveryThreshold;

  const gstSplit = useMemo(
    () => computeGstSplit(bill.gstAmount, bill.gstPercent),
    [bill.gstAmount, bill.gstPercent]
  );

  const totalItemCount = useMemo(
    () => posCart.reduce((sum, line) => sum + line.qty, 0),
    [posCart]
  );

  const handleSelectPaymentMethod = (method: PaymentMethod) => {
    setPaymentMethod(method);
    setMarkAsPaid(method === 'counter_cash');
  };

  const handlePlaceAndPrint = async (sendWhatsAppAfter = false) => {
    if (posCart.length === 0) {
      setError('Add at least one dish to build the bill.');
      return;
    }
    if (!deliveryEnabled && orderType === 'delivery') {
      setError('Delivery channel is currently disabled for this restaurant.');
      return;
    }
    if (!takeawayEnabled && orderType === 'pickup') {
      setError('Takeaway / Pickup channel is currently disabled for this restaurant.');
      return;
    }
    let validatedScheduledFor: string | undefined;
    const isScheduledPickup = orderType === 'pickup' && effectivePickupMode === 'scheduled';
    if (isScheduledPickup) {
      const slotCheck = validateScheduledPickupSlot({
        openingTime: restaurant.openingTime,
        closingTime: restaurant.closingTime,
        estimatedPickupMins: pickupConfig.estimatedPickupMins,
        slotIntervalMins: pickupConfig.preorderSlotIntervalMins,
        maxDaysAhead: pickupConfig.preorderMaxDaysAhead,
        scheduledForIso: effectiveSelectedSlotIso,
      });
      if (!slotCheck.valid) {
        setError(slotCheck.error);
        return;
      }
      validatedScheduledFor = slotCheck.normalizedIso;
    }
    const cleanPincode = sanitizeDeliveryPincode(deliveryPincode);
    if (orderType === 'delivery') {
      if (!deliveryAddress.trim()) {
        setError('Enter a delivery address for delivery orders.');
        return;
      }
      const pinCheck = isPincodeServiceable(
        restaurant.serviceablePincodes,
        deliveryPincode
      );
      if (!pinCheck.serviceable) {
        if (pinCheck.reason === 'invalid') {
          setError('Enter a valid 6-digit Indian PIN code.');
        } else if (pinCheck.reason === 'required') {
          setError('Enter a 6-digit PIN code to confirm delivery zone.');
        } else {
          setError(`PIN code ${cleanPincode} is outside the delivery zone.`);
        }
        return;
      }
    }
    const effectivePaymentMethod: PaymentMethod =
      !paymentsSplitEnabled && paymentMethod === 'card'
        ? 'counter_cash'
        : paymentMethod;
    const useSplitTender = paymentsSplitEnabled && splitTenderEnabled;

    let builtPaymentSplits: CreateDirectOrderPayload['paymentSplits'] = undefined;
    if (useSplitTender) {
      const legs: Array<{
        label: string;
        paymentMethod: 'upi_qr' | 'card' | 'cash';
        amount: number;
        status: 'pending' | 'paid';
      }> = [];
      const cashAmt = Number(splitCash) || 0;
      const upiAmt = Number(splitUpi) || 0;
      const cardAmt = Number(splitCard) || 0;
      if (cashAmt > 0) {
        legs.push({
          label: 'Cash Share',
          paymentMethod: 'cash',
          amount: cashAmt,
          status: markAsPaid ? 'paid' : 'pending',
        });
      }
      if (upiAmt > 0) {
        legs.push({
          label: 'UPI Share',
          paymentMethod: 'upi_qr',
          amount: upiAmt,
          status: markAsPaid ? 'paid' : 'pending',
        });
      }
      if (cardAmt > 0) {
        legs.push({
          label: 'Card Share',
          paymentMethod: 'card',
          amount: cardAmt,
          status: markAsPaid ? 'paid' : 'pending',
        });
      }
      const splitCheck = validateMixedTenderSplits(bill.grandTotal, legs);
      if (!splitCheck.ok) {
        setError(splitCheck.error);
        return;
      }
      builtPaymentSplits = splitCheck.legs.map((l) => ({
        label: l.label,
        paymentMethod: l.paymentMethod,
        amount: l.amount,
        status: markAsPaid ? 'paid' : 'pending',
      }));
    }

    setError('');
    setSubmitting(true);
    try {
      const paymentStatus: PaymentStatus = markAsPaid
        ? 'paid'
        : effectivePaymentMethod === 'upi_qr' || effectivePaymentMethod === 'card'
          ? 'pending_verification'
          : 'unpaid';

      const created = await onCreateDirectOrder({
        items: posCart,
        customerName: customerName.trim() || 'Walk-in Guest',
        customerPhone: customerPhone.trim(),
        deliveryAddress: orderType === 'delivery' ? deliveryAddress.trim() : undefined,
        deliveryLandmark:
          orderType === 'delivery'
            ? sanitizeDeliveryLandmark(deliveryLandmark) || undefined
            : undefined,
        deliveryPincode:
          orderType === 'delivery' ? cleanPincode || undefined : undefined,
        deliveryInstructions:
          orderType === 'delivery'
            ? sanitizeDeliveryInstructions(deliveryInstructions) || undefined
            : undefined,
        orderType,
        isScheduled: isScheduledPickup,
        scheduledFor: isScheduledPickup ? validatedScheduledFor : undefined,
        tableNumber: orderType === 'dine_in' ? tableNumber.trim() : undefined,
        paymentMethod: effectivePaymentMethod,
        paymentStatus,
        upiRef: effectivePaymentMethod === 'upi_qr' ? upiRef.trim() : undefined,
        couponCode:
          couponsAutoDiscountsEnabled &&
          posDiscount.appliedCoupon &&
          !posDiscount.autoDiscountApplied
            ? posDiscount.appliedCoupon.code
            : undefined,
        paymentSplits: builtPaymentSplits,
      });

      setPosCart([]);
      setSelectedCouponCode('');
      setTableNumber('');
      setCustomerName('');
      setCustomerPhone('');
      setDeliveryAddress('');
      setDeliveryLandmark('');
      setDeliveryPincode('');
      setDeliveryInstructions('');
      setUpiRef('');
      setSplitTenderEnabled(false);
      setSplitCash('');
      setSplitUpi('');
      setSplitCard('');
      setPickupMode('asap');
      setSelectedSlotDayKey('');
      setSelectedSlotIso('');
      setHighlightWhatsApp(sendWhatsAppAfter);
      setReceiptOrder(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: Menu Picker */}
      <div className="xl:col-span-7 space-y-4">
        <div className="bg-white border border-zinc-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes for quick punch-in..."
                data-testid="pos-search-input"
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-zinc-200/80 bg-zinc-50/60 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:bg-white"
              />
            </div>

            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              aria-pressed={vegOnly}
              className={`h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                vegOnly
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-zinc-200/80 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <FoodTypeBadge isVeg size="sm" />
              Veg Only
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setActiveCategoryId('all')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeCategoryId === 'all'
                  ? 'text-white shadow-xs'
                  : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900'
              }`}
              style={
                activeCategoryId === 'all'
                  ? { backgroundColor: accent, color: accentText }
                  : undefined
              }
            >
              All ({menuItems.filter((m) => m.restaurantId === restaurant.id).length})
            </button>
            {sortedCategories.map((cat) => {
              const selected = activeCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategoryId(cat.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    selected
                      ? 'shadow-xs'
                      : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900'
                  }`}
                  style={
                    selected
                      ? { backgroundColor: accent, color: accentText }
                      : undefined
                  }
                >
                  {cat.name}
                </button>
              );
            })}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="bg-white border border-zinc-200/70 rounded-2xl py-14 px-6 text-center">
            <div className="w-11 h-11 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-3">
              <UtensilsCrossed className="w-5 h-5 text-zinc-400" />
            </div>
            <p className="text-sm font-semibold text-zinc-900">No matching dishes</p>
            <p className="text-xs text-zinc-500 mt-1">
              Clear your search filter or add items in Menu Manager.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredItems.map((item) => {
              const qtyInCart = itemQtyMap.get(item.id) ?? 0;
              const customizable = isCustomizableMenuItem(item);
              const startPrice = getDishStartingPrice(item);

              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!item.inStock}
                  onClick={() => addSimpleItem(item)}
                  data-testid={`pos-dish-${item.id}`}
                  className={`group text-left bg-white border rounded-2xl p-3 flex flex-col gap-2.5 transition-all duration-150 ${
                    item.inStock
                      ? qtyInCart > 0
                        ? 'border-zinc-900/40 ring-1 ring-zinc-900/15 shadow-[0_4px_14px_rgba(0,0,0,0.06)] hover:-translate-y-0.5'
                        : 'border-zinc-200/80 shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:border-zinc-300 hover:shadow-[0_6px_18px_rgba(0,0,0,0.06)] hover:-translate-y-0.5'
                      : 'border-zinc-200/60 opacity-55 cursor-not-allowed'
                  }`}
                >
                  <div className="relative w-full h-24 rounded-xl overflow-hidden bg-zinc-100">
                    <SafeFoodImage
                      src={item.imageUrl}
                      alt={item.name}
                      accentColor={accent}
                      compact
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2 left-2 bg-white/95 rounded-md p-0.5 shadow-xs">
                      <FoodTypeBadge isVeg={item.isVeg} size="sm" />
                    </div>
                    {qtyInCart > 0 && (
                      <span
                        className="absolute top-2 right-2 min-w-6 h-6 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center shadow-sm tabular-nums"
                        style={{ backgroundColor: accent, color: accentText }}
                      >
                        {qtyInCart}
                      </span>
                    )}
                    {!item.inStock && (
                      <span className="absolute inset-x-0 bottom-0 bg-zinc-950/75 text-white text-[10px] font-semibold text-center py-0.5 uppercase tracking-wide">
                        Out of Stock
                      </span>
                    )}
                  </div>

                  <div className="flex-1 flex flex-col justify-between gap-1.5 min-w-0">
                    <p className="text-xs font-bold text-zinc-900 line-clamp-2 leading-snug">
                      {item.name}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-900 tabular-nums">
                        {customizable && item.variants && item.variants.length > 0
                          ? `From ${formatINR(startPrice)}`
                          : formatINR(startPrice)}
                      </span>
                      <span className="text-[10px] font-semibold text-zinc-500 inline-flex items-center gap-0.5">
                        {customizable ? (
                          'Options'
                        ) : (
                          <>
                            <Plus className="w-3 h-3" /> Add
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Live Bill Builder */}
      <aside className="xl:col-span-5 xl:sticky xl:top-6 bg-white border border-zinc-200/80 shadow-[0_6px_28px_rgba(0,0,0,0.06)] rounded-2xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-2 bg-zinc-50/70">
          <div className="flex items-center gap-2 min-w-0">
            <ReceiptIndianRupee className="w-4 h-4 text-zinc-800 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-zinc-900 truncate">Current Bill</h2>
              <p className="text-[11px] text-zinc-500 tabular-nums">
                {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'} · Isolated POS cart
              </p>
            </div>
          </div>
          {posCart.length > 0 && (
            <button
              type="button"
              onClick={() => setPosCart([])}
              className="text-xs font-medium text-rose-600 hover:text-rose-700"
            >
              Clear
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Order Type Selector */}
          {(() => {
            const options: { id: OrderType; label: string }[] = [
              { id: 'dine_in', label: 'Dine-In' },
              ...(takeawayEnabled ? [{ id: 'pickup' as const, label: 'Pickup' }] : []),
              ...(deliveryEnabled ? [{ id: 'delivery' as const, label: 'Delivery' }] : []),
            ];
            return (
              <div
                className={`grid ${
                  options.length === 1
                    ? 'grid-cols-1'
                    : options.length === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-3'
                } p-1 rounded-xl bg-zinc-100 border border-zinc-200/70`}
              >
                {options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`pos-order-type-${opt.id}`}
                    onClick={() => setSelectedOrderType(opt.id)}
                    className={`h-8 rounded-lg text-xs font-semibold transition-all ${
                      orderType === opt.id
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            );
          })()}

          {takeawayEnabled && orderType === 'pickup' && pickupConfig.allowScheduledPreorders && pickupDayGroups.length > 0 && (
            <div className="space-y-2 rounded-xl border border-sky-200/80 bg-sky-50/50 p-3">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-white border border-sky-100">
                <button
                  type="button"
                  data-testid="pos-pickup-mode-asap"
                  onClick={() => setPickupMode('asap')}
                  className={`h-7 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all ${
                    effectivePickupMode === 'asap'
                      ? 'bg-zinc-900 text-white shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  ASAP (~{pickupConfig.estimatedPickupMins}m)
                </button>
                <button
                  type="button"
                  data-testid="pos-pickup-mode-scheduled"
                  onClick={() => setPickupMode('scheduled')}
                  className={`h-7 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all ${
                    effectivePickupMode === 'scheduled'
                      ? 'bg-zinc-900 text-white shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <CalendarClock className="w-3 h-3" />
                  Schedule Pre-Order
                </button>
              </div>
              {effectivePickupMode === 'scheduled' && activeDayGroup && (
                <div className="space-y-1.5">
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {pickupDayGroups.map((group) => {
                      const active = group.dateKey === activeDayGroup.dateKey;
                      return (
                        <button
                          key={group.dateKey}
                          type="button"
                          onClick={() => {
                            setSelectedSlotDayKey(group.dateKey);
                            setSelectedSlotIso(group.slots[0]?.iso || '');
                          }}
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap border ${
                            active
                              ? 'bg-zinc-900 text-white border-zinc-900'
                              : 'bg-white text-zinc-600 border-zinc-200'
                          }`}
                        >
                          {group.dayLabel}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-3 gap-1 max-h-28 overflow-y-auto pr-0.5">
                    {activeDayGroup.slots.map((slot) => {
                      const active = effectiveSelectedSlotIso === slot.iso;
                      return (
                        <button
                          key={slot.iso}
                          type="button"
                          data-testid="pos-pickup-slot-chip"
                          onClick={() => setSelectedSlotIso(slot.iso)}
                          className={`h-7 rounded-md border text-[10px] font-semibold tabular-nums ${
                            active
                              ? 'bg-zinc-900 text-white border-zinc-900'
                              : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                          }`}
                        >
                          {slot.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Guest & Table Inputs */}
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Guest name (optional)"
              data-testid="pos-customer-name"
              className="h-9 px-3 rounded-xl border border-zinc-200/80 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            />
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Phone (optional)"
              data-testid="pos-customer-phone"
              className="h-9 px-3 rounded-xl border border-zinc-200/80 text-xs font-mono text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            />
          </div>

          {orderType === 'dine_in' && (
            <div className="space-y-1">
              <input
                type="text"
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                placeholder="Table number (e.g. 5 or A-2)"
                data-testid="pos-table-number"
                className="w-full h-9 px-3 rounded-xl border border-zinc-200/80 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
              {!dineInEnabled && (
                <p
                  data-testid="pos-walkin-only-note"
                  className="text-[11px] text-amber-700 font-medium px-0.5"
                >
                  Walk-in billing active · Table QR self-ordering is paused
                </p>
              )}
            </div>
          )}

          {orderType === 'delivery' && (
            <div className="space-y-2">
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Delivery address *"
                data-testid="pos-delivery-address"
                className="w-full h-9 px-3 rounded-xl border border-zinc-200/80 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={deliveryLandmark}
                  maxLength={120}
                  onChange={(e) => setDeliveryLandmark(e.target.value)}
                  placeholder="Landmark (optional)"
                  data-testid="pos-delivery-landmark"
                  className="h-9 px-3 rounded-xl border border-zinc-200/80 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={deliveryPincode}
                  onChange={(e) =>
                    setDeliveryPincode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder={
                    (restaurant.serviceablePincodes ?? []).length > 0
                      ? '6-digit PIN *'
                      : '6-digit PIN (optional)'
                  }
                  data-testid="pos-delivery-pincode"
                  className="h-9 px-3 rounded-xl border border-zinc-200/80 text-xs font-mono text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                />
              </div>
              <input
                type="text"
                value={deliveryInstructions}
                maxLength={200}
                onChange={(e) => setDeliveryInstructions(e.target.value)}
                placeholder="Rider note / instructions (optional)"
                data-testid="pos-delivery-instructions"
                className="w-full h-9 px-3 rounded-xl border border-zinc-200/80 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
            </div>
          )}

          {/* Bill Line Items */}
          <div className="border border-zinc-200/70 rounded-xl divide-y divide-zinc-100 max-h-56 overflow-y-auto">
            {posCart.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-zinc-400">
                Tap dishes on the left to start punching in a bill.
              </div>
            ) : (
              posCart.map((line) => {
                const key = getCartLineKey(line);
                const summary = formatCustomizationSummary(line);
                return (
                  <div
                    key={key}
                    className="px-3 py-2.5 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <div className="mt-0.5 shrink-0">
                          <FoodTypeBadge isVeg={line.isVeg} size="sm" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-zinc-900 truncate">
                            {line.name}
                          </p>
                          {summary && (
                            <p className="text-[11px] text-zinc-500 leading-snug">
                              {summary}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 h-7">
                        <button
                          type="button"
                          onClick={() => updateLineQty(key, -1)}
                          aria-label={`Decrease ${line.name}`}
                          className="w-6 h-full inline-flex items-center justify-center text-zinc-600 hover:text-zinc-900"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-5 text-center text-[11px] font-bold tabular-nums">
                          {line.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateLineQty(key, 1)}
                          aria-label={`Increase ${line.name}`}
                          className="w-6 h-full inline-flex items-center justify-center text-zinc-600 hover:text-zinc-900"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="w-14 text-right font-semibold text-zinc-900 tabular-nums">
                        {formatINR(line.price * line.qty)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeLine(key)}
                        aria-label={`Remove ${line.name}`}
                        className="text-zinc-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Payment Mode */}
          <div className="space-y-2.5">
            <div className={`grid gap-2 ${paymentsSplitEnabled ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <button
                type="button"
                data-testid="pos-pay-cash"
                onClick={() => handleSelectPaymentMethod('counter_cash')}
                className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  paymentMethod === 'counter_cash'
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                }`}
              >
                <Banknote className="w-3.5 h-3.5" />
                Cash
              </button>
              <button
                type="button"
                data-testid="pos-pay-upi"
                onClick={() => handleSelectPaymentMethod('upi_qr')}
                className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  paymentMethod === 'upi_qr'
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                UPI QR
              </button>
              {paymentsSplitEnabled && (
                <button
                  type="button"
                  data-testid="pos-pay-card"
                  onClick={() => handleSelectPaymentMethod('card')}
                  className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    paymentMethod === 'card'
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Card
                </button>
              )}
            </div>

            {paymentsSplitEnabled && (
              <div className="space-y-2">
                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-indigo-200/80 bg-indigo-50/40 text-xs cursor-pointer">
                  <span className="font-semibold text-indigo-950 inline-flex items-center gap-1.5">
                    <SplitSquareHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                    Split Payment (Mixed Tender)
                  </span>
                  <input
                    type="checkbox"
                    checked={splitTenderEnabled}
                    onChange={(e) => setSplitTenderEnabled(e.target.checked)}
                    data-testid="pos-split-tender-toggle"
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                </label>

                {splitTenderEnabled && (() => {
                  const enteredPaise =
                    toPaise(Number(splitCash) || 0) +
                    toPaise(Number(splitUpi) || 0) +
                    toPaise(Number(splitCard) || 0);
                  const remainingPaise = toPaise(bill.grandTotal) - enteredPaise;
                  const balanced = remainingPaise === 0 && bill.grandTotal > 0;
                  return (
                    <div
                      data-testid="pos-split-tender-inputs"
                      className="rounded-xl border border-indigo-200 bg-white p-3 space-y-2"
                    >
                      <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-0.5">
                          <label className="text-[10px] font-semibold text-zinc-600">
                            {SPLIT_PAYMENT_METHOD_LABELS.cash} (₹)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={splitCash}
                            onChange={(e) => setSplitCash(e.target.value)}
                            data-testid="pos-split-cash"
                            placeholder="0"
                            className="w-full h-8 px-2 rounded-lg border border-zinc-200 text-xs font-mono text-zinc-900"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <label className="text-[10px] font-semibold text-zinc-600">
                            {SPLIT_PAYMENT_METHOD_LABELS.upi_qr} (₹)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={splitUpi}
                            onChange={(e) => setSplitUpi(e.target.value)}
                            data-testid="pos-split-upi"
                            placeholder="0"
                            className="w-full h-8 px-2 rounded-lg border border-zinc-200 text-xs font-mono text-zinc-900"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <label className="text-[10px] font-semibold text-zinc-600">
                            {SPLIT_PAYMENT_METHOD_LABELS.card} (₹)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={splitCard}
                            onChange={(e) => setSplitCard(e.target.value)}
                            data-testid="pos-split-card"
                            placeholder="0"
                            className="w-full h-8 px-2 rounded-lg border border-zinc-200 text-xs font-mono text-zinc-900"
                          />
                        </div>
                      </div>
                      <div
                        className={`text-[11px] font-mono font-semibold flex justify-between ${
                          balanced ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        <span>
                          {balanced
                            ? 'Split balanced ✓'
                            : remainingPaise > 0
                              ? `Remaining: ${formatINR(fromPaise(remainingPaise))}`
                              : `Over by: ${formatINR(fromPaise(Math.abs(remainingPaise)))}`}
                        </span>
                        <span>Bill: {formatINR(bill.grandTotal)}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 text-xs cursor-pointer">
              <span className="font-medium text-zinc-800 inline-flex items-center gap-1.5">
                <CheckCircle2
                  className={`w-3.5 h-3.5 ${
                    markAsPaid ? 'text-emerald-600' : 'text-zinc-400'
                  }`}
                />
                Mark as Paid Now
              </span>
              <input
                type="checkbox"
                checked={markAsPaid}
                onChange={(e) => setMarkAsPaid(e.target.checked)}
                data-testid="pos-mark-paid-checkbox"
                className="w-4 h-4 rounded accent-emerald-600"
              />
            </label>

            {paymentMethod === 'upi_qr' && (
              <input
                type="text"
                value={upiRef}
                onChange={(e) => setUpiRef(e.target.value)}
                placeholder="UPI UTR / last 4 digits (optional)"
                data-testid="pos-upi-ref"
                className="w-full h-9 px-3 rounded-xl border border-zinc-200/80 text-xs font-mono text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
            )}
          </div>

          {/* Live CGST / SGST Breakdown */}
          <div className="pt-3 border-t border-dashed border-zinc-200 space-y-1 text-xs text-zinc-600 tabular-nums">
            {couponsAutoDiscountsEnabled && liveCoupons.length > 0 && (
              <div className="pb-2 space-y-1.5">
                <select
                  value={selectedCouponCode}
                  onChange={(e) => setSelectedCouponCode(e.target.value)}
                  aria-label="Apply promo code"
                  data-testid="pos-coupon-select"
                  className="w-full h-8 px-2.5 rounded-lg border border-zinc-200 bg-white text-[11px] font-medium text-zinc-800"
                >
                  <option value="">Auto-best offer (if eligible)</option>
                  {liveCoupons
                    .filter((c) => !c.isAutoApply)
                    .map((c) => (
                      <option key={c.id} value={c.code}>
                        {c.code} — {c.title || (c.discountType === 'percent' ? `${c.value}% off` : `₹${c.value} off`)}
                      </option>
                    ))}
                </select>
                {posDiscount.discountAmount > 0 && (
                  <p className="text-[10px] font-semibold text-emerald-700">
                    {posDiscount.autoDiscountApplied ? 'Auto-Applied: ' : 'Applied: '}
                    {posDiscount.appliedDiscountLabel} (−{formatINR(posDiscount.discountAmount)})
                  </p>
                )}
              </div>
            )}
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-medium text-zinc-800">{formatINR(bill.subtotal)}</span>
            </div>
            {bill.discountAmount && bill.discountAmount > 0 ? (
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>{posDiscount.appliedDiscountLabel || 'Offer Discount'}</span>
                <span>-{formatINR(bill.discountAmount)}</span>
              </div>
            ) : null}
            <div className="flex justify-between">
              <span>Packaging Fee</span>
              <span>{formatINR(bill.packagingFee)}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery Fee</span>
              <span className={deliveryWaivedByThreshold ? 'text-emerald-700 font-semibold' : undefined}>
                {deliveryWaivedByThreshold ? 'FREE' : formatINR(bill.deliveryFee)}
              </span>
            </div>
            {(bill.serviceChargeAmount ?? 0) > 0 && (
              <div className="flex justify-between" data-testid="pos-service-charge">
                <span>Service Charge ({bill.serviceChargePercent}%)</span>
                <span>{formatINR(bill.serviceChargeAmount ?? 0)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>CGST @ {gstSplit.cgstPercent}%</span>
              <span>{formatINR(gstSplit.cgstAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span>SGST @ {gstSplit.sgstPercent}%</span>
              <span>{formatINR(gstSplit.sgstAmount)}</span>
            </div>
            <div className="flex justify-between pt-2 mt-1 border-t border-zinc-200 text-sm font-bold text-zinc-900">
              <span>Grand Total</span>
              <span data-testid="pos-grand-total">{formatINR(bill.grandTotal)}</span>
            </div>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={submitting || posCart.length === 0}
              onClick={() => void handlePlaceAndPrint(false)}
              data-testid="pos-place-and-print-button"
              className="w-full h-11 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-95"
              style={{ backgroundColor: accent, color: accentText }}
            >
              <Printer className="w-4 h-4" />
              {submitting
                ? 'Saving Order...'
                : `Place Order & Print Bill${
                    bill.grandTotal > 0 ? ` · ${formatINR(bill.grandTotal)}` : ''
                  }`}
            </button>
            <button
              type="button"
              disabled={submitting || posCart.length === 0}
              onClick={() => void handlePlaceAndPrint(true)}
              data-testid="pos-place-and-whatsapp-button"
              className="w-full h-10 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed hover:bg-emerald-700"
            >
              <MessageCircle className="w-4 h-4" />
              Place Order & Send WhatsApp Bill
            </button>
          </div>
        </div>
      </aside>

      {/* Variant / Add-on Picker Modal */}
      <DishCustomizeModal
        item={customizingItem}
        accentColor={accent}
        onClose={() => setCustomizingItem(null)}
        onConfirm={handleConfirmCustomized}
      />

      {/* Immediate Thermal GST Bill Preview after order creation */}
      <ThermalBillModal
        order={receiptOrder}
        restaurant={restaurant}
        highlightWhatsApp={highlightWhatsApp}
        onMarkEBillSent={(orderId, phone) => {
          onMarkEBillSent?.(orderId, phone);
          setReceiptOrder((prev) =>
            prev && prev.id === orderId
              ? {
                  ...prev,
                  ebillSentAt: new Date().toISOString(),
                  customerPhone: phone?.trim() ? phone.trim() : prev.customerPhone,
                }
              : prev
          );
        }}
        onClose={() => {
          setReceiptOrder(null);
          setHighlightWhatsApp(false);
        }}
      />
    </div>
  );
}
