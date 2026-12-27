import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { triggerBlobDownload } from './image/imageUtils';

export interface SaveFileResult {
  ok: boolean;
  method: 'native-saved' | 'native-share' | 'web-download' | 'cancelled' | 'error';
  savedPath?: string;
  filename?: string;
  message?: string;
}

const MAX_FILENAME_LENGTH = 120;
const APP_EXPORT_FOLDER = 'PocketForge';

function truncateUtf16Safe(str: string, maxUnits: number): string {
  if (str.length <= maxUnits) return str;
  let result = '';
  for (const ch of str) {
    if (result.length + ch.length > maxUnits) break;
    result += ch;
  }
  return result;
}

/**
 * Sanitises a filename for safe filesystem storage:
 * - Removes / \ : * ? " < > | and ASCII control characters
 * - Trims whitespace and prevents empty or dot-only names
 * - Enforces max 120 UTF-16 code units while preserving the file extension
 * - Falls back to "file" when empty
 */
export function sanitiseFilename(rawName: string): string {
  if (typeof rawName !== 'string') return 'file';

  // Remove control chars (0x00-0x1F, 0x7F) and forbidden path/filename chars
  let cleaned = rawName
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[/\\:*?"<>|]/g, '')
    .trim();

  // Reject empty or dot/whitespace-only names
  if (!cleaned || /^[.\s]+$/.test(cleaned)) {
    return 'file';
  }

  // Strip leading dots and collapse repeated dots to avoid hidden files or traversal
  cleaned = cleaned.replace(/^\.+/, '').replace(/\.{2,}/g, '.').trim();
  if (!cleaned || /^[.\s]+$/.test(cleaned)) {
    return 'file';
  }

  if (cleaned.length > MAX_FILENAME_LENGTH) {
    const lastDot = cleaned.lastIndexOf('.');
    const hasExtension = lastDot > 0 && lastDot < cleaned.length - 1;
    const ext = hasExtension ? cleaned.slice(lastDot) : '';

    if (ext && ext.length <= 20 && ext.length < MAX_FILENAME_LENGTH) {
      const stem = cleaned.slice(0, lastDot);
      const maxStem = MAX_FILENAME_LENGTH - ext.length;
      const truncatedStem = truncateUtf16Safe(stem, maxStem).trimEnd();
      cleaned = (truncatedStem || 'file') + ext;
    } else {
      cleaned = truncateUtf16Safe(cleaned, MAX_FILENAME_LENGTH).trim();
    }
  }

  if (!cleaned || /^[.\s]+$/.test(cleaned)) {
    return 'file';
  }

  return cleaned;
}

/**
 * Strips the leading "data:...;base64," prefix from a FileReader Data URL.
 */
export function stripDataUrlPrefix(dataUrl: string): string {
  if (typeof dataUrl !== 'string') return '';
  const match = dataUrl.match(/^data:[^,]*;base64,/i);
  if (match) {
    return dataUrl.slice(match[0].length);
  }
  if (dataUrl.startsWith('data:')) {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx !== -1) {
      return dataUrl.slice(commaIdx + 1);
    }
  }
  return dataUrl;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to encode file data.'));
        return;
      }
      resolve(stripDataUrlPrefix(result));
    };
    reader.onerror = () => {
      reject(new Error(reader.error?.message || 'Unable to read file into memory.'));
    };
    reader.onabort = () => {
      reject(new Error('File reading was aborted.'));
    };
    try {
      reader.readAsDataURL(blob);
    } catch (err) {
      reject(err instanceof Error ? err : new Error('File is too large to process on this device.'));
    }
  });
}

function isUserCancelledError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /cancel|dismiss|abort/i.test(msg);
}

function splitNameAndExt(filename: string): { stem: string; ext: string } {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot > 0 && lastDot < filename.length - 1) {
    return { stem: filename.slice(0, lastDot), ext: filename.slice(lastDot) };
  }
  return { stem: filename, ext: '' };
}

export type ExportFolderCategory = 'pdf' | 'image' | 'audio';

