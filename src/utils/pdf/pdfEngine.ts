import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { PDFDocument } from 'pdf-lib';
import {
  AlreadyEncryptedError,
  PasswordEncodingError,
  encryptPDF,
} from '@pdfsmaller/pdf-encrypt';
import {
  encodeCanvasRgbaToJpegNative,
  isNativeAndroidImageAvailable,
} from '../image/nativeImage';

let workerConfigured = false;

function ensurePdfWorker(): void {
  if (!workerConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    workerConfigured = true;
  }
}

export class PdfToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfToolError';
  }
}

export class PdfCancelledError extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'PdfCancelledError';
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new PdfCancelledError();
  }
}

function isPasswordError(err: unknown): { isPwd: boolean; code?: number } {
  if (!err || typeof err !== 'object') return { isPwd: false };
  const maybe = err as { name?: string; code?: number; message?: string };
  if (maybe.name === 'PasswordException') {
    return { isPwd: true, code: maybe.code };
  }
  if (/password/i.test(maybe.message || '') && /encrypt|need|incorrect/i.test(maybe.message || '')) {
    return { isPwd: true };
  }
  return { isPwd: false };
}

async function openPdfDocument(
  bytes: Uint8Array,
  password?: string
): Promise<{ pdfDoc: pdfjsLib.PDFDocumentProxy; destroy: () => Promise<void> }> {
  ensurePdfWorker();
  // Always pass a copy because PDF.js may transfer the underlying buffer to its worker
  const task = pdfjsLib.getDocument({
    data: bytes.slice(0),
    password: password || undefined,
    useSystemFonts: true,
  });
  try {
    const pdfDoc = await task.promise;
    return {
      pdfDoc,
      destroy: () => task.destroy(),
    };
  } catch (err) {
    void task.destroy().catch(() => {});
    const pwdInfo = isPasswordError(err);
    if (pwdInfo.isPwd) {
      if (pwdInfo.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD) {
        throw new PdfToolError('Wrong password. Please check it and try again.');
      }
      throw new PdfToolError('This PDF is locked with a password. Please enter the password first.');
    }
    throw new PdfToolError(
      'Could not read this PDF. The file may be corrupted or in an unsupported format.'
    );
  }
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg',
  quality = 0.9
): Promise<Blob> {
  if (mimeType === 'image/jpeg' && isNativeAndroidImageAvailable()) {
    try {
      return await encodeCanvasRgbaToJpegNative(canvas, quality);
    } catch {
      // Fall through cleanly to WebView canvas.toBlob
    }
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not turn this page into an image.'));
      },
      mimeType,
      mimeType === 'image/jpeg' ? quality : undefined
    );
  });
}

