import { Capacitor, registerPlugin } from '@capacitor/core';
import { stripDataUrlPrefix } from '../nativeSave';

export type NativeImageFormat = 'jpeg' | 'png' | 'webp';

export interface NativeImageResult {
  data: string;
  width: number;
  height: number;
  mime?: string;
}

export interface NativeProcessOptions {
  data: string;
  format?: NativeImageFormat;
  maxSide?: number;
  targetWidth?: number;
  targetHeight?: number;
  quality?: number;
  hasCrop?: boolean;
  cropX?: number;
  cropY?: number;
  cropW?: number;
  cropH?: number;
}

export interface NativeScanOptions {
  data: string;
  mode: 'bw-threshold' | 'grayscale-crisp' | 'magic-color';
  contrast: number;
  threshold: number;
  brightness: number;
  maxSide?: number;
  quality?: number;
}

interface NativeImagePluginApi {
  compressToJpeg(options: {
    data: string;
    maxSide: number;
    quality: number;
  }): Promise<NativeImageResult>;
  processImage(options: NativeProcessOptions): Promise<NativeImageResult>;
  scanDocument(options: NativeScanOptions): Promise<NativeImageResult>;
  encodeRgbaToJpeg(options: {
    data: string;
    width: number;
    height: number;
    quality: number;
  }): Promise<NativeImageResult>;
}

const NativeImage = registerPlugin<NativeImagePluginApi>('NativeImage');

export function isNativeAndroidImageAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function blobToBase64Raw(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(stripDataUrlPrefix(reader.result));
      } else {
        reject(new Error('Could not read image bytes.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image bytes.'));
    reader.readAsDataURL(blob);
  });
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

export async function compressToJpegNative(
  source: Blob,
  maxSide: number,
  qualityPct: number
): Promise<{ buffer: ArrayBuffer; width: number; height: number }> {
  const data = await blobToBase64Raw(source);
  const res = await NativeImage.compressToJpeg({
    data,
    maxSide,
    quality: Math.max(10, Math.min(100, Math.round(qualityPct))),
  });
  return {
    buffer: base64ToArrayBuffer(res.data),
    width: res.width,
    height: res.height,
  };
}

export async function compressBase64ToJpegNative(
  base64Input: string,
  maxSide: number,
  qualityPct: number
): Promise<{ blob: Blob; base64: string; width: number; height: number; byteLength: number }> {
  const res = await NativeImage.compressToJpeg({
    data: base64Input,
    maxSide,
    quality: Math.max(10, Math.min(100, Math.round(qualityPct))),
  });
  const buf = base64ToArrayBuffer(res.data);
  return {
    blob: new Blob([buf], { type: 'image/jpeg' }),
    base64: res.data,
    width: res.width,
    height: res.height,
    byteLength: buf.byteLength,
  };
}

export async function processImageNative(
  source: Blob,
  options: Omit<NativeProcessOptions, 'data'>
): Promise<{ blob: Blob; width: number; height: number }> {
  const data = await blobToBase64Raw(source);
  const res = await NativeImage.processImage({
    data,
    ...options,
    quality: options.quality != null ? Math.max(10, Math.min(100, Math.round(options.quality))) : 85,
  });
  const mime = res.mime || (options.format === 'png' ? 'image/png' : options.format === 'webp' ? 'image/webp' : 'image/jpeg');
  return {
    blob: new Blob([base64ToArrayBuffer(res.data)], { type: mime }),
    width: res.width,
    height: res.height,
  };
}

export async function scanDocumentNative(
  source: Blob,
  options: Omit<NativeScanOptions, 'data'>
): Promise<{ blob: Blob; width: number; height: number }> {
  const data = await blobToBase64Raw(source);
  const res = await NativeImage.scanDocument({
    data,
    ...options,
    quality: options.quality != null ? Math.max(10, Math.min(100, Math.round(options.quality))) : 85,
  });
  return {
    blob: new Blob([base64ToArrayBuffer(res.data)], { type: 'image/jpeg' }),
    width: res.width,
    height: res.height,
  };
}

export async function encodeCanvasRgbaToJpegNative(
  canvas: HTMLCanvasElement,
  qualityFloat: number
): Promise<Blob> {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const rgba = new Uint8Array(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength);
  const b64 = uint8ToBase64(rgba);
  const res = await NativeImage.encodeRgbaToJpeg({
    data: b64,
    width: canvas.width,
    height: canvas.height,
    quality: Math.max(10, Math.min(100, Math.round(qualityFloat * 100))),
  });
  return new Blob([base64ToArrayBuffer(res.data)], { type: 'image/jpeg' });
}
