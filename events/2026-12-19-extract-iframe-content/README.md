# 事件：page.extract_readable_text 读不到 iframe 正文

- 日期：2026-12-19（23:2x）
- 状态：已结束
- 是什么：主 agent 在本地模式用 Braiser 0.5.1（MCP `2f19fce8f253`、扩展 `fab52079f683`）读一个论坛帖子页时，`page.extract_readable_text` 没有返回每层楼 iframe 里的正文；同一个标签 `browser.observe` 读得到。经主 agent 转述，作者没参与。
- 结论：已修：读正文现在会读取所有 observe 能到达的 frame，把 iframe 内容追加到正文末尾；读不到的 frame 也写明。没有改产品行为，不需要作者判断。
- 参见：[D-0016](../../design/decisions/D-0016-observe-output-format.md)、[D-0032](../../design/decisions/D-0032-mask-password-boxes.md)

## 现象

- 页面是一个论坛的帖子页，单页应用，需要登录。每层楼的正文放在一个 iframe 里：class 是 `thread-html-frame`，`src` 是同源 bootstrap html 加 `#frameId` 参数。主 agent 从页面里读它的 `contentDocument` 是 null，`Page.getFrameTree` 里也看不到这个 frame；推测是带 sandbox 的不透明源，跑在单独的进程里。
- `page.extract_readable_text` 返回了导航、楼层元信息、附件链接、楼中楼回复，还有页面侧栏里截断的楼层预览（`…` 结尾）；1 楼 iframe 里的正文完全没有，包括文字、图片说明和代码块。
- `browser.observe` 在同一个标签上读得到：快照里有 iframe "第 1 楼正文"，下面是 `main` 里的完整正文和代码；图片是"查看大图"按钮，id 是 `F1E1`。
- 主 agent 先试读正文失败后没试 observe 就直接改用调试工具，那部分不算 Braiser 的问题。

## 原因

`page.extract_readable_text` 的 background 实现 `extractReadablePage` 原来只向 frame 0（主 frame）发请求，返回的只是主 frame 的 `documentElement.outerHTML` 和 `innerText`。`browser.observe` 走的是另一条路：`ensureContentScript` 探测所有 frame 并注入 content script，再逐个 frame 请求。所以 observe 能读到的 sandbox iframe，读正文完全没去取。不是 sandbox 让 content script 读不到。

## 怎么修

- `extractReadablePage` 改为用 `ensureContentScript` 拿到所有可达 frame，向每个 frame 请求 `page.extract_readable_text`；失败的非主 frame 记下来。
- content script 的 `extractReadablePage` 多返回一个 `bodyHtml`（`body.innerHTML`，密码框的 `value` 按 D-0032 同样遮成 `[MASKED]`）。
- 主 frame 的结果里，在每个非主 frame 的内容作为一个 `<section data-braizer-frame="frameId"><h2>iframe 标题</h2>...</section>` 追加在主文档 `</body>` 前（按 frameId 排序）；读不到的 frame 写 `[Braiser could not read iframe content]`。`ReadablePage.text` 也把各 frame 的文字拼在一起。
- 因为 `page.extract_readable_text`、`page.save_page`、CLI 的下载 DOM/Markdown 和弹窗的下载 DOM 共用这个扩展请求，它们都会带上 iframe 内容；`browser.observe` 不变。
- 限制：iframe 内容追加在正文末尾，不插回原 iframe 位置；标题用 iframe 文档的 `title`（没有时用 URL 或 `iframe <id>`）。

## 怎么验证

- 新增 e2e `page.extract_readable_text includes iframe content that observe can read`：页面里放一个 `sandbox="allow-scripts"` 的 iframe，断言 `browser.observe` 和 `page.extract_readable_text`（HTML 和 text）都读到 iframe 里的正文和代码文字。
- 把合并后的 HTML 喂给 Markdown pipeline，确认 iframe 正文出现在 Markdown 结果里。
- `npm test` 29 个通过；e2e 16 个通过。

## 手动步骤

这次改的是扩展的 background / content script；需要重新加载扩展。MCP 和 daemon 的代码逻辑没改（只有类型和版本），为了版本提示一致可以重启 OpenCode；daemon 已由维护者重启。
