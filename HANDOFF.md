# DeepSeek Learn Web + 安卓版交接

截至 2026-12-26。先读 `README.md`、`PROTOTYPE.md`、`web/prompts.js`、`android/README.md`、`cloud/README.md` 和本文件即可接手。

## 部署与架构

- 线上：<http://114.116.250.240:29911/>，nginx 静态目录 `/var/www/xiwo-layout-demo/`。
- 正式前端在 `web/`：原生 HTML/CSS/JS，无构建步骤。`index.html` → `prompts.js` → `telemetry.js` → `app.js` → 本地 KaTeX。
- 不是服务器单体，也没有转发口：聊天由浏览器直接请求 `https://api.deepseek.com`。会话、记忆、设置、API key 都存在当前浏览器的 IndexedDB（`xiwo-tutor` / `kv` / `state`）。
- 可见对话仍不经过服务器；App 只额外上送诊断元数据和 token usage（不含正文/提示词/偏好/附件/key）。云端接收后台在 `cloud/xiwo_cloud.py`，管理页 `/xiwo/admin/`，默认只监听本机，由 nginx 反代。
- 安卓壳在 `android/`，包名 `cn.xiwo.learning`，`minSdk 29` / Android 10 为 W2 目标；Web 资源经 `WebAssetServer` 从 app 私有目录提供，不依赖线上 29911 页面。
- 云端更新发布器 `cloud/publish_web.py` 写 `cloud/public/update/manifest.json` 与 `bundles/xiwo-web-N.zip`；app 公钥在 `android/app/src/main/assets/xiwo_web_public_key.pem`，私钥在 git 忽略的 `cloud/keys/xiwo-web-signing-private.pem`。
- `demo/` 只是早期布局稿。

## 已完成功能

- 辅导 / 聊天双模式、独立会话；思考（低/高/最高，始终开启）、引导/答题、联网搜索、图片/文件、家长锁、模型切换（Flash / Pro）。
- KaTeX：行内 `$...$`、块级 `$$...$$`，本地 `vendor/katex`。
- 记忆按 `scope: tutor|chat` 隔离；没有后台记忆子模型。主模型在需要时输出隐藏 `<xiwo-meta>`（title/add/update/delete/followups），前端剥离、校验后写库；聊天记录里看不到这些块。
- 标题和快捷追问也由同一个主模型 `<xiwo-meta>` 给出。`followups` 可选、最多 3 条、每条最多 18 字（与 `prompts.js` 的 `LIMITS` 共用同一组限制），按本轮 assistant 持久化；`renderQuickReplies` 在辅导（引导/答题）和聊天都显示，没有就不显示。不再有写死的“再提示一下 / 给我参考答案”按钮；点击 `[data-followup]` 原文通过 `sendSuggestion` 当用户消息发出。
- 聊天模式空首页不再有写死的示例按钮。`renderEmptyState` 用 `buildChatStarterContext`（学习/聊天记忆各最多 30 条 + 走 `recentSnippets` 开关的最近会话片段）作缓存 key；无缓存时从客户端发一次非流式 `chat/completions` 隐藏请求（`reasoning_effort:"low"`，`PROMPTS.chatStarters.system`），最多 3 条、每条 18 字，经 `parseChatStarterSuggestions` / `normalizeChatStarterSuggestions` 校验。同 key 内存缓存，失败 30 秒冷却，无记忆且无片段或无聊天 key 时不请求；不写入对话历史 / turnContext，只在聊天模式空首页显示。记忆或最近片段变化会换 key 重新生成。
- 缓存友好布局：开头 system 静态（固定规则 + 模式规则 + 家长提示词）；当前日期→每轮 `latest_reminder`；长期记忆 / 最近会话片段 / 待命名→每条 user 消息前的动态 system 消息，存到该 user 消息的隐藏 `turnContext`，旧轮次原样回传。`buildApiMessages` 里会把旧轮次的「待命名」去掉（仅一次）。最近会话片段只有聊天模式会调用 `buildRecentSnippets`，不按 tutor/chat 过滤其他会话；取最近 10 个其他会话，每段只带会话标题和最近 2 条用户原话（每条 180 字，总 4000 字），不带 assistant 回复或结论。普通设置页 `#recentSnippetsToggle` / `settings.recentSnippets` 默认 true；关闭后新快照不带片段，`withoutRecentSnippetContext` 还会在 `buildApiMessages` 中剔除旧快照里的片段块。
  - 不要再把记忆、日期、会话片段或待命名塞回开头 system；会重新破坏 DeepSeek 前缀缓存。
