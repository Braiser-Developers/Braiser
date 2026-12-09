# 事件：无名图片元素后面多出一个空的冒号

- 日期：2026-11-30
- 状态：已结束
- 是什么：只含一张无名图片的可操作元素，渲染成 `- generic [E87]: `，冒号后面什么都没有。
- 结论：行内内容为空时不再拼 `: `。
- 参见：[D-0027](../../design/decisions/D-0027-hint-for-unnamed-elements.md)

## 现象

只含一张无名图片的可操作元素渲染成 `- generic [E87]: `，冒号后面什么都没有。

## 原因

这种元素按"一行写完"的规则渲染，图片没有名字时行内内容是空的，但仍然加了 `: `。

## 为什么原来的做法会出 bug

行内内容可能为空，拼接前要判断。

## 怎么修

行内内容为空时不加 `: `；同时给这类元素加 id/class 单词提示，见 [D-0027]。

## 怎么验证

单元测试 `unnamed actionable elements get a hint from the words in their id and class names (D-0027)` 断言这种元素渲染成 `- generic [E2] hint="add-to-cart"`，没有结尾的 `: `；端到端测试 `unnamed buttons get a hint from their own and inner id and class names (D-0027)` 在真实页面里检查京东那两种按钮和一个 `<i class="iconfont icon-close">` 图标按钮的提示。
