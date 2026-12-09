# D-0036 从 user-spec 迁移到 design 范式

- 状态：implemented
- 重要性：正常选定
- 日期：2026-12-09
- 参见：[事件：从 user-spec 迁移到 design 范式](../../events/2026-12-09-design-migration/README.md)、[事件：同步 2026-11 版记录规则](../../events/2026-11-12-user-spec-rule-sync/README.md)、[事件：清理早期材料](../../events/2026-11-30-clean-up-early-materials/README.md)

## 主题和方案

主题：作者更新了 user-spec 技能，新范式把设计分成原则、spec、概念、vision 和记录（决策、讨论、事件），`user-spec/` 改名为 `design/`，bug 经过从决策移到 `events/`，`TODO.md` 换成按"在等什么"分节的 `STATUS.md`。作者要求全量迁移。

方案：按新版 templates 重建规则文件，并把现有材料整体归位：

- `user-spec/` 的内容移到 `design/`；总览移到 `design/spec/overview.md`；愿景、概念、讨论记录跟着走。
- AGENTS.md、design/README.md、各层 README、STATUS.md、events/README.md、docs/README.md 换成新版规则；保留 Braiser 的红线和"作者/用户"用词约定。
- 从总览里提出 P-01 到 P-06 六条原则，放在 `design/principles/product.md`，请作者确认。
- 33 条旧决策转成新格式（原有的 D-0010、D-0031 是一次性工作，已归入 events/）：状态改为 planned/implemented/superseded，增加重要性，正文按"主题和方案 / 备选方案 / 与备选方案的优劣"重组，引用改成 `[D-NNNN]` 脚注写法，文件改名成 `D-NNNN-...`。
- 决策里的「修复的 bug」和「实测」移到 `events/`，决策保留一段"修复经过"链接；纯缺陷修复的旧决策保留，因为文档和测试按编号引用它们。以后新修的 bug 只记事件。
- 总览按新范式重写：去掉对作者原话的引用，改成设计叙述，引用 `[P-NN]` 和 `[D-NNNN]`；补上"分成哪几部分"和"已知问题"。
- `TODO.md` 的内容并进 `STATUS.md`；[D-0035] 放在「等前置」。

## 备选方案

- **保持 user-spec 不动**：技能已经更新，项目里的规则会和技能脱节；新 agent 会按旧规则记录，设计、实现、记录的边界继续模糊。
- **只换目录和规则，老决策不动**：这次改动小，但新旧两套决策写法会长期并存，索引缺重要性，bug 经过仍留在决策里。
- **全量迁移**（采用）：一次把目录、规则、决策格式、事件和状态板都对齐；代价是这次改动大，需要作者通读找错。

## 与备选方案的优劣

- 和「保持不动」比：迁移让项目带上新规则，换 agent 也能照着维护；代价是一次性的整理成本。
- 和「只换目录」比：全量迁移以后只维护一套规则；代价是 old records 都要改格式，diff 大、需要复核。
- 代价：旧决策重排后要逐条核对含义；事件是新拆的，可能漏掉当时的一些上下文；原则是按作者的既有表述提出的，需要作者确认哪些要紧。

## 影响

迁移后 `user-spec/` 这个名字消失，文档链接全部指向 `design/`；决策编号不变，历史链不断；git 历史保留，可回退。
