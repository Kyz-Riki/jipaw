import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const targetSlot = formData.get('slot') ? parseInt(formData.get('slot') as string) : null;

    if (!file) {
      return NextResponse.json({ error: 'File GIF tidak ditemukan' }, { status: 400 });
    }

    const fileName = `gif_${Date.now()}.gif`;

    // 1. Upload file ke Storage
    const { error: storageError } = await supabaseAdmin.storage
      .from('gifs')
      .upload(fileName, file, { contentType: 'image/gif', upsert: true });

    if (storageError) throw storageError;

    const { data: urlData } = supabaseAdmin.storage.from('gifs').getPublicUrl(fileName);
    const publicUrl = urlData.publicUrl;

    // 2. Jika slot dipilih, kosongkan slot tersebut dari GIF lama terlebih dahulu
    if (targetSlot === 1 || targetSlot === 2) {
      await supabaseAdmin
        .from('gifs')
        .update({ slot: null })
        .eq('slot', targetSlot);
    }

    // 3. Simpan Metadata dengan Slot terpilih
    const { data: dbData, error: dbError } = await supabaseAdmin
      .from('gifs')
      .insert([{ file_name: fileName, public_url: publicUrl, slot: targetSlot }])
      .select()
      .single();

    if (dbError) throw dbError;

    return NextResponse.json({ success: true, data: dbData });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || error }, { status: 500 });
  }
}