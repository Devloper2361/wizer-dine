'use client';

import React, { useState } from 'react';
import { X, QrCode, Banknote, Printer, Globe, Info } from 'lucide-react';
import {
  DEFAULT_RECEIPT_FOOTER_NOTE,
  isValidFssaiNumber,
  isValidGstin,
  isValidHexColor,
  isValidUpiId,
  normalizeGstin,
  normalizeReceiptPaperSize,
  sanitizeSlug,
} from '@/src/lib/billing';
import {
  CUSTOM_DOMAIN_CNAME_TARGET,
  DEFAULT_PRIMARY_BASE_DOMAIN,
  validateCustomDomain,
  validateSubdomain,
} from '@/src/lib/tenantRouting';
import { ImageUploadField } from '@/src/components/shared/FoodIndicators';
import type {
  CreateRestaurantInput,
  PaymentModes,
  ReceiptPaperSize,
  Restaurant,
} from '@/src/types';

const BRAND_SWATCHES = [
  { name: 'Saffron Rust', hex: '#C2410C' },
  { name: 'Forest Espresso', hex: '#1E3A2F' },
  { name: 'Masala Crimson', hex: '#991B1B' },
  { name: 'Coastal Indigo', hex: '#1D4ED8' },
  { name: 'Turmeric Gold', hex: '#B45309' },
  { name: 'Charcoal Slate', hex: '#1E293B' },
];

interface RestaurantFormModalProps {
  open: boolean;
  editingRestaurant: Restaurant | null;
  existingSlugs: string[];
  existingSubdomains?: string[];
  existingCustomDomains?: string[];
  onClose: () => void;
  onSubmit: (values: CreateRestaurantInput, editingId?: string) => void;
  onUploadAsset?: (
    file: File,
    restaurantId: string,
    folder: 'logos' | 'banners' | 'dishes' | 'upi-qr'
  ) => Promise<string | null>;
  cloudMode?: boolean;
}

export function RestaurantFormModal({
  open,
  editingRestaurant,
  existingSlugs,
  existingSubdomains = [],
  existingCustomDomains = [],
  onClose,
  onSubmit,
  onUploadAsset,
  cloudMode = false,
}: RestaurantFormModalProps) {
  if (!open) return null;
  return (
    <RestaurantFormModalInner
      key={editingRestaurant?.id || 'create-new'}
      editingRestaurant={editingRestaurant}
      existingSlugs={existingSlugs}
      existingSubdomains={existingSubdomains}
      existingCustomDomains={existingCustomDomains}
      onClose={onClose}
      onSubmit={onSubmit}
      onUploadAsset={onUploadAsset}
      cloudMode={cloudMode}
    />
  );
}

