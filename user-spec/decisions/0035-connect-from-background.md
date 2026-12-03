# D-0035 去掉 Bridge 页，扩展的后台进程自己连 daemon

- 状态：有效（未实现：作者说等 Braiser 交给专门的项目 agent 维护后再做）
- 日期：2026-12-03
- 决策者：讨论（agent 提议，作者说"加个待办。等我把braiser变成了另一个专门的项目agent维护，再做这个"）
- 服务于：
  - 作者预期：[overview.md「不用手动打开 Bridge 页」](../overview.md)
  - 上游决策：[D-0001](0001-existing-browser-architecture.md)、[D-0033](0033-live-tabs-without-focus.md)

## 背景

扩展连 daemon 的 WebSocket 只在 Bridge 页（`debug.html`）里，扩展不会自己打开它。重新加载扩展、重启 Chrome、或者这个页面被关掉以后，都要有人从弹窗里点"打开 Bridge"，或者在命令行用 `open -g -a "Google Chrome" chrome-extension://<扩展 id>/debug.html` 重开。

连接最早就在后台进程里，2026-05-22 挪进 Bridge 页，当时写的理由是后台进程空闲会被 Chrome 停掉、连接跟着断（见 [Chrome 扩展的后台进程](../../references/Chrome-extension-service-worker.md)）。Chrome 116（2023 年 8 月）起，WebSocket 每 30 秒内收发一次消息，后台进程就不会被停掉。作者记得当时可能是觉得心跳不好，比如电脑睡眠或者合盖之后就没了，所以没用（作者说记不清了）。

agent 的看法：睡眠时两种做法都可能断，差别在醒来后谁去重连。Bridge 页有自己的计时器，会一直重连；后台进程如果已经被停掉，就没有代码在跑。所以只加心跳不够，还要有能把后台进程叫醒的东西。

## 决策

- WebSocket 放回后台进程，连上后每 20 秒发一次 keepalive，daemon 要认得这条消息。
- 用 `chrome.alarms` 设一个大约 30 秒一次的闹钟，响时检查连接，断了就重连。文档写着睡眠中错过的闹钟醒来后会补触发一次，所以醒来后半分钟内能连回来。后台进程每次启动时检查闹钟还在不在。
- Chrome 启动、扩展安装或重新加载时各连一次。
- 去掉 Bridge 页和弹窗里的"打开 Bridge"；连接状态照旧写进 `chrome.storage.local` 给弹窗看。manifest 加 `alarms` 权限，写 `"minimum_chrome_version": "116"`。
- 端到端测试不再打开 Bridge 页，改为断言扩展自己连上 daemon。

## 考虑过、没有采用

- **扩展启动时自己在后台打开 Bridge 页**：改动小，但浏览器里一直多一个标签页，它被关掉、或被 Chrome 回收内存，连接照样断。

## 代价

- 后台进程一直运行（D-0033 挂着调试器时本来也一直运行）。
- 睡眠醒来后最多约半分钟连不上。

## 什么时候应该重新考虑

做的时候实测：合盖睡眠一段时间再打开，扩展连不回来，或者要等很久。
