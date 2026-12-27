# DeepSeek Learn · Android WebView 壳

面向 **希沃 W2（Android 10 / API 29）** 的轻量原生壳。纯 Java + Android SDK，不依赖 AndroidX、Compose、OkHttp 或第三方 JS/网络库。Web 资源来自 `../web/`，由 Gradle 构建时同步进 APK，不复制第二份源码。

> **发版约定（2026-12-27）：** 应用已发版，后续默认只改 `web/` 走签名 Web bundle 内部更新；需要重装 APP 的原生功能（Java、权限、包名、图标、minSdk 等）必须先提醒用户并得到确认，不要默认构建新 APK。

## 构建

前置：JDK 17+、Android SDK Platform 35 与 Build Tools 35、可执行 `gradlew.bat`。

```powershell
cd D:\deepseek\deepseek_in_xiwo\android
.\gradlew.bat :app:assembleRelease
```

输出：`app\build\outputs\apk\release\app-release.apk`（签名后可直接安装）。

- 本地 `keystore\keystore.properties` + `keystore\xiwo-release.p12` 已在工作区生成，均被 `.gitignore` 忽略；**务必单独备份**。丢了它，以后 APK 不能用相同签名覆盖安装，只能卸载重装（会清掉 WebView 本地会话和 key）。
- 没有 keystore 时 `assembleRelease` 产出未签名 APK；`assembleDebug` 使用调试签名，不要拿它覆盖已安装的 release。
- 覆盖安装会保留 WebView 私有数据 / IndexedDB；卸载或清除应用数据会清掉本机会话、设置、key、Web bundle 缓存与待上报队列。

### 构建参数（`gradle.properties` 或 `-P`）

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `xiwoReportToken` | 空 | 可选上报头 `X-Xiwo-Report-Token`。与服务端 `XIWO_REPORT_TOKEN` 一致；这是防滥用标记，不是秘密的替代品。 |
| `xiwoBundledWebVersion` | `8` | APK 内置 `web/` 对应的整数版本（1.0.4 内置 Web v8，云端最新 v11 可内部更新）。APK 内置了更新的 Web 资源时要递增；云端 bundle 必须大于当前 active 与 badVersion 才会安装。 |

云端根地址已写死在 [`app/build.gradle`](app/build.gradle)：`http://114.116.250.240:29911/xiwo`，不再由 `-PxiwoCloudBaseUrl` 覆盖；更新读 `<base>/update/manifest.json`，上报发 `<base>/report`。改地址要同时改 gradle 常量和 `res/xml/network_security_config.xml`。
云端 2026-12-27 已上线并发布签名 Web bundle v11（manifest version=11），旧 APK 下载页已删除；已装且 active<11 的客户端可走自动更新。

默认 HTTP 例外只在 `res/xml/network_security_config.xml` 对 `114.116.250.240`、`10.0.2.2`、`127.0.0.1`、`localhost` 放开；其他地址使用 HTTP 会被系统拦截。改到其他域名请配 HTTPS，不要全局放开明文。

## 目标设备约束（W2 / Android 10）

- `minSdk 29`、`targetSdk 35`、`compileSdk 35`。Android 10 路径不调用 Android 11+ 的未保护 API；API 30+ 的 edge-to-edge/IME insets 单独放在 `Api30` 内部类。
- 主 Activity 处理屏幕方向/尺寸/键盘/density/fontScale 变化，不重建 WebView；状态栏浅色、输入法 `adjustResize`，有软键盘时页面可见。
- `WebChromeClient.onShowFileChooser` 接页面的“拍照 / 选择图片或文件”：
  - 拍照走 `ACTION_IMAGE_CAPTURE` + 自带的 `XiwoFileProvider`（`content://cn.xiwo.learning.files/camera/<名字>`），只暴露 `cache/shared/camera`；不申请相机/存储权限。
  - 文件选择走 SAF `ACTION_GET_CONTENT`/`createIntent()`，支持 multiple/accept types，不申请外部存储权限。
  - 相机输出文件保留 10 分钟供 WebView 读取，启动时清理 24 小时以前的缓存。
