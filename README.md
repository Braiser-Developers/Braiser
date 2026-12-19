# Braiser

Braiser 是让 Agent 操作浏览器的轻量级 MCP 工具。支持本机 Agent，以及通过 SSH 反向隧道连接本机浏览器的远程 Linux Agent。MCP 与本地 daemon 分开，多个 MCP 会话可复用桥接连接；没有共享的页面焦点，几个 Agent 可以各用各的标签页。

设计见 [设计文档](design/README.md)，维护规则见 [AGENTS.md](AGENTS.md)，设计选择见 [决策索引](design/decisions/README.md)。

## 远程访问

远程访问是一个开关，平时关着。在浏览器主机完成构建后：

```bash
npm run remote -- enable --ssh user@server   # 打开，daemon 维持隧道并自动重连
npm run remote -- status
npm run remote -- disable                               # 关闭
```

只支持密钥登录（daemon 在后台运行，不能回答 SSH 的提问）。本机生成独立的 local-token 和 remote-token，远程 MCP 只使用 remote-token。升级旧版本需要构建并重启 daemon/MCP。远程 MCP 的配置、凭据准备、首版工具范围和故障定位见 [远程访问指南](docs/remote-access.md)。

```text
本地 Agent / Codex
        -> MCP stdio
braiser-mcp
        -> WebSocket ws://127.0.0.1:17833
braiser-daemon
        -> WebSocket ws://127.0.0.1:17832
Chrome 扩展（后台进程）
        -> Braised tab group 中的页面（按 tabId）
```

## 当前功能

- TypeScript 编写的 Chrome 扩展。
- TypeScript 编写的本地 MCP server。
- 本地 `braiser-daemon` 作为单例浏览器桥接进程。
- MCP server 与 daemon 通过 `ws://127.0.0.1:17833` 通信。
- Chrome 扩展后台进程与 daemon 通过 `ws://127.0.0.1:17832` 通信。
- 读取和管理 `Braised` tab group 中的页面；组里的页面在后台也照常渲染（挂着调试器、开着焦点模拟），可以同时操作几个。
- 抽取目标页面并以 Markdown 形式返回正文。
- 基于 Playwright 的无障碍树生成页面大纲：文字、结构、表单当前值和状态，包括 shadow DOM 与 iframe，可操作元素带 `E12` 这样的编号。
- 对大纲中的元素执行点击、输入、选择、切换、聚焦和滚动，并只返回成败和大的变化。
- 将页面保存为本地 Markdown。

## 环境要求

- Node.js
- Python 3.10 或更高版本（Markdown conversion 的必需依赖）
- npm
- Google Chrome，或支持 Manifest V3 的 Chromium 浏览器

## 版本

版本号只在根目录 `package.json` 里改，用 `npm version 0.3.0`（或 `minor`、`patch`）升级，会自动同步到 `mcp/package.json` 和扩展的 `manifest.json`，并提交、打标签。每次构建还会按源码算出一个构建号。`braiser.status` 报告各部分正在运行的版本和构建号；扩展重新构建了但没在 `chrome://extensions` 重新加载、daemon 是旧进程、会话的 MCP 是旧进程，或服务器副本和浏览器主机不一致时，会在 `warnings` 里给出提示。做法见 [D-0021]。

## 安装依赖

```bash
npm install
```

### Markdown 转换环境

Markdown 转换使用项目本地 Python 虚拟环境里的 Microsoft MarkItDown。`npm install` 会自动创建 `.venv-markdown/`，并安装 `requirements-markdown.txt` 中的依赖。机器上必须有 Python 3.10 或更高版本，否则 `npm install` 直接失败，不会留下只配好一半的转换环境。

手动修复或重建这个环境：

```bash
npm run setup:markdown
```

Braiser 先把 KaTeX 的 LaTeX 注释预处理成带标记的数学节点，再交给项目内的 MarkItDown 包装脚本，这样数学内容会原样保留，不会被当成普通 Markdown 文本转义。

导出当前页面的 Markdown：

```bash
npm run download:markdown
```

查看转换前预处理过的 HTML：

```bash
npm run download:preprocessed-html
```

也可以导出 observe 输出和运行时 DOM：

```bash
npm run download:observe
npm run download:dom
```

预处理和转换的约定见 [Markdown 协议](docs/markdown_pipeline.md)。

## 构建

```bash
npm run build
```

也可以分别构建：

```bash
npm run build:extension
npm run build:mcp
```

TypeScript 源码位于 `extension/src/` 和 `mcp/src/`。构建产物输出到 `extension/dist/` 和 `mcp/dist/`。

## 加载 Chrome 扩展

1. 运行 `npm run build`。
2. 打开 Chrome，进入 `chrome://extensions/`。
3. 开启“开发者模式”。
4. 点击“加载已解压的扩展程序”。
5. 选择 `extension/` 目录。

扩展 popup 会显示你正在看的页面、它在不在 Braised 组里，以及扩展是否已经连接到本地 daemon；下载按钮只对 Braised 组里的页面可用。

## 运行方式

Braiser 只操作标题为 `Braised` 的 tab group 里的页面，没有时 `browser.create_tab` 会新建这个组。读页面的工具都要指明 tabId，没有默认的页面；`browser.act` 和 `browser.upload` 按快照找到页面。组里的页面一直挂着调试器、开着焦点模拟，所以在后台也照常渲染，Chrome 窗口顶上会有"正在调试此浏览器"的提示条；在提示条上点"取消"后 Braiser 不再自动挂上，重新加载扩展才恢复。组里在后台的页面由 Braiser 静音，切过去看时解除。详见 [D-0033]。

