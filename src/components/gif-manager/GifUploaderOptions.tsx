'use client';

import {
  ArrowLeftRight,
  Film,
  Maximize2,
  Palette,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DEFAULT_GIF_OPTIONS,
  ESP32_SCREEN_PRESETS,
  PALETTE_COLOR_OPTIONS,
  type FrameLimitMode,
  type GifProcessOptions,
  type ResizeMode,
} from '@/lib/gif/processor';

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

interface GifUploaderOptionsProps {
  options: GifProcessOptions;
  onChange: (updater: (prev: GifProcessOptions) => GifProcessOptions) => void;
}

export function GifUploaderOptions({ options, onChange }: GifUploaderOptionsProps) {
  const updateOption = <K extends keyof GifProcessOptions>(
    key: K,
    value: GifProcessOptions[K]
  ) => {
    onChange((prev) => ({ ...prev, [key]: value }));
  };

  const handleSwapDimensions = () => {
    onChange((prev) => ({
      ...prev,
      targetWidth: prev.targetHeight,
      targetHeight: prev.targetWidth,
    }));
  };

  const matchedPreset = ESP32_SCREEN_PRESETS.find(
    (p) => p.width === options.targetWidth && p.height === options.targetHeight
  );

  return (
    <div className="border-t border-[#44403c] pt-5 space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#a8a29e] flex items-center gap-2">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#d97706]" />
          3. Pengaturan Auto Resize, Frame &amp; Optimasi ESP32
        </span>
        <button
          type="button"
          onClick={() => onChange(() => DEFAULT_GIF_OPTIONS)}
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

          <div
            className={
              options.enableResize
                ? 'space-y-3'
                : 'space-y-3 opacity-45 pointer-events-none'
            }
          >
            {/* Preset Screen Resolutions */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-[#a8a29e]">Preset Layar ESP32:</span>
                {matchedPreset ? (
                  <span className="text-[11px] text-[#a8a29e] truncate max-w-[140px]">
                    {matchedPreset.desc}
                  </span>
                ) : (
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
                        onChange((prev) => ({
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
                  <label className="block text-[11px] text-[#78716c] mb-0.5">
                    Lebar (W)
                  </label>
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
                  <label className="block text-[11px] text-[#78716c] mb-0.5">
                    Tinggi (H)
                  </label>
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
                <span className="text-[11px] text-[#78716c]">
                  Untuk Contain &amp; GIF transparan
                </span>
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

          <div
            className={
              options.enableFrameLimit
                ? 'space-y-3'
                : 'space-y-3 opacity-45 pointer-events-none'
            }
          >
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

            <div
              className={
                options.enableMaxFileSize
                  ? 'space-y-2'
                  : 'space-y-2 opacity-45 pointer-events-none'
              }
            >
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
  );
}