- WebView 禁用 file/content URL 访问、文件跨源、混合内容、弹窗和多窗口、Zoom；允许 JS、DOM storage、database。外部 http(s) 链接交给系统浏览器，`javascript:`/`file:`/`intent:` 等留在应用内拒绝。
- 硬件返回键先问 `window.XiwoHandleBack()`（设置、软件信息、记忆页、侧栏），否则走 WebView history / finish。
- `allowBackup=false`：不会把包含 API key 的 IndexedDB 交给系统云备份。
- 真机仍需确认 W2 当前 System WebView 版本。页面沿用已有 `?.` 等语法；如果内核过旧导致 `XIWO_TELEMETRY.ready()` 永不触发，壳会按 bundle 启动失败回滚，此时可在内置 Web 版本上排查，或先升级 W2 的 Android System WebView。

## 运行结构

```
filesDir/
  xiwo_web/
    bundled/                  APK assets/web 的私有副本（首次启动/APK 升级后）
    downloads/v<版本>-<sha8>/ 已验签的云端 Web 包
    state.json               active / previous / badVersion / verified
    bundled.stamp            versionCode:bundledWebVersion，检测 APK 升级
  telemetry/queue.jsonl      未送达的日志/用量事件（最多 1200 条）
shared_prefs/xiwo_native     随机 device_id
```

- `https://appassets.androidplatform.net/index.html` 由 `shouldInterceptRequest` 拦截，完全从当前已加载的私有目录提供，不访问网络。
- `WebAssetServer` 固定当前页面 pin 的 root，云端包在后台安装为 active 也不会让旧页面混用新资源。
- WebView 源保持 `https://appassets.androidplatform.net`，升级 Web bundle 不改变 origin，所以 IndexedDB 会话/key/设置保留。对话仍由页面直连 `https://api.deepseek.com`，服务器不转发对话。
- 页面用 `window.XiwoNative` 检测安卓壳并设置 `latest_reminder` 平台为 `App`（不改 reminder 格式）。`getRuntimeInfo()` 提供 App 版本、Web bundle 版本和来源，设置页/软件信息会显示。

## 云端 Web 资源更新

1. 页面 `init()` 完成后 `XIWO_TELEMETRY.ready()` → `XiwoNative.webReady()`，后端标记 candidate 已验证并启动一次后台检查（每个进程一次）。
2. 下载 `<base>/update/manifest.json`，按固定 canonical 串验证 `SHA256withRSA`（公钥 `assets/xiwo_web_public_key.pem`，RSA-3072）。**验签在下载 bundle 之前**。
3. 拒绝：`schema` 非 1、版本不大于 active/badVersion、`minAppVersionCode` 超过当前 App、超过 16MB、URL 非法、HTTPS 清单降级到 HTTP bundle。
4. 下载 zip 到私有临时文件（HTTPS 清单里的 `bundleUrl` 若解析成 HTTP 会拒绝；不信任 HTTP 内容为可执行）；校验字节数与 SHA-256。
5. `ZipInputStream` 解到 `downloads/staging-*`：拒绝绝对路径、反斜杠、空段/`.`/`..`、重复条目、symlink 无解；上限 2000 条 / 64MB 解压；必需文档缺失即拒绝。
6. 原子把 staging 改名为 `downloads/v<版本>-<sha8>`，写 `state.json` 的 active（`verified=false`），保留 previous；**本次启动仍显示旧页，下次冷启动加载新页**。
7. 下次启动加载 candidate，页面 `webReady` 后写 `verified=true`。若主帧 HTTP/加载错误、20 秒未收到 `webReady` 或 `onRenderProcessGone`，自动 `rollback` 到 previous（无效则回内置包），把坏版本写入 `badVersion`，清理旧目录，不让它反复失败。坏版本号不升，服务端发布新版本才能重试。
8. **服务器离线/超时/5xx/坏 JSON**：没有界面提示、不重试轰炸、不写错误日志上报；只有成功安装、验签/包完整性拒绝、回滚会记本地诊断事件（后两者可排查坏发布）。
9. 验签失败/哈希不符/包损坏都会保留旧版本。更新成功后如果 native 代码不兼容，需客户端 `minAppVersionCode` 把关或发布新 APK。

公钥与私钥在 `cloud/`：私钥只在本机，发布脚本签名；轮换密钥需要新版 APK。发布命令见 `../cloud/README.md`。云端发布版本会自动递增，旧 zip 保留。

> 覆盖范围：`web/` 下全部静态资源（HTML、CSS、JS、KaTeX 字体/脚本）都可随 bundle 更新。原生 Java、权限、targetSdk、应用图标等仍只能通过新 APK 更新；WebView 内核本身由系统负责。

