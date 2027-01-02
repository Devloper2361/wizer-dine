'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import {
  addDaysToDateIso,
  buildReservationWhatsAppLink,
  DEFAULT_RESERVATION_SETTINGS,
  formatDateFriendly,
  formatTime12Hour,
  getIstTodayIso,
  normalizeIndianPhone,
  RESERVATION_OCCASION_LABELS,
  RESERVATION_OCCASIONS,
} from '@/src/lib/reservationsShared';
import { getContrastTextColor, hexToRgba } from '@/src/lib/billing';
import type {
  PublicTableReservation,
  ReservationOccasion,
  ReservationSettings,
  ReservationSlotAvailability,
  Restaurant,
} from '@/src/types';

interface ReservationModalProps {
  open: boolean;
  onClose: () => void;
  restaurant: Restaurant;
}

type ModalTab = 'book' | 'lookup';

export function ReservationModal({ open, onClose, restaurant }: ReservationModalProps) {
  const accent = restaurant.primaryColor || '#b45309';
  const accentText = getContrastTextColor(accent);

  const [tab, setTab] = useState<ModalTab>('book');
  const todayIso = useMemo(() => getIstTodayIso(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [partySize, setPartySize] = useState<number>(2);
  const [selectedSection, setSelectedSection] = useState<string>('');
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [occasion, setOccasion] = useState<ReservationOccasion>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [specialRequest, setSpecialRequest] = useState<string>('');

  const [settings, setSettings] = useState<ReservationSettings>(DEFAULT_RESERVATION_SETTINGS);
  const [sections, setSections] = useState<string[]>([]);
  const [slots, setSlots] = useState<ReservationSlotAvailability[]>([]);
  const [slotsLoading, setSlotsLoading] = useState<boolean>(false);
  const [slotsError, setSlotsError] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [confirmed, setConfirmed] = useState<{
    booking: PublicTableReservation;
    lookupToken: string;
  } | null>(null);

  const [lookupCode, setLookupCode] = useState<string>('');
  const [lookupPhone, setLookupPhone] = useState<string>('');
  const [lookupLoading, setLookupLoading] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string>('');
  const [foundBooking, setFoundBooking] = useState<PublicTableReservation | null>(null);
  const [cancelling, setCancelling] = useState<boolean>(false);

  const dateChoices = useMemo(() => {
    const count = Math.min(14, Math.max(3, settings.reservationAdvanceDays || 7));
    return Array.from({ length: count }, (_, idx) => addDaysToDateIso(todayIso, idx));
  }, [todayIso, settings.reservationAdvanceDays]);

  useEffect(() => {
    if (!open || tab !== 'book' || confirmed) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSlotsLoading(true);
      setSlotsError('');
      const qs = new URLSearchParams({
        date: selectedDate,
        partySize: String(partySize),
      });
      if (selectedSection) qs.set('section', selectedSection);
      fetch(`/api/tenants/${encodeURIComponent(restaurant.id)}/reservations/availability?${qs.toString()}`)
        .then(async (res) => {
          const data = (await res.json()) as {
            error?: string;
            slots?: ReservationSlotAvailability[];
            sections?: string[];
            settings?: ReservationSettings;
          };
          if (cancelled) return;
          if (!res.ok) {
            setSlots([]);
            setSlotsError(data.error || 'Could not load available time slots.');
            return;
          }
          if (data.settings) setSettings(data.settings);
          setSections(Array.isArray(data.sections) ? data.sections : []);
          const nextSlots = Array.isArray(data.slots) ? data.slots : [];
          setSlots(nextSlots);
          setSelectedSlot((prev) => {
            if (prev && nextSlots.some((s) => s.time === prev && s.available)) return prev;
            return nextSlots.find((s) => s.available)?.time ?? '';
          });
        })
        .catch(() => {
          if (!cancelled) {
            setSlots([]);
            setSlotsError('Network error while checking table availability.');
          }
        })
        .finally(() => {
          if (!cancelled) setSlotsLoading(false);
        });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, tab, confirmed, restaurant.id, selectedDate, partySize, selectedSection]);

  if (!open) return null;

  async function handleBookSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError('');
    if (!selectedSlot) {
      setSubmitError('Please pick an available time slot.');
      return;
    }
    const cleanPhone = normalizeIndianPhone(customerPhone);
    if (cleanPhone.length < 10) {
      setSubmitError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (customerName.trim().length < 2) {
      setSubmitError('Please enter your name.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(restaurant.id)}/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: cleanPhone,
          partySize,
          reservationDate: selectedDate,
          slotTime: selectedSlot,
          seatingPreference: selectedSection,
          occasion,
          specialRequest: specialRequest.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        reservation?: PublicTableReservation;
        lookupToken?: string;
      };
      if (!res.ok || !data.reservation) {
        setSubmitError(data.error || 'Could not confirm your reservation.');
        return;
      }
      setConfirmed({
        booking: data.reservation,
        lookupToken: data.lookupToken || '',
      });
    } catch {
      setSubmitError('Unable to reach server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLookupSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLookupError('');
    setFoundBooking(null);
    const code = lookupCode.trim().toUpperCase();
    const phone = normalizeIndianPhone(lookupPhone);
    if (!code || phone.length < 10) {
      setLookupError('Enter your booking code (e.g. TR-XXXX) and 10-digit mobile number.');
      return;
    }
    setLookupLoading(true);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(restaurant.id)}/reservations/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingCode: code, customerPhone: phone }),
      });
      const data = (await res.json()) as { error?: string; reservation?: PublicTableReservation };
      if (!res.ok || !data.reservation) {
        setLookupError(data.error || 'No matching reservation found.');
        return;
      }
      setFoundBooking(data.reservation);
    } catch {
      setLookupError('Network error while looking up reservation.');
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleSelfCancel(booking: PublicTableReservation, lookupToken?: string) {
    setCancelling(true);
    setLookupError('');
    setSubmitError('');
    try {
      const res = await fetch(
        `/api/tenants/${encodeURIComponent(restaurant.id)}/reservations/${encodeURIComponent(booking.id)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lookupToken: lookupToken || undefined,
            bookingCode: booking.bookingCode,
            customerPhone: normalizeIndianPhone(lookupPhone || customerPhone || booking.customerPhone),
          }),
        }
      );
      const data = (await res.json()) as { error?: string; reservation?: PublicTableReservation };
      if (!res.ok || !data.reservation) {
        if (confirmed) setSubmitError(data.error || 'Could not cancel booking.');
        else setLookupError(data.error || 'Could not cancel booking.');
        return;
      }
      if (confirmed && confirmed.booking.id === booking.id) {
        setConfirmed({ ...confirmed, booking: data.reservation });
      }
      if (foundBooking && foundBooking.id === booking.id) {
        setFoundBooking(data.reservation);
      }
    } catch {
      if (confirmed) setSubmitError('Network error while cancelling.');
      else setLookupError('Network error while cancelling.');
    } finally {
      setCancelling(false);
    }
  }

  function resetBookFlow() {
    setConfirmed(null);
    setSubmitError('');
    setSpecialRequest('');
    setSelectedSlot('');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Reserve a table at ${restaurant.name}`}
      data-testid="reservation-modal"
    >
      <div className="bg-white w-full sm:max-w-lg sm:rounded-2xl rounded-t-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden border border-stone-200/80">
        {/* Fixed Header */}
        <div className="px-5 py-4 border-b border-stone-200/80 flex items-center justify-between bg-stone-50/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: hexToRgba(accent, 0.14), color: accent }}
            >
              <CalendarDays className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-stone-900 truncate">Reserve a Table</h2>
              <p className="text-[11px] text-stone-500 truncate">{restaurant.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:bg-stone-200/70 hover:text-stone-900 transition-colors"
            aria-label="Close reservation dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-3 pb-2 border-b border-stone-100 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100">
            <button
              type="button"
              onClick={() => {
                setTab('book');
                setLookupError('');
              }}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                tab === 'book'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Book a Table
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('lookup');
                setSubmitError('');
              }}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                tab === 'lookup'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Find / Cancel Booking
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {tab === 'book' && confirmed ? (
            <div className="space-y-4" data-testid="reservation-confirmed">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-center space-y-2">
                <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                <div className="text-base font-bold text-emerald-950">
                  {confirmed.booking.status === 'cancelled'
                    ? 'Booking Cancelled'
                    : confirmed.booking.status === 'confirmed'
                      ? 'Table Reserved!'
                      : 'Request Received!'}
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-emerald-200 font-mono text-sm font-bold text-emerald-900">
                  {confirmed.booking.bookingCode}
                </div>
                <p className="text-xs text-emerald-800">
                  {confirmed.booking.customerName} · {confirmed.booking.partySize}{' '}
                  {confirmed.booking.partySize === 1 ? 'guest' : 'guests'}
                </p>
                <p className="text-xs font-medium text-emerald-900">
                  {formatDateFriendly(confirmed.booking.reservationDate)} at{' '}
                  {formatTime12Hour(confirmed.booking.slotTime)}
                  {confirmed.booking.tableNumber
                    ? ` · Table ${confirmed.booking.tableNumber}`
                    : ''}
                  {confirmed.booking.tableSection ? ` (${confirmed.booking.tableSection})` : ''}
                </p>
              </div>

              {submitError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <a
                  href={buildReservationWhatsAppLink({
                    restaurantName: restaurant.name,
                    booking: confirmed.booking,
                    restaurantPhone: restaurant.phone,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 px-4 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  Share on WhatsApp
                </a>
                {confirmed.booking.status !== 'cancelled' && (
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void handleSelfCancel(confirmed.booking, confirmed.lookupToken)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold py-2.5 px-4 transition-colors disabled:opacity-60"
                  >
                    {cancelling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    Cancel
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={resetBookFlow}
                className="w-full py-2 text-xs font-semibold text-stone-600 hover:text-stone-900"
              >
                Book another table
              </button>
            </div>
          ) : tab === 'book' ? (
            <form id="reservation-book-form" onSubmit={handleBookSubmit} className="space-y-4">
              {/* Party Size */}
              <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50/50 px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-800">
                  <Users className="w-4 h-4 text-stone-500" />
                  Guests
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPartySize((p) => Math.max(1, p - 1))}
                    className="w-7 h-7 rounded-lg border border-stone-300 bg-white flex items-center justify-center text-stone-700 hover:bg-stone-100"
                    aria-label="Decrease guests"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center text-sm font-bold text-stone-900 tabular-nums">
                    {partySize}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPartySize((p) => Math.min(settings.reservationMaxPartySize || 12, p + 1))
                    }
                    className="w-7 h-7 rounded-lg border border-stone-300 bg-white flex items-center justify-center text-stone-700 hover:bg-stone-100"
                    aria-label="Increase guests"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Date Strip (IST) */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                  Date (IST)
                </label>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {dateChoices.map((dateIso) => {
                    const active = selectedDate === dateIso;
                    return (
                      <button
                        key={dateIso}
                        type="button"
                        onClick={() => setSelectedDate(dateIso)}
                        className={`shrink-0 px-3 py-2 rounded-xl border text-xs font-semibold transition-all ${
                          active
                            ? 'border-transparent shadow-xs'
                            : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                        }`}
                        style={active ? { backgroundColor: accent, color: accentText } : undefined}
                      >
                        {formatDateFriendly(dateIso)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Section Preference */}
              {sections.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                    Seating Area
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedSection('')}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        selectedSection === ''
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      Any Area
                    </button>
                    {sections.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setSelectedSection(sec)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          selectedSection === sec
                            ? 'border-stone-900 bg-stone-900 text-white'
                            : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                        }`}
                      >
                        {sec}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Time Slots */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    Available Slots
                  </label>
                  {slotsLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-stone-400" />}
                </div>
                {slotsError ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    {slotsError}
                  </div>
                ) : slots.length === 0 && !slotsLoading ? (
                  <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-3 text-xs text-stone-500 text-center">
                    No remaining slots for this date. Try another day or smaller party size.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {slots.map((slot) => {
                      const active = selectedSlot === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => setSelectedSlot(slot.time)}
                          className={`py-2 px-2 rounded-lg border text-[11px] font-semibold tabular-nums transition-all ${
                            !slot.available
                              ? 'border-stone-100 bg-stone-100 text-stone-400 line-through cursor-not-allowed'
                              : active
                                ? 'border-transparent shadow-xs'
                                : 'border-stone-200 bg-white text-stone-800 hover:border-stone-400'
                          }`}
                          style={
                            active && slot.available
                              ? { backgroundColor: accent, color: accentText }
                              : undefined
                          }
                        >
                          {formatTime12Hour(slot.time)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Occasion Chips */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Occasion (Optional)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {RESERVATION_OCCASIONS.filter((o) => o !== '').map((occ) => {
                    const active = occasion === occ;
                    return (
                      <button
                        key={occ}
                        type="button"
                        onClick={() => setOccasion(active ? '' : occ)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-stone-900 bg-stone-900 text-white'
                            : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                        }`}
                      >
                        {RESERVATION_OCCASION_LABELS[occ]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Guest Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-stone-700">Guest Name *</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Rohan Sharma"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-stone-700">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="10-digit number"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-stone-700">
                  Special Request (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={specialRequest}
                  onChange={(e) => setSpecialRequest(e.target.value)}
                  placeholder="High chair, corner booth, Jain food prep..."
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15 resize-none"
                />
              </div>

              {submitError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}
            </form>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleLookupSubmit} className="space-y-3">
                <p className="text-xs text-stone-600">
                  Enter your booking code and mobile number to check status or cancel your table.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-stone-700">Booking Code</label>
                    <input
                      type="text"
                      value={lookupCode}
                      onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                      placeholder="TR-4K9A"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs font-mono uppercase text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-stone-700">Mobile Number</label>
                    <input
                      type="tel"
                      value={lookupPhone}
                      onChange={(e) => setLookupPhone(e.target.value)}
                      placeholder="10-digit number"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/15"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold py-2.5 px-4 transition-colors disabled:opacity-60"
                >
                  {lookupLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  Find Reservation
                </button>
              </form>

              {lookupError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{lookupError}</span>
                </div>
              )}

              {foundBooking && (
                <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-stone-900">
                      {foundBooking.bookingCode}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide bg-white border border-stone-200 text-stone-800">
                      {foundBooking.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-xs text-stone-700 space-y-1">
                    <div className="font-semibold text-stone-900">
                      {foundBooking.customerName} · {foundBooking.partySize} guests
                    </div>
                    <div>
                      {formatDateFriendly(foundBooking.reservationDate)} at{' '}
                      {formatTime12Hour(foundBooking.slotTime)}
                      {foundBooking.tableNumber ? ` · Table ${foundBooking.tableNumber}` : ''}
                    </div>
                    {foundBooking.specialRequest && (
                      <div className="text-stone-500">Note: {foundBooking.specialRequest}</div>
                    )}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <a
                      href={buildReservationWhatsAppLink({
                        restaurantName: restaurant.name,
                        booking: foundBooking,
                        restaurantPhone: restaurant.phone,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2 px-3"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                    {(foundBooking.status === 'pending' || foundBooking.status === 'confirmed') && (
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={() => void handleSelfCancel(foundBooking)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold py-2 px-3 disabled:opacity-60"
                      >
                        {cancelling ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        {tab === 'book' && !confirmed && (
          <div className="px-5 py-3.5 border-t border-stone-200/80 bg-white shrink-0">
            <button
              type="submit"
              form="reservation-book-form"
              disabled={submitting || !selectedSlot}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-xs font-bold shadow-sm transition-opacity disabled:opacity-50"
              style={{ backgroundColor: accent, color: accentText }}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Confirming Table...
                </>
              ) : selectedSlot ? (
                `Confirm ${partySize} ${partySize === 1 ? 'Guest' : 'Guests'} · ${formatTime12Hour(selectedSlot)}`
              ) : (
                'Select a Time Slot'
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
