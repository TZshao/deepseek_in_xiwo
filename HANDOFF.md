# DeepSeek Learn Web + 安卓版交接

截至 2026-12-27。先读 `README.md`、`PROTOTYPE.md`、`web/prompts.js`、`android/README.md`、`cloud/README.md` 和本文件即可接手。

## 部署与架构

- 云端线上（2026-12-27 晚已恢复）：<http://114.116.250.240:29911/>，由 `dshrelay` 用户的 systemd user service `xiwo-cloud.service` 直接监听（HTTP，无 nginx/TLS）。入口 `/xiwo/report`、`/xiwo/admin/`、`/xiwo/update/`；平时没有 APK 下载页（测试用的 `xiwo-apk-download.service` 已停，`/` 404）。服务器目录 `/home/dshrelay/xiwo-cloud/`，数据在 `data/xiwo.sqlite3`，管理口令在本机忽略文件 `cloud/admin-token.txt`（服务器 `~/xiwo-cloud/xiwo.env`）。`/home/dshrelay/xiwo-download/` 还留着临时 1.0.4 APK 文件但不再提供服务。
- 最新 Web bundle v14（update manifest version=14；包含 v12 新增的聊天每轮隐藏 `topics` 话题标签/云端词云、两个家长提示词的静默分片上报与后台只读表，并在 v13/v14 把辅导空状态改为“哪里不会，问我就行”、删掉“带上最近会话”的副说明）已发布，`verify_manifest.mjs` 通过（1,031,528 字节，SHA-256 `9dcdb9e890d4c0645353bc8fad6392791564f3d784aa486707ee689892eb1822`）；线上 `xiwo_cloud.py`/`admin.html` 已同步更新并重启，`healthz` 200、manifest version=14。v12 的 SHA-256 为 `eaa1092e7a74c9071a3b55015cb8a70fe52f5da9c63c9dfb552c806a3f644192`（1,031,603 字节）。前一个 v11 为 1,035,481 字节，SHA-256 `c5ee17968fc06e29bf4cd49aea932b39f9657a14d47fef8e4a60dc4b352cb04d`。临时测试的 1.0.4 APK 在 `release/`，未发 GitHub Release。main 已 push 到 GitHub（40d18b5 起）。
- 2026-12-27 晚已清空线上数据库（`log_events` 76、`usage_events` 30、`devices` 2 → 0）并 `VACUUM`；清后 `/xiwo/admin/api/summary?days=90` 的 requests/tokens/logs/devices 与 `/xiwo/admin/api/feedback` 均 0。
- 正式前端在 `web/`：原生 HTML/CSS/JS，无构建步骤。`index.html` → `prompts.js` → `telemetry.js` → `app.js` → 本地 KaTeX。
- 不是服务器单体，也没有转发口：聊天由浏览器直接请求 `https://api.deepseek.com`。会话、记忆、设置、API key 都存在当前浏览器的 IndexedDB（`xiwo-tutor` / `kv` / `state`）。
- 可见对话仍不经过服务器；App 额外上送诊断元数据、token usage、聊天话题标签和两个家长可编辑提示词的全文（不上送对话正文、我的偏好、附件或 key）。云端接收后台在 `cloud/xiwo_cloud.py`，管理页 `/xiwo/admin/`；线上直接监听 29911，并已启用 linger 保持 user service 跨重启自启。
- 安卓壳在 `android/`，包名 `cn.xiwo.learning`，`minSdk 29` / Android 10 为 W2 目标；Web 资源经 `WebAssetServer` 从 app 私有目录提供，不依赖线上 29911 页面。
- 云端更新发布器 `cloud/publish_web.py` 写 `cloud/public/update/manifest.json` 与 `bundles/xiwo-web-N.zip`；app 公钥在 `android/app/src/main/assets/xiwo_web_public_key.pem`，私钥在 git 忽略的 `cloud/keys/xiwo-web-signing-private.pem`。
- `demo/` 只是早期布局稿。

## 已完成功能

