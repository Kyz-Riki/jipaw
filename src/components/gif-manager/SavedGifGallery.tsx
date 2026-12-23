'use client';

/* eslint-disable @next/next/no-img-element -- Animated remote GIFs from Supabase Storage use native <img> */

import { useState } from 'react';
import {
  CircleCheck,
  LoaderCircle,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Unlink,
} from 'lucide-react';
import type { FeedbackState, GifItem } from './types';

const PAGE_SIZE = 12;

interface SavedGifGalleryProps {
  gifs: GifItem[];
  loadingList: boolean;
  listError: string | null;
  actionFeedback: FeedbackState | null;
  busyGifId: string | null;
  onRefresh: () => void;
  onAssignSlot: (gifId: string, slot: 1 | 2 | null) => Promise<void>;
  onDeleteGif: (gifId: string) => Promise<void>;
}

export function SavedGifGallery({
  gifs,
  loadingList,
  listError,
  actionFeedback,
  busyGifId,
  onRefresh,
  onAssignSlot,
  onDeleteGif,
}: SavedGifGalleryProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const visibleGifs = gifs.slice(0, visibleCount);
  const hasMore = visibleCount < gifs.length;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#a8a29e]">
          GIF Tersimpan ({gifs.length})
        </h2>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loadingList}
          className="min-h-[36px] inline-flex items-center gap-1.5 text-xs bg-[#292524] hover:bg-[#44403c] border border-[#44403c] px-3 py-1.5 rounded-xl text-[#d6d3d1] disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {actionFeedback && (
        <div
          className={`flex items-start gap-2.5 text-xs sm:text-sm px-3.5 py-3 rounded-xl border ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
              : 'bg-red-950/50 border-red-700/60 text-red-200'
          }`}
        >
          {actionFeedback.type === 'success' ? (
            <CircleCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <TriangleAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          )}
          <span>{actionFeedback.message}</span>
        </div>
      )}

      {listError && (
        <div className="flex items-start gap-2.5 text-xs sm:text-sm bg-red-950/50 border border-red-700/60 text-red-200 px-3.5 py-3 rounded-xl">
          <TriangleAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{listError}</span>
        </div>
      )}

      {loadingList && gifs.length === 0 ? (
        <div className="bg-[#292524] border border-[#44403c] rounded-2xl p-8 flex items-center justify-center gap-2.5 text-sm text-[#a8a29e]">
          <LoaderCircle className="w-4 h-4 animate-spin text-[#d97706]" />
          <span>Memuat daftar GIF...</span>
        </div>
      ) : gifs.length === 0 ? (
        <div className="bg-[#292524] border border-[#44403c] rounded-2xl p-8 text-center text-sm text-[#a8a29e]">
          Belum ada GIF tersimpan. Upload GIF atau foto pertama di form atas.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleGifs.map((gif) => {
              const isBusy = busyGifId === gif.id;
              const isConfirmingDelete = confirmDeleteId === gif.id;

              return (
                <div
                  key={gif.id}
                  className={`bg-[#292524] border p-3.5 rounded-2xl flex gap-3.5 items-center transition-colors ${
                    gif.slot ? 'border-[#d97706]/80' : 'border-[#44403c]'
                  }`}
                >
                  <img
                    src={gif.public_url}
                    alt={gif.file_name}
                    loading="lazy"
                    className="w-20 h-20 object-contain bg-[#1c1917] rounded-xl shrink-0 border border-[#44403c]/50"
                  />
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-[#a8a29e] truncate" title={gif.file_name}>
                        {gif.file_name}
                      </p>
                      {isBusy && (
                        <LoaderCircle className="w-3.5 h-3.5 animate-spin text-[#fbbf24] shrink-0" />
                      )}
                    </div>

                    {gif.slot && (
                      <span className="inline-block bg-[#d97706] text-black text-[11px] px-2 py-0.5 rounded-md font-bold">
                        Aktif di GIF {gif.slot}
                      </span>
                    )}

                    {isConfirmingDelete ? (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="text-xs text-red-300">Hapus permanen?</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            await onDeleteGif(gif.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[36px] text-xs bg-red-800 hover:bg-red-700 text-red-100 px-3 py-1 rounded-lg font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] text-xs bg-[#44403c] hover:bg-[#57534e] px-3 py-1 rounded-lg cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy || gif.slot === 1}
                          onClick={() => void onAssignSlot(gif.id, 1)}
                          className={`min-h-[36px] text-xs px-2.5 py-1 rounded-lg active:scale-95 transition-transform cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            gif.slot === 1
                              ? 'bg-[#78350f] text-[#fef3c7] font-semibold'
                              : 'bg-[#44403c] hover:bg-[#57534e]'
                          }`}
                        >
                          GIF 1
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || gif.slot === 2}
                          onClick={() => void onAssignSlot(gif.id, 2)}
                          className={`min-h-[36px] text-xs px-2.5 py-1 rounded-lg active:scale-95 transition-transform cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            gif.slot === 2
                              ? 'bg-[#78350f] text-[#fef3c7] font-semibold'
                              : 'bg-[#44403c] hover:bg-[#57534e]'
                          }`}
                        >
                          GIF 2
                        </button>
                        {gif.slot && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void onAssignSlot(gif.id, null)}
                            title="Kosongkan slot ini"
                            className="min-h-[36px] inline-flex items-center gap-1 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] text-[#a8a29e] hover:text-[#e7e5e4] px-2.5 py-1 rounded-lg cursor-pointer disabled:opacity-45"
                          >
                            <Unlink className="w-3 h-3" />
                            Lepas
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(gif.id)}
                          title="Hapus permanen"
                          className="min-h-[36px] inline-flex items-center gap-1 text-xs bg-red-950/60 hover:bg-red-900/70 border border-red-800/60 text-red-300 px-2.5 py-1 rounded-lg cursor-pointer disabled:opacity-45"
                        >
                          <Trash2 className="w-3 h-3" />
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="w-full sm:w-auto min-h-[44px] text-xs font-medium bg-[#292524] hover:bg-[#44403c] border border-[#44403c] px-5 py-2.5 rounded-xl text-[#e7e5e4] cursor-pointer"
              >
                Tampilkan Lebih Banyak ({gifs.length - visibleCount} tersisa)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
