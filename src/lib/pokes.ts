import type { PokeMelody } from './melodies';

export const POKE_TARGETS = ['all', 'device_a', 'device_b'] as const;
export type PokeTarget = (typeof POKE_TARGETS)[number];

export const POKE_MOODS = ['love', 'poke', 'happy', 'angry', 'hug'] as const;
export type PokeMood = (typeof POKE_MOODS)[number];

export interface PokeRecord {
  id: string;
  sender: string;
  target: PokeTarget;
  mood: PokeMood;
  melody?: PokeMelody;
  message: string;
  delivered_a_at: string | null;
  delivered_b_at: string | null;
  created_at: string;
}

export function isValidPokeTarget(value: unknown): value is PokeTarget {
  return typeof value === 'string' && (POKE_TARGETS as readonly string[]).includes(value);
}

export function isValidPokeMood(value: unknown): value is PokeMood {
  return typeof value === 'string' && (POKE_MOODS as readonly string[]).includes(value);
}

/**
 * Strips non-printable ASCII characters so text renders cleanly on ESP32 Adafruit_GFX font.
 */
export function sanitizeEspText(input: string, maxLen: number): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/[^\x20-\x7E\n]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function isMissingPokesTableError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const rec = error as { code?: unknown; message?: unknown };
  const code = typeof rec.code === 'string' ? rec.code : '';
  const msg = typeof rec.message === 'string' ? rec.message : '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /relation ["']?(public\.)?pokes["']? does not exist/i.test(msg) ||
    /could not find the table ['"]?(public\.)?pokes['"]?/i.test(msg)
  );
}
