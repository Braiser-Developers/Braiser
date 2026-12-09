# 事件：端到端测试在扩展报告版本之前就检查版本

- 日期：2026-11-30
- 状态：已结束
- 是什么：端到端测试的准备步骤只等扩展连上 daemon，没等扩展报告版本，导致版本断言拿到 `undefined`。
- 结论：准备步骤等到 `daemon.status` 里已经有扩展版本再开始测试。
- 参见：[D-0023](../../design/decisions/D-0023-e2e-wait-for-extension-version.md)、[D-0021](../../design/decisions/D-0021-versioning.md)

## 现象

2026-11-30 在作者本机运行 `npm run test:e2e`，第一个测试 `observe shows current form state, …` 连续 3 次失败，失败在比较扩展版本的那一步：`versions.extension` 是 undefined。在修 [D-0022] 之前的代码上同样失败，和那次改动无关。

## 原因

测试只等 `extensionConnected`，在扩展回答版本之前就读了状态。

## 为什么原来的做法会出 bug

把"已连上"当成了"已报告版本"。以后测试里凡是要用到扩展版本，都要等版本出现。

## 怎么修

只改测试：准备步骤等到扩展连上、并且 `daemon.status` 里已经有扩展的版本，再开始测试。产品行为不变。

## 怎么验证

`npm run test:e2e` 的三个测试全部通过。
