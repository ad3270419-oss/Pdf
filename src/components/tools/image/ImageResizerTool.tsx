import React, { useState, useEffect } from 'react';
import { Upload, Download, Lock, Unlock, Sparkles } from 'lucide-react';
import {
  LoadedImageInfo,
  loadImageFile,
  canvasToBlobWithFormat,
  formatBytes,
} from '../../../utils/image/imageUtils';
import { useAppContext } from '../../../context/AppContext';

export default function ImageResizerTool() {
  const { recordExport, hapticTap } = useAppContext();

  const [sourceInfo, setSourceInfo] = useState<LoadedImageInfo | null>(null);
  const [mode, setMode] = useState<'pixels' | 'percent'>('pixels');
  const [width, setWidth] = useState<number>(1080);
  const [height, setHeight] = useState<number>(720);
  const [lockAspect, setLockAspect] = useState<boolean>(true);
  const [percent, setPercent] = useState<number>(75);
  const [resizedBlob, setResizedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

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
      const info = await loadImageFile(new File([blob], 'Frame_1600x1200.png', { type: 'image/png' }));
      setSourceInfo(info);
      setWidth(Math.round(info.width * 0.75));
      setHeight(Math.round(info.height * 0.75));
    }, 'image/png');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const info = await loadImageFile(file);
    setSourceInfo(info);
    setWidth(info.width);
    setHeight(info.height);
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
    const outW = mode === 'percent' ? Math.max(16, Math.round((sourceInfo.width * percent) / 100)) : Math.max(16, width);
    const outH = mode === 'percent' ? Math.max(16, Math.round((sourceInfo.height * percent) / 100)) : Math.max(16, height);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceInfo.img, 0, 0, outW, outH);

    canvasToBlobWithFormat(canvas, 'image/png', 0.92).then((blob) => {
      setResizedBlob(blob);
      const url = URL.createObjectURL(blob);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    });
  }, [sourceInfo, mode, width, height, percent]);

  const effectiveW = mode === 'percent' && sourceInfo ? Math.max(16, Math.round((sourceInfo.width * percent) / 100)) : width;
  const effectiveH = mode === 'percent' && sourceInfo ? Math.max(16, Math.round((sourceInfo.height * percent) / 100)) : height;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 hover:border-[#F43F5E] transition-colors cursor-pointer bg-slate-50/50 dark:bg-[#0B0D12]/50 text-center">
          <Upload className="w-6 h-6 text-[#F43F5E] mb-2" />
          <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full">
            {sourceInfo ? sourceInfo.file.name : 'Choose Image'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {sourceInfo ? `${sourceInfo.width}×${sourceInfo.height} px` : 'Pixels or % scale'}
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
          <button
            type="button"
            onClick={() => {
              const base = sourceInfo.file.name.replace(/\.[^.]+$/, '');
              recordExport({
                blob: resizedBlob,
                filename: `${base}_${effectiveW}x${effectiveH}.png`,
                toolId: 'img-resizer',
                toolTitle: 'Dimension Resizer',
                category: 'image',
              });
            }}
            className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer tabular-nums"
          >
            <Download className="w-4 h-4" />
            Save {effectiveW}×{effectiveH} ({formatBytes(resizedBlob.size)})
          </button>
        )}
      </div>
    </div>
  );
}
