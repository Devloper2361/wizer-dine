'use client';

import React, { useState } from 'react';
import {
  Check,
  Power,
  QrCode,
  Banknote,
  Gift,
  Star,
  Clock,
  Printer,
  Truck,
  ShieldOff,
  ShoppingBag,
  CreditCard,
  SplitSquareHorizontal,
  Wallet,
} from 'lucide-react';
import {
  ALLOWED_PREORDER_INTERVALS,
  normalizePickupConfig,
  sanitizePickupInstructions,
  type PreorderSlotIntervalMins,
} from '@/src/lib/pickupSlots';
import { QRCodeSVG } from 'qrcode.react';
import {
  buildUpiPaymentUri,
  DEFAULT_RECEIPT_FOOTER_NOTE,
  formatINR,
  getContrastTextColor,
  isValidFssaiNumber,
  isValidGstin,
  isValidHexColor,
  isValidUpiId,
  normalizeGstin,
  normalizeReceiptPaperSize,
} from '@/src/lib/billing';
import { getStoreAvailability, isSafeExternalUrl } from '@/src/lib/growth';
import { parseServiceablePincodesInput } from '@/src/lib/security';
import {
  ALLOWED_GATEWAY_PROVIDERS,
  GATEWAY_PROVIDER_LABELS,
  normalizeGatewayProvider,
  normalizeMaxBillSplits,
} from '@/src/lib/paymentSplits';
import {
  computeLoyaltyKpis,
  normalizeLoyaltySettings,
} from '@/src/lib/loyaltyWallet';
import { dataService } from '@/src/services/dataService';
import { ImageUploadField, RestaurantMonogram } from '@/src/components/shared/FoodIndicators';
import type {
  CustomerReferral,
  LoyaltyTransaction,
  PaymentGatewayProvider,
  PaymentModes,
  ReceiptPaperSize,
  Restaurant,
} from '@/src/types';

const COLOR_PRESETS = [
  '#C2410C',
  '#1E3A2F',
  '#991B1B',
  '#1D4ED8',
  '#B45309',
  '#1E293B',
  '#6D28D9',
  '#0F766E',
];

interface StoreSettingsProps {
  restaurant: Restaurant;
  cloudMode?: boolean;
  deliveryEnabled?: boolean;
  takeawayEnabled?: boolean;
  paymentsSplitEnabled?: boolean;
  loyaltyWalletEnabled?: boolean;
  loyaltyBlockedByCrm?: boolean;
  loyaltyTransactions?: LoyaltyTransaction[];
  customerReferrals?: CustomerReferral[];
  onUploadAsset?: (
    file: File,
    restaurantId: string,
    folder: 'logos' | 'banners' | 'dishes' | 'upi-qr'
  ) => Promise<string | null>;
  onUpdateRestaurant: (patch: Partial<Omit<Restaurant, 'id' | 'createdAt'>>) => void;
}