async function renderPageToCanvas(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  scale: number,
  options?: { grayscale?: boolean; whiteBackground?: boolean }
): Promise<{ canvas: HTMLCanvasElement; pointWidth: number; pointHeight: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const ctx = canvas.getContext('2d', { willReadFrequently: Boolean(options?.grayscale) });
  if (!ctx) {
    throw new PdfToolError('Unable to prepare the page preview on this device.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';

  if (options?.whiteBackground !== false) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  if (options?.grayscale) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  page.cleanup();
  return {
    canvas,
    pointWidth: baseViewport.width,
    pointHeight: baseViewport.height,
  };
}

export type PdfProgressInfo = {
  current: number;
  total: number;
  etaSeconds: number | null;
  pass?: number;
};

async function rebuildPdfFromRenderedPages(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  options: {
    scale: number;
    jpegQuality: number;
    grayscale?: boolean;
    skipBadPages?: boolean;
    pass?: number;
    signal?: AbortSignal;
    onProgress?: (current: number, total: number, etaSeconds?: number | null, pass?: number) => void;
  }
): Promise<{ bytes: Uint8Array; recoveredPages: number; totalPages: number }> {
  throwIfAborted(options.signal);
  const outDoc = await PDFDocument.create();
  const totalPages = pdfDoc.numPages;
  let recoveredPages = 0;
  const startedAt = Date.now();

  for (let p = 1; p <= totalPages; p++) {
    throwIfAborted(options.signal);
    const doneBefore = p - 1;
    let etaSeconds: number | null = null;
    if (doneBefore > 0) {
      const avgMs = (Date.now() - startedAt) / doneBefore;
      etaSeconds = Math.max(1, Math.ceil((avgMs * (totalPages - doneBefore)) / 1000));
    }
    options.onProgress?.(p, totalPages, etaSeconds, options.pass);

    try {
      const { canvas, pointWidth, pointHeight } = await renderPageToCanvas(
        pdfDoc,
        p,
        options.scale,
        { grayscale: options.grayscale, whiteBackground: true }
      );
      throwIfAborted(options.signal);
      const blob = await canvasToBlob(canvas, 'image/jpeg', options.jpegQuality);
      throwIfAborted(options.signal);
      const jpgBytes = await blob.arrayBuffer();
      const embedded = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([pointWidth, pointHeight]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: pointWidth,
        height: pointHeight,
      });
      // Release canvas memory immediately for large PDFs on mobile devices
      canvas.width = 0;
      canvas.height = 0;
      recoveredPages++;
    } catch (err) {
      if (err instanceof PdfCancelledError) {
        throw err;
      }
      if (!options.skipBadPages) {
        throw err;
      }
    }
  }

  throwIfAborted(options.signal);

  if (recoveredPages === 0) {
    throw new PdfToolError('No readable pages could be recovered from this PDF.');
  }

  return {
    bytes: await outDoc.save({ useObjectStreams: false }),
    recoveredPages,
    totalPages,
  };
}

/**
 * Extracts real selectable text from every page of a PDF, preserving lines and page breaks.
 */
export async function extractTextFromPdf(
  file: File,
  password?: string
): Promise<{ text: string; pageCount: number; hasText: boolean }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { pdfDoc, destroy } = await openPdfDocument(bytes, password);
  try {
    const pageSections: string[] = [];
    let foundAnyText = false;

    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of content.items) {
        if (!('str' in item)) continue;
        const textItem = item as {
          str: string;
          hasEOL?: boolean;
          transform: number[];
        };
        const y = textItem.transform?.[5];

        if (lastY !== null && typeof y === 'number' && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) lines.push(currentLine.trimEnd());
          currentLine = '';
        }

        if (textItem.str) {
          currentLine += textItem.str;
          if (textItem.str.trim()) foundAnyText = true;
        }

        if (textItem.hasEOL) {
          if (currentLine.trim()) lines.push(currentLine.trimEnd());
          currentLine = '';
          lastY = null;
        } else if (typeof y === 'number') {
          lastY = y;
        }
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trimEnd());
      }

      if (lines.length > 0) {
        pageSections.push(`--- Page ${p} ---\n${lines.join('\n')}`);
      } else {
        pageSections.push(`--- Page ${p} ---\n(No selectable text on this page)`);
      }
      page.cleanup();
    }

    return {
      text: pageSections.join('\n\n'),
      pageCount: pdfDoc.numPages,
      hasText: foundAnyText,
    };
  } finally {
    await destroy();
  }
}

export interface RenderedPdfPage {
  pageNumber: number;
  blob: Blob;
  filename: string;
}

/**
 * Renders real PDF pages to PNG or JPEG images.
 */