const FOLDER_NAMES: Record<ExportFolderCategory, string> = {
  pdf: 'PDF',
  image: 'Image',
  audio: 'Audio',
};

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif', '.avif', '.svg']);
const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac', '.opus']);
const DOC_EXTENSIONS = new Set(['.pdf', '.txt', '.md', '.doc', '.docx']);

/**
 * Determines which PocketForge subfolder ("PDF", "Image", or "Audio") a file belongs in.
 * Checks file extension and MIME type first so image/audio outputs from PDF tools land in Image/Audio,
 * then falls back to the provided category hint (useful for .zip archives).
 */
export function resolveExportSubfolder(
  filename: string,
  mimeType?: string,
  categoryHint?: ExportFolderCategory
): string {
  const lower = (filename || '').toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx !== -1 ? lower.slice(dotIdx) : '';
  const mime = (mimeType || '').toLowerCase();

  if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith('image/')) {
    return FOLDER_NAMES.image;
  }
  if (AUDIO_EXTENSIONS.has(ext) || mime.startsWith('audio/')) {
    return FOLDER_NAMES.audio;
  }
  if (DOC_EXTENSIONS.has(ext) || mime === 'application/pdf' || mime.startsWith('text/')) {
    return FOLDER_NAMES.pdf;
  }
  if (categoryHint) {
    return FOLDER_NAMES[categoryHint];
  }
  return FOLDER_NAMES.pdf;
}

/**
 * Ensures Documents/PocketForge/{PDF,Image,Audio} exist on Android/iOS so users see all 3 folders right away.
 */
export async function ensureExportFolders(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const perm = await Filesystem.checkPermissions();
    if (perm.publicStorage !== 'granted') {
      return;
    }
    for (const folder of Object.values(FOLDER_NAMES)) {
      try {
        await Filesystem.mkdir({
          path: `${APP_EXPORT_FOLDER}/${folder}`,
          directory: Directory.Documents,
          recursive: true,
        });
      } catch {
        // Folder already exists or cannot be created yet
      }
    }
  } catch {
    // Ignore on platforms where folder pre-creation is unnecessary
  }
}

async function resolveUniqueDocumentsName(folderPath: string, baseFilename: string): Promise<string> {
  const { stem, ext } = splitNameAndExt(baseFilename);
  let candidate = baseFilename;

  for (let i = 2; i <= 50; i++) {
    try {
      await Filesystem.stat({
        path: `${folderPath}/${candidate}`,
        directory: Directory.Documents,
      });
      // Already exists, try next numbered name
      const suffix = `_${i}`;
      const maxStem = Math.max(1, MAX_FILENAME_LENGTH - ext.length - suffix.length);
      candidate = `${truncateUtf16Safe(stem, maxStem)}${suffix}${ext}`;
    } catch {
      return candidate;
    }
  }

  const stamp = Date.now().toString().slice(-6);
  const maxStem = Math.max(1, MAX_FILENAME_LENGTH - ext.length - stamp.length - 1);
  return `${truncateUtf16Safe(stem, maxStem)}_${stamp}${ext}`;
}

const CHUNK_WRITE_THRESHOLD_BYTES = 3 * 1024 * 1024;
// Exact multiple of 3 so every base64 chunk has zero mid-stream '=' padding
const CHUNK_SIZE_BYTES = 3 * 524288; // 1.5 MB raw (~2 MB base64)

async function writeBlobToNative(
  blob: Blob,
  path: string,
  directory: Directory
): Promise<void> {
  if (blob.size <= CHUNK_WRITE_THRESHOLD_BYTES) {
    const base64Data = await blobToBase64(blob);
    await Filesystem.writeFile({
      path,
      data: base64Data,
      directory,
      recursive: true,
    });
    return;
  }

  let offset = 0;
  while (offset < blob.size) {
    const end = Math.min(offset + CHUNK_SIZE_BYTES, blob.size);
    const chunkBase64 = await blobToBase64(blob.slice(offset, end));
    if (offset === 0) {
      await Filesystem.writeFile({
        path,
        data: chunkBase64,
        directory,
        recursive: true,
      });
    } else {
      await Filesystem.appendFile({
        path,
        data: chunkBase64,
        directory,
      });
    }
    offset = end;
  }
}

