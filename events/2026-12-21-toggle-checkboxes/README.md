# 事件：act toggle 在勾选框上只改了显示，页面状态没变

- 日期：2026-12-21
- 状态：已结束
- 是什么：主 agent 在本地模式用 Braiser 0.8.0 操作 Google 开发者计划页面时，`browser.act` 的 `toggle` 让勾选框看起来取消了，但页面自己的状态没变；改用 `click` 才生效。经主 agent 转述，作者没参与。
- 结论：已修：checkbox/radio 的 `toggle` 改成走和用户点击一样的 `click`（`mousedown`/`mouseup`/`click`），不再只改 DOM 的 `checked`；点完状态没变会报错。没有改产品行为，不需要作者判断。
- 参见：[D-0026](../../design/decisions/D-0026-open-new-tabs-from-clicks-in-background.md)

## 现象

1. `me.developers.google.com` 的建档表单（「加入计划」之后那页）有两个默认勾着的勾选框（「个人资料公开」「确认订阅 Google 开发者计划邮件/简报」）。对它们各做一次 `browser_act` `toggle`，返回 ok，之后 observe 里两个都不带 `[checked]`；再点「创建个人资料」，档案建好了，但到设置页一看资料是公开的、邮件也订着，页面自己的状态没跟着变。12-13 在另一个账号上同样操作，结果一样。
2. 设置页 `me.developers.google.com/u/me/settings` 的邮件勾选框（Newsletters、Research & feedback、Badges）：`toggle` 返回 ok，`changes` 是空的，observe 显示已取消；刷新后又全是勾上的。改用 `click`，每点一个等几秒，刷新后才真的取消。
3. 同一页切「不公开」的单选框，用 `click` 是生效的。

主 agent 的推测（未核实）：`toggle` 只设了 `checked` 或派发的事件不够，像 Angular 一类的页面框架没收到变化；`click` 走的是 `mousedown`/`mouseup`/`click`，所以能生效。

## 原因

`toggleElement` 对 `<input type="checkbox|radio">` 原来直接写 `element.checked` 再 `dispatchEvent` 补发 `input`/`change`，没有真的点击；依赖真实点击序列或页面自身点击处理的框架不会更新它的状态。非 input 的 `toggle` 本来就走 `clickElement`，所以没有这个问题。

## 怎么修

- checkbox/radio 的 `toggle` 改走 `clickElement`（先 `mousedown`/`mouseup`，再 `element.click()`），和用户点一下一样；是否改变由浏览器点击的默认行为决定，会触发页面自己的 click/input/change 处理。
- 传了 `checked` 时，只在当前状态和目标不同时才点；已经是要的状态就不动。
- 点完检查 DOM 的 `checked` 是否等于目标，不等就返回错误，不再把被页面阻止的点击报成成功。`radio` 的 `checked: false` 保留直接取消选中（真实点击做不到取消单选框）。
- 仍然观察不到服务端状态：如果 DOM 变了但页面后台请求失败，Braiser 无法知道；但不会再出现"只改 DOM 属性、没走页面点击"的情况。

## 怎么验证

- 新增 e2e `act toggle clicks checkboxes so page click handlers run and update the page`：页面里的 checkbox 只在 `click` 监听里更新旁边的文字；`toggle` 后断言 observe 里勾选框没有 `[checked]` 且旁边文字已更新。
- `npm test` 30 个通过；e2e 19 个通过。
- 没有在 Google 的登录页面复现（需要账号）；测的是同类"只认 click"的勾选框。

## 手动步骤

这次改的是扩展的 content script；重新加载扩展（0.8.1）即可。MCP 和 daemon 的逻辑没改；远端副本已按规矩同步。