function RestaurantFormModalInner({
  editingRestaurant,
  existingSlugs,
  existingSubdomains = [],
  existingCustomDomains = [],
  onClose,
  onSubmit,
  onUploadAsset,
  cloudMode = false,
}: Omit<RestaurantFormModalProps, 'open'>) {
  const [name, setName] = useState(editingRestaurant?.name ?? '');
  const [slug, setSlug] = useState(editingRestaurant?.slug ?? '');
  const [slugEdited, setSlugEdited] = useState(Boolean(editingRestaurant));
  const [subdomain, setSubdomain] = useState(editingRestaurant?.subdomain ?? '');
  const [customDomain, setCustomDomain] = useState(editingRestaurant?.customDomain ?? '');
  const [tagline, setTagline] = useState(editingRestaurant?.tagline ?? '');
  const [primaryColor, setPrimaryColor] = useState(
    editingRestaurant?.primaryColor ?? '#C2410C'
  );
  const [logoUrl, setLogoUrl] = useState(editingRestaurant?.logoUrl ?? '');
  const [bannerUrl, setBannerUrl] = useState(editingRestaurant?.bannerUrl ?? '');
  const [phone, setPhone] = useState(editingRestaurant?.phone ?? '+91 ');
  const [address, setAddress] = useState(editingRestaurant?.address ?? '');
  const [deliveryFee, setDeliveryFee] = useState(
    editingRestaurant ? String(editingRestaurant.deliveryFee) : '40'
  );
  const [packagingFee, setPackagingFee] = useState(
    editingRestaurant ? String(editingRestaurant.packagingFee) : '20'
  );
  const [gstPercent, setGstPercent] = useState(
    editingRestaurant ? String(editingRestaurant.gstPercent) : '5'
  );
  const [minOrderAmount, setMinOrderAmount] = useState(
    editingRestaurant ? String(editingRestaurant.minOrderAmount) : '199'
  );
  const [upiId, setUpiId] = useState(editingRestaurant?.upiId ?? '');
  const [upiQrImageUrl, setUpiQrImageUrl] = useState(
    editingRestaurant?.upiQrImageUrl ?? ''
  );
  const [paymentModes, setPaymentModes] = useState<PaymentModes>(
    editingRestaurant?.paymentModes ?? { upi_qr: true, pay_at_counter: true }
  );
  const [gstin, setGstin] = useState(editingRestaurant?.gstin ?? '');
  const [fssaiNumber, setFssaiNumber] = useState(
    editingRestaurant?.fssaiNumber ?? ''
  );
  const [receiptPaperSize, setReceiptPaperSize] = useState<ReceiptPaperSize>(
    normalizeReceiptPaperSize(editingRestaurant?.receiptPaperSize)
  );
  const [receiptFooterNote, setReceiptFooterNote] = useState(
    editingRestaurant?.receiptFooterNote ?? DEFAULT_RECEIPT_FOOTER_NOTE
  );
  const [error, setError] = useState('');

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugEdited) {
      setSlug(sanitizeSlug(value));
    }
  };

  const togglePaymentMode = (key: keyof PaymentModes) => {
    setPaymentModes((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.upi_qr && !next.pay_at_counter) {
        setError('At least one payment mode must remain enabled.');
        return prev;
      }
      setError('');
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const cleanSlug = sanitizeSlug(slug || trimmedName);
    if (!trimmedName) {
      setError('Please enter a restaurant name.');
      return;
    }
    if (!cleanSlug) {
      setError('Please provide a valid URL slug.');
      return;
    }
    const duplicate = existingSlugs.some(
      (s) => s === cleanSlug && (!editingRestaurant || s !== editingRestaurant.slug)
    );
    if (duplicate) {
      setError(`The slug "/r/${cleanSlug}" is already taken by another restaurant.`);
      return;
    }

    const subCheck = validateSubdomain(subdomain);
    if (!subCheck.valid) {
      setError(subCheck.error || 'Enter a valid subdomain.');
      return;
    }
    const cleanSubdomain = subCheck.normalized;
    if (cleanSubdomain) {
      const currentSub = (editingRestaurant?.subdomain ?? '').trim().toLowerCase();
      const dupSub = existingSubdomains.some(
        (s) => s.trim().toLowerCase() === cleanSubdomain && s.trim().toLowerCase() !== currentSub
      );
      if (dupSub) {
        setError(
          `The subdomain "${cleanSubdomain}.${DEFAULT_PRIMARY_BASE_DOMAIN}" is already assigned to another restaurant.`
        );
        return;
      }
    }

    const domCheck = validateCustomDomain(customDomain);
    if (!domCheck.valid) {
      setError(domCheck.error || 'Enter a valid custom domain hostname.');
      return;
    }
    const cleanCustomDomain = domCheck.normalized;
    if (cleanCustomDomain) {
      const currentDom = (editingRestaurant?.customDomain ?? '').trim().toLowerCase();
      const dupDom = existingCustomDomains.some(
        (d) =>
          d.trim().toLowerCase() === cleanCustomDomain && d.trim().toLowerCase() !== currentDom
      );
      if (dupDom) {
        setError(
          `The custom domain "${cleanCustomDomain}" is already assigned to another restaurant.`
        );
        return;
      }
    }

    if (!isValidHexColor(primaryColor)) {
      setError('Brand color must be a valid 6-digit hex code (e.g. #C2410C).');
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

    const parsedDelivery = Number(deliveryFee);
    const parsedPackaging = Number(packagingFee);
    const parsedGst = Number(gstPercent);
    const parsedMinOrder = Number(minOrderAmount);

    if (
      !Number.isFinite(parsedDelivery) ||
      parsedDelivery < 0 ||
      !Number.isFinite(parsedPackaging) ||
      parsedPackaging < 0 ||
      !Number.isFinite(parsedGst) ||
      parsedGst < 0 ||
      parsedGst > 28 ||
      !Number.isFinite(parsedMinOrder) ||
      parsedMinOrder < 0
    ) {
      setError('Please enter valid non-negative fees and GST between 0% and 28%.');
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

    onSubmit(
      {
        name: trimmedName,
        slug: cleanSlug,
        subdomain: cleanSubdomain,
        customDomain: cleanCustomDomain,
        tagline: tagline.trim(),
        logoUrl: logoUrl.trim(),
        bannerUrl: bannerUrl.trim(),
        primaryColor: primaryColor.toUpperCase(),
        phone: phone.trim(),
        address: address.trim(),
        deliveryFee: parsedDelivery,
        packagingFee: parsedPackaging,
        gstPercent: parsedGst,
        minOrderAmount: parsedMinOrder,
        upiId: trimmedUpi,
        upiQrImageUrl: upiQrImageUrl.trim(),
        paymentModes,
        gstin: cleanGstin,
        fssaiNumber: cleanFssai,
        receiptPaperSize,
        receiptFooterNote: receiptFooterNote.trim() || DEFAULT_RECEIPT_FOOTER_NOTE,
      },
      editingRestaurant?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restaurant-modal-title"
    >
      <div className="bg-white rounded-2xl border border-zinc-200/80 w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200/80 shrink-0 bg-white">
          <div>
            <h2 id="restaurant-modal-title" className="text-base font-bold text-zinc-900">
              {editingRestaurant ? 'Edit Fees & Branding' : 'Add New Restaurant'}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {editingRestaurant
                ? `Updating tenant ${editingRestaurant.id}`
                : 'Spin up an isolated storefront and owner panel in under 30 seconds.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-xl text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 inline-flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          id="restaurant-modal-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto max-h-[70vh] p-6 space-y-5"
        >
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="rest-name" className="block text-xs font-medium text-slate-700">
                Restaurant Name *
              </label>
              <input
                id="rest-name"
                type="text"
                required
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Dosa Darbar"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rest-slug" className="block text-xs font-medium text-slate-700">
                Storefront Slug *
              </label>
              <div className="flex items-center h-9 rounded-lg border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-slate-900/10 focus-within:border-slate-400">
                <span className="px-2.5 bg-slate-50 border-r border-slate-200 text-xs font-mono text-slate-500 h-full inline-flex items-center">
                  /r/
                </span>
                <input
                  id="rest-slug"
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setSlug(sanitizeSlug(e.target.value));
                  }}
                  placeholder="dosa-darbar"
                  className="flex-1 px-2.5 h-full text-xs font-mono text-slate-900 bg-white focus:outline-none min-w-0"
                />
              </div>
            </div>
          </div>

          {/* Subdomain & Custom Domain Routing */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-slate-600" />
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Subdomain &amp; Custom Domain Routing
                </h3>
                <p className="text-[11px] text-slate-500">
                  Optional branded hostnames that route directly to this restaurant storefront.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="rest-subdomain" className="block text-xs font-medium text-slate-700">
                  Subdomain (Optional)
                </label>
                <div className="flex items-center h-9 rounded-lg border border-slate-200 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-slate-900/10 focus-within:border-slate-400">
                  <input
                    id="rest-subdomain"
                    type="text"
                    value={subdomain}
                    onChange={(e) => setSubdomain(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                    placeholder="spice-route"
                    className="flex-1 px-2.5 h-full text-xs font-mono text-slate-900 bg-white focus:outline-none min-w-0"
                  />
                  <span className="px-2 bg-slate-50 border-l border-slate-200 text-[11px] font-mono text-slate-500 h-full inline-flex items-center shrink-0">
                    .{DEFAULT_PRIMARY_BASE_DOMAIN}
                  </span>
                </div>
                {subdomain.trim() ? (
                  (() => {
                    const check = validateSubdomain(subdomain);
                    return check.valid ? (
                      <p className="text-[11px] text-emerald-700 font-mono truncate">
                        Preview: https://{check.normalized}.{DEFAULT_PRIMARY_BASE_DOMAIN}
                      </p>
                    ) : (
                      <p className="text-[11px] text-red-600">{check.error}</p>
                    );
                  })()
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Path routing (/r/{slug || 'slug'}) stays active always.
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="rest-custom-domain" className="block text-xs font-medium text-slate-700">
                  Custom Domain (Optional)
                </label>
                <input
                  id="rest-custom-domain"
                  type="text"
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value.toLowerCase().trim())}
                  placeholder="order.spiceroute.in"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
                {customDomain.trim() && !validateCustomDomain(customDomain).valid ? (
                  <p className="text-[11px] text-red-600">
                    {validateCustomDomain(customDomain).error}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Hostname only (no https:// or trailing path).
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-blue-200/70 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-900">
              <Info className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                DNS setup: Point a CNAME record to{' '}
                <code className="font-mono font-semibold bg-white/80 px-1.5 py-0.5 rounded border border-blue-200/60">
                  {CUSTOM_DOMAIN_CNAME_TARGET}
                </code>{' '}
                at your domain registrar to activate a custom domain.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rest-tagline" className="block text-xs font-medium text-slate-700">
              Tagline
            </label>
            <input
              id="rest-tagline"
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Crispy ghee roast dosas & filter kaapi"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
            />
          </div>

          {/* Brand Color */}
          <div className="space-y-2">
            <label htmlFor="rest-color" className="block text-xs font-medium text-slate-700">
              Brand Color (Themes Customer Storefront)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {BRAND_SWATCHES.map((swatch) => {
                const selected = primaryColor.toUpperCase() === swatch.hex.toUpperCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => setPrimaryColor(swatch.hex)}
                    aria-label={`Select ${swatch.name} (${swatch.hex})`}
                    title={swatch.name}
                    className={`w-7 h-7 rounded-md border transition-transform ${
                      selected
                        ? 'ring-2 ring-offset-2 ring-slate-900 border-white scale-105'
                        : 'border-slate-200 hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                );
              })}
              <div className="flex items-center gap-2 ml-1">
                <input
                  type="color"
                  aria-label="Pick custom brand color"
                  value={isValidHexColor(primaryColor) ? primaryColor : '#C2410C'}
                  onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                  className="w-8 h-8 rounded cursor-pointer border border-slate-200 p-0.5 bg-white"
                />
                <input
                  id="rest-color"
                  type="text"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="w-24 h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <ImageUploadField
              label="Logo Image"
              value={logoUrl}
              onChange={setLogoUrl}
              placeholder="Paste logo URL or upload image"
              accentColor={isValidHexColor(primaryColor) ? primaryColor : '#C2410C'}
              cloudMode={cloudMode}
              onUploadFile={
                onUploadAsset
                  ? (file) =>
                      onUploadAsset(
                        file,
                        editingRestaurant?.id || 'onboarding',
                        'logos'
                      )
                  : undefined
              }
            />
            {editingRestaurant && (
              <ImageUploadField
                label="Banner Image"
                value={bannerUrl}
                onChange={setBannerUrl}
                placeholder="Paste banner URL or upload image"
                accentColor={isValidHexColor(primaryColor) ? primaryColor : '#C2410C'}
                cloudMode={cloudMode}
                onUploadFile={
                  onUploadAsset
                    ? (file) => onUploadAsset(file, editingRestaurant.id, 'banners')
                    : undefined
                }
              />
            )}
          </div>

          {/* Fees & GST */}
          <div className="pt-3 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-900 mb-3">
              Fees &amp; Indian GST Billing
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label htmlFor="rest-delivery" className="block text-xs text-slate-600">
                  Delivery Fee (₹)
                </label>
                <input
                  id="rest-delivery"
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="rest-packaging" className="block text-xs text-slate-600">
                  Packaging Fee (₹)
                </label>
                <input
                  id="rest-packaging"
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={packagingFee}
                  onChange={(e) => setPackagingFee(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="rest-gst" className="block text-xs text-slate-600">
                  GST (%)
                </label>
                <input
                  id="rest-gst"
                  type="number"
                  min="0"
                  max="28"
                  step="0.5"
                  required
                  value={gstPercent}
                  onChange={(e) => setGstPercent(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="rest-min-order" className="block text-xs text-slate-600">
                  Min Order (₹)
                </label>
                <input
                  id="rest-min-order"
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={minOrderAmount}
                  onChange={(e) => setMinOrderAmount(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>
          </div>

          {/* Zero-Fee UPI & Payment Modes */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <h3 className="text-xs font-semibold text-slate-900">
              Zero-Fee UPI QR &amp; Payment Modes
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => togglePaymentMode('upi_qr')}
                aria-pressed={paymentModes.upi_qr}
                className={`h-10 px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-between transition-colors ${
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
                className={`h-10 px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-between transition-colors ${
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
              <label htmlFor="rest-upi" className="block text-xs font-medium text-slate-700">
                Restaurant UPI ID (VPA)
              </label>
              <input
                id="rest-upi"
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
              placeholder="Optional PhonePe/GPay QR image URL or upload"
              accentColor={isValidHexColor(primaryColor) ? primaryColor : '#C2410C'}
              cloudMode={cloudMode}
              onUploadFile={
                onUploadAsset
                  ? (file) =>
                      onUploadAsset(
                        file,
                        editingRestaurant?.id || 'onboarding',
                        'upi-qr'
                      )
                  : undefined
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div className="space-y-1">
              <label htmlFor="rest-phone" className="block text-xs font-medium text-slate-700">
                Support Phone
              </label>
              <input
                id="rest-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98450 11223"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rest-address" className="block text-xs font-medium text-slate-700">
                Location / Address
              </label>
              <input
                id="rest-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Koramangala, Bengaluru"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>

          {/* Tax Invoice & Thermal Printer Settings */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              Tax Invoice &amp; Thermal Printer
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="rest-gstin" className="block text-xs font-medium text-slate-700">
                  GSTIN (Optional · 15 chars)
                </label>
                <input
                  id="rest-gstin"
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="09AAACS1234A1Z5"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono uppercase text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="rest-fssai" className="block text-xs font-medium text-slate-700">
                  FSSAI License No. (Optional · 14 digits)
                </label>
                <input
                  id="rest-fssai"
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
                  Thermal Paper Size
                </span>
                <div className="grid grid-cols-2 p-0.5 rounded-lg border border-slate-200 bg-slate-50">
                  {(['80mm', '58mm'] as const).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setReceiptPaperSize(size)}
                      aria-pressed={receiptPaperSize === size}
                      className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                        receiptPaperSize === size
                          ? 'bg-zinc-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="rest-receipt-footer" className="block text-xs font-medium text-slate-700">
                  Receipt Footer Note
                </label>
                <input
                  id="rest-receipt-footer"
                  type="text"
                  value={receiptFooterNote}
                  onChange={(e) => setReceiptFooterNote(e.target.value)}
                  placeholder={DEFAULT_RECEIPT_FOOTER_NOTE}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>
          </div>

        </form>

        <div className="shrink-0 border-t border-zinc-200/80 bg-zinc-50/90 px-6 py-4 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="restaurant-modal-form"
            className="h-10 px-5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 shadow-xs transition-colors"
          >
            {editingRestaurant ? 'Save Changes' : 'Create Restaurant'}
          </button>
        </div>
      </div>
    </div>
  );
}
