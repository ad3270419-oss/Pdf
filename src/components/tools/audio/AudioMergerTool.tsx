import React, { useState, useRef, useEffect } from 'react';
import { Upload, Play, Square, Download, ArrowUp, ArrowDown, Trash2, Sparkles } from 'lucide-react';
import {
  Mp3Bitrate,
  decodeAudioFile,
  createDemoAudioBuffer,
  concatenateAudioBuffers,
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

interface AudioTrackItem {
  id: string;
  name: string;
  buffer: AudioBuffer;
}

const MP3_QUALITY_OPTIONS: { kbps: Mp3Bitrate; label: string; hint: string }[] = [
  { kbps: 64, label: '64 kbps', hint: 'Smallest' },
  { kbps: 128, label: '128 kbps', hint: 'Standard' },
  { kbps: 192, label: '192 kbps', hint: 'High' },
];

export default function AudioMergerTool() {
  const { saveAndRecordExport, hapticTap } = useAppContext();

  const [tracks, setTracks] = useState<AudioTrackItem[]>([]);
  const [outputName, setOutputName] = useState<string>('');
  const [exportFormat, setExportFormat] = useState<'wav' | 'mp3'>('mp3');
  const [mp3Kbps, setMp3Kbps] = useState<Mp3Bitrate>(128);
  const [isPlaying, setIsPlaying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedExport, setSavedExport] = useState<SavedExportState | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);

  const stopPreview = () => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    setIsPlaying(false);
  };

  useEffect(() => () => stopPreview(), []);

  const handleLoadDemoTracks = () => {
    hapticTap();
    stopPreview();
    setSavedExport(null);
    setErrorMessage(null);
    setTracks([
      { id: 'demo_1', name: 'Track_01_Chime.wav', buffer: createDemoAudioBuffer('chime', 3.5) },
      { id: 'demo_2', name: 'Track_02_Synth.wav', buffer: createDemoAudioBuffer('synth-beat', 4.0) },
    ]);
    setOutputName('Merged_2_Tracks');
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    stopPreview();
    setSavedExport(null);
    setErrorMessage(null);
    const added: AudioTrackItem[] = [];
    const failed: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        added.push({
          id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          name: f.name,
          buffer: await decodeAudioFile(f),
        });
      } catch {
        failed.push(f.name);
      }
    }
    if (added.length > 0) {
      setTracks((prev) => {
        const next = [...prev, ...added];
        if (!outputName.trim()) {
          setOutputName(`Merged_${next.length}_Tracks`);
        }
        return next;
      });
    }
    if (failed.length > 0) {
      setErrorMessage(
        `Could not read: ${failed.join(', ')}. Please use standard MP3, WAV, M4A, or OGG files.`
      );
    }
    e.target.value = '';
  };

  const moveTrack = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= tracks.length) return;
    stopPreview();
    const next = [...tracks];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setTracks(next);
  };

  const handlePreviewMerged = () => {
    if (tracks.length === 0) return;
    if (isPlaying) {
      stopPreview();
      return;
    }
    const merged = concatenateAudioBuffers(tracks.map((t) => t.buffer));
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = merged;
    src.connect(ctx.destination);
    setIsPlaying(true);
    src.start(0);
    sourceNodeRef.current = src;
    src.onended = () => setIsPlaying(false);
  };

  const handleExportMerged = async () => {
    if (tracks.length === 0) return;
    hapticTap();
    setSavedExport(null);
    const merged = concatenateAudioBuffers(tracks.map((t) => t.buffer));
    const blob = encodeAudioBufferToBlob(merged, exportFormat, mp3Kbps);
    const filename = formatNamedOutput(
      outputName,
      `Merged_${tracks.length}Tracks`,
      `.${exportFormat}`
    );
    const saveRes = await saveAndRecordExport({
      blob,
      filename,
      toolId: 'audio-merger',
      toolTitle: 'Audio Merger',
      category: 'audio',
      forceDownload: true,
    });
    setSavedExport({
      blob,
      filename: saveRes.filename || filename,
      savedPath: saveRes.savedPath,
      note: `Merged ${tracks.length} tracks · ${formatDuration(merged.duration)}${
        exportFormat === 'mp3' ? ` · ${mp3Kbps} kbps MP3` : ' · WAV'
      }.`,
    });
  };

  const totalSeconds = tracks.reduce((sum, t) => sum + t.buffer.duration, 0);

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
            {tracks.length > 0 ? `${tracks.length} tracks · ${formatDuration(totalSeconds)}` : 'Add Audio Tracks'}
          </span>
          <span className="text-xs text-slate-400 mt-0.5">WAV, MP3, M4A, OGG</span>
          <input type="file" accept="audio/*" multiple onChange={handleFilesSelected} className="hidden" />
        </label>

        {tracks.length === 0 && (
          <button
            type="button"
            onClick={handleLoadDemoTracks}
            className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
            Try 2 Sample Tracks
          </button>
        )}
      </div>

      {tracks.length > 0 && (
        <div className="bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-4">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {tracks.map((track, idx) => (
              <div key={track.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 h-7 rounded-xl bg-violet-50 dark:bg-violet-500/15 text-violet-500 font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {track.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {formatDuration(track.buffer.duration)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveTrack(idx, -1)}
                    className="p-2 rounded-xl text-slate-400 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === tracks.length - 1}
                    onClick={() => moveTrack(idx, 1)}
                    className="p-2 rounded-xl text-slate-400 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopPreview();
                      setTracks((p) => p.filter((t) => t.id !== track.id));
                    }}
                    className="p-2 rounded-xl text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePreviewMerged}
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
            onClick={handleExportMerged}
            className="w-full min-h-[50px] rounded-2xl bg-[#F43F5E] hover:bg-[#E11D48] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Merge &amp; Save ({formatDuration(totalSeconds)})
          </button>

          <SavedSharePanel saved={savedExport} />
        </div>
      )}
    </div>
  );
}
