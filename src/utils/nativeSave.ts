import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { triggerBlobDownload } from './image/imageUtils';

export interface SaveFileResult {
  ok: boolean;
  method: 'native-share' | 'web-download' | 'cancelled' | 'error';
  message?: string;
}

const MAX_FILENAME_LENGTH = 120;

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

/**
 * Saves/shares an exported Blob:
 * - On Capacitor native platforms (Android/iOS): writes to Directory.Cache, opens native Share sheet,
 *   and cleans up the temporary cache file afterwards.
 * - On web: reuses the existing triggerBlobDownload helper unchanged.
 */
export async function saveFile(
  blob: Blob,
  filename: string,
  _mimeType?: string
): Promise<SaveFileResult> {
  if (!Capacitor.isNativePlatform()) {
    triggerBlobDownload(blob, filename);
    return { ok: true, method: 'web-download' };
  }

  const safeName = sanitiseFilename(filename);
  const uniquePrefix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const cachePath = `export/${uniquePrefix}-${safeName}`;
  let fileWritten = false;

  try {
    const base64Data = await blobToBase64(blob);

    await Filesystem.writeFile({
      path: cachePath,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    fileWritten = true;

    const { uri } = await Filesystem.getUri({
      path: cachePath,
      directory: Directory.Cache,
    });

    await Share.share({
      title: filename,
      files: [uri],
      dialogTitle: 'Save or share',
    });

    return { ok: true, method: 'native-share' };
  } catch (err) {
    if (isUserCancelledError(err)) {
      return { ok: false, method: 'cancelled' };
    }
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to save or share this file on device.';
    return { ok: false, method: 'error', message };
  } finally {
    if (fileWritten) {
      try {
        await Filesystem.deleteFile({
          path: cachePath,
          directory: Directory.Cache,
        });
      } catch {
        // Best-effort cache cleanup; never fail the export if deletion fails.
      }
    }
  }
}
