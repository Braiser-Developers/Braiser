# 事件：非 JSON 的桥接消息让进程退出

- 日期：2026-11-12
- 状态：已结束
- 是什么：daemon 和 MCP bridge 对响应直接 `JSON.parse`，异常逃出事件回调，可能让进程退出。
- 结论：对响应做 JSON 与基本 envelope 校验；错误消息按来源报告，不退出 daemon。
- 参见：[D-0006](../../design/decisions/D-0006-malformed-bridge-messages.md)

## 现象

非 JSON 或空响应可能导致未捕获异常退出。

## 原因

把网络输入当成可信类型。

## 为什么原来的做法会出 bug

TypeScript 类型不能验证运行时网络数据。重构时仍需保留解析错误边界。

## 怎么修

错误扩展消息关闭该连接并结束未决请求；错误 daemon 响应报告协议错误；错误客户端请求返回错误而不退出 daemon。

## 怎么验证

`malformed messages` 测试发送无效消息后继续查询 daemon 状态。
