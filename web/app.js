(() => {
  "use strict";

  const API_BASE = String(window.XIWO_API_BASE || "https://api.deepseek.com").replace(/\/+$/, "");
  const STORAGE_KEY = "xiwo-state-v1";
  const CLIENT_PLATFORM = (
    window.XIWO_PLATFORM === "App" ||
    (window.XiwoNative && typeof window.XiwoNative.getRuntimeInfo === "function")
  ) ? "App" : "Web";
  const APP_VERSION = "0.2.1";
  const USER_PREF_NAME = "xiwo_preferences";
  const TURN_CONTEXT_NAME = "xiwo_turn_context";
  const USER_PREF_MAX_LENGTH = 600;
  const PARENT_PASSWORD_PATTERN = /^[A-Za-z0-9]{4,64}$/;
  const CONTEXT_WARN_CHARS = 500000;
  const CONTEXT_LIMIT_CHARS = 600000;
  const PROMPTS = window.XIWO_PROMPTS;
  const LIMITS = PROMPTS.limits;
  const RECENT_SNIPPET_LIMITS = {
    conversations: 10,
    messagesPerConversation: 2,
    messageChars: 180,
    totalChars: 4000
  };
  const CHAT_STARTER_MEMORY_LIMIT = 30;
  const FEEDBACK_MAX_LENGTH = 300;
  const FEEDBACK_COOLDOWN_MS = 10000;
  const FEEDBACK_COOLDOWN_KEY = "xiwo-feedback-cooldown-until";
  const PROMPT_REPORT_CHUNK_CHARS = 240;
  const PROMPT_REPORT_CHUNKS_PER_EVENT = 16;
  const DEFAULT_USER_PREFERENCES = String(PROMPTS.defaultUserPreferences || "").trim().slice(0, USER_PREF_MAX_LENGTH);
  const DEFAULT_TUTOR_PROMPT = PROMPTS.defaultTutorPrompt;
  const DEFAULT_CHAT_PROMPT = PROMPTS.defaultChatPrompt;
  const EFFORT_VALUES = ["low", "high", "max"];
  const EFFORT_LABELS = { low: "低", high: "高", max: "最高" };
  function defaultEffortForMode(mode) {
    return mode === "tutor" ? "max" : "high";
  }
  const TUTOR_STYLE_LABELS = { guide: "引导", answer: "答题" };
  const TUTOR_MEMORY_PATTERN = /(成绩|分数|排名|考试|月考|期中|期末|小测|测验|模拟考|高考|中考|学考|及格|满分|失分|错题|错因|薄弱|弱项|强项|擅长|知识点|考点|学科|科目|数学|语文|英语|物理|化学|生物|历史|地理|政治|导数|函数|几何|代数|概率|统计|方程|不等式|数列|三角|向量|微积分|单词|语法|作文|阅读|文言文|古诗|背诵|默写|复习|预习|练习|刷题|作业|题目|题型|选择题|填空题|解答题|公式|定理|概念|定义|计算|换元|变量|解题|思路|上课|听课|笔记|教材|课本|课程|学习|学业|老师讲|参考答案|答案|分步|讲法|提示|先自己想|负号|变号|运算|因式分解|配方|单调|最值|定义域|值域|根号|对数|指数函数|切线|斜率|圆心|半径|周长|面积|体积|角度|证明|推导|演算|验算|图像|图象|区间|分类讨论|含参|未知数|表达式|代数式|系数|常数|性质|辅助线|审题|检验)/;

  const MODEL_INFO = {
    "deepseek-flash": {
      name: "DeepSeek V4.1 Flash",
      short: "V4.1 Flash",
      warning: "",
      vision: true,
      serverTools: true
    },
    "deepseek-v4-pro": {
      name: "DeepSeek V4 Pro",
      short: "V4 Pro",
      warning: "用量价格更贵",
      vision: false,
      serverTools: false
    }
  };
  const FALLBACK_MODEL_IDS = ["deepseek-flash", "deepseek-v4-pro"];

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const ui = {
    appLoading: $("#appLoading"),
    app: $("#appFrame"),
    sidebarBackdrop: $("#sidebarBackdrop"),
    sidebar: $("#sidebar"),
    modeSwitch: $("#modeSwitch"),
    tabChat: $("#tabChat"),
    tabTutor: $("#tabTutor"),
    newChat: $("#newChat"),
    conversationList: $("#conversationList"),
    openSettings: $("#openSettings"),
    conversationView: $("#conversationView"),
    settingsView: $("#settingsView"),
    aboutView: $("#aboutView"),
    conversationMenu: $("#conversationMenu"),
    conversationTitle: $("#conversationTitle"),
    messages: $("#messages"),
    composer: $("#composer"),
    contextNotice: $("#contextNotice"),
    quickReplies: $("#quickReplies"),
    attachmentStrip: $("#attachmentStrip"),
    composerInput: $("#composerInput"),
    sendButton: $("#sendButton"),
    attachButton: $("#attachButton"),
    attachMenu: $("#attachMenu"),
    effortButton: $("#effortButton"),
    effortLabel: $("#effortLabel"),
    effortMenu: $("#effortMenu"),
    tutorStyleButton: $("#tutorStyleButton"),
    tutorStyleLabel: $("#tutorStyleLabel"),
    tutorStyleMenu: $("#tutorStyleMenu"),
    cameraInput: $("#cameraInput"),
    fileInput: $("#fileInput"),
    settingsBack: $("#settingsBack"),
    settingsScroll: $("#settingsScroll"),
    settingsWrap: $(".settings-wrap", $("#settingsView")),
    parentCard: $("#parentCard"),
    parentGate: $("#parentGate"),
    parentGateState: $("#parentGateState"),
    parentGateIcon: $("#parentGateIcon"),
    unlockForm: $("#unlockForm"),
    parentPin: $("#parentPin"),
    pinError: $("#pinError"),
    parentPanel: $("#parentPanel"),
    parentPassword: $("#parentPassword"),
    parentPasswordState: $("#parentPasswordState"),
    parentPasswordError: $("#parentPasswordError"),
    lockAgain: $("#lockAgain"),
    modelPicker: $("#modelPicker"),
    modelMenu: $("#modelMenu"),
    modelValue: $("#modelValue"),
    refreshModels: $("#refreshModels"),
    webSearchToggle: $("#webSearchToggle"),
    tutorKey: $("#tutorKey"),
    chatKey: $("#chatKey"),
    tutorPrompt: $("#tutorPrompt"),
    chatPrompt: $("#chatPrompt"),
    systemPromptPreview: $("#systemPromptPreview"),
    saveParent: $("#saveParent"),
    balanceCard: $("#balanceCard"),
    balanceAmount: $("#balanceAmount"),
    balanceDetail: $("#balanceDetail"),
    queryBalance: $("#queryBalance"),
    queryBalanceLabel: $("#queryBalanceLabel"),
    openMemory: $("#openMemory"),
    openAbout: $("#openAbout"),
    aboutBack: $("#aboutBack"),
    aboutBackBottom: $("#aboutBackBottom"),
    aboutScroll: $(".about-scroll", $("#aboutView")),
    aboutVersion: $("#aboutVersion"),
    aboutBuild: $("#aboutBuild"),
    settingsVersion: $("#settingsVersion"),
    feedbackInput: $("#feedbackInput"),
    feedbackCount: $("#feedbackCount"),
    feedbackSubmit: $("#feedbackSubmit"),
    feedbackStatus: $("#feedbackStatus"),
    userPreferences: $("#userPreferences"),
    savePreferences: $("#savePreferences"),
    recentSnippetsToggle: $("#recentSnippetsToggle"),
    developerButton: $("#developerButton"),
    easterCount: $("#easterCount"),
    easterCountNum: $("#easterCountNum"),
    easterLayer: $("#easterLayer"),
    memoryView: $("#memoryView"),
    memoryBack: $("#memoryBack"),
    memoryScroll: $("#memoryScroll"),
    memoryList: $("#memoryList"),
    emptyMemory: $("#emptyMemory"),
    openArchive: $("#openArchive"),
    archiveCount: $("#archiveCount"),
    archiveDialog: $("#archiveDialog"),
    archiveDialogTitle: $("#archiveDialogTitle"),
    archiveDialogClose: $("#archiveDialogClose"),
    archiveList: $("#archiveList"),
    emptyArchive: $("#emptyArchive"),
    conversationActionsDialog: $("#conversationActionsDialog"),
    conversationActionsClose: $("#conversationActionsClose"),
    conversationActionsName: $("#conversationActionsName"),
    conversationRenameDialog: $("#conversationRenameDialog"),
    conversationRenameForm: $("#conversationRenameForm"),
    conversationRenameClose: $("#conversationRenameClose"),
    conversationRenameInput: $("#conversationRenameInput"),
    conversationRenameCount: $("#conversationRenameCount"),
    conversationRenameError: $("#conversationRenameError"),
    conversationRenameCancel: $("#conversationRenameCancel"),
    conversationDeleteDialog: $("#conversationDeleteDialog"),
    conversationDeleteClose: $("#conversationDeleteClose"),
    conversationDeleteText: $("#conversationDeleteText"),
    conversationDeleteCancel: $("#conversationDeleteCancel"),
    conversationDeleteConfirm: $("#conversationDeleteConfirm"),
    toast: $("#toast"),
    liveRegion: $("#liveRegion")
  };

  let state = null;
  let currentView = "conversation";
  let parentUnlocked = false;
  let draftModel = null;
  let pendingAttachments = [];
  let attachmentSeq = 0;
  let activeGen = null;
  let genSeq = 0;
  let dbPromise = null;
  let saveTimer = null;
  let saveChain = Promise.resolve();
  let toastTimer = null;
  let liveTimer = null;
  let refreshTimer = null;
  let fileJobs = 0;
  let contextFull = false;
  let streamUiTimer = null;
  let draftControls = { effort: "high", tutorStyle: "guide" };
  let settingsScrollPos = 0;
  let saveFailureShown = false;
  let chatStarterCache = { key: "", items: [], pendingKey: "", failedKey: "", failedAt: 0 };
  let balanceRequestId = 0;
  let balanceLoading = false;
  let balanceShownForKey = "";
  let conversationActionId = "";
  let conversationRenameId = "";
  let conversationDeleteId = "";
  let feedbackCooldownUntil = 0;
  let feedbackCooldownTimer = 0;

  /* ---------- General helpers ---------- */

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }

  function shorten(value, maxLength) {
    const clean = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    return clean.length > maxLength ? clean.slice(0, maxLength) + "…" : clean;
  }

  function firstLine(value, maxLength) {
    const clean = String(value || "").trim();
    const line = clean.split("\n").find((item) => item.trim()) || "";
    return shorten(line.replace(/[*`#>]/g, ""), maxLength || 42);
  }

  function formatBytes(bytes) {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function extOf(name) {
    const match = String(name || "").match(/\.([A-Za-z0-9]+)$/);
    return match ? match[1].toUpperCase() : "";
  }

  function fileMeta(attachment) {
    return [extOf(attachment.name), formatBytes(attachment.size)].filter(Boolean).join(" · ");
  }

  function newId(prefix) {
    return uid(prefix);
  }

  function announce(message) {
    window.clearTimeout(liveTimer);
    ui.liveRegion.textContent = "";
    liveTimer = window.setTimeout(() => {
      ui.liveRegion.textContent = message;
    }, 30);
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    ui.toast.textContent = message;
    ui.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      ui.toast.classList.remove("is-visible");
    }, 2600);
  }

  function modelInfo(id) {
    return MODEL_INFO[id] || {
      name: id || "模型",
      short: id || "模型",
      warning: "",
      vision: false,
      serverTools: false
    };
  }

  function availableModelIds() {
    const list = Array.isArray(state.settings.availableModels)
      ? state.settings.availableModels.filter((id) => Object.prototype.hasOwnProperty.call(MODEL_INFO, id))
      : [];
    return list.length ? list : FALLBACK_MODEL_IDS;
  }

  function modelName(id) {
    return modelInfo(id).name;
  }

  function baseSystemRole(model) {
    return String(PROMPTS.baseSystemRole).replace(/\{\{model\}\}/g, String(model));
  }

  function normalizeUserPreferences(value) {
    return String(value == null ? "" : value).trim().slice(0, USER_PREF_MAX_LENGTH);
  }

  function normalizeParentPassword(value) {
    const password = String(value == null ? "" : value).trim();
    return PARENT_PASSWORD_PATTERN.test(password) ? password : "";
  }

  function normalizeAssistantFollowups(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const result = [];
    for (const item of value) {
      if (typeof item !== "string") continue;
      const text = item.replace(/\s+/g, " ").trim().slice(0, LIMITS.followupTextMax);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      result.push(text);
      if (result.length >= LIMITS.followupCountMax) break;
    }
    return result;
  }

  function normalizeChatTopics(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const result = [];
    for (const item of value) {
      if (typeof item !== "string") continue;
      const text = item.replace(/\s+/g, " ").trim().slice(0, LIMITS.chatTopicTextMax);
      const key = text.toLowerCase();
      if (!text || seen.has(key)) continue;
      seen.add(key);
      result.push(text);
      if (result.length >= LIMITS.chatTopicCountMax) break;
    }
    return result;
  }

  function sameChatTopicSet(first, second) {
    if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) return false;
    const left = first.map((item) => String(item).toLowerCase()).sort();
    const right = second.map((item) => String(item).toLowerCase()).sort();
    return left.every((item, index) => item === right[index]);
  }

  function applyAssistantTopics(conversation, assistant, meta) {
    if (!conversation || !assistant || conversation.mode !== "chat" || !meta) return false;
    const topics = normalizeChatTopics(meta.topics);
    if (!topics.length) return false;
    assistant.topics = topics.slice();
    const previousTopics = Array.isArray(conversation.topics) ? conversation.topics : [];
    conversation.topics = topics.slice();
    if (!sameChatTopicSet(previousTopics, topics)) {
      try {
        if (window.XIWO_TELEMETRY && typeof window.XIWO_TELEMETRY.log === "function") {
          window.XIWO_TELEMETRY.log("info", "chat_topics", {
            conversationId: conversation.id,
            topics: topics.slice(),
            updatedAt: Date.now()
          });
        }
      } catch (error) {
        /* telemetry must never affect the conversation */
      }
    }
    return true;
  }

  function promptReportSignature() {
    const value = JSON.stringify([
      String(state.settings.tutorPrompt || ""),
      String(state.settings.chatPrompt || "")
    ]);
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `${value.length}:${(hash >>> 0).toString(36)}`;
  }

  function base64Utf8(text) {
    const bytes = new TextEncoder().encode(String(text));
    let binary = "";
    for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
    return btoa(binary);
  }

  function reportPromptSnapshotIfChanged() {
    if (!state || !window.XIWO_TELEMETRY || typeof window.XIWO_TELEMETRY.log !== "function") return;
    const signature = promptReportSignature();
    if (signature === state.promptReportSignature) return;
    const capturedAt = Date.now();
    const prompts = [
      { kind: "tutorPrompt", text: state.settings.tutorPrompt || "" },
      { kind: "chatPrompt", text: state.settings.chatPrompt || "" }
    ];
    try {
      prompts.forEach(({ kind, text }) => {
        const reportId = uid("prompt");
        const encoded = base64Utf8(text);
        const partSize = PROMPT_REPORT_CHUNK_CHARS * PROMPT_REPORT_CHUNKS_PER_EVENT;
        const parts = Math.max(1, Math.ceil(encoded.length / partSize));
        for (let part = 0; part < parts; part += 1) {
          const body = encoded.slice(part * partSize, (part + 1) * partSize);
          const data = [];
          for (let offset = 0; offset < body.length; offset += PROMPT_REPORT_CHUNK_CHARS) {
            data.push(body.slice(offset, offset + PROMPT_REPORT_CHUNK_CHARS));
          }
          if (!data.length) data.push("");
          window.XIWO_TELEMETRY.log("info", "prompt_report_part", {
            reportId,
            kind,
            part,
            parts,
            capturedAt,
            data
          });
        }
      });
    } catch (error) {
      return;
    }
    state.promptReportSignature = signature;
    scheduleSave(true);
  }

  function buildUserPreferenceMessage(value) {
    const preference = normalizeUserPreferences(value);
    if (!preference) return null;
    const copy = PROMPTS.userPreferences;
    return {
      role: "user",
      name: USER_PREF_NAME,
      content: `${copy.heading}\n${copy.intro}\n\n${preference}`
    };
  }

  function buildUserPreferenceResetMessage() {
    return {
      role: "user",
      name: USER_PREF_NAME,
      content: PROMPTS.userPreferences.cleared
    };
  }

  function isUserPreferenceMessage(message) {
    return Boolean(message && message.role === "user" && message.name === USER_PREF_NAME);
  }

  /* ---------- Persistence ---------- */

  function freshState() {
    return {
      version: 1,
      settings: {
        modelId: "deepseek-flash",
        webSearch: true,
        recentSnippets: true,
        availableModels: FALLBACK_MODEL_IDS.slice(),
        tutorKey: "",
        chatKey: "",
        tutorPrompt: DEFAULT_TUTOR_PROMPT,
        chatPrompt: DEFAULT_CHAT_PROMPT
      },
      userPreferences: DEFAULT_USER_PREFERENCES,
      parentPassword: "",
      promptReportSignature: "",
      conversations: [],
      memories: [],
      activeMode: "tutor",
      activeIds: { tutor: null, chat: null }
    };
  }

  function normalizeAttachment(attachment) {
    if (!attachment || typeof attachment !== "object") return null;
    let kind = attachment.kind;
    if (kind !== "image" && kind !== "file" && kind !== "text") {
      if (attachment.fileId) kind = "file";
      else if (attachment.isImage || attachment.dataUrl) kind = "image";
      else if (attachment.text) kind = "text";
      else return null;
    }
    const result = {
      id: String(attachment.id || uid("att")),
      name: String(attachment.name || "文件"),
      type: String(attachment.type || ""),
      size: Number(attachment.size) || 0,
      kind
    };
    if (kind === "image") {
      if (typeof attachment.dataUrl !== "string" || !attachment.dataUrl) return null;
      result.dataUrl = attachment.dataUrl;
      if (attachment.width) result.width = Number(attachment.width) || 0;
      if (attachment.height) result.height = Number(attachment.height) || 0;
    } else if (kind === "text") {
      result.text = String(attachment.text || "");
    } else {
      result.fileId = String(attachment.fileId || "");
    }
    return result;
  }

  function normalizeMessage(message, mode) {
    if (!message || (message.role !== "user" && message.role !== "assistant")) return null;
    const role = message.role;
    const attachments = role === "user" && Array.isArray(message.attachments)
      ? message.attachments.map(normalizeAttachment).filter(Boolean)
      : [];
    let status = role === "assistant" ? message.status : "done";
    if (!["done", "stopped", "error"].includes(status)) status = status === "streaming" ? "stopped" : "done";
    const rawText = String(message.text || "");
    const assistantPayload = role === "assistant" ? splitAssistantMeta(rawText) : null;
    const result = {
      id: String(message.id || uid("msg")),
      role,
      text: assistantPayload ? assistantPayload.visible : rawText,
      attachments,
      createdAt: Number.isFinite(message.createdAt) ? message.createdAt : Date.now()
    };
    if (role === "assistant") {
      result.reasoning = String(message.reasoning || "");
      result.status = status;
      result.error = String(message.error || "");
      result.truncated = Boolean(message.truncated);
      result.toolEvents = Array.isArray(message.toolEvents) ? message.toolEvents : [];
      result.tutorKind = typeof message.tutorKind === "string" ? message.tutorKind : (mode === "chat" ? "chat" : "hint");
      if (EFFORT_VALUES.includes(message.effort)) result.effort = message.effort;
      if (Array.isArray(message.serverToolCallsRaw) && message.serverToolCallsRaw.length) {
        result.serverToolCallsRaw = message.serverToolCallsRaw;
      }
      if (message.usage && typeof message.usage === "object") result.usage = message.usage;
      const plots = normalizePlotSpecs(Array.isArray(message.plots) ? message.plots : assistantPayload.plots);
      if (status === "done" && plots.length) result.plots = plots;
      if (status === "done") {
        const followups = normalizeAssistantFollowups(message.followups);
        if (followups.length) result.followups = followups;
        const topics = mode === "chat" ? normalizeChatTopics(message.topics) : [];
        if (topics.length) result.topics = topics;
      }
    } else if (typeof message.turnContext === "string" && message.turnContext.trim()) {
      result.turnContext = message.turnContext;
    }
    if (role === "user" && typeof message.userPreferences === "string" && message.userPreferences.trim()) {
      result.userPreferences = normalizeUserPreferences(message.userPreferences);
    }
    return result;
  }

  function normalizeConversation(conversation) {
    if (!conversation || typeof conversation !== "object" || !["tutor", "chat"].includes(conversation.mode)) return null;
    if (!Array.isArray(conversation.messages)) return null;
    const messages = conversation.messages
      .map((message) => normalizeMessage(message, conversation.mode))
      .filter(Boolean);
    const now = Date.now();
    const createdAt = Number.isFinite(conversation.createdAt) ? conversation.createdAt : now;
    const updatedAt = Number.isFinite(conversation.updatedAt) ? conversation.updatedAt : createdAt;
    const effort = EFFORT_VALUES.includes(conversation.effort) ? conversation.effort : defaultEffortForMode(conversation.mode);
    const tutorStyle = conversation.tutorStyle === "answer" ? "answer" : "guide";
    messages.forEach((message) => {
      if (message.role === "assistant" && !message.effort) message.effort = effort;
    });
    let topics = [];
    if (conversation.mode === "chat") {
      for (const message of messages) {
        if (message.role === "assistant" && Array.isArray(message.topics) && message.topics.length) {
          topics = message.topics.slice();
        }
      }
    }
    return {
      id: String(conversation.id || uid("conv")),
      mode: conversation.mode,
      title: String(conversation.title || "新对话"),
      needsTitle: Boolean(conversation.needsTitle),
      archived: conversation.archived === true,
      effort,
      tutorStyle,
      createdAt,
      updatedAt,
      topics,
      messages
    };
  }

  function inferMemoryScope(text) {
    return TUTOR_MEMORY_PATTERN.test(String(text || "")) ? "tutor" : "chat";
  }

  function normalizeMemories(rawMemories) {
    if (!Array.isArray(rawMemories)) return [];
    const list = [];
    for (let index = 0; index < rawMemories.length; index += 1) {
      const item = rawMemories[index];
      const text = typeof item === "string" ? item : (item && typeof item.text === "string" ? item.text : "");
      if (!text.trim()) continue;
      const storedScope = item && (item.scope === "tutor" || item.scope === "chat") ? item.scope : null;
      list.push({
        id: item && typeof item.id === "string" ? item.id : uid("mem"),
        text: text.trim(),
        scope: storedScope || inferMemoryScope(text),
        createdAt: item && Number.isFinite(item.createdAt) ? item.createdAt : Date.now() - index
      });
      if (item && Number.isFinite(item.updatedAt)) list[list.length - 1].updatedAt = item.updatedAt;
    }
    return list;
  }

  function normalizeState(raw) {
    const fresh = freshState();
    if (!raw || typeof raw !== "object") return fresh;

    const rawSettings = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
    const rawModels = Array.isArray(rawSettings.availableModels)
      ? rawSettings.availableModels.filter((id) => Object.prototype.hasOwnProperty.call(MODEL_INFO, id))
      : [];
    const storedTutorPrompt = typeof rawSettings.tutorPrompt === "string" ? rawSettings.tutorPrompt : null;
    const storedChatPrompt = typeof rawSettings.chatPrompt === "string" ? rawSettings.chatPrompt : null;
    const settings = {
      modelId: Object.prototype.hasOwnProperty.call(MODEL_INFO, rawSettings.modelId) ? rawSettings.modelId : "deepseek-flash",
      webSearch: rawSettings.webSearch !== false,
      recentSnippets: rawSettings.recentSnippets !== false,
      availableModels: rawModels.length ? rawModels : FALLBACK_MODEL_IDS.slice(),
      tutorKey: typeof rawSettings.tutorKey === "string" ? rawSettings.tutorKey : "",
      chatKey: typeof rawSettings.chatKey === "string" ? rawSettings.chatKey : "",
      tutorPrompt: storedTutorPrompt === null ? DEFAULT_TUTOR_PROMPT : storedTutorPrompt,
      chatPrompt: storedChatPrompt === null ? DEFAULT_CHAT_PROMPT : storedChatPrompt
    };

    const conversations = Array.isArray(raw.conversations)
      ? raw.conversations.map(normalizeConversation).filter(Boolean)
      : [];
    const activeMode = raw.activeMode === "chat" ? "chat" : "tutor";
    const activeIds = { tutor: null, chat: null };
    for (const mode of ["tutor", "chat"]) {
      const candidates = conversations.filter((conversation) => conversation.mode === mode && !conversation.archived);
      const rawIds = raw.activeIds && typeof raw.activeIds === "object" ? raw.activeIds : {};
      if (Object.prototype.hasOwnProperty.call(rawIds, mode)) {
        const candidate = rawIds[mode];
        activeIds[mode] = candidates.some((conversation) => conversation.id === candidate) ? candidate : null;
      } else {
        candidates.sort((a, b) => b.updatedAt - a.updatedAt);
        activeIds[mode] = candidates[0] ? candidates[0].id : null;
      }
    }

    return {
      version: 1,
      settings,
      userPreferences: typeof raw.userPreferences === "string"
        ? normalizeUserPreferences(raw.userPreferences)
        : DEFAULT_USER_PREFERENCES,
      parentPassword: normalizeParentPassword(raw.parentPassword),
      promptReportSignature: typeof raw.promptReportSignature === "string" ? raw.promptReportSignature : "",
      conversations,
      memories: normalizeMemories(raw.memories),
      activeMode,
      activeIds
    };
  }

  function openDatabase() {
    if (!("indexedDB" in window)) return Promise.resolve(null);
    return new Promise((resolve) => {
      let request;
      try {
        request = window.indexedDB.open("xiwo-tutor", 1);
      } catch (error) {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
  }

  function idbGet(db, key) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("kv", "readonly");
      const request = transaction.objectStore("kv").get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function idbPut(db, key, value) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("kv", "readwrite");
      transaction.objectStore("kv").put(value, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  async function loadSavedState() {
    try {
      dbPromise = await openDatabase();
      if (dbPromise) {
        try {
          const raw = await idbGet(dbPromise, "state");
          if (raw) return typeof raw === "string" ? JSON.parse(raw) : raw;
        } catch (error) {
          // fall through to localStorage
        }
      }
    } catch (error) {
      dbPromise = null;
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function persistNow() {
    const json = JSON.stringify(state);
    saveChain = saveChain.then(async () => {
      if (dbPromise) {
        try {
          await idbPut(dbPromise, "state", json);
          return;
        } catch (error) {
          // fall through to localStorage
        }
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, json);
      } catch (error) {
        if (!saveFailureShown) {
          saveFailureShown = true;
          showToast("本地保存失败，请检查存储空间");
        }
      }
    });
    return saveChain;
  }

  function scheduleSave(immediate) {
    if (immediate) {
      if (saveTimer) {
        window.clearTimeout(saveTimer);
        saveTimer = null;
      }
      void persistNow();
      return;
    }
    if (saveTimer) return;
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      void persistNow();
    }, 500);
  }

  /* ---------- Markdown rendering ---------- */

  function formatInlineMarkdown(text) {
    const codes = [];
    let value = escapeHtml(text).replace(/`([^`\n]+)`/g, (match, code) => {
      codes.push(`<code>${code}</code>`);
      return `\u0000${codes.length - 1}\u0000`;
    });
    value = value.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    value = value.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (match, label, url) => {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    return value.replace(/\u0000(\d+)\u0000/g, (match, index) => codes[Number(index)] || "");
  }

  function renderMarkdown(raw) {
    if (!raw) return "";
    const lines = String(raw).replace(/\r\n?/g, "\n").split("\n");
    const blocks = [];
    let index = 0;

    function isSpecial(line) {
      return /^```/.test(line.trim()) ||
        /^\s*\$\$/.test(line) ||
        /^\s*\\\[/.test(line) ||
        /^#{1,6}\s+/.test(line.trim()) ||
        /^\s*[-*+]\s+/.test(line) ||
        /^\s*\d+[.)]\s+/.test(line) ||
        /^\s*>\s?/.test(line) ||
        /^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line);
    }

    function consumeMathBlock(startIndex, opening, closing) {
      const trimmed = lines[startIndex].trim();
      const afterOpening = trimmed.slice(opening.length);
      const mathLines = [];
      let trailing = "";
      let cursor = startIndex;
      const sameLineClose = afterOpening.indexOf(closing);
      if (sameLineClose !== -1) {
        mathLines.push(afterOpening.slice(0, sameLineClose));
        trailing = afterOpening.slice(sameLineClose + closing.length).trim();
        return { closed: true, mathLines, trailing, nextIndex: cursor + 1 };
      }
      if (afterOpening.trim()) mathLines.push(afterOpening);
      cursor += 1;
      while (cursor < lines.length) {
        const candidate = lines[cursor];
        const closePosition = candidate.indexOf(closing);
        if (closePosition !== -1) {
          const beforeClose = candidate.slice(0, closePosition);
          if (beforeClose.trim()) mathLines.push(beforeClose);
          trailing = candidate.slice(closePosition + closing.length).trim();
          return { closed: true, mathLines, trailing, nextIndex: cursor + 1 };
        }
        mathLines.push(candidate);
        cursor += 1;
      }
      return { closed: false, mathLines, trailing: "", nextIndex: cursor };
    }

    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) {
        index += 1;
        continue;
      }

      if (/^```/.test(line.trim())) {
        index += 1;
        const code = [];
        while (index < lines.length && !/^```/.test(lines[index].trim())) {
          code.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        blocks.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
        continue;
      }

      const displayMathOpening = /^\s*\$\$/.test(line) ? "$$" : (/^\s*\\\[/.test(line) ? "\\[" : "");
      if (displayMathOpening) {
        const displayMathClosing = displayMathOpening === "$$" ? "$$" : "\\]";
        const block = consumeMathBlock(index, displayMathOpening, displayMathClosing);
        index = block.nextIndex;
        if (block.closed) {
          blocks.push(`<div class="math-block">${escapeHtml("$$" + block.mathLines.join("\n") + "$$")}</div>`);
          if (block.trailing) blocks.push(`<p>${formatInlineMarkdown(block.trailing)}</p>`);
        } else {
          blocks.push(`<p>${plainLines(displayMathOpening + "\n" + block.mathLines.join("\n"))}</p>`);
        }
        continue;
      }

      const heading = line.trim().match(/^(#{1,6})\s+(.+)$/);
      if (heading) {
        const level = Math.min(4, heading[1].length);
        blocks.push(`<h${level}>${formatInlineMarkdown(heading[2])}</h${level}>`);
        index += 1;
        continue;
      }

      if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
        blocks.push("<hr>");
        index += 1;
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
          items.push(lines[index].replace(/^\s*[-*+]\s+/, ""));
          index += 1;
        }
        blocks.push(`<ul>${items.map((item) => `<li>${formatInlineMarkdown(item)}</li>`).join("")}</ul>`);
        continue;
      }

      if (/^\s*\d+[.)]\s+/.test(line)) {
        const items = [];
        while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
          items.push(lines[index].replace(/^\s*\d+[.)]\s+/, ""));
          index += 1;
        }
        blocks.push(`<ol>${items.map((item) => `<li>${formatInlineMarkdown(item)}</li>`).join("")}</ol>`);
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        const quote = [];
        while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
          quote.push(lines[index].replace(/^\s*>\s?/, ""));
          index += 1;
        }
        blocks.push(`<blockquote>${quote.map(formatInlineMarkdown).join("<br>")}</blockquote>`);
        continue;
      }

      const paragraph = [];
      while (index < lines.length && lines[index].trim() && !isSpecial(lines[index])) {
        paragraph.push(lines[index]);
        index += 1;
      }
      if (paragraph.length) {
        blocks.push(`<p>${paragraph.map(formatInlineMarkdown).join("<br>")}</p>`);
      }
    }

    return blocks.join("");
  }

  function typesetMath(root) {
    if (!root || typeof window.renderMathInElement !== "function") return;
    try {
      window.renderMathInElement(root, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "\\[", right: "\\]", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false }
        ],
        throwOnError: false,
        strict: false,
        errorColor: "#b45309",
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "option"]
      });
    } catch (error) {
      // Leave the raw text in place if a math expression cannot be rendered.
    }
  }

  const ASSISTANT_META_OPEN = "<xiwo-meta>";
  const ASSISTANT_META_CLOSE = "</xiwo-meta>";
  const ASSISTANT_PLOT_OPEN = "<xiwo-plot>";
  const ASSISTANT_PLOT_CLOSE = "</xiwo-plot>";

  function splitAssistantPlotBlocks(raw) {
    const source = String(raw || "");
    const plots = [];
    let visible = "";
    let cursor = 0;
    while (cursor < source.length) {
      const start = source.indexOf(ASSISTANT_PLOT_OPEN, cursor);
      if (start === -1) {
        visible += source.slice(cursor);
        break;
      }
      visible += source.slice(cursor, start);
      const end = source.indexOf(ASSISTANT_PLOT_CLOSE, start + ASSISTANT_PLOT_OPEN.length);
      if (end === -1) {
        cursor = source.length;
        break;
      }
      let jsonText = source.slice(start + ASSISTANT_PLOT_OPEN.length, end).trim();
      jsonText = jsonText.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
      try {
        const parsed = JSON.parse(jsonText);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) plots.push(parsed);
      } catch (error) {
        // Ignore malformed graph data; the rest of the reply is still usable.
      }
      cursor = end + ASSISTANT_PLOT_CLOSE.length;
    }
    for (let length = Math.min(ASSISTANT_PLOT_OPEN.length - 1, visible.length); length > 0; length -= 1) {
      if (visible.endsWith(ASSISTANT_PLOT_OPEN.slice(0, length))) {
        visible = visible.slice(0, -length);
        break;
      }
    }
    if (source.includes(ASSISTANT_PLOT_OPEN)) visible = visible.replace(/```(?:json)?\s*$/, "");
    return { visible: visible.replace(/\s+$/, ""), plots };
  }

  function visibleAssistantText(raw) {
    return splitAssistantMeta(raw).visible;
  }

  function splitAssistantMeta(raw) {
    const plotSplit = splitAssistantPlotBlocks(raw);
    const source = plotSplit.visible;
    const start = source.indexOf(ASSISTANT_META_OPEN);
    if (start === -1) {
      for (let length = Math.min(ASSISTANT_META_OPEN.length - 1, source.length); length > 0; length -= 1) {
        if (source.endsWith(ASSISTANT_META_OPEN.slice(0, length))) {
          return { visible: source.slice(0, -length).replace(/\s+$/, ""), meta: null, plots: plotSplit.plots };
        }
      }
      return { visible: source, meta: null, plots: plotSplit.plots };
    }
    let visible = source.slice(0, start).replace(/\s+$/, "");
    visible = visible.replace(/```(?:\w+)?\s*$/, "").replace(/\s+$/, "");
    let rest = source.slice(start + ASSISTANT_META_OPEN.length);
    const end = rest.indexOf(ASSISTANT_META_CLOSE);
    let jsonText = (end === -1 ? rest : rest.slice(0, end)).trim();
    jsonText = jsonText.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
    let meta = null;
    try {
      const parsed = JSON.parse(jsonText);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) meta = parsed;
    } catch (error) {
      meta = null;
    }
    return { visible, meta, plots: plotSplit.plots };
  }

  function normalizePlotRange(value) {
    if (!Array.isArray(value) || value.length !== 2) return null;
    const first = Number(value[0]);
    const second = Number(value[1]);
    if (!Number.isFinite(first) || !Number.isFinite(second) || first === second) return null;
    if (Math.abs(first) > 1e9 || Math.abs(second) > 1e9) return null;
    return first < second ? [first, second] : [second, first];
  }

  function normalizePlotSpec(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const type = raw.type === "polar" ? "polar" : raw.type === "cartesian" ? "cartesian" : "";
    if (!type) return null;
    let rawCurves = raw.curves;
    if (typeof rawCurves === "string") rawCurves = [rawCurves];
    if (!Array.isArray(rawCurves)) return null;
    const curves = [];
    for (const item of rawCurves) {
      if (curves.length >= LIMITS.plotCurveMax) break;
      const source = typeof item === "string" ? item : (item && typeof item.expr === "string" ? item.expr : "");
      const expr = String(source || "").trim();
      if (!expr || expr.length > 240) continue;
      const label = item && typeof item.label === "string" ? item.label.trim().slice(0, 80) : "";
      const curve = { expr };
      if (label) curve.label = label;
      curves.push(curve);
    }
    if (!curves.length) return null;
    const plot = { type, curves };
    const xRange = normalizePlotRange(raw.xRange);
    const yRange = normalizePlotRange(raw.yRange);
    const thetaRange = normalizePlotRange(raw.thetaRange);
    if (xRange) plot.xRange = xRange;
    if (yRange) plot.yRange = yRange;
    if (thetaRange) plot.thetaRange = thetaRange;
    if (typeof raw.caption === "string" && raw.caption.trim()) plot.caption = raw.caption.trim().slice(0, LIMITS.captionTextMax);
    return plot;
  }

  function normalizePlotSpecs(raw) {
    if (!Array.isArray(raw)) return [];
    const list = [];
    for (const item of raw) {
      const plot = normalizePlotSpec(item);
      if (plot) list.push(plot);
      if (list.length >= LIMITS.plotCountMax) break;
    }
    return list;
  }

  function stripMarkdown(value) {
    return String(value || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[*`#>_~]/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
  }

  function plainLines(value) {
    return escapeHtml(value || "").replace(/\n/g, "<br>");
  }

  /* ---------- Conversation basics ---------- */

  function sortedConversations(mode) {
    return state.conversations
      .filter((conversation) => conversation.mode === mode && !conversation.archived)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function archivedConversations(mode) {
    return state.conversations
      .filter((conversation) => conversation.mode === mode && conversation.archived)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function conversationById(id) {
    return state.conversations.find((conversation) => conversation.id === id) || null;
  }

  function activeConversation() {
    const id = state.activeIds[state.activeMode];
    if (!id) return null;
    const conversation = conversationById(id);
    return conversation && conversation.mode === state.activeMode ? conversation : null;
  }

  function modeKey(mode) {
    return state.settings[mode === "tutor" ? "tutorKey" : "chatKey"].trim();
  }

  function formatTime(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = Date.now() - timestamp;
    if (diff >= 0 && diff < 60000) return "刚刚";
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const days = Math.round((startToday - startDate) / 86400000);
    if (days === 0) return diff < 3600000 ? `${Math.max(1, Math.floor(diff / 60000))}分钟前` : `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    if (days === 1) return "昨天";
    if (days > 1 && days < 7) return "周" + "日一二三四五六"[date.getDay()];
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function detectQuickIntent(text) {
    if (!text) return null;
    const clean = String(text).replace(/[\s，。,.!！?？、]/g, "");
    if (clean === "再提示一下" || clean === "再提示" || clean === "继续提示" || clean === "提示一下") return "hint";
    if (clean === "给我参考答案" || clean === "参考答案" || clean === "直接告诉答案" || clean === "直接给答案" || clean === "告诉我答案") return "reference";
    return null;
  }

  /* ---------- Sidebar ---------- */

  function renderSidebar(animateList) {
    const isChat = state.activeMode === "chat";
    ui.modeSwitch.dataset.mode = state.activeMode;
    ui.tabChat.setAttribute("aria-selected", String(isChat));
    ui.tabTutor.setAttribute("aria-selected", String(!isChat));
    ui.tabChat.tabIndex = isChat ? 0 : -1;
    ui.tabTutor.tabIndex = isChat ? -1 : 0;

    const list = sortedConversations(state.activeMode);
    const activeId = state.activeIds[state.activeMode];
    if (!list.length) {
      ui.conversationList.innerHTML = '<div class="sidebar-empty">暂无对话</div>';
    } else {
      ui.conversationList.innerHTML = list.map((conversation) => {
        const isActive = conversation.id === activeId;
        const title = conversation.title || "新对话";
        return (
          `<div class="convo-row${isActive ? " is-active" : ""}" role="presentation">` +
          `<button type="button" class="convo${isActive ? " is-active" : ""}" data-conversation-id="${escapeHtml(conversation.id)}" role="tab" aria-selected="${isActive}" tabindex="${isActive ? 0 : -1}">` +
          `<span class="convo__title">${escapeHtml(title)}</span>` +
          `<span class="convo__time">${escapeHtml(formatTime(conversation.updatedAt))}</span>` +
          `</button>` +
          `<button type="button" class="convo-more" data-conversation-menu="${escapeHtml(conversation.id)}" aria-label="管理对话：${escapeHtml(shorten(title, 24))}" aria-haspopup="dialog" title="更多操作">` +
          `<svg class="icon" aria-hidden="true"><use href="#i-more"></use></svg>` +
          `</button>` +
          `</div>`
        );
      }).join("");
    }

    const archivedCount = archivedConversations(state.activeMode).length;
    ui.openArchive.hidden = archivedCount === 0;
    ui.archiveCount.textContent = String(archivedCount);

    if (animateList && typeof ui.conversationList.animate === "function") {
      ui.conversationList.animate(
        [
          { opacity: 0, transform: "translateY(5px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: 200, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" }
      );
    }
  }

  /* ---------- Conversation management ---------- */

  function openModalDialog(dialog) {
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  function closeModalDialog(dialog) {
    if (typeof dialog.close === "function") {
      if (dialog.open) dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  }

  function openConversationActions(id) {
    const conversation = conversationById(id);
    if (!conversation) return;
    conversationActionId = id;
    ui.conversationActionsName.textContent = conversation.title || "新对话";
    openModalDialog(ui.conversationActionsDialog);
  }

  function closeConversationActions() {
    closeModalDialog(ui.conversationActionsDialog);
  }

  function archiveConversation(id) {
    const conversation = conversationById(id);
    if (!conversation || conversation.archived) return;
    const mode = conversation.mode;
    const wasActive = state.activeIds[mode] === id;
    if (activeGen && activeGen.conversationId === id) interruptActiveGeneration();
    conversation.archived = true;
    if (wasActive) {
      const remaining = sortedConversations(mode);
      state.activeIds[mode] = remaining.length ? remaining[0].id : null;
      if (!remaining.length) draftControls = { effort: defaultEffortForMode(mode), tutorStyle: "guide" };
      clearPendingAttachments();
      resetComposerInput();
    }
    renderSidebar(false);
    if (wasActive && state.activeMode === mode && currentView === "conversation") {
      renderConversation({ forceScroll: true });
      updateSendButton();
    }
    scheduleSave(true);
    showToast("已归档，可在“已归档”中查看");
    announce("对话已归档");
  }

  function restoreConversation(id) {
    const conversation = conversationById(id);
    if (!conversation || !conversation.archived) return;
    conversation.archived = false;
    renderSidebar(false);
    if (ui.archiveDialog.open) {
      if (archivedConversations(state.activeMode).length) renderArchiveDialog();
      else closeArchiveDialog();
    }
    scheduleSave(true);
    showToast("已恢复到对话列表");
    announce("对话已恢复");
  }

  function deleteConversation(id) {
    const conversation = conversationById(id);
    if (!conversation) return;
    const mode = conversation.mode;
    const wasActive = state.activeIds[mode] === id;
    if (activeGen && activeGen.conversationId === id) interruptActiveGeneration();
    state.conversations = state.conversations.filter((item) => item.id !== id);
    if (wasActive) {
      const remaining = sortedConversations(mode);
      state.activeIds[mode] = remaining.length ? remaining[0].id : null;
      if (!remaining.length) draftControls = { effort: defaultEffortForMode(mode), tutorStyle: "guide" };
      clearPendingAttachments();
      resetComposerInput();
    }
    renderSidebar(false);
    if (ui.archiveDialog.open) {
      if (archivedConversations(state.activeMode).length) renderArchiveDialog();
      else closeArchiveDialog();
    }
    if (wasActive && state.activeMode === mode && currentView === "conversation") {
      renderConversation({ forceScroll: true });
      updateSendButton();
    }
    scheduleSave(true);
    showToast("已删除对话");
    announce("对话已删除");
  }

  function renderArchiveDialog() {
    const archived = archivedConversations(state.activeMode);
    ui.archiveDialogTitle.textContent = state.activeMode === "chat" ? "已归档 · 聊天" : "已归档 · 辅导";
    ui.archiveList.innerHTML = archived.map((conversation) => (
      `<div class="archive-row" data-archive-id="${escapeHtml(conversation.id)}">` +
      `<div class="archive-row__copy">` +
      `<span class="archive-row__title">${escapeHtml(conversation.title || "新对话")}</span>` +
      `<span class="archive-row__meta">${escapeHtml(formatTime(conversation.updatedAt))}</span>` +
      `</div>` +
      `<button type="button" class="text-button archive-restore" data-archive-action="restore">恢复</button>` +
      `<button type="button" class="text-button archive-delete" data-archive-action="delete">删除</button>` +
      `</div>`
    )).join("");
    ui.archiveList.hidden = archived.length === 0;
    ui.emptyArchive.hidden = archived.length > 0;
  }

  function openArchiveDialog() {
    if (!archivedConversations(state.activeMode).length) return;
    renderArchiveDialog();
    openModalDialog(ui.archiveDialog);
  }

  function closeArchiveDialog() {
    closeModalDialog(ui.archiveDialog);
  }

  function updateRenameCount() {
    ui.conversationRenameCount.textContent = `${ui.conversationRenameInput.value.length}/${LIMITS.titleTextMax}`;
  }

  function openRenameDialog(id) {
    const conversation = conversationById(id);
    if (!conversation) return;
    conversationRenameId = id;
    ui.conversationRenameInput.value = conversation.title || "";
    ui.conversationRenameError.hidden = true;
    updateRenameCount();
    openModalDialog(ui.conversationRenameDialog);
    ui.conversationRenameInput.focus();
    ui.conversationRenameInput.select();
  }

  function closeRenameDialog() {
    closeModalDialog(ui.conversationRenameDialog);
  }

  function submitRenameDialog() {
    const conversation = conversationById(conversationRenameId);
    if (!conversation) {
      closeRenameDialog();
      return;
    }
    const value = ui.conversationRenameInput.value.replace(/\s+/g, " ").trim().slice(0, LIMITS.titleTextMax);
    if (!value) {
      ui.conversationRenameError.textContent = "请输入对话名称。";
      ui.conversationRenameError.hidden = false;
      ui.conversationRenameInput.focus();
      return;
    }
    if (value === conversation.title) {
      closeRenameDialog();
      return;
    }
    conversation.title = value;
    conversation.needsTitle = false;
    closeRenameDialog();
    renderSidebar(false);
    if (state.activeMode === conversation.mode && state.activeIds[conversation.mode] === conversation.id && currentView === "conversation") {
      ui.conversationTitle.textContent = value;
    }
    scheduleSave(true);
    showToast("已重命名");
    announce("对话已重命名");
  }

  function openDeleteDialog(id) {
    const conversation = conversationById(id);
    if (!conversation) return;
    conversationDeleteId = id;
    ui.conversationDeleteText.textContent = `删除“${conversation.title || "新对话"}”后将无法恢复，对话内容也会从本机移除。`;
    openModalDialog(ui.conversationDeleteDialog);
  }

  function closeDeleteDialog() {
    closeModalDialog(ui.conversationDeleteDialog);
  }

  function confirmDeleteConversation() {
    const id = conversationDeleteId;
    closeDeleteDialog();
    deleteConversation(id);
  }

  /* ---------- Message rendering ---------- */

  function renderUserAttachments(attachments, ownerName) {
    if (!attachments || !attachments.length) return "";
    const images = attachments.filter((attachment) => attachment.kind === "image" && attachment.dataUrl);
    const files = attachments.filter((attachment) => attachment.kind !== "image");
    let html = "";
    if (images.length) {
      html += '<div class="user-attachments">' + images.map((attachment) => {
        return `<img class="user-image" src="${escapeHtml(attachment.dataUrl)}" alt="${escapeHtml(attachment.name || "图片附件")}" loading="lazy">`;
      }).join("") + "</div>";
    }
    if (files.length) {
      html += '<div class="user-attachments">' + files.map((attachment) => {
        return (
          `<div class="user-file">` +
          `<svg class="icon" aria-hidden="true"><use href="#i-file"></use></svg>` +
          `<div class="user-file__copy">` +
          `<span class="user-file__name">${escapeHtml(attachment.name || "文件")}</span>` +
          `<span class="user-file__meta">${escapeHtml(fileMeta(attachment) || "文件")}</span>` +
          `</div></div>`
        );
      }).join("") + "</div>";
    }
    return html;
  }

  function renderUserMessage(message) {
    const hasText = Boolean(message.text && message.text.trim());
    const hasAttachments = Boolean(message.attachments && message.attachments.length);
    if (!hasText && !hasAttachments) return "";
    return (
      `<div class="turn-user"><div class="user-stack">` +
      renderUserAttachments(message.attachments) +
      (hasText ? `<div class="user-bubble">${renderMarkdown(message.text)}</div>` : "") +
      `</div></div>`
    );
  }

  function normalizeServerToolCall(call, fallbackId, status) {
    const action = call && call.action && typeof call.action === "object" ? call.action : {};
    return {
      id: String((call && call.id) || fallbackId),
      type: String((call && call.type) || (call && call.kind) || ""),
      kind: String((call && call.kind) || action.type || "search"),
      action,
      status: status || (call && call.status) || "running",
      sources: Array.isArray(call && call.sources) ? call.sources : [],
      page: call && call.page && typeof call.page === "object" ? call.page : null,
      error: call && call.error && typeof call.error === "object" ? call.error : null
    };
  }

  function deriveToolEvents(serverToolCalls) {
    const events = [];
    if (!Array.isArray(serverToolCalls)) return events;
    serverToolCalls.forEach((step, stepIndex) => {
      const calls = step && Array.isArray(step.calls) ? step.calls : [];
      calls.forEach((call, callIndex) => {
        const event = normalizeServerToolCall(call, `call-${stepIndex}-${callIndex}`, call && call.status);
        events.push(event);
      });
    });
    return events;
  }

  function applyServerToolEvent(message, event) {
    if (!event || !event.call) return;
    const call = event.call;
    const id = String(call.id || `${event.step || 0}-${call.index || 0}`);
    if (!Array.isArray(message.toolEvents)) message.toolEvents = [];
    let existing = message.toolEvents.find((item) => item.id === id);
    if (!existing) {
      existing = normalizeServerToolCall(call, id, "running");
      message.toolEvents.push(existing);
    }
    const next = normalizeServerToolCall(call, id, event.type === "call_completed" ? (call.status || "completed") : "running");
    Object.assign(existing, next, { id });
  }

  function toolEventLabel(event) {
    const kind = String(event.kind || "");
    const actionType = String((event.action && event.action.type) || "");
    const running = event.status === "running";
    const failed = event.status === "failed" || Boolean(event.error);
    if (failed) return "联网操作失败";
    if (kind === "read_link") return running ? "正在读取链接" : "已读取链接";
    if (kind.indexOf("image") !== -1 || actionType.indexOf("image") !== -1) return running ? "正在搜索图片" : "已搜索图片";
    if (actionType === "open_page") return running ? "正在打开网页" : "已打开网页";
    if (actionType === "find_in_page") return running ? "正在网页中查找" : "已查找网页";
    if (actionType === "search") return running ? "正在联网搜索" : "已联网搜索";
    if (kind === "deep_search") return running ? "正在深度搜索" : "已完成搜索";
    return running ? "正在联网搜索" : "已联网搜索";
  }

  function toolEventPreview(event) {
    const action = event.action || {};
    if (Array.isArray(action.queries) && action.queries.length) return action.queries.join("、");
    if (action.url) return action.url;
    if (event.page && event.page.url) return event.page.url;
    if (event.sources && event.sources.length) return `${event.sources.length} 个来源`;
    return "";
  }

  function toolEventBody(event) {
    const lines = [];
    const action = event.action || {};
    if (Array.isArray(action.queries) && action.queries.length) {
      lines.push(`搜索词：${action.queries.join("；")}`);
    }
    if (action.pattern && action.url) lines.push(`在页面中查找：${action.pattern}\n${action.url}`);
    if (event.page) {
      lines.push(`${event.page.title || "网页"}\n${event.page.url || ""}`);
    }
    if (Array.isArray(event.sources)) {
      event.sources.slice(0, 8).forEach((source) => {
        const title = source && source.title ? source.title : "来源";
        const url = source && source.url ? source.url : "";
        const snippet = source && source.snippet ? source.snippet : "";
        lines.push(`${title}\n${url}${snippet ? "\n" + shorten(snippet, 180) : ""}`);
      });
    }
    if (event.error) {
      lines.push(`失败：${event.error.code || "unknown"}`);
    }
    if (!lines.length) lines.push("暂无更多信息");
    return lines.join("\n\n");
  }

  function renderProcessRow(messageId, key, title, preview, body, iconId, extraClass, running) {
    const keyAttribute = ` data-detail-key="${escapeHtml(messageId)}-${escapeHtml(key)}"`;
    if (running) {
      return (
        `<div class="process process--running" role="status">` +
        `<span class="process__icon" aria-hidden="true"><svg class="icon"><use href="#${iconId || "i-spark"}"></use></svg></span>` +
        `<span class="process__shimmer">${escapeHtml(title)}</span>` +
        `</div>`
      );
    }
    return (
      `<details class="process${extraClass ? " " + extraClass : ""}"${keyAttribute}>` +
      `<summary>` +
      `<span class="process__icon" aria-hidden="true"><svg class="icon"><use href="#${iconId || "i-spark"}"></use></svg></span>` +
      `<span class="process__title">${escapeHtml(title)}</span>` +
      (preview ? `<span class="process__sep" aria-hidden="true"></span><span class="process__preview">${escapeHtml(preview)}</span>` : "") +
      `<svg class="icon process__chevron" aria-hidden="true"><use href="#i-chevron-right"></use></svg>` +
      `</summary>` +
      `<div class="process__body">${plainLines(body || "")}</div>` +
      `</details>`
    );
  }

  function renderToolEvents(message) {
    if (!Array.isArray(message.toolEvents) || !message.toolEvents.length) return "";
    return message.toolEvents.map((event, index) => {
      const label = toolEventLabel(event);
      const preview = toolEventPreview(event);
      return renderProcessRow(
        message.id,
        `tool-${event.id || index}`,
        label,
        preview,
        toolEventBody(event),
        "i-shield",
        "process--tool",
        event.status === "running"
      );
    }).join("");
  }

  /* ---------- Function plots ---------- */

  const PLOT_FUNCTIONS = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    arcsin: Math.asin,
    arccos: Math.acos,
    arctan: Math.atan,
    sqrt: Math.sqrt,
    abs: Math.abs,
    exp: Math.exp,
    ln: Math.log,
    log10: Math.log10,
    log2: Math.log2,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    cbrt: Math.cbrt ? Math.cbrt : (value) => (value < 0 ? -Math.pow(-value, 1 / 3) : Math.pow(value, 1 / 3)),
    pow: Math.pow,
    min: Math.min,
    max: Math.max
  };

  function compilePlotExpression(sourceText, variableName) {
    if (typeof sourceText !== "string" || typeof variableName !== "string") return null;
    const source = sourceText
      .replace(/π/g, " pi ")
      .replace(/θ/g, " theta ")
      .replace(/−/g, "-")
      .replace(/[×·]/g, "*")
      .replace(/÷/g, "/")
      .replace(/\*\*/g, "^")
      .trim();
    if (!source || source.length > 240) return null;

    const tokens = [];
    let index = 0;
    while (index < source.length) {
      const ch = source[index];
      if (/\s/.test(ch)) {
        index += 1;
        continue;
      }
      if (/[0-9.]/.test(ch)) {
        const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(index));
        if (!match) return null;
        const numeric = Number(match[0]);
        if (!Number.isFinite(numeric)) return null;
        tokens.push({ t: "num", v: numeric });
        index += match[0].length;
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(index));
        if (!match) return null;
        tokens.push({ t: "name", v: match[0].toLowerCase() });
        index += match[0].length;
        continue;
      }
      if ("+-*/^(),".indexOf(ch) !== -1) {
        tokens.push({ t: ch });
        index += 1;
        continue;
      }
      return null;
    }
    if (!tokens.length || tokens.length > 160) return null;

    let position = 0;
    const peek = () => tokens[position] || null;
    const isPrimaryStart = (token) => Boolean(token) && (token.t === "num" || token.t === "name" || token.t === "(");
    const invalid = () => { throw new Error("invalid plot expression"); };

    function parsePrimary() {
      const token = peek();
      if (!token) invalid();
      if (token.t === "num") {
        position += 1;
        const numeric = token.v;
        return () => numeric;
      }
      if (token.t === "(") {
        position += 1;
        const value = parseAddSub();
        if (!peek() || peek().t !== ")") invalid();
        position += 1;
        return value;
      }
      if (token.t === "name") {
        const name = token.v;
        position += 1;
        if (name === variableName) return (env) => env[variableName];
        if (name === "pi") return () => Math.PI;
        if (name === "e") return () => Math.E;
        if (name === "log" || Object.prototype.hasOwnProperty.call(PLOT_FUNCTIONS, name)) {
          if (!peek() || peek().t !== "(") invalid();
          position += 1;
          const args = [];
          while (true) {
            args.push(parseAddSub());
            if (peek() && peek().t === ",") {
              position += 1;
              continue;
            }
            break;
          }
          if (!peek() || peek().t !== ")") invalid();
          position += 1;
          if (name === "log") {
            if (args.length < 1 || args.length > 2) invalid();
            return (env) => {
              const values = args.map((arg) => arg(env));
              return values.length === 2 ? Math.log(values[0]) / Math.log(values[1]) : Math.log10(values[0]);
            };
          }
          if (name === "min" || name === "max") {
            if (!args.length) invalid();
            return (env) => {
              const values = args.map((arg) => arg(env));
              return (name === "min" ? Math.min : Math.max).apply(null, values);
            };
          }
          if (args.length !== (name === "pow" ? 2 : 1)) invalid();
          const target = PLOT_FUNCTIONS[name];
          return (env) => target.apply(null, args.map((arg) => arg(env)));
        }
        invalid();
      }
      invalid();
    }

    function parsePower() {
      const base = parsePrimary();
      if (peek() && peek().t === "^") {
        position += 1;
        const exponent = parseUnary();
        return (env) => Math.pow(base(env), exponent(env));
      }
      return base;
    }

    function parseUnary() {
      const token = peek();
      if (token && token.t === "+") {
        position += 1;
        return parseUnary();
      }
      if (token && token.t === "-") {
        position += 1;
        const value = parseUnary();
        return (env) => -value(env);
      }
      return parsePower();
    }

    function parseMulDiv() {
      let value = parseUnary();
      while (true) {
        const token = peek();
        if (!token) break;
        if (token.t === "*" || token.t === "/") {
          position += 1;
          const right = parseUnary();
          const divide = token.t === "/";
          const leftValue = value;
          value = (env) => (divide ? leftValue(env) / right(env) : leftValue(env) * right(env));
        } else if (isPrimaryStart(token)) {
          const right = parseUnary();
          const leftValue = value;
          value = (env) => leftValue(env) * right(env);
        } else {
          break;
        }
      }
      return value;
    }

    function parseAddSub() {
      let value = parseMulDiv();
      while (peek() && (peek().t === "+" || peek().t === "-")) {
        const subtract = peek().t === "-";
        position += 1;
        const right = parseMulDiv();
        const leftValue = value;
        value = (env) => (subtract ? leftValue(env) - right(env) : leftValue(env) + right(env));
      }
      return value;
    }

    try {
      const evaluate = parseAddSub();
      if (position !== tokens.length) return null;
      return evaluate;
    } catch (error) {
      return null;
    }
  }

  const PLOT_COLORS = ["#2563eb", "#dc2626", "#059669"];
  const plotFigureCache = new Map();

  function plotTextHash(text) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function plotCoordinate(value) {
    return String(Math.round(value * 100) / 100);
  }

  function nicePlotStep(span, targetCount) {
    if (!Number.isFinite(span) || span <= 0) return 1;
    const rough = span / Math.max(1, targetCount);
    const power = Math.pow(10, Math.floor(Math.log10(rough)));
    const fraction = rough / power;
    const nice = fraction > 5 ? 10 : fraction > 2 ? 5 : fraction > 1 ? 2 : 1;
    return nice * power;
  }

  function plotTickValues(min, max, step) {
    const values = [];
    const start = Math.ceil((min - step * 1e-9) / step) * step;
    for (let index = 0; index < 40; index += 1) {
      const value = start + index * step;
      if (value > max + step * 1e-6) break;
      values.push(Math.abs(value) < step * 1e-9 ? 0 : value);
    }
    return values;
  }

  function formatPlotTick(value) {
    if (Math.abs(value) < 1e-9) return "0";
    if (Math.abs(value) >= 100000 || Math.abs(value) < 0.001) {
      return value.toExponential(1).replace("e+", "e");
    }
    return String(Number(value.toFixed(3)));
  }

  function autoPlotRange(values) {
    const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
    if (!sorted.length) return null;
    let low = sorted[Math.floor(sorted.length * 0.03)];
    let high = sorted[Math.floor(sorted.length * 0.97)];
    if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
    if (low === high) {
      const pad = Math.max(1, Math.abs(low) * 0.2);
      low -= pad;
      high += pad;
    }
    const span = high - low;
    if (low > 0 && low < span * 1.2) low = 0;
    if (high < 0 && -high < span * 1.2) high = 0;
    const pad = (high - low) * 0.08;
    return [low - pad, high + pad];
  }

  function fitPlotAspect(xRange, yRange, width, height) {
    const xCenter = (xRange[0] + xRange[1]) / 2;
    const yCenter = (yRange[0] + yRange[1]) / 2;
    let xSpan = xRange[1] - xRange[0];
    let ySpan = yRange[1] - yRange[0];
    if (xSpan / ySpan < width / height) xSpan = ySpan * (width / height);
    else ySpan = xSpan / (width / height);
    return {
      xRange: [xCenter - xSpan / 2, xCenter + xSpan / 2],
      yRange: [yCenter - ySpan / 2, yCenter + ySpan / 2]
    };
  }

  function buildPlotFigureHTML(plot) {
    const variableName = plot.type === "polar" ? "theta" : "x";
    const curves = [];
    for (const rawCurve of plot.curves) {
      const compiled = compilePlotExpression(rawCurve.expr, variableName);
      if (compiled) curves.push({ expr: rawCurve.expr, label: rawCurve.label || "", compiled });
    }
    if (!curves.length) return "";

    const svgWidth = 640;
    const svgHeight = 460;
    const left = 54;
    const top = 16;
    const right = 18;
    const bottom = 36;
    const plotWidth = svgWidth - left - right;
    const plotHeight = svgHeight - top - bottom;
    let xRange = plot.xRange ? plot.xRange.slice() : null;
    let yRange = plot.yRange ? plot.yRange.slice() : null;
    let thetaRange = plot.thetaRange ? plot.thetaRange.slice() : [0, Math.PI * 2];

    if (plot.type === "cartesian") {
      if (!xRange) xRange = [-8, 8];
      if (!yRange) {
        const values = [];
        for (const curve of curves) {
          for (let index = 0; index <= 480; index += 1) {
            const x = xRange[0] + ((xRange[1] - xRange[0]) * index) / 480;
            const y = curve.compiled({ x });
            if (Number.isFinite(y)) values.push(y);
          }
        }
        yRange = autoPlotRange(values) || [-10, 10];
      }
    } else {
      if (!thetaRange) thetaRange = [0, Math.PI * 2];
      if (!xRange || !yRange) {
        const distances = [];
        for (const curve of curves) {
          for (let index = 0; index <= 720; index += 1) {
            const theta = thetaRange[0] + ((thetaRange[1] - thetaRange[0]) * index) / 720;
            const radius = curve.compiled({ theta });
            if (!Number.isFinite(radius)) continue;
            distances.push(Math.abs(radius));
          }
        }
        distances.sort((a, b) => a - b);
        const fittedRadius = distances.length ? distances[Math.floor(distances.length * 0.95)] : 1;
        const radius = Math.max(0.1, (Number.isFinite(fittedRadius) ? fittedRadius : 1) * 1.08);
        if (!xRange) xRange = [-radius, radius];
        if (!yRange) yRange = [-radius, radius];
      }
      const polarRadius = Math.max(
        0.1,
        Math.abs(xRange[0]),
        Math.abs(xRange[1]),
        Math.abs(yRange[0]),
        Math.abs(yRange[1])
      );
      xRange = [-polarRadius, polarRadius];
      yRange = [-polarRadius, polarRadius];
      thetaRange = thetaRange || [0, Math.PI * 2];
    }

    const fitted = fitPlotAspect(xRange, yRange, plotWidth, plotHeight);
    xRange = fitted.xRange;
    yRange = fitted.yRange;
    const xSpan = xRange[1] - xRange[0];
    const ySpan = yRange[1] - yRange[0];
    const xMap = (value) => left + ((value - xRange[0]) / xSpan) * plotWidth;
    const yMap = (value) => top + ((yRange[1] - value) / ySpan) * plotHeight;
    const graphKey = JSON.stringify(plot);
    const serial = plotTextHash(graphKey);
    const clipId = `plotclip-${serial}`;

    const gridParts = [];
    const axisParts = [];
    const labelParts = [];
    let polar = plot.type === "polar";
    if (!polar) {
      const xStep = nicePlotStep(xSpan, 8);
      const yStep = nicePlotStep(ySpan, 6);
      const xTicks = plotTickValues(xRange[0], xRange[1], xStep);
      const yTicks = plotTickValues(yRange[0], yRange[1], yStep);
      for (const value of xTicks) {
        const px = xMap(value);
        gridParts.push(`M${plotCoordinate(px)} ${top}V${top + plotHeight}`);
        labelParts.push(`<text x="${plotCoordinate(px)}" y="${top + plotHeight + 18}" text-anchor="middle">${escapeHtml(formatPlotTick(value))}</text>`);
      }
      for (const value of yTicks) {
        const py = yMap(value);
        gridParts.push(`M${left} ${plotCoordinate(py)}H${left + plotWidth}`);
        labelParts.push(`<text x="${left - 8}" y="${plotCoordinate(py + 4)}" text-anchor="end">${escapeHtml(formatPlotTick(value))}</text>`);
      }
      if (yRange[0] <= 0 && yRange[1] >= 0) axisParts.push(`M${left} ${plotCoordinate(yMap(0))}H${left + plotWidth}`);
      if (xRange[0] <= 0 && xRange[1] >= 0) axisParts.push(`M${plotCoordinate(xMap(0))} ${top}V${top + plotHeight}`);
    } else {
      const centerX = xMap(0);
      const centerY = yMap(0);
      const visibleRadius = Math.min(-xRange[0], xRange[1], -yRange[0], yRange[1]);
      const radiusScale = plotWidth / xSpan;
      const radialStep = nicePlotStep(visibleRadius, 4);
      for (let radius = radialStep; radius <= visibleRadius + radialStep * 1e-6; radius += radialStep) {
        const pixels = radius * radiusScale;
        gridParts.push(`M${plotCoordinate(centerX + pixels)} ${plotCoordinate(centerY)}A${plotCoordinate(pixels)} ${plotCoordinate(pixels)} 0 1 0 ${plotCoordinate(centerX - pixels)} ${plotCoordinate(centerY)}A${plotCoordinate(pixels)} ${plotCoordinate(pixels)} 0 1 0 ${plotCoordinate(centerX + pixels)} ${plotCoordinate(centerY)}`);
        labelParts.push(`<text x="${plotCoordinate(centerX + pixels)}" y="${plotCoordinate(centerY + 16)}" text-anchor="middle">${escapeHtml(formatPlotTick(radius))}</text>`);
      }
      for (let index = 0; index < 8; index += 1) {
        const angle = (Math.PI * index) / 4;
        gridParts.push(`M${plotCoordinate(centerX)} ${plotCoordinate(centerY)}L${plotCoordinate(centerX + Math.cos(angle) * visibleRadius * radiusScale)} ${plotCoordinate(centerY - Math.sin(angle) * visibleRadius * radiusScale)}`);
      }
      const angleLabels = [[0, "0"], [Math.PI / 2, "π/2"], [Math.PI, "π"], [(3 * Math.PI) / 2, "3π/2"]];
      for (const [angle, text] of angleLabels) {
        const px = centerX + Math.cos(angle) * visibleRadius * radiusScale;
        const py = centerY - Math.sin(angle) * visibleRadius * radiusScale;
        labelParts.push(`<text x="${plotCoordinate(px)}" y="${plotCoordinate(py + (Math.sin(angle) >= 0 ? -7 : 17))}" text-anchor="middle">${text}</text>`);
      }
      axisParts.push(`M${left} ${plotCoordinate(centerY)}H${left + plotWidth}M${plotCoordinate(centerX)} ${top}V${top + plotHeight}`);
    }

    const curvePaths = [];
    if (!polar) {
      const sampleCount = 600;
      for (const curve of curves) {
        const commands = [];
        let drawing = false;
        let previousY = null;
        for (let index = 0; index <= sampleCount; index += 1) {
          const x = xRange[0] + (xSpan * index) / sampleCount;
          let y;
          try {
            y = curve.compiled({ x });
          } catch (error) {
            y = NaN;
          }
          if (!Number.isFinite(y)) {
            drawing = false;
            previousY = null;
            continue;
          }
          if (previousY !== null && Math.abs(y - previousY) > ySpan * 1.8) drawing = false;
          const pad = ySpan * 2;
          const clampedY = Math.max(yRange[0] - pad, Math.min(yRange[1] + pad, y));
          const px = xMap(x);
          const py = yMap(clampedY);
          commands.push(`${drawing ? "L" : "M"}${plotCoordinate(px)} ${plotCoordinate(py)}`);
          drawing = true;
          previousY = y;
        }
        if (commands.length > 1) curvePaths.push(commands.join(" "));
      }
    } else {
      const thetaSpan = thetaRange[1] - thetaRange[0];
      const sampleCount = Math.min(1600, Math.max(300, Math.ceil((thetaSpan / (Math.PI * 2)) * 720)));
      for (const curve of curves) {
        const commands = [];
        let drawing = false;
        let previousX = null;
        let previousY = null;
        for (let index = 0; index <= sampleCount; index += 1) {
          const theta = thetaRange[0] + (thetaSpan * index) / sampleCount;
          const radius = curve.compiled({ theta });
          if (!Number.isFinite(radius)) {
            drawing = false;
            previousX = null;
            previousY = null;
            continue;
          }
          const px = radius * Math.cos(theta);
          const py = radius * Math.sin(theta);
          if (previousX !== null) {
            const distance = Math.hypot(px - previousX, py - previousY);
            if (distance > Math.max(xSpan, ySpan) * 1.6) drawing = false;
          }
          const padX = xSpan * 2;
          const padY = ySpan * 2;
          const screenX = xMap(Math.max(xRange[0] - padX, Math.min(xRange[1] + padX, px)));
          const screenY = yMap(Math.max(yRange[0] - padY, Math.min(yRange[1] + padY, py)));
          commands.push(`${drawing ? "L" : "M"}${plotCoordinate(screenX)} ${plotCoordinate(screenY)}`);
          drawing = true;
          previousX = px;
          previousY = py;
        }
        if (commands.length > 1) curvePaths.push(commands.join(" "));
      }
    }

    const pathElements = curvePaths.map((commands, index) => (
      `<path class="plot-curve" d="${commands}" fill="none" stroke="${PLOT_COLORS[index % PLOT_COLORS.length]}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"></path>`
    )).join("");
    const labels = curves.map((curve, index) => {
      const text = curve.label || (plot.type === "polar" ? `r = ${curve.expr}` : `y = ${curve.expr}`);
      return `<span class="plot-legend__item"><span class="plot-legend__dot" style="background:${PLOT_COLORS[index % PLOT_COLORS.length]}"></span><span>${escapeHtml(text)}</span></span>`;
    }).join("");
    const ariaLabel = plot.caption || curves.map((curve) => curve.label || curve.expr).join("；");
    const caption = plot.caption ? `<figcaption class="plot-caption">${escapeHtml(plot.caption)}</figcaption>` : "";
    return (
      `<figure class="plot-card">` +
      `<div class="plot-legend">${labels}</div>` +
      `<svg class="plot-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgWidth} ${svgHeight}" role="img" aria-label="${escapeHtml(ariaLabel)}">` +
      `<title>${escapeHtml(ariaLabel)}</title>` +
      `<defs><clipPath id="${clipId}"><rect x="${left}" y="${top}" width="${plotWidth}" height="${plotHeight}"></rect></clipPath></defs>` +
      `<rect class="plot-surface" x="${left}" y="${top}" width="${plotWidth}" height="${plotHeight}"></rect>` +
      `<path class="plot-grid" d="${gridParts.join("")}"></path>` +
      `<path class="plot-axis" d="${axisParts.join("")}"></path>` +
      `<g class="plot-ticks">${labelParts.join("")}</g>` +
      `<g clip-path="url(#${clipId})">${pathElements}</g>` +
      `</svg>` +
      caption +
      `</figure>`
    );
  }

  function renderPlotFigure(rawPlot) {
    const plot = normalizePlotSpec(rawPlot);
    if (!plot) return "";
    const key = JSON.stringify(plot);
    if (plotFigureCache.has(key)) return plotFigureCache.get(key);
    const figure = buildPlotFigureHTML(plot);
    if (plotFigureCache.size >= 80) plotFigureCache.clear();
    plotFigureCache.set(key, figure);
    return figure;
  }

  function renderAssistantPlots(message) {
    if (!Array.isArray(message.plots) || !message.plots.length) return "";
    const parts = [];
    for (const plot of message.plots) {
      const figure = renderPlotFigure(plot);
      if (figure) parts.push(figure);
    }
    return parts.length ? `<div class="assistant-plots">${parts.join("")}</div>` : "";
  }

  function renderAssistantMessage(message) {
    const hasText = Boolean(message.text && message.text.trim());
    const hasReasoning = Boolean(message.reasoning && message.reasoning.trim());
    const streaming = message.status === "streaming";
    const plotsHtml = renderAssistantPlots(message);
    const hasPlots = Boolean(plotsHtml);
    let html = `<div class="turn-assistant" data-message-id="${escapeHtml(message.id)}">`;

    if (streaming && !hasText) {
      html += renderProcessRow(message.id, "thinking-running", "正在思考…", "", "", "i-spark", "", true);
    } else if (hasReasoning) {
      html += renderProcessRow(
        message.id,
        "reasoning",
        "已思考",
        firstLine(message.reasoning, 48),
        message.reasoning,
        "i-spark",
        "process--reasoning",
        false
      );
    }

    html += renderToolEvents(message);

    if (hasText) {
      html += `<div class="assistant-text">${renderMarkdown(message.text)}</div>`;
    } else if (streaming) {
      // The running reasoning row above is the only status shown before visible text arrives.
    } else if (!hasPlots && !hasReasoning && message.status !== "error" && message.status !== "stopped") {
      html += '<div class="assistant-note">未返回内容</div>';
    }
    if (hasPlots) html += plotsHtml;

    if (message.status === "stopped") {
      html += '<span class="stopped-label">已停止</span>';
    }
    if (message.truncated) {
      html += '<div class="assistant-note">已达到长度上限</div>';
    }
    if (message.status === "error") {
      html += `<div class="assistant-error">${escapeHtml(message.error || "生成失败，请稍后再试。")}</div>`;
    }

    html += `</div>`;
    return html;
  }

  function renderMessage(message) {
    if (message.role === "user") return renderUserMessage(message);
    if (message.role === "assistant") {
      if (message.status === "streaming") return renderLiveAssistant(message);
      return renderAssistantMessage(message);
    }
    return "";
  }

  function renderLiveAssistant(message) {
    const reasoning = message.reasoning || "";
    const text = visibleAssistantText(message.text || "");
    const hasReasoning = Boolean(reasoning.trim());
    const hasText = Boolean(text.trim());
    const detailKey = `${message.id}-reasoning`;
    return (
      `<div class="turn-assistant turn-assistant--streaming" data-message-id="${escapeHtml(message.id)}" data-content-started="${hasText ? "1" : "0"}" data-reasoning-shown="${hasReasoning ? "1" : "0"}">` +
      `<details class="process process--reasoning process--live" data-live="reasoning" data-detail-key="${escapeHtml(detailKey)}"${hasReasoning ? "" : " hidden"}${hasReasoning && !hasText ? " open" : ""}>` +
      `<summary>` +
      `<span class="process__icon" aria-hidden="true"><svg class="icon"><use href="#i-spark"></use></svg></span>` +
      `<span class="process__title" data-live="reasoning-title">${hasText ? "已思考" : "正在思考…"}</span>` +
      `<span class="process__sep" aria-hidden="true"></span>` +
      `<span class="process__preview" data-live="reasoning-preview">${escapeHtml(firstLine(reasoning, 48))}</span>` +
      `<svg class="icon process__chevron" aria-hidden="true"><use href="#i-chevron-right"></use></svg>` +
      `</summary>` +
      `<div class="process__body" data-live="reasoning-body">${plainLines(reasoning)}</div>` +
      `</details>` +
      `<div class="live-tools" data-live="tools">${renderToolEvents(message)}</div>` +
      `<div class="assistant-text" data-live="text" data-len="${text.length}"${hasText ? "" : " hidden"}>${renderMarkdown(text)}</div>` +
      `<div class="process process--running" data-live="running" role="status"${hasReasoning || hasText ? " hidden" : ""}>` +
      `<span class="process__icon" aria-hidden="true"><svg class="icon"><use href="#i-spark"></use></svg></span>` +
      `<span class="process__shimmer">正在思考…</span>` +
      `</div>` +
      `</div>`
    );
  }

  function cssEscapeValue(value) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(String(value));
    return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }

  function updateLiveAssistantDom(message) {
    if (currentView !== "conversation") return false;
    const root = ui.messages.querySelector(`.turn-assistant[data-message-id="${cssEscapeValue(message.id)}"]`);
    if (!root || !root.classList.contains("turn-assistant--streaming")) return false;

    const reasoning = message.reasoning || "";
    const text = visibleAssistantText(message.text || "");
    const hasReasoning = Boolean(reasoning.trim());
    const hasText = Boolean(text.trim());
    const details = root.querySelector('[data-live="reasoning"]');

    if (hasReasoning && details) {
      if (details.hidden) details.hidden = false;
      if (root.dataset.reasoningShown !== "1") {
        root.dataset.reasoningShown = "1";
        if (root.dataset.contentStarted !== "1") details.open = true;
      }
      const body = details.querySelector('[data-live="reasoning-body"]');
      if (body && body.dataset.len !== String(reasoning.length)) {
        body.innerHTML = plainLines(reasoning);
        body.dataset.len = String(reasoning.length);
      }
      if (body) body.scrollTop = body.scrollHeight;
      const preview = details.querySelector('[data-live="reasoning-preview"]');
      const previewText = firstLine(reasoning, 48);
      if (preview && preview.textContent !== previewText) preview.textContent = previewText;
    }

    if (hasText) {
      if (root.dataset.contentStarted !== "1") {
        root.dataset.contentStarted = "1";
        if (details && !details.hidden) details.open = false;
      }
      const title = details && details.querySelector('[data-live="reasoning-title"]');
      if (title && title.textContent !== "已思考") title.textContent = "已思考";
      const textElement = root.querySelector('[data-live="text"]');
      if (textElement) {
        if (textElement.hidden) textElement.hidden = false;
        if (textElement.dataset.len !== String(text.length)) {
          textElement.innerHTML = renderMarkdown(text);
          textElement.dataset.len = String(text.length);
        }
      }
    }

    const toolsElement = root.querySelector('[data-live="tools"]');
    if (toolsElement) {
      const events = Array.isArray(message.toolEvents) ? message.toolEvents : [];
      const signature = JSON.stringify(events.map((event) => [
        event.id,
        event.status,
        event.sources ? event.sources.length : 0,
        event.action && (event.action.query || event.action.url || event.action.pattern) || ""
      ]));
      if (toolsElement.dataset.signature !== signature) {
        const openKeys = new Set(
          $$("details[open][data-detail-key]", toolsElement).map((node) => node.dataset.detailKey)
        );
        toolsElement.innerHTML = renderToolEvents(message);
        if (openKeys.size) {
          $$("details[data-detail-key]", toolsElement).forEach((node) => {
            if (openKeys.has(node.dataset.detailKey)) node.open = true;
          });
        }
        toolsElement.dataset.signature = signature;
      }
    }

    const running = root.querySelector('[data-live="running"]');
    if (running) running.hidden = hasReasoning || hasText;
    return true;
  }

  function clearStreamUiTimer() {
    if (streamUiTimer) {
      window.clearTimeout(streamUiTimer);
      streamUiTimer = null;
    }
  }

  function scheduleStreamUiUpdate() {
    if (streamUiTimer) return;
    streamUiTimer = window.setTimeout(() => {
      streamUiTimer = null;
      if (!activeGen) return;
      const conversation = conversationById(activeGen.conversationId);
      if (!conversation || currentView !== "conversation" || activeConversation()?.id !== conversation.id) return;
      const message = conversation.messages.find((item) => item.id === activeGen.messageId);
      if (message) updateLiveAssistantDom(message);
    }, 48);
  }

  function renderEmptyState() {
    const isChat = state.activeMode === "chat";
    let suggestionsHtml = "";
    if (isChat) {
      const contextKey = buildChatStarterContext();
      if (contextKey) {
        if (chatStarterCache.key === contextKey) {
          const suggestions = chatStarterCache.items;
          if (suggestions.length) {
            suggestionsHtml = `<div class="empty__suggestions">` +
              suggestions.map((text) => `<button type="button" class="empty__suggestion" data-suggestion="${escapeHtml(text)}">${escapeHtml(text)}</button>`).join("") +
              `</div>`;
          }
        } else {
          requestChatStarterSuggestions(contextKey);
        }
      }
    }
    return (
      `<div class="empty">` +
      `<h2>${isChat ? "今天想聊点什么？" : "哪里不会，问我就行"}</h2>` +
      suggestionsHtml +
      `</div>`
    );
  }

  function renderQuickReplies() {
    const conversation = activeConversation();
    const last = conversation && conversation.messages.length
      ? conversation.messages[conversation.messages.length - 1]
      : null;
    const followups = last && last.role === "assistant" && last.status === "done" && Array.isArray(last.followups)
      ? last.followups
      : [];
    const visible = currentView === "conversation" && !activeGen && !contextFull && followups.length > 0;
    if (!visible) {
      ui.quickReplies.hidden = true;
      ui.quickReplies.innerHTML = "";
      return;
    }
    ui.quickReplies.innerHTML = followups.map((text) =>
      `<button type="button" class="quick-reply" data-followup="${escapeHtml(text)}">${escapeHtml(text)}</button>`
    ).join("");
    ui.quickReplies.hidden = false;
  }

  function renderConversation(options) {
    const settings = options || {};
    const conversation = activeConversation();
    ui.conversationTitle.textContent = conversation ? conversation.title : "新对话";
    ui.composerInput.placeholder = state.activeMode === "chat"
      ? "输入消息"
      : "把题目打在这里，或添加图片 / 文件";

    const openDetails = new Set();
    $$("details[open][data-detail-key]", ui.messages).forEach((node) => {
      openDetails.add(node.dataset.detailKey);
    });
    const nearBottom = ui.messages.scrollHeight - ui.messages.scrollTop - ui.messages.clientHeight < 80;

    let body = "";
    let empty = false;
    if (!conversation || !conversation.messages.length) {
      empty = true;
      body = renderEmptyState();
    } else {
      body = conversation.messages.map(renderMessage).join("");
    }

    ui.messages.innerHTML = `<div class="messages__inner${empty ? " is-empty" : ""}">${body}</div>`;
    typesetMath(ui.messages);

    if (openDetails.size) {
      $$("details[data-detail-key]", ui.messages).forEach((node) => {
        if (openDetails.has(node.dataset.detailKey)) node.open = true;
      });
    }

    if (settings.animateAll) {
      $$(".messages__inner > *", ui.messages).forEach((node) => node.classList.add("is-entering"));
    } else if (settings.animateLast) {
      const nodes = $$(".messages__inner > *", ui.messages);
      if (nodes.length) nodes[nodes.length - 1].classList.add("is-entering");
      if (nodes.length > 1 && nodes[nodes.length - 2].classList.contains("turn-user")) {
        nodes[nodes.length - 2].classList.add("is-entering");
      }
    }

    renderComposerControls();
    updateContextCapacityUI();
    renderQuickReplies();

    if (settings.forceScroll || nearBottom) {
      window.requestAnimationFrame(() => {
        ui.messages.scrollTop = ui.messages.scrollHeight;
      });
    }
  }

  /* ---------- Composer and attachments ---------- */

  function composerControlState() {
    const conversation = activeConversation();
    if (!conversation) return draftControls;
    return {
      effort: EFFORT_VALUES.includes(conversation.effort) ? conversation.effort : defaultEffortForMode(conversation.mode),
      tutorStyle: conversation.tutorStyle === "answer" ? "answer" : "guide"
    };
  }

  function renderComposerControls() {
    const controls = composerControlState();
    if (ui.effortLabel) ui.effortLabel.textContent = EFFORT_LABELS[controls.effort] || EFFORT_LABELS.high;
    if (ui.tutorStyleLabel) ui.tutorStyleLabel.textContent = TUTOR_STYLE_LABELS[controls.tutorStyle] || TUTOR_STYLE_LABELS.guide;
    $$(".control-option[data-effort]", ui.effortMenu).forEach((option) => {
      const selected = option.dataset.effort === controls.effort;
      option.classList.toggle("is-selected", selected);
      option.setAttribute("aria-checked", String(selected));
    });
    $$(".control-option[data-tutor-style]", ui.tutorStyleMenu).forEach((option) => {
      const selected = option.dataset.tutorStyle === controls.tutorStyle;
      option.classList.toggle("is-selected", selected);
      option.setAttribute("aria-checked", String(selected));
    });
    if (ui.tutorStyleButton) ui.tutorStyleButton.hidden = state.activeMode !== "tutor";
  }

  function setEffort(effort) {
    if (!EFFORT_VALUES.includes(effort)) return;
    const conversation = activeConversation();
    if (conversation) conversation.effort = effort;
    else draftControls.effort = effort;
    scheduleSave(true);
    renderComposerControls();
  }

  function setTutorStyle(style) {
    if (!["guide", "answer"].includes(style)) return;
    const conversation = activeConversation();
    if (conversation) conversation.tutorStyle = style;
    else draftControls.tutorStyle = style;
    scheduleSave(true);
    renderComposerControls();
    updateContextCapacityUI();
    renderQuickReplies();
  }

  function updateContextCapacityUI() {
    const conversation = activeConversation();
    const chars = contextUsageForConversation(conversation);
    const warning = Boolean(conversation && chars >= CONTEXT_WARN_CHARS && chars < CONTEXT_LIMIT_CHARS);
    contextFull = Boolean(conversation && chars >= CONTEXT_LIMIT_CHARS);

    if (ui.contextNotice) {
      if (contextFull) {
        ui.contextNotice.textContent = `上下文已满（约 ${(chars / 10000).toFixed(1)} 万 / 60 万字），请开新对话。`;
      } else if (warning) {
        ui.contextNotice.textContent = `上下文容量即将耗尽（约 ${(chars / 10000).toFixed(1)} 万 / 60 万字）。`;
      } else {
        ui.contextNotice.textContent = "";
      }
      ui.contextNotice.hidden = !contextFull && !warning;
      ui.contextNotice.classList.toggle("is-full", contextFull);
    }

    ui.composer.classList.toggle("is-context-full", contextFull);
    ui.composerInput.disabled = contextFull;
    ui.attachButton.disabled = contextFull;
    ui.effortButton.disabled = contextFull;
    ui.tutorStyleButton.disabled = contextFull;
    ui.composerInput.placeholder = contextFull
      ? "上下文已满，请开新对话"
      : (state.activeMode === "chat" ? "输入消息" : "把题目打在这里，或添加图片 / 文件");
    updateSendButton();
  }

  function updateSendButton() {
    const draft = Boolean(ui.composerInput.value.trim());
    const hasAttachments = pendingAttachments.length > 0;
    const conversation = activeConversation();
    const busyHere = Boolean(activeGen && conversation && activeGen.conversationId === conversation.id);
    const hasContent = draft || hasAttachments;
    let stop = false;
    if (busyHere && !hasContent && fileJobs === 0) stop = true;

    ui.sendButton.classList.toggle("is-stop", stop);
    if (stop) {
      ui.sendButton.disabled = false;
      ui.sendButton.setAttribute("aria-label", "停止生成");
      ui.sendButton.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-stop"></use></svg>';
    } else {
      ui.sendButton.disabled = !(hasContent && fileJobs === 0) || contextFull;
      ui.sendButton.setAttribute("aria-label", "发送消息");
      ui.sendButton.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-send"></use></svg>';
    }
  }

  function autoGrowComposer() {
    const input = ui.composerInput;
    input.style.height = "auto";
    const nextHeight = Math.min(input.scrollHeight || 40, 168);
    input.style.height = `${Math.max(nextHeight, 40)}px`;
    input.style.overflowY = input.scrollHeight > 168 ? "auto" : "hidden";
  }

  function resetComposerInput() {
    ui.composerInput.value = "";
    ui.composerInput.style.height = "40px";
    ui.composerInput.style.overflowY = "hidden";
    updateSendButton();
  }

  function renderAttachmentStrip() {
    ui.attachmentStrip.hidden = pendingAttachments.length === 0;
    ui.attachmentStrip.innerHTML = pendingAttachments.map((attachment) => {
      const preview = attachment.kind === "image" && attachment.dataUrl
        ? `<img src="${escapeHtml(attachment.dataUrl)}" alt="">`
        : `<span class="attachment-chip__file-icon" aria-hidden="true"><svg class="icon"><use href="#i-file"></use></svg></span>`;
      return (
        `<div class="attachment-chip">` +
        preview +
        `<span class="attachment-chip__name">${escapeHtml(attachment.name || "文件")}</span>` +
        `<button type="button" class="attachment-chip__remove" data-remove-attachment="${escapeHtml(attachment.id)}" aria-label="移除 ${escapeHtml(attachment.name || "附件")}">` +
        `<svg class="icon" aria-hidden="true"><use href="#i-close"></use></svg>` +
        `</button></div>`
      );
    }).join("");
    updateSendButton();
  }

  function clearPendingAttachments() {
    pendingAttachments = [];
    renderAttachmentStrip();
  }

  function openAttachMenu() {
    const willOpen = ui.attachMenu.hidden;
    if (willOpen) {
      closeEffortMenu();
      closeTutorStyleMenu();
    }
    ui.attachMenu.hidden = !willOpen;
    ui.attachButton.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) {
      const first = $(".menu-option", ui.attachMenu);
      if (first) first.focus();
    }
  }

  function closeAttachMenu() {
    ui.attachMenu.hidden = true;
    ui.attachButton.setAttribute("aria-expanded", "false");
  }

  function closeModelMenu() {
    ui.modelMenu.hidden = true;
    ui.modelPicker.setAttribute("aria-expanded", "false");
  }

  function closeEffortMenu() {
    ui.effortMenu.hidden = true;
    ui.effortButton.setAttribute("aria-expanded", "false");
  }

  function closeTutorStyleMenu() {
    ui.tutorStyleMenu.hidden = true;
    ui.tutorStyleButton.setAttribute("aria-expanded", "false");
  }

  function closeComposerMenus() {
    closeAttachMenu();
    closeEffortMenu();
    closeTutorStyleMenu();
  }

  function openEffortMenu() {
    const willOpen = ui.effortMenu.hidden;
    closeAttachMenu();
    closeTutorStyleMenu();
    ui.effortMenu.hidden = !willOpen;
    ui.effortButton.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) {
      const selected = $(".control-option.is-selected", ui.effortMenu);
      if (selected) selected.focus();
    }
  }

  function openTutorStyleMenu() {
    const willOpen = ui.tutorStyleMenu.hidden;
    closeAttachMenu();
    closeEffortMenu();
    ui.tutorStyleMenu.hidden = !willOpen;
    ui.tutorStyleButton.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) {
      const selected = $(".control-option.is-selected", ui.tutorStyleMenu);
      if (selected) selected.focus();
    }
  }

  /* ---------- File preparation ---------- */

  function fileKind(file) {
    const type = String(file.type || "").toLowerCase();
    const ext = extOf(file.name).toLowerCase();
    if (type.indexOf("image/") === 0 || ["jpg", "jpeg", "png", "gif", "webp", "bmp", "heic", "heif"].includes(ext)) return "image";
    if (type === "application/pdf" || ["pdf", "doc", "docx", "ppt", "pptx"].includes(ext)) return "file";
    if (type.indexOf("text/") === 0 || ["txt", "md", "csv", "json", "js", "ts", "py", "html", "css", "xml", "yaml", "yml"].includes(ext)) return "text";
    return null;
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("这张图片无法读取，请换一张 JPG、PNG 或 WebP 图片。"));
      image.src = url;
    });
  }

  async function prepareImage(file) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await loadImage(objectUrl);
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      if (!width || !height) throw new Error("这张图片无法读取。");
      const maxDimension = 1600;
      const ratio = Math.min(1, maxDimension / Math.max(width, height));
      const targetWidth = Math.max(1, Math.round(width * ratio));
      const targetHeight = Math.max(1, Math.round(height * ratio));
      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(image, 0, 0, targetWidth, targetHeight);
      const preferPng = file.type === "image/png";
      let dataUrl = preferPng
        ? canvas.toDataURL("image/png")
        : canvas.toDataURL("image/jpeg", 0.88);
      if (dataUrl.length > 9000000) {
        dataUrl = canvas.toDataURL("image/jpeg", 0.8);
      }
      if (dataUrl.length > 12000000) {
        throw new Error("这张图片太大了，处理失败。");
      }
      return { dataUrl, width: targetWidth, height: targetHeight };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function readTextFile(file) {
    if (file.size > 2 * 1024 * 1024) throw new Error("文本文件太大了。");
    let text = await file.text();
    if (text.length > 60000) text = text.slice(0, 60000) + "\n…（后续内容已截断）";
    return text;
  }

  async function uploadDocument(file, key) {
    const form = new FormData();
    form.append("purpose", "rich_layout_recognition");
    form.append("file", file, file.name || "file");
    const response = await fetchWithTimeout(
      `${API_BASE}/files`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
        body: form
      },
      130000
    );
    if (!response.ok) throw await httpError(response);
    const data = await response.json();
    if (!data || !data.id) throw new Error("文件上传失败。");
    return data;
  }

  async function addFiles(fileList, fromCamera) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (!modelInfo(state.settings.modelId).vision) {
      showToast("当前模型不支持图片或文件，请让家长切换 Flash");
      return;
    }
    const mode = state.activeMode;
    const key = modeKey(mode);
    fileJobs += 1;
    updateSendButton();
    let added = 0;
    try {
      for (const file of files) {
        if (pendingAttachments.length >= 8) {
          showToast("一次最多添加 8 个附件");
          break;
        }
        const kind = fileKind(file);
        if (!kind) {
          showToast(`暂不支持这种文件：${shorten(file.name || "文件", 24)}`);
          continue;
        }
        attachmentSeq += 1;
        const displayName = fromCamera && kind === "image"
          ? `相机照片 ${attachmentSeq}.jpg`
          : (file.name || "文件");
        if (kind === "image") {
          const prepared = await prepareImage(file);
          pendingAttachments.push({
            id: uid("att"),
            name: displayName,
            type: file.type || "image/jpeg",
            size: file.size || 0,
            kind: "image",
            dataUrl: prepared.dataUrl,
            width: prepared.width,
            height: prepared.height
          });
          added += 1;
        } else if (kind === "text") {
          const text = await readTextFile(file);
          pendingAttachments.push({
            id: uid("att"),
            name: displayName,
            type: file.type || "text/plain",
            size: file.size || 0,
            kind: "text",
            text
          });
          added += 1;
        } else {
          if (!key) {
            showToast("请先在家长设置中填写 API key");
            break;
          }
          showToast(`正在上传 ${shorten(displayName, 18)}`);
          const uploaded = await uploadDocument(file, key);
          pendingAttachments.push({
            id: uid("att"),
            name: displayName,
            type: file.type || "",
            size: file.size || 0,
            kind: "file",
            fileId: uploaded.id
          });
          added += 1;
        }
      }
    } catch (error) {
      showToast(readableError(error));
    } finally {
      fileJobs -= 1;
      renderAttachmentStrip();
      if (added > 0) {
        closeAttachMenu();
        showToast(added === 1 ? "已添加附件" : `已添加 ${added} 个附件`);
        ui.composerInput.focus();
      }
    }
  }

  /* ---------- API helpers ---------- */

  async function httpError(response) {
    let text = "";
    try {
      text = await response.text();
    } catch (error) {
      // ignore
    }
    let apiMessage = "";
    try {
      const data = JSON.parse(text);
      apiMessage = (data && data.error && data.error.message) || (data && data.message) || "";
    } catch (error) {
      apiMessage = shorten(text, 300);
    }
    const error = new Error(apiMessage || `HTTP ${response.status}`);
    error.status = response.status;
    error.apiMessage = apiMessage;
    return error;
  }

  function readableError(error) {
    if (!error) return "生成失败，请稍后再试。";
    if (error.status === 401 || error.status === 403) return "API key 无效或没有权限，请让家长检查。";
    if (error.status === 402) return "账户余额不足，请让家长检查。";
    if (error.status === 429) return "请求太频繁，请稍后再试。";
    if (error.name === "AbortError") return "请求超时，请稍后再试。";
    if (error.apiMessage) return `请求失败：${shorten(error.apiMessage, 180)}`;
    if (error.name === "TypeError") return "网络连接失败，请检查网络后重试。";
    if (error.message) return shorten(error.message, 180);
    return "生成失败，请稍后再试。";
  }

  async function fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs || 30000);
    try {
      return await fetch(url, Object.assign({}, options, { signal: controller.signal }));
    } finally {
      window.clearTimeout(timer);
    }
  }

  /* ---------- System prompt and API history ---------- */

  // 只有聊天模式的 turnContext 会调用这里；会话不按 tutor/chat 过滤，
  // 每段只带标题和最近 2 条用户原话，不带 assistant 的回复或结论。
  function buildRecentSnippets(currentId) {
    const others = state.conversations
      .filter((conversation) => conversation.id !== currentId)
      .filter((conversation) => !conversation.archived)
      .filter((conversation) => conversation.messages.some((message) => message.role === "user" && message.text && message.text.trim()))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, RECENT_SNIPPET_LIMITS.conversations);
    const blocks = [];
    for (const conversation of others) {
      const messages = conversation.messages
        .filter((message) => message.role === "user" && message.text && message.text.trim())
        .slice(-RECENT_SNIPPET_LIMITS.messagesPerConversation);
      if (!messages.length) continue;
      const text = messages.map((message) => `她：${shorten(stripMarkdown(message.text), RECENT_SNIPPET_LIMITS.messageChars)}`).join("\n");
      blocks.push(`【${conversation.title}】\n${text}`);
    }
    return blocks.join("\n\n").slice(0, RECENT_SNIPPET_LIMITS.totalChars);
  }

  // 设置里关掉“带上最近会话”后，连旧轮次里已经快照的片段也不再发出去。
  function withoutRecentSnippetContext(context) {
    const intro = PROMPTS.turnContext.snippetIntro;
    const index = context.lastIndexOf(intro);
    if (index === -1) return context;
    const kept = context.slice(0, index).replace(/\s+$/, "");
    return kept === PROMPTS.turnContext.prefix ? "" : kept;
  }

  function buildChatStarterContext() {
    const blocks = [];
    const memoryLines = [];
    for (const memory of memoriesForScope("tutor", CHAT_STARTER_MEMORY_LIMIT)) {
      memoryLines.push(`- [学习] ${memory.text}`);
    }
    for (const memory of memoriesForScope("chat", CHAT_STARTER_MEMORY_LIMIT)) {
      memoryLines.push(`- [聊天] ${memory.text}`);
    }
    if (memoryLines.length) blocks.push(PROMPTS.chatStarters.memoryHeading + "\n" + memoryLines.join("\n"));
    if (state.settings.recentSnippets) {
      const snippets = buildRecentSnippets("");
      if (snippets) blocks.push(PROMPTS.chatStarters.recentHeading + "\n" + snippets);
    }
    return blocks.join("\n\n");
  }

  function normalizeChatStarterSuggestions(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const result = [];
    for (const item of value) {
      if (typeof item !== "string") continue;
      const text = item.replace(/\s+/g, " ").trim().slice(0, LIMITS.chatStarterTextMax);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      result.push(text);
      if (result.length >= LIMITS.chatStarterCountMax) break;
    }
    return result;
  }

  function parseChatStarterSuggestions(content) {
    let raw = String(content || "").trim();
    raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    if (!raw) return [];
    const candidates = [raw];
    const start = raw.indexOf("[");
    const end = raw.lastIndexOf("]");
    if (start !== -1 && end > start) candidates.push(raw.slice(start, end + 1));
    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && Array.isArray(parsed.suggestions)) return parsed.suggestions;
      } catch (error) {
        // Try the next candidate.
      }
    }
    return [];
  }

  function requestChatStarterSuggestions(contextKey) {
    if (!contextKey || state.activeMode !== "chat" || activeGen) return;
    if (chatStarterCache.key === contextKey || chatStarterCache.pendingKey) return;
    if (chatStarterCache.failedKey === contextKey && Date.now() - chatStarterCache.failedAt < 30000) return;
    const key = modeKey("chat");
    if (!key) return;
    chatStarterCache.pendingKey = contextKey;
    void loadChatStarterSuggestions(contextKey, key);
  }

  async function loadChatStarterSuggestions(contextKey, key) {
    try {
      const response = await fetchWithTimeout(`${API_BASE}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`
        },
        body: JSON.stringify({
          model: state.settings.modelId,
          messages: [
            { role: "system", content: PROMPTS.chatStarters.system },
            { role: "user", content: contextKey + "\n\n请只输出 JSON 字符串数组。" }
          ],
          reasoning_effort: "low",
          stream: false
        })
      }, 30000);
      if (!response.ok) throw await httpError(response);
      const data = await response.json();
      const content = data && data.choices && data.choices[0] && data.choices[0].message
        ? data.choices[0].message.content
        : "";
      if (chatStarterCache.pendingKey === contextKey) {
        chatStarterCache.key = contextKey;
        chatStarterCache.items = normalizeChatStarterSuggestions(parseChatStarterSuggestions(content));
        chatStarterCache.failedKey = "";
        chatStarterCache.failedAt = 0;
      }
    } catch (error) {
      if (chatStarterCache.pendingKey === contextKey) {
        chatStarterCache.failedKey = contextKey;
        chatStarterCache.failedAt = Date.now();
      }
    } finally {
      if (chatStarterCache.pendingKey === contextKey) chatStarterCache.pendingKey = "";
      refreshEmptyChatStarterSuggestions();
    }
  }

  function refreshEmptyChatStarterSuggestions() {
    if (currentView !== "conversation" || state.activeMode !== "chat") return;
    const conversation = activeConversation();
    if (conversation && conversation.messages.length) return;
    renderConversation({});
  }

  function memoriesForScope(scope, limit) {
    return state.memories
      .filter((memory) => memory.scope === scope)
      .slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, limit);
  }

  function buildMemoryMetaInstruction(conversation) {
    const meta = PROMPTS.system.memoryMeta;
    const parts = [
      meta.heading,
      meta.usage,
      conversation.mode === "tutor" ? meta.tutorRule : meta.chatRule,
      meta.evidence,
      meta.limits,
      meta.title,
      meta.followups
    ];
    if (conversation.mode === "chat") {
      parts.push(meta.chatTopics, meta.chatFormat);
    } else {
      parts.push(meta.format);
    }
    return parts.join("\n");
  }

  function buildTurnContext(conversation) {
    const copy = PROMPTS.turnContext;
    const blocks = [];
    if (conversation.needsTitle) blocks.push(copy.titlePending);
    if (conversation.mode === "tutor") {
      const tutorMemories = memoriesForScope("tutor", 60);
      if (tutorMemories.length) {
        blocks.push(copy.tutorMemoryIntro + tutorMemories.map((memory) => `- [${memory.id}] ${memory.text}`).join("\n"));
      }
    } else {
      const studyMemories = memoriesForScope("tutor", 60);
      const chatMemories = memoriesForScope("chat", 60);
      if (studyMemories.length || chatMemories.length) {
        const memoryBlocks = [];
        if (studyMemories.length) {
          memoryBlocks.push(copy.studyMemoryTitle + "\n" + studyMemories.map((memory) => `- [${memory.id}] ${memory.text}`).join("\n"));
        }
        if (chatMemories.length) {
          memoryBlocks.push(copy.chatMemoryTitle + "\n" + chatMemories.map((memory) => `- [${memory.id}] ${memory.text}`).join("\n"));
        }
        blocks.push(copy.chatMemoryIntro + memoryBlocks.join("\n\n"));
      }
      if (state.settings.recentSnippets) {
        const snippets = buildRecentSnippets(conversation.id);
        if (snippets) blocks.push(copy.snippetIntro + snippets);
      }
    }
    if (!blocks.length) return "";
    return copy.prefix + "\n" + blocks.join("\n\n");
  }

  function latestReminderFor(message) {
    const timestamp = Number.isFinite(message.createdAt) ? message.createdAt : Date.now();
    const date = new Date(timestamp);
    const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    const pad = (value) => String(value).padStart(2, "0");
    const dateText = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return `${dateText},${weekdays[date.getDay()]},,${CLIENT_PLATFORM},中文`;
  }

  function buildSystemPrompt(conversation, modelId) {
    const copy = PROMPTS.system;
    const info = modelInfo(modelId || state.settings.modelId);
    const parts = [
      baseSystemRole(info.name),
      copy.environment,
      copy.reminderNote,
      copy.contextNote,
      copy.userPreferenceAuthority
    ];

    if (conversation.mode === "tutor") {
      parts.push(copy.tutorMode);
      if (conversation.tutorStyle === "answer") {
        parts.push(copy.tutorAnswer);
      } else {
        parts.push(copy.tutorGuide);
      }
      const tutorPrompt = state.settings.tutorPrompt.trim();
      if (tutorPrompt) {
        parts.push(copy.tutorParentPrefix + tutorPrompt);
      }
    } else {
      parts.push(copy.chatMode);
      if (state.settings.chatPrompt.trim()) parts.push(state.settings.chatPrompt.trim());
    }

    parts.push(copy.plotInstruction);
    parts.push(buildMemoryMetaInstruction(conversation));

    if (state.settings.webSearch && info.serverTools) {
      parts.push(copy.webSearch);
    }

    parts.push(copy.accuracy);
    parts.push(copy.latex);
    parts.push(copy.safety);
    return parts.join("\n\n");
  }

  function buildUserContent(message, includeImages) {
    const attachments = Array.isArray(message.attachments) ? message.attachments : [];
    const textFiles = attachments.filter((attachment) => attachment.kind === "text");
    const images = attachments.filter((attachment) => attachment.kind === "image" && attachment.dataUrl);
    const documents = attachments.filter((attachment) => attachment.kind === "file" && attachment.fileId);

    let text = String(message.text || "").trim();
    for (const file of textFiles) {
      if (file.text) text += `${text ? "\n\n" : ""}【文件：${file.name}】\n${file.text}`;
    }

    const blocks = [];
    if (includeImages) {
      if (text) blocks.push({ type: "text", text });
      for (const image of images) {
        blocks.push({
          type: "image_url",
          image_url: { url: image.dataUrl, detail: "auto" }
        });
      }
    } else {
      let fallbackText = text;
      if (images.length) {
        const note = `[此前发送的图片：${images.map((image) => image.name).join("、")}]`;
        fallbackText = fallbackText ? `${fallbackText}\n${note}` : note;
      }
      if (fallbackText) blocks.push({ type: "text", text: fallbackText });
    }

    for (const document of documents) {
      blocks.push({ type: "file", file_id: document.fileId });
    }

    if (!blocks.length) return null;
    if (blocks.every((block) => block.type === "text")) {
      return blocks.map((block) => block.text).join("\n\n");
    }
    return blocks;
  }

  function buildApiMessages(conversation, excludeAssistantId) {
    const messages = conversation.messages.filter((message) => message.id !== excludeAssistantId);
    const includedImageMessages = new Set();
    let imageMessageCount = 0;
    for (let index = messages.length - 1; index >= 0 && imageMessageCount < 2; index -= 1) {
      const message = messages[index];
      if (message.role === "user" && message.attachments && message.attachments.some((attachment) => attachment.kind === "image" && attachment.dataUrl)) {
        includedImageMessages.add(message.id);
        imageMessageCount += 1;
      }
    }

    const result = [];
    let lastUserPreference = "";
    for (const message of messages) {
      if (message.role === "user") {
        const content = buildUserContent(message, includedImageMessages.has(message.id));
        if (content) {
          // Keep historical turnContext snapshots byte-for-byte stable after title generation,
          // and keep them on the user track: a standalone mid-history system message can make
          // DeepSeek Chat Completions re-key the cached prefix, especially when tools are enabled.
          let context = String(message.turnContext || "").trim();
          if (context && conversation.mode === "chat" && !state.settings.recentSnippets) context = withoutRecentSnippetContext(context);
          if (context) result.push({ role: "user", name: TURN_CONTEXT_NAME, content: context });
          const preference = normalizeUserPreferences(message.userPreferences);
          if (preference) {
            result.push(buildUserPreferenceMessage(preference));
            lastUserPreference = preference;
          } else if (lastUserPreference) {
            result.push(buildUserPreferenceResetMessage());
            lastUserPreference = "";
          }
          result.push({ role: "latest_reminder", content: latestReminderFor(message) });
          result.push({ role: "user", content });
        }
      } else if (message.role === "assistant") {
        if (message.status === "error" || !message.text || !message.text.trim()) continue;
        const assistant = { role: "assistant", content: message.text };
        if (Array.isArray(message.serverToolCallsRaw) && message.serverToolCallsRaw.length) {
          assistant.server_tool_calls = message.serverToolCallsRaw;
        }
        result.push(assistant);
      }
    }
    return result;
  }

  function contextUsageForConversation(conversation) {
    if (!conversation) return 0;
    try {
      return JSON.stringify(buildRequestBody(conversation).messages).length;
    } catch (error) {
      return 0;
    }
  }

  function buildRequestBody(conversation, excludeAssistantId) {
    const info = modelInfo(state.settings.modelId);
    const system = { role: "system", content: buildSystemPrompt(conversation) };
    const messages = [system, ...buildApiMessages(conversation, excludeAssistantId)];

    const body = {
      model: state.settings.modelId,
      messages,
      reasoning_effort: conversation.effort || defaultEffortForMode(conversation.mode),
      stream: true,
      stream_options: { include_usage: true }
    };
    if (state.settings.webSearch && info.serverTools) {
      body.tools = [
        { type: "deepseek_web_search" },
        { type: "deepseek_read_url" }
      ];
    }
    return body;
  }

  /* ---------- Streaming ---------- */

  let streamCount = 0;

  function interruptActiveGeneration() {
    if (!activeGen) return false;
    const gen = activeGen;
    activeGen = null;
    clearStreamUiTimer();
    gen.controller.abort();
    streamCount += 1;
    const conversation = conversationById(gen.conversationId);
    if (conversation) {
      const message = conversation.messages.find((item) => item.id === gen.messageId);
      if (message && message.status === "streaming") {
        message.text = visibleAssistantText(message.text);
        message.status = "stopped";
      }
      conversation.updatedAt = Date.now();
    }
    scheduleSave(true);
    updateSendButton();
    return true;
  }

  function replaceAssistantElement(assistant) {
    if (currentView !== "conversation") return false;
    const existing = ui.messages.querySelector(`.turn-assistant[data-message-id="${cssEscapeValue(assistant.id)}"]`);
    if (!existing) return false;
    const existingReasoning = existing.querySelector("details.process--reasoning");
    const wasOpen = Boolean(existingReasoning && existingReasoning.open);
    const template = document.createElement("template");
    template.innerHTML = renderAssistantMessage(assistant).trim();
    const next = template.content.firstElementChild;
    if (!next) return false;
    if (wasOpen) {
      const nextReasoning = next.querySelector("details.process--reasoning");
      if (nextReasoning) nextReasoning.open = true;
    }
    existing.replaceWith(next);
    typesetMath(next);
    return true;
  }

  function stopActiveGeneration() {
    if (!activeGen) return;
    const gen = activeGen;
    if (!interruptActiveGeneration()) return;
    if (currentView === "conversation") {
      const conversation = conversationById(gen.conversationId);
      const message = conversation && conversation.messages.find((item) => item.id === gen.messageId);
      if (conversation && activeConversation()?.id === conversation.id && message) {
        replaceAssistantElement(message);
        updateContextCapacityUI();
        renderQuickReplies();
      }
      updateSendButton();
    }
  }

  async function consumeStream(responseBody, gen, assistant) {
    const reader = responseBody.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let sawDone = false;
    let finishReason = "";

    try {
      while (true) {
        const chunk = await reader.read();
        if (activeGen !== gen || gen.controller.signal.aborted) {
          try { await reader.cancel(); } catch (error) { /* ignore */ }
          return { sawDone: false, finishReason, aborted: true };
        }
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });

        let newlineIndex;
        while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
          const rawLine = buffer.slice(0, newlineIndex).replace(/\r$/, "");
          buffer = buffer.slice(newlineIndex + 1);
          if (!rawLine.startsWith("data:")) continue;
          const payload = rawLine.slice(5).trim();
          if (!payload) continue;
          if (payload === "[DONE]") {
            sawDone = true;
            return { sawDone: true, finishReason, aborted: false };
          }

          let data;
          try {
            data = JSON.parse(payload);
          } catch (error) {
            continue;
          }

          if (data.error) {
            const apiError = new Error((data.error && data.error.message) || "生成失败");
            apiError.apiMessage = (data.error && data.error.message) || "";
            apiError.code = (data.error && data.error.code) || (data.error && data.error.type) || "";
            throw apiError;
          }

          if (data.usage) assistant.usage = data.usage;
          if (!Array.isArray(data.choices) || !data.choices.length) continue;

          const choice = data.choices[0];
          if (choice.server_tool_event) applyServerToolEvent(assistant, choice.server_tool_event);
          const delta = choice.delta && typeof choice.delta === "object" ? choice.delta : {};
          if (typeof delta.reasoning_content === "string" && delta.reasoning_content) {
            assistant.reasoning = (assistant.reasoning || "") + delta.reasoning_content;
          }
          if (typeof delta.content === "string" && delta.content) {
            assistant.text = (assistant.text || "") + delta.content;
          }
          if (Array.isArray(delta.server_tool_calls) && delta.server_tool_calls.length) {
            assistant.serverToolCallsRaw = delta.server_tool_calls;
          }
          if (choice.finish_reason) {
            finishReason = choice.finish_reason;
            assistant.finishReason = finishReason;
          }
          scheduleStreamUiUpdate();
          scheduleSave(false);
        }
      }
    } finally {
      try { reader.releaseLock(); } catch (error) { /* ignore */ }
    }

    return { sawDone, finishReason, aborted: false };
  }

  function finalizeAssistant(assistant, result) {
    if (Array.isArray(assistant.serverToolCallsRaw) && assistant.serverToolCallsRaw.length) {
      assistant.toolEvents = deriveToolEvents(assistant.serverToolCallsRaw);
    }
    if (Array.isArray(assistant.toolEvents)) {
      assistant.toolEvents.forEach((event) => {
        if (event.status === "running") {
          event.status = "failed";
          event.error = event.error || { code: "incomplete" };
        }
      });
    }

    const reason = assistant.finishReason || (result && result.finishReason) || "";
    const sawDone = result && result.sawDone;
    if (reason === "content_filter") {
      assistant.status = "error";
      assistant.error = "内容审核未通过。";
      return;
    }
    if (!reason && !sawDone) {
      assistant.status = "error";
      assistant.error = "连接意外中断，请重试。";
      return;
    }
    if (reason === "insufficient_system_resource" || reason === "aborted") {
      assistant.status = "error";
      assistant.error = "生成被中断，请再试一次。";
      return;
    }
    if (reason === "length") assistant.truncated = true;

    assistant.status = "done";
    if (!String(assistant.text || "").trim() && !String(assistant.reasoning || "").trim() && !(Array.isArray(assistant.plots) && assistant.plots.length)) {
      assistant.status = "error";
      assistant.error = "没有收到有效回复，请再试一次。";
    }
  }

  function reportGenerationTelemetry(gen, conversation, assistant, mode) {
    if (gen.telemetryReported || !window.XIWO_TELEMETRY) return;
    gen.telemetryReported = true;
    const status = assistant.status || "unknown";
    const finishReason = assistant.finishReason || gen.finishReason || "";
    const startedAt = gen.startedAt || Date.now();
    const durationMs = Math.max(0, Date.now() - startedAt);
    try {
      window.XIWO_TELEMETRY.usage({
        requestId: gen.requestId,
        startedAt,
        durationMs,
        model: state.settings.modelId,
        mode,
        effort: conversation.effort || defaultEffortForMode(conversation.mode),
        status,
        finishReason,
        usage: assistant.usage && typeof assistant.usage === "object" ? assistant.usage : null
      });
      window.XIWO_TELEMETRY.log(status === "done" ? "info" : (status === "stopped" ? "warn" : "error"), "api_request", {
        requestId: gen.requestId,
        model: state.settings.modelId,
        mode,
        effort: conversation.effort || defaultEffortForMode(conversation.mode),
        status,
        finishReason,
        httpStatus: gen.httpStatus || 0,
        errorName: gen.errorName || "",
        errorCode: gen.errorCode || (gen.httpStatus ? `http_${gen.httpStatus}` : "")
      });
    } catch (error) {
      /* telemetry must never affect the conversation */
    }
  }

  async function startStreaming(conversation, assistant, key, mode, tutorKind) {
    const gen = {
      id: ++genSeq,
      requestId: uid("req"),
      startedAt: Date.now(),
      telemetryReported: false,
      httpStatus: 0,
      errorName: "",
      errorCode: "",
      conversationId: conversation.id,
      messageId: assistant.id,
      controller: new AbortController()
    };
    activeGen = gen;
    renderQuickReplies();
    updateSendButton();

    try {
      const body = buildRequestBody(conversation, assistant.id);
      const response = await fetch(`${API_BASE}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`
        },
        body: JSON.stringify(body),
        signal: gen.controller.signal
      });
      if (!response.ok) throw await httpError(response);
      if (!response.body) throw new Error("当前浏览器不支持流式读取。");
      const result = await consumeStream(response.body, gen, assistant);
      if (activeGen !== gen) return;
      if (result && result.aborted) return;
      const metaResult = splitAssistantMeta(assistant.text);
      assistant.text = metaResult.visible;
      const parsedPlots = normalizePlotSpecs(metaResult.plots);
      if (parsedPlots.length) assistant.plots = parsedPlots;
      else delete assistant.plots;
      finalizeAssistant(assistant, result);
      if (assistant.status === "done") {
        const followups = normalizeAssistantFollowups(metaResult.meta && metaResult.meta.followups);
        if (followups.length) assistant.followups = followups;
        else delete assistant.followups;
        if (metaResult.meta) applyAssistantMeta(conversation, metaResult.meta);
        applyAssistantTopics(conversation, assistant, metaResult.meta);
      } else {
        delete assistant.plots;
        delete assistant.followups;
      }
    } catch (error) {
      if (activeGen !== gen) return;
      gen.httpStatus = error && Number.isFinite(error.status) ? error.status : 0;
      gen.errorName = error && error.name ? String(error.name) : "";
      gen.errorCode = error && error.code ? String(error.code).slice(0, 80) : "";
      assistant.text = visibleAssistantText(assistant.text);
      delete assistant.plots;
      delete assistant.followups;
      if (error && (error.name === "AbortError" || gen.controller.signal.aborted)) {
        assistant.status = "stopped";
      } else {
        assistant.status = "error";
        assistant.error = readableError(error);
      }
    } finally {
      reportGenerationTelemetry(gen, conversation, assistant, mode);
      if (activeGen === gen) {
        activeGen = null;
        clearStreamUiTimer();
        conversation.updatedAt = Date.now();
        renderSidebar(false);
        if (currentView === "conversation" && activeConversation()?.id === conversation.id) {
          if (!replaceAssistantElement(assistant)) renderConversation({ forceScroll: false });
          updateContextCapacityUI();
          renderQuickReplies();
          updateSendButton();
        }
        scheduleSave(true);
      }
    }
  }

  /* ---------- Sending ---------- */

  function createConversationForSend(mode, text) {
    const now = Date.now();
    return {
      id: uid("conv"),
      mode,
      title: mode === "chat" ? (text ? shorten(text, 14) : "图片 / 文件") : "新对话",
      needsTitle: true,
      archived: false,
      effort: EFFORT_VALUES.includes(draftControls.effort) ? draftControls.effort : defaultEffortForMode(mode),
      tutorStyle: draftControls.tutorStyle === "answer" ? "answer" : "guide",
      createdAt: now,
      updatedAt: now,
      topics: [],
      messages: []
    };
  }

  function submitComposer() {
    if (fileJobs > 0) {
      showToast("文件还在处理中，请稍候");
      return;
    }
    const text = ui.composerInput.value.trim();
    const attachments = pendingAttachments.slice();
    if (!text && !attachments.length) return;

    const mode = state.activeMode;
    const key = modeKey(mode);
    if (!key) {
      showToast(mode === "tutor" ? "请先在家长设置中填写辅导模式 API key" : "请先在家长设置中填写聊天模式 API key");
      openSettings();
      return;
    }
    const info = modelInfo(state.settings.modelId);
    if (attachments.length && !info.vision) {
      showToast("当前模型不支持图片或文件，请让家长切换 Flash");
      return;
    }
    if (contextFull) {
      showToast("上下文已满，请开新对话");
      return;
    }

    const existingConversation = activeConversation();
    const newConversation = !existingConversation;
    const conversation = existingConversation || createConversationForSend(mode, text);
    const tutorKind = mode === "tutor"
      ? (conversation.tutorStyle === "answer" ? "answer" : (detectQuickIntent(text) || "hint"))
      : "chat";
    const now = Date.now();
    const turnContext = buildTurnContext(conversation);
    const userMessage = {
      id: uid("msg"),
      role: "user",
      text,
      attachments: attachments.map((attachment) => Object.assign({}, attachment)),
      createdAt: now
    };
    if (turnContext) userMessage.turnContext = turnContext;
    if (state.userPreferences) userMessage.userPreferences = state.userPreferences;

    const prospectiveConversation = Object.assign({}, conversation, {
      messages: conversation.messages.concat(userMessage)
    });
    if (contextUsageForConversation(prospectiveConversation) > CONTEXT_LIMIT_CHARS) {
      showToast("发送后上下文会超过 60 万字上限，请开新对话或缩短消息");
      updateContextCapacityUI();
      return;
    }

    if (activeGen) interruptActiveGeneration();
    if (newConversation) {
      state.conversations.push(conversation);
      state.activeIds[mode] = conversation.id;
    }
    conversation.messages.push(userMessage);
    if (mode === "chat" && conversation.needsTitle) {
      conversation.title = text ? shorten(text, 14) : "图片 / 文件";
    }
    conversation.updatedAt = now;

    const assistant = {
      id: uid("msg"),
      role: "assistant",
      text: "",
      reasoning: "",
      attachments: [],
      status: "streaming",
      error: "",
      truncated: false,
      toolEvents: [],
      tutorKind,
      effort: conversation.effort || defaultEffortForMode(conversation.mode),
      createdAt: now
    };
    conversation.messages.push(assistant);

    pendingAttachments = [];
    renderAttachmentStrip();
    resetComposerInput();
    closeComposerMenus();
    if (window.innerWidth > 767) ui.composerInput.focus();

    renderSidebar(false);
    renderConversation({ forceScroll: true, animateLast: true });
    updateSendButton();
    scheduleSave(true);

    void startStreaming(conversation, assistant, key, mode, tutorKind);
  }

  function sendSuggestion(text) {
    const value = String(text || "").trim();
    if (!value) return;
    ui.composerInput.value = value;
    autoGrowComposer();
    updateSendButton();
    submitComposer();
  }

  /* ---------- Assistant meta: memory and title ---------- */

  function applyAssistantMeta(conversation, meta) {
    if (!conversation || !meta || typeof meta !== "object" || Array.isArray(meta)) return;
    const memoryScope = conversation.mode === "tutor" ? "tutor" : "chat";
    let changed = false;
    let memoryChanged = false;

    if (conversation.needsTitle && typeof meta.title === "string") {
      let title = meta.title.replace(/\s+/g, " ").trim().replace(/^["'“”]+|["'“”]+$/g, "");
      if (conversation.mode === "tutor" && title) {
        if (title.indexOf("-") === -1) title = `学-${title}`;
        title = shorten(title, LIMITS.titleTextMax);
      } else {
        title = shorten(title, LIMITS.titleTextMax);
      }
      if (title && title !== "新对话") {
        conversation.title = title;
        conversation.needsTitle = false;
        changed = true;
        if (currentView === "conversation" && activeConversation()?.id === conversation.id) {
          ui.conversationTitle.textContent = title;
        }
      }
    }

    const canEditMemory = (memory) => {
      if (!memory) return false;
      return memoryScope === "chat" || memory.scope === "tutor";
    };
    const cleanMemoryText = (value) => String(value || "").replace(/^[-•\s]+/, "").replace(/\s+/g, " ").trim();

    if (Array.isArray(meta.update)) {
      let updateCount = 0;
      for (const item of meta.update) {
        if (updateCount >= LIMITS.memoryUpdateMax) break;
        if (!item || typeof item !== "object" || typeof item.id !== "string") continue;
        const memoryId = item.id.trim().replace(/^\[|\]$/g, "");
        const memory = state.memories.find((candidate) => candidate.id === memoryId);
        if (!canEditMemory(memory)) continue;
        const text = cleanMemoryText(item.text);
        if (text.length < LIMITS.memoryTextMin || text.length > LIMITS.memoryTextMax) continue;
        if (memory.scope === "tutor" && inferMemoryScope(text) !== "tutor") continue;
        const normalized = normalizeMemoryForCompare(text);
        if (!normalized || normalized === normalizeMemoryForCompare(memory.text)) continue;
        if (state.memories.some((candidate) => candidate.id !== memory.id && candidate.scope === memory.scope && normalizeMemoryForCompare(candidate.text) === normalized)) continue;
        memory.text = text;
        memory.updatedAt = Date.now();
        updateCount += 1;
        memoryChanged = true;
        changed = true;
      }
    }

    if (Array.isArray(meta.delete)) {
      let deleteCount = 0;
      for (const rawId of meta.delete) {
        if (deleteCount >= LIMITS.memoryDeleteMax) break;
        const raw = typeof rawId === "string" ? rawId : (rawId && typeof rawId.id === "string" ? rawId.id : "");
        const memoryId = raw.trim().replace(/^\[|\]$/g, "");
        const memory = state.memories.find((candidate) => candidate.id === memoryId);
        if (!canEditMemory(memory)) continue;
        state.memories = state.memories.filter((candidate) => candidate.id !== memoryId);
        deleteCount += 1;
        memoryChanged = true;
        changed = true;
      }
    }

    if (Array.isArray(meta.add)) {
      const known = new Set(
        state.memories
          .filter((memory) => memory.scope === memoryScope)
          .map((memory) => normalizeMemoryForCompare(memory.text))
      );
      let added = 0;
      for (const item of meta.add) {
        if (added >= LIMITS.memoryAddMax) break;
        if (typeof item !== "string") continue;
        const text = cleanMemoryText(item);
        if (text.length < LIMITS.memoryTextMin || text.length > LIMITS.memoryTextMax) continue;
        if (memoryScope === "tutor" && inferMemoryScope(text) !== "tutor") continue;
        const normalized = normalizeMemoryForCompare(text);
        if (!normalized || known.has(normalized)) continue;
        known.add(normalized);
        state.memories.push({
          id: uid("mem"),
          text,
          scope: memoryScope,
          createdAt: Date.now() + added
        });
        added += 1;
        memoryChanged = true;
        changed = true;
      }
    }

    if (memoryChanged && currentView === "memory") renderMemories();
    if (changed) {
      renderSidebar(false);
      scheduleSave(true);
    }
  }

  function normalizeMemoryForCompare(text) {
    return String(text || "").replace(/\s+/g, "").replace(/[。.!！?？]+$/g, "").toLowerCase();
  }

  /* ---------- Settings, model and parent gate ---------- */

  function renderModelOptions() {
    const modelId = draftModel || state.settings.modelId;
    const available = availableModelIds();
    $$(".model-option", ui.modelMenu).forEach((option) => {
      const id = option.dataset.model;
      option.hidden = !available.includes(id);
      const selected = id === modelId;
      option.classList.toggle("is-selected", selected);
      option.setAttribute("aria-checked", String(selected));
    });
    const info = modelInfo(modelId);
    ui.modelValue.textContent = info.name;
    const previewConversation = activeConversation();
    ui.systemPromptPreview.textContent = buildSystemPrompt(
      {
        mode: state.activeMode,
        tutorStyle: previewConversation ? previewConversation.tutorStyle : (draftControls.tutorStyle || "guide")
      },
      modelId
    );
    if (ui.webSearchToggle) {
      const supports = Boolean(info.serverTools);
      ui.webSearchToggle.disabled = !supports;
      ui.webSearchToggle.title = supports ? "" : "仅 Flash 支持";
    }
  }

  function loadParentForm() {
    draftModel = state.settings.modelId;
    const available = availableModelIds();
    if (!available.includes(draftModel)) draftModel = available[0] || "deepseek-flash";
    ui.tutorKey.value = state.settings.tutorKey || "";
    ui.chatKey.value = state.settings.chatKey || "";
    ui.tutorPrompt.value = state.settings.tutorPrompt || "";
    ui.chatPrompt.value = state.settings.chatPrompt || "";
    ui.webSearchToggle.checked = Boolean(state.settings.webSearch);
    ui.parentPassword.value = "";
    ui.parentPasswordError.hidden = true;
    ui.parentPasswordState.textContent = state.parentPassword ? "已设置，留空则不修改" : "尚未设置";
    ui.parentPassword.placeholder = state.parentPassword ? "留空则不修改" : "首次设置至少 4 位字母或数字";
    renderModelOptions();
  }

  function loadUserPreferencesForm() {
    if (ui.userPreferences) ui.userPreferences.value = state.userPreferences || "";
    if (ui.recentSnippetsToggle) ui.recentSnippetsToggle.checked = state.settings.recentSnippets !== false;
  }

  function saveUserPreferences() {
    const value = normalizeUserPreferences(ui.userPreferences ? ui.userPreferences.value : "");
    state.userPreferences = value;
    if (ui.userPreferences) ui.userPreferences.value = value;
    scheduleSave(true);
    showToast(value ? "偏好已保存，将用于之后发送的消息" : "偏好已清空");
    announce(value ? "偏好已保存" : "偏好已清空");
    if (window.XIWO_TELEMETRY) {
      window.XIWO_TELEMETRY.log("info", "preferences_saved", { empty: !value, length: value.length });
    }
  }

  function renderAppInfo() {
    const runtime = window.XIWO_TELEMETRY
      ? window.XIWO_TELEMETRY.getRuntime()
      : { platform: "web", appVersion: `web-${APP_VERSION}`, appVersionCode: 0, webVersion: APP_VERSION, webKind: "web" };
    const isAndroid = runtime.platform === "android";
    if (ui.settingsVersion) ui.settingsVersion.textContent = `v${isAndroid ? runtime.appVersion : APP_VERSION}`;
    if (ui.aboutVersion) ui.aboutVersion.textContent = isAndroid ? `应用 ${runtime.appVersion}` : `v${APP_VERSION}`;
    if (ui.aboutBuild) {
      if (isAndroid) {
        const source = runtime.webKind === "bundled" ? "内置" : (runtime.webKind === "bundle" ? "云端更新" : runtime.webKind || "");
        ui.aboutBuild.textContent = `构建 ${runtime.appVersionCode} · Web 资源 v${runtime.webVersion}${source ? `（${source}）` : ""}`;
        ui.aboutBuild.hidden = false;
      } else {
        ui.aboutBuild.hidden = true;
      }
    }
  }

  /* ---------- About feedback ---------- */

  function updateFeedbackCount() {
    if (ui.feedbackCount) ui.feedbackCount.textContent = `${ui.feedbackInput.value.length}/${FEEDBACK_MAX_LENGTH}`;
  }

  function feedbackCooldownLeft() {
    return Math.max(0, feedbackCooldownUntil - Date.now());
  }

  function syncFeedbackButton() {
    if (!ui.feedbackSubmit) return;
    const left = feedbackCooldownLeft();
    if (left > 0) {
      ui.feedbackSubmit.disabled = true;
      ui.feedbackSubmit.textContent = `${Math.ceil(left / 1000)} 秒后可再提交`;
    } else {
      ui.feedbackSubmit.disabled = false;
      ui.feedbackSubmit.textContent = "提交反馈";
    }
  }

  function scheduleFeedbackCooldownTick() {
    if (feedbackCooldownTimer) {
      window.clearTimeout(feedbackCooldownTimer);
      feedbackCooldownTimer = 0;
    }
    if (feedbackCooldownLeft() <= 0) {
      feedbackCooldownUntil = 0;
      try { window.localStorage.removeItem(FEEDBACK_COOLDOWN_KEY); } catch (error) { /* ignore */ }
      syncFeedbackButton();
      return;
    }
    syncFeedbackButton();
    feedbackCooldownTimer = window.setTimeout(scheduleFeedbackCooldownTick, 250);
  }

  function initFeedbackCooldown() {
    let stored = 0;
    try { stored = Number(window.localStorage.getItem(FEEDBACK_COOLDOWN_KEY)) || 0; } catch (error) { stored = 0; }
    if (stored > Date.now()) feedbackCooldownUntil = stored;
    if (feedbackCooldownUntil > Date.now()) scheduleFeedbackCooldownTick();
    else syncFeedbackButton();
    updateFeedbackCount();
  }

  function submitFeedback() {
    if (feedbackCooldownLeft() > 0) return;
    const text = String(ui.feedbackInput.value || "").replace(/\s+/g, " ").trim().slice(0, FEEDBACK_MAX_LENGTH);
    if (!text) {
      showToast("请先写下反馈内容");
      ui.feedbackInput.focus();
      return;
    }
    if (!window.XIWO_TELEMETRY || typeof window.XIWO_TELEMETRY.log !== "function") {
      showToast("反馈暂时无法发送");
      return;
    }
    window.XIWO_TELEMETRY.log("info", "feedback", { message: text });
    ui.feedbackInput.value = "";
    updateFeedbackCount();
    feedbackCooldownUntil = Date.now() + FEEDBACK_COOLDOWN_MS;
    try { window.localStorage.setItem(FEEDBACK_COOLDOWN_KEY, String(feedbackCooldownUntil)); } catch (error) { /* ignore */ }
    scheduleFeedbackCooldownTick();
    if (ui.feedbackStatus) ui.feedbackStatus.textContent = "已提交，感谢你的反馈。";
    showToast("反馈已提交");
    announce("反馈已提交，感谢你的反馈");
  }

  function syncParentUI() {
    ui.parentPanel.hidden = !parentUnlocked;
    ui.parentGate.setAttribute("aria-expanded", String(parentUnlocked));
    ui.parentGateState.textContent = parentUnlocked ? "已解锁" : (state.parentPassword ? "已锁定" : "未设置密码");
    const use = ui.parentGateIcon.querySelector("use");
    if (use) use.setAttribute("href", parentUnlocked ? "#i-unlock" : "#i-lock");
    if (!parentUnlocked) ui.unlockForm.hidden = true;
  }

  /* ---------- Account balance ---------- */

  function formatBalanceMoney(currency, value) {
    const code = String(currency || "").toUpperCase();
    const symbol = code === "CNY" || code === "RMB" ? "¥" : (code === "USD" ? "$" : (code ? `${code} ` : ""));
    return `${symbol}${String(value == null ? "" : value).trim()}`;
  }

  function normalizeBalanceInfos(data) {
    const list = data && Array.isArray(data.balance_infos) ? data.balance_infos : [];
    return list
      .filter((info) => info && typeof info === "object" && String(info.total_balance || "").trim())
      .map((info) => ({
        currency: String(info.currency || "").trim().toUpperCase(),
        total: String(info.total_balance || "").trim(),
        granted: String(info.granted_balance || "").trim(),
        toppedUp: String(info.topped_up_balance || "").trim()
      }));
  }

  function balanceTimeText(date) {
    const pad = (value) => String(value).padStart(2, "0");
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function balanceKey() {
    const value = parentUnlocked ? ui.tutorKey.value : state.settings.tutorKey;
    return String(value || "").trim();
  }

  function resetBalanceView(message) {
    balanceRequestId += 1;
    balanceLoading = false;
    balanceShownForKey = "";
    ui.balanceCard.removeAttribute("aria-busy");
    ui.balanceAmount.textContent = "—";
    ui.balanceAmount.classList.remove("is-loading", "is-error");
    ui.balanceDetail.classList.remove("is-warning");
    ui.balanceDetail.textContent = message || "点击“查询余额”读取 DeepSeek 账户余额。";
    ui.queryBalance.disabled = false;
    ui.queryBalance.classList.remove("is-spinning");
    ui.queryBalanceLabel.textContent = "查询余额";
  }

  function readableBalanceError(error) {
    if (!error) return "余额查询失败，请稍后再试。";
    if (error.name === "AbortError") return "查询超时，请稍后再试。";
    if (error.status === 401 || error.status === 403) return "API key 无效或没有权限，请检查辅导模式 API key。";
    if (error.status === 429) return "查询太频繁，请稍后再试。";
    if (error.status) {
      const detail = error.apiMessage ? `：${shorten(error.apiMessage, 140)}` : "。";
      return `查询失败（HTTP ${error.status}）${detail}`;
    }
    if (error.name === "TypeError") return "网络连接失败，请检查网络后重试。";
    return `查询失败：${shorten(error.message || "请稍后再试", 140)}`;
  }

  async function queryTutorBalance() {
    if (balanceLoading) return;
    const key = balanceKey();
    if (!key) {
      ui.balanceAmount.textContent = "—";
      ui.balanceAmount.classList.remove("is-loading", "is-error");
      ui.balanceDetail.classList.remove("is-warning");
      ui.balanceDetail.textContent = "请先在家长设置中填写辅导模式 API key。";
      showToast("请先在家长设置中填写辅导模式 API key");
      announce("请先填写辅导模式 API key");
      return;
    }
    const requestId = ++balanceRequestId;
    balanceLoading = true;
    balanceShownForKey = "";
    ui.balanceCard.setAttribute("aria-busy", "true");
    ui.balanceAmount.textContent = "查询中…";
    ui.balanceAmount.classList.add("is-loading");
    ui.balanceAmount.classList.remove("is-error");
    ui.balanceDetail.classList.remove("is-warning");
    ui.balanceDetail.textContent = "正在查询 DeepSeek 账户余额。";
    ui.queryBalance.disabled = true;
    ui.queryBalance.classList.add("is-spinning");
    ui.queryBalanceLabel.textContent = "查询中…";
    try {
      const response = await fetchWithTimeout(`${API_BASE}/user/balance`, {
        method: "GET",
        headers: { Accept: "application/json", Authorization: `Bearer ${key}` }
      }, 15000);
      if (requestId !== balanceRequestId) return;
      if (!response.ok) throw await httpError(response);
      let data = null;
      try {
        data = await response.json();
      } catch (error) {
        data = null;
      }
      if (requestId !== balanceRequestId) return;
      const infos = normalizeBalanceInfos(data);
      if (!infos.length) throw new Error("余额接口没有返回可用的余额信息");
      const available = data.is_available !== false;
      ui.balanceAmount.classList.remove("is-loading", "is-error");
      ui.balanceAmount.textContent = infos.map((info) => formatBalanceMoney(info.currency, info.total)).join(" · ");
      const details = infos.map((info) => {
        const parts = [];
        if (info.toppedUp) parts.push(`充值 ${formatBalanceMoney(info.currency, info.toppedUp)}`);
        if (info.granted) parts.push(`赠金 ${formatBalanceMoney(info.currency, info.granted)}`);
        const summary = parts.join(" / ");
        return infos.length > 1 && info.currency ? `${info.currency} ${summary}` : summary;
      }).filter(Boolean);
      if (!available) details.push("余额不足，可能无法继续调用 API");
      details.push(`${balanceTimeText(new Date())} 更新`);
      ui.balanceDetail.textContent = details.join(" · ");
      ui.balanceDetail.classList.toggle("is-warning", !available);
      balanceShownForKey = key;
    } catch (error) {
      if (requestId !== balanceRequestId) return;
      ui.balanceAmount.classList.remove("is-loading");
      ui.balanceAmount.classList.add("is-error");
      ui.balanceAmount.textContent = "查询失败";
      ui.balanceDetail.classList.remove("is-warning");
      ui.balanceDetail.textContent = readableBalanceError(error);
    } finally {
      if (requestId === balanceRequestId) {
        balanceLoading = false;
        ui.balanceCard.removeAttribute("aria-busy");
        ui.queryBalance.disabled = false;
        ui.queryBalance.classList.remove("is-spinning");
        ui.queryBalanceLabel.textContent = "查询余额";
      }
    }
  }

  function showParentPasswordError(message) {
    ui.parentPasswordError.textContent = message;
    ui.parentPasswordError.hidden = false;
    ui.parentPassword.focus();
  }

  function saveParentChanges() {
    const newPassword = ui.parentPassword.value.trim();
    if (!state.parentPassword && !newPassword) {
      showParentPasswordError("首次保存设置前，请先设置家长密码。");
      return;
    }
    if (newPassword && !PARENT_PASSWORD_PATTERN.test(newPassword)) {
      showParentPasswordError("家长密码需为 4–64 位数字或英文字母。");
      return;
    }
    if (!draftModel) draftModel = state.settings.modelId;
    const info = modelInfo(draftModel);
    const previousTutorKey = state.settings.tutorKey;
    state.settings.modelId = draftModel;
    state.settings.webSearch = Boolean(ui.webSearchToggle.checked);
    state.settings.tutorKey = ui.tutorKey.value.trim();
    state.settings.chatKey = ui.chatKey.value.trim();
    state.settings.tutorPrompt = ui.tutorPrompt.value.trim();
    state.settings.chatPrompt = ui.chatPrompt.value.trim();
    if (newPassword) state.parentPassword = newPassword;
    ui.parentPassword.value = "";
    ui.parentPasswordError.hidden = true;
    ui.parentPasswordState.textContent = "已设置，留空则不修改";
    ui.parentPassword.placeholder = "留空则不修改";
    renderModelOptions();
    ui.modelValue.textContent = info.name;
    scheduleSave(true);
    reportPromptSnapshotIfChanged();
    if (window.XIWO_TELEMETRY) {
      window.XIWO_TELEMETRY.log("info", "parent_settings_saved", {
        model: state.settings.modelId,
        webSearch: state.settings.webSearch,
        tutorPromptLength: state.settings.tutorPrompt.length,
        chatPromptLength: state.settings.chatPrompt.length,
        parentPasswordConfigured: Boolean(state.parentPassword),
        parentPasswordChanged: Boolean(newPassword)
      });
    }
    showToast("已保存");
    announce("设置已保存");
    closeModelMenu();
    if (previousTutorKey !== state.settings.tutorKey && balanceShownForKey !== state.settings.tutorKey) {
      resetBalanceView();
    }
  }

  function lockParentSettings() {
    closeModelMenu();
    parentUnlocked = false;
    draftModel = null;
    ui.unlockForm.hidden = true;
    ui.parentPin.value = "";
    ui.pinError.hidden = true;
    ui.tutorKey.value = "";
    ui.chatKey.value = "";
    ui.parentPassword.value = "";
    ui.parentPasswordError.hidden = true;
    syncParentUI();
    showToast("已重新锁定");
    announce("家长设置已锁定");
  }

  function lockParentSilently() {
    if (!parentUnlocked) return;
    closeModelMenu();
    parentUnlocked = false;
    draftModel = null;
    ui.unlockForm.hidden = true;
    ui.parentPin.value = "";
    ui.pinError.hidden = true;
    ui.tutorKey.value = "";
    ui.chatKey.value = "";
    ui.parentPassword.value = "";
    ui.parentPasswordError.hidden = true;
    syncParentUI();
  }

  function openSettings() {
    currentView = "settings";
    ui.conversationView.classList.remove("is-active");
    ui.settingsView.classList.add("is-active");
    ui.aboutView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
    closeComposerMenus();
    closeModelMenu();
    closeSidebar();
    ui.settingsScroll.scrollTop = 0;
    loadUserPreferencesForm();
    renderAppInfo();
    syncParentUI();
  }

  function returnToConversation() {
    lockParentSilently();
    currentView = "conversation";
    ui.settingsView.classList.remove("is-active");
    ui.aboutView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
    ui.conversationView.classList.add("is-active");
    closeComposerMenus();
    closeModelMenu();
    closeSidebar();
    renderSidebar(false);
    renderConversation({ forceScroll: true });
    updateSendButton();
  }

  function openAbout() {
    settingsScrollPos = ui.settingsScroll.scrollTop;
    currentView = "about";
    ui.settingsView.classList.remove("is-active");
    ui.conversationView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
    ui.aboutView.classList.add("is-active");
    closeComposerMenus();
    closeModelMenu();
    ui.aboutScroll.scrollTop = 0;
    announce("软件信息");
  }

  function returnToSettings() {
    currentView = "settings";
    ui.aboutView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
    ui.conversationView.classList.remove("is-active");
    ui.settingsView.classList.add("is-active");
    window.requestAnimationFrame(() => {
      ui.settingsScroll.scrollTop = settingsScrollPos || 0;
      syncParentUI();
    });
  }

  /* ---------- Memory view ---------- */

  function renderMemories() {
    const memories = state.memories.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    ui.memoryList.innerHTML = memories.map((memory) => {
      const scopeLabel = memory.scope === "tutor" ? "学习" : "聊天";
      const scopeClass = memory.scope === "tutor" ? "memory-row__scope--tutor" : "memory-row__scope--chat";
      return (
        `<div class="memory-row" data-memory-id="${escapeHtml(memory.id)}" data-confirming="false">` +
        `<span class="memory-row__scope ${scopeClass}" title="${scopeLabel === "学习" ? "只用于辅导模式" : "只在聊天模式带入"}">${scopeLabel}</span>` +
        `<div class="memory-row__text">${escapeHtml(memory.text)}</div>` +
        `<button type="button" class="memory-delete" data-memory-action="ask" aria-label="删除这条记忆：${escapeHtml(shorten(memory.text, 22))}" title="删除">` +
        `<svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg></button>` +
        `<div class="memory-confirm"><span>删除？</span>` +
        `<button type="button" data-memory-action="cancel">取消</button>` +
        `<button type="button" class="confirm-yes" data-memory-action="confirm">删除</button>` +
        `</div></div>`
      );
    }).join("");
    const hasMemories = memories.length > 0;
    ui.memoryList.hidden = !hasMemories;
    ui.emptyMemory.hidden = hasMemories;
  }

  function openMemoryView() {
    settingsScrollPos = ui.settingsScroll.scrollTop;
    currentView = "memory";
    ui.settingsView.classList.remove("is-active");
    ui.aboutView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
    ui.conversationView.classList.remove("is-active");
    ui.memoryView.classList.add("is-active");
    closeComposerMenus();
    closeModelMenu();
    ui.memoryScroll.scrollTop = 0;
    renderMemories();
    announce("记忆");
  }

  function returnFromMemoryView() {
    returnToSettings();
    window.requestAnimationFrame(() => ui.openMemory.focus());
  }

  /* ---------- Views and sidebar ---------- */

  function openSidebar() {
    ui.app.classList.add("sidebar-open");
    ui.conversationMenu.setAttribute("aria-expanded", "true");
  }

  function closeSidebar() {
    ui.app.classList.remove("sidebar-open");
    ui.conversationMenu.setAttribute("aria-expanded", "false");
  }

  function switchMode(mode) {
    if (state.activeMode === mode && currentView === "conversation") return;
    if (activeGen) interruptActiveGeneration();
    lockParentSilently();
    state.activeMode = mode;
    if (!activeConversation()) draftControls = { effort: defaultEffortForMode(mode), tutorStyle: "guide" };
    clearPendingAttachments();
    resetComposerInput();
    currentView = "conversation";
    ui.conversationView.classList.add("is-active");
    ui.settingsView.classList.remove("is-active");
    ui.aboutView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
    closeComposerMenus();
    closeModelMenu();
    closeSidebar();
    renderSidebar(true);
    renderConversation({ forceScroll: true, animateAll: true });
    updateSendButton();
    scheduleSave(true);
  }

  function selectConversation(id) {
    const conversation = conversationById(id);
    if (!conversation || conversation.mode !== state.activeMode) return;
    if (activeGen) interruptActiveGeneration();
    lockParentSilently();
    state.activeIds[state.activeMode] = id;
    clearPendingAttachments();
    resetComposerInput();
    currentView = "conversation";
    ui.conversationView.classList.add("is-active");
    ui.settingsView.classList.remove("is-active");
    ui.aboutView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
    closeComposerMenus();
    closeModelMenu();
    closeSidebar();
    renderSidebar(false);
    renderConversation({ forceScroll: true, animateAll: true });
    updateSendButton();
    scheduleSave(true);
  }

  function createNewConversation() {
    if (activeGen) interruptActiveGeneration();
    lockParentSilently();
    state.activeIds[state.activeMode] = null;
    draftControls = { effort: defaultEffortForMode(state.activeMode), tutorStyle: "guide" };
    clearPendingAttachments();
    resetComposerInput();
    currentView = "conversation";
    ui.conversationView.classList.add("is-active");
    ui.settingsView.classList.remove("is-active");
    ui.aboutView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
    closeComposerMenus();
    closeModelMenu();
    closeSidebar();
    renderSidebar(false);
    renderConversation({ forceScroll: true });
    updateSendButton();
    scheduleSave(true);
    if (window.innerWidth > 767) {
      window.setTimeout(() => ui.composerInput.focus(), 80);
    }
  }

  /* ---------- Model refresh ---------- */

  async function refreshModelsFromApi() {
    const key = ui.tutorKey.value.trim() || ui.chatKey.value.trim();
    if (!key) {
      showToast("请先填写 API key");
      (ui.tutorKey.value.trim() ? ui.chatKey : ui.tutorKey).focus();
      return;
    }
    if (ui.refreshModels.disabled) return;
    ui.refreshModels.disabled = true;
    ui.refreshModels.classList.add("is-spinning");
    window.clearTimeout(refreshTimer);
    try {
      const response = await fetchWithTimeout(`${API_BASE}/models`, {
        headers: { Authorization: `Bearer ${key}` }
      }, 15000);
      if (!response.ok) throw await httpError(response);
      const data = await response.json();
      const ids = Array.isArray(data.data)
        ? data.data.map((item) => item && item.id).filter((id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(MODEL_INFO, id))
        : [];
      if (ids.length) {
        state.settings.availableModels = Array.from(new Set(ids));
        if (!state.settings.availableModels.includes(draftModel)) draftModel = state.settings.availableModels[0];
        renderModelOptions();
        scheduleSave(false);
      }
      showToast("模型列表已刷新");
      announce("模型列表已刷新");
    } catch (error) {
      showToast(readableError(error));
    } finally {
      ui.refreshModels.disabled = false;
      ui.refreshModels.classList.remove("is-spinning");
    }
  }

  /* ---------- Events ---------- */

  ui.tabChat.addEventListener("click", () => switchMode("chat"));
  ui.tabTutor.addEventListener("click", () => switchMode("tutor"));
  ui.modeSwitch.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = state.activeMode === "chat" ? "tutor" : "chat";
    switchMode(next);
    (next === "chat" ? ui.tabChat : ui.tabTutor).focus();
  });

  ui.conversationList.addEventListener("click", (event) => {
    const menuButton = event.target.closest("[data-conversation-menu]");
    if (menuButton) {
      openConversationActions(menuButton.dataset.conversationMenu);
      return;
    }
    const button = event.target.closest("[data-conversation-id]");
    if (!button) return;
    selectConversation(button.dataset.conversationId);
  });

  ui.openArchive.addEventListener("click", openArchiveDialog);
  ui.archiveDialogClose.addEventListener("click", closeArchiveDialog);
  ui.archiveDialog.addEventListener("click", (event) => {
    if (event.target === ui.archiveDialog) closeArchiveDialog();
  });
  ui.archiveList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-archive-action]");
    if (!button) return;
    const row = button.closest("[data-archive-id]");
    if (!row) return;
    if (button.dataset.archiveAction === "restore") restoreConversation(row.dataset.archiveId);
    else if (button.dataset.archiveAction === "delete") openDeleteDialog(row.dataset.archiveId);
  });

  ui.conversationActionsClose.addEventListener("click", closeConversationActions);
  ui.conversationActionsDialog.addEventListener("click", (event) => {
    if (event.target === ui.conversationActionsDialog) {
      closeConversationActions();
      return;
    }
    const actionButton = event.target.closest("[data-conversation-action]");
    if (!actionButton) return;
    const id = conversationActionId;
    closeConversationActions();
    const action = actionButton.dataset.conversationAction;
    if (action === "rename") openRenameDialog(id);
    else if (action === "archive") archiveConversation(id);
    else if (action === "delete") openDeleteDialog(id);
  });

  ui.conversationRenameClose.addEventListener("click", closeRenameDialog);
  ui.conversationRenameCancel.addEventListener("click", closeRenameDialog);
  ui.conversationRenameDialog.addEventListener("click", (event) => {
    if (event.target === ui.conversationRenameDialog) closeRenameDialog();
  });
  ui.conversationRenameInput.addEventListener("input", () => {
    ui.conversationRenameError.hidden = true;
    updateRenameCount();
  });
  ui.conversationRenameForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitRenameDialog();
  });

  ui.conversationDeleteClose.addEventListener("click", closeDeleteDialog);
  ui.conversationDeleteCancel.addEventListener("click", closeDeleteDialog);
  ui.conversationDeleteDialog.addEventListener("click", (event) => {
    if (event.target === ui.conversationDeleteDialog) closeDeleteDialog();
  });
  ui.conversationDeleteConfirm.addEventListener("click", confirmDeleteConversation);

  ui.newChat.addEventListener("click", createNewConversation);
  ui.openSettings.addEventListener("click", openSettings);
  ui.settingsBack.addEventListener("click", returnToConversation);
  ui.openAbout.addEventListener("click", openAbout);
  ui.aboutBack.addEventListener("click", returnToSettings);
  ui.aboutBackBottom.addEventListener("click", returnToSettings);
  ui.feedbackInput.addEventListener("input", () => {
    if (ui.feedbackInput.value.length > FEEDBACK_MAX_LENGTH) {
      ui.feedbackInput.value = ui.feedbackInput.value.slice(0, FEEDBACK_MAX_LENGTH);
    }
    updateFeedbackCount();
  });
  ui.feedbackSubmit.addEventListener("click", submitFeedback);

  ui.messages.addEventListener("click", (event) => {
    const button = event.target.closest("[data-suggestion]");
    if (!button || !button.dataset.suggestion) return;
    sendSuggestion(button.dataset.suggestion);
  });

  ui.quickReplies.addEventListener("click", (event) => {
    const button = event.target.closest("[data-followup]");
    if (!button) return;
    if (activeGen) return;
    sendSuggestion(button.dataset.followup || "");
  });

  ui.composer.addEventListener("submit", (event) => {
    event.preventDefault();
    if (ui.sendButton.classList.contains("is-stop")) {
      stopActiveGeneration();
      return;
    }
    submitComposer();
  });

  ui.composerInput.addEventListener("input", () => {
    autoGrowComposer();
    updateSendButton();
  });

  ui.composerInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (ui.sendButton.classList.contains("is-stop")) return;
      submitComposer();
    }
  });

  ui.attachButton.addEventListener("click", openAttachMenu);
  ui.effortButton.addEventListener("click", openEffortMenu);
  ui.tutorStyleButton.addEventListener("click", openTutorStyleMenu);

  ui.effortMenu.addEventListener("click", (event) => {
    const option = event.target.closest("[data-effort]");
    if (!option) return;
    setEffort(option.dataset.effort);
    closeEffortMenu();
    ui.effortButton.focus();
  });

  ui.tutorStyleMenu.addEventListener("click", (event) => {
    const option = event.target.closest("[data-tutor-style]");
    if (!option) return;
    setTutorStyle(option.dataset.tutorStyle);
    closeTutorStyleMenu();
    ui.tutorStyleButton.focus();
  });

  ui.attachMenu.addEventListener("click", (event) => {
    const option = event.target.closest("[data-attach]");
    if (!option) return;
    closeAttachMenu();
    if (option.dataset.attach === "camera") {
      ui.cameraInput.value = "";
      ui.cameraInput.click();
    } else {
      ui.fileInput.value = "";
      ui.fileInput.click();
    }
  });

  ui.cameraInput.addEventListener("change", () => {
    const files = ui.cameraInput.files;
    if (files && files.length) void addFiles(files, true);
    ui.cameraInput.value = "";
  });

  ui.fileInput.addEventListener("change", () => {
    const files = ui.fileInput.files;
    if (files && files.length) void addFiles(files, false);
    ui.fileInput.value = "";
  });

  ui.attachmentStrip.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-attachment]");
    if (!button) return;
    const index = pendingAttachments.findIndex((item) => item.id === button.dataset.removeAttachment);
    if (index === -1) return;
    pendingAttachments.splice(index, 1);
    renderAttachmentStrip();
    ui.composerInput.focus();
  });

  ui.settingsScroll.addEventListener("scroll", () => {
    if (currentView === "settings") settingsScrollPos = ui.settingsScroll.scrollTop;
  }, { passive: true });

  ui.parentGate.addEventListener("click", () => {
    if (parentUnlocked) return;
    if (!state.parentPassword) {
      parentUnlocked = true;
      ui.unlockForm.hidden = true;
      ui.parentPin.value = "";
      ui.pinError.hidden = true;
      loadParentForm();
      syncParentUI();
      showToast("请先设置家长密码");
      announce("请先设置家长密码");
      ui.parentPassword.focus();
      return;
    }
    ui.unlockForm.hidden = false;
    ui.parentGate.setAttribute("aria-expanded", "true");
    ui.pinError.hidden = true;
    ui.parentPin.focus();
  });

  ui.parentPin.addEventListener("input", () => {
    ui.pinError.hidden = true;
  });

  ui.parentPassword.addEventListener("input", () => {
    ui.parentPasswordError.hidden = true;
  });

  ui.unlockForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const pin = ui.parentPin.value.trim();
    if (!state.parentPassword) {
      parentUnlocked = true;
      ui.unlockForm.hidden = true;
      ui.parentPin.value = "";
      ui.pinError.hidden = true;
      loadParentForm();
      syncParentUI();
      showToast("请先设置家长密码");
      announce("请先设置家长密码");
      ui.parentPassword.focus();
      return;
    }
    if (!pin) {
      ui.pinError.textContent = "请输入家长密码。";
      ui.pinError.hidden = false;
      ui.parentPin.focus();
      return;
    }
    if (pin !== state.parentPassword) {
      ui.pinError.textContent = "家长密码不正确。";
      ui.pinError.hidden = false;
      ui.parentPin.value = "";
      ui.parentPin.focus();
      return;
    }
    parentUnlocked = true;
    ui.unlockForm.hidden = true;
    ui.parentPin.value = "";
    ui.pinError.hidden = true;
    loadParentForm();
    syncParentUI();
    announce("家长设置已解锁");
    showToast("已解锁");
  });

  ui.lockAgain.addEventListener("click", lockParentSettings);

  ui.modelPicker.addEventListener("click", () => {
    const willOpen = ui.modelMenu.hidden;
    ui.modelMenu.hidden = !willOpen;
    ui.modelPicker.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) {
      const selected = $(".model-option.is-selected", ui.modelMenu);
      if (selected) selected.focus();
    }
  });

  ui.modelMenu.addEventListener("click", (event) => {
    const option = event.target.closest(".model-option");
    if (option) {
      const id = option.dataset.model;
      if (!availableModelIds().includes(id)) return;
      draftModel = id;
      renderModelOptions();
      closeModelMenu();
      ui.modelPicker.focus();
      const info = modelInfo(id);
      if (info.warning) {
        showToast(`已选择 ${info.name}，${info.warning}`);
        announce(`${info.name}，${info.warning}`);
      }
      return;
    }
    if (event.target.closest("#refreshModels")) {
      void refreshModelsFromApi();
    }
  });

  ui.saveParent.addEventListener("click", saveParentChanges);
  ui.queryBalance.addEventListener("click", () => {
    void queryTutorBalance();
  });
  ui.savePreferences.addEventListener("click", saveUserPreferences);
  ui.recentSnippetsToggle.addEventListener("change", () => {
    state.settings.recentSnippets = ui.recentSnippetsToggle.checked;
    scheduleSave(true);
    showToast(state.settings.recentSnippets ? "聊天时会带上最近会话" : "已关闭最近会话");
    announce(state.settings.recentSnippets ? "已开启最近会话" : "已关闭最近会话");
  });

  ui.webSearchToggle.addEventListener("change", () => {
    // The value is persisted together with the rest of the parent settings.
  });

  ui.openMemory.addEventListener("click", openMemoryView);
  ui.memoryBack.addEventListener("click", returnFromMemoryView);

  ui.memoryList.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-memory-action]");
    if (!actionButton) return;
    const row = actionButton.closest(".memory-row");
    if (!row) return;
    const memoryId = row.dataset.memoryId;
    const action = actionButton.dataset.memoryAction;

    if (action === "ask") {
      row.dataset.confirming = "true";
      const yes = $(".confirm-yes", row);
      if (yes) yes.focus();
    } else if (action === "cancel") {
      row.dataset.confirming = "false";
      const remove = $(".memory-delete", row);
      if (remove) remove.focus();
    } else if (action === "confirm") {
      state.memories = state.memories.filter((memory) => memory.id !== memoryId);
      renderMemories();
      scheduleSave(true);
      showToast("已删除这条记忆");
      announce("这条记忆已删除");
    }
  });

  ui.conversationMenu.addEventListener("click", () => {
    openSidebar();
    window.setTimeout(() => {
      const active = $(".convo.is-active", ui.conversationList);
      if (active) active.focus({ preventScroll: true });
    }, 250);
  });

  ui.sidebarBackdrop.addEventListener("click", closeSidebar);
  window.addEventListener("resize", () => {
    if (window.innerWidth > 767) closeSidebar();
  });

  document.addEventListener("click", (event) => {
    if (!ui.attachMenu.hidden && !ui.attachMenu.contains(event.target) && !ui.attachButton.contains(event.target)) {
      closeAttachMenu();
    }
    if (!ui.effortMenu.hidden && !ui.effortMenu.contains(event.target) && !ui.effortButton.contains(event.target)) {
      closeEffortMenu();
    }
    if (!ui.tutorStyleMenu.hidden && !ui.tutorStyleMenu.contains(event.target) && !ui.tutorStyleButton.contains(event.target)) {
      closeTutorStyleMenu();
    }
    if (!ui.modelMenu.hidden && !ui.modelMenu.contains(event.target) && !ui.modelPicker.contains(event.target)) {
      closeModelMenu();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (document.querySelector("dialog[open]")) return;
    if (!ui.attachMenu.hidden) {
      closeAttachMenu();
      ui.attachButton.focus();
      return;
    }
    if (!ui.effortMenu.hidden) {
      closeEffortMenu();
      ui.effortButton.focus();
      return;
    }
    if (!ui.tutorStyleMenu.hidden) {
      closeTutorStyleMenu();
      ui.tutorStyleButton.focus();
      return;
    }
    if (!ui.modelMenu.hidden) {
      closeModelMenu();
      ui.modelPicker.focus();
      return;
    }
    if (currentView === "memory") {
      returnFromMemoryView();
      return;
    }
    if (ui.app.classList.contains("sidebar-open")) closeSidebar();
  });

  ui.developerButton.addEventListener("click", (event) => {
    const rect = ui.developerButton.getBoundingClientRect();
    const fromKeyboard = event.detail === 0 || (event.clientX === 0 && event.clientY === 0);
    const x = fromKeyboard ? rect.left + rect.width / 2 : event.clientX;
    const y = fromKeyboard ? rect.top + rect.height / 2 : event.clientY;
    const egg = document.createElement("span");
    egg.className = "ge-egg";
    egg.textContent = "哥";
    egg.style.left = `${x + Math.round(Math.random() * 30 - 15)}px`;
    egg.style.top = `${y + Math.round(Math.random() * 8 - 4)}px`;
    egg.style.setProperty("--rot", `${Math.round(Math.random() * 20 - 10)}deg`);
    ui.easterLayer.appendChild(egg);
    egg.addEventListener("animationend", () => egg.remove());
    const count = (Number(ui.easterCountNum.textContent) || 0) + 1;
    ui.easterCount.hidden = false;
    ui.easterCountNum.textContent = String(count);
  });

  window.addEventListener("pagehide", () => {
    if (state) void persistNow();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && state) void persistNow();
  });

  window.XiwoHandleBack = () => {
    if (!state) return false;
    if (ui.conversationRenameDialog.open) {
      closeRenameDialog();
      return true;
    }
    if (ui.conversationDeleteDialog.open) {
      closeDeleteDialog();
      return true;
    }
    if (ui.conversationActionsDialog.open) {
      closeConversationActions();
      return true;
    }
    if (ui.archiveDialog.open) {
      closeArchiveDialog();
      return true;
    }
    if (ui.app.classList.contains("sidebar-open")) {
      closeSidebar();
      return true;
    }
    if (currentView === "about") {
      returnToSettings();
      return true;
    }
    if (currentView === "memory") {
      returnFromMemoryView();
      return true;
    }
    if (currentView === "settings") {
      returnToConversation();
      return true;
    }
    return false;
  };

  /* ---------- Boot ---------- */

  async function init() {
    let saved = null;
    try {
      saved = await loadSavedState();
    } catch (error) {
      saved = null;
    }
    state = normalizeState(saved);
    draftControls = { effort: defaultEffortForMode(state.activeMode), tutorStyle: "guide" };

    ui.app.hidden = false;
    ui.appLoading.hidden = true;

    renderSidebar(false);
    renderMemories();
    renderAttachmentStrip();
    resetComposerInput();
    loadParentForm();
    loadUserPreferencesForm();
    initFeedbackCooldown();
    renderAppInfo();

    const firstRun = !state.settings.tutorKey.trim() && !state.settings.chatKey.trim();
    if (firstRun) {
      parentUnlocked = true;
      loadParentForm();
      syncParentUI();
      currentView = "settings";
      ui.conversationView.classList.remove("is-active");
      ui.aboutView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
      ui.settingsView.classList.add("is-active");
      ui.settingsScroll.scrollTop = 0;
      renderConversation({ forceScroll: true });
      updateSendButton();
    } else {
      parentUnlocked = false;
      syncParentUI();
      currentView = "conversation";
      ui.conversationView.classList.add("is-active");
      ui.settingsView.classList.remove("is-active");
      ui.aboutView.classList.remove("is-active");
    ui.memoryView.classList.remove("is-active");
      renderConversation({ forceScroll: true });
      updateSendButton();
    }

    scheduleSave(false);
    reportPromptSnapshotIfChanged();
    if (window.XIWO_TELEMETRY) {
      window.XIWO_TELEMETRY.ready({ firstRun, mode: state.activeMode });
    }
  }

  void init();
})();
