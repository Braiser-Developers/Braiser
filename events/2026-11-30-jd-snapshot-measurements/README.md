# 事件：京东搜索页的快照实测（v0.2.5–v0.2.7）

- 日期：2026-11-30
- 状态：已结束
- 是什么：2026-11-30 在作者的 Chrome 里，对京东搜索页的 observe 快照做的一组实测，覆盖无名元素的提示、文字碎片拼行、长网址截短、加载后等待四件事。
- 为什么要看：验证几个压缩和等待规则在真实页面上的效果、开销和误伤。
- 结论：提示约占 2k 字符；拼行在窄卡片上只合并了一部分；长网址截短把快照从 66.4k 降到 38.8k 字符；加载后等 300 毫秒拿到了稳定的标题。
- 参见：[D-0027](../../design/decisions/D-0027-hint-for-unnamed-elements.md)、[D-0028](../../design/decisions/D-0028-join-text-pieces-on-one-line.md)、[D-0029](../../design/decisions/D-0029-truncate-long-urls.md)、[D-0030](../../design/decisions/D-0030-settle-after-load.md)

## 无名元素的提示（D-0027）

作者的 Chrome，京东搜索页（v0.2.5）：65 个元素带提示，其中 30 个商品卡片的加购按钮是 `button [E53] hint="addCart"`，30 个客服图标是 `hint="newIcon customer-service-icon"`；提示一共约 2k 字符。最长的一个是搜索栏的开关，5 个词都以 `jd-pc-search-bar-react-` 开头，是噪声。

## 一行的文字碎片（D-0028）

作者的 Chrome，京东搜索页（v0.2.5）：价格都成了一行（`- generic: ¥13.55`），页面上已经没有单独一行的 `¥`。书的信息没有合并：卡片太窄，`史铁生 著`、`|人民文学出版社` 在第一行，`|2011-04` 折到了第二行，按"有一对不在一行就不合并"的规则不合。快照从 70.7k 字符降到 66.4k（其中 D-0027 的提示多出约 2k），即这条压缩省了约 6.3k。

## 长网址截短（D-0029）

作者的 Chrome，京东搜索页（v0.2.7）：快照 38.8k 字符（截短前 66.4k），没有超过 240 字符的网址了；客服链接显示成 `https://chat.jd.com/index.action?entry=jd_search&pid=10581114&score=5&evaluationRate=99&commentNum=200%25E4%25B8%2587%252B…(+926)`。

## 加载后再等一下（D-0030）

作者的 Chrome（v0.2.7）：`create_tab` 打开 `item.jd.com/30441059.html`，1.77 秒返回，网址 `e.jd.com/30441059.html?ebook=1`，标题"我与地坛【行情 报价 价格 评测】-京东"，`loading: false`。
