import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Upload } from 'lucide-react';
import { generatePdfFromText, pdfBytesToBlob, TextToPdfConfig } from '../../../utils/pdf/pdfUtils';
import { renderPdfPagesToImages } from '../../../utils/pdf/pdfEngine';
import { saveFile } from '../../../utils/nativeSave';
import { useAppContext } from '../../../context/AppContext';
import {
  OutputFileNameInput,
  SavedExportState,
  SavedSharePanel,
  formatNamedOutput,
} from '../common/SaveActionsBar';

export default function TextToPdfTool() {
  const { settings, saveAndRecordExport, hapticTap } = useAppContext();

  const [config, setConfig] = useState<TextToPdfConfig>({
    title: '',
    bodyText: '',
    fontSize: 12,
    lineSpacing: 1.5,
    pageSize: 'A4',
    margin: 50,
    fontFamily: 'Helvetica',
    includeHeaderFooter: true,
  });
  const [outputName, setOutputName] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [savedExport, setSavedExport] = useState<SavedExportState | null>(null);
  const [previewPages, setPreviewPages] = useState<{ blob: Blob; url: string; pageNumber: number }[]>([]);
  const [previewTotalPages, setPreviewTotalPages] = useState<number>(0);
  const [previewIndex, setPreviewIndex] = useState<number>(0);
  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(false);
  const [pageSavedNote, setPageSavedNote] = useState<string | null>(null);

  const previewPagesRef = useRef<{ blob: Blob; url: string; pageNumber: number }[]>([]);
  previewPagesRef.current = previewPages;

  useEffect(() => {
    return () => {
      previewPagesRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, []);

  const clearPreview = () => {
    setPreviewPages((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.url));
      return [];
    });
    setPreviewTotalPages(0);
    setPreviewIndex(0);
    setPageSavedNote(null);
  };

  const handleTxtUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const base = file.name.replace(/\.[^.]+$/, '');
    setConfig((prev) => ({
      ...prev,
      title: base,
      bodyText: text,
    }));
    setOutputName(base);
    setSavedExport(null);
    clearPreview();
  };

  const loadPreviewPage = async (targetIdx: number, pdfBlob: Blob, pdfName: string) => {
    const targetPage = targetIdx + 1;
    setPageSavedNote(null);
    setPreviewIndex(targetIdx);
    if (previewPagesRef.current.some((p) => p.pageNumber === targetPage)) return;
    setIsLoadingPreview(true);
    try {
      const rendered = await renderPdfPagesToImages(
        new File([pdfBlob], pdfName, { type: 'application/pdf' }),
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

  const handleGenerate = async () => {
    if (!config.bodyText.trim()) return;
    hapticTap();
    setIsGenerating(true);
    setSavedExport(null);
    clearPreview();

    try {
      const pdfBytes = await generatePdfFromText({
        ...config,
        author: settings.defaultAuthor,
      });
      const blob = pdfBytesToBlob(pdfBytes);
      const filename = formatNamedOutput(
        outputName || config.title,
        'PocketForge_Notes',
        '.pdf'
      );
      const saveRes = await saveAndRecordExport({
        blob,
        filename,
        toolId: 'pdf-text-to-pdf',
        toolTitle: 'Text to PDF',
        category: 'pdf',
        forceDownload: true,
      });
      const finalName = saveRes.filename || filename;
      setSavedExport({
        blob,
        filename: finalName,
        savedPath: saveRes.savedPath,
      });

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
        // Skip preview gracefully if memory is low
      }
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <input
            type="text"
            value={config.title}
            onChange={(e) => {
              const nextTitle = e.target.value;
              setConfig((prev) => ({ ...prev, title: nextTitle }));
              if (!outputName || outputName === config.title) {
                setOutputName(nextTitle);
              }
            }}
            placeholder="Document title"
            className="flex-1 px-4 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <label className="px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer shrink-0">
            <Upload className="w-3.5 h-3.5 text-[#F43F5E]" />
            <span>.TXT</span>
            <input
              type="file"
              accept=".txt,text/plain,.md"
              onChange={handleTxtUpload}
              className="hidden"
            />
          </label>
        </div>

        <textarea
          rows={9}
          value={config.bodyText}
          onChange={(e) => setConfig((prev) => ({ ...prev, bodyText: e.target.value }))}
          placeholder="Write or paste text..."
          className="w-full p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-800/60 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 leading-relaxed focus:outline-none resize-none"
        />
      </div>

      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
        <OutputFileNameInput
          value={outputName}
          onChange={setOutputName}
          extension=".pdf"
          label="PDF File Name"
          placeholder="My_Notes"
        />

        <div className="grid grid-cols-2 gap-2.5">
          <select
            value={config.fontFamily}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                fontFamily: e.target.value as TextToPdfConfig['fontFamily'],
              }))
            }
            aria-label="Font family"
            className="px-3.5 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="Helvetica">Helvetica</option>
            <option value="TimesRoman">Times Roman</option>
            <option value="Courier">Courier Mono</option>
          </select>

          <select
            value={config.pageSize}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                pageSize: e.target.value as TextToPdfConfig['pageSize'],
              }))
            }
            aria-label="Page size"
            className="px-3.5 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="A4">A4 Page</option>
            <option value="LETTER">US Letter</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 px-1">
          <span className="text-xs font-bold text-slate-500">Font Size</span>
          <input
            type="range"
            min={9}
            max={20}
            value={config.fontSize}
            onChange={(e) => setConfig((prev) => ({ ...prev, fontSize: Number(e.target.value) }))}
            className="flex-1 accent-[#F43F5E] cursor-pointer"
          />
          <span className="text-xs font-mono font-bold tabular-nums w-9 text-right">
            {config.fontSize}pt
          </span>
        </div>

        <button
          type="button"
          disabled={isGenerating || !config.bodyText.trim()}
          onClick={handleGenerate}
          className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer disabled:opacity-40"
        >
          <Download className="w-4 h-4" />
          {isGenerating ? 'Creating PDF...' : 'Create & Save PDF'}
        </button>

        <SavedSharePanel saved={savedExport} />
      </div>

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
                {total > 1 && savedExport && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={previewIndex === 0 || isLoadingPreview}
                      onClick={() =>
                        void loadPreviewPage(
                          Math.max(0, previewIndex - 1),
                          savedExport.blob,
                          savedExport.filename
                        )
                      }
                      className="min-h-[40px] rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-bold disabled:opacity-35 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={previewIndex >= total - 1 || isLoadingPreview}
                      onClick={() =>
                        void loadPreviewPage(
                          Math.min(total - 1, previewIndex + 1),
                          savedExport.blob,
                          savedExport.filename
                        )
                      }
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
                      const base = (outputName || config.title || 'PocketForge_Notes')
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
