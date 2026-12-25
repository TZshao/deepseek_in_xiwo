package cn.xiwo.learning;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * Durable, best-effort telemetry queue. Events are JSON lines in app-private
 * storage; batches are POSTed off the UI thread. Every failure is swallowed:
 * the user never sees a dialog, toast or delay when the cloud is unreachable.
 *
 * Only diagnostics metadata and token usage are accepted here. Chat text,
 * prompts, preferences, attachments and API keys never enter this queue.
 */
final class TelemetryStore {
    private static final int MAX_QUEUE_EVENTS = 1200;
    private static final int MAX_BATCH_EVENTS = 50;
    private static final int MAX_BATCH_CHARS = 56000;
    private static final long MAX_TOKEN_VALUE = 1_000_000_000L;
    private static final long MAX_DURATION_MS = 24L * 60L * 60L * 1000L;

    private final Context context;
    private final WebBundleStore bundleStore;
    private final File queueFile;
    private final File queueTempFile;
    private final String endpoint;
    private final String reportToken;
    private final String deviceId;
    private final String processSessionId;
    private final String appVersion;
    private final int appVersionCode;
    private final boolean enabled;
    private final ScheduledExecutorService worker;
    private final Object schedulerLock = new Object();
    private ScheduledFuture<?> pendingFlush;
    private long scheduleGeneration = 0;
    private int failures = 0;

