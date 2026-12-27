# 缓存命中率排查始末（2026-12-27）

这份记录留存一次真实排查的完整过程：最初观察到的低命中、实验数据、错误归因及其反证、最终定位、代码修复、复测结果，以及参考的公开资料。结论先行：

- 不是“静态 `tools` 声明必然破坏前缀缓存”。真正的问题是 **DeepSeek Learn 在每条用户消息前插入了一条独立的 `role: "system"` 的 `turnContext`**。在 DeepSeek V4.1 Flash 的 Chat Completions 路径上，这种历史中间的 system 消息会重切缓存前缀；开启联网工具时尤其明显。
- 修复：`turnContext` 改走 user 轨道（`role: "user"`, `name: "xiwo_turn_context"`），固定 system 只出现一次在开头；顶层 `tools` 不动。
- 还修了一处独立的问题：标题生成后删旧 `turnContext` 里的“待命名”，会改写已经发出去的历史前缀。现在历史快照不可变。
- 修复并开启联网查询后，10 轮真测输入 42,708、命中 26,880（62.9%），第 10 轮 76.2%；修复前同前 10 轮命中率为 29.9%。剩余未命中里，每轮约 1,000 tokens 来自 Chat Completions 的工具声明固定开销。

以下数字都是 `deepseek-flash`、`reasoning_effort: "low"`、真实 `/chat/completions` 请求返回的 `usage`；测试驱动的是本地 `web/` 正式前端，不是另写的模拟接口。

## 1. 最初现象

用户反馈“缓存命中率太低，不对劲”。2026-12-27 当天，用同一段 12 轮导数辅导对话（联网查询默认开启）实测：

| 场景 | 轮数 | prompt tokens | 命中 | 未命中 | 命中率 | 输出 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 联网开启，自动连续发 | 12 | 58,263 | 16,896 | 41,367 | 29.0% | 7,131 |
| 联网开启，每轮等 10 秒 | 12 | 63,811 | 20,608 | 43,203 | 32.3% | 7,905 |

前 10 轮的联网开启原始结果是：prompt 44,088、命中 13,184，即 **29.9%**。

命中长期卡在 1,280–1,920 tokens，远低于当时已经增长到 7,318 的 prompt。等待 10 秒没有改善，基本排除“缓存还没写完”。另外，在生成标题后，旧代码会把旧消息里的“当前会话：待命名。”删掉；对照每次请求的 messages，从第 2 条消息开始前缀不一致，命中出现一次额外下降。这是一处独立的前缀改写问题。

## 2. 最初的误判：以为是 `deepseek_web_search`

联网开关同时改变两件事：

1. 请求顶层多出 `tools: [deepseek_web_search, deepseek_read_url]`；
2. 固定 system 里多出“当前已开启联网查询……”的规则文字。

当时只做了联网开/关这一组 A/B：

| 场景（修复前） | 轮数 | prompt | 命中 | 命中率 |
| --- | ---: | ---: | ---: | ---: |
| 联网开启，自动连续发 | 12 | 58,263 | 16,896 | 29.0% |
| 联网关闭 | 8 | 23,961 | 19,840 | 82.8% |

于是错误地写成“`deepseek_web_search` 工具声明是主因”，改了 README/HANDOFF，还建议用户关联网。**这个结论是错的，已撤回。**

进一步拆开的对照实验（均用随机 tag 隔离系统提示、每轮隔 12 秒）：

| 对照 | 三轮 prompt | 三轮命中 |
| --- | --- | --- |
| 简单 messages，无 tools | 349 / 412 / 555 | 0 / 256 / 384 |
| 简单 messages + 两个联网 tools | 1,346 / 1,397 / 1,534 | 0 / 256 / 384 |
| 每轮加偏好/日期/一段 system 上下文，无 tools | 468 / 660 / 921 | 0 / 384 / 640 |
| 每轮加偏好/日期/一段 **system** 上下文 + tools | 1,465 / 1,633 / 1,891 | 0 / 384 / **384** |

能看出来：

- `deepseek_web_search` 的声明确实增加了约 1,000 tokens；但“只加 tools、没有中途 system”的简单对照，命中仍然在增长。
- 无 tools 时，带中途 system 上下文的对照命中也在增长（384→640）。
- **只有 tools + 中途 system 上下文同时存在时，命中停在 384→384。**
- `deepseek_read_url` 单独声明的影响很小（prompt 350→413→564，命中正常增长）；回传 `reasoning_content` 也没有改善。

所以其实是“带工具时，历史里的 system 消息触发了缓存前缀重切”，而不是 tools 字段本身有罪。用户指出“工具描述没变，为什么会破坏缓存”是对的，这也促使我们继续查公开 issue 和 DSH 源码。

## 3. 公开资料和 DSH 的印证

### OpenCode 的同类 issue

