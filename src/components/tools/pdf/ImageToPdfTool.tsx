import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ImageToPdfPageSize,
  ImageToPdfQuality,
  buildImagesToPdf,
  pdfBytesToBlob,
} from '../../../utils/pdf/pdfUtils';
import { renderPdfPagesToImages } from '../../../utils/pdf/pdfEngine';
import { formatBytes } from '../../../utils/image/imageUtils';
import { sanitiseFilename, saveFile, shareFile } from '../../../utils/nativeSave';
import { useAppContext } from '../../../context/AppContext';
import { TargetSizeControl } from '../common/TargetSizeControl';

interface QueuedImage {
  id: string;
  file: File;
  previewUrl: string;
}

interface FinishedPdf {
  blob: Blob;
  filename: string;
  savedPath?: string;
  pageCount: number;
  reachedTarget: boolean;
  pageSize: ImageToPdfPageSize;
  elapsedMs: number;
  previewUrls: string[];
}

const QUALITY_OPTIONS: { id: ImageToPdfQuality; label: string; hint: string }[] = [
  { id: 'small', label: 'Small', hint: 'Smallest file' },
  { id: 'balanced', label: 'Balanced', hint: 'Clear & light' },
  { id: 'high', label: 'High', hint: 'Sharp & light' },
  { id: 'original', label: 'Original', hint: 'No compression' },
];

const PAGE_SIZE_OPTIONS: { id: ImageToPdfPageSize; label: string }[] = [
  { id: 'fit', label: 'Fit Image' },
  { id: 'A4', label: 'A4' },
  { id: 'LETTER', label: 'Letter' },
];

const MAX_SIZE_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'No limit' },
  { value: 200, label: '200 KB' },
  { value: 500, label: '500 KB' },
  { value: 1024, label: '1 MB' },
  { value: 2048, label: '2 MB' },
];

