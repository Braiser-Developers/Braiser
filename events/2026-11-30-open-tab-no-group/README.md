# 事件：没有任何 Braised 标签页时 open_tab 报错

- 日期：2026-11-30
- 状态：已结束
- 是什么：作者重启 Chrome 后 Braised 组消失，Agent 调用 `open_tab` 得到"没有 Braised 标签组"的错误。
- 结论：不指定 `tabId` 且一个 Braised 标签页都没有时，`open_tab` 按 `create_tab` 新建一个。
- 参见：[D-0025](../../design/decisions/D-0025-open-tab-creates-when-none.md)、[D-0020](../../design/decisions/D-0020-background-tabs-by-default.md)、[D-0022](../../design/decisions/D-0022-wait-for-navigation.md)

## 现象

2026-11-30 作者重启 Chrome 后，Agent 调用 `browser.open_tab` 打开京东搜索页，报错 `No Chrome tab group named "Braised" is available`。

## 原因

`open_tab` 只会复用已有的 Braised 标签页，没有就直接报错。

## 为什么原来的做法会出 bug

把"打开网址"建立在"已经有一个标签页"上，而 Braised 组会随 Chrome 重启消失。

## 怎么修

不指定 `tabId`、而且一个 Braised 标签页都没有时，按 `create_tab` 的方式新建一个打开这个网址，同样默认在后台、同样等页面加载完。指定了 `tabId` 而那个标签页不存在时，仍然报错。

## 怎么验证

端到端测试 `open_tab without any Braised tab creates one instead of failing (D-0025)` 在没有 Braised 组的浏览器里调用 `open_tab`，断言得到新标签页、在后台、成为焦点；去掉这段逻辑后测试失败（2026-11-30 实测）。
