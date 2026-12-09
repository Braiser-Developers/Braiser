# 事件：点击打不开新标签页

- 日期：2026-11-30
- 状态：已结束
- 是什么：内容脚本里的 `element.click()` 没有用户激活，页面在点击处理里调用的 `window.open`、`target="_blank"` 链接被 Chrome 的弹窗拦截悄悄挡掉。
- 结论：先用 CDP 带用户手势执行点击；后来发现它会激活整个浏览器窗口，改为由扩展接管点击打开的新标签页（[D-0026]）。这条事件记的是第一步。
- 参见：[D-0024](../../design/decisions/D-0024-click-with-user-gesture.md)、[D-0026](../../design/decisions/D-0026-open-new-tabs-from-clicks-in-background.md)

## 现象

2026-11-30 Agent 在作者的 Chrome 里替作者在京东买书，点击搜索结果的商品卡片，`browser.act` 返回成功但什么也没发生。查证：卡片的点击处理是 `window.open(商品页, "_blank")`。

## 原因

内容脚本里的 `element.click()` 没有用户激活，`window.open` 被弹窗拦截挡掉，扩展收不到任何通知。

## 为什么原来的做法会出 bug

在页面里直接调用 `click()` 不等于用户点击。重构时，凡是会打开新窗口或需要用户激活的动作，都不能只靠内容脚本里的调用。

## 怎么修

先用 CDP 的 `Runtime.callFunctionOn` 加 `userGesture: true` 执行 `click()`，让 Chrome 把这次执行当成用户发起的；找不到元素或挂不上调试器时退回 `element.click()`。

## 怎么验证

端到端测试 `clicks carry user activation, so what they open in a new tab is not blocked (D-0024)` 点击一个点击处理里调 `window.open` 的卡片和一个 `target="_blank"` 的链接，断言 `newTabs` 各有一个；`a tab opened by a click in a background tab does not take over the author's view (D-0024)` 断言后台点击打开的新标签页不留在前台。Playwright 默认关闭弹窗拦截（`--disable-popup-blocking`），测试里把它重新打开才复现得了；把点击改回 `element.click()` 后，第一条测试在 `newTabs` 断言处失败（2026-11-30 实测）。

## 后续

2026-11-30 作者实测发现，带用户手势打开的新标签页会激活整个 Chrome 窗口，把作者从 macOS 另一个桌面拉过去；把标签页切回去收不回窗口激活。这条做法随后被 [D-0026] 取代：点击改回内容脚本执行，新标签页由扩展在后台打开。修订记录里还记了一次尝试：在带用户手势的执行里派发带 Cmd 的合成点击，新标签页仍在前台。
