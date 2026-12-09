# 事件：密码框的内容出现在快照和 Markdown 里

- 日期：2026-12-02
- 状态：已结束
- 是什么：Playwright 的无障碍树带上密码框的当前值，Braiser 把快照返回给 Agent，密码因此进入了对话。
- 结论：Braiser 在 Playwright 建好树之后遮蔽密码框的内容；快照、动作结果和 Markdown 里都不出现。
- 参见：[D-0032](../../design/decisions/D-0032-mask-password-boxes.md)

## 现象

2026-12-02 作者问"我的密码会被泄露进 LLM 对话里吗"。Agent 在一个登录页的密码框里填了测试值，observe 的快照里出现了明文；而在填之前，密码框里已经有内容，也一起出现在了快照里，被 Agent 返回进了对话（作者说填的是假密码）。

## 原因

Playwright 把除 checkbox、radio、file 以外的所有 input 的当前值都放进无障碍树，`type=password` 也不例外。Markdown 提取用的是页面 HTML 源码，网页自己写进 `value` 属性的值也会出现。

## 为什么原来的做法会出 bug

快照的输入是页面的运行时状态，不是"只读的页面结构"；密码框和其他输入框走同一条渲染路径，没有任何遮蔽。

## 怎么修

在 Braiser 这一层、Playwright 建好树之后处理，不改 vendored 的 Playwright 代码：

- 判断密码框：`type="password"`；`autocomplete` 含 `current-password`、`new-password`、`one-time-code`；`name` 或 `id` 里含 `password`、`passwd`、`passcode`、`pwd`。后两条覆盖"显示密码"开关把 `type` 改成 `text` 的情况。
- 快照和动作结果：能对应到密码框的节点，非空的值换成 `[MASKED]`；页面上任何和某个密码框当前值完全相同的文字也换掉。
- Markdown：密码框的 `value` 属性换成 `[MASKED]` 再交给转换流程。

## 怎么验证

`npm test` 加了密码框判断和遮蔽的单元测试；`npm run test:e2e` 加了一个登录页：在密码框、被切成 `type="text"` 的密码框里输入，加上一个带 `value` 属性的密码框，observe、act 的返回和 Markdown 里都不出现这三个值，普通框的内容照常显示。
