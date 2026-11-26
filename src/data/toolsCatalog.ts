import {
  FileText,
  Layers,
  Scissors,
  RotateCw,
  ArrowUpDown,
  Hash,
  Type,
  PenTool,
  Zap,
  Palette,
  Wrench,
  Lock,
  Unlock,
  Tag,
  FileImage,
  ImagePlus,
  Image as ImageIcon,
  FileCode,
  RefreshCw,
  Gauge,
  Maximize2,
  Crop,
  ScanLine,
  FolderEdit,
  AudioWaveform,
  ListMusic,
  LucideIcon,
} from 'lucide-react';
import { PdfToolId } from '../components/tools/pdf/PdfSuiteTool';

export type ToolCategory = 'all' | 'pdf' | 'image' | 'audio';

export type ToolSectionId = 'image' | 'audio' | 'edit' | 'optimize' | 'secure' | 'convert';

export type ToolId =
  | PdfToolId
  | 'pdf-text-to-pdf'
  | 'img-converter'
  | 'img-compressor'
  | 'img-resizer'
  | 'img-crop'
  | 'img-docscan'
  | 'img-bulkrename'
  | 'audio-trimmer'
  | 'audio-merger';

export interface UtilityToolDefinition {
  id: ToolId;
  title: string;
  subtitle: string;
  shortTag?: string;
  category: Exclude<ToolCategory, 'all'>;
  section: ToolSectionId;
  icon: LucideIcon;
  badgeBg: string;
  badgeText: string;
}

export const SECTION_ORDER: { id: ToolSectionId; label: string; category: Exclude<ToolCategory, 'all'> }[] = [
  { id: 'edit', label: 'EDIT TOOLS', category: 'pdf' },
  { id: 'optimize', label: 'OPTIMIZE TOOLS', category: 'pdf' },
  { id: 'secure', label: 'SECURE TOOLS', category: 'pdf' },
  { id: 'convert', label: 'CONVERT TOOLS', category: 'pdf' },
  { id: 'image', label: 'IMAGE SUITE', category: 'image' },
  { id: 'audio', label: 'AUDIO SUITE', category: 'audio' },
];

