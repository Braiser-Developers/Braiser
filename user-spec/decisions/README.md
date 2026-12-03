# 决策

一条决策记录：为了满足哪些作者预期，选择了怎样的做法，为什么。规则见 [../README.md](../README.md)。

## 约定

- 编号 `D-NNNN`；一条决策一个文件：`NNNN-简短英文标识.md`；编号四位、递增、永不复用。项目分成几个部分时，各部分的决策放在自己的 `user-spec/decisions/`，编号用自己的前缀（见 [../README.md](../README.md)「一条内容放哪」）。
- **引用写法**：`D-0001`，链接到对应文件。
- **状态**：`有效` / `部分被取代（→ D-xxxx）` / `已取代（→ D-xxxx）` / `已废弃`。括号里可以补一句现状（例如「有效（未实现）」、被取代的是哪部分），要跟着实际情况更新。决策文件不删除；被取代时，旧决策标注取代者，新决策标注取代了谁。
- **修改还是新建**：
  - **推翻决策**（换了方案、方向反转——按旧版本做会做出不同的东西）→ **新建决策**取代旧的；
  - **小的修改**（补充细节、修措辞、更新状态、统一用词、补引用），或**修改刚定下的决策**（尚在打磨、还没实现）→ **原位修改**；
  - 原位修改不必写变更记录（git 历史可以看到）；但如果这次修改有**非平凡的理由**，在决策末尾的「修订记录」里写明改了什么、为什么。
- **修 bug**：每修一个 bug，都**新建一条决策**，写上「修复的 bug」一节；如果 bug 出在某条已有决策的做法上，新决策标注取代了它的哪一部分。
- **决策者**：`作者` / `讨论`（作者与 agent 讨论后确定）/ `agent`（agent 基于作者需求自行决定，作者不一定看过）。
- 决策可以引用上游决策。

## 模板

```markdown
# D-NNNN 标题（一句话说清楚决定了什么）

- 状态：有效
- 日期：YYYY-MM-DD
- 决策者：作者 / 讨论 / agent
- 服务于：
  - 作者预期：[xxx.md「某一节」](../xxx.md)
  - 上游决策：D-xxxx

## 背景
面对什么问题，有哪些约束。重要的讨论过程也写在这里：是怎么一步步讨论到这个决定的。

## 决策
决定怎么做。

## 考虑过、没有采用
- 方案 A：为什么没选。

## 代价
接受了哪些缺点。

## 什么时候应该重新考虑
出现哪些情况时，这条决策值得推翻。

## 修复的 bug（修 bug 时必写）
- 现象：作者看到了什么，怎样复现；
- 原因：bug 是怎么产生的；
- 为什么原来的做法会出 bug：重构时**不能**再采用的做法；
- 怎么验证修好了：哪条测试或检查会在 bug 回来时失败。

## 修订记录（可选）
- YYYY-MM-DD：改了什么；为什么。
```

「考虑过、没有采用」「代价」「什么时候应该重新考虑」可以在确实没有内容时省略，但应尽量写——它们是将来推翻决策时最有用的信息。「修复的 bug」在修 bug 的决策里必写。「修订记录」只在原位修改有非平凡理由时才写。

## 鼓励推翻决策

**在符合作者预期的前提下，我们鼓励决策被推翻。** 因此要如实记录一条决策有多「硬」，不要把随手的选择写得像深思熟虑：

- 没有强烈理由、只是随便选了一种方案（agent 自己定的尤其常见）→「什么时候应该重新考虑」写 **随时可以**；
- agent 问作者、作者选了某个选项但没说原因 → 理由写 **作者没说原因**；
- 作者表达了「随便，就选方案 A」→ 理由写 **作者没有强烈的原因**，「什么时候应该重新考虑」写 **随时可以**。

只有真正有支撑的决策，才写具体的重新考虑条件。

## 索引

