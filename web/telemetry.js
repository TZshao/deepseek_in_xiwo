/*
 * DeepSeek Learn 诊断与用量上报
 * ----------------------------------------------------------------------
 * - Android 壳内：通过 XiwoNative 桥交给原生侧持久化队列，由原生负责批量补传。
 * - 普通网页：只有显式配置了 window.XIWO_CLOUD_BASE 才启用，浏览器本地队列 + fetch。
 * - 上报诊断元数据、API 返回的 token usage，以及 app.js 显式传入的两份家长提示词和
 *   chat_topics 标签事件；绝不读取 API key、对话正文或附件内容。
 * - 服务器不可达时，所有错误都在本文件内吞掉，不改变正常使用。
 */
(() => {
  "use strict";

  const APP_VERSION = "0.2.1";
  const DEFAULT_WEB_CLOUD_BASE = "http://114.116.250.240:29911/xiwo";
  const QUEUE_KEY = "xiwo-telemetry-queue-v1";
  const DEVICE_KEY = "xiwo-telemetry-device-v1";
  const SESSION_KEY = "xiwo-telemetry-session-v1";
  const MAX_QUEUE = 400;
  const MAX_BATCH_EVENTS = 50;
  const MAX_BATCH_CHARS = 56000;
  const ALLOWED_LEVELS = { debug: true, info: true, warn: true, error: true };

  let native = null;
  try {
    if (window.XiwoNative && typeof window.XiwoNative.log === "function") native = window.XiwoNative;
  } catch (error) {
    native = null;
  }

  const cloudBase = String(window.XIWO_CLOUD_BASE == null ? DEFAULT_WEB_CLOUD_BASE : window.XIWO_CLOUD_BASE)
    .trim()
    .replace(/\/+$/, "");
  let runtimeCache = null;
  let memoryQueue = [];
  let memoryDeviceId = "";
  let memorySessionId = "";
  let flushing = false;
  let flushTimer = null;
  let retryDelay = 15000;
  let retryAt = 0;

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (error) {
      return false;
    }
  }

  function randomId(prefix) {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") {
        return `${prefix}_${window.crypto.randomUUID()}`;
      }
    } catch (error) {
      /* fall through */
    }
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }

  function deviceId() {
    let id = storageGet(DEVICE_KEY);
    if (!id) {
      if (!memoryDeviceId) memoryDeviceId = randomId("dev");
      id = memoryDeviceId;
      storageSet(DEVICE_KEY, id);
    }
    return id;
  }

  function sessionId() {
    let id;
    try {
      id = window.sessionStorage.getItem(SESSION_KEY);
    } catch (error) {
      id = null;
    }
    if (!id) {
      if (!memorySessionId) memorySessionId = randomId("ses");
      id = memorySessionId;
      try {
        window.sessionStorage.setItem(SESSION_KEY, id);
      } catch (error) {
        /* ignore */
      }
    }
    return id;
  }

  function shortText(value, maxLength) {
    const raw = String(value == null ? "" : value)
      .replace(/(?:Bearer\s+)?sk-[A-Za-z0-9_-]{6,}/gi, "[redacted]")
      .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [redacted]")
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return raw.length > maxLength ? raw.slice(0, maxLength) + "…" : raw;
  }

  function shortIdentifier(value, maxLength) {
    return shortText(value, maxLength || 80).replace(/[^A-Za-z0-9_.:/-]/g, "_");
  }

  function safeDetails(value, depth) {
    if (value == null) return {};
    if (depth > 3) return {};
    if (typeof value === "string") return shortText(value, 300);
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;
    if (typeof value === "boolean") return value;
    if (Array.isArray(value)) {
      return value.slice(0, 20).map((item) => safeDetails(item, depth + 1));
    }
    if (typeof value === "object") {
      const output = {};
      Object.keys(value).slice(0, 30).forEach((key) => {
        if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key)) return;
        output[key] = safeDetails(value[key], depth + 1);
      });
      return output;
    }
    return "";
  }

  function parseRuntimeInfo() {
    if (runtimeCache) return runtimeCache;
    if (native && typeof native.getRuntimeInfo === "function") {
      try {
        const parsed = JSON.parse(String(native.getRuntimeInfo() || "{}"));
        runtimeCache = {
          platform: "android",
          appVersion: shortText(parsed.appVersion, 40) || "1.0.0",
          appVersionCode: Number(parsed.appVersionCode) || 1,
          webVersion: String(parsed.webVersion == null ? "" : parsed.webVersion).slice(0, 40),
          webKind: shortText(parsed.webKind, 20)
        };
        return runtimeCache;
      } catch (error) {
        /* fall through to web defaults */
      }
    }
    runtimeCache = {
      platform: "web",
      appVersion: `web-${APP_VERSION}`,
      appVersionCode: 0,
      webVersion: APP_VERSION,
      webKind: "web"
    };
    return runtimeCache;
  }

  function readQueue() {
    const raw = storageGet(QUEUE_KEY);
    if (!raw) return memoryQueue.slice();
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((item) => item && typeof item === "object");
    } catch (error) {
      /* ignore broken browser queue */
    }
    return memoryQueue.slice();
  }

  function writeQueue(queue) {
    const trimmed = queue.slice(-MAX_QUEUE);
    memoryQueue = trimmed;
    storageSet(QUEUE_KEY, JSON.stringify(trimmed));
  }

  function enqueueBrowserEvent(event) {
    const queue = readQueue();
    queue.push(event);
    writeQueue(queue);
    scheduleFlush(1200);
  }

  function postEvent(event) {
    if (native) {
      try {
        if (event.type === "usage") native.usage(JSON.stringify(event));
        else native.log(JSON.stringify(event));
      } catch (error) {
        /* native bridge failure is non-fatal */
      }
      return;
    }
    if (!cloudBase) return;
    enqueueBrowserEvent(event);
  }

  function log(level, event, details) {
    try {
      const safeLevel = ALLOWED_LEVELS[level] ? level : "info";
      const safeEvent = shortIdentifier(event, 64) || "event";
      const rawDetails = details && typeof details === "object" && !Array.isArray(details) ? details : {};
      const detailsCopy = safeDetails(rawDetails, 0);
      let message = "";
      if (Object.prototype.hasOwnProperty.call(detailsCopy, "message")) {
        message = shortText(detailsCopy.message, 300);
        delete detailsCopy.message;
      }
      postEvent({
        id: randomId("evt"),
        type: "log",
        ts: Date.now(),
        level: safeLevel,
        event: safeEvent,
        message,
        details: detailsCopy
      });
    } catch (error) {
      /* telemetry must never break the page */
    }
  }

  function tokenNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? Math.round(number) : 0;
  }

  function usageInt(usage, path) {
    let current = usage;
    for (const part of path) {
      if (!current || typeof current !== "object") return 0;
      current = current[part];
    }
    return tokenNumber(current);
  }

  function reportUsage(payload) {
    try {
      const raw = payload && typeof payload === "object" ? payload : {};
      const usage = raw.usage && typeof raw.usage === "object" ? raw.usage : null;
      const promptTokens = usage ? (usageInt(usage, ["prompt_tokens"]) || usageInt(usage, ["input_tokens"])) : tokenNumber(raw.promptTokens);
      const completionTokens = usage ? (usageInt(usage, ["completion_tokens"]) || usageInt(usage, ["output_tokens"])) : tokenNumber(raw.completionTokens);
      const totalTokens = usage ? (usageInt(usage, ["total_tokens"]) || promptTokens + completionTokens) : tokenNumber(raw.totalTokens);
      const cacheHitTokens = usage
        ? (usageInt(usage, ["prompt_cache_hit_tokens"]) || usageInt(usage, ["prompt_tokens_details", "cached_tokens"]))
        : tokenNumber(raw.cacheHitTokens);
      const cacheMissTokens = usage
        ? (usageInt(usage, ["prompt_cache_miss_tokens"]) || Math.max(0, promptTokens - cacheHitTokens))
        : tokenNumber(raw.cacheMissTokens);
      const reasoningTokens = usage
        ? (usageInt(usage, ["completion_tokens_details", "reasoning_tokens"]) || usageInt(usage, ["reasoning_tokens"]))
        : tokenNumber(raw.reasoningTokens);
      postEvent({
        id: randomId("evt"),
        type: "usage",
        ts: Date.now(),
        requestId: shortIdentifier(raw.requestId, 100),
        startedAt: tokenNumber(raw.startedAt) || Date.now(),
        durationMs: tokenNumber(raw.durationMs),
        model: shortIdentifier(raw.model, 64),
        mode: shortIdentifier(raw.mode, 20),
        effort: shortIdentifier(raw.effort, 20),
        status: shortIdentifier(raw.status, 24),
        finishReason: shortIdentifier(raw.finishReason, 40),
        hasUsage: Boolean(usage),
        promptTokens,
        completionTokens,
        totalTokens,
        cacheHitTokens,
        cacheMissTokens,
        reasoningTokens
      });
    } catch (error) {
      /* ignore */
    }
  }

  function batchEnvelope(events) {
    const runtime = parseRuntimeInfo();
    return {
      schema: 1,
      deviceId: deviceId(),
      sessionId: sessionId(),
      platform: runtime.platform,
      appVersion: runtime.appVersion,
      appVersionCode: runtime.appVersionCode,
      webVersion: runtime.webVersion,
      deviceModel: shortText((window.navigator && window.navigator.platform) || "browser", 80),
      systemVersion: "",
      sdkInt: 0,
      events
    };
  }

  function takeBatch(queue) {
    const batch = [];
    let chars = 0;
    for (let index = 0; index < queue.length && batch.length < MAX_BATCH_EVENTS; index += 1) {
      const event = queue[index];
      const eventChars = JSON.stringify(event).length + 1;
      if (batch.length && chars + eventChars > MAX_BATCH_CHARS) break;
      if (eventChars > MAX_BATCH_CHARS) continue;
      batch.push(event);
      chars += eventChars;
    }
    return batch;
  }

  async function flushBrowserQueue() {
    if (native || !cloudBase || flushing) return;
    if (window.navigator && window.navigator.onLine === false) {
      scheduleFlush(30000);
      return;
    }
    let queue = readQueue();
    if (!queue.length) return;
    const batch = takeBatch(queue);
    if (!batch.length) {
      writeQueue([]);
      return;
    }
    flushing = true;
    try {
      const response = await fetch(`${cloudBase}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(batchEnvelope(batch)),
        credentials: "omit",
        keepalive: true
      });
      if (!response.ok) throw new Error("report rejected");
      const sent = new Set(batch.map((event) => event.id));
      queue = readQueue().filter((event) => !sent.has(event.id));
      writeQueue(queue);
      retryDelay = 15000;
      retryAt = 0;
      if (queue.length) scheduleFlush(350);
    } catch (error) {
      retryAt = Date.now() + retryDelay;
      scheduleFlush(retryDelay);
      retryDelay = Math.min(retryDelay * 2, 300000);
    } finally {
      flushing = false;
    }
  }

  function scheduleFlush(delay) {
    if (native || !cloudBase || flushing) return;
    if (retryAt && Date.now() < retryAt) delay = Math.max(delay || 0, retryAt - Date.now());
    if (flushTimer) window.clearTimeout(flushTimer);
    flushTimer = window.setTimeout(() => {
      flushTimer = null;
      void flushBrowserQueue();
    }, Math.max(100, delay || 1200));
  }

  function ready(details) {
    try {
      if (native && typeof native.webReady === "function") native.webReady();
    } catch (error) {
      /* ignore */
    }
    log("info", "app_ready", details || {});
  }

  function getRuntime() {
    return Object.assign({}, parseRuntimeInfo());
  }

  window.XIWO_TELEMETRY = Object.freeze({
    log,
    usage: reportUsage,
    ready,
    getRuntime,
    flush: () => {
      if (!native) scheduleFlush(100);
    }
  });

  window.addEventListener("error", (event) => {
    log("error", "web_error", {
      message: event && event.message ? event.message : "script error",
      source: event && event.filename ? shortText(event.filename, 180) : "",
      line: event && Number.isFinite(event.lineno) ? event.lineno : 0,
      column: event && Number.isFinite(event.colno) ? event.colno : 0
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event ? event.reason : null;
    log("error", "unhandled_rejection", {
      message: reason && reason.message ? reason.message : String(reason || "unhandled rejection"),
      name: reason && reason.name ? reason.name : ""
    });
  });

  window.addEventListener("online", () => scheduleFlush(100));
  if (!native) scheduleFlush(120);
})();
