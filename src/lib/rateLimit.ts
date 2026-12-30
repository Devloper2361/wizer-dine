import { createRateLimiter, MAX_ORDER_PAYLOAD_BYTES, type RateLimitDecision, type RateLimiter } from './security';

export { MAX_ORDER_PAYLOAD_BYTES };

export interface UpstashConfig {
  url: string;
  token: string;
}

export function getUpstashConfig(): UpstashConfig | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return { url, token };
  } catch {
    return null;
  }
}

export function isUpstashConfigured(): boolean {
  return getUpstashConfig() !== null;
}

export function getClientIpKey(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const firstIp = forwarded.split(',')[0]?.trim();
    if (firstIp) return `ip:${firstIp.slice(0, 64)}`;
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return `ip:${realIp.slice(0, 64)}`;
  const sessionHeader = headers.get('x-session-id')?.trim();
  if (sessionHeader) return `sess:${sessionHeader.slice(0, 64)}`;
  return 'ip:local-session';
}

export interface DistributedRateLimitOptions {
  key: string;
  prefix: string;
  maxRequests: number;
  windowMs: number;
  fallbackLimiter: RateLimiter;
  nowMs?: number;
  /** Optional fetch override for deterministic unit testing. */
  fetchImpl?: typeof fetch;
}

export interface DistributedRateLimitResult extends RateLimitDecision {
  backend: 'upstash' | 'memory';
}

/**
 * Dual-mode sliding-window rate limiter:
 * - Uses Upstash Redis REST pipeline (ZREMRANGEBYSCORE + ZADD + ZCARD + PEXPIRE) when
 *   UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are configured.
 * - Gracefully falls back to the local in-memory limiter when Upstash is unconfigured,
 *   unreachable, or returns an unexpected response.
 */
export async function checkDistributedRateLimit(
  options: DistributedRateLimitOptions
): Promise<DistributedRateLimitResult> {
  const nowMs = options.nowMs ?? Date.now();
  const maxRequests = Math.max(1, Math.floor(options.maxRequests));
  const windowMs = Math.max(1000, Math.floor(options.windowMs));
  const safeKey = (options.key || 'anonymous').slice(0, 128);
  const upstash = getUpstashConfig();

  if (!upstash) {
    const local = options.fallbackLimiter.check(safeKey, nowMs);
    return { ...local, backend: 'memory' };
  }

  const redisKey = `thalidesk:rl:${options.prefix}:${safeKey}`;
  const cutoff = nowMs - windowMs;
  const nonce = `${nowMs}:${Math.random().toString(36).slice(2, 10)}`;
  const fetchFn = options.fetchImpl ?? fetch;

  try {
    const pipeline = [
      ['ZREMRANGEBYSCORE', redisKey, '0', String(cutoff)],
      ['ZADD', redisKey, String(nowMs), nonce],
      ['ZCARD', redisKey],
      ['PEXPIRE', redisKey, String(windowMs)],
    ];

    const res = await fetchFn(`${upstash.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${upstash.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(pipeline),
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(2000)
        : undefined,
    });

    if (!res.ok) {
      throw new Error(`Upstash HTTP ${res.status}`);
    }

    const payload = (await res.json()) as Array<{ result?: unknown; error?: string }>;
    if (!Array.isArray(payload) || payload.length < 3 || payload.some((entry) => entry?.error)) {
      throw new Error('Malformed Upstash pipeline response');
    }

    const count = Number(payload[2]?.result);
    if (!Number.isFinite(count) || count < 0) {
      throw new Error('Invalid Upstash ZCARD result');
    }

    if (count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
        backend: 'upstash',
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds: 0,
      backend: 'upstash',
    };
  } catch {
    // Fail gracefully to in-memory limiter so transient Redis blips never block checkout.
    const local = options.fallbackLimiter.check(safeKey, nowMs);
    return { ...local, backend: 'memory' };
  }
}

export { createRateLimiter };
