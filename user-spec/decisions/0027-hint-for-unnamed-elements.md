# D-0027 没有名字的可操作元素，用 id 和 class 里的单词给一个提示

- 状态：有效
- 日期：2026-11-30
- 决策者：讨论（作者 2026-11-30 同意"只针对没有名字、里面也没有文字的可操作元素"；对"带数字的丢掉"问过"会不会有的有信息"，单词的切分规则是 agent 按这个问题定的）
- 服务于：
  - 作者预期：[overview.md「observe 改版」](../overview.md)（页面快照要给出页面的信息）、[overview.md「使用场景」](../overview.md)
  - 上游决策：[D-0013](0013-playwright-recognition-layer.md)、[D-0016](0016-observe-output-format.md)

## 背景

2026-11-30 Agent 在京东替作者买书，找不到"加入购物车"：搜索结果卡片里的是 `<button id="udassspx0469wulwmq" class="_addCart_9y3st_23"></button>`（图标是背景图），商品页的是 `<div id="add-to-cart" class="newcomer-add-cart">` 里一张没有 alt 的图片。按无障碍规则它们都没有名字，快照里只是 `button [E53]`、`generic [E87]`。页面的作者把意思写在了 id 和 class 里。

## 决策

- 只对**可操作、没有名字、里面也没有文字**的元素加提示，写在元素 id 后面，和 `placeholder=` 同样的写法：`button [E53] hint="addCart"`；行内写成 `[](E4 button hint="icon-close")`。
- 提示取自元素自己和它里面前 20 个元素的 id、class（图标按钮常把意思放在里面的 `<i class="icon-close">` 上），按顺序去重，最多 5 个。
- 每个 id 或 class 按 `_`、`-` 切成段，只留下"单词段"再用 `-` 连回去：
  - 单词段：至少两个字母，后面可以跟数字（`addCart`、`step1`、`top10`）；
  - 丢掉：纯数字（`23`，多是序号、尺寸）、字母和数字混在一起（`9y3st`、`udassspx0469wulwmq`，多是构建工具生成的哈希或随机 id）、单个字母（京东的 `J_` 前缀）；
  - 连回去后不到 3 个字符的整个丢掉。
  - 例：`_addCart_9y3st_23` → `addCart`；`add-to-cart` 不变；`udassspx0469wulwmq` → 没有。
- 顺带：只含一张无名图片的元素，后面不再挂一个空的 `: `。

## 考虑过、没有采用

- 带数字的段一律丢掉（agent 最初的提议）：作者问"会不会有的有信息"。`step1`、`page2` 这种单词后面跟编号的确实有信息，所以留下；真正没信息的是纯数字和字母数字混杂的哈希。
- 带哈希的类名整个丢掉（agent 更早的提议）：`_addCart_9y3st_23` 里恰好有 `addCart`，整个丢掉就丢了唯一的线索。
- 用图标图片的文件名、背景图地址：没有讨论过，先不做。

## 代价

- 类名不一定说真话，也可能是样式词（`col`、`flex`、`btn-primary`）；构建工具生成的纯字母随机串（如 `bdVaJa`）分辨不出来，会混进提示。最多 5 个词，占的 token 很少。
- 只看 id 和 class，不看 `data-*` 等属性。

## 什么时候应该重新考虑

- 提示经常是噪声，或者 Agent 仍然常常猜不出无名按钮是干什么的。

## 修复的 bug

- 现象：只含一张无名图片的可操作元素渲染成 `- generic [E87]: `，冒号后面什么都没有。
- 原因：这种元素按"一行写完"的规则渲染，图片没有名字时行内内容是空的，但仍然加了 `: `。
- 为什么原来的做法会出 bug：行内内容可能为空，拼接前要判断。
- 怎么验证修好了：单元测试 `unnamed actionable elements get a hint from the words in their id and class names (D-0027)` 断言这种元素渲染成 `- generic [E2] hint="add-to-cart"`，没有结尾的 `: `；端到端测试 `unnamed buttons get a hint from their own and inner id and class names (D-0027)` 在真实页面里检查京东那两种按钮和一个 `<i class="iconfont icon-close">` 图标按钮的提示。

## 实测

- 2026-11-30 作者的 Chrome，京东搜索页（v0.2.5）：65 个元素带提示，其中 30 个商品卡片的加购按钮是 `button [E53] hint="addCart"`，30 个客服图标是 `hint="newIcon customer-service-icon"`；提示一共约 2k 字符。最长的一个是搜索栏的开关，5 个词都以 `jd-pc-search-bar-react-` 开头，是噪声。