| 编号 | 标题 | 状态 |
|---|---|---|
| [D-0001](0001-existing-browser-architecture.md) | 保留既有浏览器桥接与 Observe/Act 架构 | 部分被取代（→ [D-0016](0016-observe-output-format.md)、[D-0033](0033-live-tabs-without-focus.md)） |
| [D-0002](0002-remote-access.md) | 采用 SSH 反向隧道并区分本机与远程模式 | 有效 |
| [D-0003](0003-credentials-and-tools.md) | 用两种凭据在 daemon 和 MCP 同时限制远程能力 | 有效 |
| [D-0004](0004-foreground-ssh-launcher.md) | 用前台入口管理一条独立 SSH 隧道 | 已取代（→ [D-0018](0018-remote-tunnel-switch.md)） |
| [D-0005](0005-extension-replacement.md) | 修复旧扩展连接取消新连接请求的问题 | 有效 |
| [D-0006](0006-malformed-bridge-messages.md) | 修复桥接消息解析异常导致进程退出的问题 | 有效 |
| [D-0007](0007-timeouts-and-reconnection.md) | 统一桥接超时并明确动作结果未知 | 有效 |
| [D-0008](0008-user-spec-migration.md) | 建立 user spec 并保留旧材料的来源边界 | 已取代（→ [D-0010](0010-user-spec-recording-standard.md)、[D-0031](0031-clean-up-early-materials.md)） |
| [D-0009](0009-existing-markdown-pipeline.md) | 保留既有 Markdown 转换依赖与执行位置 | 有效 |
| [D-0010](0010-user-spec-recording-standard.md) | 同步新版记录规则并按主题整理需求总览 | 有效 |
| [D-0011](0011-extension-port-origin.md) | 扩展端口只接受 Chrome 扩展来源的连接 | 有效 |
| [D-0012](0012-internal-cdp.md) | Braiser 内部可以使用 CDP，Agent 只用固定动作 | 有效 |
| [D-0013](0013-playwright-recognition-layer.md) | 页面识别照搬 Playwright，输出格式自己做 | 有效 |
| [D-0014](0014-lean-action-result.md) | 动作后只返回成败和大的变化 | 有效 |
| [D-0015](0015-extension-bundling-and-e2e.md) | 用 esbuild 打包扩展，用 Playwright 驱动的 Chromium 做端到端测试 | 有效 |
| [D-0016](0016-observe-output-format.md) | observe 的输出格式与 iframe 拼接 | 部分被取代（→ [D-0029](0029-truncate-long-urls.md)） |
| [D-0017](0017-lossless-snapshot-compaction.md) | 不丢可见信息的快照压缩 | 有效 |
| [D-0018](0018-remote-tunnel-switch.md) | 远程隧道改为开关，由 daemon 维持 | 有效 |
| [D-0019](0019-background-tab-new-group.md) | 修复新建 Braised 标签组时后台标签页跳到前台 | 有效 |
| [D-0020](0020-background-tabs-by-default.md) | 标签页默认在后台打开 | 部分被取代（→ [D-0033](0033-live-tabs-without-focus.md)） |
| [D-0021](0021-versioning.md) | 统一版本号，各部分报告构建号并提示未更新的部分 | 有效 |
| [D-0022](0022-wait-for-navigation.md) | 修复打开页面后立刻读取拿到上一页：打开标签页等页面加载完再返回 | 有效 |
| [D-0023](0023-e2e-wait-for-extension-version.md) | 修复端到端测试在扩展报告版本之前就检查版本 | 有效 |
| [D-0024](0024-click-with-user-gesture.md) | 修复点击打不开新标签页：点击通过 CDP 带用户手势执行 | 部分被取代（→ [D-0026](0026-open-new-tabs-from-clicks-in-background.md)） |
| [D-0025](0025-open-tab-creates-when-none.md) | 没有 Braised 标签页时，open_tab 自动新建一个 | 部分被取代（→ [D-0033](0033-live-tabs-without-focus.md)） |
| [D-0026](0026-open-new-tabs-from-clicks-in-background.md) | 点击要打开的新标签页由扩展在后台打开 | 有效 |
| [D-0027](0027-hint-for-unnamed-elements.md) | 没有名字的可操作元素，用 id 和 class 里的单词给一个提示 | 有效 |
| [D-0028](0028-join-text-pieces-on-one-line.md) | 页面上排在一行的文字碎片写成一行 | 有效 |
| [D-0029](0029-truncate-long-urls.md) | 超过 200 字符的网址截短显示 | 有效 |
| [D-0030](0030-settle-after-load.md) | open_tab、create_tab 在页面加载完后再等一会儿 | 有效 |
| [D-0031](0031-clean-up-early-materials.md) | 清理早期材料，规则文件升级到当前的 user-spec 模板 | 有效 |
| [D-0032](0032-mask-password-boxes.md) | 快照和 Markdown 里不出现密码框的内容 | 有效 |
| [D-0033](0033-live-tabs-without-focus.md) | Braised 组里的每个标签页都一直"活着"，去掉 Agent 焦点 | 有效 |
| [D-0034](0034-close-tabs-when-done.md) | 工具说明提示 Agent：任务做完就关掉自己开的标签页 | 有效 |
| [D-0035](0035-connect-from-background.md) | 去掉 Bridge 页，扩展的后台进程自己连 daemon | 有效（未实现） |
