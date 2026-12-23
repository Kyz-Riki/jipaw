import crypto from 'node:crypto';
import { connection, NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS } from '@/lib/api-auth';
import {
  isMissingColumnError,
  parseDeviceId,
  recordDeviceHeartbeat,
} from '@/lib/device-presence';
import { getDeviceOwnerName } from '@/lib/devices';
import { isValidPokeMelody } from '@/lib/melodies';
import {
  isMissingPokesTableError,
  isValidPokeMood,
  sanitizeEspText,
} from '@/lib/pokes';
import { getSupabaseClient } from '@/lib/supabase';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

function verifyOptionalDeviceKey(request: Request): NextResponse | null {
  const configured = process.env.DEVICE_API_KEY?.trim();
  if (!configured) return null;

  const provided = request.headers.get('x-device-key')?.trim() ?? '';
  const hashA = crypto.createHash('sha256').update(provided).digest();
  const hashB = crypto.createHash('sha256').update(configured).digest();

  if (!provided || !crypto.timingSafeEqual(hashA, hashB)) {
    return NextResponse.json(
      { error: 'Device key tidak valid.' },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }
  return null;
}

/**
 * Lean polling endpoint for ESP32 devices.
 * Example: GET /api/device-poke?device=device_a&lastId=<uuid>
 */
export async function GET(request: Request) {
  await connection();

  try {
    const url = new URL(request.url);
    const device = parseDeviceId(url.searchParams.get('device'));
    const lastId = url.searchParams.get('lastId')?.trim() ?? '';

    // Catat heartbeat online setiap kali ESP32 polling (bahkan bila tidak ada pesan baru)
    await recordDeviceHeartbeat(device, 'poll_poke');

    const allowedTargets = device ? ['all', device] : ['all', 'device_a', 'device_b'];

    const supabase = getSupabaseClient();
    const firstQuery = await supabase
      .from('pokes')
      .select('id, sender, target, mood, melody, message, delivered_a_at, delivered_b_at, created_at')
      .in('target', allowedTargets)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let data: {
      id: string;
      sender: string;
      target: string;
      mood: string;
      melody?: string;
      message: string;
      delivered_a_at: string | null;
      delivered_b_at: string | null;
    } | null = firstQuery.data;
    let error = firstQuery.error;

    if (error && isMissingColumnError(error, 'melody')) {
      const fallback = await supabase
        .from('pokes')
        .select('id, sender, target, mood, message, delivered_a_at, delivered_b_at, created_at')
        .in('target', allowedTargets)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      if (isMissingPokesTableError(error)) {
        return NextResponse.json(
          { hasNew: false, poke: null },
          { headers: NO_STORE_HEADERS }
        );
      }
      throw error;
    }

    if (!data) {
      return NextResponse.json(
        { hasNew: false, poke: null },
        { headers: NO_STORE_HEADERS }
      );
    }

    // Jika ESP32 sudah melihat pesan terakhir ini, balas payload sangat kecil (~16 byte)
    if (lastId && data.id === lastId) {
      return NextResponse.json(
        { hasNew: false },
        { headers: NO_STORE_HEADERS }
      );
    }

    // Tandai pesan sudah terkirim ke perangkat peminta (best-effort)
    if (device === 'device_a' && !data.delivered_a_at) {
      try {
        await getSupabaseAdmin()
          .from('pokes')
          .update({ delivered_a_at: new Date().toISOString() })
          .eq('id', data.id);
      } catch {
        // Jangan gagalkan respons ke ESP32 jika update status delivery gagal
      }
    } else if (device === 'device_b' && !data.delivered_b_at) {
      try {
        await getSupabaseAdmin()
          .from('pokes')
          .update({ delivered_b_at: new Date().toISOString() })
          .eq('id', data.id);
      } catch {
        // Jangan gagalkan respons ke ESP32 jika update status delivery gagal
      }
    }

    return NextResponse.json(
      {
        hasNew: true,
        poke: {
          id: data.id,
          sender: data.sender,
          mood: data.mood,
          melody: data.melody ?? 'default',
          message: data.message,
          target: data.target,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GET /api/device-poke] Failed to poll poke:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal memeriksa pesan perangkat.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

/**
 * Allows one ESP32 to remotely poke/reply to the other ESP32 over the internet.
 */
export async function POST(request: Request) {
  const keyError = verifyOptionalDeviceKey(request);
  if (keyError) return keyError;

  try {
    const body = (await request.json()) as {
      from?: unknown;
      mood?: unknown;
      melody?: unknown;
      message?: unknown;
    };

    const from = parseDeviceId(typeof body.from === 'string' ? body.from : null);
    if (!from) {
      return NextResponse.json(
        { error: 'Field from harus device_a atau device_b.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    await recordDeviceHeartbeat(from, 'send_poke');

    const mood = body.mood ?? 'poke';
    if (!isValidPokeMood(mood)) {
      return NextResponse.json(
        { error: 'Mood tidak valid.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const melody = body.melody ?? 'default';
    if (!isValidPokeMelody(melody)) {
      return NextResponse.json(
        { error: 'Melodi tidak valid.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rawMsg = typeof body.message === 'string' ? body.message : '';
    const message = sanitizeEspText(rawMsg, 100);
    if (!message) {
      return NextResponse.json(
        { error: 'Pesan tidak boleh kosong.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const sender = getDeviceOwnerName(from);
    const target = from === 'device_a' ? 'device_b' : 'device_a';

    const supabaseAdmin = getSupabaseAdmin();
    const firstInsert = await supabaseAdmin
      .from('pokes')
      .insert([{ sender, target, mood, melody, message }])
      .select('id, sender, target, mood, message')
      .single();

    let data = firstInsert.data;
    let error = firstInsert.error;

    if (error && isMissingColumnError(error, 'melody')) {
      const fallbackInsert = await supabaseAdmin
        .from('pokes')
        .insert([{ sender, target, mood, message }])
        .select('id, sender, target, mood, message')
        .single();
      data = fallbackInsert.data;
      error = fallbackInsert.error;
    }

    if (error) throw error;

    return NextResponse.json(
      { success: true, id: data?.id, target: data?.target },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[POST /api/device-poke] Failed to send device poke:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal mengirim pesan antar perangkat.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
