'use client';

/* eslint-disable @next/next/no-img-element -- Blob object URLs & animated GIFs require native <img> */

import {
  CircleCheck,
  Download,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import {
  formatDuration,
  formatFileSize,
  type GifStats,
  type ProcessedGifResult,
} from '@/lib/gif/processor';

interface GifComparisonPreviewProps {
  sourceFile: File | null;
  originalPreviewUrl: string | null;
  originalMetadata: GifStats | null;
  processing: boolean;
  processError: string | null;
  processedResult: ProcessedGifResult | null;
  processedPreviewUrl: string | null;
  maxFileSizeKb: number;
  onReprocess: () => void;
  onDownloadPreview: () => void;
}

export function GifComparisonPreview({
  sourceFile,
  originalPreviewUrl,
  originalMetadata,
  processing,
  processError,
  processedResult,
  processedPreviewUrl,
  maxFileSizeKb,
  onReprocess,
  onDownloadPreview,
}: GifComparisonPreviewProps) {
  if (!sourceFile && !processError) return null;

  const sizeDeltaPercent =
    processedResult && processedResult.original.sizeBytes > 0
      ? Math.round(
          ((processedResult.processed.sizeBytes - processedResult.original.sizeBytes) /
            processedResult.original.sizeBytes) *
            100
        )
      : null;

  return (
    <div className="border-t border-[#44403c] pt-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]">
          4. Preview Hasil
        </span>
        {sourceFile && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReprocess}
              disabled={processing}
              className="min-h-[38px] inline-flex items-center gap-1.5 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] px-3 py-1.5 rounded-xl text-[#d6d3d1] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${processing ? 'animate-spin' : ''}`} />
              <span>Ulang</span>
            </button>
            {processedResult && processedPreviewUrl && (
              <button
                type="button"
                onClick={onDownloadPreview}
                className="min-h-[38px] inline-flex items-center gap-1.5 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] px-3 py-1.5 rounded-xl text-[#fef3c7] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Simpan</span>
              </button>
            )}
          </div>
        )}
      </div>

      {processing && (
        <div className="flex items-center gap-2.5 text-xs sm:text-sm bg-[#1c1917] border border-[#44403c] text-[#fbbf24] px-3.5 py-3 rounded-xl">
          <LoaderCircle className="w-4 h-4 animate-spin shrink-0" />
          <span>Memproses di perangkat Anda...</span>
        </div>
      )}

      {processError && (
        <div className="flex items-start gap-2.5 text-xs sm:text-sm bg-red-950/50 border border-red-700/60 text-red-200 px-3.5 py-3 rounded-xl">
          <TriangleAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{processError}</span>
        </div>
      )}

      {processedResult?.exceedsMaxFileSize && !processing && (
        <div className="flex items-start gap-2.5 text-xs sm:text-sm bg-amber-950/60 border border-amber-600/70 text-amber-200 px-3.5 py-3 rounded-xl">
          <TriangleAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Ukuran hasil ({formatFileSize(processedResult.processed.sizeBytes)}) melebihi
            batas <strong>{maxFileSizeKb} KB</strong>. Buka Pengaturan Lanjutan untuk
            turunkan frame/warna atau naikkan batas ukuran.
          </span>
        </div>
      )}

      {sourceFile && (
        <div className="space-y-2.5">
          {/* Side-by-side 2 kolom bahkan di HP agar perbandingan langsung terlihat */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
            {/* Original Card */}
            <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-2.5 sm:p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold uppercase text-[#a8a29e] truncate">
                  Asli
                </span>
                <span className="text-[11px] text-[#a8a29e] shrink-0">
                  {formatFileSize(sourceFile.size)}
                </span>
              </div>

              <div className="aspect-square sm:h-44 sm:aspect-auto rounded-lg bg-[#0c0a09] border border-[#292524] flex items-center justify-center overflow-hidden p-1.5">
                {originalPreviewUrl ? (
                  <img
                    src={originalPreviewUrl}
                    alt="Preview Asli"
                    className="max-h-full max-w-full object-contain rounded"
                  />
                ) : (
                  <span className="text-[11px] text-[#78716c]">Memuat...</span>
                )}
              </div>

              {originalMetadata && (
                <div className="text-[11px] text-[#a8a29e] text-center bg-[#292524] rounded-lg py-1.5 px-1.5 truncate">
                  {originalMetadata.width}×{originalMetadata.height} •{' '}
                  {originalMetadata.frameCount}f
                </div>
              )}
            </div>

            {/* Processed Card */}
            <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-2.5 sm:p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold uppercase text-[#fbbf24] flex items-center gap-1 truncate">
                  {processedResult &&
                    !processing &&
                    !processedResult.exceedsMaxFileSize && (
                      <CircleCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                  <span>Hasil</span>
                </span>
                {processedResult && (
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[11px] font-semibold text-[#e7e5e4]">
                      {formatFileSize(processedResult.processed.sizeBytes)}
                    </span>
                    {sizeDeltaPercent !== null && (
                      <span
                        className={`hidden sm:inline text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          sizeDeltaPercent <= 0
                            ? 'bg-emerald-900/60 text-emerald-300'
                            : 'bg-amber-900/60 text-amber-300'
                        }`}
                      >
                        {sizeDeltaPercent > 0
                          ? `+${sizeDeltaPercent}%`
                          : `${sizeDeltaPercent}%`}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="aspect-square sm:h-44 sm:aspect-auto rounded-lg bg-[#0c0a09] border border-[#292524] flex items-center justify-center overflow-hidden p-1.5">
                {processing ? (
                  <LoaderCircle className="w-6 h-6 text-[#d97706] animate-spin" />
                ) : processedPreviewUrl ? (
                  <img
                    src={processedPreviewUrl}
                    alt="Preview Hasil ESP32"
                    className="max-h-full max-w-full object-contain rounded border border-[#44403c]/60"
                  />
                ) : (
                  <span className="text-[11px] text-[#78716c] text-center px-2">
                    {processError ? 'Validasi gagal' : 'Menunggu...'}
                  </span>
                )}
              </div>

              {processedResult && (
                <div className="text-[11px] text-[#fef3c7] font-medium text-center bg-[#292524] rounded-lg py-1.5 px-1.5 truncate">
                  {processedResult.processed.width}×{processedResult.processed.height} •{' '}
                  {processedResult.processed.frameCount}f •{' '}
                  {formatDuration(processedResult.processed.durationMs)}
                </div>
              )}
            </div>
          </div>

          {processedResult && (
            <p className="text-[11px] text-[#a8a29e] text-center sm:text-right">
              {processedResult.convertedFromStaticImage
                ? `Foto dikonversi ke GIF 1 frame (${processedResult.processingTimeMs} ms) • Aktifkan Dithering di Pengaturan Lanjutan agar gradasi foto makin halus`
                : processedResult.passthrough
                  ? 'File asli langsung dipakai (sudah sesuai opsi)'
                  : `Diproses di browser dalam ${processedResult.processingTimeMs} ms`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
