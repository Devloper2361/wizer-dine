'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { BillingStatus, Restaurant } from '@/src/types';

interface BillingStatusModalProps {
  restaurant: Restaurant;
  saving?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (payload: { billingStatus: BillingStatus; reason: string }) => void;
}

const STATUS_OPTIONS: Array<{
  value: BillingStatus;
  label: string;
  description: string;
  activeClass: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    value: 'active',
    label: 'Active',
    description: 'Full POS, Owner Panel, and online storefront ordering enabled.',
    activeClass: 'border-emerald-500 bg-emerald-50/70 text-emerald-950',
    icon: CheckCircle2,
  },
  {
    value: 'past_due',
    label: 'Past Due (Grace Period)',
    description:
      'Keeps POS and ordering live while showing a payment reminder strip in Owner Panel.',
    activeClass: 'border-amber-500 bg-amber-50/80 text-amber-950',
    icon: Clock,
  },
  {
    value: 'suspended',
    label: 'Suspended (Soft-Lock)',
    description:
      'Immediately pauses public ordering & feedback and locks Owner Panel. Zero data is deleted.',
    activeClass: 'border-rose-500 bg-rose-50/80 text-rose-950',
    icon: Ban,
  },
];

export default function BillingStatusModal({
  restaurant,
  saving = false,
  error = null,
  onClose,
  onSubmit,
}: BillingStatusModalProps) {
  const [selectedStatus, setSelectedStatus] = useState<BillingStatus>(
    restaurant.billingStatus ?? 'active'
  );
  const [reason, setReason] = useState<string>(restaurant.suspendedReason ?? '');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanReason = reason.trim();
    if (selectedStatus === 'suspended' && !cleanReason) {
      setLocalError('A reason is required before suspending a restaurant.');
      return;
    }
    setLocalError(null);
    onSubmit({ billingStatus: selectedStatus, reason: cleanReason });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="billing-status-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="flex flex-col w-full max-w-lg max-h-[88vh] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
      >
        {/* Fixed Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="billing-status-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                Billing Status & Kill-Switch
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {restaurant.name} ({restaurant.slug})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 transition cursor-pointer"
            aria-label="Close billing status modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Account Status
            </label>
            {STATUS_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = selectedStatus === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setSelectedStatus(opt.value);
                    setLocalError(null);
                  }}
                  className={`w-full text-left rounded-xl border p-3.5 transition flex items-start gap-3 cursor-pointer ${
                    isSelected
                      ? opt.activeClass
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{opt.label}</div>
                    <p className="text-xs opacity-85 mt-0.5 leading-relaxed">
                      {opt.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="billing-reason-input"
              className="flex items-center justify-between text-xs font-semibold text-slate-700"
            >
              <span>
                Audit Reason{' '}
                {selectedStatus === 'suspended' ? (
                  <span className="text-rose-600">* (required)</span>
                ) : (
                  <span className="text-slate-400 font-normal">(optional)</span>
                )}
              </span>
              <span className="text-[11px] font-normal text-slate-400">
                {reason.length}/400
              </span>
            </label>
            <textarea
              id="billing-reason-input"
              rows={3}
              maxLength={400}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder={
                selectedStatus === 'suspended'
                  ? 'e.g., Invoice #TD-2026-104 overdue by 15 days'
                  : selectedStatus === 'past_due'
                    ? 'e.g., Auto-debit failed; grace period until Friday'
                    : 'e.g., Payment received via NEFT'
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
            {selectedStatus === 'suspended' ? (
              <p className="flex items-start gap-1.5 text-[11px] text-rose-700">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>
                  Shown to the restaurant owner inside Owner Panel only — diners see a
                  generic &ldquo;Online Ordering Temporarily Paused&rdquo; message.
                </span>
              </p>
            ) : null}
          </div>

          {localError || error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {localError || error}
            </div>
          ) : null}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-200 bg-slate-50/80">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-60 ${
              selectedStatus === 'suspended'
                ? 'bg-rose-600 hover:bg-rose-700'
                : selectedStatus === 'past_due'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {saving
              ? 'Saving…'
              : selectedStatus === 'suspended'
                ? 'Suspend Account'
                : selectedStatus === 'past_due'
                  ? 'Mark Past Due'
                  : 'Set Active'}
          </button>
        </div>
      </form>
    </div>
  );
}
