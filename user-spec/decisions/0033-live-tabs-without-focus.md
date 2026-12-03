# D-0033 Braised 组里的每个标签页都一直"活着"，去掉 Agent 焦点

- 状态：有效
- 日期：2026-12-03
- 决策者：讨论（一直挂着调试器、发焦点模拟是 agent 提的，作者接受随之出现的提示条；"每个页面都活着、Agent 应该能同时操作"是作者说的；删掉焦点是作者定的；静音、`show_tab` 等细节是 agent 定的）
- 服务于：
  - 作者预期：[overview.md「Braised 里的页面都活着」](../overview.md)、[overview.md「不打扰作者」](../overview.md)
  - 上游决策：[D-0001](0001-existing-browser-architecture.md)、[D-0012](0012-internal-cdp.md)、[D-0019](0019-background-tab-new-group.md)、[D-0020](0020-background-tabs-by-default.md)、[D-0025](0025-open-tab-creates-when-none.md)
- 取代：D-0001 的"共享焦点"和"只留一份快照"；D-0020 里 `switch_tab` 的 `activate` 参数，以及"页面在后台不正常时传 `active: true`"；D-0025 里 `open_tab` 不带 tabId 时打开焦点标签页的部分

## 背景

2026-12-03 Agent 读一个飞书招聘站的职位详情页，标签页在后台，正文一直是空的，只剩导航。原因是 Chrome 把后台标签页当成看不见：`document.visibilityState` 是 `hidden`，`requestAnimationFrame` 的回调一直不触发，靠它渲染的单页应用就停着不画。D-0020 给的办法是让 Agent 传 `active: true` 切到前台，但这会打扰作者，而且 Agent 往往发现不了页面不完整。

作者认为后台不显示会让不同页面出各种问题，要的是能不能"真的可见"和"不打扰作者"两者都做到，同时又通用。agent 查到并实测了 CDP 的 `Emulation.setFocusEmulationEnabled`（见 [Chrome 后台标签页](../../references/Chrome-background-tabs.md)）：对后台标签页发出后，页面变成 `visible`、有焦点、动画帧正常，标签页仍在后台；但只在发它的那个调试会话连着时有效，原来的 `withDebuggerSession` 每次挂上、用完就摘，所以必须一直挂着。一直挂着的代价是 Chrome 窗口顶上的"正在调试此浏览器"提示条，作者说"可以接受"，别的走 CDP 的浏览器插件也有这条提示。

agent 原来倾向给组里所有标签页都挂上。作者指出这样做隐含的语义：Braised 里每一个页面都"活着"，是给 Agent 操作的，也不打扰作者，那 Agent 就应该能同时操作每一个页面，Agent 跟人不一样，确实能同时操作好几个；只给焦点挂，语义就是只有这一个页面活着。于是 D-0001 留下的"并发隔离以后另作决策"就在这里决定：焦点要么删掉、要么只当没写 tabId 时的默认值，作者说"删了吧，留着感觉也没啥用，默认值反而是坏处"。

## 决策

**活着的标签页**

- 扩展给 Braised 组里的每个标签页挂上调试器，发一次 `Emulation.setFocusEmulationEnabled {enabled: true}`，一直挂着。标签页照样在后台，但页面以为自己在前台：正常绘制、动画、计时器和轮询。
- 什么时候挂：扩展启动时；每个请求开始时检查一遍；标签页新建、进出标签组、标签组改名时。`create_tab`、`open_tab` 等页面加载完再试一次，因为新标签页一开始停在 Chrome 不让扩展调试的页面上。挂不上的（`chrome://` 之类）下次再试。
- 什么时候摘：标签页被拖出 Braised 组（又是作者自己的标签页了），或者关掉。
- 作者在提示条上点了"取消"：Chrome 摘掉所有会话，Braiser 当作者要关掉，不再自动挂，直到扩展重新加载或浏览器重启。这期间 `list_tabs` 返回 `livePaused: true`，每个标签页的 `live` 是 false，工具说明写了这时后台页面可能不渲染。
- 上传和 `debug.cdp_command` 复用挂着的会话（同一个扩展对同一个标签页只能挂一个）；上传用完把 `Runtime` 关回去，下一次上传才能重新拿到页面里的执行环境。`debug.cdp_command` 改的设置会一直保留到标签页关掉。
- 活着的后台标签页由 Braiser 静音：页面以为自己在前台，带声音的视频可能自己播起来。Chrome 正在显示的标签页不静音（作者可能正看着它）；Braiser 自己静的音，在作者切到这个标签页、或者它离开组时解除。

**没有焦点**

