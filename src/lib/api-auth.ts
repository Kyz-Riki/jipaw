import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

export const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
} as const;

export const MAX_GIF_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB server-side guard

export function isAdminPinEnabled(): boolean {
  return Boolean(process.env.ADMIN_PIN?.trim());
}

function constantTimeEquals(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Optional ADMIN_PIN guard for write endpoints.
 * - If ADMIN_PIN env is unset or empty, requests pass through without friction.
 * - If ADMIN_PIN is set, requires a matching `x-admin-pin` request header.
 */
export function verifyAdminPin(request: Request): NextResponse | null {
  const configuredPin = process.env.ADMIN_PIN?.trim();
  if (!configuredPin) {
    return null;
  }

  const providedPin = request.headers.get('x-admin-pin')?.trim() ?? '';
  if (!providedPin || !constantTimeEquals(providedPin, configuredPin)) {
    return NextResponse.json(
      {
        error: 'PIN admin tidak valid atau belum dimasukkan.',
        pinRequired: true,
      },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  return null;
}

/**
 * Validates that a binary buffer starts with the GIF87a or GIF89a header.
 */
export function isValidGifBuffer(bytes: Uint8Array): boolean {
  if (bytes.length < 13) return false;
  const header = String.fromCharCode(
    bytes[0],
    bytes[1],
    bytes[2],
    bytes[3],
    bytes[4],
    bytes[5]
  );
  return header === 'GIF87a' || header === 'GIF89a';
}

export function getErrorMessage(error: unknown, fallback = 'Terjadi kesalahan pada server.'): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }
  return fallback;
}
