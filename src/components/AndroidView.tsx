import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import {
  Home,
  LayoutGrid,
  History,
  Settings,
  Plus,
  Moon,
  Sun,
  Upload,
  ChevronRight,
  Heart,
  ShieldCheck,
  ArrowLeft,
  FileText,
  Image as ImageIcon,
  ImagePlus,
  Headphones,
  Layers,
  Zap,
  ScanLine,
  AudioWaveform,
  X,
} from 'lucide-react';
import AndroidToolsView from './AndroidToolsView';
import AndroidHistoryView from './AndroidHistoryView';
import AndroidSettingsView from './AndroidSettingsView';
import PaperKnifeLogo from './PaperKnifeLogo';
import { TOOLS_CATALOG, ToolCategory, ToolId } from '../data/toolsCatalog';
import { useAppContext } from '../context/AppContext';
import ImageConverterTool from './tools/image/ImageConverterTool';
import ImageCompressorTool from './tools/image/ImageCompressorTool';
import ImageResizerTool from './tools/image/ImageResizerTool';
import ImageCropTool from './tools/image/ImageCropTool';
import DocScanEffectTool from './tools/image/DocScanEffectTool';
import BulkRenameTool from './tools/image/BulkRenameTool';
import AudioTrimmerTool from './tools/audio/AudioTrimmerTool';
import AudioMergerTool from './tools/audio/AudioMergerTool';
import TextToPdfTool from './tools/pdf/TextToPdfTool';
import ImageToPdfTool from './tools/pdf/ImageToPdfTool';
import PdfSuiteTool, { PdfToolId } from './tools/pdf/PdfSuiteTool';

type ActiveTab = 'home' | 'tools' | 'history' | 'settings';

const CORE_ENGINES: {
  id: ToolId;
  title: string;
  tag: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeBg: string;
  badgeText: string;
}[] = [
  {
    id: 'pdf-merge',
    title: 'Merge',
    tag: 'COMBINE',
    icon: Layers,
    badgeBg: 'bg-rose-50 dark:bg-rose-500/15',
    badgeText: 'text-rose-500 dark:text-rose-400',
  },
  {
    id: 'img-compressor',
    title: 'Compress',
    tag: 'OPTIMIZE',
    icon: Zap,
    badgeBg: 'bg-amber-50 dark:bg-amber-500/15',
    badgeText: 'text-amber-500 dark:text-amber-400',
  },
  {
    id: 'img-docscan',
    title: 'Doc Scan',
    tag: 'SCAN',
    icon: ScanLine,
    badgeBg: 'bg-sky-50 dark:bg-sky-500/15',
    badgeText: 'text-sky-500 dark:text-sky-400',
  },
  {
    id: 'audio-trimmer',
    title: 'Audio Trim',
    tag: 'CUT',
    icon: AudioWaveform,
    badgeBg: 'bg-indigo-50 dark:bg-indigo-500/15',
    badgeText: 'text-indigo-500 dark:text-indigo-400',
  },
];

