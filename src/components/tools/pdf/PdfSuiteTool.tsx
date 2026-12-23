import React, { useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import { Upload, Download, Sparkles, CheckCircle2, AlertCircle, Share2 } from 'lucide-react';
import {
  createSamplePdfFile,
  mergePdfFiles,
  rotatePdfPages,
  stampWatermarkOnPdf,
  addPageNumbersToPdf,
  splitPdfRange,
  rearrangePdfPages,
  updatePdfMetadata,
  imagesToPdfDocument,
  pdfBytesToBlob,
} from '../../../utils/pdf/pdfUtils';
import { shareFile } from '../../../utils/nativeSave';
import {
  PdfCompressionLevel,
  PdfToolError,
  compressPdf,
  convertPdfToGrayscale,
  extractEmbeddedImagesFromPdf,
  extractTextFromPdf,
  protectPdf,
  renderPdfPagesToImages,
  repairPdf,
  unlockPdf,
} from '../../../utils/pdf/pdfEngine';
import { formatBytes } from '../../../utils/image/imageUtils';
import { useAppContext } from '../../../context/AppContext';

export type PdfToolId =
  | 'pdf-merge'
  | 'pdf-split'
  | 'pdf-rotate'
  | 'pdf-rearrange'
  | 'pdf-pagenumbers'
  | 'pdf-watermark'
  | 'pdf-signature'
  | 'pdf-compress'
  | 'pdf-grayscale'
  | 'pdf-repair'
  | 'pdf-protect'
  | 'pdf-unlock'
  | 'pdf-metadata'
  | 'pdf-to-text'
  | 'pdf-to-image'
  | 'pdf-extract-images'
  | 'image-to-pdf';

interface PdfSuiteToolProps {
  toolId: PdfToolId;
  toolTitle: string;
  toolDescription: string;
}

const COMPRESSION_OPTIONS: { id: PdfCompressionLevel; label: string; hint: string }[] = [
  { id: 'light', label: 'Light', hint: 'Keeps text selectable' },
  { id: 'balanced', label: 'Balanced', hint: 'Good quality & size' },
  { id: 'small', label: 'Smallest', hint: 'Lowest file size' },
];

export default function PdfSuiteTool({ toolId, toolTitle }: PdfSuiteToolProps) {
  const { settings, saveAndRecordExport, hapticTap } = useAppContext();

  const [files, setFiles] = useState<File[]>([]);
  const [pageCount, setPageCount] = useState<number>(0);
  const [rotationAngle, setRotationAngle] = useState<90 | 180 | 270>(90);
  const [watermarkText, setWatermarkText] = useState<string>('CONFIDENTIAL');
  const [signatureText, setSignatureText] = useState<string>(settings.defaultAuthor || 'Signed');
  const [splitStart, setSplitStart] = useState<number>(1);
  const [splitEnd, setSplitEnd] = useState<number>(2);
  const [pageOrderText, setPageOrderText] = useState<string>('1, 2, 3');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [compressLevel, setCompressLevel] = useState<PdfCompressionLevel>('balanced');
  const [imageFormat, setImageFormat] = useState<'png' | 'jpeg'>('png');
  const [metaTitle, setMetaTitle] = useState<string>('');
  const [metaAuthor, setMetaAuthor] = useState<string>(settings.defaultAuthor || '');
  const [extractedText, setExtractedText] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [lastExport, setLastExport] = useState<{ blob: Blob; filename: string } | null>(null);

  const isMultiFile = toolId === 'pdf-merge' || toolId === 'image-to-pdf';
  const isImageInput = toolId === 'image-to-pdf';

  const inspectPdfFile = async (file: File) => {
    try {
      const bytes = await file.arrayBuffer();
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const count = doc.getPageCount();
      setPageCount(count);
      setSplitEnd(count);
      setPageOrderText(Array.from({ length: count }, (_, i) => i + 1).join(', '));
      if (!metaTitle) setMetaTitle(doc.getTitle() || file.name.replace(/\.[^.]+$/, ''));
    } catch {
      setPageCount(0);
    }
  };

  const handleLoadSample = async () => {
    hapticTap();
    setStatusMessage(null);
    setErrorMessage(null);
    setExtractedText(null);
    if (isImageInput) {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 1050;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, 800, 1050);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('Sample Page #1', 80, 480);
      canvas.toBlob((blob) => {
        if (!blob) return;
        setFiles([new File([blob], 'Sample_Page_01.jpg', { type: 'image/jpeg' })]);
      }, 'image/jpeg');
      return;
    }

    const f1 = await createSamplePdfFile('Document_A.pdf');
    if (toolId === 'pdf-merge') {
      const f2 = await createSamplePdfFile('Document_B.pdf');
      setFiles([f1, f2]);
      setPageCount(6);
    } else {
      setFiles([f1]);
      await inspectPdfFile(f1);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    setStatusMessage(null);
    setErrorMessage(null);
    setExtractedText(null);
    const arr = Array.from(list);
    setFiles(arr);
    if (!isImageInput && arr[0]) {
      await inspectPdfFile(arr[0]);
    }
  };

  const saveAndLog = (blob: Blob, filename: string, message: string) => {
    setLastExport({ blob, filename });
    void saveAndRecordExport({
      blob,
      filename,
      toolId,
      toolTitle,
      category: 'pdf',
    }).then((res) => {
      if (res.ok && res.savedPath) {
        setStatusMessage(`${message} Saved to ${res.savedPath}.`);
      }
    });
    setStatusMessage(message);
  };

  const reportProgress = (current: number, total: number) => {
    setProgressText(`Processing page ${current} of ${total}...`);
  };

  const handleExecute = async () => {
    if (files.length === 0) return;
    setIsProcessing(true);
    setStatusMessage(null);
    setErrorMessage(null);
    setProgressText(null);
    setLastExport(null);

    try {
      const primary = files[0];
      const baseName = primary.name.replace(/\.[^.]+$/, '');

      if (toolId === 'image-to-pdf') {
        const out = await imagesToPdfDocument(files);
        saveAndLog(pdfBytesToBlob(out), `${baseName}.pdf`, `Combined ${files.length} image(s) into a PDF.`);
      } else if (toolId === 'pdf-merge') {
        const out = await mergePdfFiles(files);
        saveAndLog(pdfBytesToBlob(out), `Merged_${files.length}.pdf`, `Merged ${files.length} files.`);
      } else if (toolId === 'pdf-rotate') {
        const out = await rotatePdfPages(primary, rotationAngle);
        saveAndLog(pdfBytesToBlob(out), `${baseName}_${rotationAngle}deg.pdf`, `Rotated +${rotationAngle}°.`);
      } else if (toolId === 'pdf-watermark') {
        const out = await stampWatermarkOnPdf(primary, watermarkText);
        saveAndLog(pdfBytesToBlob(out), `${baseName}_Watermarked.pdf`, 'Watermark applied.');
      } else if (toolId === 'pdf-pagenumbers') {
        const out = await addPageNumbersToPdf(primary, 'bottom-center');
        saveAndLog(pdfBytesToBlob(out), `${baseName}_Numbered.pdf`, 'Page numbers added.');
      } else if (toolId === 'pdf-split') {
        const out = await splitPdfRange(primary, splitStart, splitEnd);
        saveAndLog(
          pdfBytesToBlob(out),
          `${baseName}_p${splitStart}-${splitEnd}.pdf`,
          `Extracted pages ${splitStart}–${splitEnd}.`
        );
      } else if (toolId === 'pdf-rearrange') {
        const order = pageOrderText
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !Number.isNaN(n));
        const out = await rearrangePdfPages(primary, order);
        saveAndLog(pdfBytesToBlob(out), `${baseName}_Reordered.pdf`, 'Pages reordered.');
      } else if (toolId === 'pdf-signature') {
        const bytes = await primary.arrayBuffer();
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const font = await doc.embedFont(StandardFonts.TimesRomanItalic);
        const pages = doc.getPages();
        pages[pages.length - 1].drawText(signatureText || 'Signed', {
          x: 60,
          y: 65,
          size: 20,
          font,
          color: rgb(0.06, 0.24, 0.58),
        });
        const out = await doc.save();
        saveAndLog(pdfBytesToBlob(out), `${baseName}_Signed.pdf`, 'Signature stamped.');
      } else if (toolId === 'pdf-metadata') {
        const out = await updatePdfMetadata(primary, {
          title: metaTitle || baseName,
          author: metaAuthor || settings.defaultAuthor || 'PocketForge',
          subject: 'Processed locally',
          keywords: 'pocketforge',
        });
        saveAndLog(pdfBytesToBlob(out), `${baseName}_Meta.pdf`, 'Metadata updated.');
      } else if (toolId === 'pdf-to-text') {
        setProgressText('Reading text from PDF...');
        const result = await extractTextFromPdf(primary, passwordInput || undefined);
        setExtractedText(result.text);
        if (!result.hasText) {
          setStatusMessage(
            `Checked ${result.pageCount} page(s), but no selectable text was found (this may be a scanned PDF).`
          );
        } else {
          saveAndLog(
            new Blob([result.text], { type: 'text/plain;charset=utf-8' }),
            `${baseName}.txt`,
            `Extracted text from ${result.pageCount} page(s).`
          );
        }
      } else if (toolId === 'pdf-to-image') {
        const result = await renderPdfPagesToImages(primary, {
          format: imageFormat,
          scale: 1.75,
          quality: 0.92,
          onProgress: reportProgress,
        });
        if (result.pages.length === 1) {
          const single = result.pages[0];
          saveAndLog(single.blob, single.filename, `Saved page 1 as ${imageFormat.toUpperCase()}.`);
        } else {
          setProgressText('Packing images into ZIP...');
          const zip = new JSZip();
          for (const page of result.pages) {
            zip.file(page.filename, page.blob);
          }
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          saveAndLog(
            zipBlob,
            `${baseName}_Images.zip`,
            `Saved ${result.pages.length} page image(s) as ZIP.`
          );
        }
      } else if (toolId === 'pdf-extract-images') {
        const result = await extractEmbeddedImagesFromPdf(
          primary,
          passwordInput || undefined,
          reportProgress
        );
        if (result.images.length === 0) {
          setStatusMessage('No embedded photos or images were found inside this PDF.');
        } else if (result.images.length === 1) {
          const only = result.images[0];
          saveAndLog(only.blob, only.filename, `Extracted 1 image (${only.width}×${only.height}).`);
        } else {
          setProgressText('Packing extracted images into ZIP...');
          const zip = new JSZip();
          for (const img of result.images) {
            zip.file(img.filename, img.blob);
          }
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          saveAndLog(
            zipBlob,
            `${baseName}_ExtractedImages.zip`,
            `Extracted ${result.images.length} image(s) as ZIP.`
          );
        }
      } else if (toolId === 'pdf-grayscale') {
        const result = await convertPdfToGrayscale(primary, reportProgress);
        saveAndLog(
          pdfBytesToBlob(result.bytes),
          `${baseName}_Grayscale.pdf`,
          `Converted ${result.pageCount} page(s) to black and white.`
        );
      } else if (toolId === 'pdf-compress') {
        const result = await compressPdf(primary, compressLevel, reportProgress);
        const savedPct =
          result.originalBytes > 0
            ? Math.max(
                0,
                Math.round(((result.originalBytes - result.bytes.byteLength) / result.originalBytes) * 100)
              )
            : 0;
        const msg =
          result.bytes.byteLength < result.originalBytes
            ? `Shrunk ${formatBytes(result.originalBytes)} → ${formatBytes(result.bytes.byteLength)} (${savedPct}% smaller).`
            : `Already compact (${formatBytes(result.bytes.byteLength)}). Saved clean copy.`;
        saveAndLog(pdfBytesToBlob(result.bytes), `${baseName}_Compressed.pdf`, msg);
      } else if (toolId === 'pdf-repair') {
        const result = await repairPdf(primary, reportProgress);
        const methodNote =
          result.method === 'visual' ? 'rebuilt visually' : 'structure rebuilt';
        saveAndLog(
          pdfBytesToBlob(result.bytes),
          `${baseName}_Repaired.pdf`,
          `Repaired ${result.recoveredPages} of ${result.totalPages} page(s) (${methodNote}).`
        );
      } else if (toolId === 'pdf-protect') {
        setProgressText('Locking PDF with password...');
        const protectedBytes = await protectPdf(primary, passwordInput);
        saveAndLog(
          pdfBytesToBlob(protectedBytes),
          `${baseName}_Protected.pdf`,
          'PDF locked with password protection.'
        );
      } else if (toolId === 'pdf-unlock') {
        const result = await unlockPdf(primary, passwordInput, reportProgress);
        if (!result.wasEncrypted) {
          setStatusMessage('This PDF is not password-protected — no unlock needed.');
        } else {
          saveAndLog(
            pdfBytesToBlob(result.bytes),
            `${baseName}_Unlocked.pdf`,
            `Unlocked ${result.pageCount} page(s) and removed password.`
          );
        }
      }
    } catch (err) {
      if (err instanceof PdfToolError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Something went wrong while processing this PDF.'
        );
      }
    } finally {
      setProgressText(null);
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Minimal File Picker Card */}
      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 hover:border-[#F43F5E] transition-colors cursor-pointer bg-slate-50/50 dark:bg-[#0B0D12]/50 text-center">
          <Upload className="w-6 h-6 text-[#F43F5E] mb-2" />
          <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full">
            {files.length > 0
              ? files.length === 1
                ? files[0].name
                : `${files.length} files selected`
              : isImageInput
                ? 'Choose Images'
                : 'Choose PDF'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {files.length > 0 && pageCount > 0 ? `${pageCount} pages` : 'Tap to browse storage'}
          </span>
          <input
            type="file"
            accept={isImageInput ? 'image/*' : 'application/pdf,.pdf'}
            multiple={isMultiFile}
            onChange={handleFileUpload}
            className="hidden"
          />
        </label>

        {files.length === 0 && (
          <button
            type="button"
            onClick={handleLoadSample}
            className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
            Try with Sample File
          </button>
        )}
      </div>

      {/* Contextual Controls */}
      {files.length > 0 && (
        <div className="bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
          {toolId === 'pdf-rotate' && (
            <div className="grid grid-cols-3 gap-2">
              {([90, 180, 270] as const).map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => setRotationAngle(deg)}
                  className={`min-h-[44px] rounded-2xl text-xs font-bold cursor-pointer ${
                    rotationAngle === deg
                      ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  +{deg}°
                </button>
              ))}
            </div>
          )}

          {toolId === 'pdf-compress' && (
            <div className="grid grid-cols-3 gap-2">
              {COMPRESSION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCompressLevel(opt.id)}
                  className={`p-2.5 rounded-2xl text-center cursor-pointer transition-colors ${
                    compressLevel === opt.id
                      ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className="text-[10px] opacity-75 mt-0.5 leading-tight">{opt.hint}</div>
                </button>
              ))}
            </div>
          )}

          {toolId === 'pdf-to-image' && (
            <div className="grid grid-cols-2 gap-2">
              {(['png', 'jpeg'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setImageFormat(fmt)}
                  className={`min-h-[44px] rounded-2xl text-xs font-bold cursor-pointer ${
                    imageFormat === fmt
                      ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {fmt === 'png' ? 'PNG (Sharper)' : 'JPG (Smaller)'}
                </button>
              ))}
            </div>
          )}

          {toolId === 'pdf-watermark' && (
            <input
              type="text"
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
              placeholder="Watermark text"
              className="w-full px-4 py-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
            />
          )}

          {toolId === 'pdf-signature' && (
            <input
              type="text"
              value={signatureText}
              onChange={(e) => setSignatureText(e.target.value)}
              placeholder="Signature text"
              className="w-full px-4 py-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-serif italic text-slate-900 dark:text-white focus:outline-none"
            />
          )}

          {toolId === 'pdf-split' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  From
                </label>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, pageCount)}
                  value={splitStart}
                  onChange={(e) => setSplitStart(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  To
                </label>
                <input
                  type="number"
                  min={splitStart}
                  max={Math.max(1, pageCount)}
                  value={splitEnd}
                  onChange={(e) => setSplitEnd(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-mono font-bold tabular-nums"
                />
              </div>
            </div>
          )}

          {toolId === 'pdf-rearrange' && (
            <input
              type="text"
              value={pageOrderText}
              onChange={(e) => setPageOrderText(e.target.value)}
              placeholder="e.g. 3, 1, 2"
              className="w-full px-4 py-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-mono font-bold"
            />
          )}

          {(toolId === 'pdf-protect' || toolId === 'pdf-unlock') && (
            <div className="space-y-1.5">
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={
                  toolId === 'pdf-protect'
                    ? 'Choose a password to lock this PDF'
                    : 'Enter current password (if required)'
                }
                className="w-full px-4 py-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-mono"
              />
              <p className="text-[11px] text-slate-400 px-1">
                {toolId === 'pdf-protect'
                  ? 'Strong lock (AES-256). Anyone opening this file will need the password.'
                  : 'Removes the password and restrictions into a brand-new unlocked PDF.'}
              </p>
            </div>
          )}

          {toolId === 'pdf-metadata' && (
            <div className="space-y-3">
              <input
                type="text"
                value={metaTitle}
                onChange={(e) => setMetaTitle(e.target.value)}
                placeholder="Document title"
                className="w-full px-4 py-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm"
              />
              <input
                type="text"
                value={metaAuthor}
                onChange={(e) => setMetaAuthor(e.target.value)}
                placeholder="Author"
                className="w-full px-4 py-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm"
              />
            </div>
          )}

          {extractedText && (
            <pre className="p-3.5 rounded-2xl bg-slate-100 dark:bg-[#0B0D12] text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-64 overflow-y-auto whitespace-pre-wrap">
              {extractedText}
            </pre>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-500/10 p-3 rounded-2xl">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {statusMessage && (
            <div className="flex items-start gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          <button
            type="button"
            disabled={isProcessing}
            onClick={handleExecute}
            className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {isProcessing ? progressText || 'Processing...' : `${toolTitle}`}
          </button>

          {lastExport && !isProcessing && (
            <button
              type="button"
              onClick={() => {
                hapticTap();
                void shareFile(lastExport.blob, lastExport.filename).then((res) => {
                  if (!res.ok && res.method === 'error') {
                    setErrorMessage(res.message || 'Could not share this file.');
                  }
                });
              }}
              className="w-full min-h-[46px] rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs flex items-center justify-center gap-2 active:scale-[0.985] transition-all cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#F43F5E]" />
              Share {lastExport.filename}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
