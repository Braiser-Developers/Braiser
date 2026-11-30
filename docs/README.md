# 技术文档

`docs/` 是**技术文档层**：描述当前的做法与已定的技术设计，是派生物，可以随时重写。

- 作者的预期（为什么做、要达到什么）见 [../user-spec/README.md](../user-spec/README.md)；
- 设计依据见 `../user-spec/decisions/`（`D-NNNN`），说明依据时引用对应的决策。
- 做法改了，在同一次（或紧随其后的）提交里同步更新这里。
- 发现了还没修的毛病，记在受影响那部分技术文档的「已知问题」一节（和有意不做的「已知限制」分开）；修好时删掉，另写修 bug 的决策。

| 文档 | 内容 |
|---|---|
| [远程访问](remote-access.md) | 启用步骤、凭据、配置、故障定位与验证边界 |
| [当前 MVP 架构](mvp_architecture.md) | 本机/远程链路与能力边界 |
| [页面观察与操作](observe_act.md) | observe、act、正文读取的当前行为与局限 |
| [文件架构](file_architecture.md) | 模块职责 |
| [Markdown 协议](markdown_pipeline.md) | 既有转换管线 |
| [代码设计规范](code_design_guidelines.md) | 既有规范与新增职责 |
| [远程部署实测](../references/deployment-2026-11-12.md) | 当前远程联调状态和验证边界 |
