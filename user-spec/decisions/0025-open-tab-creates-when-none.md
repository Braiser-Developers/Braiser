# D-0025 没有 Braised 标签页时，open_tab 自动新建一个

- 状态：部分被取代（→ [D-0033](0033-live-tabs-without-focus.md)）：没有焦点了，`open_tab` 不带 tabId 时总是新开一个 Braised 标签页，没有 Braised 标签页时自然也不报错
- 日期：2026-11-30
- 决策者：作者（2026-11-30："那这个直接改成创建好了，我觉得没问题"）
- 服务于：
  - 作者预期：[overview.md「使用场景」](../overview.md)
  - 上游决策：[D-0020](0020-background-tabs-by-default.md)、[D-0022](0022-wait-for-navigation.md)

## 背景

`browser.create_tab` 在 Braised 组里新建标签页；`browser.open_tab` 让一个已有的 Braised 标签页（默认 Agent 焦点所在的那个）打开新网址。作者重启 Chrome 后 Braised 组不在了，Agent 照常调用 `open_tab`，得到"没有 Braised 标签组"的错误，只能改用 `create_tab`。

## 决策

不指定 `tabId` 调用 `open_tab`，而且一个 Braised 标签页都没有时，按 `create_tab` 的方式新建一个打开这个网址（同样默认在后台、同样等页面加载完）。指定了 `tabId` 而那个标签页不存在时，仍然报错。

## 代价

Agent 从结果里看不出这次是"复用"还是"新建"；两者对之后的操作没有区别。

## 修复的 bug

- 现象：2026-11-30 作者重启 Chrome 后，Agent 调用 `browser.open_tab` 打开京东搜索页，报错 `No Chrome tab group named "Braised" is available`。
- 原因：`open_tab` 只会复用已有的 Braised 标签页，没有就直接报错。
- 为什么原来的做法会出 bug：把"打开网址"建立在"已经有一个标签页"上，而 Braised 组会随 Chrome 重启消失。
- 怎么验证修好了：端到端测试 `open_tab without any Braised tab creates one instead of failing (D-0025)` 在没有 Braised 组的浏览器里调用 `open_tab`，断言得到新标签页、在后台、成为焦点；去掉这段逻辑后测试失败（2026-11-30 实测）。
