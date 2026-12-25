# 小希 Web 版交接 / 下一步安卓版

截至 2026-12-26。先读 `README.md`、`PROTOTYPE.md`、`web/prompts.js` 和本文件即可接手。

## 部署与架构

- 线上：<http://114.116.250.240:29911/>，nginx 静态目录 `/var/www/xiwo-layout-demo/`。
- 正式前端在 `web/`：原生 HTML/CSS/JS，无构建步骤。`index.html` → `prompts.js` → `app.js` → 本地 KaTeX。
- 不是服务器单体，也没有转发口：聊天由浏览器直接请求 `https://api.deepseek.com`。会话、记忆、设置、API key 都存在当前浏览器的 IndexedDB（`xiwo-tutor` / `kv` / `state`）。
- 因此服务器只有静态访问日志；看不到对话。此前讨论过的自动诊断上报**没有做**。开发者日志/用量后台也未做。
- `demo/` 只是早期布局稿。

## 已完成功能

- 辅导 / 聊天双模式、独立会话；思考（低/高/最高，始终开启）、引导/答题、联网搜索、图片/文件、家长锁、模型切换（Flash / Pro）。
- KaTeX：行内 `$...$`、块级 `$$...$$`，本地 `vendor/katex`。
- 记忆按 `scope: tutor|chat` 隔离；没有后台记忆子模型。主模型在需要时输出隐藏 `<xiwo-meta>`（title/add/update/delete），前端剥离、校验后写库；聊天记录里看不到这些块。
- 标题也由同一个主模型 `<xiwo-meta>` 给出。
- 缓存友好布局：开头 system 静态（固定规则 + 模式规则 + 家长提示词）；当前日期→每轮 `latest_reminder`；长期记忆 / 最近会话片段 / 待命名→每条 user 消息前的动态 system 消息，存到该 user 消息的隐藏 `turnContext`，旧轮次原样回传。`buildApiMessages` 里会把旧轮次的「待命名」去掉（仅一次）。
  - 不要再把记忆、日期、会话片段或待命名塞回开头 system；会重新破坏 DeepSeek 前缀缓存。
  - 上下文预算 `CONTEXT_CHAR_BUDGET = 800000` 字符；超了按完整轮次从最旧处裁。模型上下文 1M token。
- 函数绘图（AI 触发，学生不输入、不调参）：主模型输出隐藏 `<xiwo-plot>` JSON；`app.js` 里 `normalizePlotSpec`、`compilePlotExpression`（自写解析器，无 eval）、`buildPlotFigureHTML` 生成静态 SVG。
  - 支持直角坐标 `y=f(x)` 和极坐标 `r=g(θ)`；最多 2 张图/条回复、3 条曲线/张；`xRange` / `yRange` / `thetaRange` / `caption`；不连续的 `tan` 等会断段。
  - 图数据存在 assistant 的 `message.plots`，刷新后恢复；隐藏块不进正文，也不进后续 API 历史。
  - 没有隐函数（圆/椭圆方程）、参数曲线、交互缩放/滑块。
- 设置里的“系统提示词”现在显示实际发送的静态 system（不含每轮动态上下文）。

## 提示词配置（重要）

- 全部在 `web/prompts.js` 的 `window.XIWO_PROMPTS`：默认家长提示词、旧提示词迁移列表、身份、模式规则、家长前缀、记忆 meta 规则、`<xiwo-plot>` 说明、web search/LaTeX/安全、每轮上下文文字。
- `app.js` 只通过 `PROMPTS` 取值和动态拼接；改文案不需要动 app.js。
- `{{model}}` 会被模型显示名替换。`<xiwo-meta>` / `<xiwo-plot>` 的标签名和字段名是前端解析协议，不是文案，不能随便改。
- 改 `prompts.js` 的默认家长提示词，不会覆盖浏览器里已经保存过的 `settings.tutorPrompt` / `chatPrompt`（自定义值优先）；系统始终读取当前配置里的 system 文案。
- `buildTurnContext` 用 `turnContext` 配置里的 `prefix` / `titlePending`；`buildApiMessages` 的清理逻辑也读同一份，改这两项时一起生效。

## 已验证的点

- 模拟 QA：system 反复请求保持逐字相同；第 2→3 轮 messages 完全前缀一致，`latest_reminder` 紧贴 user；刷新后 `turnContext` 还在。
- 真实 API：4 轮对话正常；`latest_reminder` 与中途 system 均被接受；标题/记忆更新正常。
- 缓存命中：短对话真实命中只有 1024→1536 tokens（prompt 2679）。前缀修复已完成，但没有证明长对话命中率恢复；不能把“已修根因”说成“已验证高命中”。
- 绘图真实 API：二次函数 `y=x^2-2x-3`、极坐标 `r=2cos(3θ)` 均由模型自己输出 plot block 并在前端生成 SVG。可视化/移动宽度/刷新后保留/无控制台报错均检查过。
- 标题/绘图同轮：曾出现模型只输出 plot 没给 meta，已把“本轮上下文有《当前会话：待命名。》时本轮必须输出带 title 的 `<xiwo-meta>`”写进 meta 提示词并真实复测成功。

## 安卓版：尚未开始

没有 android 目录、Gradle 工程或 APK。下一步先做最小 WebView 壳：

- 首选：原生 Kotlin Android 工程 + `WebViewAssetLoader`，本地 `https://appassets.androidplatform.net/` 加载 `web/` 静态资源；不加构建链，把网页作为 assets 打包。
- `WebView` 配置：JS、DOM storage、允许 file chooser（`WebChromeClient.onShowFileChooser` 接拍照/文件），处理返回键/软键盘/edge-to-edge；最低 Android 10（W2）。
- 跨域：对话仍直连 `https://api.deepseek.com`，要确认从 `appassets.androidplatform.net` 发请求的 CORS 能通过（不通过就同源代理/调整）；不要因为 CORS 把 key 放到服务器。
- 平台标识：前端读 `window.XIWO_PLATFORM` 判断 `latest_reminder` 里的 `App/Web`；Android 壳需在页面脚本前注入 `XIWO_PLATFORM = "App"`。
- 旧 WebView 是主要风险（先用 W2 真机查 System WebView 内核）；当前 app 用了 `?.` 等现代语法，必要时做转译。SVG 基础功能可用，函数图最多几百点，无每帧动画。
- 存储沿用 WebView 的 IndexedDB；装 APK 前确认升级/卸载会不会清数据。`PROTOTYPE.md` 里“应用内更新”“开发者日志/用量后台”都还没做。
- 建议新开会话做安卓；不要在这条已很长的对话里继续叠。开新会话先发：“先读 D:\deepseek\deepseek_in_xiwo\README.md、HANDOFF.md、web/prompts.js，再继续安卓版。”

## 约束 / 不要重新引入的坑

- 学生是女高中生：平等尊重，不哄小孩。
- 思考始终开；只留低/高/最高。不要温度控件。
- 不要后台记忆/标题子模型；不要每轮自动整理。
- 辅导只做学习；记忆 tutors 只学习，聊天可带两类。不要把“问过/测试过”当作“学过”。
- 不要把动态前缀塞回 system；日期用 `latest_reminder`，记忆用 turnContext；`latest_reminder` 必须紧贴在对应 user 前。
- DeepSeek 客户端 function tools 与 `deepseek_web_search` 同用时必须开思考（关思考会 400）；当前客户端始终开思考。但绘图/记忆仍用隐藏文本块，不挂 API function tools。
- 用试用 API key 测完删除临时文件，不要把 key 写进仓库或最终回复。
