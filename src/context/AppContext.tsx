import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { ToolId } from '../data/toolsCatalog';
import { SaveFileResult, ensureExportFolders, saveFile } from '../utils/nativeSave';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface AppSettings {
  theme: ThemeMode;
  haptics: boolean;
  autoDownload: boolean;
  defaultAuthor: string;
  autoWipeHistory: boolean;
  historyLimit: 10 | 25 | 50;
}

export interface HistoryEntry {
  id: string;
  toolId: ToolId;
  toolTitle: string;
  category: 'pdf' | 'image' | 'audio';
  filename: string;
  sizeBytes: number;
  timestamp: number;
}

interface ToastMessage {
  id: number;
  text: string;
}

interface ExportParams {
  blob: Blob;
  filename: string;
  toolId: ToolId;
  toolTitle: string;
  category: 'pdf' | 'image' | 'audio';
  folderCategory?: 'pdf' | 'image' | 'audio';
  forceDownload?: boolean;
}

interface AppContextValue {
  settings: AppSettings;
  updateSettings: (partial: Partial<AppSettings>) => void;
  history: HistoryEntry[];
  clearHistory: () => void;
  removeHistoryItem: (id: string) => void;
  hapticTap: () => void;
  isDarkEffective: boolean;
  toggleQuickTheme: () => void;
  recordExport: (params: ExportParams) => void;
  saveAndRecordExport: (params: ExportParams) => Promise<SaveFileResult>;
  getRecentBlob: (historyId: string) => Blob | null;
  showToast: (text: string) => void;
  toast: ToastMessage | null;
}

const SETTINGS_KEY = 'paperknife_settings_v1';
const HISTORY_KEY = 'paperknife_history_v1';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  haptics: true,
  autoDownload: true,
  defaultAuthor: '',
  autoWipeHistory: false,
  historyLimit: 10,
};

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadInitialHistory(settings: AppSettings): HistoryEntry[] {
  if (settings.autoWipeHistory) {
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // ignore storage errors
    }
    return [];
  }
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, settings.historyLimit) : [];
  } catch {
    return [];
  }
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadInitialHistory(loadInitialSettings()));
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const recentBlobsRef = React.useRef<Map<string, Blob>>(new Map());

  useEffect(() => {
    void ensureExportFolders();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  const isDarkEffective =
    settings.theme === 'dark' || (settings.theme === 'system' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkEffective) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const themeColor = isDarkEffective ? '#0B0D12' : '#F8F9FB';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', themeColor);
    }

    if (Capacitor.isNativePlatform()) {
      void SystemBars.setStyle({
        style: isDarkEffective ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }).catch(() => {
        // ignore if unsupported on older WebView/runtime
      });
    }
  }, [isDarkEffective]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      // ignore
    }
  }, [history]);

  const showToast = useCallback((text: string) => {
    const id = Date.now();
    setToast({ id, text });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 2800);
  }, []);

  const hapticTap = useCallback(() => {
    if (settings.haptics && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(12);
      } catch {
        // ignore unsupported browsers
      }
    }
  }, [settings.haptics]);

  const updateSettings = useCallback(
    (partial: Partial<AppSettings>) => {
      hapticTap();
      setSettings((prev) => {
        const next = { ...prev, ...partial };
        if (partial.historyLimit !== undefined) {
          setHistory((h) => h.slice(0, partial.historyLimit));
        }
        return next;
      });
    },
    [hapticTap]
  );

  const toggleQuickTheme = useCallback(() => {
    hapticTap();
    setSettings((prev) => ({
      ...prev,
      theme: isDarkEffective ? 'light' : 'dark',
    }));
  }, [hapticTap, isDarkEffective]);

  const clearHistory = useCallback(() => {
    hapticTap();
    recentBlobsRef.current.clear();
    setHistory([]);
    showToast('History cleared');
  }, [hapticTap, showToast]);

  const removeHistoryItem = useCallback(
    (id: string) => {
      hapticTap();
      recentBlobsRef.current.delete(id);
      setHistory((prev) => prev.filter((item) => item.id !== id));
    },
    [hapticTap]
  );

  const getRecentBlob = useCallback((historyId: string): Blob | null => {
    return recentBlobsRef.current.get(historyId) ?? null;
  }, []);

  const saveAndRecordExport = useCallback(
    async ({
      blob,
      filename,
      toolId,
      toolTitle,
      category,
      folderCategory,
      forceDownload = true,
    }: ExportParams): Promise<SaveFileResult> => {
      hapticTap();
      const appendHistoryAndToast = (savedName: string, savedPath?: string) => {
        const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const entry: HistoryEntry = {
          id,
          toolId,
          toolTitle,
          category,
          filename: savedName,
          sizeBytes: blob.size,
          timestamp: Date.now(),
        };
        recentBlobsRef.current.set(id, blob);
        while (recentBlobsRef.current.size > 12) {
          const oldestKey = recentBlobsRef.current.keys().next().value;
          if (!oldestKey) break;
          recentBlobsRef.current.delete(oldestKey);
        }
        setHistory((prev) => [entry, ...prev].slice(0, settings.historyLimit));
        showToast(savedPath ? `Saved to ${savedPath}` : `Saved ${savedName}`);
      };

      if (forceDownload || settings.autoDownload) {
        try {
          const result = await saveFile(
            blob,
            filename,
            blob.type || undefined,
            folderCategory || category
          );
          if (result.ok) {
            appendHistoryAndToast(result.filename || filename, result.savedPath);
          } else if (result.method === 'error') {
            showToast(result.message || 'Unable to save file.');
          }
          return result;
        } catch (err) {
          const message =
            err instanceof Error && err.message ? err.message : 'Unable to save file.';
          showToast(message);
          return { ok: false, method: 'error', message };
        }
      }

      appendHistoryAndToast(filename);
      return { ok: true, method: 'web-download', filename };
    },
    [hapticTap, settings.autoDownload, settings.historyLimit, showToast]
  );

  const recordExport = useCallback(
    (params: ExportParams) => {
      void saveAndRecordExport(params);
    },
    [saveAndRecordExport]
  );

  return (
    <AppContext.Provider
      value={{
        settings,
        updateSettings,
        history,
        clearHistory,
        removeHistoryItem,
        hapticTap,
        isDarkEffective,
        toggleQuickTheme,
        recordExport,
        saveAndRecordExport,
        getRecentBlob,
        showToast,
        toast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}
