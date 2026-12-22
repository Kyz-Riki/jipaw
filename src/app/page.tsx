'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Check,
  CircleCheck,
  Cpu,
  Image as ImageIcon,
  LoaderCircle,
  MessageSquareHeart,
  Music,
  SlidersHorizontal,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_GIF_OPTIONS,
  formatFileSize,
  isSupportedMediaFile,
  processGifInBrowser,
  readGifFileMetadata,
  type GifProcessOptions,
  type GifStats,
  type PreloadedMediaData,
  type ProcessedGifResult,
} from '@/lib/gif/processor';
import { AdminPinBar } from '@/components/gif-manager/AdminPinBar';
import { CustomWordsPanel } from '@/components/gif-manager/CustomWordsPanel';
import { DeviceStatusBar } from '@/components/gif-manager/DeviceStatusBar';
import { GifComparisonPreview } from '@/components/gif-manager/GifComparisonPreview';
import { GifUploaderOptions } from '@/components/gif-manager/GifUploaderOptions';
import { RemotePokePanel } from '@/components/gif-manager/RemotePokePanel';
import { SavedGifGallery } from '@/components/gif-manager/SavedGifGallery';
import type { FeedbackState, GifItem } from '@/components/gif-manager/types';

interface PreloadedGifCache extends PreloadedMediaData {
  file: File;
}

const PIN_STORAGE_KEY = 'esp32_gif_admin_pin';

