'use client';

import React, { useState } from 'react';
import { ShieldCheck, Store, Lock, Mail, ArrowLeft, LogOut, AlertCircle } from 'lucide-react';
import type { PortalView } from '@/src/types';

interface AuthModalProps {
  portal: Exclude<PortalView, 'storefront'>;
  restaurantName?: string;
  userEmail?: string | null;
  accessDeniedReason?: string | null;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onBackToStorefront: () => void;
}

export function AuthModal({
  portal,
  restaurantName,
  userEmail,
  accessDeniedReason,
  onSignIn,
  onSignOut,
  onBackToStorefront,
}: AuthModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isAdmin = portal === 'admin';
  const Icon = isAdmin ? ShieldCheck : Store;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter both email and password.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSignIn(email.trim(), password);
      setPassword('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to sign in. Verify your credentials.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-[calc(100vh-48px)] bg-slate-50 flex items-center justify-center p-4 sm:p-6"
      role="region"
      aria-label={isAdmin ? 'Super Admin sign in' : 'Restaurant Owner sign in'}
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 pt-6 pb-5 border-b border-slate-100">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center mb-3.5">
            <Icon className="w-5 h-5" />
          </div>
          <p className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">
            Live Cloud · Supabase Auth
          </p>
          <h1 className="text-xl font-bold text-slate-900 mt-1">
            {isAdmin ? 'Super Admin Sign In' : 'Restaurant Owner Sign In'}
          </h1>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            {isAdmin
              ? 'Sign in with a platform Super Admin account to manage all restaurants and cloud settings.'
              : restaurantName
                ? `Sign in with an owner account assigned to ${restaurantName} to manage its menu, settings, and live orders.`
                : 'Sign in with your assigned restaurant owner account to manage your store.'}
          </p>
        </div>

        <div className="p-6 space-y-4">
          {accessDeniedReason && userEmail ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Access restricted for {userEmail}</p>
                  <p className="mt-1 leading-relaxed">{accessDeniedReason}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full h-10 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out and switch account
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@spiceroute.in"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onBackToStorefront}
              className="w-full h-9 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Customer Storefront
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
