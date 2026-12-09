# D-0025 没有 Braised 标签页时，open_tab 自动新建一个

- 状态：superseded（部分被 [D-0033] 取代：没有焦点了，`open_tab` 不带 tabId 时总是新开一个 Braised 标签页，没有 Braised 标签页时自然也不报错）
- 重要性：正常选定
- 日期：2026-11-30
- 参见：[D-0020]、[D-0022]、[D-0033]；[事件：没有任何 Braised 标签页时 open_tab 报错](../../events/2026-11-30-open-tab-no-group/README.md)

## 主题和方案

主题：`browser.create_tab` 在 Braised 组里新建标签页；`browser.open_tab` 让一个已有的 Braised 标签页（默认 Agent 焦点所在的那个）打开新网址。作者重启 Chrome 后 Braised 组不在了，Agent 照常调用 `open_tab`，得到"没有 Braised 标签组"的错误，只能改用 `create_tab`。作者说"那这个直接改成创建好了，我觉得没问题"。

方案：不指定 `tabId` 调用 `open_tab`，而且一个 Braised 标签页都没有时，按 `create_tab` 的方式新建一个打开这个网址（同样默认在后台、同样等页面加载完）。指定了 `tabId` 而那个标签页不存在时，仍然报错。

## 与备选方案的优劣

没有认真比过的其它做法：更保守的做法是保持报错、让 Agent 改用 `create_tab`。代价是 Agent 从结果里看不出这次是"复用"还是"新建"，但两者对之后的操作没有区别；作者明确接受了改成创建。[D-0033] 去掉焦点后，`open_tab` 不带 tabId 时本来就新开一个，这条决策的这部分不再需要。

现象、原因、验证见[事件](../../events/2026-11-30-open-tab-no-group/README.md)。
