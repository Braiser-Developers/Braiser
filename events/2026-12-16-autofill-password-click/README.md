# 事件：act click 点不出 Chrome 自动填的密码

- 日期：2026-12-16（20:0x）
- 状态：已结束
- 是什么：主 agent 用 Braiser 0.4.1（扩展、daemon、MCP 都是 0.4.1）在某个统一身份认证登录页上，点「登录」时页面报“密码不能为空”。经主 agent 转述；作者没参与。
- 结论：作者认可单独做一个“激活页面”的操作，已实现为 `browser.activate_page`（[D-0037](../../design/decisions/D-0037-activate-page.md)）；普通 click 不变。
- 参见：[D-0026](../../design/decisions/D-0026-open-new-tabs-from-clicks-in-background.md)、[D-0024](../../design/decisions/D-0024-click-with-user-gesture.md)

## 现象

- 账号框和密码框由 Chrome 自动填（作者肉眼看是填上了）。
- `browser.act` click 点「登录」，页面报“密码不能为空”；等五六秒再点也一样。
- `debug.inject_js` 读密码框 `value.length` 是 0。
- 2026-12-10 也碰到过一次，当时以为是点得太快。
- 绕过：用 `debug.inject_js` 算「登录」按钮中心坐标，再用 `debug.cdp_command` 发 `Input.dispatchMouseEvent`（`mousePressed`、`mouseReleased`，`button: left`，`clickCount: 1`），一次就登进去了。

## 补充实测（2026-12-16 20:2x，主 agent，0.4.1，同一个登录页，作者让试的）

1. 页面出来等 4 秒，`debug.inject_js` 读密码框 `value.length` 还是 0。
2. 用 `debug.inject_js` 找了一块空白处（`document.elementFromPoint` 落在 `html`，不在链接、按钮、输入框里，取的视口右下角），`debug.cdp_command` 发 `Input.dispatchMouseEvent`（`mousePressed`、`mouseReleased`）点那里。
3. 再读 `value.length`，已经不是 0。
4. 用普通的 `browser.act` click 点「登录」，直接登进去了。

所以从这次实测看，Chrome 要的只是“页面上有过一次真的用户输入”，不用把那次点击落在目标元素上（推断；没查 Chrome 文档）。点空白处不会打开新标签页，也就没有 D-0024、D-0026 担心的窗口激活、把作者拉到别的桌面的问题。

## 推测（主 agent，未核实）

Chrome 自动填的密码在真的用户操作之前不交给页面脚本；`act` 的 click 是内容脚本在页面里派发的合成事件（`isTrusted=false`），不算用户操作；CDP 的 Input 事件算。没有去查 Chrome 文档核实。

## 作者认可的方向（2026-12-16 20:3x，经主 agent 转述）

- 认可单独做一个“激活页面”的操作：真实按一下没有默认动作的键（实测 F13 可行），等临时激活（约 5 秒）过期再返回；一个页面需要时做一次。
- 普通点击保持不变（D-0026 的合成点击）；不把它并进每次点击。
- 作者要的一定没有副作用的方法：点空白处会触发“点到外面”关掉菜单、下拉、弹窗遮罩、输入框失焦，方向键会改选项，所以都不要；F13 是目前最接近的，唯一能观察到的是页面收到一次 F13 的 keydown。
- 为什么要等临时激活过期：激活后约 5 秒内，紧跟着的合成点击里 `window.open`、表单开新标签会被 Chrome 放行；D-0026 拦得住常见写法，拦不住的那几种以前被弹窗拦截挡掉，这时会在前台打开、激活窗口、把作者拉到别的桌面。

主 agent 的实测（2026-12-16 20:3x，0.4.1，同一个登录页，每次都先退出再进）：

1. CDP 真按一下 Shift（`Input.dispatchKeyEvent` `rawKeyDown`/`keyUp`）：`navigator.userActivation.hasBeenActive` 还是 false，密码框 `value.length` 还是 0。修饰键不算用户输入。
2. 真按一下右方向键：`isActive`、`hasBeenActive` 都变成 true，密码放出来了。但方向键在下拉选择框、单选组、滑块上会改值，有副作用。
3. 真按一下 F13（`key`、`code` 都是 `F13`，`windowsVirtualKeyCode: 124`）：`isActive`、`hasBeenActive` 都变成 true，密码放出来了；焦点没变（还在密码框），`scrollY` 没变；页面的 keydown 监听能看到一个 `isTrusted` 为 true 的 F13（另外还看到一个 `key` 为 undefined 的 trusted keydown，推测是 Chrome 填入密码时自己派发的，不是 F13 产生的）。
4. 约 6 秒后 `isActive` 变回 false，`hasBeenActive` 和密码都还在；这时用普通的 `browser.act` click 点「登录」，登进去了。

## 可能的方向（主 agent 早先的建议，作者后来认可了单独操作的方向）

- click 改用 CDP Input 事件（活标签本来就挂着调试器）。
- 或给 `browser.act` 加一个可选方式。
- 也可能还有别的页面因为 `isTrusted` 不认合成点击。

- 补充实测多出的一个选项：click 本身保持 D-0026 的合成点击不变，只在需要时先用 CDP 真实点一下空白处（比如做成一个工具或 `browser.act` 的选项）。主 agent 现在就是手动这么绕的，不急。

agent 注：前两种会改变 D-0026 的点击做法，也需要重新权衡 D-0024 放弃 CDP 点击的原因（新标签页和浏览器窗口被激活、坐标和 iframe 偏移、被遮挡时点到别的元素）。点空白处这个选项不动 click 本身；所以没有直接改，都留给作者判断。

## 实现（2026-12-16，D-0037）

- 新增独立工具 `browser.activate_page({tabId})`：用 CDP `Input.dispatchKeyEvent` 发 F13 的 `rawKeyDown`/`keyUp`，然后轮询页面 `navigator.userActivation.isActive`，等它变回 false 再返回（最多 10 秒；页面没有 `userActivation` API 时等约 5.3 秒）。返回 `{ok:true, waitedMs}`。
- 普通 click 保持 D-0026 的合成点击不变。
- 目前只在本地模式开放；远程模式是否开放，见 [STATUS.md](../../STATUS.md)「等作者判断」。
- 新增 e2e `activate_page grants transient user activation with F13 and waits for it to expire`；`npm test` 29 个通过；e2e 15 个通过。
