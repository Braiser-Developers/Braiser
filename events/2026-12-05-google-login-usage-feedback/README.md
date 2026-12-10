# 事件：Google 登录时的使用反馈

- 日期：2026-12-05
- 状态：已结束
- 是什么：主 agent 用 Braiser 登录一个用 Google 账号登录的网站时碰到的三个问题。经主 agent 转述，来自作者和主 agent 2026-12-03～12-05 的对话（整理过）；当时没查原因。
- 结论：三条都是使用反馈，未定位。主 agent 判断：第 1 条要排查；第 2、3 条不用排查。
- 参见：暂无（第 1 条的处理进度见 [STATUS.md](../../STATUS.md)）。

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

- 第 1 条（选完账号后 `list_tabs` / `observe` 仍是旧页面）要排查。维护者记下，查清后按新规矩处理：明确的 bug、能直接修的自己修，用 `reply` 告诉主 agent 结果；要改产品行为的挂 `STATUS.md`「等作者判断」。
- 第 2 条（`debug_inject_js` 返回 null）和第 3 条（登录页网络超时）不用排查。事件留着作参考。
