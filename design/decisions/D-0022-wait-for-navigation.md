# D-0022 修复打开页面后立刻读取拿到上一页：打开标签页等页面加载完再返回

- 状态：implemented
- 重要性：正常选定
- 日期：2026-11-30
- 参见：[D-0001]、[D-0014]；[事件：打开页面后立刻读取，拿到的是上一页](../../events/2026-11-30-open-tab-old-page/README.md)

## 主题和方案

主题：Agent 最常见的用法是"打开一个页面，接着读它"。`browser.open_tab` 和带 `url` 的 `browser.create_tab` 原来在 Chrome 接受导航请求后就返回，页面其实还没加载；`page.extract_readable_text` 和 `browser.observe` 又是对标签页里当前的文档读取，于是会读到上一个页面。`browser.act` 已经有类似的处理：点击后等页面稳定再比较变化（[D-0014]），打开页面这条路径没有。

方案：

- `browser.open_tab` 在发出导航**之前**开始监听这个标签页的加载状态，等新文档加载完（`status` 从 `loading` 变成 `complete`）再返回，最多等 15 秒。
- 带 `url` 的 `browser.create_tab` 同样等新页面加载完再返回，最多 15 秒。
- 只有见过 `loading` 之后的 `complete` 才算加载完：Chrome 在 `tabs.update` 刚返回时可能仍把旧文档报告为 `complete`。导航如果始终不报告 `loading`（页内跳转、极快的加载），1 秒后按已完成处理。
- 超时不报错，照常返回；标签页信息新增 `loading` 字段（`get_active_tab`、`list_tabs`、`open_tab`、`create_tab`、`switch_tab` 都带），`loading: true` 表示还在加载，Agent 自己决定要不要再等。
- `page.extract_readable_text` 和 `browser.observe` 读取前，如果焦点标签页还在加载，先等它加载完（最多 15 秒）。这是第二道保险，覆盖不是由 Braiser 发起的导航（例如页面自己跳转）。

## 备选方案

- 只在结果里返回 URL，让调用方自己轮询：每个 Agent 都要自己写一遍等待，而且容易写错；作者用的时候也正是因为这样才踩坑。
- 等网络空闲（像 Playwright 的 `networkidle`）：有长连接、轮询的页面永远等不到空闲；文档加载完已经够"接着读"用了，之后才渲染出来的内容由 Agent 再读一次。
- 超时就报错：页面常常已经能用，只是还有资源没加载完，报错反而让 Agent 以为打开失败。

## 与备选方案的优劣

- 和「返回 URL 让调用方轮询」比：把等待收进工具，所有 Agent 都少写一遍容易出错的轮询。
- 和「等 networkidle」比：文档加载完是更可靠、更快的信号；networkidle 在有长连接的页面等不到。
- 和「超时即报错」比：超时往往只是资源没加载完，报错会误导 Agent；返回 `loading` 状态让 Agent 自己决定。
- 代价：`open_tab`、`create_tab` 的返回变慢，慢多少取决于页面加载多久；加载特别慢的页面会阻塞最多 15 秒（桥接请求默认超时 30 秒，留有余量）；页内跳转之类不报告 `loading` 的导航，返回前会多等 1 秒。
- 备选更好的条件：常用网站出现"文档加载完但内容还没出来"的情况多到影响使用时，考虑等更具体的信号；15 秒或 1 秒在实际使用中明显不合适时，调整数值。

## 修复经过

见[事件：打开页面后立刻读取，拿到的是上一页](../../events/2026-11-30-open-tab-old-page/README.md)。
