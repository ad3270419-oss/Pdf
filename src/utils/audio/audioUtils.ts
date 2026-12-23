/**
 * Client-side Web Audio API utilities for PocketForge Audio Suite
 * Supports decoding, waveform peak extraction, trimming, sequential concatenation,
 * and real export to 16-bit PCM WAV or genuine MP3 (via @breezystack/lamejs).
 */
import { Mp3Encoder } from '@breezystack/lamejs';

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedAudioCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export async function decodeAudioFile(file: File): Promise<AudioBuffer> {
  const arrayBuffer = await file.arrayBuffer();
  const ctx = getAudioContext();
  return await ctx.decodeAudioData(arrayBuffer);
}

/**
 * Generates a realistic synthetic voice/chime sample AudioBuffer when the user clicks "Load Demo Audio"
 * so users can test trimming and merging immediately even without local audio files on hand.
 */
export function createDemoAudioBuffer(
  variant: 'chime' | 'synth-beat' = 'chime',
  durationSeconds = 6.5
): AudioBuffer {
  const ctx = getAudioContext();
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.floor(sampleRate * durationSeconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const notes = variant === 'chime' ? [261.63, 329.63, 392.0, 523.25, 659.25, 523.25] : [146.83, 220.0, 293.66, 369.99, 440.0];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const segmentIndex = Math.floor((t / durationSeconds) * notes.length) % notes.length;
      const freq = notes[segmentIndex] * (ch === 1 ? 1.003 : 1);
      const localT = (t % (durationSeconds / notes.length));
      const env = Math.exp(-localT * 2.6) * Math.min(1, localT * 45);
      const harmonic =
        Math.sin(2 * Math.PI * freq * t) * 0.55 +
        Math.sin(2 * Math.PI * freq * 2 * t) * 0.22 +
        Math.sin(2 * Math.PI * freq * 0.5 * t) * 0.18;
      data[i] = harmonic * env * 0.75;
    }
  }

  return buffer;
}

/**
 * Extracts normalized waveform peak amplitudes (0.05..1.0) for visual timeline rendering.
 */
export function extractWaveformPeaks(buffer: AudioBuffer, barCount = 96): number[] {
  const raw = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(raw.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0.01;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    let sum = 0;
    for (let j = 0; j < blockSize && start + j < raw.length; j++) {
      const amp = Math.abs(raw[start + j]);
      if (amp > sum) sum = amp;
    }
    peaks.push(sum);
    if (sum > maxPeak) maxPeak = sum;
  }

  return peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
}

/**
 * Slices an AudioBuffer between `startSec` and `endSec`.
 */
export function sliceAudioBuffer(
  source: AudioBuffer,
  startSec: number,
  endSec: number
): AudioBuffer {
  const ctx = getAudioContext();
  const sampleRate = source.sampleRate;
  const startFrame = Math.max(0, Math.floor(startSec * sampleRate));
  const endFrame = Math.min(source.length, Math.ceil(endSec * sampleRate));
  const frameCount = Math.max(1, endFrame - startFrame);

  const sliced = ctx.createBuffer(source.numberOfChannels, frameCount, sampleRate);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = sliced.getChannelData(ch);
    dstData.set(srcData.subarray(startFrame, startFrame + frameCount));
  }
  return sliced;
}

/**
 * Concatenates multiple AudioBuffers sequentially into a single unified stereo AudioBuffer,
 * resampling if any input track has a differing sampleRate.
 */
