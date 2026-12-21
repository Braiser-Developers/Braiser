# 页面观察、操作与正文读取
设计见 [spec 总览](../design/spec/overview.md)。

设计依据：[D-0013]（识别照搬 Playwright）、[D-0016]（输出格式与 iframe）、[D-0017]（无损压缩）、[D-0027]（无名元素的提示）、[D-0028]（一行的文字碎片）、[D-0029]（长网址截短）、[D-0014]（动作结果）、[D-0026]（点击打开的新标签页）、[D-0022] 和 [D-0030]（打开页面时等加载）、[D-0032]（密码框）、[D-0033]（活着的标签页、按 tabId 读）。改动 [snapshot.ts](../extension/src/observe/snapshot.ts)、[secrets.ts](../extension/src/observe/secrets.ts)、[render.ts](../extension/src/observe/render.ts) 或 [frames.ts](../extension/src/observe/frames.ts) 时，同步更新本文。

## 链路

1. background 找到请求里 `tabId` 指定的 Braised 标签页（必须带，没有默认；D-0033），先在所有 frame 里探测 content script，只给缺少的 frame 注入 `dist/content.js`（esbuild 打包的经典脚本，见 [D-0015]）。
2. background 告诉每个 frame 它自己的 frame id，然后向每个 frame 发 observe。所有发往 content script 的消息都指定 `frameId`。
3. 每个 frame 用 Playwright 的 `generateAriaTree(document.body, { mode: "ai" })` 生成无障碍树；[secrets.ts](../extension/src/observe/secrets.ts) 把密码框的值换成 `[MASKED]`（D-0032，inventory 也一样），再由 [render.ts](../extension/src/observe/render.ts) 渲染。遇到 iframe 时，父 frame 通过 postMessage 询问子窗口的 frame id（[frames.ts](../extension/src/observe/frames.ts)），在输出里留占位符。
4. background 把各 frame 的输出按占位符拼接，记录本次快照的编号、所属标签页和 frame 前缀（存在 `chrome.storage.session`，每个标签页一份，service worker 重启后仍可用；快照编号全局递增），返回 `{ snapshotId, format: "braiser-aria", text, meta }`。

## 识别层（Playwright v1.65.0）

代码在 `extension/src/vendor/playwright/`（入口 [ariaSnapshot.ts](../extension/src/vendor/playwright/injected/ariaSnapshot.ts)），由 `npm run vendor:playwright` 复制，只改了 import 路径。行为要点（详见 [Playwright MCP 资料](../references/Playwright-MCP.md)）：

- 按 ARIA 规范计算角色和可访问名称（`<label for>`、aria-label、alt、内容文字等）。
- 记录 checked、disabled、expanded、invalid、level、pressed、selected、active 等状态；输入框和文本框的当前值作为文字。
- 进入 shadow DOM 和 slot；对无障碍树可见或视觉可见的元素都保留。
- 给可见且能接收指针事件的元素分配内部 ref，并记录光标是否为指针。

## 输出格式

```text
- page "API Tokens" → https://example.com/settings/tokens
- url alias: ~ = /settings/tokens
- main:
  - heading "Create API token" [level=1]
  - paragraph: Tokens expire after [30 days](E3 /docs/expiry) by default.
  - textbox "Token name" [E4]: my token
  - checkbox "Read access" [checked] [E5]
  - combobox "Expiration" [E6]:
    - option "7 days"
    - option "30 days" [selected]
  - button "Create token" [E7]
  - table "Existing tokens":
    - row [header]: Name | Created | Actions
    - row: ci-bot | 2026-10-01 | [Revoke](E8 button) [Details](E9 ~/1)
  - iframe "Captcha":
    - button "I'm not a robot" [F1E1]
- hidden file inputs:
  - file input [E10] accept=".pem"
```

