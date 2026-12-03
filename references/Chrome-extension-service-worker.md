# Chrome 扩展的后台进程（service worker）和长连接

最近核对：2026-12-03

## Chrome 自己的规则

- MV3 扩展的后台进程空闲约 30 秒会被 Chrome 停掉，里面的 WebSocket 跟着断。从 Chrome 116 起，只要这条 WebSocket 每 30 秒内收发一次消息，后台进程就不会被停掉；官方示例是每 20 秒发一次 keepalive，并在 manifest 写 `"minimum_chrome_version": "116"`（[Use WebSockets in service workers](https://developer.chrome.com/docs/extensions/how-to/web-platform/websockets)）。Chrome 116 是 2023 年 8 月的稳定版（记忆，没现查）。
- 从 Chrome 118 起，挂着 `chrome.debugger` 会话时后台进程一直运行（见 [Chrome 后台标签页](Chrome-background-tabs.md)）。
- `chrome.alarms`：设备睡眠时闹钟不会唤醒设备，醒来后错过的闹钟补触发一次，重复闹钟从醒来时重新计时；最短间隔 1 秒，Chrome 可能推迟；Chrome 150 起有 `persistAcrossSessions`，文档建议后台进程每次启动时检查闹钟还在不在（[chrome.alarms](https://developer.chrome.com/docs/extensions/reference/api/alarms)）。闹钟触发会唤醒已经被停掉的后台进程（推断，按事件唤醒后台进程的一般规则）。

## Braiser 的历史

- 最早（2026-05-20 的 `786e1ce`）连接 daemon 的 WebSocket 在后台进程里，断了 1.5 秒后重连，没有心跳。
- 2026-05-22 的 `5561823`（"Add debug bridge page"）把连接挪进 Bridge 页（`debug.html`），当时的文档写的理由是：页面开着，WebSocket 就不会因为后台进程空闲休眠而断开。
- 整个 git 历史里搜不到 `keepalive`、`keepAlive`、`heartbeat`（2026-12-03 用 `git log -S` 查），看不出试过心跳；没提交的尝试看不到。