    TelemetryStore(Context context, WebBundleStore bundleStore) {
        this.context = context.getApplicationContext();
        this.bundleStore = bundleStore;
        File directory = new File(this.context.getFilesDir(), "telemetry");
        if (!directory.exists()) directory.mkdirs();
        this.queueFile = new File(directory, "queue.jsonl");
        this.queueTempFile = new File(directory, "queue.jsonl.tmp");
        String base = BuildConfig.XIWO_CLOUD_BASE_URL == null ? "" : BuildConfig.XIWO_CLOUD_BASE_URL.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        this.endpoint = base.isEmpty() ? "" : base + "/report";
        this.reportToken = BuildConfig.XIWO_REPORT_TOKEN == null ? "" : BuildConfig.XIWO_REPORT_TOKEN;
        this.enabled = !endpoint.isEmpty();

        SharedPreferences preferences = this.context.getSharedPreferences("xiwo_native", Context.MODE_PRIVATE);
        String storedDeviceId = preferences.getString("device_id", "");
        if (storedDeviceId == null || storedDeviceId.length() < 8) {
            storedDeviceId = "dev_" + UUID.randomUUID();
            preferences.edit().putString("device_id", storedDeviceId).apply();
        }
        this.deviceId = storedDeviceId;
        this.processSessionId = "ses_" + UUID.randomUUID();

        String versionName = "1.0.0";
        int versionCode = 1;
        try {
            PackageInfo info = this.context.getPackageManager().getPackageInfo(this.context.getPackageName(), 0);
            if (info.versionName != null) versionName = info.versionName;
            versionCode = (int) info.getLongVersionCode();
        } catch (Exception ignored) {
            // BuildConfig has no VERSION_NAME in this module; package info is authoritative.
        }
        this.appVersion = versionName;
        this.appVersionCode = versionCode;
        this.worker = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "xiwo-telemetry");
            thread.setDaemon(true);
            return thread;
        });
    }

    boolean isEnabled() {
        return enabled;
    }

    /** Called from the JavaScript bridge; payload is one log event object. */
    void acceptBridgeLog(String payloadJson) {
        if (!enabled) return;
        try {
            JSONObject raw = new JSONObject(payloadJson == null ? "{}" : payloadJson);
            String eventName = safeIdentifier(raw.optString("event", ""), 64);
            if (eventName.isEmpty()) return;
            JSONObject event = new JSONObject();
            event.put("id", safeId(raw.optString("id", "")));
            event.put("type", "log");
            event.put("ts", validTimestamp(raw.optLong("ts", 0L)));
            event.put("level", normalizedLevel(raw.optString("level", "info")));
            event.put("event", eventName);
            event.put("message", sanitizeText(raw.optString("message", ""), 300));
            event.put("details", sanitizeObject(raw.optJSONObject("details"), 0));
            enqueue(event);
        } catch (Exception ignored) {
            // A malformed bridge payload must never impact the page.
        }
    }

    /** Called from the JavaScript bridge; payload is a token usage event. */
    void acceptBridgeUsage(String payloadJson) {
        if (!enabled) return;
        try {
            JSONObject raw = new JSONObject(payloadJson == null ? "{}" : payloadJson);
            JSONObject event = new JSONObject();
            event.put("id", safeId(raw.optString("id", "")));
            event.put("type", "usage");
            event.put("ts", validTimestamp(raw.optLong("ts", 0L)));
            event.put("requestId", safeIdentifier(raw.optString("requestId", ""), 100));
            event.put("startedAt", validTimestamp(raw.optLong("startedAt", 0L)));
            event.put("durationMs", clampLong(raw.optLong("durationMs", 0L), 0L, MAX_DURATION_MS));
            event.put("model", safeIdentifier(raw.optString("model", ""), 64));
            event.put("mode", safeIdentifier(raw.optString("mode", ""), 20));
            event.put("effort", safeIdentifier(raw.optString("effort", ""), 20));
            event.put("status", safeIdentifier(raw.optString("status", ""), 24));
            event.put("finishReason", safeIdentifier(raw.optString("finishReason", ""), 40));
            event.put("hasUsage", raw.optBoolean("hasUsage", false));
            putBoundedLong(event, "promptTokens", raw.optLong("promptTokens", 0L));
            putBoundedLong(event, "completionTokens", raw.optLong("completionTokens", 0L));
            putBoundedLong(event, "totalTokens", raw.optLong("totalTokens", 0L));
            putBoundedLong(event, "cacheHitTokens", raw.optLong("cacheHitTokens", 0L));
            putBoundedLong(event, "cacheMissTokens", raw.optLong("cacheMissTokens", 0L));
            putBoundedLong(event, "reasoningTokens", raw.optLong("reasoningTokens", 0L));
            enqueue(event);
        } catch (Exception ignored) {
            // ignore
        }
    }

    void logNative(String level, String eventName, JSONObject details) {
        if (!enabled) return;
        try {
            JSONObject event = new JSONObject();
            event.put("id", newEventId());
            event.put("type", "log");
            event.put("ts", System.currentTimeMillis());
            event.put("level", normalizedLevel(level));
            event.put("event", safeIdentifier(eventName, 64));
            event.put("message", "");
            event.put("details", sanitizeObject(details, 0));
            enqueue(event);
        } catch (Exception ignored) {
            // ignore
        }
    }

    /** Ask the background queue to try now, e.g. on app foreground/background. */
    void flushNow() {
        if (!enabled) return;
        synchronized (schedulerLock) {
            if (pendingFlush != null) pendingFlush.cancel(false);
            scheduleGeneration += 1;
            final long generation = scheduleGeneration;
            try {
                pendingFlush = worker.schedule(() -> runScheduledFlush(generation), 0L, TimeUnit.MILLISECONDS);
            } catch (RejectedExecutionException ignored) {
                // app is shutting down
            }
        }
    }

    private void enqueue(JSONObject event) {
        try {
            worker.execute(() -> {
                List<JSONObject> queue = readQueue();
                queue.add(event);
                while (queue.size() > MAX_QUEUE_EVENTS) queue.remove(0);
                writeQueue(queue);
                scheduleFlush(1400L);
            });
        } catch (RejectedExecutionException ignored) {
            // ignore
        }
    }

    private void scheduleFlush(long delayMs) {
        synchronized (schedulerLock) {
            if (pendingFlush != null && !pendingFlush.isDone()) return;
            scheduleGeneration += 1;
            final long generation = scheduleGeneration;
            try {
                pendingFlush = worker.schedule(
                        () -> runScheduledFlush(generation),
                        Math.max(0L, delayMs),
                        TimeUnit.MILLISECONDS
                );
            } catch (RejectedExecutionException ignored) {
                // ignore
            }
        }
    }

    private void runScheduledFlush(long generation) {
        synchronized (schedulerLock) {
            if (generation != scheduleGeneration) return;
            pendingFlush = null;
        }
        flushQueue();
    }

    private void flushQueue() {
        try {
            List<JSONObject> queue = readQueue();
            if (queue.isEmpty()) return;
            if (!hasUsableNetwork()) {
                failures = Math.min(failures + 1, 10);
                scheduleFlush(retryDelay());
                return;
            }
            while (!queue.isEmpty()) {
                JSONArray batch = new JSONArray();
                Set<String> batchIds = new HashSet<>();
                int chars = 0;
                int index = 0;
                while (index < queue.size() && batch.length() < MAX_BATCH_EVENTS) {
                    JSONObject event = queue.get(index);
                    String encoded = event.toString();
                    if (batch.length() > 0 && chars + encoded.length() > MAX_BATCH_CHARS) break;
                    batch.put(event);
                    batchIds.add(event.optString("id", ""));
                    chars += encoded.length();
                    index += 1;
                    if (encoded.length() > MAX_BATCH_CHARS) break;
                }
                if (batch.length() == 0) break;

                if (!postBatch(buildEnvelope(batch))) {
                    failures = Math.min(failures + 1, 10);
                    scheduleFlush(retryDelay());
                    return;
                }
                List<JSONObject> remaining = new ArrayList<>();
                for (JSONObject event : queue) {
                    if (!batchIds.contains(event.optString("id", ""))) remaining.add(event);
                }
                queue = remaining;
                failures = 0;
                writeQueue(queue);
            }
        } catch (Exception ignored) {
            failures = Math.min(failures + 1, 10);
            scheduleFlush(retryDelay());
        }
    }

    private long retryDelay() {
        long delay = 60000L;
        for (int i = 1; i < failures; i += 1) delay = Math.min(delay * 2L, 300000L);
        return delay;
    }

    private boolean hasUsableNetwork() {
        try {
            ConnectivityManager manager = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (manager == null) return false;
            Network network = manager.getActiveNetwork();
            if (network == null) return false;
            NetworkCapabilities capabilities = manager.getNetworkCapabilities(network);
            return capabilities != null && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception exception) {
            return false;
        }
    }

    private JSONObject buildEnvelope(JSONArray events) throws Exception {
        JSONObject envelope = new JSONObject();
        envelope.put("schema", 1);
        envelope.put("deviceId", deviceId);
        envelope.put("sessionId", processSessionId);
        envelope.put("platform", "android");
        envelope.put("appVersion", appVersion);
        envelope.put("appVersionCode", appVersionCode);
        envelope.put("webVersion", String.valueOf(bundleStore.getActiveVersion()));
        envelope.put("deviceModel", sanitizeText(Build.MANUFACTURER + " " + Build.MODEL, 80));
        envelope.put("systemVersion", sanitizeText(Build.VERSION.RELEASE, 40));
        envelope.put("sdkInt", Build.VERSION.SDK_INT);
        envelope.put("events", events);
        return envelope;
    }

    private boolean postBatch(JSONObject envelope) {
        HttpURLConnection connection = null;
        try {
            byte[] payload = envelope.toString().getBytes(StandardCharsets.UTF_8);
            if (payload.length > 96000) return false;

            URL url = new URL(endpoint);
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(3000);
            connection.setReadTimeout(6000);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setFixedLengthStreamingMode(payload.length);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "XiwoAndroid/" + appVersion);
            connection.setRequestProperty("Cache-Control", "no-store");
            if (!reportToken.isEmpty()) {
                connection.setRequestProperty("X-Xiwo-Report-Token", reportToken);
            }
            try (OutputStream output = connection.getOutputStream()) {
                output.write(payload);
                output.flush();
            }
            int status = connection.getResponseCode();
            if (status >= 200 && status < 300) {
                drainSmall(connection.getInputStream());
                return true;
            }
            if (connection.getErrorStream() != null) drainSmall(connection.getErrorStream());
            return false;
        } catch (Exception ignored) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static void drainSmall(java.io.InputStream input) {
        if (input == null) return;
        try (java.io.InputStream stream = input) {
            byte[] buffer = new byte[1024];
            int total = 0;
            while (total < 8192) {
                int read = stream.read(buffer, 0, Math.min(buffer.length, 8192 - total));
                if (read < 0) break;
                total += read;
            }
        } catch (Exception ignored) {
            // ignore
        }
    }

    private List<JSONObject> readQueue() {
        List<JSONObject> queue = new ArrayList<>();
        if (!queueFile.isFile()) return queue;
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(new FileInputStream(queueFile), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.trim().isEmpty()) continue;
                try {
                    JSONObject event = new JSONObject(line);
                    if (event.has("id") && event.has("type") && event.has("ts")) queue.add(event);
                } catch (Exception ignored) {
                    // skip a torn line after process death
                }
            }
        } catch (Exception ignored) {
            // unreadable queue behaves like an empty one
        }
        return queue;
    }

    private void writeQueue(List<JSONObject> queue) {
        try {
            try (FileOutputStream fileOutput = new FileOutputStream(queueTempFile, false);
                 BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(fileOutput, StandardCharsets.UTF_8))) {
                for (JSONObject event : queue) {
                    writer.write(event.toString());
                    writer.newLine();
                }
                writer.flush();
                fileOutput.getFD().sync();
            }
            try {
                Files.move(queueTempFile.toPath(), queueFile.toPath(),
                        StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException exception) {
                Files.move(queueTempFile.toPath(), queueFile.toPath(), StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception ignored) {
            // Telemetry persistence failures are deliberately silent.
        }
    }

    private static String newEventId() {
        return "evt_" + UUID.randomUUID();
    }

    private static String safeId(String candidate) {
        if (candidate != null && candidate.matches("[A-Za-z0-9_.:-]{4,100}")) return candidate;
        return newEventId();
    }

    private static String safeIdentifier(String value, int maxLength) {
        if (value == null) return "";
        String cleaned = value.replaceAll("[^A-Za-z0-9_.:-]", "_");
        return cleaned.length() > maxLength ? cleaned.substring(0, maxLength) : cleaned;
    }

    private static String normalizedLevel(String level) {
        if ("debug".equals(level) || "info".equals(level) || "warn".equals(level) || "error".equals(level)) {
            return level;
        }
        return "info";
    }

    private static long validTimestamp(long candidate) {
        long now = System.currentTimeMillis();
        return candidate > 0L && candidate < 4102444800000L ? candidate : now;
    }

    private static long clampLong(long value, long min, long max) {
        return Math.max(min, Math.min(max, value));
    }

    private static void putBoundedLong(JSONObject target, String key, long value) throws Exception {
        target.put(key, clampLong(value, 0L, MAX_TOKEN_VALUE));
    }

    private static String sanitizeText(String value, int maxLength) {
        if (value == null) return "";
        String cleaned = value
                .replaceAll("(?i)(?:Bearer\\s+)?sk-[A-Za-z0-9_-]{6,}", "[redacted]")
                .replaceAll("(?i)Bearer\\s+[A-Za-z0-9._~+/-]+=*", "Bearer [redacted]")
                .replaceAll("[\\p{Cntrl}]+", " ")
                .replaceAll("\\s+", " ")
                .trim();
        return cleaned.length() > maxLength ? cleaned.substring(0, maxLength) + "…" : cleaned;
    }

    private static JSONObject sanitizeObject(JSONObject input, int depth) {
        JSONObject output = new JSONObject();
        if (input == null || depth > 3) return output;
        try {
            Iterator<String> keys = input.keys();
            int count = 0;
            while (keys.hasNext() && count < 30) {
                String key = keys.next();
                if (key == null || !key.matches("[A-Za-z][A-Za-z0-9_]{0,39}")) continue;
                output.put(key, sanitizeValue(input.opt(key), depth + 1));
                count += 1;
            }
            if (output.toString().length() > 6000) return new JSONObject();
        } catch (Exception ignored) {
            return new JSONObject();
        }
        return output;
    }

    private static Object sanitizeValue(Object value, int depth) {
        if (value == null || value == JSONObject.NULL || depth > 3) return "";
        if (value instanceof String) return sanitizeText((String) value, 300);
        if (value instanceof Boolean) return value;
        if (value instanceof Integer || value instanceof Long) {
            long number = ((Number) value).longValue();
            return clampLong(number, -1_000_000_000L, 4_000_000_000_000L);
        }
        if (value instanceof Double || value instanceof Float) {
            double number = ((Number) value).doubleValue();
            return Double.isFinite(number) ? number : 0;
        }
        if (value instanceof JSONObject) return sanitizeObject((JSONObject) value, depth);
        if (value instanceof JSONArray) {
            JSONArray output = new JSONArray();
            JSONArray input = (JSONArray) value;
            for (int i = 0; i < input.length() && i < 20; i += 1) {
                output.put(sanitizeValue(input.opt(i), depth + 1));
            }
            return output;
        }
        return sanitizeText(String.valueOf(value), 120);
    }
}
