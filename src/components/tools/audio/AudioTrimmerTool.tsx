import React, { useState, useRef, useEffect } from 'react';
import { Upload, Play, Square, Scissors, Sparkles } from 'lucide-react';
import {
  Mp3Bitrate,
  decodeAudioFile,
  createDemoAudioBuffer,
  extractWaveformPeaks,
  sliceAudioBuffer,
  encodeAudioBufferToBlob,
  formatDuration,
  getAudioContext,
} from '../../../utils/audio/audioUtils';
import { useAppContext } from '../../../context/AppContext';
import {
  OutputFileNameInput,
  SavedExportState,
  SavedSharePanel,
  formatNamedOutput,
} from '../common/SaveActionsBar';

const MP3_QUALITY_OPTIONS: { kbps: Mp3Bitrate; label: string; hint: string }[] = [
  { kbps: 64, label: '64 kbps', hint: 'Smallest' },
  { kbps: 128, label: '128 kbps', hint: 'Standard' },
  { kbps: 192, label: '192 kbps', hint: 'High' },
];

export default function AudioTrimmerTool() {
  const { saveAndRecordExport, hapticTap } = useAppContext();

  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [trackName, setTrackName] = useState<string>('');
  const [outputName, setOutputName] = useState<string>('');
  const [peaks, setPeaks] = useState<number[]>([]);
  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(5);
  const [exportFormat, setExportFormat] = useState<'wav' | 'mp3'>('mp3');
  const [mp3Kbps, setMp3Kbps] = useState<Mp3Bitrate>(128);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedExport, setSavedExport] = useState<SavedExportState | null>(null);

  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const draggingHandleRef = useRef<'start' | 'end' | null>(null);

  const stopPlayback = () => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    setIsPlaying(false);
  };

  useEffect(() => () => stopPlayback(), []);

  const applyLoadedBuffer = (buf: AudioBuffer, name: string) => {
    stopPlayback();
    setSavedExport(null);
    setErrorMessage(null);
    setAudioBuffer(buf);
    setTrackName(name);
    setOutputName(`${name.replace(/\.[^.]+$/, '')}_Trimmed`);
    setPeaks(extractWaveformPeaks(buf, 72));
    setStartSec(Number((buf.duration * 0.1).toFixed(2)));
    setEndSec(Number((buf.duration * 0.85).toFixed(2)));
    setPlayheadSec(Number((buf.duration * 0.1).toFixed(2)));
  };

  const handleLoadDemo = () => {
    hapticTap();
    applyLoadedBuffer(createDemoAudioBuffer('chime', 8.0), 'Sample_Audio.wav');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    try {
      applyLoadedBuffer(await decodeAudioFile(file), file.name);
    } catch {
      setErrorMessage(
        `Could not read "${file.name}". Please try a standard MP3, WAV, M4A, or OGG audio file.`
      );
    }
    e.target.value = '';
  };

  const handlePlayPreview = () => {
    if (!audioBuffer) return;
    if (isPlaying) {
      stopPlayback();
      return;
    }
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') ctx.resume();

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(ctx.destination);

    const clipDuration = Math.max(0.1, endSec - startSec);
    const startedAt = ctx.currentTime;
    setPlayheadSec(startSec);
    setIsPlaying(true);
    src.start(0, startSec, clipDuration);
    sourceNodeRef.current = src;

    const tick = () => {
      const elapsed = ctx.currentTime - startedAt;
      if (elapsed >= clipDuration) {
        setPlayheadSec(endSec);
        stopPlayback();
        return;
      }
      setPlayheadSec(startSec + elapsed);
      animFrameRef.current = requestAnimationFrame(tick);
    };
    animFrameRef.current = requestAnimationFrame(tick);
    src.onended = () => stopPlayback();
  };

  const updateMarkerFromClientX = (clientX: number, handle: 'start' | 'end') => {
    if (!timelineRef.current || !audioBuffer) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const timeSec = Number((ratio * audioBuffer.duration).toFixed(2));
    if (handle === 'start') {
      setStartSec(Math.min(timeSec, Math.max(0, endSec - 0.2)));
    } else {
      setEndSec(Math.max(timeSec, Math.min(audioBuffer.duration, startSec + 0.2)));
    }
  };

  const handleExportClip = async () => {
    if (!audioBuffer) return;
    hapticTap();
    setSavedExport(null);
    const sliced = sliceAudioBuffer(audioBuffer, startSec, endSec);
    const blob = encodeAudioBufferToBlob(sliced, exportFormat, mp3Kbps);
    const base = (trackName || 'Audio').replace(/\.[^.]+$/, '');
    const filename = formatNamedOutput(outputName, `${base}_trim`, `.${exportFormat}`);
    const saveRes = await saveAndRecordExport({
      blob,
      filename,
      toolId: 'audio-trimmer',
      toolTitle: 'Audio Trimmer',
      category: 'audio',
      forceDownload: true,
    });
    setSavedExport({
      blob,
      filename: saveRes.filename || filename,
      savedPath: saveRes.savedPath,
      note: `Clip length: ${formatDuration(Math.max(0, endSec - startSec))}${
        exportFormat === 'mp3' ? ` · ${mp3Kbps} kbps MP3` : ' · WAV'
      }.`,
    });
  };

  const totalDur = audioBuffer?.duration || 1;
  const startPct = Math.max(0, Math.min(100, (startSec / totalDur) * 100));
  const endPct = Math.max(0, Math.min(100, (endSec / totalDur) * 100));
  const playheadPct = Math.max(0, Math.min(100, (playheadSec / totalDur) * 100));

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
            {trackName || 'Choose Audio File'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {audioBuffer ? formatDuration(audioBuffer.duration) : 'MP3, WAV, M4A, OGG'}
          </span>
          <input type="file" accept="audio/*" onChange={handleFileUpload} className="hidden" />
        </label>

        {!audioBuffer && (
          <button
            type="button"
            onClick={handleLoadDemo}
            className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
            Try Sample Audio
          </button>
        )}
      </div>

      {audioBuffer && (
        <div className="bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-[#F43F5E] font-bold">{formatDuration(startSec)}</span>
            <span className="text-slate-400 font-bold">{formatDuration(Math.max(0, endSec - startSec))}</span>
            <span className="text-[#F43F5E] font-bold">{formatDuration(endSec)}</span>
          </div>

          {/* Draggable Waveform */}
          <div
            ref={timelineRef}
            onPointerMove={(e) => {
              if (draggingHandleRef.current) {
                updateMarkerFromClientX(e.clientX, draggingHandleRef.current);
              }
            }}
            onPointerUp={() => {
              draggingHandleRef.current = null;
            }}
            className="relative h-28 rounded-2xl bg-[#0B0D12] overflow-hidden select-none touch-none px-2 flex items-center"
          >
            <div className="absolute inset-y-0 left-0 bg-black/65 z-10 pointer-events-none" style={{ width: `${startPct}%` }} />
            <div className="absolute inset-y-0 right-0 bg-black/65 z-10 pointer-events-none" style={{ width: `${100 - endPct}%` }} />
            <div
              className="absolute inset-y-0 bg-rose-500/15 border-y-2 border-rose-400/70 z-10 pointer-events-none"
              style={{ left: `${startPct}%`, width: `${Math.max(0, endPct - startPct)}%` }}
            />

            <div className="w-full h-20 flex items-center justify-between gap-[2px]">
              {peaks.map((peak, i) => {
                const barPct = (i / peaks.length) * 100;
                const inside = barPct >= startPct && barPct <= endPct;
                return (
                  <div
                    key={i}
                    className={`flex-1 rounded-full ${inside ? 'bg-[#F43F5E]' : 'bg-slate-700'}`}
                    style={{ height: `${Math.round(peak * 100)}%` }}
                  />
                );
              })}
            </div>

            {isPlaying && (
              <div className="absolute inset-y-0 w-0.5 bg-white z-20 pointer-events-none" style={{ left: `${playheadPct}%` }} />
            )}

            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingHandleRef.current = 'start';
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
              }}
              style={{ left: `calc(${startPct}% - 12px)` }}
              className="absolute inset-y-0 w-6 z-30 flex items-center justify-center cursor-ew-resize"
            >
              <div className="w-1 h-full bg-[#F43F5E]" />
              <div className="w-4 h-7 rounded-md bg-[#F43F5E] text-white text-[9px] font-bold flex items-center justify-center shadow">
                ||
              </div>
            </div>

            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingHandleRef.current = 'end';
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
              }}
              style={{ left: `calc(${endPct}% - 12px)` }}
              className="absolute inset-y-0 w-6 z-30 flex items-center justify-center cursor-ew-resize"
            >
              <div className="w-1 h-full bg-[#F43F5E]" />
              <div className="w-4 h-7 rounded-md bg-[#F43F5E] text-white text-[9px] font-bold flex items-center justify-center shadow">
                ||
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePlayPreview}
              className="min-h-[42px] px-4 rounded-2xl bg-[#0B0D12] dark:bg-white text-white dark:text-slate-950 font-bold text-xs flex items-center gap-2 cursor-pointer"
            >
              {isPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Stop' : 'Preview'}
            </button>

            <div className="flex items-center gap-1.5">
              {(['mp3', 'wav'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setExportFormat(fmt)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold uppercase cursor-pointer ${
                    exportFormat === fmt
                      ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  .{fmt}
                </button>
              ))}
            </div>
          </div>

          {exportFormat === 'mp3' && (
            <div className="grid grid-cols-3 gap-2">
              {MP3_QUALITY_OPTIONS.map((opt) => (
                <button
                  key={opt.kbps}
                  type="button"
                  onClick={() => setMp3Kbps(opt.kbps)}
                  className={`p-2 rounded-2xl text-center cursor-pointer transition-colors ${
                    mp3Kbps === opt.kbps
                      ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="text-[11px] font-bold">{opt.label}</div>
                  <div className="text-[10px] opacity-75">{opt.hint}</div>
                </button>
              ))}
            </div>
          )}

          <OutputFileNameInput
            value={outputName}
            onChange={setOutputName}
            extension={`.${exportFormat}`}
            label="Output File Name"
            placeholder="Enter file name"
          />

          <button
            type="button"
            onClick={handleExportClip}
            className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer"
          >
            <Scissors className="w-4 h-4" />
            Save {exportFormat.toUpperCase()}
          </button>

          <SavedSharePanel saved={savedExport} />
        </div>
      )}
    </div>
  );
}
