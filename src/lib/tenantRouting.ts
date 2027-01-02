export const DEFAULT_BASE_DOMAINS: readonly string[] = ['thalidesk.in'] as const;

export const DEFAULT_PRIMARY_BASE_DOMAIN = 'thalidesk.in';

export const CUSTOM_DOMAIN_CNAME_TARGET = 'cname.vercel-dns.com';

export const RESERVED_SUBDOMAINS: readonly string[] = [
  'www',
  'admin',
  'owner',
  'app',
  'api',
  'auth',
  'cdn',
  'static',
  'assets',
  'mail',
  'support',
  'billing',
  'status',
] as const;

const RESERVED_SUBDOMAIN_SET = new Set<string>(RESERVED_SUBDOMAINS);

export const PLATFORM_EXACT_HOSTS: readonly string[] = [
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
] as const;

export const PLATFORM_HOST_SUFFIXES: readonly string[] = [
  '.vercel.app',
  '.ai.studio',
  '.aistudio.google.com',
  '.googleusercontent.com',
  '.web.app',
  '.firebaseapp.com',
  '.run.app',
] as const;

const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const PORT_RE = /^[0-9]{1,5}$/;
const TLD_RE = /^[a-z]{2,63}$/;
const FORBIDDEN_HOST_CHARS_RE = /[\s\u0000-\u001F\u007F\\/?#@%*,;'"`<>^|{}[\]]/;

const STATIC_EXT_RE =
  /\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|mjs|map|txt|xml|json|woff|woff2|ttf|eot|webmanifest)$/i;

export type TenantHostResolution =
  | { type: 'platform'; hostname: string }
  | { type: 'subdomain'; hostname: string; value: string; baseDomain: string }
  | { type: 'custom_domain'; hostname: string; value: string }
  | { type: 'invalid'; hostname: string; reason: string };

export interface DomainValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Reads configured base platform domains from env or falls back to DEFAULT_BASE_DOMAINS.
 */
export function getConfiguredBaseDomains(): string[] {
  const raw =
    process.env.NEXT_PUBLIC_PLATFORM_BASE_DOMAINS ||
    process.env.PLATFORM_BASE_DOMAINS ||
    '';
  if (!raw.trim()) {
    return [...DEFAULT_BASE_DOMAINS];
  }
  const parsed = raw
    .split(',')
    .map((d) => normalizeHostname(d))
    .filter((d): d is string => Boolean(d));
  const unique = Array.from(new Set([...parsed, ...DEFAULT_BASE_DOMAINS]));
  return unique.length > 0 ? unique : [...DEFAULT_BASE_DOMAINS];
}

/**
 * Strictly normalizes an incoming Host header or domain string to protect against
 * Host Header Injection, path traversal, multi-host smuggling, and malformed values.
 *
 * Returns `null` when invalid or empty.
 */
export function normalizeHostname(rawHost: unknown): string | null {
  if (typeof rawHost !== 'string') return null;
  const trimmed = rawHost.trim();
  if (!trimmed || trimmed.length > 259) return null;

  // Allow strictly bracketed IPv6 loopback like `[::1]` or `[::1]:3000`
  if (trimmed.startsWith('[')) {
    const match = trimmed.match(/^\[([0-9a-fA-F:]+)\](?::([0-9]{1,5}))?$/);
    if (!match) return null;
    const addr = match[1].toLowerCase();
    if (match[2]) {
      const port = Number(match[2]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    }
    return addr === '::1' ? '::1' : null;
  }

  // Reject whitespace, control chars, slashes, query/fragment, commas, quotes, etc.
  if (FORBIDDEN_HOST_CHARS_RE.test(trimmed)) return null;

  // Split optional :port strictly (at most one colon)
  let hostPart = trimmed;
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx !== -1) {
    if (trimmed.indexOf(':', colonIdx + 1) !== -1) return null;
    const portPart = trimmed.slice(colonIdx + 1);
    if (!PORT_RE.test(portPart)) return null;
    const portNum = Number(portPart);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return null;
    hostPart = trimmed.slice(0, colonIdx);
  }

  const lower = hostPart.toLowerCase();
  const canonical = lower.endsWith('.') ? lower.slice(0, -1) : lower;
  if (!canonical || canonical.length > 253) return null;
  if (canonical.startsWith('.') || canonical.endsWith('.') || canonical.includes('..')) {
    return null;
  }

  // Single-label localhost is valid; IPv4 literal checked cleanly
  if (canonical === 'localhost') return 'localhost';
  if (IPV4_RE.test(canonical)) {
    const octets = canonical.split('.').map(Number);
    if (octets.every((n) => n >= 0 && n <= 255)) {
      return canonical;
    }
    return null;
  }

  const labels = canonical.split('.');
  if (labels.length < 2) return null;
  for (const label of labels) {
    if (!LABEL_RE.test(label)) return null;
  }

  return canonical;
}

