import React, { useState } from 'react';
import { Upload, Download } from 'lucide-react';
import { generatePdfFromText, pdfBytesToBlob, TextToPdfConfig } from '../../../utils/pdf/pdfUtils';
import { useAppContext } from '../../../context/AppContext';

export default function TextToPdfTool() {
  const { settings, recordExport } = useAppContext();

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
  const [isGenerating, setIsGenerating] = useState(false);

  const handleTxtUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setConfig((prev) => ({
      ...prev,
      title: file.name.replace(/\.[^.]+$/, ''),
      bodyText: text,
    }));
  };

  const handleGenerate = async () => {
    if (!config.bodyText.trim()) return;
    setIsGenerating(true);
    try {
      const pdfBytes = await generatePdfFromText({
        ...config,
        author: settings.defaultAuthor,
      });
      const blob = pdfBytesToBlob(pdfBytes);
      const safeName = (config.title.trim() || 'Notes').replace(/[^a-zA-Z0-9_-]+/g, '_');
      recordExport({
        blob,
        filename: `${safeName}.pdf`,
        toolId: 'pdf-text-to-pdf',
        toolTitle: 'Text to PDF',
        category: 'pdf',
      });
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
            onChange={(e) => setConfig((prev) => ({ ...prev, title: e.target.value }))}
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
          {isGenerating ? 'Creating PDF...' : 'Save PDF'}
        </button>
      </div>
    </div>
  );
}
