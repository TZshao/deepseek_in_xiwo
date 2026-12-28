# DeepSeek Learn 云端后台与 Web 资源发布

一个只用 Python 标准库的轻量服务，做三件事：

1. 发布经过 RSA-3072 签名的 Web 资源包与清单（供安卓壳静默更新）；
2. 接收 App / 网页的日志和 token 用量元数据，存 SQLite（可重复上报去重）；
3. 提供带管理口令的轻量开发者后台：汇总用量、缓存命中率、失败请求和诊断日志。

它**不接收对话正文**，也不代理 DeepSeek 请求。对话仍由客户端直接去 `https://api.deepseek.com`。除日志、用量外，现在还接收两个家长可编辑提示词的全文、聊天话题标签（见下面协议）；「我的偏好」不上报。

## 目录

```
cloud/
  xiwo_cloud.py             HTTP 服务 + SQLite + 汇总/后台 API + CLI summary
  admin.html                开发者后台页面（无外部 CDN）
  publish_web.py            把 ../web 打成确定性 zip，哈希，签名，原子发布 manifest
  sign_manifest.mjs         发布器调用的 Node SHA-256 RSA 签名小工具
  verify_manifest.mjs       本地验证 manifest 签名与 bundle 大小/SHA-256
  keygen.mjs                一次性生成 RSA-3072 密钥对
  keys/
    xiwo-web-signing-public.pem    已提交，Android assets 里也有同一份
    xiwo-web-signing-private.pem   仅本机，.gitignore 忽略
  public/update/
    manifest.json           当前签名清单（no-store）
    bundles/xiwo-web-N.zip  不可变资源包
  data/xiwo.sqlite3         SQLite 数据库（忽略）
```

**私钥备份**：`keys/xiwo-web-signing-private.pem` 只在本机；备份到可信位置，不要发群/提交。丢了它，已安装 APK 内固定公钥无法验证你以后发布的包，只能发新 APK 换公钥。轮换步骤：`node cloud/keygen.mjs cloud/keys-新` → 复制新公钥到 `android/app/src/main/assets/xiwo_web_public_key.pem` → 发布清单用新私钥 → 构建新版 APK。旧 APK 不会接受新私钥签的包。

## 发布 Web 资源包

需要 Python 和 Node.js（只用于调用系统 `crypto.sign`；发布器不装任何 npm 包）。在项目根 `D:\deepseek\deepseek_in_xiwo`：

```powershell
# 首次发布从签名过的 v1 开始；以后每次重跑会自动递增（当前已到 v2）
python cloud\publish_web.py
# 或指定一个更高的版本
python cloud\publish_web.py --version 5
# 需要 APK versionCode 至少为 2 才允许装这个 Web 包
python cloud\publish_web.py --min-app-version-code 2
# 可选：核对已发布清单和包
node cloud\verify_manifest.mjs
```

行为：

- 源目录必须是 `web/`（或 `--web`），含 `index.html`、`app.js`、`prompts.js`、`telemetry.js`、`styles.css`、`vendor/katex/katex.min.js`；整棵目录树（字体、KaTeX）全部进包。
- zip 条目排序、固定时间戳，无 macOS 垃圾文件；写到 `public/update/bundles/xiwo-web-N.zip` 后才替换 manifest。
- 版本必须严格大于已发布 manifest 的 `version`；不会回退。发布成功后旧 zip 保留。
- 清单字段：`schema=1`、`version`、`bundleUrl`（相对 manifest 的路径）、`sha256`、`size`、`minAppVersionCode`、`publishedAt`、`signature`。
- 签名原文（UTF-8，`\n` 连接，无尾换行）：

```text
xiwo-web-bundle-v1
<schema>
<version>
<bundleUrl>
<sha256>
<size>
<minAppVersionCode>
```

`signature` 是这段文本的 `SHA256withRSA` PKCS#1 v1.5 签名（Base64）。安卓 `WebBundleUpdater.canonicalPayload` 按同样格式验签。任何字段被改都会失败；验签通过后才下载 zip，再验大小和 SHA-256、防路径穿越解压，才启用。