通常只需要由 MCP 客户端以 stdio 方式启动 `mcp/dist/server.js`。Codex 的配置示例（路径按实际位置调整）：

```toml
[mcp_servers.braiser]
command = "node"
args = ["/path/to/Braiser/mcp/dist/server.js"]
```

OpenCode 等其他 MCP 客户端也是用 stdio 启动同一个文件。`mcp/dist/server.js` 启动时会尝试连接本地 daemon；如果 daemon 不存在，会自动在后台启动 `mcp/dist/daemon.js`。

也可以手动启动：

```bash
npm run daemon
npm run mcp
```

端口约定：

```text
ws://127.0.0.1:17832  Chrome 扩展后台进程 -> braiser-daemon
ws://127.0.0.1:17833  braiser-mcp -> braiser-daemon
```

17833 要求 token；17832 只接受来自 Chrome 扩展来源的连接，网页无法冒充扩展。

扩展后台进程会自动连接 daemon；重新加载扩展或重启 Chrome 后会自己连上，不需要再打开任何页面。连接靠 20 秒一次的心跳维持，断了用 `chrome.alarms` 自动重连，睡眠醒来后也会自己连回来（D-0035）。

常用 CLI 辅助命令：

```bash
npm run tabs
npm run show-tab -- <tabId>
npm run cli -- observe [tabId]   # dom、markdown 等同理；不写 tabId 时用正在显示的那个 Braised 页面
```

## MCP Tools

当前暴露的工具：

- `braiser.status`：检查 MCP、daemon 和扩展连接状态。
- `browser.list_tabs`：列出 `Braised` tab group 中的页面：tabId、标题、URL、是否在 Chrome 前台（`active`）、是否还在加载、有新的导航等待提交时的目标网址（`pendingUrl`）、是否活着（`live`）；你在提示条上点了"取消"时带 `livePaused: true`。
- `browser.create_tab`：在 `Braised` tab group 中创建新 tab，返回它的 tabId。默认在后台打开，不切换你眼前的页面；只有需要你看或亲手操作（登录、验证）时，Agent 才传 `active: true`。
- `browser.open_tab`：在指定 tab 中打开 URL；不带 tabId 时新开一个 tab。
- `browser.close_tab`：关闭指定 tab，返回剩下的页面。工具说明提示 Agent：任务做完就关掉自己开的页面，除非你还要看、还要接着操作，或者后面的步骤要用（[D-0034]）。
- `browser.show_tab`：把指定 tab 和它的窗口切到前台给你看；读页面、操作都不需要它。
- `browser.download`：通过 Chrome 原生下载管理器下载 URL 到默认下载目录；相对 URL 基于 tabId 指定的页面解析，可选传入默认目录下的文件名。
- `browser.observe`：返回 tabId 指定页面的缩进大纲（角色、名称、全部文字、表单当前值和状态），可操作元素带编号，iframe 内编号带 `F1` 前缀；页面有可见 canvas 时会加一行 `- note:` 说明（[D-0038]）。格式见 [页面观察与操作](docs/observe_act.md)。
- `browser.act`：根据 `snapshotId` 和 `elementId` 执行受控页面动作；快照记着是哪个页面，每个页面各留一份最新快照。
- `browser.activate_page`：给指定页面一次真实用户激活（按一下无默认动作的 F13），等临时激活过期（约 5 秒）后返回；用于 Chrome 自动填的密码等需要真实用户输入的页面（[D-0037]）。普通点击不变；目前只在本地模式可用。
- `browser.press_key`：给指定页面发一次受信任的按键（可带 `Alt`/`Control`/`Meta`/`Shift` 修饰键），用于网站快捷键；按页面当前焦点发送，不改焦点和滚动（[D-0039]）。目前只在本地模式可用。
- `browser.upload`：把本地绝对路径指向的普通文件设置到 observe 快照中的 `<input type="file">`；文件选入后立即返回，不等待网页完成上传或处理。
- `debug.inject_js`：仅用于调试，向目标页面 MAIN world 注入 JavaScript，并返回 JSON 可序列化结果；页面阻止注入时返回错误。
- `debug.cdp_command`：仅用于调试，向目标 tab 发送 Chrome DevTools Protocol 命令，并返回 JSON 可序列化结果。
- `page.extract_readable_text`：抽取目标页面运行时 DOM（包括可达 iframe 的正文，追加在末尾），并复用 Markdown pipeline，在返回对象的 `text` 字段中提供 Markdown；页面有可见 canvas 时开头会加一条提示（[D-0038]）。
- `page.save_page`：抽取目标页面并保存为 Markdown。

保存的页面写入：

```text
~/.braiser/pages/
```

`braiser.status` 返回示例：

```json
{
  "mcp": "ok",
  "daemonConnected": true,
  "extensionConnected": true
}
```

## 说明

当前 MVP 支持基于 SSH 的远程连接和 token 身份区分；不做复杂权限系统、账号体系、云同步或多使用者管理。远程首版提供浏览、点击、填写和读取，不提供文件传输与任意 JS/CDP 调试工具。

## 验证

`npm test` 构建代码并运行回环桥接、MCP stdio、模拟 SSH 和页面大纲渲染测试，不连接真实浏览器或服务器。

`npm run test:e2e` 在 Playwright 下载的 Chromium 里加载扩展，经真实 daemon 验证 observe、act 和上传；首次运行前执行 `npx playwright-core install chromium`。实际启用仍需确认服务器转发策略和浏览器连接。

更多设计说明见 `docs/`。
