# 讨论：canvas 页面读不到正文时怎么提示

- 日期：2026-12-20
- 参与：作者，维护者（OpenCode）
- 状态：进行中
- 为什么谈：腾讯文档（canvas 渲染）用 `page.extract_readable_text` 和 `browser.observe` 都读不到正文；作者要做提示，要求用通用启发式，不判断 canvas 里到底有多少内容；讨论具体怎么做。
- 结论去了哪：待定

## 讨论

**作者**：我觉得要做这个提示，得是通用启发式的。但 braiser 也不一定要判断到到底 canvas 里有多少东西这种程度。例如一旦有 canvas 就带一条提示也是不错的，不过如果能带有更多信息就更好了。具体怎么做，我们现在来聊一聊吧，你有哪些想法？

**agent**：初步想法（细节见对话里的完整版）：

- 检测：content script 扫当前文档（含 open shadow DOM、各 iframe）里的可见 `<canvas>`（宽高 > 0，`display`/`visibility` 不是 none/hidden）；不判断 canvas 里画了什么。统计数量、最大的宽高、占视口比例、canvas 的 `aria-label`/`title`，再带上当前 DOM 可见文字的字数。
- 触发：只要有可见 canvas 就给提示（不设面积阈值；小 canvas 也报，靠尺寸信息让调用方自己判断）。提示措辞是“有 canvas，canvas 上画的内容没有读”，不直接断言正文一定是 canvas。
- 输出位置：`page.extract_readable_text` 在 Markdown `text` 开头加一条 note（可选再加结构化的 warning 字段）；`browser.observe` 在快照开头加一行 note，或放进 `meta`。
- 范围：main frame 和能到达的 iframe 都统计；读不到的 frame 单独说明。
- 待作者定的：只在读正文加还是 observe 也加；inline 文本 vs 结构化字段；是否按尺寸阈值过滤；要带哪些信息。
