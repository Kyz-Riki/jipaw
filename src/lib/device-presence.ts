import { getSupabaseAdmin } from './supabase-admin';

export type DeviceId = 'device_a' | 'device_b';

export function parseDeviceId(raw: string | null | undefined): DeviceId | null {
  const val = raw?.trim();
  if (val === 'device_a' || val === 'device_b') return val;
  return null;
}

export function isMissingRelationError(error: unknown, tableName: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const rec = error as { code?: unknown; message?: unknown };
  const code = typeof rec.code === 'string' ? rec.code : '';
  const msg = typeof rec.message === 'string' ? rec.message : '';
  const pattern = new RegExp(`(relation|table)\\s+["']?(public\\.)?${tableName}["']?`, 'i');
  return code === '42P01' || code === 'PGRST205' || pattern.test(msg);
}

export function isMissingColumnError(error: unknown, columnName: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const rec = error as { code?: unknown; message?: unknown };
  const code = typeof rec.code === 'string' ? rec.code : '';
  const msg = typeof rec.message === 'string' ? rec.message : '';
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    new RegExp(`column\\s+["']?${columnName}["']?`, 'i').test(msg) ||
    new RegExp(`['"]${columnName}['"]\\s+column`, 'i').test(msg)
  );
}

/**
 * Best-effort heartbeat upsert so Web UI knows when Device A / Device B was last online.
 * Never throws so ESP32 endpoints stay resilient even before table setup.
 */
export async function recordDeviceHeartbeat(
  deviceId: DeviceId | null,
  eventName: string
): Promise<void> {
  if (!deviceId) return;
  try {
    const supabaseAdmin = getSupabaseAdmin();
    await supabaseAdmin.from('device_status').upsert(
      {
        device_id: deviceId,
        last_seen_at: new Date().toISOString(),
        last_event: eventName,
      },
      { onConflict: 'device_id' }
    );
  } catch {
    // Abaikan error heartbeat agar request utama ESP32 tidak pernah gagal
  }
}
