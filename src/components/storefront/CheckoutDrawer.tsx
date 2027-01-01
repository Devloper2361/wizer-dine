'use client';

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  X,
  Plus,
  Minus,
  Trash2,
  Bike,
  ShoppingBag,
  Utensils,
  ArrowRight,
  QrCode,
  Banknote,
  Copy,
  Check,
  ExternalLink,
  Tag,
  Gift,
  RotateCcw,
  ShieldCheck,
  Lock,
  AlertTriangle,
  KeyRound,
  MapPin,
  Clock,
  CheckCircle2,
  Truck,
  CalendarClock,
  CreditCard,
} from 'lucide-react';
import {
  generatePickupSlots,
  normalizePickupConfig,
} from '@/src/lib/pickupSlots';
import {
  isPincodeServiceable,
  normalizeServiceablePincodes,
  sanitizeDeliveryInstructions,
  sanitizeDeliveryLandmark,
  sanitizeDeliveryPincode,
  sanitizeDineInPin,
  isValidDineInPin,
} from '@/src/lib/security';
import {
  buildUpiPaymentUri,
  calculateBill,
  formatINR,
  formatOrderType,
  generateDraftOrderId,
  getContrastTextColor,
  isSafeImageUrl,
  isValidUpiId,
} from '@/src/lib/billing';
import {
  formatCouponLabel,
  formatCustomizationSummary,
  getCartLineKey,
  getCustomerProfileByPhone,
  normalizeCouponCode,
  pickUpsellItems,
  validateAndCalculateCoupon,
} from '@/src/lib/growth';
import { FoodTypeBadge, SafeFoodImage } from '@/src/components/shared/FoodIndicators';
import { OrderTrackerView } from '@/src/components/storefront/OrderTrackerView';
import type {
  CartItem,
  Category,
  Coupon,
  MenuItem,
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  Restaurant,
} from '@/src/types';

export interface CheckoutVerifiedTable {
  tableNumber: string;
  qrToken: string;
  requireDineInPin: boolean;
}

interface CheckoutDrawerProps {
  open: boolean;
  mode?: 'cart' | 'tracker';
  restaurant: Restaurant;
  cartItems: CartItem[];
  menuItems?: MenuItem[];
  categories?: Category[];
  orders?: Order[];
  coupons?: Coupon[];
  verifiedTable?: CheckoutVerifiedTable | null;
  invalidTableQr?: boolean;
  verifyingTableQr?: boolean;
  trackedOrder?: Order | null;
  deliveryEnabled?: boolean;
  takeawayEnabled?: boolean;
  dineInEnabled?: boolean;
  orderLiveTrackingEnabled?: boolean;
  paymentsSplitEnabled?: boolean;
  orderingBlockedReason: string | null;
  onClose: () => void;
  onSwitchToTracker?: () => void;
  onUpdateQty: (menuItemId: string, delta: number) => void;
  onUpdateLineQty?: (cartKey: string, delta: number) => void;
  onAddUpsellItem?: (item: MenuItem) => void;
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
  onViewInOwnerPanel?: () => void;
}

const DELIVERY_INSTRUCTION_CHIPS = [
  'Call on arrival',
  'Leave at security/gate',
  "Don't ring bell",
] as const;

const ORDER_TYPES: {
  id: OrderType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'delivery', label: 'Delivery', icon: Bike },
  { id: 'pickup', label: 'Pickup', icon: ShoppingBag },
  { id: 'dine_in', label: 'Dine-In', icon: Utensils },
];

