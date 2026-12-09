# 事件：打开页面后立刻读取，拿到的是上一页

- 日期：2026-11-30
- 状态：已结束
- 是什么：`open_tab`、`create_tab` 在导航刚开始时就返回，紧接着的读取拿到的还是旧文档。
- 结论：打开标签页时等新文档加载完再返回；读取前也等正在加载的页面加载完。
- 参见：[D-0022](../../design/decisions/D-0022-wait-for-navigation.md)

## 现象

2026-11-29 Agent 在作者的 Chrome 里连续用 `browser.open_tab` 打开几个页面，每次打开后立刻 `page.extract_readable_text`，拿到的都是上一个页面的内容；只好反复调用 `browser.get_active_tab`，等 URL 变了再读。

## 原因

`open_tab`、`create_tab` 在 `chrome.tabs.update` / `chrome.tabs.create` 返回后就返回了，那时导航刚开始；读取工具对标签页里仍在的旧文档注入内容脚本，读到旧内容。

## 为什么原来的做法会出 bug

把"开始导航"当成了"导航完成"。重构时也不能只看一次 `status`：Chrome 在 `tabs.update` 刚返回时可能还报告旧文档为 `complete`，必须先见到 `loading`，并且在发出导航之前就开始监听，否则很快的加载会被漏掉。

## 怎么修

- `open_tab` 在发出导航之前开始监听加载状态，等 `status` 从 `loading` 变成 `complete` 再返回，最多等 15 秒。
- 带 `url` 的 `create_tab` 同样等新页面加载完再返回，最多 15 秒。
- 导航始终不报告 `loading` 时（页内跳转、极快的加载），1 秒后按已完成处理。
- 超时不报错，照常返回，并用 `loading` 字段说明还在加载。
- 读取前如果标签页还在加载，先等它加载完，作为第二道保险。

## 怎么验证

端到端测试 `open_tab and create_tab return after the new page has loaded, so the next read sees it (D-0022)` 打开一个服务端延迟 1.5 秒才返回的页面，断言 `open_tab` 返回时 `loading` 为 false、标题已是新页面，紧接着的 `page.extract_readable_text` 和 `browser.observe` 读到新页面的内容。去掉等待后，该测试在 `loading` 断言处失败（2026-11-30 实测）。
