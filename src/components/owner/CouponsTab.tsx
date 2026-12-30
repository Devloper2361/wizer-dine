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
} from 'lucide-react';
import { formatINR } from '@/src/lib/billing';
import { formatCouponLabel, normalizeCouponCode } from '@/src/lib/growth';
import type { Coupon, CouponDiscountType, Restaurant } from '@/src/types';

interface CouponsTabProps {
  restaurant: Restaurant;
  coupons: Coupon[];
  onCreateCoupon: (input: {
    code: string;
    discountType: CouponDiscountType;
    value: number;
    minOrderAmount: number;
    isActive: boolean;
  }) => void;
  onUpdateCoupon: (
    couponId: string,
    patch: Partial<Omit<Coupon, 'id' | 'restaurantId' | 'createdAt'>>
  ) => void;
  onDeleteCoupon: (couponId: string) => void;
}

export function CouponsTab({
  restaurant,
  coupons,
  onCreateCoupon,
  onUpdateCoupon,
  onDeleteCoupon,
}: CouponsTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<CouponDiscountType>('percent');
  const [value, setValue] = useState('10');
  const [minOrderAmount, setMinOrderAmount] = useState('299');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Coupon | null>(null);

  const activeCount = coupons.filter((c) => c.isActive).length;

  const openCreateModal = () => {
    setCode('');
    setDiscountType('percent');
    setValue('10');
    setMinOrderAmount('299');
    setIsActive(true);
    setFormError('');
    setModalOpen(true);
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
    const numMin = Number(minOrderAmount);

    if (cleanedCode.length < 3) {
      setFormError('Promo code must be at least 3 letters/numbers (e.g. WELCOME10).');
      return;
    }
    if (coupons.some((c) => normalizeCouponCode(c.code) === cleanedCode)) {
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

    onCreateCoupon({
      code: cleanedCode,
      discountType,
      value: numValue,
      minOrderAmount: numMin,
      isActive,
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-zinc-900">
            Coupons &amp; Offers · {restaurant.name}
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
            {activeCount} active of {coupons.length} promo {coupons.length === 1 ? 'code' : 'codes'} · Strictly scoped to{' '}
            <code className="font-mono text-zinc-700">{restaurant.id}</code>
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          data-testid="open-create-coupon-button"
          className="h-10 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5 whitespace-nowrap self-start sm:self-auto shadow-xs transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Create Promo Code
        </button>
      </div>

      {/* Empty state or Coupons Grid */}
      {coupons.length === 0 ? (
        <div className="bg-white border border-zinc-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] rounded-2xl py-16 px-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-3">
            <Tag className="w-5 h-5 text-zinc-400" />
          </div>
          <p className="text-sm font-semibold text-zinc-900">No promo codes yet</p>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto leading-relaxed">
            Create flat ₹ or percentage coupons for {restaurant.name} to boost repeat direct
            orders at checkout.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 h-9 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800"
          >
            Create First Coupon
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {coupons.map((coupon) => (
            <article
              key={coupon.id}
              data-testid={`coupon-card-${coupon.code}`}
              className="bg-white border border-zinc-200/70 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] flex flex-col gap-4 transition-all hover:shadow-[0_6px_22px_rgba(0,0,0,0.06)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-2">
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
                  </div>
                  <div className="text-lg font-bold text-zinc-900 tabular-nums mt-1">
                    {formatCouponLabel(coupon)}
                  </div>
                  <p className="text-xs text-zinc-500 tabular-nums mt-0.5">
                    {coupon.minOrderAmount > 0
                      ? `Min order ${formatINR(coupon.minOrderAmount)}`
                      : 'No minimum order value'}
                  </p>
                </div>

                <span
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${
                    coupon.isActive
                      ? 'border-emerald-200/80 bg-emerald-50 text-emerald-700'
                      : 'border-zinc-200/80 bg-zinc-100 text-zinc-600'
                  }`}
                >
                  {coupon.isActive ? 'Active' : 'Paused'}
                </span>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCoupon(coupon.id, { isActive: !coupon.isActive })
                  }
                  data-testid={`toggle-coupon-${coupon.code}`}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    coupon.isActive
                      ? 'border-zinc-200/80 bg-white text-zinc-700 hover:bg-zinc-50'
                      : 'border-emerald-200/80 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  <Power className="w-3 h-3" />
                  {coupon.isActive ? 'Pause' : 'Activate'}
                </button>

                <button
                  type="button"
                  onClick={() => setDeleteTarget(coupon)}
                  aria-label={`Delete coupon ${coupon.code}`}
                  data-testid={`delete-coupon-${coupon.code}`}
                  className="h-8 w-8 rounded-lg border border-zinc-200/80 bg-white text-zinc-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 inline-flex items-center justify-center transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create Coupon Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-coupon-title"
        >
          <div className="bg-white rounded-2xl border border-zinc-200/80 w-full max-w-md max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200/80 flex items-center justify-between gap-2 shrink-0 bg-white">
              <div>
                <h2 id="create-coupon-title" className="text-base font-bold text-zinc-900">
                  Create Promo Code
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Scoped to {restaurant.name}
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

              <div className="space-y-1.5">
                <label htmlFor="coupon-code" className="block text-xs font-semibold text-zinc-700">
                  Coupon Code *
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

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="coupon-value" className="block text-xs font-semibold text-zinc-700">
                    {discountType === 'percent' ? 'Discount (%)' : 'Discount (₹)'} *
                  </label>
                  <input
                    id="coupon-value"
                    type="number"
                    min="1"
                    max={discountType === 'percent' ? '100' : undefined}
                    step="1"
                    required
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    data-testid="coupon-value-input"
                    className="w-full h-10 px-3.5 rounded-xl border border-zinc-200/80 text-sm font-mono tabular-nums text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="coupon-min" className="block text-xs font-semibold text-zinc-700">
                    Min Order (₹)
                  </label>
                  <input
                    id="coupon-min"
                    type="number"
                    min="0"
                    step="1"
                    value={minOrderAmount}
                    onChange={(e) => setMinOrderAmount(e.target.value)}
                    data-testid="coupon-min-input"
                    className="w-full h-10 px-3.5 rounded-xl border border-zinc-200/80 text-sm font-mono tabular-nums text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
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
                Activate immediately on checkout storefront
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
                Save Coupon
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
                Delete coupon {deleteTarget.code}?
              </h2>
              <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
                Customers will no longer be able to apply this offer at {restaurant.name}.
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
