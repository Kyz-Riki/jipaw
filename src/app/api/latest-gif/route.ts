import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function GET() {
  try {
    const { data, error } = await supabase
      .from('gifs')
      .select('public_url')
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error) throw error;

    // Ganti data.publicUrl menjadi data.public_url
    return NextResponse.json({ url: data.public_url });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}