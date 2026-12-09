# D-0019 修复新建 Braised 标签组时后台标签页跳到前台

- 状态：implemented
- 重要性：正常选定
- 日期：2026-11-14
- 参见：[D-0020]；[事件：新建 Braised 标签组时后台标签页跳到前台](../../events/2026-11-14-background-tab-first-group/README.md)

## 主题和方案

主题：`browser.create_tab` 和 `browser.open_tab` 的 `active` 参数、`browser.switch_tab` 的 `activate` 参数，决定 Chrome 是否把这个标签页切到前台，当时默认是 true（[D-0020] 起改为 false）。传 false 时，Braiser 的工作焦点仍会换到这个标签页，但作者眼前看到的页面不变，Agent 在后台操作。没有 Braised 标签组时，创建组所用的第一个标签页没有遵守这个参数。

方案：Chrome 里还没有 Braised 标签组时，创建组所用的那个标签页也遵守 `active` 参数。

## 修复经过

现象、原因、为什么原来的做法会出 bug、怎么验证，见[事件：新建 Braised 标签组时后台标签页跳到前台](../../events/2026-11-14-background-tab-first-group/README.md)。这是缺陷修复，修法只有这一种站得住的做法；新范式下这类纯缺陷修复记事件，不再单独记决策，这条保留是因为文档和测试按编号引用它。
