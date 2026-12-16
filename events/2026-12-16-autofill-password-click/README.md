# 事件：act click 点不出 Chrome 自动填的密码

- 日期：2026-12-16（20:0x）
- 状态：已结束
- 是什么：主 agent 用 Braiser 0.4.1（扩展、daemon、MCP 都是 0.4.1）在某个统一身份认证登录页上，点「登录」时页面报“密码不能为空”。经主 agent 转述；作者没参与。
- 结论：没有改代码；是否把 click 改为/可选 CDP Input 事件属于改产品行为，已挂 [STATUS.md](../../STATUS.md)「等作者判断」。
- 参见：[D-0026](../../design/decisions/D-0026-open-new-tabs-from-clicks-in-background.md)、[D-0024](../../design/decisions/D-0024-click-with-user-gesture.md)

## 现象

- 账号框和密码框由 Chrome 自动填（作者肉眼看是填上了）。
- `browser.act` click 点「登录」，页面报“密码不能为空”；等五六秒再点也一样。
- `debug.inject_js` 读密码框 `value.length` 是 0。
- 2026-12-10 也碰到过一次，当时以为是点得太快。
- 绕过：用 `debug.inject_js` 算「登录」按钮中心坐标，再用 `debug.cdp_command` 发 `Input.dispatchMouseEvent`（`mousePressed`、`mouseReleased`，`button: left`，`clickCount: 1`），一次就登进去了。

## 推测（主 agent，未核实）

Chrome 自动填的密码在真的用户操作之前不交给页面脚本；`act` 的 click 是内容脚本在页面里派发的合成事件（`isTrusted=false`），不算用户操作；CDP 的 Input 事件算。没有去查 Chrome 文档核实。

## 可能的方向（主 agent 的建议，作者未回应）

- click 改用 CDP Input 事件（活标签本来就挂着调试器）。
- 或给 `browser.act` 加一个可选方式。
- 也可能还有别的页面因为 `isTrusted` 不认合成点击。

agent 注：这两种都会改变 D-0026 的点击做法，也需要重新权衡 D-0024 放弃 CDP 点击的原因（新标签页和浏览器窗口被激活、坐标和 iframe 偏移、被遮挡时点到别的元素）。所以没有直接改。

## 怎么处理

没有改代码。要不要改、用哪种方式，等作者判断；见 [STATUS.md](../../STATUS.md) 的对应条目。
