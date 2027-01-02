import type {
  OwnerTab,
  PublicStaffMember,
  StaffMember,
  StaffPermission,
  StaffPermissionOverrides,
  StaffRole,
  StaffSummary,
} from '@/src/types';

export const STAFF_RBAC_FLAG_KEY = 'core_role_access' as const;

export const STAFF_ROLES: readonly StaffRole[] = [
  'owner',
  'manager',
  'cashier',
  'chef',
  'waiter',
] as const;

export const STAFF_PERMISSIONS: readonly StaffPermission[] = [
  'orders:view',
  'orders:manage',
  'pos:use',
  'kds:use',
  'menu:edit',
  'inventory:view',
  'inventory:manage',
  'coupons:manage',
  'crm:view',
  'crm:edit',
  'feedback:manage',
  'analytics:view',
  'expenses:manage',
  'settings:edit',
  'staff:manage',
  'reservations:view',
  'reservations:manage',
  'tables:dinein_order',
  'billing:print',
] as const;

export const STAFF_OWNER_PROTECTED_PERMISSIONS: readonly StaffPermission[] = [
  'staff:manage',
  'settings:edit',
] as const;

export const STAFF_PERMISSION_LABELS: Record<
  StaffPermission,
  { label: string; group: 'Operations' | 'Growth' | 'Admin' }
> = {
  'orders:view': { label: 'View Live Orders', group: 'Operations' },
  'orders:manage': { label: 'Update Order Status', group: 'Operations' },
  'pos:use': { label: 'Counter POS Billing', group: 'Operations' },
  'kds:use': { label: 'Kitchen Display (KDS)', group: 'Operations' },
  'tables:dinein_order': { label: 'Tables & Dine-In QR', group: 'Operations' },
  'billing:print': { label: 'Print KOT & Bills', group: 'Operations' },
  'menu:edit': { label: 'Edit Menu & Prices', group: 'Growth' },
  'inventory:view': { label: 'View Inventory & Stock', group: 'Operations' },
  'inventory:manage': { label: 'Manage Stock & Recipes', group: 'Operations' },
  'coupons:manage': { label: 'Manage Coupons', group: 'Growth' },
  'crm:view': { label: 'View Customer CRM', group: 'Growth' },
  'crm:edit': { label: 'Edit CRM & Campaigns', group: 'Growth' },
  'feedback:manage': { label: 'Feedback Inbox', group: 'Growth' },
  'analytics:view': { label: 'View Analytics & P&L', group: 'Admin' },
  'expenses:manage': { label: 'Manage Operating Expenses', group: 'Admin' },
  'settings:edit': { label: 'Store & Payment Settings', group: 'Admin' },
  'staff:manage': { label: 'Manage Staff & Roles', group: 'Admin' },
  'reservations:view': { label: 'View Floor & Reservations', group: 'Operations' },
  'reservations:manage': { label: 'Manage Bookings & Waitlist', group: 'Operations' },
};

export const STAFF_ROLE_META: Record<
  StaffRole,
  {
    label: string;
    stationLabel: string;
    badgeClass: string;
    description: string;
    defaultTab: OwnerTab;
  }
> = {
  owner: {
    label: 'Owner',
    stationLabel: 'Full Access',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    description: 'Unrestricted access across billing, staff, settings, and analytics.',
    defaultTab: 'orders',
  },
  manager: {
    label: 'Manager',
    stationLabel: 'Floor Ops',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
    description: 'Runs daily operations, menu, offers, CRM, and frontline staff.',
    defaultTab: 'orders',
  },
  cashier: {
    label: 'Cashier',
    stationLabel: 'POS Counter',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    description: 'Walk-in POS billing, KOT/bill printing, live orders, and dine-in tables.',
    defaultTab: 'pos',
  },
  chef: {
    label: 'Chef',
    stationLabel: 'Kitchen',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-400/30',
    description: 'Strictly scoped to Kitchen Display (KDS) and incoming order view.',
    defaultTab: 'kds',
  },
  waiter: {
    label: 'Waiter',
    stationLabel: 'Dining Floor',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-400/30',
    description: 'Views live orders, manages dine-in QR tables, and prints table bills.',
    defaultTab: 'orders',
  },
};