export default function Home() {
  const [activeTab, setActiveTab] = useState<'gif' | 'poke' | 'words'>('gif');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [originalPreviewUrl, setOriginalPreviewUrl] = useState<string | null>(null);
  const [originalMetadata, setOriginalMetadata] = useState<GifStats | null>(null);

  const [options, setOptions] = useState<GifProcessOptions>(DEFAULT_GIF_OPTIONS);
  const [processing, setProcessing] = useState(false);
  const [processError, setProcessError] = useState<string | null>(null);
  const [processedResult, setProcessedResult] = useState<ProcessedGifResult | null>(null);
  const [processedPreviewUrl, setProcessedPreviewUrl] = useState<string | null>(null);
  const [reprocessTick, setReprocessTick] = useState(0);

  const [selectedSlot, setSelectedSlot] = useState<number>(1);
  const [uploading, setUploading] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<FeedbackState | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [galleryFeedback, setGalleryFeedback] = useState<FeedbackState | null>(null);
  const [busyGifId, setBusyGifId] = useState<string | null>(null);

  const [pinRequired, setPinRequired] = useState(false);
  const [adminPin, setAdminPin] = useState('');
  const [pinVerified, setPinVerified] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const preloadedGifRef = useRef<PreloadedGifCache | null>(null);
  const processRunIdRef = useRef(0);

  const getWriteHeaders = useCallback(
    (extra?: Record<string, string>): HeadersInit => {
      const headers: Record<string, string> = { ...extra };
      if (adminPin.trim()) {
        headers['x-admin-pin'] = adminPin.trim();
      }
      return headers;
    },
    [adminPin]
  );

  const refreshGifs = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch('/api/gifs', { cache: 'no-store' });
      const json = (await res.json()) as { data?: GifItem[]; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Gagal memuat daftar GIF.');
      }
      setGifs(json.data ?? []);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat daftar GIF.'
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  const verifyPinWithServer = useCallback(async (pin: string): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth-status', {
        method: 'POST',
        headers: { 'x-admin-pin': pin },
      });
      if (res.ok) {
        setAdminPin(pin);
        setPinVerified(true);
        if (typeof window !== 'undefined') {
          window.sessionStorage.setItem(PIN_STORAGE_KEY, pin);
        }
        return true;
      }
      setPinVerified(false);
      return false;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadInitialGifs = async () => {
      try {
        const res = await fetch('/api/gifs', { cache: 'no-store' });
        const json = (await res.json()) as { data?: GifItem[]; error?: string };
        if (cancelled) return;
        if (!res.ok) {
          throw new Error(json.error || 'Gagal memuat daftar GIF.');
        }
        setGifs(json.data ?? []);
      } catch (err) {
        if (!cancelled) {
          setListError(
            err instanceof Error
              ? err.message
              : 'Terjadi kesalahan saat memuat daftar GIF.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingList(false);
        }
      }
    };

    const checkAuth = async () => {
      try {
        const res = await fetch('/api/auth-status', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { pinRequired?: boolean };
        if (cancelled) return;

        const required = Boolean(data.pinRequired);
        setPinRequired(required);

        if (required && typeof window !== 'undefined') {
          const savedPin = window.sessionStorage.getItem(PIN_STORAGE_KEY);
          if (savedPin) {
            const valid = await verifyPinWithServer(savedPin);
            if (!valid && !cancelled) {
              window.sessionStorage.removeItem(PIN_STORAGE_KEY);
            }
          }
        }
      } catch {
        // Biarkan default pinRequired=false bila cek auth gagal sementara
      }
    };

    void loadInitialGifs();
    void checkAuth();
    return () => {
      cancelled = true;
    };
  }, [verifyPinWithServer]);

  // Revoke object URLs whenever they change or on unmount
  useEffect(() => {
    return () => {
      if (originalPreviewUrl) URL.revokeObjectURL(originalPreviewUrl);
    };
  }, [originalPreviewUrl]);

  useEffect(() => {
    return () => {
      if (processedPreviewUrl) URL.revokeObjectURL(processedPreviewUrl);
    };
  }, [processedPreviewUrl]);

  // Automatically process GIF on the client whenever file or options change
  useEffect(() => {
    if (!sourceFile) return;

    const currentRunId = ++processRunIdRef.current;
    const timer = setTimeout(() => {
      void (async () => {
        setProcessing(true);
        setProcessError(null);
        await new Promise<void>((resolve) => setTimeout(resolve, 16));
        if (processRunIdRef.current !== currentRunId) return;

        try {
          let preloaded =
            preloadedGifRef.current?.file === sourceFile
              ? preloadedGifRef.current
              : null;

          if (!preloaded) {
            const loaded = await readGifFileMetadata(sourceFile);
            preloaded = { file: sourceFile, ...loaded };
            preloadedGifRef.current = preloaded;
          }

          if (processRunIdRef.current !== currentRunId) return;

          setOriginalMetadata({
            width: preloaded.metadata.width,
            height: preloaded.metadata.height,
            frameCount: preloaded.metadata.frameCount,
            sizeBytes: sourceFile.size,
            durationMs: preloaded.metadata.totalDurationMs,
          });

          const result = await processGifInBrowser(sourceFile, options, {
            buffer: preloaded.buffer,
            metadata: preloaded.metadata,
            isStaticImage: preloaded.isStaticImage,
          });

          if (processRunIdRef.current !== currentRunId) return;

          setProcessedResult(result);
          setProcessedPreviewUrl(URL.createObjectURL(result.file));
        } catch (err) {
          if (processRunIdRef.current !== currentRunId) return;
          setProcessedResult(null);
          setProcessedPreviewUrl(null);
          setProcessError(
            err instanceof Error ? err.message : 'Gagal memproses GIF di browser.'
          );
        } finally {
          if (processRunIdRef.current === currentRunId) {
            setProcessing(false);
          }
        }
      })();
    }, 180);

    return () => {
      clearTimeout(timer);
    };
  }, [sourceFile, options, reprocessTick]);

  const clearSelectedFile = () => {
    processRunIdRef.current++;
    preloadedGifRef.current = null;
    setSourceFile(null);
    setOriginalMetadata(null);
    setProcessedResult(null);
    setProcessError(null);
    setProcessing(false);
    setOriginalPreviewUrl(null);
    setProcessedPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSelectFile = (selected: File | null) => {
    setUploadFeedback(null);
    if (!selected) {
      clearSelectedFile();
      return;
    }

    if (!isSupportedMediaFile(selected)) {
      setProcessError('Format yang didukung: .GIF, .PNG, .JPG, .JPEG, atau .WebP.');
      return;
    }

    preloadedGifRef.current = null;
    setOriginalMetadata(null);
    setProcessedResult(null);
    setProcessError(null);
    setProcessedPreviewUrl(null);
    setOriginalPreviewUrl(URL.createObjectURL(selected));
    setSourceFile(selected);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    handleSelectFile(dropped);
  };

  const handleDownloadPreview = () => {
    if (!processedResult || !processedPreviewUrl) return;
    const link = document.createElement('a');
    link.href = processedPreviewUrl;
    link.download = processedResult.file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleUnauthorizedResponse = (res: Response, body: { pinRequired?: boolean }) => {
    if (res.status === 401 || body.pinRequired) {
      setPinRequired(true);
      setPinVerified(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !processedResult ||
      processing ||
      processError ||
      processedResult.exceedsMaxFileSize
    ) {
      return;
    }

    setUploading(true);
    setUploadFeedback(null);

    const formData = new FormData();
    formData.append('file', processedResult.file);
    formData.append('slot', selectedSlot.toString());

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: getWriteHeaders(),
        body: formData,
      });
      const json = (await res.json()) as { error?: string; pinRequired?: boolean };

      if (res.ok) {
        const uploadedSize = formatFileSize(processedResult.processed.sizeBytes);
        const uploadedDim = `${processedResult.processed.width}×${processedResult.processed.height}px`;
        const uploadedFrames = processedResult.processed.frameCount;
        clearSelectedFile();
        await refreshGifs();
        setUploadFeedback({
          type: 'success',
          message: `GIF berhasil diupload ke Slot ${selectedSlot} (${uploadedDim}, ${uploadedFrames} frame, ${uploadedSize}).`,
        });
      } else {
        handleUnauthorizedResponse(res, json);
        setUploadFeedback({
          type: 'error',
          message: json.error || 'Gagal mengupload GIF ke server.',
        });
      }
    } catch (err) {
      setUploadFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan jaringan saat upload.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleAssignSlot = async (gifId: string, slot: 1 | 2 | null) => {
    setBusyGifId(gifId);
    setGalleryFeedback(null);

    try {
      const res = await fetch('/api/set-slot', {
        method: 'POST',
        headers: getWriteHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ gifId, slot }),
      });
      const json = (await res.json()) as { error?: string; pinRequired?: boolean };

      if (res.ok) {
        await refreshGifs();
        setGalleryFeedback({
          type: 'success',
          message:
            slot === null
              ? 'Slot GIF berhasil dikosongkan.'
              : `GIF berhasil dipasang di Slot ${slot}.`,
        });
      } else {
        handleUnauthorizedResponse(res, json);
        setGalleryFeedback({
          type: 'error',
          message: json.error || 'Gagal memperbarui slot GIF.',
        });
      }
    } catch (err) {
      setGalleryFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan jaringan saat memperbarui slot.',
      });
    } finally {
      setBusyGifId(null);
    }
  };

  const handleDeleteGif = async (gifId: string) => {
    setBusyGifId(gifId);
    setGalleryFeedback(null);

    try {
      const res = await fetch('/api/delete-gif', {
        method: 'DELETE',
        headers: getWriteHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ gifId }),
      });
      const json = (await res.json()) as { error?: string; pinRequired?: boolean };

      if (res.ok) {
        await refreshGifs();
        setGalleryFeedback({
          type: 'success',
          message: 'GIF berhasil dihapus dari server dan storage.',
        });
      } else {
        handleUnauthorizedResponse(res, json);
        setGalleryFeedback({
          type: 'error',
          message: json.error || 'Gagal menghapus GIF.',
        });
      }
    } catch (err) {
      setGalleryFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan jaringan saat menghapus GIF.',
      });
    } finally {
      setBusyGifId(null);
    }
  };

  const handleClearPin = () => {
    setAdminPin('');
    setPinVerified(false);
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(PIN_STORAGE_KEY);
    }
  };

  const canUpload =
    Boolean(processedResult) &&
    !processing &&
    !uploading &&
    !processError &&
    !processedResult?.exceedsMaxFileSize &&
    (!pinRequired || pinVerified);

  return (
    <main className="min-h-screen bg-[#1c1917] text-[#e7e5e4] p-4 sm:p-6 max-w-5xl mx-auto">
      <header className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5">
            <Cpu className="w-6 h-6 text-[#d97706]" />
            ESP32 GIF Manager (Multi Slot)
          </h1>
          <p className="text-xs sm:text-sm text-[#a8a29e] mt-1">
            Auto resize piksel layar ESP32, pembatasan frame, dan kompresi warna diproses langsung di browser.
          </p>
        </div>
        <span className="self-start sm:self-auto inline-flex items-center gap-1.5 text-xs bg-[#292524] border border-[#44403c] text-[#fbbf24] px-3 py-1.5 rounded-full">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Client-Side Processing
        </span>
      </header>

      <DeviceStatusBar />

      <AdminPinBar
        pinRequired={pinRequired}
        adminPin={adminPin}
        pinVerified={pinVerified}
        onSavePin={verifyPinWithServer}
        onClearPin={handleClearPin}
      />

      {/* Mode Switcher Tabs */}
      <nav className="mb-6 grid grid-cols-1 sm:grid-cols-3 gap-2 bg-[#292524] p-1.5 rounded-xl border border-[#44403c]">
        <button
          type="button"
          onClick={() => setActiveTab('gif')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'gif'
              ? 'bg-[#78350f] text-[#fef3c7] border border-[#d97706]'
              : 'text-[#a8a29e] hover:text-[#e7e5e4]'
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>GIF &amp; Foto (2 Slot)</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('poke')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'poke'
              ? 'bg-[#78350f] text-[#fef3c7] border border-[#d97706]'
              : 'text-[#a8a29e] hover:text-[#e7e5e4]'
          }`}
        >
          <MessageSquareHeart className="w-4 h-4" />
          <span>Pesan Jarak Jauh</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('words')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'words'
              ? 'bg-[#78350f] text-[#fef3c7] border border-[#d97706]'
              : 'text-[#a8a29e] hover:text-[#e7e5e4]'
          }`}
        >
          <Music className="w-4 h-4" />
          <span>Ucapan &amp; Melodi</span>
        </button>
      </nav>

      {activeTab === 'poke' ? (
        <RemotePokePanel
          pinRequired={pinRequired}
          pinVerified={pinVerified}
          getWriteHeaders={getWriteHeaders}
          onUnauthorized={handleUnauthorizedResponse}
        />
      ) : activeTab === 'words' ? (
        <CustomWordsPanel
          pinRequired={pinRequired}
          pinVerified={pinVerified}
          getWriteHeaders={getWriteHeaders}
          onUnauthorized={handleUnauthorizedResponse}
        />
      ) : (
        <>
          {/* Upload & Processor Section */}
      <form
        onSubmit={handleUpload}
        className="bg-[#292524] p-5 sm:p-6 rounded-xl border border-[#44403c] mb-8 space-y-6"
      >
        {/* Step 1 & 2: Slot + File Input */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#a8a29e]">
              1. Target Slot ESP32
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[1, 2].map((slot) => {
                const active = selectedSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7]'
                        : 'bg-[#1c1917] border-[#44403c] text-[#a8a29e] hover:border-[#78716c]'
                    }`}
                  >
                    {active && <Check className="w-4 h-4" />}
                    <span>GIF {slot}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="md:col-span-2 space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#a8a29e]">
              2. Pilih File GIF atau Foto (PNG / JPG / WebP)
            </label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`relative rounded-lg border-2 border-dashed p-3.5 transition-colors ${
                isDragging
                  ? 'border-[#d97706] bg-[#78350f]/20'
                  : 'border-[#44403c] bg-[#1c1917] hover:border-[#78716c]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/gif,image/png,image/jpeg,image/webp"
                onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
                className="hidden"
                id="gif-file-input"
              />
              {!sourceFile ? (
                <label
                  htmlFor="gif-file-input"
                  className="flex items-center justify-center gap-3 cursor-pointer py-1 text-sm text-[#a8a29e] hover:text-[#e7e5e4]"
                >
                  <ImageIcon className="w-5 h-5 text-[#d97706] shrink-0" />
                  <span>
                    Klik untuk pilih{' '}
                    <strong className="text-[#e7e5e4]">.GIF</strong> atau{' '}
                    <strong className="text-[#e7e5e4]">Foto (.PNG/.JPG/.WebP)</strong> atau drag &amp; drop
                  </span>
                </label>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="gif-file-input"
                    className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
                  >
                    <ImageIcon className="w-5 h-5 text-[#d97706] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#e7e5e4] truncate">
                        {sourceFile.name}
                      </p>
                      <p className="text-xs text-[#a8a29e]">
                        {formatFileSize(sourceFile.size)}
                        {originalMetadata
                          ? ` • ${originalMetadata.width}×${originalMetadata.height}px • ${originalMetadata.frameCount} frame`
                          : ''}
                      </p>
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={clearSelectedFile}
                    title="Hapus file"
                    className="p-1.5 rounded-md bg-[#292524] hover:bg-[#44403c] text-[#a8a29e] hover:text-[#e7e5e4] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Step 3: Client Processing Options */}
        <GifUploaderOptions options={options} onChange={setOptions} />

        {/* Step 4: Live Preview & Comparison */}
        <GifComparisonPreview
          sourceFile={sourceFile}
          originalPreviewUrl={originalPreviewUrl}
          originalMetadata={originalMetadata}
          processing={processing}
          processError={processError}
          processedResult={processedResult}
          processedPreviewUrl={processedPreviewUrl}
          maxFileSizeKb={options.maxFileSizeKb}
          onReprocess={() => setReprocessTick((t) => t + 1)}
          onDownloadPreview={handleDownloadPreview}
        />

        {/* Upload Feedback */}
        {uploadFeedback && (
          <div
            className={`flex items-start gap-2.5 text-sm px-4 py-3 rounded-lg border ${
              uploadFeedback.type === 'success'
                ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                : 'bg-red-950/50 border-red-700/60 text-red-200'
            }`}
          >
            {uploadFeedback.type === 'success' ? (
              <CircleCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <TriangleAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <span>{uploadFeedback.message}</span>
          </div>
        )}

        {/* Submit Row */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[#44403c]">
          <p className="text-xs text-[#a8a29e]">
            {pinRequired && !pinVerified ? (
              <span className="text-[#fbbf24]">
                Masukkan Admin PIN di bagian atas terlebih dahulu untuk mengupload.
              </span>
            ) : (
              <>
                File hasil resize &amp; pembatasan frame akan diupload ke{' '}
                <strong className="text-[#fef3c7]">Slot GIF {selectedSlot}</strong>.
              </>
            )}
          </p>
          <button
            type="submit"
            disabled={!canUpload}
            className="inline-flex items-center justify-center gap-2 bg-[#78350f] hover:bg-[#92400e] disabled:opacity-45 disabled:hover:bg-[#78350f] text-[#fef3c7] px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {uploading ? (
              <>
                <LoaderCircle className="w-4 h-4 animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" />
                {processedResult
                  ? `Upload ke GIF ${selectedSlot} (${formatFileSize(processedResult.processed.sizeBytes)})`
                  : `Upload GIF ke Slot ${selectedSlot}`}
              </>
            )}
          </button>
        </div>
      </form>

      {/* Saved GIF Gallery */}
      <SavedGifGallery
        gifs={gifs}
        loadingList={loadingList}
        listError={listError}
        actionFeedback={galleryFeedback}
        busyGifId={busyGifId}
        onRefresh={() => void refreshGifs()}
        onAssignSlot={handleAssignSlot}
        onDeleteGif={handleDeleteGif}
      />
        </>
      )}
    </main>
  );
}
