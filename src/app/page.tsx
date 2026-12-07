'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import {
  Upload,
  Download,
  Image as ImageIcon,
  TriangleAlert,
  CircleCheck,
  LoaderCircle,
  ArrowLeftRight,
  Film,
  Maximize2,
  Palette,
  RefreshCw,
  SlidersHorizontal,
  X,
  Cpu,
  Check,
} from 'lucide-react';
import type { GifMetadata } from '@/lib/gif/decoder';
import {
  DEFAULT_GIF_OPTIONS,
  ESP32_SCREEN_PRESETS,
  PALETTE_COLOR_OPTIONS,
  formatDuration,
  formatFileSize,
  processGifInBrowser,
  readGifFileMetadata,
  type FrameLimitMode,
  type GifProcessOptions,
  type GifStats,
  type ProcessedGifResult,
  type ResizeMode,
} from '@/lib/gif/processor';

interface GifItem {
  id: string;
  file_name: string;
  public_url: string;
  slot: number | null;
}

interface PreloadedGifCache {
  file: File;
  buffer: ArrayBuffer;
  metadata: GifMetadata;
}

const FRAME_PRESETS = [10, 20, 30, 60] as const;
const MAX_SIZE_KB_PRESETS = [150, 300, 500, 1024] as const;

const RESIZE_MODE_OPTIONS: Array<{ value: ResizeMode; label: string; desc: string }> = [
  { value: 'cover', label: 'Cover', desc: 'Crop tengah, penuh tanpa gepeng' },
  { value: 'contain', label: 'Contain', desc: 'Utuh + warna background' },
  { value: 'fill', label: 'Fill', desc: 'Stretch pas ke ukuran layar' },
];

const FRAME_MODE_OPTIONS: Array<{ value: FrameLimitMode; label: string; desc: string }> = [
  {
    value: 'downsample',
    label: 'Downsample',
    desc: 'Ambil frame merata & sesuaikan delay (Direkomendasikan)',
  },
  {
    value: 'truncate',
    label: 'Potong (Truncate)',
    desc: 'Ambil maksimal N frame pertama saja',
  },
  {
    value: 'reject',
    label: 'Tolak (Reject)',
    desc: 'Tolak upload jika frame melebihi batas',
  },
];

