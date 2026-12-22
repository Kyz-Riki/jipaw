export const SPECIAL_MELODIES = [
  'birthday',
  'twinkle',
  'romantic',
  'victory',
  'lullaby',
] as const;

export type SpecialMelody = (typeof SPECIAL_MELODIES)[number];
export type WordMelody = 'none' | SpecialMelody;
export type PokeMelody = 'default' | SpecialMelody;

export interface MelodyNote {
  freq: number; // Hz (0 = jeda/rest)
  ms: number;   // durasi ms
}

export interface MelodyMeta {
  id: SpecialMelody;
  label: string;
  desc: string;
  notes: MelodyNote[];
}

export const MELODY_CATALOG: MelodyMeta[] = [
  {
    id: 'birthday',
    label: 'Happy Birthday',
    desc: 'Cocok untuk kejutan ulang tahun',
    notes: [
      { freq: 523, ms: 180 }, { freq: 0, ms: 40 },
      { freq: 523, ms: 120 }, { freq: 587, ms: 260 },
      { freq: 523, ms: 260 }, { freq: 698, ms: 260 },
      { freq: 659, ms: 420 }, { freq: 0, ms: 100 },
      { freq: 523, ms: 180 }, { freq: 0, ms: 40 },
      { freq: 523, ms: 120 }, { freq: 587, ms: 260 },
      { freq: 523, ms: 260 }, { freq: 784, ms: 260 },
      { freq: 698, ms: 460 },
    ],
  },
  {
    id: 'twinkle',
    label: 'Twinkle Star',
    desc: 'Nada imut & manis seperti kotak musik',
    notes: [
      { freq: 523, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 523, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 784, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 784, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 880, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 880, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 784, ms: 380 }, { freq: 0, ms: 70 },
      { freq: 698, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 698, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 659, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 659, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 587, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 587, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 523, ms: 400 },
    ],
  },
  {
    id: 'romantic',
    label: 'Melodi Manis',
    desc: 'Arpeggio hangat ala kotak musik Canon',
    notes: [
      { freq: 659, ms: 230 }, { freq: 587, ms: 230 },
      { freq: 523, ms: 230 }, { freq: 494, ms: 230 },
      { freq: 440, ms: 230 }, { freq: 392, ms: 230 },
      { freq: 440, ms: 230 }, { freq: 494, ms: 230 },
      { freq: 523, ms: 180 }, { freq: 659, ms: 180 },
      { freq: 784, ms: 180 }, { freq: 1047, ms: 420 },
    ],
  },
  {
    id: 'victory',
    label: 'Fanfare Game',
    desc: 'Nada level-up retro 8-bit ceria',
    notes: [
      { freq: 523, ms: 110 }, { freq: 659, ms: 110 },
      { freq: 784, ms: 110 }, { freq: 1047, ms: 200 },
      { freq: 0, ms: 40 },
      { freq: 784, ms: 120 }, { freq: 1047, ms: 360 },
    ],
  },
  {
    id: 'lullaby',
    label: 'Pengantar Tidur',
    desc: 'Nada lembut untuk ucapan malam / istirahat',
    notes: [
      { freq: 659, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 659, ms: 190 }, { freq: 784, ms: 380 },
      { freq: 0, ms: 60 },
      { freq: 659, ms: 190 }, { freq: 0, ms: 30 },
      { freq: 659, ms: 190 }, { freq: 784, ms: 380 },
      { freq: 0, ms: 60 },
      { freq: 659, ms: 180 }, { freq: 784, ms: 180 },
      { freq: 1047, ms: 260 }, { freq: 988, ms: 220 },
      { freq: 880, ms: 240 }, { freq: 784, ms: 400 },
    ],
  },
];

export function isValidWordMelody(value: unknown): value is WordMelody {
  return (
    value === 'none' ||
    (typeof value === 'string' &&
      (SPECIAL_MELODIES as readonly string[]).includes(value))
  );
}

export function isValidPokeMelody(value: unknown): value is PokeMelody {
  return (
    value === 'default' ||
    (typeof value === 'string' &&
      (SPECIAL_MELODIES as readonly string[]).includes(value))
  );
}

export function getMelodyMeta(id: string | null | undefined): MelodyMeta | null {
  if (!id || id === 'none' || id === 'default') return null;
  return MELODY_CATALOG.find((m) => m.id === id) ?? null;
}

/**
 * Plays an 8-bit square-wave preview of a melody in the browser via Web Audio API.
 */
export function playBrowserMelodyPreview(melodyId: SpecialMelody): void {
  if (typeof window === 'undefined') return;
  const meta = getMelodyMeta(melodyId);
  if (!meta) return;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  const ctx = new AudioCtx();
  let t = ctx.currentTime + 0.02;

  for (const note of meta.notes) {
    const durSec = note.ms / 1000;
    if (note.freq > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(note.freq, t);

      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.02, durSec - 0.01));

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + durSec);
    }
    t += durSec;
  }

  const totalMs = meta.notes.reduce((sum, n) => sum + n.ms, 0) + 250;
  setTimeout(() => {
    void ctx.close();
  }, totalMs);
}
