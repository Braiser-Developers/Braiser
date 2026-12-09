# D-0032 快照和 Markdown 里不出现密码框的内容

- 状态：implemented
- 重要性：正常选定
- 日期：2026-12-02
- 参见：[事件：密码框的内容出现在快照和 Markdown 里](../../events/2026-12-02-password-in-snapshot/README.md)、[P-04](../principles/product.md)

## 主题和方案

主题：observe 的快照来自 Playwright 的无障碍树。Playwright 把除 checkbox、radio、file 以外的所有 input 的当前值都放进树里，password 也不例外，所以密码框里的内容会以明文出现在快照里，例如 `textbox "密码" [E6]: <内容>`。动作结果里的粗略变化（inventory）也来自同一棵树。

Markdown 提取用的是页面的 HTML 源码和正文文字。输入框里敲的内容不在源码里，但网页自己写进 `value` 属性的值在。

方案：作者提出"把 type=password 的改成 [MASKED]"；agent 补上了"显示密码"开关和 Markdown 两种情况。在 Braiser 这一层、Playwright 建好树之后处理，不改 vendored 的 Playwright 代码（[D-0015]）：

- **哪些框算密码框**：`type="password"`；`autocomplete` 含 `current-password`、`new-password`、`one-time-code`；`name` 或 `id` 里含 `password`、`passwd`、`passcode`、`pwd`。后两条是为了"显示密码"开关：它把 `type` 改成 `text`，但通常留着 `autocomplete` 和名字。
- **observe 和 inventory**：树里能对应到密码框的节点，非空的值换成 `[MASKED]`，空框照旧为空；此外，页面上任何文字只要和某个密码框当前的值完全相同，也换成 `[MASKED]`，这样没有 ref、对应不到元素的节点也带不出去。
- **Markdown**：密码框的 `value` 属性换成 `[MASKED]` 再交给转换流程；没有这种属性时照旧直接用页面源码。
- observe 的工具说明写明：密码框显示 `[MASKED]`。

## 备选方案

- **改 vendored 的 Playwright 代码**：最直接（值就是在那一处放进树的），但 [D-0015] 定了 vendored 代码除 import 路径外不改，每次升级 Playwright 都要记得重新打补丁。
- **只看 `type="password"`**：作者点了"显示密码"以后框变成 `type="text"`，内容又会出现在快照里。
- **所有输入框都不显示内容**：Agent 需要看普通输入框里的内容（搜索词、表单里已经填了什么）。

## 与备选方案的优劣

- 和「改 vendored 代码」比：在 Braiser 层处理不用维护 Playwright 补丁，升级成本低；代价是判断和遮蔽逻辑要自己写。
- 和「只看 `type=password`」比：多认 `autocomplete` 和名字，能覆盖"显示密码"；代价是会多遮一些名字里碰巧含 `pwd` 的普通框。
- 和「所有输入框都遮」比：保留普通输入框的可见内容，Agent 还能正常填表；代价是密码判断不可能完美。
- 代价：会多遮：页面上和密码一模一样的其他文字也会被换掉；名字里碰巧含 `pwd` 之类的普通框也会被遮。验证码框（`one-time-code`）也被遮，Agent 看不到作者填进去的验证码。一个没有任何密码迹象的普通框，如果被拿来输密码，仍然会显示内容。调试工具（注入 JS、发 CDP 命令）照样能读到任何东西；它们只用于调试。
- 备选更好的条件：需要在不改 vendored 代码的前提下更精确地识别密码框时，再补规则。

## 修复经过

见[事件：密码框的内容出现在快照和 Markdown 里](../../events/2026-12-02-password-in-snapshot/README.md)。
