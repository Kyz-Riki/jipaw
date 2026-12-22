import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  getErrorMessage,
  isValidGifBuffer,
  MAX_GIF_UPLOAD_BYTES,
  NO_STORE_HEADERS,
  verifyAdminPin,
} from '@/lib/api-auth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

function parseTargetSlot(raw: FormDataEntryValue | null): { valid: boolean; value: 1 | 2 | null } {
  if (raw === null) return { valid: true, value: null };
  if (typeof raw !== 'string') return { valid: false, value: null };

  const trimmed = raw.trim();
  if (trimmed === '') return { valid: true, value: null };
  if (trimmed === '1') return { valid: true, value: 1 };
  if (trimmed === '2') return { valid: true, value: 2 };
  return { valid: false, value: null };
}

export async function POST(request: Request) {
  const authError = verifyAdminPin(request);
  if (authError) return authError;

  let uploadedFileName: string | null = null;
  let insertedRowId: string | null = null;

  try {
    const formData = await request.formData();
    const rawFile = formData.get('file');
    const parsedSlot = parseTargetSlot(formData.get('slot'));

    if (!(rawFile instanceof File)) {
      return NextResponse.json(
        { error: 'File GIF tidak ditemukan.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!parsedSlot.valid) {
      return NextResponse.json(
        { error: 'Slot target harus 1, 2, atau kosong.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (rawFile.size <= 0) {
      return NextResponse.json(
        { error: 'File GIF kosong.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (rawFile.size > MAX_GIF_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `Ukuran file melebihi batas maksimal server (${MAX_GIF_UPLOAD_BYTES / (1024 * 1024)} MB).` },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }

    const arrayBuffer = await rawFile.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    if (!isValidGifBuffer(bytes)) {
      return NextResponse.json(
        { error: 'File tidak valid. Pastikan file merupakan GIF87a atau GIF89a asli.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const fileName = `gif_${Date.now()}_${crypto.randomUUID().slice(0, 8)}.gif`;

    // 1. Upload file ke Storage
    const { error: storageError } = await supabaseAdmin.storage
      .from('gifs')
      .upload(fileName, bytes, { contentType: 'image/gif', upsert: false });

    if (storageError) throw storageError;
    uploadedFileName = fileName;

    const { data: urlData } = supabaseAdmin.storage.from('gifs').getPublicUrl(fileName);
    const publicUrl = urlData.publicUrl;

    // 2. Insert record dulu dengan slot null agar slot lama tetap aman bila insert gagal
    const { data: insertedRow, error: insertError } = await supabaseAdmin
      .from('gifs')
      .insert([{ file_name: fileName, public_url: publicUrl, slot: null }])
      .select()
      .single();

    if (insertError) throw insertError;
    insertedRowId = insertedRow.id;

    let finalRow = insertedRow;

    // 3. Jika slot dipilih, kosongkan slot lama lalu assign ke record baru
    if (parsedSlot.value === 1 || parsedSlot.value === 2) {
      const { error: clearError } = await supabaseAdmin
        .from('gifs')
        .update({ slot: null })
        .eq('slot', parsedSlot.value)
        .neq('id', insertedRow.id);

      if (clearError) throw clearError;

      const { data: updatedRow, error: assignError } = await supabaseAdmin
        .from('gifs')
        .update({ slot: parsedSlot.value })
        .eq('id', insertedRow.id)
        .select()
        .single();

      if (assignError) throw assignError;
      finalRow = updatedRow;
    }

    return NextResponse.json(
      { success: true, data: finalRow },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[POST /api/upload] Failed to upload gif:', error);
    // Bersihkan record DB & file yatim di storage jika proses gagal di tengah jalan
    if (insertedRowId) {
      try {
        await getSupabaseAdmin().from('gifs').delete().eq('id', insertedRowId);
      } catch {
        // Abaikan error cleanup agar error utama tetap dikembalikan
      }
    }
    if (uploadedFileName) {
      try {
        await getSupabaseAdmin().storage.from('gifs').remove([uploadedFileName]);
      } catch {
        // Abaikan error cleanup agar error utama tetap dikembalikan
      }
    }

    return NextResponse.json(
      { error: getErrorMessage(error, 'Gagal mengupload GIF ke server.') },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
