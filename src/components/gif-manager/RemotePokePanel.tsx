'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Check,
  CheckCheck,
  CircleCheck,
  Clock,
  Flame,
  Heart,
  LoaderCircle,
  MessageSquareHeart,
  Music,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  TriangleAlert,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  DEVICE_LIST,
  DEVICE_PROFILES,
  getTargetDisplayLabel,
  getTargetShortLabel,
} from '@/lib/devices';
import {
  getMelodyMeta,
  MELODY_CATALOG,
  playBrowserMelodyPreview,
  type PokeMelody,
  type SpecialMelody,
} from '@/lib/melodies';
import type { PokeMood, PokeRecord, PokeTarget } from '@/lib/pokes';
import type { FeedbackState } from './types';

const SENDER_STORAGE_KEY = 'esp32_poke_sender_name';
const SHOW_POKE_HISTORY: boolean = false;

const TARGET_OPTIONS: Array<{ value: PokeTarget; label: string; sub: string }> = [
  { value: 'all', label: 'Semua', sub: 'Riki & Ziva' },
  {
    value: 'device_a',
    label: DEVICE_PROFILES.device_a.owner,
    sub: DEVICE_PROFILES.device_a.code,
  },
  {
    value: 'device_b',
    label: DEVICE_PROFILES.device_b.owner,
    sub: DEVICE_PROFILES.device_b.code,
  },
];

const MOOD_OPTIONS: Array<{
  value: PokeMood;
  label: string;
  desc: string;
  badgeClass: string;
}> = [
  {
    value: 'love',
    label: 'Cinta',
    desc: 'Hati pink & manis',
    badgeClass: 'bg-pink-950/70 border-pink-700/70 text-pink-200',
  },
  {
    value: 'poke',
    label: 'Colek!',
    desc: 'Mata kaget & tring',
    badgeClass: 'bg-amber-950/70 border-amber-600/70 text-amber-200',
  },
  {
    value: 'happy',
    label: 'Semangat',
    desc: 'Bintang & fanfare',
    badgeClass: 'bg-emerald-950/70 border-emerald-700/70 text-emerald-200',
  },
  {
    value: 'hug',
    label: 'Peluk',
    desc: 'Hati hangat & lembut',
    badgeClass: 'bg-sky-950/70 border-sky-700/70 text-sky-200',
  },
  {
    value: 'angry',
    label: 'Ngambek',
    desc: 'Mata merah gemetar',
    badgeClass: 'bg-red-950/70 border-red-700/70 text-red-200',
  },
];

const QUICK_PRESETS: Array<{ label: string; mood: PokeMood; message: string }> = [
  { label: 'Kangen nih!', mood: 'love', message: 'Kangen nih! Lagi ngapain?' },
  { label: 'Colek! Balas chat', mood: 'poke', message: 'Colek! Cek HP dong, ada chat!' },
  { label: 'Semangat ya!', mood: 'happy', message: 'Semangat ya hari ini, kamu pasti bisa!' },
  { label: 'Jangan lupa makan', mood: 'hug', message: 'Jangan lupa makan & minum air ya!' },
  { label: 'Hmph ngambek!', mood: 'angry', message: 'Hmph! Kok lama banget balasnya!' },
];

const POKES_SQL_SNIPPET = `create table if not exists public.pokes (
  id uuid primary key default gen_random_uuid(),
  sender text not null default 'Web',
  target text not null default 'all' check (target in ('all', 'device_a', 'device_b')),
  mood text not null default 'love' check (mood in ('love', 'poke', 'happy', 'angry', 'hug')),
  melody text not null default 'default' check (melody in ('default', 'birthday', 'twinkle', 'romantic', 'victory', 'lullaby')),
  message text not null,
  delivered_a_at timestamptz,
  delivered_b_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.pokes enable row level security;

create policy "Public read pokes"
  on public.pokes for select using (true);`;

