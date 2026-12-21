import { connection, NextResponse } from 'next/server';
import { isAdminPinEnabled, NO_STORE_HEADERS, verifyAdminPin } from '@/lib/api-auth';

export async function GET() {
  await connection();
  return NextResponse.json(
    { pinRequired: isAdminPinEnabled() },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  const authError = verifyAdminPin(request);
  if (authError) return authError;

  return NextResponse.json(
    { valid: true, pinRequired: isAdminPinEnabled() },
    { headers: NO_STORE_HEADERS }
  );
}
