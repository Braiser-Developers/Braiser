# D-0023 修复端到端测试在扩展报告版本之前就检查版本

- 状态：有效
- 日期：2026-11-30
- 决策者：agent
- 服务于：
  - 作者预期：[overview.md「项目定位」](../overview.md)
  - 上游决策：[D-0015](0015-extension-bundling-and-e2e.md)、[D-0021](0021-versioning.md)

## 背景

端到端测试的准备步骤只等到扩展连上 daemon 就开始测试。按 [D-0021](0021-versioning.md)，daemon 在扩展连上之后才去问它的版本和构建号，回答要过一会儿才到。

## 决策

准备步骤等到扩展连上、并且 `daemon.status` 里已经有扩展的版本，再开始测试。只改测试，不改产品行为。

## 代价

产品里同样存在这段很短的空档：扩展刚连上的一瞬间调用 `braiser.status`，可能暂时看不到扩展的版本。目前没有观察到它造成困扰，所以没有改。

## 什么时候应该重新考虑

作者或 Agent 在实际使用中看到扩展刚连上时 `braiser.status` 给出误导的提示（例如说扩展太旧），就让 daemon 在拿到版本之前把状态标成"正在确认"。

## 修复的 bug

- 现象：2026-11-30 在作者本机运行 `npm run test:e2e`，第一个测试 `observe shows current form state, …` 连续 3 次失败，失败在比较扩展版本的那一步：`versions.extension` 是 undefined。修 [D-0022](0022-wait-for-navigation.md) 之前的代码上同样失败，和那次改动无关。
- 原因：测试只等 `extensionConnected`，在扩展回答版本之前就读了状态。
- 为什么原来的做法会出 bug：把"已连上"当成了"已报告版本"。以后测试里凡是要用到扩展版本，都要等版本出现。
- 怎么验证修好了：`npm run test:e2e` 的三个测试全部通过。
