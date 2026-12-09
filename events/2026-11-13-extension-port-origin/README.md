# 事件：扩展端口不校验来源，任何本机进程都能冒充扩展

- 日期：2026-11-13
- 状态：已结束
- 是什么：daemon 的扩展端口（`127.0.0.1:17832`）没有来源校验，又实行"新连接顶替旧连接"，本机任何能连到回环地址的东西都能冒充扩展。
- 结论：扩展端口在 WebSocket 握手时检查 Origin，只接受 `chrome-extension://<32 位扩展 ID>`，其余来源和没有 Origin 的连接返回 403，不进入顶替流程。
- 参见：[D-0011](../../design/decisions/D-0011-extension-port-origin.md)、[D-0003](../../design/decisions/D-0003-credentials-and-tools.md)、[事件：扩展重连时旧连接取消新请求](../2026-11-12-stale-extension-connection/README.md)

## 现象

本机任何进程（推断也包括浏览器中的网页，未实测）连上 17832 后，daemon 会把它当成扩展，并断开真正的 Bridge。冒充者能收到 Agent 发出的请求（例如要填进页面的文字），还能返回伪造的页面内容；真正的 Bridge 约 1.5 秒后重连，两边来回顶替。

## 原因

扩展端口的 `WebSocketServer` 没有 `verifyClient`；扩展替换又让新连接顶替旧连接（见[事件：扩展重连时旧连接取消新请求](../2026-11-12-stale-extension-connection/README.md)），顶替逻辑对所有连接一视同仁。

## 为什么原来的做法会出 bug

回环地址不是身份。网页可以向 `127.0.0.1` 发起 WebSocket，本机其他进程也可以；"最新连接就是扩展"只有在连接方身份可信时才成立。重构时不能去掉扩展端口的来源校验，也不能让未通过校验的连接触发顶替。

## 怎么修

扩展端口在握手时只接受 `chrome-extension://<32 位扩展 ID>`；其他来源和没有 Origin 的连接一律返回 403。扩展代码不变，Bridge 是扩展页面，浏览器会自动带上扩展来源。

## 怎么验证

测试 `extension port rejects web pages and non-extension clients without replacing the bridge` 用网页来源、`null`、错误长度的扩展来源和无 Origin 四种连接，断言都得到 403，且真正的扩展仍能响应请求；去掉校验后该测试会失败。

2026-11-13 在作者本机重启 daemon 后实测：真实 Bridge 重新连上，`https://example.com` 来源和无 Origin 连接都得到 403，扩展连接不受影响。
