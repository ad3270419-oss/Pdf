import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

export interface TextToPdfConfig {
  title: string;
  bodyText: string;
  fontSize: number;
  lineSpacing: number;
  pageSize: 'A4' | 'LETTER';
  margin: number;
  fontFamily: 'Helvetica' | 'TimesRoman' | 'Courier';
  includeHeaderFooter: boolean;
  author?: string;
}

const PAGE_DIMENSIONS: Record<'A4' | 'LETTER', [number, number]> = {
  A4: [595.28, 841.89],
  LETTER: [612, 792],
};

/**
 * Generates a styled multi-page PDF document from plain text or uploaded .txt files using pdf-lib.
 */
export async function generatePdfFromText(config: TextToPdfConfig): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(config.title || 'PocketForge Document');
  if (config.author?.trim()) {
    pdfDoc.setAuthor(config.author.trim());
  }
  pdfDoc.setCreator('PocketForge');
  pdfDoc.setProducer('PocketForge Local Engine (pdf-lib)');

  const regularFont = await pdfDoc.embedFont(
    config.fontFamily === 'TimesRoman'
      ? StandardFonts.TimesRoman
      : config.fontFamily === 'Courier'
        ? StandardFonts.Courier
        : StandardFonts.Helvetica
  );
  const boldFont = await pdfDoc.embedFont(
    config.fontFamily === 'TimesRoman'
      ? StandardFonts.TimesRomanBold
      : config.fontFamily === 'Courier'
        ? StandardFonts.CourierBold
        : StandardFonts.HelveticaBold
  );

  const [pageWidth, pageHeight] = PAGE_DIMENSIONS[config.pageSize];
  const margin = config.margin;
  const maxWidth = pageWidth - margin * 2;
  const fontSize = config.fontSize;
  const lineHeight = fontSize * config.lineSpacing;

  // Word-wrap paragraphs
  const paragraphs = config.bodyText.replace(/\r\n/g, '\n').split('\n');
  const wrappedLines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      wrappedLines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const testWidth = regularFont.widthOfTextAtSize(testLine, fontSize);
      if (testWidth <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine) wrappedLines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine) {
      wrappedLines.push(currentLine);
    }
  }

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - margin;

  // Draw Document Title on Page 1 if provided
  if (config.title.trim()) {
    const titleSize = Math.min(24, fontSize + 6);
    page.drawText(config.title.trim(), {
      x: margin,
      y: cursorY - titleSize,
      size: titleSize,
      font: boldFont,
      color: rgb(0.08, 0.1, 0.14),
    });
    cursorY -= titleSize + 14;
    page.drawLine({
      start: { x: margin, y: cursorY },
      end: { x: pageWidth - margin, y: cursorY },
      thickness: 0.75,
      color: rgb(0.82, 0.84, 0.88),
    });
    cursorY -= 20;
  }

  const bottomLimit = margin + (config.includeHeaderFooter ? 28 : 0);

  for (const line of wrappedLines) {
    if (cursorY - lineHeight < bottomLimit) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - margin;
    }
    if (line.length > 0) {
      // Remove any non-WinAnsi characters safely so standard fonts never throw encoding errors
      const safeLine = line.replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
      page.drawText(safeLine, {
        x: margin,
        y: cursorY - fontSize,
        size: fontSize,
        font: regularFont,
        color: rgb(0.14, 0.16, 0.2),
      });
    }
    cursorY -= lineHeight;
  }

  if (config.includeHeaderFooter) {
    const pages = pdfDoc.getPages();
    pages.forEach((p, idx) => {
      const footerText = `${config.title.trim() || 'Document'}  ·  Page ${idx + 1} of ${pages.length}`;
      p.drawText(footerText, {
        x: margin,
        y: Math.max(18, margin - 18),
        size: 9,
        font: regularFont,
        color: rgb(0.45, 0.48, 0.54),
      });
    });
  }

  return await pdfDoc.save();
}

/**
 * Generates a realistic 3-page sample PDF file in-memory so users can test any PDF utility immediately.
 */
