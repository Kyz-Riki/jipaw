/**
 * Pure TypeScript GIF89a Encoder with RGB565 Median-Cut Quantization,
 * optional Floyd-Steinberg Dithering, Delta-Frame Bounding Box Compression,
 * and standard GIF89a LZW Encoding.
 *
 * Designed for high compatibility with both web browsers and ESP32 GIF decoders
 * (e.g. AnimatedGIF / TFT_eSPI / LovyanGFX).
 */

export interface GifEncodeFrame {
  /** Opaque RGBA pixel buffer of length width * height * 4 */
  rgba: Uint8ClampedArray;
  /** Frame delay in milliseconds */
  delayMs: number;
}

export interface GifEncodeOptions {
  width: number;
  height: number;
  /** Target max palette colors (2..256) */
  maxColors: number;
  /** Enable Floyd-Steinberg dithering for smoother gradients */
  dither: boolean;
  /** Loop count (0 = infinite loop) */
  loopCount?: number;
}

class ByteWriter {
  private buffer: Uint8Array;
  private length = 0;

  constructor(initialCapacity = 65536) {
    this.buffer = new Uint8Array(initialCapacity);
  }

  private ensureCapacity(extra: number): void {
    const needed = this.length + extra;
    if (needed <= this.buffer.length) return;
    let nextCap = this.buffer.length * 2;
    while (nextCap < needed) {
      nextCap *= 2;
    }
    const next = new Uint8Array(nextCap);
    next.set(this.buffer.subarray(0, this.length));
    this.buffer = next;
  }

  writeByte(b: number): void {
    this.ensureCapacity(1);
    this.buffer[this.length++] = b & 0xff;
  }

  writeUint16LE(v: number): void {
    this.ensureCapacity(2);
    this.buffer[this.length++] = v & 0xff;
    this.buffer[this.length++] = (v >> 8) & 0xff;
  }

  writeBytes(data: Uint8Array, offset = 0, count = data.length - offset): void {
    this.ensureCapacity(count);
    this.buffer.set(data.subarray(offset, offset + count), this.length);
    this.length += count;
  }

  writeAscii(text: string): void {
    this.ensureCapacity(text.length);
    for (let i = 0; i < text.length; i++) {
      this.buffer[this.length++] = text.charCodeAt(i) & 0xff;
    }
  }

  toUint8Array(): Uint8Array {
    return this.buffer.slice(0, this.length);
  }
}

interface ColorBucket {
  r: number;
  g: number;
  b: number;
  count: number;
}

interface ColorBox {
  start: number;
  end: number;
  minR: number;
  maxR: number;
  minG: number;
  maxG: number;
  minB: number;
  maxB: number;
  totalCount: number;
}

function rgb565Key(r: number, g: number, b: number): number {
  return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
}

function createBox(buckets: ColorBucket[], start: number, end: number): ColorBox {
  let minR = 255;
  let maxR = 0;
  let minG = 255;
  let maxG = 0;
  let minB = 255;
  let maxB = 0;
  let totalCount = 0;

  for (let i = start; i < end; i++) {
    const b = buckets[i];
    if (b.r < minR) minR = b.r;
    if (b.r > maxR) maxR = b.r;
    if (b.g < minG) minG = b.g;
    if (b.g > maxG) maxG = b.g;
    if (b.b < minB) minB = b.b;
    if (b.b > maxB) maxB = b.b;
    totalCount += b.count;
  }

  return { start, end, minR, maxR, minG, maxG, minB, maxB, totalCount };
}

