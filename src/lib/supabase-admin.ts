import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getValidatedSupabaseUrl, SERVER_SUPABASE_OPTIONS } from './supabase';

let adminClient: SupabaseClient | null = null;

function sanitizeEnv(value: string | undefined): string {
  return (value ?? '').trim().replace(/^["']|["']$/g, '');
}

/**
 * Lazily creates the server-only Supabase admin client (service role key).
 * Never import this module from client components.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (adminClient) return adminClient;

  const supabaseUrl = getValidatedSupabaseUrl();
  const serviceRoleKey = sanitizeEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!serviceRoleKey) {
    throw new Error(
      'Konfigurasi server Supabase belum lengkap. Pastikan SUPABASE_SERVICE_ROLE_KEY sudah diset.'
    );
  }

  adminClient = createClient(supabaseUrl, serviceRoleKey, SERVER_SUPABASE_OPTIONS);
  return adminClient;
}
