import { NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS, verifyAdminPin } from '@/lib/api-auth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export async function POST(request: Request) {
  const authError = verifyAdminPin(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as { gifId?: unknown; slot?: unknown };
    const gifId = typeof body.gifId === 'string' ? body.gifId.trim() : '';
    const slot = body.slot;

    if (!gifId) {
      return NextResponse.json(
        { error: 'gifId wajib diisi.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (slot !== 1 && slot !== 2 && slot !== null) {
      return NextResponse.json(
        { error: 'Slot harus bernilai 1, 2, atau null (lepas slot).' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();

    // 1. Verifikasi GIF target ada SEBELUM mengubah slot yang sedang aktif
    const { data: existing, error: fetchError } = await supabaseAdmin
      .from('gifs')
      .select('id')
      .eq('id', gifId)
      .maybeSingle();

    if (fetchError) throw fetchError;

    if (!existing) {
      return NextResponse.json(
        { error: 'GIF tidak ditemukan.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    // 2. Jika menetapkan slot 1 atau 2, kosongkan dulu GIF lain pada slot tersebut
    if (slot === 1 || slot === 2) {
      const { error: clearError } = await supabaseAdmin
        .from('gifs')
        .update({ slot: null })
        .eq('slot', slot)
        .neq('id', gifId);

      if (clearError) throw clearError;
    }

    // 3. Perbarui slot untuk GIF target
    const { data, error } = await supabaseAdmin
      .from('gifs')
      .update({ slot })
      .eq('id', gifId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json(
      { success: true, data },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[POST /api/set-slot] Failed to update slot:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal memperbarui slot GIF.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
