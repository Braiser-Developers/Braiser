# 事件：腾讯文档（canvas 渲染）读不到正文；act 没有按键动作；标题栏可点图标没有 id

- 日期：2026-12-20（00:0x）
- 状态：已结束
- 是什么：主 agent 在本地模式用 Braiser 0.5.2（MCP、daemon、扩展都是 0.5.2）操作一份要登录的腾讯文档（`docs.qq.com/doc/<id>`）时报的三条使用反馈。经主 agent 转述，作者没参与。
- 结论：三条都没有直接改，分别记在本事件里；要不要做、怎么做属于改产品行为或需要更多页面信息，已挂 [STATUS.md](../../STATUS.md)「等作者判断」。
- 参见：[D-0016](../../design/decisions/D-0016-observe-output-format.md)、[D-0027](../../design/decisions/D-0027-hint-for-unnamed-elements.md)、[D-0037](../../design/decisions/D-0037-activate-page.md)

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

## 怎么处理

没有改代码。三条的取舍见 [STATUS.md](../../STATUS.md)「等作者判断」：

- canvas 页面读不到正文时要不要加提示、怎么判断“这是 canvas 正文”；
- 主功能要不要支持按键动作，放 `browser.act` 还是单独工具；
- 可点击但快照里是 `generic` 的元素要不要扩大可操作元素判定（会改变快照内容和大小）；第 3 条还需要页面的 DOM 或更具体的元素信息才能确认原因。