/**
 * Checks whether a normalized hostname belongs to local dev, preview iframes,
 * hosting providers, or a bare platform root domain.
 */
export function isPreviewOrPlatformHost(
  normalizedHostname: string,
  baseDomains: readonly string[] = DEFAULT_BASE_DOMAINS
): boolean {
  if (!normalizedHostname) return true;
  if ((PLATFORM_EXACT_HOSTS as readonly string[]).includes(normalizedHostname)) {
    return true;
  }
  if (IPV4_RE.test(normalizedHostname)) return true;

  for (const suffix of PLATFORM_HOST_SUFFIXES) {
    if (
      normalizedHostname === suffix.slice(1) ||
      normalizedHostname.endsWith(suffix)
    ) {
      return true;
    }
  }

  for (const rawBase of baseDomains) {
    const base = normalizeHostname(rawBase);
    if (!base) continue;
    if (normalizedHostname === base) return true;
  }

  return false;
}

/**
 * Validates a restaurant subdomain label (e.g., "spice-route").
 * Empty string is allowed because subdomain is optional.
 */
export function validateSubdomain(value: unknown): DomainValidationResult {
  if (value === undefined || value === null) {
    return { valid: true, normalized: '' };
  }
  if (typeof value !== 'string') {
    return { valid: false, normalized: '', error: 'Subdomain must be text.' };
  }
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  if (trimmed.length < 2) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Subdomain must be at least 2 characters.',
    };
  }
  if (trimmed.length > 63) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Subdomain cannot exceed 63 characters.',
    };
  }
  if (trimmed.includes('.') || FORBIDDEN_HOST_CHARS_RE.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Use only lowercase letters, numbers, and hyphens (no dots or spaces).',
    };
  }
  if (!LABEL_RE.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Subdomain must start and end with a letter or number (hyphens allowed in between).',
    };
  }
  if (RESERVED_SUBDOMAIN_SET.has(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: `"${trimmed}" is a reserved system subdomain.`,
    };
  }
  return { valid: true, normalized: trimmed };
}

/**
 * Validates a restaurant custom domain hostname (e.g., "order.spiceroute.in").
 * Empty string is allowed because custom domain is optional.
 */
export function validateCustomDomain(
  value: unknown,
  baseDomains: readonly string[] = DEFAULT_BASE_DOMAINS
): DomainValidationResult {
  if (value === undefined || value === null) {
    return { valid: true, normalized: '' };
  }
  if (typeof value !== 'string') {
    return { valid: false, normalized: '', error: 'Custom domain must be text.' };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed.toLowerCase(),
      error: 'Enter only the hostname without http:// or https:// (e.g. order.myrestaurant.com).',
    };
  }
  if (trimmed.includes(':')) {
    return {
      valid: false,
      normalized: trimmed.toLowerCase(),
      error: 'Custom domain cannot include a port number.',
    };
  }
  const normalized = normalizeHostname(trimmed);
  if (!normalized || !normalized.includes('.') || IPV4_RE.test(normalized)) {
    return {
      valid: false,
      normalized: trimmed.toLowerCase(),
      error: 'Enter a valid domain hostname (e.g. order.spiceroute.in).',
    };
  }
  const labels = normalized.split('.');
  const tld = labels[labels.length - 1];
  if (!TLD_RE.test(tld)) {
    return {
      valid: false,
      normalized,
      error: 'Custom domain must end with a valid top-level domain (e.g. .in, .com).',
    };
  }
  if (isPreviewOrPlatformHost(normalized, baseDomains)) {
    return {
      valid: false,
      normalized,
      error: 'Platform or preview domains cannot be used as a custom domain.',
    };
  }
  for (const rawBase of baseDomains) {
    const base = normalizeHostname(rawBase);
    if (base && (normalized === base || normalized.endsWith(`.${base}`))) {
      return {
        valid: false,
        normalized,
        error: `Use the Subdomain field instead of a custom domain ending in .${base}.`,
      };
    }
  }
  return { valid: true, normalized };
}