export function CheckoutDrawer({
  open,
  mode = 'cart',
  restaurant,
  cartItems,
  menuItems = [],
  categories = [],
  orders = [],
  coupons = [],
  verifiedTable = null,
  invalidTableQr = false,
  verifyingTableQr = false,
  trackedOrder,
  deliveryEnabled = true,
  takeawayEnabled = true,
  dineInEnabled = true,
  orderLiveTrackingEnabled = true,
  paymentsSplitEnabled = true,
  orderingBlockedReason,
  onClose,
  onSwitchToTracker,
  onUpdateQty,
  onUpdateLineQty,
  onAddUpsellItem,
  onReorderItems,
  onClearCart,
  onPlaceOrder,
  onSubmitOrderRating,
  onViewInOwnerPanel,
}: CheckoutDrawerProps) {
  const baseCanUpi = Boolean(
    restaurant.paymentModes?.upi_qr &&
      (isValidUpiId(restaurant.upiId || '') || isSafeImageUrl(restaurant.upiQrImageUrl || ''))
  );
  const baseCanCounter = restaurant.paymentModes?.pay_at_counter !== false;
  const defaultMethod: PaymentMethod = baseCanUpi ? 'upi_qr' : 'counter_cash';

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

  const canPreorderWhenClosed = Boolean(
    orderingBlockedReason &&
      restaurant.isActive &&
      restaurant.billingStatus !== 'suspended' &&
      takeawayEnabled &&
      pickupConfig.allowScheduledPreorders &&
      pickupDayGroups.length > 0
  );

  const availableOrderTypes = useMemo(() => {
    return ORDER_TYPES.filter((t) => {
      if (t.id === 'delivery') return deliveryEnabled;
      if (t.id === 'pickup') return takeawayEnabled;
      return dineInEnabled;
    });
  }, [deliveryEnabled, takeawayEnabled, dineInEnabled]);

  const noChannelsForCustomer =
    !deliveryEnabled && !takeawayEnabled && (!dineInEnabled || !verifiedTable);

  const [selectedOrderType, setSelectedOrderType] = useState<OrderType>(() => {
    if (canPreorderWhenClosed) return 'pickup';
    if (dineInEnabled && verifiedTable) return 'dine_in';
    if (deliveryEnabled) return 'delivery';
    if (takeawayEnabled) return 'pickup';
    return 'dine_in';
  });

  // Derive effective orderType without synchronous setState in useEffect when flags toggle OFF
  const orderType: OrderType = useMemo(() => {
    if (availableOrderTypes.some((t) => t.id === selectedOrderType)) {
      return selectedOrderType;
    }
    if (dineInEnabled && verifiedTable) return 'dine_in';
    if (deliveryEnabled) return 'delivery';
    if (takeawayEnabled) return 'pickup';
    return 'dine_in';
  }, [
    availableOrderTypes,
    selectedOrderType,
    dineInEnabled,
    verifiedTable,
    deliveryEnabled,
    takeawayEnabled,
  ]);

  const baseCanCard =
    paymentsSplitEnabled &&
    restaurant.paymentModes?.card !== false &&
    restaurant.paymentGatewayProvider !== 'none';
  const canUpi =
    orderType === 'dine_in'
      ? baseCanUpi && restaurant.dineInPayAtTable !== false
      : baseCanUpi;
  const canCard =
    orderType === 'dine_in'
      ? baseCanCard && restaurant.dineInPayAtTable !== false
      : baseCanCard;
  const canCounter =
    orderType === 'dine_in'
      ? baseCanCounter && restaurant.dineInPayAtCounter !== false
      : baseCanCounter;

  const [pickupTimingChoice, setPickupTimingChoice] = useState<'asap' | 'scheduled'>(
    canPreorderWhenClosed ? 'scheduled' : 'asap'
  );
  const pickupTimingMode: 'asap' | 'scheduled' =
    !pickupConfig.allowScheduledPreorders || pickupDayGroups.length === 0
      ? 'asap'
      : canPreorderWhenClosed
        ? 'scheduled'
        : pickupTimingChoice;
  const [selectedSlotDayKey, setSelectedSlotDayKey] = useState<string>('');
  const [selectedSlotIso, setSelectedSlotIso] = useState<string>('');

  const activeDayGroup = useMemo(() => {
    if (pickupDayGroups.length === 0) return null;
    return pickupDayGroups.find((g) => g.dateKey === selectedSlotDayKey) || pickupDayGroups[0];
  }, [pickupDayGroups, selectedSlotDayKey]);

  const effectiveSelectedSlotIso = useMemo(() => {
    if (pickupTimingMode !== 'scheduled' || pickupDayGroups.length === 0) return '';
    const allSlots = pickupDayGroups.flatMap((g) => g.slots);
    if (selectedSlotIso && allSlots.some((s) => s.iso === selectedSlotIso)) {
      return selectedSlotIso;
    }
    return activeDayGroup?.slots[0]?.iso || allSlots[0]?.iso || '';
  }, [pickupTimingMode, pickupDayGroups, selectedSlotIso, activeDayGroup]);

  const isClosedPreorderBypass = Boolean(
    canPreorderWhenClosed &&
      orderType === 'pickup' &&
      pickupTimingMode === 'scheduled' &&
      effectiveSelectedSlotIso
  );
  const effectiveBlockedReason = noChannelsForCustomer
    ? 'Online ordering is currently unavailable. Please order at the counter or scan a table QR.'
    : isClosedPreorderBypass
      ? null
      : orderingBlockedReason;

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(defaultMethod);
  const [draftOrderId, setDraftOrderId] = useState<string>(() => generateDraftOrderId());
  const [upiRef, setUpiRef] = useState('');
  const [showStaticQr, setShowStaticQr] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [deliveryPincode, setDeliveryPincode] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [dineInPin, setDineInPin] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>('');
  const [couponError, setCouponError] = useState('');
  const [redeemLoyalty, setRedeemLoyalty] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  const allowedPincodes = useMemo(
    () => normalizeServiceablePincodes(restaurant.serviceablePincodes),
    [restaurant.serviceablePincodes]
  );
  const pincodeCheck = useMemo(
    () => isPincodeServiceable(allowedPincodes, deliveryPincode),
    [allowedPincodes, deliveryPincode]
  );
  const estimatedDeliveryMins = Math.min(
    180,
    Math.max(5, Math.round(restaurant.estimatedDeliveryMins ?? 35) || 35)
  );
  const freeDeliveryThreshold = Math.max(0, Number(restaurant.freeDeliveryAbove ?? 0));

  const requirePinForTable = Boolean(
    verifiedTable?.requireDineInPin ?? restaurant.requireDineInPin
  );
  const dineInBlockedByQr = orderType === 'dine_in' && !verifiedTable;
  const dineInBlockedByPin =
    orderType === 'dine_in' &&
    Boolean(verifiedTable) &&
    requirePinForTable &&
    !isValidDineInPin(dineInPin);

  const activeTrackedOrder =
    mode === 'tracker'
      ? trackedOrder || confirmedOrder
      : null;

  // Derive active payment method safely in case tenant config changed
  const effectivePaymentMethod: PaymentMethod =
    paymentMethod === 'upi_qr' && !canUpi
      ? canCard
        ? 'card'
        : 'counter_cash'
      : paymentMethod === 'card' && !canCard
        ? canUpi
          ? 'upi_qr'
          : 'counter_cash'
        : paymentMethod === 'counter_cash' && !canCounter
          ? canUpi
            ? 'upi_qr'
            : canCard
              ? 'card'
              : 'counter_cash'
          : paymentMethod;

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.price * item.qty, 0),
    [cartItems]
  );

  const activeCoupons = useMemo(
    () => coupons.filter((c) => c.isActive),
    [coupons]
  );

  const matchedCoupon = useMemo(() => {
    if (!appliedCouponCode) return null;
    const norm = normalizeCouponCode(appliedCouponCode);
    return coupons.find((c) => normalizeCouponCode(c.code) === norm) || null;
  }, [coupons, appliedCouponCode]);

  const couponValidation = useMemo(
    () =>
      matchedCoupon
        ? validateAndCalculateCoupon(matchedCoupon, subtotal)
        : { valid: false, discount: 0, reason: null },
    [matchedCoupon, subtotal]
  );

  const loyaltyPct =
    restaurant.loyaltyEnabled === false ? 0 : restaurant.loyaltyPercent ?? 5;

  const customerProfile = useMemo(
    () =>
      getCustomerProfileByPhone(orders, restaurant.id, customerPhone, loyaltyPct),
    [orders, restaurant.id, customerPhone, loyaltyPct]
  );

  const availableLoyalty =
    restaurant.loyaltyEnabled !== false && customerProfile
      ? customerProfile.loyaltyBalance
      : 0;

  const bill = useMemo(
    () =>
      calculateBill({
        subtotal,
        discountAmount: couponValidation.valid ? couponValidation.discount : 0,
        deliveryFee: restaurant.deliveryFee,
        freeDeliveryAbove: freeDeliveryThreshold,
        packagingFee: restaurant.packagingFee,
        serviceChargePercent: restaurant.dineInServiceChargePercent,
        gstPercent: restaurant.gstPercent,
        orderType,
        loyaltyRedeemed: redeemLoyalty ? availableLoyalty : 0,
        loyaltyPercent: loyaltyPct,
      }),
    [
      subtotal,
      couponValidation.valid,
      couponValidation.discount,
      restaurant.deliveryFee,
      freeDeliveryThreshold,
      restaurant.packagingFee,
      restaurant.dineInServiceChargePercent,
      restaurant.gstPercent,
      orderType,
      redeemLoyalty,
      availableLoyalty,
      loyaltyPct,
    ]
  );

  const discountedSubtotal = Math.max(
    0,
    subtotal - (couponValidation.valid ? couponValidation.discount : 0)
  );
  const freeDeliveryUnlocked =
    orderType === 'delivery' &&
    freeDeliveryThreshold > 0 &&
    discountedSubtotal >= freeDeliveryThreshold;
  const freeDeliveryShortfall =
    freeDeliveryThreshold > 0
      ? Math.max(0, freeDeliveryThreshold - discountedSubtotal)
      : 0;
  const freeDeliveryProgressPct =
    freeDeliveryThreshold > 0
      ? Math.min(100, Math.round((discountedSubtotal / freeDeliveryThreshold) * 100))
      : 0;

  const upsellItems = useMemo(
    () => pickUpsellItems(menuItems, cartItems, categories, 3),
    [menuItems, cartItems, categories]
  );

  const hasDynamicUpi = isValidUpiId(restaurant.upiId || '');
  const hasStaticQr = isSafeImageUrl(restaurant.upiQrImageUrl || '');
  const upiUri = useMemo(() => {
    if (!hasDynamicUpi || bill.grandTotal <= 0) return '';
    return buildUpiPaymentUri({
      upiId: restaurant.upiId,
      restaurantName: restaurant.name,
      amount: bill.grandTotal,
      orderId: draftOrderId,
    });
  }, [hasDynamicUpi, restaurant.upiId, restaurant.name, bill.grandTotal, draftOrderId]);

  const accentFg = getContrastTextColor(restaurant.primaryColor);
  const belowMinOrder =
    cartItems.length > 0 && subtotal < restaurant.minOrderAmount;
  const minOrderShortfall = Math.max(0, restaurant.minOrderAmount - subtotal);

  const handleClose = () => {
    setFormError('');
    if (confirmedOrder) {
      setConfirmedOrder(null);
      setUpiRef('');
      setDraftOrderId(generateDraftOrderId());
    }
    onClose();
  };

  const handleCopyUpi = () => {
    if (!restaurant.upiId) return;
    try {
      navigator.clipboard?.writeText(restaurant.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Silently ignore clipboard restrictions
    }
  };

  const handleApplyCouponCode = (rawCode: string) => {
    const cleaned = normalizeCouponCode(rawCode);
    if (!cleaned) {
      setCouponError('Enter a coupon code to apply.');
      return;
    }
    const found = coupons.find((c) => normalizeCouponCode(c.code) === cleaned);
    const check = validateAndCalculateCoupon(found, subtotal);
    if (!check.valid || !found) {
      setCouponError(check.reason || 'Coupon code is not valid.');
      setAppliedCouponCode('');
      return;
    }
    setCouponError('');
    setCouponInput(found.code);
    setAppliedCouponCode(found.code);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingOrder) return;
    if (effectiveBlockedReason) {
      setFormError(effectiveBlockedReason);
      return;
    }
    if (cartItems.length === 0) {
      setFormError('Your cart is empty.');
      return;
    }
    if (belowMinOrder) {
      setFormError(
        `Add ${formatINR(minOrderShortfall)} more to meet the minimum order of ${formatINR(
          restaurant.minOrderAmount
        )}.`
      );
      return;
    }
    if (!customerName.trim()) {
      setFormError('Please enter your name.');
      return;
    }
    const digits = customerPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setFormError('Please enter a valid 10-digit Indian phone number.');
      return;
    }
    if (orderType === 'delivery' && !deliveryAddress.trim()) {
      setFormError('Please enter a delivery address.');
      return;
    }
    if (orderType === 'delivery' && !pincodeCheck.serviceable) {
      if (pincodeCheck.reason === 'out_of_zone') {
        setFormError(
          `Sorry, this restaurant does not deliver to PIN code ${deliveryPincode} yet.`
        );
      } else if (pincodeCheck.reason === 'required') {
        setFormError('Please enter a valid 6-digit Indian PIN code for delivery.');
      } else {
        setFormError('Please enter a valid 6-digit Indian PIN code.');
      }
      return;
    }
    if (orderType === 'dine_in' && !verifiedTable) {
      setFormError(
        'Invalid or expired table QR. Please scan the QR code on your table.'
      );
      return;
    }
    if (orderType === 'dine_in' && requirePinForTable && !isValidDineInPin(dineInPin)) {
      setFormError('Please enter the 4-digit Dine-In PIN provided by your server.');
      return;
    }

    if (orderType === 'pickup' && pickupTimingMode === 'scheduled' && !effectiveSelectedSlotIso) {
      setFormError('Please select a pickup time slot for your pre-order.');
      return;
    }

    setFormError('');
    setSubmittingOrder(true);
    try {
      const created = await onPlaceOrder({
        orderId: draftOrderId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddress: orderType === 'delivery' ? deliveryAddress.trim() : undefined,
        deliveryLandmark:
          orderType === 'delivery'
            ? sanitizeDeliveryLandmark(deliveryLandmark) || undefined
            : undefined,
        deliveryPincode:
          orderType === 'delivery'
            ? sanitizeDeliveryPincode(deliveryPincode) || undefined
            : undefined,
        deliveryInstructions:
          orderType === 'delivery'
            ? sanitizeDeliveryInstructions(deliveryInstructions) || undefined
            : undefined,
        orderType,
        isScheduled: orderType === 'pickup' && pickupTimingMode === 'scheduled',
        scheduledFor:
          orderType === 'pickup' && pickupTimingMode === 'scheduled'
            ? effectiveSelectedSlotIso
            : undefined,
        tableToken: orderType === 'dine_in' ? verifiedTable?.qrToken : undefined,
        dineInPin:
          orderType === 'dine_in' && requirePinForTable
            ? sanitizeDineInPin(dineInPin)
            : undefined,
        paymentMethod: effectivePaymentMethod,
        upiRef: effectivePaymentMethod === 'upi_qr' ? upiRef.trim() : undefined,
        couponCode: couponValidation.valid && matchedCoupon ? matchedCoupon.code : undefined,
        loyaltyRedeemed: redeemLoyalty && availableLoyalty > 0 ? bill.loyaltyRedeemed : 0,
      });
      setConfirmedOrder(created);
      setAppliedCouponCode('');
      setCouponInput('');
      setDeliveryLandmark('');
      setDeliveryPincode('');
      setDeliveryInstructions('');
      setDineInPin('');
      setRedeemLoyalty(false);
      setPickupTimingChoice(canPreorderWhenClosed ? 'scheduled' : 'asap');
      setSelectedSlotDayKey('');
      setSelectedSlotIso('');
      onSwitchToTracker?.();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Could not place your order. Please try again.'
      );
    } finally {
      setSubmittingOrder(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-drawer-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={handleClose}
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
          />

          {/* Slide-over Panel */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="relative z-10 w-full max-w-lg bg-[#F7F5F0] h-full flex flex-col shadow-2xl border-l border-stone-200/80"
          >
            {/* Header */}
            <div className="px-5 py-4 bg-white border-b border-stone-200/80 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2
                  id="checkout-drawer-title"
                  className="text-base font-bold text-zinc-900 truncate"
                >
                  {activeTrackedOrder ? 'Order Confirmation & Tracking' : 'Your Order'}
                </h2>
                <p className="text-xs text-stone-500 truncate">{restaurant.name}</p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close checkout drawer"
                className="p-2 rounded-xl text-stone-400 hover:text-zinc-900 hover:bg-stone-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeTrackedOrder ? (
              <OrderTrackerView
                order={activeTrackedOrder}
                restaurant={restaurant}
                orderLiveTrackingEnabled={orderLiveTrackingEnabled}
                onBackToMenu={handleClose}
                onSubmitOrderRating={onSubmitOrderRating}
                onViewInOwnerPanel={
                  onViewInOwnerPanel
                    ? () => {
                        handleClose();
                        onViewInOwnerPanel();
                      }
                    : undefined
                }
              />
            ) : cartItems.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
                <ShoppingBag className="w-10 h-10 text-slate-300 mb-3" />
                <p className="text-sm font-semibold text-slate-900">Your bag is empty</p>
                <p className="text-xs text-slate-500 mt-1 max-w-[240px]">
                  Add dishes from {restaurant.name} to review your bill and place a test order.
                </p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="mt-5 px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Browse Menu
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="flex-1 flex flex-col min-h-0"
              >
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                  {effectiveBlockedReason && (
                    <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                      {effectiveBlockedReason}
                    </div>
                  )}

                  {isClosedPreorderBypass && orderingBlockedReason && (
                    <div
                      data-testid="preorder-closed-notice"
                      className="px-3.5 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-900"
                    >
                      {orderingBlockedReason} Scheduling a Pickup Pre-Order below.
                    </div>
                  )}

                  {formError && (
                    <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                      {formError}
                    </div>
                  )}

                  {/* Order Type Segmented Control */}
                  <div className="bg-white border border-stone-200/80 shadow-[0_2px_10px_rgba(0,0,0,0.03)] rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-900">Order Type</span>
                      {deliveryEnabled && orderType === 'delivery' && (
                        <span
                          data-testid="checkout-delivery-eta"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full tabular-nums"
                        >
                          <Clock className="w-3 h-3" />~{estimatedDeliveryMins} mins
                        </span>
                      )}
                      {takeawayEnabled && orderType === 'pickup' && (
                        <span
                          data-testid="checkout-pickup-eta"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200/70 px-2 py-0.5 rounded-full tabular-nums"
                        >
                          <Clock className="w-3 h-3" />
                          {pickupTimingMode === 'scheduled'
                            ? 'Pre-Order Slot'
                            : `Ready ~${pickupConfig.estimatedPickupMins} mins`}
                        </span>
                      )}
                    </div>
                    <div
                      className={`grid gap-1 p-1 rounded-xl bg-stone-100/90 ${
                        availableOrderTypes.length === 1
                          ? 'grid-cols-1'
                          : availableOrderTypes.length === 2
                            ? 'grid-cols-2'
                            : 'grid-cols-3'
                      }`}
                    >
                      {availableOrderTypes.map((type) => {
                        const Icon = type.icon;
                        const active = orderType === type.id;
                        return (
                          <button
                            key={type.id}
                            type="button"
                            data-testid={`checkout-order-type-${type.id}`}
                            onClick={() => setSelectedOrderType(type.id)}
                            className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                              active
                                ? 'bg-white text-zinc-900 shadow-sm'
                                : 'text-stone-600 hover:text-zinc-900'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{type.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Free Delivery Progress Strip */}
                    {deliveryEnabled && orderType === 'delivery' && freeDeliveryThreshold > 0 && (
                      freeDeliveryUnlocked ? (
                        <div
                          data-testid="free-delivery-unlocked"
                          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 flex items-center gap-2 text-xs font-semibold text-emerald-800"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Free Delivery Unlocked!</span>
                        </div>
                      ) : (
                        <div
                          data-testid="free-delivery-progress"
                          className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-amber-900 tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              <Truck className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              Add {formatINR(freeDeliveryShortfall)} more for FREE Delivery
                            </span>
                            <span className="text-amber-700">{freeDeliveryProgressPct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-amber-200/60 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-amber-500 transition-all duration-300"
                              style={{ width: `${freeDeliveryProgressPct}%` }}
                            />
                          </div>
                        </div>
                      )
                    )}

                    {/* Takeaway / Pickup Instructions & Scheduled Pre-Order Selector */}
                    {takeawayEnabled && orderType === 'pickup' && (
                      <div className="space-y-3 pt-1" data-testid="checkout-pickup-panel">
                        {pickupConfig.pickupInstructions && (
                          <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 px-3 py-2 flex items-start gap-2 text-[11px] text-sky-900">
                            <MapPin className="w-3.5 h-3.5 mt-0.5 text-sky-700 shrink-0" />
                            <span>{pickupConfig.pickupInstructions}</span>
                          </div>
                        )}

                        {pickupConfig.allowScheduledPreorders && pickupDayGroups.length > 0 && (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100/90">
                              <button
                                type="button"
                                data-testid="pickup-timing-asap"
                                disabled={canPreorderWhenClosed}
                                onClick={() => setPickupTimingChoice('asap')}
                                className={`h-8 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all disabled:opacity-45 disabled:cursor-not-allowed ${
                                  pickupTimingMode === 'asap'
                                    ? 'bg-white text-zinc-900 shadow-sm'
                                    : 'text-stone-600 hover:text-zinc-900'
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                ASAP (~{pickupConfig.estimatedPickupMins}m)
                              </button>
                              <button
                                type="button"
                                data-testid="pickup-timing-scheduled"
                                onClick={() => setPickupTimingChoice('scheduled')}
                                className={`h-8 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all ${
                                  pickupTimingMode === 'scheduled'
                                    ? 'bg-white text-zinc-900 shadow-sm'
                                    : 'text-stone-600 hover:text-zinc-900'
                                }`}
                              >
                                <CalendarClock className="w-3 h-3" />
                                Schedule Pre-Order
                              </button>
                            </div>

                            {pickupTimingMode === 'scheduled' && activeDayGroup && (
                              <div className="space-y-2" data-testid="pickup-slot-picker">
                                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                                  {pickupDayGroups.map((group) => {
                                    const active = group.dateKey === activeDayGroup.dateKey;
                                    return (
                                      <button
                                        key={group.dateKey}
                                        type="button"
                                        data-testid={`pickup-day-tab-${group.dateKey}`}
                                        onClick={() => {
                                          setSelectedSlotDayKey(group.dateKey);
                                          setSelectedSlotIso(group.slots[0]?.iso || '');
                                        }}
                                        className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border transition-colors ${
                                          active
                                            ? 'bg-zinc-900 text-white border-zinc-900'
                                            : 'bg-white text-stone-600 border-stone-200 hover:border-stone-300'
                                        }`}
                                      >
                                        {group.dayLabel}
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="grid grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                                  {activeDayGroup.slots.map((slot) => {
                                    const active = effectiveSelectedSlotIso === slot.iso;
                                    return (
                                      <button
                                        key={slot.iso}
                                        type="button"
                                        data-testid="pickup-slot-chip"
                                        onClick={() => setSelectedSlotIso(slot.iso)}
                                        className={`h-8 rounded-lg border text-[11px] font-semibold tabular-nums transition-all ${
                                          active
                                            ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                                            : 'bg-stone-50 text-stone-700 border-stone-200/80 hover:bg-stone-100'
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
                      </div>
                    )}
                  </div>

                  {/* Cart Items */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-900 tabular-nums">
                        Items ({cartItems.reduce((s, i) => s + i.qty, 0)})
                      </span>
                      <button
                        type="button"
                        onClick={onClearCart}
                        className="text-[11px] font-medium text-stone-500 hover:text-rose-600 inline-flex items-center gap-1 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        Clear
                      </button>
                    </div>

                    <div className="bg-white border border-stone-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.03)] rounded-2xl divide-y divide-stone-100">
                      {cartItems.map((item) => {
                        const lineKey = getCartLineKey(item);
                        const customSummary = formatCustomizationSummary(item);
                        return (
                          <div
                            key={lineKey}
                            className="p-3.5 flex items-start justify-between gap-3"
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <div className="mt-1">
                                <FoodTypeBadge isVeg={item.isVeg} size="sm" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-zinc-900 truncate">
                                  {item.name}
                                </p>
                                {customSummary && (
                                  <p
                                    data-testid={`cart-line-custom-${item.menuItemId}`}
                                    className="text-[11px] text-stone-500 mt-0.5 leading-snug"
                                  >
                                    {customSummary}
                                  </p>
                                )}
                                <p className="text-[11px] tabular-nums text-stone-400 mt-0.5">
                                  {formatINR(item.price)} each
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              <div className="flex items-center border border-stone-200/80 rounded-full bg-stone-50/70 h-8 overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateLineQty
                                      ? onUpdateLineQty(lineKey, -1)
                                      : onUpdateQty(item.menuItemId, -1)
                                  }
                                  aria-label={`Decrease quantity of ${item.name}`}
                                  className="w-7 h-full flex items-center justify-center text-stone-600 hover:bg-stone-100 transition-colors"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-6 text-center text-xs font-bold tabular-nums text-zinc-900">
                                  {item.qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateLineQty
                                      ? onUpdateLineQty(lineKey, 1)
                                      : onUpdateQty(item.menuItemId, 1)
                                  }
                                  aria-label={`Increase quantity of ${item.name}`}
                                  className="w-7 h-full flex items-center justify-center text-stone-600 hover:bg-stone-100 transition-colors"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              <span className="w-16 text-right text-xs font-bold tabular-nums text-zinc-900">
                                {formatINR(item.price * item.qty)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {belowMinOrder && (
                      <p className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        Add {formatINR(minOrderShortfall)} more to reach the minimum order of{' '}
                        {formatINR(restaurant.minOrderAmount)}.
                      </p>
                    )}
                  </div>

                  {/* Complete Your Meal — Horizontal Upsell Strip */}
                  {upsellItems.length > 0 && onAddUpsellItem && (
                    <div className="space-y-2" data-testid="cart-upsell-strip">
                      <span className="text-xs font-bold text-zinc-900 block">
                        Complete Your Meal
                      </span>
                      <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                        {upsellItems.map((item) => (
                          <div
                            key={item.id}
                            className="w-44 shrink-0 bg-white border border-stone-200/80 rounded-2xl p-2.5 flex items-center gap-2.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)]"
                          >
                            <div className="w-11 h-11 rounded-xl overflow-hidden border border-stone-200/60 bg-stone-100 shrink-0">
                              <SafeFoodImage
                                src={item.imageUrl}
                                alt={item.name}
                                accentColor={restaurant.primaryColor}
                                compact
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-semibold text-zinc-900 truncate">
                                {item.name}
                              </div>
                              <div className="flex items-center justify-between gap-1 mt-1">
                                <span className="text-[11px] font-bold tabular-nums text-stone-700">
                                  {formatINR(item.price)}
                                </span>
                                <button
                                  type="button"
                                  disabled={Boolean(effectiveBlockedReason)}
                                  onClick={() => onAddUpsellItem(item)}
                                  data-testid={`upsell-add-${item.id}`}
                                  className="h-6 px-2 rounded-full border border-stone-200/80 bg-stone-50 text-[10px] font-bold text-zinc-900 hover:bg-zinc-900 hover:text-white transition-colors disabled:opacity-50"
                                >
                                  + Add
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Customer Details */}
                  <div className="bg-white border border-stone-200/80 shadow-[0_2px_10px_rgba(0,0,0,0.03)] rounded-2xl p-4 space-y-3">
                    <span className="text-xs font-bold text-zinc-900 block">
                      Customer Details
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label
                          htmlFor="cust-name"
                          className="block text-[11px] font-medium text-stone-600"
                        >
                          Full Name *
                        </label>
                        <input
                          id="cust-name"
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Ananya Sharma"
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="cust-phone"
                          className="block text-[11px] font-medium text-slate-600"
                        >
                          Phone Number *
                        </label>
                        <input
                          id="cust-phone"
                          type="tel"
                          required
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="+91 98450 12345"
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
                      </div>
                    </div>

                    {orderType === 'delivery' && (
                      <div className="space-y-3 pt-1">
                        <div className="space-y-1">
                          <label
                            htmlFor="cust-address"
                            className="block text-[11px] font-medium text-slate-600"
                          >
                            Delivery Address *
                          </label>
                          <input
                            id="cust-address"
                            data-testid="checkout-delivery-address"
                            type="text"
                            required
                            value={deliveryAddress}
                            onChange={(e) => setDeliveryAddress(e.target.value)}
                            placeholder="Flat / House No., Building, Street"
                            className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <label
                              htmlFor="cust-landmark"
                              className="block text-[11px] font-medium text-slate-600"
                            >
                              Landmark (optional)
                            </label>
                            <input
                              id="cust-landmark"
                              data-testid="checkout-delivery-landmark"
                              type="text"
                              maxLength={120}
                              value={deliveryLandmark}
                              onChange={(e) => setDeliveryLandmark(e.target.value)}
                              placeholder="Near Metro / Temple"
                              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                            />
                          </div>

                          <div className="space-y-1">
                            <label
                              htmlFor="cust-pincode"
                              className="text-[11px] font-medium text-slate-600 inline-flex items-center gap-1"
                            >
                              <MapPin className="w-3 h-3 text-slate-400" />
                              6-Digit PIN Code {allowedPincodes.length > 0 ? '*' : '(optional)'}
                            </label>
                            <input
                              id="cust-pincode"
                              data-testid="checkout-delivery-pincode"
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              required={allowedPincodes.length > 0}
                              value={deliveryPincode}
                              onChange={(e) =>
                                setDeliveryPincode(sanitizeDeliveryPincode(e.target.value))
                              }
                              placeholder="e.g. 560038"
                              className={`w-full h-9 px-3 rounded-lg border text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 ${
                                deliveryPincode.length > 0 && !pincodeCheck.serviceable
                                  ? 'border-rose-300 bg-rose-50/40 focus:ring-rose-500/20'
                                  : deliveryPincode.length === 6 && pincodeCheck.serviceable
                                    ? 'border-emerald-300 bg-emerald-50/30 focus:ring-emerald-500/20'
                                    : 'border-slate-200 focus:ring-slate-900/10'
                              }`}
                            />
                            {deliveryPincode.length > 0 && (
                              <p
                                data-testid="pincode-serviceability-feedback"
                                className={`text-[10px] font-semibold ${
                                  pincodeCheck.serviceable
                                    ? 'text-emerald-700'
                                    : 'text-rose-600'
                                }`}
                              >
                                {pincodeCheck.serviceable
                                  ? 'Delivery available for this PIN code'
                                  : pincodeCheck.reason === 'out_of_zone'
                                    ? `Sorry, not deliverable to ${deliveryPincode} yet`
                                    : 'Enter a valid 6-digit Indian PIN code'}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="cust-delivery-instructions"
                            className="block text-[11px] font-medium text-slate-600"
                          >
                            Delivery Instructions (optional)
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {DELIVERY_INSTRUCTION_CHIPS.map((chip) => {
                              const active = deliveryInstructions === chip;
                              return (
                                <button
                                  key={chip}
                                  type="button"
                                  data-testid={`instruction-chip-${chip.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                                  onClick={() =>
                                    setDeliveryInstructions(active ? '' : chip)
                                  }
                                  className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors ${
                                    active
                                      ? 'border-zinc-900 bg-zinc-900 text-white'
                                      : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                                  }`}
                                >
                                  {chip}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            id="cust-delivery-instructions"
                            data-testid="checkout-delivery-instructions"
                            type="text"
                            maxLength={200}
                            value={deliveryInstructions}
                            onChange={(e) => setDeliveryInstructions(e.target.value)}
                            placeholder="Add note for delivery executive"
                            className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                          />
                        </div>
                      </div>
                    )}

                    {orderType === 'dine_in' && (
                      <div className="space-y-2.5 pt-1">
                        {verifyingTableQr ? (
                          <div className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-600">
                            Verifying table QR code…
                          </div>
                        ) : verifiedTable ? (
                          <>
                            <div
                              data-testid="checkout-verified-table-badge"
                              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-center justify-between gap-2"
                            >
                              <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800">
                                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                                Table {verifiedTable.tableNumber} • QR Verified
                              </span>
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                                <Lock className="w-3 h-3" />
                                Locked
                              </span>
                            </div>

                            {requirePinForTable && (
                              <div className="space-y-1">
                                <label
                                  htmlFor="cust-dine-in-pin"
                                  className="text-[11px] font-semibold text-zinc-700 inline-flex items-center gap-1.5"
                                >
                                  <KeyRound className="w-3.5 h-3.5 text-stone-500" />
                                  4-Digit Table PIN *
                                </label>
                                <input
                                  id="cust-dine-in-pin"
                                  data-testid="checkout-dine-in-pin-input"
                                  type="text"
                                  inputMode="numeric"
                                  autoComplete="one-time-code"
                                  maxLength={4}
                                  required
                                  value={dineInPin}
                                  onChange={(e) =>
                                    setDineInPin(sanitizeDineInPin(e.target.value))
                                  }
                                  placeholder="Enter PIN from server"
                                  className="w-full h-10 px-3 rounded-lg border border-stone-200 bg-white text-sm font-mono font-bold tracking-[0.28em] text-zinc-900 placeholder:text-xs placeholder:font-normal placeholder:tracking-normal placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-500"
                                />
                                <p className="text-[11px] text-stone-500">
                                  Ask your server or check the table stand for today&apos;s 4-digit PIN.
                                </p>
                              </div>
                            )}
                          </>
                        ) : (
                          <div
                            data-testid="checkout-invalid-table-qr"
                            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-800"
                          >
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                            <span>
                              {invalidTableQr
                                ? 'Invalid or expired table QR. Please scan the QR code on your table.'
                                : 'Invalid or expired table QR. Please scan the QR code on your table to place a Dine-In order.'}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    </div>

                    {/* Returning Customer: Quick Reorder + Loyalty Wallet */}
                    {customerProfile && (
                      <div className="space-y-2.5 pt-1">
                        {onReorderItems && customerProfile.lastOrderItems.length > 0 && (
                          <div
                            data-testid="quick-reorder-card"
                            className="rounded-2xl border border-stone-200/80 bg-white p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                                <RotateCcw className="w-3.5 h-3.5 text-stone-500" />
                                Welcome back, {customerProfile.name.split(' ')[0]}!
                              </div>
                              <p className="text-[11px] text-stone-500 truncate mt-0.5">
                                Last: {customerProfile.lastOrderItems.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(orderingBlockedReason)}
                              onClick={() => onReorderItems(customerProfile.lastOrderItems)}
                              data-testid="quick-reorder-button"
                              className="h-8 px-3 rounded-xl bg-zinc-900 text-white text-[11px] font-semibold hover:bg-zinc-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                            >
                              Reorder
                            </button>
                          </div>
                        )}

                        {availableLoyalty > 0 && (
                          <label
                            data-testid="loyalty-redeem-card"
                            className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                              redeemLoyalty
                                ? 'border-emerald-300 bg-emerald-50/70'
                                : 'border-stone-200/80 bg-white'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center shrink-0">
                                <Gift className="w-4 h-4 text-emerald-700" />
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-zinc-900 tabular-nums">
                                  Loyalty Balance: {formatINR(availableLoyalty)}
                                </div>
                                <div className="text-[11px] text-stone-500">
                                  {redeemLoyalty
                                    ? `Redeeming ${formatINR(bill.loyaltyRedeemed ?? 0)} on this order`
                                    : 'Tap to redeem on this order'}
                                </div>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={redeemLoyalty}
                              onChange={(e) => setRedeemLoyalty(e.target.checked)}
                              data-testid="loyalty-redeem-toggle"
                              className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600 shrink-0"
                            />
                          </label>
                        )}
                      </div>
                    )}

                  {/* Apply Coupon & Active Offers */}
                  {coupons.length > 0 && (
                    <div className="space-y-2.5 pt-1" data-testid="checkout-coupons-section">
                      <span className="text-xs font-bold text-zinc-900 inline-flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-stone-400" />
                        Offers &amp; Coupons
                      </span>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          placeholder="Enter promo code"
                          aria-label="Coupon code"
                          data-testid="checkout-coupon-input"
                          className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-stone-200/80 bg-white text-xs font-mono uppercase text-zinc-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                        />
                        {couponValidation.valid && matchedCoupon ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedCouponCode('');
                              setCouponInput('');
                              setCouponError('');
                            }}
                            data-testid="remove-coupon-button"
                            className="h-9 px-3.5 rounded-xl border border-stone-200/80 bg-white text-xs font-semibold text-rose-600 hover:bg-rose-50 whitespace-nowrap"
                          >
                            Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleApplyCouponCode(couponInput)}
                            data-testid="apply-coupon-button"
                            className="h-9 px-3.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 whitespace-nowrap"
                          >
                            Apply
                          </button>
                        )}
                      </div>

                      {couponError && (
                        <p className="text-[11px] font-medium text-rose-600">
                          {couponError}
                        </p>
                      )}

                      {couponValidation.valid && matchedCoupon && (
                        <p
                          data-testid="coupon-applied-notice"
                          className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 rounded-xl px-3 py-2 tabular-nums"
                        >
                          {matchedCoupon.code} applied! You saved {formatINR(couponValidation.discount)}
                        </p>
                      )}

                      {activeCoupons.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {activeCoupons.map((coupon) => {
                            const isApplied =
                              couponValidation.valid && matchedCoupon?.id === coupon.id;
                            return (
                              <button
                                key={coupon.id}
                                type="button"
                                onClick={() => handleApplyCouponCode(coupon.code)}
                                data-testid={`quick-coupon-${coupon.code}`}
                                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors tabular-nums ${
                                  isApplied
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : 'border-stone-200/80 bg-white text-stone-700 hover:bg-stone-50'
                                }`}
                              >
                                <span className="font-mono font-bold">{coupon.code}</span>
                                <span className="text-stone-400">·</span>
                                <span>{formatCouponLabel(coupon)}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Bill Breakdown */}
                  <div className="bg-white border border-stone-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.03)] rounded-2xl p-4 sm:p-5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between pb-1">
                      <span className="font-bold text-zinc-900">Bill Summary</span>
                      <span className="text-[11px] text-stone-400">Inclusive of taxes</span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>Item Subtotal</span>
                      <span
                        data-testid="bill-subtotal"
                        className="font-medium tabular-nums text-zinc-900"
                      >
                        {formatINR(bill.subtotal)}
                      </span>
                    </div>
                    {bill.discountAmount && bill.discountAmount > 0 ? (
                      <div className="flex justify-between text-emerald-700 font-medium">
                        <span>
                          Coupon Discount{matchedCoupon ? ` (${matchedCoupon.code})` : ''}
                        </span>
                        <span
                          data-testid="bill-discount"
                          className="tabular-nums"
                        >
                          -{formatINR(bill.discountAmount)}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex justify-between text-stone-600">
                      <span>
                        Packaging Fee
                        {orderType === 'dine_in' ? (
                          <span className="ml-1.5 text-emerald-700 font-medium">
                            (Waived for Dine-In)
                          </span>
                        ) : null}
                      </span>
                      <span
                        data-testid="bill-packaging"
                        className={`tabular-nums ${
                          bill.packagingFee === 0 && orderType === 'dine_in'
                            ? 'text-emerald-700 font-semibold'
                            : 'font-medium text-zinc-900'
                        }`}
                      >
                        {formatINR(bill.packagingFee)}
                      </span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>
                        Delivery Fee
                        {orderType !== 'delivery' ? (
                          <span className="ml-1.5 text-emerald-700 font-medium">
                            (Waived for {formatOrderType(orderType)})
                          </span>
                        ) : freeDeliveryUnlocked ? (
                          <span className="ml-1.5 text-emerald-700 font-medium">
                            (Free above {formatINR(freeDeliveryThreshold)})
                          </span>
                        ) : null}
                      </span>
                      <span
                        data-testid="bill-delivery"
                        className={`tabular-nums ${
                          bill.deliveryFee === 0 ? 'text-emerald-700 font-semibold' : 'font-medium text-zinc-900'
                        }`}
                      >
                        {formatINR(bill.deliveryFee)}
                      </span>
                    </div>
                    {bill.serviceChargeAmount && bill.serviceChargeAmount > 0 ? (
                      <div className="flex justify-between text-stone-600">
                        <span>Service Charge ({bill.serviceChargePercent}%)</span>
                        <span
                          data-testid="bill-service-charge"
                          className="font-medium tabular-nums text-zinc-900"
                        >
                          {formatINR(bill.serviceChargeAmount)}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex justify-between text-stone-600">
                      <span>GST ({bill.gstPercent}%)</span>
                      <span
                        data-testid="bill-gst"
                        className="font-medium tabular-nums text-zinc-900"
                      >
                        {formatINR(bill.gstAmount)}
                      </span>
                    </div>
                    {bill.loyaltyRedeemed && bill.loyaltyRedeemed > 0 ? (
                      <div className="flex justify-between text-emerald-700 font-medium">
                        <span>Loyalty Wallet Redeemed</span>
                        <span
                          data-testid="bill-loyalty-redeemed"
                          className="tabular-nums"
                        >
                          -{formatINR(bill.loyaltyRedeemed)}
                        </span>
                      </div>
                    ) : null}
                    <div className="pt-3 mt-1 border-t border-dashed border-stone-200 flex justify-between items-baseline text-sm font-bold text-zinc-900">
                      <span>Grand Total</span>
                      <span
                        data-testid="bill-grand-total"
                        className="text-base tabular-nums"
                      >
                        {formatINR(bill.grandTotal)}
                      </span>
                    </div>
                    {bill.loyaltyEarned && bill.loyaltyEarned > 0 ? (
                      <div className="pt-1 text-[11px] font-medium text-emerald-700 flex items-center gap-1.5">
                        <Gift className="w-3.5 h-3.5 shrink-0" />
                        <span className="tabular-nums">
                          You&apos;ll earn {formatINR(bill.loyaltyEarned)} loyalty credit on this order
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {/* Zero-Fee UPI QR / Pay at Counter Payment Method */}
                  <div className="space-y-3 pt-1">
                    <span className="text-xs font-bold text-zinc-900 block">
                      Payment Method
                    </span>
                    <div className="space-y-2">
                      {canUpi && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('upi_qr')}
                          aria-pressed={effectivePaymentMethod === 'upi_qr'}
                          className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all duration-200 ${
                            effectivePaymentMethod === 'upi_qr'
                              ? 'border-zinc-900 bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)]'
                              : 'border-stone-200/80 bg-white/80 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center shrink-0">
                              <QrCode className="w-4 h-4 text-emerald-700" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-zinc-900">
                                Pay via UPI QR (0% Fee)
                              </div>
                              <div className="text-[11px] text-stone-500">
                                GPay, PhonePe, Paytm, BHIM · Instant transfer
                              </div>
                            </div>
                          </div>
                          <span
                            className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                              effectivePaymentMethod === 'upi_qr'
                                ? 'border-zinc-900'
                                : 'border-stone-300'
                            }`}
                          >
                            {effectivePaymentMethod === 'upi_qr' && (
                              <span className="w-2 h-2 rounded-full bg-zinc-900" />
                            )}
                          </span>
                        </button>
                      )}

                      {canCard && (
                        <button
                          type="button"
                          data-testid="checkout-pay-card"
                          onClick={() => setPaymentMethod('card')}
                          aria-pressed={effectivePaymentMethod === 'card'}
                          className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all duration-200 ${
                            effectivePaymentMethod === 'card'
                              ? 'border-zinc-900 bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)]'
                              : 'border-stone-200/80 bg-white/80 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200/70 flex items-center justify-center shrink-0">
                              <CreditCard className="w-4 h-4 text-indigo-700" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-zinc-900">
                                Card / Netbanking
                              </div>
                              <div className="text-[11px] text-stone-500">
                                Visa, Mastercard, RuPay · Instant checkout
                              </div>
                            </div>
                          </div>
                          <span
                            className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                              effectivePaymentMethod === 'card'
                                ? 'border-zinc-900'
                                : 'border-stone-300'
                            }`}
                          >
                            {effectivePaymentMethod === 'card' && (
                              <span className="w-2 h-2 rounded-full bg-zinc-900" />
                            )}
                          </span>
                        </button>
                      )}

                      {canCounter && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('counter_cash')}
                          aria-pressed={effectivePaymentMethod === 'counter_cash'}
                          className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all duration-200 ${
                            effectivePaymentMethod === 'counter_cash'
                              ? 'border-zinc-900 bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)]'
                              : 'border-stone-200/80 bg-white/80 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-9 h-9 rounded-xl bg-stone-100 border border-stone-200/70 flex items-center justify-center shrink-0">
                              <Banknote className="w-4 h-4 text-zinc-700" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-zinc-900">
                                Pay at Counter / Cash
                              </div>
                              <div className="text-[11px] text-stone-500">
                                Settle directly at pickup, table, or delivery
                              </div>
                            </div>
                          </div>
                          <span
                            className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                              effectivePaymentMethod === 'counter_cash'
                                ? 'border-zinc-900'
                                : 'border-stone-300'
                            }`}
                          >
                            {effectivePaymentMethod === 'counter_cash' && (
                              <span className="w-2 h-2 rounded-full bg-zinc-900" />
                            )}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Premium Payment Receipt UPI QR Card */}
                    {effectivePaymentMethod === 'upi_qr' && canUpi && (
                      <div
                        data-testid="upi-qr-panel"
                        className="rounded-2xl border border-stone-200/80 bg-white shadow-[0_4px_20px_rgba(0,0,0,0.05)] overflow-hidden"
                      >
                        <div className="px-4 py-3 bg-stone-50/80 border-b border-dashed border-stone-200 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                              Amount Due
                            </div>
                            <div className="text-base font-bold text-zinc-900 tabular-nums">
                              {formatINR(bill.grandTotal)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                              Reference
                            </div>
                            <div className="text-xs font-mono font-semibold text-stone-700">
                              Order-{draftOrderId}
                            </div>
                          </div>
                        </div>

                        <div className="p-5 space-y-4">
                          {/* Centered QR with subtle corner bracket accents */}
                          <div className="flex flex-col items-center">
                            {hasDynamicUpi && (!showStaticQr || !hasStaticQr) ? (
                              <div
                                data-testid="dynamic-upi-qr"
                                className="relative p-4 bg-white rounded-2xl border border-stone-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
                              >
                                <span
                                  aria-hidden="true"
                                  className="absolute top-1.5 left-1.5 w-4 h-4 border-t-2 border-l-2 rounded-tl-md"
                                  style={{ borderColor: restaurant.primaryColor }}
                                />
                                <span
                                  aria-hidden="true"
                                  className="absolute top-1.5 right-1.5 w-4 h-4 border-t-2 border-r-2 rounded-tr-md"
                                  style={{ borderColor: restaurant.primaryColor }}
                                />
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-1.5 left-1.5 w-4 h-4 border-b-2 border-l-2 rounded-bl-md"
                                  style={{ borderColor: restaurant.primaryColor }}
                                />
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-1.5 right-1.5 w-4 h-4 border-b-2 border-r-2 rounded-br-md"
                                  style={{ borderColor: restaurant.primaryColor }}
                                />
                                <QRCodeSVG
                                  value={upiUri}
                                  size={168}
                                  level="M"
                                  includeMargin={false}
                                />
                              </div>
                            ) : hasStaticQr ? (
                              <img
                                src={restaurant.upiQrImageUrl}
                                alt={`${restaurant.name} UPI QR Code`}
                                referrerPolicy="no-referrer"
                                className="w-44 h-44 object-contain rounded-2xl border border-stone-200/80 p-2 bg-white shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
                              />
                            ) : null}

                            <p className="text-[11px] text-stone-500 mt-3 text-center">
                              Scan with any UPI app to pay{' '}
                              <span className="font-semibold text-zinc-900">
                                {restaurant.name}
                              </span>{' '}
                              directly
                            </p>

                            {hasDynamicUpi && hasStaticQr && (
                              <button
                                type="button"
                                onClick={() => setShowStaticQr((v) => !v)}
                                className="mt-1.5 text-[11px] font-medium text-stone-600 underline hover:text-zinc-900"
                              >
                                {showStaticQr
                                  ? 'Switch to dynamic amount QR'
                                  : 'View store static QR image'}
                              </button>
                            )}
                          </div>

                          {/* Copyable UPI ID Pill */}
                          {hasDynamicUpi && (
                            <div className="flex items-center justify-between gap-2 pl-3.5 pr-1.5 py-1.5 rounded-full bg-stone-50 border border-stone-200/80">
                              <div className="min-w-0 flex items-center gap-2">
                                <span className="text-[10px] font-semibold uppercase tracking-wide text-stone-400 shrink-0">
                                  UPI
                                </span>
                                <span
                                  data-testid="checkout-upi-id"
                                  className="text-xs font-mono font-semibold text-zinc-900 truncate"
                                >
                                  {restaurant.upiId}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={handleCopyUpi}
                                aria-label="Copy UPI ID"
                                className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-all ${
                                  copiedUpi
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-white text-zinc-700 border border-stone-200/80 hover:bg-stone-100'
                                }`}
                              >
                                {copiedUpi ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    Copied!
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          )}

                          {/* Deep Link Button for Mobile UPI Apps */}
                          {upiUri && (
                            <a
                              href={upiUri}
                              data-testid="pay-via-upi-link"
                              className="w-full h-10 rounded-xl bg-zinc-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-zinc-800 transition-colors shadow-xs"
                            >
                              Pay via UPI App
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}

                          {/* Optional UPI Reference Input */}
                          <div className="space-y-1.5 pt-1">
                            <label
                              htmlFor="cust-upi-ref"
                              className="block text-[11px] font-semibold text-zinc-700"
                            >
                              UPI Reference / Last 4 digits (optional)
                            </label>
                            <input
                              id="cust-upi-ref"
                              type="text"
                              maxLength={24}
                              value={upiRef}
                              onChange={(e) => setUpiRef(e.target.value)}
                              placeholder="e.g. 4829 or UTR number"
                              className="w-full h-9 px-3 rounded-xl border border-stone-200/80 bg-stone-50/60 text-xs font-mono text-zinc-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                            />
                            <p className="text-[11px] text-stone-500 leading-relaxed">
                              Helps {restaurant.name} verify your payment faster on their phone or
                              soundbox.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                    {effectivePaymentMethod === 'card' && canCard && (
                      <div
                        data-testid="card-gateway-panel"
                        className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-4 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-indigo-950 inline-flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-indigo-600" />
                            {restaurant.paymentGatewayProvider === 'razorpay'
                              ? 'Razorpay Checkout Ready'
                              : restaurant.paymentGatewayProvider === 'cashfree'
                                ? 'Cashfree Checkout Ready'
                                : 'Simulated Card Gateway (Demo)'}
                          </span>
                          <span className="font-mono font-bold text-indigo-900 tabular-nums">
                            {formatINR(bill.grandTotal)}
                          </span>
                        </div>
                        <p className="text-[11px] text-indigo-900/80 leading-relaxed">
                          Your order is placed securely and held for card payment verification. After ordering, you can also split the bill on your digital e-Bill page.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sticky Checkout CTA */}
                <div className="shrink-0 p-4 border-t border-stone-200/80 bg-zinc-50/90 backdrop-blur-md">
                  <button
                    type="submit"
                    disabled={
                      Boolean(effectiveBlockedReason) ||
                      belowMinOrder ||
                      submittingOrder ||
                      verifyingTableQr ||
                      dineInBlockedByQr ||
                      dineInBlockedByPin
                    }
                    className="w-full h-12 rounded-2xl text-sm font-bold inline-flex items-center justify-between px-5 shadow-[0_6px_20px_rgba(0,0,0,0.12)] transition-all hover:opacity-95 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
                    style={{ backgroundColor: restaurant.primaryColor, color: accentFg }}
                  >
                    <span className="tabular-nums">{formatINR(bill.grandTotal)}</span>
                    <span className="inline-flex items-center gap-1.5">
                      {submittingOrder
                        ? 'Placing Order...'
                        : effectivePaymentMethod === 'upi_qr'
                          ? 'I Have Paid — Place Order'
                          : effectivePaymentMethod === 'card'
                            ? 'Confirm Card Order'
                            : 'Place Order — Pay at Counter'}
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </button>
                </div>
              </form>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
