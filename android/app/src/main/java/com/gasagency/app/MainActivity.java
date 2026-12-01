package com.gasagency.app;

import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.core.app.NotificationCompat;
import androidx.core.content.FileProvider;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Create Android 8+ notification channel for FCM push notifications
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                "gasagency_alerts",
                "GasAgency Alerts",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Delivery, attendance, and agency notifications");
            channel.enableVibration(true);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }

        // Let the WebView draw edge-to-edge behind the status bar.
        // We pass the actual inset values to CSS as custom properties instead
        // of adding Java-side view padding (which would double-count the inset).
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content), (view, insets) -> {
            int topPx   = insets.getInsets(WindowInsetsCompat.Type.systemBars()).top;
            int bottomPx = insets.getInsets(WindowInsetsCompat.Type.systemBars()).bottom;
            float density = getResources().getDisplayMetrics().density;
            // Convert px -> dp for CSS (CSS px == dp on Android)
            float topDp    = topPx    / density;
            float bottomDp = bottomPx / density;

            // Inject real inset values into the WebView as CSS variables
            // so our app-header and bottom-nav use them instead of env()
            String js = String.format(
                "document.documentElement.style.setProperty('--safe-area-top','%.1fpx');" +
                "document.documentElement.style.setProperty('--safe-area-bottom','%.1fpx');",
                topDp, bottomDp
            );
            getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript(js, null));

            // Do NOT add view.setPadding() – CSS handles the offset
            return insets;
        });

        setupMobileDownloads();
    }

    private void setupMobileDownloads() {
        WebView webView = getBridge().getWebView();
        if (webView == null) return;

        webView.addJavascriptInterface(new GasAgencyDownloader(this), "GasAgencyDownloader");

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                if (url == null) return;
                try {
                    String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
                    if (url.startsWith("data:")) {
                        int commaIdx = url.indexOf(',');
                        if (commaIdx > 0) {
                            String b64 = url.substring(commaIdx + 1);
                            new GasAgencyDownloader(MainActivity.this).saveBase64File(b64, filename, mimetype);
                        }
                        return;
                    }
                    DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                    request.setMimeType(mimetype);
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (cookies != null) request.addRequestHeader("Cookie", cookies);
                    if (userAgent != null) request.addRequestHeader("User-Agent", userAgent);
                    request.setTitle(filename);
                    request.setDescription("Downloading from GasAgency...");
                    request.allowScanningByMediaScanner();
                    request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);

                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(request);
                        runOnUiThread(() -> Toast.makeText(MainActivity.this, "Downloading " + filename + " to Downloads folder", Toast.LENGTH_LONG).show());
                    }
                } catch (Exception e) {
                    runOnUiThread(() -> Toast.makeText(MainActivity.this, "Download failed: " + e.getMessage(), Toast.LENGTH_LONG).show());
                }
            }
        });
    }

    private class GasAgencyDownloader {
        private final Context ctx;

        GasAgencyDownloader(Context ctx) {
            this.ctx = ctx;
        }

        @JavascriptInterface
        public boolean saveBase64File(String base64Data, String rawFilename, String mimeType) {
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                String safeName = (rawFilename == null || rawFilename.isEmpty())
                    ? "GasAgency_Export.pdf"
                    : rawFilename.replaceAll("[^a-zA-Z0-9._\\- ]", "_");
                String mime = (mimeType == null || mimeType.isEmpty()) ? "application/octet-stream" : mimeType;

                Uri openUri = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/GasAgency");
                    ContentResolver resolver = ctx.getContentResolver();
                    openUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (openUri != null) {
                        try (OutputStream os = resolver.openOutputStream(openUri)) {
                            if (os != null) os.write(bytes);
                        }
                    }
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "GasAgency");
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                    openUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
                }

                showDownloadCompleteNotification(safeName, mime, openUri);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        private void showDownloadCompleteNotification(String filename, String mime, Uri fileUri) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            PendingIntent pendingIntent = null;
            if (fileUri != null) {
                Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                viewIntent.setDataAndType(fileUri, mime);
                viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    : PendingIntent.FLAG_UPDATE_CURRENT;
                pendingIntent = PendingIntent.getActivity(ctx, (int) System.currentTimeMillis(), viewIntent, flags);
            }

            NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, "gasagency_alerts")
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("Downloaded: " + filename)
                .setContentText("Saved in Downloads / GasAgency folder. Tap to open.")
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH);

            if (pendingIntent != null) {
                builder.setContentIntent(pendingIntent);
            }
            nm.notify((int) (System.currentTimeMillis() & 0x7fffffff), builder.build());
        }
    }
}
