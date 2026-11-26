import React, { useState, useEffect } from 'react';
import { Upload, Download, Sparkles } from 'lucide-react';
import {
  LoadedImageInfo,
  loadImageFile,
  canvasToBlobWithFormat,
  formatBytes,
} from '../../../utils/image/imageUtils';
import { useAppContext } from '../../../context/AppContext';

interface AspectPreset {
  id: string;
  label: string;
  ratio: number | null;
}

const ASPECT_PRESETS: AspectPreset[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: 'passport', label: 'Passport', ratio: 35 / 45 },
];

export default function ImageCropTool() {
  const { recordExport, hapticTap } = useAppContext();

  const [sourceInfo, setSourceInfo] = useState<LoadedImageInfo | null>(null);
  const [presetId, setPresetId] = useState<string>('passport');
  const [cropX, setCropX] = useState<number>(15);
  const [cropY, setCropY] = useState<number>(10);
  const [cropW, setCropW] = useState<number>(70);
  const [cropH, setCropH] = useState<number>(80);
  const [croppedBlob, setCroppedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const loadSampleImage = () => {
    hapticTap();
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 1000;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, 0, 1000, 1000);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(500, 380, 145, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(270, 560, 460, 360, 140);
    ctx.fill();

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      setSourceInfo(await loadImageFile(new File([blob], 'Portrait.png', { type: 'image/png' })));
    }, 'image/png');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceInfo(await loadImageFile(file));
  };

  const applyPreset = (preset: AspectPreset) => {
    setPresetId(preset.id);
    if (!sourceInfo || !preset.ratio) return;
    const imgRatio = sourceInfo.width / sourceInfo.height;
    const targetRatio = preset.ratio;
    let newW = 80;
    let newH = 80;
    if (targetRatio > imgRatio) {
      newW = 84;
      newH = Math.min(96, Math.round((newW * imgRatio) / targetRatio));
    } else {
      newH = 84;
      newW = Math.min(96, Math.round((newH * targetRatio) / imgRatio));
    }
    setCropW(newW);
    setCropH(newH);
    setCropX(Math.round((100 - newW) / 2));
    setCropY(Math.round((100 - newH) / 2));
  };

  useEffect(() => {
    if (!sourceInfo) return;
    const preset = ASPECT_PRESETS.find((p) => p.id === presetId);
    if (preset?.ratio) applyPreset(preset);
  }, [sourceInfo]);

  useEffect(() => {
    if (!sourceInfo) return;
    const sx = Math.round((cropX / 100) * sourceInfo.width);
    const sy = Math.round((cropY / 100) * sourceInfo.height);
    const sw = Math.max(16, Math.min(sourceInfo.width - sx, Math.round((cropW / 100) * sourceInfo.width)));
    const sh = Math.max(16, Math.min(sourceInfo.height - sy, Math.round((cropH / 100) * sourceInfo.height)));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(sourceInfo.img, sx, sy, sw, sh, 0, 0, sw, sh);

    canvasToBlobWithFormat(canvas, 'image/jpeg', 0.94).then((blob) => {
      setCroppedBlob(blob);
      const url = URL.createObjectURL(blob);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    });
  }, [sourceInfo, cropX, cropY, cropW, cropH]);

  const pixelW = sourceInfo ? Math.round((cropW / 100) * sourceInfo.width) : 0;
  const pixelH = sourceInfo ? Math.round((cropH / 100) * sourceInfo.height) : 0;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 hover:border-[#F43F5E] transition-colors cursor-pointer bg-slate-50/50 dark:bg-[#0B0D12]/50 text-center">
          <Upload className="w-6 h-6 text-[#F43F5E] mb-2" />
          <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full">
            {sourceInfo ? sourceInfo.file.name : 'Choose Photo'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {sourceInfo ? `${sourceInfo.width}×${sourceInfo.height} px` : 'Freeform, 1:1, 4:5, 16:9, 35×45mm'}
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
            Try Sample Portrait
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
        <div className="grid grid-cols-5 gap-1.5">
          {ASPECT_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`min-h-[40px] rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                presetId === p.id
                  ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-400 mb-1 tabular-nums">
              <span>X</span>
              <span>{cropX}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, 100 - cropW)}
              value={cropX}
              onChange={(e) => setCropX(Number(e.target.value))}
              className="w-full accent-[#F43F5E] cursor-pointer"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-400 mb-1 tabular-nums">
              <span>Y</span>
              <span>{cropY}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, 100 - cropH)}
              value={cropY}
              onChange={(e) => setCropY(Number(e.target.value))}
              className="w-full accent-[#F43F5E] cursor-pointer"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-400 mb-1 tabular-nums">
              <span>Width</span>
              <span>{cropW}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={100 - cropX}
              value={cropW}
              onChange={(e) => {
                const nextW = Number(e.target.value);
                setCropW(nextW);
                const activePreset = ASPECT_PRESETS.find((p) => p.id === presetId);
                if (activePreset?.ratio && sourceInfo) {
                  const imgRatio = sourceInfo.width / sourceInfo.height;
                  setCropH(Math.max(15, Math.min(100 - cropY, Math.round((nextW * imgRatio) / activePreset.ratio))));
                }
              }}
              className="w-full accent-[#F43F5E] cursor-pointer"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-400 mb-1 tabular-nums">
              <span>Height</span>
              <span>{cropH}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={100 - cropY}
              disabled={presetId !== 'free'}
              value={cropH}
              onChange={(e) => setCropH(Number(e.target.value))}
              className="w-full accent-[#F43F5E] cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>

        {previewUrl && (
          <div className="rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#0B0D12] max-h-56 flex items-center justify-center p-2">
            <img
              src={previewUrl}
              alt="Cropped output"
              referrerPolicy="no-referrer"
              className="max-h-52 w-auto object-contain rounded-xl"
            />
          </div>
        )}

        {sourceInfo && croppedBlob && (
          <button
            type="button"
            onClick={() => {
              const base = sourceInfo.file.name.replace(/\.[^.]+$/, '');
              recordExport({
                blob: croppedBlob,
                filename: `${base}_${presetId}.jpg`,
                toolId: 'img-crop',
                toolTitle: 'Crop & Aspect Ratio',
                category: 'image',
              });
            }}
            className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer tabular-nums"
          >
            <Download className="w-4 h-4" />
            Save {pixelW}×{pixelH} ({formatBytes(croppedBlob.size)})
          </button>
        )}
      </div>
    </div>
  );
}
