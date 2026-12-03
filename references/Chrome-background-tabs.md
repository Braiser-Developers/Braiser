# Chrome 后台标签页：不渲染，以及焦点模拟

最近核对：2026-12-03

## 现象

- 后台标签页（没在窗口里显示的）`document.visibilityState` 是 `hidden`，`requestAnimationFrame` 的回调不触发。只在动画帧里渲染的单页应用，正文就一直是空的。实测：作者本机 Chrome 里的飞书招聘站职位详情页（列表页正常）；本机一次性启动的 headless Chrome 158（临时用户目录）里同样复现，rAF 为 0。
- 页面要的数据其实已经到了：那个详情页自己调的数据接口返回完整内容（实测）。

## `Emulation.setFocusEmulationEnabled`

- 对后台标签页发 `Emulation.setFocusEmulationEnabled {enabled: true}` 后：`visibilityState` 变 `visible`、`document.hasFocus()` 为 true、rAF 约 60 帧/秒，标签页仍在后台；从另一个 CDP 会话看也是 `visible`；先开模拟再导航、或页面加载完再开，都能让飞书详情页渲染出来（实测，headless Chrome 158，2026-12-03）。
- 只在发它的那个调试会话连着时有效，会话一断开就回到 `hidden`（同上实测）。
- 挂着这个会话导航到另一个站点（换了渲染进程）后仍然 `visible`、动画帧正常（实测：Braiser 端到端测试，Playwright 1.65 自带的 Chrome for Testing，127.0.0.1 → localhost）。
- `Page.setWebLifecycleState {state: "active"}` 在后台标签页上不需要（同上实测）。edfl.dev 的一篇博客说，两条一起发，在 Chrome 152 上最小化窗口里的标签页也能正常（待核实，没有测最小化窗口）。
- 2026 年别人报过同样的问题：GitHub issue #97751（Claude in Chrome，macOS，后台标签页 hidden、rAF 为 0、截图空白；建议在挂着调试器期间发这条命令，报告者在 Linux 的 Chrome 154 上实测有效；所在仓库待核实）；claude-code #84684（后台面板 rAF 停，读页面拿到空 DOM 却没有报错）；Playwright #42343（macOS：最小化的窗口驱动不了；完全被遮住的窗口要 `--disable-backgrounding-occluded-windows` 才不降级）。

## 调试器和扩展

- 扩展用 `chrome.debugger` 挂上标签页时，Chrome 所有窗口顶上出现"正在调试此浏览器"的提示条；作者点"取消"时 `chrome.debugger.onDetach` 报的原因是 `canceled_by_user`（Chrome 扩展文档的 `DetachReason`）；会摘掉这个扩展的所有会话（推断，没有在作者的 Chrome 上验证）。
- 能隐藏提示条的只有 Chrome 启动参数 `--silent-debugger-extension-api`（chrome://flags 里的开关在 Chrome 77 删了）。它只隐藏提示，不改权限；隐藏后所有带调试权限的扩展都没有提示（网上的说法，待核实，没有在 Chrome 150 以后亲眼验证）。
- 从 Chrome 118 起，挂着 `chrome.debugger` 会话时扩展的 service worker 一直运行，不会休眠（Chrome 扩展文档「Extension service worker lifecycle」）。
- 同一个扩展对同一个标签页只能挂一个会话。在已经开着 `Runtime` 的会话上再 `Runtime.enable`，不会重新报告已有的执行环境（推断，按 V8 inspector 的行为；Braiser 上传因此用完把 `Runtime` 关回去）。

## Playwright 默认开着焦点模拟

- Playwright 连上每个页面时都发 `Emulation.setFocusEmulationEnabled {enabled: true}`，所以用它启动的浏览器里，后台标签页始终可见（读代码：`playwright-core` 1.65.0 的 `lib/coreBundle.js`）。
- 唯一的例外是 `chromium.connectOverCDP(endpoint, { noDefaults: true })` 连上的默认上下文：不开焦点模拟，也不改下载、字体、配色等设置（同上，以及 `types.d.ts` 里 `noDefaults` 的说明）。`launch`、`launchPersistentContext` 没有这个选项。
- Playwright 也会自己挂上每个页面，所以从扩展里用 `chrome.debugger.getTargets()` 看 `attached`，分不出是不是扩展自己挂的（实测）。
