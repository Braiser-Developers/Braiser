# D-0034 工具说明提示 Agent：任务做完就关掉自己开的标签页

- 状态：有效
- 日期：2026-12-03
- 决策者：agent（作者问"我们有没有在braiser的相关说明里建议agent完成任务之后就关闭打开的网页？"，当时没有）
- 服务于：
  - 作者预期：[overview.md「Braised 里的页面都活着」](../overview.md)、[overview.md「不打扰作者」](../overview.md)
  - 上游决策：[D-0033](0033-live-tabs-without-focus.md)

## 背景

D-0033 以后，Braised 组里的每个标签页都挂着调试器、一直在画；组里有标签页时，Chrome 窗口顶上一直有"正在调试此浏览器"的提示条。Agent 做完任务不关标签页，它们就一直费 CPU，提示条也一直在。原来的工具说明、README 和 spec 里都没有提醒 Agent 关标签页。

## 决策

- `browser.close_tab` 的说明写明：任务做完，关掉为它开的标签页；只有作者还要用（留给作者检查或接着操作的页面），或者后面的步骤要用时才留着。并说明原因：每个 Braised 标签页都在后台一直渲染，只要还有一个，Chrome 就显示调试提示条。
- `browser.create_tab` 的说明末尾指向 `close_tab`；`open_tab` 不带 tabId 时说明里写着"同 create_tab"，不再重复。
- 只是提示，Braiser 不会自己关标签页。

## 考虑过、没有采用

- **Braiser 自己关闲置的标签页**（比如一段时间没被读写就关）：分不清哪些是作者还要看的，关错了作者的页面就没了。

## 什么时候应该重新考虑

随时可以。Agent 仍然常常留下一堆标签页时，再考虑由 Braiser 来提醒或清理。
