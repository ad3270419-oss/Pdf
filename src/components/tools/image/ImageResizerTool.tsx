import React, { useState, useEffect } from 'react';
import { Upload, Download, Lock, Unlock, Sparkles } from 'lucide-react';
import {
  ImageOutputFormat,
  LoadedImageInfo,
  loadImageFile,
  canvasToBlobWithFormat,
  formatBytes,
} from '../../../utils/image/imageUtils';
import {
  isNativeAndroidImageAvailable,
  processImageNative,
} from '../../../utils/image/nativeImage';
import { useAppContext } from '../../../context/AppContext';
import {
  OutputFileNameInput,
  SavedExportState,
  SavedSharePanel,
  formatNamedOutput,
} from '../common/SaveActionsBar';

const OUTPUT_FORMATS: { label: string; ext: string; mime: ImageOutputFormat }[] = [
  { label: 'JPG', ext: '.jpg', mime: 'image/jpeg' },
  { label: 'PNG', ext: '.png', mime: 'image/png' },
  { label: 'WEBP', ext: '.webp', mime: 'image/webp' },
];

export default function ImageResizerTool() {
  const { saveAndRecordExport, hapticTap } = useAppContext();

  const [sourceInfo, setSourceInfo] = useState<LoadedImageInfo | null>(null);
  const [outputName, setOutputName] = useState<string>('');
  const [mode, setMode] = useState<'pixels' | 'percent'>('pixels');
  const [width, setWidth] = useState<number>(1080);
  const [height, setHeight] = useState<number>(720);
  const [lockAspect, setLockAspect] = useState<boolean>(true);
  const [percent, setPercent] = useState<number>(75);
  const [outputFormat, setOutputFormat] = useState<ImageOutputFormat>('image/jpeg');
  const [quality, setQuality] = useState<number>(85);
  const [resizedBlob, setResizedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedExport, setSavedExport] = useState<SavedExportState | null>(null);

  const loadSampleImage = () => {
    hapticTap();
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, 1600, 1200);
    ctx.fillStyle = '#F43F5E';
    ctx.fillRect(100, 100, 1400, 1000);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 64px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('1600 × 1200', 560, 620);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        const info = await loadImageFile(new File([blob], 'Frame_1600x1200.png', { type: 'image/png' }));
        setSourceInfo(info);
        setOutputName('Frame_Resized');
        setWidth(Math.round(info.width * 0.75));
        setHeight(Math.round(info.height * 0.75));
        setSavedExport(null);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Could not load sample image.');
      }
    }, 'image/png');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    try {
      const info = await loadImageFile(file);
      setSourceInfo(info);
      setOutputName(`${file.name.replace(/\.[^.]+$/, '')}_Resized`);
      setWidth(info.width);
      setHeight(info.height);
      setSavedExport(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not open this image.');
    }
    e.target.value = '';
  };

  const handleWidthChange = (nextW: number) => {
    const safeW = Math.max(16, Math.min(8000, nextW || 16));
    setWidth(safeW);
    if (lockAspect && sourceInfo) {
      setHeight(Math.max(16, Math.round(safeW * (sourceInfo.height / sourceInfo.width))));
    }
  };

  const handleHeightChange = (nextH: number) => {
    const safeH = Math.max(16, Math.min(8000, nextH || 16));
    setHeight(safeH);
    if (lockAspect && sourceInfo) {
      setWidth(Math.max(16, Math.round(safeH * (sourceInfo.width / sourceInfo.height))));
    }
  };

  const applyPercent = (pct: number) => {
    setMode('percent');
    setPercent(pct);
    if (sourceInfo) {
      setWidth(Math.max(16, Math.round((sourceInfo.width * pct) / 100)));
      setHeight(Math.max(16, Math.round((sourceInfo.height * pct) / 100)));
    }
  };

  useEffect(() => {
    if (!sourceInfo) return;
    let cancelled = false;
    setSavedExport(null);
    const timer = setTimeout(async () => {
      const outW =
        mode === 'percent' ? Math.max(16, Math.round((sourceInfo.width * percent) / 100)) : Math.max(16, width);
      const outH =
        mode === 'percent' ? Math.max(16, Math.round((sourceInfo.height * percent) / 100)) : Math.max(16, height);

      if (isNativeAndroidImageAvailable() && outputFormat !== 'image/bmp') {
        try {
          const nativeFmt =
            outputFormat === 'image/png'
              ? 'png'
              : outputFormat === 'image/webp'
                ? 'webp'
                : 'jpeg';
          const nativeRes = await processImageNative(sourceInfo.file, {
            format: nativeFmt,
            targetWidth: outW,
            targetHeight: outH,
            quality,
          });
          if (cancelled) return;
          setResizedBlob(nativeRes.blob);
          const url = URL.createObjectURL(nativeRes.blob);
          setPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
          return;
        } catch {
          // Fall through cleanly to WebView resizer
        }
      }

      if (cancelled) return;
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setErrorMessage('Could not resize this image on device.');
        return;
      }
      if (outputFormat === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'medium';
      ctx.drawImage(sourceInfo.img, 0, 0, outW, outH);

      canvasToBlobWithFormat(canvas, outputFormat, quality / 100)
        .then((blob) => {
          canvas.width = 0;
          canvas.height = 0;
          if (cancelled) return;
          setResizedBlob(blob);
          const url = URL.createObjectURL(blob);
          setPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
        })
        .catch((err) => {
          canvas.width = 0;
          canvas.height = 0;
          if (!cancelled) {
            setErrorMessage(err instanceof Error ? err.message : 'Could not resize image.');
          }
        });
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sourceInfo, mode, width, height, percent, outputFormat, quality]);

  const effectiveW =
    mode === 'percent' && sourceInfo ? Math.max(16, Math.round((sourceInfo.width * percent) / 100)) : width;
  const effectiveH =
    mode === 'percent' && sourceInfo ? Math.max(16, Math.round((sourceInfo.height * percent) / 100)) : height;
  const selectedFmt = OUTPUT_FORMATS.find((f) => f.mime === outputFormat) || OUTPUT_FORMATS[0];
  const supportsQuality = outputFormat !== 'image/png';

  const handleSave = async () => {
    if (!sourceInfo || !resizedBlob) return;
    const base = sourceInfo.file.name.replace(/\.[^.]+$/, '');
    const filename = formatNamedOutput(
      outputName,
      `${base}_${effectiveW}x${effectiveH}`,
      selectedFmt.ext
    );
    const saveRes = await saveAndRecordExport({
      blob: resizedBlob,
      filename,
      toolId: 'img-resizer',
      toolTitle: 'Dimension Resizer',
      category: 'image',
      forceDownload: true,
    });
    setSavedExport({
      blob: resizedBlob,
      filename: saveRes.filename || filename,
      savedPath: saveRes.savedPath,
      note: `${formatBytes(sourceInfo.sizeBytes)} → ${formatBytes(resizedBlob.size)} (${effectiveW}×${effectiveH}).`,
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
            {sourceInfo ? sourceInfo.file.name : 'Choose Image'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {sourceInfo ? `${sourceInfo.width}×${sourceInfo.height} px · ${formatBytes(sourceInfo.sizeBytes)}` : 'Pixels or % scale'}
          </span>
          <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
        </label>

        {!sourceInfo && (
          <button
            type="button"
            onClick={loadSampleImage}
            className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
            Try Sample Image
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
          <button
            type="button"
            onClick={() => setMode('pixels')}
            className={`min-h-[38px] rounded-xl text-xs font-bold cursor-pointer ${
              mode === 'pixels' ? 'bg-white dark:bg-[#0B0D12] text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
            }`}
          >
            Pixels
          </button>
          <button
            type="button"
            onClick={() => setMode('percent')}
            className={`min-h-[38px] rounded-xl text-xs font-bold cursor-pointer ${
              mode === 'percent' ? 'bg-white dark:bg-[#0B0D12] text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
            }`}
          >
            Percentage
          </button>
        </div>

        {mode === 'pixels' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min={16}
                max={8000}
                value={width}
                onChange={(e) => handleWidthChange(Number(e.target.value))}
                aria-label="Width in pixels"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-mono font-bold tabular-nums"
              />
              <input
                type="number"
                min={16}
                max={8000}
                value={height}
                onChange={(e) => handleHeightChange(Number(e.target.value))}
                aria-label="Height in pixels"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-mono font-bold tabular-nums"
              />
            </div>

            <button
              type="button"
              onClick={() => setLockAspect((p) => !p)}
              className="w-full min-h-[42px] px-4 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {lockAspect ? <Lock className="w-3.5 h-3.5 text-[#F43F5E]" /> : <Unlock className="w-3.5 h-3.5" />}
                Aspect Ratio
              </span>
              <span>{lockAspect ? 'Locked' : 'Free'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {[25, 50, 75].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => applyPercent(pct)}
                  className={`min-h-[42px] rounded-2xl text-xs font-bold tabular-nums cursor-pointer ${
                    percent === pct
                      ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={10}
                max={200}
                value={percent}
                onChange={(e) => applyPercent(Number(e.target.value))}
                className="flex-1 accent-[#F43F5E] cursor-pointer"
              />
              <span className="text-xs font-mono font-bold tabular-nums w-10 text-right">{percent}%</span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          {OUTPUT_FORMATS.map((fmt) => (
            <button
              key={fmt.mime}
              type="button"
              onClick={() => setOutputFormat(fmt.mime)}
              className={`min-h-[40px] rounded-2xl text-xs font-bold cursor-pointer ${
                outputFormat === fmt.mime
                  ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {fmt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs font-bold text-slate-500">Quality</span>
          <input
            type="range"
            min={20}
            max={100}
            disabled={!supportsQuality}
            value={supportsQuality ? quality : 100}
            onChange={(e) => setQuality(Number(e.target.value))}
            className="flex-1 accent-[#F43F5E] cursor-pointer disabled:opacity-40"
          />
          <span className="text-xs font-mono font-bold tabular-nums w-10 text-right">
            {supportsQuality ? `${quality}%` : '100%'}
          </span>
        </div>

        {sourceInfo && resizedBlob && (
          <div className="flex items-center justify-between text-xs font-mono bg-slate-50 dark:bg-[#0B0D12] px-4 py-3 rounded-2xl tabular-nums">
            <span className="text-slate-500">{formatBytes(sourceInfo.sizeBytes)}</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              → {formatBytes(resizedBlob.size)}
            </span>
            <span className="text-slate-400">
              {effectiveW}×{effectiveH}
            </span>
          </div>
        )}

        {previewUrl && (
          <div className="rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#0B0D12] max-h-52 flex items-center justify-center p-2">
            <img
              src={previewUrl}
              alt="Resized preview"
              referrerPolicy="no-referrer"
              className="max-h-48 w-auto object-contain rounded-xl"
            />
          </div>
        )}

        {sourceInfo && resizedBlob && (
          <>
            <OutputFileNameInput
              value={outputName}
              onChange={setOutputName}
              extension={selectedFmt.ext}
              label="Output File Name"
              placeholder="Enter file name"
            />

            <button
              type="button"
              onClick={handleSave}
              className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer tabular-nums"
            >
              <Download className="w-4 h-4" />
              Save {effectiveW}×{effectiveH} ({formatBytes(resizedBlob.size)})
            </button>

            <SavedSharePanel saved={savedExport} />
          </>
        )}
      </div>
    </div>
  );
}
