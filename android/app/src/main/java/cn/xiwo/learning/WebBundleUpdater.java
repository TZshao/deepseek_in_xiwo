package cn.xiwo.learning;

import android.content.Context;
import android.util.Base64;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.security.KeyFactory;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Checks the signed Web bundle manifest and installs a newer bundle in the
 * background. New bundles become visible on the next app start. Network errors
 * (including an offline server) are ignored without UI or telemetry.
 */
final class WebBundleUpdater {
    private static final String TAG = "XiwoWebUpdate";
    private static final int MANIFEST_SCHEMA = 1;
    private static final int MAX_MANIFEST_BYTES = 128 * 1024;
    private static final long MAX_BUNDLE_BYTES = 16L * 1024L * 1024L;
    private static final long MAX_UNCOMPRESSED_BYTES = 64L * 1024L * 1024L;
    private static final int MAX_ZIP_ENTRIES = 2000;
    private static final String SIGNING_PREFIX = "xiwo-web-bundle-v1";

    private final Context context;
    private final WebBundleStore store;
    private final TelemetryStore telemetry;
    private final int appVersionCode;
    private final AtomicBoolean checkStarted = new AtomicBoolean(false);

    WebBundleUpdater(Context context, WebBundleStore store, TelemetryStore telemetry, int appVersionCode) {
        this.context = context.getApplicationContext();
        this.store = store;
        this.telemetry = telemetry;
        this.appVersionCode = appVersionCode;
    }

    void checkInBackground(ExecutorService executor) {
        if (BuildConfig.XIWO_CLOUD_BASE_URL == null || BuildConfig.XIWO_CLOUD_BASE_URL.trim().isEmpty()) return;
        if (!checkStarted.compareAndSet(false, true)) return;
        try {
            executor.execute(() -> {
                try {
                    checkNow();
                } catch (Throwable throwable) {
                    // Network/offline failures are intentionally quiet.
                    Log.d(TAG, "Web update check skipped: " + throwable.getClass().getSimpleName());
                }
            });
        } catch (Exception ignored) {
            // Application is shutting down.
        }
    }

    private void checkNow() {
        if (store.isActiveUnverified()) return;
        String base = BuildConfig.XIWO_CLOUD_BASE_URL.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        String manifestUrl = base + "/update/manifest.json";

        JSONObject manifest;
        try {
            String body = fetchManifest(manifestUrl);
            if (body == null) return;
            manifest = new JSONObject(body);
        } catch (Exception exception) {
            // This is the normal path when the cloud server is offline.
            Log.d(TAG, "Manifest unavailable");
            return;
        }

        int schema = manifest.optInt("schema", -1);
        int version = manifest.optInt("version", 0);
        String bundleUrl = manifest.optString("bundleUrl", "");
        String sha = manifest.optString("sha256", "").toLowerCase(Locale.US);
        long size = manifest.optLong("size", -1L);
        int minAppVersionCode = manifest.optInt("minAppVersionCode", 0);
        String signatureBase64 = manifest.optString("signature", "");

        String canonical = canonicalPayload(schema, version, bundleUrl, sha, size, minAppVersionCode);
        if (!verifySignature(canonical, signatureBase64)) {
            reject("bad_signature", version);
            return;
        }
        if (schema != MANIFEST_SCHEMA) {
            reject("bad_schema", version);
            return;
        }
        if (version <= 0 || !sha.matches("[0-9a-f]{64}") || size <= 0 || size > MAX_BUNDLE_BYTES) {
            reject("bad_fields", version);
            return;
        }
        if (bundleUrl.isEmpty() || bundleUrl.length() > 500 || bundleUrl.matches(".*\\s.*")) {
            reject("bad_bundle_url", version);
            return;
        }
        if (minAppVersionCode <= 0 || minAppVersionCode > appVersionCode) {
            Log.d(TAG, "Bundle needs a newer native app");
            return;
        }
        if (store.shouldSkipVersion(version)) return;

        URL manifestParsed;
        URL bundleParsed;
        try {
            manifestParsed = new URL(manifestUrl);
            bundleParsed = new URL(manifestParsed, bundleUrl);
        } catch (Exception exception) {
            reject("bad_bundle_url", version);
            return;
        }
        String protocol = bundleParsed.getProtocol();
        if (!"https".equals(protocol) && !"http".equals(protocol)) {
            reject("bad_bundle_scheme", version);
            return;
        }
        if ("https".equals(manifestParsed.getProtocol()) && !"https".equals(protocol)) {
            reject("downgrade_refused", version);
            return;
        }

        File zip = null;
        File staging = null;
        boolean installed = false;
        try {
            File downloads = store.getDownloadsDirectory();
            if (!downloads.exists() && !downloads.mkdirs()) return;
            zip = File.createTempFile("incoming-", ".zip", downloads);
            if (!downloadBundle(bundleParsed, zip, size, sha)) return;

            staging = new File(downloads, "staging-" + version + "-" + System.nanoTime());
            if (!staging.mkdirs()) return;
            if (!extractZip(zip, staging)) {
                reject("bad_archive", version);
                return;
            }
            if (!WebBundleStore.isValidBundle(staging)) {
                reject("incomplete_bundle", version);
                return;
            }
            int previousVersion = store.getActiveVersion();
            if (!store.installDownloaded(version, sha, staging)) {
                Log.d(TAG, "Bundle was rejected by store");
                return;
            }
            installed = true;
            try {
                JSONObject details = new JSONObject();
                details.put("version", version);
                details.put("previousVersion", previousVersion);
                details.put("bytes", size);
                details.put("shaPrefix", sha.substring(0, 12));
                details.put("appliesOnNextStart", true);
                telemetry.logNative("info", "update_installed", details);
            } catch (Exception ignored) {
                // ignore telemetry formatting failure
            }
            Log.i(TAG, "Installed Web bundle " + version + "; it will be used on the next start");
        } catch (Exception exception) {
            Log.d(TAG, "Web update failed silently");
        } finally {
            if (zip != null && zip.exists()) {
                //noinspection ResultOfMethodCallIgnored
                zip.delete();
            }
            if (!installed && staging != null && staging.exists()) deleteRecursive(staging);
        }
    }

