# 事件：后台标签页的正文不渲染，读出来只有导航

- 日期：2026-12-03
- 状态：已结束
- 是什么：Chrome 把后台标签页当成看不见，`requestAnimationFrame` 不触发，靠动画帧渲染的单页应用停在导航。
- 结论：给 Braised 组里的每个标签页一直挂调试器、发焦点模拟，让页面以为自己在前台，标签页仍在后台。
- 参见：[D-0033](../../design/decisions/D-0033-live-tabs-without-focus.md)

## 现象

2026-12-03 Agent 在后台标签页里读飞书招聘站的职位详情页，observe 和正文里只有导航，没有职位内容；切到前台后马上出来。

## 原因

后台标签页的 `document.visibilityState` 是 `hidden`，`requestAnimationFrame` 的回调一直不触发，单页应用就不画正文。原来每次操作挂上调试器、用完就摘，即使发了焦点模拟也会马上失效。

## 为什么原来的做法会出 bug

标签页在后台时，Braiser 什么都没做，让页面以为自己被看着；调试会话按次挂、摘，焦点模拟活不过一次操作。重构时不能再让调试会话按次挂、摘，也不能只靠"Agent 发现不对再切前台"。

## 怎么修

- 扩展给 Braised 组里每个标签页挂上调试器，发一次 `Emulation.setFocusEmulationEnabled {enabled: true}`，一直挂着；标签页仍在后台，但页面正常绘制，动画、计时器和轮询照常。
- 启动、请求开始、标签页新建/进出组/组改名时检查并补挂；离开组或关掉时摘掉。
- 作者在提示条上点"取消"后不再自动挂，直到扩展重新加载或浏览器重启。
- 组里在后台的标签页由 Braiser 静音，作者切过去看时解除。
- 端到端测试改成自己启动 Chromium、用 `connectOverCDP` 加 `noDefaults: true` 连上，让后台标签页和真实 Chrome 一样是 `hidden`。

## 怎么验证

端到端测试 `every Braised tab is live: it renders in the background, and tabs are used side by side (D-0033)` 在后台标签页里打开只在动画帧里写出内容的页面，断言快照里是 `PAINTED-42 visible focus=true`、标签页不在前台、被静音；导航到另一个站点后仍然可见；两个标签页同时 observe、同时点击，各自的快照都能用；把一个标签页拖出组后它变回 `hidden`、取消静音，这一步也说明测试环境里后台标签页本来就是 `hidden`。
