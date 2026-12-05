import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(request: Request) {
  try {
    const { gifId, slot } = await request.json();

    if (![1, 2].includes(slot)) {
      return NextResponse.json({ error: 'Slot harus 1 atau 2' }, { status: 400 });
    }

    // Reset slot lama yang bernilai sama
    await supabaseAdmin.from('gifs').update({ slot: null }).eq('slot', slot);

    // Set slot baru untuk GIF ini
    const { data, error } = await supabaseAdmin
      .from('gifs')
      .update({ slot: slot })
      .eq('id', gifId)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}