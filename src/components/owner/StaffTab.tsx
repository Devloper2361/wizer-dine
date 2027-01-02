'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  canActorManageTargetRole,
  DEFAULT_ROLE_PERMISSIONS,
  formatStaffRelativeTime,
  STAFF_OWNER_PROTECTED_PERMISSIONS,
  STAFF_PERMISSION_LABELS,
  STAFF_PERMISSIONS,
  STAFF_ROLE_META,
  STAFF_ROLES,
  summarizeStaffRoster,
} from '@/src/lib/staffRbacShared';
import type {
  PublicStaffMember,
  Restaurant,
  StaffActivityLog,
  StaffPermission,
  StaffPermissionOverrides,
  StaffRole,
  StaffShiftInfo,
} from '@/src/types';

interface StaffTabProps {
  restaurant: Restaurant;
  staff: PublicStaffMember[];
  activityLogs: StaffActivityLog[];
  staffRbacEnabled: boolean;
  activeShift: StaffShiftInfo | null;
  loading?: boolean;
  error?: string | null;
  authToken?: string | null;
  onRefresh: () => Promise<void> | void;
  onOpenPinSwitcher: () => void;
}

interface StaffFormState {
  id?: string;
  displayName: string;
  phone: string;
  email: string;
  role: StaffRole;
  pin: string;
  isActive: boolean;
  permissionOverrides: StaffPermissionOverrides;
}

const EMPTY_FORM: StaffFormState = {
  displayName: '',
  phone: '',
  email: '',
  role: 'cashier',
  pin: '',
  isActive: true,
  permissionOverrides: {},
};

const ACTIVITY_LABELS: Record<string, string> = {
  pin_login: 'Shift unlocked',
  pin_logout: 'Shift locked',
  pin_login_failed: 'Failed PIN attempt',
  staff_created: 'Staff added',
  role_updated: 'Role / permissions updated',
  pin_reset: 'PIN reset',
  staff_deactivated: 'Staff deactivated',
  permission_denied: 'Access denied',
};

