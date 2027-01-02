'use client';

import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Delete,
  KeyRound,
  Lock,
  LogOut,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import {
  LOCAL_DEMO_PIN_HINTS,
  STAFF_ROLE_META,
} from '@/src/lib/staffRbacShared';
import type { PublicStaffMember, StaffShiftInfo } from '@/src/types';

interface StaffPinPadModalProps {
  open: boolean;
  onClose: () => void;
  restaurantId: string;
  restaurantName: string;
  accentColor: string;
  staff: PublicStaffMember[];
  activeShift: StaffShiftInfo | null;
  cloudMode?: boolean;
  authToken?: string | null;
  onShiftChanged: (shift: StaffShiftInfo | null) => void;
}

export function StaffPinPadModal({
  open,
  onClose,
  restaurantId,
  restaurantName,
  accentColor,
  staff,
  activeShift,
  cloudMode = false,
  authToken = null,
  onShiftChanged,
}: StaffPinPadModalProps) {
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [pin, setPin] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);
  const [showDemoHints, setShowDemoHints] = useState(false);

  const isLocalPrototype =
    !cloudMode && process.env.NEXT_PUBLIC_USE_SUPABASE !== 'true';

  useEffect(() => {
    if (!open || lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, lockoutSeconds]);

  const appendDigit = (digit: string) => {
    setErrorMsg(null);
    setPin((prev) => (prev.length >= 6 ? prev : `${prev}${digit}`));
  };

  const handleBackspace = () => {
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setErrorMsg(null);
    setPin('');
  };

  const handleSubmit = async (overridePin?: string) => {
    const pinToUse = (overridePin ?? pin).trim();
    if (!/^\d{4,6}$/.test(pinToUse)) {
      setErrorMsg('Enter a 4 to 6 digit numeric PIN.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurantId)}/staff/pin-login`,
        {
          method: 'POST',
          headers,
          credentials: 'same-origin',
          body: JSON.stringify({
            ...(selectedStaffId ? { staffId: selectedStaffId } : {}),
            pin: pinToUse,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 429) {
          const retrySec = Math.max(
            1,
            Number(data.retryAfterSeconds ?? res.headers.get('Retry-After') ?? 300)
          );
          setLockoutSeconds(retrySec);
        }
        setPin('');
        setErrorMsg(data.error || 'Could not verify PIN. Please try again.');
        return;
      }
      if (data.shift) {
        onShiftChanged(data.shift as StaffShiftInfo);
        setPin('');
        onClose();
      }
    } catch {
      setErrorMsg('Network error while checking PIN. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnToOwner = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const headers: Record<string, string> = {};
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurantId)}/staff/pin-logout`,
        {
          method: 'POST',
          headers,
          credentials: 'same-origin',
        }
      );
      onShiftChanged(null);
      setPin('');
      onClose();
    } catch {
      setErrorMsg('Could not clear the active shift right now.');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (/^\d$/.test(e.key)) {
        setErrorMsg(null);
        setPin((prev) => (prev.length >= 6 ? prev : `${prev}${e.key}`));
      } else if (e.key === 'Backspace') {
        setErrorMsg(null);
        setPin((prev) => prev.slice(0, -1));
      } else if (e.key === 'Enter' && pin.length >= 4 && !submitting) {
        void handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const activeMembers = staff.filter((m) => m.isActive);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-pad-title"
    >
      <div className="w-full max-w-md max-h-[92vh] rounded-3xl bg-[#111318] border border-white/10 text-white shadow-2xl flex flex-col overflow-hidden">
        {/* Fixed Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              <KeyRound className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="pin-pad-title" className="text-sm font-bold text-white truncate">
                Switch Staff Shift
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">{restaurantName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN switcher"
            className="w-8 h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Active Shift Status */}
          {activeShift && (
            <div className="rounded-xl bg-white/[0.05] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {activeShift.displayName}
                  </p>
                  <p className="text-[10px] text-zinc-400">
                    Active shift · {STAFF_ROLE_META[activeShift.role].label}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReturnToOwner}
                disabled={submitting}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-3 h-3" />
                Owner View
              </button>
            </div>
          )}

          {/* Optional Staff Picker */}
          {activeMembers.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Select Team Member (Optional)
              </label>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStaffId('');
                    setErrorMsg(null);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                    selectedStaffId === ''
                      ? 'bg-white text-zinc-950 border-white'
                      : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  PIN Only
                </button>
                {activeMembers.map((member) => {
                  const selected = selectedStaffId === member.id;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => {
                        setSelectedStaffId(member.id);
                        setErrorMsg(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition inline-flex items-center gap-1.5 cursor-pointer ${
                        selected
                          ? 'bg-white text-zinc-950 border-white'
                          : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      <span className="truncate max-w-[110px]">{member.displayName}</span>
                      <span className="opacity-70 text-[10px]">
                        {STAFF_ROLE_META[member.role].label}
                      </span>
                      {member.isLocked && <Lock className="w-3 h-3 text-rose-400" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* PIN Dots Display */}
          <div className="rounded-2xl bg-black/40 border border-white/10 px-4 py-4 text-center space-y-2">
            <div className="flex items-center justify-center gap-3 min-h-[28px]">
              {Array.from({ length: Math.max(4, pin.length) }).map((_, idx) => {
                const filled = idx < pin.length;
                return (
                  <span
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full transition-all ${
                      filled
                        ? 'scale-110 shadow-sm'
                        : 'bg-white/15 border border-white/20'
                    }`}
                    style={filled ? { backgroundColor: accentColor } : undefined}
                  />
                );
              })}
            </div>
            <p className="text-[11px] text-zinc-400">
              {selectedStaffId
                ? `Enter PIN for ${activeMembers.find((m) => m.id === selectedStaffId)?.displayName || 'selected staff'}`
                : 'Enter your 4–6 digit staff PIN'}
            </p>
          </div>

          {/* Lockout / Error Alert */}
          {(errorMsg || lockoutSeconds > 0) && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/15 border border-rose-400/30 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-200"
            >
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                {errorMsg || `Temporarily locked. Try again in ${lockoutSeconds}s.`}
                {lockoutSeconds > 0 && (
                  <span className="block text-[11px] font-mono text-rose-300 mt-0.5">
                    Cooldown: {Math.floor(lockoutSeconds / 60)}:
                    {String(lockoutSeconds % 60).padStart(2, '0')}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Touch Keypad */}
          <div className="grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={submitting}
                onClick={() => appendDigit(digit)}
                className="h-14 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-[0.97] border border-white/10 text-xl font-bold tabular-nums text-white transition cursor-pointer disabled:opacity-40"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              disabled={submitting}
              onClick={handleClear}
              className="h-14 rounded-2xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/10 text-xs font-semibold text-zinc-300 transition cursor-pointer disabled:opacity-40"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => appendDigit('0')}
              className="h-14 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-[0.97] border border-white/10 text-xl font-bold tabular-nums text-white transition cursor-pointer disabled:opacity-40"
            >
              0
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleBackspace}
              aria-label="Backspace"
              className="h-14 rounded-2xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/10 inline-flex items-center justify-center text-zinc-300 transition cursor-pointer disabled:opacity-40"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          {/* Local Prototype Mode Only: Collapsed Demo PINs Cheat-Sheet */}
          {isLocalPrototype && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDemoHints((prev) => !prev)}
                className="w-full px-3.5 py-2 flex items-center justify-between text-[11px] font-medium text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <span>Local Prototype Demo PINs</span>
                {showDemoHints ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {showDemoHints && (
                <div className="px-3.5 pb-3 pt-1 flex flex-wrap gap-1.5 border-t border-white/10">
                  {LOCAL_DEMO_PIN_HINTS.map((hint) => (
                    <button
                      key={hint.role}
                      type="button"
                      onClick={() => {
                        setSelectedStaffId('');
                        setPin(hint.pin);
                        setErrorMsg(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-[11px] font-mono text-zinc-200 cursor-pointer"
                    >
                      {hint.label}: {hint.pin}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-4 border-t border-white/10 bg-[#0D0F13] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-xl border border-white/15 text-xs font-semibold text-zinc-300 hover:bg-white/10 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || pin.length < 4}
            onClick={() => void handleSubmit()}
            className="flex-1 h-11 rounded-xl text-xs font-bold text-white transition disabled:opacity-45 cursor-pointer"
            style={{ backgroundColor: accentColor }}
          >
            {submitting ? 'Verifying…' : 'Unlock Shift'}
          </button>
        </div>
      </div>
    </div>
  );
}