export default function AndroidView() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [selectedCategory, setSelectedCategory] = useState<ToolCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeToolId, setActiveToolId] = useState<ToolId | null>(null);
  const [isQuickSheetOpen, setIsQuickSheetOpen] = useState<boolean>(false);

  const { isDarkEffective, toggleQuickTheme, hapticTap, showToast, toast } = useAppContext();

  const navStateRef = useRef({
    isQuickSheetOpen: false,
    activeToolId: null as ToolId | null,
    activeTab: 'home' as ActiveTab,
  });
  navStateRef.current = { isQuickSheetOpen, activeToolId, activeTab };
  const tabHistoryRef = useRef<ActiveTab[]>([]);
  const lastBackPressRef = useRef<number>(0);

  const pushCurrentTab = (nextTab: ActiveTab) => {
    const curr = navStateRef.current.activeTab;
    if (curr === nextTab) return;
    const stack = tabHistoryRef.current;
    if (stack[stack.length - 1] !== curr) {
      stack.push(curr);
      if (stack.length > 20) stack.shift();
    }
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let listenerHandle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;

    void CapacitorApp.addListener('backButton', () => {
      // Allow any open in-tool overlay (e.g., full-screen page viewer) to close first
      const backEvent = new CustomEvent('pocketforge:back', { cancelable: true });
      window.dispatchEvent(backEvent);
      if (backEvent.defaultPrevented) {
        hapticTap();
        lastBackPressRef.current = 0;
        return;
      }

      const state = navStateRef.current;
      if (state.isQuickSheetOpen) {
        hapticTap();
        setIsQuickSheetOpen(false);
        return;
      }
      if (state.activeToolId) {
        // Return to the exact tab the tool was opened from
        hapticTap();
        lastBackPressRef.current = 0;
        setActiveToolId(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const prevTab = tabHistoryRef.current.pop();
      if (prevTab && prevTab !== state.activeTab) {
        hapticTap();
        lastBackPressRef.current = 0;
        setActiveTab(prevTab);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (state.activeTab !== 'home') {
        hapticTap();
        lastBackPressRef.current = 0;
        setActiveTab('home');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      // On app Home screen with no back history: press/swipe back twice within 2 seconds to exit
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        lastBackPressRef.current = 0;
        void CapacitorApp.exitApp();
      } else {
        lastBackPressRef.current = now;
        showToast('Press back again to exit');
      }
    }).then((handle) => {
      if (cancelled) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    });

    return () => {
      cancelled = true;
      if (listenerHandle) {
        void listenerHandle.remove();
      }
    };
  }, [hapticTap, showToast]);

  const activeTool = activeToolId
    ? TOOLS_CATALOG.find((t) => t.id === activeToolId) || null
    : null;

  const handleOpenTool = (toolId: ToolId) => {
    hapticTap();
    setActiveToolId(toolId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSwitchTab = (tab: ActiveTab) => {
    hapticTap();
    if (!activeToolId) {
      pushCurrentTab(tab);
    } else if (tab !== activeTab) {
      pushCurrentTab(tab);
    }
    setActiveToolId(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickSheetSelect = (category: Exclude<ToolCategory, 'all'>) => {
    hapticTap();
    setIsQuickSheetOpen(false);
    pushCurrentTab('tools');
    setActiveToolId(null);
    setActiveTab('tools');
    setSelectedCategory(category);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderActiveToolWorkspace = () => {
    if (!activeTool) return null;
    switch (activeTool.id) {
      case 'img-converter':
        return <ImageConverterTool />;
      case 'img-compressor':
        return <ImageCompressorTool />;
      case 'img-resizer':
        return <ImageResizerTool />;
      case 'img-crop':
        return <ImageCropTool />;
      case 'img-docscan':
        return <DocScanEffectTool />;
      case 'img-bulkrename':
        return <BulkRenameTool />;
      case 'audio-trimmer':
        return <AudioTrimmerTool />;
      case 'audio-merger':
        return <AudioMergerTool />;
      case 'pdf-text-to-pdf':
        return <TextToPdfTool />;
      case 'image-to-pdf':
        return <ImageToPdfTool />;
      default:
        return (
          <PdfSuiteTool
            toolId={activeTool.id as PdfToolId}
            toolTitle={activeTool.title}
            toolDescription={activeTool.subtitle}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#0B0D12] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Centered Responsive Mobile-Native Column */}
      <div className="w-full max-w-[540px] mx-auto min-h-screen flex flex-col relative">
        {activeTool ? (
          /* ================= DEDICATED FULL-SCREEN TOOL VIEW ================= */
          <div className="flex-1 flex flex-col">
            <header
              style={{
                paddingTop: 'var(--sat)',
                paddingLeft: 'max(1rem, var(--sal))',
                paddingRight: 'max(1rem, var(--sar))',
              }}
              className="sticky top-0 z-30 bg-[#F8F9FB]/92 dark:bg-[#0B0D12]/92 backdrop-blur-md border-b border-slate-200/50 dark:border-slate-800/60"
            >
              <div className="h-16 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setActiveToolId(null);
                  }}
                  aria-label="Go back"
                  className="w-10 h-10 rounded-full bg-white dark:bg-[#141720] border border-slate-200/70 dark:border-slate-800 flex items-center justify-center text-slate-800 dark:text-slate-100 shadow-xs active:scale-95 transition-transform cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className={`w-9 h-9 rounded-xl ${activeTool.badgeBg} ${activeTool.badgeText} flex items-center justify-center shrink-0`}
                  >
                    <activeTool.icon className="w-[18px] h-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                      {activeTool.title}
                    </h1>
                    <p className="text-[11px] text-slate-400 truncate">{activeTool.subtitle}</p>
                  </div>
                </div>
              </div>
            </header>

            <main
              style={{
                paddingLeft: 'max(1rem, var(--sal))',
                paddingRight: 'max(1rem, var(--sar))',
                paddingBottom: 'calc(3rem + var(--sab))',
              }}
              className="flex-1 pt-5"
            >
              {renderActiveToolWorkspace()}
            </main>
          </div>
        ) : (
          /* ================= 4-TAB SHELL VIEW ================= */
          <>
            {/* Top Safe-Area Backdrop so scrolled cards glide softly behind the notch */}
            <div
              aria-hidden="true"
              style={{ height: 'var(--sat)' }}
              className="fixed top-0 left-0 right-0 z-30 bg-[#F8F9FB]/90 dark:bg-[#0B0D12]/90 backdrop-blur-md pointer-events-none"
            />
            <main
              style={{
                paddingTop: 'calc(1rem + var(--sat))',
                paddingLeft: 'max(1.25rem, var(--sal))',
                paddingRight: 'max(1.25rem, var(--sar))',
                paddingBottom: 'calc(7rem + var(--sab))',
              }}
              className="flex-1"
            >
              {activeTab === 'home' && (
                <div className="space-y-6">
                  {/* Minimal Native Home Top Bar (Matches Screenshot 2) */}
                  <header className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-3">
                      <PaperKnifeLogo className="w-7 h-7" />
                      <div>
                        <div className="text-[19px] leading-none font-extrabold tracking-tight text-slate-900 dark:text-white">
                          PocketForge
                        </div>
                        <div className="text-[10px] font-extrabold tracking-[0.14em] text-[#F43F5E] uppercase mt-1">
                          SECURE ENGINE
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={toggleQuickTheme}
                      aria-label="Toggle theme"
                      className="w-10 h-10 rounded-full bg-white dark:bg-[#141720] border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.05)] flex items-center justify-center text-slate-600 dark:text-slate-300 active:scale-95 transition-transform cursor-pointer"
                    >
                      {isDarkEffective ? (
                        <Sun className="w-[18px] h-[18px] text-amber-400" />
                      ) : (
                        <Moon className="w-[18px] h-[18px]" />
                      )}
                    </button>
                  </header>

                  {/* Dark Gradient Hero Card: Select File (Matches Screenshot 2) */}
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setIsQuickSheetOpen(true);
                    }}
                    className="w-full text-left rounded-[30px] p-6 bg-gradient-to-br from-[#131418] via-[#1B1317] to-[#3A1320] text-white shadow-[0_14px_34px_rgba(15,23,42,0.16)] active:scale-[0.985] transition-transform cursor-pointer relative overflow-hidden"
                  >
                    <div className="flex items-start justify-between gap-4 mb-10">
                      <div className="w-13 h-13 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/10">
                        <Upload className="w-6 h-6 text-white" />
                      </div>
                      <span className="px-3.5 py-1.5 rounded-full bg-[#F43F5E] text-[10px] font-extrabold tracking-[0.12em] uppercase text-white shadow-sm">
                        START SESSION
                      </span>
                    </div>

                    <div className="text-[28px] leading-tight font-extrabold tracking-tight">
                      Select File
                    </div>
                    <div className="text-[11px] font-semibold tracking-[0.1em] text-slate-300/80 uppercase mt-1.5">
                      PDF · IMAGE · AUDIO FROM DEVICE
                    </div>
                  </button>

                  {/* CORE ENGINES: Most-used Image to PDF + 2x2 Grid */}
                  <section className="space-y-3">
                    <h2 className="px-1 text-[11px] font-bold tracking-[0.14em] text-slate-400 dark:text-slate-500 uppercase">
                      CORE ENGINES
                    </h2>

                    <button
                      type="button"
                      onClick={() => handleOpenTool('image-to-pdf')}
                      className="w-full text-left bg-white dark:bg-[#141720] rounded-[26px] p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-emerald-200/70 dark:border-emerald-500/30 hover:border-emerald-300 dark:hover:border-emerald-500/50 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-between gap-3.5"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <ImagePlus className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[16px] font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                            Image to PDF
                          </div>
                          <div className="text-[10px] font-bold tracking-[0.12em] text-emerald-600 dark:text-emerald-400 uppercase mt-1 truncate">
                            PHOTOS TO PDF · MOST USED
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                    </button>

                    <div className="grid grid-cols-2 gap-3.5">
                      {CORE_ENGINES.map((engine) => {
                        const Icon = engine.icon;
                        return (
                          <button
                            key={engine.id}
                            type="button"
                            onClick={() => handleOpenTool(engine.id)}
                            className="text-left bg-white dark:bg-[#141720] rounded-[26px] p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] border border-slate-100/90 dark:border-slate-800/80 hover:border-slate-200 dark:hover:border-slate-700 active:scale-[0.97] transition-all cursor-pointer"
                          >
                            <div
                              className={`w-11 h-11 rounded-2xl ${engine.badgeBg} ${engine.badgeText} flex items-center justify-center mb-4`}
                            >
                              <Icon className="w-5 h-5" />
                            </div>
                            <div className="text-[16px] font-extrabold text-slate-900 dark:text-white leading-tight">
                              {engine.title}
                            </div>
                            <div className="text-[10px] font-bold tracking-[0.12em] text-slate-400 dark:text-slate-500 uppercase mt-1">
                              {engine.tag}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Coral-Rose More Engines Banner (Matches Screenshot 2) */}
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setSelectedCategory('all');
                      setActiveTab('tools');
                    }}
                    className="w-full text-left rounded-[28px] p-5 bg-gradient-to-r from-[#F43F5E] to-[#FB5272] text-white shadow-[0_12px_28px_rgba(244,63,94,0.28)] active:scale-[0.985] transition-transform cursor-pointer flex items-center justify-between gap-4 relative overflow-hidden"
                  >
                    <div className="flex items-center gap-4 relative z-10">
                      <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0">
                        <LayoutGrid className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <div className="text-base font-extrabold tracking-tight">More Engines</div>
                        <div className="text-[10px] font-bold tracking-[0.14em] text-white/85 uppercase mt-0.5">
                          FULL CATALOG
                        </div>
                      </div>
                    </div>

                    <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0 relative z-10">
                      <ChevronRight className="w-4 h-4 text-white" />
                    </div>
                  </button>

                  {/* Dark Offline Privacy Card (Matches Screenshot 2 Bottom Card) */}
                  <button
                    type="button"
                    onClick={() => handleSwitchTab('settings')}
                    className="w-full text-left rounded-[26px] p-4 bg-[#0B0D12] dark:bg-[#141720] text-white border border-slate-800/70 shadow-sm active:scale-[0.985] transition-transform cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center shrink-0">
                        <Heart className="w-5 h-5 text-[#F43F5E] fill-[#F43F5E]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold truncate">Private by Design</div>
                        <div className="text-[10px] font-bold tracking-[0.12em] text-slate-400 uppercase mt-0.5 truncate">
                          100% ON-DEVICE · ZERO UPLOADS
                        </div>
                      </div>
                    </div>
                    <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0 text-slate-300">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                  </button>
                </div>
              )}

              {activeTab === 'tools' && (
                <AndroidToolsView
                  selectedCategory={selectedCategory}
                  onSelectCategory={setSelectedCategory}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  onOpenTool={handleOpenTool}
                />
              )}

              {activeTab === 'history' && (
                <AndroidHistoryView
                  onOpenTool={handleOpenTool}
                  onGoToTools={() => handleSwitchTab('tools')}
                />
              )}

              {activeTab === 'settings' && <AndroidSettingsView />}
            </main>

            {/* ================= FIXED 4-TAB BOTTOM BAR + RAISED CORAL `+` ================= */}
            <nav
              aria-label="Primary Navigation"
              className="fixed bottom-0 left-0 right-0 z-40 flex justify-center pointer-events-none"
            >
              <div
                style={{
                  paddingBottom: 'var(--sab)',
                  paddingLeft: 'max(0.5rem, var(--sal))',
                  paddingRight: 'max(0.5rem, var(--sar))',
                }}
                className="w-full max-w-[540px] bg-white/95 dark:bg-[#11131B]/95 backdrop-blur-lg border-t border-slate-200/70 dark:border-slate-800/80 pointer-events-auto shadow-[0_-4px_20px_rgba(15,23,42,0.04)]"
              >
                <div className="h-[72px] grid grid-cols-5 items-center">
                {/* Home */}
                <button
                  type="button"
                  onClick={() => handleSwitchTab('home')}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                    activeTab === 'home'
                      ? 'text-[#F43F5E]'
                      : 'text-slate-400 dark:text-slate-500 hover:text-slate-600'
                  }`}
                >
                  <Home className="w-[21px] h-[21px]" strokeWidth={activeTab === 'home' ? 2.4 : 1.9} />
                  <span className="text-[10px] font-bold">Home</span>
                </button>

                {/* Tools */}
                <button
                  type="button"
                  onClick={() => handleSwitchTab('tools')}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                    activeTab === 'tools'
                      ? 'text-[#F43F5E]'
                      : 'text-slate-400 dark:text-slate-500 hover:text-slate-600'
                  }`}
                >
                  <LayoutGrid
                    className="w-[21px] h-[21px]"
                    strokeWidth={activeTab === 'tools' ? 2.4 : 1.9}
                  />
                  <span className="text-[10px] font-bold">Tools</span>
                </button>

                {/* Center Raised Coral-Rose `+` Rounded Square Button (Matches Screenshots) */}
                <div className="flex items-center justify-center -mt-7">
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setIsQuickSheetOpen(true);
                    }}
                    aria-label="Quick select file type"
                    className="w-14 h-14 rounded-[20px] bg-[#F43F5E] hover:bg-[#E11D48] text-white border-[4px] border-[#F8F9FB] dark:border-[#0B0D12] shadow-[0_8px_22px_rgba(244,63,94,0.42)] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                  >
                    <Plus className="w-7 h-7 stroke-[2.6]" />
                  </button>
                </div>

                {/* History */}
                <button
                  type="button"
                  onClick={() => handleSwitchTab('history')}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                    activeTab === 'history'
                      ? 'text-[#F43F5E]'
                      : 'text-slate-400 dark:text-slate-500 hover:text-slate-600'
                  }`}
                >
                  <History
                    className="w-[21px] h-[21px]"
                    strokeWidth={activeTab === 'history' ? 2.4 : 1.9}
                  />
                  <span className="text-[10px] font-bold">History</span>
                </button>

                {/* Settings */}
                <button
                  type="button"
                  onClick={() => handleSwitchTab('settings')}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                    activeTab === 'settings'
                      ? 'text-[#F43F5E]'
                      : 'text-slate-400 dark:text-slate-500 hover:text-slate-600'
                  }`}
                >
                  <Settings
                    className="w-[21px] h-[21px]"
                    strokeWidth={activeTab === 'settings' ? 2.4 : 1.9}
                  />
                  <span className="text-[10px] font-bold">Settings</span>
                </button>
                </div>
              </div>
            </nav>
          </>
        )}
      </div>

      {/* ================= BOTTOM SHEET MODAL (TRIGGERED BY `+` OR HERO) ================= */}
      {isQuickSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end justify-center p-0 sm:p-4"
          onClick={() => setIsQuickSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              paddingBottom: 'calc(1.75rem + var(--sab))',
              paddingLeft: 'max(1.25rem, var(--sal))',
              paddingRight: 'max(1.25rem, var(--sar))',
            }}
            className="w-full max-w-[540px] bg-[#F8F9FB] dark:bg-[#141720] rounded-t-[32px] sm:rounded-[32px] pt-5 border-t sm:border border-slate-200/70 dark:border-slate-800 shadow-2xl space-y-4"
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-1" />

            <div className="flex items-center justify-between px-1">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Start Session
              </h2>
              <button
                type="button"
                onClick={() => setIsQuickSheetOpen(false)}
                aria-label="Close sheet"
                className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsQuickSheetOpen(false);
                  handleOpenTool('image-to-pdf');
                }}
                className="w-full p-4 rounded-[24px] bg-white dark:bg-[#0B0D12] border border-emerald-200/70 dark:border-emerald-500/30 shadow-[0_2px_10px_rgba(15,23,42,0.03)] active:scale-[0.985] transition-transform flex items-center justify-between gap-3.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <ImagePlus className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                      Image to PDF
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Combine photos into one PDF
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600" />
              </button>

              <button
                type="button"
                onClick={() => handleQuickSheetSelect('pdf')}
                className="w-full p-4 rounded-[24px] bg-white dark:bg-[#0B0D12] border border-slate-100 dark:border-slate-800/80 shadow-[0_2px_10px_rgba(15,23,42,0.03)] active:scale-[0.985] transition-transform flex items-center justify-between gap-3.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                      Select Document
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      PDF &amp; Text tools
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600" />
              </button>

              <button
                type="button"
                onClick={() => handleQuickSheetSelect('image')}
                className="w-full p-4 rounded-[24px] bg-white dark:bg-[#0B0D12] border border-slate-100 dark:border-slate-800/80 shadow-[0_2px_10px_rgba(15,23,42,0.03)] active:scale-[0.985] transition-transform flex items-center justify-between gap-3.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                      Select Image
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Convert, compress, scan &amp; crop
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600" />
              </button>

              <button
                type="button"
                onClick={() => handleQuickSheetSelect('audio')}
                className="w-full p-4 rounded-[24px] bg-white dark:bg-[#0B0D12] border border-slate-100 dark:border-slate-800/80 shadow-[0_2px_10px_rgba(15,23,42,0.03)] active:scale-[0.985] transition-transform flex items-center justify-between gap-3.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-violet-50 dark:bg-violet-500/15 text-violet-500 flex items-center justify-center shrink-0">
                    <Headphones className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                      Select Audio
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Trim waveform &amp; merge tracks
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Minimal Floating Toast Notification */}
      {toast && (
        <div
          style={{ top: 'calc(1rem + var(--sat))' }}
          className="fixed left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-full bg-[#0B0D12] dark:bg-white text-white dark:text-slate-950 text-xs font-bold shadow-lg pointer-events-none text-center"
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