export async function createSamplePdfFile(filename = 'PocketForge_Sample_Brief.pdf'): Promise<File> {
  const bytes = await generatePdfFromText({
    title: 'PocketForge Local Architecture Specification',
    bodyText: [
      '1. Executive Summary',
      'PocketForge Studio processes documents, high-resolution images, and multi-track audio streams 100% locally on your Android device or browser without uploading sensitive files to external servers.',
      '',
      '2. Cryptographic & Local Pipeline',
      'Every PDF manipulation (merging, splitting, rotating, page numbering, watermarking, signature stamping, and metadata scrubbing) runs directly inside an isolated WebAssembly and Canvas memory space.',
      '',
      '3. Multi-Page Verification Content',
      'This sample document contains multiple paragraphs and pages so you can immediately test page rotation, splitting, watermarking, signature placement, and page numbering.',
      ...Array.from({ length: 28 }, (_, i) => `Section 3.${i + 1}: Verified local-device processing block with deterministic byte layout and zero telemetry overhead.`),
    ].join('\n'),
    fontSize: 12,
    lineSpacing: 1.5,
    pageSize: 'A4',
    margin: 50,
    fontFamily: 'Helvetica',
    includeHeaderFooter: true,
  });

  return new File([bytes as unknown as BlobPart], filename, { type: 'application/pdf' });
}

export function pdfBytesToBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}

export async function mergePdfFiles(files: File[]): Promise<Uint8Array> {
  const mergedPdf = await PDFDocument.create();
  for (const file of files) {
    const bytes = await file.arrayBuffer();
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const copiedPages = await mergedPdf.copyPages(doc, doc.getPageIndices());
    copiedPages.forEach((p) => mergedPdf.addPage(p));
  }
  return await mergedPdf.save();
}

export async function rotatePdfPages(file: File, angleDeg: 90 | 180 | 270): Promise<Uint8Array> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  doc.getPages().forEach((page) => {
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angleDeg) % 360));
  });
  return await doc.save();
}

export async function stampWatermarkOnPdf(
  file: File,
  watermarkText: string,
  opacity = 0.22
): Promise<Uint8Array> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);

  doc.getPages().forEach((page) => {
    const { width, height } = page.getSize();
    page.drawText(watermarkText.replace(/[^\x20-\x7E]/g, '') || 'CONFIDENTIAL', {
      x: width * 0.18,
      y: height * 0.42,
      size: Math.min(54, Math.max(28, width * 0.08)),
      font,
      color: rgb(0.75, 0.16, 0.16),
      opacity,
      rotate: degrees(35),
    });
  });

  return await doc.save();
}

export async function addPageNumbersToPdf(
  file: File,
  position: 'bottom-center' | 'bottom-right' = 'bottom-center'
): Promise<Uint8Array> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  pages.forEach((page, idx) => {
    const { width } = page.getSize();
    const label = `Page ${idx + 1} of ${pages.length}`;
    const textWidth = font.widthOfTextAtSize(label, 10);
    const x = position === 'bottom-center' ? (width - textWidth) / 2 : width - textWidth - 36;
    page.drawText(label, {
      x,
      y: 24,
      size: 10,
      font,
      color: rgb(0.25, 0.28, 0.32),
    });
  });

  return await doc.save();
}

export async function splitPdfRange(
  file: File,
  startPage1Based: number,
  endPage1Based: number
): Promise<Uint8Array> {
  const bytes = await file.arrayBuffer();
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = srcDoc.getPageCount();
  const start = Math.max(1, Math.min(total, startPage1Based)) - 1;
  const end = Math.max(start, Math.min(total - 1, endPage1Based - 1));

  const outDoc = await PDFDocument.create();
  const indices: number[] = [];
  for (let i = start; i <= end; i++) indices.push(i);
  const copied = await outDoc.copyPages(srcDoc, indices);
  copied.forEach((p) => outDoc.addPage(p));
  return await outDoc.save();
}

export async function rearrangePdfPages(file: File, order1Based: number[]): Promise<Uint8Array> {
  const bytes = await file.arrayBuffer();
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = srcDoc.getPageCount();
  const validIndices = order1Based
    .map((n) => n - 1)
    .filter((idx) => idx >= 0 && idx < total);

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(
    srcDoc,
    validIndices.length > 0 ? validIndices : srcDoc.getPageIndices()
  );
  copied.forEach((p) => outDoc.addPage(p));
  return await outDoc.save();
}

export async function updatePdfMetadata(
  file: File,
  meta: { title: string; author: string; subject: string; keywords: string }
): Promise<Uint8Array> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  doc.setTitle(meta.title);
  doc.setAuthor(meta.author);
  doc.setSubject(meta.subject);
  doc.setKeywords(
    meta.keywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  return await doc.save();
}

export type ImageToPdfQuality = 'small' | 'balanced' | 'high';
export type ImageToPdfPageSize = 'fit' | 'A4' | 'LETTER';

