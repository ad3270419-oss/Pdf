/**
 * Client-side HTML5 Canvas image utilities for PocketForge Image Suite
 * Supports JPG, PNG, WEBP, and BMP (custom 24-bit/32-bit uncompressed DIB BMP encoder)
 */
import {
  blobToBase64Raw,
  compressBase64ToJpegNative,
  isNativeAndroidImageAvailable,
} from './nativeImage';

export type ImageOutputFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/bmp';

export interface LoadedImageInfo {
  file: File;
  img: HTMLImageElement;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

function readImageViaObjectUrl(file: File): Promise<LoadedImageInfo> {
  const objectUrl = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        file,
        img,
        dataUrl: objectUrl,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        sizeBytes: file.size,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not decode "${file.name}".`));
    };
    img.src = objectUrl;
  });
}

function readImageViaDataUrl(file: File): Promise<LoadedImageInfo> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        resolve({
          file,
          img,
          dataUrl,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          sizeBytes: file.size,
        });
      };
      img.onerror = () => reject(new Error(`Could not decode "${file.name}".`));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export async function loadImageFile(file: File): Promise<LoadedImageInfo> {
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes). Try picking another photo.`);
  }
  try {
    return await readImageViaObjectUrl(file);
  } catch {
    try {
      return await readImageViaDataUrl(file);
    } catch {
      throw new Error(
        `Could not open "${file.name}". It may be damaged, unsupported (like HEIC), or moved from storage.`
      );
    }
  }
}

/**
 * Encodes ImageData into a standard 24-bit uncompressed Windows BMP Blob
 * so BMP export works reliably across all browsers even when canvas.toBlob('image/bmp') falls back to PNG.
 */
export function encodeCanvasToBmpBlob(canvas: HTMLCanvasElement): Blob {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const imageData = ctx.getImageData(0, 0, width, height);
  const pixels = imageData.data;

  const rowStride = Math.floor((24 * width + 31) / 32) * 4;
  const pixelArraySize = rowStride * height;
  const fileSize = 54 + pixelArraySize;

  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);

  // BMP File Header (14 bytes)
  view.setUint8(0, 0x42); // 'B'
  view.setUint8(1, 0x4d); // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint32(10, 54, true); // pixel data offset

  // DIB Header (BITMAPINFOHEADER - 40 bytes)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, -height, true); // top-down DIB
  view.setUint16(26, 1, true); // planes
  view.setUint16(28, 24, true); // 24-bit RGB
  view.setUint32(30, 0, true); // BI_RGB
  view.setUint32(34, pixelArraySize, true);
  view.setInt32(38, 2835, true); // 72 DPI
  view.setInt32(42, 2835, true);
  view.setUint32(46, 0, true);
  view.setUint32(50, 0, true);

  const out = new Uint8Array(buffer);
  let offset = 54;

  for (let y = 0; y < height; y++) {
    let rowOffset = offset;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = pixels[idx + 3] / 255;
      // Composite over white background
      const r = Math.round(pixels[idx] * a + 255 * (1 - a));
      const g = Math.round(pixels[idx + 1] * a + 255 * (1 - a));
      const b = Math.round(pixels[idx + 2] * a + 255 * (1 - a));

      out[rowOffset] = b;
      out[rowOffset + 1] = g;
      out[rowOffset + 2] = r;
      rowOffset += 3;
    }
    offset += rowStride;
  }

  return new Blob([buffer], { type: 'image/bmp' });
}

export function canvasToBlobWithFormat(
  canvas: HTMLCanvasElement,
  format: ImageOutputFormat,
  quality: number // 0.01 to 1.0
): Promise<Blob> {
  if (format === 'image/bmp') {
    return Promise.resolve(encodeCanvasToBmpBlob(canvas));
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Canvas export failed'));
          return;
        }
        resolve(blob);
      },
      format,
      quality
    );
  });
}

/**
 * Compress an image to fit strictly under `targetKb` using binary search on quality,
 * followed by progressive dimension downscaling if quality alone cannot reach the target.
 */
export class CompressionCancelledError extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'CompressionCancelledError';
  }
}

export function formatEta(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '';
  const rounded = Math.max(1, Math.ceil(seconds));
  if (rounded < 60) return `~${rounded}s left`;
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return secs > 0 ? `~${mins}m ${secs}s left` : `~${mins}m left`;
}

