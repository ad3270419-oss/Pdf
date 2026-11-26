import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { ToolId } from '../data/toolsCatalog';
import { saveFile } from '../utils/nativeSave';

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

interface AppContextValue {
  settings: AppSettings;
  updateSettings: (partial: Partial<AppSettings>) => void;
  history: HistoryEntry[];
  clearHistory: () => void;
  removeHistoryItem: (id: string) => void;
  hapticTap: () => void;
  isDarkEffective: boolean;
  toggleQuickTheme: () => void;
  recordExport: (params: {
    blob: Blob;
    filename: string;
    toolId: ToolId;
    toolTitle: string;
    category: 'pdf' | 'image' | 'audio';
    forceDownload?: boolean;
  }) => void;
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
    setHistory([]);
    showToast('History cleared');
  }, [hapticTap, showToast]);

  const removeHistoryItem = useCallback(
    (id: string) => {
      hapticTap();
      setHistory((prev) => prev.filter((item) => item.id !== id));
    },
    [hapticTap]
  );

  const recordExport = useCallback(
    ({
      blob,
      filename,
      toolId,
      toolTitle,
      category,
      forceDownload = true,
    }: {
      blob: Blob;
      filename: string;
      toolId: ToolId;
      toolTitle: string;
      category: 'pdf' | 'image' | 'audio';
      forceDownload?: boolean;
    }) => {
      hapticTap();
      const appendHistoryAndToast = () => {
        const entry: HistoryEntry = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          toolId,
          toolTitle,
          category,
          filename,
          sizeBytes: blob.size,
          timestamp: Date.now(),
        };
        setHistory((prev) => [entry, ...prev].slice(0, settings.historyLimit));
        showToast(`Saved ${filename}`);
      };

      if (forceDownload || settings.autoDownload) {
        void saveFile(blob, filename, blob.type || undefined)
          .then((result) => {
            if (result.ok) {
              appendHistoryAndToast();
            } else if (result.method === 'error') {
              showToast(result.message || 'Unable to save file.');
            }
          })
          .catch((err) => {
            const message =
              err instanceof Error && err.message ? err.message : 'Unable to save file.';
            showToast(message);
          });
      } else {
        appendHistoryAndToast();
      }
    },
    [hapticTap, settings.autoDownload, settings.historyLimit, showToast]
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
