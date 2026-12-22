import { connection, NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS, verifyAdminPin } from '@/lib/api-auth';
import { isMissingColumnError } from '@/lib/device-presence';
import { isValidPokeMelody } from '@/lib/melodies';
import {
  isMissingPokesTableError,
  isValidPokeMood,
  isValidPokeTarget,
  sanitizeEspText,
} from '@/lib/pokes';
import { getSupabaseClient } from '@/lib/supabase';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export async function GET() {
  await connection();

  try {
    const supabase = getSupabaseClient();
    const firstTry = await supabase
      .from('pokes')
      .select('id, sender, target, mood, melody, message, delivered_a_at, delivered_b_at, created_at')
      .order('created_at', { ascending: false })
      .limit(30);

    let data: unknown[] | null = firstTry.data;
    let error = firstTry.error;

    if (error && isMissingColumnError(error, 'melody')) {
      const fallback = await supabase
        .from('pokes')
        .select('id, sender, target, mood, message, delivered_a_at, delivered_b_at, created_at')
        .order('created_at', { ascending: false })
        .limit(30);
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      if (isMissingPokesTableError(error)) {
        return NextResponse.json(
          {
            data: [],
            tableMissing: true,
            error:
              'Tabel "pokes" belum dibuat di Supabase. Jalankan SQL setup tabel pokes di Supabase SQL Editor terlebih dahulu.',
          },
          { status: 200, headers: NO_STORE_HEADERS }
        );
      }
      throw error;
    }

    return NextResponse.json(
      { data: data ?? [], tableMissing: false },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GET /api/pokes] Failed to fetch pokes:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal mengambil riwayat pesan jarak jauh.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  const authError = verifyAdminPin(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as {
      sender?: unknown;
      target?: unknown;
      mood?: unknown;
      melody?: unknown;
      message?: unknown;
    };

    const rawMessage = typeof body.message === 'string' ? body.message : '';
    const message = sanitizeEspText(rawMessage, 120);
    if (!message) {
      return NextResponse.json(
        { error: 'Isi pesan wajib diisi (gunakan huruf/angka/simbol standar agar terbaca di layar ESP32).' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rawSender = typeof body.sender === 'string' ? body.sender : '';
    const sender = sanitizeEspText(rawSender, 24) || 'Web';

    const target = body.target ?? 'all';
    if (!isValidPokeTarget(target)) {
      return NextResponse.json(
        { error: 'Target perangkat harus all, device_a, atau device_b.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const mood = body.mood ?? 'love';
    if (!isValidPokeMood(mood)) {
      return NextResponse.json(
        { error: 'Mood harus salah satu dari: love, poke, happy, angry, hug.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const melody = body.melody ?? 'default';
    if (!isValidPokeMelody(melody)) {
      return NextResponse.json(
        { error: 'Pilihan melodi tidak valid.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const firstInsert = await supabaseAdmin
      .from('pokes')
      .insert([{ sender, target, mood, melody, message }])
      .select('id, sender, target, mood, melody, message, delivered_a_at, delivered_b_at, created_at')
      .single();

    let data: unknown = firstInsert.data;
    let error = firstInsert.error;

    if (error && isMissingColumnError(error, 'melody')) {
      const fallbackInsert = await supabaseAdmin
        .from('pokes')
        .insert([{ sender, target, mood, message }])
        .select('id, sender, target, mood, message, delivered_a_at, delivered_b_at, created_at')
        .single();
      data = fallbackInsert.data;
      error = fallbackInsert.error;
    }

    if (error) {
      if (isMissingPokesTableError(error)) {
        return NextResponse.json(
          {
            error:
              'Tabel "pokes" belum dibuat di Supabase. Jalankan SQL setup tabel pokes di Supabase SQL Editor.',
            tableMissing: true,
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }
      throw error;
    }

    return NextResponse.json(
      { success: true, data },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[POST /api/pokes] Failed to create poke:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal mengirim pesan jarak jauh.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: Request) {
  const authError = verifyAdminPin(request);
  if (authError) return authError;

  try {
    const url = new URL(request.url);
    let pokeId = url.searchParams.get('id');

    if (!pokeId) {
      const contentType = request.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const body = (await request.json()) as { pokeId?: unknown };
        if (typeof body.pokeId === 'string') {
          pokeId = body.pokeId;
        }
      }
    }

    if (!pokeId || !pokeId.trim()) {
      return NextResponse.json(
        { error: 'Parameter pokeId wajib diisi.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin.from('pokes').delete().eq('id', pokeId.trim());
    if (error) throw error;

    return NextResponse.json(
      { success: true, deletedId: pokeId.trim() },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[DELETE /api/pokes] Failed to delete poke:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal menghapus pesan.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
