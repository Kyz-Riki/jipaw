import { connection, NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS } from '@/lib/api-auth';
import { getSupabaseClient } from '@/lib/supabase';

export async function GET() {
  await connection();

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('gifs')
      .select('public_url')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;

    return NextResponse.json(
      { url: data?.public_url ?? null },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GET /api/latest-gif] Failed to fetch latest gif:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal mengambil GIF terbaru.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