export interface ImageToPdfOptions {
  qualityPreset?: ImageToPdfQuality;
  pageSize?: ImageToPdfPageSize;
  targetMaxKb?: number | null;
  onProgress?: (current: number, total: number) => void;
}

const IMAGE_QUALITY_PRESETS: Record<ImageToPdfQuality, { maxSide: number; jpegQuality: number }> = {
  small: { maxSide: 1280, jpegQuality: 0.55 },
  balanced: { maxSide: 1800, jpegQuality: 0.78 },
  high: { maxSide: 2600, jpegQuality: 0.92 },
};

async function loadHtmlImage(file: File): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = () => rej(new Error(`Could not read image: ${file.name}`));
      el.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function compileImagesWithSettings(
  loaded: HTMLImageElement[],
  maxSide: number,
  jpegQuality: number,
  pageSize: ImageToPdfPageSize
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();

  for (const img of loaded) {
    const rawW = img.naturalWidth || img.width;
    const rawH = img.naturalHeight || img.height;
    const longest = Math.max(rawW, rawH);
    const scale = longest > maxSide ? maxSide / longest : 1;
    const canvasW = Math.max(1, Math.round(rawW * scale));
    const canvasH = Math.max(1, Math.round(rawH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.drawImage(img, 0, 0, canvasW, canvasH);

    const jpgBlob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not process image.'))), 'image/jpeg', jpegQuality)
    );
    const jpgBytes = await jpgBlob.arrayBuffer();
    canvas.width = 0;
    canvas.height = 0;

    const embedded = await pdfDoc.embedJpg(jpgBytes);

    if (pageSize === 'fit') {
      const page = pdfDoc.addPage([embedded.width, embedded.height]);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: embedded.width,
        height: embedded.height,
      });
    } else {
      const [baseW, baseH] = PAGE_DIMENSIONS[pageSize];
      const isLandscape = embedded.width > embedded.height;
      const pageW = isLandscape ? baseH : baseW;
      const pageH = isLandscape ? baseW : baseH;
      const margin = 24;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;
      const fitScale = Math.min(availW / embedded.width, availH / embedded.height);
      const drawW = embedded.width * fitScale;
      const drawH = embedded.height * fitScale;
      const page = pdfDoc.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  return await pdfDoc.save({ useObjectStreams: true });
}

export async function buildImagesToPdf(
  files: File[],
  options: ImageToPdfOptions = {}
): Promise<{ bytes: Uint8Array; reachedTarget: boolean }> {
  const qualityPreset = options.qualityPreset ?? 'balanced';
  const pageSize = options.pageSize ?? 'fit';
  const targetBytes =
    options.targetMaxKb && options.targetMaxKb > 0 ? options.targetMaxKb * 1024 : null;

  const loaded: HTMLImageElement[] = [];
  for (let i = 0; i < files.length; i++) {
    options.onProgress?.(i + 1, files.length);
    loaded.push(await loadHtmlImage(files[i]));
  }

  let { maxSide, jpegQuality } = IMAGE_QUALITY_PRESETS[qualityPreset];
  let bestBytes = await compileImagesWithSettings(loaded, maxSide, jpegQuality, pageSize);

  if (!targetBytes || bestBytes.byteLength <= targetBytes) {
    return { bytes: bestBytes, reachedTarget: true };
  }

  // Try progressively smaller quality & resolution to fit under the requested max size
  const attempts = [
    { maxSide: Math.min(maxSide, 1600), jpegQuality: Math.min(jpegQuality, 0.62) },
    { maxSide: Math.min(maxSide, 1280), jpegQuality: Math.min(jpegQuality, 0.46) },
    { maxSide: Math.min(maxSide, 1000), jpegQuality: Math.min(jpegQuality, 0.34) },
    { maxSide: Math.min(maxSide, 780), jpegQuality: Math.min(jpegQuality, 0.25) },
  ];

  for (const step of attempts) {
    const candidate = await compileImagesWithSettings(
      loaded,
      step.maxSide,
      step.jpegQuality,
      pageSize
    );
    if (candidate.byteLength < bestBytes.byteLength) {
      bestBytes = candidate;
    }
    if (bestBytes.byteLength <= targetBytes) {
      return { bytes: bestBytes, reachedTarget: true };
    }
  }

  return { bytes: bestBytes, reachedTarget: false };
}

export async function imagesToPdfDocument(files: File[]): Promise<Uint8Array> {
  const result = await buildImagesToPdf(files, { qualityPreset: 'high', pageSize: 'fit' });
  return result.bytes;
}
