import React, { useEffect, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FilePlus2,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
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
import {
  PdfCancelledError,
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
import { formatBytes, formatEta } from '../../../utils/image/imageUtils';
import { saveFile, shareFile } from '../../../utils/nativeSave';
import { useAppContext } from '../../../context/AppContext';
import {
  OutputFileNameInput,
  SavedExportState,
  SavedSharePanel,
  formatNamedOutput,
} from '../common/SaveActionsBar';
import { TargetSizeControl } from '../common/TargetSizeControl';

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

const MAX_SIZE_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'No limit' },
  { value: 200, label: '200 KB' },
  { value: 500, label: '500 KB' },
  { value: 1024, label: '1 MB' },
  { value: 2048, label: '2 MB' },
];

const IMAGE_SCALE_OPTIONS: { id: 'small' | 'balanced' | 'high'; label: string; scale: number; quality: number }[] = [
  { id: 'small', label: 'Small', scale: 1.0, quality: 0.72 },
  { id: 'balanced', label: 'Balanced', scale: 1.5, quality: 0.88 },
  { id: 'high', label: 'High', scale: 2.0, quality: 0.95 },
];

function getDefaultBaseName(toolId: PdfToolId, primaryName: string, fileCount: number): string {
  const base = primaryName.replace(/\.[^.]+$/, '');
  switch (toolId) {
    case 'pdf-merge':
      return `Merged_${fileCount}_PDFs`;
    case 'pdf-rotate':
      return `${base}_Rotated`;
    case 'pdf-watermark':
      return `${base}_Watermarked`;
    case 'pdf-pagenumbers':
      return `${base}_Numbered`;
    case 'pdf-split':
      return `${base}_Split`;
    case 'pdf-rearrange':
      return `${base}_Reordered`;
    case 'pdf-signature':
      return `${base}_Signed`;
    case 'pdf-metadata':
      return `${base}_Meta`;
    case 'pdf-to-text':
      return base;
    case 'pdf-to-image':
      return `${base}_Images`;
    case 'pdf-extract-images':
      return `${base}_ExtractedImages`;
    case 'pdf-grayscale':
      return `${base}_Grayscale`;
    case 'pdf-compress':
      return `${base}_Compressed`;
    case 'pdf-repair':
      return `${base}_Repaired`;
    case 'pdf-protect':
      return `${base}_Protected`;
    case 'pdf-unlock':
      return `${base}_Unlocked`;
    default:
      return base;
  }
}

