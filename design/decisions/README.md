# 决策

一条决策回答一个窄问题：选了哪个方案，真考虑过哪些备选，和备选比各有什么优劣。它是记录：写完就冻住，只改状态和重要性。

spec 只留结果；决策留下的是"当时在几个说得通的选项里，为什么选了这个"，将来有人想改回去时，能知道当时比过什么、代价是什么。

## 什么时候记

三条都满足才记，作者和 agent 讨论定的、agent 自己定的都一样：

| 判据 | 意思 | 不满足的例子 |
|---|---|---|
| 有站得住的其它选项 | 讨论里认真比过，或者一个明白人会想到、会主张；凑出来的不算，"讨论里提过"也不够 | 出错时把错误报出来：另一个选项"悄悄吞掉"提得出来，但站不住 |
| 选哪个不显然 | 要权衡才定得下来 | 新代码沿用项目里已经在用的格式和写法 |
| 改变的是结构，不只是参数 | 参数的取值写在 spec 里 | 超时从 30 秒改成 60 秒、最多重试 3 次 |

- 不满足的是自然的做法、参数、定义，只写 spec；理由对读者有用时，spec 里用一句话写。
- 宽窄：一条只回答一个窄问题，每个选项都是对它的不同回答；大的选择也可以是窄的。"要不要"和"怎么做"互相决定优劣时，问成一个问题，每个选项是一个完整的答案（不做；用 X 做；用 Y 做），换做法就整条取代。能改变优劣、让答案翻过来的变化才进选项；不影响取舍的细节写在 spec 里；作者夸过的设计是某条方案的一部分时并进去，不单留。
- agent 自己定的，正文里写明，spec 里那句标"（agent 定）"。谁提的方案，正文里想写就写，不设字段：要区分的是谁的预期、谁知道什么，不是设计是谁想出来的。
- 修 bug 记事件（[events/](../../events/README.md)），一个 bug 一个目录：现象、原因、改法、怎么验证。修法能整理出上面这样一个选择的（旧做法就是被否掉的那个选项），另记一条决策；纯粹的 bug 不记决策，靠回归测试防住。

## 写什么

```markdown
# D-NNNN 标题（一句话说清决定了什么）

- 状态：planned / implemented / superseded（→ D-xxxx）
- 重要性：绝妙的设计 / 正常选定 / 随便选的
- 日期：YYYY-MM-DD
- 参见：讨论记录、事件、取代了哪条（可选）

## 主题和方案

主题：要回答的问题，连同它从哪来。
方案：选了什么。

## 备选方案

- 甲：……
- 乙：……

## 与备选方案的优劣

- 和甲比：方案好在哪、差在哪；甲在什么条件下会更好。
```

- 备选至少一个，只记真考虑过的、站得住的，不能编。
- 备选在什么条件下会更好，写进优劣，不单列"什么时候重新考虑"。
- 选这个方案的代价，就是它和备选比的劣势，也写进优劣。
- 当时怎么一步步谈到这里的，在讨论记录里，「参见」链过去，这里不重复。

重要性三档：

| 重要性 | 意思 |
|---|---|
| 绝妙的设计 | 解决得特别好、要护着的；改之前格外慎重 |
| 正常选定 | 在几个都说得通的方案里认真比过，选了一个 |
| 随便选的 | 几个都行，随手选了一个；换掉问题不大 |

- 重要性由写决策的 agent 标：绝妙的设计只给作者明确夸过的，或者原则那一级的设计；拿不准的标正常选定；作者看到不对就改。

## 状态

| 状态 | 意思 |
|---|---|
| planned | 定了，还没实现 |
| implemented | 实现了 |
| superseded | 被取代了，写明取代它的那条 |

- 写完就冻住，只改状态和重要性。要改内容，写一条新的取代它。
- 没有 archived，也没有 rejected：被否掉的方案是同一主题那条决策的备选；"决定不做"也是一个方案；planned 的后来不做了，由方案是"不做"的新决策取代。
- 没有"部分被取代"：分得开的本来就拆成了几条；分不开的整条换新。

## 编号、文件、引用

- 编号 `D-NNNN`，四位、递增、不复用；文件名 `D-NNNN-简短英文标识.md`。
- 引用像论文脚注一样，紧跟它支撑的那句话写 `[D-NNNN]`，不写链接，按编号找文件。
- 链接由活的文档（spec、docs、代码注释）指向决策；决策冻住，不跟着活的文档改。
- 项目分成几个部分时，各部分的决策放在自己的 `design/decisions/`，编号用自己的前缀。

## 关于旧记录

D-0001 到 D-0035 是从旧模板迁移过来的。其中一部分本来是"修 bug 记决策"：

- 纯缺陷修复的决策（D-0005、D-0006、D-0019、D-0022、D-0023、D-0025、D-0030）保留，因为技术文档和测试按编号引用它们；现象、原因和验证已经移到 `events/`，决策里只留链接。
- 设计决策里的 bug 经过也移到了 `events/`，决策保留做法和优劣。
- 以后新修的 bug 只记事件；修法本身值得比较时，另记一条决策。
- 旧决策里的"部分被取代"在新格式里没有对应状态，用 `superseded（部分被 … 取代）` 写清取代者和范围。

## 索引

