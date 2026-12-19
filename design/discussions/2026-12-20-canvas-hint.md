# 讨论：canvas 页面读不到正文时怎么提示

- 日期：2026-12-20
- 参与：作者，维护者（OpenCode）
- 状态：已结束
- 为什么谈：腾讯文档（canvas 渲染）用 `page.extract_readable_text` 和 `browser.observe` 都读不到正文；作者要做提示，要求用通用启发式，不判断 canvas 里到底有多少内容；讨论具体怎么做。
- 结论去了哪：[D-0038](../decisions/D-0038-canvas-note.md)

## 讨论

**作者**：我觉得要做这个提示，得是通用启发式的。但 braiser 也不一定要判断到到底 canvas 里有多少东西这种程度。例如一旦有 canvas 就带一条提示也是不错的，不过如果能带有更多信息就更好了。具体怎么做，我们现在来聊一聊吧，你有哪些想法？

**agent**：初步想法（细节见对话里的完整版）：

- 检测：content script 扫当前文档（含 open shadow DOM、各 iframe）里的可见 `<canvas>`（宽高 > 0，`display`/`visibility` 不是 none/hidden）；不判断 canvas 里画了什么。统计数量、最大的宽高、占视口比例、canvas 的 `aria-label`/`title`，再带上当前 DOM 可见文字的字数。
- 触发：只要有可见 canvas 就给提示（不设面积阈值；小 canvas 也报，靠尺寸信息让调用方自己判断）。提示措辞是“有 canvas，canvas 上画的内容没有读”，不直接断言正文一定是 canvas。
- 输出位置：`page.extract_readable_text` 在 Markdown `text` 开头加一条 note（可选再加结构化的 warning 字段）；`browser.observe` 在快照开头加一行 note，或放进 `meta`。
- 范围：main frame 和能到达的 iframe 都统计；读不到的 frame 单独说明。
- 待作者定的：只在读正文加还是 observe 也加；inline 文本 vs 结构化字段；是否按尺寸阈值过滤；要带哪些信息。

**作者**：可以，基本上跟我想的是差不多的。唯一的问题，canvas 数量太多的时候你打算怎么样？在这段 note 里显示 20 个 canvas 的信息显然是不合理的。你有什么想法吗？

**agent**：不逐个列；始终只放一行摘要：可见 canvas 总数、最大的那个的宽高/视口占比/aria-label 或 title、DOM 可见文字量；canvas 多时长度基本不变。可选再加“前 2 个最大的”，其余只算数量；建议第一版只带最大的一个。

**作者**：可以，够了。就这样实现吧。然后 OCR 功能暂时不做。

**定了**：[D-0038](../decisions/D-0038-canvas-note.md)；实现和验证见 [事件 2026-12-20](../../events/2026-12-20-tencent-docs-feedback/README.md)。
