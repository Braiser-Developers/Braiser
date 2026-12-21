# 事件

这里放**事件**的记录：发生过的事，回答"发生了什么、做了什么、看到了什么、查出了什么"。包括一次运行、一批运行、一次对比实验、一次事故排查、修一个 bug，也包括对项目做的一次性的工作，例如整理目录、删掉一块旧代码、从历史里补文档。它是记录，写下那一刻的事；和决策、讨论记录一样，不是活的文档（规则见 [../design/README.md](../design/README.md)「活的和记录」）。

## 一个主题一个目录

- 目录名：`YYYY-MM-DD-简短英文标识/`，日期是这件事开始的那天，例如 `2026-11-26-load-test/`（一次压测的结果和排查）、`2026-11-27-login-timeout/`（修一个 bug）、`2026-11-16-dir-moves/`（一次整理目录）。
- 目录里：
  - `README.md`：这件事是什么；用了哪些运行（运行的编号、任务的链接）、什么时候；为什么要看；看出了什么（结论写短）；被哪些决策、讨论记录、技术文档用到了；状态（进行中 / 已结束）。
  - 每项分析一份，例如 `failures.md`。
  - 数据本身不放进来：原始数据留在它原来在的地方（日志、对象存储、运行平台），这里写怎么查到的（脚本、参数、运行的编号），能复查就行；以后还会用的脚本放进项目的脚本目录。

## 怎么写

- 事情还在进行时（例如任务还在跑）往后追加；结束后标"已结束"，不再改。以后发现当时写错了，在后面补一条更正，不回头改原文。
- 修 bug 也记在这里，一个 bug 一个目录：现象、原因、为什么原来的做法会出 bug（重构时不能再用）、怎么修、怎么验证；它是在哪次运行或排查里发现的，链过去。修法能整理出满足判据的选择的，另记一条决策（[../design/decisions/README.md](../design/decisions/README.md)）；纯粹的 bug 加回归测试。
- 技术文档只写现在的做法和已知问题，需要佐证时链到这里；STATUS 只留最新的样子，此前的过程写进对应的目录。

## 索引

| 目录 | 是什么 | 状态 |
|---|---|---|
| [2026-11-12-stale-extension-connection](2026-11-12-stale-extension-connection/README.md) | 扩展重连时旧连接取消新请求 | 已结束 |
| [2026-11-12-malformed-bridge-messages](2026-11-12-malformed-bridge-messages/README.md) | 非 JSON 的桥接消息让进程退出 | 已结束 |
| [2026-11-12-request-timeout](2026-11-12-request-timeout/README.md) | 调用方的请求超时被 daemon 提前截断 | 已结束 |
| [2026-11-12-user-spec-setup](2026-11-12-user-spec-setup/README.md) | 建立 user spec | 已结束 |
| [2026-11-12-user-spec-rule-sync](2026-11-12-user-spec-rule-sync/README.md) | 同步 2026-11 版记录规则 | 已结束 |
| [2026-11-13-extension-port-origin](2026-11-13-extension-port-origin/README.md) | 扩展端口不校验来源，任何本机进程都能冒充扩展 | 已结束 |
| [2026-11-14-background-tab-first-group](2026-11-14-background-tab-first-group/README.md) | 新建 Braised 标签组时后台标签页跳到前台 | 已结束 |
| [2026-11-30-open-tab-old-page](2026-11-30-open-tab-old-page/README.md) | 打开页面后立刻读取，拿到的是上一页 | 已结束 |
| [2026-11-30-e2e-extension-version](2026-11-30-e2e-extension-version/README.md) | 端到端测试在扩展报告版本之前就检查版本 | 已结束 |
| [2026-11-30-click-user-gesture](2026-11-30-click-user-gesture/README.md) | 点击打不开新标签页 | 已结束 |
| [2026-11-30-open-tab-no-group](2026-11-30-open-tab-no-group/README.md) | 没有任何 Braised 标签页时 open_tab 报错 | 已结束 |
| [2026-11-30-click-opens-foreground-tab](2026-11-30-click-opens-foreground-tab/README.md) | 点击打开的新标签页把作者拉到浏览器桌面 | 已结束 |
| [2026-11-30-empty-inline-text](2026-11-30-empty-inline-text/README.md) | 无名图片元素后面多出一个空的冒号 | 已结束 |
| [2026-11-30-title-changes-after-load](2026-11-30-title-changes-after-load/README.md) | 页面加载完才改标题，create_tab 返回了通用标题 | 已结束 |
| [2026-11-30-clean-up-early-materials](2026-11-30-clean-up-early-materials/README.md) | 清理早期材料 | 已结束 |
| [2026-11-30-jd-snapshot-measurements](2026-11-30-jd-snapshot-measurements/README.md) | 京东搜索页的快照实测（v0.2.5–v0.2.7） | 已结束 |
| [2026-12-02-password-in-snapshot](2026-12-02-password-in-snapshot/README.md) | 密码框的内容出现在快照和 Markdown 里 | 已结束 |
| [2026-12-03-background-tab-not-rendering](2026-12-03-background-tab-not-rendering/README.md) | 后台标签页的正文不渲染，读出来只有导航 | 已结束 |
| [2026-12-05-google-login-usage-feedback](2026-12-05-google-login-usage-feedback/README.md) | Google 登录时的使用反馈 | 已结束 |
| [2026-12-09-design-migration](2026-12-09-design-migration/README.md) | 从 user-spec 迁移到 design 范式 | 已结束 |
| [2026-12-09-wechat-extract-timeout](2026-12-09-wechat-extract-timeout/README.md) | 读微信公众号文章时 page.extract_readable_text 第一次超时 | 已结束 |
| [2026-12-11-d-0035-background-connection](2026-12-11-d-0035-background-connection/README.md) | D-0035 扩展后台进程自己连接 daemon | 已结束 |
| [2026-12-13-colab-menu-feedback](2026-12-13-colab-menu-feedback/README.md) | Colab 页上 act 点不开 goog-menu 菜单项、debug_inject_js 返回 null | 已结束 |
| [2026-12-16-autofill-password-click](2026-12-16-autofill-password-click/README.md) | act click 点不出 Chrome 自动填的密码 | 已结束 |
| [2026-12-19-extract-iframe-content](2026-12-19-extract-iframe-content/README.md) | page.extract_readable_text 读不到 iframe 正文 | 已结束 |
| [2026-12-20-tencent-docs-feedback](2026-12-20-tencent-docs-feedback/README.md) | 腾讯文档（canvas）读不到正文、act 没有按键动作、可点图标没有 id | 已结束 |
| [2026-12-20-sync-remote-copy](2026-12-20-sync-remote-copy/README.md) | 把 0.8.0 同步到远程服务器上的 Braiser 副本 | 已结束 |
| [2026-12-21-toggle-checkboxes](2026-12-21-toggle-checkboxes/README.md) | act toggle 在勾选框上只改了显示，页面状态没变 | 已结束 |
