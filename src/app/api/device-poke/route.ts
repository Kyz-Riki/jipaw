import crypto from 'node:crypto';
import { connection, NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS } from '@/lib/api-auth';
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
    const rawDevice = url.searchParams.get('device')?.trim() ?? '';
    const lastId = url.searchParams.get('lastId')?.trim() ?? '';

    const device =
      rawDevice === 'device_a' || rawDevice === 'device_b' ? rawDevice : null;

    const allowedTargets = device ? ['all', device] : ['all', 'device_a', 'device_b'];

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('pokes')
      .select('id, sender, target, mood, message, delivered_a_at, delivered_b_at, created_at')
      .in('target', allowedTargets)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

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
 * Body: { from: "device_a" | "device_b", mood: "love"|"poke"|"happy"|"angry"|"hug", message: "..." }
 */
export async function POST(request: Request) {
  const keyError = verifyOptionalDeviceKey(request);
  if (keyError) return keyError;

  try {
    const body = (await request.json()) as {
      from?: unknown;
      mood?: unknown;
      message?: unknown;
    };

    const from = body.from === 'device_a' || body.from === 'device_b' ? body.from : null;
    if (!from) {
      return NextResponse.json(
        { error: 'Field from harus device_a atau device_b.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const mood = body.mood ?? 'poke';
    if (!isValidPokeMood(mood)) {
      return NextResponse.json(
        { error: 'Mood tidak valid.' },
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

    const sender = from === 'device_a' ? 'Device A' : 'Device B';
    const target = from === 'device_a' ? 'device_b' : 'device_a';

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('pokes')
      .insert([{ sender, target, mood, message }])
      .select('id, sender, target, mood, message')
      .single();

    if (error) throw error;

    return NextResponse.json(
      { success: true, id: data.id, target: data.target },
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