function MoodIcon({ mood, className }: { mood: PokeMood; className?: string }) {
  switch (mood) {
    case 'love':
      return <Heart className={className} />;
    case 'poke':
      return <Zap className={className} />;
    case 'happy':
      return <Sparkles className={className} />;
    case 'angry':
      return <Flame className={className} />;
    case 'hug':
      return <MessageSquareHeart className={className} />;
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

interface RemotePokePanelProps {
  pinRequired: boolean;
  pinVerified: boolean;
  getWriteHeaders: (extra?: Record<string, string>) => HeadersInit;
  onUnauthorized: (res: Response, body: { pinRequired?: boolean }) => void;
}

export function RemotePokePanel({
  pinRequired,
  pinVerified,
  getWriteHeaders,
  onUnauthorized,
}: RemotePokePanelProps) {
  const [sender, setSender] = useState('');
  const [target, setTarget] = useState<PokeTarget>('all');
  const [mood, setMood] = useState<PokeMood>('love');
  const [melody, setMelody] = useState<PokeMelody>('default');
  const [message, setMessage] = useState('');

  const [sending, setSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<FeedbackState | null>(null);

  const [pokes, setPokes] = useState<PokeRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState(false);
  const [busyPokeId, setBusyPokeId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fetchPokes = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch('/api/pokes', { cache: 'no-store' });
      const json = (await res.json()) as {
        data?: PokeRecord[];
        tableMissing?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat riwayat pesan.');
      }
      setTableMissing(Boolean(json.tableMissing));
      if (json.tableMissing && json.error) {
        setListError(json.error);
      }
      setPokes(json.data ?? []);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat riwayat pesan.'
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      const savedSender =
        typeof window !== 'undefined'
          ? window.localStorage.getItem(SENDER_STORAGE_KEY)
          : null;

      try {
        const res = await fetch('/api/pokes', { cache: 'no-store' });
        const json = (await res.json()) as {
          data?: PokeRecord[];
          tableMissing?: boolean;
          error?: string;
        };
        if (cancelled) return;
        if (savedSender) setSender(savedSender);
        if (!res.ok) {
          throw new Error(json.error || 'Gagal memuat riwayat pesan.');
        }
        setTableMissing(Boolean(json.tableMissing));
        if (json.tableMissing && json.error) {
          setListError(json.error);
        }
        setPokes(json.data ?? []);
      } catch (err) {
        if (!cancelled) {
          if (savedSender) setSender(savedSender);
          setListError(
            err instanceof Error
              ? err.message
              : 'Terjadi kesalahan saat memuat riwayat pesan.'
          );
        }
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    };

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedMessage = message.trim();
    if (!trimmedMessage || sending) return;

    setSending(true);
    setSendFeedback(null);

    const trimmedSender = sender.trim();
    if (typeof window !== 'undefined') {
      if (trimmedSender) {
        window.localStorage.setItem(SENDER_STORAGE_KEY, trimmedSender);
      } else {
        window.localStorage.removeItem(SENDER_STORAGE_KEY);
      }
    }

    try {
      const res = await fetch('/api/pokes', {
        method: 'POST',
        headers: getWriteHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          sender: trimmedSender || 'Web',
          target,
          mood,
          melody,
          message: trimmedMessage,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        pinRequired?: boolean;
        tableMissing?: boolean;
      };

      if (res.ok) {
        setMessage('');
        setTableMissing(false);
        await fetchPokes();
        setSendFeedback({
          type: 'success',
          message: `Pesan terkirim ke ${getTargetDisplayLabel(target)}! Notifikasi & buzzer akan bunyi saat ESP32 polling.`,
        });
      } else {
        onUnauthorized(res, json);
        if (json.tableMissing) setTableMissing(true);
        setSendFeedback({
          type: 'error',
          message: json.error || 'Gagal mengirim pesan jarak jauh.',
        });
      }
    } catch (err) {
      setSendFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Terjadi kesalahan jaringan saat mengirim.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleDeletePoke = async (pokeId: string) => {
    setBusyPokeId(pokeId);
    try {
      const res = await fetch('/api/pokes', {
        method: 'DELETE',
        headers: getWriteHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ pokeId }),
      });
      const json = (await res.json()) as { error?: string; pinRequired?: boolean };
      if (res.ok) {
        setPokes((prev) => prev.filter((item) => item.id !== pokeId));
      } else {
        onUnauthorized(res, json);
        setListError(json.error || 'Gagal menghapus pesan.');
      }
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menghapus pesan.'
      );
    } finally {
      setBusyPokeId(null);
      setConfirmDeleteId(null);
    }
  };

  const canSend =
    message.trim().length > 0 && !sending && (!pinRequired || pinVerified);

  return (
    <div className="space-y-6">
      {/* Form Kirim Pesan / Colek Jarak Jauh */}
      <form
        onSubmit={handleSend}
        className="bg-[#292524] p-4 sm:p-6 rounded-2xl border border-[#44403c] space-y-5"
      >
        <div>
          <h2 className="text-base font-bold flex items-center gap-2 text-[#fef3c7]">
            <MessageSquareHeart className="w-5 h-5 text-[#d97706] shrink-0" />
            <span>Kirim Pesan &amp; Colekan</span>
          </h2>
          <p className="text-xs text-[#a8a29e] mt-0.5">
            Tampil langsung sebagai popup + suara buzzer di ESP32 lewat internet.
          </p>
        </div>

        {/* 1. Target Device (3 tombol besar di HP) */}
        <div className="space-y-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]">
            1. Kirim Ke
          </label>
          <div className="grid grid-cols-3 gap-2">
            {TARGET_OPTIONS.map((opt) => {
              const active = target === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTarget(opt.value)}
                  className={`min-h-[54px] text-center px-2 py-2 rounded-xl border transition-all active:scale-95 cursor-pointer ${
                    active
                      ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7]'
                      : 'bg-[#1c1917] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-bold flex items-center justify-center gap-1">
                    {active && <Check className="w-3.5 h-3.5 shrink-0 text-[#fbbf24]" />}
                    <span className="truncate">{opt.label}</span>
                  </div>
                  <div className="text-[10px] text-[#a8a29e] mt-0.5 truncate">
                    {opt.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Nama Pengirim + 1-tap quick chips (Riki / Ziva) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="poke-sender-input"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]"
            >
              2. Dari Siapa
            </label>
            <div className="flex items-center gap-1.5">
              {DEVICE_LIST.map((profile) => {
                const isSelected = sender.trim().toLowerCase() === profile.owner.toLowerCase();
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => setSender(profile.owner)}
                    className={`min-h-[28px] text-[11px] px-2.5 py-0.5 rounded-full border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                        : 'bg-[#1c1917] border-[#44403c] text-[#a8a29e] hover:text-[#e7e5e4]'
                    }`}
                  >
                    {profile.owner}
                  </button>
                );
              })}
            </div>
          </div>
          <input
            id="poke-sender-input"
            type="text"
            maxLength={24}
            value={sender}
            onChange={(e) => setSender(e.target.value)}
            placeholder="Tap Riki / Ziva di atas, atau ketik nama..."
            className="w-full min-h-[44px] bg-[#1c1917] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-xl px-3.5 py-2 text-base sm:text-sm text-[#e7e5e4]"
          />
        </div>

        {/* 3. Pilih Mood */}
        <div className="space-y-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]">
            3. Mood &amp; Animasi
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {MOOD_OPTIONS.map((item) => {
              const active = mood === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setMood(item.value)}
                  className={`min-h-[48px] text-left px-3 py-2 rounded-xl border transition-all active:scale-[0.98] cursor-pointer ${
                    active
                      ? 'bg-[#78350f]/60 border-[#d97706] text-[#fef3c7]'
                      : 'bg-[#1c1917] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <MoodIcon
                      mood={item.value}
                      className="w-3.5 h-3.5 text-[#fbbf24] shrink-0"
                    />
                    <span className="truncate">{item.label}</span>
                  </div>
                  <div className="text-[10px] text-[#a8a29e] mt-0.5 truncate">
                    {item.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Melodi Spesial 8-Bit (Horizontal Scroll di Mobile) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e] flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-[#d97706]" />
              <span>4. Melodi 8-Bit (Opsional)</span>
            </label>
            {melody !== 'default' && (
              <button
                type="button"
                onClick={() => playBrowserMelodyPreview(melody as SpecialMelody)}
                className="min-h-[32px] inline-flex items-center gap-1 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] text-[#fbbf24] px-2.5 py-1 rounded-lg cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Dengar</span>
              </button>
            )}
          </div>

          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-0.5">
            <button
              type="button"
              onClick={() => setMelody('default')}
              className={`min-h-[38px] shrink-0 text-xs px-3 py-1.5 rounded-xl border transition-colors cursor-pointer ${
                melody === 'default'
                  ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                  : 'bg-[#1c1917] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
              }`}
            >
              Default Mood
            </button>
            {MELODY_CATALOG.map((item) => {
              const active = melody === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMelody(item.id)}
                  className={`min-h-[38px] shrink-0 text-xs px-3 py-1.5 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                      : 'bg-[#1c1917] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
                  }`}
                >
                  ♪ {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Isi Pesan + Preset Cepat */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="poke-message-input"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]"
            >
              5. Isi Pesan
            </label>
            <span className="text-xs text-[#a8a29e]">{message.length}/120</span>
          </div>
          <textarea
            id="poke-message-input"
            rows={3}
            maxLength={120}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tulis pesan singkat untuk layar ESP32..."
            className="w-full bg-[#1c1917] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-[#e7e5e4] resize-none"
          />

          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 pt-0.5">
            {QUICK_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setMood(preset.mood);
                  setMessage(preset.message);
                }}
                className="min-h-[34px] shrink-0 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] text-[#d6d3d1] px-3 py-1 rounded-full cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {sendFeedback && (
          <div
            className={`flex items-start gap-2.5 text-xs sm:text-sm px-3.5 py-3 rounded-xl border ${
              sendFeedback.type === 'success'
                ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                : 'bg-red-950/50 border-red-700/60 text-red-200'
            }`}
          >
            {sendFeedback.type === 'success' ? (
              <CircleCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <TriangleAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <span>{sendFeedback.message}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[#44403c]">
          <p className="text-xs text-[#a8a29e] text-center sm:text-left">
            {pinRequired && !pinVerified ? (
              <span className="text-[#fbbf24]">
                Masukkan Admin PIN terlebih dahulu untuk mengirim pesan.
              </span>
            ) : (
              <>
                Tujuan:{' '}
                <strong className="text-[#fef3c7]">{getTargetDisplayLabel(target)}</strong>
              </>
            )}
          </p>
          <button
            type="submit"
            disabled={!canSend}
            className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 bg-[#78350f] hover:bg-[#92400e] active:scale-[0.99] disabled:opacity-45 text-[#fef3c7] px-5 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            {sending ? (
              <>
                <LoaderCircle className="w-4 h-4 animate-spin" />
                Mengirim...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Kirim ke {getTargetShortLabel(target)}
              </>
            )}
          </button>
        </div>
      </form>

      {/* Panduan SQL jika tabel pokes belum ada */}
      {tableMissing && (
        <div className="bg-amber-950/40 border border-amber-600/60 rounded-2xl p-4 space-y-2">
          <p className="text-sm font-semibold text-amber-200 flex items-center gap-2">
            <TriangleAlert className="w-4 h-4 text-amber-400 shrink-0" />
            Setup Satu Kali di Supabase: Buat Tabel &quot;pokes&quot;
          </p>
          <p className="text-xs text-amber-100/80">
            Jalankan SQL berikut di <strong>Supabase Dashboard → SQL Editor</strong> lalu
            klik Muat Ulang:
          </p>
          <pre className="text-[11px] bg-[#0c0a09] border border-[#44403c] rounded-xl p-3 overflow-x-auto text-[#e7e5e4] font-mono">
            {POKES_SQL_SNIPPET}
          </pre>
        </div>
      )}

      {/* Riwayat Pesan Terkirim (disembunyikan sementara) */}
      {SHOW_POKE_HISTORY && (
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#a8a29e]">
            Riwayat Pesan ({pokes.length})
          </h2>
          <button
            type="button"
            onClick={() => void fetchPokes()}
            disabled={loadingList}
            className="min-h-[36px] inline-flex items-center gap-1.5 text-xs bg-[#292524] hover:bg-[#44403c] border border-[#44403c] px-3 py-1.5 rounded-xl text-[#d6d3d1] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        {listError && !tableMissing && (
          <div className="flex items-start gap-2.5 text-xs sm:text-sm bg-red-950/50 border border-red-700/60 text-red-200 px-3.5 py-3 rounded-xl">
            <TriangleAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{listError}</span>
          </div>
        )}

        {loadingList && pokes.length === 0 ? (
          <div className="bg-[#292524] border border-[#44403c] rounded-2xl p-8 flex items-center justify-center gap-2.5 text-sm text-[#a8a29e]">
            <LoaderCircle className="w-4 h-4 animate-spin text-[#d97706]" />
            <span>Memuat riwayat pesan...</span>
          </div>
        ) : pokes.length === 0 ? (
          <div className="bg-[#292524] border border-[#44403c] rounded-2xl p-8 text-center text-sm text-[#a8a29e]">
            Belum ada pesan jarak jauh. Kirim pesan pertama Anda di atas!
          </div>
        ) : (
          <div className="space-y-3">
            {pokes.map((poke) => {
              const moodMeta =
                MOOD_OPTIONS.find((m) => m.value === poke.mood) ?? MOOD_OPTIONS[0];
              const melodyMeta = getMelodyMeta(poke.melody);
              const isBusy = busyPokeId === poke.id;
              const isConfirming = confirmDeleteId === poke.id;

              return (
                <div
                  key={poke.id}
                  className="bg-[#292524] border border-[#44403c] rounded-2xl p-3.5 sm:p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border font-medium ${moodMeta.badgeClass}`}
                      >
                        <MoodIcon mood={poke.mood} className="w-3 h-3" />
                        {moodMeta.label}
                      </span>
                      {melodyMeta && (
                        <button
                          type="button"
                          onClick={() =>
                            playBrowserMelodyPreview(melodyMeta.id as SpecialMelody)
                          }
                          title="Dengar preview melodi"
                          className="inline-flex items-center gap-1 text-[11px] bg-[#78350f]/50 hover:bg-[#92400e]/60 border border-[#d97706]/60 text-[#fef3c7] px-2 py-0.5 rounded-full cursor-pointer"
                        >
                          <Volume2 className="w-3 h-3" />
                          {melodyMeta.label}
                        </button>
                      )}
                      <span className="text-xs font-semibold text-[#e7e5e4]">
                        {poke.sender} → {getTargetShortLabel(poke.target)}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#78716c]">
                      {formatTime(poke.created_at)}
                    </span>
                  </div>

                  <p className="text-sm text-[#fef3c7] whitespace-pre-wrap break-words bg-[#1c1917] border border-[#292524] rounded-xl px-3 py-2.5">
                    {poke.message}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {(poke.target === 'all' || poke.target === 'device_a') && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                            poke.delivered_a_at
                              ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300'
                              : 'bg-[#1c1917] border-[#44403c] text-[#a8a29e]'
                          }`}
                        >
                          {poke.delivered_a_at ? (
                            <CheckCheck className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {poke.delivered_a_at
                            ? `Diterima ${DEVICE_PROFILES.device_a.owner}`
                            : `Menunggu ${DEVICE_PROFILES.device_a.owner}`}
                        </span>
                      )}
                      {(poke.target === 'all' || poke.target === 'device_b') && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                            poke.delivered_b_at
                              ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300'
                              : 'bg-[#1c1917] border-[#44403c] text-[#a8a29e]'
                          }`}
                        >
                          {poke.delivered_b_at ? (
                            <CheckCheck className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {poke.delivered_b_at
                            ? `Diterima ${DEVICE_PROFILES.device_b.owner}`
                            : `Menunggu ${DEVICE_PROFILES.device_b.owner}`}
                        </span>
                      )}
                    </div>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeletePoke(poke.id)}
                          className="min-h-[34px] text-xs bg-red-800 hover:bg-red-700 text-red-100 px-3 py-1 rounded-lg font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[34px] text-xs bg-[#44403c] hover:bg-[#57534e] px-3 py-1 rounded-lg cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(poke.id)}
                        className="min-h-[34px] inline-flex items-center gap-1 text-xs text-[#a8a29e] hover:text-red-300 px-2.5 py-1 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}
    </div>
  );
}