export function StaffTab({
  restaurant,
  staff,
  activityLogs,
  staffRbacEnabled,
  activeShift,
  loading = false,
  error = null,
  authToken = null,
  onRefresh,
  onOpenPinSwitcher,
}: StaffTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<StaffFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const actorRole: string = activeShift?.role ?? 'owner';
  const summary = useMemo(() => summarizeStaffRoster(staff), [staff]);
  const accent = restaurant.primaryColor || '#C2410C';

  const authHeaders = () => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  };

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setActionError(null);
    setModalOpen(true);
  };

  const openEditModal = (member: PublicStaffMember) => {
    setForm({
      id: member.id,
      displayName: member.displayName,
      phone: member.phone,
      email: member.email,
      role: member.role,
      pin: '',
      isActive: member.isActive,
      permissionOverrides: { ...member.permissionOverrides },
    });
    setActionError(null);
    setModalOpen(true);
  };

  const toggleOverride = (perm: StaffPermission) => {
    setForm((prev) => {
      const defaults = DEFAULT_ROLE_PERMISSIONS[prev.role] ?? [];
      const defaultAllowed = defaults.includes(perm);
      const current = prev.permissionOverrides[perm];
      const nextOverrides: StaffPermissionOverrides = { ...prev.permissionOverrides };
      if (current === undefined) {
        nextOverrides[perm] = !defaultAllowed;
      } else {
        delete nextOverrides[perm];
      }
      return { ...prev, permissionOverrides: nextOverrides };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    if (form.displayName.trim().length < 2) {
      setActionError('Enter a staff name with at least 2 characters.');
      return;
    }
    if (!form.id && !/^\d{4,6}$/.test(form.pin.trim())) {
      setActionError('Set a 4 to 6 digit numeric PIN for this team member.');
      return;
    }
    if (form.id && form.pin.trim() && !/^\d{4,6}$/.test(form.pin.trim())) {
      setActionError('New PIN must be 4 to 6 numeric digits.');
      return;
    }

    setSaving(true);
    try {
      const isEdit = Boolean(form.id);
      const url = isEdit
        ? `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/staff/${encodeURIComponent(form.id!)}`
        : `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/staff`;
      const payload: Record<string, unknown> = {
        displayName: form.displayName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        role: form.role,
        isActive: form.isActive,
        permissionOverrides: form.permissionOverrides,
      };
      if (form.pin.trim()) {
        payload.pin = form.pin.trim();
      }

      const res = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: authHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || 'Could not save staff member.');
        return;
      }
      setModalOpen(false);
      setToastMsg(isEdit ? 'Staff profile updated.' : 'New team member added.');
      await onRefresh();
    } catch {
      setActionError('Network error while saving staff member.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnlockPin = async (member: PublicStaffMember) => {
    setBusyId(member.id);
    setToastMsg(null);
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/staff/${encodeURIComponent(member.id)}`,
        {
          method: 'PATCH',
          headers: authHeaders(),
          credentials: 'same-origin',
          body: JSON.stringify({ unlockPin: true }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToastMsg(data.error || 'Could not unlock PIN.');
        return;
      }
      setToastMsg(`${member.displayName}'s PIN lockout cleared.`);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (member: PublicStaffMember) => {
    setBusyId(member.id);
    setToastMsg(null);
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/staff/${encodeURIComponent(member.id)}`,
        {
          method: 'PATCH',
          headers: authHeaders(),
          credentials: 'same-origin',
          body: JSON.stringify({ isActive: !member.isActive }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToastMsg(data.error || 'Could not update account status.');
        return;
      }
      setToastMsg(
        member.isActive
          ? `${member.displayName} deactivated.`
          : `${member.displayName} reactivated.`
      );
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (member: PublicStaffMember) => {
    setBusyId(member.id);
    setToastMsg(null);
    try {
      const res = await fetch(
        `/api/owner/tenants/${encodeURIComponent(restaurant.id)}/staff/${encodeURIComponent(member.id)}`,
        {
          method: 'DELETE',
          headers: authHeaders(),
          credentials: 'same-origin',
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToastMsg(data.error || 'Could not remove staff member.');
        return;
      }
      setToastMsg(`${member.displayName} removed from team.`);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  if (!staffRbacEnabled) {
    return (
      <section className="rounded-3xl border border-amber-200 bg-amber-50/80 p-6 sm:p-8 space-y-3">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-amber-950">
              Staff Roles &amp; PIN Switching is Currently Turned Off
            </h2>
            <p className="text-sm text-amber-900/90 leading-relaxed">
              This restaurant&apos;s Owner Panel stays fully accessible without role
              restrictions. All saved team members, hashed PINs, permission overrides, and
              shift logs are safely preserved and will resume automatically if this module
              is re-enabled.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-zinc-900">Team &amp; Shift Access</h2>
          <p className="text-xs text-zinc-500">
            Manage roles, custom permissions, and shared-tablet PIN switching for{' '}
            {restaurant.name}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="h-9 px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onOpenPinSwitcher}
            className="h-9 px-3.5 rounded-xl border border-zinc-900/15 bg-zinc-900 hover:bg-zinc-800 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Switch Staff / PIN Pad
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="h-9 px-3.5 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95"
            style={{ backgroundColor: accent }}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Team Member
          </button>
        </div>
      </div>

      {/* Toast / Error */}
      {(toastMsg || error) && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-2 border ${
            error
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{error || toastMsg}</span>
          {toastMsg && !error && (
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white border border-zinc-200/80 p-4 shadow-[0_1px_6px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between text-xs text-zinc-500 font-medium">
            <span>Active Staff</span>
            <Users className="w-4 h-4 text-zinc-400" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
            {summary.active}
          </p>
          <p className="text-[11px] text-zinc-400 mt-0.5">{summary.total} total roster</p>
        </div>
        <div className="rounded-2xl bg-white border border-zinc-200/80 p-4 shadow-[0_1px_6px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between text-xs text-zinc-500 font-medium">
            <span>Owners &amp; Managers</span>
            <UserCog className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
            {summary.ownersAndManagers}
          </p>
          <p className="text-[11px] text-zinc-400 mt-0.5">Full ops oversight</p>
        </div>
        <div className="rounded-2xl bg-white border border-zinc-200/80 p-4 shadow-[0_1px_6px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between text-xs text-zinc-500 font-medium">
            <span>Front of House</span>
            <UserCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
            {summary.frontOfHouse}
          </p>
          <p className="text-[11px] text-zinc-400 mt-0.5">Cashiers &amp; waiters</p>
        </div>
        <div className="rounded-2xl bg-white border border-zinc-200/80 p-4 shadow-[0_1px_6px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between text-xs text-zinc-500 font-medium">
            <span>Kitchen / Locked</span>
            <Lock
              className={`w-4 h-4 ${summary.lockedCount > 0 ? 'text-rose-500' : 'text-orange-500'}`}
            />
          </div>
          <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
            {summary.kitchenCrew}
            {summary.lockedCount > 0 && (
              <span className="text-sm font-semibold text-rose-600 ml-1.5">
                ({summary.lockedCount} locked)
              </span>
            )}
          </p>
          <p className="text-[11px] text-zinc-400 mt-0.5">KDS chefs &amp; lockouts</p>
        </div>
      </div>

      {/* Staff Roster Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {staff.length === 0 ? (
          <div className="md:col-span-2 rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center text-sm text-zinc-500">
            No staff members added yet. Add your first manager, cashier, chef, or waiter
            to enable PIN shift switching.
          </div>
        ) : (
          staff.map((member) => {
            const meta = STAFF_ROLE_META[member.role];
            const manageable = canActorManageTargetRole(actorRole, member.role);
            const isBusy = busyId === member.id;
            const customCount = Object.keys(member.permissionOverrides ?? {}).length;
            return (
              <div
                key={member.id}
                className={`rounded-2xl bg-white border p-5 flex flex-col gap-3.5 transition ${
                  member.isActive
                    ? 'border-zinc-200/80 shadow-[0_1px_8px_rgba(0,0,0,0.03)]'
                    : 'border-zinc-200/60 opacity-70 bg-zinc-50/70'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-zinc-900 truncate">
                        {member.displayName}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border bg-zinc-900 text-white border-zinc-800`}
                      >
                        {meta.label}
                      </span>
                      {!member.isActive && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-200 text-zinc-700">
                          Inactive
                        </span>
                      )}
                      {member.isLocked && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-100 text-rose-700 inline-flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          PIN Locked
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 mt-1">
                      {member.phone || member.email || meta.stationLabel}
                      {member.phone && member.email ? ` · ${member.email}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-zinc-400 shrink-0">
                    {formatStaffRelativeTime(member.lastLoginAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-600">
                  <span className="px-2 py-1 rounded-lg bg-zinc-100 font-medium">
                    {meta.stationLabel}
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-zinc-100 font-medium">
                    {member.effectivePermissions.length} permissions
                  </span>
                  {customCount > 0 && (
                    <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                      {customCount} custom override{customCount > 1 ? 's' : ''}
                    </span>
                  )}
                  <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-medium">
                    {member.hasPin ? 'PIN configured' : 'No PIN'}
                  </span>
                </div>

                {manageable && (
                  <div className="pt-2 border-t border-zinc-100 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(member)}
                      className="h-8 px-3 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-[11px] font-semibold text-zinc-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound className="w-3 h-3" />
                      Edit / Reset PIN
                    </button>
                    {member.isLocked && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUnlockPin(member)}
                        className="h-8 px-3 rounded-lg bg-amber-100 hover:bg-amber-200 text-[11px] font-semibold text-amber-900 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Unlock className="w-3 h-3" />
                        Unlock PIN
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleActive(member)}
                      className="h-8 px-3 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-[11px] font-semibold text-zinc-700 cursor-pointer disabled:opacity-50"
                    >
                      {member.isActive ? 'Deactivate' : 'Reactivate'}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(member)}
                      aria-label={`Remove ${member.displayName}`}
                      className="ml-auto h-8 w-8 rounded-lg border border-zinc-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-zinc-500 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Recent Activity Log */}
      <section className="rounded-2xl bg-white border border-zinc-200/80 overflow-hidden shadow-[0_1px_8px_rgba(0,0,0,0.03)]">
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-zinc-500" />
            <h3 className="text-sm font-bold text-zinc-900">Recent Access Activity</h3>
          </div>
          <span className="text-[11px] text-zinc-400">{activityLogs.length} events</span>
        </div>
        {activityLogs.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-zinc-500">
            No shift switches or access changes recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 max-h-[340px] overflow-y-auto">
            {activityLogs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-900 truncate">
                    {log.staffName || 'Team Member'}{' '}
                    <span className="font-normal text-zinc-500">
                      · {ACTIVITY_LABELS[log.action] || log.action}
                    </span>
                  </p>
                  <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                    Role: {log.staffRole || 'staff'}
                    {log.resource ? ` · ${log.resource}` : ''}
                  </p>
                </div>
                <span className="text-[11px] text-zinc-400 shrink-0">
                  {formatStaffRelativeTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit / Reset PIN Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 backdrop-blur-xs p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-modal-title"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl max-h-[90vh] rounded-3xl bg-white shadow-2xl border border-zinc-200 flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 id="staff-modal-title" className="text-base font-bold text-zinc-900">
                  {form.id ? 'Edit Team Member & PIN' : 'Add Team Member'}
                </h3>
                <p className="text-xs text-zinc-500">
                  PINs are securely hashed before saving and never shown again.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-zinc-100 text-zinc-500 inline-flex items-center justify-center cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              {actionError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
                  {actionError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1 text-xs font-medium text-zinc-700">
                  <span>Full Name *</span>
                  <input
                    type="text"
                    required
                    value={form.displayName}
                    onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
                    placeholder="e.g. Rohan Kulkarni"
                    className="w-full h-10 rounded-xl border border-zinc-200 px-3 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium text-zinc-700">
                  <span>Role *</span>
                  <select
                    value={form.role}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        role: e.target.value as StaffRole,
                        permissionOverrides: {},
                      }))
                    }
                    className="w-full h-10 rounded-xl border border-zinc-200 px-3 text-sm text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
                  >
                    {STAFF_ROLES.filter((r) => canActorManageTargetRole(actorRole, r)).map(
                      (role) => (
                        <option key={role} value={role}>
                          {STAFF_ROLE_META[role].label} — {STAFF_ROLE_META[role].stationLabel}
                        </option>
                      )
                    )}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-medium text-zinc-700">
                  <span>Mobile Number</span>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full h-10 rounded-xl border border-zinc-200 px-3 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium text-zinc-700">
                  <span>Email (Optional)</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="name@restaurant.in"
                    className="w-full h-10 rounded-xl border border-zinc-200 px-3 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs font-medium text-zinc-700">
                <span>
                  {form.id ? 'Reset Tablet PIN (leave blank to keep current)' : 'Tablet PIN (4–6 digits) *'}
                </span>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  maxLength={6}
                  value={form.pin}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, pin: e.target.value.replace(/\D/g, '').slice(0, 6) }))
                  }
                  placeholder="Enter 4–6 numeric digits"
                  className="w-full h-10 rounded-xl border border-zinc-200 px-3 text-sm font-mono tracking-widest text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
                />
              </label>

              {form.role !== 'owner' && (
                <div className="space-y-2 pt-2 border-t border-zinc-100">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-800">
                      Permission Overrides
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      Defaults shown for {STAFF_ROLE_META[form.role].label}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {STAFF_PERMISSIONS.map((perm) => {
                      const isFrontline =
                        form.role === 'cashier' ||
                        form.role === 'chef' ||
                        form.role === 'waiter';
                      const isProtected =
                        isFrontline &&
                        (STAFF_OWNER_PROTECTED_PERMISSIONS as readonly string[]).includes(
                          perm
                        );
                      const defaultAllowed = (
                        DEFAULT_ROLE_PERMISSIONS[form.role] ?? []
                      ).includes(perm);
                      const overrideVal = form.permissionOverrides[perm];
                      const effectiveAllowed = isProtected
                        ? false
                        : overrideVal !== undefined
                          ? overrideVal
                          : defaultAllowed;
                      return (
                        <label
                          key={perm}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                            isProtected
                              ? 'bg-zinc-50 border-zinc-100 text-zinc-400 cursor-not-allowed'
                              : overrideVal !== undefined
                                ? 'bg-amber-50/70 border-amber-200 text-zinc-900 cursor-pointer'
                                : 'bg-white border-zinc-200 text-zinc-700 cursor-pointer hover:bg-zinc-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={isProtected}
                            checked={effectiveAllowed}
                            onChange={() => toggleOverride(perm)}
                            className="rounded border-zinc-300"
                          />
                          <span className="truncate flex-1">
                            {STAFF_PERMISSION_LABELS[perm].label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-zinc-100 bg-zinc-50/80 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-10 px-4 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: accent }}
              >
                {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Add Member'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
