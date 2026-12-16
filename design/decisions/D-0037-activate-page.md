# D-0037 页面激活用独立的 browser.activate_page，真实按 F13 并等临时激活过期

- 状态：implemented
- 重要性：正常选定
- 日期：2026-12-16
- 参见：[事件：act click 点不出 Chrome 自动填的密码](../../events/2026-12-16-autofill-password-click/README.md)、[D-0024]、[D-0026]

## 主题和方案

主题：Chrome 自动填在密码框里的值，在页面有过一次真实用户输入之前对页面脚本不可见；`browser.act` 的 click 是 D-0026 定的内容脚本合成点击（`isTrusted=false`），页面的「登录」按钮读到的密码是空的，报“密码不能为空”。主 agent 实测：用 CDP 的 `Input.dispatchKeyEvent` 真按一下 F13（没有默认动作）后，页面的 `navigator.userActivation.hasBeenActive` 为 true、密码对页面可见，焦点和滚动位置不变；约 5 秒临时激活过期后，普通 `browser.act` click 能正常提交。作者认可单独做一个“激活页面”的操作，普通点击保持不变。

方案：

- 新增独立工具 `browser.activate_page({ tabId })`，不放进 `browser.act`。
- 通过 CDP `Input.dispatchKeyEvent` 发 F13 的 `rawKeyDown`/`keyUp`（`key`、`code` 都是 `F13`，`windowsVirtualKeyCode: 124`）。
- 发送后轮询页面里的 `navigator.userActivation.isActive`，等它从 true 变回 false 再返回，最多等 10 秒；页面没有 `userActivation` API 时等约 5.3 秒。返回 `{ ok: true, waitedMs }`。
- 普通 click 保持 D-0026 的合成点击不变；只有需要真实用户输入的页面，调用方在用普通 click 之前调用一次 `browser.activate_page`。
- 目前只在本地模式开放；远程模式是否开放等作者判断（见 STATUS）。

## 备选方案

- **把 click 整体换成 CDP `Input.dispatchMouseEvent`**：真实事件也能解开自动填的密码；但要算坐标（含 iframe 偏移）、处理遮挡，而且真实点击可能触发新标签页和浏览器窗口激活；会推翻 D-0026，也要重新权衡 D-0024 放弃 CDP 点击的原因。
- **给 click 加可选的 CDP 模式**：保留原 click，同时给调用方一个 trusted 点击选项；也会改变 click 的行为和接口，且把“真实事件”带到目标元素上，可能打开新标签页、激活窗口。
- **CDP 真实点一下页面空白处**：主 agent 实测同样能解锁自动填的密码；但点空白处会关掉打开的菜单、下拉、弹窗遮罩，让输入框失焦，不是“没有副作用”。
- **保持现状，让 Agent 用 `debug.cdp_command` 绕过**：不改产品；但每次都要算坐标、发 CDP 命令，依赖调试工具，普通 Agent 不容易发现。

## 与备选方案的优劣

- 和「整体换 CDP 点击」比：独立激活操作不动 click，不影响任何现有页面和 D-0026 的后台新标签页处理，也没有把点击落到新标签页/窗口激活的风险；代价是调用方要多调一次、每次等约 5 秒，页面能观察到一次 F13 keydown。
- 和「可选 CDP 点击」比：同样不改变默认 click，但不需要把真实点击落在目标元素上，坐标、遮挡、iframe 偏移和新标签页的问题都避开了。
- 和「点空白处」比：不会关闭菜单、下拉、遮罩或让输入框失焦；代价是页面能观察到一次 F13 keydown（实测这是目前唯一能观察到的副作用）。
- 和「保持现状」比：提供了正式、可发现的动作，不用依赖 `debug.cdp_command` 手动算坐标；代价是新工具和约 5 秒的等待。

## 代价

- 每次激活等临时激活过期，约 5 秒。
- 页面会收到一次 `isTrusted` 为 true 的 F13 keydown；极少数把 F13 绑定成快捷键的页面会看到它。
- 依赖页面的 `navigator.userActivation`；不支持时按约 5 秒固定等待。

## 备选更好的条件

- 如果以后 Chrome 提供不产生任何键盘事件、也能解锁自动填的用户激活方式，可以替换 F13。
- 如果远程模式也需要这个动作，再决定是否加入远程允许的工具集合。
