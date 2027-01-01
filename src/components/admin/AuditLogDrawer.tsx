'use client';

import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type {
  Restaurant,
  SuperAdminAuditAction,
  SuperAdminAuditLog,
} from '@/src/types';

interface AuditLogDrawerProps {
  logs: SuperAdminAuditLog[];
  restaurants: Restaurant[];
  loading?: boolean;
  onRefresh?: () => void;
}

const ACTION_META: Record<
  SuperAdminAuditAction,
  {
    label: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  impersonate_start: {
    label: 'Impersonation Started',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Eye,
  },
  impersonate_end: {
    label: 'Impersonation Ended',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: LogOut,
  },
  billing_suspend: {
    label: 'Billing Suspended',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: Ban,
  },
  billing_past_due: {
    label: 'Marked Past Due',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
    icon: Clock,
  },
  billing_reactivate: {
    label: 'Billing Reactivated',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
};

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AuditLogDrawer({
  logs,
  restaurants,
  loading = false,
  onRefresh,
}: AuditLogDrawerProps) {
  const [tenantFilter, setTenantFilter] = useState<string>('all');

  const restaurantMap = useMemo(() => {
    const map = new Map<string, Restaurant>();
    for (const r of restaurants) map.set(r.id, r);
    return map;
  }, [restaurants]);

  const filteredLogs = useMemo(() => {
    const list =
      tenantFilter === 'all'
        ? logs
        : logs.filter((entry) => entry.restaurantId === tenantFilter);
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [logs, tenantFilter]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4.5 h-4.5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Super Admin Audit Log
            </h2>
            <p className="text-xs text-slate-500">
              Immutable trail of tenant impersonations and billing status changes
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter audit logs by restaurant"
            value={tenantFilter}
            onChange={(e) => setTenantFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none"
          >
            <option value="all">All Restaurants</option>
            {restaurants.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          ) : null}
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
          <p className="text-sm font-semibold text-slate-700">
            No audit events recorded yet
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Impersonation sessions and billing status updates will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Restaurant</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredLogs.map((log) => {
                const rest = restaurantMap.get(log.restaurantId);
                const meta = ACTION_META[log.action] ?? ACTION_META.billing_reactivate;
                const Icon = meta.icon;
                return (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 whitespace-nowrap text-slate-500 font-mono text-[11px]">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {rest?.name ?? log.restaurantId}
                      </div>
                      {rest?.slug ? (
                        <div className="text-[11px] text-slate-400 font-mono">
                          {rest.slug}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{meta.label}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600">
                      {log.actorId}
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-sm">
                      {log.reason || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
