import { decodeGifFrames, inspectGifMetadata, type GifMetadata } from './decoder';
import { encodeGif, type GifEncodeFrame } from './encoder';

export type ResizeMode = 'cover' | 'contain' | 'fill';
export type FrameLimitMode = 'downsample' | 'truncate' | 'reject';

export interface Esp32Preset {
  id: string;
  label: string;
  desc: string;
  width: number;
  height: number;
}

export const ESP32_SCREEN_PRESETS: Esp32Preset[] = [
  { id: '128x64', label: '128×64', desc: 'OLED SSD1306', width: 128, height: 64 },
  { id: '128x128', label: '128×128', desc: 'TFT ST7735', width: 128, height: 128 },
  { id: '128x160', label: '128×160', desc: 'TFT ST7735', width: 128, height: 160 },
  { id: '160x128', label: '160×128', desc: 'ST7735 Landscape', width: 160, height: 128 },
  { id: '240x240', label: '240×240', desc: 'ST7789 1.3" (Device A) / GC9A01', width: 240, height: 240 },
  { id: '240x280', label: '240×280', desc: 'ST7789 1.69" (Device B)', width: 240, height: 280 },
  { id: '240x320', label: '240×320', desc: 'TFT ILI9341', width: 240, height: 320 },
  { id: '320x240', label: '320×240', desc: 'ILI9341 Landscape', width: 320, height: 240 },
];

export const PALETTE_COLOR_OPTIONS = [16, 32, 64, 128, 256] as const;

export interface GifProcessOptions {
  enableResize: boolean;
  targetWidth: number;
  targetHeight: number;
  resizeMode: ResizeMode;
  backgroundColor: string;
  enableFrameLimit: boolean;
  maxFrames: number;
  frameLimitMode: FrameLimitMode;
  maxColors: number;
  dither: boolean;
  enableMaxFileSize: boolean;
  maxFileSizeKb: number;
}

export const DEFAULT_GIF_OPTIONS: GifProcessOptions = {
  enableResize: true,
  targetWidth: 240,
  targetHeight: 240,
  resizeMode: 'cover',
  backgroundColor: '#000000',
  enableFrameLimit: true,
  maxFrames: 30,
  frameLimitMode: 'downsample',
  maxColors: 128,
  dither: false,
  enableMaxFileSize: true,
  maxFileSizeKb: 500,
};

export interface GifStats {
  width: number;
  height: number;
  frameCount: number;
  sizeBytes: number;
  durationMs: number;
}

export interface ProcessedGifResult {
  file: File;
  original: GifStats;
  processed: GifStats;
  exceedsMaxFileSize: boolean;
  passthrough: boolean;
  processingTimeMs: number;
}

export class GifValidationError extends Error {
  code: 'INVALID_OPTIONS' | 'FRAME_LIMIT_EXCEEDED' | 'INVALID_GIF';