export const DEFAULT_ROLE_PERMISSIONS: Record<StaffRole, readonly StaffPermission[]> = {
  owner: STAFF_PERMISSIONS,
  manager: [
    'orders:view',
    'orders:manage',
    'pos:use',
    'kds:use',
    'menu:edit',
    'inventory:view',
    'inventory:manage',
    'coupons:manage',
    'crm:view',
    'crm:edit',
    'feedback:manage',
    'analytics:view',
    'expenses:manage',
    'settings:edit',
    'staff:manage',
    'reservations:view',
    'reservations:manage',
    'tables:dinein_order',
    'billing:print',
  ],
  cashier: [
    'orders:view',
    'orders:manage',
    'pos:use',
    'reservations:view',
    'billing:print',
    'tables:dinein_order',
  ],
  chef: ['orders:view', 'kds:use', 'inventory:view'],
  waiter: [
    'orders:view',
    'reservations:view',
    'reservations:manage',
    'tables:dinein_order',
    'billing:print',
  ],
};

export const OWNER_TAB_REQUIRED_PERMISSION: Record<OwnerTab, StaffPermission> = {
  pos: 'pos:use',
  orders: 'orders:view',
  kds: 'kds:use',
  reservations: 'reservations:view',
  menu: 'menu:edit',
  inventory: 'inventory:view',
  analytics: 'analytics:view',
  coupons: 'coupons:manage',
  crm: 'crm:view',
  qr_posters: 'tables:dinein_order',
  settings: 'settings:edit',
  staff: 'staff:manage',
};

export const LOCAL_DEMO_PIN_HINTS: ReadonlyArray<{
  role: StaffRole;
  label: string;
  pin: string;
}> = [
  { role: 'owner', label: 'Owner', pin: '1111' },
  { role: 'manager', label: 'Manager', pin: '2222' },
  { role: 'cashier', label: 'Cashier', pin: '3333' },
  { role: 'chef', label: 'Chef', pin: '4444' },
  { role: 'waiter', label: 'Waiter', pin: '5555' },
];

export const PIN_MAX_FAILED_ATTEMPTS = 5;
export const PIN_LOCKOUT_DURATION_MS = 5 * 60 * 1000;
export const STAFF_SHIFT_TTL_SECONDS = 12 * 60 * 60;

export function isValidStaffRole(value: unknown): value is StaffRole {
  return (
    typeof value === 'string' &&
    (STAFF_ROLES as readonly string[]).includes(value)
  );
}

export function isValidStaffPermission(value: unknown): value is StaffPermission {
  return (
    typeof value === 'string' &&
    (STAFF_PERMISSIONS as readonly string[]).includes(value)
  );
}

export function isValidStaffPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{4,6}$/.test(pin);
}

export function sanitizePermissionOverrides(
  raw: unknown
): StaffPermissionOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: StaffPermissionOverrides = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (isValidStaffPermission(key) && typeof val === 'boolean') {
      result[key] = val;
    }
  }
  return result;
}

export function resolveEffectivePermissions(
  role: StaffRole,
  overrides?: StaffPermissionOverrides | null
): StaffPermission[] {
  const base = new Set<StaffPermission>(DEFAULT_ROLE_PERMISSIONS[role] ?? []);
  const cleanOverrides = sanitizePermissionOverrides(overrides);
  if (role === 'owner') {
    return [...STAFF_PERMISSIONS];
  }
  const isFrontlineOrKitchen =
    role === 'cashier' || role === 'chef' || role === 'waiter';
  for (const [permKey, allow] of Object.entries(cleanOverrides)) {
    const perm = permKey as StaffPermission;
    if (
      allow &&
      isFrontlineOrKitchen &&
      (STAFF_OWNER_PROTECTED_PERMISSIONS as readonly string[]).includes(perm)
    ) {
      continue;
    }
    if (allow) {
      base.add(perm);
    } else {
      base.delete(perm);
    }
  }
  return STAFF_PERMISSIONS.filter((p) => base.has(p));
}

export function hasStaffPermission(
  role: StaffRole,
  overrides: StaffPermissionOverrides | null | undefined,
  permission: StaffPermission
): boolean {
  return resolveEffectivePermissions(role, overrides).includes(permission);
}

export function canActorManageTargetRole(
  actorRole: string | null | undefined,
  targetRole: StaffRole
): boolean {
  if (actorRole === 'super_admin' || actorRole === 'owner') {
    return true;
  }
  if (actorRole === 'manager') {
    return targetRole === 'cashier' || targetRole === 'chef' || targetRole === 'waiter';
  }
  return false;
}

export function isStaffPinLocked(
  member: Pick<StaffMember, 'pinLockedUntil'>,
  nowMs: number = Date.now()
): { locked: boolean; retryAfterSeconds: number } {
  if (!member.pinLockedUntil) {
    return { locked: false, retryAfterSeconds: 0 };
  }
  const lockedMs = Date.parse(member.pinLockedUntil);
  if (!Number.isFinite(lockedMs) || lockedMs <= nowMs) {
    return { locked: false, retryAfterSeconds: 0 };
  }
  return {
    locked: true,
    retryAfterSeconds: Math.max(1, Math.ceil((lockedMs - nowMs) / 1000)),
  };
}

