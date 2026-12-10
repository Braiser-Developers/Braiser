# 事件：读微信公众号文章时 page.extract_readable_text 第一次超时

- 日期：2026-12-09（晚上约 20 点）
- 状态：已结束
- 是什么：主 agent 用 Braiser 读一篇微信公众号文章时，`create_tab` 成功，紧接着第一次 `page.extract_readable_text` 超时；重试成功。经主 agent 转述；作者 2026-12-10 同意转交。
- 结论：第一次超时，重试成功；没有查原因。要不要处理、什么时候处理，作者没说。
- 参见：[D-0022]（读取前等页面加载）、[D-0009]（Markdown 转换在 MCP 主机运行）

## 经过

1. 主 agent 要读一篇微信公众号文章（`mp.weixin.qq.com/s/…` 的文章页）。普通网页抓取超时，于是改用 Braiser。
2. `browser.create_tab({url})` 成功返回 tabId。
3. 紧接着调 `page.extract_readable_text({tabId})`，失败，报错原文：
   ```
   Extension request timed out: page.extract_readable_text; operation outcome is unknown. Observe again before retrying.
   ```
4. 随后 `browser.list_tabs` 找到同一个 tab（还开着），再调一次 `page.extract_readable_text`，成功：title 是"微信公众平台"，text 约 2.4KB（这篇文章的正文几乎全是图片，所以文字很少）。

## 参考：同一次会话里的其他情况

- 同一个 tab 里用 `browser.open_tab` 打开文中链接的另外两篇文章时，页面显示微信的"环境异常，完成验证后即可继续访问"，`extract_readable_text` 拿到的就是这段提示。这是微信自己的人机验证，不是 Braiser 的问题，只作参考。
- 同一天读别的网站（一个 JS 渲染的团队页）时，`create_tab` 之后马上 `extract_readable_text` 是正常的。

## 主 agent 的推测（未回应，未核实）

- 超时可能发生在页面还在加载、或者微信页面脚本较重的时候。
- 如果 `extract_readable_text` 能等页面加载完再提取，或者超时时给出"可以直接重试"的提示，调用方会更好用。

这些只是猜测，没有复现过；作者没有回应，不能当成作者的判断。

## 复现

具体文章链接不记（公开仓库）；需要复现时问主 agent。

## agent 注

现有设计里，`page.extract_readable_text` 读取前已经会等标签页加载完（[D-0022]）。如果这次超时发生在页面报告加载完之后，主 agent 的"等加载"建议可能没有覆盖到这种情况；原因未查。

## 怎么处理

没有调查，也没有修。要不要处理、什么时候处理，作者没说；见 [STATUS.md](../../STATUS.md) 的对应条目。
