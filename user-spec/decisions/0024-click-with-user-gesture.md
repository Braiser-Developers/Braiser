# D-0024 修复点击打不开新标签页：点击通过 CDP 带用户手势执行

- 状态：部分被取代（→ [D-0026](0026-open-new-tabs-from-clicks-in-background.md)）：点击改回内容脚本执行，新标签页由扩展在后台打开，不再切回作者的标签页；`newTabs` 也算上同组新标签页这条继续有效
- 日期：2026-11-30
- 决策者：讨论（作者 2026-11-30 在三个方案里选了这一个，让 agent 先试）
- 服务于：
  - 作者预期：[overview.md「使用场景」](../overview.md)、[overview.md「不打扰作者」](../overview.md)
  - 上游决策：[D-0012](0012-internal-cdp.md)、[D-0014](0014-lean-action-result.md)、[D-0020](0020-background-tabs-by-default.md)

## 背景

`browser.act` 的点击原来在内容脚本里调用 `element.click()`。这样触发的点击没有"用户激活"，点击处理里调用的 `window.open`、`target="_blank"` 的链接都会被 Chrome 的弹窗拦截悄悄挡掉，Braiser 不报错，表现为"点了没反应"。

作者在三个方案里选择（2026-11-30）：

- 点击期间在页面里临时替换 `window.open`，被拦下的网址由扩展自己开标签页：作者认为这属于强行绕过弹窗拦截，不合适。agent 的补充：它要在扩展里重写浏览器"放不放行"的判断，不可能和浏览器一致（例如一次点击里多次 `window.open`，真实点击只放行一个），而且管不到 `target="_blank"` 的链接。
- 用 CDP 的 `Input.dispatchMouseEvent` 在元素中心发真实鼠标事件：最接近人手，但要换算坐标（含 iframe）、会被遮挡物挡住、每次更慢，改动大。
- **用 CDP 的 `Runtime.callFunctionOn` 在元素上执行 `click()`，带 `userGesture: true`**：作者选了这个。

## 决策

- 点击先让内容脚本做原来的检查（快照有效、元素存在、可见、没禁用），再挂上调试器，通过 upload 已有的"在快照里找元素"找到同一个元素，用 `Runtime.callFunctionOn` 加 `userGesture: true` 执行 `click()`，点完摘下调试器。Chrome 把这次执行当作用户在界面上发起的，给它用户激活，所以弹窗和 `target="_blank"` 不再被拦。
- 找不到元素（跨域 iframe 不在这个 CDP 会话里）或挂不上调试器（例如别的调试器占着这个标签页）时，退回原来的 `element.click()`。
- 点击打开的标签页会像真实点击一样到前台。如果点击前作者眼前是别的标签页，点击后把作者原来的标签页切回前台，新标签页留在后台，符合 [D-0020](0020-background-tabs-by-default.md)。
- 动作结果的 `newTabs` 除了 `openerTabId` 指向源标签页的新标签页，也算上被 Chrome 放进源标签页所在标签组的新标签页：`target="_blank"` 的链接默认 noopener，没有 `openerTabId`。

## 考虑过、没有采用

见「背景」里另外两个方案。

## 代价

- 每次点击 Chrome 所有窗口顶上会闪一下"正在调试此浏览器"的提示条（挂上、摘下各一次）。以前只有 upload 会出现。
- 事件的 `isTrusted` 仍然是 false，少数检查这一点的网站不认。
- 新标签页到前台再被切回去，作者可能看到一闪。更大的问题：Chrome 打开前台新标签页时会激活整个浏览器窗口，作者在 macOS 另一个桌面工作时，会被瞬间拉到浏览器所在的桌面（2026-11-30 作者实测）。把标签页切回去收不回窗口激活，所以对会打开新标签页的点击，「不打扰作者」目前做不到；普通点击不受影响。
- 每次点击多出挂调试器的时间（几十到一两百毫秒）。

## 什么时候应该重新考虑

- 遇到检查 `isTrusted` 的网站，或者跨域 iframe 里的点击需要用户激活时，考虑 `Input.dispatchMouseEvent`。
- 作者觉得提示条闪得烦时，考虑 Agent 操作期间一直挂着调试器、闲置一会儿再摘。

## 修复的 bug

- 现象：2026-11-30 Agent 在作者的 Chrome 里替作者在京东买书，点击搜索结果的商品卡片，`browser.act` 返回成功但什么也没发生。查证：卡片的点击处理是 `window.open(商品页, "_blank")`。
- 原因：内容脚本里的 `element.click()` 没有用户激活，`window.open` 被弹窗拦截挡掉，扩展收不到任何通知。
- 为什么原来的做法会出 bug：在页面里直接调用 `click()` 不等于用户点击。重构时，凡是会打开新窗口或需要用户激活的动作，都不能只靠内容脚本里的调用。
- 怎么验证修好了：端到端测试 `clicks carry user activation, so what they open in a new tab is not blocked (D-0024)` 点击一个点击处理里调 `window.open` 的卡片和一个 `target="_blank"` 的链接，断言 `newTabs` 各有一个；`a tab opened by a click in a background tab does not take over the author's view (D-0024)` 断言后台点击打开的新标签页不留在前台。Playwright 默认关闭弹窗拦截（`--disable-popup-blocking`），测试里把它重新打开才复现得了；把点击改回 `element.click()` 后，第一条测试在 `newTabs` 断言处失败（2026-11-30 实测）。

## 修订记录

- 2026-11-30：补上窗口激活的问题。最初以为把作者原来的标签页切回前台就不打扰作者，作者实测发现会被拉到浏览器所在的桌面。另外试过在带用户手势的执行里派发带 Cmd 的合成点击，新标签页仍在前台（Chrome 只看真实输入事件的修饰键）。
