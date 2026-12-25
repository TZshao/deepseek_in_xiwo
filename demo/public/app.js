(() => {
  "use strict";

  const MODEL_INFO = {
    flash: { name: "DeepSeek V4.1 Flash", short: "V4.1 Flash" },
    pro: { name: "DeepSeek V4 Pro", short: "V4 Pro" }
  };

  const RANGE_IMAGE = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="420" viewBox="0 0 720 420">
      <rect width="720" height="420" fill="#eceae4"/>
      <rect x="36" y="28" width="648" height="364" rx="8" fill="#ffffff" stroke="#d6d2c9"/>
      <text x="72" y="88" fill="#171a20" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="24" font-weight="600">例 3</text>
      <text x="72" y="138" fill="#171a20" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="26">求函数 y = x + √(1 − x) 的值域。</text>
      <text x="72" y="184" fill="#6d737b" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="21">换元之后，别忘了新变量的范围。</text>
      <path d="M72 222 H648" stroke="#e3e0d9"/>
      <text x="72" y="274" fill="#40454c" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="22">设 t = √(1 − x) ≥ 0，则 x = 1 − t²。</text>
      <text x="72" y="320" fill="#40454c" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="22">y = 1 − t² + t = −(t − 1/2)² + 5/4</text>
    </svg>`
  );

  const conversations = {
    chat: [
      {
        id: "weekend",
        title: "周末的安排",
        time: "今天",
        messages: [
          { role: "assistant", text: "嗨，来啦。最近学校里有什么好玩的事吗？之前你说下周有物理小测，准备得怎么样了？" },
          { role: "user", text: "还行吧，就是有点紧张。" },
          { role: "assistant", text: "紧张挺正常的，说明你在意这件事。要不要先说说最担心哪一类题？说完我们再决定今晚是先休息，还是只复习 20 分钟。" }
        ]
      },
      {
        id: "tired",
        title: "最近有点累",
        time: "昨天",
        messages: [
          { role: "user", text: "今天不太想说话。" },
          { role: "assistant", text: "那就不急着说。你可以只回我一个句号，或者告诉我现在更想安静一会儿，还是想有人陪着。" }
        ]
      },
      {
        id: "contest",
        title: "关于物理竞赛",
        time: "周二",
        messages: [
          { role: "assistant", text: "上次你提到物理竞赛，我后来想到一个挺有意思的问题：同样高度的过山车，轨道形状不同，到达底部的速度却一样吗？想不想聊聊？" },
          { role: "user", text: "想，但怕又算错。" },
          { role: "assistant", text: "那我们先不算。只猜一句：下滑过程中，能量有没有被“藏”起来？猜错也没关系，我们再慢慢看。" }
        ]
      },
      {
        id: "blue-sky",
        title: "为什么天空是蓝的",
        time: "周一",
        messages: [
          { role: "user", text: "为什么天空是蓝的，不是紫色的？" },
          { role: "assistant", text: "好问题。先想一个画面：阳光穿过空气时，是红光更容易被“撞散”，还是蓝紫光？等你猜完，我从瑞利散射接着讲。" }
        ]
      }
    ],
    tutor: [
      {
        id: "taylor",
        title: "数-泰勒展开应用",
        time: "今天",
        sample: true,
        problem: "老师，sin x 在 x=0 的泰勒展开，为什么写到 x³ 时，下一项是 +x⁵/120？我一直记不住符号。",
        hints: [
          "先别急着背符号。把 `sin x` 的导数按顺序排一排：\n\n`sin x → cos x → −sin x → −cos x → sin x`\n\n想一想：在 `x = 0` 处，这四个函数的值分别是多少？哪几项会留下来？",
          "把它们在 `x = 0` 的值写出来：`0、1、0、−1、0、1……`\n\n只有导数不为 0 的项才会出现。因为阶数从 0 开始数，留下的是 1、3、5、7 这些奇数次项。",
          "再看泰勒公式的第 n 项系数：`f⁽ⁿ⁾(0) / n!`。\n\n• n = 1：`1 / 1! = 1`\n• n = 3：`−1 / 3! = −1/6`\n• n = 5：`1 / 5! = +1/120`\n\n所以下一项自然是 `+x⁵/120`。现在再看符号，是不是和导数的正负对上了？"
        ],
        hintLevel: 1,
        answerShown: false,
        extra: [],
        reasoning: [
          "用户卡在 x⁵ 项的符号。先把 sin x 的导数按 sin、cos、−sin、−cos 排一遍，再看 x=0 的取值。先不直接给展开式，留出一步让她自己判断。",
          "她已经知道非零项是关键。下一步把奇数阶导数和阶乘对应起来：1、3、5 对应 1!、3!、5!。检查符号：+、−、+。",
          "把 n=5 单独算一遍：f⁽⁵⁾(0)=1，5!=120。再用 x=0.2 做一次数值核对，确认符号和阶乘没有写错。"
        ],
        answer: {
          reasoning: "把推导拆成导数、非零项、阶乘系数和符号四步。关键是 x=0 处偶数阶导数为 0，以及分母是阶乘而不是 2n+1。最后用 x=0.2 做数值核对。",
          conclusion: "`sin x = x − x³/3! + x⁵/5! − x⁷/7! + ⋯`\n下一项是 `+x⁵/5! = +x⁵/120`。",
          steps: [
            { title: "写出泰勒公式：", body: "`f(x) = Σ f⁽ⁿ⁾(0) / n! · xⁿ`，求和从 n = 0 开始。" },
            { title: "按顺序求导：", body: "`sin x → cos x → −sin x → −cos x → sin x → ⋯`，导数的周期是 4。" },
            { title: "只留下非零项：", body: "在 x = 0 处，四个值依次是 0、1、0、−1。偶数阶导数都是 0，只有奇数次项留下来。" },
            { title: "代进对应阶乘：", body: "x 项：1/1! = 1；x³ 项：−1/3! = −1/6；x⁵ 项：+1/5! = +1/120。符号每跨两项变一次。" }
          ],
          knowledge: [
            { tag: "泰勒公式", formula: "f(x) = Σ f⁽ⁿ⁾(0)/n! · xⁿ" },
            { tag: "阶乘", formula: "n! = 1 × 2 × ⋯ × n，例如 5! = 120" },
            { tag: "奇偶性", formula: "sin x 是奇函数，展开式只含奇数次项" }
          ],
          pitfall: "分母是阶乘 n!，不是 2n+1；符号也不是每一项都交替，而是每两项才变一次。",
          verify: {
            title: "布局示意 · 3 项",
            text: "正式版由服务端数学工具验算后，把结果放在这里。布局示意：x = 0.2 时，三阶近似 0.1986667，与 sin(0.2) ≈ 0.1986693 的误差约 0.0000027。"
          }
        }
      },
      {
        id: "momentum",
        title: "物-动量守恒判断",
        time: "昨天",
        sample: true,
        problem: "质量 2 kg 的小车以 3 m/s 向右运动，撞上静止的 1 kg 小车，碰后粘在一起。速度是多少？为什么不能用动能守恒？",
        hints: [
          "先判断碰撞过程能不能用动量守恒：水平方向有没有外力？系统总动量碰前是多少？",
          "碰前总动量 `m₁v₁ + m₂v₂ = 2×3 + 1×0 = 6 kg·m/s`；粘在一起后质量是 3 kg。用 `p前 = p后` 算算看。"
        ],
        hintLevel: 1,
        answerShown: false,
        extra: [],
        reasoning: [
          "先圈出关键词：向右、碰后粘在一起、光滑水平面。要求速度，先判断能否用动量守恒。"
        ],
        answer: {
          reasoning: "先定正方向，用动量守恒求共同速度，再单独算动能，说明完全非弹性碰撞的动能损失。",
          conclusion: "`v共 = 2 m/s`，方向向右；碰撞过程中动能不守恒。",
          steps: [
            { title: "先定正方向：", body: "取向右为正。碰前总动量 p前 = m₁v₁ + m₂v₂ = 2×3 + 1×0 = 6 kg·m/s。" },
            { title: "判断动量守恒：", body: "水平面光滑时，系统水平方向不受外力，所以碰撞过程动量守恒。" },
            { title: "求共同速度：", body: "碰后粘在一起：p后 = (m₁ + m₂)v共，所以 v共 = 6 ÷ 3 = 2 m/s，方向向右。" },
            { title: "对比动能：", body: "碰前 Ek = 1/2×2×3² = 9 J；碰后 Ek = 1/2×3×2² = 6 J，损失 3 J。完全非弹性碰撞不能用动能守恒。" }
          ],
          knowledge: [
            { tag: "动量守恒", formula: "p前 = p后（先规定正方向）" },
            { tag: "完全非弹性碰撞", formula: "碰后共速，动能损失最大" },
            { tag: "动能", formula: "Ek = 1/2 mv²" }
          ],
          pitfall: "动量守恒看的是合外力是否为零，不是看动能是否守恒；方向要写进答案里。",
          verify: {
            title: "布局示意 · 数值核对",
            text: "正式版可把代入和求解交给服务端工具：2×3 = 6，且 (2+1)×2 = 6；碰撞前后动量相等。"
          }
        }
      },
      {
        id: "equilibrium",
        title: "化-平衡常数计算",
        time: "周二",
        sample: true,
        problem: "合成氨 N₂ + 3H₂ ⇌ 2NH₃ 达到平衡后，增大压强，平衡一定正向移动吗？",
        hints: [
          "先数一数反应前后的气体分子数：左边 1 + 3 = 4，右边 2。增大压强时，平衡会往气体分子数更少的一边移动吗？",
          "先别急着答“会”。再检查前提：这里的“增大压强”是缩小体积，还是恒容下充入惰性气体？这两种情况一样吗？"
        ],
        hintLevel: 1,
        answerShown: false,
        extra: [],
        reasoning: [
          "先抓住“一定”这个词。题目没有说明压强是怎样增大的，所以要分类讨论。"
        ],
        answer: {
          reasoning: "先数气体分子数，再区分缩小体积和恒容充入惰性气体，最后说明平衡常数的影响。",
          conclusion: "缩小体积增大压强，平衡正向移动；恒容下充入惰性气体，平衡不移动。",
          steps: [
            { title: "数气体分子数：", body: "N₂ + 3H₂ ⇌ 2NH₃：反应物共 4 mol 气体，生成物 2 mol 气体。" },
            { title: "看压强怎么变：", body: "若缩小容器体积，总压增大，平衡向气体分子数更少的方向（正向）移动。" },
            { title: "区分恒容充惰气：", body: "恒容充入不参与反应的惰性气体：总压变大，但各反应物的分压不变，平衡不移动，平衡常数也不变。" }
          ],
          knowledge: [
            { tag: "勒夏特列原理", formula: "平衡向减弱这种改变的方向移动" },
            { tag: "分压", formula: "pᵢ = xᵢ · p总（恒容充惰气时 xᵢ 不变）" },
            { tag: "平衡常数", formula: "K 只随温度改变，不随压强改变" }
          ],
          pitfall: "“增大压强”不等于“正向移动”：恒容充入不参与反应的惰性气体，总压变大，但平衡不移动。"
        }
      },
      {
        id: "range",
        title: "数-函数值域求法",
        time: "12月20日",
        sample: true,
        problem: "老师，这题换元之后，为什么还要专门写 t≥0？",
        problemAttachments: [
          { id: "sample-range-image", name: "题目截图.png", type: "image/png", size: 128000, isImage: true, url: RANGE_IMAGE }
        ],
        hints: [
          "因为根号本身只取非负值。换元不只是把式子变短，还要把新变量的范围一起写下来。",
          "令 `t = √(1−x) ≥ 0`，则 `x = 1 − t²`。代回原式，y 变成了关于 t 的什么函数？"
        ],
        hintLevel: 1,
        answerShown: false,
        extra: [],
        reasoning: [
          "她给了题目图片并问换元后的范围。先指出根式的值域，再把 t 的范围和二次函数的定义域联系起来。"
        ],
        answer: {
          reasoning: "先写新变量 t≥0，再把原式写成 t 的二次函数，在限制范围内求最值。",
          conclusion: "值域是 `(−∞, 5/4]`；最大值在 `t = 1/2` 时取得。",
          steps: [
            { title: "设新变量：", body: "令 t = √(1−x)。因为根号非负，所以 t ≥ 0。" },
            { title: "反解 x：", body: "由 t² = 1 − x，得 x = 1 − t²。" },
            { title: "代入原式：", body: "y = 1 − t² + t = −(t − 1/2)² + 5/4。" },
            { title: "在 t≥0 上求值域：", body: "开口向下，顶点 t = 1/2 在范围内，最大值为 5/4；t→+∞ 时 y→−∞。所以值域是 (−∞, 5/4]。" }
          ],
          knowledge: [
            { tag: "换元法", formula: "换式子的同时，必须换新变量的范围" },
            { tag: "二次函数最值", formula: "y = −(t − 1/2)² + 5/4" },
            { tag: "根式", formula: "√(1−x) ≥ 0" }
          ],
          pitfall: "只换式子、不换定义域，就会漏掉 t ≥ 0，可能把顶点误判成取不到。",
          verify: {
            title: "布局示意 · 数值核对",
            text: "正式版可交给服务端工具检查：t = 1/2 时 x = 3/4，y = 3/4 + 1/2 = 5/4；当 t = 2 时 y = −1，说明值域没有下界。"
          }
        }
      }
    ]
  };

  conversations.tutor.forEach((conversation) => {
    if (conversation.sample) conversation.exchanges = [];
  });

  const state = {
    mode: "tutor",
    view: "conversation",
    activeIds: { chat: "weekend", tutor: "taylor" },
    model: "flash",
    parentUnlocked: false,
    savedSettingsScroll: 0,
    newConversationCounter: 0,
    eggCount: 0,
    pending: null,
    pendingTimer: null,
    attachments: [],
    attachmentSeq: 0,
    memories: [
      { id: "mem-1", text: "最近在学导数应用和泰勒展开；对三角函数的求导顺序还不太熟。" },
      { id: "mem-2", text: "下周三有物理小测，最近睡得有点晚，提到考试会紧张。" },
      { id: "mem-3", text: "喜欢用“先猜再验证”的方式理解物理题，不喜欢被直接塞公式。" },
      { id: "mem-4", text: "物理竞赛准备中，动量守恒和能量守恒的综合题容易混。" },
      { id: "mem-5", text: "英语虚拟语气刚复习过，If I were you 这类固定说法记得比较牢。" },
      { id: "mem-6", text: "班里最近在准备元旦活动，她被安排和同学一起做板报。" },
      { id: "mem-7", text: "提到下午第四节课容易犯困，晚上做题效率比白天高。" },
      { id: "mem-8", text: "希望能先自己想，卡住时再要一点提示，不喜欢被追问成绩。" },
      { id: "mem-9", text: "化学平衡常数计算还要再练，尤其是压强改变时对平衡移动的判断。" },
      { id: "mem-10", text: "最好的朋友叫小然，两个人最近在准备同一个物理小组作业。" }
    ]
  };

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const ui = {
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
    quickReplies: $("#quickReplies"),
    attachmentStrip: $("#attachmentStrip"),
    composerInput: $("#composerInput"),
    sendButton: $("#sendButton"),
    attachButton: $("#attachButton"),
    attachMenu: $("#attachMenu"),
    cameraInput: $("#cameraInput"),
    fileInput: $("#fileInput"),
    settingsBack: $("#settingsBack"),
    settingsScroll: $("#settingsScroll"),
    modelPicker: $("#modelPicker"),
    modelMenu: $("#modelMenu"),
    modelValue: $("#modelValue"),
    refreshModels: $("#refreshModels"),
    webSearchToggle: $("#webSearchToggle"),
    memoryList: $("#memoryList"),
    emptyMemory: $("#emptyMemory"),
    openMemory: $("#openMemory"),
    memoryDialog: $("#memoryDialog"),
    memoryDialogClose: $("#memoryDialogClose"),
    openAbout: $("#openAbout"),
    parentCard: $("#parentCard"),
    parentGate: $("#parentGate"),
    parentGateState: $("#parentGateState"),
    parentGateIcon: $("#parentGateIcon"),
    unlockForm: $("#unlockForm"),
    parentPin: $("#parentPin"),
    pinError: $("#pinError"),
    parentPanel: $("#parentPanel"),
    lockAgain: $("#lockAgain"),
    tutorKey: $("#tutorKey"),
    chatKey: $("#chatKey"),
    tutorPrompt: $("#tutorPrompt"),
    chatPrompt: $("#chatPrompt"),
    systemPromptPreview: $("#systemPromptPreview"),
    saveParent: $("#saveParent"),
    aboutBack: $("#aboutBack"),
    aboutBackBottom: $("#aboutBackBottom"),
    aboutScroll: $(".about-scroll", $("#aboutView")),
    developerButton: $("#developerButton"),
    easterCount: $("#easterCount"),
    easterCountNum: $("#easterCountNum"),
    easterLayer: $("#easterLayer"),
    toast: $("#toast"),
    liveRegion: $("#liveRegion")
  };

  let toastTimer = null;
  let liveTimer = null;
  let refreshTimer = null;

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function formatInline(value) {
    const escaped = escapeHtml(value);
    return escaped
      .replace(/`([^`]+)`/g, '<span class="math-inline">$1</span>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong class="strong">$1</strong>')
      .replace(/\n/g, "<br>");
  }

  function formatRichText(value) {
    return String(value == null ? "" : value)
      .split(/\n{2,}/)
      .map((block) => `<p>${formatInline(block.trim())}</p>`)
      .join("");
  }

  function shorten(value, maxLength) {
    const clean = String(value).replace(/\s+/g, " ").trim();
    return clean.length > maxLength ? clean.slice(0, maxLength) + "…" : clean;
  }

  function firstLine(value) {
    const clean = String(value || "").trim();
    const index = clean.indexOf("\n");
    return shorten((index === -1 ? clean : clean.slice(0, index)).replace(/[`*]/g, ""), 48);
  }

  function formatBytes(bytes) {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function fileExtension(name) {
    const match = String(name || "").match(/\.([A-Za-z0-9]+)$/);
    return match ? match[1].toUpperCase() : "文件";
  }

  function fileMeta(attachment) {
    return [fileExtension(attachment.name), formatBytes(attachment.size)].filter(Boolean).join(" · ");
  }

  function isImageFile(file) {
    return (file.type && file.type.indexOf("image/") === 0) || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name || "");
  }

  function getActiveConversation() {
    const list = conversations[state.mode];
    const activeId = state.activeIds[state.mode];
    return list.find((item) => item.id === activeId) || list[0];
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
    }, 2400);
  }

  /* ---------- Sidebar / navigation ---------- */

  function renderSidebar(animateList) {
    const isChat = state.mode === "chat";
    ui.modeSwitch.dataset.mode = state.mode;
    ui.tabChat.setAttribute("aria-selected", String(isChat));
    ui.tabTutor.setAttribute("aria-selected", String(!isChat));
    ui.tabChat.tabIndex = isChat ? 0 : -1;
    ui.tabTutor.tabIndex = isChat ? -1 : 0;
    renderConversationList(animateList);
  }

  function renderConversationList(animateList) {
    const currentList = conversations[state.mode];
    const activeId = state.activeIds[state.mode];
    ui.conversationList.innerHTML = currentList.map((conversation) => {
      const isActive = conversation.id === activeId;
      return (
        `<button type="button" class="convo${isActive ? " is-active" : ""}"` +
        ` data-conversation-id="${escapeHtml(conversation.id)}" role="tab" aria-selected="${isActive}" tabindex="${isActive ? 0 : -1}">` +
        `<span class="convo__title">${escapeHtml(conversation.title)}</span>` +
        `<span class="convo__time">${escapeHtml(conversation.time)}</span>` +
        `</button>`
      );
    }).join("");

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

  function activateView(name) {
    state.view = name;
    ui.conversationView.classList.toggle("is-active", name === "conversation");
    ui.settingsView.classList.toggle("is-active", name === "settings");
    ui.aboutView.classList.toggle("is-active", name === "about");
    closePopovers();
    closeSidebar();
  }

  function abortPending() {
    if (!state.pending) return false;
    if (state.pendingTimer) {
      window.clearTimeout(state.pendingTimer);
      state.pendingTimer = null;
    }
    const pending = state.pending;
    state.pending = null;
    const conversation = conversations.tutor.find((item) => item.id === pending.conversationId);
    if (conversation && conversation.exchanges) {
      const exchange = conversation.exchanges[pending.index];
      if (exchange && exchange.status === "pending") exchange.status = "interrupted";
    }
    return true;
  }

  function switchMode(nextMode) {
    abortPending();
    state.mode = nextMode;
    state.activeIds[nextMode] = state.activeIds[nextMode] || conversations[nextMode][0].id;
    clearAttachments(true);
    resetComposerInput();
    activateView("conversation");
    renderSidebar(true);
    renderConversation({ scroll: true, animateAll: true });
    updateSendButton();
  }

  function selectConversation(id) {
    const exists = conversations[state.mode].some((item) => item.id === id);
    if (!exists) return;
    abortPending();
    state.activeIds[state.mode] = id;
    clearAttachments(true);
    resetComposerInput();
    activateView("conversation");
    renderConversationList(false);
    renderConversation({ scroll: true, animateAll: true });
    updateSendButton();
    closeSidebar();
  }

  function createNewConversation() {
    abortPending();
    state.newConversationCounter += 1;
    const newConversation = {
      id: `new-${state.mode}-${state.newConversationCounter}`,
      title: "新对话",
      time: "刚刚",
      isNew: true,
      messages: []
    };
    conversations[state.mode].unshift(newConversation);
    state.activeIds[state.mode] = newConversation.id;
    clearAttachments(true);
    resetComposerInput();
    activateView("conversation");
    renderConversationList(true);
    renderConversation({ scroll: true });
    updateSendButton();
    closeSidebar();
    window.setTimeout(() => {
      if (window.innerWidth > 767) ui.composerInput.focus();
    }, 100);
  }

  /* ---------- Message rendering ---------- */

  function renderUserAttachments(attachments) {
    if (!attachments || !attachments.length) return "";
    const images = attachments.filter((attachment) => attachment.isImage && attachment.url);
    const files = attachments.filter((attachment) => !(attachment.isImage && attachment.url));
    let html = "";
    if (images.length) {
      html += '<div class="user-attachments">' + images.map((attachment) => {
        return `<img class="user-image" src="${escapeHtml(attachment.url)}" alt="${escapeHtml(attachment.name || "图片附件")}">`;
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

  function renderUserTurn(text, attachments) {
    const hasText = Boolean(text && String(text).trim());
    const hasAttachments = Boolean(attachments && attachments.length);
    if (!hasText && !hasAttachments) return "";
    return (
      `<div class="turn-user"><div class="user-stack">` +
      renderUserAttachments(attachments) +
      (hasText ? `<div class="user-bubble">${formatRichText(text)}</div>` : "") +
      `</div></div>`
    );
  }

  function renderAssistantText(text) {
    return `<div class="assistant-text">${formatRichText(text)}</div>`;
  }

  function renderStandardMessage(message) {
    if (message.role === "user") {
      return `<div class="turn-user"><div class="user-stack">${renderUserAttachments(message.attachments)}${message.text ? `<div class="user-bubble">${formatRichText(message.text)}</div>` : ""}</div></div>`;
    }
    return `<div class="turn-assistant">${renderAssistantText(message.text)}</div>`;
  }

  function renderProcessRow(title, preview, body, iconId, extraClass) {
    return (
      `<details class="process${extraClass ? " " + extraClass : ""}">` +
      `<summary>` +
      `<span class="process__icon" aria-hidden="true"><svg class="icon"><use href="#${iconId || "i-spark"}"></use></svg></span>` +
      `<span class="process__title">${escapeHtml(title)}</span>` +
      (preview ? `<span class="process__sep" aria-hidden="true"></span><span class="process__preview">${escapeHtml(preview)}</span>` : "") +
      `<svg class="icon process__chevron" aria-hidden="true"><use href="#i-chevron-right"></use></svg>` +
      `</summary>` +
      `<div class="process__body">${formatRichText(body)}</div>` +
      `</details>`
    );
  }

  function renderRunningProcess(label) {
    return (
      `<div class="process process--running" role="status">` +
      `<span class="process__icon" aria-hidden="true"><svg class="icon"><use href="#i-spark"></use></svg></span>` +
      `<span class="process__shimmer">${escapeHtml(label || "正在思考…")}</span>` +
      `</div>`
    );
  }

  function renderHintMessage(conversation, index) {
    const reasoning = (conversation.reasoning && conversation.reasoning[index]) || "先不直接给答案，找到下一步最有用的线索。";
    return (
      `<div class="turn-assistant">` +
      renderProcessRow("已思考", firstLine(reasoning), reasoning) +
      renderAssistantText(conversation.hints[index]) +
      `</div>`
    );
  }

  function renderAnswer(conversation) {
    const answer = conversation.answer;
    if (!answer) return "";
    const reasoning = answer.reasoning || "整理完整解法，检查关键公式与易错点。";
    const steps = answer.steps.map((step) => {
      return `<li><strong>${escapeHtml(step.title)}</strong>${formatInline(step.body)}</li>`;
    }).join("");
    const knowledge = answer.knowledge.map((item) => {
      return `<li><span class="knowledge-label">${escapeHtml(item.tag)}：</span>${formatInline(item.formula)}</li>`;
    }).join("");

    let html = `<div class="turn-assistant">`;
    html += renderProcessRow("已思考", firstLine(reasoning), reasoning);
    if (answer.verify) {
      html += renderProcessRow("已验算", answer.verify.title || "布局示意", answer.verify.text, "i-shield", "process--tool");
    }
    html +=
      `<div class="assistant-text">` +
      `<p class="answer-lead">${formatInline(answer.conclusion)}</p>` +
      `<h3>解题步骤</h3><ol>${steps}</ol>` +
      `<h3>知识点与公式</h3><ul class="knowledge-list">${knowledge}</ul>` +
      `<blockquote><strong>易错点：</strong>${formatInline(answer.pitfall)}</blockquote>` +
      `</div>`;
    return html;
  }

  function renderEmptyState(mode) {
    const isChat = mode === "chat";
    const suggestions = isChat
      ? ["今天学校怎么样", "最近有点累", "为什么天空是蓝的？"]
      : ["先别给答案，我想自己试", "从第一步开始提示", "先帮我读懂题目"];
    return (
      `<div class="empty">` +
      `<h2>${isChat ? "今天想聊点什么？" : "把卡住的地方拿出来"}</h2>` +
      `<p>${isChat ? "输入消息，或者从下面的问题开始。" : "输入题目，也可以添加图片 / 文件。"}</p>` +
      `<div class="empty__suggestions">` +
      suggestions.map((text) => `<button type="button" class="empty__suggestion" data-suggestion="${escapeHtml(text)}">${escapeHtml(text)}</button>`).join("") +
      `</div></div>`
    );
  }

  function renderConversation(options) {
    const settings = options || {};
    const conversation = getActiveConversation();
    if (!conversation) return;

    ui.conversationTitle.textContent = conversation.title;
    ui.composerInput.placeholder = state.mode === "chat"
      ? "输入消息"
      : "把题目打在这里，或添加图片 / 文件";

    let body = "";

    if (state.mode === "chat") {
      if (!conversation.messages.length) {
        body = renderEmptyState("chat");
      } else {
        body = conversation.messages.map(renderStandardMessage).join("");
      }
    } else if (conversation.sample) {
      body = renderUserTurn(conversation.problem, conversation.problemAttachments);
      body += renderHintMessage(conversation, 0);

      (conversation.exchanges || []).forEach((exchange) => {
        body += renderUserTurn(exchange.text, exchange.attachments);
        if (exchange.status === "pending") {
          const label = exchange.kind === "reveal-answer" ? "正在验算并整理讲解…" : "正在思考…";
          body += `<div class="turn-assistant">${renderRunningProcess(label)}</div>`;
        } else if (exchange.status === "interrupted") {
          body += `<div class="turn-assistant"><span class="stopped-label">已停止</span></div>`;
        } else if (exchange.kind === "more-hint") {
          if (exchange.hintIndex < conversation.hints.length) {
            body += renderHintMessage(conversation, exchange.hintIndex);
          }
        } else if (exchange.kind === "reveal-answer") {
          body += renderAnswer(conversation);
        } else {
          body += `<div class="turn-assistant">${renderAssistantText(exchange.reply || "")}</div>`;
        }
      });
    } else if (!conversation.messages.length) {
      body = renderEmptyState("tutor");
    } else {
      body = conversation.messages.map(renderStandardMessage).join("");
    }

    const isEmpty = !conversation.sample && !(conversation.messages && conversation.messages.length);
    ui.messages.innerHTML = `<div class="messages__inner${isEmpty ? " is-empty" : ""}">${body}</div>`;
    renderQuickReplies();

    if (settings.animateAll) {
      $$(".messages__inner > *", ui.messages).forEach((node) => node.classList.add("is-entering"));
    } else if (settings.enterLast) {
      const nodes = $$(".messages__inner > *", ui.messages);
      if (nodes.length) nodes[nodes.length - 1].classList.add("is-entering");
      if (nodes.length > 1 && nodes[nodes.length - 2].classList.contains("turn-user")) {
        nodes[nodes.length - 2].classList.add("is-entering");
      }
    }

    if (settings.scroll) {
      window.requestAnimationFrame(() => {
        ui.messages.scrollTop = ui.messages.scrollHeight;
      });
    }
  }

  /* ---------- 快速追问：作为用户消息发出，正文内显示思考状态 ---------- */

  function detectQuickIntent(text) {
    if (!text) return null;
    const clean = String(text).replace(/[\s，。,.!！?？、]/g, "");
    if (clean === "再提示一下" || clean === "再提示" || clean === "继续提示" || clean === "提示一下") {
      return "more-hint";
    }
    if (clean === "给我参考答案" || clean === "参考答案" || clean === "直接告诉答案" || clean === "直接给答案" || clean === "告诉我答案") {
      return "reveal-answer";
    }
    return null;
  }

  function renderQuickReplies() {
    const conversation = getActiveConversation();
    const visible = Boolean(
      conversation &&
      state.mode === "tutor" &&
      conversation.sample &&
      state.view === "conversation" &&
      !conversation.answerShown &&
      !state.pending
    );
    if (!visible) {
      ui.quickReplies.hidden = true;
      ui.quickReplies.innerHTML = "";
      return;
    }

    let html = "";
    if (conversation.hintLevel < conversation.hints.length) {
      html += '<button type="button" class="quick-reply" data-quick-reply="more-hint">再提示一下</button>';
    }
    html += '<button type="button" class="quick-reply" data-quick-reply="reveal-answer">给我参考答案</button>';
    ui.quickReplies.innerHTML = html;
    ui.quickReplies.hidden = false;
  }

  function beginPendingReply(conversation, exchangeIndex) {
    state.pending = { conversationId: conversation.id, index: exchangeIndex };
    state.pendingTimer = window.setTimeout(completePendingReply, 850);
  }

  function completePendingReply() {
    const pending = state.pending;
    if (!pending) return;
    state.pending = null;
    state.pendingTimer = null;
    const conversation = conversations.tutor.find((item) => item.id === pending.conversationId);
    if (!conversation || !conversation.exchanges) return;
    const exchange = conversation.exchanges[pending.index];
    if (!exchange || exchange.status !== "pending") return;

    exchange.status = "done";
    if (exchange.kind === "more-hint") {
      conversation.hintLevel = Math.max(
        conversation.hintLevel,
        Math.min(exchange.hintIndex + 1, conversation.hints.length)
      );
      announce(`已展开提示 ${conversation.hintLevel} / ${conversation.hints.length}`);
    } else if (exchange.kind === "reveal-answer") {
      conversation.answerShown = true;
      announce("已展开完整讲解");
    }
    conversation.time = "刚刚";

    if (state.view === "conversation" && state.mode === "tutor" && getActiveConversation().id === pending.conversationId) {
      renderConversationList(false);
      renderConversation({ scroll: true, enterLast: true });
    }
  }

  /* ---------- Composer / attachments ---------- */

  function updateSendButton() {
    ui.sendButton.disabled = !(ui.composerInput.value.trim() || state.attachments.length);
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

  function revokeAttachment(attachment) {
    if (attachment && attachment.url && attachment.url.indexOf("blob:") === 0) {
      URL.revokeObjectURL(attachment.url);
    }
  }

  function clearAttachments(shouldRevoke) {
    if (shouldRevoke) state.attachments.forEach(revokeAttachment);
    state.attachments = [];
    renderAttachmentStrip();
  }

  function renderAttachmentStrip() {
    ui.attachmentStrip.hidden = state.attachments.length === 0;
    ui.attachmentStrip.innerHTML = state.attachments.map((attachment) => {
      const preview = attachment.isImage && attachment.url
        ? `<img src="${escapeHtml(attachment.url)}" alt="">`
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

  function addFiles(fileList, fromCamera) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    files.forEach((file) => {
      state.attachmentSeq += 1;
      const image = isImageFile(file);
      let url = null;
      if (image) {
        try {
          url = URL.createObjectURL(file);
        } catch (error) {
          url = null;
        }
      }
      const fromCameraName = image ? `相机照片 ${state.attachmentSeq}.jpg` : "文件";
      state.attachments.push({
        id: `attachment-${state.attachmentSeq}`,
        name: fromCamera ? fromCameraName : (file.name || "未命名文件"),
        type: file.type || "",
        size: file.size || 0,
        isImage: image,
        url
      });
    });
    closePopovers();
    renderAttachmentStrip();
    showToast(files.length === 1 ? "已添加附件" : `已添加 ${files.length} 个附件`);
    ui.composerInput.focus();
  }

  function openAttachMenu() {
    const willOpen = ui.attachMenu.hidden;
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

  function closeSettingsModelMenu() {
    ui.modelMenu.hidden = true;
    ui.modelPicker.setAttribute("aria-expanded", "false");
  }

  function closePopovers() {
    closeAttachMenu();
    closeSettingsModelMenu();
  }

  function submitComposer() {
    const text = ui.composerInput.value.trim();
    const attachments = state.attachments.slice();
    if (!text && !attachments.length) return;
    dispatchUserMessage(text, attachments);
    clearAttachments(false);
    resetComposerInput();
    ui.composerInput.focus();
  }

  function sendSuggestion(text) {
    const value = String(text || "").trim();
    if (!value) return;
    dispatchUserMessage(value, []);
  }

  function fixedReply(mode, hasAttachments) {
    if (hasAttachments) {
      return mode === "chat"
        ? "这是布局演示里的固定回复：已收到你发来的图片 / 文件，正式版会结合图片和文字一起回应。"
        : "这是布局演示里的固定回复：正式版会先识别图片 / 文件里的题目，再按“提示 → 再提示一下 → 参考答案”来辅导。";
    }
    return mode === "chat"
      ? "这是布局演示里的固定回复：正式版会结合前面聊过的事情，自然地接你的话。"
      : "这是布局演示里的固定回复：正式版会先看你卡在哪里，再按“提示 → 再提示一下 → 参考答案”接下去。";
  }

  function dispatchUserMessage(text, attachments) {
    const mode = state.mode;
    const conversation = getActiveConversation();
    if (!conversation) return;

    const hasAttachments = attachments && attachments.length > 0;
    const wasInterrupted = abortPending();

    if (mode === "tutor" && conversation.sample) {
      if (!Array.isArray(conversation.exchanges)) conversation.exchanges = [];
      const intent = hasAttachments ? null : detectQuickIntent(text);
      const reply = fixedReply(mode, hasAttachments);

      if (intent === "more-hint" && !conversation.answerShown && conversation.hintLevel < conversation.hints.length) {
        const index = conversation.exchanges.length;
        conversation.exchanges.push({
          kind: "more-hint",
          text,
          attachments: attachments || [],
          status: "pending",
          hintIndex: conversation.hintLevel
        });
        conversation.time = "刚刚";
        beginPendingReply(conversation, index);
        renderConversationList(false);
        renderConversation({ scroll: true, enterLast: true });
        return;
      }

      if (intent === "reveal-answer" && !conversation.answerShown) {
        const index = conversation.exchanges.length;
        conversation.exchanges.push({
          kind: "reveal-answer",
          text,
          attachments: attachments || [],
          status: "pending"
        });
        conversation.time = "刚刚";
        beginPendingReply(conversation, index);
        renderConversationList(false);
        renderConversation({ scroll: true, enterLast: true });
        return;
      }

      let finalReply = (wasInterrupted ? "已打断上一条回复，先看你刚发的消息。" : "") + reply;
      if (intent === "more-hint" && !conversation.answerShown && conversation.hintLevel >= conversation.hints.length) {
        finalReply = "关键提示已经给到这里了。先照着最后一条线索写一步；需要完整过程，可以输入“给我参考答案”。";
      }
      conversation.exchanges.push({
        kind: "message",
        text,
        attachments: attachments || [],
        status: "done",
        reply: finalReply
      });
      conversation.time = "刚刚";
      renderConversationList(false);
      renderConversation({ scroll: true, enterLast: true });
      updateSendButton();
      return;
    }

    const reply = (wasInterrupted ? "已打断上一条回复，先看你刚发的消息。" : "") + fixedReply(mode, hasAttachments);
    if (!Array.isArray(conversation.messages)) conversation.messages = [];
    conversation.messages.push({ role: "user", text, attachments: attachments || [] });
    conversation.messages.push({ role: "assistant", text: reply, demo: true });
    if (conversation.isNew) {
      conversation.title = mode === "chat"
        ? (text ? shorten(text, 14) : "图片 / 文件")
        : "辅导-新问题";
      conversation.isNew = false;
    }
    conversation.time = "刚刚";
    renderConversationList(false);
    renderConversation({ scroll: true, enterLast: true });
    updateSendButton();
  }

  /* ---------- Model selection ---------- */

  function renderModelOptions() {
    $$(".model-option").forEach((option) => {
      const selected = option.dataset.model === state.model;
      option.classList.toggle("is-selected", selected);
      if (option.hasAttribute("aria-checked")) option.setAttribute("aria-checked", String(selected));
    });
  }

  function applyModel(modelId, shouldAnnounce) {
    if (!MODEL_INFO[modelId]) return;
    state.model = modelId;
    ui.modelValue.textContent = MODEL_INFO[modelId].name;
    renderModelOptions();
    if (ui.systemPromptPreview) {
      ui.systemPromptPreview.textContent = `你是运行在希沃学习机上的辅导智能体，模型是 ${MODEL_INFO[modelId].name}，职责是辅导孩子作业和学习，或者陪伴聊天。`;
    }
    if (shouldAnnounce) {
      const notice = modelId === "pro"
        ? "已切换到 DeepSeek V4 Pro，用量价格更贵"
        : "已切换到 DeepSeek V4.1 Flash";
      showToast(notice);
      announce(notice);
    }
  }

  /* ---------- Settings / memories / parent gate ---------- */

  function renderMemories() {
    ui.memoryList.innerHTML = state.memories.map((memory) => {
      const shortText = shorten(memory.text, 22);
      return (
        `<div class="memory-row" data-memory-id="${escapeHtml(memory.id)}" data-confirming="false">` +
        `<div class="memory-row__text">${escapeHtml(memory.text)}</div>` +
        `<button type="button" class="memory-delete" data-memory-action="ask" aria-label="删除这条记忆：${escapeHtml(shortText)}" title="删除">` +
        `<svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg></button>` +
        `<div class="memory-confirm"><span>删除？</span>` +
        `<button type="button" data-memory-action="cancel">取消</button>` +
        `<button type="button" class="confirm-yes" data-memory-action="confirm">删除</button>` +
        `</div></div>`
      );
    }).join("");
    const hasMemories = state.memories.length > 0;
    ui.memoryList.hidden = !hasMemories;
    ui.emptyMemory.hidden = hasMemories;
  }

  function syncParentUI() {
    const unlocked = state.parentUnlocked;
    ui.parentPanel.hidden = !unlocked;
    ui.parentGate.setAttribute("aria-expanded", String(unlocked));
    ui.parentGateState.textContent = unlocked ? "已解锁" : "已锁定";
    const use = ui.parentGateIcon.querySelector("use");
    if (use) use.setAttribute("href", unlocked ? "#i-unlock" : "#i-lock");
    if (!unlocked) ui.unlockForm.hidden = true;
  }

  function lockParentSettings(shouldToast) {
    closeSettingsModelMenu();
    state.parentUnlocked = false;
    ui.unlockForm.hidden = true;
    ui.parentPin.value = "";
    ui.tutorKey.value = "";
    ui.chatKey.value = "";
    ui.pinError.hidden = true;
    syncParentUI();
    if (shouldToast) {
      showToast("已重新锁定家长设置");
      announce("家长设置已锁定");
    }
  }

  function openSettings(options) {
    const settings = options || {};
    if (state.view !== "settings") state.savedSettingsScroll = 0;
    activateView("settings");
    closePopovers();
    window.requestAnimationFrame(() => {
      if (settings.focusModel) {
        ui.settingsScroll.scrollTop = 0;
        const heading = $(".settings-section h2");
        if (heading) heading.scrollIntoView({ block: "start", behavior: "smooth" });
      } else {
        ui.settingsScroll.scrollTop = state.savedSettingsScroll || 0;
      }
    });
  }

  function returnToConversation() {
    activateView("conversation");
    renderConversationList(false);
    renderConversation({ scroll: true });
    updateSendButton();
  }

  function openAbout() {
    state.savedSettingsScroll = ui.settingsScroll.scrollTop;
    activateView("about");
    ui.aboutScroll.scrollTop = 0;
    announce("软件信息");
  }

  function returnToSettings() {
    activateView("settings");
    window.requestAnimationFrame(() => {
      ui.settingsScroll.scrollTop = state.savedSettingsScroll || 0;
    });
  }

  /* ---------- Mobile sidebar ---------- */

  function openSidebar() {
    ui.app.classList.add("sidebar-open");
    ui.conversationMenu.setAttribute("aria-expanded", "true");
  }

  function closeSidebar() {
    ui.app.classList.remove("sidebar-open");
    ui.conversationMenu.setAttribute("aria-expanded", "false");
  }

  /* ---------- Event bindings ---------- */

  ui.tabChat.addEventListener("click", () => switchMode("chat"));
  ui.tabTutor.addEventListener("click", () => switchMode("tutor"));
  ui.modeSwitch.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const nextMode = state.mode === "chat" ? "tutor" : "chat";
    switchMode(nextMode);
    (nextMode === "chat" ? ui.tabChat : ui.tabTutor).focus();
  });

  ui.conversationList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-conversation-id]");
    if (!button) return;
    selectConversation(button.dataset.conversationId);
  });

  ui.newChat.addEventListener("click", createNewConversation);
  ui.openSettings.addEventListener("click", () => openSettings());
  ui.settingsBack.addEventListener("click", returnToConversation);
  ui.openAbout.addEventListener("click", openAbout);
  ui.aboutBack.addEventListener("click", returnToSettings);
  ui.aboutBackBottom.addEventListener("click", returnToSettings);

  ui.messages.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (Object.prototype.hasOwnProperty.call(button.dataset, "suggestion")) {
      sendSuggestion(button.dataset.suggestion);
    }
  });

  ui.quickReplies.addEventListener("click", (event) => {
    const button = event.target.closest("[data-quick-reply]");
    if (!button) return;
    const text = button.dataset.quickReply === "more-hint" ? "再提示一下" : "给我参考答案";
    dispatchUserMessage(text, []);
  });

  ui.composer.addEventListener("submit", (event) => {
    event.preventDefault();
    submitComposer();
  });

  ui.composerInput.addEventListener("input", () => {
    autoGrowComposer();
    updateSendButton();
  });

  ui.composerInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submitComposer();
    }
  });

  ui.attachButton.addEventListener("click", openAttachMenu);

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
    addFiles(ui.cameraInput.files, true);
    ui.cameraInput.value = "";
  });

  ui.fileInput.addEventListener("change", () => {
    addFiles(ui.fileInput.files, false);
    ui.fileInput.value = "";
  });

  ui.attachmentStrip.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-attachment]");
    if (!button) return;
    const index = state.attachments.findIndex((item) => item.id === button.dataset.removeAttachment);
    if (index === -1) return;
    revokeAttachment(state.attachments[index]);
    state.attachments.splice(index, 1);
    renderAttachmentStrip();
    ui.composerInput.focus();
  });

  ui.settingsScroll.addEventListener("scroll", () => {
    if (state.view === "settings") state.savedSettingsScroll = ui.settingsScroll.scrollTop;
  }, { passive: true });

  ui.modelPicker.addEventListener("click", () => {
    const willOpen = ui.modelMenu.hidden;
    closeAttachMenu();
    ui.modelMenu.hidden = !willOpen;
    ui.modelPicker.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) {
      const selectedOption = $(".model-option.is-selected", ui.modelMenu);
      if (selectedOption) selectedOption.focus();
    }
  });

  ui.modelMenu.addEventListener("click", (event) => {
    const option = event.target.closest(".model-option");
    if (option) {
      applyModel(option.dataset.model, true);
      closeSettingsModelMenu();
      ui.modelPicker.focus();
      return;
    }

    if (event.target.closest("#refreshModels")) {
      if (ui.refreshModels.disabled) return;
      ui.refreshModels.disabled = true;
      ui.refreshModels.classList.add("is-spinning");
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        ui.refreshModels.disabled = false;
        ui.refreshModels.classList.remove("is-spinning");
        showToast("模型列表已刷新");
        announce("模型列表已刷新");
      }, 650);
    }
  });

  document.addEventListener("click", (event) => {
    if (!ui.attachMenu.hidden && !ui.attachMenu.contains(event.target) && !ui.attachButton.contains(event.target)) {
      closeAttachMenu();
    }
    if (!ui.modelMenu.hidden && !ui.modelMenu.contains(event.target) && !ui.modelPicker.contains(event.target)) {
      closeSettingsModelMenu();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!ui.attachMenu.hidden) {
      closeAttachMenu();
      ui.attachButton.focus();
      return;
    }
    if (!ui.modelMenu.hidden) {
      closeSettingsModelMenu();
      ui.modelPicker.focus();
      return;
    }
    if (ui.app.classList.contains("sidebar-open")) closeSidebar();
  });

  ui.webSearchToggle.addEventListener("change", () => {
    showToast(ui.webSearchToggle.checked ? "联网查询已开启" : "联网查询已关闭");
  });

  ui.openMemory.addEventListener("click", () => {
    renderMemories();
    if (typeof ui.memoryDialog.showModal === "function") {
      ui.memoryDialog.showModal();
    } else {
      ui.memoryDialog.setAttribute("open", "");
    }
  });

  ui.memoryDialogClose.addEventListener("click", () => {
    ui.memoryDialog.close();
  });

  ui.memoryDialog.addEventListener("click", (event) => {
    if (event.target === ui.memoryDialog) ui.memoryDialog.close();
  });

  ui.memoryDialog.addEventListener("close", () => {
    ui.openMemory.focus();
  });

  ui.memoryList.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-memory-action]");
    if (!actionButton) return;
    const row = actionButton.closest(".memory-row");
    if (!row) return;
    const memoryId = row.dataset.memoryId;
    const action = actionButton.dataset.memoryAction;

    if (action === "ask") {
      row.dataset.confirming = "true";
      const yesButton = $(".confirm-yes", row);
      if (yesButton) yesButton.focus();
    } else if (action === "cancel") {
      row.dataset.confirming = "false";
      const deleteButton = $(".memory-delete", row);
      if (deleteButton) deleteButton.focus();
    } else if (action === "confirm") {
      state.memories = state.memories.filter((memory) => memory.id !== memoryId);
      renderMemories();
      showToast("已删除这条记忆");
      announce("这条记忆已删除");
    }
  });

  ui.parentGate.addEventListener("click", () => {
    if (state.parentUnlocked) return;
    ui.unlockForm.hidden = false;
    ui.parentGate.setAttribute("aria-expanded", "true");
    ui.pinError.hidden = true;
    ui.parentPin.focus();
  });

  ui.parentPin.addEventListener("input", () => {
    ui.pinError.hidden = true;
  });

  ui.unlockForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const pin = ui.parentPin.value.trim();
    if (!/^[A-Za-z0-9]+$/.test(pin)) {
      ui.pinError.hidden = false;
      ui.parentPin.focus();
      return;
    }
    state.parentUnlocked = true;
    ui.unlockForm.hidden = true;
    ui.parentPin.value = "";
    ui.pinError.hidden = true;
    syncParentUI();
    announce("家长设置已解锁");
    showToast("已解锁");
    window.requestAnimationFrame(() => {
      ui.parentPanel.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  });

  ui.lockAgain.addEventListener("click", () => lockParentSettings(true));

  ui.saveParent.addEventListener("click", () => {
    showToast("已保存");
    announce("设置已保存");
  });

  ui.conversationMenu.addEventListener("click", () => {
    openSidebar();
    window.setTimeout(() => {
      const active = $(".convo.is-active", ui.conversationList);
      if (active) active.focus({ preventScroll: true });
    }, 280);
  });

  ui.sidebarBackdrop.addEventListener("click", closeSidebar);

  window.addEventListener("resize", () => {
    if (window.innerWidth > 767) closeSidebar();
  });

  /* ---------- Developer easter egg ---------- */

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

    state.eggCount += 1;
    ui.easterCount.hidden = false;
    ui.easterCountNum.textContent = String(state.eggCount);
  });

  /* ---------- Start ---------- */

  function init() {
    renderSidebar(false);
    renderMemories();
    applyModel(state.model, false);
    syncParentUI();
    renderAttachmentStrip();
    renderConversation({ scroll: true });
    updateSendButton();
    autoGrowComposer();
  }

  init();
})();
