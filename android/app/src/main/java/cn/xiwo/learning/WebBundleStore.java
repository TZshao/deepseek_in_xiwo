package cn.xiwo.learning;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.res.AssetManager;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/**
 * Owns the local Web resource bundles:
 *   files/xiwo_web/bundled            resources copied from the APK
 *   files/xiwo_web/downloads/v...     signed cloud bundles
 *   files/xiwo_web/state.json         active / previous / rejected versions
 *
 * A downloaded bundle becomes active only after signature, size and SHA-256
 * checks. It stays "unverified" until the WebView reports a successful boot;
 * failed boots roll back to the previous (or bundled) directory.
 */
final class WebBundleStore {
    static final String KIND_BUNDLED = "bundled";
    static final String KIND_BUNDLE = "bundle";

    static final class BundleInfo {
        final String kind;
        final int version;
        final String sha;
        final File directory;

        BundleInfo(String kind, int version, String sha, File directory) {
            this.kind = kind;
            this.version = version;
            this.sha = sha;
            this.directory = directory;
        }
    }

    private final Context context;
    private final File rootDirectory;
    private final File bundledDirectory;
    private final File downloadsDirectory;
    private final File stateFile;
    private final File stampFile;
    private JSONObject state = new JSONObject();
    private boolean ready = false;

    WebBundleStore(Context context) {
        this.context = context.getApplicationContext();
        this.rootDirectory = new File(this.context.getFilesDir(), "xiwo_web");
        this.bundledDirectory = new File(rootDirectory, "bundled");
        this.downloadsDirectory = new File(rootDirectory, "downloads");
        this.stateFile = new File(rootDirectory, "state.json");
        this.stampFile = new File(rootDirectory, "bundled.stamp");
    }

    synchronized void ensureReady() throws IOException {
        if (ready) return;
        if (!rootDirectory.exists() && !rootDirectory.mkdirs()) {
            throw new IOException("cannot create web root");
        }
        if (!downloadsDirectory.exists() && !downloadsDirectory.mkdirs()) {
            throw new IOException("cannot create web downloads directory");
        }

        int bundledVersion = BuildConfig.XIWO_BUNDLED_WEB_VERSION;
        String installedStamp = readSmallText(stampFile).trim();
        String expectedStamp = appVersionCode() + ":" + bundledVersion;
        boolean bundledChanged = !expectedStamp.equals(installedStamp) || !isValidBundle(bundledDirectory);
        boolean stateChanged = bundledChanged;
        JSONObject oldState = bundledChanged ? readState() : null;

        if (bundledChanged) {
            deleteRecursive(bundledDirectory);
            copyAssetTree(context.getAssets(), "web", bundledDirectory);
            if (!isValidBundle(bundledDirectory)) {
                throw new IOException("bundled web resources are incomplete");
            }
            writeSmallText(stampFile, expectedStamp);
            state = new JSONObject();
            try {
                setActive(KIND_BUNDLED, "", bundledVersion, "", true);
            } catch (JSONException exception) {
                throw new IOException("cannot create bundle state", exception);
            }
        } else {
            state = readState();
            if (state == null) {
                state = new JSONObject();
                stateChanged = true;
                try {
                    setActive(KIND_BUNDLED, "", bundledVersion, "", true);
                } catch (JSONException exception) {
                    throw new IOException("cannot create bundle state", exception);
                }
            }
        }

        try {
            if (!state.has("badVersion")) {
                state.put("badVersion", 0);
                stateChanged = true;
            }
            if (!state.has("badSha")) {
                state.put("badSha", "");
                stateChanged = true;
            }
            if (!state.has("previousKind")) {
                state.put("previousKind", "");
                stateChanged = true;
            }
            if (!state.has("previousDir")) {
                state.put("previousDir", "");
                stateChanged = true;
            }
            if (!state.has("previousVersion")) {
                state.put("previousVersion", 0);
                stateChanged = true;
            }
            if (!state.has("previousSha")) {
                state.put("previousSha", "");
                stateChanged = true;
            }
            if (!KIND_BUNDLED.equals(state.optString("activeKind", KIND_BUNDLED))) {
                if (state.optInt("bundledVersion", -1) != bundledVersion) {
                    state.put("bundledVersion", bundledVersion);
                    stateChanged = true;
                }
            } else if (state.optInt("bundledVersion", -1) != bundledVersion) {
                state.put("bundledVersion", bundledVersion);
                stateChanged = true;
            }

            // An APK upgrade can ship a newer bundled Web version while a previously
            // downloaded signed bundle is still newer. Never downgrade that download.
            if (bundledChanged && oldState != null && KIND_BUNDLE.equals(oldState.optString("activeKind", ""))) {
                String oldDirName = oldState.optString("activeDir", "");
                int oldVersion = oldState.optInt("activeVersion", 0);
                File oldDirectory = directoryFor(KIND_BUNDLE, oldDirName);
                if (oldDirectory != null && isValidBundle(oldDirectory) && oldVersion > bundledVersion) {
                    state = oldState;
                    state.put("bundledVersion", bundledVersion);
                    state.put("previousKind", "");
                    state.put("previousDir", "");
                    state.put("previousVersion", 0);
                    state.put("previousSha", "");
                    stateChanged = true;
                }
            }

            String activeKind = state.optString("activeKind", KIND_BUNDLED);
            String activeDir = state.optString("activeDir", "");
            int activeVersion = state.optInt("activeVersion", 0);
            File activeDirectory = directoryFor(activeKind, activeDir);
            boolean activeValid = activeDirectory != null && isValidBundle(activeDirectory);
            if (!activeValid || activeVersion < bundledVersion) {
                setActive(KIND_BUNDLED, "", bundledVersion, "", true);
                stateChanged = true;
            }

            if (stateChanged) writeState();
            pruneDownloads();
        } catch (JSONException exception) {
            throw new IOException("cannot update bundle state", exception);
        }
        ready = true;
    }

