'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  X,
  Phone,
  ShoppingBag,
  IndianRupee,
  Gift,
  Heart,
  MapPin,
  Star,
  Tag,
  Plus,
  Save,
  ShieldCheck,
  ShieldOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send,
} from 'lucide-react';
import { formatINR, formatOrderDate } from '@/src/lib/billing';
import { RFM_SEGMENT_META } from '@/src/lib/crmEngine';
import { dataService } from '@/src/services/dataService';
import type { Customer360Profile, OrderType } from '@/src/types';

interface Customer360DrawerProps {
  open: boolean;
  restaurantId: string;
  restaurantName: string;
  customerPhone: string | null;
  loyaltyWalletEnabled?: boolean;
  onClose: () => void;
  onProfileUpdated?: () => void;
}

export function Customer360Drawer({
  open,
  restaurantId,
  restaurantName,
  customerPhone,
  loyaltyWalletEnabled = true,
  onClose,
  onProfileUpdated,
}: Customer360DrawerProps) {
  const [data, setData] = useState<Customer360Profile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tagsDraft, setTagsDraft] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [optInDraft, setOptInDraft] = useState(false);
  const [preferredTypeDraft, setPreferredTypeDraft] = useState<OrderType | ''>('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  useEffect(() => {
    if (!open || !customerPhone) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      setSaveMessage('');
      try {
        const res = await dataService.fetchCustomer360(restaurantId, customerPhone);
        if (!active) return;
        setData(res);
        setTagsDraft(res.customer.tags ?? []);
        setNotesDraft(res.customer.notes ?? '');
        setOptInDraft(Boolean(res.customer.whatsappOptIn));
        setPreferredTypeDraft(res.customer.preferredOrderType ?? '');
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load customer profile.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [open, restaurantId, customerPhone]);

  const handleAddTag = () => {
    const clean = newTag.trim().slice(0, 32);
    if (!clean) return;
    if (tagsDraft.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setNewTag('');
      return;
    }
    if (tagsDraft.length >= 12) return;
    setTagsDraft((prev) => [...prev, clean]);
    setNewTag('');
  };

  const handleRemoveTag = (tag: string) => {
    setTagsDraft((prev) => prev.filter((t) => t !== tag));
  };

  const handleSave = async () => {
    if (!customerPhone) return;
    setSaving(true);
    setError('');
    setSaveMessage('');
    try {
      await dataService.updateCustomerCrmProfile(restaurantId, customerPhone, {
        tags: tagsDraft,
        notes: notesDraft,
        whatsappOptIn: optInDraft,
        preferredOrderType: preferredTypeDraft || null,
      });
      const refreshed = await dataService.fetchCustomer360(restaurantId, customerPhone);
      setData(refreshed);
      setSaveMessage('CRM profile saved.');
      onProfileUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save CRM profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          data-testid="customer-360-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Customer 360 profile"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-zinc-950/50 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="relative w-full max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-zinc-200/80 flex items-center justify-between gap-3 bg-zinc-50/70">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-zinc-900 truncate">
                    {data?.customer.name || 'Customer 360'}
                  </h3>
                  {data && (
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded-md border ${
                        RFM_SEGMENT_META[data.customer.segment].badgeClass
                      }`}
                    >
                      {RFM_SEGMENT_META[data.customer.segment].label}
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500 mt-0.5 flex items-center gap-1.5 font-mono tabular-nums">
                  <Phone className="w-3 h-3" />
                  {customerPhone} · {restaurantName}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Customer 360 drawer"
                className="w-8 h-8 rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 inline-flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {loading && (
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-zinc-500 text-xs">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Loading diner timeline...
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {saveMessage && (
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{saveMessage}</span>
                </div>
              )}

              {!loading && data && (
                <>
                  {/* Stats */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                      <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                        <ShoppingBag className="w-3 h-3" /> Orders
                      </div>
                      <div className="text-lg font-bold text-zinc-900 tabular-nums mt-1">
                        {data.customer.totalOrders}
                      </div>
                    </div>
                    <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                      <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                        <IndianRupee className="w-3 h-3" /> Total Spent
                      </div>
                      <div className="text-lg font-bold text-zinc-900 tabular-nums mt-1">
                        {formatINR(data.customer.totalSpent)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                      <div className="text-[11px] text-zinc-500">Avg Order</div>
                      <div className="text-lg font-bold text-zinc-900 tabular-nums mt-1">
                        {formatINR(data.customer.averageOrderValue)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-zinc-200/80 bg-emerald-50/70 p-3">
                      <div className="text-[11px] text-emerald-700 flex items-center gap-1">
                        <Gift className="w-3 h-3" /> Wallet
                      </div>
                      <div className="text-lg font-bold text-emerald-900 tabular-nums mt-1">
                        {loyaltyWalletEnabled ? formatINR(data.customer.loyaltyBalance) : 'Paused'}
                      </div>
                    </div>
                  </div>

                  {/* CRM Editable Profile */}
                  <section className="rounded-2xl border border-zinc-200/80 p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-700">
                        CRM Profile &amp; DPDP Consent
                      </h4>
                      <button
                        type="button"
                        onClick={() => setOptInDraft((prev) => !prev)}
                        data-testid="c360-optin-toggle"
                        className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          optInDraft
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-zinc-300 bg-zinc-100 text-zinc-700'
                        }`}
                      >
                        {optInDraft ? (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        ) : (
                          <ShieldOff className="w-3.5 h-3.5" />
                        )}
                        {optInDraft ? 'WhatsApp Opted In' : 'Opted Out'}
                      </button>
                    </div>

                    {/* Tags */}
                    <div className="space-y-2">
                      <label className="text-[11px] font-semibold text-zinc-600 flex items-center gap-1">
                        <Tag className="w-3 h-3" /> Diner Tags
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {tagsDraft.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 text-[11px] font-medium text-zinc-800"
                          >
                            {tag}
                            <button
                              type="button"
                              onClick={() => handleRemoveTag(tag)}
                              aria-label={`Remove ${tag}`}
                              className="text-zinc-500 hover:text-zinc-900"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}
                        {tagsDraft.length === 0 && (
                          <span className="text-[11px] text-zinc-400">No tags yet.</span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newTag}
                          onChange={(e) => setNewTag(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddTag();
                            }
                          }}
                          placeholder="Add tag (e.g. Jain Food, VIP)"
                          className="flex-1 h-8 px-3 rounded-lg border border-zinc-200 text-xs text-zinc-900"
                        />
                        <button
                          type="button"
                          onClick={handleAddTag}
                          className="h-8 px-3 rounded-lg border border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add
                        </button>
                      </div>
                    </div>

                    {/* Preferred Order Type */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="c360-preferred-channel"
                        className="text-[11px] font-semibold text-zinc-600"
                      >
                        Preferred Channel
                      </label>
                      <select
                        id="c360-preferred-channel"
                        value={preferredTypeDraft}
                        onChange={(e) => setPreferredTypeDraft(e.target.value as OrderType | '')}
                        className="w-full h-8 px-3 rounded-lg border border-zinc-200 bg-white text-xs text-zinc-900"
                      >
                        <option value="">Not specified</option>
                        <option value="delivery">Delivery</option>
                        <option value="pickup">Pickup / Takeaway</option>
                        <option value="dine_in">Dine-In (QR)</option>
                      </select>
                    </div>

                    {/* Staff Notes */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="c360-notes"
                        className="text-[11px] font-semibold text-zinc-600"
                      >
                        Manager Notes (private)
                      </label>
                      <textarea
                        id="c360-notes"
                        value={notesDraft}
                        onChange={(e) => setNotesDraft(e.target.value)}
                        rows={3}
                        maxLength={1000}
                        placeholder="Allergies, seating preference, invoice instructions..."
                        className="w-full p-3 rounded-lg border border-zinc-200 text-xs text-zinc-900 resize-none"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={saving}
                      data-testid="c360-save-button"
                      className="h-9 px-4 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      {saving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Save Profile
                    </button>
                  </section>

                  {/* Favourites & Addresses */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-zinc-200/80 p-3.5 space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-zinc-600 flex items-center gap-1">
                        <Heart className="w-3 h-3 text-rose-500" /> Favourites ({data.favoriteItems.length})
                      </div>
                      {data.favoriteItems.length === 0 ? (
                        <p className="text-[11px] text-zinc-400">No favourite dishes saved.</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs">
                          {data.favoriteItems.map((fav) => (
                            <li key={fav.menuItemId} className="flex justify-between gap-2">
                              <span className="truncate text-zinc-800">{fav.name}</span>
                              <span className="font-semibold tabular-nums text-zinc-900 shrink-0">
                                {formatINR(fav.price)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl border border-zinc-200/80 p-3.5 space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-zinc-600 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-sky-600" /> Addresses ({data.savedAddresses.length})
                      </div>
                      {data.savedAddresses.length === 0 ? (
                        <p className="text-[11px] text-zinc-400">No saved delivery addresses.</p>
                      ) : (
                        <ul className="space-y-2 text-[11px]">
                          {data.savedAddresses.map((addr) => (
                            <li key={addr.id} className="text-zinc-700 leading-snug">
                              <span className="font-semibold text-zinc-900">{addr.label}:</span>{' '}
                              {addr.addressLine}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {/* Order History */}
                  <section className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-700">
                      Order History ({data.orders.length})
                    </h4>
                    {data.orders.length === 0 ? (
                      <p className="text-xs text-zinc-400">No past orders for this phone number.</p>
                    ) : (
                      <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 overflow-hidden">
                        {data.orders.slice(0, 10).map((order) => (
                          <div key={order.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <div className="font-mono font-semibold text-zinc-900">
                                {order.id}{' '}
                                <span className="font-sans font-normal text-zinc-400">
                                  · {formatOrderDate(order.createdAt)}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 truncate">
                                {order.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-bold text-zinc-900 tabular-nums">
                                {formatINR(order.grandTotal)}
                              </div>
                              <div className="text-[10px] uppercase tracking-wide text-zinc-500">
                                {order.status}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Feedback & Campaign Touchpoints */}
                  {(data.feedback.length > 0 || data.campaigns.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {data.feedback.length > 0 && (
                        <div className="rounded-xl border border-zinc-200/80 p-3.5 space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-zinc-600 flex items-center gap-1">
                            <Star className="w-3 h-3 text-amber-500" /> Ratings ({data.feedback.length})
                          </div>
                          {data.feedback.map((fb) => (
                            <div key={fb.id} className="text-[11px] text-zinc-700">
                              <span className="font-bold text-zinc-900">{fb.rating}★</span>{' '}
                              {fb.comment || 'No comment'}
                            </div>
                          ))}
                        </div>
                      )}
                      {data.campaigns.length > 0 && (
                        <div className="rounded-xl border border-zinc-200/80 p-3.5 space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-zinc-600 flex items-center gap-1">
                            <Send className="w-3 h-3 text-emerald-600" /> Win-Back Logs ({data.campaigns.length})
                          </div>
                          {data.campaigns.slice(0, 4).map((camp) => (
                            <div key={camp.id} className="text-[11px] text-zinc-700">
                              <span className="font-semibold text-zinc-900">{camp.name}</span> ·{' '}
                              {formatOrderDate(camp.createdAt)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