- 编号只给可操作元素：交互角色，以及最外层带指针光标的元素。iframe 内编号带 `F1` 这样的前缀。
- 文字全部保留；含文字的段落写成一行，行内链接为 `[文字](编号 网址)`，非链接的可操作元素在编号后注明角色。
- 网址总在行尾。同源网址只写路径，本页锚点只写 `#锚点`；非 ASCII 字符的转义显示成原字符，保留字符、空白和控制字符保持转义（无损）。
- 只重复链接、按钮名称的内部文字不再展开。
- 无损压缩（D-0017）：没有尺寸、只靠 title 得到名称的 generic 节点（如维基的 COinS 引用元数据）不输出；主 frame 里以本页路径开头的网址写成 `~/...`；16 字符以上的网址重复出现时写成 `=E12`，以前面网址结尾的网址把结尾写成 `=E12`；简单表格行写成 `a | b | c`，rowgroup 不单独占行；只包一个行内子元素的节点写成一行。
- 文字碎片（D-0028）：子节点全是纯文字小块、在页面上从左到右排在一行时（看排版后的位置），写成一行，挨着的直接拼、有空隙的加空格，例如价格 `- generic: ¥13.55`。折行或竖排的不合并。
- 无名元素的提示（D-0027）：可操作、没有名字也没有文字的元素，在编号后写 `hint="addCart"`，取自它和里面前 20 个元素的 id、class 中像单词的片段（去掉纯数字和字母数字混杂的哈希），最多 5 个。
- 长网址（D-0029）：显示出来超过 200 字符的网址只保留域名、路径和查询参数的前 100 个字符，后面写 `…(+N)`；`=E12` 仍按完整网址判断。动作结果里的网址不截短。
- 整份快照超过 30 万字符时截断，`meta.truncated` 为 true。
- 页面有可见 canvas 时，`- page ...` 头后面会多一行 `- note: ...`：可见 canvas 数量、最大的宽高和占视口比例、`aria-label`/`title`、DOM 可见文字量；画在 canvas 上的文字不在快照里（D-0038）。

## browser.act

1. background 在各标签页的最新快照里找到这个快照编号，由它得到标签页（act 和 upload 不带 tabId），按编号前缀找到 frame，并确认这个标签页还在 Braised 组里。
2. 动作前在所有 frame 收集一份"角色 + 名称"清单。
3. 目标 frame 执行动作：确认元素仍在文档中（含 shadow DOM）、可见、未禁用。

| 动作 | 实现 |
|---|---|
| `click` | 先派发 `mousedown`、`mouseup`，再调用 `HTMLElement.click()`；新标签页见下 |
| `input-text` | input/textarea 设置 `value`，contenteditable 设置 `textContent`；`clearFirst` 默认 true；随后派发 `input` 和 `change` |
| `select-option` | 按选项的值或显示文字选择，派发 `input` 和 `change` |
| `toggle` | checkbox/radio 像用户点击一样走 `click`（`mousedown`/`mouseup`/`click`）；传 `checked` 时只在当前状态不同时点；点完状态没变会报错；radio 的 `checked: false` 直接取消选中；其他元素同 `click` |
| `focus` | `focus()` |
| `scroll-into-view` | `scrollIntoView({ block: "center", inline: "center" })` |

点击打开新标签页（D-0026）：点击前，background 在目标 frame 的页面主环境里替换 `window.open`（[new-tab.ts](../extension/src/new-tab.ts)）。点击开始 5 秒内的第一个 `window.open`，以及页面没有取消的 `target="_blank"` 链接，由扩展在源标签页右边、同一个组里用 `active: false` 新建标签页打开，`window.open` 返回 `null`；之后的 `window.open` 交给 Chrome（没有用户激活会被拦）。只接管 http、https，目标是 `_self`、`_parent`、`_top` 或本页 iframe 名字的不接管。新标签页带 `openerTabId`，所以出现在 `newTabs` 里；不会到前台，也不会激活浏览器窗口。

4. 等待约 0.4 秒；页面在加载就继续等到加载完（最多 10 秒）。期间记录新开的标签页和开始的下载。
5. 再收集一次清单，返回：

```json
{ "ok": true, "snapshotValid": true,
  "changes": { "added": ["button \"Confirm\"", "button \"Cancel\""], "addedCount": 2 } }
```

`changes` 可能包含 `navigated`、`url`、`title`、`newTabs`、`downloads`、`added`/`removed`（各最多 15 条）及总数。页面换成新文档时只报告跳转，`snapshotValid` 为 false。不返回任何页面文字。

## browser.activate_page

用 CDP `Input.dispatchKeyEvent` 向标签页发一次 F13 的 `rawKeyDown`/`keyUp`（F13 没有默认动作），然后轮询页面的 `navigator.userActivation.isActive`，等到回到 false 再返回（最多等 10 秒；页面没有 `userActivation` API 时等约 5.3 秒）。焦点和滚动位置不变；页面能观察到一次 `isTrusted` 的 F13 keydown。

用于 Chrome 自动填的密码等需要真实用户输入的页面：调用一次后，紧跟着的普通 `browser.act` click 就能让页面看到自动填的值。普通点击的合成点击不变（D-0026、D-0037）。

## browser.press_key

