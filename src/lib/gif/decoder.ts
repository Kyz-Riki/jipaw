/**
 * Pure TypeScript GIF87a / GIF89a Decoder.
 * Supports fast metadata scanning (no LZW decompression) and full streaming
 * frame-by-frame compositing with disposal methods (0, 1, 2, 3), transparency,
 * local & global color tables, and interlacing.
 */

export interface GifMetadata {
  width: number;
  height: number;
  frameCount: number;
  delaysMs: number[];
  totalDurationMs: number;
  loopCount: number;
}

export interface DecodedGifFrame {
  index: number;
  /** Full logical screen RGBA pixels (width * height * 4). Note: buffer is reused between callbacks unless cloned. */
  rgba: Uint8ClampedArray;
  delayMs: number;
}

interface RawFrameDescriptor {
  left: number;
  top: number;
  width: number;
  height: number;
  interlaced: boolean;
  colorTable: Uint8Array;
  minCodeSize: number;
  lzwData: Uint8Array;
  disposalMethod: number;
  delayMs: number;
  transparentFlag: boolean;
  transparentColorIndex: number;
}

interface ParsedGifStream {
  width: number;
  height: number;
  loopCount: number;
  frames: RawFrameDescriptor[];
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readSubBlocks(bytes: Uint8Array, startOffset: number): { data: Uint8Array; nextOffset: number } {
  // First pass: measure total length
  let pos = startOffset;
  let totalLength = 0;
  while (pos < bytes.length) {
    const blockSize = bytes[pos++];
    if (blockSize === 0) break;
    const available = Math.min(blockSize, bytes.length - pos);
    totalLength += available;
    pos += available;
  }

  // Second pass: copy sub-block payloads into a contiguous buffer
  const data = new Uint8Array(totalLength);
  let readPos = startOffset;
  let writePos = 0;
  while (readPos < bytes.length) {
    const blockSize = bytes[readPos++];
    if (blockSize === 0) break;
    const available = Math.min(blockSize, bytes.length - readPos);
    data.set(bytes.subarray(readPos, readPos + available), writePos);
    writePos += available;
    readPos += available;
  }

  return { data, nextOffset: pos };
}

function skipSubBlocks(bytes: Uint8Array, startOffset: number): number {
  let pos = startOffset;
  while (pos < bytes.length) {
    const blockSize = bytes[pos++];
    if (blockSize === 0) break;
    pos += Math.min(blockSize, bytes.length - pos);
  }
  return pos;
}

function parseGifStream(bytes: Uint8Array, collectLzwData: boolean): ParsedGifStream {
  if (bytes.length < 13) {
    throw new Error('File terlalu kecil untuk menjadi GIF yang valid.');
  }

  const header = String.fromCharCode(
    bytes[0],
    bytes[1],
    bytes[2],
    bytes[3],
    bytes[4],
    bytes[5]
  );

  if (header !== 'GIF87a' && header !== 'GIF89a') {
    throw new Error('Format file tidak valid. Pastikan file adalah GIF (GIF87a/GIF89a).');
  }

  const width = readUint16LE(bytes, 6);
  const height = readUint16LE(bytes, 8);
  if (width === 0 || height === 0) {
    throw new Error('Dimensi GIF tidak valid (0 px).');
  }

  const packed = bytes[10];
  const hasGct = (packed & 0x80) !== 0;
  const gctSize = 1 << ((packed & 0x07) + 1);

  let pos = 13;
  let globalColorTable: Uint8Array = new Uint8Array(0);
  if (hasGct) {
    const gctBytes = gctSize * 3;
    if (pos + gctBytes > bytes.length) {
      throw new Error('Global Color Table GIF terpotong atau rusak.');
    }
    globalColorTable = bytes.subarray(pos, pos + gctBytes);
    pos += gctBytes;
  }

  let loopCount = 0;
  let disposalMethod = 0;
  let delayMs = 100;
  let transparentFlag = false;
  let transparentColorIndex = 0;

  const frames: RawFrameDescriptor[] = [];

  while (pos < bytes.length) {
    const introducer = bytes[pos++];

    if (introducer === 0x3b) {
      // Trailer
      break;
    }

    if (introducer === 0x21) {
      // Extension block
      if (pos >= bytes.length) break;
      const label = bytes[pos++];

      if (label === 0xf9) {
        // Graphic Control Extension
        if (pos >= bytes.length) break;
        const blockSize = bytes[pos++];
        if (blockSize >= 4 && pos + blockSize <= bytes.length) {
          const gcePacked = bytes[pos];
          disposalMethod = (gcePacked >> 2) & 0x07;
          transparentFlag = (gcePacked & 0x01) !== 0;
          const rawDelay = readUint16LE(bytes, pos + 1);
          // Match standard browser timing: 0 or 1 cs (<= 10ms) defaults to 100ms
          delayMs = rawDelay < 2 ? 100 : rawDelay * 10;
          transparentColorIndex = bytes[pos + 3];
        }
        pos += blockSize;
        pos = skipSubBlocks(bytes, pos);
      } else if (label === 0xff) {
        // Application Extension (e.g. NETSCAPE2.0 for loop count)
        if (pos >= bytes.length) break;
        const blockSize = bytes[pos++];
        let appId = '';
        if (pos + blockSize <= bytes.length) {
          for (let i = 0; i < blockSize; i++) {
            appId += String.fromCharCode(bytes[pos + i]);
          }
        }
        pos += blockSize;

        if (appId === 'NETSCAPE2.0' || appId === 'ANIMEXTS1.0') {
          const { data, nextOffset } = readSubBlocks(bytes, pos);
          if (data.length >= 3 && data[0] === 0x01) {
            loopCount = readUint16LE(data, 1);
          }
          pos = nextOffset;
        } else {
          pos = skipSubBlocks(bytes, pos);
        }
      } else {
        // Comment, Plain Text, or unknown extension
        pos = skipSubBlocks(bytes, pos);
      }
      continue;
    }

    if (introducer === 0x2c) {
      // Image Descriptor
      if (pos + 9 > bytes.length) break;

      const left = readUint16LE(bytes, pos);
      const top = readUint16LE(bytes, pos + 2);
      const frameWidth = readUint16LE(bytes, pos + 4);
      const frameHeight = readUint16LE(bytes, pos + 6);
      const imgPacked = bytes[pos + 8];
      pos += 9;

      const hasLct = (imgPacked & 0x80) !== 0;
      const interlaced = (imgPacked & 0x40) !== 0;
      const lctSize = 1 << ((imgPacked & 0x07) + 1);

      let colorTable: Uint8Array = globalColorTable;
      if (hasLct) {
        const lctBytes = lctSize * 3;
        if (pos + lctBytes > bytes.length) break;
        colorTable = bytes.subarray(pos, pos + lctBytes);
        pos += lctBytes;
      }

      if (pos >= bytes.length) break;
      const minCodeSize = bytes[pos++];

      let lzwData: Uint8Array;
      if (collectLzwData) {
        const sub = readSubBlocks(bytes, pos);
        lzwData = sub.data;
        pos = sub.nextOffset;
      } else {
        lzwData = new Uint8Array(0);
        pos = skipSubBlocks(bytes, pos);
      }

      frames.push({
        left,
        top,
        width: frameWidth,
        height: frameHeight,
        interlaced,
        colorTable,
        minCodeSize,
        lzwData,
        disposalMethod,
        delayMs,
        transparentFlag,
        transparentColorIndex,
      });

      // Reset GCE state for the next image descriptor
      disposalMethod = 0;
      delayMs = 100;
      transparentFlag = false;
      transparentColorIndex = 0;
      continue;
    }

    // Skip stray zero padding bytes if any; abort on unknown corrupt marker
    if (introducer === 0x00) {
      continue;
    }
    break;
  }

  if (frames.length === 0) {
    throw new Error('GIF tidak memiliki frame gambar yang dapat dibaca.');
  }

  return { width, height, loopCount, frames };
}

function decompressLzw(minCodeSize: number, data: Uint8Array, pixelCount: number): Uint8Array {
  const output = new Uint8Array(pixelCount);
  if (pixelCount === 0 || data.length === 0) return output;
  if (minCodeSize < 2 || minCodeSize > 11) {
    throw new Error(`LZW minCodeSize tidak valid: ${minCodeSize}`);
  }

  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const pixelStack = new Uint8Array(4097);

  for (let i = 0; i < clearCode; i++) {
    suffix[i] = i;
  }

  let bitBuf = 0;
  let bitCount = 0;
  let bytePos = 0;

  const readCode = (): number => {
    while (bitCount < codeSize) {
      if (bytePos >= data.length) return eoiCode;
      bitBuf |= data[bytePos++] << bitCount;
      bitCount += 8;
    }
    const code = bitBuf & ((1 << codeSize) - 1);
    bitBuf >>>= codeSize;
    bitCount -= codeSize;
    return code;
  };

  let outPos = 0;
  let prevCode = -1;
  let firstChar = 0;

  while (outPos < pixelCount) {
    const code = readCode();
    if (code === eoiCode) break;

    if (code === clearCode) {
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
      prevCode = -1;
      continue;
    }

    if (prevCode === -1) {
      if (code >= clearCode) break;
      output[outPos++] = code;
      firstChar = code;
      prevCode = code;
      continue;
    }

    let inCode = code;
    let stackTop = 0;

    if (code >= nextCode) {
      if (code > nextCode) break;
      pixelStack[stackTop++] = firstChar;
      inCode = prevCode;
    }

    let curr = inCode;
    while (curr >= clearCode) {
      if (stackTop >= 4096) break;
      pixelStack[stackTop++] = suffix[curr];
      curr = prefix[curr];
    }

    firstChar = curr & 0xff;
    pixelStack[stackTop++] = firstChar;

    if (nextCode < 4096) {
      prefix[nextCode] = prevCode;
      suffix[nextCode] = firstChar;
      nextCode++;
      if (nextCode >= (1 << codeSize) && codeSize < 12) {
        codeSize++;
      }
    }

    prevCode = code;

    while (stackTop > 0 && outPos < pixelCount) {
      output[outPos++] = pixelStack[--stackTop];
    }
  }

  return output;
}

function deinterlace(pixels: Uint8Array, width: number, height: number): Uint8Array {
  const result = new Uint8Array(pixels.length);
  const starts = [0, 4, 2, 1];
  const steps = [8, 8, 4, 2];
  let srcRow = 0;

  for (let pass = 0; pass < 4; pass++) {
    for (let dstRow = starts[pass]; dstRow < height; dstRow += steps[pass]) {
      const srcOffset = srcRow * width;
      const dstOffset = dstRow * width;
      result.set(pixels.subarray(srcOffset, srcOffset + width), dstOffset);
      srcRow++;
    }
  }

  return result;
}

/**
 * Quickly inspect GIF metadata (dimensions, frame count, delays, duration)
 * without running LZW decompression.
 */
export function inspectGifMetadata(buffer: ArrayBuffer): GifMetadata {
  const bytes = new Uint8Array(buffer);
  const parsed = parseGifStream(bytes, false);
  const delaysMs = parsed.frames.map((f) => f.delayMs);
  const totalDurationMs = delaysMs.reduce((acc, d) => acc + d, 0);

  return {
    width: parsed.width,
    height: parsed.height,
    frameCount: parsed.frames.length,
    delaysMs,
    totalDurationMs,
    loopCount: parsed.loopCount,
  };
}

/**
 * Decode and composite GIF frames sequentially up to `maxFrameIndex` (inclusive).
 * Calls `onFrame` for each composited frame with its full RGBA logical screen buffer.
 */
export function decodeGifFrames(
  buffer: ArrayBuffer,
  onFrame: (frame: DecodedGifFrame) => void,
  maxFrameIndex?: number
): GifMetadata {
  const bytes = new Uint8Array(buffer);
  const parsed = parseGifStream(bytes, true);
  const { width, height, frames, loopCount } = parsed;

  const canvas = new Uint8ClampedArray(width * height * 4);
  const stopIndex =
    maxFrameIndex !== undefined
      ? Math.min(maxFrameIndex, frames.length - 1)
      : frames.length - 1;

  for (let i = 0; i <= stopIndex; i++) {
    const frame = frames[i];
    let prevCanvas: Uint8ClampedArray | null = null;

    if (frame.disposalMethod === 3) {
      prevCanvas = new Uint8ClampedArray(canvas);
    }

    const pixelCount = frame.width * frame.height;
    if (pixelCount > 0 && frame.colorTable.length >= 3) {
      let indices = decompressLzw(frame.minCodeSize, frame.lzwData, pixelCount);
      if (frame.interlaced) {
        indices = deinterlace(indices, frame.width, frame.height);
      }

      const ct = frame.colorTable;
      const ctEntries = Math.floor(ct.length / 3);

      for (let fy = 0; fy < frame.height; fy++) {
        const dy = frame.top + fy;
        if (dy < 0 || dy >= height) continue;
        const rowSrc = fy * frame.width;
        const rowDst = dy * width;

        for (let fx = 0; fx < frame.width; fx++) {
          const dx = frame.left + fx;
          if (dx < 0 || dx >= width) continue;

          const colorIdx = indices[rowSrc + fx];
          if (frame.transparentFlag && colorIdx === frame.transparentColorIndex) {
            continue;
          }
          if (colorIdx >= ctEntries) continue;

          const dstOffset = (rowDst + dx) * 4;
          const ctOffset = colorIdx * 3;
          canvas[dstOffset] = ct[ctOffset];
          canvas[dstOffset + 1] = ct[ctOffset + 1];
          canvas[dstOffset + 2] = ct[ctOffset + 2];
          canvas[dstOffset + 3] = 255;
        }
      }
    }

    onFrame({
      index: i,
      rgba: canvas,
      delayMs: frame.delayMs,
    });

    // Apply disposal method to prepare canvas for the next frame
    if (frame.disposalMethod === 2) {
      // Restore to background (transparent)
      for (let fy = 0; fy < frame.height; fy++) {
        const dy = frame.top + fy;
        if (dy < 0 || dy >= height) continue;
        const rowDst = dy * width;
        for (let fx = 0; fx < frame.width; fx++) {
          const dx = frame.left + fx;
          if (dx < 0 || dx >= width) continue;
          const dstOffset = (rowDst + dx) * 4;
          canvas[dstOffset] = 0;
          canvas[dstOffset + 1] = 0;
          canvas[dstOffset + 2] = 0;
          canvas[dstOffset + 3] = 0;
        }
      }
    } else if (frame.disposalMethod === 3 && prevCanvas) {
      // Restore to previous state
      canvas.set(prevCanvas);
    }
  }

  const delaysMs = frames.map((f) => f.delayMs);
  const totalDurationMs = delaysMs.reduce((acc, d) => acc + d, 0);

  return {
    width,
    height,
    frameCount: frames.length,
    delaysMs,
    totalDurationMs,
    loopCount,
  };
}