    synchronized BundleInfo getActiveInfo() {
        String kind = state.optString("activeKind", KIND_BUNDLED);
        int version = state.optInt("activeVersion", BuildConfig.XIWO_BUNDLED_WEB_VERSION);
        String sha = state.optString("activeSha", "");
        return new BundleInfo(kind, version, sha, directoryFor(kind, state.optString("activeDir", "")));
    }

    synchronized int getActiveVersion() {
        return state.optInt("activeVersion", BuildConfig.XIWO_BUNDLED_WEB_VERSION);
    }

    synchronized String getActiveSha() {
        return state.optString("activeSha", "");
    }

    synchronized boolean isActiveUnverified() {
        return KIND_BUNDLE.equals(state.optString("activeKind", KIND_BUNDLED)) && !state.optBoolean("verified", true);
    }

    synchronized boolean shouldSkipVersion(int version) {
        return version <= state.optInt("activeVersion", 0) || version <= state.optInt("badVersion", 0);
    }

    synchronized int getBadVersion() {
        return state.optInt("badVersion", 0);
    }

    synchronized File getDownloadsDirectory() {
        return downloadsDirectory;
    }

    synchronized boolean markVerified(int expectedVersion, String expectedSha) {
        if (!KIND_BUNDLE.equals(state.optString("activeKind", KIND_BUNDLED))) return false;
        if (state.optInt("activeVersion", 0) != expectedVersion) return false;
        if (!state.optString("activeSha", "").equals(expectedSha == null ? "" : expectedSha)) return false;
        if (state.optBoolean("verified", false)) return true;
        try {
            state.put("verified", true);
            writeState();
            return true;
        } catch (JSONException | IOException exception) {
            return false;
        }
    }

    synchronized boolean installDownloaded(int version, String sha, File stagedDirectory) {
        if (!isValidBundle(stagedDirectory)) return false;
        int activeVersion = state.optInt("activeVersion", 0);
        int badVersion = state.optInt("badVersion", 0);
        if (version <= activeVersion || version <= badVersion) return false;
        if (sha == null || sha.length() < 8) return false;

        String targetName = "v" + version + "-" + sha.substring(0, 8);
        File target = new File(downloadsDirectory, targetName);
        try {
            String downloadsPath = downloadsDirectory.getCanonicalPath();
            if (!target.getCanonicalPath().startsWith(downloadsPath + File.separator)) return false;
            if (target.exists()) deleteRecursive(target);
            if (!stagedDirectory.renameTo(target)) return false;

            String oldKind = state.optString("activeKind", KIND_BUNDLED);
            String oldDir = state.optString("activeDir", "");
            int oldVersion = state.optInt("activeVersion", 0);
            String oldSha = state.optString("activeSha", "");
            state.put("previousKind", oldKind);
            state.put("previousDir", oldDir);
            state.put("previousVersion", oldVersion);
            state.put("previousSha", oldSha);
            setActive(KIND_BUNDLE, targetName, version, sha, false);
            writeState();
            pruneDownloads();
            return true;
        } catch (JSONException | IOException exception) {
            deleteRecursive(target);
            return false;
        }
    }

    synchronized BundleInfo rollback(int expectedVersion, String expectedSha) {
        if (state.optInt("activeVersion", 0) != expectedVersion) return null;
        if (!state.optString("activeSha", "").equals(expectedSha == null ? "" : expectedSha)) return null;

        String previousKind = state.optString("previousKind", "");
        String previousDir = state.optString("previousDir", "");
        int previousVersion = state.optInt("previousVersion", 0);
        String previousSha = state.optString("previousSha", "");
        File previousDirectory = directoryFor(previousKind, previousDir);
        boolean previousValid = previousDirectory != null && isValidBundle(previousDirectory);
        try {
            state.put("badVersion", Math.max(state.optInt("badVersion", 0), expectedVersion));
            state.put("badSha", expectedSha == null ? "" : expectedSha);
            if (previousValid) {
                setActive(previousKind, previousDir, previousVersion, previousSha, true);
            } else {
                setActive(KIND_BUNDLED, "", BuildConfig.XIWO_BUNDLED_WEB_VERSION, "", true);
            }
            state.put("previousKind", "");
            state.put("previousDir", "");
            state.put("previousVersion", 0);
            state.put("previousSha", "");
            writeState();
            pruneDownloads();
            return getActiveInfo();
        } catch (JSONException | IOException exception) {
            return null;
        }
    }

