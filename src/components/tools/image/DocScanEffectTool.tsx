import React, { useState, useEffect } from 'react';
import { Upload, Download, Sparkles } from 'lucide-react';
import {
  LoadedImageInfo,
  loadImageFile,
  applyDocScannerEffect,
  canvasToBlobWithFormat,
  formatBytes,
  DocScanOptions,
} from '../../../utils/image/imageUtils';
import {
  isNativeAndroidImageAvailable,
  scanDocumentNative,
} from '../../../utils/image/nativeImage';
import { useAppContext } from '../../../context/AppContext';
import {
  OutputFileNameInput,
  SavedExportState,
  SavedSharePanel,
  formatNamedOutput,
} from '../common/SaveActionsBar';

export default function DocScanEffectTool() {
  const { saveAndRecordExport, hapticTap } = useAppContext();

  const [sourceInfo, setSourceInfo] = useState<LoadedImageInfo | null>(null);
  const [outputName, setOutputName] = useState<string>('');
  const [quality, setQuality] = useState<number>(85);
  const [options, setOptions] = useState<DocScanOptions>({
    mode: 'bw-threshold',
    contrast: 55,
    threshold: 165,
    brightness: 10,
  });
  const [scannedBlob, setScannedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedExport, setSavedExport] = useState<SavedExportState | null>(null);

  const loadSampleReceipt = () => {
    hapticTap();
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 960;
    const ctx = canvas.getContext('2d')!;
    const paperGrad = ctx.createLinearGradient(0, 0, 760, 960);
    paperGrad.addColorStop(0, '#E7E2D8');
    paperGrad.addColorStop(1, '#B8B2A6');
    ctx.fillStyle = paperGrad;
    ctx.fillRect(0, 0, 760, 960);

    ctx.fillStyle = '#27272A';
    ctx.font = 'bold 34px "JetBrains Mono", monospace';
    ctx.fillText('RECEIPT #409', 64, 120);
    ctx.font = '22px "JetBrains Mono", monospace';
    ctx.fillText('PocketForge Local Scan Test', 64, 180);
    ctx.fillText('------------------------------------', 64, 230);
    ctx.fillText('Optical B&W Filter           $0.00', 64, 300);
    ctx.fillText('Shadow Removal               $0.00', 64, 360);
    ctx.fillText('Offline Export               $0.00', 64, 420);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        const info = await loadImageFile(new File([blob], 'Receipt.jpg', { type: 'image/jpeg' }));
        setSourceInfo(info);
        setOutputName('Receipt_Scan');
        setSavedExport(null);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Could not load sample photo.');
      }
    }, 'image/jpeg');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    try {
      const info = await loadImageFile(file);
      setSourceInfo(info);
      setOutputName(`${file.name.replace(/\.[^.]+$/, '')}_Scan`);
      setSavedExport(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not open this image.');
    }
    e.target.value = '';
  };

  useEffect(() => {
    if (!sourceInfo) return;
    let cancelled = false;
    setSavedExport(null);
    const timer = setTimeout(async () => {
      if (isNativeAndroidImageAvailable()) {
        try {
          const nativeRes = await scanDocumentNative(sourceInfo.file, {
            mode: options.mode,
            contrast: options.contrast,
            threshold: options.threshold,
            brightness: options.brightness,
            maxSide: 2048,
            quality,
          });
          if (cancelled) return;
          setScannedBlob(nativeRes.blob);
          const url = URL.createObjectURL(nativeRes.blob);
          setPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
          return;
        } catch {
          // Fall through cleanly to WebView scanner
        }
      }

      if (cancelled) return;
      try {
        const outCanvas = applyDocScannerEffect(sourceInfo.img, options);
        canvasToBlobWithFormat(outCanvas, 'image/jpeg', quality / 100)
          .then((blob) => {
            outCanvas.width = 0;
            outCanvas.height = 0;
            if (cancelled) return;
            setScannedBlob(blob);
            const url = URL.createObjectURL(blob);
            setPreviewUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return url;
            });
          })
          .catch((err) => {
            outCanvas.width = 0;
            outCanvas.height = 0;
            if (!cancelled) {
              setErrorMessage(err instanceof Error ? err.message : 'Could not process scan.');
            }
          });
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : 'Could not process scan.');
        }
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sourceInfo, options, quality]);

  const handleSave = async () => {
    if (!sourceInfo || !scannedBlob) return;
    const base = sourceInfo.file.name.replace(/\.[^.]+$/, '');
    const filename = formatNamedOutput(outputName, `${base}_Scan`, '.jpg');
    const saveRes = await saveAndRecordExport({
      blob: scannedBlob,
      filename,
      toolId: 'img-docscan',
      toolTitle: 'Document Scanner',
      category: 'image',
      forceDownload: true,
    });
    setSavedExport({
      blob: scannedBlob,
      filename: saveRes.filename || filename,
      savedPath: saveRes.savedPath,
      note: `${formatBytes(sourceInfo.sizeBytes)} → ${formatBytes(scannedBlob.size)}.`,
    });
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
          <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full">
            {sourceInfo ? sourceInfo.file.name : 'Choose Document Photo'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {sourceInfo ? `Original ${formatBytes(sourceInfo.sizeBytes)}` : 'Receipts, pages, whiteboards'}
          </span>
          <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
        </label>

        {!sourceInfo && (
          <button
            type="button"
            onClick={loadSampleReceipt}
            className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
            Try Sample Receipt
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'bw-threshold', label: 'Crisp B&W' },
            { id: 'grayscale-crisp', label: 'Grayscale' },
            { id: 'magic-color', label: 'Color' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setOptions((p) => ({ ...p, mode: m.id as DocScanOptions['mode'] }))}
              className={`min-h-[42px] rounded-2xl text-xs font-bold cursor-pointer ${
                options.mode === m.id
                  ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-slate-500 w-16">Whiten</span>
            <input
              type="range"
              min={90}
              max={220}
              value={options.threshold}
              onChange={(e) => setOptions((p) => ({ ...p, threshold: Number(e.target.value) }))}
              className="flex-1 accent-[#F43F5E] cursor-pointer"
            />
            <span className="text-xs font-mono font-bold tabular-nums w-8 text-right">
              {options.threshold}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-slate-500 w-16">Contrast</span>
            <input
              type="range"
              min={10}
              max={95}
              value={options.contrast}
              onChange={(e) => setOptions((p) => ({ ...p, contrast: Number(e.target.value) }))}
              className="flex-1 accent-[#F43F5E] cursor-pointer"
            />
            <span className="text-xs font-mono font-bold tabular-nums w-8 text-right">
              {options.contrast}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-slate-500 w-16">Quality</span>
            <input
              type="range"
              min={30}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="flex-1 accent-[#F43F5E] cursor-pointer"
            />
            <span className="text-xs font-mono font-bold tabular-nums w-10 text-right">
              {quality}%
            </span>
          </div>
        </div>

        {sourceInfo && scannedBlob && (
          <div className="flex items-center justify-between text-xs font-mono bg-slate-50 dark:bg-[#0B0D12] px-4 py-3 rounded-2xl tabular-nums">
            <span className="text-slate-500">{formatBytes(sourceInfo.sizeBytes)}</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              → {formatBytes(scannedBlob.size)}
            </span>
            <span className="text-slate-400 uppercase">JPG</span>
          </div>
        )}

        {previewUrl && (
          <div className="rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#0B0D12] max-h-64 flex items-center justify-center p-2">
            <img
              src={previewUrl}
              alt="Scanned document"
              referrerPolicy="no-referrer"
              className="max-h-60 w-auto object-contain rounded-lg"
            />
          </div>
        )}

        {sourceInfo && scannedBlob && (
          <>
            <OutputFileNameInput
              value={outputName}
              onChange={setOutputName}
              extension=".jpg"
              label="Output File Name"
              placeholder="Enter file name"
            />

            <button
              type="button"
              onClick={handleSave}
              className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer tabular-nums"
            >
              <Download className="w-4 h-4" />
              Save Scan ({formatBytes(scannedBlob.size)})
            </button>

            <SavedSharePanel saved={savedExport} />
          </>
        )}
      </div>
    </div>
  );
}