function buildMedianCutPalette(frames: GifEncodeFrame[], targetColors: number): Uint8Array {
  const counts = new Uint32Array(65536);
  const sumR = new Float64Array(65536);
  const sumG = new Float64Array(65536);
  const sumB = new Float64Array(65536);

  let totalPixels = 0;
  for (let f = 0; f < frames.length; f++) {
    totalPixels += frames[f].rgba.length >> 2;
  }

  // Uniformly sample up to ~120k pixels across all frames for fast quantization
  const stride = Math.max(1, Math.floor(totalPixels / 120000));

  for (let f = 0; f < frames.length; f++) {
    const rgba = frames[f].rgba;
    const pixelCount = rgba.length >> 2;
    const startOffset = f % stride;
    for (let p = startOffset; p < pixelCount; p += stride) {
      const idx = p << 2;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const key = rgb565Key(r, g, b);
      counts[key]++;
      sumR[key] += r;
      sumG[key] += g;
      sumB[key] += b;
    }
  }

  const buckets: ColorBucket[] = [];
  for (let key = 0; key < 65536; key++) {
    const c = counts[key];
    if (c > 0) {
      buckets.push({
        r: Math.round(sumR[key] / c),
        g: Math.round(sumG[key] / c),
        b: Math.round(sumB[key] / c),
        count: c,
      });
    }
  }

  if (buckets.length === 0) {
    return new Uint8Array([0, 0, 0]);
  }

  if (buckets.length <= targetColors) {
    const palette = new Uint8Array(buckets.length * 3);
    for (let i = 0; i < buckets.length; i++) {
      palette[i * 3] = buckets[i].r;
      palette[i * 3 + 1] = buckets[i].g;
      palette[i * 3 + 2] = buckets[i].b;
    }
    return palette;
  }

  const boxes: ColorBox[] = [createBox(buckets, 0, buckets.length)];

  while (boxes.length < targetColors) {
    let bestIdx = -1;
    let bestScore = -1;

    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.end - box.start <= 1) continue;
      const rRange = box.maxR - box.minR;
      const gRange = box.maxG - box.minG;
      const bRange = box.maxB - box.minB;
      const maxRange = Math.max(rRange, gRange, bRange);
      if (maxRange === 0) continue;

      // Balance color range and pixel weight so small vibrant details stay crisp
      const score = maxRange * Math.pow(box.totalCount, 0.25);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;

    const box = boxes[bestIdx];
    const rRange = box.maxR - box.minR;
    const gRange = box.maxG - box.minG;
    const bRange = box.maxB - box.minB;

    const slice = buckets.slice(box.start, box.end);
    if (gRange >= rRange && gRange >= bRange) {
      slice.sort((a, b) => a.g - b.g);
    } else if (rRange >= bRange) {
      slice.sort((a, b) => a.r - b.r);
    } else {
      slice.sort((a, b) => a.b - b.b);
    }
    for (let i = 0; i < slice.length; i++) {
      buckets[box.start + i] = slice[i];
    }

    const halfCount = box.totalCount / 2;
    let acc = 0;
    let split = box.start + 1;
    for (let i = box.start; i < box.end - 1; i++) {
      acc += buckets[i].count;
      if (acc >= halfCount) {
        split = i + 1;
        break;
      }
    }
    split = Math.max(box.start + 1, Math.min(box.end - 1, split));

    const leftBox = createBox(buckets, box.start, split);
    const rightBox = createBox(buckets, split, box.end);
    boxes.splice(bestIdx, 1, leftBox, rightBox);
  }

  const palette = new Uint8Array(boxes.length * 3);
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    let rAcc = 0;
    let gAcc = 0;
    let bAcc = 0;
    let countAcc = 0;
    for (let j = box.start; j < box.end; j++) {
      const b = buckets[j];
      rAcc += b.r * b.count;
      gAcc += b.g * b.count;
      bAcc += b.b * b.count;
      countAcc += b.count;
    }
    palette[i * 3] = Math.min(255, Math.max(0, Math.round(rAcc / countAcc)));
    palette[i * 3 + 1] = Math.min(255, Math.max(0, Math.round(gAcc / countAcc)));
    palette[i * 3 + 2] = Math.min(255, Math.max(0, Math.round(bAcc / countAcc)));
  }

  return palette;
}

