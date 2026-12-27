package com.pocketforge.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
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
        final String base64Input = call.getString("data");
        if (base64Input == null || base64Input.isEmpty()) {
            call.reject("Missing image data.");
            return;
        }
        final int maxSide = Math.max(64, call.getInt("maxSide", 1600));
        final int quality = Math.max(10, Math.min(100, call.getInt("quality", 78)));

        executor.execute(() -> {
            Bitmap bmp = null;
            try {
                byte[] raw = Base64.decode(base64Input, Base64.DEFAULT);
                if (raw == null || raw.length == 0) {
                    call.reject("Empty image data.");
                    return;
                }

                // 1. Read image bounds without allocating pixel memory
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(raw, 0, raw.length, bounds);
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                    call.reject("Unsupported or damaged image.");
                    return;
                }

                // 2. Compute power-of-2 inSampleSize so huge 50MP photos decode straight into small RAM
                int sampleSize = 1;
                int longestOrig = Math.max(bounds.outWidth, bounds.outHeight);
                while ((longestOrig / (sampleSize * 2)) >= maxSide) {
                    sampleSize *= 2;
                }

                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inSampleSize = sampleSize;
                opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
                bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length, opts);
                if (bmp == null) {
                    call.reject("Could not decode image.");
                    return;
                }

                // 3. Apply EXIF orientation rotation/flip if present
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

                // Drop raw reference early to free RAM before scaling/encoding
                raw = null;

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

                // 4. Downscale precisely to maxSide if still larger
                int w = bmp.getWidth();
                int h = bmp.getHeight();
                int longest = Math.max(w, h);
                if (longest > maxSide) {
                    float scale = (float) maxSide / (float) longest;
                    int targetW = Math.max(1, Math.round(w * scale));
                    int targetH = Math.max(1, Math.round(h * scale));
                    Bitmap scaled = Bitmap.createScaledBitmap(bmp, targetW, targetH, true);
                    if (scaled != bmp) {
                        bmp.recycle();
                        bmp = scaled;
                    }
                }

                // 5. Composite transparent PNG/WebP over white background so JPEG never turns black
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

                // 6. Native libjpeg-turbo compression (10-30x faster than WebView canvas.toBlob)
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                boolean ok = bmp.compress(Bitmap.CompressFormat.JPEG, quality, out);
                if (!ok) {
                    call.reject("Native JPEG compression failed.");
                    return;
                }

                byte[] jpgBytes = out.toByteArray();
                JSObject result = new JSObject();
                result.put("data", Base64.encodeToString(jpgBytes, Base64.NO_WRAP));
                result.put("width", bmp.getWidth());
                result.put("height", bmp.getHeight());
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