export function StoreSettings({
  restaurant,
  cloudMode = false,
  deliveryEnabled = true,
  takeawayEnabled = true,
  paymentsSplitEnabled = true,
  loyaltyWalletEnabled = true,
  loyaltyBlockedByCrm = false,
  loyaltyTransactions = [],
  customerReferrals = [],
  onUploadAsset,
  onUpdateRestaurant,
}: StoreSettingsProps) {
  const initialPickup = normalizePickupConfig(restaurant);
  const [name, setName] = useState(restaurant.name);
  const [tagline, setTagline] = useState(restaurant.tagline);
  const [phone, setPhone] = useState(restaurant.phone);
  const [address, setAddress] = useState(restaurant.address);
  const [deliveryFee, setDeliveryFee] = useState(String(restaurant.deliveryFee));
  const [freeDeliveryAbove, setFreeDeliveryAbove] = useState(
    String(restaurant.freeDeliveryAbove ?? 0)
  );
  const [estimatedDeliveryMins, setEstimatedDeliveryMins] = useState(
    String(restaurant.estimatedDeliveryMins ?? 35)
  );
  const [serviceablePincodesInput, setServiceablePincodesInput] = useState(
    (restaurant.serviceablePincodes ?? []).join(', ')
  );
  const [estimatedPickupMins, setEstimatedPickupMins] = useState(
    String(initialPickup.estimatedPickupMins)
  );
  const [allowScheduledPreorders, setAllowScheduledPreorders] = useState<boolean>(
    initialPickup.allowScheduledPreorders
  );
  const [preorderSlotIntervalMins, setPreorderSlotIntervalMins] =
    useState<PreorderSlotIntervalMins>(initialPickup.preorderSlotIntervalMins);
  const [preorderMaxDaysAhead, setPreorderMaxDaysAhead] = useState(
    String(initialPickup.preorderMaxDaysAhead)
  );
  const [pickupInstructions, setPickupInstructions] = useState(
    initialPickup.pickupInstructions
  );
  const [packagingFee, setPackagingFee] = useState(String(restaurant.packagingFee));
  const [gstPercent, setGstPercent] = useState(String(restaurant.gstPercent));
  const [minOrderAmount, setMinOrderAmount] = useState(String(restaurant.minOrderAmount));
  const [primaryColor, setPrimaryColor] = useState(restaurant.primaryColor);
  const [isOpen, setIsOpen] = useState(restaurant.isOpen);
  const [logoUrl, setLogoUrl] = useState(restaurant.logoUrl);
  const [bannerUrl, setBannerUrl] = useState(restaurant.bannerUrl);
  const [upiId, setUpiId] = useState(restaurant.upiId || '');
  const [upiQrImageUrl, setUpiQrImageUrl] = useState(restaurant.upiQrImageUrl || '');
  const [paymentModes, setPaymentModes] = useState<PaymentModes>(
    restaurant.paymentModes || { upi_qr: true, pay_at_counter: true, card: true, cod: true }
  );
  const [allowBillSplit, setAllowBillSplit] = useState<boolean>(
    restaurant.allowBillSplit !== false
  );
  const [maxBillSplits, setMaxBillSplits] = useState<string>(
    String(normalizeMaxBillSplits(restaurant.maxBillSplits, 8))
  );
  const [paymentGatewayProvider, setPaymentGatewayProvider] =
    useState<PaymentGatewayProvider>(
      normalizeGatewayProvider(restaurant.paymentGatewayProvider, 'demo_card')
    );
  const initialLoyalty = normalizeLoyaltySettings(restaurant);
  const [loyaltyEnabled, setLoyaltyEnabled] = useState<boolean>(
    initialLoyalty.loyaltyEnabled
  );
  const [loyaltyPercent, setLoyaltyPercent] = useState<string>(
    String(initialLoyalty.loyaltyPercent)
  );
  const [loyaltyMaxRedemptionPercent, setLoyaltyMaxRedemptionPercent] = useState<string>(
    String(initialLoyalty.loyaltyMaxRedemptionPercent)
  );
  const [referralEnabled, setReferralEnabled] = useState<boolean>(
    initialLoyalty.referralEnabled
  );
  const [referralReferrerCredit, setReferralReferrerCredit] = useState<string>(
    String(initialLoyalty.referralReferrerCredit)
  );
  const [referralRefereeCredit, setReferralRefereeCredit] = useState<string>(
    String(initialLoyalty.referralRefereeCredit)
  );
  const [referralMinOrder, setReferralMinOrder] = useState<string>(
    String(initialLoyalty.referralMinOrder)
  );
  const loyaltyKpis = React.useMemo(
    () => computeLoyaltyKpis(loyaltyTransactions, customerReferrals, restaurant.id),
    [loyaltyTransactions, customerReferrals, restaurant.id]
  );
  const [googleReviewUrl, setGoogleReviewUrl] = useState<string>(
    restaurant.googleReviewUrl || ''
  );
  const [openingTime, setOpeningTime] = useState<string>(
    restaurant.openingTime || '11:00'
  );
  const [closingTime, setClosingTime] = useState<string>(
    restaurant.closingTime || '23:00'
  );
  const [overrideHours, setOverrideHours] = useState<boolean>(
    Boolean(restaurant.overrideHours)
  );
  const [gstin, setGstin] = useState<string>(restaurant.gstin || '');
  const [fssaiNumber, setFssaiNumber] = useState<string>(
    restaurant.fssaiNumber || ''
  );
  const [receiptPaperSize, setReceiptPaperSize] = useState<ReceiptPaperSize>(
    normalizeReceiptPaperSize(restaurant.receiptPaperSize)
  );
  const [receiptFooterNote, setReceiptFooterNote] = useState<string>(
    restaurant.receiptFooterNote ?? DEFAULT_RECEIPT_FOOTER_NOTE
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState('');

  const togglePaymentMode = (key: keyof PaymentModes) => {
    setPaymentModes((prev) => {
      const next = { ...prev, [key]: prev[key] === false ? true : !prev[key] };
      const hasAny =
        next.upi_qr || next.pay_at_counter || (paymentsSplitEnabled && Boolean(next.card));
      if (!hasAny) {
        setError('Keep at least one payment mode enabled for customers.');
        return prev;
      }
      setError('');
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const dFee = Number(deliveryFee);
    const freeAbove = Number(freeDeliveryAbove);
    const estMins = Number(estimatedDeliveryMins);
    const pFee = Number(packagingFee);
    const gst = Number(gstPercent);
    const minOrd = Number(minOrderAmount);

    if (!name.trim()) {
      setError('Store name cannot be empty.');
      return;
    }
    if (!isValidHexColor(primaryColor)) {
      setError('Enter a valid 6-digit hex color (e.g. #C2410C).');
      return;
    }
    if (
      !Number.isFinite(pFee) ||
      pFee < 0 ||
      !Number.isFinite(gst) ||
      gst < 0 ||
      gst > 28
    ) {
      setError('Packaging fee must be 0 or higher; GST must be between 0% and 28%.');
      return;
    }

    let parsedPincodes = restaurant.serviceablePincodes ?? [];
    if (deliveryEnabled) {
      if (
        !Number.isFinite(dFee) ||
        dFee < 0 ||
        !Number.isFinite(minOrd) ||
        minOrd < 0 ||
        !Number.isFinite(freeAbove) ||
        freeAbove < 0
      ) {
        setError('Delivery fee, free-delivery threshold, and min order must be 0 or higher.');
        return;
      }
      if (!Number.isFinite(estMins) || estMins < 5 || estMins > 180) {
        setError('Estimated delivery time must be between 5 and 180 minutes.');
        return;
      }
      const pinResult = parseServiceablePincodesInput(serviceablePincodesInput);
      if (pinResult.invalid.length > 0) {
        setError(
          `Invalid PIN code${pinResult.invalid.length > 1 ? 's' : ''}: ${pinResult.invalid.join(', ')}. Use 6-digit Indian PIN codes separated by commas.`
        );
        return;
      }
      parsedPincodes = pinResult.pincodes;
    }

    const trimmedUpi = upiId.trim();
    if (trimmedUpi && !isValidUpiId(trimmedUpi)) {
      setError('Enter a valid UPI ID (e.g. spiceroute@okaxis).');
      return;
    }
    if (paymentModes.upi_qr && !trimmedUpi && !upiQrImageUrl.trim()) {
      setError('Add a UPI ID or upload a static QR image to enable UPI QR payments.');
      return;
    }

    const trimmedReviewUrl = googleReviewUrl.trim();
    if (trimmedReviewUrl && !isSafeExternalUrl(trimmedReviewUrl)) {
      setError('Google Review link must start with https:// or http://.');
      return;
    }
    const loyaltyPct = Number(loyaltyPercent);
    const maxRedeemPct = Number(loyaltyMaxRedemptionPercent);
    const refReferrerCredit = Number(referralReferrerCredit);
    const refRefereeCredit = Number(referralRefereeCredit);
    const refMinOrd = Number(referralMinOrder);
    if (loyaltyWalletEnabled) {
      if (!Number.isFinite(loyaltyPct) || loyaltyPct < 0 || loyaltyPct > 50) {
        setError('Loyalty earn rate must be between 0% and 50%.');
        return;
      }
      if (!Number.isFinite(maxRedeemPct) || maxRedeemPct < 5 || maxRedeemPct > 100) {
        setError('Max redemption percent per order must be between 5% and 100%.');
        return;
      }
      if (!Number.isFinite(refReferrerCredit) || refReferrerCredit < 0 || refReferrerCredit > 1000) {
        setError('Referrer bonus credit must be between ₹0 and ₹1,000.');
        return;
      }
      if (!Number.isFinite(refRefereeCredit) || refRefereeCredit < 0 || refRefereeCredit > 1000) {
        setError('Referee welcome discount must be between ₹0 and ₹1,000.');
        return;
      }
      if (!Number.isFinite(refMinOrd) || refMinOrd < 0 || refMinOrd > 100000) {
        setError('Referral minimum order must be ₹0 or higher.');
        return;
      }
    }

    const cleanGstin = normalizeGstin(gstin);
    if (!isValidGstin(cleanGstin)) {
      setError('Enter a valid 15-character GSTIN (e.g. 09AAACS1234A1Z5) or leave blank.');
      return;
    }
    const cleanFssai = fssaiNumber.trim();
    if (!isValidFssaiNumber(cleanFssai)) {
      setError('FSSAI license number must be exactly 14 digits (or leave blank).');
      return;
    }

    let takeawayPatch: Partial<Omit<Restaurant, 'id' | 'createdAt'>> = {};
    if (takeawayEnabled) {
      const estPickup = Number(estimatedPickupMins);
      const maxDays = Number(preorderMaxDaysAhead);
      if (!Number.isFinite(estPickup) || estPickup < 5 || estPickup > 120) {
        setError('Estimated pickup prep time must be between 5 and 120 minutes.');
        return;
      }
      if (!Number.isFinite(maxDays) || maxDays < 0 || maxDays > 7) {
        setError('Pre-order max days ahead must be between 0 (today only) and 7 days.');
        return;
      }
      takeawayPatch = {
        estimatedPickupMins: Math.round(estPickup),
        allowScheduledPreorders,
        preorderSlotIntervalMins,
        preorderMaxDaysAhead: Math.round(maxDays),
        pickupInstructions: sanitizePickupInstructions(pickupInstructions),
      };
    }

    setError('');
    const deliveryPatch = deliveryEnabled
      ? {
          deliveryFee: dFee,
          freeDeliveryAbove: freeAbove,
          minOrderAmount: minOrd,
          estimatedDeliveryMins: Math.round(estMins),
          serviceablePincodes: parsedPincodes,
        }
      : {};
    onUpdateRestaurant({
      name: name.trim(),
      tagline: tagline.trim(),
      phone: phone.trim(),
      address: address.trim(),
      ...deliveryPatch,
      ...takeawayPatch,
      packagingFee: pFee,
      gstPercent: gst,
      primaryColor: primaryColor.toUpperCase(),
      isOpen,
      logoUrl: logoUrl.trim(),
      bannerUrl: bannerUrl.trim(),
      upiId: trimmedUpi,
      upiQrImageUrl: upiQrImageUrl.trim(),
      paymentModes,
      ...(paymentsSplitEnabled
        ? {
            allowBillSplit,
            maxBillSplits: normalizeMaxBillSplits(maxBillSplits, 8),
            paymentGatewayProvider,
          }
        : {}),
      ...(loyaltyWalletEnabled
        ? {
            loyaltyEnabled,
            loyaltyPercent: loyaltyPct,
            loyaltyMaxRedemptionPercent: maxRedeemPct,
            referralEnabled,
            referralReferrerCredit: refReferrerCredit,
            referralRefereeCredit: refRefereeCredit,
            referralMinOrder: refMinOrd,
          }
        : {}),
      googleReviewUrl: trimmedReviewUrl,
      openingTime: openingTime.trim(),
      closingTime: closingTime.trim(),
      overrideHours,
      gstin: cleanGstin,
      fssaiNumber: cleanFssai,
      receiptPaperSize,
      receiptFooterNote: receiptFooterNote.trim() || DEFAULT_RECEIPT_FOOTER_NOTE,
    });
    if (loyaltyWalletEnabled && typeof fetch === 'function') {
      void dataService
        .updateOwnerLoyaltySettings(restaurant.id, {
          loyaltyEnabled,
          loyaltyPercent: loyaltyPct,
          loyaltyMaxRedemptionPercent: maxRedeemPct,
          referralEnabled,
          referralReferrerCredit: refReferrerCredit,
          referralRefereeCredit: refRefereeCredit,
          referralMinOrder: refMinOrd,
        })
        .catch(() => {
          // Local restaurant state already updated; keep settings save resilient
        });
    }
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2400);
  };

  const previewAvailability = getStoreAvailability({
    name: name || restaurant.name,
    isActive: restaurant.isActive,
    isOpen,
    openingTime,
    closingTime,
    overrideHours,
  });

  const previewColor = isValidHexColor(primaryColor) ? primaryColor : restaurant.primaryColor;
  const sampleUpiValid = isValidUpiId(upiId);
  const sampleUpiUri = sampleUpiValid
    ? buildUpiPaymentUri({
        upiId,
        restaurantName: name || restaurant.name,
        amount: 299,
        orderId: 'DEMO',
      })
    : '';

  return (
    <form
      onSubmit={handleSubmit}
      className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
    >
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Store Settings</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Changes apply immediately to your live storefront at{' '}
              <code className="font-mono text-slate-700">/r/{restaurant.slug}</code>
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !isOpen;
              setIsOpen(next);
              onUpdateRestaurant({ isOpen: next });
            }}
            className={`h-9 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 self-start sm:self-auto transition-colors ${
              isOpen
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {isOpen ? 'Store is Open' : 'Store is Closed'}
          </button>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="store-name" className="block text-xs font-medium text-slate-700">
              Restaurant Name
            </label>
            <input
              id="store-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="store-phone" className="block text-xs font-medium text-slate-700">
              Customer Support Phone
            </label>
            <input
              id="store-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="store-tagline" className="block text-xs font-medium text-slate-700">
            Storefront Tagline
          </label>
          <input
            id="store-tagline"
            type="text"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="store-address" className="block text-xs font-medium text-slate-700">
            Address
          </label>
          <input
            id="store-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>

        {/* Fees & Taxes */}
        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              Fees &amp; GST Configuration
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Packaging fee and GST apply across channels; delivery charges apply only to delivery orders.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="set-packaging" className="block text-xs text-slate-600">
                Packaging Fee (₹)
              </label>
              <input
                id="set-packaging"
                type="number"
                min="0"
                step="1"
                value={packagingFee}
                onChange={(e) => setPackagingFee(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="set-gst" className="block text-xs text-slate-600">
                GST (%)
              </label>
              <input
                id="set-gst"
                type="number"
                min="0"
                max="28"
                step="0.5"
                value={gstPercent}
                onChange={(e) => setGstPercent(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>

          {deliveryEnabled ? (
            <div
              data-testid="direct-delivery-settings-card"
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-slate-600" />
                  Direct Delivery Settings
                </h4>
                <span className="text-[11px] text-slate-500">0% commission</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label htmlFor="set-delivery" className="block text-xs text-slate-600">
                    Delivery Fee (₹)
                  </label>
                  <input
                    id="set-delivery"
                    type="number"
                    min="0"
                    step="1"
                    value={deliveryFee}
                    onChange={(e) => setDeliveryFee(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="set-free-delivery-above"
                    className="block text-xs text-slate-600"
                  >
                    Free Above (₹)
                  </label>
                  <input
                    id="set-free-delivery-above"
                    data-testid="settings-free-delivery-above"
                    type="number"
                    min="0"
                    step="1"
                    value={freeDeliveryAbove}
                    onChange={(e) => setFreeDeliveryAbove(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="set-min-order" className="block text-xs text-slate-600">
                    Min Order (₹)
                  </label>
                  <input
                    id="set-min-order"
                    type="number"
                    min="0"
                    step="1"
                    value={minOrderAmount}
                    onChange={(e) => setMinOrderAmount(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="set-delivery-eta" className="block text-xs text-slate-600">
                    ETA (mins)
                  </label>
                  <input
                    id="set-delivery-eta"
                    data-testid="settings-delivery-eta"
                    type="number"
                    min="5"
                    max="180"
                    step="1"
                    value={estimatedDeliveryMins}
                    onChange={(e) => setEstimatedDeliveryMins(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="set-serviceable-pincodes"
                  className="block text-xs font-medium text-slate-700"
                >
                  Serviceable PIN Codes (6-digit, comma-separated)
                </label>
                <input
                  id="set-serviceable-pincodes"
                  data-testid="settings-serviceable-pincodes"
                  type="text"
                  value={serviceablePincodesInput}
                  onChange={(e) => setServiceablePincodesInput(e.target.value)}
                  placeholder="e.g. 560038, 560008, 560071"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
                <p className="text-[11px] text-slate-500">
                  Leave blank to deliver to all PIN codes. Set Free Above to 0 to disable free-delivery threshold.
                </p>
              </div>
            </div>
          ) : (
            <div
              data-testid="delivery-disabled-notice"
              className="rounded-xl border border-amber-200 bg-amber-50/75 p-4 flex items-start gap-2.5"
            >
              <ShieldOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-amber-900">
                  Delivery Channel is turned OFF by Platform Admin
                </p>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Delivery Channel is turned OFF by Platform Admin. Your saved delivery settings and past delivery orders are safely preserved.
                </p>
              </div>
            </div>
          )}

          {takeawayEnabled ? (
            <div
              data-testid="takeaway-settings-card"
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-slate-600" />
                  Takeaway &amp; Pre-Order Settings
                </h4>
                <span className="text-[11px] text-slate-500">₹0 delivery fee</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="space-y-1">
                  <label htmlFor="set-pickup-eta" className="block text-xs text-slate-600">
                    Pickup Prep ETA (mins)
                  </label>
                  <input
                    id="set-pickup-eta"
                    data-testid="settings-pickup-eta"
                    type="number"
                    min="5"
                    max="120"
                    step="1"
                    value={estimatedPickupMins}
                    onChange={(e) => setEstimatedPickupMins(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="set-preorder-interval" className="block text-xs text-slate-600">
                    Slot Interval (mins)
                  </label>
                  <select
                    id="set-preorder-interval"
                    data-testid="settings-preorder-interval"
                    value={preorderSlotIntervalMins}
                    onChange={(e) =>
                      setPreorderSlotIntervalMins(
                        Number(e.target.value) as PreorderSlotIntervalMins
                      )
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  >
                    {ALLOWED_PREORDER_INTERVALS.map((interval) => (
                      <option key={interval} value={interval}>
                        Every {interval} mins
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="set-preorder-days" className="block text-xs text-slate-600">
                    Max Days Ahead (0–7)
                  </label>
                  <input
                    id="set-preorder-days"
                    data-testid="settings-preorder-max-days"
                    type="number"
                    min="0"
                    max="7"
                    step="1"
                    value={preorderMaxDaysAhead}
                    onChange={(e) => setPreorderMaxDaysAhead(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  data-testid="settings-allow-preorders-toggle"
                  aria-pressed={allowScheduledPreorders}
                  onClick={() => setAllowScheduledPreorders((v) => !v)}
                  className={`h-9 px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                    allowScheduledPreorders
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Scheduled Pre-Orders: {allowScheduledPreorders ? 'Enabled' : 'Disabled'}
                </button>
                <span className="text-[11px] text-slate-500">
                  Allows guests to book future IST slots even when kitchen is closed.
                </span>
              </div>

              <div className="space-y-1">
                <label htmlFor="set-pickup-instructions" className="block text-xs font-medium text-slate-700">
                  Counter Pickup Instructions (Optional)
                </label>
                <input
                  id="set-pickup-instructions"
                  data-testid="settings-pickup-instructions"
                  type="text"
                  maxLength={240}
                  value={pickupInstructions}
                  onChange={(e) => setPickupInstructions(e.target.value)}
                  placeholder="e.g. Collect from Express Takeaway Window near main entrance."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>
          ) : (
            <div
              data-testid="takeaway-disabled-notice"
              className="rounded-xl border border-amber-200 bg-amber-50/75 p-4 flex items-start gap-2.5"
            >
              <ShieldOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-amber-900">
                  Takeaway / Pickup Channel is turned OFF by Platform Admin
                </p>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Your saved pickup instructions, prep times, pre-order settings, and past pickup orders are safely preserved.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Tax Invoice & Thermal Printer Settings */}
        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              Tax Invoice &amp; Thermal Printer
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Displayed on printed GST customer bills (CGST + SGST split automatically).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="set-gstin" className="block text-xs font-medium text-slate-700">
                GSTIN (Optional · 15 chars)
              </label>
              <input
                id="set-gstin"
                data-testid="settings-gstin-input"
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="09AAACS1234A1Z5"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono uppercase text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-fssai" className="block text-xs font-medium text-slate-700">
                FSSAI License No. (Optional · 14 digits)
              </label>
              <input
                id="set-fssai"
                data-testid="settings-fssai-input"
                type="text"
                inputMode="numeric"
                maxLength={14}
                value={fssaiNumber}
                onChange={(e) => setFssaiNumber(e.target.value.replace(/\D/g, ''))}
                placeholder="11223344556677"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="space-y-1">
              <span className="block text-xs font-medium text-slate-700">
                Receipt Paper Size
              </span>
              <div className="grid grid-cols-2 p-0.5 rounded-lg border border-slate-200 bg-slate-50">
                {(['80mm', '58mm'] as const).map((size) => (
                  <button
                    key={size}
                    type="button"
                    data-testid={`settings-paper-${size}`}
                    onClick={() => setReceiptPaperSize(size)}
                    aria-pressed={receiptPaperSize === size}
                    className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                      receiptPaperSize === size
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label
                htmlFor="set-receipt-footer"
                className="block text-xs font-medium text-slate-700"
              >
                Receipt Footer Note
              </label>
              <input
                id="set-receipt-footer"
                data-testid="settings-receipt-footer-input"
                type="text"
                value={receiptFooterNote}
                onChange={(e) => setReceiptFooterNote(e.target.value)}
                placeholder={DEFAULT_RECEIPT_FOOTER_NOTE}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>
        </div>

        {/* Zero-Fee UPI QR & Payment Modes */}
        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              Zero-Fee UPI QR &amp; Payment Modes
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Payments settle directly to your bank account with 0% gateway fee. Verify incoming
              transfers manually from the Live Orders tab.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => togglePaymentMode('upi_qr')}
              aria-pressed={paymentModes.upi_qr}
              className={`h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center justify-between transition-colors ${
                paymentModes.upi_qr
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <QrCode className="w-3.5 h-3.5" />
                UPI QR (0% Fee)
              </span>
              <span className="text-[11px] font-semibold">
                {paymentModes.upi_qr ? 'Enabled' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => togglePaymentMode('pay_at_counter')}
              aria-pressed={paymentModes.pay_at_counter}
              className={`h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center justify-between transition-colors ${
                paymentModes.pay_at_counter
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Banknote className="w-3.5 h-3.5" />
                Pay at Counter / Cash
              </span>
              <span className="text-[11px] font-semibold">
                {paymentModes.pay_at_counter ? 'Enabled' : 'Off'}
              </span>
            </button>
          </div>

          {paymentsSplitEnabled ? (
            <div
              data-testid="settings-payments-split-card"
              className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-indigo-950 inline-flex items-center gap-1.5">
                    <SplitSquareHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                    Multi-Mode Payments &amp; Bill Splitting
                  </h4>
                  <p className="text-[11px] text-indigo-800/80 mt-0.5">
                    Configure Card / Netbanking gateway readiness and guest table bill-splitting limits.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="toggle-payment-card"
                  onClick={() => togglePaymentMode('card')}
                  aria-pressed={paymentModes.card !== false}
                  className={`h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center justify-between transition-colors ${
                    paymentModes.card !== false
                      ? 'border-emerald-300 bg-white text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <CreditCard className="w-3.5 h-3.5" />
                    Card / Netbanking
                  </span>
                  <span className="text-[11px] font-semibold">
                    {paymentModes.card !== false ? 'Enabled' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="toggle-bill-split"
                  onClick={() => setAllowBillSplit((v) => !v)}
                  aria-pressed={allowBillSplit}
                  className={`h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center justify-between transition-colors ${
                    allowBillSplit
                      ? 'border-indigo-300 bg-white text-indigo-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <SplitSquareHorizontal className="w-3.5 h-3.5" />
                    Allow Table Bill-Splitting
                  </span>
                  <span className="text-[11px] font-semibold">
                    {allowBillSplit ? 'Enabled' : 'Off'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="set-gateway-provider"
                    className="block text-[11px] font-medium text-indigo-950"
                  >
                    Card Gateway Provider
                  </label>
                  <select
                    id="set-gateway-provider"
                    data-testid="select-gateway-provider"
                    value={paymentGatewayProvider}
                    onChange={(e) =>
                      setPaymentGatewayProvider(e.target.value as PaymentGatewayProvider)
                    }
                    className="w-full h-9 px-3 rounded-lg border border-indigo-200 bg-white text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {ALLOWED_GATEWAY_PROVIDERS.map((provider) => (
                      <option key={provider} value={provider}>
                        {GATEWAY_PROVIDER_LABELS[provider]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="set-max-bill-splits"
                    className="block text-[11px] font-medium text-indigo-950"
                  >
                    Max Split Ways (2–12 Guests)
                  </label>
                  <input
                    id="set-max-bill-splits"
                    data-testid="input-max-bill-splits"
                    type="number"
                    min={2}
                    max={12}
                    step={1}
                    value={maxBillSplits}
                    onChange={(e) => setMaxBillSplits(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-indigo-200 bg-white text-xs font-mono text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div
              data-testid="settings-payments-split-disabled"
              className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-3 flex items-start gap-2.5 text-xs text-stone-600"
            >
              <ShieldOff className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-stone-800">
                  Multi-Mode Card &amp; Bill-Splitting is currently OFF
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Your saved gateway configuration, split limits, and historical split orders are safely preserved. Single-mode UPI QR and Cash checkout remain active.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="set-upi-id" className="block text-xs font-medium text-slate-700">
              Restaurant UPI ID (VPA)
            </label>
            <input
              id="set-upi-id"
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. spiceroute@okaxis"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <ImageUploadField
            label="Static UPI QR Image Fallback (Optional)"
            value={upiQrImageUrl}
            onChange={setUpiQrImageUrl}
            placeholder="Upload your PhonePe / GPay / BharatPe standee QR"
            accentColor={previewColor}
            cloudMode={cloudMode}
            onUploadFile={
              onUploadAsset
                ? (file) => onUploadAsset(file, restaurant.id, 'upi-qr')
                : undefined
            }
          />
        </div>

        {/* Growth & Retention: Loyalty, Reviews & Kitchen Hours */}
        <div className="pt-4 border-t border-slate-100 space-y-5">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              Growth, Loyalty &amp; Kitchen Hours
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Automate repeat orders with cashback loyalty credit, route happy diners to Google
              Reviews, and schedule automatic open/close hours.
            </p>
          </div>

          {/* Loyalty Wallet & Referral Credits */}
          {loyaltyWalletEnabled ? (
            <div className="space-y-4" data-testid="owner-loyalty-settings-section">
              {/* Live Loyalty & Referral KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Total Wallet Issued
                  </p>
                  <p
                    data-testid="kpi-loyalty-issued"
                    className="text-lg font-bold text-slate-900 tabular-nums mt-0.5"
                  >
                    {formatINR(loyaltyKpis.totalIssued)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Total Redeemed
                  </p>
                  <p
                    data-testid="kpi-loyalty-redeemed"
                    className="text-lg font-bold text-slate-900 tabular-nums mt-0.5"
                  >
                    {formatINR(loyaltyKpis.totalRedeemed)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Wallet Liability
                  </p>
                  <p
                    data-testid="kpi-loyalty-liability"
                    className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5"
                  >
                    {formatINR(loyaltyKpis.totalLiability)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Referral Orders Driven
                  </p>
                  <p
                    data-testid="kpi-referral-orders"
                    className="text-lg font-bold text-slate-900 tabular-nums mt-0.5"
                  >
                    {loyaltyKpis.referralOrdersDriven}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <button
                  type="button"
                  onClick={() => setLoyaltyEnabled((v) => !v)}
                  aria-pressed={loyaltyEnabled}
                  data-testid="toggle-loyalty-enabled"
                  className={`h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center justify-between transition-colors ${
                    loyaltyEnabled
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Wallet className="w-3.5 h-3.5" />
                    Cashback Wallet
                  </span>
                  <span className="text-[11px] font-semibold">
                    {loyaltyEnabled ? 'Enabled' : 'Off'}
                  </span>
                </button>

                <div className="space-y-1">
                  <label htmlFor="set-loyalty-pct" className="block text-xs text-slate-600">
                    Loyalty Cashback %
                  </label>
                  <input
                    id="set-loyalty-pct"
                    type="number"
                    min="0"
                    max="50"
                    step="0.5"
                    value={loyaltyPercent}
                    onChange={(e) => setLoyaltyPercent(e.target.value)}
                    data-testid="input-loyalty-percent"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="set-loyalty-max-redeem" className="block text-xs text-slate-600">
                    Max Redemption % per order
                  </label>
                  <input
                    id="set-loyalty-max-redeem"
                    type="number"
                    min="5"
                    max="100"
                    step="1"
                    value={loyaltyMaxRedemptionPercent}
                    onChange={(e) => setLoyaltyMaxRedemptionPercent(e.target.value)}
                    data-testid="input-loyalty-max-redemption"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <button
                  type="button"
                  onClick={() => setReferralEnabled((v) => !v)}
                  aria-pressed={referralEnabled}
                  data-testid="toggle-referral-enabled"
                  className={`h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center justify-between transition-colors ${
                    referralEnabled
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Gift className="w-3.5 h-3.5" />
                    Referral Program
                  </span>
                  <span className="text-[11px] font-semibold">
                    {referralEnabled ? 'Active' : 'Paused'}
                  </span>
                </button>

                <div className="space-y-1">
                  <label htmlFor="set-ref-referrer" className="block text-xs text-slate-600">
                    Referrer Bonus (₹)
                  </label>
                  <input
                    id="set-ref-referrer"
                    type="number"
                    min="0"
                    max="1000"
                    step="1"
                    value={referralReferrerCredit}
                    onChange={(e) => setReferralReferrerCredit(e.target.value)}
                    data-testid="input-referral-referrer-credit"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="set-ref-referee" className="block text-xs text-slate-600">
                    Referee Welcome Discount (₹)
                  </label>
                  <input
                    id="set-ref-referee"
                    type="number"
                    min="0"
                    max="1000"
                    step="1"
                    value={referralRefereeCredit}
                    onChange={(e) => setReferralRefereeCredit(e.target.value)}
                    data-testid="input-referral-referee-credit"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="set-ref-min" className="block text-xs text-slate-600">
                    Min Order for Referral (₹)
                  </label>
                  <input
                    id="set-ref-min"
                    type="number"
                    min="0"
                    max="100000"
                    step="1"
                    value={referralMinOrder}
                    onChange={(e) => setReferralMinOrder(e.target.value)}
                    data-testid="input-referral-min-order"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              </div>

              {(loyaltyTransactions.length > 0 || customerReferrals.length > 0) && (
                <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden">
                  <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Recent Wallet &amp; Referral Ledger
                    </span>
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      {loyaltyTransactions.length} entries · {customerReferrals.length} referrals
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {loyaltyTransactions.slice(0, 6).map((tx) => (
                      <div
                        key={tx.id}
                        className="px-3.5 py-2 flex items-center justify-between gap-3 text-[11px]"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-slate-700 font-medium">
                            +91 {tx.customerPhone}
                          </span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="text-slate-600 truncate">
                            {tx.note || tx.txType.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <span
                          className={`font-semibold tabular-nums shrink-0 ${
                            tx.amount < 0
                              ? 'text-rose-700'
                              : tx.amount > 0
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {tx.amount > 0 ? `+${formatINR(tx.amount)}` : tx.amount < 0 ? `−${formatINR(Math.abs(tx.amount))}` : 'Applied'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div
              data-testid="owner-loyalty-soft-disabled-banner"
              className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3"
            >
              <ShieldOff className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
              <div className="space-y-1 text-xs text-amber-950">
                <p className="font-semibold">
                  {loyaltyBlockedByCrm
                    ? 'Loyalty Wallet paused — parent CRM (crm_customer_db) is disabled'
                    : 'Loyalty Wallet & Referral Credits module is turned off'}
                </p>
                <p className="text-[11px] text-amber-900/80 leading-relaxed">
                  All saved customer wallet balances ({loyaltyTransactions.length} ledger rows),
                  referral codes, and referral history ({customerReferrals.length} records) are
                  safely preserved. Re-enable{' '}
                  {loyaltyBlockedByCrm ? 'CRM Customer Database and Loyalty Wallet' : 'Loyalty Wallet'}{' '}
                  in the Super Admin panel at any time to restore cashback earning, redemptions,
                  and referrals. Normal guest ordering and coupons continue working normally.
                </p>
              </div>
            </div>
          )}

          {/* Google Review URL */}
          <div className="space-y-1.5">
            <label
              htmlFor="set-google-review-url"
              className="text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
            >
              <Star className="w-3.5 h-3.5 text-amber-500" />
              Google Review Link (4–5 star ratings)
            </label>
            <input
              id="set-google-review-url"
              type="url"
              value={googleReviewUrl}
              onChange={(e) => setGoogleReviewUrl(e.target.value)}
              placeholder="https://g.page/r/your-restaurant/review"
              data-testid="google-review-url-input"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          {/* Kitchen Hours */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <label
                  htmlFor="set-opening-time"
                  className="text-xs text-slate-600 inline-flex items-center gap-1.5"
                >
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  Opens At
                </label>
                <input
                  id="set-opening-time"
                  type="time"
                  value={openingTime}
                  onChange={(e) => setOpeningTime(e.target.value)}
                  data-testid="opening-time-input"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="set-closing-time"
                  className="text-xs text-slate-600 inline-flex items-center gap-1.5"
                >
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  Closes At
                </label>
                <input
                  id="set-closing-time"
                  type="time"
                  value={closingTime}
                  onChange={(e) => setClosingTime(e.target.value)}
                  data-testid="closing-time-input"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <button
                type="button"
                onClick={() => setOverrideHours((v) => !v)}
                aria-pressed={overrideHours}
                data-testid="override-hours-toggle"
                className={`h-10 px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-between transition-colors ${
                  overrideHours
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">Override Hours</span>
                <span className="text-[11px] font-semibold shrink-0 ml-1.5">
                  {overrideHours ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              When Override Hours is OFF, your storefront automatically marks the kitchen closed
              outside {openingTime}–{closingTime} and shows when you reopen.
            </p>
          </div>
        </div>

        {/* Brand Color */}
        <div className="pt-4 border-t border-slate-100 space-y-2">
          <label htmlFor="set-brand-color" className="block text-xs font-semibold text-slate-900">
            Brand Accent Color
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {COLOR_PRESETS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setPrimaryColor(hex)}
                aria-label={`Select color ${hex}`}
                className={`w-7 h-7 rounded-md border transition-transform ${
                  primaryColor.toUpperCase() === hex.toUpperCase()
                    ? 'ring-2 ring-offset-2 ring-slate-900 border-white scale-105'
                    : 'border-slate-200 hover:scale-105'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <input
              type="color"
              aria-label="Pick custom store color"
              value={previewColor}
              onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
              className="w-8 h-8 rounded cursor-pointer border border-slate-200 p-0.5 bg-white"
            />
            <input
              id="set-brand-color"
              type="text"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              className="w-24 h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 uppercase"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-4">
          <ImageUploadField
            label="Logo Image"
            value={logoUrl}
            onChange={setLogoUrl}
            accentColor={previewColor}
            cloudMode={cloudMode}
            onUploadFile={
              onUploadAsset
                ? (file) => onUploadAsset(file, restaurant.id, 'logos')
                : undefined
            }
          />
          <ImageUploadField
            label="Hero Banner Image"
            value={bannerUrl}
            onChange={setBannerUrl}
            accentColor={previewColor}
            cloudMode={cloudMode}
            onUploadFile={
              onUploadAsset
                ? (file) => onUploadAsset(file, restaurant.id, 'banners')
                : undefined
            }
          />
        </div>

        <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
          {savedNotice ? (
            <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              {cloudMode ? 'Settings saved to Supabase' : 'Settings saved to localStorage'}
            </span>
          ) : (
            <span className="text-xs text-slate-500">
              Tenant ID: <code className="font-mono">{restaurant.id}</code>
            </span>
          )}
          <button
            type="submit"
            className="h-9 px-5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
          >
            Save Settings
          </button>
        </div>
      </div>

      {/* Live Theme & UPI QR Preview Rail */}
      <aside className="lg:col-span-4 space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
            <p className="text-xs font-semibold text-slate-900">Storefront Theme Preview</p>
          </div>
          <div className="p-4">
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
              <div
                className="h-20 relative overflow-hidden"
                style={{ backgroundColor: previewColor }}
              >
                {bannerUrl && (
                  <img
                    src={bannerUrl}
                    alt="Store banner preview"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-85"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                <div className="absolute bottom-2.5 left-3 flex items-center gap-2.5">
                  <RestaurantMonogram
                    name={name || 'R'}
                    logoUrl={logoUrl}
                    primaryColor={previewColor}
                    size="sm"
                  />
                  <div className="text-white min-w-0">
                    <div className="text-xs font-semibold truncate">{name || 'Store Name'}</div>
                    <div className="text-[11px] text-white/80">
                      {previewAvailability.isOpenNow
                        ? 'Open now'
                        : previewAvailability.opensAtLabel
                          ? `Opens at ${previewAvailability.opensAtLabel}`
                          : 'Currently closed'}
                    </div>
                  </div>
                </div>
              </div>
              <div className="p-3.5 space-y-3">
                <p className="text-xs text-slate-600 line-clamp-2">
                  {tagline || 'Your tagline appears here.'}
                </p>
                <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2 gap-y-1 tabular-nums">
                  <span>
                    {deliveryEnabled
                      ? `Delivery ${formatINR(Number(deliveryFee) || 0)}`
                      : 'Delivery OFF'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {takeawayEnabled
                      ? `Pickup ~${Number(estimatedPickupMins) || 20}m`
                      : 'Pickup OFF'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Pkg {formatINR(Number(packagingFee) || 0)}</span>
                  <span aria-hidden="true">·</span>
                  <span>GST {Number(gstPercent) || 0}%</span>
                  <span aria-hidden="true">·</span>
                  <span>Bill {receiptPaperSize}</span>
                </div>
                <button
                  type="button"
                  className="w-full h-9 rounded-lg text-xs font-semibold"
                  style={{
                    backgroundColor: previewColor,
                    color: getContrastTextColor(previewColor),
                  }}
                >
                  Sample Add Button · ₹299
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic UPI QR Preview */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
            <p className="text-xs font-semibold text-slate-900">UPI QR Preview (Sample ₹299)</p>
          </div>
          <div className="p-4 flex flex-col items-center text-center space-y-2.5">
            {!paymentModes.upi_qr ? (
              <p className="text-xs text-slate-500 py-6">
                UPI QR payments are currently turned off. Customers will pay at counter / cash.
              </p>
            ) : sampleUpiValid ? (
              <>
                <div className="p-3 bg-white border border-slate-200 rounded-xl">
                  <QRCodeSVG
                    value={sampleUpiUri}
                    size={136}
                    level="M"
                    includeMargin={false}
                  />
                </div>
                <div className="text-xs font-mono text-slate-800">{upiId.trim()}</div>
                <p className="text-[11px] text-slate-500">
                  Generated live using NPCI UPI format with dynamic order amount &amp; ID.
                </p>
              </>
            ) : upiQrImageUrl ? (
              <>
                <img
                  src={upiQrImageUrl}
                  alt="Uploaded static UPI QR"
                  referrerPolicy="no-referrer"
                  className="w-36 h-36 object-contain rounded-xl border border-slate-200 bg-white p-1"
                />
                <p className="text-[11px] text-slate-500">
                  Using uploaded static QR image fallback.
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500 py-6">
                Enter a valid UPI ID (e.g. yourcafe@okaxis) or upload a static QR image to preview.
              </p>
            )}
          </div>
        </div>
      </aside>
    </form>
  );
}
