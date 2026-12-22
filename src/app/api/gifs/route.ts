import { connection, NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS } from '@/lib/api-auth';
import { getSupabaseClient } from '@/lib/supabase';

export async function GET() {
  await connection();

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('gifs')
      .select('id, file_name, public_url, slot, created_at')
      .order('created_at', { ascending: false });

    if (error) throw error;

    return NextResponse.json(
      { data: data ?? [] },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GET /api/gifs] Failed to fetch gifs:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal mengambil daftar GIF.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
