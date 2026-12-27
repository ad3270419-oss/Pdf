import React, { useState, useEffect, useRef } from 'react';
import { Upload, Download, Sparkles, AlertCircle, Loader2, X } from 'lucide-react';
import {
  CompressionCancelledError,
  LoadedImageInfo,
  loadImageFile,
  compressImageFileToTargetKb,
  formatBytes,
  formatEta,
} from '../../../utils/image/imageUtils';
import { useAppContext } from '../../../context/AppContext';
import {
  OutputFileNameInput,
  SavedExportState,
  SavedSharePanel,
  formatNamedOutput,
} from '../common/SaveActionsBar';
import { TargetSizeControl } from '../common/TargetSizeControl';

const IMAGE_TARGET_PRESETS = [
  { value: 50, label: '<50 KB' },
  { value: 100, label: '<100 KB' },
  { value: 200, label: '<200 KB' },
  { value: 500, label: '<500 KB' },
  { value: 1024, label: '<1 MB' },
];

export default function ImageCompressorTool() {
  const { saveAndRecordExport, hapticTap } = useAppContext();

  const [sourceInfo, setSourceInfo] = useState<LoadedImageInfo | null>(null);
  const [outputName, setOutputName] = useState<string>('');
  const [targetKb, setTargetKb] = useState<number>(100);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [etaLabel, setEtaLabel] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancelNote, setCancelNote] = useState<string | null>(null);
  const [savedExport, setSavedExport] = useState<SavedExportState | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    qualityUsed: number;
    width: number;
    height: number;
    reachedTarget: boolean;
    previewUrl: string;
  } | null>(null);

  const previewUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const applyNewSource = (info: LoadedImageInfo, suggestedName: string) => {
    setSourceInfo(info);
    setOutputName(suggestedName);
    setSavedExport(null);
    setErrorMessage(null);
    setCancelNote(null);
  };

  const loadSamplePhoto = () => {
    hapticTap();
    setErrorMessage(null);
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 860;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 1280, 860);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(0.5, '#0F766E');
    grad.addColorStop(1, '#F43F5E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 860);
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(255,255,255,${(i % 6) * 0.03 + 0.04})`;
      ctx.beginPath();
      ctx.arc((i * 97) % 1280, (i * 67) % 860, (i % 5) * 18 + 12, 0, Math.PI * 2);
      ctx.fill();
    }
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        try {
          const file = new File([blob], 'HighRes_Photo.jpg', { type: 'image/jpeg' });
          const info = await loadImageFile(file);
          applyNewSource(info, 'HighRes_Photo_Compressed');
        } catch (err) {
          setErrorMessage(err instanceof Error ? err.message : 'Could not load sample image.');
        }
      },
      'image/jpeg',
      0.98
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    try {
      const info = await loadImageFile(file);
      applyNewSource(info, `${file.name.replace(/\.[^.]+$/, '')}_Compressed`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message ? err.message : 'Could not open this image.'
      );
    }
    e.target.value = '';
  };

  useEffect(() => {
    if (!sourceInfo) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSavedExport(null);
    setErrorMessage(null);
    setCancelNote(null);
    setEtaLabel('');
    setIsCompressing(true);

    // Debounce slider drags / typing so rapid changes don't pile up heavy work on mobile
    const timer = setTimeout(() => {
      compressImageFileToTargetKb(sourceInfo.file, sourceInfo.img, targetKb, {
        signal: controller.signal,
        onProgress: ({ etaSeconds }) => {
          if (!controller.signal.aborted) {
            setEtaLabel(formatEta(etaSeconds));
          }
        },
      })
        .then((res) => {
          if (controller.signal.aborted) return;
          const previewUrl = URL.createObjectURL(res.blob);
          setResult((prev) => {
            if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
            return { ...res, previewUrl };
          });
          previewUrlRef.current = previewUrl;
        })
        .catch((err) => {
          if (err instanceof CompressionCancelledError || controller.signal.aborted) {
            return;
          }
          setErrorMessage(
            err instanceof Error && err.message
              ? err.message
              : 'Could not compress this image to that size.'
          );
        })
        .finally(() => {
          if (abortRef.current === controller) {
            abortRef.current = null;
            setEtaLabel('');
            setIsCompressing(false);
          }
        });
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sourceInfo, targetKb]);

  const handleCancel = () => {
    hapticTap();
    abortRef.current?.abort();
    abortRef.current = null;
    setEtaLabel('');
    setIsCompressing(false);
    setCancelNote('Compression cancelled.');
  };

  const handleDownload = async () => {
    if (!sourceInfo) return;
    hapticTap();
    setErrorMessage(null);
    setCancelNote(null);

    try {
      let exportResult = result;
      if (!exportResult) {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        setIsCompressing(true);
        setEtaLabel('');

        const fresh = await compressImageFileToTargetKb(
          sourceInfo.file,
          sourceInfo.img,
          targetKb,
          {
            signal: controller.signal,
            onProgress: ({ etaSeconds }) => {
              if (!controller.signal.aborted) setEtaLabel(formatEta(etaSeconds));
            },
          }
        );
        if (controller.signal.aborted) return;

        const previewUrl = URL.createObjectURL(fresh.blob);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = previewUrl;
        exportResult = { ...fresh, previewUrl };
        setResult(exportResult);
        abortRef.current = null;
        setEtaLabel('');
        setIsCompressing(false);
      }

      const base = sourceInfo.file.name.replace(/\.[^.]+$/, '');
      const filename = formatNamedOutput(outputName, `${base}_${targetKb}KB`, '.jpg');
      const saveRes = await saveAndRecordExport({
        blob: exportResult.blob,
        filename,
        toolId: 'img-compressor',
        toolTitle: 'Target Compressor',
        category: 'image',
        forceDownload: true,
      });
      setSavedExport({
        blob: exportResult.blob,
        filename: saveRes.filename || filename,
        savedPath: saveRes.savedPath,
        note: `Shrunk ${formatBytes(sourceInfo.sizeBytes)} → ${formatBytes(exportResult.blob.size)}.`,
        folderCategory: 'image',
      });
    } catch (err) {
      if (err instanceof CompressionCancelledError) return;
      setIsCompressing(false);
      setEtaLabel('');
      setErrorMessage(
        err instanceof Error && err.message ? err.message : 'Could not save this image.'
      );
    }
  };

  const sliderMaxKb = sourceInfo
    ? Math.max(1024, Math.ceil(sourceInfo.sizeBytes / 1024))
    : 1024;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-3">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 hover:border-[#F43F5E] transition-colors cursor-pointer bg-slate-50/50 dark:bg-[#0B0D12]/50 text-center">
          <Upload className="w-6 h-6 text-[#F43F5E] mb-2" />
          <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full">
            {sourceInfo ? sourceInfo.file.name : 'Choose Image'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {sourceInfo ? `Original ${formatBytes(sourceInfo.sizeBytes)}` : 'Compress under target KB'}
          </span>
          <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
        </label>

        {!sourceInfo && (
          <button
            type="button"
            onClick={loadSamplePhoto}
            className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
            Try Sample Photo
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
        <TargetSizeControl
          label="Target Max Size"
          valueKb={targetKb}
          onChangeKb={(next) => setTargetKb(next ?? 100)}
          presets={IMAGE_TARGET_PRESETS}
          minKb={10}
          maxKb={sliderMaxKb}
        />

        {errorMessage && (
          <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-500/10 p-3 rounded-2xl">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {cancelNote && !isCompressing && (
          <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold bg-amber-50 dark:bg-amber-500/10 p-3 rounded-2xl">
            {cancelNote}
          </div>
        )}

        {sourceInfo && (
          <>
            {result ? (
              <>
                <div className="flex items-center justify-between text-xs font-mono bg-slate-50 dark:bg-[#0B0D12] px-4 py-3 rounded-2xl tabular-nums">
                  <span className="text-slate-500">{formatBytes(sourceInfo.sizeBytes)}</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {isCompressing ? 'Updating...' : `→ ${formatBytes(result.blob.size)}`}
                  </span>
                  <span className="text-slate-400">
                    {result.width}×{result.height}
                  </span>
                </div>

                {!result.reachedTarget && !isCompressing && (
                  <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 rounded-xl px-3 py-2 font-medium">
                    Smallest possible size is {formatBytes(result.blob.size)} (slightly above{' '}
                    {targetKb >= 1024 ? `${Number((targetKb / 1024).toFixed(2))} MB` : `${targetKb} KB`}).
                  </div>
                )}

                <div className="rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#0B0D12] max-h-52 flex items-center justify-center p-2">
                  <img
                    src={result.previewUrl}
                    alt="Compressed output"
                    referrerPolicy="no-referrer"
                    className="max-h-48 w-auto object-contain rounded-xl"
                  />
                </div>
              </>
            ) : isCompressing ? (
              <div className="flex flex-col items-center justify-center gap-1.5 py-6 rounded-2xl bg-slate-50 dark:bg-[#0B0D12] text-xs font-bold text-slate-500">
                <div className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#F43F5E]" />
                  <span>Compressing image...</span>
                </div>
                {etaLabel && (
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {etaLabel}
                  </span>
                )}
              </div>
            ) : null}

            <OutputFileNameInput
              value={outputName}
              onChange={setOutputName}
              extension=".jpg"
              label="Output File Name"
              placeholder="Enter file name"
            />

            <button
              type="button"
              disabled={isCompressing}
              onClick={handleDownload}
              className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer tabular-nums"
            >
              {isCompressing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {isCompressing
                ? 'Compressing...'
                : result
                  ? `Save (${formatBytes(result.blob.size)})`
                  : 'Compress & Save'}
            </button>

            {isCompressing && (
              <div className="flex items-center justify-between gap-3 px-1">
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {etaLabel || 'Estimating time left...'}
                </span>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-rose-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </div>
            )}

            <SavedSharePanel saved={savedExport} />
          </>
        )}
      </div>
    </div>
  );
}
