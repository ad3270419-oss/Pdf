/**
 * Client-side HTML5 Canvas image utilities for PocketForge Image Suite
 * Supports JPG, PNG, WEBP, and BMP (custom 24-bit/32-bit uncompressed DIB BMP encoder)
 */

export type ImageOutputFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/bmp';

export interface LoadedImageInfo {
  file: File;
  img: HTMLImageElement;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export function loadImageFile(file: File): Promise<LoadedImageInfo> {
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
      img.onerror = () => reject(new Error('Failed to decode image file.'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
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
export async function compressImageToTargetKb(
  img: HTMLImageElement,
  targetKb: number,
  outputFormat: 'image/jpeg' | 'image/webp' = 'image/jpeg'
): Promise<{ blob: Blob; qualityUsed: number; width: number; height: number; iterations: number }> {
  const targetBytes = Math.max(4 * 1024, targetKb * 1024);
  let scale = 1.0;
  let bestBlob: Blob | null = null;
  let bestQuality = 0.85;
  let finalWidth = img.naturalWidth || img.width;
  let finalHeight = img.naturalHeight || img.height;
  let iterations = 0;

  while (scale >= 0.2) {
    const w = Math.max(64, Math.round((img.naturalWidth || img.width) * scale));
    const h = Math.max(64, Math.round((img.naturalHeight || img.height) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    // Binary search quality between 0.08 and 0.96
    let low = 0.08;
    let high = 0.96;
    let candidateBlob: Blob | null = null;
    let candidateQ = low;

    for (let step = 0; step < 7; step++) {
      iterations++;
      const mid = Number(((low + high) / 2).toFixed(3));
      const blob = await canvasToBlobWithFormat(canvas, outputFormat, mid);
      if (blob.size <= targetBytes) {
        candidateBlob = blob;
        candidateQ = mid;
        low = mid; // try higher quality that still fits
      } else {
        high = mid; // reduce quality
      }
    }

    if (candidateBlob) {
      return {
        blob: candidateBlob,
        qualityUsed: Math.round(candidateQ * 100),
        width: w,
        height: h,
        iterations,
      };
    }

    // Store lowest-quality attempt in case we hit minimum scale
    bestBlob = await canvasToBlobWithFormat(canvas, outputFormat, 0.08);
    bestQuality = 8;
    finalWidth = w;
    finalHeight = h;

    scale *= 0.78;
  }

  return {
    blob: bestBlob!,
    qualityUsed: bestQuality,
    width: finalWidth,
    height: finalHeight,
    iterations,
  };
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
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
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