- 辅导 / 聊天双模式、独立会话；思考（低/高/最高，始终开启）、引导/答题、联网搜索、图片/文件、家长锁、模型切换（Flash / Pro）。
- KaTeX：行内 `$...$` / `\(...\)`、块级 `$$...$$` / `\[...\]`，本地 `vendor/katex`。`renderMarkdown` 的 `consumeMathBlock` 同时解析 `$$` 与 `\[` 块（不会碰 fenced code 里的文本）；`typesetMath` 的 delimiters 同时列出四种，单行段落里的 `\[...\]` 走 auto-render。`system.latex` 仍要求模型统一用 `$` / `$$`。
- 全局字体：`styles.css` 里所有 `font-size: Npx` 统一 +1px（共 127 处，body 14→15px）；em 相对字号随父级一起变大。若以后再调字号，改完要回归看侧栏、设置、弹窗是否溢出。
- 记忆按 `scope: tutor|chat` 隔离；没有后台记忆子模型。主模型在需要时输出隐藏 `<xiwo-meta>`（title/add/update/delete/followups），前端剥离、校验后写库；聊天记录里看不到这些块。
- 标题和快捷追问也由同一个主模型 `<xiwo-meta>` 给出。`followups` 可选、最多 3 条、每条最多 18 字（与 `prompts.js` 的 `LIMITS` 共用同一组限制），按本轮 assistant 持久化；`renderQuickReplies` 在辅导（引导/答题）和聊天都显示，没有就不显示。不再有写死的“再提示一下 / 给我参考答案”按钮；点击 `[data-followup]` 原文通过 `sendSuggestion` 当用户消息发出。
- 聊天模式空首页不再有写死的示例按钮。`renderEmptyState` 用 `buildChatStarterContext`（学习/聊天记忆各最多 30 条 + 走 `recentSnippets` 开关的最近会话片段）作缓存 key；无缓存时从客户端发一次非流式 `chat/completions` 隐藏请求（`reasoning_effort:"low"`，`PROMPTS.chatStarters.system`），最多 3 条、每条 18 字，经 `parseChatStarterSuggestions` / `normalizeChatStarterSuggestions` 校验。同 key 内存缓存，失败 30 秒冷却，无记忆且无片段或无聊天 key 时不请求；不写入对话历史 / turnContext，只在聊天模式空首页显示。记忆或最近片段变化会换 key 重新生成。
- 缓存友好布局：开头 system 静态（固定规则 + 模式规则 + 家长提示词），整个请求只有开头这一条 `system`；当前日期→每轮 `latest_reminder`；长期记忆 / 最近会话片段 / 待命名→每条 user 消息前的独立 `user` 消息（`name: "xiwo_turn_context"`），快照存到该 user 消息的隐藏 `turnContext`，旧轮次必须原样回传。**不要再把 `turnContext` 改回历史中的 `system`**：2026-12-27 真测确认，Chat Completions 下历史中间插 system 会在启用联网工具时触发缓存前缀重切。不要因标题已经生成而去掉旧快照里的「待命名」：那会改写前缀，已删除旧清理逻辑。最近会话片段只有聊天模式会调用 `buildRecentSnippets`，不按 tutor/chat 过滤其他会话；取最近 10 个其他会话，每段只带会话标题和最近 2 条用户原话（每条 180 字，总 4000 字），不带 assistant 回复或结论。普通设置页 `#recentSnippetsToggle` / `settings.recentSnippets` 默认 true；关闭后新快照不带片段，`withoutRecentSnippetContext` 还会在 `buildApiMessages` 中剔除旧快照里的片段块。
  - 不要再把记忆、日期、会话片段或待命名塞回开头 system；会重新破坏 DeepSeek 前缀缓存。
  - 缓存实测（2026-12-27，deepseek-flash）：修复前开着“联网查询”12 轮 29.0%，命中卡在 1,280–1,920；修复后（`turnContext` 走 user 轨）开联网 10 轮输入 42,708、命中 26,880（62.9%），第 10 轮 76.2%。上一轮所有消息从第 2 轮起逐字保留，标题在第 1 轮生成后不再改写旧前缀。详细数据、最初把 `deepseek_web_search` 误判为单一主因的经过，以及公开 issue 和 DSH 源码依据，全部见 `CACHE_INCIDENT.md`。
