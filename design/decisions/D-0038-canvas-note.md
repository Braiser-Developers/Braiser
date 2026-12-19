# D-0038 有可见 canvas 时在输出里加摘要提示

- 状态：implemented
- 重要性：正常选定
- 日期：2026-12-20
- 参见：[事件：腾讯文档（canvas 渲染）读不到正文](../../events/2026-12-20-tencent-docs-feedback/README.md)、[D-0016]

## 主题和方案

主题：腾讯文档这类在线文档把正文画在 `<canvas>` 上，DOM 里只有工具栏、大纲和排版占位字符，`page.extract_readable_text` 和 `browser.observe` 都读不到正文，返回的结果却看起来是完整的。作者要做提示：用通用启发式，不判断 canvas 里到底有多少内容；OCR 暂时不做。

方案：

- content script 扫当前文档（含 open shadow DOM）里所有可见的 `<canvas>`：宽高都大于 0，`display` 不是 `none`、`visibility` 不是 `hidden`、`opacity` 不是 0。不设面积阈值，小 canvas 也算；隐藏的、零尺寸的不算。
- 只要有可见 canvas，就在输出里加一条摘要提示，不逐个列出 canvas。摘要包含：
  - 可见 canvas 总数；
  - 最大的那个的宽高、占当前视口面积的比例（大于视口写 larger than the viewport，小于 1% 写 less than 1%）；有 `aria-label` 或 `title` 就带上；在 iframe 里就带上 iframe 标题；
  - DOM 里可见文字大约多少字符。
- 措辞是“有 canvas；画在 canvas 上的文字没有包含在结果里”，不断言正文一定是 canvas。
- `page.extract_readable_text`（以及走同一管线的 `page.save_page`、CLI 下载 Markdown）在 Markdown 开头加一行引用块：`> **Braiser note:** ...`；`browser.observe` 在 `- page ...` 头后面加一行 `- note: ...`。第一版不加结构化字段。
- iframe 里的 canvas 也统计；读不到的 frame 照旧单独提示。
- OCR、截图读 canvas、按站点适配都暂不做。

## 备选方案

- **只给 `page.extract_readable_text` 加，`observe` 不加**：改动小，但 observe 同样读不到 canvas 正文，调用方用 observe 时仍会被误导。
- **只对大的 canvas 或 DOM 文字很少时提示**（设面积阈值）：噪声少，但可能漏掉小 canvas 里的正文；阈值是拍出来的参数。
- **逐个列出每个 canvas 的信息**：信息全，但 canvas 多时提示会很长（20 个 canvas 就占很多行），淹掉正文。
- **把信息放在结构化字段里，不改文本**：程序好读，但只看 Markdown/快照文本的 Agent 容易漏掉。
- **OCR 或从 canvas 截图读字**：能真正拿到正文，但要引入重依赖、截图和 OCR 质量/token 问题，与 P-01 的取舍冲突；作者说暂时不做。
- **按站点白名单处理（腾讯文档等）**：针对性强，但不通用，站点改版就失效。

## 与备选方案的优劣

- 和「只在读正文加」比：两个工具都加只多一行提示，解决了 observe 下同样看不到正文的问题。
- 和「设面积阈值」比：任何可见 canvas 都提示不会漏；噪声的代价由提示里的尺寸和 DOM 文字量弥补（如最大只有 24×24 就知道不是正文），而不会误报“正文是 canvas”。以后觉得噪声多，再加阈值只是参数调整。
- 和「逐个列出」比：摘要始终是一行，canvas 数量从 1 变 20 不增加长度，同时保留了数量、最大尺寸和 DOM 文字量这些判断所需的信息。
- 和「结构化字段」比：文本提示对人和 Agent 都直接可见；第一版不加字段，等确实有程序化需求再加。
- 和「OCR」比：没有新增依赖、截图和 OCR 成本；代价是 canvas 里的正文仍然拿不到，只能告诉调用方可能不完整。
- 和「站点白名单」比：对任何使用 canvas 的页面都有效，不依赖站点。

## 代价

- 页面上有图表、广告、图标等 canvas 时也会多一行提示；措辞是信息性的，不是错误，加上尺寸通常能分辨。
- 每次读正文/observe 会多一次 DOM 扫描（包含 open shadow DOM 和 frame）。
- 页面上的 `aria-label`/`title` 文字会出现在提示里（属于页面内容），长度截到 80 字符。
- 只扫可见的 open DOM 和 open shadow DOM；closed shadow DOM 里的 canvas 看不到。
- OCR 没做，canvas 里的正文仍然读不到。