export function concatenateAudioBuffers(buffers: AudioBuffer[], crossfadeMs = 0): AudioBuffer {
  if (buffers.length === 0) {
    throw new Error('At least one audio track is required.');
  }
  const ctx = getAudioContext();
  const targetRate = buffers[0].sampleRate || 44100;
  const outChannels = Math.max(...buffers.map((b) => b.numberOfChannels), 1);

  // Compute resampled lengths
  const normalized = buffers.map((b) => {
    if (b.sampleRate === targetRate) return b;
    const ratio = targetRate / b.sampleRate;
    const newLen = Math.max(1, Math.round(b.length * ratio));
    const resampled = ctx.createBuffer(b.numberOfChannels, newLen, targetRate);
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const src = b.getChannelData(ch);
      const dst = resampled.getChannelData(ch);
      for (let i = 0; i < newLen; i++) {
        const srcIdx = Math.min(src.length - 1, Math.floor(i / ratio));
        dst[i] = src[srcIdx];
      }
    }
    return resampled;
  });

  const fadeSamples = Math.floor((crossfadeMs / 1000) * targetRate);
  const totalLength = normalized.reduce((acc, b, idx) => {
    return acc + b.length - (idx > 0 ? Math.min(fadeSamples, Math.floor(b.length / 4)) : 0);
  }, 0);

  const merged = ctx.createBuffer(outChannels, Math.max(1, totalLength), targetRate);

  for (let ch = 0; ch < outChannels; ch++) {
    const outData = merged.getChannelData(ch);
    let writeOffset = 0;

    for (let idx = 0; idx < normalized.length; idx++) {
      const buf = normalized[idx];
      const chData = buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1));
      const overlap = idx > 0 ? Math.min(fadeSamples, Math.floor(buf.length / 4), writeOffset) : 0;

      if (overlap > 0) {
        writeOffset -= overlap;
        for (let i = 0; i < overlap; i++) {
          const fadeOut = 1 - i / overlap;
          const fadeIn = i / overlap;
          outData[writeOffset + i] = outData[writeOffset + i] * fadeOut + chData[i] * fadeIn;
        }
        outData.set(chData.subarray(overlap), writeOffset + overlap);
        writeOffset += buf.length;
      } else {
        outData.set(chData, writeOffset);
        writeOffset += buf.length;
      }
    }
  }

  return merged;
}

const MP3_SUPPORTED_RATES = new Set([8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000]);

function floatToInt16Resampled(
  src: Float32Array,
  srcRate: number,
  targetRate: number
): Int16Array {
  const outLength =
    srcRate === targetRate
      ? src.length
      : Math.max(1, Math.round((src.length * targetRate) / srcRate));
  const out = new Int16Array(outLength);
  const ratio = srcRate / targetRate;

  for (let i = 0; i < outLength; i++) {
    const sampleRaw =
      srcRate === targetRate ? src[i] : src[Math.min(src.length - 1, Math.floor(i * ratio))];
    const s = Math.max(-1, Math.min(1, sampleRaw));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

function encodeAudioBufferToMp3Blob(buffer: AudioBuffer, kbps = 128): Blob {
  const channels = buffer.numberOfChannels >= 2 ? 2 : 1;
  const targetRate = MP3_SUPPORTED_RATES.has(buffer.sampleRate) ? buffer.sampleRate : 44100;
  const encoder = new Mp3Encoder(channels, targetRate, kbps);

  const left = floatToInt16Resampled(buffer.getChannelData(0), buffer.sampleRate, targetRate);
  const right =
    channels === 2
      ? floatToInt16Resampled(buffer.getChannelData(1), buffer.sampleRate, targetRate)
      : undefined;

  const mp3Parts: BlobPart[] = [];
  const blockSize = 1152;

  for (let i = 0; i < left.length; i += blockSize) {
    const leftChunk = left.subarray(i, i + blockSize);
    const rightChunk = right ? right.subarray(i, i + blockSize) : undefined;
    const encoded = encoder.encodeBuffer(leftChunk, rightChunk);
    if (encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Parts.push(new Uint8Array(flushed));
  }

  return new Blob(mp3Parts, { type: 'audio/mpeg' });
}

export type Mp3Bitrate = 64 | 128 | 192;

/**
 * Encodes an AudioBuffer to a real 16-bit PCM RIFF WAVE Blob or a real MP3 Blob.
 */
export function encodeAudioBufferToBlob(
  buffer: AudioBuffer,
  format: 'wav' | 'mp3' = 'wav',
  mp3Kbps: Mp3Bitrate = 128
): Blob {
  if (format === 'mp3') {
    return encodeAudioBufferToMp3Blob(buffer, mp3Kbps);
  }
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = buffer.length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
