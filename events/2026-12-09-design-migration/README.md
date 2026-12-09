# 事件：从 user-spec 迁移到 design 范式

- 日期：2026-12-09
- 状态：已结束
- 是什么：作者更新了 user-spec 技能，要求把 Braiser 的 `user-spec/` 全量迁移到新范式的 `design/`。
- 做了什么：重建规则文件；把总览、愿景、概念、讨论记录移进 `design/`；28 条旧决策转成新格式；把决策里的 bug 和实测拆进 `events/`；`TODO.md` 并进 `STATUS.md`；从总览提出 P-01 到 P-06。
- 结论：项目现在按新范式维护；旧决策的编号和引用保持不变。

## 迁移了什么

| 原来 | 现在 |
|---|---|
| `user-spec/README.md` | `design/README.md` |
| `user-spec/overview.md` | `design/spec/overview.md`（按设计叙述重写） |
| `user-spec/vision.md` | `design/vision.md` |
| `user-spec/concepts/` | `design/concepts/` |
| `user-spec/decisions/` | `design/decisions/`，文件名加 `D-` 前缀，格式更新 |
| `user-spec/discussions/` | `design/discussions/` |
| `TODO.md` | `STATUS.md` |
| 决策里的「修复的 bug」 | `events/` 下一个 bug 一个目录，决策留链接 |
| 决策里的「实测」 | 同一主题的实测合进 `events/` |
| 无 | `design/principles/product.md`，P-01 到 P-06 |

## 判断和取舍

- 原则是按作者在总览里的既有表述提炼的，没有新增预期；哪几条算原则、要不要合并，需要作者确认。
- 纯缺陷修复的旧决策（D-0005、D-0006、D-0019、D-0023）删掉：它们没有真实备选，只是指向事件的壳；技术文档、代码注释和测试改为直接引用事件。D-0022、D-0025、D-0030 保留，因为分别有等待策略、创建行为和加载后等待的真实选择。
- 旧决策的"部分被取代"在新格式里没有对应状态，写成 `superseded（部分被 … 取代）`，并写清范围。
- 决策之间的引用改成 `[D-NNNN]` 脚注写法；技术文档里原本指向决策文件的链接也改成了脚注写法。
- 实测事件按主题合并：京东搜索页的四项实测（D-0027 到 D-0030）放在一个目录里，因为它们发生在同一天、同一页面。
- 作者指出 D-0031 的备选是强行写的：它是一条清理工作，不该记成决策。按同一标准，D-0010（同步规则）、D-0008（建立 user spec）和 D-0036（这次迁移）也并入 `events/`，决策编号留空。
- 迁移深度（保持 user-spec 不动 / 只换目录和规则 / 全量迁移）讨论过，作者选全量；这是这次工作的范围，记在这里，不单独立决策。
- `references/` 里的实测记录（远程部署、observe、token、本机客户端接入）留在原处：它们记的是外部行为和实测数据，被决策和 spec 直接引用；以后新的一次性实验记 `events/`。

## 怎么验证

- 检查所有 `user-spec/` 路径都已更新，没有残留的旧链接。
- 检查决策索引的文件名和实际文件一一对应，编号连续、没有重复。
- 检查每条决策的标题、状态、日期和原文含义一致；bug 事件和决策互链。
- 检查原则、spec、AGENTS.md 里没有 agent 编造的预期。

## 留给作者

通读 `design/principles/product.md`、`design/spec/overview.md` 和 `AGENTS.md`，确认没有把推断写成作者的预期；原则 P-01 到 P-06 尤其需要确认。发现写错的，按 `design/README.md` 的变更规则改掉。
