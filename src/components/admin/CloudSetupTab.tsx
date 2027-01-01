'use client';

import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Cloud,
  HardDrive,
  Database,
  ShieldCheck,
  Image as ImageIcon,
  Radio,
} from 'lucide-react';
import { getSupabaseConfigInfo } from '@/src/lib/supabase';
import { SUPABASE_SCHEMA_SQL } from '@/src/lib/supabaseSchema';

const ENV_SNIPPET = `NEXT_PUBLIC_USE_SUPABASE="true"
NEXT_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"`;

export function CloudSetupTab() {
  const config = getSupabaseConfigInfo();
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard?.writeText(SUPABASE_SCHEMA_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2200);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  const handleCopyEnv = async () => {
    try {
      await navigator.clipboard?.writeText(ENV_SNIPPET);
      setCopiedEnv(true);
      window.setTimeout(() => setCopiedEnv(false), 2200);
    } catch {
      // Ignore clipboard errors cleanly
    }
  };

  const handleDownloadSql = () => {
    const blob = new Blob([SUPABASE_SCHEMA_SQL], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'thalidesk-supabase-schema.sql';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Connection Status Card */}
      <section
        className={`rounded-xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          config.configured
            ? 'bg-emerald-50/60 border-emerald-200'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              config.configured
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-900 text-white'
            }`}
          >
            {config.configured ? (
              <Cloud className="w-5 h-5" />
            ) : (
              <HardDrive className="w-5 h-5" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900">
                {config.configured
                  ? 'Connected to Supabase Cloud'
                  : 'Running in Local Prototype Mode (Default)'}
              </h2>
              <span
                data-testid="cloud-setup-status-badge"
                className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                  config.configured
                    ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                {config.configured ? 'Live Cloud' : 'Local Prototype'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
              {config.configured
                ? `Connected to ${config.urlHost}. Multi-tenant RLS, Supabase Storage uploads, Auth gating, and Realtime order alerts are active.`
                : 'Live cloud sync is opt-in (NEXT_PUBLIC_USE_SUPABASE="true"), so ThaliDesk runs 100% locally with pre-seeded Indian demo restaurants and localStorage persistence. Set the opt-in flag and Supabase credentials below whenever you are ready to connect Live Cloud.'}
            </p>
          </div>
        </div>
      </section>

      {/* Capability Checklist */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            icon: Database,
            title: 'Multi-Tenant Postgres',
            desc: 'restaurants, categories, menu_items, orders & restaurant_staff',
          },
          {
            icon: ShieldCheck,
            title: 'Strict Row-Level Security',
            desc: 'Owners access only their assigned restaurant_id; public reads active menus',
          },
          {
            icon: ImageIcon,
            title: 'Supabase Storage',
            desc: 'Public restaurant-assets bucket for logos, banners, dishes & UPI QRs',
          },
          {
            icon: Radio,
            title: 'Realtime Order Chime',
            desc: 'Instant push notifications on incoming customer orders per tenant',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5"
            >
              <Icon className="w-4 h-4 text-slate-800" />
              <h3 className="text-xs font-semibold text-slate-900">{item.title}</h3>
              <p className="text-[11px] text-slate-500 leading-relaxed">{item.desc}</p>
            </div>
          );
        })}
      </section>

      {/* 4-Step Setup + Env Snippet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Connect Supabase in 4 Steps
          </h3>
          <ol className="space-y-3 text-xs text-slate-600">
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-md bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <div>
                <p className="font-semibold text-slate-900">Create a Supabase project</p>
                <p className="mt-0.5 leading-relaxed">
                  Open your Supabase dashboard, create a project in the Mumbai (ap-south-1) region
                  for lowest latency in India.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-md bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <div>
                <p className="font-semibold text-slate-900">Run supabase/schema.sql</p>
                <p className="mt-0.5 leading-relaxed">
                  Paste the schema below into Supabase SQL Editor and click Run. This creates all
                  5 tables, strict RLS policies, the <code className="font-mono">restaurant-assets</code>{' '}
                  Storage bucket, and Realtime publication on orders.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-md bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <div>
                <p className="font-semibold text-slate-900">Add your two environment variables</p>
                <p className="mt-0.5 leading-relaxed">
                  Copy your Project URL and Anon (public) Key from Project Settings → API into{' '}
                  <code className="font-mono">.env.local</code> (or your deployment Secrets panel).
                  Never expose the service_role key in the frontend.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-md bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                4
              </span>
              <div>
                <p className="font-semibold text-slate-900">Assign your first Super Admin</p>
                <p className="mt-0.5 leading-relaxed">
                  Create an Auth user in Authentication → Users, then insert their UUID into{' '}
                  <code className="font-mono">public.restaurant_staff</code> with role{' '}
                  <code className="font-mono">&apos;super_admin&apos;</code> (snippet at bottom of SQL).
                </p>
              </div>
            </li>
          </ol>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Environment Variables</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Add to <code className="font-mono">.env.local</code> (also supports{' '}
                <code className="font-mono">VITE_SUPABASE_*</code>)
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyEnv}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0"
            >
              {copiedEnv ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy .env
                </>
              )}
            </button>
          </div>

          <pre className="rounded-lg bg-slate-950 text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed">
            {ENV_SNIPPET}
          </pre>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-lg border border-slate-200 p-3 bg-slate-50/70">
              <div className="font-mono text-[11px] text-slate-700 truncate">
                NEXT_PUBLIC_USE_SUPABASE
              </div>
              <div
                className={`text-[11px] font-semibold mt-1 ${
                  config.optInEnabled ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {config.optInEnabled ? 'Enabled ("true")' : 'Disabled (Local default)'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 bg-slate-50/70">
              <div className="font-mono text-[11px] text-slate-700 truncate">
                NEXT_PUBLIC_SUPABASE_URL
              </div>
              <div
                className={`text-[11px] font-semibold mt-1 ${
                  config.hasUrl ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {config.hasUrl ? `Set (${config.urlHost})` : 'Not set'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 bg-slate-50/70">
              <div className="font-mono text-[11px] text-slate-700 truncate">
                NEXT_PUBLIC_SUPABASE_ANON_KEY
              </div>
              <div
                className={`text-[11px] font-semibold mt-1 ${
                  config.hasAnonKey ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {config.hasAnonKey ? 'Configured' : 'Not set'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Schema SQL Viewer + One-Click Copy */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              supabase/schema.sql
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Complete tables, RLS policies, Storage bucket &amp; Realtime publication.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadSql}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Download .sql
            </button>
            <button
              type="button"
              onClick={handleCopySql}
              data-testid="copy-sql-button"
              className="h-8 px-3.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              {copiedSql ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied SQL
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy SQL
                </>
              )}
            </button>
          </div>
        </div>
        <pre
          tabIndex={0}
          aria-label="Supabase SQL schema"
          className="max-h-96 overflow-auto bg-slate-950 text-slate-200 p-4 text-[11px] font-mono leading-relaxed"
        >
          {SUPABASE_SCHEMA_SQL}
        </pre>
      </section>
    </div>
  );
}