export async function compressImageToTargetKb(
  img: HTMLImageElement,
  targetKb: number,
  outputFormat: 'image/jpeg' | 'image/webp' = 'image/jpeg',
  options?: {
    signal?: AbortSignal;
    onProgress?: (info: { step: number; maxSteps: number; etaSeconds: number | null }) => void;
  }
): Promise<{
  blob: Blob;
  qualityUsed: number;
  width: number;
  height: number;
  iterations: number;
  reachedTarget: boolean;
}> {
  const checkAbort = () => {
    if (options?.signal?.aborted) {
      throw new CompressionCancelledError();
    }
  };

  checkAbort();
  const targetBytes = Math.max(4 * 1024, targetKb * 1024);
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  // Cap initial working side so huge phone photos don't exhaust mobile WebView memory or stall resizing
  const initialLongest = Math.max(rawW, rawH);
  const initialCap = initialLongest > 2048 ? 2048 / initialLongest : 1.0;

  let scale = initialCap;
  let bestBlob: Blob | null = null;
  let bestQuality = 8;
  let finalWidth = rawW;
  let finalHeight = rawH;
  let iterations = 0;
  const maxPasses = 9;
  const startedAt = Date.now();

  for (let pass = 0; pass < maxPasses; pass++) {
    checkAbort();
    const w = Math.max(64, Math.round(rawW * scale));
    const h = Math.max(64, Math.round(rawH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to process this image on device.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    if (pass > 0) {
      const avgPassMs = (Date.now() - startedAt) / pass;
      const etaSec = Math.max(1, Math.ceil((avgPassMs * (maxPasses - pass)) / 1000));
      options?.onProgress?.({ step: pass + 1, maxSteps: maxPasses, etaSeconds: etaSec });
    } else {
      options?.onProgress?.({ step: 1, maxSteps: maxPasses, etaSeconds: null });
    }

    // Quick check at minimum quality first: if even q=0.08 is too big, skip the binary search
    iterations++;
    const minBlob = await canvasToBlobWithFormat(canvas, outputFormat, 0.08);
    checkAbort();
    if (!bestBlob || minBlob.size < bestBlob.size) {
      bestBlob = minBlob;
      bestQuality = 8;
      finalWidth = w;
      finalHeight = h;
    }

    if (minBlob.size <= targetBytes) {
      // Binary search for the highest quality that still fits under targetBytes
      let low = 0.08;
      let high = 0.95;
      let candidateBlob: Blob = minBlob;
      let candidateQ = 0.08;
      const searchStart = Date.now();

      for (let step = 0; step < 6; step++) {
        checkAbort();
        if (step > 0) {
          const avgSearchMs = (Date.now() - searchStart) / step;
          const etaSec = Math.max(1, Math.ceil((avgSearchMs * (6 - step)) / 1000));
          options?.onProgress?.({ step: step + 1, maxSteps: 6, etaSeconds: etaSec });
        }
        iterations++;
        const mid = Number(((low + high) / 2).toFixed(3));
        const blob = await canvasToBlobWithFormat(canvas, outputFormat, mid);
        checkAbort();
        if (blob.size <= targetBytes) {
          candidateBlob = blob;
          candidateQ = mid;
          low = mid;
        } else {
          high = mid;
        }
      }

      canvas.width = 0;
      canvas.height = 0;
      return {
        blob: candidateBlob,
        qualityUsed: Math.round(candidateQ * 100),
        width: w,
        height: h,
        iterations,
        reachedTarget: true,
      };
    }

    canvas.width = 0;
    canvas.height = 0;

    if (w <= 80 && h <= 80) {
      break;
    }
    scale *= 0.72;
  }

  checkAbort();
  return {
    blob: bestBlob!,
    qualityUsed: bestQuality,
    width: finalWidth,
    height: finalHeight,
    iterations,
    reachedTarget: Boolean(bestBlob && bestBlob.size <= targetBytes),
  };
}

/**
 * Fast target-KB JPEG compression: uses NativeImagePlugin on Android (10-30x faster than WebView canvas.toBlob)
 * and falls back cleanly to compressImageToTargetKb on web or unsupported images.
 */
export async function compressImageFileToTargetKb(
  file: File,
  img: HTMLImageElement,
  targetKb: number,
  options?: {
    signal?: AbortSignal;
    onProgress?: (info: { step: number; maxSteps: number; etaSeconds: number | null }) => void;
  }
): Promise<{
  blob: Blob;
  qualityUsed: number;
  width: number;
  height: number;
  iterations: number;
  reachedTarget: boolean;
}> {
  const checkAbort = () => {
    if (options?.signal?.aborted) {
      throw new CompressionCancelledError();
    }
  };

  if (isNativeAndroidImageAvailable()) {
    try {
      checkAbort();
      const targetBytes = Math.max(4 * 1024, targetKb * 1024);
      // Read base64 once and reuse the compact working image across binary search steps
      const workingBase64 = await blobToBase64Raw(file);
      checkAbort();

      const maxSides = [2048, 1600, 1280, 1024, 780, 580, 420, 280, 180];
      let bestBlob: Blob | null = null;
      let bestQuality = 12;
      let finalW = img.naturalWidth || img.width;
      let finalH = img.naturalHeight || img.height;
      let iterations = 0;
      const startedAt = Date.now();

      // Create one crisp 2048px native base copy so retries never re-decode the giant 50MP camera file
      const seed = await compressBase64ToJpegNative(workingBase64, 2048, 95);
      checkAbort();
      const seedB64 = seed.base64;

      if (seed.byteLength <= targetBytes) {
        return {
          blob: seed.blob,
          qualityUsed: 95,
          width: seed.width,
          height: seed.height,
          iterations: 1,
          reachedTarget: true,
        };
      }

      for (let pass = 0; pass < maxSides.length; pass++) {
        checkAbort();
        const maxSide = maxSides[pass];
        if (pass > 0) {
          const avgMs = (Date.now() - startedAt) / pass;
          options?.onProgress?.({
            step: pass + 1,
            maxSteps: maxSides.length,
            etaSeconds: Math.max(1, Math.ceil((avgMs * (maxSides.length - pass)) / 1000)),
          });
        } else {
          options?.onProgress?.({ step: 1, maxSteps: maxSides.length, etaSeconds: null });
        }

        iterations++;
        const minRes = await compressBase64ToJpegNative(seedB64, maxSide, 12);
        checkAbort();
        if (!bestBlob || minRes.byteLength < bestBlob.size) {
          bestBlob = minRes.blob;
          bestQuality = 12;
          finalW = minRes.width;
          finalH = minRes.height;
        }

        if (minRes.byteLength <= targetBytes) {
          let low = 12;
          let high = 95;
          let candidate = minRes;
          let candidateQ = 12;
          const searchStart = Date.now();

          for (let step = 0; step < 5; step++) {
            checkAbort();
            if (step > 0) {
              const avgSearchMs = (Date.now() - searchStart) / step;
              options?.onProgress?.({
                step: step + 1,
                maxSteps: 5,
                etaSeconds: Math.max(1, Math.ceil((avgSearchMs * (5 - step)) / 1000)),
              });
            }
            iterations++;
            const mid = Math.round((low + high) / 2);
            const probe = await compressBase64ToJpegNative(seedB64, maxSide, mid);
            checkAbort();
            if (probe.byteLength <= targetBytes) {
              candidate = probe;
              candidateQ = mid;
              low = mid + 1;
            } else {
              high = mid - 1;
            }
            if (low > high) break;
          }

          return {
            blob: candidate.blob,
            qualityUsed: candidateQ,
            width: candidate.width,
            height: candidate.height,
            iterations,
            reachedTarget: true,
          };
        }

        if (minRes.width <= 180 && minRes.height <= 180) {
          break;
        }
      }

      checkAbort();
      return {
        blob: bestBlob || seed.blob,
        qualityUsed: bestQuality,
        width: finalW,
        height: finalH,
        iterations,
        reachedTarget: Boolean(bestBlob && bestBlob.size <= targetBytes),
      };
    } catch (err) {
      if (err instanceof CompressionCancelledError) {
        throw err;
      }
      // Fall through cleanly to WebView compressor if native plugin fails
    }
  }

  return await compressImageToTargetKb(img, targetKb, 'image/jpeg', options);
}

export interface DocScanOptions {
  mode: 'bw-threshold' | 'grayscale-crisp' | 'magic-color';
  contrast: number; // 0 to 100
  threshold: number; // 80 to 220
  brightness: number; // -50 to 50
}

/**
 * Applies high-contrast document scanner filter via Canvas ImageData pixel manipulation.
 */
export function applyDocScannerEffect(
  img: HTMLImageElement,
  options: DocScanOptions
): HTMLCanvasElement {
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  // Cap working size at 2048px so huge phone photos don't freeze the UI or exhaust RAM on pixel loops
  const maxSide = 2048;
  const longest = Math.max(rawW, rawH);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const w = Math.max(1, Math.round(rawW * scale));
  const h = Math.max(1, Math.round(rawH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const contrastFactor = (259 * (options.contrast * 2.55 + 255)) / (255 * (259 - options.contrast * 2.55));
  const brightOffset = options.brightness * 1.8;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];

    if (options.mode === 'magic-color') {
      let nr = contrastFactor * (r + brightOffset - 128) + 128;
      let ng = contrastFactor * (g + brightOffset - 128) + 128;
      let nb = contrastFactor * (b + brightOffset - 128) + 128;
      // Whiten light paper background
      const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
      if (lum > options.threshold) {
        nr = Math.min(255, nr * 1.15 + 24);
        ng = Math.min(255, ng * 1.15 + 24);
        nb = Math.min(255, nb * 1.15 + 24);
      }
      d[i] = Math.max(0, Math.min(255, nr));
      d[i + 1] = Math.max(0, Math.min(255, ng));
      d[i + 2] = Math.max(0, Math.min(255, nb));
    } else {
      // Luminance grayscale
      let gray = 0.299 * r + 0.587 * g + 0.114 * b + brightOffset;
      gray = contrastFactor * (gray - 128) + 128;
      gray = Math.max(0, Math.min(255, gray));

      if (options.mode === 'bw-threshold') {
        const bw = gray >= options.threshold ? 255 : 0;
        d[i] = bw;
        d[i + 1] = bw;
        d[i + 2] = bw;
      } else {
        // Grayscale crisp: push paper whites above threshold to pure white
        const out = gray >= options.threshold ? 255 : Math.round((gray / options.threshold) * 215);
        d[i] = out;
        d[i + 1] = out;
        d[i + 2] = out;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