- [anomalyco/opencode#76312](https://github.com/anomalyco/opencode/issues/76312)：DeepSeek V4.1 Flash 的 Chat Completions 中，会话中途出现独立的 `role: "system"` 指令更新后，缓存命中从完整上下文掉到约 1.4 万 tokens；一次会话 **13 次指令更新、12 次缓存下降、约 5.3M tokens 重新计为未命中**。`user` 角色包 `<system-update>` 的 fallback 不受影响。
- [anomalyco/opencode#76342](https://github.com/anomalyco/opencode/pull/76342)：对应的修复，明确把“standalone `role: system` mid-conversation re-keys the prompt cache”写成根因。
- 备注：该 issue 的维护者复现的是 OpenCode Go 路由；它是公开复现，不是 DeepSeek 官方公告，最终判断仍结合本项目的真实请求。

### vLLM 的模板合并问题

- [vllm-project/vllm#60537](https://github.com/vllm-project/vllm/issues/60537)：DeepSeek-V4.1-Flash 的 `/v1/messages` 在不带显式 `--chat-template` 时，会把中途 system 消息合并提升到开头 system，导致每加一条 system reminder 就改变前面的 prompt 前缀。报告里合成 token 序列的公共前缀为 **6,713 → 51**；用官方模板保留原位后不再复现。
- [vllm-project/vllm#56520](https://github.com/vllm-project/vllm/pull/56520)：Claude Code 每轮追加 system reminder 的案例，`cache_read_input_tokens` 长期钉在 8192/12288，上下文涨到 84K；修复为 DeepSeek V4/V4.1 encoder 声明支持原地 inline system 后，命中跟随后续请求逐轮增加。

这些是公开实现里的复现，不是 DeepSeek 托管 API 的内部源码；它们说明“中途 system 被上提/重排 → 前缀失效”是一个实际存在的客户端/模板陷阱，也解释了为什么**静态 tools 描述本身不会变，却仍可能和它组合出低命中**。

### DSH（DeepSeek Harness）源码的做法

本地提取的 DSH 源码显示：

- DeepSeek adapter 走 Anthropic 兼容的 **Messages API `/v1/messages`**，不是 `/chat/completions`：[dsh-llm-deepseek/adapter.ts](../mobile-remote/research/_src_all/dsh-llm-deepseek/adapter.ts#L127-L153)。其模型目录也给 `deepseek-flash` 声明 `systemPromptUpdate: 'in-history'`（这个能力字段在项目 `/models` 的 `api_capabilities.anthropic_messages` 下）。
- 稳定 system 是顶层 `system` 字段，工具定义是顶层 `tools`；请求体没有把工具说明塞进 messages：[serialize.ts](../mobile-remote/research/_src_all/dsh-llm-deepseek/serialize.ts#L151-L168)。
- 每轮动态的 runtime context 用 `createUserMessage` 包装成用户侧 `<system-reminder>`，且内容没变就不重复发：[dsh-agent-loop/runtime-context.ts](../mobile-remote/research/_src_all/dsh-agent-loop/runtime-context.ts#L69-L91)。agent loop 把 runtime-context 作为 `user/message` 追加：[agent.ts](../mobile-remote/research/_src_all/dsh-agent-loop/agent.ts#L442-L459)。
- 真正的 system prompt 只有在 section 内容确实变化时才生成 system 增量消息，并且通过 `architect` 的 admission 机制处理：
  - `assembleSystemAdmission()` 会把当前 sections 与已提交状态比较，没变化返回空更新；有变化才 append/rebuild：[dsh-system-prompt/admission.ts](../mobile-remote/research/_src_all/dsh-system-prompt/admission.ts#L81-L147)。
  - 初始 system 与后续更新不是“每轮再发一遍完整 system”。

DSH 没有给“每条用户消息前再插一条 system”这种做法背书，反而把动态内容放在 user 轨道。这是本次修复的直接依据。

## 4. 根因

修复前 `web/app.js` 的 `buildApiMessages()` 里：

```js
if (context) result.push({ role: "system", content: context });
```

每个有 `turnContext` 的回合都会在历史中间追加一条独立的 system 消息。`turnContext` 包括长期记忆、最近会话片段和待命名提示；在 `deepseek-flash` 开启联网工具时，这一历史布局会触发 DeepSeek Chat Completions 重切缓存前缀。表层上看起来是“开联网就低命中”，实际变量是：

```text
固定 system（只应一次）
→ user: 本轮上下文（带 system 的坏做法）
→ user: 偏好
→ latest_reminder
→ user: 学生原话
→ assistant
→ user: 下一轮上下文（又一条 system）
→ ...
```

修复后：

```text
固定 system（只出现一次，永远不改）
→ user: xiwo_turn_context
→ user: xiwo_preferences
→ latest_reminder
→ user: 学生原话
→ assistant
→ ...
```

顶层 `tools` 仍原样发送，不改变；`latest_reminder` 仍紧贴在对应 user 前。另把之前发现的两处历史改写处理了：

1. `buildApiMessages()` 不再在标题生成后清除旧快照中的“待命名”。旧快照是不可变的历史。
2. `buildTurnContext()` 返回的文本本身不改；变化的是它在 API 请求里的角色：`system` → 带 `name: "xiwo_turn_context"` 的 `user`。

`PROMPTS.system.contextNote` 同步改成“这是客户端附上的上下文资料，独立 user 消息，不是学生本轮原话”，避免模型把注入的长期记忆误当成用户发言。

## 5. 修复后的真测

条件：`deepseek-flash`、`reasoning_effort: "low"`、**联网查询开启**（两个 tools 都发送）、同一段 10 轮辅导对话、每轮间隔 8 秒；从本地正式前端页面进入，用真实流式接口，读取保存下来的 usage；测试驱动脚本不进入仓库。

| 轮次 | prompt | 命中 | 未命中 | 命中率 | 上轮 prompt − 本轮命中 | 上轮消息全部保留 |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 2,673 | 0 | 2,673 | 0.0% | — | — |
| 2 | 3,026 | 1,664 | 1,362 | 55.0% | 1,009 | 是 |
| 3 | 3,293 | 1,920 | 1,373 | 58.3% | 1,106 | 是 |
| 4 | 3,537 | 2,176 | 1,361 | 61.5% | 1,117 | 是 |
| 5 | 3,877 | 2,432 | 1,445 | 62.7% | 1,105 | 是 |
| 6 | 4,334 | 2,816 | 1,518 | 65.0% | 1,061 | 是 |
| 7 | 4,669 | 3,328 | 1,341 | 71.3% | 1,006 | 是 |
| 8 | 5,312 | 3,584 | 1,728 | 67.5% | 1,085 | 是 |
| 9 | 5,773 | 4,224 | 1,549 | 73.2% | 1,088 | 是 |
| 10 | 6,214 | 4,736 | 1,478 | 76.2% | 1,037 | 是 |

**总计：** prompt 42,708，命中 26,880（**62.9%**），未命中 15,828；completion 5,626，其中 reasoning 2,658。修复前同一对话序列的前 10 轮为 29.9%；第 10 轮从 28.0% 到 76.2%。

结构检查全部通过：

- 每个请求只有一个 `system`，索引为 `[0]`；
- 所有动态上下文都是 `role: "user"`, `name: "xiwo_turn_context"`；
- 每轮 `latest_reminder` 后紧跟真正用户消息；
- 从第 1 轮结束到第 10 轮，上一轮的所有 messages 都被下一轮逐条、逐字完整保留；标题在第 1 轮生成后没有再改写旧前缀；
- 无 console error。

剩余未命中里有一个固定的大头：每个请求带着 `deepseek_web_search`（约 1,000 tokens），而 Chat Completions 的“上一轮 prompt − 本轮命中”一直是约 1,006–1,117 tokens。它说明工具声明本身的 token 没进入这次命中；这是当前 Chat Completions 协议下的成本，不是“每轮新增 system”造成的断点。若要连工具声明也吃满缓存，需要像 DSH 一样改用带 `in-history` 能力的 Messages API 并适配流式/工具协议；本次没有做这个大改动。

## 6. 可直接记住的教训

1. **静态不变 ≠ 前缀安全。** 最终拼出的 token 序列如果因服务端模板把“中途 system”上提/合并而重新排序，前面看似固定的内容也会被插到旧消息前面。
2. **不要用“开关联网”当成隔离 tools 字段的实验。** 它同时改了 system 里的提示文字；真正定位靠拆开的 factor 对照（简单/应用布局 × 有/无 tools）和公开 issue。
3. **动态上下文走 user 轨道，system 只留稳定的前缀。** `latest_reminder` 和偏好消息的布局本来没问题；不是它们。
4. **旧历史快照不要重写。** 标题生成后删“待命名”也和缓存打架；这件事与中途 system 是两处独立问题，都需要避免。
5. **剩余命中上限要算清。** 修完后单轮命中率会随历史变长逐步升高；短对话受冷启动（首轮 0%）和工具声明固定开销影响，不能拿首轮或总平均和长对话稳态直接比。

## 7. 参考

官方：
- [上下文硬盘缓存 · DeepSeek API Docs](https://api-docs.deepseek.com/zh-cn/guides/kv_cache/)
- [用户元信息标记（latest_reminder）](https://api-docs.deepseek.com/zh-cn/guides/latest_reminder/)
- [联网工具（Chat Completions 格式）](https://api-docs.deepseek.com/zh-cn/guides/web_tools/)
- [思考模式（tools 与 reasoning_content 多轮）](https://api-docs.deepseek.com/zh-cn/guides/thinking_mode/)

公开问题/实现：
- [OpenCode #76312](https://github.com/anomalyco/opencode/issues/76312)、[PR #76342](https://github.com/anomalyco/opencode/pull/76342)
- [vLLM #60537](https://github.com/vllm-project/vllm/issues/60537)、[PR #56520](https://github.com/vllm-project/vllm/pull/56520)

DSH 本地源码（本次读到的快照）：
- `D:\deepseek\mobile-remote\research\_src_all\dsh-llm-deepseek\adapter.ts`
- `D:\deepseek\mobile-remote\research\_src_all\dsh-llm-deepseek\serialize.ts`
- `D:\deepseek\mobile-remote\research\_src_all\dsh-agent-loop\runtime-context.ts`
- `D:\deepseek\mobile-remote\research\_src_all\dsh-agent-loop\agent.ts`
- `D:\deepseek\mobile-remote\research\_src_all\dsh-system-prompt\admission.ts`