- 上下文容量：`CONTEXT_WARN_CHARS = 500000`、`CONTEXT_LIMIT_CHARS = 600000`，按 `JSON.stringify(buildRequestBody(conversation).messages).length` 算（包含 system/偏好/reminder/附件）。`updateContextCapacityUI` 在 50 万显示 `#contextNotice` 黄条“上下文容量即将耗尽”，60 万设 `contextFull`，禁用输入框/附件/切换按钮/发送并把占位改为“上下文已满，请开新对话”。`trimApiMessagesToBudget` 已删除：**不裁剪历史、不截断模型输出、不做摘要压缩**。`submitComposer` 在中断当前生成和写入状态前，先给拟发送的消息算 `contextUsageForConversation(prospectiveConversation)`，>60 万直接拦截并 toast；流式过程中绝不因满额中断。切会话/新对话/刷新都会重新计算并恢复输入状态。渲染顺序须先 `updateContextCapacityUI` 再 `renderQuickReplies`，因为满额时快捷追问要隐藏。
- `userPreferences` 是用户级提示词：独立 `role: "user"`、`name: "xiwo_preferences"` 消息，按每条用户消息的隐藏快照 `message.userPreferences` 生成，每轮都放在该轮 `latest_reminder` / 用户原话之前；清空时有一条 `name` 相同的清空消息。它**不在 `buildSystemPrompt` 里**，不要强行改成 system 或合并进用户原话。历史不裁剪，所以不需要旧轮次裁剪逻辑。
- 默认用户偏好是 `web/prompts.js` 的 `defaultUserPreferences`。`freshState` 用默认值；`normalizeState` 如果本地 `userPreferences` 是字符串就原样用（包括空字符串），没有这个字段才用默认值。清空后刷新仍为空。
- 用户级偏好 UI 在设置页最上方（`#userPreferences` / `#savePreferences`），不受家长锁限制；父提示词仍是 system 内的家长设置，二者不要混用。
- 设置页“账户余额”（`#balanceCard` / `#queryBalance`）：点击后拿辅导模式 key 直接请求 `GET {API_BASE}/user/balance`，15 秒超时；显示 `balance_infos` 的 total/充值/赠金（CNY `¥`、USD `$`）、`is_available === false` 的余额不足提示和 `HH:mm 更新`。家长面板解锁时用 `ui.tutorKey` 当前输入，否则用已保存的 `state.settings.tutorKey`；未填 key 时 toast 提示。只在点击时查询，不自动请求；成功后记 `balanceShownForKey`，家长保存并改了辅导 key 时 `resetBalanceView()` 清空结果。余额不写 state / IndexedDB / 日志，不经过云端；没有新增 key 输入框。
- 会话列表管理（聊天、辅导两个模式通用）：每行新增 `⋯` 按钮（`data-conversation-menu`）打开操作弹窗，可重命名（`#conversationRenameDialog`，最多 16 字，改名会清 `needsTitle` 并同步顶栏标题）、归档、删除（`#conversationDeleteDialog` 二次确认）。归档的会话 `archived: true`，从列表消失且不进入 `buildRecentSnippets`；侧栏“已归档 N”入口（`#openArchive`）打开 `#archiveDialog`，可恢复或删除。归档/删除当前会话会中断其生成、清空草稿与附件，并切到同模式最近剩余会话（没有则新对话）；非当前会话不受影响。`normalizeConversation` 默认 `archived:false`，`normalizeState` 的 active 候选会忽略已归档。
- 记忆页（v10，替代弹窗）：W2 上 `<dialog>` 版记忆弹窗在 v8/v9 两次 CSS 修正后仍渲染异常（只剩标题栏/列表被裁），所以弃用弹窗，改成和“软件信息”同级的独立视图 `#memoryView`（`<main>` 里的 `.view`，普通 flex + 自有滚动，不走 dialog / top layer）。`#openMemory` → `openMemoryView()`（记住 `settingsScrollPos`，切 `currentView="memory"`，隐藏 settings/about/conversation，`renderMemories()`），`#memoryBack` → `returnFromMemoryView()` → `returnToSettings()`；`window.XiwoHandleBack` 和 Escape 都会先判断 `currentView === "memory"`。`.memory-dialog` 样式现在只给归档弹窗复用。
- 仍用 `<dialog>` 的归档/会话操作弹窗继续用 `top:50%; left:50%; transform:translate(-50%,-50%)`、不写 height；`.memory-dialog`/`.conversation-dialog` 的宽度和 max-height 先写无 `min()` 的回退值再写 `min()`（旧 WebView 可能不支持 min()）。如果这几个弹窗在 W2 上也异常，按记忆页思路改成非 dialog 的视图/层。
- 家长密码是真实的本地校验：`state.parentPassword`（顶级字段，4–64 位数字/英文，local 明文，和 key 同威胁模型）。首次在家长面板保存设置前必须设置；之后 gate 必须与 `state.parentPassword` 完全一致；面板里的密码输入留空保存保持原密码、填新值则替换；锁定时清空输入。旧状态没有密码时，点 gate 进入面板要求先设置。密码不进入系统提示、对话、日志或上报。
- 函数绘图（AI 触发，学生不输入、不调参）：主模型输出隐藏 `<xiwo-plot>` JSON；`app.js` 里 `normalizePlotSpec`、`compilePlotExpression`（自写解析器，无 eval）、`buildPlotFigureHTML` 生成静态 SVG。
  - 支持直角坐标 `y=f(x)` 和极坐标 `r=g(θ)`；最多 2 张图/条回复、3 条曲线/张；`xRange` / `yRange` / `thetaRange` / `caption`；不连续的 `tan` 等会断段。
  - 图数据存在 assistant 的 `message.plots`，刷新后恢复；隐藏块不进正文，也不进后续 API 历史。
  - 没有隐函数（圆/椭圆方程）、参数曲线、交互缩放/滑块。
