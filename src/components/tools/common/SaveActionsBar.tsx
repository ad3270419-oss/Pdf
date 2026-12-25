import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Share2 } from 'lucide-react';
import { formatBytes } from '../../../utils/image/imageUtils';
import { sanitiseFilename, saveFile, shareFile } from '../../../utils/nativeSave';

interface OutputFileNameInputProps {
  value: string;
  onChange: (value: string) => void;
  extension: string;
  label?: string;
  placeholder?: string;
}

export function formatNamedOutput(
  rawName: string,
  fallbackBase: string,
  extension: string
): string {
  const cleanExt = extension.startsWith('.') ? extension : `.${extension}`;
  const escaped = cleanExt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = rawName.trim().replace(new RegExp(`${escaped}$`, 'i'), '');
  const safeStem = sanitiseFilename(stripped || fallbackBase);
  return safeStem.toLowerCase().endsWith(cleanExt.toLowerCase())
    ? safeStem
    : `${safeStem}${cleanExt}`;
}

export function OutputFileNameInput({
  value,
  onChange,
  extension,
  label = 'File Name',
  placeholder = 'Enter file name',
}: OutputFileNameInputProps) {
  const displayExt = extension.startsWith('.') ? extension : `.${extension}`;
  return (
    <div className="space-y-1.5">
      <label className="block text-[11px] font-bold tracking-[0.12em] text-slate-400 uppercase px-1">
        {label}
      </label>
      <div className="flex items-center rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 pr-4">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 px-4 py-2.5 bg-transparent text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
        />
        <span className="text-xs font-mono font-bold text-slate-400 shrink-0">{displayExt}</span>
      </div>
    </div>
  );
}

export interface SavedExportState {
  blob: Blob;
  filename: string;
  savedPath?: string;
  note?: string;
  folderCategory?: 'pdf' | 'image' | 'audio';
}

interface SavedSharePanelProps {
  saved: SavedExportState | null;
  saveLabel?: string;
  shareLabel?: string;
  onSaveAgain?: () => Promise<void>;
  onError?: (message: string) => void;
}

export function SavedSharePanel({
  saved,
  saveLabel = 'Save Copy',
  shareLabel = 'Share',
  onSaveAgain,
  onError,
}: SavedSharePanelProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  if (!saved) return null;

  const handleSave = async () => {
    setIsSaving(true);
    setLocalError(null);
    setSavedToast(null);
    try {
      if (onSaveAgain) {
        await onSaveAgain();
        return;
      }
      const res = await saveFile(
        saved.blob,
        saved.filename,
        saved.blob.type || undefined,
        saved.folderCategory
      );
      if (res.ok) {
        setSavedToast(
          res.savedPath
            ? `Saved copy to ${res.savedPath}`
            : `Saved ${res.filename || saved.filename}`
        );
      } else if (res.method === 'error') {
        const msg = res.message || 'Could not save this file.';
        setLocalError(msg);
        onError?.(msg);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleShare = async () => {
    setIsSharing(true);
    setLocalError(null);
    try {
      const res = await shareFile(saved.blob, saved.filename);
      if (!res.ok && res.method === 'error') {
        const msg = res.message || 'Could not open the share menu.';
        setLocalError(msg);
        onError?.(msg);
      }
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex items-start gap-2 text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 rounded-2xl p-3">
        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-0.5">
          <div className="font-bold truncate">
            {saved.filename}{' '}
            <span className="font-mono font-normal opacity-80">
              ({formatBytes(saved.blob.size)})
            </span>
          </div>
          <div className="text-[11px] font-medium opacity-90">
            {savedToast
              ? savedToast
              : saved.savedPath
                ? `Saved to ${saved.savedPath}`
                : 'Saved to your device Downloads'}
          </div>
          {saved.note && <div className="text-[11px] opacity-85">{saved.note}</div>}
        </div>
      </div>

      {localError && (
        <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-500/10 p-2.5 rounded-xl">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{localError}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={isSaving}
          onClick={handleSave}
          className="min-h-[46px] rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-800 dark:text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.985] transition-all cursor-pointer"
        >
          <Download className="w-4 h-4 text-[#F43F5E]" />
          {isSaving ? 'Saving...' : saveLabel}
        </button>

        <button
          type="button"
          disabled={isSharing}
          onClick={handleShare}
          className="min-h-[46px] rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-800 dark:text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.985] transition-all cursor-pointer"
        >
          <Share2 className="w-4 h-4 text-[#F43F5E]" />
          {isSharing ? 'Opening...' : shareLabel}
        </button>
      </div>
    </div>
  );
}
