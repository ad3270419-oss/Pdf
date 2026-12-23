import React, { useMemo } from 'react';
import { Search, X, ChevronRight } from 'lucide-react';
import {
  TOOLS_CATALOG,
  SECTION_ORDER,
  ToolCategory,
  ToolId,
} from '../data/toolsCatalog';
import PaperKnifeLogo from './PaperKnifeLogo';
import { useAppContext } from '../context/AppContext';

interface AndroidToolsViewProps {
  selectedCategory: ToolCategory;
  onSelectCategory: (category: ToolCategory) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenTool: (toolId: ToolId) => void;
}

const CATEGORY_CHIPS: { id: ToolCategory; label: string }[] = [
  { id: 'all', label: 'All Tools' },
  { id: 'pdf', label: 'PDF / Docs' },
  { id: 'image', label: 'Image Suite' },
  { id: 'audio', label: 'Audio Suite' },
];

export default function AndroidToolsView({
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onOpenTool,
}: AndroidToolsViewProps) {
  const { hapticTap } = useAppContext();

  const groupedSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SECTION_ORDER.map((section) => {
      const items = TOOLS_CATALOG.filter((tool) => {
        if (tool.section !== section.id) return false;
        if (selectedCategory !== 'all' && tool.category !== selectedCategory) return false;
        if (!q) return true;
        return (
          tool.title.toLowerCase().includes(q) ||
          tool.subtitle.toLowerCase().includes(q) ||
          section.label.toLowerCase().includes(q)
        );
      });
      return { ...section, items };
    }).filter((s) => s.items.length > 0);
  }, [selectedCategory, searchQuery]);

  return (
    <div className="space-y-5 pb-4">
      {/* Large Native Page Title */}
      <h1 className="text-[30px] leading-tight font-extrabold tracking-tight text-slate-900 dark:text-white pt-2">
        All Tools
      </h1>

      {/* Search Bar + Horizontal Category Filter Chip Bar */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-[18px] h-[18px] text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search for a tool..."
            className="w-full h-12 pl-11 pr-10 rounded-2xl bg-white dark:bg-[#141720] border border-slate-100 dark:border-slate-800/80 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 shadow-[0_2px_12px_rgba(15,23,42,0.04)] focus:outline-none focus:ring-2 focus:ring-rose-500/30 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Compact Horizontal Category Filter Chips */}
        <div
          role="tablist"
          aria-label="Filter tools by category"
          className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar"
        >
          {CATEGORY_CHIPS.map((chip) => {
            const active = selectedCategory === chip.id;
            return (
              <button
                key={chip.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => {
                  hapticTap();
                  onSelectCategory(chip.id);
                }}
                className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#0B0D12] text-white dark:bg-[#F43F5E] dark:text-white shadow-sm'
                    : 'bg-white dark:bg-[#141720] text-slate-600 dark:text-slate-400 border border-slate-100 dark:border-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Categorized Single-Column Minimal Rows (Matches Screenshots 3-5) */}
      {groupedSections.length === 0 ? (
        <div className="bg-white dark:bg-[#141720] rounded-[26px] p-9 text-center border border-slate-100 dark:border-slate-800/80 shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
          <p className="text-sm font-bold text-slate-900 dark:text-white">No tools found</p>
          <button
            type="button"
            onClick={() => {
              onSelectCategory('all');
              onSearchChange('');
            }}
            className="mt-3 px-4 py-2 rounded-xl bg-slate-900 dark:bg-rose-500 text-white text-xs font-bold cursor-pointer"
          >
            Show All Tools
          </button>
        </div>
      ) : (
        <div className="space-y-6 pt-1">
          {groupedSections.map((section) => (
            <section key={section.id} className="space-y-2.5">
              <h2 className="px-1 text-[11px] font-bold tracking-[0.14em] text-slate-500 dark:text-slate-400 uppercase">
                {section.label}
              </h2>

              <div className="space-y-2.5">
                {section.items.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => {
                        hapticTap();
                        onOpenTool(tool.id);
                      }}
                      className="w-full text-left bg-white dark:bg-[#141720] rounded-[24px] px-4 py-3.5 shadow-[0_2px_12px_rgba(15,23,42,0.035)] border border-slate-100/90 dark:border-slate-800/80 hover:border-slate-200 dark:hover:border-slate-700 active:scale-[0.985] transition-all flex items-center gap-4 cursor-pointer"
                    >
                      <div
                        className={`w-12 h-12 rounded-2xl ${tool.badgeBg} ${tool.badgeText} flex items-center justify-center shrink-0`}
                      >
                        <Icon className="w-[21px] h-[21px]" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-bold text-slate-900 dark:text-white truncate">
                          {tool.title}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {tool.subtitle}
                        </p>
                      </div>

                      <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Subtle Bottom Version Mark (Matches Screenshot 5) */}
      <div className="pt-6 pb-2 flex flex-col items-center justify-center gap-2 text-center">
        <PaperKnifeLogo className="w-5 h-5 opacity-60" muted />
        <span className="text-[10px] font-semibold tracking-[0.22em] text-slate-300 dark:text-slate-600 uppercase">
          POCKETFORGE VERSION 1.1.0
        </span>
      </div>
    </div>
  );
}