- 设置里的“系统提示词”现在显示实际发送的静态 system（不含每轮动态上下文）。
- 用户偏好不变更 system 前缀；修改后只影响新的尾部用户级消息。偏好正文不显示在聊天气泡，也不上报。
- `web/telemetry.js` 只调用受控的 `XIWO_TELEMETRY.log / usage / ready`；事件白名单避免带走 key 或正文。`app.js` 在 `init()` 末尾调 `XIWO_TELEMETRY.ready()`，安卓端以此作为新 Web 包启动验证。
- 用量按 API key 分开（2026-12-27 晚）：`usage_events.mode` 的 `tutor` / `chat` 分别对应辅导 key / 聊天 key；`build_summary` 新增 `by_key` 数组（key_type、requests、prompt/completion/total/cache 命中/未命中/reasoning tokens、failed_requests、cache_hit_rate）。管理页新增“按 API key”表，用量明细列改为“Key / 模式”。目前只统计主对话 usage（聊天空首页起手建议本来就不上报 usage）。
- 问题反馈（2026-12-27 晚）：设置 → 软件信息 → 彩蛋下方 `.about-feedback`（`#feedbackInput` 最多 300 字、`#feedbackSubmit`、`#feedbackCount`、`#feedbackStatus`）。提交调用 `XIWO_TELEMETRY.log("info", "feedback", { message })`，走已有原生队列 / `/xiwo/report` 落 `log_events` 的 `event='feedback'`，message 是反馈文本，envelope 自带版本与设备。10 秒冷却：按钮 disabled + 秒数倒计时，`localStorage["xiwo-feedback-cooldown-until"]` 跨刷新生效；空内容不发送。云端新增 `GET /xiwo/admin/api/feedback?days=&limit=` 与管理页“问题反馈”表，不改原生桥。
- 思考强度默认值：`defaultEffortForMode(mode)` → tutor 是 `max`、chat 是 `high`；新建会话（init 空草稿、switchMode、新对话、归档/删除后的空草稿）和 `normalizeConversation` 无 effort 的旧数据都按模式取默认。**已保存该会话的 effort 不会被改**（旧的 high 仍是 high）。effort 菜单不再静态标“默认”；初始 HTML 的辅导空草稿标签是“最高”。
- `window.XiwoHandleBack` 是安卓返回键在设置/软件信息/记忆/侧栏中的返回钩子，浏览器无影响。

## 2026-12-27 深夜：聊天话题标签 + 家长提示词上报

