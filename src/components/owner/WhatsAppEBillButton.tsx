'use client';

import React, { useMemo, useState } from 'react';
import { MessageCircle, Check, Send, X } from 'lucide-react';
import {
  buildPublicBillUrl,
  buildWhatsAppEBillUrl,
  isValidIndianMobile,
} from '@/src/lib/billing';
import type { Order, Restaurant } from '@/src/types';

interface WhatsAppEBillButtonProps {
  order: Order;
  restaurant: Restaurant;
  label?: string;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
  onMarkEBillSent?: (orderId: string, customerPhone?: string) => void;
  testId?: string;
}

export function WhatsAppEBillButton({
  order,
  restaurant,
  label = 'Send e-Bill on WhatsApp',
  size = 'sm',
  fullWidth = false,
  className = '',
  onMarkEBillSent,
  testId,
}: WhatsAppEBillButtonProps) {
  const [promptOpen, setPromptOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState(order.customerPhone || '');
  const [phoneError, setPhoneError] = useState('');

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://thalidesk.in';

  const hasSavedValidPhone = isValidIndianMobile(order.customerPhone || '');

  const buildUrlForPhone = (phone: string) => {
    const billUrl = buildPublicBillUrl(origin, order.publicBillToken || order.id);
    return buildWhatsAppEBillUrl({
      customerPhone: phone,
      orderId: order.id,
      restaurantName: restaurant.name,
      orderType: order.orderType,
      tableNumber: order.tableNumber,
      customerName: order.customerName,
      items: order.items,
      grandTotal: order.grandTotal,
      paymentStatus: order.paymentStatus,
      billUrl,
      loyaltyEarned: order.loyaltyEarned,
      loyaltyEnabled: restaurant.loyaltyEnabled,
      receiptFooterNote: restaurant.receiptFooterNote,
    });
  };

  const savedWhatsAppUrl = useMemo(() => {
    if (!hasSavedValidPhone) return '';
    return buildUrlForPhone(order.customerPhone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hasSavedValidPhone,
    order.customerPhone,
    order.id,
    order.publicBillToken,
    order.orderType,
    order.tableNumber,
    order.customerName,
    order.grandTotal,
    order.paymentStatus,
    order.loyaltyEarned,
    order.items,
    restaurant.name,
    restaurant.loyaltyEnabled,
    restaurant.receiptFooterNote,
    origin,
  ]);

  const inlineValid = isValidIndianMobile(phoneInput);
  const inlineWhatsAppUrl = inlineValid ? buildUrlForPhone(phoneInput) : '';

  const hasCustomPx = /\bpx-/.test(className);
  const buttonClasses = `inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl font-semibold transition-colors h-9 ${
    hasCustomPx ? '' : size === 'md' ? 'px-3.5' : 'px-3'
  } text-xs ${fullWidth ? 'w-full' : ''} bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs ${className}`;

  if (hasSavedValidPhone) {
    return (
      <a
        href={savedWhatsAppUrl}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={testId || `send-ebill-${order.id}`}
        onClick={() => onMarkEBillSent?.(order.id)}
        className={buttonClasses}
      >
        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
        {order.ebillSentAt && <Check className="w-3 h-3 shrink-0 opacity-90" />}
      </a>
    );
  }

  return (
    <div className={`relative ${fullWidth ? 'w-full' : 'inline-block'}`}>
      {!promptOpen ? (
        <button
          type="button"
          data-testid={testId || `send-ebill-${order.id}`}
          onClick={() => {
            setPhoneInput(order.customerPhone || '');
            setPhoneError('');
            setPromptOpen(true);
          }}
          className={buttonClasses}
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
          {order.ebillSentAt && <Check className="w-3 h-3 shrink-0 opacity-90" />}
        </button>
      ) : (
        <div
          className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl border border-emerald-200 bg-emerald-50/90 shadow-sm"
          data-testid={`ebill-phone-prompt-${order.id}`}
        >
          <input
            type="tel"
            inputMode="numeric"
            maxLength={13}
            value={phoneInput}
            onChange={(e) => {
              setPhoneInput(e.target.value);
              setPhoneError('');
            }}
            placeholder="10-digit WhatsApp #"
            aria-label="Customer 10-digit WhatsApp number"
            data-testid={`ebill-phone-input-${order.id}`}
            autoFocus
            className="h-8 w-36 px-2.5 rounded-lg border border-emerald-300 bg-white text-xs font-mono text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
          {inlineValid ? (
            <a
              href={inlineWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`ebill-phone-send-${order.id}`}
              onClick={() => {
                onMarkEBillSent?.(order.id, phoneInput.trim());
                setPromptOpen(false);
              }}
              className="h-8 px-2.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Send className="w-3 h-3" />
              Send
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setPhoneError('Enter 10 digits')}
              className="h-8 px-2.5 rounded-lg bg-emerald-600/50 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-not-allowed"
            >
              <Send className="w-3 h-3" />
              Send
            </button>
          )}
          <button
            type="button"
            onClick={() => setPromptOpen(false)}
            aria-label="Cancel WhatsApp phone prompt"
            className="h-8 w-7 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-white/80 inline-flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          {phoneError && (
            <span className="text-[10px] font-medium text-rose-700 px-1">
              {phoneError}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
