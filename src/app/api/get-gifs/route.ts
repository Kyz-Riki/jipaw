import { connection, NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS } from '@/lib/api-auth';
import { parseDeviceId, recordDeviceHeartbeat } from '@/lib/device-presence';
import { getSupabaseClient } from '@/lib/supabase';

export async function GET(request: Request) {
  await connection();

  try {
    const url = new URL(request.url);
    const device = parseDeviceId(url.searchParams.get('device'));
    if (device) {
      await recordDeviceHeartbeat(device, 'sync_gifs');
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('gifs')
      .select('slot, public_url')
      .in('slot', [1, 2]);

    if (error) throw error;

    const gif1 = data?.find((item) => item.slot === 1)?.public_url || null;
    const gif2 = data?.find((item) => item.slot === 2)?.public_url || null;

    return NextResponse.json(
      { gif1, gif2 },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GET /api/get-gifs] Failed to fetch active slots:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal mengambil slot GIF.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
