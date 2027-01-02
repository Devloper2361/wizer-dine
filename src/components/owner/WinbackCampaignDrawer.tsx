'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  X,
  Send,
  ShieldCheck,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Tag,
} from 'lucide-react';
import { RFM_SEGMENT_META } from '@/src/lib/crmEngine';
import { dataService } from '@/src/services/dataService';
import type {
  Coupon,
  CrmCustomerListItem,
  CrmWinbackCampaign,
  RfmSegment,
} from '@/src/types';

interface WinbackCampaignDrawerProps {
  open: boolean;
  restaurantId: string;
  restaurantName: string;
  customers: CrmCustomerListItem[];
  coupons: Coupon[];
  couponsAutoDiscountsEnabled?: boolean;
  onClose: () => void;
  onCampaignCreated?: (campaign: CrmWinbackCampaign) => void;
}

export function WinbackCampaignDrawer({
  open,
  restaurantId,
  restaurantName,
  customers,
  coupons,
  couponsAutoDiscountsEnabled = true,
  onClose,
  onCampaignCreated,
}: WinbackCampaignDrawerProps) {
  const [name, setName] = useState('We Miss You Comeback');
  const [targetSegment, setTargetSegment] = useState<RfmSegment | 'all'>('at_risk');
  const [couponCode, setCouponCode] = useState('');
  const [messageTemplate, setMessageTemplate] = useState(
    `Hi {name}, it has been a while since your last order at {restaurant}! Order direct today and enjoy a fresh meal. Use code {coupon} at checkout.`
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    campaign: CrmWinbackCampaign;
    recipients: Array<{ phone: string; name: string; message: string; whatsappUrl: string }>;
  } | null>(null);

  const activeCoupons = useMemo(
    () => coupons.filter((c) => c.isActive && c.restaurantId === restaurantId),
    [coupons, restaurantId]
  );

  const previewStats = useMemo(() => {
    const targeted = customers.filter(
      (c) => targetSegment === 'all' || c.segment === targetSegment
    );
    const eligible = targeted.filter((c) => c.whatsappOptIn);
    return {
      targeted: targeted.length,
      eligible: eligible.length,
      excluded: targeted.length - eligible.length,
    };
  }, [customers, targetSegment]);

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await dataService.createWinbackCampaign(restaurantId, {
        name: name.trim(),
        targetSegment,
        channel: 'whatsapp',
        couponCode: couponsAutoDiscountsEnabled && couponCode ? couponCode : undefined,
        messageTemplate: messageTemplate.trim(),
      });
      setResult(res);
      onCampaignCreated?.(res.campaign);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not launch campaign.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          data-testid="winback-campaign-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Launch Win-Back Campaign"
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
            className="relative w-full max-w-lg bg-white h-full shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-zinc-200/80 flex items-center justify-between gap-3 bg-zinc-50/70">
              <div>
                <h3 className="text-base font-bold text-zinc-900">Win-Back Campaign</h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Send DPDP opt-in WhatsApp offers for {restaurantName}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Win-Back Campaign drawer"
                className="w-8 h-8 rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {error && (
                <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {!result ? (
                <form onSubmit={handleLaunch} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="wb-name" className="text-xs font-semibold text-zinc-700">
                      Campaign Name
                    </label>
                    <input
                      id="wb-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      maxLength={120}
                      className="w-full h-9 px-3 rounded-xl border border-zinc-200 text-xs text-zinc-900"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="wb-segment" className="text-xs font-semibold text-zinc-700">
                      Target RFM Segment
                    </label>
                    <select
                      id="wb-segment"
                      value={targetSegment}
                      onChange={(e) => setTargetSegment(e.target.value as RfmSegment | 'all')}
                      className="w-full h-9 px-3 rounded-xl border border-zinc-200 bg-white text-xs text-zinc-900"
                    >
                      <option value="at_risk">At Risk (30–59 days inactive)</option>
                      <option value="churned">Churned (60+ days inactive)</option>
                      <option value="vip">VIP Diners</option>
                      <option value="regular">Regular Diners</option>
                      <option value="new">New Diners</option>
                      <option value="all">All Customers</option>
                    </select>
                  </div>

                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
                      <ShieldCheck className="w-4 h-4" />
                      DPDP Opt-In Enforcement
                    </div>
                    <p className="text-emerald-800/90 leading-relaxed">
                      <strong>{previewStats.eligible}</strong> opted-in{' '}
                      {previewStats.eligible === 1 ? 'diner' : 'diners'} eligible in{' '}
                      <strong>
                        {targetSegment === 'all'
                          ? 'All'
                          : RFM_SEGMENT_META[targetSegment].label}
                      </strong>
                      . <strong>{previewStats.excluded}</strong> opted-out automatically excluded.
                    </p>
                  </div>

                  {couponsAutoDiscountsEnabled && activeCoupons.length > 0 && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="wb-coupon"
                        className="text-xs font-semibold text-zinc-700 flex items-center gap-1"
                      >
                        <Tag className="w-3.5 h-3.5" /> Optional Promo Coupon
                      </label>
                      <select
                        id="wb-coupon"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl border border-zinc-200 bg-white text-xs font-mono text-zinc-900"
                      >
                        <option value="">No coupon attached</option>
                        {activeCoupons.map((c) => (
                          <option key={c.id} value={c.code}>
                            {c.code}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label htmlFor="wb-template" className="text-xs font-semibold text-zinc-700">
                      WhatsApp Message Template
                    </label>
                    <textarea
                      id="wb-template"
                      value={messageTemplate}
                      onChange={(e) => setMessageTemplate(e.target.value)}
                      rows={4}
                      required
                      maxLength={1000}
                      className="w-full p-3 rounded-xl border border-zinc-200 text-xs text-zinc-900 resize-none"
                    />
                    <p className="text-[11px] text-zinc-500">
                      Placeholders: <code>{'{name}'}</code>, <code>{'{restaurant}'}</code>,{' '}
                      <code>{'{coupon}'}</code>
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || previewStats.eligible === 0}
                    data-testid="wb-launch-submit"
                    className="w-full h-10 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    Log Campaign &amp; Generate WhatsApp Links ({previewStats.eligible})
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> Campaign Logged
                    </div>
                    <p>
                      <strong>{result.campaign.recipientCount}</strong> opted-in recipient(s)
                      ready · <strong>{result.campaign.excludedOptOutCount}</strong> opted-out
                      excluded.
                    </p>
                  </div>

                  <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 overflow-hidden">
                    {result.recipients.map((rec) => (
                      <div
                        key={rec.phone}
                        className="p-3.5 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="font-semibold text-zinc-900">
                            {rec.name}{' '}
                            <span className="font-mono text-[11px] font-normal text-zinc-500">
                              {rec.phone}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-600 leading-relaxed">
                            {rec.message}
                          </p>
                        </div>
                        <a
                          href={rec.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold inline-flex items-center gap-1 shrink-0 hover:bg-emerald-100"
                        >
                          Send <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setResult(null);
                      onClose();
                    }}
                    className="w-full h-9 rounded-xl border border-zinc-200 bg-white text-zinc-800 text-xs font-semibold hover:bg-zinc-50"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