export function sanitizeStaffMember(
  row: StaffMember,
  nowMs: number = Date.now()
): PublicStaffMember {
  const overrides = sanitizePermissionOverrides(row.permissionOverrides);
  const effectivePermissions = resolveEffectivePermissions(row.role, overrides);
  const lockState = isStaffPinLocked(row, nowMs);
  return {
    id: row.id,
    userId: row.userId ?? null,
    restaurantId: row.restaurantId,
    displayName: row.displayName,
    phone: row.phone,
    email: row.email,
    role: row.role,
    isActive: Boolean(row.isActive),
    hasPin: typeof row.pinHash === 'string' && row.pinHash.startsWith('scrypt:'),
    permissionOverrides: overrides,
    effectivePermissions,
    failedPinAttempts: Math.max(0, Number(row.failedPinAttempts) || 0),
    pinLockedUntil: lockState.locked ? row.pinLockedUntil ?? null : null,
    isLocked: lockState.locked,
    lastLoginAt: row.lastLoginAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function summarizeStaffRoster(
  staff: readonly PublicStaffMember[]
): StaffSummary {
  let active = 0;
  let ownersAndManagers = 0;
  let frontOfHouse = 0;
  let kitchenCrew = 0;
  let lockedCount = 0;
  for (const m of staff) {
    if (m.isActive) active += 1;
    if (m.isLocked) lockedCount += 1;
    if (m.isActive) {
      if (m.role === 'owner' || m.role === 'manager') ownersAndManagers += 1;
      else if (m.role === 'cashier' || m.role === 'waiter') frontOfHouse += 1;
      else if (m.role === 'chef') kitchenCrew += 1;
    }
  }
  return { total: staff.length, active, ownersAndManagers, frontOfHouse, kitchenCrew, lockedCount };
}

export function getFirstAllowedOwnerTab(
  role: StaffRole,
  overrides?: StaffPermissionOverrides | null
): OwnerTab {
  const perms = resolveEffectivePermissions(role, overrides);
  const preferred = STAFF_ROLE_META[role]?.defaultTab ?? 'orders';
  if (perms.includes(OWNER_TAB_REQUIRED_PERMISSION[preferred])) {
    return preferred;
  }
  const orderedTabs: OwnerTab[] = [
    'kds', 'reservations', 'pos', 'orders', 'inventory', 'qr_posters', 'menu', 'coupons', 'crm', 'analytics', 'settings', 'staff',
  ];
  for (const tab of orderedTabs) {
    if (perms.includes(OWNER_TAB_REQUIRED_PERMISSION[tab])) return tab;
  }
  return 'orders';
}

export function formatStaffRelativeTime(iso?: string | null): string {
  if (!iso) return 'Never';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const DEMO_STAFF_PIN_HASHES: Record<StaffRole, string> = {
  owner: 'scrypt:a1b2c3d4e5f60718293a4b5c6d7e8f90:72c9581c4f1aef996e1560d58ffdab116cfb58f0dc9b07814f9bc9da872864b08602f67a30dbbc52aa29ca910a75b0f1595cf32263f88b08a43afcb317cb4afc',
  manager: 'scrypt:b2c3d4e5f60718293a4b5c6d7e8f90a1:f28e9b99e28cbdc65df30a163e785bf439a461508aea138f3edcd20f560ee9e86599edf3fa7acbc595cd6a8bbda9251685406a85cbde62771760588625f6a840',
  cashier: 'scrypt:c3d4e5f60718293a4b5c6d7e8f90a1b2:919d76acc03faee143ba0c1a387776a44a6fdfd77c2af331e4d7a2b6a217637bd916bf85745eefc99bb6875768be818390e271eda5af2a3489071d08388c77e3',
  chef: 'scrypt:d4e5f60718293a4b5c6d7e8f90a1b2c3:46d7a2461516805d87a0d9f7c50e8d53cf66c1b6b64a8fd9f5709b5f9009bfdc4f70bea899660d15633570dc74f554da2a702ca4b2f1f2e05a8993d4c53ea9ed',
  waiter: 'scrypt:e5f60718293a4b5c6d7e8f90a1b2c3d4:f35f7b009d990ee5f5655ca36585c4d6288b70efd12fb54de6c4429e1406d5a845fac47e77b08adaa9d064e4c0c4ce42f7e8159981880230a425441a80588dc8',
};