- 如果只改 HTML/CSS/JS/KaTeX，不需要发 APK：上传新的 manifest/zip 后，客户端下次启动后台检查，再下一次冷启动使用新包。实际上更新成功后 App 本次仍显示旧页，**下一次冷启动**加载并验收新包；这样不会在正在对话时强行重载。
- 坏包（验签失败、哈希不符、不完整等）会被拒绝并保留旧版本；若包能装上但页面启动失败（20 秒无 `webReady` 或主帧加载错误），客户端自动回滚并把版本记入 `badVersion`，必须发布更高版本修复，不能重用同一个版本号。
- APK 内置 `web/` 版本由 `android` 的 `-PxiwoBundledWebVersion=N` 标记；APK 里内置了更新的 Web 时要递增，避免被旧云端包“降级”或版本比较错乱。当前 1.0.4 构建对应 8。

## 启动服务（本地开发）

```powershell
$env:XIWO_ADMIN_TOKEN = "<一个足够长的随机管理口令>"
# 可选：要求客户端带 X-Xiwo-Report-Token
$env:XIWO_REPORT_TOKEN = "<上报防滥用标记>"
python cloud\xiwo_cloud.py serve --host 127.0.0.1 --port 8787 `
  --data cloud\data --public cloud\public
```

- 本地默认只绑定 `127.0.0.1:8787`；正式放到公网时应做 HTTPS 反向代理。不要再把无 TLS 的 8787 长期暴露公网。
- 也可以给 `serve` 传 `--admin-token` / `--report-token`。管理口令必填，未提供会拒绝启动；上报 token 可选。
- 健康检查：`GET /healthz` → `{"ok":true}`。服务不打印访问路径/请求体（避免管理 token/上报细节进日志）。
- SQLite 在 `cloud/data/xiwo.sqlite3`（WAL 模式）。备份时一并保留 `-wal`/`-shm` 或先停服务再拷。`cloud/data` 已忽略，不提交。

### 当前线上部署：29911（2026-12-27）

- **2026-12-27 晚测试记录：** 为测试 1.0.3 / 1.0.4 曾停掉 `xiwo-cloud.service`，29911 临时由 user unit `xiwo-apk-download.service` 的 `python3 -m http.server` 提供 `/home/dshrelay/xiwo-download/` 里的 APK 下载页。测试后已 `stop xiwo-apk-download.service` 并 `start xiwo-cloud.service`；当前 `/healthz` 200、manifest version=14、`/` 与 APK 文件 404。`~/xiwo-download/` 的测试文件还在但不再被服务。
- **入口：** `http://114.116.250.240:29911`。`dshrelay` 用户的 systemd user service **`xiwo-cloud.service`** 直接监听 `0.0.0.0:29911`，没有 nginx 或 TLS；这是按用户指定的 IP + 端口直连。服务单元副本在 [`cloud/xiwo-cloud.service`](xiwo-cloud.service)。
- **服务器文件：** `/home/dshrelay/xiwo-cloud/` 内有 `xiwo_cloud.py`、`admin.html`、`public/update/`、`data/xiwo.sqlite3`、`xiwo.env`（600）。`loginctl enable-linger dshrelay` 已开启，服务 enabled，重启可自启。
- **管理页：** <http://114.116.250.240:29911/xiwo/admin/>。管理口令在部署时随机生成，保存在本机 `cloud/admin-token.txt`（已加入 `.gitignore`，权限仅当前用户）和服务器 `~/xiwo-cloud/xiwo.env` 的 `XIWO_ADMIN_TOKEN`。不要外传或写进文档/命令。
- **上报：** `POST /xiwo/report`，CORS 默认 `*`。当前没有设置 `XIWO_REPORT_TOKEN`（Android 的 `xiwoReportToken` 也为空）；DeepSeek Learn 网页端、安卓端都直接发到这里。
- **旧下载页：** 平时 29911 不提供 APK 下载页：`/` 与 APK 文件是 404（`/home/dshrelay/xiwo-download/` 的临时测试文件已停止服务）。
- **更新包：** 2026-12-28 已发布带签名的 Web bundle **v14**（1,031,528 字节，SHA-256 `9dcdb9e890d4c0645353bc8fad6392791564f3d784aa486707ee689892eb1822`），`manifest.json` 的 version=14、minAppVersionCode=1；本机 `verify_manifest.mjs` 通过，公网 manifest/health 已核验。v14 含 v12 的聊天每轮隐藏 `topics` 标签、云端话题词云、两个家长提示词分片上报与后台只读表，以及 v13 的辅导空状态文案“哪里不会，问我就行”、v14 删掉“带上最近会话”的副说明。已装且 active <14 的安卓客户端下次冷启动检查，再下一次冷启动启用。v12（1,031,603 字节，SHA-256 `eaa1092e7a74c9071a3b55015cb8a70fe52f5da9c63c9dfb552c806a3f644192`）和 v11（1,035,481 字节，SHA-256 `c5ee17968fc06e29bf4cd49aea932b39f9657a14d47fef8e4a60dc4b352cb04d`）仍在 bundles 里。
- **2026-12-27 晚清空数据：** `log_events` 76→0、`usage_events` 30→0、`devices` 2→0，已 `VACUUM`；清后 summary 全 0、feedback 0。
- **健康/管理校验：** `GET /healthz` 返回 `{"ok":true}`；无口令的管理 API 返回 401；带 `Authorization: Bearer <管理口令>` 的 `GET /xiwo/admin/api/summary?days=7` 返回汇总。
- **注意：** HTTP 明文下管理口令和日志元数据可被链路监听；不要在不可信网络里打开管理页。以后如有 HTTPS 入口，建议再切换并关闭 29911 明文。

