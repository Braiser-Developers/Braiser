# 事件：D-0035 扩展后台进程自己连接 daemon

- 日期：2026-12-11
- 状态：已结束
- 是什么：按 [D-0035](../../design/decisions/D-0035-connect-from-background.md) 把连 daemon 的 WebSocket 从 Bridge 页搬进扩展后台进程，删掉 Bridge 页和弹窗里的“打开 Bridge”。
- 结论：扩展启动、安装或重新加载后自己连接；20 秒 keepalive；`chrome.alarms` 约 30 秒查一次，断了先 1.5 秒快速重试；睡眠醒来后靠闹钟和 keepalive 探活重连。
- 参见：[D-0035](../../design/decisions/D-0035-connect-from-background.md)、[Chrome 扩展的后台进程](../../references/Chrome-extension-service-worker.md)

## 做了什么

- `background.ts` 持有 WebSocket；连接状态写进 `chrome.storage.local`，弹窗照旧读。
- 每 20 秒发 `{type:"keepalive"}`；daemon 原样回一条，扩展用它判断连接是真的活着，还是睡眠后留下的半开连接。
- `chrome.alarms` 注册 `braiser-reconnect`，周期 0.5 分钟；闹钟响时如果 socket 是 OPEN 就发一次探活，3 秒没回应就关掉重连；不是 OPEN 就直接重连。断线时另外用一次性闹钟在 1.5 秒后快速重试。
- `chrome.runtime.onStartup`、`onInstalled` 和 service worker 启动时都会检查闹钟并连接。
- 删除 `extension/debug.html`、`debug.css`、`src/debug.ts`；去掉弹窗里的“打开 Bridge”按钮；`scripts/build-extension.mjs` 和 `scripts/build-info.mjs` 不再包含 Bridge 页。
- `manifest.json` 加 `alarms` 权限和 `"minimum_chrome_version": "116"`。
- daemon 接受 keepalive 并回一条；扩展未连接时的报错从“打开 Bridge 页”改成“重新加载扩展”。
- README、技术文档和 spec 总览里关于 Bridge 页的说明同步更新。

## 怎么验证

- `npm test`：29 个测试通过，包括 daemon 回 keepalive。
- `node --test --test-timeout=180000 mcp/test/e2e/*.e2e.mjs`：12 个测试通过。新增两个：
  - 扩展启动后自己连上 daemon（所有 e2e 的 setup 都改为等它自己连上，不再打开 Bridge 页）。
  - daemon 主动断开扩展的 socket 后，扩展在约 2 秒内自己连回来。

## 睡眠和合盖

本机没有真正合盖测试。要验证：打开一个 Braised 页面，合盖几分钟再打开，等半分钟以内，看 `braiser.status` 的 `extensionConnected` 是否恢复；如果 1 分钟还没恢复，把当时的时间和 `braiser.status` 输出当使用反馈交回来。

## 手动步骤

见本次的交接回复。要点：重新加载扩展；重启 daemon（新的 daemon 才会回 keepalive）；MCP 会话不需要重启。