export default function Home() {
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
  const [uploadFeedback, setUploadFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [gifs, setGifs] = useState<GifItem[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const preloadedGifRef = useRef<PreloadedGifCache | null>(null);
  const processRunIdRef = useRef(0);

  const refreshGifs = useCallback(async () => {
    const { data } = await supabase
      .from('gifs')
      .select('*')
      .order('created_at', { ascending: false });
    if (data) setGifs(data);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadInitial = async () => {
      const { data } = await supabase
        .from('gifs')
        .select('*')
        .order('created_at', { ascending: false });
      if (!cancelled && data) {
        setGifs(data);
      }
    };
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  // Automatically revoke object URLs whenever they change or on unmount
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
        // Yield briefly so the browser paints the processing indicator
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

  const updateOption = <K extends keyof GifProcessOptions>(
    key: K,
    value: GifProcessOptions[K]
  ) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
  };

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

    const isGif =
      selected.type === 'image/gif' || selected.name.toLowerCase().endsWith('.gif');
    if (!isGif) {
      setProcessError('Hanya file berformat .gif yang didukung.');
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

  const handleSwapDimensions = () => {
    setOptions((prev) => ({
      ...prev,
      targetWidth: prev.targetHeight,
      targetHeight: prev.targetWidth,
    }));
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

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!processedResult || processing || processError || processedResult.exceedsMaxFileSize) {
      return;
    }

    setUploading(true);
    setUploadFeedback(null);

    const formData = new FormData();
    formData.append('file', processedResult.file);
    formData.append('slot', selectedSlot.toString());

    try {
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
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
        const err = (await res.json()) as { error?: string };
        setUploadFeedback({
          type: 'error',
          message: err.error || 'Gagal mengupload GIF ke server.',
        });
      }
    } catch (err) {
      setUploadFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Terjadi kesalahan jaringan saat upload.',
      });
    } finally {
      setUploading(false);
    }
  };

  const assignSlot = async (gifId: string, slot: number) => {
    const res = await fetch('/api/set-slot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gifId, slot }),
    });

    if (res.ok) {
      await refreshGifs();
    }
  };

  const matchedPreset = ESP32_SCREEN_PRESETS.find(
    (p) => p.width === options.targetWidth && p.height === options.targetHeight
  );

  const sizeDeltaPercent =
    processedResult && processedResult.original.sizeBytes > 0
      ? Math.round(
          ((processedResult.processed.sizeBytes - processedResult.original.sizeBytes) /
            processedResult.original.sizeBytes) *
            100
        )
      : null;

  const canUpload =
    Boolean(processedResult) &&
    !processing &&
    !uploading &&
    !processError &&
    !processedResult?.exceedsMaxFileSize;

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

      {/* Upload & Processor Section */}
      <form
        onSubmit={handleUpload}
        className="bg-[#292524] p-5 sm:p-6 rounded-xl border border-[#44403c] mb-8 space-y-6"
      >
        {/* Step 1: Slot + File Input */}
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
              2. Pilih File GIF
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
                accept="image/gif"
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
                    Klik untuk pilih file <strong className="text-[#e7e5e4]">.GIF</strong> atau drag &amp; drop ke sini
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

        {/* Step 2: Client Processing Options */}
        <div className="border-t border-[#44403c] pt-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#a8a29e] flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#d97706]" />
              3. Pengaturan Auto Resize, Frame &amp; Optimasi ESP32
            </span>
            <button
              type="button"
              onClick={() => setOptions(DEFAULT_GIF_OPTIONS)}
              className="text-xs text-[#a8a29e] hover:text-[#fef3c7] underline underline-offset-2 cursor-pointer"
            >
              Reset Default
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Panel A: Auto Resize */}
            <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold flex items-center gap-2">
                  <Maximize2 className="w-4 h-4 text-[#d97706]" />
                  Auto Resize Layar
                </span>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.enableResize}
                    onChange={(e) => updateOption('enableResize', e.target.checked)}
                    className="accent-[#d97706] w-4 h-4 cursor-pointer"
                  />
                  <span className="text-[#a8a29e]">Aktif</span>
                </label>
              </div>

              <div className={options.enableResize ? 'space-y-3' : 'space-y-3 opacity-45 pointer-events-none'}>
                {/* Preset Screen Resolutions */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs text-[#a8a29e]">Preset Layar ESP32:</span>
                    {!matchedPreset && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#78350f]/60 text-[#fbbf24] font-medium">
                        Custom
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ESP32_SCREEN_PRESETS.map((preset) => {
                      const active = matchedPreset?.id === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          title={preset.desc}
                          onClick={() =>
                            setOptions((prev) => ({
                              ...prev,
                              targetWidth: preset.width,
                              targetHeight: preset.height,
                            }))
                          }
                          className={`text-xs px-2 py-1 rounded-md border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                              : 'bg-[#292524] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Pixel Input */}
                <div>
                  <span className="block text-xs text-[#a8a29e] mb-1.5">
                    Custom Piksel (8 – 1024 px):
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <label className="block text-[11px] text-[#78716c] mb-0.5">Lebar (W)</label>
                      <input
                        type="number"
                        min={8}
                        max={1024}
                        value={options.targetWidth === 0 ? '' : options.targetWidth}
                        onChange={(e) =>
                          updateOption(
                            'targetWidth',
                            e.target.value === '' ? 0 : parseInt(e.target.value, 10) || 0
                          )
                        }
                        className="w-full bg-[#292524] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-lg px-2.5 py-1.5 text-sm text-[#e7e5e4]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleSwapDimensions}
                      title="Tukar Lebar & Tinggi"
                      className="mt-4 p-2 rounded-lg bg-[#292524] border border-[#44403c] hover:border-[#d97706] text-[#a8a29e] hover:text-[#fef3c7] cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex-1">
                      <label className="block text-[11px] text-[#78716c] mb-0.5">Tinggi (H)</label>
                      <input
                        type="number"
                        min={8}
                        max={1024}
                        value={options.targetHeight === 0 ? '' : options.targetHeight}
                        onChange={(e) =>
                          updateOption(
                            'targetHeight',
                            e.target.value === '' ? 0 : parseInt(e.target.value, 10) || 0
                          )
                        }
                        className="w-full bg-[#292524] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-lg px-2.5 py-1.5 text-sm text-[#e7e5e4]"
                      />
                    </div>
                  </div>
                </div>

                {/* Resize Mode */}
                <div>
                  <span className="block text-xs text-[#a8a29e] mb-1.5">Mode Resize:</span>
                  <div className="space-y-1.5">
                    {RESIZE_MODE_OPTIONS.map((item) => {
                      const active = options.resizeMode === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => updateOption('resizeMode', item.value)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#78350f]/50 border-[#d97706] text-[#fef3c7]'
                              : 'bg-[#292524] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
                          }`}
                        >
                          <div className="text-xs font-semibold">{item.label}</div>
                          <div className="text-[11px] text-[#a8a29e]">{item.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Background Color */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div>
                    <span className="block text-xs text-[#a8a29e]">Background Layar:</span>
                    <span className="text-[11px] text-[#78716c]">Untuk Contain &amp; GIF transparan</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateOption('backgroundColor', '#000000')}
                      title="Hitam (#000000)"
                      className="w-5 h-5 rounded border border-[#57534e] bg-black cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => updateOption('backgroundColor', '#ffffff')}
                      title="Putih (#ffffff)"
                      className="w-5 h-5 rounded border border-[#57534e] bg-white cursor-pointer"
                    />
                    <input
                      type="color"
                      value={options.backgroundColor}
                      onChange={(e) => updateOption('backgroundColor', e.target.value)}
                      className="w-8 h-7 rounded bg-transparent border border-[#44403c] cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Panel B: Frame Limiting */}
            <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold flex items-center gap-2">
                  <Film className="w-4 h-4 text-[#d97706]" />
                  Pembatasan Frame
                </span>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.enableFrameLimit}
                    onChange={(e) => updateOption('enableFrameLimit', e.target.checked)}
                    className="accent-[#d97706] w-4 h-4 cursor-pointer"
                  />
                  <span className="text-[#a8a29e]">Aktif</span>
                </label>
              </div>

              <div className={options.enableFrameLimit ? 'space-y-3' : 'space-y-3 opacity-45 pointer-events-none'}>
                <div>
                  <label className="block text-xs text-[#a8a29e] mb-1.5">
                    Maksimal Frame (1 – 500):
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={options.maxFrames === 0 ? '' : options.maxFrames}
                    onChange={(e) =>
                      updateOption(
                        'maxFrames',
                        e.target.value === '' ? 0 : parseInt(e.target.value, 10) || 0
                      )
                    }
                    className="w-full bg-[#292524] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-lg px-2.5 py-1.5 text-sm text-[#e7e5e4]"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {FRAME_PRESETS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => updateOption('maxFrames', n)}
                        className={`text-xs px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                          options.maxFrames === n
                            ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                            : 'bg-[#292524] border-[#44403c] text-[#a8a29e] hover:border-[#78716c]'
                        }`}
                      >
                        {n} frame
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs text-[#a8a29e] mb-1.5">
                    Cara Pembatasan Frame:
                  </span>
                  <div className="space-y-1.5">
                    {FRAME_MODE_OPTIONS.map((item) => {
                      const active = options.frameLimitMode === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => updateOption('frameLimitMode', item.value)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#78350f]/50 border-[#d97706] text-[#fef3c7]'
                              : 'bg-[#292524] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
                          }`}
                        >
                          <div className="text-xs font-semibold">{item.label}</div>
                          <div className="text-[11px] text-[#a8a29e] leading-snug mt-0.5">
                            {item.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Panel C: ESP32 Optimization */}
            <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold flex items-center gap-2">
                  <Palette className="w-4 h-4 text-[#d97706]" />
                  Optimasi ESP32
                </span>
              </div>

              {/* Palette Color Reduction */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-[#a8a29e]">Kompresi Warna (Palette):</span>
                  <span className="text-xs font-semibold text-[#fbbf24]">
                    {options.maxColors} warna
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {PALETTE_COLOR_OPTIONS.map((c) => {
                    const active = options.maxColors === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updateOption('maxColors', c)}
                        className={`text-xs py-1.5 rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                            : 'bg-[#292524] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#78716c] mt-1">
                  Warna lebih sedikit (32–64) menghasilkan ukuran GIF jauh lebih ringan untuk ESP32.
                </p>
              </div>

              {/* Floyd-Steinberg Dithering */}
              <div className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-[#292524] border border-[#44403c]">
                <div>
                  <span className="block text-xs font-semibold text-[#e7e5e4]">
                    Dithering (Floyd-Steinberg)
                  </span>
                  <span className="block text-[11px] text-[#a8a29e] mt-0.5">
                    Haluskan gradasi warna. Matikan untuk ukuran file paling kecil.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={options.dither}
                  onChange={(e) => updateOption('dither', e.target.checked)}
                  className="accent-[#d97706] w-4 h-4 mt-0.5 shrink-0 cursor-pointer"
                />
              </div>

              {/* Max File Size Guard */}
              <div className="space-y-2 pt-1 border-t border-[#292524]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#e7e5e4]">
                    Batas Ukuran File (KB)
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.enableMaxFileSize}
                      onChange={(e) => updateOption('enableMaxFileSize', e.target.checked)}
                      className="accent-[#d97706] w-4 h-4 cursor-pointer"
                    />
                    <span className="text-[#a8a29e]">Aktif</span>
                  </label>
                </div>

                <div className={options.enableMaxFileSize ? 'space-y-2' : 'space-y-2 opacity-45 pointer-events-none'}>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={10}
                      max={10240}
                      value={options.maxFileSizeKb === 0 ? '' : options.maxFileSizeKb}
                      onChange={(e) =>
                        updateOption(
                          'maxFileSizeKb',
                          e.target.value === '' ? 0 : parseInt(e.target.value, 10) || 0
                        )
                      }
                      className="w-full bg-[#292524] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-lg px-2.5 py-1.5 text-sm text-[#e7e5e4]"
                    />
                    <span className="text-xs text-[#a8a29e] shrink-0">KB</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MAX_SIZE_KB_PRESETS.map((kb) => (
                      <button
                        key={kb}
                        type="button"
                        onClick={() => updateOption('maxFileSizeKb', kb)}
                        className={`text-xs px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                          options.maxFileSizeKb === kb
                            ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                            : 'bg-[#292524] border-[#44403c] text-[#a8a29e] hover:border-[#78716c]'
                        }`}
                      >
                        {kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Step 3: Live Preview & Comparison */}
        {(sourceFile || processError) && (
          <div className="border-t border-[#44403c] pt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#a8a29e]">
                4. Preview &amp; Perbandingan Hasil
              </span>
              {sourceFile && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReprocessTick((t) => t + 1)}
                    disabled={processing}
                    className="inline-flex items-center gap-1.5 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] px-2.5 py-1.5 rounded-lg text-[#d6d3d1] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${processing ? 'animate-spin' : ''}`} />
                    Proses Ulang
                  </button>
                  {processedResult && processedPreviewUrl && (
                    <button
                      type="button"
                      onClick={handleDownloadPreview}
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
                <span>Memproses GIF di perangkat Anda (decode, resize, quantize &amp; encode)...</span>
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
                  Ukuran hasil ({formatFileSize(processedResult.processed.sizeBytes)}) masih melebihi batas{' '}
                  <strong>{options.maxFileSizeKb} KB</strong>. Turunkan resolusi, maksimal frame, atau jumlah warna (misal 32/64 warna), atau naikkan batas ukuran file.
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
                      {processedResult && !processing && !processedResult.exceedsMaxFileSize && (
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
                            {sizeDeltaPercent > 0 ? `+${sizeDeltaPercent}%` : `${sizeDeltaPercent}%`}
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
                            {processedResult.processed.width}×{processedResult.processed.height}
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
                        {processedResult.passthrough
                          ? 'File asli langsung dipakai (sudah sesuai opsi)'
                          : `Selesai diproses di browser dalam ${processedResult.processingTimeMs} ms`}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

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
            File hasil resize &amp; pembatasan frame akan diupload ke{' '}
            <strong className="text-[#fef3c7]">Slot GIF {selectedSlot}</strong>.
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

      {/* GIF Cards */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#a8a29e]">
          Daftar GIF Tersimpan ({gifs.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {gifs.map((gif) => (
            <div
              key={gif.id}
              className="bg-[#292524] border border-[#44403c] p-4 rounded-xl flex gap-4 items-center"
            >
              <img
                src={gif.public_url}
                alt={gif.file_name}
                className="w-20 h-20 object-contain bg-[#1c1917] rounded-lg shrink-0"
              />
              <div className="flex-1 min-w-0 space-y-2">
                <p className="text-xs text-[#a8a29e] truncate">{gif.file_name}</p>
                {gif.slot && (
                  <span className="inline-block bg-[#d97706] text-black text-xs px-2 py-0.5 rounded font-bold">
                    Aktif di GIF {gif.slot}
                  </span>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => assignSlot(gif.id, 1)}
                    className="text-xs bg-[#44403c] hover:bg-[#57534e] px-2.5 py-1 rounded cursor-pointer"
                  >
                    Set GIF 1
                  </button>
                  <button
                    type="button"
                    onClick={() => assignSlot(gif.id, 2)}
                    className="text-xs bg-[#44403c] hover:bg-[#57534e] px-2.5 py-1 rounded cursor-pointer"
                  >
                    Set GIF 2
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
