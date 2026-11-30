# D-0022 修复打开页面后立刻读取拿到上一页：打开标签页等页面加载完再返回

- 状态：有效
- 日期：2026-11-30
- 决策者：agent（作者 2026-11-30 说 Braiser 的使用和开发都可以交给 agent，发现的问题方便修就直接修）
- 服务于：
  - 作者预期：[overview.md「使用场景」](../overview.md)
  - 上游决策：[D-0001](0001-existing-browser-architecture.md)、[D-0014](0014-lean-action-result.md)

## 背景

Agent 最常见的用法是"打开一个页面，接着读它"。`browser.open_tab` 和带 `url` 的 `browser.create_tab` 原来在 Chrome 接受导航请求后就返回，页面其实还没加载；`page.extract_readable_text` 和 `browser.observe` 又是对标签页里当前的文档读取，于是会读到上一个页面。

`browser.act` 已经有类似的处理：点击后等页面稳定再比较变化（[D-0014](0014-lean-action-result.md)）。打开页面这条路径没有。

## 决策

- `browser.open_tab` 在发出导航**之前**开始监听这个标签页的加载状态，等新文档加载完（`status` 从 `loading` 变成 `complete`）再返回，最多等 15 秒。
- 带 `url` 的 `browser.create_tab` 同样等新页面加载完再返回，最多 15 秒。
- 只有见过 `loading` 之后的 `complete` 才算加载完：Chrome 在 `tabs.update` 刚返回时可能仍把旧文档报告为 `complete`。导航如果始终不报告 `loading`（页内跳转、极快的加载），1 秒后按已完成处理。
- 超时不报错，照常返回；标签页信息新增 `loading` 字段（`get_active_tab`、`list_tabs`、`open_tab`、`create_tab`、`switch_tab` 都带），`loading: true` 表示还在加载，Agent 自己决定要不要再等。
- `page.extract_readable_text` 和 `browser.observe` 读取前，如果焦点标签页还在加载，先等它加载完（最多 15 秒）。这是第二道保险，覆盖不是由 Braiser 发起的导航（例如页面自己跳转）。

## 考虑过、没有采用

- 只在结果里返回 URL，让调用方自己轮询：每个 Agent 都要自己写一遍等待，而且容易写错；作者用的时候也正是因为这样才踩坑。
- 等网络空闲（像 Playwright 的 `networkidle`）：有长连接、轮询的页面永远等不到空闲；文档加载完已经够"接着读"用了，之后才渲染出来的内容由 Agent 再读一次。
- 超时就报错：页面常常已经能用，只是还有资源没加载完，报错反而让 Agent 以为打开失败。

## 代价

- `open_tab`、`create_tab` 的返回变慢，慢多少取决于页面加载多久；加载特别慢的页面会阻塞最多 15 秒（桥接请求默认超时 30 秒，留有余量）。
- 页内跳转之类不报告 `loading` 的导航，返回前会多等 1 秒。

## 什么时候应该重新考虑

- 常用网站出现"文档加载完但内容还没出来"的情况多到影响使用时，考虑等更具体的信号。
- 15 秒或 1 秒在实际使用中明显不合适时，调整数值。

## 修复的 bug

- 现象：2026-11-29 Agent 在作者的 Chrome 里连续用 `browser.open_tab` 打开几个页面，每次打开后立刻 `page.extract_readable_text`，拿到的都是上一个页面的内容；只好反复调用 `browser.get_active_tab`，等 URL 变了再读。
- 原因：`open_tab`、`create_tab` 在 `chrome.tabs.update` / `chrome.tabs.create` 返回后就返回了，那时导航刚开始；读取工具对标签页里仍在的旧文档注入内容脚本，读到旧内容。
- 为什么原来的做法会出 bug：把"开始导航"当成了"导航完成"。重构时也不能只看一次 `status`：Chrome 在 `tabs.update` 刚返回时可能还报告旧文档为 `complete`，必须先见到 `loading`，并且在发出导航之前就开始监听，否则很快的加载会被漏掉。
- 怎么验证修好了：端到端测试 `open_tab and create_tab return after the new page has loaded, so the next read sees it (D-0022)` 打开一个服务端延迟 1.5 秒才返回的页面，断言 `open_tab` 返回时 `loading` 为 false、标题已是新页面，紧接着的 `page.extract_readable_text` 和 `browser.observe` 读到新页面的内容。去掉等待后，该测试在 `loading` 断言处失败（2026-11-30 实测）。
