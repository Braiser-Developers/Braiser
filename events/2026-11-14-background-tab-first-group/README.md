# 事件：新建 Braised 标签组时后台标签页跳到前台

- 日期：2026-11-14
- 状态：已结束
- 是什么：没有 Braised 标签组时，`create_tab` 传 `active: false` 仍把新标签页放到前台。
- 结论：创建标签组所用的第一个标签页也遵守 `active` 参数。
- 参见：[D-0019](../../design/decisions/D-0019-background-tab-new-group.md)、[D-0020](../../design/decisions/D-0020-background-tabs-by-default.md)

## 现象

没有 Braised 标签组时调用 `browser.create_tab` 并传 `active: false`，新标签页仍会跳到前台。2026-11-14 在作者 Chrome 中实测时发现。

## 原因

创建标签组的函数新建第一个标签页时写死了 `active: true`，没有用调用方传入的值。

## 为什么原来的做法会出 bug

同一个参数在"组已存在"和"组不存在"两条路径上各自处理，只改了一条路径。重构时，凡是新建标签页的路径都要带上调用方的 `active`。

## 怎么修

没有标签组时，创建组所用的那个标签页也遵守 `active` 参数。

## 怎么验证

端到端测试 `creating the Braised group keeps a background tab in the background (D-0019)` 在全新的浏览器里（没有 Braised 组）创建后台标签页，断言返回的 `active` 为 false；去掉修复后该测试失败。
