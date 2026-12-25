import React, { useState } from 'react';
import {
  Clock,
  Trash2,
  FileText,
  Image as ImageIcon,
  Headphones,
  ArrowRight,
  Download,
  Share2,
  FolderOpen,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { formatBytes } from '../utils/image/imageUtils';
import { saveFile, shareFile } from '../utils/nativeSave';
import { ToolId } from '../data/toolsCatalog';

interface AndroidHistoryViewProps {
  onOpenTool: (toolId: ToolId) => void;
  onGoToTools: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const d = new Date(timestamp);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function AndroidHistoryView({ onOpenTool, onGoToTools }: AndroidHistoryViewProps) {
  const { history, clearHistory, removeHistoryItem, settings, getRecentBlob, hapticTap } =
    useAppContext();
  const [statusById, setStatusById] = useState<Record<string, string>>({});

  const handleSaveAgain = async (
    id: string,
    filename: string,
    blob: Blob,
    category: 'pdf' | 'image' | 'audio'
  ) => {
    hapticTap();
    const res = await saveFile(blob, filename, blob.type || undefined, category);
    if (res.ok) {
      setStatusById((prev) => ({
        ...prev,
        [id]: res.savedPath ? `Saved to ${res.savedPath}` : `Saved ${res.filename || filename}`,
      }));
    } else if (res.method === 'error') {
      setStatusById((prev) => ({
        ...prev,
        [id]: res.message || 'Could not save file.',
      }));
    }
  };

  const handleShare = async (id: string, filename: string, blob: Blob) => {
    hapticTap();
    const res = await shareFile(blob, filename);
    if (!res.ok && res.method === 'error') {
      setStatusById((prev) => ({
        ...prev,
        [id]: res.message || 'Could not share file.',
      }));
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-end justify-between pt-2">
        <h1 className="text-[30px] leading-tight font-extrabold tracking-tight text-slate-900 dark:text-white">
          History
        </h1>
        {history.length > 0 && (
          <button
            type="button"
            onClick={clearHistory}
            className="text-xs font-bold text-rose-500 hover:text-rose-600 px-3 py-1.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            Clear All
          </button>
        )}
      </div>

      {/* Saved Folder Tip */}
      <div className="bg-white dark:bg-[#141720] rounded-[22px] p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] border border-slate-100/90 dark:border-slate-800/80 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <FolderOpen className="w-4 h-4" />
        </div>
        <div className="min-w-0 text-xs">
          <div className="font-bold text-slate-900 dark:text-white">Where saved files go</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            Documents → PocketForge → PDF · Image · Audio
          </div>
        </div>
      </div>

      {history.length === 0 ? (
        <div className="bg-white dark:bg-[#141720] rounded-[28px] p-10 text-center shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100 dark:border-slate-800/80 space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-400 flex items-center justify-center mx-auto">
            <Clock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-bold text-slate-900 dark:text-white">No recent files</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Processed documents, images, and audio appear here.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToTools}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-slate-900 dark:bg-rose-500 text-white text-xs font-bold shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
          >
            <span>Open Tools</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold tracking-[0.14em] text-slate-400 dark:text-slate-500 uppercase">
              RECENT ACTIVITY
            </span>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {history.length} / {settings.historyLimit}
            </span>
          </div>

          <div className="space-y-2.5">
            {history.map((item) => {
              const Icon =
                item.category === 'image'
                  ? ImageIcon
                  : item.category === 'audio'
                    ? Headphones
                    : FileText;
              const badgeClasses =
                item.category === 'image'
                  ? 'bg-sky-50 text-sky-500 dark:bg-sky-500/15 dark:text-sky-400'
                  : item.category === 'audio'
                    ? 'bg-violet-50 text-violet-500 dark:bg-violet-500/15 dark:text-violet-400'
                    : 'bg-rose-50 text-rose-500 dark:bg-rose-500/15 dark:text-rose-400';
              const cachedBlob = getRecentBlob(item.id);
              const statusNote = statusById[item.id];

              return (
                <div
                  key={item.id}
                  className="bg-white dark:bg-[#141720] rounded-[24px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 space-y-2.5"
                >
                  <div className="flex items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => onOpenTool(item.toolId)}
                      className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div
                        className={`w-12 h-12 rounded-2xl ${badgeClasses} flex items-center justify-center shrink-0`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {item.filename}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                          {item.toolTitle} · {formatBytes(item.sizeBytes)} ·{' '}
                          {formatRelativeTime(item.timestamp)}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => removeHistoryItem(item.id)}
                      aria-label="Remove history entry"
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {cachedBlob && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void handleSaveAgain(item.id, item.filename, cachedBlob, item.category)
                        }
                        className="min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#F43F5E]" />
                        Save Again
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShare(item.id, item.filename, cachedBlob)}
                        className="min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[#F43F5E]" />
                        Share
                      </button>
                    </div>
                  )}

                  {statusNote && (
                    <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 px-1">
                      {statusNote}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