/**
 * Classifies an incoming Host header against platform/preview hosts,
 * reserved subdomains, tenant subdomains, and custom domains.
 */
export function resolveTenantHost(
  rawHostname: unknown,
  baseDomains: readonly string[] = DEFAULT_BASE_DOMAINS
): TenantHostResolution {
  const normalized = normalizeHostname(rawHostname);
  if (!normalized) {
    return {
      type: 'invalid',
      hostname: typeof rawHostname === 'string' ? rawHostname.slice(0, 80) : '',
      reason: 'Malformed or unsafe hostname.',
    };
  }

  if (isPreviewOrPlatformHost(normalized, baseDomains)) {
    return { type: 'platform', hostname: normalized };
  }

  for (const rawBase of baseDomains) {
    const base = normalizeHostname(rawBase);
    if (!base) continue;
    const suffix = `.${base}`;
    if (normalized.endsWith(suffix)) {
      const subPart = normalized.slice(0, -suffix.length);
      if (subPart.includes('.') || RESERVED_SUBDOMAIN_SET.has(subPart)) {
        return { type: 'platform', hostname: normalized };
      }
      if (!LABEL_RE.test(subPart)) {
        return {
          type: 'invalid',
          hostname: normalized,
          reason: 'Invalid subdomain label.',
        };
      }
      return {
        type: 'subdomain',
        hostname: normalized,
        value: subPart,
        baseDomain: base,
      };
    }
  }

  const labels = normalized.split('.');
  const tld = labels[labels.length - 1];
  if (labels.length < 2 || !TLD_RE.test(tld)) {
    return {
      type: 'invalid',
      hostname: normalized,
      reason: 'Invalid custom domain hostname.',
    };
  }

  return {
    type: 'custom_domain',
    hostname: normalized,
    value: normalized,
  };
}

/**
 * Defense-in-depth check ensuring middleware never intercepts platform app routes
 * or static asset requests even if called directly.
 */
export function shouldSkipTenantRewrite(pathname: string): boolean {
  if (!pathname) return true;
  if (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/api/') ||
    pathname === '/api' ||
    pathname.startsWith('/admin/') ||
    pathname === '/admin' ||
    pathname.startsWith('/owner/') ||
    pathname === '/owner' ||
    pathname.startsWith('/bill/') ||
    pathname === '/bill' ||
    pathname.startsWith('/favicon') ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/sw.js'
  ) {
    return true;
  }
  return STATIC_EXT_RE.test(pathname);
}

/**
 * Convenience helper for displaying storefront routing links in Super Admin.
 */
export function buildStorefrontUrls(
  restaurant: { slug: string; subdomain?: string; customDomain?: string },
  baseDomain: string = DEFAULT_PRIMARY_BASE_DOMAIN
): {
  pathUrl: string;
  subdomainUrl: string | null;
  customDomainUrl: string | null;
} {
  const safeBase = normalizeHostname(baseDomain) || DEFAULT_PRIMARY_BASE_DOMAIN;
  const subCheck = validateSubdomain(restaurant.subdomain);
  const domCheck = validateCustomDomain(restaurant.customDomain, [safeBase]);
  return {
    pathUrl: `/r/${restaurant.slug}`,
    subdomainUrl:
      subCheck.valid && subCheck.normalized
        ? `https://${subCheck.normalized}.${safeBase}`
        : null,
    customDomainUrl:
      domCheck.valid && domCheck.normalized
        ? `https://${domCheck.normalized}`
        : null,
  };
}
