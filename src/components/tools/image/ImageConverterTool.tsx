import React, { useState, useEffect } from 'react';
import { Upload, Download, Sparkles } from 'lucide-react';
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

const FORMAT_OPTIONS: { label: string; ext: string; mime: ImageOutputFormat }[] = [
  { label: 'JPG', ext: 'jpg', mime: 'image/jpeg' },
  { label: 'PNG', ext: 'png', mime: 'image/png' },
  { label: 'WEBP', ext: 'webp', mime: 'image/webp' },
  { label: 'BMP', ext: 'bmp', mime: 'image/bmp' },
];

export default function ImageConverterTool() {
  const { saveAndRecordExport, hapticTap } = useAppContext();

  const [sourceInfo, setSourceInfo] = useState<LoadedImageInfo | null>(null);
  const [outputName, setOutputName] = useState<string>('');
  const [targetFormat, setTargetFormat] = useState<ImageOutputFormat>('image/webp');
  const [quality, setQuality] = useState<number>(88);
  const [convertedBlob, setConvertedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedExport, setSavedExport] = useState<SavedExportState | null>(null);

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
      try {
        const sampleFile = new File([blob], 'Sample_Image.png', { type: 'image/png' });
        const info = await loadImageFile(sampleFile);
        setSourceInfo(info);
        setOutputName('Sample_Image');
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
      setOutputName(file.name.replace(/\.[^.]+$/, ''));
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
      if (isNativeAndroidImageAvailable() && targetFormat !== 'image/bmp') {
        try {
          const nativeFmt =
            targetFormat === 'image/png'
              ? 'png'
              : targetFormat === 'image/webp'
                ? 'webp'
                : 'jpeg';
          const nativeRes = await processImageNative(sourceInfo.file, {
            format: nativeFmt,
            quality,
            maxSide: 0,
          });
          if (cancelled) return;
          setConvertedBlob(nativeRes.blob);
          const nextUrl = URL.createObjectURL(nativeRes.blob);
          setPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return nextUrl;
          });
          return;
        } catch {
          // Fall through cleanly to WebView converter
        }
      }

      if (cancelled) return;
      const canvas = document.createElement('canvas');
      canvas.width = sourceInfo.width;
      canvas.height = sourceInfo.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setErrorMessage('Could not convert this image on device.');
        return;
      }
      if (targetFormat === 'image/jpeg' || targetFormat === 'image/bmp') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(sourceInfo.img, 0, 0);
      canvasToBlobWithFormat(canvas, targetFormat, quality / 100)
        .then((blob) => {
          canvas.width = 0;
          canvas.height = 0;
          if (cancelled) return;
          setConvertedBlob(blob);
          const nextUrl = URL.createObjectURL(blob);
          setPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return nextUrl;
          });
        })
        .catch((err) => {
          canvas.width = 0;
          canvas.height = 0;
          if (!cancelled) {
            setErrorMessage(err instanceof Error ? err.message : 'Could not convert image.');
          }
        });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sourceInfo, targetFormat, quality]);

  const selectedOption = FORMAT_OPTIONS.find((f) => f.mime === targetFormat) || FORMAT_OPTIONS[0];
  const supportsQuality = targetFormat === 'image/jpeg' || targetFormat === 'image/webp';

  const handleDownload = async () => {
    if (!convertedBlob || !sourceInfo) return;
    const baseName = sourceInfo.file.name.replace(/\.[^.]+$/, '');
    const filename = formatNamedOutput(outputName, baseName, `.${selectedOption.ext}`);
    const saveRes = await saveAndRecordExport({
      blob: convertedBlob,
      filename,
      toolId: 'img-converter',
      toolTitle: 'Format Converter',
      category: 'image',
      forceDownload: true,
    });
    setSavedExport({
      blob: convertedBlob,
      filename: saveRes.filename || filename,
      savedPath: saveRes.savedPath,
      note: `${formatBytes(sourceInfo.sizeBytes)} → ${formatBytes(convertedBlob.size)}.`,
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

        {sourceInfo && convertedBlob && (
          <div className="flex items-center justify-between text-xs font-mono bg-slate-50 dark:bg-[#0B0D12] px-4 py-3 rounded-2xl tabular-nums">
            <span className="text-slate-500">{formatBytes(sourceInfo.sizeBytes)}</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              → {formatBytes(convertedBlob.size)}
            </span>
            <span className="text-slate-400 uppercase">{selectedOption.label}</span>
          </div>
        )}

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
          <>
            <OutputFileNameInput
              value={outputName}
              onChange={setOutputName}
              extension={`.${selectedOption.ext}`}
              label="Output File Name"
              placeholder="Enter file name"
            />

            <button
              type="button"
              onClick={handleDownload}
              className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer tabular-nums"
            >
              <Download className="w-4 h-4" />
              Save {selectedOption.label} ({formatBytes(convertedBlob.size)})
            </button>

            <SavedSharePanel saved={savedExport} />
          </>
        )}
      </div>
    </div>
  );
}
