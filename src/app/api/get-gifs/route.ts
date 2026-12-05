import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function GET() {
  try {
    const { data, error } = await supabase
      .from('gifs')
      .select('slot, public_url')
      .in('slot', [1, 2]);

    if (error) throw error;

    const gif1 = data.find((item) => item.slot === 1)?.public_url || null;
    const gif2 = data.find((item) => item.slot === 2)?.public_url || null;

    return NextResponse.json({
      gif1: gif1,
      gif2: gif2,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}