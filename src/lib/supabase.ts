import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let publicClient: SupabaseClient | null = null;

/**
 * Lazily creates the public Supabase client (anon key) so module imports
 * during Next.js build/prerender do not fail when env vars are absent.
 */
export function getSupabaseClient(): SupabaseClient {
  if (publicClient) return publicClient;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Konfigurasi Supabase belum lengkap. Pastikan NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY sudah diset.'
    );
  }

  publicClient = createClient(supabaseUrl, supabaseAnonKey);
  return publicClient;
}
