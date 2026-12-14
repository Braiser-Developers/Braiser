# 事件：Colab 页上 act 点不开 goog-menu 菜单项、debug_inject_js 返回 null

- 日期：2026-12-13（晚上）
- 状态：已结束
- 是什么：主 agent 用 Braiser 0.4.0 操作 Google Colab 时碰到的三个问题，经主 agent 转述，作者没参与。
- 结论：前两个已修；第三个（tabId 变了）没有查清，没有改。
- 参见：[D-0026](../../design/decisions/D-0026-open-new-tabs-from-clicks-in-background.md)

## 现象

1. 页面 `colab.research.google.com/notebooks/intro.ipynb`，标签在后台。`browser.act` click 工具栏的“其他连接选项”按钮，菜单能展开，菜单项出现在 observe 里（role=menuitem，DOM 是 Closure 的 `.goog-menu` / `.goog-menuitem`）。但 click 菜单项（例如“更改运行时类型”）返回 `{ok:true, snapshotValid:true, changes:{}}`，页面没反应；连点两次也一样。改用 `debug.cdp_command` 发 `Input.dispatchMouseEvent`（mouseMoved → mousePressed → mouseReleased）能打开对话框。
2. 同一页上 `debug.inject_js` 连 `return document.title;` 都返回 `{ok:true, result:null}`，没有报错；`debug.cdp_command` 的 `Runtime.evaluate` 正常。
3. 过了一段时间，这个标签的 tabId 变了（同一个 URL，旧 id 调 `close_tab` 报“不在 Braised 组里”，`list_tabs` 里是新 id，active 变成 true）。可能是作者点过这个标签，也可能是 Chrome 把标签换掉了，没细查。

## 原因

1. Closure 的菜单项靠 `mousedown`/`mouseup` 触发，`element.click()` 只派发 `click`，没有前两个事件。
2. `debug.inject_js` 在 MAIN world 里用 `new AsyncFunction(script)` 执行；Colab 的 CSP / Trusted Types 让这一步抛异常。异常在注入函数里没有被捕获，Chrome 把失败的异步结果序列化成了 `null`，background 又按“成功、结果是 null”返回。
3. 没有查；可能是作者点了标签，或 Chrome 替换了标签。Braiser 没有主动替换标签的逻辑。

## 怎么修

1. `clickElement` 在 `element.click()` 之前派发 `mousedown`、`mouseup`，和真实点击的序列一致；新标签页的接管逻辑不变（D-0026）。
2. `debug.inject_js` 的注入函数用 `try/catch` 包住执行，成功返回 `{ok:true, value}`，失败返回 `{ok:false, error}`；background 区分这两种结果，失败时返回错误，不再把 `null` 当成功。合法的 `return null;` 仍然返回 `ok:true, result:null`。

## 怎么验证

- 新增 e2e：菜单页只在 `mousedown` 时改文字，`browser.act` click 后能读到改后的文字。
- 新增 e2e：带 CSP / Trusted Types 的页面，`debug.inject_js` 返回 `ok:false` 和 CSP 错误，不再返回 `ok:true, result:null`。
- `npm test` 29 个通过；e2e 14 个通过。

## 没处理的

- tabId 变化没有查清，也没有改。如果之后再出现，先看 `list_tabs` 里是不是多了一个同 URL 的标签、旧标签是不是被关掉或被 Chrome 替换；需要时再记一条使用反馈。

## 后续（2026-12-14）

主 agent 在作者本机跑过 `npm run build`；作者重载扩展后，status 显示扩展 0.4.1，daemon 和 MCP 还是 0.4.0，等 OpenCode 重启再换。补发 mousedown/mouseup 按 bug 修复处理，不需要作者判断；作者确认过它不会把桌面切过去（是内容脚本里的合成事件）。
