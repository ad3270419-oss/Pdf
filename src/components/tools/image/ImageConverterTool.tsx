import React, { useState, useEffect } from 'react';
import { Upload, Download, Sparkles } from 'lucide-react';
import {
  ImageOutputFormat,
  LoadedImageInfo,
  loadImageFile,
  canvasToBlobWithFormat,
  formatBytes,
} from '../../../utils/image/imageUtils';
import { useAppContext } from '../../../context/AppContext';

const FORMAT_OPTIONS: { label: string; ext: string; mime: ImageOutputFormat }[] = [
  { label: 'JPG', ext: 'jpg', mime: 'image/jpeg' },
  { label: 'PNG', ext: 'png', mime: 'image/png' },
  { label: 'WEBP', ext: 'webp', mime: 'image/webp' },
  { label: 'BMP', ext: 'bmp', mime: 'image/bmp' },
];

export default function ImageConverterTool() {
  const { recordExport, hapticTap } = useAppContext();

  const [sourceInfo, setSourceInfo] = useState<LoadedImageInfo | null>(null);
  const [targetFormat, setTargetFormat] = useState<ImageOutputFormat>('image/webp');
  const [quality, setQuality] = useState<number>(88);
  const [convertedBlob, setConvertedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const loadSampleImage = () => {
    hapticTap();
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 600;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 900, 600);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(1, '#3B121D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 900, 600);
    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.arc(680, 200, 110, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 44px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('PocketForge Sample', 64, 310);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const sampleFile = new File([blob], 'Sample_Image.png', { type: 'image/png' });
      setSourceInfo(await loadImageFile(sampleFile));
    }, 'image/png');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceInfo(await loadImageFile(file));
  };

  useEffect(() => {
    if (!sourceInfo) return;
    let cancelled = false;
    const run = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = sourceInfo.width;
      canvas.height = sourceInfo.height;
      const ctx = canvas.getContext('2d')!;
      if (targetFormat === 'image/jpeg' || targetFormat === 'image/bmp') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(sourceInfo.img, 0, 0);
      const blob = await canvasToBlobWithFormat(canvas, targetFormat, quality / 100);
      if (cancelled) return;
      setConvertedBlob(blob);
      const nextUrl = URL.createObjectURL(blob);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [sourceInfo, targetFormat, quality]);

  const selectedOption = FORMAT_OPTIONS.find((f) => f.mime === targetFormat) || FORMAT_OPTIONS[0];
  const supportsQuality = targetFormat === 'image/jpeg' || targetFormat === 'image/webp';

  const handleDownload = () => {
    if (!convertedBlob || !sourceInfo) return;
    const baseName = sourceInfo.file.name.replace(/\.[^.]+$/, '');
    recordExport({
      blob: convertedBlob,
      filename: `${baseName}.${selectedOption.ext}`,
      toolId: 'img-converter',
      toolTitle: 'Format Converter',
      category: 'image',
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 hover:border-[#F43F5E] transition-colors cursor-pointer bg-slate-50/50 dark:bg-[#0B0D12]/50 text-center">
          <Upload className="w-6 h-6 text-[#F43F5E] mb-2" />
          <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full">
            {sourceInfo ? sourceInfo.file.name : 'Choose Image'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {sourceInfo
              ? `${sourceInfo.width}×${sourceInfo.height} · ${formatBytes(sourceInfo.sizeBytes)}`
              : 'JPG, PNG, WEBP, BMP'}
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
        <div className="grid grid-cols-4 gap-2">
          {FORMAT_OPTIONS.map((opt) => (
            <button
              key={opt.mime}
              type="button"
              onClick={() => setTargetFormat(opt.mime)}
              className={`min-h-[42px] rounded-2xl text-xs font-bold transition-colors cursor-pointer ${
                targetFormat === opt.mime
                  ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs font-bold text-slate-500">Quality</span>
          <input
            type="range"
            min={1}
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

        {previewUrl && (
          <div className="rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#0B0D12] max-h-56 flex items-center justify-center p-2">
            <img
              src={previewUrl}
              alt="Converted preview"
              referrerPolicy="no-referrer"
              className="max-h-52 w-auto object-contain rounded-xl"
            />
          </div>
        )}

        {sourceInfo && convertedBlob && (
          <button
            type="button"
            onClick={handleDownload}
            className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer tabular-nums"
          >
            <Download className="w-4 h-4" />
            Save {selectedOption.label} ({formatBytes(convertedBlob.size)})
          </button>
        )}
      </div>
    </div>
  );
}