function createNearestColorFinder(palette: Uint8Array): (r: number, g: number, b: number) => number {
  const colorCount = palette.length / 3;
  const cache = new Int16Array(65536);
  cache.fill(-1);

  return (r: number, g: number, b: number): number => {
    const key = rgb565Key(r, g, b);
    const cached = cache[key];
    if (cached !== -1) return cached;

    let bestIdx = 0;
    let bestDist = Infinity;

    for (let i = 0; i < colorCount; i++) {
      const pIdx = i * 3;
      const pr = palette[pIdx];
      const pg = palette[pIdx + 1];
      const pb = palette[pIdx + 2];

      // Perceptual redmean color distance
      const rMean = (r + pr) >> 1;
      const dr = r - pr;
      const dg = g - pg;
      const db = b - pb;
      const dist =
        (((512 + rMean) * dr * dr) >> 8) +
        4 * dg * dg +
        (((767 - rMean) * db * db) >> 8);

      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
        if (dist === 0) break;
      }
    }

    cache[key] = bestIdx;
    return bestIdx;
  };
}

function clampByte(v: number): number {
  if (v < 0) return 0;
  if (v > 255) return 255;
  return v | 0;
}

function mapFrameToIndices(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  palette: Uint8Array,
  findNearest: (r: number, g: number, b: number) => number,
  dither: boolean
): Uint8Array {
  const pixelCount = width * height;
  const indices = new Uint8Array(pixelCount);

  if (!dither) {
    for (let p = 0; p < pixelCount; p++) {
      const idx = p << 2;
      indices[p] = findNearest(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
    }
    return indices;
  }

  // Floyd-Steinberg error diffusion using 2 rolling row buffers
  let currErr = new Float32Array(width * 3);
  let nextErr = new Float32Array(width * 3);

  for (let y = 0; y < height; y++) {
    nextErr.fill(0);
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const p = rowOffset + x;
      const rgbaIdx = p << 2;
      const errIdx = x * 3;

      const oldR = clampByte(Math.round(rgba[rgbaIdx] + currErr[errIdx]));
      const oldG = clampByte(Math.round(rgba[rgbaIdx + 1] + currErr[errIdx + 1]));
      const oldB = clampByte(Math.round(rgba[rgbaIdx + 2] + currErr[errIdx + 2]));

      const colorIdx = findNearest(oldR, oldG, oldB);
      indices[p] = colorIdx;

      const pIdx = colorIdx * 3;
      const eR = oldR - palette[pIdx];
      const eG = oldG - palette[pIdx + 1];
      const eB = oldB - palette[pIdx + 2];

      // Right: 7/16
      if (x + 1 < width) {
        const rightIdx = errIdx + 3;
        currErr[rightIdx] += eR * (7 / 16);
        currErr[rightIdx + 1] += eG * (7 / 16);
        currErr[rightIdx + 2] += eB * (7 / 16);
      }
      if (y + 1 < height) {
        // Bottom-left: 3/16
        if (x > 0) {
          const blIdx = errIdx - 3;
          nextErr[blIdx] += eR * (3 / 16);
          nextErr[blIdx + 1] += eG * (3 / 16);
          nextErr[blIdx + 2] += eB * (3 / 16);
        }
        // Bottom: 5/16
        nextErr[errIdx] += eR * (5 / 16);
        nextErr[errIdx + 1] += eG * (5 / 16);
        nextErr[errIdx + 2] += eB * (5 / 16);
        // Bottom-right: 1/16
        if (x + 1 < width) {
          const brIdx = errIdx + 3;
          nextErr[brIdx] += eR * (1 / 16);
          nextErr[brIdx + 1] += eG * (1 / 16);
          nextErr[brIdx + 2] += eB * (1 / 16);
        }
      }
    }

    const tmp = currErr;
    currErr = nextErr;
    nextErr = tmp;
  }

  return indices;
}

const HASH_SIZE = 5003;

