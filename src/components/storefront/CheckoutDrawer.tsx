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
} from 'lucide-react';
import { sanitizeDineInPin, isValidDineInPin } from '@/src/lib/security';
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
    orderType: OrderType;
    tableNumber?: string;
    tableToken?: string;
    dineInPin?: string;
    paymentMethod: PaymentMethod;
    upiRef?: string;
    couponCode?: string;
    loyaltyRedeemed?: number;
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
  const canUpi = Boolean(
    restaurant.paymentModes?.upi_qr &&
      (isValidUpiId(restaurant.upiId || '') || isSafeImageUrl(restaurant.upiQrImageUrl || ''))
  );
  const canCounter = restaurant.paymentModes?.pay_at_counter !== false;
  const defaultMethod: PaymentMethod = canUpi ? 'upi_qr' : 'counter_cash';

  const [orderType, setOrderType] = useState<OrderType>(
    verifiedTable ? 'dine_in' : 'delivery'
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(defaultMethod);
  const [draftOrderId, setDraftOrderId] = useState<string>(() => generateDraftOrderId());
  const [upiRef, setUpiRef] = useState('');
  const [showStaticQr, setShowStaticQr] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [dineInPin, setDineInPin] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>('');
  const [couponError, setCouponError] = useState('');
  const [redeemLoyalty, setRedeemLoyalty] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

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
      ? 'counter_cash'
      : paymentMethod === 'counter_cash' && !canCounter && canUpi
        ? 'upi_qr'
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
        packagingFee: restaurant.packagingFee,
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
      restaurant.packagingFee,
      restaurant.gstPercent,
      orderType,
      redeemLoyalty,
      availableLoyalty,
      loyaltyPct,
    ]
  );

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
    if (orderingBlockedReason) {
      setFormError(orderingBlockedReason);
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

    setFormError('');
    setSubmittingOrder(true);
    try {
      const created = await onPlaceOrder({
        orderId: draftOrderId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddress: orderType === 'delivery' ? deliveryAddress.trim() : undefined,
        orderType,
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
      setDineInPin('');
      setRedeemLoyalty(false);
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
                  {orderingBlockedReason && (
                    <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                      {orderingBlockedReason}
                    </div>
                  )}

                  {formError && (
                    <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                      {formError}
                    </div>
                  )}

                  {/* Order Type Segmented Control */}
                  <div className="bg-white border border-stone-200/80 shadow-[0_2px_10px_rgba(0,0,0,0.03)] rounded-2xl p-3.5 space-y-2">
                    <span className="text-xs font-bold text-zinc-900">Order Type</span>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-stone-100/90">
                      {ORDER_TYPES.map((type) => {
                        const Icon = type.icon;
                        const active = orderType === type.id;
                        return (
                          <button
                            key={type.id}
                            type="button"
                            onClick={() => setOrderType(type.id)}
                            className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                              active
                                ? 'bg-white text-zinc-900 shadow-sm'
                                : 'text-stone-600 hover:text-zinc-900'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {type.label}
                          </button>
                        );
                      })}
                    </div>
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
                                  disabled={Boolean(orderingBlockedReason)}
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
                      <div className="space-y-1">
                        <label
                          htmlFor="cust-address"
                          className="block text-[11px] font-medium text-slate-600"
                        >
                          Delivery Address *
                        </label>
                        <input
                          id="cust-address"
                          type="text"
                          required
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Flat / House No., Street, Landmark"
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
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
                      <span>Packaging Fee</span>
                      <span
                        data-testid="bill-packaging"
                        className="font-medium tabular-nums text-zinc-900"
                      >
                        {formatINR(bill.packagingFee)}
                      </span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>
                        Delivery Fee
                        {orderType !== 'delivery' && (
                          <span className="ml-1.5 text-emerald-700 font-medium">
                            (Waived for {formatOrderType(orderType)})
                          </span>
                        )}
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
                  </div>
                </div>

                {/* Sticky Checkout CTA */}
                <div className="shrink-0 p-4 border-t border-stone-200/80 bg-zinc-50/90 backdrop-blur-md">
                  <button
                    type="submit"
                    disabled={
                      Boolean(orderingBlockedReason) ||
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