- 去掉 Agent 焦点和 `browser.get_active_tab`。读页面和调试的工具（`observe`、`page.extract_readable_text`、`page.save_page`、`debug.inject_js`、`debug.cdp_command`）必须带 `tabId`；`close_tab` 也必须带。
- 每个标签页各留一份最新快照。`act` 和 `upload` 不带 tabId，按快照找标签页：快照里本来就记着是哪个标签页。observe 另一个标签页不会让这个标签页的快照失效；同一个标签页再 observe 一次，旧快照照旧失效。快照编号全局递增、不重复。
- `open_tab` 不带 tabId 时新开一个 Braised 标签页（和 `create_tab` 一样），这样保留了 D-0025 的效果：没有 Braised 标签页时也不报错。
- `browser.switch_tab` 改名为 `browser.show_tab`：把标签页和它的窗口切到前台给作者看，只用于需要作者看或亲手操作（登录、验证）的时候。改名是为了不让 Agent 照旧习惯用它"换焦点"，结果把作者拉到浏览器那边。命令行的 `switch-tab` 同样改名为 `show-tab`。
- `page.save_current_page` 改名为 `page.save_page`。
- `act` 报告的新标签页：带了 `openerTabId` 的只算到打开它的那个标签页头上，同时在几个标签页里点击时不会互相串。
- 扩展弹窗显示作者当前看着的标签页，下载 DOM、Observe 只对它进行，它不在 Braised 组里时按钮不可用。命令行的下载命令可以带 tabId；不带时用正在显示的那个 Braised 标签页，不止一个或没有时列出标签页让人指定。
- `create_tab`、`open_tab` 的 `active` 参数保留，说明改成只在需要作者看或亲手操作时传 true：后台页面不正常这个理由已经没有了。

**测试**

端到端测试原来用 Playwright 自己启动 Chromium，而 Playwright 默认对每个页面都发焦点模拟（`playwright-core` 1.65 的代码里写着），所以测试环境里后台标签页从来都是可见的，复现不了这个问题。改成自己启动 Chromium、用 `connectOverCDP` 加 `noDefaults: true` 连上，这样后台标签页和作者的 Chrome 一样是 `hidden`。新增的测试页只在动画帧里写出内容。

## 考虑过、没有采用

- **只给焦点标签页挂**：省 CPU，换焦点时现挂、等页面画出来；但语义就成了只有一个页面活着，Agent 也只能一次操作一个。
- **保留焦点，当没写 tabId 时的默认值**：作者说默认值反而是坏处。agent 的理由：隐藏的全局状态，几个 Agent 同时用会抢同一个焦点。
- **用启动参数 `--silent-debugger-extension-api` 去掉提示条**：只能命令行启动 Chrome，而且会让所有带调试权限的扩展都悄无声息；作者接受提示条，就不需要了。
- **按页面绕过**（比如在页面里直接取它的数据接口）：每个网站都不一样，不通用。
- **`Page.setWebLifecycleState {state: "active"}`**：有人说加上它最小化窗口里的标签页也能正常；实测在后台标签页上不需要，没有加。

## 代价

- 组里有标签页时，Chrome 所有窗口顶上一直有"正在调试此浏览器"的提示条。
- 组里的标签页一直在画，费 CPU 和电，标签页越多越费。
- 页面以为自己在前台、有焦点：有的网站会因此把消息标成已读、继续自动播放下一个视频等。
- 作者点"取消"以后，要重新加载扩展才能恢复。
- 同时在几个标签页里操作时，`act` 报告的下载分不清是哪个标签页的（Chrome 的下载记录里没有标签页）。
- Agent 调用读页面的工具都要带 tabId，旧的调用方式（不带）会直接报错。

## 什么时候应该重新考虑

- 提示条或 CPU 开销让作者觉得被打扰了。
- Chrome 改了焦点模拟或调试器的行为（比如不再让挂着调试器的扩展后台一直运行，或最小化的窗口里不起作用）。
- 出现同一个标签页要被几个 Agent 同时操作的需求（现在每个标签页只留一份快照，后一次 observe 会让前一个失效）。

## 修复的 bug

- 现象：2026-12-03 Agent 在后台标签页里读飞书招聘站的职位详情页，observe 和正文里只有导航，没有职位内容；切到前台后马上出来。
- 原因：后台标签页是 `hidden`，`requestAnimationFrame` 不触发，这个单页应用在动画帧里才渲染正文。
- 为什么原来的做法会出 bug：标签页在后台时，Braiser 什么都没做，让页面以为自己被看着；`withDebuggerSession` 每次用完就摘掉调试器，就算发了焦点模拟也会马上失效。重构时不能再让调试会话按次挂、摘，也不能只靠"Agent 发现不对再切前台"。
- 怎么验证修好了：端到端测试 `every Braised tab is live: it renders in the background, and tabs are used side by side (D-0033)` 在后台标签页里打开只在动画帧里写出内容的页面，断言快照里是 `PAINTED-42 visible focus=true`、标签页不在前台、被静音；导航到另一个站点后仍然可见；两个标签页同时 observe、同时点击，各自的快照都能用；把一个标签页拖出组后它变回 `hidden`、取消静音，这一步也说明测试环境里后台标签页本来就是 `hidden`。