- 上下文容量：`CONTEXT_WARN_CHARS = 500000`、`CONTEXT_LIMIT_CHARS = 600000`，按 `JSON.stringify(buildRequestBody(conversation).messages).length` 算（包含 system/偏好/reminder/附件）。`updateContextCapacityUI` 在 50 万显示 `#contextNotice` 黄条“上下文容量即将耗尽”，60 万设 `contextFull`，禁用输入框/附件/切换按钮/发送并把占位改为“上下文已满，请开新对话”。`trimApiMessagesToBudget` 已删除：**不裁剪历史、不截断模型输出、不做摘要压缩**。`submitComposer` 在中断当前生成和写入状态前，先给拟发送的消息算 `contextUsageForConversation(prospectiveConversation)`，>60 万直接拦截并 toast；流式过程中绝不因满额中断。切会话/新对话/刷新都会重新计算并恢复输入状态。渲染顺序须先 `updateContextCapacityUI` 再 `renderQuickReplies`，因为满额时快捷追问要隐藏。
- `userPreferences` 是用户级提示词：独立 `role: "user"`、`name: "xiwo_preferences"` 消息，按每条用户消息的隐藏快照 `message.userPreferences` 生成，每轮都放在该轮 `latest_reminder` / 用户原话之前；清空时有一条 `name` 相同的清空消息。它**不在 `buildSystemPrompt` 里**，不要强行改成 system 或合并进用户原话。历史不裁剪，所以不需要旧轮次裁剪逻辑。
- 默认用户偏好是 `web/prompts.js` 的 `defaultUserPreferences`。`freshState` 用默认值；`normalizeState` 如果本地 `userPreferences` 是字符串就原样用（包括空字符串），没有这个字段才用默认值。清空后刷新仍为空。
- 用户级偏好 UI 在设置页最上方（`#userPreferences` / `#savePreferences`），不受家长锁限制；父提示词仍是 system 内的家长设置，二者不要混用。
- 家长密码是真实的本地校验：`state.parentPassword`（顶级字段，4–64 位数字/英文，local 明文，和 key 同威胁模型）。首次在家长面板保存设置前必须设置；之后 gate 必须与 `state.parentPassword` 完全一致；面板里的密码输入留空保存保持原密码、填新值则替换；锁定时清空输入。旧状态没有密码时，点 gate 进入面板要求先设置。密码不进入系统提示、对话、日志或上报。
- 函数绘图（AI 触发，学生不输入、不调参）：主模型输出隐藏 `<xiwo-plot>` JSON；`app.js` 里 `normalizePlotSpec`、`compilePlotExpression`（自写解析器，无 eval）、`buildPlotFigureHTML` 生成静态 SVG。
  - 支持直角坐标 `y=f(x)` 和极坐标 `r=g(θ)`；最多 2 张图/条回复、3 条曲线/张；`xRange` / `yRange` / `thetaRange` / `caption`；不连续的 `tan` 等会断段。
  - 图数据存在 assistant 的 `message.plots`，刷新后恢复；隐藏块不进正文，也不进后续 API 历史。
  - 没有隐函数（圆/椭圆方程）、参数曲线、交互缩放/滑块。
- 设置里的“系统提示词”现在显示实际发送的静态 system（不含每轮动态上下文）。
- 用户偏好不变更 system 前缀；修改后只影响新的尾部用户级消息。偏好正文不显示在聊天气泡，也不上报。
- `web/telemetry.js` 只调用受控的 `XIWO_TELEMETRY.log / usage / ready`；事件白名单避免带走 key 或正文。`app.js` 在 `init()` 末尾调 `XIWO_TELEMETRY.ready()`，安卓端以此作为新 Web 包启动验证。
- `window.XiwoHandleBack` 是安卓返回键在设置/软件信息/记忆/侧栏中的返回钩子，浏览器无影响。

## 提示词配置（重要）

- 提示词文案、输出协议和 `LIMITS` 全部在 `web/prompts.js` 的 `window.XIWO_PROMPTS`：默认家长提示词、默认用户偏好、身份、模式规则、家长前缀、记忆 meta 规则（含 `followups` 可选字段）、`<xiwo-plot>` 说明、web search/准确性/LaTeX/安全、每轮上下文文字。`prompts.js` 已改成按区块、逐句的 `joinLines(...)` 写法。
- `app.js` 只通过 `PROMPTS` 取值和动态拼接；改文案不需要动 app.js。
- `{{model}}` 会被模型显示名替换。`<xiwo-meta>` / `<xiwo-plot>` 的标签名和字段名是前端解析协议，不是文案，不能随便改。
- 改 `prompts.js` 的默认家长提示词，不会覆盖浏览器里已经保存过的 `settings.tutorPrompt` / `chatPrompt`；本地有字符串就保留（包括空字符串），没有这个字段才用当前默认值。系统始终读取当前配置里的 system 文案。
- **层级约定**：`baseSystemRole` 只给 DeepSeek Learn、希沃运行环境、当前模型和“辅导型智能体”身份（不再写“女高中生”）；`system.environment` 默认简体中文；`system.userPreferenceAuthority` 只写一次优先级：用户偏好决定语气/表达风格/人设，家长提示词只作补充，二者都不能越过模式、辅导方式、安全、准确性、当前任务和输出协议。辅导边界与引导/答题只在固定 system 写一次；默认辅导提示词负责会话组织（先要目标题目、不跨学科跨大题、避免发散），默认聊天提示词负责正常聊天并在解题请求时建议用辅导模式。低俗角色扮演、极端主义、追更找章节等边界在固定 `system.safety`，并另有固定 `system.accuracy` 准确性兜底。用户偏好承担语气/表达风格/人设（当前默认允许 Emoji、语气诙谐幽默）。`system.tutorMemoryBoundary` 已删除，辅导只参考学习记忆并入 `tutorMode`。
- `buildTurnContext` 用 `turnContext` 配置里的 `prefix` / `titlePending`；`buildApiMessages` 的清理逻辑也读同一份，改这两项时一起生效。

