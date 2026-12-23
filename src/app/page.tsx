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

type ActiveTab = 'gif' | 'poke' | 'words';

const NAV_TABS: Array<{
  id: ActiveTab;
  label: string;
  mobileLabel: string;
}> = [
  { id: 'gif', label: 'GIF & Foto (2 Slot)', mobileLabel: 'GIF & Foto' },
  { id: 'poke', label: 'Pesan Jarak Jauh', mobileLabel: 'Pesan' },
  { id: 'words', label: 'Ucapan & Melodi', mobileLabel: 'Ucapan' },
];

function TabIcon({ id, className }: { id: ActiveTab; className?: string }) {
  if (id === 'gif') return <ImageIcon className={className} />;
  if (id === 'poke') return <MessageSquareHeart className={className} />;
  return <Music className={className} />;
}

export default function Home() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('gif');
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
          message: `Berhasil diupload ke Slot ${selectedSlot} (${uploadedDim}, ${uploadedFrames} frame, ${uploadedSize}).`,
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

  const handleSwitchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#1c1917] text-[#e7e5e4] flex flex-col">
      {/* Sticky Compact Top App Bar (Mobile-First) */}
      <header className="sticky top-0 z-30 bg-[#1c1917]/90 backdrop-blur-md border-b border-[#292524] pt-[env(safe-area-inset-top)]">
        <div className="max-w-4xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#78350f]/80 border border-[#d97706]/60 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5 text-[#fbbf24]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold leading-tight truncate text-[#fef3c7]">
                Riki &amp; Ziva
              </h1>
              <p className="text-[11px] text-[#a8a29e] truncate">
                ESP32 Companion • GIF, Pesan &amp; Melodi
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 text-[11px] bg-[#292524] border border-[#44403c] text-[#fbbf24] px-2.5 py-1 rounded-full shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#d97706]" />
            <span>A: Riki • B: Ziva</span>
          </span>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-3.5 sm:px-6 pt-3.5 sm:pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10">
        {/* Live Presence Status Bar (Riki & Ziva) */}
        <DeviceStatusBar />

        {/* Optional Admin PIN */}
        <AdminPinBar
          pinRequired={pinRequired}
          adminPin={adminPin}
          pinVerified={pinVerified}
          onSavePin={verifyPinWithServer}
          onClearPin={handleClearPin}
        />

        {/* Desktop / Tablet Top Tabs (hidden on phones, replaced by fixed bottom nav) */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:grid mb-6 grid-cols-3 gap-2 bg-[#292524] p-1.5 rounded-2xl border border-[#44403c]"
        >
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSwitchTab(tab.id)}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#78350f] text-[#fef3c7] border border-[#d97706]'
                    : 'text-[#a8a29e] hover:text-[#e7e5e4]'
                }`}
              >
                <TabIcon id={tab.id} className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Tab Content */}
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
          <div className="space-y-6">
            {/* Upload & Processor Card */}
            <form
              onSubmit={handleUpload}
              className="bg-[#292524] p-4 sm:p-6 rounded-2xl border border-[#44403c] space-y-5"
            >
              {/* Step 1: Slot Selector */}
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]">
                  1. Pilih Slot ESP32
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[1, 2].map((slot) => {
                    const active = selectedSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`min-h-[46px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold transition-all active:scale-[0.98] cursor-pointer ${
                          active
                            ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7]'
                            : 'bg-[#1c1917] border-[#44403c] text-[#a8a29e] hover:border-[#78716c]'
                        }`}
                      >
                        {active && <Check className="w-4 h-4" />}
                        <span>Slot GIF {slot}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: File Picker */}
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]">
                  2. Pilih GIF atau Foto (PNG / JPG / WebP)
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`relative rounded-xl border-2 border-dashed p-4 transition-colors ${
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
                      className="min-h-[64px] flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 cursor-pointer text-center sm:text-left"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#292524] border border-[#44403c] flex items-center justify-center shrink-0">
                        <ImageIcon className="w-5 h-5 text-[#d97706]" />
                      </div>
                      <div className="text-sm text-[#a8a29e]">
                        <span className="font-semibold text-[#fef3c7]">
                          Tap untuk pilih GIF / Foto
                        </span>
                        <span className="block text-xs text-[#78716c] mt-0.5">
                          Mendukung .GIF, .PNG, .JPG, .WebP (otomatis di-resize)
                        </span>
                      </div>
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
                              ? ` • ${originalMetadata.width}×${originalMetadata.height}px • ${originalMetadata.frameCount}f`
                              : ''}
                          </p>
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={clearSelectedFile}
                        title="Hapus file"
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-[#292524] hover:bg-[#44403c] text-[#a8a29e] hover:text-[#e7e5e4] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Step 3: Quick Screen Picker (Riki / Ziva) + Collapsible Advanced Options */}
              <GifUploaderOptions options={options} onChange={setOptions} />

              {/* Step 4: Live Comparison Preview */}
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
                  className={`flex items-start gap-2.5 text-xs sm:text-sm px-3.5 py-3 rounded-xl border ${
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

              {/* Submit Button (Full-width on mobile for easy thumb reach) */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[#44403c]">
                <p className="text-xs text-[#a8a29e] text-center sm:text-left">
                  {pinRequired && !pinVerified ? (
                    <span className="text-[#fbbf24]">
                      Masukkan Admin PIN terlebih dahulu untuk mengupload.
                    </span>
                  ) : (
                    <>
                      Hasil optimasi akan dikirim ke{' '}
                      <strong className="text-[#fef3c7]">Slot GIF {selectedSlot}</strong>.
                    </>
                  )}
                </p>
                <button
                  type="submit"
                  disabled={!canUpload}
                  className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 bg-[#78350f] hover:bg-[#92400e] active:scale-[0.99] disabled:opacity-45 disabled:hover:bg-[#78350f] text-[#fef3c7] px-5 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer disabled:cursor-not-allowed"
                >
                  {uploading ? (
                    <>
                      <LoaderCircle className="w-4 h-4 animate-spin" />
                      Mengupload...
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      {processedResult
                        ? `Upload ke GIF ${selectedSlot} (${formatFileSize(processedResult.processed.sizeBytes)})`
                        : `Upload ke Slot GIF ${selectedSlot}`}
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
          </div>
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#1c1917]/95 backdrop-blur-lg border-t border-[#44403c]/80 px-2 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
      >
        <div className="max-w-md mx-auto grid grid-cols-3 gap-1">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSwitchTab(tab.id)}
                className={`min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 transition-all active:scale-95 cursor-pointer ${
                  active
                    ? 'bg-[#78350f]/80 text-[#fef3c7] border border-[#d97706]/70'
                    : 'text-[#a8a29e] hover:text-[#e7e5e4] border border-transparent'
                }`}
              >
                <TabIcon
                  id={tab.id}
                  className={`w-5 h-5 ${active ? 'text-[#fbbf24]' : ''}`}
                />
                <span className="text-[11px] font-semibold leading-none">
                  {tab.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
