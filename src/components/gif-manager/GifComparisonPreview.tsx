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
    <div className="border-t border-[#44403c] pt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#a8a29e]">
          4. Preview &amp; Perbandingan Hasil
        </span>
        {sourceFile && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReprocess}
              disabled={processing}
              className="inline-flex items-center gap-1.5 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] px-2.5 py-1.5 rounded-lg text-[#d6d3d1] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${processing ? 'animate-spin' : ''}`} />
              Proses Ulang
            </button>
            {processedResult && processedPreviewUrl && (
              <button
                type="button"
                onClick={onDownloadPreview}
                className="inline-flex items-center gap-1.5 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] px-2.5 py-1.5 rounded-lg text-[#fef3c7] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Preview
              </button>
            )}
          </div>
        )}
      </div>

      {processing && (
        <div className="flex items-center gap-2.5 text-sm bg-[#1c1917] border border-[#44403c] text-[#fbbf24] px-4 py-3 rounded-lg">
          <LoaderCircle className="w-4 h-4 animate-spin shrink-0" />
          <span>
            Memproses GIF di perangkat Anda (decode, resize, quantize &amp; encode)...
          </span>
        </div>
      )}

      {processError && (
        <div className="flex items-start gap-2.5 text-sm bg-red-950/50 border border-red-700/60 text-red-200 px-4 py-3 rounded-lg">
          <TriangleAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{processError}</span>
        </div>
      )}

      {processedResult?.exceedsMaxFileSize && !processing && (
        <div className="flex items-start gap-2.5 text-sm bg-amber-950/60 border border-amber-600/70 text-amber-200 px-4 py-3 rounded-lg">
          <TriangleAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Ukuran hasil ({formatFileSize(processedResult.processed.sizeBytes)}) masih
            melebihi batas <strong>{maxFileSizeKb} KB</strong>. Turunkan resolusi,
            maksimal frame, atau jumlah warna (misal 32/64 warna), atau naikkan batas
            ukuran file.
          </span>
        </div>
      )}

      {sourceFile && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Original Card */}
          <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-[#a8a29e]">
                GIF Asli (Original)
              </span>
              <span className="text-xs text-[#a8a29e]">
                {formatFileSize(sourceFile.size)}
              </span>
            </div>

            <div className="h-44 rounded-lg bg-[#0c0a09] border border-[#292524] flex items-center justify-center overflow-hidden p-2">
              {originalPreviewUrl ? (
                <img
                  src={originalPreviewUrl}
                  alt="Original GIF Preview"
                  className="max-h-full max-w-full object-contain rounded"
                />
              ) : (
                <span className="text-xs text-[#78716c]">Memuat preview...</span>
              )}
            </div>

            {originalMetadata && (
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="bg-[#292524] rounded-lg p-2">
                  <div className="text-[#78716c]">Resolusi</div>
                  <div className="font-semibold text-[#e7e5e4]">
                    {originalMetadata.width}×{originalMetadata.height}
                  </div>
                </div>
                <div className="bg-[#292524] rounded-lg p-2">
                  <div className="text-[#78716c]">Frame</div>
                  <div className="font-semibold text-[#e7e5e4]">
                    {originalMetadata.frameCount}
                  </div>
                </div>
                <div className="bg-[#292524] rounded-lg p-2">
                  <div className="text-[#78716c]">Durasi</div>
                  <div className="font-semibold text-[#e7e5e4]">
                    {formatDuration(originalMetadata.durationMs)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Processed Card */}
          <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase text-[#fbbf24] flex items-center gap-1.5">
                {processedResult &&
                  !processing &&
                  !processedResult.exceedsMaxFileSize && (
                    <CircleCheck className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                Hasil ESP32 (Siap Upload)
              </span>
              {processedResult && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#e7e5e4]">
                    {formatFileSize(processedResult.processed.sizeBytes)}
                  </span>
                  {sizeDeltaPercent !== null && (
                    <span
                      className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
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

            <div className="h-44 rounded-lg bg-[#0c0a09] border border-[#292524] flex items-center justify-center overflow-hidden p-2">
              {processing ? (
                <LoaderCircle className="w-7 h-7 text-[#d97706] animate-spin" />
              ) : processedPreviewUrl ? (
                <img
                  src={processedPreviewUrl}
                  alt="Processed ESP32 GIF Preview"
                  className="max-h-full max-w-full object-contain rounded border border-[#44403c]/60"
                />
              ) : (
                <span className="text-xs text-[#78716c] text-center px-4">
                  {processError
                    ? 'Preview tidak tersedia karena validasi gagal.'
                    : 'Hasil preview akan muncul di sini.'}
                </span>
              )}
            </div>

            {processedResult && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="bg-[#292524] rounded-lg p-2">
                    <div className="text-[#78716c]">Resolusi</div>
                    <div className="font-semibold text-[#fef3c7]">
                      {processedResult.processed.width}×
                      {processedResult.processed.height}
                    </div>
                  </div>
                  <div className="bg-[#292524] rounded-lg p-2">
                    <div className="text-[#78716c]">Frame</div>
                    <div className="font-semibold text-[#fef3c7]">
                      {processedResult.processed.frameCount}
                    </div>
                  </div>
                  <div className="bg-[#292524] rounded-lg p-2">
                    <div className="text-[#78716c]">Durasi</div>
                    <div className="font-semibold text-[#fef3c7]">
                      {formatDuration(processedResult.processed.durationMs)}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-[#78716c] text-right">
                  {processedResult.convertedFromStaticImage
                    ? `Foto dikonversi ke GIF 1 frame di browser (${processedResult.processingTimeMs} ms) — tips: aktifkan Dithering agar gradasi foto makin halus`
                    : processedResult.passthrough
                      ? 'File asli langsung dipakai (sudah sesuai opsi)'
                      : `Selesai diproses di browser dalam ${processedResult.processingTimeMs} ms`}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