    private String fetchManifest(String manifestUrl) throws IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(manifestUrl).openConnection();
            connection.setConnectTimeout(3000);
            connection.setReadTimeout(5000);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestMethod("GET");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Cache-Control", "no-cache");
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("User-Agent", "XiwoAndroid-WebUpdater/1");
            if (connection.getResponseCode() != 200) return null;
            try (InputStream input = connection.getInputStream()) {
                return readLimitedUtf8(input, MAX_MANIFEST_BYTES);
            }
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private boolean downloadBundle(URL url, File destination, long expectedSize, String expectedSha) throws IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(15000);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestMethod("GET");
            connection.setRequestProperty("Accept", "application/zip, application/octet-stream");
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("User-Agent", "XiwoAndroid-WebUpdater/1");
            if (connection.getResponseCode() != 200) return false;

            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long total = 0L;
            try (InputStream input = connection.getInputStream();
                 OutputStream output = new FileOutputStream(destination, false)) {
                byte[] buffer = new byte[16 * 1024];
                int read;
                while ((read = input.read(buffer)) >= 0) {
                    if (read == 0) continue;
                    total += read;
                    if (total > expectedSize || total > MAX_BUNDLE_BYTES) return false;
                    output.write(buffer, 0, read);
                    digest.update(buffer, 0, read);
                }
                output.flush();
            }
            if (total != expectedSize) return false;
            String actualSha = hex(digest.digest());
            return expectedSha.equals(actualSha);
        } catch (java.security.GeneralSecurityException exception) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private boolean extractZip(File zip, File stagingDirectory) {
        Set<String> seen = new HashSet<>();
        long totalBytes = 0L;
        int entryCount = 0;
        String stagingPath;
        try {
            stagingPath = stagingDirectory.getCanonicalPath();
        } catch (IOException exception) {
            return false;
        }

        try (ZipInputStream input = new ZipInputStream(new java.io.FileInputStream(zip), StandardCharsets.UTF_8)) {
            ZipEntry entry;
            byte[] buffer = new byte[16 * 1024];
            while ((entry = input.getNextEntry()) != null) {
                entryCount += 1;
                if (entryCount > MAX_ZIP_ENTRIES) return false;
                String rawName = entry.getName();
                if (rawName == null || rawName.contains("\\") || rawName.indexOf('\0') >= 0 || rawName.startsWith("/")) {
                    return false;
                }
                boolean directory = entry.isDirectory() || rawName.endsWith("/");
                String normalized = directory && rawName.endsWith("/") ? rawName.substring(0, rawName.length() - 1) : rawName;
                if (normalized.isEmpty()) continue;
                String[] parts = normalized.split("/", -1);
                for (String part : parts) {
                    if (part.isEmpty() || ".".equals(part) || "..".equals(part)) return false;
                }
                if (!seen.add(normalized)) return false;

                File target = new File(stagingDirectory, normalized);
                String canonicalTarget = target.getCanonicalPath();
                if (!canonicalTarget.startsWith(stagingPath + File.separator)) return false;
                if (directory) {
                    if (!target.isDirectory() && !target.mkdirs()) return false;
                    input.closeEntry();
                    continue;
                }
                File parent = target.getParentFile();
                if (parent != null && !parent.isDirectory() && !parent.mkdirs()) return false;
                try (OutputStream output = new FileOutputStream(target, false)) {
                    int read;
                    while ((read = input.read(buffer)) >= 0) {
                        if (read == 0) continue;
                        totalBytes += read;
                        if (totalBytes > MAX_UNCOMPRESSED_BYTES) return false;
                        output.write(buffer, 0, read);
                    }
                    output.flush();
                }
                input.closeEntry();
            }
        } catch (Exception exception) {
            return false;
        }
        return entryCount > 0;
    }

    private boolean verifySignature(String canonicalPayload, String signatureBase64) {
        if (signatureBase64 == null || signatureBase64.isEmpty() || canonicalPayload == null) return false;
        try {
            byte[] signatureBytes = Base64.decode(signatureBase64, Base64.DEFAULT);
            PublicKey key = loadPublicKey();
            Signature verifier = Signature.getInstance("SHA256withRSA");
            verifier.initVerify(key);
            verifier.update(canonicalPayload.getBytes(StandardCharsets.UTF_8));
            return verifier.verify(signatureBytes);
        } catch (Exception exception) {
            return false;
        }
    }

    private PublicKey loadPublicKey() throws Exception {
        String pem;
        try (InputStream input = context.getAssets().open("xiwo_web_public_key.pem")) {
            pem = readLimitedUtf8(input, 16 * 1024);
        }
        String base64 = pem
                .replace("-----BEGIN PUBLIC KEY-----", "")
                .replace("-----END PUBLIC KEY-----", "")
                .replaceAll("\\s+", "");
        byte[] der = Base64.decode(base64, Base64.DEFAULT);
        return KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(der));
    }

    private static String canonicalPayload(int schema, int version, String bundleUrl, String sha,
                                           long size, int minAppVersionCode) {
        return SIGNING_PREFIX
                + "\n" + schema
                + "\n" + version
                + "\n" + bundleUrl
                + "\n" + sha
                + "\n" + size
                + "\n" + minAppVersionCode;
    }

    private void reject(String reason, int version) {
        Log.w(TAG, "Rejected Web bundle: " + reason + " (v" + version + ")");
        try {
            JSONObject details = new JSONObject();
            details.put("reason", reason);
            details.put("version", version);
            telemetry.logNative("warn", "update_rejected", details);
        } catch (Exception ignored) {
            // ignore
        }
    }

    private static String readLimitedUtf8(InputStream input, int maxBytes) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int total = 0;
        int read;
        while ((read = input.read(buffer)) >= 0) {
            if (read == 0) continue;
            total += read;
            if (total > maxBytes) throw new IOException("response too large");
            output.write(buffer, 0, read);
        }
        return new String(output.toByteArray(), StandardCharsets.UTF_8);
    }

    private static String hex(byte[] bytes) {
        StringBuilder builder = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) builder.append(String.format(Locale.US, "%02x", value & 0xff));
        return builder.toString();
    }

    private static void deleteRecursive(File target) {
        if (target == null || !target.exists()) return;
        File[] children = target.listFiles();
        if (children != null) {
            for (File child : children) deleteRecursive(child);
        }
        //noinspection ResultOfMethodCallIgnored
        target.delete();
    }
}
