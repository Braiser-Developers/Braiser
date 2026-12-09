# 事件：清理早期材料

- 日期：2026-11-30
- 状态：已结束
- 是什么：作者要把仓库打扫干净：旧想法有效的放进 spec，无效的扔掉。agent 盘点后，作者逐条决定删什么、留什么。
- 结论：旧定位、原始笔记和 agent-html 草稿被删除；下载功能保留；站点记忆移进愿景、标为保留待定；规则文件按当时的 user-spec 模板升级。
- 参见：[事件：建立 user spec](../2026-11-12-user-spec-setup/README.md)、[D-0016](../../design/decisions/D-0016-observe-output-format.md)、[愿景](../../design/vision.md)

## 背景

2026-11-12 [建立 user spec](../2026-11-12-user-spec-setup/README.md)时，早期的定位文档、作者的原始笔记和 agent-html 设计草稿原地保留，标成历史材料。2026-11-30 作者想把仓库打扫干净。agent 盘点后，作者说明 Braiser 最初是创业课的大作业（期末小组路演），旧定位里的很多目标是为了路演强行加的。

## 做了什么

- 删除 `docs/project_positioning.md`（旧定位）：安全审查、操作日志扔掉（"为了创业强行加的"）；"不应定位成 Browser MCP"扔掉（"方向是啥不重要"）；站点记忆与网站 skill 数据库移进[愿景](../../design/vision.md)，标为保留待定（"暂时保留待定，可能有概率做"）。结构化快照、受限操作接口已经是现在的做法，不另记。
- 删除作者的原始笔记 `docs/todo/realskc_remarks.md`（作者："删了"）。两条内容都有了结果：读网页正文已由 `page.extract_readable_text` 和 KaTeX 预处理实现；"给一组子串，返回含这些子串的文字和可交互元素"即按关键词查找，2026-11-30 定为不做。
- 删除 `docs/todo/browser-agent-dom-mvp-agent-html.md`（agent-html 草稿，已被 [D-0016](../../design/decisions/D-0016-observe-output-format.md) 取代）和只给这些旧材料编索引的 `docs/materials-inventory.md`（作者："删了"）。git 历史里仍能找到。
- 下载功能保留：agent 提议删掉命令行的下载命令和扩展弹窗的下载按钮，作者说"下载有用"，是他下载 DOM 或网页 Markdown 的唯一办法。
- 规则文件按当时的 user-spec 模板升级（作者："可以"）：AGENTS.md、user-spec/README.md、decisions/README.md、references/README.md、docs/README.md 换成新版规则，保留各自的索引和 Braiser 自己的红线；新增 TODO.md、concepts/README.md、discussions/README.md，以及只写一行 `@AGENTS.md` 的 CLAUDE.md。

## 为什么不是决策

这是一次性的仓库清理和规则文件升级，删除或保留都是对具体材料的处置，没有需要比较的结构性选择。原 D-0031 记录的就是这件事，迁移到 design 范式时并入本事件，编号不再使用。

## 结果

早期材料不再能在仓库里直接翻到，要从 git 历史里找；站点记忆留在愿景里；下载功能保留。
