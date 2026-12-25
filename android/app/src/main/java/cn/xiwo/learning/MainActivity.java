package cn.xiwo.learning;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native WebView shell for the Seewo W2 (Android 10, API 29).
 * Web assets are served by WebAssetServer from app-private storage under
 * https://appassets.androidplatform.net; no server-side page or proxy is used.
 */
public final class MainActivity extends Activity {
    private static final String TAG = "XiwoMain";
    private static final String HOME_URL = "https://" + WebAssetServer.HOST + "/index.html";
    private static final int REQUEST_FILE = 4001;
    private static final int REQUEST_CAMERA = 4002;
    private static final long WEB_READY_TIMEOUT_MS = 20000L;
    private static final long CAMERA_FILE_KEEP_MS = 10L * 60L * 1000L;

    private FrameLayout root;
    private WebView webView;
    private WebBundleStore bundleStore;
    private WebAssetServer assetServer;
    private TelemetryStore telemetry;
    private WebBundleUpdater updater;
    private ExecutorService updateExecutor;
    private int appVersionCode = 1;
    private String appVersionName = "1.0.0";
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable verificationTimeout = this::handleWebBootTimeout;

    private boolean updateCheckStarted = false;
    private boolean webReadyHandled = false;
    private boolean pendingBootVerification = false;
    private boolean backPending = false;
    private int loadedVersion = 0;
    private String loadedSha = "";
    private String loadedKind = WebBundleStore.KIND_BUNDLED;

    private ValueCallback<Uri[]> filePathCallback;
    private Uri cameraOutputUri;
    private File cameraOutputFile;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        readAppVersion();
        configureWindowBeforeContent();

        try {
            bundleStore = new WebBundleStore(this);
            bundleStore.ensureReady();
        } catch (Exception exception) {
            Log.e(TAG, "cannot prepare bundled web resources", exception);
            showFatal("应用初始化失败，请重新安装或检查存储空间。");
            return;
        }