export default function PdfSuiteTool({ toolId, toolTitle }: PdfSuiteToolProps) {
  const { settings, saveAndRecordExport, hapticTap } = useAppContext();

  const [files, setFiles] = useState<File[]>([]);
  const [outputName, setOutputName] = useState<string>('');
  const [pageCount, setPageCount] = useState<number>(0);
  const [rotationAngle, setRotationAngle] = useState<90 | 180 | 270>(90);
  const [watermarkText, setWatermarkText] = useState<string>('CONFIDENTIAL');
  const [signatureText, setSignatureText] = useState<string>(settings.defaultAuthor || 'Signed');
  const [splitStart, setSplitStart] = useState<number>(1);
  const [splitEnd, setSplitEnd] = useState<number>(2);
  const [pageOrderText, setPageOrderText] = useState<string>('1, 2, 3');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [compressLevel, setCompressLevel] = useState<PdfCompressionLevel>('balanced');
  const [targetMaxKb, setTargetMaxKb] = useState<number | null>(null);
  const [imageFormat, setImageFormat] = useState<'png' | 'jpeg'>('png');
  const [imageSizePreset, setImageSizePreset] = useState<'small' | 'balanced' | 'high'>('balanced');
  const [metaTitle, setMetaTitle] = useState<string>('');
  const [metaAuthor, setMetaAuthor] = useState<string>(settings.defaultAuthor || '');
  const [extractedText, setExtractedText] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [savedExport, setSavedExport] = useState<SavedExportState | null>(null);
  const [previewPages, setPreviewPages] = useState<
    { blob: Blob; url: string; pageNumber: number }[]
  >([]);
  const [previewTotalPages, setPreviewTotalPages] = useState<number>(0);
  const [previewIndex, setPreviewIndex] = useState<number>(0);
  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(false);
  const [galleryImages, setGalleryImages] = useState<
    { id: string; label: string; filename: string; blob: Blob; url: string }[]
  >([]);
  const [galleryNotes, setGalleryNotes] = useState<Record<string, string>>({});
  const [pageSavedNote, setPageSavedNote] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<boolean>(false);
  const [etaLabel, setEtaLabel] = useState<string>('');
  const abortRef = useRef<AbortController | null>(null);

  const previewPagesRef = useRef<{ blob: Blob; url: string; pageNumber: number }[]>([]);
  previewPagesRef.current = previewPages;
  const galleryRef = useRef<
    { id: string; label: string; filename: string; blob: Blob; url: string }[]
  >([]);
  galleryRef.current = galleryImages;

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      previewPagesRef.current.forEach((p) => URL.revokeObjectURL(p.url));
      galleryRef.current.forEach((img) => URL.revokeObjectURL(img.url));
    };
  }, []);

  const clearPreview = () => {
    setPreviewPages((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.url));
      return [];
    });
    setGalleryImages((prev) => {
      prev.forEach((img) => URL.revokeObjectURL(img.url));
      return [];
    });
    setGalleryNotes({});
    setPageSavedNote(null);
    setCopiedText(false);
    setPreviewTotalPages(0);
    setPreviewIndex(0);
  };

  const loadPreviewPage = async (targetIdx: number) => {
    if (!savedExport) return;
    const targetPage = targetIdx + 1;
    setPageSavedNote(null);
    setPreviewIndex(targetIdx);
    if (previewPagesRef.current.some((p) => p.pageNumber === targetPage)) return;
    setIsLoadingPreview(true);
    try {
      const rendered = await renderPdfPagesToImages(
        new File([savedExport.blob], savedExport.filename, { type: 'application/pdf' }),
        { format: 'jpeg', scale: 0.85, quality: 0.76, startPage: targetPage, endPage: targetPage }
      );
      const p = rendered.pages[0];
      if (!p) return;
      const entry = { blob: p.blob, url: URL.createObjectURL(p.blob), pageNumber: p.pageNumber };
      setPreviewPages((prev) =>
        prev.some((x) => x.pageNumber === entry.pageNumber) ? prev : [...prev, entry]
      );
    } catch {
      // ignore low-memory preview failure
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const isMultiFile = toolId === 'pdf-merge' || toolId === 'image-to-pdf';
  const isImageInput = toolId === 'image-to-pdf';

  const outputExtension = (() => {
    if (toolId === 'pdf-to-text') return '.txt';
    if (toolId === 'pdf-to-image') {
      if (pageCount === 1) return imageFormat === 'jpeg' ? '.jpg' : '.png';
      return '.zip';
    }
    if (toolId === 'pdf-extract-images') return '.zip';
    return '.pdf';
  })();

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

  const resetFeedback = () => {
    setInfoMessage(null);
    setErrorMessage(null);
    setExtractedText(null);
    setSavedExport(null);
    clearPreview();
  };

  const handleLoadSample = async () => {
    hapticTap();
    resetFeedback();

    const f1 = await createSamplePdfFile('Document_A.pdf');
    if (toolId === 'pdf-merge') {
      const f2 = await createSamplePdfFile('Document_B.pdf');
      setFiles([f1, f2]);
      setPageCount(6);
      setOutputName(getDefaultBaseName(toolId, f1.name, 2));
    } else {
      setFiles([f1]);
      setOutputName(getDefaultBaseName(toolId, f1.name, 1));
      await inspectPdfFile(f1);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    resetFeedback();
    const arr = Array.from(list);
    if (toolId === 'pdf-merge') {
      setFiles((prev) => {
        const next = [...prev, ...arr];
        if (!outputName.trim()) {
          setOutputName(getDefaultBaseName(toolId, next[0].name, next.length));
        }
        return next;
      });
    } else {
      setFiles(arr);
      if (arr[0]) {
        setOutputName(getDefaultBaseName(toolId, arr[0].name, arr.length));
        if (!isImageInput) {
          await inspectPdfFile(arr[0]);
        }
      }
    }
    e.target.value = '';
  };

  const moveMergeFile = (idx: number, delta: -1 | 1) => {
    hapticTap();
    setFiles((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const saveAndShow = async (
    blob: Blob,
    filename: string,
    note?: string,
    buildPdfPreview = false,
    folderCategory?: 'pdf' | 'image' | 'audio'
  ) => {
    const saveRes = await saveAndRecordExport({
      blob,
      filename,
      toolId,
      toolTitle,
      category: 'pdf',
      folderCategory,
      forceDownload: true,
    });
    const finalName = saveRes.filename || filename;
    setSavedExport({
      blob,
      filename: finalName,
      savedPath: saveRes.savedPath,
      note,
      folderCategory,
    });

    if (buildPdfPreview) {
      setProgressText('Loading preview...');
      try {
        const rendered = await renderPdfPagesToImages(
          new File([blob], finalName, { type: 'application/pdf' }),
          { format: 'jpeg', scale: 0.85, quality: 0.76, startPage: 1, endPage: 1 }
        );
        setPreviewTotalPages(rendered.totalPages);
        setPreviewPages(
          rendered.pages.map((p) => ({
            blob: p.blob,
            url: URL.createObjectURL(p.blob),
            pageNumber: p.pageNumber,
          }))
        );
        setPreviewIndex(0);
      } catch {
        // Preview is optional if device runs short on memory
      }
    }
  };

  const reportProgress = (
    current: number,
    total: number,
    etaSeconds?: number | null,
    pass?: number
  ) => {
    const passPrefix = pass && pass > 1 ? `Pass ${pass} · ` : '';
    setProgressText(`${passPrefix}Page ${current} of ${total}`);
    setEtaLabel(formatEta(etaSeconds));
  };

  const handleCancel = () => {
    hapticTap();
    abortRef.current?.abort();
    abortRef.current = null;
    setProgressText(null);
    setEtaLabel('');
    setIsProcessing(false);
    setInfoMessage('Compression cancelled.');
  };

  const handleExecute = async () => {
    if (files.length === 0) return;
    hapticTap();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsProcessing(true);
    setInfoMessage(null);
    setErrorMessage(null);
    setProgressText(null);
    setEtaLabel('');
    setSavedExport(null);
    clearPreview();

    try {
      const primary = files[0];
      const fallbackBase = getDefaultBaseName(toolId, primary.name, files.length);
      const chosenName = (ext: string) => formatNamedOutput(outputName, fallbackBase, ext);

      if (toolId === 'image-to-pdf') {
        const out = await imagesToPdfDocument(files);
        await saveAndShow(
          pdfBytesToBlob(out),
          chosenName('.pdf'),
          `Combined ${files.length} image(s).`,
          true
        );
      } else if (toolId === 'pdf-merge') {
        const out = await mergePdfFiles(files);
        await saveAndShow(
          pdfBytesToBlob(out),
          chosenName('.pdf'),
          `Merged ${files.length} files.`,
          true
        );
      } else if (toolId === 'pdf-rotate') {
        const out = await rotatePdfPages(primary, rotationAngle);
        await saveAndShow(
          pdfBytesToBlob(out),
          chosenName('.pdf'),
          `Rotated +${rotationAngle}°.`,
          true
        );
      } else if (toolId === 'pdf-watermark') {
        const out = await stampWatermarkOnPdf(primary, watermarkText);
        await saveAndShow(pdfBytesToBlob(out), chosenName('.pdf'), 'Watermark applied.', true);
      } else if (toolId === 'pdf-pagenumbers') {
        const out = await addPageNumbersToPdf(primary, 'bottom-center');
        await saveAndShow(pdfBytesToBlob(out), chosenName('.pdf'), 'Page numbers added.', true);
      } else if (toolId === 'pdf-split') {
        const out = await splitPdfRange(primary, splitStart, splitEnd);
        await saveAndShow(
          pdfBytesToBlob(out),
          chosenName('.pdf'),
          `Extracted pages ${splitStart}–${splitEnd}.`,
          true
        );
      } else if (toolId === 'pdf-rearrange') {
        const order = pageOrderText
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !Number.isNaN(n));
        const out = await rearrangePdfPages(primary, order);
        await saveAndShow(pdfBytesToBlob(out), chosenName('.pdf'), 'Pages reordered.', true);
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
        await saveAndShow(pdfBytesToBlob(out), chosenName('.pdf'), 'Signature stamped.', true);
      } else if (toolId === 'pdf-metadata') {
        const out = await updatePdfMetadata(primary, {
          title: metaTitle || fallbackBase,
          author: metaAuthor || settings.defaultAuthor || 'PocketForge',
          subject: 'Processed locally',
          keywords: 'pocketforge',
        });
        await saveAndShow(pdfBytesToBlob(out), chosenName('.pdf'), 'Details updated.', false);
      } else if (toolId === 'pdf-to-text') {
        setProgressText('Reading text from PDF...');
        const result = await extractTextFromPdf(primary, passwordInput || undefined);
        setExtractedText(result.text);
        if (!result.hasText) {
          setInfoMessage(
            `Checked ${result.pageCount} page(s), but no selectable text was found (this may be a scanned PDF).`
          );
        } else {
          await saveAndShow(
            new Blob([result.text], { type: 'text/plain;charset=utf-8' }),
            chosenName('.txt'),
            `Extracted text from ${result.pageCount} page(s).`,
            false
          );
        }
      } else if (toolId === 'pdf-to-image') {
        const preset =
          IMAGE_SCALE_OPTIONS.find((p) => p.id === imageSizePreset) || IMAGE_SCALE_OPTIONS[1];
        const result = await renderPdfPagesToImages(primary, {
          format: imageFormat,
          scale: preset.scale,
          quality: preset.quality,
          onProgress: reportProgress,
        });
        setGalleryImages(
          result.pages.map((p) => ({
            id: `page_${p.pageNumber}`,
            label: `Page ${p.pageNumber}`,
            filename: p.filename,
            blob: p.blob,
            url: URL.createObjectURL(p.blob),
          }))
        );
        if (result.pages.length === 1) {
          const single = result.pages[0];
          const ext = imageFormat === 'jpeg' ? '.jpg' : '.png';
          await saveAndShow(
            single.blob,
            chosenName(ext),
            `Saved page 1 as ${imageFormat.toUpperCase()}.`,
            false,
            'image'
          );
        } else {
          setProgressText('Packing images into ZIP...');
          const zip = new JSZip();
          for (const page of result.pages) {
            zip.file(page.filename, page.blob);
          }
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          await saveAndShow(
            zipBlob,
            chosenName('.zip'),
            `Saved ${result.pages.length} page image(s) as ZIP. You can also save individual pages below.`,
            false,
            'image'
          );
        }
      } else if (toolId === 'pdf-extract-images') {
        const result = await extractEmbeddedImagesFromPdf(
          primary,
          passwordInput || undefined,
          reportProgress
        );
        if (result.images.length === 0) {
          setInfoMessage('No embedded photos or images were found inside this PDF.');
        } else {
          setGalleryImages(
            result.images.map((img, i) => ({
              id: `img_${i}_${img.filename}`,
              label: `Page ${img.pageNumber} · ${img.width}×${img.height}`,
              filename: img.filename,
              blob: img.blob,
              url: URL.createObjectURL(img.blob),
            }))
          );
          if (result.images.length === 1) {
            const only = result.images[0];
            await saveAndShow(
              only.blob,
              chosenName('.png'),
              `Extracted 1 image (${only.width}×${only.height}).`,
              false,
              'image'
            );
          } else {
            setProgressText('Packing extracted images into ZIP...');
            const zip = new JSZip();
            for (const img of result.images) {
              zip.file(img.filename, img.blob);
            }
            const zipBlob = await zip.generateAsync({ type: 'blob' });
            await saveAndShow(
              zipBlob,
              chosenName('.zip'),
              `Extracted ${result.images.length} image(s) as ZIP. You can also save individual images below.`,
              false,
              'image'
            );
          }
        }
      } else if (toolId === 'pdf-grayscale') {
        const result = await convertPdfToGrayscale(primary, reportProgress);
        await saveAndShow(
          pdfBytesToBlob(result.bytes),
          chosenName('.pdf'),
          `Converted ${result.pageCount} page(s) to black and white.`,
          true
        );
      } else if (toolId === 'pdf-compress') {
        const result = await compressPdf(
          primary,
          compressLevel,
          reportProgress,
          targetMaxKb,
          controller.signal
        );
        if (controller.signal.aborted) return;
        const savedPct =
          result.originalBytes > 0
            ? Math.max(
                0,
                Math.round(
                  ((result.originalBytes - result.bytes.byteLength) / result.originalBytes) * 100
                )
              )
            : 0;
        let note =
          result.bytes.byteLength < result.originalBytes
            ? `Shrunk ${formatBytes(result.originalBytes)} → ${formatBytes(result.bytes.byteLength)} (${savedPct}% smaller).`
            : `Already compact (${formatBytes(result.bytes.byteLength)}). Saved clean copy.`;
        if (targetMaxKb && !result.reachedTarget) {
          note += ` Slightly above ${targetMaxKb >= 1024 ? `${Number((targetMaxKb / 1024).toFixed(2))} MB` : `${targetMaxKb} KB`} limit.`;
        }
        await saveAndShow(pdfBytesToBlob(result.bytes), chosenName('.pdf'), note, true);
      } else if (toolId === 'pdf-repair') {
        const result = await repairPdf(primary, reportProgress);
        const methodNote =
          result.method === 'visual' ? 'rebuilt visually' : 'structure rebuilt';
        await saveAndShow(
          pdfBytesToBlob(result.bytes),
          chosenName('.pdf'),
          `Repaired ${result.recoveredPages} of ${result.totalPages} page(s) (${methodNote}).`,
          true
        );
      } else if (toolId === 'pdf-protect') {
        setProgressText('Locking PDF with password...');
        const protectedBytes = await protectPdf(primary, passwordInput);
        await saveAndShow(
          pdfBytesToBlob(protectedBytes),
          chosenName('.pdf'),
          'Locked with strong password protection.',
          false
        );
      } else if (toolId === 'pdf-unlock') {
        const result = await unlockPdf(primary, passwordInput, reportProgress);
        if (!result.wasEncrypted) {
          setInfoMessage('This PDF is not password-protected — no unlock needed.');
        } else {
          await saveAndShow(
            pdfBytesToBlob(result.bytes),
            chosenName('.pdf'),
            `Unlocked ${result.pageCount} page(s) and removed password.`,
            true
          );
        }
      }
    } catch (err) {
      if (err instanceof PdfCancelledError || controller.signal.aborted) {
        return;
      }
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
      if (abortRef.current === controller) {
        abortRef.current = null;
        setProgressText(null);
        setEtaLabel('');
        setIsProcessing(false);
      }
    }
  };

  return (
    <div className="space-y-4">
      {/* File Picker Card */}
      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 hover:border-[#F43F5E] transition-colors cursor-pointer bg-slate-50/50 dark:bg-[#0B0D12]/50 text-center">
          {toolId === 'pdf-merge' && files.length > 0 ? (
            <FilePlus2 className="w-6 h-6 text-[#F43F5E] mb-2" />
          ) : (
            <Upload className="w-6 h-6 text-[#F43F5E] mb-2" />
          )}
          <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full">
            {toolId === 'pdf-merge'
              ? files.length > 0
                ? 'Add More PDFs'
                : 'Choose PDFs to Merge'
              : files.length > 0
                ? files[0].name
                : 'Choose PDF'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {toolId === 'pdf-merge' && files.length > 0
              ? `${files.length} files selected`
              : files.length > 0 && pageCount > 0
                ? `${pageCount} pages · ${formatBytes(files[0].size)}`
                : 'Tap to browse storage'}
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

      {/* Merge PDF Reorder List */}
      {toolId === 'pdf-merge' && files.length > 0 && (
        <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase">
              Merge Order
            </span>
            <span className="text-[11px] text-slate-400">Use arrows to reorder</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {files.map((f, idx) => (
              <div key={`${f.name}-${idx}`} className="py-2 flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 text-xs font-mono font-bold flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {f.name}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {formatBytes(f.size)}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveMergeFile(idx, -1)}
                    className="p-2 rounded-xl text-slate-500 hover:text-slate-900 disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === files.length - 1}
                    onClick={() => moveMergeFile(idx, 1)}
                    className="p-2 rounded-xl text-slate-500 hover:text-slate-900 disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 rounded-xl text-rose-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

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
            <div className="space-y-3">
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
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase px-1">
                  Target Max Size (Optional)
                </div>
                <div className="flex flex-wrap gap-2">
                  {MAX_SIZE_OPTIONS.map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => setTargetMaxKb(opt.value)}
                      className={`px-3 py-2 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${
                        targetMaxKb === opt.value
                          ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {toolId === 'pdf-to-image' && (
            <div className="space-y-3">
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
              <div className="grid grid-cols-3 gap-2">
                {IMAGE_SCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setImageSizePreset(opt.id)}
                    className={`min-h-[40px] rounded-2xl text-xs font-bold cursor-pointer ${
                      imageSizePreset === opt.id
                        ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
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

          {/* Output File Name */}
          <OutputFileNameInput
            value={outputName}
            onChange={setOutputName}
            extension={outputExtension}
            label="Output File Name"
            placeholder="Enter file name"
          />

          {extractedText && (
            <div className="space-y-2">
              <pre className="p-3.5 rounded-2xl bg-slate-100 dark:bg-[#0B0D12] text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-64 overflow-y-auto whitespace-pre-wrap">
                {extractedText}
              </pre>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    void navigator.clipboard?.writeText(extractedText).then(() => {
                      setCopiedText(true);
                      setTimeout(() => setCopiedText(false), 1800);
                    });
                  }}
                  className="min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedText ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#F43F5E]" />
                  )}
                  {copiedText ? 'Copied!' : 'Copy Text'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    const primaryName = files[0]?.name || 'Document.pdf';
                    const fallback = getDefaultBaseName(toolId, primaryName, files.length);
                    const txtName = formatNamedOutput(outputName, fallback, '.txt');
                    const txtBlob = new Blob([extractedText], {
                      type: 'text/plain;charset=utf-8',
                    });
                    void saveAndRecordExport({
                      blob: txtBlob,
                      filename: txtName,
                      toolId,
                      toolTitle,
                      category: 'pdf',
                      forceDownload: true,
                    }).then((res) => {
                      setSavedExport({
                        blob: txtBlob,
                        filename: res.filename || txtName,
                        savedPath: res.savedPath,
                      });
                    });
                  }}
                  className="min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#F43F5E]" />
                  Save .TXT
                </button>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-500/10 p-3 rounded-2xl">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {infoMessage && (
            <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold bg-amber-50 dark:bg-amber-500/10 p-3 rounded-2xl">
              {infoMessage}
            </div>
          )}

          <button
            type="button"
            disabled={isProcessing}
            onClick={handleExecute}
            className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {isProcessing ? progressText || 'Processing...' : `${toolTitle} & Save`}
          </button>

          {isProcessing && (
            <div className="flex items-center justify-between gap-3 px-1">
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {etaLabel || 'Estimating time left...'}
              </span>
              <button
                type="button"
                onClick={handleCancel}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-rose-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
            </div>
          )}

          <SavedSharePanel saved={savedExport} />
        </div>
      )}

      {/* Individual Images Gallery (PDF to Image & Extract Images) */}
      {galleryImages.length > 0 && (
        <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase">
              Individual Images
            </span>
            <span className="text-xs font-mono font-bold text-slate-500 tabular-nums">
              {galleryImages.length} {galleryImages.length === 1 ? 'image' : 'images'}
            </span>
          </div>

          <div className="space-y-3">
            {galleryImages.map((img) => (
              <div
                key={img.id}
                className="rounded-2xl bg-slate-50 dark:bg-[#0B0D12] p-3 border border-slate-100 dark:border-slate-800 space-y-2.5"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={img.url}
                    alt={img.label}
                    decoding="async"
                    loading="lazy"
                    className="w-16 h-20 rounded-xl object-contain bg-white dark:bg-[#141720] border border-slate-200/70 dark:border-slate-700 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {img.label}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{img.filename}</div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {formatBytes(img.blob.size)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      void saveFile(img.blob, img.filename, img.blob.type || undefined).then(
                        (res) => {
                          if (res.ok) {
                            setGalleryNotes((prev) => ({
                              ...prev,
                              [img.id]: res.savedPath
                                ? `Saved to ${res.savedPath}`
                                : `Saved ${res.filename || img.filename}`,
                            }));
                          } else if (res.method === 'error') {
                            setGalleryNotes((prev) => ({
                              ...prev,
                              [img.id]: res.message || 'Could not save image.',
                            }));
                          }
                        }
                      );
                    }}
                    className="min-h-[38px] rounded-xl bg-white dark:bg-[#141720] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#F43F5E]" />
                    Save Image
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      void shareFile(img.blob, img.filename);
                    }}
                    className="min-h-[38px] rounded-xl bg-white dark:bg-[#141720] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#F43F5E]" />
                    Share
                  </button>
                </div>

                {galleryNotes[img.id] && (
                  <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 px-1">
                    {galleryNotes[img.id]}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Finished PDF Preview */}
      {previewPages.length > 0 && (
        <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
          {(() => {
            const total = Math.max(previewTotalPages, previewPages.length);
            const activePage = previewPages.find((p) => p.pageNumber === previewIndex + 1);
            return (
              <>
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase">
                    PDF Preview
                  </span>
                  <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                    Page {previewIndex + 1} of {total}
                  </span>
                </div>
                <div className="rounded-2xl bg-slate-100 dark:bg-[#0B0D12] p-3 flex items-center justify-center min-h-[220px]">
                  {isLoadingPreview || !activePage ? (
                    <div className="text-xs text-slate-400 font-semibold py-10">
                      Loading page {previewIndex + 1}...
                    </div>
                  ) : (
                    <img
                      src={activePage.url}
                      alt={`PDF page ${previewIndex + 1}`}
                      className="max-h-[380px] w-auto rounded-lg shadow-md border border-slate-200/80 dark:border-slate-800"
                    />
                  )}
                </div>
                {total > 1 && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={previewIndex === 0 || isLoadingPreview}
                      onClick={() => void loadPreviewPage(Math.max(0, previewIndex - 1))}
                      className="min-h-[40px] rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-bold disabled:opacity-35 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={previewIndex >= total - 1 || isLoadingPreview}
                      onClick={() => void loadPreviewPage(Math.min(total - 1, previewIndex + 1))}
                      className="min-h-[40px] rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-bold disabled:opacity-35 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      Next
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
                {activePage && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      const base = (outputName || files[0]?.name || 'Document')
                        .trim()
                        .replace(/\.pdf$/i, '');
                      const imgName = formatNamedOutput(
                        `${base}_Page${activePage.pageNumber}`,
                        'Page',
                        '.jpg'
                      );
                      void saveFile(activePage.blob, imgName, 'image/jpeg').then((res) => {
                        if (res.ok) {
                          setPageSavedNote(
                            res.savedPath
                              ? `Saved page image to ${res.savedPath}`
                              : `Saved ${res.filename || imgName}`
                          );
                        }
                      });
                    }}
                    className="w-full min-h-[42px] rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#F43F5E]" />
                    Save Page {previewIndex + 1} as Image
                  </button>
                )}
                {pageSavedNote && (
                  <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 px-1">
                    {pageSavedNote}
                  </p>
                )}
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}