- **话题标签（仅聊天模式）**：`prompts.js` 的 `LIMITS` 新增 `chatTopicCountMax=5`、`chatTopicTextMax=12`；`memoryMeta` 新增 `chatTopics` / `chatFormat`，`buildMemoryMetaInstruction` 只在 chat 模式拼入，并改了 `usage` / `heading` 说明聊天模式每轮都必须输出 `<xiwo-meta>`（至少带 `topics`）。`normalizeChatTopics` 做 trim、去重（忽略大小写）、截到 1–5 个 / 每个 12 字。
- `normalizeMessage` 把每轮 done 的 assistant 标签存入 `message.topics`；历史消息的 `text` / `topics` 之后都不再改。`normalizeConversation` 用最后一个带合法 `topics` 的 assistant 推导 `conversation.topics`；`applyAssistantTopics` 在每轮完成后用最新整组（可增删、合并、改写）整体替换 `conversation.topics`，不改旧消息；缺失/非法标签保留上一组。`topics` 不加入 `message.text`、不进 `buildApiMessages` 的历史 assistant，所以不会改变任何历史请求前缀。
- 标签组变化时（顺序不敏感比较），不另做延迟收集，直接 `XIWO_TELEMETRY.log("info","chat_topics",{conversationId, topics, updatedAt})` 进入现有遥测队列（`XIWO_TELEMETRY.log` 原有 1.2s/1.4s 批量队列语义不变）；同组不重报。云端 `conversation_topics` 以 `(device_id, conversation_id)` 为键整组 upsert，`updated_at` 旧的事件被忽略。后台“聊天话题词云”只聚合该表内每个会话的当前标签（同一标签在每个会话计一次，按 `days` 过滤）。`GET /xiwo/admin/api/topics?days=&limit=`。
- **家长提示词上报（只读，不做覆盖）**：只上报 `settings.tutorPrompt` 与 `settings.chatPrompt`，**`userPreferences` 绝不上报**。`state.promptReportSignature`（长度 + FNV 哈希）在 `init` 和 `saveParentChanges` 时比较；变化时 `reportPromptSnapshotIfChanged` 把 UTF-8 文本 base64 后按 240 字符/块 × 16 块一个事件发 `prompt_report_part`（`reportId, kind, part, parts, capturedAt, data`）走现有队列，以适配原生桥 300 字/6000 字截断。云端 `prompt_report_chunks` 按 device+report 收集，集齐解码进 `prompt_reports`（device+kind 最新，旧 `capturedAt` 不覆盖）；这些分片事件不写 `log_events`。管理 API `GET /xiwo/admin/api/prompts?limit=` 只读显示全文/字数/时间/设备版本。
- `cloud/admin.html` 新增“聊天话题词云”（纯本地 DOM 渲染）和“家长自定义提示词（只读）”两块；没有编辑/推送/覆盖入口。云端 `/xiwo/admin/api/summary` 等原样未改，新增 `/topics`、`/prompts` 路由。
- `index.html` 的开发者信息按钮文案从“你牛逼的Cousin”改为“你哥 & DeepSeek”。
- 已用本地临时库检查（不写测试文件）：长中文+换行+emoji 的提示词拆成多 part 后重组一致；`chat_topics` 的整组覆盖、旧事件不回退、词云按会话去重。无头 Chrome（本地 mock API/上报）验证：历史轮次标签快照不变、第二次请求前缀逐字一致、历史 assistant 只有可见正文、标签变化才发 `chat_topics`、提示词只报辅导/聊天两个 kind、偏好不泄露、改提示词后重新分片上报。
- 文案/文档已同步：`README.md`、`cloud/README.md` 的隐私描述改为明确列出两个家长提示词和话题标签上报；“我的偏好”仍不上报。

## 提示词配置（重要）

- 提示词文案、输出协议和 `LIMITS` 全部在 `web/prompts.js` 的 `window.XIWO_PROMPTS`：默认家长提示词、默认用户偏好、身份、模式规则、家长前缀、记忆 meta 规则（含 `followups` 可选字段）、`<xiwo-plot>` 说明、web search/准确性/LaTeX/安全、每轮上下文文字。`prompts.js` 已改成按区块、逐句的 `joinLines(...)` 写法。
- `app.js` 只通过 `PROMPTS` 取值和动态拼接；改文案不需要动 app.js。
- `{{model}}` 会被模型显示名替换。`<xiwo-meta>` / `<xiwo-plot>` 的标签名和字段名是前端解析协议，不是文案，不能随便改。
- 改 `prompts.js` 的默认家长提示词，不会覆盖浏览器里已经保存过的 `settings.tutorPrompt` / `chatPrompt`；本地有字符串就保留（包括空字符串），没有这个字段才用当前默认值。系统始终读取当前配置里的 system 文案。
- **层级约定**：`baseSystemRole` 只给 DeepSeek Learn、希沃运行环境、当前模型和“辅导型智能体”身份（不再写“女高中生”）；`system.environment` 默认简体中文；`system.userPreferenceAuthority` 只写一次优先级：用户偏好决定语气/表达风格/人设，家长提示词只作补充，二者都不能越过模式、辅导方式、安全、准确性、当前任务和输出协议。辅导边界与引导/答题只在固定 system 写一次；默认辅导提示词负责会话组织（先要目标题目、不跨学科跨大题、避免发散），默认聊天提示词负责正常聊天并在解题请求时建议用辅导模式。低俗角色扮演、极端主义，以及漫画、动画、小说、同人、电影、电视剧等娱乐内容一律不聊的边界在固定 `system.safety`（`chatMode` 和 `chatStarters.system` 也同步收紧；仅当前题目明确要求的学习材料且不延伸时例外），并另有固定 `system.accuracy` 准确性兜底。用户偏好承担语气/表达风格/人设（当前默认允许 Emoji、语气诙谐幽默）。`system.tutorMemoryBoundary` 已删除，辅导只参考学习记忆并入 `tutorMode`。
- `buildTurnContext` 用 `turnContext` 配置里的 `prefix` / `titlePending`；`withoutRecentSnippetContext` 读同一份的 `prefix` / `snippetIntro`，改这些字段时一起检查。

## 已验证的点

