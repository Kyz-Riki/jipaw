import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let publicClient: SupabaseClient | null = null;

function sanitizeEnv(value: string | undefined): string {
  return (value ?? '').trim().replace(/^["']|["']$/g, '');
}

export function getValidatedSupabaseUrl(): string {
  const supabaseUrl = sanitizeEnv(process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!supabaseUrl) {
    throw new Error(
      'Konfigurasi Supabase belum lengkap. Pastikan NEXT_PUBLIC_SUPABASE_URL sudah diset.'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(supabaseUrl);
  } catch {
    throw new Error(
      'Format NEXT_PUBLIC_SUPABASE_URL tidak valid. Pastikan diawali https:// (contoh: https://xxxx.supabase.co).'
    );
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      'Protokol NEXT_PUBLIC_SUPABASE_URL harus https:// atau http://.'
    );
  }

  return supabaseUrl;
}

export const SERVER_SUPABASE_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
  global: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) =>
      fetch(input, { ...init, cache: 'no-store' }),
  },
};

/**
 * Lazily creates the public Supabase client (anon key) so module imports
 * during Next.js build/prerender do not fail when env vars are absent.
 */
export function getSupabaseClient(): SupabaseClient {
  if (publicClient) return publicClient;

  const supabaseUrl = getValidatedSupabaseUrl();
  const supabaseAnonKey = sanitizeEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  if (!supabaseAnonKey) {
    throw new Error(
      'Konfigurasi Supabase belum lengkap. Pastikan NEXT_PUBLIC_SUPABASE_ANON_KEY sudah diset.'
    );
  }

  publicClient = createClient(supabaseUrl, supabaseAnonKey, SERVER_SUPABASE_OPTIONS);
  return publicClient;
}