function encodeLzw(writer: ByteWriter, pixels: Uint8Array, minCodeSize: number): void {
  writer.writeByte(minCodeSize);

  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const htab = new Int32Array(HASH_SIZE);
  const codetab = new Int16Array(HASH_SIZE);
  htab.fill(-1);

  const subBlock = new Uint8Array(256);
  let subLen = 0;

  const flushSubBlock = (): void => {
    if (subLen > 0) {
      subBlock[0] = subLen;
      writer.writeBytes(subBlock, 0, subLen + 1);
      subLen = 0;
    }
  };

  const pushByte = (b: number): void => {
    subBlock[++subLen] = b & 0xff;
    if (subLen === 255) {
      flushSubBlock();
    }
  };

  let bitBuf = 0;
  let bitCount = 0;

  const emitCode = (code: number): void => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      pushByte(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  emitCode(clearCode);

  if (pixels.length > 0) {
    let ent = pixels[0];

    for (let i = 1; i < pixels.length; i++) {
      const k = pixels[i];
      const key = (ent << 8) | k;
      let h = ((k << 4) ^ ent) % HASH_SIZE;
      const disp = h === 0 ? 1 : HASH_SIZE - h;

      let found = false;
      while (htab[h] !== -1) {
        if (htab[h] === key) {
          ent = codetab[h];
          found = true;
          break;
        }
        h -= disp;
        if (h < 0) h += HASH_SIZE;
      }

      if (!found) {
        emitCode(ent);
        if (nextCode < 4096) {
          if (nextCode === 1 << codeSize && codeSize < 12) {
            codeSize++;
          }
          htab[h] = key;
          codetab[h] = nextCode++;
        } else {
          emitCode(clearCode);
          htab.fill(-1);
          nextCode = eoiCode + 1;
          codeSize = minCodeSize + 1;
        }
        ent = k;
      }
    }

    emitCode(ent);
    if (nextCode === 1 << codeSize && codeSize < 12) {
      codeSize++;
    }
  }

  emitCode(eoiCode);

  if (bitCount > 0) {
    pushByte(bitBuf & 0xff);
  }

  flushSubBlock();
  // Sub-block terminator
  writer.writeByte(0x00);
}

/**
 * Encode a sequence of opaque RGBA frames into a compact, ESP32-friendly GIF89a binary.
 */
export function encodeGif(frames: GifEncodeFrame[], options: GifEncodeOptions): Uint8Array {
  if (frames.length === 0) {
    throw new Error('Tidak ada frame untuk di-encode menjadi GIF.');
  }

  const { width, height, dither } = options;
  const maxColors = Math.max(2, Math.min(256, Math.round(options.maxColors)));
  const loopCount = options.loopCount ?? 0;

  // Reserve 1 palette entry for unchanged-pixel transparency on multi-frame GIFs
  // while keeping total slots within the same power-of-2 bit width.
  const requestedBits = Math.max(1, Math.min(8, Math.ceil(Math.log2(Math.max(2, maxColors)))));
  const requestedTableSize = 1 << requestedBits;
  const useDeltaTransparency = frames.length > 1 && maxColors >= 4;
  const targetOpaqueColors = useDeltaTransparency
    ? Math.min(maxColors, requestedTableSize - 1)
    : Math.min(maxColors, requestedTableSize);

  const palette = buildMedianCutPalette(frames, targetOpaqueColors);
  const opaqueCount = palette.length / 3;
  const transparentIndex = useDeltaTransparency ? opaqueCount : -1;
  const totalSlots = opaqueCount + (useDeltaTransparency ? 1 : 0);

  const colorTableBits = Math.max(1, Math.min(8, Math.ceil(Math.log2(Math.max(2, totalSlots)))));
  const colorTableSize = 1 << colorTableBits;
  const lzwMinCodeSize = Math.max(2, colorTableBits);

  const writer = new ByteWriter(Math.max(32768, width * height * frames.length));

  // 1. GIF89a Header
  writer.writeAscii('GIF89a');

  // 2. Logical Screen Descriptor
  writer.writeUint16LE(width);
  writer.writeUint16LE(height);
  // GCT present (0x80) | 8-bit color resolution (0x70) | GCT size field
  writer.writeByte(0x80 | 0x70 | (colorTableBits - 1));
  writer.writeByte(0); // Background color index
  writer.writeByte(0); // Pixel aspect ratio

  // 3. Global Color Table
  const gct = new Uint8Array(colorTableSize * 3);
  gct.set(palette);
  writer.writeBytes(gct);

  // 4. NETSCAPE2.0 Application Extension (for animated looping)
  if (frames.length > 1) {
    writer.writeByte(0x21);
    writer.writeByte(0xff);
    writer.writeByte(0x0b);
    writer.writeAscii('NETSCAPE2.0');
    writer.writeByte(0x03);
    writer.writeByte(0x01);
    writer.writeUint16LE(loopCount);
    writer.writeByte(0x00);
  }

  // 5. Map & Encode Frames
  const findNearest = createNearestColorFinder(palette);
  let prevIndices: Uint8Array | null = null;

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const indices = mapFrameToIndices(
      frame.rgba,
      width,
      height,
      palette,
      findNearest,
      dither
    );

    let left = 0;
    let top = 0;
    let boxW = width;
    let boxH = height;
    let patch: Uint8Array = indices;
    let frameHasTransparency = false;

    if (prevIndices !== null) {
      let minX = width;
      let minY = height;
      let maxX = -1;
      let maxY = -1;

      for (let y = 0; y < height; y++) {
        const rowOffset = y * width;
        for (let x = 0; x < width; x++) {
          const p = rowOffset + x;
          if (indices[p] !== prevIndices[p]) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX < minX || maxY < minY) {
        // Identical frame: emit 1x1 patch to preserve delay
        left = 0;
        top = 0;
        boxW = 1;
        boxH = 1;
        if (useDeltaTransparency) {
          patch = new Uint8Array([transparentIndex]);
          frameHasTransparency = true;
        } else {
          patch = new Uint8Array([indices[0]]);
        }
      } else {
        left = minX;
        top = minY;
        boxW = maxX - minX + 1;
        boxH = maxY - minY + 1;
        patch = new Uint8Array(boxW * boxH);

        for (let y = 0; y < boxH; y++) {
          const srcRow = (top + y) * width + left;
          const dstRow = y * boxW;
          for (let x = 0; x < boxW; x++) {
            const p = srcRow + x;
            if (useDeltaTransparency && indices[p] === prevIndices[p]) {
              patch[dstRow + x] = transparentIndex;
              frameHasTransparency = true;
            } else {
              patch[dstRow + x] = indices[p];
            }
          }
        }
      }
    }

    // Graphic Control Extension (disposal = 1: do not dispose)
    const delayCs = Math.min(65535, Math.max(2, Math.round(frame.delayMs / 10)));
    writer.writeByte(0x21);
    writer.writeByte(0xf9);
    writer.writeByte(0x04);
    writer.writeByte(0x04 | (frameHasTransparency ? 0x01 : 0x00));
    writer.writeUint16LE(delayCs);
    writer.writeByte(frameHasTransparency ? transparentIndex : 0);
    writer.writeByte(0x00);

    // Image Descriptor
    writer.writeByte(0x2c);
    writer.writeUint16LE(left);
    writer.writeUint16LE(top);
    writer.writeUint16LE(boxW);
    writer.writeUint16LE(boxH);
    writer.writeByte(0x00); // No local color table, not interlaced

    // LZW Compressed Image Data
    encodeLzw(writer, patch, lzwMinCodeSize);

    prevIndices = indices;
  }

  // 6. GIF Trailer
  writer.writeByte(0x3b);

  return writer.toUint8Array();
}
