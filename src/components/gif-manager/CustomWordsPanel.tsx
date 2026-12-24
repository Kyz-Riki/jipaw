'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Check,
  CircleCheck,
  LoaderCircle,
  Music,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Volume2,
} from 'lucide-react';
import {
  DEVICE_PROFILES,
  getTargetDisplayLabel,
  getTargetShortLabel,
  type DeviceTargetKey,
} from '@/lib/devices';
import {
  getMelodyMeta,
  MELODY_CATALOG,
  playBrowserMelodyPreview,
  type SpecialMelody,
  type WordMelody,
} from '@/lib/melodies';
import type { FeedbackState } from './types';

interface WordItem {
  id: string;
  text: string;
  melody: WordMelody;
  target?: DeviceTargetKey;
  sort_order: number;
  created_at: string;
}

const SHOW_WORDS_HISTORY: boolean = false;

const TARGET_OPTIONS: Array<{ value: DeviceTargetKey; label: string; sub: string }> = [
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

const WORDS_SQL_SNIPPET = `create table if not exists public.words (
  id uuid primary key default gen_random_uuid(),
  text text not null,
  melody text not null default 'none'
    check (melody in ('none', 'birthday', 'twinkle', 'romantic', 'victory', 'lullaby')),
  target text not null default 'all'
    check (target in ('all', 'device_a', 'device_b')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.words enable row level security;

create policy "Public read words"
  on public.words for select using (true);`;

const WORDS_TARGET_ALTER_SQL = `alter table public.words
  add column if not exists target text not null default 'all'
  check (target in ('all', 'device_a', 'device_b'));`;

const SUGGESTED_WORDS: Array<{ label: string; text: string; melody: WordMelody }> = [
  {
    label: 'Ulang Tahun',
    text: 'Selamat ulang tahun!\nSehat & bahagia selalu',
    melody: 'birthday',
  },
  {
    label: 'Semangat',
    text: 'Semangat ya!\nAku selalu dukung kamu',
    melody: 'victory',
  },
  {
    label: 'Ingat Makan',
    text: 'Jangan lupa\nminum air & makan',
    melody: 'romantic',
  },
  {
    label: 'Istirahat',
    text: 'Selamat istirahat\nMimpi indah ya',
    melody: 'lullaby',
  },
];

function targetBadgeStyle(target: DeviceTargetKey): string {
  if (target === 'device_a') {
    return 'bg-cyan-950/60 border-cyan-700/60 text-cyan-200';
  }
  if (target === 'device_b') {
    return 'bg-pink-950/60 border-pink-700/60 text-pink-200';
  }
  return 'bg-[#1c1917] border-[#44403c] text-[#d6d3d1]';
}

interface CustomWordsPanelProps {
  pinRequired: boolean;
  pinVerified: boolean;
  getWriteHeaders: (extra?: Record<string, string>) => HeadersInit;
  onUnauthorized: (res: Response, body: { pinRequired?: boolean }) => void;
}

export function CustomWordsPanel({
  pinRequired,
  pinVerified,
  getWriteHeaders,
  onUnauthorized,
}: CustomWordsPanelProps) {
  const [target, setTarget] = useState<DeviceTargetKey>('all');
  const [text, setText] = useState('');
  const [melody, setMelody] = useState<WordMelody>('none');
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<FeedbackState | null>(null);

  const [words, setWords] = useState<WordItem[]>([]);
  const [filterTarget, setFilterTarget] = useState<DeviceTargetKey>('all');
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState(false);
  const [targetColumnMissing, setTargetColumnMissing] = useState(false);
  const [busyWordId, setBusyWordId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fetchWords = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch('/api/words', { cache: 'no-store' });
      const json = (await res.json()) as {
        data?: WordItem[];
        tableMissing?: boolean;
        targetColumnMissing?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat daftar ucapan.');
      }
      setTableMissing(Boolean(json.tableMissing));
      setTargetColumnMissing(Boolean(json.targetColumnMissing));
      if (json.tableMissing && json.error) {
        setListError(json.error);
      }
      setWords(json.data ?? []);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat ucapan.'
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      try {
        const res = await fetch('/api/words', { cache: 'no-store' });
        const json = (await res.json()) as {
          data?: WordItem[];
          tableMissing?: boolean;
          targetColumnMissing?: boolean;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          throw new Error(json.error || 'Gagal memuat daftar ucapan.');
        }
        setTableMissing(Boolean(json.tableMissing));
        setTargetColumnMissing(Boolean(json.targetColumnMissing));
        if (json.tableMissing && json.error) {
          setListError(json.error);
        }
        setWords(json.data ?? []);
      } catch (err) {
        if (!cancelled) {
          setListError(
            err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat ucapan.'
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

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || saving) return;

    setSaving(true);
    setSaveFeedback(null);

    try {
      const res = await fetch('/api/words', {
        method: 'POST',
        headers: getWriteHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ text: trimmed, melody, target }),
      });
      const json = (await res.json()) as {
        error?: string;
        pinRequired?: boolean;
        tableMissing?: boolean;
        targetColumnMissing?: boolean;
      };

      if (res.ok) {
        setText('');
        setMelody('none');
        setTableMissing(false);
        setTargetColumnMissing(false);
        await fetchWords();
        setSaveFeedback({
          type: 'success',
          message: `Ucapan untuk ${getTargetDisplayLabel(target)} tersimpan! ESP32 akan sinkron saat boot atau tap OK di menu Ucapan.`,
        });
      } else {
        onUnauthorized(res, json);
        if (json.tableMissing) setTableMissing(true);
        if (json.targetColumnMissing) setTargetColumnMissing(true);
        setSaveFeedback({
          type: 'error',
          message: json.error || 'Gagal menyimpan ucapan.',
        });
      }
    } catch (err) {
      setSaveFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Terjadi kesalahan jaringan saat menyimpan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWord = async (wordId: string) => {
    setBusyWordId(wordId);
    try {
      const res = await fetch('/api/words', {
        method: 'DELETE',
        headers: getWriteHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ wordId }),
      });
      const json = (await res.json()) as { error?: string; pinRequired?: boolean };
      if (res.ok) {
        setWords((prev) => prev.filter((item) => item.id !== wordId));
      } else {
        onUnauthorized(res, json);
        setListError(json.error || 'Gagal menghapus ucapan.');
      }
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menghapus ucapan.'
      );
    } finally {
      setBusyWordId(null);
      setConfirmDeleteId(null);
    }
  };

  const filteredWords = words.filter((item) => {
    const itemTarget = item.target ?? 'all';
    if (filterTarget === 'all') return true;
    return itemTarget === 'all' || itemTarget === filterTarget;
  });

  const canSave =
    text.trim().length > 0 && !saving && (!pinRequired || pinVerified);

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAddWord}
        className="bg-[#292524] p-4 sm:p-6 rounded-2xl border border-[#44403c] space-y-5"
      >
        <div>
          <h2 className="text-base font-bold flex items-center gap-2 text-[#fef3c7]">
            <Music className="w-5 h-5 text-[#d97706] shrink-0" />
            <span>Custom Ucapan &amp; Melodi 8-Bit</span>
          </h2>
          <p className="text-xs text-[#a8a29e] mt-0.5">
            Atur ucapan khusus untuk <strong>Riki</strong>, <strong>Ziva</strong>, atau keduanya di menu <strong>Ucapan</strong> ESP32.
          </p>
        </div>

        {/* 1. Target Device */}
        <div className="space-y-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]">
            1. Tampilkan di Device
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

        {/* 2. Text Input */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="custom-word-input"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]"
            >
              2. Teks Ucapan (Enter = Baris Baru)
            </label>
            <span className="text-xs text-[#a8a29e]">{text.length}/80</span>
          </div>
          <textarea
            id="custom-word-input"
            rows={2}
            maxLength={80}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Contoh: Selamat pagi!&#10;Jangan lupa senyum hari ini"
            className="w-full bg-[#1c1917] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-[#e7e5e4] resize-none"
          />

          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 pt-0.5">
            {SUGGESTED_WORDS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setText(item.text);
                  setMelody(item.melody);
                }}
                className="min-h-[34px] shrink-0 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] text-[#d6d3d1] px-3 py-1 rounded-full cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* 3. Melody Picker + Browser 8-bit Audio Preview */}
        <div className="space-y-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]">
            3. Melodi Buzzer 8-Bit (Opsional)
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setMelody('none')}
              className={`min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                melody === 'none'
                  ? 'bg-[#78350f]/60 border-[#d97706] text-[#fef3c7]'
                  : 'bg-[#1c1917] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
              }`}
            >
              <div className="text-xs font-semibold flex items-center gap-1.5">
                {melody === 'none' && <Check className="w-3.5 h-3.5 text-[#fbbf24]" />}
                Tanpa Melodi
              </div>
              <div className="text-[11px] text-[#a8a29e] mt-0.5">
                Hanya efek ketik teks senyap
              </div>
            </button>

            {MELODY_CATALOG.map((item) => {
              const active = melody === item.id;
              return (
                <div
                  key={item.id}
                  className={`min-h-[48px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-colors ${
                    active
                      ? 'bg-[#78350f]/60 border-[#d97706] text-[#fef3c7]'
                      : 'bg-[#1c1917] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setMelody(item.id)}
                    className="text-left flex-1 min-w-0 py-0.5 cursor-pointer"
                  >
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      {active && <Check className="w-3.5 h-3.5 shrink-0 text-[#fbbf24]" />}
                      <span className="truncate">{item.label}</span>
                    </div>
                    <div className="text-[11px] text-[#a8a29e] mt-0.5 truncate">
                      {item.desc}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => playBrowserMelodyPreview(item.id)}
                    title={`Dengar preview 8-bit ${item.label}`}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#292524] hover:bg-[#44403c] active:scale-95 border border-[#44403c] text-[#fbbf24] cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {saveFeedback && (
          <div
            className={`flex items-start gap-2.5 text-xs sm:text-sm px-3.5 py-3 rounded-xl border ${
              saveFeedback.type === 'success'
                ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                : 'bg-red-950/50 border-red-700/60 text-red-200'
            }`}
          >
            {saveFeedback.type === 'success' ? (
              <CircleCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <TriangleAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <span>{saveFeedback.message}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[#44403c]">
          <p className="text-xs text-[#a8a29e] text-center sm:text-left">
            {pinRequired && !pinVerified ? (
              <span className="text-[#fbbf24]">
                Masukkan Admin PIN terlebih dahulu.
              </span>
            ) : (
              <>
                Tujuan:{' '}
                <strong className="text-[#fef3c7]">{getTargetDisplayLabel(target)}</strong>{' '}
                (maks 16 ucapan per device)
              </>
            )}
          </p>
          <button
            type="submit"
            disabled={!canSave}
            className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 bg-[#78350f] hover:bg-[#92400e] active:scale-[0.99] disabled:opacity-45 text-[#fef3c7] px-5 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <LoaderCircle className="w-4 h-4 animate-spin" />
                Menyimpan...
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                Tambah untuk {getTargetShortLabel(target)}
              </>
            )}
          </button>
        </div>
      </form>

      {tableMissing && (
        <div className="bg-amber-950/40 border border-amber-600/60 rounded-2xl p-4 space-y-2">
          <p className="text-sm font-semibold text-amber-200 flex items-center gap-2">
            <TriangleAlert className="w-4 h-4 text-amber-400 shrink-0" />
            Setup Satu Kali di Supabase: Buat Tabel &quot;words&quot;
          </p>
          <p className="text-xs text-amber-100/80">
            Jalankan SQL berikut di <strong>Supabase Dashboard → SQL Editor</strong> lalu
            klik Muat Ulang:
          </p>
          <pre className="text-[11px] bg-[#0c0a09] border border-[#44403c] rounded-xl p-3 overflow-x-auto text-[#e7e5e4] font-mono">
            {WORDS_SQL_SNIPPET}
          </pre>
        </div>
      )}

      {!tableMissing && targetColumnMissing && (
        <div className="bg-amber-950/40 border border-amber-600/60 rounded-2xl p-4 space-y-2">
          <p className="text-sm font-semibold text-amber-200 flex items-center gap-2">
            <TriangleAlert className="w-4 h-4 text-amber-400 shrink-0" />
            Update Satu Kali di Supabase: Tambah Kolom Target (Riki / Ziva)
          </p>
          <p className="text-xs text-amber-100/80">
            Jalankan 1 perintah SQL ini di <strong>Supabase SQL Editor</strong> supaya bisa
            memilih ucapan khusus untuk Riki atau Ziva:
          </p>
          <pre className="text-[11px] bg-[#0c0a09] border border-[#44403c] rounded-xl p-3 overflow-x-auto text-[#e7e5e4] font-mono">
            {WORDS_TARGET_ALTER_SQL}
          </pre>
        </div>
      )}

      {/* Daftar Custom Ucapan + Filter per Device (disembunyikan sementara) */}
      {SHOW_WORDS_HISTORY && (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#a8a29e]">
            Ucapan Aktif ({filteredWords.length})
          </h2>
          <div className="flex items-center gap-1.5">
            {(['all', 'device_a', 'device_b'] as const).map((key) => {
              const active = filterTarget === key;
              const label =
                key === 'all'
                  ? 'Semua'
                  : key === 'device_a'
                    ? DEVICE_PROFILES.device_a.owner
                    : DEVICE_PROFILES.device_b.owner;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterTarget(key)}
                  className={`min-h-[32px] text-xs px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                      : 'bg-[#292524] border-[#44403c] text-[#a8a29e] hover:text-[#e7e5e4]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => void fetchWords()}
              disabled={loadingList}
              title="Muat ulang daftar ucapan"
              className="min-w-[34px] min-h-[32px] inline-flex items-center justify-center bg-[#292524] hover:bg-[#44403c] border border-[#44403c] px-2 py-1 rounded-lg text-[#d6d3d1] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {listError && !tableMissing && (
          <div className="flex items-start gap-2.5 text-xs sm:text-sm bg-red-950/50 border border-red-700/60 text-red-200 px-3.5 py-3 rounded-xl">
            <TriangleAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{listError}</span>
          </div>
        )}

        {loadingList && words.length === 0 ? (
          <div className="bg-[#292524] border border-[#44403c] rounded-2xl p-8 flex items-center justify-center gap-2.5 text-sm text-[#a8a29e]">
            <LoaderCircle className="w-4 h-4 animate-spin text-[#d97706]" />
            <span>Memuat daftar ucapan...</span>
          </div>
        ) : filteredWords.length === 0 ? (
          <div className="bg-[#292524] border border-[#44403c] rounded-2xl p-8 text-center text-sm text-[#a8a29e]">
            Belum ada ucapan custom untuk filter ini. Bila kosong, ESP32 memakai 5 ucapan
            bawaan.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredWords.map((item, idx) => {
              const itemTarget: DeviceTargetKey = item.target ?? 'all';
              const melodyMeta = getMelodyMeta(item.melody);
              const isBusy = busyWordId === item.id;
              const isConfirming = confirmDeleteId === item.id;

              return (
                <div
                  key={item.id}
                  className="bg-[#292524] border border-[#44403c] rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[#78716c]">
                          #{idx + 1}
                        </span>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full border font-medium ${targetBadgeStyle(
                            itemTarget
                          )}`}
                        >
                          {itemTarget === 'all'
                            ? 'Riki & Ziva'
                            : `Khusus ${getTargetShortLabel(itemTarget)}`}
                        </span>
                      </div>
                      {melodyMeta ? (
                        <button
                          type="button"
                          onClick={() =>
                            playBrowserMelodyPreview(melodyMeta.id as SpecialMelody)
                          }
                          title="Dengar preview melodi"
                          className="min-h-[28px] inline-flex items-center gap-1 text-[11px] bg-[#78350f]/60 hover:bg-[#92400e]/70 border border-[#d97706]/60 text-[#fef3c7] px-2.5 py-0.5 rounded-full cursor-pointer"
                        >
                          <Volume2 className="w-3 h-3" />
                          {melodyMeta.label}
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#78716c]">Tanpa melodi</span>
                      )}
                    </div>
                    <p className="text-sm text-[#fef3c7] whitespace-pre-wrap break-words bg-[#1c1917] border border-[#292524] rounded-xl px-3 py-2.5">
                      {item.text}
                    </p>
                  </div>

                  <div className="flex justify-end">
                    {isConfirming ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteWord(item.id)}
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
                        onClick={() => setConfirmDeleteId(item.id)}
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