export const TOOLS_CATALOG: UtilityToolDefinition[] = [
  // ================= EDIT TOOLS (PDF) =================
  {
    id: 'pdf-merge',
    title: 'Merge PDF',
    subtitle: 'Combine multiple PDF files into one document.',
    shortTag: 'COMBINE',
    category: 'pdf',
    section: 'edit',
    icon: Layers,
    badgeBg: 'bg-rose-50 dark:bg-rose-500/15',
    badgeText: 'text-rose-500 dark:text-rose-400',
  },
  {
    id: 'pdf-split',
    title: 'Split PDF',
    subtitle: 'Visually extract specific pages or ranges.',
    shortTag: 'EXTRACT',
    category: 'pdf',
    section: 'edit',
    icon: Scissors,
    badgeBg: 'bg-rose-50 dark:bg-rose-500/15',
    badgeText: 'text-rose-500 dark:text-rose-400',
  },
  {
    id: 'pdf-rotate',
    title: 'Rotate PDF',
    subtitle: 'Fix page orientation permanently.',
    category: 'pdf',
    section: 'edit',
    icon: RotateCw,
    badgeBg: 'bg-rose-50 dark:bg-rose-500/15',
    badgeText: 'text-rose-500 dark:text-rose-400',
  },
  {
    id: 'pdf-rearrange',
    title: 'Rearrange PDF',
    subtitle: 'Reorder document pages cleanly.',
    category: 'pdf',
    section: 'edit',
    icon: ArrowUpDown,
    badgeBg: 'bg-rose-50 dark:bg-rose-500/15',
    badgeText: 'text-rose-500 dark:text-rose-400',
  },
  {
    id: 'pdf-pagenumbers',
    title: 'Page Numbers',
    subtitle: 'Add numbering to your documents automatically.',
    category: 'pdf',
    section: 'edit',
    icon: Hash,
    badgeBg: 'bg-rose-50 dark:bg-rose-500/15',
    badgeText: 'text-rose-500 dark:text-rose-400',
  },
  {
    id: 'pdf-watermark',
    title: 'Watermark',
    subtitle: 'Overlay custom text for branding or security.',
    category: 'pdf',
    section: 'edit',
    icon: Type,
    badgeBg: 'bg-rose-50 dark:bg-rose-500/15',
    badgeText: 'text-rose-500 dark:text-rose-400',
  },
  {
    id: 'pdf-signature',
    title: 'Signature',
    subtitle: 'Add your electronic signature to any document.',
    category: 'pdf',
    section: 'edit',
    icon: PenTool,
    badgeBg: 'bg-rose-50 dark:bg-rose-500/15',
    badgeText: 'text-rose-500 dark:text-rose-400',
  },

  // ================= OPTIMIZE TOOLS (PDF) =================
  {
    id: 'pdf-compress',
    title: 'Compress PDF',
    subtitle: 'Optimize your file size for easier sharing.',
    shortTag: 'OPTIMIZE',
    category: 'pdf',
    section: 'optimize',
    icon: Zap,
    badgeBg: 'bg-amber-50 dark:bg-amber-500/15',
    badgeText: 'text-amber-500 dark:text-amber-400',
  },
  {
    id: 'pdf-grayscale',
    title: 'Grayscale',
    subtitle: 'Convert all document pages to black and white.',
    category: 'pdf',
    section: 'optimize',
    icon: Palette,
    badgeBg: 'bg-amber-50 dark:bg-amber-500/15',
    badgeText: 'text-amber-500 dark:text-amber-400',
  },
  {
    id: 'pdf-repair',
    title: 'Repair PDF',
    subtitle: 'Rebuild structure of damaged PDF files.',
    category: 'pdf',
    section: 'optimize',
    icon: Wrench,
    badgeBg: 'bg-amber-50 dark:bg-amber-500/15',
    badgeText: 'text-amber-500 dark:text-amber-400',
  },

  // ================= SECURE TOOLS (PDF) =================
  {
    id: 'pdf-protect',
    title: 'Protect PDF',
    subtitle: 'Secure your documents with strong protection.',
    shortTag: 'SECURE',
    category: 'pdf',
    section: 'secure',
    icon: Lock,
    badgeBg: 'bg-indigo-50 dark:bg-indigo-500/15',
    badgeText: 'text-indigo-500 dark:text-indigo-400',
  },
  {
    id: 'pdf-unlock',
    title: 'Unlock PDF',
    subtitle: 'Remove restrictions from your PDF files.',
    category: 'pdf',
    section: 'secure',
    icon: Unlock,
    badgeBg: 'bg-indigo-50 dark:bg-indigo-500/15',
    badgeText: 'text-indigo-500 dark:text-indigo-400',
  },
  {
    id: 'pdf-metadata',
    title: 'Metadata',
    subtitle: 'Edit document properties for better privacy.',
    category: 'pdf',
    section: 'secure',
    icon: Tag,
    badgeBg: 'bg-indigo-50 dark:bg-indigo-500/15',
    badgeText: 'text-indigo-500 dark:text-indigo-400',
  },

  // ================= CONVERT TOOLS (PDF) =================
  {
    id: 'pdf-text-to-pdf',
    title: 'Text to PDF',
    subtitle: 'Turn typed notes or .txt files into a PDF.',
    category: 'pdf',
    section: 'convert',
    icon: FileText,
    badgeBg: 'bg-emerald-50 dark:bg-emerald-500/15',
    badgeText: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'pdf-to-image',
    title: 'PDF to Image',
    subtitle: 'Convert document pages into crisp images.',
    category: 'pdf',
    section: 'convert',
    icon: FileImage,
    badgeBg: 'bg-emerald-50 dark:bg-emerald-500/15',
    badgeText: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'image-to-pdf',
    title: 'Image to PDF',
    subtitle: 'Convert JPG, PNG, and WebP into a PDF.',
    category: 'pdf',
    section: 'convert',
    icon: ImagePlus,
    badgeBg: 'bg-emerald-50 dark:bg-emerald-500/15',
    badgeText: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'pdf-extract-images',
    title: 'Extract Images',
    subtitle: 'Pull embedded snapshots from a PDF file.',
    category: 'pdf',
    section: 'convert',
    icon: ImageIcon,
    badgeBg: 'bg-emerald-50 dark:bg-emerald-500/15',
    badgeText: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'pdf-to-text',
    title: 'PDF to Text',
    subtitle: 'Extract plain text from your PDF documents.',
    category: 'pdf',
    section: 'convert',
    icon: FileCode,
    badgeBg: 'bg-emerald-50 dark:bg-emerald-500/15',
    badgeText: 'text-emerald-600 dark:text-emerald-400',
  },

  // ================= IMAGE SUITE (I1 - I6) =================
  {
    id: 'img-converter',
    title: 'Format Converter',
    subtitle: 'Convert between JPG, PNG, WEBP, and BMP.',
    shortTag: 'CONVERT',
    category: 'image',
    section: 'image',
    icon: RefreshCw,
    badgeBg: 'bg-sky-50 dark:bg-sky-500/15',
    badgeText: 'text-sky-500 dark:text-sky-400',
  },
  {
    id: 'img-compressor',
    title: 'Target Compressor',
    subtitle: 'Shrink images under 50KB, 100KB, or 200KB.',
    shortTag: 'OPTIMIZE',
    category: 'image',
    section: 'image',
    icon: Gauge,
    badgeBg: 'bg-amber-50 dark:bg-amber-500/15',
    badgeText: 'text-amber-500 dark:text-amber-400',
  },
  {
    id: 'img-resizer',
    title: 'Dimension Resizer',
    subtitle: 'Scale by exact pixels or percentage.',
    category: 'image',
    section: 'image',
    icon: Maximize2,
    badgeBg: 'bg-sky-50 dark:bg-sky-500/15',
    badgeText: 'text-sky-500 dark:text-sky-400',
  },
  {
    id: 'img-crop',
    title: 'Crop & Aspect Ratio',
    subtitle: 'Freeform, 1:1, 4:5, 16:9, and Passport size.',
    category: 'image',
    section: 'image',
    icon: Crop,
    badgeBg: 'bg-sky-50 dark:bg-sky-500/15',
    badgeText: 'text-sky-500 dark:text-sky-400',
  },
  {
    id: 'img-docscan',
    title: 'Document Scanner',
    subtitle: 'High-contrast B&W and grayscale scan filter.',
    shortTag: 'SCAN',
    category: 'image',
    section: 'image',
    icon: ScanLine,
    badgeBg: 'bg-sky-50 dark:bg-sky-500/15',
    badgeText: 'text-sky-500 dark:text-sky-400',
  },
  {
    id: 'img-bulkrename',
    title: 'Bulk Renamer',
    subtitle: 'Rename multiple images and export as ZIP.',
    category: 'image',
    section: 'image',
    icon: FolderEdit,
    badgeBg: 'bg-sky-50 dark:bg-sky-500/15',
    badgeText: 'text-sky-500 dark:text-sky-400',
  },

  // ================= AUDIO SUITE (A1 - A2) =================
  {
    id: 'audio-trimmer',
    title: 'Audio Trimmer',
    subtitle: 'Cut tracks on a waveform timeline to WAV/MP3.',
    shortTag: 'TRIM',
    category: 'audio',
    section: 'audio',
    icon: AudioWaveform,
    badgeBg: 'bg-violet-50 dark:bg-violet-500/15',
    badgeText: 'text-violet-500 dark:text-violet-400',
  },
  {
    id: 'audio-merger',
    title: 'Audio Merger',
    subtitle: 'Reorder and join multiple audio clips.',
    category: 'audio',
    section: 'audio',
    icon: ListMusic,
    badgeBg: 'bg-violet-50 dark:bg-violet-500/15',
    badgeText: 'text-violet-500 dark:text-violet-400',
  },
];
