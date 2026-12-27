import React, { useState } from 'react';
import JSZip from 'jszip';
import { Upload, FolderArchive, Sparkles, Trash2, ArrowUp, ArrowDown, Download } from 'lucide-react';
import { useAppContext } from '../../../context/AppContext';
import { formatBytes } from '../../../utils/image/imageUtils';
import { saveFile } from '../../../utils/nativeSave';
import {
  OutputFileNameInput,
  SavedExportState,
  SavedSharePanel,
  formatNamedOutput,
} from '../common/SaveActionsBar';

interface QueuedImageFile {
  id: string;
  file: File;
  ext: string;
}

export default function BulkRenameTool() {
  const { saveAndRecordExport, hapticTap } = useAppContext();

  const [items, setItems] = useState<QueuedImageFile[]>([]);
  const [prefix, setPrefix] = useState<string>('Scan');
  const [zipName, setZipName] = useState<string>('');
  const [startNumber, setStartNumber] = useState<number>(1);
  const [zeroPadding, setZeroPadding] = useState<number>(2);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedExport, setSavedExport] = useState<SavedExportState | null>(null);

  const loadSampleBatch = () => {
    hapticTap();
    setSavedExport(null);
    setErrorMessage(null);
    const mockNames = ['IMG_001.jpg', 'IMG_002.jpg', 'DSC_048.png', 'Shot_19.webp'];
    const generated: QueuedImageFile[] = mockNames.map((name, idx) => {
      const canvas = document.createElement('canvas');
      canvas.width = 360;
      canvas.height = 240;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = idx % 2 === 0 ? '#0F172A' : '#F43F5E';
      ctx.fillRect(0, 0, 360, 240);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(`Image #${idx + 1}`, 110, 130);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      canvas.width = 0;
      canvas.height = 0;
      const byteStr = atob(dataUrl.split(',')[1]);
      const arr = new Uint8Array(byteStr.length);
      for (let i = 0; i < byteStr.length; i++) arr[i] = byteStr.charCodeAt(i);
      const ext = name.split('.').pop() || 'jpg';
      return {
        id: `${Date.now()}_${idx}`,
        file: new File([arr], name, { type: 'image/jpeg' }),
        ext,
      };
    });
    setItems(generated);
  };

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setSavedExport(null);
    setErrorMessage(null);
    const added: QueuedImageFile[] = Array.from(fileList).map((file, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      file,
      ext: file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'jpg',
    }));
    setItems((prev) => [...prev, ...added]);
    e.target.value = '';
  };

  const formatTargetFilename = (index: number, ext: string) => {
    const seq = String(startNumber + index).padStart(zeroPadding, '0');
    return `${prefix.trim() || 'Scan'}_${seq}.${ext}`;
  };

  const moveItem = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setItems(copy);
  };

  const handleExportZip = async () => {
    if (items.length === 0) return;
    hapticTap();
    setIsExporting(true);
    setErrorMessage(null);
    setSavedExport(null);
    try {
      const zip = new JSZip();
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        try {
          zip.file(formatTargetFilename(i, item.ext), await item.file.arrayBuffer());
        } catch {
          throw new Error(`Could not read "${item.file.name}". Try removing it or picking it again.`);
        }
      }
      // Images are already compressed — STORE is ~10x faster with virtually identical ZIP size
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const filename = formatNamedOutput(
        zipName || `${prefix.trim() || 'Scan'}_Batch`,
        'PocketForge_Batch',
        '.zip'
      );
      const saveRes = await saveAndRecordExport({
        blob: zipBlob,
        filename,
        toolId: 'img-bulkrename',
        toolTitle: 'Bulk Renamer',
        category: 'image',
        forceDownload: true,
      });
      setSavedExport({
        blob: zipBlob,
        filename: saveRes.filename || filename,
        savedPath: saveRes.savedPath,
        note: `Packed ${items.length} renamed image(s).`,
        folderCategory: 'image',
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message ? err.message : 'Could not create ZIP archive.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMessage && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-4 py-3 text-xs font-bold text-rose-600 dark:text-rose-400">
          {errorMessage}
        </div>
      )}
      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 hover:border-[#F43F5E] transition-colors cursor-pointer bg-slate-50/50 dark:bg-[#0B0D12]/50 text-center">
          <Upload className="w-6 h-6 text-[#F43F5E] mb-2" />
          <span className="text-sm font-bold text-slate-900 dark:text-white">
            {items.length > 0 ? `${items.length} images queued` : 'Select Multiple Images'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5">Batch rename &amp; export ZIP</span>
          <input type="file" accept="image/*" multiple onChange={handleFilesSelected} className="hidden" />
        </label>

        {items.length === 0 && (
          <button
            type="button"
            onClick={loadSampleBatch}
            className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
            Try 4 Sample Images
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
        <div className="grid grid-cols-3 gap-2.5">
          <input
            type="text"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
            placeholder="Prefix"
            className="px-3.5 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-xs font-bold text-slate-900 dark:text-white"
          />
          <input
            type="number"
            min={0}
            value={startNumber}
            onChange={(e) => setStartNumber(Math.max(0, Number(e.target.value)))}
            aria-label="Start index"
            className="px-3.5 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-xs font-mono font-bold tabular-nums"
          />
          <select
            value={zeroPadding}
            onChange={(e) => setZeroPadding(Number(e.target.value))}
            aria-label="Padding digits"
            className="px-3 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-xs font-mono font-bold"
          >
            <option value={2}>01, 02</option>
            <option value={3}>001, 002</option>
            <option value={1}>1, 2</option>
          </select>
        </div>

        {items.length > 0 && (
          <>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
              {items.map((item, idx) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-slate-400 truncate">
                      {item.file.name} · {formatBytes(item.file.size)}
                    </div>
                    <div className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate tabular-nums">
                      → {formatTargetFilename(idx, item.ext)}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Save ${formatTargetFilename(idx, item.ext)}`}
                      onClick={() => {
                        hapticTap();
                        const targetName = formatTargetFilename(idx, item.ext);
                        void saveFile(item.file, targetName, item.file.type || undefined).then(
                          (res) => {
                            if (res.ok) {
                              setSavedExport({
                                blob: item.file,
                                filename: res.filename || targetName,
                                savedPath: res.savedPath,
                              });
                            }
                          }
                        );
                      }}
                      className="p-2 rounded-xl text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setItems((p) => p.filter((x) => x.id !== item.id))}
                      className="p-2 rounded-xl text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <OutputFileNameInput
              value={zipName}
              onChange={setZipName}
              extension=".zip"
              label="ZIP File Name"
              placeholder={`${prefix.trim() || 'Scan'}_Batch`}
            />

            <button
              type="button"
              disabled={isExporting}
              onClick={handleExportZip}
              className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer"
            >
              <FolderArchive className="w-4 h-4" />
              {isExporting ? 'Zipping...' : `Save ${items.length} Files (.ZIP)`}
            </button>

            <SavedSharePanel saved={savedExport} />
          </>
        )}
      </div>
    </div>
  );
}