export async function renderPdfPagesToImages(
  file: File,
  options: {
    format?: 'png' | 'jpeg';
    scale?: number;
    quality?: number;
    startPage?: number;
    endPage?: number;
    password?: string;
    onProgress?: (current: number, total: number) => void;
  } = {}
): Promise<{ pages: RenderedPdfPage[]; totalPages: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { pdfDoc, destroy } = await openPdfDocument(bytes, options.password);
  try {
    const totalPages = pdfDoc.numPages;
    const format = options.format ?? 'png';
    const ext = format === 'jpeg' ? 'jpg' : 'png';
    const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const scale = options.scale ?? 1.75;
    const baseName = file.name.replace(/\.[^.]+$/, '');

    const start = Math.max(1, Math.min(totalPages, options.startPage ?? 1));
    const end = Math.max(start, Math.min(totalPages, options.endPage ?? totalPages));
    const count = end - start + 1;
    const pages: RenderedPdfPage[] = [];

    for (let p = start; p <= end; p++) {
      options.onProgress?.(p - start + 1, count);
      const { canvas } = await renderPageToCanvas(pdfDoc, p, scale, {
        whiteBackground: true,
      });
      const blob = await canvasToBlob(canvas, mimeType, options.quality ?? 0.92);
      canvas.width = 0;
      canvas.height = 0;
      pages.push({
        pageNumber: p,
        blob,
        filename: `${baseName}_Page${String(p).padStart(String(totalPages).length, '0')}.${ext}`,
      });
    }

    return { pages, totalPages };
  } finally {
    await destroy();
  }
}

export interface ExtractedPdfImage {
  pageNumber: number;
  width: number;
  height: number;
  blob: Blob;
  filename: string;
}

type PdfJsImageObj = {
  width: number;
  height: number;
  kind?: number;
  data?: Uint8ClampedArray | Uint8Array;
  bitmap?: ImageBitmap;
};

function getPageObjectWithTimeout(
  objs: { get: (id: string, cb?: (data: unknown) => void) => unknown; has: (id: string) => boolean },
  id: string,
  timeoutMs = 2000
): Promise<PdfJsImageObj | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: PdfJsImageObj | null) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      if (objs.has(id)) {
        const val = objs.get(id);
        clearTimeout(timer);
        finish((val as PdfJsImageObj) || null);
        return;
      }
      objs.get(id, (data) => {
        clearTimeout(timer);
        finish((data as PdfJsImageObj) || null);
      });
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

async function pdfImageObjToBlob(img: PdfJsImageObj): Promise<Blob | null> {
  if (!img || !img.width || !img.height) return null;

  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (img.bitmap) {
    ctx.drawImage(img.bitmap, 0, 0, img.width, img.height);
    const blob = await canvasToBlob(canvas, 'image/png');
    canvas.width = 0;
    canvas.height = 0;
    return blob;
  }

  if (!img.data) return null;

  const rgba = new Uint8ClampedArray(img.width * img.height * 4);
  const pixelCount = img.width * img.height;

  if (img.kind === pdfjsLib.ImageKind.RGBA_32BPP || img.data.length === pixelCount * 4) {
    rgba.set(img.data.subarray(0, pixelCount * 4));
  } else if (img.kind === pdfjsLib.ImageKind.RGB_24BPP || img.data.length === pixelCount * 3) {
    for (let i = 0, j = 0; i < pixelCount; i++, j += 3) {
      const o = i * 4;
      rgba[o] = img.data[j];
      rgba[o + 1] = img.data[j + 1];
      rgba[o + 2] = img.data[j + 2];
      rgba[o + 3] = 255;
    }
  } else if (img.kind === pdfjsLib.ImageKind.GRAYSCALE_1BPP) {
    const rowBytes = Math.ceil(img.width / 8);
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const byte = img.data[y * rowBytes + (x >> 3)];
        const bit = (byte >> (7 - (x & 7))) & 1;
        const val = bit ? 255 : 0;
        const o = (y * img.width + x) * 4;
        rgba[o] = val;
        rgba[o + 1] = val;
        rgba[o + 2] = val;
        rgba[o + 3] = 255;
      }
    }
  } else if (img.data.length === pixelCount) {
    // 8-bit grayscale fallback
    for (let i = 0; i < pixelCount; i++) {
      const val = img.data[i];
      const o = i * 4;
      rgba[o] = val;
      rgba[o + 1] = val;
      rgba[o + 2] = val;
      rgba[o + 3] = 255;
    }
  } else {
    return null;
  }

  ctx.putImageData(new ImageData(rgba, img.width, img.height), 0, 0);
  const blob = await canvasToBlob(canvas, 'image/png');
  canvas.width = 0;
  canvas.height = 0;
  return blob;
}

