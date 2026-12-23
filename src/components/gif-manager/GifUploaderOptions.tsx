'use client';

import { useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Film,
  Maximize2,
  Palette,
  SlidersHorizontal,
} from 'lucide-react';
import { DEVICE_LIST } from '@/lib/devices';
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
    desc: 'Ambil frame merata & sesuaikan delay',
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
  const [showAdvanced, setShowAdvanced] = useState(false);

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

  const summaryParts = [
    options.enableResize ? `${options.targetWidth}×${options.targetHeight}px` : 'Ukuran Asli',
    options.enableResize ? options.resizeMode : null,
    options.enableFrameLimit ? `≤${options.maxFrames}f` : null,
    `${options.maxColors} warna`,
    options.dither ? 'Dither' : null,
    options.enableMaxFileSize ? `≤${options.maxFileSizeKb} KB` : null,
  ].filter(Boolean);

  return (
    <div className="border-t border-[#44403c] pt-4 space-y-3.5">
      {/* Quick Screen Target: Riki (240x240) & Ziva (240x280) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]">
            3. Target Ukuran Layar
          </span>
          <button
            type="button"
            onClick={() => onChange(() => DEFAULT_GIF_OPTIONS)}
            className="text-[11px] text-[#a8a29e] hover:text-[#fef3c7] underline underline-offset-2 cursor-pointer"
          >
            Reset Default
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {DEVICE_LIST.map((profile) => {
            const active =
              options.enableResize &&
              options.targetWidth === profile.width &&
              options.targetHeight === profile.height;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() =>
                  onChange((prev) => ({
                    ...prev,
                    enableResize: true,
                    targetWidth: profile.width,
                    targetHeight: profile.height,
                  }))
                }
                className={`min-h-[54px] text-left px-3 py-2.5 rounded-xl border transition-all active:scale-[0.98] cursor-pointer ${
                  active
                    ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7]'
                    : 'bg-[#1c1917] border-[#44403c] text-[#d6d3d1] hover:border-[#78716c]'
                }`}
              >
                <div className="text-xs sm:text-sm font-semibold flex items-center justify-between gap-1">
                  <span>Layar {profile.owner}</span>
                  {active && <Check className="w-4 h-4 shrink-0 text-[#fbbf24]" />}
                </div>
                <div className="text-[11px] text-[#a8a29e] mt-0.5">
                  {profile.screenLabel} • {profile.code}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Advanced Options Toggle (keeps mobile super clean & scannable) */}
      <button
        type="button"
        onClick={() => setShowAdvanced((prev) => !prev)}
        className="w-full min-h-[46px] flex items-center justify-between gap-3 bg-[#1c1917] hover:bg-[#1c1917]/80 border border-[#44403c] rounded-xl px-3.5 py-2.5 text-left transition-colors cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#e7e5e4] flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#d97706] shrink-0" />
            <span>Pengaturan Lanjutan (Resize, Frame &amp; Warna)</span>
          </div>
          <p className="text-[11px] text-[#a8a29e] truncate mt-0.5">
            {summaryParts.join(' • ')}
          </p>
        </div>
        {showAdvanced ? (
          <ChevronUp className="w-4 h-4 text-[#fbbf24] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#a8a29e] shrink-0" />
        )}
      </button>

      {showAdvanced && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 pt-1">
          {/* Panel A: Auto Resize */}
          <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-3.5 sm:p-4 space-y-3.5">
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
              {/* All Screen Presets */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-[#a8a29e]">Preset Resolusi:</span>
                  {matchedPreset ? (
                    <span className="text-[11px] text-[#a8a29e] truncate max-w-[160px]">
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
                        className={`min-h-[34px] text-xs px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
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
                      className="w-full min-h-[42px] bg-[#292524] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-lg px-2.5 py-1.5 text-base sm:text-sm text-[#e7e5e4]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSwapDimensions}
                    title="Tukar Lebar & Tinggi"
                    className="mt-4 min-w-[40px] min-h-[42px] flex items-center justify-center rounded-lg bg-[#292524] border border-[#44403c] hover:border-[#d97706] text-[#a8a29e] hover:text-[#fef3c7] cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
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
                      className="w-full min-h-[42px] bg-[#292524] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-lg px-2.5 py-1.5 text-base sm:text-sm text-[#e7e5e4]"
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
                        className={`w-full min-h-[44px] text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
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
                    Contain &amp; GIF transparan
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateOption('backgroundColor', '#000000')}
                    title="Hitam (#000000)"
                    className="w-7 h-7 rounded-md border border-[#57534e] bg-black cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => updateOption('backgroundColor', '#ffffff')}
                    title="Putih (#ffffff)"
                    className="w-7 h-7 rounded-md border border-[#57534e] bg-white cursor-pointer"
                  />
                  <input
                    type="color"
                    value={options.backgroundColor}
                    onChange={(e) => updateOption('backgroundColor', e.target.value)}
                    className="w-9 h-8 rounded bg-transparent border border-[#44403c] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Panel B: Frame Limiting */}
          <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-3.5 sm:p-4 space-y-3.5">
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
                  className="w-full min-h-[42px] bg-[#292524] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-lg px-2.5 py-1.5 text-base sm:text-sm text-[#e7e5e4]"
                />
                <div className="grid grid-cols-4 gap-1.5 mt-2">
                  {FRAME_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => updateOption('maxFrames', n)}
                      className={`min-h-[34px] text-xs px-2 py-1 rounded-lg border transition-colors cursor-pointer ${
                        options.maxFrames === n
                          ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                          : 'bg-[#292524] border-[#44403c] text-[#a8a29e] hover:border-[#78716c]'
                      }`}
                    >
                      {n}f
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
                        className={`w-full min-h-[44px] text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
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
          <div className="bg-[#1c1917] border border-[#44403c] rounded-xl p-3.5 sm:p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#d97706]" />
                Optimasi ESP32
              </span>
            </div>

            {/* Palette Color Reduction */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-[#a8a29e]">Kompresi Warna:</span>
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
                      className={`min-h-[38px] text-xs py-1.5 rounded-lg border transition-colors cursor-pointer ${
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
              <p className="text-[11px] text-[#78716c] mt-1.5">
                32–64 warna lebih ringan untuk GIF animasi; 128–256 warna + Dither cocok untuk Foto.
              </p>
            </div>

            {/* Floyd-Steinberg Dithering */}
            <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-[#292524] border border-[#44403c] cursor-pointer">
              <div>
                <span className="block text-xs font-semibold text-[#e7e5e4]">
                  Dithering (Floyd-Steinberg)
                </span>
                <span className="block text-[11px] text-[#a8a29e] mt-0.5">
                  Haluskan gradasi foto. Matikan untuk ukuran GIF terkecil.
                </span>
              </div>
              <input
                type="checkbox"
                checked={options.dither}
                onChange={(e) => updateOption('dither', e.target.checked)}
                className="accent-[#d97706] w-5 h-5 mt-0.5 shrink-0 cursor-pointer"
              />
            </label>

            {/* Max File Size Guard */}
            <div className="space-y-2 pt-2 border-t border-[#292524]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#e7e5e4]">
                  Batas Ukuran File (KB)
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.enableMaxFileSize}
                    onChange={(e) =>
                      updateOption('enableMaxFileSize', e.target.checked)
                    }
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
                    className="w-full min-h-[42px] bg-[#292524] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-lg px-2.5 py-1.5 text-base sm:text-sm text-[#e7e5e4]"
                  />
                  <span className="text-xs text-[#a8a29e] shrink-0">KB</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {MAX_SIZE_KB_PRESETS.map((kb) => (
                    <button
                      key={kb}
                      type="button"
                      onClick={() => updateOption('maxFileSizeKb', kb)}
                      className={`min-h-[34px] text-xs px-2 py-1 rounded-lg border transition-colors cursor-pointer ${
                        options.maxFileSizeKb === kb
                          ? 'bg-[#78350f] border-[#d97706] text-[#fef3c7] font-semibold'
                          : 'bg-[#292524] border-[#44403c] text-[#a8a29e] hover:border-[#78716c]'
                      }`}
                    >
                      {kb >= 1024 ? `${kb / 1024}MB` : `${kb}K`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
