# D-0039 按键动作用独立工具 browser.press_key，发受信任的 keydown/keyup

- 状态：implemented
- 重要性：正常选定
- 日期：2026-12-20
- 参见：[事件：腾讯文档（canvas 渲染）读不到正文；act 没有按键动作](../../events/2026-12-20-tencent-docs-feedback/README.md)

## 主题和方案

主题：主 agent 在腾讯文档上想按 `Control+~` 开关无障碍模式，发现 `browser.act` 只有 click、input-text、select-option、toggle、focus、scroll-into-view，没有按键动作；只能用 `debug.cdp_command` 发 `Input.dispatchKeyEvent`（`rawKeyDown`/`keyUp`、`modifiers: 2`、`key: "\`"`、`code: "Backquote"`）绕过。作者 2026-12-20 认可加按键动作。

方案：

- 新增独立工具 `browser.press_key({ tabId, key, code?, modifiers? })`，不放进 `browser.act`。
- `key` 是 `KeyboardEvent.key`（如 `` ` ``、`Enter`、`F5`）；`code` 是 `KeyboardEvent.code`，不传时对单字母、数字、空格自动推成 `KeyA`、`Digit1`、`Space`；`modifiers` 是 `Alt` / `Control` / `Meta` / `Shift` 的数组，转换成 CDP 的位掩码。
- 通过调试器会话发 CDP `Input.dispatchKeyEvent` 的 `rawKeyDown` 和 `keyUp`，事件是 `isTrusted=true`，发给页面当前获得焦点的元素；不改变焦点和滚动。
- 发完等待页面稳定（约 0.4 秒，期间开始导航就等加载完，沿用 `waitForPageToSettle`），返回 `{ ok: true }`。
- 用于网站快捷键和页面级按键；往输入框里打文字仍然用 `browser.act` 的 `input-text`。目前只在本地模式开放；远程模式是否开放等作者判断。

## 备选方案

- **把它做成 `browser.act` 的一个 action**：`browser.act` 要求 `snapshotId` + `elementId`，按键是页面级、不针对元素；要么强制先 observe 一个元素，要么改 act 的参数结构（加 tabId、允许没有元素），把原本清楚的元素动作变复杂。
- **继续让 Agent 用 `debug.cdp_command`**：无需改产品，但它是调试工具，调用方要懂 CDP 参数和修饰键位掩码，普通 Agent 不容易发现和使用。
- **在内容脚本里 `dispatchEvent(new KeyboardEvent(...))`**：事件 `isTrusted=false`，不算用户操作，部分快捷键和无障碍模式不响应；和 `browser.act` 的 click 是同类问题。
- **支持按键序列 / 录制宏**：目前只有一个按键组合的需求，先不做。

## 与备选方案的优劣

- 和「act 的 action」比：独立工具参数干净，不改 `browser.act` 现有的快照/元素模型；代价是多一个工具，调用方要选对工具。
- 和「debug.cdp_command」比：有参数校验、修饰键用名字、不需要知道 CDP；代价是新增工具和一点代码。
- 和「内容脚本合成事件」比：受信任事件能触发网站快捷键、算用户操作；代价是需要调试器会话（活标签本来就有）。
- 和「按键序列」比：先只做单次组合，简单；真需要序列时再加。

## 代价

- 受信任的按键会真的触发网站快捷键（这是目的），也可能触发页面自己的快捷键副作用；和真实按键一样，不额外拦截。
- 页面能观察到一次 `isTrusted` 的 keydown/keyup。
- 每次按键后等待约 0.4 秒让页面稳定。
- 只传 `key`、`code`、`modifiers`，不设置 `windowsVirtualKeyCode`/`keyCode`；只依赖旧 `keyCode` 的站点可能不响应（目前没有遇到，先不加）。
- 目前只在本地模式开放。

## 备选更好的条件

- 如果站点只认 `keyCode`，再给参数加可选的 `windowsVirtualKeyCode`。
- 如果远程模式也需要按键，再决定是否加入远程允许的工具集合。
