package com.pocketforge.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "NativeImage")
public class NativeImagePlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void compressToJpeg(final PluginCall call) {
        processImageInternal(call, "jpeg");
    }

    @PluginMethod
    public void processImage(final PluginCall call) {
        String fmt = call.getString("format", "jpeg");
        processImageInternal(call, fmt != null ? fmt.toLowerCase(Locale.US) : "jpeg");
    }

    @PluginMethod
    public void encodeRgbaToJpeg(final PluginCall call) {
        final String base64Rgba = call.getString("data");
        final int width = call.getInt("width", 0);
        final int height = call.getInt("height", 0);
        final int quality = Math.max(10, Math.min(100, call.getInt("quality", 80)));

        if (base64Rgba == null || base64Rgba.isEmpty() || width <= 0 || height <= 0) {
            call.reject("Invalid RGBA image input.");
            return;
        }

        executor.execute(() -> {
            Bitmap bmp = null;
            try {
                byte[] rgba = Base64.decode(base64Rgba, Base64.DEFAULT);
                int expected = width * height * 4;
                if (rgba == null || rgba.length < expected) {
                    call.reject("Incomplete RGBA pixel buffer.");
                    return;
                }

                bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
                bmp.copyPixelsFromBuffer(ByteBuffer.wrap(rgba, 0, expected));
                rgba = null;

                ByteArrayOutputStream out = new ByteArrayOutputStream();
                boolean ok = bmp.compress(Bitmap.CompressFormat.JPEG, quality, out);
                if (!ok) {
                    call.reject("Native JPEG encoding failed.");
                    return;
                }

                JSObject result = new JSObject();
                result.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                result.put("width", width);
                result.put("height", height);
                result.put("mime", "image/jpeg");
                call.resolve(result);
            } catch (OutOfMemoryError oom) {
                call.reject("Device ran low on memory for this page.");
            } catch (Exception ex) {
                call.reject(ex.getMessage() != null ? ex.getMessage() : "RGBA encoding failed.");
            } finally {
                if (bmp != null && !bmp.isRecycled()) {
                    bmp.recycle();
                }
            }
        });
    }

    @PluginMethod
    public void scanDocument(final PluginCall call) {
        final String base64Input = call.getString("data");
        if (base64Input == null || base64Input.isEmpty()) {
            call.reject("Missing image data.");
            return;
        }
        final String mode = call.getString("mode", "bw-threshold");
        final float contrast = call.getFloat("contrast", 55f);
        final float threshold = call.getFloat("threshold", 165f);
        final float brightness = call.getFloat("brightness", 10f);
        final int maxSide = Math.max(256, call.getInt("maxSide", 2048));
        final int quality = Math.max(10, Math.min(100, call.getInt("quality", 85)));

        executor.execute(() -> {
            Bitmap bmp = null;
            try {
                byte[] raw = Base64.decode(base64Input, Base64.DEFAULT);
                if (raw == null || raw.length == 0) {
                    call.reject("Empty image data.");
                    return;
                }

                bmp = decodeNormalizedBitmap(raw, maxSide);
                raw = null;
                if (bmp == null) {
                    call.reject("Unsupported or damaged image.");
                    return;
                }

                int w = bmp.getWidth();
                int h = bmp.getHeight();
                int count = w * h;
                int[] pixels = new int[count];
                bmp.getPixels(pixels, 0, w, 0, 0, w, h);

                double contrastFactor =
                    (259.0 * (contrast * 2.55 + 255.0)) / (255.0 * (259.0 - contrast * 2.55));
                double brightOffset = brightness * 1.8;
                boolean isMagicColor = "magic-color".equals(mode);
                boolean isBw = "bw-threshold".equals(mode);

                for (int i = 0; i < count; i++) {
                    int px = pixels[i];
                    int r = (px >> 16) & 0xff;
                    int g = (px >> 8) & 0xff;
                    int b = px & 0xff;

                    if (isMagicColor) {
                        double nr = contrastFactor * (r + brightOffset - 128.0) + 128.0;
                        double ng = contrastFactor * (g + brightOffset - 128.0) + 128.0;
                        double nb = contrastFactor * (b + brightOffset - 128.0) + 128.0;
                        double lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
                        if (lum > threshold) {
                            nr = Math.min(255.0, nr * 1.15 + 24.0);
                            ng = Math.min(255.0, ng * 1.15 + 24.0);
                            nb = Math.min(255.0, nb * 1.15 + 24.0);
                        }
                        int cr = clampByte(nr);
                        int cg = clampByte(ng);
                        int cb = clampByte(nb);
                        pixels[i] = 0xff000000 | (cr << 16) | (cg << 8) | cb;
                    } else {
                        double gray = 0.299 * r + 0.587 * g + 0.114 * b + brightOffset;
                        gray = contrastFactor * (gray - 128.0) + 128.0;
                        if (gray < 0.0) gray = 0.0;
                        else if (gray > 255.0) gray = 255.0;

                        int outGray;
                        if (isBw) {
                            outGray = gray >= threshold ? 255 : 0;
                        } else {
                            outGray = gray >= threshold
                                ? 255
                                : (int) Math.round((gray / Math.max(1.0, threshold)) * 215.0);
                        }
                        pixels[i] = 0xff000000 | (outGray << 16) | (outGray << 8) | outGray;
                    }
                }

                bmp.recycle();
                bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                bmp.setPixels(pixels, 0, w, 0, 0, w, h);
                pixels = null;

                ByteArrayOutputStream out = new ByteArrayOutputStream();
                boolean ok = bmp.compress(Bitmap.CompressFormat.JPEG, quality, out);
                if (!ok) {
                    call.reject("Native scan compression failed.");
                    return;
                }

                JSObject result = new JSObject();
                result.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                result.put("width", w);
                result.put("height", h);
                result.put("mime", "image/jpeg");
                call.resolve(result);
            } catch (OutOfMemoryError oom) {
                call.reject("Device ran low on memory for this photo.");
            } catch (Exception ex) {
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Document scan failed.");
            } finally {
                if (bmp != null && !bmp.isRecycled()) {
                    bmp.recycle();
                }
            }
        });
    }

    private void processImageInternal(final PluginCall call, final String format) {
        final String base64Input = call.getString("data");
        if (base64Input == null || base64Input.isEmpty()) {
            call.reject("Missing image data.");
            return;
        }
        final int maxSide = call.getInt("maxSide", 0);
        final int targetWidth = call.getInt("targetWidth", 0);
        final int targetHeight = call.getInt("targetHeight", 0);
        final int quality = Math.max(10, Math.min(100, call.getInt("quality", 85)));
        final boolean hasCrop = call.getBoolean("hasCrop", false);
        final double cropX = call.getDouble("cropX", 0.0);
        final double cropY = call.getDouble("cropY", 0.0);
        final double cropW = call.getDouble("cropW", 1.0);
        final double cropH = call.getDouble("cropH", 1.0);

        executor.execute(() -> {
            Bitmap bmp = null;
            try {
                byte[] raw = Base64.decode(base64Input, Base64.DEFAULT);
                if (raw == null || raw.length == 0) {
                    call.reject("Empty image data.");
                    return;
                }

                // When cropping or resizing to exact dimensions, keep full resolution up to 4096px
                int decodeCap;
                if (hasCrop) {
                    decodeCap = 0; // decode cleanly using safe power-of-2 cap (4096px)
                } else if (targetWidth > 0 && targetHeight > 0) {
                    decodeCap = Math.max(targetWidth, targetHeight);
                } else {
                    decodeCap = maxSide > 0 ? maxSide : 0;
                }

                bmp = decodeNormalizedBitmap(raw, decodeCap);
                raw = null;
                if (bmp == null) {
                    call.reject("Unsupported or damaged image.");
                    return;
                }

                // Optional normalized crop (0..1 ratios)
                if (hasCrop) {
                    int bw = bmp.getWidth();
                    int bh = bmp.getHeight();
                    int sx = Math.max(0, Math.min(bw - 1, (int) Math.round(cropX * bw)));
                    int sy = Math.max(0, Math.min(bh - 1, (int) Math.round(cropY * bh)));
                    int sw = Math.max(16, Math.min(bw - sx, (int) Math.round(cropW * bw)));
                    int sh = Math.max(16, Math.min(bh - sy, (int) Math.round(cropH * bh)));
                    if (sw != bw || sh != bh || sx != 0 || sy != 0) {
                        Bitmap cropped = Bitmap.createBitmap(bmp, sx, sy, sw, sh);
                        if (cropped != bmp) {
                            bmp.recycle();
                            bmp = cropped;
                        }
                    }
                }

                // Optional exact resize OR maxSide downscale
                if (targetWidth > 0 && targetHeight > 0) {
                    int tw = Math.max(16, Math.min(8000, targetWidth));
                    int th = Math.max(16, Math.min(8000, targetHeight));
                    if (bmp.getWidth() != tw || bmp.getHeight() != th) {
                        Bitmap scaled = Bitmap.createScaledBitmap(bmp, tw, th, true);
                        if (scaled != bmp) {
                            bmp.recycle();
                            bmp = scaled;
                        }
                    }
                } else if (maxSide > 0) {
                    int w = bmp.getWidth();
                    int h = bmp.getHeight();
                    int longest = Math.max(w, h);
                    if (longest > maxSide) {
                        float scale = (float) maxSide / (float) longest;
                        int tw = Math.max(1, Math.round(w * scale));
                        int th = Math.max(1, Math.round(h * scale));
                        Bitmap scaled = Bitmap.createScaledBitmap(bmp, tw, th, true);
                        if (scaled != bmp) {
                            bmp.recycle();
                            bmp = scaled;
                        }
                    }
                }

                // Determine output format & composite white background for JPEG if alpha is present
                Bitmap.CompressFormat compressFormat;
                String outMime;
                if ("png".equals(format)) {
                    compressFormat = Bitmap.CompressFormat.PNG;
                    outMime = "image/png";
                } else if ("webp".equals(format)) {
                    compressFormat = getWebpLossyFormat();
                    outMime = "image/webp";
                } else {
                    compressFormat = Bitmap.CompressFormat.JPEG;
                    outMime = "image/jpeg";
                    if (bmp.hasAlpha()) {
                        Bitmap opaque = Bitmap.createBitmap(
                            bmp.getWidth(),
                            bmp.getHeight(),
                            Bitmap.Config.ARGB_8888
                        );
                        Canvas canvas = new Canvas(opaque);
                        canvas.drawColor(Color.WHITE);
                        canvas.drawBitmap(bmp, 0f, 0f, null);
                        bmp.recycle();
                        bmp = opaque;
                    }
                }

                ByteArrayOutputStream out = new ByteArrayOutputStream();
                boolean ok = bmp.compress(compressFormat, quality, out);
                if (!ok) {
                    call.reject("Native image compression failed.");
                    return;
                }

                byte[] encoded = out.toByteArray();
                JSObject result = new JSObject();
                result.put("data", Base64.encodeToString(encoded, Base64.NO_WRAP));
                result.put("width", bmp.getWidth());
                result.put("height", bmp.getHeight());
                result.put("mime", outMime);
                call.resolve(result);
            } catch (OutOfMemoryError oom) {
                call.reject("Device ran low on memory for this image.");
            } catch (Exception ex) {
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Image encoding failed.");
            } finally {
                if (bmp != null && !bmp.isRecycled()) {
                    bmp.recycle();
                }
            }
        });
    }

    private static Bitmap decodeNormalizedBitmap(byte[] raw, int maxSide) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(raw, 0, raw.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
            return null;
        }

        int sampleSize = 1;
        int effectiveCap = maxSide > 0 ? maxSide : 4096;
        int longestOrig = Math.max(bounds.outWidth, bounds.outHeight);
        while ((longestOrig / (sampleSize * 2)) >= effectiveCap) {
            sampleSize *= 2;
        }

        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sampleSize;
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length, opts);
        if (bmp == null) {
            return null;
        }

        int orientation = ExifInterface.ORIENTATION_NORMAL;
        try {
            ExifInterface exif = new ExifInterface(new ByteArrayInputStream(raw));
            orientation = exif.getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL
            );
        } catch (Exception ignored) {
            // Leave orientation as normal if EXIF cannot be parsed
        }

        Matrix matrix = buildOrientationMatrix(orientation);
        if (matrix != null) {
            Bitmap rotated = Bitmap.createBitmap(
                bmp,
                0,
                0,
                bmp.getWidth(),
                bmp.getHeight(),
                matrix,
                true
            );
            if (rotated != bmp) {
                bmp.recycle();
                bmp = rotated;
            }
        }
        return bmp;
    }

    @SuppressWarnings("deprecation")
    private static Bitmap.CompressFormat getWebpLossyFormat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return Bitmap.CompressFormat.WEBP_LOSSY;
        }
        return Bitmap.CompressFormat.WEBP;
    }

    private static int clampByte(double v) {
        if (v < 0.0) return 0;
        if (v > 255.0) return 255;
        return (int) Math.round(v);
    }

    private static Matrix buildOrientationMatrix(int orientation) {
        Matrix matrix = new Matrix();
        switch (orientation) {
            case ExifInterface.ORIENTATION_FLIP_HORIZONTAL:
                matrix.setScale(-1f, 1f);
                return matrix;
            case ExifInterface.ORIENTATION_ROTATE_180:
                matrix.setRotate(180f);
                return matrix;
            case ExifInterface.ORIENTATION_FLIP_VERTICAL:
                matrix.setRotate(180f);
                matrix.postScale(-1f, 1f);
                return matrix;
            case ExifInterface.ORIENTATION_TRANSPOSE:
                matrix.setRotate(90f);
                matrix.postScale(-1f, 1f);
                return matrix;
            case ExifInterface.ORIENTATION_ROTATE_90:
                matrix.setRotate(90f);
                return matrix;
            case ExifInterface.ORIENTATION_TRANSVERSE:
                matrix.setRotate(-90f);
                matrix.postScale(-1f, 1f);
                return matrix;
            case ExifInterface.ORIENTATION_ROTATE_270:
                matrix.setRotate(-90f);
                return matrix;
            default:
                return null;
        }
    }
}
