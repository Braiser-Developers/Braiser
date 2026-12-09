# 技术文档

`docs/` 是**技术文档**：代码路径、字段名、怎么跑这些技术指导和细节，只有 agent 看，agent 自由改；不如直接看代码的可以不写。项目的设计在 `../design/spec/`；这里只写实现，每份开头链到它对应的 spec。和 spec 重复了，以 spec 为准，删掉这里的。

- 原则和设计见 [../design/README.md](../design/README.md)；
- 设计依据见 `../design/decisions/`（`D-NNNN`），说明依据时引用对应的决策（写 `[D-0001]`，不写链接）。
- 做法改了，在同一次（或紧随其后的）提交里同步更新这里。
- 发现了还没修的毛病：作者会在意的（影响结果、质量、开销）记在 spec 的「已知问题」，只有写代码的 agent 关心的记在这里受影响那部分的「已知问题」；修好时删掉，修的经过记成事件（见 [../events/README.md](../events/README.md)）。
- 运行、实验、排查和一次性工作的记录在 [../events/](../events/README.md)，和作者的讨论经过在 [../design/discussions/](../design/discussions/README.md)。

| 文档 | 内容 |
|---|---|
| [远程访问](remote-access.md) | 启用步骤、凭据、配置、故障定位与验证边界 |
| [当前 MVP 架构](mvp_architecture.md) | 本机/远程链路与能力边界 |
| [页面观察与操作](observe_act.md) | observe、act、正文读取的当前行为与局限 |
| [文件架构](file_architecture.md) | 模块职责 |
| [Markdown 协议](markdown_pipeline.md) | 既有转换管线 |
| [代码设计规范](code_design_guidelines.md) | 既有规范与新增职责 |
| [远程部署实测](../references/deployment-2026-11-12.md) | 当前远程联调状态和验证边界 |
