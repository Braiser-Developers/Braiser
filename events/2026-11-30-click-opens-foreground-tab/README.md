# 事件：点击打开的新标签页把作者拉到浏览器桌面

- 日期：2026-11-30
- 状态：已结束
- 是什么：带用户手势的点击让 Chrome 把新标签页放到前台并激活整个浏览器窗口，作者在 macOS 另一个桌面工作时被瞬间拉过去。
- 结论：点击改回内容脚本执行，扩展接管一次点击会打开的新标签页，用 `chrome.tabs.create({ active: false })` 在后台打开。
- 参见：[D-0026](../../design/decisions/D-0026-open-new-tabs-from-clicks-in-background.md)、[D-0024](../../design/decisions/D-0024-click-with-user-gesture.md)、[D-0020](../../design/decisions/D-0020-background-tabs-by-default.md)

## 现象

2026-11-30 Agent 在京东搜索结果里点商品卡片，商品页打开了，但作者正在 macOS 另一个桌面工作，被瞬间拉到了浏览器窗口所在的桌面（实测两次）。

## 原因

[D-0024] 让点击带用户手势，Chrome 把打开的新标签页放到前台、激活窗口；事后把标签页切回去收不回窗口激活。

## 为什么原来的做法会出 bug

凡是让 Chrome 当作"用户点击"去打开的新标签页，都会到前台、激活窗口。不打扰作者的新标签页只能由扩展在后台创建；"先到前台再切回去"不能用。只检查标签页在不在前台也不够，要看有没有标签页被激活过。

## 怎么修

- 点击（以及 `toggle` 对非复选框的点击）改回在内容脚本里调用 `element.click()`，不再挂调试器。
- 点击之前，后台在这个 frame 的页面主环境里替换 `window.open`：先通过 DOM 事件问内容脚本"这个算不算 Agent 点击打开的"，算就由扩展在后台打开，不算就调用原来的 `window.open`。
- 放行规则照 Chrome：从点击开始的 5 秒内第一个 `window.open` 算这次点击打开的；`target="_blank"` 链接由扩展接管，不占弹窗名额；只接管 `http`、`https`。
- 扩展打开新标签页时放在源标签页右边、加进同一个组、`active: false`、`openerTabId` 指向源标签页。

## 怎么验证

端到端测试 `what a click opens goes to a background tab, one popup per click, and nothing comes to the front (D-0026)` 在后台的 Braised 标签页里点四样东西：点击处理里 `window.open` 的卡片、连开两个 `window.open` 的卡片、点击后 100 毫秒才 `window.open` 的卡片、`target="_blank"` 的链接；断言 `newTabs` 各一个（连开两个的只有第一个），并在扩展后台监听 `chrome.tabs.onActivated`，断言没有任何标签页被激活过。换回 D-0024 的代码，或者去掉替换和链接接管，测试都在"没有标签页被激活过"处失败（2026-11-30 实测）。

作者的 Chrome 里实测（2026-11-30，v0.2.3）：Agent 点京东搜索结果的商品卡片，商品页在搜索页右边的后台标签页打开、进了 Braised 组，`newTabs` 报出来了；作者当时在 macOS 另一个桌面，没有被拉过去（作者："好像没有，啥也没发生"）。

agent 注：这次在端到端测试的 Chromium 里，内容脚本的 `element.click()` 不带手势也能让 `window.open` 开出一个标签页（前台、后台标签页都一样），和 D-0024 当时的记录对不上，原因没查清。作者的 Chrome 里确实被拦过（京东）。所以"会不会被拦"只能在作者的 Chrome 里验证，端到端测试守的是"新标签页在后台、没有标签页被激活"。
