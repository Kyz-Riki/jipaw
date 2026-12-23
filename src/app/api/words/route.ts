import { connection, NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS, verifyAdminPin } from '@/lib/api-auth';
import {
  isMissingColumnError,
  isMissingRelationError,
  parseDeviceId,
  recordDeviceHeartbeat,
} from '@/lib/device-presence';
import { isValidWordMelody } from '@/lib/melodies';
import { isValidPokeTarget, sanitizeEspText } from '@/lib/pokes';
import { getSupabaseClient } from '@/lib/supabase';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export async function GET(request: Request) {
  await connection();

  try {
    const url = new URL(request.url);
    const deviceId = parseDeviceId(url.searchParams.get('device'));
    if (deviceId) {
      await recordDeviceHeartbeat(deviceId, 'sync_words');
    }

    const supabase = getSupabaseClient();
    let query = supabase
      .from('words')
      .select('id, text, melody, target, sort_order, created_at')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(deviceId ? 16 : 48);

    if (deviceId) {
      query = query.in('target', ['all', deviceId]);
    }

    const firstTry = await query;
    let data: unknown[] | null = firstTry.data;
    let error = firstTry.error;
    let targetColumnMissing = false;

    if (error && isMissingColumnError(error, 'target')) {
      targetColumnMissing = true;
      const fallback = await supabase
        .from('words')
        .select('id, text, melody, sort_order, created_at')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true })
        .limit(deviceId ? 16 : 48);
      data = (fallback.data ?? []).map((row) => ({ ...row, target: 'all' }));
      error = fallback.error;
    }

    if (error) {
      if (isMissingRelationError(error, 'words')) {
        return NextResponse.json(
          {
            data: [],
            tableMissing: true,
            targetColumnMissing: false,
            error:
              'Tabel "words" belum dibuat di Supabase. Jalankan SQL setup tabel words di Supabase SQL Editor terlebih dahulu.',
          },
          { status: 200, headers: NO_STORE_HEADERS }
        );
      }
      throw error;
    }

    return NextResponse.json(
      { data: data ?? [], tableMissing: false, targetColumnMissing },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GET /api/words] Failed to fetch words:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal mengambil daftar ucapan.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  const authError = verifyAdminPin(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as {
      text?: unknown;
      melody?: unknown;
      target?: unknown;
    };

    const rawText = typeof body.text === 'string' ? body.text : '';
    const text = sanitizeEspText(rawText, 80);
    if (!text) {
      return NextResponse.json(
        { error: 'Teks ucapan wajib diisi (huruf/angka/simbol standar, maks 80 karakter).' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const melody = body.melody ?? 'none';
    if (!isValidWordMelody(melody)) {
      return NextResponse.json(
        { error: 'Pilihan melodi tidak valid.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const target = body.target ?? 'all';
    if (!isValidPokeTarget(target)) {
      return NextResponse.json(
        { error: 'Target ucapan harus all, device_a (Riki), atau device_b (Ziva).' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const firstInsert = await supabaseAdmin
      .from('words')
      .insert([{ text, melody, target }])
      .select('id, text, melody, target, sort_order, created_at')
      .single();

    let data: unknown = firstInsert.data;
    let error = firstInsert.error;

    if (error && isMissingColumnError(error, 'target')) {
      if (target !== 'all') {
        return NextResponse.json(
          {
            error:
              'Kolom "target" belum ditambahkan pada tabel words di Supabase. Jalankan SQL ALTER TABLE di bawah agar ucapan khusus Riki/Ziva aktif.',
            targetColumnMissing: true,
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }

      const fallbackInsert = await supabaseAdmin
        .from('words')
        .insert([{ text, melody }])
        .select('id, text, melody, sort_order, created_at')
        .single();
      data = fallbackInsert.data ? { ...fallbackInsert.data, target: 'all' } : null;
      error = fallbackInsert.error;
    }

    if (error) {
      if (isMissingRelationError(error, 'words')) {
        return NextResponse.json(
          {
            error:
              'Tabel "words" belum dibuat di Supabase. Jalankan SQL setup tabel words di Supabase SQL Editor.',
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
    console.error('[POST /api/words] Failed to create word:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal menambahkan ucapan.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: Request) {
  const authError = verifyAdminPin(request);
  if (authError) return authError;

  try {
    const url = new URL(request.url);
    let wordId = url.searchParams.get('id');

    if (!wordId) {
      const contentType = request.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const body = (await request.json()) as { wordId?: unknown };
        if (typeof body.wordId === 'string') {
          wordId = body.wordId;
        }
      }
    }

    if (!wordId || !wordId.trim()) {
      return NextResponse.json(
        { error: 'Parameter wordId wajib diisi.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin.from('words').delete().eq('id', wordId.trim());
    if (error) throw error;

    return NextResponse.json(
      { success: true, deletedId: wordId.trim() },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[DELETE /api/words] Failed to delete word:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal menghapus ucapan.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
