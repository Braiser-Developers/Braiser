# Safari Web Extensions

- 最近核对：2026-12-17
- 来源：Apple [Assessing your Safari web extension's browser compatibility](https://developer.apple.com/documentation/safariservices/assessing-your-safari-web-extension-s-browser-compatibility)；MDN [browser-compat-data](https://github.com/mdn/browser-compat-data) 的 `webextensions/api/` 数据（`tabs`、`tabGroups`、`scripting`、`storage`、`alarms`、`downloads`）；Apple [Safari web extensions](https://developer.apple.com/documentation/safariservices/safari-web-extensions)。

## 和 Braiser 有关的 API 支持

按 Apple 的兼容性文档和 MDN 兼容数据（2026-12-17 查）：

- 支持：`scripting.executeScript`（Safari 15.4+，`world: "MAIN"` 也是 15.4+；`InjectionResult.result` 和 `frameId` 到 17+）、`storage.session`（16.4+）、`alarms`、`tabs` 的基本 API、`storage.local`、`windows`（macOS）。
- 不支持：`tabGroups` 整套、`tabs.group` / `tabs.ungroup`、`Tab.groupId`、`tabs.query({ groupId })`；`chrome.downloads` 整套；`Tab.pendingUrl`；`Tab.favIconUrl`；`tabs.update` 的 `highlighted`；`tabs.move`；`scripting.insertCSS` / `removeCSS` 的 `allFrames`、`frameIds`、`origin`。
- `chrome.debugger`：Safari Web Extensions 没有提供这一组 API（Apple 的兼容性列表和 MDN 兼容数据里没有 Safari 的支持项）。
- 扩展必须包在一个 macOS 应用里（Xcode 工程；Apple 提供从 WebExtension 转换的工具），开发安装和分发都走 macOS 应用的签名/分发方式。

## 待核实

- Safari 的 MV3 非持久后台页在 WebSocket 长连接、`alarms` 唤醒和睡眠醒来后的行为；没有实测。
- Safari 后台标签页会不会像 Chrome 一样暂停渲染（`requestAnimationFrame` / `visibilityState`），以及没有 `chrome.debugger` 时能不能让后台页照常渲染；没有实测。
- Safari 的跨源 iframe 里 content script 的注入、`allFrames` 行为和 Playwright 注入代码的实际表现；没有实测。

## 与本项目的关系

Braiser 目前只支持 Chrome；2026-12-17 作者问过 Safari 的可行性，说先问问、暂时算了，不做 Safari 支持。上面这些 API 缺位会直接影响 [D-0033](../../design/decisions/D-0033-live-tabs-without-focus.md)（用调试器让后台标签页活着）、[D-0026](../../design/decisions/D-0026-open-new-tabs-from-clicks-in-background.md)（不用 CDP 点击、后台开新标签）、[D-0037](../../design/decisions/D-0037-activate-page.md)（F13 激活）、`browser.upload`（用 CDP 设置文件输入框）和 `browser.download`（用 `chrome.downloads`）；Braised 标签组依赖 `tabs.group` / `tabGroups`。spec 总览还没有 Safari 的部分。