    synchronized int getBundledVersion() {
        return BuildConfig.XIWO_BUNDLED_WEB_VERSION;
    }

    private void setActive(String kind, String dir, int version, String sha, boolean verified) throws JSONException {
        state.put("activeKind", kind);
        state.put("activeDir", dir);
        state.put("activeVersion", version);
        state.put("activeSha", sha);
        state.put("verified", verified);
        state.put("bundledVersion", BuildConfig.XIWO_BUNDLED_WEB_VERSION);
    }

    private File directoryFor(String kind, String dirName) {
        if (KIND_BUNDLED.equals(kind)) return bundledDirectory;
        if (!KIND_BUNDLE.equals(kind) || dirName == null || dirName.isEmpty()) return null;
        try {
            File candidate = new File(downloadsDirectory, dirName);
            String downloadsPath = downloadsDirectory.getCanonicalPath();
            if (!candidate.getCanonicalPath().startsWith(downloadsPath + File.separator)) return null;
            return candidate;
        } catch (IOException exception) {
            return null;
        }
    }

    static boolean isValidBundle(File directory) {
        if (directory == null || !directory.isDirectory()) return false;
        String[] required = {
                "index.html",
                "app.js",
                "prompts.js",
                "telemetry.js",
                "styles.css",
                "vendor/katex/katex.min.js"
        };
        for (String relative : required) {
            if (!new File(directory, relative).isFile()) return false;
        }
        return true;
    }

    private void pruneDownloads() {
        String activeName = KIND_BUNDLE.equals(state.optString("activeKind", ""))
                ? state.optString("activeDir", "") : "";
        String previousName = KIND_BUNDLE.equals(state.optString("previousKind", ""))
                ? state.optString("previousDir", "") : "";
        File[] children = downloadsDirectory.listFiles();
        if (children == null) return;
        for (File child : children) {
            if (child.getName().equals(activeName) || child.getName().equals(previousName)) continue;
            deleteRecursive(child);
        }
    }

    private JSONObject readState() {
        try {
            String raw = readSmallText(stateFile).trim();
            if (raw.isEmpty()) return null;
            return new JSONObject(raw);
        } catch (Exception exception) {
            return null;
        }
    }

    private void writeState() throws JSONException, IOException {
        File temporary = new File(rootDirectory, "state.json.tmp");
        byte[] bytes = state.toString().getBytes(StandardCharsets.UTF_8);
        try (FileOutputStream output = new FileOutputStream(temporary, false)) {
            output.write(bytes);
            output.flush();
            output.getFD().sync();
        }
        try {
            Files.move(temporary.toPath(), stateFile.toPath(),
                    StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException exception) {
            Files.move(temporary.toPath(), stateFile.toPath(), StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private static String readSmallText(File file) {
        if (file == null || !file.isFile()) return "";
        try (FileInputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[Math.min(128 * 1024, Math.max(1, (int) file.length()))];
            int offset = 0;
            while (offset < buffer.length) {
                int read = input.read(buffer, offset, buffer.length - offset);
                if (read < 0) break;
                offset += read;
            }
            return new String(buffer, 0, offset, StandardCharsets.UTF_8);
        } catch (IOException exception) {
            return "";
        }
    }

    private static void writeSmallText(File file, String value) throws IOException {
        try (FileOutputStream output = new FileOutputStream(file, false)) {
            output.write(value.getBytes(StandardCharsets.UTF_8));
            output.flush();
            output.getFD().sync();
        }
    }

    private static void copyAssetTree(AssetManager assets, String assetPath, File destination) throws IOException {
        String[] children = assets.list(assetPath);
        if (children == null || children.length == 0) {
            if (!destination.getParentFile().exists() && !destination.getParentFile().mkdirs()) {
                throw new IOException("cannot create asset directory");
            }
            try (InputStream input = assets.open(assetPath);
                 FileOutputStream output = new FileOutputStream(destination, false)) {
                byte[] buffer = new byte[16 * 1024];
                int read;
                while ((read = input.read(buffer)) >= 0) {
                    if (read > 0) output.write(buffer, 0, read);
                }
                output.flush();
                output.getFD().sync();
            }
            return;
        }
        if (!destination.exists() && !destination.mkdirs()) {
            throw new IOException("cannot create directory " + destination.getName());
        }
        for (String child : children) {
            copyAssetTree(assets, assetPath + "/" + child, new File(destination, child));
        }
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

    private int appVersionCode() {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return (int) info.getLongVersionCode();
        } catch (Exception exception) {
            return 1;
        }
    }
}
