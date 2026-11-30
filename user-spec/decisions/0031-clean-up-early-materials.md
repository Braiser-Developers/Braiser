# D-0031 清理早期材料，规则文件升级到当前的 user-spec 模板

- 状态：有效
- 日期：2026-11-30
- 决策者：作者（2026-11-30 逐条决定，见下）
- 取代：[D-0008](0008-user-spec-migration.md) 里"旧定位、todo 草稿和笔记原地保留为历史材料"这一部分
- 服务于：
  - 作者预期：[overview.md「项目背景」](../overview.md)、[vision.md](../vision.md)

## 背景

2026-11-12 建立 user spec 时（D-0008），早期的定位文档、作者的原始笔记和 agent-html 设计草稿原地保留，标成历史材料。2026-11-30 作者想把仓库打扫干净：旧想法有效的放进 spec，无效的扔掉。agent 盘点后，作者说明 Braiser 最初是创业课的大作业（期末小组路演），旧定位里的很多目标是为了路演强行加的。

## 决策

- 删除 `docs/project_positioning.md`（旧定位）：安全审查、操作日志扔掉（"为了创业强行加的"）；"不应定位成 Browser MCP"扔掉（"方向是啥不重要"）；站点记忆与网站 skill 数据库移进 [vision.md](../vision.md)，标为保留待定（"暂时保留待定，可能有概率做"）。结构化快照、受限操作接口已经是现在的做法，不另记。
- 删除作者的原始笔记 `docs/todo/realskc_remarks.md`（作者："删了"）。两条内容都有了结果：读网页正文已由 `page.extract_readable_text` 和 KaTeX 预处理实现；"给一组子串，返回含这些子串的文字和可交互元素"即按关键词查找，2026-11-30 定为不做（见 [overview.md「observe 改版」](../overview.md)）。
- 删除 `docs/todo/browser-agent-dom-mvp-agent-html.md`（agent-html 草稿，已被 [D-0016](0016-observe-output-format.md) 取代）和只给这些旧材料编索引的 `docs/materials-inventory.md`（作者："删了"）。git 历史里仍能找到。
- 下载功能保留：agent 提议删掉命令行的下载命令和扩展弹窗的下载按钮，作者说"下载有用"，是他下载 DOM 或网页 Markdown 的唯一办法（见 [overview.md「下载页面」](../overview.md)）。
- 规则文件按当前的 user-spec 模板升级（作者："可以"）：`AGENTS.md`、`user-spec/README.md`、`decisions/README.md`、`references/README.md`、`docs/README.md` 换成新版规则，保留各自的索引和 Braiser 自己的红线；新增 `TODO.md`、`user-spec/concepts/README.md`、`user-spec/discussions/README.md`，以及只写一行 `@AGENTS.md` 的 `CLAUDE.md`（Claude Code 在没有 CLAUDE.md 时才读 AGENTS.md）。

## 代价

- 早期材料不再能在仓库里直接翻到，要从 git 历史里找。
- 现有的资料文件还是按旧写法写的（例如"最近核对"的位置），新模板的写法约定以后改到时再顺手统一。
