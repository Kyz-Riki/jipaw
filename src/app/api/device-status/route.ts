import { connection, NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS } from '@/lib/api-auth';
import { isMissingRelationError } from '@/lib/device-presence';
import { getSupabaseClient } from '@/lib/supabase';

const ONLINE_THRESHOLD_MS = 75_000; // dianggap Online jika polling <= 75 detik lalu

export interface DeviceStatusEntry {
  deviceId: 'device_a' | 'device_b';
  online: boolean;
  lastSeenAt: string | null;
  lastEvent: string | null;
}

export async function GET() {
  await connection();

  const fallbackDevices: Record<'device_a' | 'device_b', DeviceStatusEntry> = {
    device_a: { deviceId: 'device_a', online: false, lastSeenAt: null, lastEvent: null },
    device_b: { deviceId: 'device_b', online: false, lastSeenAt: null, lastEvent: null },
  };

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('device_status')
      .select('device_id, last_seen_at, last_event')
      .in('device_id', ['device_a', 'device_b']);

    if (error) {
      if (isMissingRelationError(error, 'device_status')) {
        return NextResponse.json(
          { devices: fallbackDevices, tableMissing: true },
          { headers: NO_STORE_HEADERS }
        );
      }
      throw error;
    }

    const now = Date.now();
    for (const row of data ?? []) {
      if (row.device_id === 'device_a' || row.device_id === 'device_b') {
        const deviceId: 'device_a' | 'device_b' = row.device_id;
        const ts = row.last_seen_at ? Date.parse(row.last_seen_at) : NaN;
        const isOnline = Number.isFinite(ts) && now - ts <= ONLINE_THRESHOLD_MS;
        fallbackDevices[deviceId] = {
          deviceId,
          online: isOnline,
          lastSeenAt: row.last_seen_at ?? null,
          lastEvent: row.last_event ?? null,
        };
      }
    }

    return NextResponse.json(
      { devices: fallbackDevices, tableMissing: false },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GET /api/device-status] Failed to fetch device status:', error);
    return NextResponse.json(
      {
        devices: fallbackDevices,
        error: getErrorMessage(error, 'Gagal mengambil status online perangkat.'),
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
