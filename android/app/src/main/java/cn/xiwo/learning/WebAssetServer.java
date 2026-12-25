package cn.xiwo.learning;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Serves the active WebView bundle from a pinned local directory. All requests
 * stay on https://appassets.androidplatform.net and never touch the network.
 */
final class WebAssetServer {
    static final String HOST = "appassets.androidplatform.net";
    private final Context context;
    private volatile File rootDirectory;

    WebAssetServer(Context context) {
        this.context = context.getApplicationContext();
    }

    void setRoot(File directory) {
        this.rootDirectory = directory;
    }

    WebResourceResponse intercept(Uri uri) {
        if (uri == null) return error(400, "Bad Request");
        String decodedPath;
        try {
            decodedPath = Uri.decode(uri.getPath() == null ? "" : uri.getPath());
        } catch (Exception exception) {
            return error(400, "Bad Request");
        }
        if (decodedPath.indexOf('\0') >= 0 || decodedPath.indexOf('\\') >= 0) {
            return error(404, "Not Found");
        }
        String relative = decodedPath;
        while (relative.startsWith("/")) relative = relative.substring(1);
        if (relative.isEmpty() || relative.endsWith("/")) relative += "index.html";

        File root = rootDirectory;
        if (root == null) return error(503, "Unavailable");
        try {
            String canonicalRoot = root.getCanonicalPath();
            File candidate = new File(root, relative);
            String canonicalCandidate = candidate.getCanonicalPath();
            if (!canonicalCandidate.startsWith(canonicalRoot + File.separator)) {
                return error(404, "Not Found");
            }
            if (candidate.isDirectory()) candidate = new File(candidate, "index.html");
            if (!candidate.isFile()) return error(404, "Not Found");

            String mime = mimeType(candidate.getName());
            boolean text = mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json") || mime.contains("svg");
            WebResourceResponse response = new WebResourceResponse(mime, text ? "utf-8" : null, new FileInputStream(candidate));
            response.setStatusCodeAndReasonPhrase(200, "OK");
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("X-Content-Type-Options", "nosniff");
            response.setResponseHeaders(headers);
            return response;
        } catch (IOException exception) {
            return error(404, "Not Found");
        }
    }

    private WebResourceResponse error(int code, String reason) {
        WebResourceResponse response = new WebResourceResponse(
                "text/plain",
                "utf-8",
                new ByteArrayInputStream((code + " " + reason).getBytes())
        );
        response.setStatusCodeAndReasonPhrase(code, reason);
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        response.setResponseHeaders(headers);
        return response;
    }

    private static String mimeType(String name) {
        String lower = name.toLowerCase(Locale.US);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".otf")) return "font/otf";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".wasm")) return "application/wasm";
        if (lower.endsWith(".txt") || lower.endsWith(".md")) return "text/plain";
        return "application/octet-stream";
    }
}
