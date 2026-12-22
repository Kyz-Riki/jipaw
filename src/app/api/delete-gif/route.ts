import { NextResponse } from 'next/server';
import { getErrorMessage, NO_STORE_HEADERS, verifyAdminPin } from '@/lib/api-auth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

async function handleDelete(request: Request) {
  const authError = verifyAdminPin(request);
  if (authError) return authError;

  try {
    let gifId: string | null = null;
    const url = new URL(request.url);
    gifId = url.searchParams.get('id');

    if (!gifId) {
      const contentType = request.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const body = (await request.json()) as { gifId?: unknown };
        if (typeof body.gifId === 'string') {
          gifId = body.gifId;
        }
      }
    }

    if (!gifId || !gifId.trim()) {
      return NextResponse.json(
        { error: 'Parameter gifId wajib diisi.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();

    // 1. Pastikan GIF ada terlebih dahulu
    const { data: existing, error: fetchError } = await supabaseAdmin
      .from('gifs')
      .select('id, file_name, slot')
      .eq('id', gifId)
      .maybeSingle();

    if (fetchError) throw fetchError;

    if (!existing) {
      return NextResponse.json(
        { error: 'GIF tidak ditemukan.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    // 2. Hapus file dari Supabase Storage (jika file_name tersedia)
    if (existing.file_name) {
      const { error: storageError } = await supabaseAdmin.storage
        .from('gifs')
        .remove([existing.file_name]);

      if (storageError) throw storageError;
    }

    // 3. Hapus metadata dari tabel gifs
    const { error: deleteError } = await supabaseAdmin
      .from('gifs')
      .delete()
      .eq('id', existing.id);

    if (deleteError) throw deleteError;

    return NextResponse.json(
      { success: true, deletedId: existing.id },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[DELETE /api/delete-gif] Failed to delete gif:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal menghapus GIF.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  return handleDelete(request);
}

export async function DELETE(request: Request) {
  return handleDelete(request);
}