/**
 * Extracts real embedded photos/images from inside a PDF document.
 */
export async function extractEmbeddedImagesFromPdf(
  file: File,
  password?: string,
  onProgress?: (current: number, total: number) => void
): Promise<{ images: ExtractedPdfImage[]; pageCount: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { pdfDoc, destroy } = await openPdfDocument(bytes, password);
  try {
    const baseName = file.name.replace(/\.[^.]+$/, '');
    const images: ExtractedPdfImage[] = [];
    const seen = new Set<string>();
    const imageOps = new Set([
      pdfjsLib.OPS.paintImageXObject,
      pdfjsLib.OPS.paintInlineImageXObject,
      pdfjsLib.OPS.paintImageXObjectRepeat,
    ]);

    for (let p = 1; p <= pdfDoc.numPages; p++) {
      onProgress?.(p, pdfDoc.numPages);
      const page = await pdfDoc.getPage(p);
      const opList = await page.getOperatorList();
      let imageIndexOnPage = 0;

      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i];
        if (!imageOps.has(fn)) continue;

        const arg = opList.argsArray[i]?.[0];
        let imgObj: PdfJsImageObj | null = null;

        if (fn === pdfjsLib.OPS.paintInlineImageXObject && arg && typeof arg === 'object') {
          imgObj = arg as PdfJsImageObj;
        } else if (typeof arg === 'string') {
          const dedupeKey = `${p}:${arg}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);

          const isCommon = arg.startsWith('g_');
          imgObj = await getPageObjectWithTimeout(isCommon ? page.commonObjs : page.objs, arg);
          if (!imgObj && !isCommon) {
            imgObj = await getPageObjectWithTimeout(page.commonObjs, arg, 600);
          }
        }

        if (!imgObj) continue;
        // Skip tiny 1x1 spacer/tracking pixels
        if (imgObj.width < 8 || imgObj.height < 8) continue;

        const blob = await pdfImageObjToBlob(imgObj);
        if (!blob) continue;

        imageIndexOnPage++;
        images.push({
          pageNumber: p,
          width: imgObj.width,
          height: imgObj.height,
          blob,
          filename: `${baseName}_p${p}_img${imageIndexOnPage}.png`,
        });
      }

      page.cleanup();
    }

    return { images, pageCount: pdfDoc.numPages };
  } finally {
    await destroy();
  }
}

/**
 * Converts every page of a PDF to true black-and-white grayscale.
 */
export async function convertPdfToGrayscale(
  file: File,
  onProgress?: (current: number, total: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { pdfDoc, destroy } = await openPdfDocument(bytes);
  try {
    const result = await rebuildPdfFromRenderedPages(pdfDoc, {
      scale: 1.75,
      jpegQuality: 0.85,
      grayscale: true,
      onProgress,
    });
    return { bytes: result.bytes, pageCount: result.totalPages };
  } finally {
    await destroy();
  }
}

export type PdfCompressionLevel = 'light' | 'balanced' | 'small';

/**
 * Compresses a PDF with three real modes:
 * - light: keeps text selectable and cleans up internal structure
 * - balanced: shrinks pages at medium-high quality for sharing
 * - small: maximum size reduction for tight upload limits
 */
export async function compressPdf(
  file: File,
  level: PdfCompressionLevel = 'balanced',
  onProgress?: (current: number, total: number, etaSeconds?: number | null, pass?: number) => void,
  targetMaxKb?: number | null,
  signal?: AbortSignal
): Promise<{
  bytes: Uint8Array;
  originalBytes: number;
  usedLosslessFallback: boolean;
  reachedTarget: boolean;
}> {
  throwIfAborted(signal);
  const raw = new Uint8Array(await file.arrayBuffer());
  throwIfAborted(signal);
  const originalBytes = raw.byteLength;
  const targetBytes = targetMaxKb && targetMaxKb > 0 ? targetMaxKb * 1024 : null;

  // Compute a clean lossless version first (skip on huge non-light PDFs so compression stays fast on mobile)
  let losslessBytes: Uint8Array = raw;
  const shouldTryLossless = level === 'light' || originalBytes <= 25 * 1024 * 1024;
  if (shouldTryLossless) {
    try {
      const srcDoc = await PDFDocument.load(raw, { ignoreEncryption: true });
      const cleanDoc = await PDFDocument.create();
      const copied = await cleanDoc.copyPages(srcDoc, srcDoc.getPageIndices());
      copied.forEach((p) => cleanDoc.addPage(p));
      losslessBytes = await cleanDoc.save({ useObjectStreams: level === 'light' });
    } catch {
      // Keep raw bytes if pdf-lib can't load directly
    }
  }

  throwIfAborted(signal);

  const bestLossless = losslessBytes.byteLength < originalBytes ? losslessBytes : raw;

  if (level === 'light' && !targetBytes) {
    return {
      bytes: bestLossless,
      originalBytes,
      usedLosslessFallback: false,
      reachedTarget: true,
    };
  }

  if (targetBytes && bestLossless.byteLength <= targetBytes && level === 'light') {
    return {
      bytes: bestLossless,
      originalBytes,
      usedLosslessFallback: false,
      reachedTarget: true,
    };
  }

  const { pdfDoc, destroy } = await openPdfDocument(raw);
  try {
    throwIfAborted(signal);
    const initialPreset =
      level === 'small'
        ? { scale: 1.0, jpegQuality: 0.48 }
        : level === 'light'
          ? { scale: 1.6, jpegQuality: 0.8 }
          : { scale: 1.35, jpegQuality: 0.68 };

    let passNum = 1;
    let bestBytes = (
      await rebuildPdfFromRenderedPages(pdfDoc, {
        ...initialPreset,
        pass: passNum,
        signal,
        onProgress,
      })
    ).bytes;

    if (targetBytes && bestBytes.byteLength > targetBytes) {
      const retries = [
        { scale: 1.15, jpegQuality: 0.56 },
        { scale: 0.95, jpegQuality: 0.42 },
        { scale: 0.8, jpegQuality: 0.3 },
        { scale: 0.65, jpegQuality: 0.2 },
      ];
      for (const step of retries) {
        throwIfAborted(signal);
        if (step.scale >= initialPreset.scale && step.jpegQuality >= initialPreset.jpegQuality) {
          continue;
        }
        passNum++;
        const candidate = (
          await rebuildPdfFromRenderedPages(pdfDoc, {
            ...step,
            pass: passNum,
            signal,
            onProgress,
          })
        ).bytes;
        if (candidate.byteLength < bestBytes.byteLength) {
          bestBytes = candidate;
        }
        if (bestBytes.byteLength <= targetBytes) break;
      }
    }

    throwIfAborted(signal);

    // Never return a file larger than the lossless version
    if (bestBytes.byteLength >= bestLossless.byteLength) {
      return {
        bytes: bestLossless,
        originalBytes,
        usedLosslessFallback: true,
        reachedTarget: !targetBytes || bestLossless.byteLength <= targetBytes,
      };
    }

    return {
      bytes: bestBytes,
      originalBytes,
      usedLosslessFallback: false,
      reachedTarget: !targetBytes || bestBytes.byteLength <= targetBytes,
    };
  } finally {
    await destroy();
  }
}

/**
 * Attempts real repair on a damaged PDF:
 * 1. Tries copying readable pages cleanly into a brand-new PDF structure.
 * 2. If structure is broken beyond normal reading, rebuilds readable pages visually.
 */
export async function repairPdf(
  file: File,
  onProgress?: (current: number, total: number) => void
): Promise<{ bytes: Uint8Array; method: 'structure' | 'visual'; recoveredPages: number; totalPages: number }> {
  const raw = new Uint8Array(await file.arrayBuffer());

  try {
    const srcDoc = await PDFDocument.load(raw, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
    const totalPages = srcDoc.getPageCount();
    if (totalPages === 0) {
      throw new Error('No pages found.');
    }
    const cleanDoc = await PDFDocument.create();
    let recoveredPages = 0;

    for (let i = 0; i < totalPages; i++) {
      onProgress?.(i + 1, totalPages);
      try {
        const [copied] = await cleanDoc.copyPages(srcDoc, [i]);
        cleanDoc.addPage(copied);
        recoveredPages++;
      } catch {
        // Skip broken page and continue recovering others
      }
    }

    if (recoveredPages > 0) {
      const bytes = await cleanDoc.save({ useObjectStreams: false });
      return { bytes, method: 'structure', recoveredPages, totalPages };
    }
  } catch {
    // Fall through to visual page-by-page recovery via PDF.js
  }

  const { pdfDoc, destroy } = await openPdfDocument(raw);
  try {
    const rebuilt = await rebuildPdfFromRenderedPages(pdfDoc, {
      scale: 1.75,
      jpegQuality: 0.88,
      skipBadPages: true,
      onProgress,
    });
    return {
      bytes: rebuilt.bytes,
      method: 'visual',
      recoveredPages: rebuilt.recoveredPages,
      totalPages: rebuilt.totalPages,
    };
  } finally {
    await destroy();
  }
}

/**
 * Truly locks a PDF with a real AES-256 password so PDF viewers require it to open.
 */
export async function protectPdf(file: File, password: string): Promise<Uint8Array> {
  const trimmed = password;
  if (!trimmed) {
    throw new PdfToolError('Please enter a password to lock this PDF.');
  }

  const raw = new Uint8Array(await file.arrayBuffer());
  try {
    return await encryptPDF(raw, trimmed, {
      algorithm: 'AES-256',
      allowPrinting: true,
      allowHighQualityPrint: true,
      allowCopying: false,
      allowModifying: false,
      allowAnnotating: false,
      allowFillingForms: true,
      allowExtraction: false,
      allowAssembly: false,
    });
  } catch (err) {
    if (err instanceof AlreadyEncryptedError) {
      throw new PdfToolError('This PDF is already password-protected. Unlock it first.');
    }
    if (err instanceof PasswordEncodingError) {
      throw new PdfToolError('That password contains unsupported characters. Please try a simpler password.');
    }
    throw new PdfToolError('Could not lock this PDF. The file may be corrupted.');
  }
}

/**
 * Unlocks a password-protected PDF using the user's password and saves a clean unlocked copy.
 */
export async function unlockPdf(
  file: File,
  password: string,
  onProgress?: (current: number, total: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number; wasEncrypted: boolean }> {
  const raw = new Uint8Array(await file.arrayBuffer());

  // First check whether the file actually requires decryption
  let wasEncrypted = false;
  try {
    const doc = await PDFDocument.load(raw, { updateMetadata: false });
    if (doc.isEncrypted) {
      wasEncrypted = true;
    }
  } catch {
    wasEncrypted = true;
  }

  if (!wasEncrypted) {
    return { bytes: raw, pageCount: (await PDFDocument.load(raw)).getPageCount(), wasEncrypted: false };
  }

  // Open with PDF.js using the password (verifies the password and unlocks AES-256 or RC4 PDFs)
  const { pdfDoc, destroy } = await openPdfDocument(raw, password);
  try {
    const rebuilt = await rebuildPdfFromRenderedPages(pdfDoc, {
      scale: 2.0,
      jpegQuality: 0.92,
      onProgress,
    });
    return { bytes: rebuilt.bytes, pageCount: rebuilt.totalPages, wasEncrypted: true };
  } finally {
    await destroy();
  }
}
