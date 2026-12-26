# DeepSeek Learn 云端后台与 Web 资源发布

一个只用 Python 标准库的轻量服务，做三件事：

1. 发布经过 RSA-3072 签名的 Web 资源包与清单（供安卓壳静默更新）；
2. 接收 App / 网页的日志和 token 用量元数据，存 SQLite（可重复上报去重）；
3. 提供带管理口令的轻量开发者后台：汇总用量、缓存命中率、失败请求和诊断日志。

它**不接收对话**，也不代理 DeepSeek 请求。对话仍由客户端直接去 `https://api.deepseek.com`。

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
- APK 内置 `web/` 版本由 `android` 的 `-PxiwoBundledWebVersion=N` 标记；APK 里内置了更新的 Web 时要递增，避免被旧云端包“降级”或版本比较错乱。当前 1.0.3 构建对应 4。

## 启动服务

```powershell
$env:XIWO_ADMIN_TOKEN = "<一个足够长的随机管理口令>"
# 可选：要求客户端带 X-Xiwo-Report-Token
$env:XIWO_REPORT_TOKEN = "<上报防滥用标记>"
python cloud\xiwo_cloud.py serve --host 127.0.0.1 --port 8787 `
  --data cloud\data --public cloud\public
```

- 默认只绑定 `127.0.0.1:8787`，部署时前面放 HTTPS 反向代理。不要再把无 TLS 的 8787 直接暴露公网。
- 也可以给 `serve` 传 `--admin-token` / `--report-token`。管理口令必填，未提供会拒绝启动；上报 token 可选。
- 健康检查：`GET /healthz` → `{"ok":true}`。服务不打印访问路径/请求体（避免管理 token/上报细节进日志）。
- SQLite 在 `cloud/data/xiwo.sqlite3`（WAL 模式）。备份时一并保留 `-wal`/`-shm` 或先停服务再拷。`cloud/data` 已忽略，不提交。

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

安卓构建把云端根指到 nginx 暴露的 HTTPS 前缀：

```powershell
cd android
.\gradlew.bat :app:assembleRelease -PxiwoCloudBaseUrl=https://example.com/xiwo `
  -PxiwoReportToken=<与服务端 XIWO_REPORT_TOKEN 相同>
```

不配置则默认 `http://114.116.250.240:29911/xiwo`。目前线上 29911 是旧 HTTP 试用站，当前环境无法验证它已经上线此后台；如果它离线/没有该路径，App 和网页的更新/上报会按设计静默忽略，不影响本地资源加载和 DeepSeek 对话。上线时还要把 `cloud/public/update/` 发布到该路径或按上面反代。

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

管理页：<http://127.0.0.1:8787/xiwo/admin/>。输入管理口令后看总请求、总 tokens、前缀缓存命中率、失败请求、按模型/按天、日志和用量明细；口令只存该浏览器 `sessionStorage`，请求用 `Authorization: Bearer`。管理 API 无有效口令返回 401。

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
- `XIWO_REPORT_TOKEN` 配置后，服务要求 `X-Xiwo-Report-Token` 完全一致，否则 403；安卓构建参数 `-PxiwoReportToken` 会把它加在每次上报头里。这个 token 会随 APK 分发，只能防误报/普通滥用，不是强鉴权；不要和管理口令混用。
- 管理页本身公开（只有 HTML/CSS/JS），所有数据 API 都要管理口令；前端的设置/日志内容全部用 `textContent`/HTML 转义渲染。CSP 禁止外链，页面不加载任何外部资源。

## 本地命令行检查（不写自动化测试）

```powershell
python cloud\xiwo_cloud.py summary --db cloud\data\xiwo.sqlite3 --days 7
python -m py_compile cloud\xiwo_cloud.py cloud\publish_web.py
```

云端服务完全是独立目录，不修改主 Web 的部署；是否把 `/xiwo/` 路由加到线上 nginx 属于上线步骤，需既有的服务器权限。当前没有把 29911 的 nginx 配置/服务器操作硬编码进代码。
