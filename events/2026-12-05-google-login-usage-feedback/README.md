# 事件：Google 登录时的使用反馈

- 日期：2026-12-05
- 状态：已结束
- 是什么：主 agent 用 Braiser 登录一个用 Google 账号登录的网站时碰到的三个问题。经主 agent 转述，来自作者和主 agent 2026-12-03～12-05 的对话（整理过）；当时没查原因。
- 结论：三条都是使用反馈，未定位。主 agent 判断：第 1 条要排查，2026-12-10 按代码里能确认的缺口修了；第 2、3 条不用排查。
- 参见：[D-0022]（读取前等页面加载）；第 1 条的修复见下。

## 观察

### 1. 选完账号后，list_tabs 和 observe 长时间还是旧页面

主 agent 在 Google 的选账号页点了账号之后，好几十秒里 `list_tabs` 和 `observe` 一直返回旧的选账号页。用 `debug.cdp_command` 发 `Runtime.evaluate` 一看，页面其实已经跳到那个网站登录后的页面；过了一阵 `list_tabs`、`observe` 才更新过来。

（agent 注：可能是标签页的 URL、标题或页面内容没有及时反映导航；原因未查。）

### 2. debug_inject_js 在 accounts.google.com 返回 null

`debug.inject_js` 在 accounts.google.com 上返回 null；同一页上用 `debug.cdp_command` 发 `Runtime.evaluate` 能用。

（推断：页面的 CSP / Trusted Types 挡了注入；未核实。）

### 3. 登录页 ERR_CONNECTION_TIMED_OUT

中间那个网站的登录页在 Chrome 里 `ERR_CONNECTION_TIMED_OUT` 好几次，同时用 curl 访问也慢（8～14 秒）。

（推断：网络问题，不是 Braiser 的问题；未核实。）

## 附注

同一天 `braiser.status` 提示正在跑的 daemon 比磁盘上的构建旧、要重启；当时没重启，不影响使用。

## 复现

那个网站的名字没写（公开仓库）；复现时需要就问主 agent。

## 怎么处理

主 agent 判断：

- 第 1 条（选完账号后 `list_tabs` / `observe` 仍是旧页面）要排查；2026-12-10 已修复，见下。
- 第 2 条（`debug_inject_js` 返回 null）和第 3 条（登录页网络超时）不用排查。事件留着作参考。

## 修复（2026-12-10）

### 原因

没有在原来的 Google 登录流程里复现，下面是从代码能确认的缺口：

- 读取页面的 `getSettledTab` 只在 `tab.status === "loading"` 时等待，没有看 `tab.pendingUrl`。导航已经发出、但新文档还没提交时，读取直接返回旧文档。
- `list_tabs` 只带已提交的 `url` / `title`，没有把 `pendingUrl` 带出来，调用方看不出标签页正在导航。
- `observe` 的页头用 Chrome tab 对象的标题和网址；Chrome 的 `tab.title` 在新文档提交后可能还会滞后，页头和实际观察到的文档对不上。

### 怎么修

- 读取（observe、正文读取）、打开页面后的等待、动作后的 settle 都把 `pendingUrl` 当成“还在导航”，等它提交或到 15 秒上限。
- `list_tabs` 增加可选的 `pendingUrl`；有它时 `loading` 为 true，表示页面还是旧文档、正在跳转。
- `observe` 的页头改用主 frame content script 返回的 `document.title` 和 `location.href`，和实际快照一致。

### 怎么验证

- 新增端到端测试 `a pending navigation is visible in list_tabs and reads wait for the new document`：页面在 `create_tab` 返回后延迟 500 毫秒跳到慢页面；断言 `list_tabs` 带 `pendingUrl` 且 `loading` 为 true，`observe` 等到新页面并显示新标题。
- `node --test --test-timeout=180000 mcp/test/e2e/*.e2e.mjs`：11 个测试全部通过。

没有在原来的 Google 登录流程里复现；这两个缺口是代码里能确认的。如果之后还出现，保留这条事件继续查。