向标签页当前获得焦点的元素发一次受信任的按键：CDP `Input.dispatchKeyEvent` 的 `rawKeyDown`/`keyUp`，带 `key`、`code` 和 `modifiers`。`key` 是 `KeyboardEvent.key`；`code` 是 `KeyboardEvent.code`，不传时对单字母、数字、空格推成 `KeyA`/`Digit1`/`Space`；`modifiers` 是 `Alt`/`Control`/`Meta`/`Shift` 的数组。不改变焦点和滚动；发送后等待页面稳定（约 0.4 秒，有导航就等加载完）。用于网站快捷键；往输入框打字用 `browser.act input-text`（D-0039）。

## 打开页面

`browser.create_tab` 和 `browser.open_tab` 带网址时，等页面加载完（D-0022），再等 0.3 秒、期间开始跳转就跟着等完（D-0030），然后返回最终的标题和网址；总共最多等 15 秒。默认在后台打开（[D-0020]）。没有 Braised 标签页时，不指定 `tabId` 的 `open_tab` 按 `create_tab` 新建一个（[D-0025]）。读页面（observe、正文读取）时页面正在加载或还有未提交的导航（`pendingUrl`），会先等它提交完，最多 15 秒。

## browser.upload

按快照编号在各 frame 的 content script 隔离环境里找到文件输入框，通过 CDP `DOM.setFileInputFiles` 设置文件。主 frame 和同进程的 iframe 可用。

## page.extract_readable_text

读所有可达的 frame：content script 返回主 frame 的完整 HTML 和各 iframe 的 `body`；iframe 内容以 `<section data-braizer-frame="frameId"><h2>iframe 标题</h2>...</section>` 追加在主文档 `</body>` 前（按 frameId 排序，不插回原 iframe 位置）；读不到的 frame 写 `[Braiser could not read iframe content]`。主 frame 和 iframe 里密码框的值都替换为 `[MASKED]`。MCP 所在主机把合并后的 HTML 按 [Markdown 协议](markdown_pipeline.md) 转成 Markdown，不截断，没有元素编号。页面有可见 canvas 时，Markdown 开头会加一行 `> **Braiser note:** ...`（可见 canvas 数量、最大的尺寸和视口占比、DOM 可见文字量；不读 canvas 内容，D-0038）。

## 当前局限

- 动作是合成事件（`isTrusted=false`），也没有用户激活；点击会补发 `mousedown`/`mouseup`，所以依赖这两个事件的菜单能响应：部分网站不响应，需要用户激活的功能（复制到剪贴板、全屏、播放声音）用不了；点击打开的页面拿到的 `window.open` 返回值是 `null`，靠 `window.opener` 回传结果的弹窗（如第三方登录小窗）不能用（D-0026）。富文本编辑器通常不认直接改写的 `textContent`（推断，未实测）。
- 没有交互角色、也没设指针光标的 JS 可点击元素拿不到编号。
- 浏览器原生对话框（alert、confirm）会阻塞页面，动作结果无法报告。
- 跨源 iframe 里的文件输入框无法上传。
- 正文读取包含可达 iframe 的正文（追加在末尾，不插回原位置）；不包含 shadow DOM 内容，也不经过 CSS 计算（推断，未实测）。
- 体积：2026-11-30 京东搜索页在作者的 Chrome 里 38.8k 字符（加 D-0028、D-0029 之前 70.7k）。2026-11-13 在测试 Chromium 中，英文维基约 14.8k token、中文维基约 11.0k、GitHub 仓库页约 9.5k（o200k 分词器）。维基剩下的大头是参考文献的可见正文，GitHub 是 README 和文件列表。见 [2026-11-13 浏览器快照 token 实测](../references/browser-snapshot-tokens-2026-11-13.md)。

## 测试

- `npm test` 包含 [render.test.mjs](../extension/test/render.test.mjs)：渲染格式、编号规则、行内处理、清单比较。
- `npm run test:e2e` 运行 [observe.e2e.mjs](../mcp/test/e2e/observe.e2e.mjs)：在 Chromium 里加载扩展，经真实 daemon 验证表单当前值、shadow DOM、iframe、长文字、动作结果、上传和跳转，以及点击打开的新标签页在后台、无名元素的提示、文字碎片按排版合并、打开页面时等加载，还有密码框的内容不出现在快照、动作结果和 Markdown 里（D-0032），以及后台标签页照常渲染、几个标签页同时操作（D-0033）、page.extract_readable_text 包含 iframe 正文、F13 激活页面（D-0037）。测试自己启动 Chromium，再用 Playwright 的 `connectOverCDP` 加 `noDefaults: true` 连上：Playwright 自己启动时会关掉弹窗拦截，还会对每个页面发焦点模拟，让后台标签页始终可见，和作者的 Chrome 不一样。需要先 `npx playwright-core install chromium`。