- 模拟 QA：system 反复请求保持逐字相同；第 2→3 轮 messages 完全前缀一致，`latest_reminder` 紧贴 user；刷新后 `turnContext` 还在。现在每轮 `turnContext` 是独立的 `user` 消息（`name: "xiwo_turn_context"`），不是 system。
- 真实 API：4 轮对话正常；`latest_reminder`、`xiwo_preferences` 和 `xiwo_turn_context` 均被接受；标题/记忆更新正常。**2026-12-27 修复后真测**：开联网 10 轮，每轮只有开头一条 system，上下文的 role 都是 user，上一轮 messages 全部原样保留；prompt 42,708、命中 26,880（62.9%）、未命中 15,828、completion 5,626；第 10 轮 76.2%。修复前同前 10 轮 29.9%。剩余固定成本是 Chat Completions 下每轮约 1,000 tokens 的联网工具声明不进入前缀命中。
- 绘图真实 API：二次函数 `y=x^2-2x-3`、极坐标 `r=2cos(3θ)` 均由模型自己输出 plot block 并在前端生成 SVG。可视化/移动宽度/刷新后保留/无控制台报错均检查过。
- 标题/绘图同轮：曾出现模型只输出 plot 没给 meta，已把“本轮上下文有《当前会话：待命名。》时本轮必须输出带 title 的 `<xiwo-meta>`”写进 meta 提示词并真实复测成功。
- 本轮提示词去重与文案整理（2026-12-26 晚）：已通过 `node --check` 和默认提示词字段/长度/限制读取的本地检查；未重新调用真实 API，新增安全边界和准确性文案的真实表现需后续对话验收；安卓与云端包未重建。
- 余额查询（2026-12-27 晚）：无头 Chrome（本地模拟 `/user/balance`，`XIWO_API_BASE` 指向本地同源）走首次保存 → 查询成功（¥110.00，充值 ¥100.00 / 赠金 ¥10.00 · 17:44 更新，`Authorization: Bearer <test tutor key>`）→ 401 显示“API key 无效或没有权限，请检查辅导模式 API key。”→ 390px 宽正常；截图检查通过。没有写测试文件，未用真实 key 调用 DeepSeek（不消耗余额）。
- 会话管理（2026-12-27 晚）：无头 Chrome（本地，模拟 3 个聊天 + 2 个辅导、2 条记忆）通过：改名计数 / 空名校验 / 当前与非当前会话改名；归档 active 自动切到最近剩余会话、归档非 active 不变、归档入口与计数；归档弹窗恢复和删除（含取消/确认）；删除 active 切到剩余会话；刷新后改名与 active 持久；辅导列表不受影响。
- 公式 / 弹窗 / 字号（2026-12-27 晚 v9）：无头 Chrome 用含多行 `\[...\]`、单行 `\[...\]`、`\(x^2\)`、`$y$`、`$$` 块以及代码块内 `\[` 的模拟 assistant 消息验证：`.math-block`=3、`.katex-display`=4、`.katex`=6、0 个 `.katex-error`，正文无残留 `\[`，代码块内容原样。v9 的无头 Chrome 里 dialog 版记忆弹窗已居中且内容可见，但 W2 真机仍异常（随后 v10 改成独立记忆页）；body computed `font-size`=15px。
- 记忆页（2026-12-27 晚 v10）：无头 Chrome（1000×1000 与 390×844）验证——旧 `#memoryDialog` 不存在，点 `#openMemory` 后 `#memoryView.is-active` 且 settings 不 active，2 条记忆正常渲染；`#memoryBack`、`XiwoHandleBack()`、`#openSettings` 都能切回 settings；删除一条记忆后页面保持打开并重渲染；1000 宽无横向溢出（记忆视图在主栏内 736 宽），390×844 宽正好 390 且不横向溢出。
- v11（2026-12-27 晚）：无头 Chrome + 本地模拟 `/xiwo/report` 验证——旧辅导会话（effort=high）保留“高”，新辅导会话默认“最高”，聊天空草稿仍是“高”，切回空辅导仍是“最高”。反馈在彩蛋下方；空内容不发送；300 字截断计数；提交后清空输入、按钮 disabled 并显示倒计时、`feedbackStatus` 为“已提交”，上报事件 `event=feedback`、`message` 正确、带版本字段；冷却中再点不产生第二条；刷新后冷却仍在，10 秒后按钮恢复并可再次提交。Python 临时库验证 `by_key` 的 tutor/chat 分别为 120/230 tokens、命中率 0.6/0.1；`list_feedback` 能取到 feedback 日志。线上数据库已清空（见上）。

## 安卓版与云端：已实现（需真机验收）