function formatPdfOutputName(rawName: string): string {
  const withoutExt = rawName.trim().replace(/\.pdf$/i, '');
  const cleaned = sanitiseFilename(withoutExt || 'PocketForge_Images');
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

export default function ImageToPdfTool() {
  const { saveAndRecordExport, hapticTap } = useAppContext();

  const [items, setItems] = useState<QueuedImage[]>([]);
  const [outputName, setOutputName] = useState<string>('');
  const [qualityPreset, setQualityPreset] = useState<ImageToPdfQuality>('balanced');
  const [pageSize, setPageSize] = useState<ImageToPdfPageSize>('fit');
  const [targetMaxKb, setTargetMaxKb] = useState<number | null>(null);

  const [isBuilding, setIsBuilding] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState<boolean>(false);
  const [isSavingAgain, setIsSavingAgain] = useState<boolean>(false);
  const [isSavingPageImage, setIsSavingPageImage] = useState<boolean>(false);

  const [finishedPdf, setFinishedPdf] = useState<FinishedPdf | null>(null);
  const [previewPageIndex, setPreviewPageIndex] = useState<number>(0);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerZoomed, setViewerZoomed] = useState<boolean>(false);

  const itemsRef = useRef<QueuedImage[]>([]);
  itemsRef.current = items;
  const viewerIndexRef = useRef<number | null>(null);
  viewerIndexRef.current = viewerIndex;

  useEffect(() => {
    const onAppBack = (e: Event) => {
      if (viewerIndexRef.current !== null) {
        e.preventDefault();
        setViewerIndex(null);
        setViewerZoomed(false);
      }
    };
    window.addEventListener('pocketforge:back', onAppBack);
    return () => {
      window.removeEventListener('pocketforge:back', onAppBack);
      itemsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const clearFinishedPreview = () => {
    setFinishedPdf(null);
    setPreviewPageIndex(0);
    setActionMessage(null);
  };

  const addFiles = (newFiles: File[]) => {
    if (newFiles.length === 0) return;
    setErrorMessage(null);
    const added: QueuedImage[] = newFiles.map((file, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setItems((prev) => {
      if (prev.length === 0 && !outputName.trim()) {
        const base = newFiles[0].name.replace(/\.[^.]+$/, '');
        setOutputName(base || 'PocketForge_Images');
      }
      return [...prev, ...added];
    });
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    addFiles(Array.from(list));
    e.target.value = '';
  };

  const handleLoadSamples = async () => {
    hapticTap();
    setErrorMessage(null);
    const samples: File[] = [];
    const specs = [
      { name: 'Sample_Page_1.jpg', bg: '#0F172A', accent: '#F43F5E', label: 'Page 1 — Cover' },
      { name: 'Sample_Page_2.jpg', bg: '#1E293B', accent: '#38BDF8', label: 'Page 2 — Notes' },
    ];
    for (const s of specs) {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 1050;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, 800, 1050);
      ctx.fillStyle = s.accent;
      ctx.fillRect(72, 96, 120, 16);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 46px sans-serif';
      ctx.fillText(s.label, 72, 500);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '28px sans-serif';
      ctx.fillText('PocketForge Image to PDF', 72, 560);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
      if (blob) {
        samples.push(new File([blob], s.name, { type: 'image/jpeg' }));
      }
    }
    addFiles(samples);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    hapticTap();
    setItems((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeItem = (id: string) => {
    hapticTap();
    setBrokenIds((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setItems((prev) => {
      const found = prev.find((i) => i.id === id);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleCreatePdf = async () => {
    if (items.length === 0) return;
    hapticTap();
    setIsBuilding(true);
    setErrorMessage(null);
    setActionMessage(null);
    setProgressText('Preparing images...');

    const startedAt = performance.now();
    try {
      const filename = formatPdfOutputName(outputName);
      const result = await buildImagesToPdf(
        items.map((i) => i.file),
        {
          qualityPreset,
          pageSize,
          targetMaxKb,
          onProgress: (curr, total) => setProgressText(`Adding image ${curr} of ${total}...`),
        }
      );

      const blob = pdfBytesToBlob(result.bytes);

      setProgressText('Saving PDF to device...');
      const saveResult = await saveAndRecordExport({
        blob,
        filename,
        toolId: 'image-to-pdf',
        toolTitle: 'Image to PDF',
        category: 'pdf',
        forceDownload: true,
      });

      const savedFilename = saveResult.filename || filename;
      const elapsedMs = Math.max(100, Math.round(performance.now() - startedAt));

      setFinishedPdf({
        blob,
        filename: savedFilename,
        savedPath: saveResult.savedPath,
        pageCount: items.length,
        reachedTarget: result.reachedTarget,
        pageSize,
        elapsedMs,
        previewUrls: items.map((i) => i.previewUrl),
      });
      setPreviewPageIndex(0);
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Could not create the PDF from these images.'
      );
    } finally {
      setProgressText(null);
      setIsBuilding(false);
    }
  };

  const handleSharePdf = async () => {
    if (!finishedPdf) return;
    hapticTap();
    setIsSharing(true);
    setActionMessage(null);
    setErrorMessage(null);
    try {
      const res = await shareFile(finishedPdf.blob, finishedPdf.filename);
      if (!res.ok && res.method === 'error') {
        setErrorMessage(res.message || 'Could not open the share menu.');
      }
    } finally {
      setIsSharing(false);
    }
  };

  const handleSaveCopy = async () => {
    if (!finishedPdf) return;
    hapticTap();
    setIsSavingAgain(true);
    setActionMessage(null);
    setErrorMessage(null);
    try {
      const res = await saveAndRecordExport({
        blob: finishedPdf.blob,
        filename: finishedPdf.filename,
        toolId: 'image-to-pdf',
        toolTitle: 'Image to PDF',
        category: 'pdf',
        forceDownload: true,
      });
      if (res.ok) {
        setActionMessage(
          res.savedPath
            ? `Saved another copy to ${res.savedPath}`
            : `Saved ${res.filename || finishedPdf.filename}`
        );
      } else if (res.method === 'error') {
        setErrorMessage(res.message || 'Could not save a copy.');
      }
    } finally {
      setIsSavingAgain(false);
    }
  };

  /* ================= FINISHED PDF PREVIEW VIEW ================= */
  if (finishedPdf) {
    const activePreviewUrl = finishedPdf.previewUrls[previewPageIndex] || null;
    const targetLabel =
      targetMaxKb !== null
        ? MAX_SIZE_OPTIONS.find((o) => o.value === targetMaxKb)?.label || `${targetMaxKb} KB`
        : null;

    return (
      <div className="space-y-4">
        {/* Saved Confirmation Card */}
        <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-2">
          <div className="flex items-start gap-2.5 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">{finishedPdf.filename}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {finishedPdf.pageCount} {finishedPdf.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                  {formatBytes(finishedPdf.blob.size)}
                </span>{' '}
                ·{' '}
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {(finishedPdf.elapsedMs / 1000).toFixed(1)}s
                </span>
              </div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1">
                {finishedPdf.savedPath
                  ? `Saved to ${finishedPdf.savedPath}`
                  : 'Saved to your device Downloads'}
              </div>
            </div>
          </div>

          {targetLabel && !finishedPdf.reachedTarget && (
            <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 rounded-xl px-3 py-2 font-medium">
              Made as small as possible without making pages unreadable, but still slightly above{' '}
              {targetLabel}.
            </div>
          )}
        </div>

        {/* Instant PDF Page Preview */}
        <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase">
              PDF Preview
            </span>
            <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              Page {previewPageIndex + 1} of {finishedPdf.pageCount}
            </span>
          </div>

          <div className="rounded-2xl bg-slate-100 dark:bg-[#0B0D12] p-3 flex items-center justify-center min-h-[260px]">
            {activePreviewUrl ? (
              finishedPdf.pageSize === 'fit' ? (
                <img
                  src={activePreviewUrl}
                  alt={`PDF page ${previewPageIndex + 1}`}
                  className="max-h-[420px] w-auto rounded-lg shadow-md border border-slate-200/80 dark:border-slate-800 bg-white"
                />
              ) : (
                <div
                  className={`max-h-[420px] h-[380px] ${
                    finishedPdf.pageSize === 'LETTER' ? 'aspect-[8.5/11]' : 'aspect-[210/297]'
                  } bg-white rounded-lg shadow-md border border-slate-200/80 dark:border-slate-700 p-3 flex items-center justify-center`}
                >
                  <img
                    src={activePreviewUrl}
                    alt={`PDF page ${previewPageIndex + 1}`}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )
            ) : (
              <div className="text-xs text-slate-400 text-center py-8">
                Preview not available on this device, but your PDF is saved and ready.
              </div>
            )}
          </div>

          {finishedPdf.previewUrls.length > 1 && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={previewPageIndex === 0}
                onClick={() => {
                  hapticTap();
                  setPreviewPageIndex((p) => Math.max(0, p - 1));
                }}
                className="min-h-[42px] rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-35 flex items-center justify-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Previous
              </button>
              <button
                type="button"
                disabled={previewPageIndex >= finishedPdf.previewUrls.length - 1}
                onClick={() => {
                  hapticTap();
                  setPreviewPageIndex((p) =>
                    Math.min(finishedPdf.previewUrls.length - 1, p + 1)
                  );
                }}
                className="min-h-[42px] rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-35 flex items-center justify-center gap-1 cursor-pointer"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={isSavingPageImage}
            onClick={async () => {
              hapticTap();
              const pageNum = previewPageIndex + 1;
              const stem = finishedPdf.filename.replace(/\.pdf$/i, '');
              const imgName = sanitiseFilename(`${stem}_Page${pageNum}.jpg`);
              setErrorMessage(null);
              setActionMessage(null);
              setIsSavingPageImage(true);
              try {
                const pdfFile = new File([finishedPdf.blob], finishedPdf.filename, {
                  type: 'application/pdf',
                });
                const rendered = await renderPdfPagesToImages(pdfFile, {
                  format: 'jpeg',
                  scale: 1.5,
                  quality: 0.9,
                  startPage: pageNum,
                  endPage: pageNum,
                });
                const pageBlob = rendered.pages[0]?.blob;
                if (!pageBlob) throw new Error('Could not export this page as an image.');
                const res = await saveFile(pageBlob, imgName, 'image/jpeg');
                if (res.ok) {
                  setActionMessage(
                    res.savedPath
                      ? `Saved page ${pageNum} image to ${res.savedPath}`
                      : `Saved ${res.filename || imgName}`
                  );
                } else if (res.method === 'error') {
                  setErrorMessage(res.message || 'Could not save page image.');
                }
              } catch (err) {
                setErrorMessage(
                  err instanceof Error && err.message
                    ? err.message
                    : 'Could not save page image.'
                );
              } finally {
                setIsSavingPageImage(false);
              }
            }}
            className="w-full min-h-[42px] rounded-2xl bg-slate-100 dark:bg-slate-800 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#F43F5E]" />
            {isSavingPageImage
              ? `Saving Page ${previewPageIndex + 1}...`
              : `Save Page ${previewPageIndex + 1} as Image`}
          </button>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-500/10 p-3 rounded-2xl">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {actionMessage && (
          <div className="flex items-start gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-bold px-1">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{actionMessage}</span>
          </div>
        )}

        {/* Action Buttons: Share (manual only) + Save Copy + Back to Edit */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isSharing}
            onClick={handleSharePdf}
            className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            {isSharing ? 'Opening Share...' : 'Share PDF'}
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isSavingAgain}
              onClick={handleSaveCopy}
              className="min-h-[46px] rounded-2xl bg-white dark:bg-[#141720] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#F43F5E]" />
              {isSavingAgain ? 'Saving...' : 'Save Copy'}
            </button>

            <button
              type="button"
              onClick={() => {
                hapticTap();
                clearFinishedPreview();
              }}
              className="min-h-[46px] rounded-2xl bg-white dark:bg-[#141720] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Edit Images
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ================= BUILD / REARRANGE VIEW ================= */
  return (
    <div className="space-y-4">
      {/* Add Images Picker */}
      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 hover:border-[#F43F5E] transition-colors cursor-pointer bg-slate-50/50 dark:bg-[#0B0D12]/50 text-center">
          {items.length > 0 ? (
            <FilePlus2 className="w-6 h-6 text-[#F43F5E] mb-2" />
          ) : (
            <Upload className="w-6 h-6 text-[#F43F5E] mb-2" />
          )}
          <span className="text-sm font-bold text-slate-900 dark:text-white">
            {items.length > 0 ? 'Add More Images' : 'Choose Images'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {items.length > 0
              ? `${items.length} ${items.length === 1 ? 'image' : 'images'} ready`
              : 'JPG, PNG, WebP or BMP'}
          </span>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileInput}
            className="hidden"
          />
        </label>

        {items.length === 0 && (
          <button
            type="button"
            onClick={handleLoadSamples}
            className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
            Try with 2 Sample Images
          </button>
        )}
      </div>

      {items.length > 0 && (
        <>
          {/* Rearrange Images List */}
          <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase">
                Page Order
              </span>
              <span className="text-[11px] text-slate-400">Tap page to view</span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item, idx) => (
                <div key={item.id} className="py-2.5 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setViewerZoomed(false);
                      setViewerIndex(idx);
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer active:opacity-80 transition-opacity"
                  >
                    {brokenIds[item.id] ? (
                      <div className="w-12 h-14 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-500 shrink-0">
                        <AlertCircle className="w-5 h-5" />
                      </div>
                    ) : (
                      <div className="relative shrink-0">
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          decoding="async"
                          loading="lazy"
                          onError={() =>
                            setBrokenIds((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-12 h-14 rounded-xl object-cover bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700"
                        />
                        <span className="absolute bottom-1 right-1 w-4 h-4 rounded-md bg-black/65 text-white flex items-center justify-center">
                          <ZoomIn className="w-2.5 h-2.5" />
                        </span>
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-extrabold text-[#F43F5E] uppercase tracking-wider">
                        Page {idx + 1}
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.file.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {formatBytes(item.file.size)}
                        {brokenIds[item.id] && (
                          <span className="ml-1.5 font-sans font-bold text-rose-500">
                            • Preview failed
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`Move page ${idx + 1} up`}
                      onClick={() => moveItem(idx, -1)}
                      className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      aria-label={`Move page ${idx + 1} down`}
                      onClick={() => moveItem(idx, 1)}
                      className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove page ${idx + 1}`}
                      onClick={() => removeItem(item.id)}
                      className="p-2 rounded-xl text-rose-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Convenient Add More Images button right below the list */}
            <label className="mt-1 w-full min-h-[44px] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-[#F43F5E] bg-slate-50/70 dark:bg-[#0B0D12]/60 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <FilePlus2 className="w-4 h-4 text-[#F43F5E]" />
              Add More Images
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileInput}
                className="hidden"
              />
            </label>
          </div>

          {/* File Name, Compression & Size Options */}
          <div className="bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
            {/* Rename PDF */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase px-1">
                PDF File Name
              </label>
              <div className="flex items-center rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 pr-4">
                <input
                  type="text"
                  value={outputName}
                  onChange={(e) => setOutputName(e.target.value)}
                  placeholder="Enter file name"
                  className="flex-1 min-w-0 px-4 py-3 bg-transparent text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
                />
                <span className="text-xs font-mono font-bold text-slate-400 shrink-0">.pdf</span>
              </div>
            </div>

            {/* Quality / Compression */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase px-1">
                Quality &amp; Compression
              </div>
              <div className="grid grid-cols-2 gap-2">
                {QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setQualityPreset(opt.id);
                    }}
                    className={`p-2.5 rounded-2xl text-center cursor-pointer transition-colors ${
                      qualityPreset === opt.id
                        ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div className="text-[10px] opacity-75 mt-0.5 leading-tight">{opt.hint}</div>
                  </button>
                ))}
              </div>
              {qualityPreset === 'original' && targetMaxKb === null && (
                <p className="text-[11px] text-slate-400 px-1 pt-0.5">
                  Keeps exact original image quality (no compression). Output PDF will be close to{' '}
                  {formatBytes(items.reduce((sum, item) => sum + item.file.size, 0))}.
                </p>
              )}
            </div>

            {/* Page Size */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase px-1">
                Page Size
              </div>
              <div className="grid grid-cols-3 gap-2">
                {PAGE_SIZE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setPageSize(opt.id);
                    }}
                    className={`min-h-[42px] rounded-2xl text-xs font-bold cursor-pointer transition-colors ${
                      pageSize === opt.id
                        ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Target Max Size Cap (Presets + Manual Slider + KB/MB Input) */}
            <TargetSizeControl
              label="Target Max Size (Optional)"
              valueKb={targetMaxKb}
              onChangeKb={(next) => {
                hapticTap();
                setTargetMaxKb(next);
              }}
              presets={MAX_SIZE_OPTIONS}
              minKb={20}
              maxKb={Math.max(
                2048,
                Math.ceil(items.reduce((sum, item) => sum + item.file.size, 0) / 1024)
              )}
              allowUnlimited
            />

            {errorMessage && (
              <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-500/10 p-3 rounded-2xl">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="button"
              disabled={isBuilding}
              onClick={handleCreatePdf}
              className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {isBuilding ? progressText || 'Creating PDF...' : 'Create & Save PDF'}
            </button>
          </div>
        </>
      )}

      {/* Full-Screen Page Viewer & Reorder Lightbox */}
      {viewerIndex !== null && items[viewerIndex] && (() => {
        const current = items[viewerIndex];
        return (
          <div className="fixed inset-0 z-50 bg-black/95 text-white flex flex-col">
            {/* Top Bar */}
            <div
              style={{
                paddingTop: 'calc(0.75rem + var(--sat))',
                paddingLeft: 'max(1rem, var(--sal))',
                paddingRight: 'max(1rem, var(--sar))',
              }}
              className="pb-3 flex items-center justify-between gap-3 border-b border-white/10"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold text-[#F43F5E] uppercase tracking-wider">
                  Page {viewerIndex + 1} of {items.length}
                </div>
                <div className="text-xs font-bold text-white truncate">
                  {current.file.name} ·{' '}
                  <span className="font-mono text-white/60">{formatBytes(current.file.size)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setViewerZoomed((z) => !z);
                  }}
                  aria-label={viewerZoomed ? 'Fit image' : 'Zoom in'}
                  className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                >
                  {viewerZoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setViewerIndex(null);
                    setViewerZoomed(false);
                  }}
                  aria-label="Close viewer"
                  className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Image Stage */}
            <div
              className={`flex-1 overflow-auto flex ${
                viewerZoomed ? 'items-start justify-start p-3' : 'items-center justify-center p-4'
              }`}
              onClick={() => {
                if (!viewerZoomed) setViewerZoomed(true);
                else setViewerZoomed(false);
              }}
            >
              <img
                src={current.previewUrl}
                alt={current.file.name}
                className={
                  viewerZoomed
                    ? 'max-w-none w-[200%] h-auto rounded-lg'
                    : 'max-w-full max-h-full object-contain rounded-lg shadow-2xl'
                }
              />
            </div>

            {/* Bottom Controls: Prev/Next + Move Earlier/Later + Add More + Delete */}
            <div
              style={{
                paddingBottom: 'calc(1rem + var(--sab))',
                paddingLeft: 'max(1rem, var(--sal))',
                paddingRight: 'max(1rem, var(--sar))',
              }}
              className="pt-3 border-t border-white/10 space-y-2.5 bg-black/80"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={viewerIndex === 0}
                  onClick={() => {
                    hapticTap();
                    setViewerZoomed(false);
                    setViewerIndex((idx) => (idx !== null ? Math.max(0, idx - 1) : null));
                  }}
                  className="min-h-[42px] rounded-2xl bg-white/10 disabled:opacity-30 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Prev Page
                </button>
                <button
                  type="button"
                  disabled={viewerIndex >= items.length - 1}
                  onClick={() => {
                    hapticTap();
                    setViewerZoomed(false);
                    setViewerIndex((idx) =>
                      idx !== null ? Math.min(items.length - 1, idx + 1) : null
                    );
                  }}
                  className="min-h-[42px] rounded-2xl bg-white/10 disabled:opacity-30 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  Next Page
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={viewerIndex === 0}
                  onClick={() => {
                    moveItem(viewerIndex, -1);
                    setViewerIndex(Math.max(0, viewerIndex - 1));
                  }}
                  className="min-h-[40px] rounded-xl bg-white/10 disabled:opacity-30 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  Up
                </button>
                <button
                  type="button"
                  disabled={viewerIndex >= items.length - 1}
                  onClick={() => {
                    moveItem(viewerIndex, 1);
                    setViewerIndex(Math.min(items.length - 1, viewerIndex + 1));
                  }}
                  className="min-h-[40px] rounded-xl bg-white/10 disabled:opacity-30 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  Down
                </button>
                <label className="min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer">
                  <FilePlus2 className="w-3.5 h-3.5 text-[#F43F5E]" />
                  Add
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileInput}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const nextLen = items.length - 1;
                    removeItem(current.id);
                    setViewerZoomed(false);
                    if (nextLen <= 0) {
                      setViewerIndex(null);
                    } else {
                      setViewerIndex(Math.min(viewerIndex, nextLen - 1));
                    }
                  }}
                  className="min-h-[40px] rounded-xl bg-rose-500/20 text-rose-300 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