## 已验证的点

- 模拟 QA：system 反复请求保持逐字相同；第 2→3 轮 messages 完全前缀一致，`latest_reminder` 紧贴 user；刷新后 `turnContext` 还在。
- 真实 API：4 轮对话正常；`latest_reminder` 与中途 system 均被接受；标题/记忆更新正常。
- 缓存命中：短对话真实命中只有 1024→1536 tokens（prompt 2679）。前缀修复已完成，但没有证明长对话命中率恢复；不能把“已修根因”说成“已验证高命中”。
- 绘图真实 API：二次函数 `y=x^2-2x-3`、极坐标 `r=2cos(3θ)` 均由模型自己输出 plot block 并在前端生成 SVG。可视化/移动宽度/刷新后保留/无控制台报错均检查过。
- 标题/绘图同轮：曾出现模型只输出 plot 没给 meta，已把“本轮上下文有《当前会话：待命名。》时本轮必须输出带 title 的 `<xiwo-meta>`”写进 meta 提示词并真实复测成功。
- 本轮提示词去重与文案整理（2026-12-26 晚）：已通过 `node --check` 和默认提示词字段/长度/限制读取的本地检查；未重新调用真实 API，新增安全边界和准确性文案的真实表现需后续对话验收；安卓与云端包未重建。

## 安卓版与云端：已实现（需真机验收）