        assetServer = new WebAssetServer(this);
        telemetry = new TelemetryStore(this, bundleStore);
        updateExecutor = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "xiwo-web-update");
            thread.setDaemon(true);
            return thread;
        });
        updater = new WebBundleUpdater(this, bundleStore, telemetry, appVersionCode);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        setContentView(root);
        applySystemBars();

        if (!createWebView()) return;
        cleanupOldCameraFiles();
        telemetry.flushNow();
        loadLocalApp();
        logAppOpen();
    }

    private void readAppVersion() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            if (info.versionName != null) appVersionName = info.versionName;
            appVersionCode = (int) info.getLongVersionCode();
        } catch (Exception exception) {
            appVersionCode = 1;
            appVersionName = "1.0.0";
        }
    }

    private void configureWindowBeforeContent() {
        Window window = getWindow();
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        if (Build.VERSION.SDK_INT >= 30) {
            Api30.configureWindow(window);
        } else {
            window.setStatusBarColor(Color.WHITE);
            window.setNavigationBarColor(Color.WHITE);
            int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            window.getDecorView().setSystemUiVisibility(flags);
        }
    }

    private void applySystemBars() {
        if (Build.VERSION.SDK_INT >= 30) Api30.applyInsets(getWindow(), root);
    }

    private boolean createWebView() {
        if (webView != null) {
            ViewGroup parent = (ViewGroup) webView.getParent();
            if (parent != null) parent.removeView(webView);
            webView.destroy();
            webView = null;
        }
        try {
            webView = new WebView(this);
        } catch (Throwable throwable) {
            Log.e(TAG, "cannot create system WebView", throwable);
            showFatal("系统 WebView 不可用，请更新系统 WebView 后重试。");
            return false;
        }
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setBackgroundColor(Color.WHITE);
        configureWebView(webView);
        root.addView(webView, 0);
        return true;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setSafeBrowsingEnabled(true);
        settings.setSaveFormData(false);
        settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        settings.setUserAgentString(settings.getUserAgentString()
                + " XiwoAndroid/" + appVersionName + " WebBundle/" + bundleStore.getActiveVersion());
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        view.setWebViewClient(new XiwoWebViewClient());
        view.setWebChromeClient(new XiwoChromeClient());
        view.addJavascriptInterface(new XiwoBridge(), "XiwoNative");
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
    }

    private void loadLocalApp() {
        if (webView == null) return;
        WebBundleStore.BundleInfo active = bundleStore.getActiveInfo();
        if (active.directory == null || !WebBundleStore.isValidBundle(active.directory)) {
            showFatal("学习资源损坏，请重新安装应用。");
            return;
        }
        mainHandler.removeCallbacks(verificationTimeout);
        assetServer.setRoot(active.directory);
        loadedVersion = active.version;
        loadedSha = active.sha;
        loadedKind = active.kind;
        pendingBootVerification = bundleStore.isActiveUnverified();
        webReadyHandled = false;
        webView.loadUrl(HOME_URL + "?bundle=" + loadedVersion);
        if (pendingBootVerification) {
            mainHandler.postDelayed(verificationTimeout, WEB_READY_TIMEOUT_MS);
        }
    }

    private void handleWebReady() {
        if (webView == null || webReadyHandled) return;
        webReadyHandled = true;
        mainHandler.removeCallbacks(verificationTimeout);
        if (pendingBootVerification) {
            boolean verified = bundleStore.markVerified(loadedVersion, loadedSha);
            pendingBootVerification = false;
            if (verified) {
                try {
                    JSONObject details = new JSONObject();
                    details.put("version", loadedVersion);
                    details.put("shaPrefix", loadedSha.length() >= 12 ? loadedSha.substring(0, 12) : loadedSha);
                    telemetry.logNative("info", "web_boot_verified", details);
                } catch (Exception ignored) {
                    // ignore
                }
            }
        }
        if (!updateCheckStarted) {
            updateCheckStarted = true;
            updater.checkInBackground(updateExecutor);
        }
    }

    private void handleWebBootTimeout() {
        if (webView == null || !pendingBootVerification) return;
        rollbackLoadedBundle("boot_timeout");
        loadLocalApp();
    }

    private boolean rollbackLoadedBundle(String reason) {
        if (!pendingBootVerification) return false;
        WebBundleStore.BundleInfo next = bundleStore.rollback(loadedVersion, loadedSha);
        if (next == null) return false;
        pendingBootVerification = false;
        mainHandler.removeCallbacks(verificationTimeout);
        try {
            JSONObject details = new JSONObject();
            details.put("reason", reason);
            details.put("fromVersion", loadedVersion);
            details.put("toVersion", next.version);
            telemetry.logNative("warn", "update_rollback", details);
        } catch (Exception ignored) {
            // ignore
        }
        return true;
    }

    private void handleMainFrameLoadError(String reason) {
        if (pendingBootVerification && rollbackLoadedBundle(reason)) {
            mainHandler.post(this::loadLocalApp);
        }
    }

    private void recreateWebView() {
        if (root == null) return;
        mainHandler.removeCallbacks(verificationTimeout);
        if (!createWebView()) return;
        loadLocalApp();
    }

    private void logAppOpen() {
        if (telemetry == null) return;
        try {
            JSONObject details = new JSONObject();
            details.put("webVersion", loadedVersion);
            details.put("webKind", loadedKind);
            details.put("bundledWebVersion", bundleStore.getBundledVersion());
            details.put("cloudConfigured", BuildConfig.XIWO_CLOUD_BASE_URL != null && !BuildConfig.XIWO_CLOUD_BASE_URL.trim().isEmpty());
            details.put("telemetryQueue", telemetry.isEnabled());
            details.put("androidSdk", Build.VERSION.SDK_INT);
            telemetry.logNative("info", "app_open", details);
        } catch (Exception ignored) {
            // ignore
        }
    }

    private boolean isLocalAssetUrl(Uri uri) {
        return uri != null
                && "https".equals(uri.getScheme())
                && WebAssetServer.HOST.equals(uri.getHost());
    }

    private boolean handleNavigation(Uri uri) {
        if (uri == null) return true;
        String scheme = uri.getScheme();
        if (isLocalAssetUrl(uri)) return false;
        if ("about".equals(scheme)) return false;
        if ("http".equals(scheme) || "https".equals(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) {
                // no browser available: keep the app on the current page
            }
            return true;
        }
        return true;
    }

    private final class XiwoWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (request != null) {
                Uri uri = request.getUrl();
                if (isLocalAssetUrl(uri)) return assetServer.intercept(uri);
            }
            return null;
        }

        @Override
        @SuppressWarnings("deprecation")
        public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
            Uri uri = Uri.parse(url);
            if (isLocalAssetUrl(uri)) return assetServer.intercept(uri);
            return null;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return handleNavigation(request == null ? null : request.getUrl());
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleNavigation(Uri.parse(url));
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request != null && request.isForMainFrame() && isLocalAssetUrl(request.getUrl())) {
                handleMainFrameLoadError("web_load_error_" + error.getErrorCode());
            }
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
            if (request != null && request.isForMainFrame() && isLocalAssetUrl(request.getUrl())) {
                handleMainFrameLoadError("web_http_" + errorResponse.getStatusCode());
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view != webView) return true;
            Log.w(TAG, "WebView renderer gone, crash=" + detail.didCrash());
            mainHandler.post(() -> {
                if (view != webView) return;
                if (pendingBootVerification) {
                    rollbackLoadedBundle("renderer_gone");
                }
                recreateWebView();
            });
            return true;
        }
    }

    private final class XiwoChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallbackArg,
                                         FileChooserParams fileChooserParams) {
            deliverFileChooserResult(null);
            cleanupCameraOutput(false);
            filePathCallback = filePathCallbackArg;
            try {
                if (fileChooserParams != null && fileChooserParams.isCaptureEnabled()) {
                    return launchCamera();
                }
                return launchFilePicker(fileChooserParams);
            } catch (Exception exception) {
                Log.w(TAG, "file chooser unavailable", exception);
                deliverFileChooserResult(null);
                cleanupCameraOutput(true);
                return false;
            }
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            // The Web client only needs <input type=file>, not getUserMedia.
            request.deny();
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
            if (consoleMessage != null && consoleMessage.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                try {
                    JSONObject details = new JSONObject();
                    details.put("message", consoleMessage.message());
                    details.put("source", consoleMessage.sourceId());
                    details.put("line", consoleMessage.lineNumber());
                    telemetry.logNative("error", "web_console_error", details);
                } catch (Exception ignored) {
                    // ignore
                }
            }
            return true;
        }
    }

    private boolean launchCamera() throws IOException {
        File directory = new File(getCacheDir(), "shared/camera");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("cannot create camera cache");
        File output = new File(directory, "camera_" + System.currentTimeMillis() + ".jpg");
        if (!output.createNewFile()) throw new IOException("cannot create camera output");
        Uri uri = XiwoFileProvider.uriForFile(this, output);
        cameraOutputFile = output;
        cameraOutputUri = uri;

        Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        intent.putExtra(MediaStore.EXTRA_OUTPUT, uri);
        intent.setClipData(ClipData.newRawUri("output", uri));
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        startActivityForResult(intent, REQUEST_CAMERA);
        return true;
    }

    private boolean launchFilePicker(WebChromeClient.FileChooserParams params) {
        Intent intent = params == null ? null : params.createIntent();
        if (intent == null) intent = new Intent(Intent.ACTION_GET_CONTENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        if (params != null && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        startActivityForResult(Intent.createChooser(intent, "选择图片或文件"), REQUEST_FILE);
        return true;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_FILE) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                List<Uri> uris = new ArrayList<>();
                ClipData clipData = data.getClipData();
                if (clipData != null) {
                    for (int index = 0; index < clipData.getItemCount(); index += 1) {
                        Uri uri = clipData.getItemAt(index).getUri();
                        if (uri != null) uris.add(uri);
                    }
                } else if (data.getData() != null) {
                    uris.add(data.getData());
                }
                if (!uris.isEmpty()) results = uris.toArray(new Uri[0]);
            }
            deliverFileChooserResult(results);
            return;
        }
        if (requestCode == REQUEST_CAMERA) {
            Uri[] results = null;
            File output = cameraOutputFile;
            if (resultCode == RESULT_OK && cameraOutputUri != null && output != null && output.isFile() && output.length() > 0) {
                results = new Uri[]{cameraOutputUri};
            }
            deliverFileChooserResult(results);
            cameraOutputUri = null;
            cameraOutputFile = null;
            if (output != null) {
                mainHandler.postDelayed(() -> {
                    //noinspection ResultOfMethodCallIgnored
                    output.delete();
                }, output != null && results != null ? CAMERA_FILE_KEEP_MS : 0L);
            }
        }
    }

    private void deliverFileChooserResult(Uri[] results) {
        ValueCallback<Uri[]> callback = filePathCallback;
        filePathCallback = null;
        if (callback != null) callback.onReceiveValue(results);
    }

    private void cleanupCameraOutput(boolean deleteFile) {
        if (deleteFile && cameraOutputFile != null && cameraOutputFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            cameraOutputFile.delete();
        }
        cameraOutputUri = null;
        cameraOutputFile = null;
    }

    private void cleanupOldCameraFiles() {
        File directory = new File(getCacheDir(), "shared/camera");
        File[] files = directory.listFiles();
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - 24L * 60L * 60L * 1000L;
        for (File file : files) {
            if (file.isFile() && file.lastModified() < cutoff) {
                //noinspection ResultOfMethodCallIgnored
                file.delete();
            }
        }
    }

    private final class XiwoBridge {
        @JavascriptInterface
        public void log(String eventJson) {
            telemetry.acceptBridgeLog(eventJson);
        }

        @JavascriptInterface
        public void usage(String eventJson) {
            telemetry.acceptBridgeUsage(eventJson);
        }

        @JavascriptInterface
        public String getRuntimeInfo() {
            try {
                JSONObject info = new JSONObject();
                info.put("platform", "android");
                info.put("appVersion", appVersionName);
                info.put("appVersionCode", appVersionCode);
                info.put("webVersion", loadedVersion);
                info.put("webKind", loadedKind);
                return info.toString();
            } catch (Exception exception) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void webReady() {
            runOnUiThread(MainActivity.this::handleWebReady);
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (telemetry != null) telemetry.flushNow();
    }

    @Override
    protected void onStop() {
        if (telemetry != null) telemetry.flushNow();
        super.onStop();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        if (backPending) return;
        backPending = true;
        webView.evaluateJavascript(
                "(function(){try{return !!(window.XiwoHandleBack&&window.XiwoHandleBack());}catch(e){return false;}})()",
                value -> {
                    backPending = false;
                    if ("true".equals(value)) return;
                    if (webView != null && webView.canGoBack()) {
                        webView.goBack();
                    } else if (!isFinishing()) {
                        finish();
                    }
                });
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        deliverFileChooserResult(null);
        if (webView != null) {
            ViewGroup parent = (ViewGroup) webView.getParent();
            if (parent != null) parent.removeView(webView);
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        if (updateExecutor != null) updateExecutor.shutdownNow();
        super.onDestroy();
    }

    private void showFatal(String message) {
        if (root == null) {
            root = new FrameLayout(this);
            root.setBackgroundColor(Color.WHITE);
            setContentView(root);
        }
        if (webView != null) {
            root.removeView(webView);
            webView.destroy();
            webView = null;
        }
        TextView view = new TextView(this);
        view.setText(message);
        view.setTextSize(16f);
        view.setTextColor(Color.rgb(40, 44, 52));
        view.setGravity(Gravity.CENTER);
        view.setPadding(48, 48, 48, 48);
        root.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    @SuppressLint("NewApi")
    private static final class Api30 {
        static void configureWindow(Window window) {
            window.setDecorFitsSystemWindows(false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
        }

        static void applyInsets(Window window, View root) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                int appearance = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(appearance, appearance);
            }
            root.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(WindowInsets.Type.systemBars());
                Insets ime = windowInsets.getInsets(WindowInsets.Type.ime());
                int bottom = Math.max(bars.bottom, ime.bottom);
                view.setPadding(bars.left, bars.top, bars.right, bottom);
                return WindowInsets.CONSUMED;
            });
            root.requestApplyInsets();
        }
    }
}