  constructor(code: 'INVALID_OPTIONS' | 'FRAME_LIMIT_EXCEEDED' | 'INVALID_GIF', message: string) {
    super(message);
    this.name = 'GifValidationError';
    this.code = code;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatDuration(ms: number): string {
  return `${(ms / 1000).toFixed(2)} dtk`;
}

interface SelectedFramePlan {
  sourceIndex: number;
  delayMs: number;
}

function buildFramePlan(
  delaysMs: number[],
  enableFrameLimit: boolean,
  maxFrames: number,
  mode: FrameLimitMode
): SelectedFramePlan[] {
  const total = delaysMs.length;

  if (!enableFrameLimit || total <= maxFrames) {
    return delaysMs.map((delayMs, sourceIndex) => ({ sourceIndex, delayMs }));
  }

  if (mode === 'reject') {
    throw new GifValidationError(
      'FRAME_LIMIT_EXCEEDED',
      `GIF memiliki ${total} frame, melebihi batas maksimal ${maxFrames} frame. Ubah mode ke Downsample/Potong atau naikkan batas frame.`
    );
  }

  if (mode === 'truncate') {
    const plan: SelectedFramePlan[] = [];
    for (let i = 0; i < maxFrames; i++) {
      plan.push({ sourceIndex: i, delayMs: delaysMs[i] });
    }
    return plan;
  }

  // Downsample evenly across the full animation while preserving total duration
  const plan: SelectedFramePlan[] = [];
  for (let k = 0; k < maxFrames; k++) {
    const startIdx = Math.floor((k * total) / maxFrames);
    const nextStartIdx =
      k + 1 < maxFrames ? Math.floor(((k + 1) * total) / maxFrames) : total;

    let mergedDelay = 0;
    if (maxFrames === 1) {
      mergedDelay = delaysMs[0] || 100;
    } else {
      for (let j = startIdx; j < nextStartIdx; j++) {
        mergedDelay += delaysMs[j];
      }
    }

    plan.push({
      sourceIndex: startIdx,
      delayMs: Math.max(20, mergedDelay),
    });
  }

  return plan;
}

function drawResizedFrame(
  srcCanvas: HTMLCanvasElement,
  dstCtx: CanvasRenderingContext2D,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mode: ResizeMode,
  backgroundColor: string
): void {
  dstCtx.fillStyle = backgroundColor;
  dstCtx.fillRect(0, 0, dstW, dstH);

  dstCtx.imageSmoothingEnabled = true;
  dstCtx.imageSmoothingQuality = 'high';

  if (mode === 'fill') {
    dstCtx.drawImage(srcCanvas, 0, 0, srcW, srcH, 0, 0, dstW, dstH);
    return;
  }

  if (mode === 'contain') {
    const scale = Math.min(dstW / srcW, dstH / srcH);
    const drawW = Math.max(1, Math.round(srcW * scale));
    const drawH = Math.max(1, Math.round(srcH * scale));
    const dx = Math.floor((dstW - drawW) / 2);
    const dy = Math.floor((dstH - drawH) / 2);
    dstCtx.drawImage(srcCanvas, 0, 0, srcW, srcH, dx, dy, drawW, drawH);
    return;
  }

  // 'cover': center-crop source to match target aspect ratio without distortion
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const cropW = dstW / scale;
  const cropH = dstH / scale;
  const sx = (srcW - cropW) / 2;
  const sy = (srcH - cropH) / 2;
  dstCtx.drawImage(srcCanvas, sx, sy, cropW, cropH, 0, 0, dstW, dstH);
}

/**
 * Inspect original GIF file metadata on the client without decoding pixels.
 */
export async function readGifFileMetadata(file: File): Promise<{
  buffer: ArrayBuffer;
  metadata: GifMetadata;
}> {
  const buffer = await file.arrayBuffer();
  try {
    const metadata = inspectGifMetadata(buffer);
    return { buffer, metadata };
  } catch (err) {
    throw new GifValidationError(
      'INVALID_GIF',
      err instanceof Error ? err.message : 'Gagal membaca file GIF.'
    );
  }
}

/**
 * Process a GIF file completely on the client device (browser):
 * - Auto resize to custom ESP32 screen pixels (cover / contain / fill)
 * - Frame limiting (downsample / truncate / reject)
 * - Palette color compression + optional Floyd-Steinberg dithering
 * - Max file size check
 */
export async function processGifInBrowser(
  file: File,
  options: GifProcessOptions,
  preloaded?: { buffer: ArrayBuffer; metadata: GifMetadata }
): Promise<ProcessedGifResult> {
  const startTime = performance.now();

  if (options.enableResize) {
    if (
      !Number.isFinite(options.targetWidth) ||
      !Number.isFinite(options.targetHeight) ||
      options.targetWidth < 8 ||
      options.targetHeight < 8 ||
      options.targetWidth > 1024 ||
      options.targetHeight > 1024
    ) {
      throw new GifValidationError(
        'INVALID_OPTIONS',
        'Resolusi layar ESP32 harus antara 8 px sampai 1024 px.'
      );
    }
  }

  if (options.enableFrameLimit) {
    if (
      !Number.isFinite(options.maxFrames) ||
      options.maxFrames < 1 ||
      options.maxFrames > 500
    ) {
      throw new GifValidationError(
        'INVALID_OPTIONS',
        'Batas maksimal frame harus antara 1 sampai 500.'
      );
    }
  }

  const { buffer, metadata } = preloaded ?? (await readGifFileMetadata(file));

  const originalStats: GifStats = {
    width: metadata.width,
    height: metadata.height,
    frameCount: metadata.frameCount,
    sizeBytes: file.size,
    durationMs: metadata.totalDurationMs,
  };

  const targetWidth = options.enableResize
    ? Math.round(options.targetWidth)
    : metadata.width;
  const targetHeight = options.enableResize
    ? Math.round(options.targetHeight)
    : metadata.height;

  const framePlan = buildFramePlan(
    metadata.delaysMs,
    options.enableFrameLimit,
    Math.round(options.maxFrames),
    options.frameLimitMode
  );

  // Fast passthrough when no transformation or compression is requested
  const needsResize =
    options.enableResize &&
    (targetWidth !== metadata.width || targetHeight !== metadata.height);
  const needsFrameChange = framePlan.length !== metadata.frameCount;
  const needsPaletteOptimization = options.maxColors < 256 || options.dither;

  if (!needsResize && !needsFrameChange && !needsPaletteOptimization) {
    const exceedsMaxFileSize =
      options.enableMaxFileSize &&
      options.maxFileSizeKb > 0 &&
      file.size > options.maxFileSizeKb * 1024;

    return {
      file,
      original: originalStats,
      processed: originalStats,
      exceedsMaxFileSize,
      passthrough: true,
      processingTimeMs: Math.round(performance.now() - startTime),
    };
  }

  // Map source frame index -> target delay for fast lookup during streaming decode
  const keptFrameDelayMap = new Map<number, number>();
  for (const item of framePlan) {
    keptFrameDelayMap.set(item.sourceIndex, item.delayMs);
  }
  const lastNeededFrameIndex = framePlan[framePlan.length - 1].sourceIndex;

  // Prepare reusable offscreen canvases
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = metadata.width;
  srcCanvas.height = metadata.height;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = targetWidth;
  dstCanvas.height = targetHeight;
  const dstCtx = dstCanvas.getContext('2d', { willReadFrequently: true });

  if (!srcCtx || !dstCtx) {
    throw new Error('Browser tidak mendukung Canvas 2D untuk memproses GIF.');
  }

  const srcImageData = srcCtx.createImageData(metadata.width, metadata.height);
  const encodedFrames: GifEncodeFrame[] = [];

  decodeGifFrames(
    buffer,
    (decodedFrame) => {
      const targetDelay = keptFrameDelayMap.get(decodedFrame.index);
      if (targetDelay === undefined) return;

      srcImageData.data.set(decodedFrame.rgba);
      srcCtx.putImageData(srcImageData, 0, 0);

      drawResizedFrame(
        srcCanvas,
        dstCtx,
        metadata.width,
        metadata.height,
        targetWidth,
        targetHeight,
        options.resizeMode,
        options.backgroundColor
      );

      const resizedImageData = dstCtx.getImageData(0, 0, targetWidth, targetHeight);
      encodedFrames.push({
        rgba: resizedImageData.data,
        delayMs: targetDelay,
      });
    },
    lastNeededFrameIndex
  );

  const encodedBytes = encodeGif(encodedFrames, {
    width: targetWidth,
    height: targetHeight,
    maxColors: options.maxColors,
    dither: options.dither,
    loopCount: metadata.loopCount,
  });

  const arrayBuffer = encodedBytes.buffer.slice(
    encodedBytes.byteOffset,
    encodedBytes.byteOffset + encodedBytes.byteLength
  ) as ArrayBuffer;

  const baseName = file.name.replace(/\.gif$/i, '') || 'animation';
  const outputFileName = `${baseName}_${targetWidth}x${targetHeight}_${encodedFrames.length}f.gif`;
  const outputFile = new File([arrayBuffer], outputFileName, { type: 'image/gif' });

  const processedDurationMs = encodedFrames.reduce(
    (acc, f) => acc + Math.max(20, Math.round(f.delayMs / 10) * 10),
    0
  );

  const exceedsMaxFileSize =
    options.enableMaxFileSize &&
    options.maxFileSizeKb > 0 &&
    outputFile.size > options.maxFileSizeKb * 1024;

  return {
    file: outputFile,
    original: originalStats,
    processed: {
      width: targetWidth,
      height: targetHeight,
      frameCount: encodedFrames.length,
      sizeBytes: outputFile.size,
      durationMs: processedDurationMs,
    },
    exceedsMaxFileSize,
    passthrough: false,
    processingTimeMs: Math.round(performance.now() - startTime),
  };
}