- 原生 Java + Gradle，无 AndroidX/Compose 依赖，`minSdk 29`、`targetSdk 35`、包名 `cn.xiwo.learning`，APK 输出在 `android/app/build/outputs/apk/release/`。构建与发布说明见 `android/README.md`。
- `WebAssetServer` 在 `shouldInterceptRequest` 里安全提供私有目录资源；首次启动把 APK assets 的 `web/` 复制到 `files/xiwo_web/bundled/`。所有 HTML/CSS/JS/KaTeX 都在云端 bundle 内，可整包更新。
- `WebBundleUpdater` 检查 `/xiwo/update/manifest.json`，先验证 RSA-3072/SHA-256 签名再下载 zip，校验字节数和 SHA-256、解包路径/条目数/总大小、必填文档后启用为 `active`（verified=false）；**下次启动**加载，`XiwoNative.webReady` 后标记 verified，20 秒超时或主帧加载错误自动回滚并把坏版本写入 `badVersion` 阻止重试。网络错误静默忽略。
- `TelemetryStore` 是 app 私有 JSONL 持久队列（最多 1200 条），单后台线程批量 POST `/xiwo/report`，失败保留，网络/服务器异常完全静默；`app_open`、`api_request`、WebView JS error、usage 等不含正文。
- 原生拍照/文件选择：WebChromeClient 接 `onShowFileChooser`，`XiwoFileProvider` 仅暴露 `cache/shared/camera/<单文件名>`；文件选择用 SAF，WebView 禁 file/content access。Android 10 走浅色状态栏；API 30+ 单独适配 insets/IME。
- 安卓端 `CLIENT_PLATFORM` 通过检测 `window.XiwoNative` 得到 App（不改 `latest_reminder` 格式）；实际截图/真机测试尚未做，构建验证见下。
- 目标机 W2 Android 10 的真实 WebView 内核仍需上机确认；如果内核太旧导致页面脚本失败，先在 W2 的系统 WebView 更新，再按需对 `web/` 做语法转译。不要在真机确认前声称 CORS / 相机链已实机通过。
- 云端服务是 Python 标准库，`/xiwo/report` 只收元数据（128KB、80 events 上限），管理 API 必须 Bearer admin token（`XIWO_ADMIN_TOKEN`）；可选 `XIWO_REPORT_TOKEN` 与构建参数 `-PxiwoReportToken=...` 对齐。不要把管理口令写进 APK 或仓库。2026-12-27 已实际部署到 114.116.250.240:29911，服务实测 `/healthz` 200、无口令管理 API 401、烟测上报 accepted=2/重复 duplicates=2、汇总与日志明细正确、CORS OPTIONS 204；烟测假数据已清理，汇总回到 0。旧下载页 `/` 和旧 APK 现在 404。
- 已验证（本机，无测试文件）：`node --check` Web JS；Python `py_compile`；`gradlew :app:assembleRelease :app:lintRelease`（0 error；只剩 v26 资源目录和 API33 back 属性两条无害 lint warning）；`apksigner verify` v2 签名通过；APK 内 `web/*` 与源码 SHA-256 一致；`publish_web.py` 生成并签名 v1、`verify_manifest.mjs` 通过；本地试起 `xiwo_cloud.py` 后 manifest/bundle 200、同批重复上报首次 accepted=2 第二次 duplicates=2、`summary` requests=1 / tokens=1200 / cache_rate=0.8 / logs=1、无口令 401、CORS OPTIONS 204；Chrome headless 实际页面发三轮（带偏好→改偏好→清空）确认 system 前缀不变、旧消息前缀不变、`user:xiwo_preferences → latest_reminder → user` 顺序、实际 user 原话不含偏好、清空消息落盘；DeepSeek API 的 OPTIONS 预检对 `https://appassets.androidplatform.net` 返回允许 origin。**没有写自动化测试**（按工作区约束）。
- 1.0.1 追加核查：Chrome headless 验证首次保存必须先设家长密码、错误密码拒绝、正确密码解锁、改密后旧密码失效、留空保存保持原密码、刷新后仍生效；偏好说明只保留“可自定义全局回复风格与常用习惯”一句。Web 清单已发布到 v2（1.0.1 内置 Web 版本为 2）。
- **早前一轮（1.0.2 之前）**的提示词/默认偏好改动曾用无头浏览器核查：默认偏好注入为独立 `user:xiwo_preferences` 消息；改空偏好后重新加载仍为空，旧消息前缀与 system 不变。该批文案后来已继续调整，以 `prompts.js` 当前内容为准。
- **上下文容量与 AI 快捷追问改动（1.0.2 之前）**已用无头浏览器核查：约 52 万字符时显示“上下文容量即将耗尽”但输入仍可用，发送的请求仍包含最早那条约 52 万字用户消息（未裁剪）；辅导与聊天均能显示模型 `followups` 并点击原文发送，followups 刷新后仍在；约 62 万字符时输入/附件/发送禁用、快捷追问隐藏，提交被拦截并 toast，点“新对话”后输入恢复。`trimApiMessagesToBudget` 已不存在。
- 1.0.2（versionCode 3，内置 Web 版本 3）已用 `gradlew :app:assembleRelease --offline` 构建成功，`apksigner verify` 通过（v2），APK 内 69 个 `web/*` 与源码 SHA-256 一致。未发布新的云端 Web bundle。
- 1.0.3（versionCode 4，内置 Web 版本 7）已构建成功：`apksigner verify` 通过（v2），APK 内 69 个 `web/*` 与源码 SHA-256 一致（含娱乐内容边界）；包含设置页余额查询、云端诊断/用量上报、签名 Web 更新、缓存友好的 `turnContext` user 轨等；本版移除聊天空首页写死建议，改为按记忆 + 最近会话片段触发的子请求生成（见上）。`release/DeepSeek-Learn-1.0.3.apk` 及 `.sha256` 已生成（`release/` 被忽略）；曾挂临时下载页，未上传 GitHub Release。
- 1.0.4（versionCode 5，内置 Web 版本 8）已构建成功：含会话重命名/归档/删除与记忆弹窗居中修复；`apksigner verify` 通过（v2），APK 内 69 个 `web/*` 与源码 SHA-256 一致，`BuildConfig.XIWO_BUNDLED_WEB_VERSION=8`。`release/DeepSeek-Learn-1.0.4.apk`（1,104,510 字节，SHA-256 `d9bcac40c0b595451d87d890379ddec543393473719f2018ff06f05dc5229663`）已生成；临时下载页已下掉，尚未上传 GitHub Release。
- 未验证：**W2 真机 WebView 内核、相机/SAF 文件选择回调、真实 DeepSeek 流式聊天、真机云端更新从下载到下次启动回滚**。这些不能从本机构建/headless 结果推断为已通过。线上 29911 云端的上报/管理/健康已实测，不再是未验证项。

