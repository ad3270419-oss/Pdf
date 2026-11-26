import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * NOTE: Node cannot directly execute src/utils/nativeSave.ts because it imports
 * TypeScript modules and Capacitor browser/native packages.
 * The two pure functions below are copied from src/utils/nativeSave.ts and MUST
 * stay in sync with it.
 */
const MAX_FILENAME_LENGTH = 120;

function truncateUtf16Safe(str, maxUnits) {
  if (str.length <= maxUnits) return str;
  let result = '';
  for (const ch of str) {
    if (result.length + ch.length > maxUnits) break;
    result += ch;
  }
  return result;
}

function sanitiseFilename(rawName) {
  if (typeof rawName !== 'string') return 'file';

  let cleaned = rawName
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[/\\:*?"<>|]/g, '')
    .trim();

  if (!cleaned || /^[.\s]+$/.test(cleaned)) {
    return 'file';
  }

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

function stripDataUrlPrefix(dataUrl) {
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

// Verify exports exist in src/utils/nativeSave.ts
const nativeSavePath = path.join(process.cwd(), 'src', 'utils', 'nativeSave.ts');
const nativeSaveSource = fs.readFileSync(nativeSavePath, 'utf8');
assert.match(nativeSaveSource, /export function sanitiseFilename\(/, 'nativeSave.ts must export sanitiseFilename');
assert.match(nativeSaveSource, /export function stripDataUrlPrefix\(/, 'nativeSave.ts must export stripDataUrlPrefix');
assert.match(nativeSaveSource, /export async function saveFile\(/, 'nativeSave.ts must export saveFile');

// 1. Normal name
assert.equal(sanitiseFilename('Report_2026.pdf'), 'Report_2026.pdf');
assert.equal(sanitiseFilename('  Scan_01.jpg  '), 'Scan_01.jpg');

// 2. Forbidden characters & control characters
assert.equal(
  sanitiseFilename('dir/sub\\file:name*with?bad"chars<and>pipes|\x00\x07\x1f.pdf'),
  'dirsubfilenamewithbadcharsandpipes.pdf'
);

// 3. Very long name (extension kept, max 120 chars)
const longName = `${'a'.repeat(180)}.pdf`;
const sanitisedLong = sanitiseFilename(longName);
assert.ok(sanitisedLong.length <= 120, `Expected <= 120, got ${sanitisedLong.length}`);
assert.ok(sanitisedLong.endsWith('.pdf'), 'Extension .pdf must be preserved');

// 4. Empty name & whitespace only
assert.equal(sanitiseFilename(''), 'file');
assert.equal(sanitiseFilename('    '), 'file');
assert.equal(sanitiseFilename('///:::*?'), 'file');

// 5. Name with only dots
assert.equal(sanitiseFilename('.'), 'file');
assert.equal(sanitiseFilename('..'), 'file');
assert.equal(sanitiseFilename('...'), 'file');
assert.equal(sanitiseFilename(' . . . '), 'file');

// 6. Name with emoji & unicode (including long emoji string without broken surrogates)
assert.equal(sanitiseFilename('📄 Résumé 🚀 2026.pdf'), '📄 Résumé 🚀 2026.pdf');
const longEmoji = `${'🚀'.repeat(80)}.png`;
const sanitisedEmoji = sanitiseFilename(longEmoji);
assert.ok(sanitisedEmoji.length <= 120, `Expected <= 120, got ${sanitisedEmoji.length}`);
assert.ok(sanitisedEmoji.endsWith('.png'), 'Extension .png must be preserved');
assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(sanitisedEmoji), 'Must not leave lone high surrogate');

// 7. Data-URL prefix stripping
assert.equal(stripDataUrlPrefix('data:application/pdf;base64,JVBERi0xLjQ='), 'JVBERi0xLjQ=');
assert.equal(stripDataUrlPrefix('data:image/png;base64,iVBORw0KGgo='), 'iVBORw0KGgo=');
assert.equal(
  stripDataUrlPrefix('data:text/plain;charset=utf-8;base64,SGVsbG8='),
  'SGVsbG8='
);
assert.equal(stripDataUrlPrefix('data:;base64,QUJD'), 'QUJD');
assert.equal(stripDataUrlPrefix('RAWBASE64DATA=='), 'RAWBASE64DATA==');

console.log('ALL nativeSave PURE LOGIC TESTS PASSED (7/7 groups).');
