# 事件：腾讯文档（canvas 渲染）读不到正文；act 没有按键动作；标题栏可点图标没有 id

- 日期：2026-12-20（00:0x）
- 状态：已结束
- 是什么：主 agent 在本地模式用 Braiser 0.5.2（MCP、daemon、扩展都是 0.5.2）操作一份要登录的腾讯文档（`docs.qq.com/doc/<id>`）时报的三条使用反馈。经主 agent 转述，作者没参与。
- 结论：第 1 条（canvas 提示）已实现为 [D-0038](../../design/decisions/D-0038-canvas-note.md)；第 2 条（按键动作）作者同意加，已实现为 [D-0039](../../design/decisions/D-0039-press-key.md)；第 3 条仍挂 [STATUS.md](../../STATUS.md)「等作者判断」。
- 参见：[D-0016](../../design/decisions/D-0016-observe-output-format.md)、[D-0027](../../design/decisions/D-0027-hint-for-unnamed-elements.md)、[D-0037](../../design/decisions/D-0037-activate-page.md)、[D-0038](../../design/decisions/D-0038-canvas-note.md)、[D-0039](../../design/decisions/D-0039-press-key.md)

## 1. 正文是 canvas 画的，主功能读不到

- `page.extract_readable_text` 只拿到工具栏、大纲标题和几段测量用的占位字符（`"mmmmmmmmmmlli1ƒ⁇!"`）。
- `browser.observe` 也一样：大纲里的小标题是 `generic`，正文完全没有。
- 页面提示可以按 `Control+~` 打开“无障碍功能”。打开后 DOM 里也只有当前光标所在的那一段（像“标题 1分割线1、 临时职务”），还是读不到全文。
- 最后能用主功能拿到正文的路是：点工具栏「PDF转换」→「文档转PDF」→ 选“普通PDF” →「导出为本地PDF」；文件下到下载目录后本地抽文字读。这一步没要会员（弹窗有“开通超级会员享导出为PDF”广告）。
- 主 agent 的建议（作者未回应）：读正文的结果里加一句提示，告诉调用方正文可能是 canvas、没读到，并给条退路，免得调用方以为文档就这点字。

## 2. browser.act 没有按键动作

- 想按 `Control+~` 开关腾讯文档的无障碍模式，`browser.act` 只有 `click`、`input-text`、`select-option`、`toggle`、`focus`、`scroll-into-view`，没有按键。
- 只能绕过：`debug.cdp_command` 发 `Input.dispatchKeyEvent`（`rawKeyDown` 和 `keyUp`，`modifiers: 2`，`key: "\`"`，`code: "Backquote"`）；弹出的确认框用 `act` click 点。开和关各用了一次。
- 主 agent 的建议（作者未回应）：给主功能加一个“按键”动作，方便网站快捷键这类场景。

## 3. 标题栏可点的图标拿不到 id

- 腾讯文档标题旁边那个文件菜单图标，快照里是 `generic "file"`，没有元素 id，`act` 点不了。
- 本来想从这里找“导出为”，结果走了第 1 条的 PDF 导出。
- 没有复现页面，也没看到该元素的 DOM。`observe` 目前只给交互角色和带 `pointer` 光标的元素编号（D-0016）；这个图标可能是 `generic` 且没有 `pointer` 光标，或者可点区域在父/子元素上。

## 作者的决定和实现（2026-12-20）

作者：要做提示，得是通用启发式；不用判断 canvas 里到底有多少东西；一旦有 canvas 就带一条提示也可以，能带更多信息更好；OCR 暂时不做。

实现为 D-0038：

- content script 扫可见 `<canvas>`（含 open shadow DOM 和各 frame）：宽高 > 0，`display`/`visibility` 不是 none/hidden，`opacity` 不是 0；不设面积阈值，隐藏/零尺寸不计。
- 有可见 canvas 时输出摘要：总数、最大 canvas 的宽高和占视口面积比例、`aria-label`/`title`（如果有）、是否在 iframe 里、DOM 可见文字大约多少字符；不逐个列 canvas，数量多时也只是一行。
- `page.extract_readable_text`（以及 `page.save_page`、CLI 下载 Markdown）在 Markdown 开头加 `> **Braiser note:** ...`；`browser.observe` 在 `- page ...` 后加 `- note: ...`。措辞说“画在 canvas 上的文字没有包含在结果里”，不断言正文就是 canvas。第一版不加结构化字段。
- 例子：`2 visible canvases; largest 300×150 (about 14% of the viewport; aria-label "Document body"). Text drawn on a canvas is not included in this result. Visible DOM text: about 29 characters.`
- 验证：新增 e2e `canvas content hint appears in observe and page.extract_readable_text`（2 个可见 canvas + 1 个隐藏 canvas）；新增单测 `canvas note reports visible canvas count, largest canvas and DOM text length`；`npm test` 30 个、e2e 17 个通过。

### 按键动作（2026-12-20，D-0039）

作者：按键动作可以加。

- 新增独立工具 `browser.press_key({tabId, key, code?, modifiers?})`：通过调试器发 CDP `Input.dispatchKeyEvent` 的 `rawKeyDown`/`keyUp`；`modifiers` 是 `Alt`/`Control`/`Meta`/`Shift` 数组，转成位掩码；`code` 不传时对单字母/数字/空格自动推断；发给页面当前焦点，不改焦点和滚动；发完等待页面稳定。目前只在本地模式开放。
- 新增 e2e `browser.press_key sends a trusted key with modifiers to the page`：发 Control+`` ` ``，断言页面收到受信任的 keydown/keyup 且快捷键生效。
- `npm test` 30 个、e2e 18 个通过。

## 怎么处理

- canvas 提示：已实现（D-0038）。
- 按键动作：已实现（D-0039）。
- 可点击 `generic` 图标的 id：还没有改，仍见 [STATUS.md](../../STATUS.md)「等作者判断」；还需要页面的 DOM 或更具体的元素信息才能确认原因。