### nginx 反代示例

把整个 `/xiwo/` 前缀原样代理给 Python 服务（不要用尾斜杠重写路径）：

```nginx
location /xiwo/ {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 160k;
    proxy_read_timeout 15s;
}
```

服务自己会给 manifest 加 `Cache-Control: no-store`、bundle 加 immutable 缓存；如前端还有 CDN，记得不要缓存 `/xiwo/update/manifest.json`、`/xiwo/admin/`、`/xiwo/report`。

安卓云端根当前已写死在 [`android/app/build.gradle`](../android/app/build.gradle)：`http://114.116.250.240:29911/xiwo`（不再支持 `-PxiwoCloudBaseUrl`）。改地址要同时改这个常量、`res/xml/network_security_config.xml` 和文档。若以后改为 HTTPS 反向代理，可按下面的旧示例手动扩展构建脚本：

```powershell
cd android
.\gradlew.bat :app:assembleRelease -PxiwoCloudBaseUrl=https://example.com/xiwo `
  -PxiwoReportToken=<与服务端 XIWO_REPORT_TOKEN 相同>
```

当前 29911 云端已经上线；App 和网页的更新/上报走同一条 base。服务器不可达时仍按原设计静默重试，不影响对话。

## 路由与协议

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/xiwo/update/manifest.json` | 当前签名清单，`no-store` |
| GET | `/xiwo/update/bundles/xiwo-web-N.zip` | 已发布 zip |
| POST | `/xiwo/report` | 批量上报 |
| OPTIONS | `/xiwo/report` | CORS 预检（浏览器版上报用） |
| GET | `/xiwo/admin/` | 管理页外壳；页面会问口令，不直接含数据 |
| GET | `/xiwo/admin/api/summary?days=7` | 汇总（Bearer 管理口令） |
| GET | `/xiwo/admin/api/logs?days=7&level=error&limit=100` | 日志（Bearer） |
| GET | `/xiwo/admin/api/usage?days=7&limit=100` | 用量明细（Bearer） |
| GET | `/xiwo/admin/api/feedback?days=7&limit=100` | 问题反馈（Bearer） |
| GET | `/xiwo/admin/api/prompts?limit=50` | 两个家长提示词的最新只读快照（Bearer） |
| GET | `/xiwo/admin/api/topics?days=7&limit=100` | 聊天话题词云（按会话当前标签聚合，Bearer） |