- 原生 Java + Gradle，无 AndroidX/Compose 依赖，`minSdk 29`、`targetSdk 35`、包名 `cn.xiwo.learning`，APK 输出在 `android/app/build/outputs/apk/release/`。构建与发布说明见 `android/README.md`。
- `WebAssetServer` 在 `shouldInterceptRequest` 里安全提供私有目录资源；首次启动把 APK assets 的 `web/` 复制到 `files/xiwo_web/bundled/`。所有 HTML/CSS/JS/KaTeX 都在云端 bundle 内，可整包更新。
- `WebBundleUpdater` 检查 `/xiwo/update/manifest.json`，先验证 RSA-3072/SHA-256 签名再下载 zip，校验字节数和 SHA-256、解包路径/条目数/总大小、必填文档后启用为 `active`（verified=false）；**下次启动**加载，`XiwoNative.webReady` 后标记 verified，20 秒超时或主帧加载错误自动回滚并把坏版本写入 `badVersion` 阻止重试。网络错误静默忽略。
- `TelemetryStore` 是 app 私有 JSONL 持久队列（最多 1200 条），单后台线程批量 POST `/xiwo/report`，失败保留，网络/服务器异常完全静默；`app_open`、`api_request`、WebView JS error、usage 等不含正文。
- 原生拍照/文件选择：WebChromeClient 接 `onShowFileChooser`，`XiwoFileProvider` 仅暴露 `cache/shared/camera/<单文件名>`；文件选择用 SAF，WebView 禁 file/content access。Android 10 走浅色状态栏；API 30+ 单独适配 insets/IME。
- 安卓端 `CLIENT_PLATFORM` 通过检测 `window.XiwoNative` 得到 App（不改 `latest_reminder` 格式）；实际截图/真机测试尚未做，构建验证见下。
- 目标机 W2 Android 10 的真实 WebView 内核仍需上机确认；如果内核太旧导致页面脚本失败，先在 W2 的系统 WebView 更新，再按需对 `web/` 做语法转译。不要在真机确认前声称 CORS / 相机链已实机通过。
- 云端服务是 Python 标准库，`/xiwo/report` 只收元数据（128KB、80 events 上限），管理 API 必须 Bearer admin token（`XIWO_ADMIN_TOKEN`）；可选 `XIWO_REPORT_TOKEN` 与构建参数 `-PxiwoReportToken=...` 对齐。不要把管理口令写进 APK 或仓库。
- 已验证（本机，无测试文件）：`node --check` Web JS；Python `py_compile`；`gradlew :app:assembleRelease :app:lintRelease`（0 error；只剩 v26 资源目录和 API33 back 属性两条无害 lint warning）；`apksigner verify` v2 签名通过；APK 内 `web/*` 与源码 SHA-256 一致；`publish_web.py` 生成并签名 v1、`verify_manifest.mjs` 通过；本地试起 `xiwo_cloud.py` 后 manifest/bundle 200、同批重复上报首次 accepted=2 第二次 duplicates=2、`summary` requests=1 / tokens=1200 / cache_rate=0.8 / logs=1、无口令 401、CORS OPTIONS 204；Chrome headless 实际页面发三轮（带偏好→改偏好→清空）确认 system 前缀不变、旧消息前缀不变、`user:xiwo_preferences → latest_reminder → user` 顺序、实际 user 原话不含偏好、清空消息落盘；DeepSeek API 的 OPTIONS 预检对 `https://appassets.androidplatform.net` 返回允许 origin。**没有写自动化测试**（按工作区约束）。
- 1.0.1 追加核查：Chrome headless 验证首次保存必须先设家长密码、错误密码拒绝、正确密码解锁、改密后旧密码失效、留空保存保持原密码、刷新后仍生效；偏好说明只保留“可自定义全局回复风格与常用习惯”一句。Web 清单已发布到 v2（1.0.1 内置 Web 版本为 2）。
- **早前一轮（1.0.2 之前）**的提示词/默认偏好改动曾用无头浏览器核查：默认偏好注入为独立 `user:xiwo_preferences` 消息；改空偏好后重新加载仍为空，旧消息前缀与 system 不变。该批文案后来已继续调整，以 `prompts.js` 当前内容为准。
- **上下文容量与 AI 快捷追问改动（1.0.2 之前）**已用无头浏览器核查：约 52 万字符时显示“上下文容量即将耗尽”但输入仍可用，发送的请求仍包含最早那条约 52 万字用户消息（未裁剪）；辅导与聊天均能显示模型 `followups` 并点击原文发送，followups 刷新后仍在；约 62 万字符时输入/附件/发送禁用、快捷追问隐藏，提交被拦截并 toast，点“新对话”后输入恢复。`trimApiMessagesToBudget` 已不存在。
- 1.0.2（versionCode 3，内置 Web 版本 3）已用 `gradlew :app:assembleRelease --offline` 构建成功，`apksigner verify` 通过（v2），APK 内 69 个 `web/*` 与源码 SHA-256 一致。未发布新的云端 Web bundle。
- 1.0.3（versionCode 4，内置 Web 版本 4）已构建成功，`apksigner verify` 通过（v2），APK 内 69 个 `web/*` 与源码 SHA-256 一致；本版移除聊天空首页写死建议，改为按记忆 + 最近会话片段触发的子请求生成（见上）。
- 未验证：**W2 真机 WebView 内核、相机/SAF 文件选择回调、真实 DeepSeek 流式聊天、真机云端更新从下载到下次启动回滚、线上 29911 与云端服务的实际部署**。这些不能从本机构建/headless 结果推断为已通过。

## 约束 / 不要重新引入的坑

- 对外应用名统一是 **DeepSeek Learn**（安卓桌面名、网页 title、About、后台标题）；`xiwo` / `cn.xiwo.learning` / `xiwo_preferences` 只是历史内部标识和协议键，不要为了改品牌去改它们，否则会断开既有 IndexedDB、签名公钥路径和偏好消息兼容。
- 提示词不再写学生性别；语气、回复风格和人设由用户偏好决定，不写回系统/模式默认提示词。普通角色扮演允许，低俗成人向角色扮演和娱乐性追更/找章节的边界放在固定 `system.safety`，不要再放回可改的默认聊天提示词。
- 思考始终开；只留低/高/最高。不要温度控件。
- 不要后台记忆/标题子模型；不要每轮自动整理。
- 辅导只做学习；记忆 tutors 只学习，聊天可带两类。不要把“问过/测试过”当作“学过”。
- 不要把动态前缀塞回 system；日期用 `latest_reminder`，记忆用 turnContext；`latest_reminder` 必须紧贴在对应 user 前。
- 用户偏好不要塞回 system、不要和用户原话拼在一起；必须是独立 `user` role 消息，且每条真实 user 前都使用那一轮快照，清空要发清空提示。DeepSeek 当前无 developer/单独 preference role，顶层 `user_id` 不是提示词。
- DeepSeek 客户端 function tools 与 `deepseek_web_search` 同用时必须开思考（关思考会 400）；当前客户端始终开思考。但绘图/记忆仍用隐藏文本块，不挂 API function tools。
- 用试用 API key 测完删除临时文件，不要把 key 写进仓库或最终回复。
