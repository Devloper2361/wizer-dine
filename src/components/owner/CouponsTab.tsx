'use client';

import React, { useState } from 'react';
import {
  Tag,
  Plus,
  Trash2,
  Copy,
  Check,
  X,
  Percent,
  IndianRupee,
  Power,
  Clock,
  Sparkles,
  Pencil,
  ShieldAlert,
} from 'lucide-react';
import { formatINR } from '@/src/lib/billing';
import {
  DAY_LABELS,
  formatHhmm12Hour,
  formatOfferBadge,
  getCouponLifecycleStatus,
  isValidHhmm,
  normalizeCouponCode,
} from '@/src/lib/couponsEngine';
import type {
  Coupon,
  CouponDiscountType,
  CouponLifecycleStatus,
  OrderType,
  Restaurant,
} from '@/src/types';

type OfferMode = 'manual' | 'auto' | 'happy_hour';

interface CouponsTabProps {
  restaurant: Restaurant;
  coupons: Coupon[];
  couponsAutoDiscountsEnabled?: boolean;
  onCreateCoupon: (input: {
    code: string;
    title?: string;
    description?: string;
    discountType: CouponDiscountType;
    value: number;
    maxDiscount?: number;
    minOrderAmount: number;
    isAutoApply?: boolean;
    isHappyHour?: boolean;
    happyHourStart?: string;
    happyHourEnd?: string;
    activeDays?: number[];
    applicableOrderTypes?: OrderType[];
    usageLimit?: number;
    startsAt?: string | null;
    expiresAt?: string | null;
    priority?: number;
    isActive: boolean;
  }) => void;
  onUpdateCoupon: (
    couponId: string,
    patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
  ) => void;
  onDeleteCoupon: (couponId: string) => void;
}

const LIFECYCLE_BADGE: Record<
  CouponLifecycleStatus,
  { label: string; className: string }
> = {
  live: {
    label: 'Live Now',
    className: 'border-emerald-200/80 bg-emerald-50 text-emerald-700',
  },
  happy_hour_waiting: {
    label: 'Happy Hour Waiting',
    className: 'border-amber-200/80 bg-amber-50 text-amber-800',
  },
  scheduled: {
    label: 'Scheduled',
    className: 'border-sky-200/80 bg-sky-50 text-sky-700',
  },
  limit_reached: {
    label: 'Limit Reached',
    className: 'border-rose-200/80 bg-rose-50 text-rose-700',
  },
  expired: {
    label: 'Expired',
    className: 'border-zinc-200 bg-zinc-100 text-zinc-500',
  },
  paused: {
    label: 'Paused',
    className: 'border-zinc-200/80 bg-zinc-100 text-zinc-600',
  },
};