## 日志与用量上报

- JS 受控调用 `window.XIWO_TELEMETRY.log/usage`；`XIWO_TELEMETRY` 不公开原话、API key、附件、偏好或任意网络入口。
- `log` 事件：`app_ready`、`api_request`（模型/模式/状态/耗时/HTTP 状态/错误类别与错误码，绝无原始 API 报错文本、prompt 或回复文本）、`web_error`、`unhandled_rejection`、`web_console_error`、`parent_settings_saved`、`preferences_saved`（只发 length/empty，不发偏好正文）。安卓原生补 `app_open`、`web_boot_verified`、`update_installed`、`update_rejected`、`update_rollback`。
- `usage` 事件直接来自 DeepSeek 流式响应最后一个 chunk 的 `usage`：`prompt_tokens`、`completion_tokens`、`total_tokens`、`prompt_cache_hit_tokens`、`prompt_cache_miss_tokens`、`completion_tokens_details.reasoning_tokens`（并兼容 `prompt_tokens_details.cached_tokens` 等别名）。无 usage 的失败/打断请求也会记一条 `hasUsage=false` 的请求记录，token 为 0。
- 事件经 `@JavascriptInterface` 进入 `TelemetryStore`（JavaBridge 线程）→ 单线程串行 worker → app 私有 `telemetry/queue.jsonl`（JSONL，最多 1200 条）→ 达到批量或启动/前后台时 POST `<base>/report`。
- 后台请求连接 3s / 读取 6s；断网用 `ConnectivityManager` 跳过；失败保留队列，60s 起步指数退避到 5 分钟；`flushNow()` 在 `onStart/onStop` 提前触发。最多 50 events 或 56k 字符一批，请求体硬限 96KB。
- 所有网络异常、文件异常、server 401/403/5xx 都吞掉，不 Toast/不弹窗/不阻塞 UI/不导致对话失败。云端不可达时只是队列暂留，超过 1200 条丢最旧。
- `device_id` 是首次启动生成的随机 UUID，只存 SharedPreferences；无广告 ID、账号、联系人、精确位置。上报字段：device_id/session_id/platform/appVersion/appVersionCode/webVersion/deviceModel/systemVersion/sdkInt + events。
- 页面 Web 版同样有 `web/telemetry.js` 的本地队列 + fetch（默认指向 29911 `/xiwo`，`window.XIWO_CLOUD_BASE=""` 可关闭）；壳内只用 native 队列，避免双份。

云端接收、管理页、令牌和 SQLite 汇总在 `../cloud/README.md`。

## 开发核查（不写自动化测试）

按工作区约定不新增测试文件；可人工做的最小核查：

```powershell
# JS / Python 语法
node --check ..\web\app.js
node --check ..\web\telemetry.js
python -m py_compile ..\cloud\xiwo_cloud.py ..\cloud\publish_web.py

# 构建并验证签名
.\gradlew.bat :app:assembleRelease
& "$env:ANDROID_HOME\build-tools\35.0.0\apksigner.bat" verify --verbose --print-certs app\build\outputs\apk\release\app-release.apk
```

真机验收（需 W2 与真实 key，当前环境没做）：安装后首先填两把 key；发一条短消息看流式、标题；点“设置 → 我的偏好”保存一句偏好并按返回/发送，确认气泡内容无偏好文字；点“图片 / 文件”确认 SAF 和相机回调；重启看 Web bundle 版本；停掉云端或断网后再启动，确认无弹窗且 20 秒内页面正常；上传一次测试日志/用量后看 `/xiwo/admin/` 汇总。

本机已做过且通过的核查（没有测试文件）：`assembleRelease` + `lintRelease`（0 error）、`apksigner verify`（v2 签名）、APK 内 `web/*` 与源码 SHA-256 一致、签名清单 `verify_manifest.mjs`、云端试起后的 manifest/bundle/上报/去重/管理 API/CORS、Chrome headless 下三轮发送验证 system 不变且旧消息前缀不变、偏好位置与清空落盘、DeepSeek API 对 `https://appassets.androidplatform.net` 的 OPTIONS 预检放行。

云端 29911 与旧 APK 下载页的替换已完成（2026-12-27）。已知未做：Android 10 真机实测、旧 WebView 语法降级、APK 内自动升级（仍通过安装新 APK）。
