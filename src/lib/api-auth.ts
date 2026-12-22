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

function extractNetworkReason(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;

  const record = error as {
    details?: unknown;
    cause?: unknown;
    code?: unknown;
  };

  if (typeof record.cause === 'object' && record.cause !== null) {
    const cause = record.cause as { code?: unknown; message?: unknown };
    if (typeof cause.code === 'string' && cause.code) return cause.code;
    if (typeof cause.message === 'string' && cause.message) {
      const codeMatch = cause.message.match(/\b(ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EAI_AGAIN|UND_ERR_[A-Z_]+|CERT_[A-Z_]+)\b/);
      if (codeMatch) return codeMatch[1];
    }
  }

  if (typeof record.details === 'string' && record.details) {
    const codeMatch = record.details.match(/\b(ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EAI_AGAIN|UND_ERR_[A-Z_]+|CERT_[A-Z_]+)\b/);
    if (codeMatch) return codeMatch[1];
  }

  if (typeof record.code === 'string' && record.code) {
    return record.code;
  }

  return null;
}

export function getErrorMessage(error: unknown, fallback = 'Terjadi kesalahan pada server.'): string {
  let rawMessage: string | null = null;

  if (error instanceof Error && error.message) {
    rawMessage = error.message;
  } else if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string' &&
    (error as { message: string }).message
  ) {
    rawMessage = (error as { message: string }).message;
  }

  if (rawMessage && /fetch failed/i.test(rawMessage)) {
    const reason = extractNetworkReason(error);
    const reasonSuffix = reason ? ` (${reason})` : '';
    return `Gagal terhubung ke server Supabase${reasonSuffix}. Pastikan project Supabase sedang aktif (tidak di-pause) dan NEXT_PUBLIC_SUPABASE_URL di environment sudah benar.`;
  }

  return rawMessage || fallback;
}