export function CouponsTab({
  restaurant,
  coupons,
  couponsAutoDiscountsEnabled = true,
  onCreateCoupon,
  onUpdateCoupon,
  onDeleteCoupon,
}: CouponsTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [offerMode, setOfferMode] = useState<OfferMode>('manual');
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<CouponDiscountType>('percent');
  const [value, setValue] = useState('10');
  const [maxDiscount, setMaxDiscount] = useState('150');
  const [minOrderAmount, setMinOrderAmount] = useState('299');
  const [happyHourStart, setHappyHourStart] = useState('15:00');
  const [happyHourEnd, setHappyHourEnd] = useState('18:00');
  const [activeDays, setActiveDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [applicableOrderTypes, setApplicableOrderTypes] = useState<OrderType[]>([]);
  const [usageLimit, setUsageLimit] = useState('0');
  const [priority, setPriority] = useState('10');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Coupon | null>(null);

  const liveCount = coupons.filter((c) => getCouponLifecycleStatus(c) === 'live').length;
  const happyHourCount = coupons.filter((c) => c.isHappyHour).length;
  const autoCount = coupons.filter((c) => c.isAutoApply).length;

  const openCreateModal = () => {
    setEditingCoupon(null);
    setOfferMode('manual');
    setCode('');
    setTitle('');
    setDescription('');
    setDiscountType('percent');
    setValue('10');
    setMaxDiscount('150');
    setMinOrderAmount('299');
    setHappyHourStart('15:00');
    setHappyHourEnd('18:00');
    setActiveDays([0, 1, 2, 3, 4, 5, 6]);
    setApplicableOrderTypes([]);
    setUsageLimit('0');
    setPriority('10');
    setIsActive(true);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (coupon: Coupon) => {
    setEditingCoupon(coupon);
    setOfferMode(
      coupon.isHappyHour ? 'happy_hour' : coupon.isAutoApply ? 'auto' : 'manual'
    );
    setCode(coupon.code);
    setTitle(coupon.title ?? '');
    setDescription(coupon.description ?? '');
    setDiscountType(coupon.discountType);
    setValue(String(coupon.value));
    setMaxDiscount(String(coupon.maxDiscount ?? 0));
    setMinOrderAmount(String(coupon.minOrderAmount ?? 0));
    setHappyHourStart(coupon.happyHourStart || '15:00');
    setHappyHourEnd(coupon.happyHourEnd || '18:00');
    setActiveDays(
      Array.isArray(coupon.activeDays) && coupon.activeDays.length > 0
        ? coupon.activeDays
        : [0, 1, 2, 3, 4, 5, 6]
    );
    setApplicableOrderTypes(
      Array.isArray(coupon.applicableOrderTypes) ? coupon.applicableOrderTypes : []
    );
    setUsageLimit(String(coupon.usageLimit ?? 0));
    setPriority(String(coupon.priority ?? 0));
    setIsActive(coupon.isActive);
    setFormError('');
    setModalOpen(true);
  };

  const toggleDay = (day: number) => {
    setActiveDays((prev) =>
      prev.includes(day)
        ? prev.length > 1
          ? prev.filter((d) => d !== day)
          : prev
        : [...prev, day].sort((a, b) => a - b)
    );
  };

  const toggleOrderType = (type: OrderType) => {
    setApplicableOrderTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const handleCopy = (coupon: Coupon) => {
    try {
      navigator.clipboard?.writeText(coupon.code);
      setCopiedId(coupon.id);
      setTimeout(() => setCopiedId((curr) => (curr === coupon.id ? null : curr)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCode = normalizeCouponCode(code);
    const numValue = Number(value);
    const numMax = Math.max(0, Number(maxDiscount) || 0);
    const numMin = Number(minOrderAmount);
    const numLimit = Math.max(0, Math.floor(Number(usageLimit) || 0));
    const numPriority = Math.floor(Number(priority) || 0);

    if (cleanedCode.length < 3) {
      setFormError('Code must be at least 3 letters/numbers (e.g. WELCOME10).');
      return;
    }
    const isDup = coupons.some(
      (c) =>
        normalizeCouponCode(c.code) === cleanedCode &&
        (!editingCoupon || c.id !== editingCoupon.id)
    );
    if (isDup) {
      setFormError(`Code "${cleanedCode}" already exists for ${restaurant.name}.`);
      return;
    }
    if (!Number.isFinite(numValue) || numValue <= 0) {
      setFormError('Enter a valid discount value greater than 0.');
      return;
    }
    if (discountType === 'percent' && numValue > 100) {
      setFormError('Percentage discount cannot exceed 100%.');
      return;
    }
    if (!Number.isFinite(numMin) || numMin < 0) {
      setFormError('Minimum order amount must be ₹0 or higher.');
      return;
    }
    if (offerMode === 'happy_hour' && (!isValidHhmm(happyHourStart) || !isValidHhmm(happyHourEnd))) {
      setFormError('Enter valid 24-hour HH:MM start & end times (IST).');
      return;
    }

    const payload = {
      code: cleanedCode,
      title: title.trim(),
      description: description.trim(),
      discountType,
      value: numValue,
      maxDiscount: discountType === 'percent' ? numMax : 0,
      minOrderAmount: numMin,
      isAutoApply: offerMode === 'auto' || offerMode === 'happy_hour',
      isHappyHour: offerMode === 'happy_hour',
      happyHourStart: offerMode === 'happy_hour' ? happyHourStart : '',
      happyHourEnd: offerMode === 'happy_hour' ? happyHourEnd : '',
      activeDays,
      applicableOrderTypes,
      usageLimit: numLimit,
      priority: numPriority,
      isActive,
    };

    if (editingCoupon) {
      onUpdateCoupon(editingCoupon.id, payload);
    } else {
      onCreateCoupon(payload);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Soft-Disabled Preservation Notice */}
      {!couponsAutoDiscountsEnabled && (
        <div
          data-testid="coupons-soft-disabled-banner"
          className="rounded-2xl border border-amber-200/90 bg-amber-50/90 p-4 flex items-start gap-3"
        >
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 space-y-1">
            <p className="font-bold">
              Smart Coupons, Happy Hours &amp; Auto-Discounts is currently OFF for {restaurant.name}
            </p>
            <p className="leading-relaxed text-amber-800">
              All {coupons.length} saved promo codes, Happy Hour schedules, auto-discount rules, and
              redemption counts are safely preserved below. Customers cannot apply discounts until
              a Super Admin re-enables this module, and normal orders continue uninterrupted.
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-zinc-900">
            Smart Coupons, Happy Hours &amp; Auto-Discounts · {restaurant.name}
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
            {liveCount} live · {autoCount} auto-apply · {happyHourCount} happy hours · IST timezone (Asia/Kolkata)
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          disabled={!couponsAutoDiscountsEnabled}
          data-testid="open-create-coupon-button"
          className="h-10 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap self-start sm:self-auto shadow-xs transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Create Offer
        </button>
      </div>

      {/* Empty state or Coupons Grid */}
      {coupons.length === 0 ? (
        <div className="bg-white border border-zinc-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl py-16 px-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-3">
            <Tag className="w-5 h-5 text-zinc-400" />
          </div>
          <p className="text-sm font-semibold text-zinc-900">No offers configured yet</p>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto leading-relaxed">
            Create manual promo codes, minimum-cart auto-discounts, or scheduled IST Happy Hours
            for {restaurant.name}.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            disabled={!couponsAutoDiscountsEnabled}
            className="mt-4 h-9 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-45"
          >
            Create First Offer
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {coupons.map((coupon) => {
            const lifecycle = getCouponLifecycleStatus(coupon);
            const badge = LIFECYCLE_BADGE[lifecycle];
            const usageCount = Math.max(0, Number(coupon.usageCount ?? 0));
            const usageCap = Math.max(0, Number(coupon.usageLimit ?? 0));
            const usagePct = usageCap > 0 ? Math.min(100, Math.round((usageCount / usageCap) * 100)) : 0;

            return (
              <article
                key={coupon.id}
                data-testid={`coupon-card-${coupon.code}`}
                className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] flex flex-col gap-3.5 transition-all hover:shadow-[0_6px_22px_rgba(0,0,0,0.06)]"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-sm font-bold tracking-wide text-zinc-900">
                        {coupon.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(coupon)}
                        aria-label={`Copy coupon code ${coupon.code}`}
                        className="p-1 rounded-md text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
                      >
                        {copiedId === coupon.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {coupon.isHappyHour ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200/80 text-[10px] font-bold text-amber-800">
                          <Clock className="w-2.5 h-2.5" />
                          Happy Hour
                        </span>
                      ) : coupon.isAutoApply ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200/80 text-[10px] font-bold text-emerald-800">
                          <Sparkles className="w-2.5 h-2.5" />
                          Auto-Apply
                        </span>
                      ) : null}
                    </div>
                    <div className="text-base font-bold text-zinc-900 tabular-nums mt-1">
                      {formatOfferBadge(coupon)}
                    </div>
                    {coupon.title && (
                      <p className="text-xs font-medium text-zinc-700 mt-0.5 truncate">
                        {coupon.title}
                      </p>
                    )}
                    <p className="text-[11px] text-zinc-500 tabular-nums mt-0.5">
                      {coupon.minOrderAmount > 0
                        ? `Min cart ${formatINR(coupon.minOrderAmount)}`
                        : 'No minimum order'}
                      {coupon.applicableOrderTypes && coupon.applicableOrderTypes.length > 0
                        ? ` · ${coupon.applicableOrderTypes.map((t) => (t === 'dine_in' ? 'Dine-In' : t === 'pickup' ? 'Pickup' : 'Delivery')).join(', ')}`
                        : ' · All channels'}
                    </p>
                    {coupon.isHappyHour && coupon.happyHourStart && coupon.happyHourEnd && (
                      <p className="text-[11px] font-mono text-amber-800 mt-1">
                        {formatHhmm12Hour(coupon.happyHourStart)}–{formatHhmm12Hour(coupon.happyHourEnd)} IST
                      </p>
                    )}
                  </div>

                  <span
                    data-testid={`coupon-status-${coupon.code}`}
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 whitespace-nowrap ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>

                {/* Usage Meter */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-zinc-500 tabular-nums">
                    <span>Used {usageCount} {usageCap > 0 ? `/ ${usageCap}` : 'times'}</span>
                    <span>{usageCap > 0 ? `${usagePct}%` : 'Unlimited'}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        usageCap > 0 && usagePct >= 90 ? 'bg-rose-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: usageCap > 0 ? `${usagePct}%` : usageCount > 0 ? '25%' : '0%' }}
                    />
                  </div>
                </div>

                <div className="pt-2.5 border-t border-zinc-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={!couponsAutoDiscountsEnabled}
                    onClick={() =>
                      onUpdateCoupon(coupon.id, { isActive: !coupon.isActive })
                    }
                    data-testid={`toggle-coupon-${coupon.code}`}
                    className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                      coupon.isActive
                        ? 'border-zinc-200/80 bg-white text-zinc-700 hover:bg-zinc-50'
                        : 'border-emerald-200/80 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    <Power className="w-3 h-3" />
                    {coupon.isActive ? 'Pause' : 'Activate'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!couponsAutoDiscountsEnabled}
                      onClick={() => openEditModal(coupon)}
                      aria-label={`Edit offer ${coupon.code}`}
                      data-testid={`edit-coupon-${coupon.code}`}
                      className="h-8 w-8 rounded-lg border border-zinc-200/80 bg-white text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 disabled:opacity-45 inline-flex items-center justify-center transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!couponsAutoDiscountsEnabled}
                      onClick={() => setDeleteTarget(coupon)}
                      aria-label={`Delete coupon ${coupon.code}`}
                      data-testid={`delete-coupon-${coupon.code}`}
                      className="h-8 w-8 rounded-lg border border-zinc-200/80 bg-white text-zinc-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-45 inline-flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Offer Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-coupon-title"
        >
          <div className="bg-white rounded-2xl border border-zinc-200/80 w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200/80 flex items-center justify-between gap-2 shrink-0 bg-white">
              <div>
                <h2 id="create-coupon-title" className="text-base font-bold text-zinc-900">
                  {editingCoupon ? `Edit Offer · ${editingCoupon.code}` : 'Create Smart Offer'}
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Scoped to {restaurant.name} · Scheduled times use IST (UTC+5:30)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close coupon modal"
                className="w-9 h-9 rounded-xl text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 inline-flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              id="coupon-modal-form"
              onSubmit={handleSubmit}
              className="flex-1 overflow-y-auto max-h-[70vh] p-6 space-y-4"
            >
              {formError && (
                <div className="px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700">
                  {formError}
                </div>
              )}

              {/* Offer Mode */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-zinc-700">Offer Mode</span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100">
                  {(
                    [
                      ['manual', 'Manual Code'],
                      ['auto', 'Auto-Apply'],
                      ['happy_hour', 'Happy Hour'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOfferMode(key)}
                      className={`h-9 rounded-lg text-xs font-semibold transition-all ${
                        offerMode === key
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="coupon-code" className="block text-xs font-semibold text-zinc-700">
                    Code / Identifier *
                  </label>
                  <input
                    id="coupon-code"
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="e.g. WELCOME20"
                    maxLength={24}
                    data-testid="coupon-code-input"
                    className="w-full h-10 px-3.5 rounded-xl border border-zinc-200/80 text-sm font-mono uppercase text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="coupon-title" className="block text-xs font-semibold text-zinc-700">
                    Display Title
                  </label>
                  <input
                    id="coupon-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Evening Happy Hour"
                    maxLength={80}
                    className="w-full h-10 px-3.5 rounded-xl border border-zinc-200/80 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="coupon-desc" className="block text-xs font-semibold text-zinc-700">
                  Short Description
                </label>
                <input
                  id="coupon-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Shown on storefront offers banner"
                  maxLength={200}
                  className="w-full h-10 px-3.5 rounded-xl border border-zinc-200/80 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-zinc-700">Discount Type</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100">
                  <button
                    type="button"
                    onClick={() => setDiscountType('percent')}
                    className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                      discountType === 'percent'
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600'
                    }`}
                  >
                    <Percent className="w-3.5 h-3.5" />
                    Percentage
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountType('flat')}
                    className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                      discountType === 'flat'
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600'
                    }`}
                  >
                    <IndianRupee className="w-3.5 h-3.5" />
                    Flat ₹ Off
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="coupon-value" className="block text-xs font-semibold text-zinc-700">
                    {discountType === 'percent' ? 'Discount (%)' : 'Discount (₹)'} *
                  </label>
                  <input
                    id="coupon-value"
                    type="number"
                    min="1"
                    max={discountType === 'percent' ? '100' : undefined}
                    step="0.01"
                    required
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    data-testid="coupon-value-input"
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200/80 text-sm font-mono tabular-nums text-zinc-900"
                  />
                </div>
                {discountType === 'percent' && (
                  <div className="space-y-1.5">
                    <label htmlFor="coupon-max" className="block text-xs font-semibold text-zinc-700">
                      Max Cap (₹)
                    </label>
                    <input
                      id="coupon-max"
                      type="number"
                      min="0"
                      step="1"
                      value={maxDiscount}
                      onChange={(e) => setMaxDiscount(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-200/80 text-sm font-mono tabular-nums text-zinc-900"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="coupon-min" className="block text-xs font-semibold text-zinc-700">
                    Min Cart (₹)
                  </label>
                  <input
                    id="coupon-min"
                    type="number"
                    min="0"
                    step="1"
                    value={minOrderAmount}
                    onChange={(e) => setMinOrderAmount(e.target.value)}
                    data-testid="coupon-min-input"
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200/80 text-sm font-mono tabular-nums text-zinc-900"
                  />
                </div>
              </div>

              {offerMode === 'happy_hour' && (
                <div className="p-3.5 rounded-xl border border-amber-200/80 bg-amber-50/60 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="hh-start" className="block text-[11px] font-semibold text-amber-900">
                        Start Time (IST 24h)
                      </label>
                      <input
                        id="hh-start"
                        type="time"
                        value={happyHourStart}
                        onChange={(e) => setHappyHourStart(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg border border-amber-200 bg-white text-xs font-mono text-zinc-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="hh-end" className="block text-[11px] font-semibold text-amber-900">
                        End Time (IST 24h)
                      </label>
                      <input
                        id="hh-end"
                        type="time"
                        value={happyHourEnd}
                        onChange={(e) => setHappyHourEnd(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg border border-amber-200 bg-white text-xs font-mono text-zinc-900"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="block text-[11px] font-semibold text-amber-900">Active Days</span>
                    <div className="flex flex-wrap gap-1.5">
                      {DAY_LABELS.map((lbl, idx) => (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() => toggleDay(idx)}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                            activeDays.includes(idx)
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-zinc-600 border-zinc-200'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-zinc-700">
                  Order Channels (leave unselected for all)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['delivery', 'Delivery'],
                      ['pickup', 'Pickup'],
                      ['dine_in', 'Dine-In'],
                    ] as const
                  ).map(([type, label]) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => toggleOrderType(type)}
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                        applicableOrderTypes.includes(type)
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-white text-zinc-600 border-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="coupon-limit" className="block text-xs font-semibold text-zinc-700">
                    Usage Limit (0 = unlimited)
                  </label>
                  <input
                    id="coupon-limit"
                    type="number"
                    min="0"
                    step="1"
                    value={usageLimit}
                    onChange={(e) => setUsageLimit(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200/80 text-sm font-mono tabular-nums text-zinc-900"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="coupon-priority" className="block text-xs font-semibold text-zinc-700">
                    Priority (higher wins ties)
                  </label>
                  <input
                    id="coupon-priority"
                    type="number"
                    min="-100"
                    max="1000"
                    step="1"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200/80 text-sm font-mono tabular-nums text-zinc-900"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-zinc-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                />
                Activate immediately on storefront &amp; checkout
              </label>
            </form>

            <div className="shrink-0 border-t border-zinc-200/80 bg-zinc-50/90 px-6 py-4 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-10 px-4 rounded-xl border border-zinc-200/80 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="coupon-modal-form"
                data-testid="submit-create-coupon-button"
                className="h-10 px-5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 shadow-xs transition-colors"
              >
                {editingCoupon ? 'Save Changes' : 'Save Offer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-zinc-200/80 max-w-sm w-full p-5 shadow-2xl space-y-4">
            <div>
              <h2 className="text-base font-bold text-zinc-900">
                Delete offer {deleteTarget.code}?
              </h2>
              <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
                Customers will no longer be able to use this offer at {restaurant.name}.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-3.5 rounded-xl border border-zinc-200/80 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteCoupon(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="h-9 px-3.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
