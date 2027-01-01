import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  buildStorageObjectPath,
} from '@/src/lib/supabaseMappers';
import { validateImageUpload } from '@/src/lib/security';

export const RESTAURANT_ASSETS_BUCKET = 'restaurant-assets';

// Next.js statically replaces NEXT_PUBLIC_* env vars at build time.
// Fallback to VITE_* is checked safely for portability across Vite builds.
function readSupabaseUrl(): string {
  const nextUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (nextUrl) return nextUrl;
  const globalEnv = (globalThis as { __ENV__?: Record<string, string | undefined> })
    .__ENV__;
  return (
    globalEnv?.VITE_SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    ''
  );
}

function readSupabaseAnonKey(): string {
  const nextKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (nextKey) return nextKey;
  const globalEnv = (globalThis as { __ENV__?: Record<string, string | undefined> })
    .__ENV__;
  return (
    globalEnv?.VITE_SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    ''
  );
}

export function isSupabaseOptInEnabled(): boolean {
  return process.env.NEXT_PUBLIC_USE_SUPABASE === 'true';
}

export function getSupabaseConfigInfo(): {
  configured: boolean;
  optInEnabled: boolean;
  hasUrl: boolean;
  hasAnonKey: boolean;
  urlHost: string | null;
} {
  const optInEnabled = isSupabaseOptInEnabled();
  const url = readSupabaseUrl();
  const key = readSupabaseAnonKey();
  let urlHost: string | null = null;
  if (url) {
    try {
      urlHost = new URL(url).host;
    } catch {
      urlHost = null;
    }
  }
  const hasUrl = Boolean(url && urlHost);
  const hasAnonKey = Boolean(key && key.length >= 20);
  return {
    configured: optInEnabled && hasUrl && hasAnonKey,
    optInEnabled,
    hasUrl,
    hasAnonKey,
    urlHost,
  };
}

export function readServerSupabaseConfig(): { url: string; anonKey: string } | null {
  if (!isSupabaseOptInEnabled()) return null;
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!url || !anonKey || anonKey.length < 20) return null;
  try {
    new URL(url);
    return { url, anonKey };
  } catch {
    return null;
  }
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfigInfo().configured;
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    cachedClient = null;
    return null;
  }
  if (cachedClient) return cachedClient;

  const url = readSupabaseUrl();
  const anonKey = readSupabaseAnonKey();
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  return cachedClient;
}

export async function uploadRestaurantAsset(params: {
  file: File;
  restaurantId: string;
  folder: 'logos' | 'banners' | 'dishes' | 'upi-qr';
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase is not configured.');
  }

  const validation = validateImageUpload({
    mimeType: params.file.type,
    size: params.file.size,
    fileName: params.file.name,
  });
  if (!validation.valid || !validation.extension) {
    throw new Error(
      validation.error || 'Unsupported image format. Upload only JPG, PNG, or WebP (max 3 MB).'
    );
  }

  const uniqueId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const objectPath = buildStorageObjectPath(
    params.restaurantId,
    params.folder,
    validation.extension,
    uniqueId
  );

  const { error } = await client.storage
    .from(RESTAURANT_ASSETS_BUCKET)
    .upload(objectPath, params.file, {
      contentType: params.file.type,
      upsert: false,
      cacheControl: '3600',
    });

  if (error) {
    throw new Error(error.message || 'Failed to upload image to Supabase Storage.');
  }

  const { data } = client.storage
    .from(RESTAURANT_ASSETS_BUCKET)
    .getPublicUrl(objectPath);

  if (!data?.publicUrl) {
    throw new Error('Uploaded file did not return a public URL.');
  }
  return data.publicUrl;
}

/**
 * Plays a gentle two-note cafe bell chime using the Web Audio API
 * when a new Realtime order arrives in Live Cloud mode.
 */
export function playOrderNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [880, 1174.66]; // A5 -> D6 soft bell interval
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.45);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore autoplay or Web Audio restrictions cleanly
  }
}
