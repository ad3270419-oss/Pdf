import React from 'react';
import {
  Sun,
  Moon,
  Monitor,
  Zap,
  CloudDownload,
  User,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { useAppContext, ThemeMode } from '../context/AppContext';
import PaperKnifeLogo from './PaperKnifeLogo';

function SwitchToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (val: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`w-12 h-7 rounded-full p-0.5 transition-colors duration-150 shrink-0 cursor-pointer ${
        checked ? 'bg-[#F43F5E]' : 'bg-slate-200 dark:bg-slate-700'
      }`}
    >
      <span
        className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export default function AndroidSettingsView() {
  const { settings, updateSettings } = useAppContext();

  const themeOptions: { id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'light', label: 'LIGHT', icon: Sun },
    { id: 'dark', label: 'DARK', icon: Moon },
    { id: 'system', label: 'SYSTEM', icon: Monitor },
  ];

  return (
    <div className="space-y-6 pb-6">
      {/* Large Native Header */}
      <h1 className="text-[30px] leading-tight font-extrabold tracking-tight text-slate-900 dark:text-white pt-2">
        Settings
      </h1>

      {/* Dark Brand Identity Card (Matches Screenshot 1) */}
      <div className="bg-[#0B0D12] dark:bg-[#141720] rounded-[28px] p-5 flex items-center justify-between gap-3 shadow-sm border border-slate-800/60">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-12 h-12 rounded-2xl overflow-hidden bg-[#0C0D12] border border-white/10 shadow-sm flex items-center justify-center shrink-0">
            <PaperKnifeLogo className="w-12 h-12 rounded-none" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-extrabold text-white tracking-tight">PocketForge</div>
            <div className="text-[10px] font-bold tracking-[0.12em] text-slate-400 uppercase mt-0.5 truncate">
              PRIVATE BY DESIGN · NO SERVERS
            </div>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-white/10 text-[11px] font-mono font-bold text-slate-200 shrink-0 tabular-nums">
          V1.1.0
        </span>
      </div>

      {/* APPEARANCE Section */}
      <div className="space-y-2.5">
        <h2 className="px-1 text-[11px] font-bold tracking-[0.14em] text-slate-400 dark:text-slate-500 uppercase">
          APPEARANCE
        </h2>
        <div className="bg-white dark:bg-[#141720] rounded-[28px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 divide-y divide-slate-100 dark:divide-slate-800/80">
          {/* 3-Way Segmented Theme Picker */}
          <div className="grid grid-cols-3 gap-2 pb-4">
            {themeOptions.map((opt) => {
              const active = settings.theme === opt.id;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ theme: opt.id })}
                  className={`py-3.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    active
                      ? 'bg-[#0B0D12] text-white dark:bg-white dark:text-slate-950 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-extrabold tracking-wider">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Haptic Feedback Row */}
          <div className="pt-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Haptic Feedback
                </div>
                <div className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase mt-0.5 truncate">
                  VIBRATE WHEN TAPPING BUTTONS
                </div>
              </div>
            </div>
            <SwitchToggle
              checked={settings.haptics}
              onChange={(val) => updateSettings({ haptics: val })}
              label="Toggle Haptic Feedback"
            />
          </div>
        </div>
      </div>

      {/* AUTOMATION Section */}
      <div className="space-y-2.5">
        <h2 className="px-1 text-[11px] font-bold tracking-[0.14em] text-slate-400 dark:text-slate-500 uppercase">
          AUTOMATION
        </h2>
        <div className="bg-white dark:bg-[#141720] rounded-[28px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 divide-y divide-slate-100 dark:divide-slate-800/80">
          {/* Auto-Download Row */}
          <div className="pb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                <CloudDownload className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Auto-Download
                </div>
                <div className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase mt-0.5 truncate">
                  SAVE RESULTS AUTOMATICALLY
                </div>
              </div>
            </div>
            <SwitchToggle
              checked={settings.autoDownload}
              onChange={(val) => updateSettings({ autoDownload: val })}
              label="Toggle Auto-Download"
            />
          </div>

          {/* Default Author Input */}
          <div className="pt-4 space-y-2.5">
            <label
              htmlFor="default-author-input"
              className="flex items-center gap-2 text-[11px] font-extrabold tracking-wider text-slate-800 dark:text-slate-200 uppercase"
            >
              <User className="w-3.5 h-3.5 text-rose-500" />
              DEFAULT AUTHOR
            </label>
            <input
              id="default-author-input"
              type="text"
              value={settings.defaultAuthor}
              onChange={(e) => updateSettings({ defaultAuthor: e.target.value })}
              placeholder="e.g. potatameister"
              className="w-full px-4 py-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
          </div>
        </div>
      </div>

      {/* PRIVACY Section */}
      <div className="space-y-2.5">
        <h2 className="px-1 text-[11px] font-bold tracking-[0.14em] text-slate-400 dark:text-slate-500 uppercase">
          PRIVACY
        </h2>
        <div className="bg-white dark:bg-[#141720] rounded-[28px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 divide-y divide-slate-100 dark:divide-slate-800/80">
          {/* Auto-Wipe History Row */}
          <div className="pb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Auto-Wipe History
                </div>
                <div className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase mt-0.5 truncate">
                  DELETE HISTORY AUTOMATICALLY
                </div>
              </div>
            </div>
            <SwitchToggle
              checked={settings.autoWipeHistory}
              onChange={(val) => updateSettings({ autoWipeHistory: val })}
              label="Toggle Auto-Wipe History"
            />
          </div>

          {/* History Limit Row */}
          <div className="pt-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  History Limit
                </div>
                <div className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase mt-0.5 truncate">
                  MAXIMUM ENTRIES KEPT
                </div>
              </div>
            </div>
            <select
              value={settings.historyLimit}
              onChange={(e) =>
                updateSettings({ historyLimit: Number(e.target.value) as 10 | 25 | 50 })
              }
              aria-label="History limit"
              className="px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer tabular-nums"
            >
              <option value={10}>10 Files</option>
              <option value={25}>25 Files</option>
              <option value={50}>50 Files</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
