# 事件：页面加载完才改标题，create_tab 返回了通用标题

- 日期：2026-11-30
- 状态：已结束
- 是什么：页面报告 `complete` 后马上用脚本改标题或跳转，`create_tab` 在标题改之前就返回了。
- 结论：页面加载完后再等约 300 毫秒；这期间又开始加载就跟着等完，再读标题和网址。
- 参见：[D-0030](../../design/decisions/D-0030-settle-after-load.md)、[D-0022](../../design/decisions/D-0022-wait-for-navigation.md)

## 现象

2026-11-30 Agent 替作者在京东买书，打开电子书的商品页 `item.jd.com/30441059.html`，`create_tab` 返回的网址已经是跳转后的 `e.jd.com/30441059.html?ebook=1`，标题却是京东首页那种通用标题"京东(JD.COM)-正品低价、品质保障……"，Agent 以为自己被跳回了首页。4 毫秒后页面脚本才把标题改成"我与地坛【行情 报价 价格 评测】-京东"。

## 原因

返回时只等到 `complete`，页面在 `complete` 之后才用脚本设置真正的标题。

## 为什么原来的做法会出 bug

`complete` 只说明文档和资源加载完了，不说明页面已经停在最终状态；读标题、网址不能紧跟着 `complete`。

## 怎么修

加载完以后再等 300 毫秒；这期间页面又开始加载（跳转），就跟着等它加载完，然后读标题和网址返回。总等待时间仍按 [D-0022] 的 15 秒封顶。

## 怎么验证

端到端测试 `open_tab and create_tab return the title and URL a page settles on right after loading (D-0030)` 打开一个加载完 30 毫秒后改标题的页面，断言返回新标题；再打开一个加载完 100 毫秒后 `location.replace` 到别的页面的页面，断言返回跳转后的网址和标题。去掉等待后第一条断言失败（返回 `Generic shop title`，2026-11-30 实测）。
