'use client';

import React, { useState } from 'react';
import { Check, Power, QrCode, Banknote, Gift, Star, Clock, Printer } from 'lucide-react';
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
import { ImageUploadField, RestaurantMonogram } from '@/src/components/shared/FoodIndicators';
import type { PaymentModes, ReceiptPaperSize, Restaurant } from '@/src/types';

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
  onUploadAsset,
  onUpdateRestaurant,
}: StoreSettingsProps) {
  const [name, setName] = useState(restaurant.name);
  const [tagline, setTagline] = useState(restaurant.tagline);
  const [phone, setPhone] = useState(restaurant.phone);
  const [address, setAddress] = useState(restaurant.address);
  const [deliveryFee, setDeliveryFee] = useState(String(restaurant.deliveryFee));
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
    restaurant.paymentModes || { upi_qr: true, pay_at_counter: true }
  );
  const [loyaltyEnabled, setLoyaltyEnabled] = useState<boolean>(
    restaurant.loyaltyEnabled !== false
  );
  const [loyaltyPercent, setLoyaltyPercent] = useState<string>(
    String(restaurant.loyaltyPercent ?? 5)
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
      const next = { ...prev, [key]: !prev[key] };
      if (!next.upi_qr && !next.pay_at_counter) {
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
      !Number.isFinite(dFee) ||
      dFee < 0 ||
      !Number.isFinite(pFee) ||
      pFee < 0 ||
      !Number.isFinite(gst) ||
      gst < 0 ||
      gst > 28 ||
      !Number.isFinite(minOrd) ||
      minOrd < 0
    ) {
      setError('Fees and min order must be 0 or higher; GST must be between 0% and 28%.');
      return;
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
    if (!Number.isFinite(loyaltyPct) || loyaltyPct < 0 || loyaltyPct > 50) {
      setError('Loyalty earn rate must be between 0% and 50%.');
      return;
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

    setError('');
    onUpdateRestaurant({
      name: name.trim(),
      tagline: tagline.trim(),
      phone: phone.trim(),
      address: address.trim(),
      deliveryFee: dFee,
      packagingFee: pFee,
      gstPercent: gst,
      minOrderAmount: minOrd,
      primaryColor: primaryColor.toUpperCase(),
      isOpen,
      logoUrl: logoUrl.trim(),
      bannerUrl: bannerUrl.trim(),
      upiId: trimmedUpi,
      upiQrImageUrl: upiQrImageUrl.trim(),
      paymentModes,
      loyaltyEnabled,
      loyaltyPercent: loyaltyPct,
      googleReviewUrl: trimmedReviewUrl,
      openingTime: openingTime.trim(),
      closingTime: closingTime.trim(),
      overrideHours,
      gstin: cleanGstin,
      fssaiNumber: cleanFssai,
      receiptPaperSize,
      receiptFooterNote: receiptFooterNote.trim() || DEFAULT_RECEIPT_FOOTER_NOTE,
    });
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
        <div className="pt-4 border-t border-slate-100">
          <h3 className="text-xs font-semibold text-slate-900 mb-3">
            Fees &amp; GST Configuration
          </h3>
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
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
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
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            Delivery fee is automatically waived (₹0) for Pickup and Dine-In orders.
          </p>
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

          {/* Loyalty Wallet */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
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
                <Gift className="w-3.5 h-3.5" />
                Loyalty Points Wallet
              </span>
              <span className="text-[11px] font-semibold">
                {loyaltyEnabled ? 'Enabled' : 'Off'}
              </span>
            </button>

            <div className="space-y-1">
              <label htmlFor="set-loyalty-pct" className="block text-xs text-slate-600">
                Loyalty Earn Rate (% of subtotal)
              </label>
              <input
                id="set-loyalty-pct"
                type="number"
                min="0"
                max="50"
                step="0.5"
                value={loyaltyPercent}
                onChange={(e) => setLoyaltyPercent(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>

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
                  <span>Delivery {formatINR(Number(deliveryFee) || 0)}</span>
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