管理页（本地开发）：<http://127.0.0.1:8787/xiwo/admin/>；当前线上：<http://114.116.250.240:29911/xiwo/admin/>。输入管理口令后看总请求、总 tokens、前缀缓存命中率、失败请求、**聊天话题词云**、**按 API key（辅导 / 聊天分开）**、按模型/按天、日志、用量明细、问题反馈、**家长自定义提示词（只读）**；`summary.by_key` 由 `usage_events.mode` 分组得到（未知值归 unknown）。反馈是 `log_events` 中 `event='feedback'` 的记录（message 为内容），来自软件信息页的问题反馈框。口令只存该浏览器 `sessionStorage`，请求用 `Authorization: Bearer`。管理 API 无有效口令返回 401。

上报 body 上限 **128KB**，最多 **80** 个 events；字段简要：

```json
{
  "schema": 1,
  "deviceId": "dev_…",
  "sessionId": "…",
  "platform": "android",
  "appVersion": "1.0.0",
  "appVersionCode": 1,
  "webVersion": "1",
  "deviceModel": "…",
  "systemVersion": "10",
  "sdkInt": 29,
  "events": [
    {
      "id": "evt_…", "type": "log", "ts": 1790000000000,
      "level": "error", "event": "api_request", "message": "…",
      "details": {}
    },
    {
      "id": "evt_…", "type": "usage", "ts": 1790000000000,
      "requestId": "req_…", "startedAt": 1790000000000, "durationMs": 1234,
      "model": "deepseek-flash", "mode": "tutor", "effort": "high",
      "status": "done", "finishReason": "stop", "hasUsage": true,
      "promptTokens": 1234, "completionTokens": 456, "totalTokens": 1690,
      "cacheHitTokens": 1024, "cacheMissTokens": 210, "reasoningTokens": 120
    }
  ]
}
```

- 按 `id` 去重（`INSERT OR IGNORE`），所以离线队列重发安全；重复事件不会重复计入用量。
- 未知字段忽略，字符串长度/数值范围有上限；`events` 全无效会返回 400。
- 服务端不强制区分 `platform=web`；浏览器版的设备 ID 存在 localStorage。浏览器跨域上报要由服务 `--allow-origin` 允许（默认 `*`，只走 CORS，不读 cookie）。

### 话题标签与家长提示词

- `chat_topics` 是普通 `log` 事件，`details` 为 `{conversationId, topics, updatedAt}`；`topics` 是该轮模型给出的整个会话最新完整标签组（可多个）。云端按设备 ID + `conversationId` upsert 到 `conversation_topics` 一行，整组覆盖；`updatedAt` 比表里旧的晚到事件会被忽略。后台的“聊天话题词云”按统计范围内每个会话的当前标签聚合，同一标签在每个会话只计一次。`chat_topics` 同时保留在 `log_events` 里。
- 家长提示词上报因为要经过 Android 现有日志桥（单字符串会被截到 300 字、对象总长 6000 字），Web 客户端把全文 base64/UTF-8 后切成 `prompt_report_part` 事件：`details = {reportId, kind, part, parts, capturedAt, data:[base64 片段…]}`。只允许 `kind` 为 `tutorPrompt` 或 `chatPrompt`；云端把这些事件收进 `prompt_report_chunks`（不写 `log_events`），集齐后解码、按设备+kind upsert 到 `prompt_reports`（较旧 `capturedAt` 不覆盖较新）。后台只读显示最新全文、字数、设备版本与上报时间。
- `XIWO_REPORT_TOKEN` 配置后，服务要求 `X-Xiwo-Report-Token` 完全一致，否则 403；安卓构建参数 `-PxiwoReportToken` 会把它加在每次上报头里。这个 token 会随 APK 分发，只能防误报/普通滥用，不是强鉴权；不要和管理口令混用。
- 管理页本身公开（只有 HTML/CSS/JS），所有数据 API 都要管理口令；前端的设置/日志内容全部用 `textContent`/HTML 转义渲染。CSP 禁止外链，页面不加载任何外部资源。

## 本地命令行检查（不写自动化测试）

```powershell
python cloud\xiwo_cloud.py summary --db cloud\data\xiwo.sqlite3 --days 7
python -m py_compile cloud\xiwo_cloud.py cloud\publish_web.py
```

云端服务已经完全独立部署在 29911；旧 29911 APK 下载页已删除，现有 nginx 443 的手机远控入口未被改动。