/**
 * Saves an exported Blob directly to device storage WITHOUT opening the Share sheet:
 * - On Capacitor native (Android/iOS): saves inside Documents/PocketForge/{PDF|Image|Audio}/<filename>.
 *   On Android 10 and older, requests public storage permission if needed.
 *   Falls back to app Data directory only if Documents cannot be written.
 * - On web: triggers a normal browser download.
 */
export async function saveFile(
  blob: Blob,
  filename: string,
  mimeType?: string,
  categoryHint?: ExportFolderCategory
): Promise<SaveFileResult> {
  if (!Capacitor.isNativePlatform()) {
    triggerBlobDownload(blob, filename);
    return { ok: true, method: 'web-download', filename };
  }

  const safeName = sanitiseFilename(filename);
  const subfolder = resolveExportSubfolder(safeName, mimeType || blob.type, categoryHint);
  const folderPath = `${APP_EXPORT_FOLDER}/${subfolder}`;

  try {
    // Ensure permission on older Android versions (no-op / granted on Android 11+)
    try {
      const perm = await Filesystem.checkPermissions();
      if (perm.publicStorage !== 'granted') {
        await Filesystem.requestPermissions();
      }
    } catch {
      // Ignore permission check failures on platforms where not needed
    }

    try {
      const uniqueName = await resolveUniqueDocumentsName(folderPath, safeName);
      const targetPath = `${folderPath}/${uniqueName}`;
      await writeBlobToNative(blob, targetPath, Directory.Documents);
      return {
        ok: true,
        method: 'native-saved',
        savedPath: `Documents/${targetPath}`,
        filename: uniqueName,
      };
    } catch {
      // Fallback to private app Data folder using a unique subfolder so the filename stays clean
      const fallbackPath = `${folderPath}/${Date.now()}/${safeName}`;
      await writeBlobToNative(blob, fallbackPath, Directory.Data);
      return {
        ok: true,
        method: 'native-saved',
        savedPath: `App Storage/${fallbackPath}`,
        filename: safeName,
      };
    }
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to save this file on device.';
    return { ok: false, method: 'error', message };
  }
}

/**
 * Opens the native Share sheet (or browser share/download fallback) when the user explicitly taps Share.
 */
export async function shareFile(
  blob: Blob,
  filename: string
): Promise<SaveFileResult> {
  const safeName = sanitiseFilename(filename);

  if (!Capacitor.isNativePlatform()) {
    try {
      const file = new File([blob], safeName, { type: blob.type || 'application/octet-stream' });
      if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: safeName, files: [file] });
        return { ok: true, method: 'native-share', filename: safeName };
      }
    } catch (err) {
      if (isUserCancelledError(err)) {
        return { ok: false, method: 'cancelled' };
      }
    }
    triggerBlobDownload(blob, safeName);
    return { ok: true, method: 'web-download', filename: safeName };
  }

  // Keep unique ID in the parent folder so Android Share Sheet shows the exact clean filename
  const shareDir = `share/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const cachePath = `${shareDir}/${safeName}`;
  let fileWritten = false;

  try {
    await writeBlobToNative(blob, cachePath, Directory.Cache);
    fileWritten = true;

    const { uri } = await Filesystem.getUri({
      path: cachePath,
      directory: Directory.Cache,
    });

    await Share.share({
      title: safeName,
      files: [uri],
      dialogTitle: 'Share file',
    });

    return { ok: true, method: 'native-share', filename: safeName };
  } catch (err) {
    if (isUserCancelledError(err)) {
      return { ok: false, method: 'cancelled' };
    }
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to share this file.';
    return { ok: false, method: 'error', message };
  } finally {
    if (fileWritten) {
      try {
        await Filesystem.deleteFile({
          path: cachePath,
          directory: Directory.Cache,
        });
        await Filesystem.rmdir({
          path: shareDir,
          directory: Directory.Cache,
        });
      } catch {
        // Best-effort cache cleanup
      }
    }
  }
}