## 约束 / 不要重新引入的坑

- **应用已经发版（2026-12-27）：** 以后默认只通过签名 Web bundle 内部更新（改 `web/` → `cloud/publish_web.py` → 上传 manifest/bundle）。不要默认重建或发布 APK；凡需要重装 APP 的功能（Android 原生 Java、权限、包名、图标、minSdk 等）必须先提醒用户并确认后再做。
- 对外应用名统一是 **DeepSeek Learn**（安卓桌面名、网页 title、About、后台标题）；`xiwo` / `cn.xiwo.learning` / `xiwo_preferences` 只是历史内部标识和协议键，不要为了改品牌去改它们，否则会断开既有 IndexedDB、签名公钥路径和偏好消息兼容。
- 提示词不再写学生性别；语气、回复风格和人设由用户偏好决定，不写回系统/模式默认提示词。普通角色扮演仍允许（不得涉及娱乐作品或越界内容），低俗成人向角色扮演、极端主义和漫画/动画/小说/同人/电影/电视剧等娱乐内容边界放在固定 `system.safety`，不要再放回可改的默认聊天提示词。
- 思考始终开；只留低/高/最高。不要温度控件。
- 不要后台记忆/标题子模型；不要每轮自动整理。
- 辅导只做学习；记忆 tutors 只学习，聊天可带两类。不要把“问过/测试过”当作“学过”。
- 不要把动态前缀塞回 system（任何回合都不行；这是 2026-12-27 排查的根因）；日期用 `latest_reminder`，记忆/待命名/最近片段用 turnContext（API 里是 `role: "user"`, `name: "xiwo_turn_context"`）；`latest_reminder` 必须紧贴在真实 user 前。
- 用户偏好不要塞回 system、不要和用户原话拼在一起；必须是独立 `user` role 消息，且每条真实 user 前都使用那一轮快照，清空要发清空提示。DeepSeek 当前无 developer/单独 preference role，顶层 `user_id` 不是提示词。
- DeepSeek 客户端 function tools 与 `deepseek_web_search` 同用时必须开思考（关思考会 400）；当前客户端始终开思考。但绘图/记忆仍用隐藏文本块，不挂 API function tools。
- 用试用 API key 测完删除临时文件，不要把 key 写进仓库或最终回复。