| 决策 | 标题 | 状态 | 重要性 |
|---|---|---|---|
| [D-0001](D-0001-existing-browser-architecture.md) | 保留既有浏览器桥接与 Observe/Act 架构 | superseded（部分：D-0016、D-0033） | 正常选定 |
| [D-0002](D-0002-remote-access.md) | 采用 SSH 反向隧道并区分本机与远程模式 | implemented | 正常选定 |
| [D-0003](D-0003-credentials-and-tools.md) | 用两种凭据在 daemon 和 MCP 同时限制远程能力 | implemented | 正常选定 |
| [D-0004](D-0004-foreground-ssh-launcher.md) | 用前台入口管理一条独立 SSH 隧道 | superseded（→ D-0018） | 正常选定 |
| [D-0005](D-0005-extension-replacement.md) | 修复旧扩展连接取消新连接请求的问题 | implemented | 正常选定 |
| [D-0006](D-0006-malformed-bridge-messages.md) | 修复桥接消息解析异常导致进程退出的问题 | implemented | 正常选定 |
| [D-0007](D-0007-timeouts-and-reconnection.md) | 统一桥接超时并明确动作结果未知 | implemented | 正常选定 |
| [D-0008](D-0008-user-spec-migration.md) | 建立 user spec 并保留旧材料的来源边界 | superseded（→ D-0010、D-0031） | 正常选定 |
| [D-0009](D-0009-existing-markdown-pipeline.md) | 保留既有 Markdown 转换依赖与执行位置 | implemented | 正常选定 |
| [D-0010](D-0010-user-spec-recording-standard.md) | 同步新版记录规则并按主题整理需求总览 | superseded（→ D-0036） | 正常选定 |
| [D-0011](D-0011-extension-port-origin.md) | 扩展端口只接受 Chrome 扩展来源的连接 | implemented | 正常选定 |
| [D-0012](D-0012-internal-cdp.md) | Braiser 内部可以使用 CDP，Agent 只用固定动作 | implemented | 正常选定 |
| [D-0013](D-0013-playwright-recognition-layer.md) | 页面识别照搬 Playwright，输出格式自己做 | implemented | 正常选定 |
| [D-0014](D-0014-lean-action-result.md) | 动作后只返回成败和大的变化 | implemented | 正常选定 |
| [D-0015](D-0015-extension-bundling-and-e2e.md) | 用 esbuild 打包扩展，用 Playwright 驱动的 Chromium 做端到端测试 | implemented | 随便选的 |
| [D-0016](D-0016-observe-output-format.md) | observe 的输出格式与 iframe 拼接 | superseded（部分：D-0029） | 正常选定 |
| [D-0017](D-0017-lossless-snapshot-compaction.md) | 不丢可见信息的快照压缩 | implemented | 正常选定 |
| [D-0018](D-0018-remote-tunnel-switch.md) | 远程隧道改为开关，由 daemon 维持 | implemented | 正常选定 |
| [D-0019](D-0019-background-tab-new-group.md) | 修复新建 Braised 标签组时后台标签页跳到前台 | implemented | 正常选定 |
| [D-0020](D-0020-background-tabs-by-default.md) | 标签页默认在后台打开 | superseded（部分：D-0033） | 正常选定 |
| [D-0021](D-0021-versioning.md) | 统一版本号，各部分报告构建号并提示未更新的部分 | implemented | 正常选定 |
| [D-0022](D-0022-wait-for-navigation.md) | 打开标签页等页面加载完再返回 | implemented | 正常选定 |
| [D-0023](D-0023-e2e-wait-for-extension-version.md) | 修复端到端测试在扩展报告版本之前就检查版本 | implemented | 随便选的 |
| [D-0024](D-0024-click-with-user-gesture.md) | 点击通过 CDP 带用户手势执行 | superseded（部分：D-0026） | 正常选定 |
| [D-0025](D-0025-open-tab-creates-when-none.md) | 没有 Braised 标签页时 open_tab 自动新建一个 | superseded（部分：D-0033） | 正常选定 |
| [D-0026](D-0026-open-new-tabs-from-clicks-in-background.md) | 点击要打开的新标签页由扩展在后台打开 | implemented | 正常选定 |
| [D-0027](D-0027-hint-for-unnamed-elements.md) | 没有名字的可操作元素用 id 和 class 里的单词给提示 | implemented | 正常选定 |
| [D-0028](D-0028-join-text-pieces-on-one-line.md) | 页面上排在一行的文字碎片写成一行 | implemented | 正常选定 |
| [D-0029](D-0029-truncate-long-urls.md) | 超过 200 字符的网址截短显示 | implemented | 正常选定 |
| [D-0030](D-0030-settle-after-load.md) | open_tab、create_tab 在页面加载完后再等一会儿 | implemented | 正常选定 |
| [D-0031](D-0031-clean-up-early-materials.md) | 清理早期材料，规则文件升级到当时的模板 | superseded（部分：D-0036） | 正常选定 |
| [D-0032](D-0032-mask-password-boxes.md) | 快照和 Markdown 里不出现密码框的内容 | implemented | 正常选定 |
| [D-0033](D-0033-live-tabs-without-focus.md) | Braised 组里每个标签页都一直活着，去掉 Agent 焦点 | implemented | 正常选定 |
| [D-0034](D-0034-close-tabs-when-done.md) | 工具说明提示 Agent 任务做完就关掉自己开的标签页 | implemented | 随便选的 |
| [D-0035](D-0035-connect-from-background.md) | 去掉 Bridge 页，扩展的后台进程自己连 daemon | planned | 正常选定 |
| [D-0036](D-0036-design-migration.md) | 从 user-spec 迁移到 design 范式 | implemented | 正常选定 |
