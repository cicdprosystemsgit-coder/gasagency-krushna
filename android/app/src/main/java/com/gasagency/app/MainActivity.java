package com.gasagency.app;

import android.app.Activity;
import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.app.NotificationCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.location.LocationManagerCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {
    private long lastBackPressedAt = 0L;
    private ActivityResultLauncher<IntentSenderRequest> locationResolutionLauncher;
    private ActivityResultLauncher<Intent> locationSettingsLauncher;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        locationResolutionLauncher = registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> notifyWebLocationState(result.getResultCode() == Activity.RESULT_OK || isDeviceLocationEnabled())
        );

        locationSettingsLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> notifyWebLocationState(isDeviceLocationEnabled())
        );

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

        // Keep the WebView strictly inside the system status bar and navigation bar bounds
        // so headers, modals, and PDF/Excel previews never overlap with Android system UI.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        View contentView = findViewById(android.R.id.content);
        contentView.setBackgroundColor(Color.parseColor("#0F172A"));

        WindowInsetsControllerCompat insetsController =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(false);
            insetsController.setAppearanceLightNavigationBars(false);
        }

        ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, insets) -> {
            Insets systemBars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            view.setPadding(systemBars.left, systemBars.top, systemBars.right, systemBars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        setupMobileDownloads();
        setupMobileLocation();
        setupBackNavigation();
        setupOfflineFallback();
    }

    private boolean isInternetAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network network = cm.getActiveNetwork();
                if (network == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(network);
                return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            } else {
                android.net.NetworkInfo info = cm.getActiveNetworkInfo();
                return info != null && info.isConnected();
            }
        } catch (Exception e) {
            return true;
        }
    }

    private void showOfflinePage(WebView view, String failedUrl) {
        if (view == null) return;
        String target = (failedUrl != null && failedUrl.startsWith("https://gasagency.cicdprosystems.com"))
            ? failedUrl
            : "https://gasagency.cicdprosystems.com/login";
        String offlineUrl = "file:///android_asset/public/offline.html?target=" + Uri.encode(target);
        view.post(() -> view.loadUrl(offlineUrl));
    }

    private void setupOfflineFallback() {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;

        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    String url = request.getUrl() != null ? request.getUrl().toString() : "";
                    if (url.startsWith("http://") || url.startsWith("https://")) {
                        showOfflinePage(view, url);
                        return;
                    }
                }
                super.onReceivedError(view, request, error);
            }
        });

        if (!isInternetAvailable()) {
            showOfflinePage(webView, "https://gasagency.cicdprosystems.com/login");
        }
    }

    private void setupBackNavigation() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    handleRootBackExit();
                    return;
                }

                webView.evaluateJavascript(
                    "(function(){try{return window.__gasAgencyHandleBack?window.__gasAgencyHandleBack():'pass';}catch(e){return 'pass';}})()",
                    value -> {
                        if ("\"handled\"".equals(value)) {
                            return;
                        }
                        if ("\"root\"".equals(value)) {
                            handleRootBackExit();
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            handleRootBackExit();
                        }
                    }
                );
            }
        });
    }

    private void handleRootBackExit() {
        long now = System.currentTimeMillis();
        if (now - lastBackPressedAt <= 2000L) {
            finish();
        } else {
            lastBackPressedAt = now;
            Toast.makeText(this, "Press back again to exit", Toast.LENGTH_SHORT).show();
        }
    }

    private boolean isDeviceLocationEnabled() {
        LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        return lm != null && LocationManagerCompat.isLocationEnabled(lm);
    }

    private void notifyWebLocationState(boolean enabled) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        String js = String.format(
            "window.dispatchEvent(new CustomEvent('gasagency:location-ready',{detail:{enabled:%s}}));",
            enabled ? "true" : "false"
        );
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void setupMobileLocation() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        webView.addJavascriptInterface(new GasAgencyLocation(), "GasAgencyLocation");
    }

    private class GasAgencyLocation {
        @JavascriptInterface
        public boolean isLocationEnabled() {
            return isDeviceLocationEnabled();
        }

        @JavascriptInterface
        public boolean requestLocationEnable() {
            if (isDeviceLocationEnabled()) {
                notifyWebLocationState(true);
                return true;
            }
            runOnUiThread(() -> {
                LocationRequest locationRequest = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 5000L)
                    .setMinUpdateIntervalMillis(2000L)
                    .build();
                LocationSettingsRequest settingsRequest = new LocationSettingsRequest.Builder()
                    .addLocationRequest(locationRequest)
                    .setAlwaysShow(true)
                    .build();

                LocationServices.getSettingsClient(MainActivity.this)
                    .checkLocationSettings(settingsRequest)
                    .addOnSuccessListener(MainActivity.this, response -> notifyWebLocationState(true))
                    .addOnFailureListener(MainActivity.this, e -> {
                        if (e instanceof ResolvableApiException) {
                            try {
                                ResolvableApiException resolvable = (ResolvableApiException) e;
                                IntentSenderRequest req = new IntentSenderRequest.Builder(resolvable.getResolution()).build();
                                locationResolutionLauncher.launch(req);
                                return;
                            } catch (Exception ignored) {
                                // Fallback to Location Settings below
                            }
                        }
                        try {
                            locationSettingsLauncher.launch(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
                        } catch (Exception ex) {
                            notifyWebLocationState(false);
                        }
                    });
            });
            return false;
        }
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
