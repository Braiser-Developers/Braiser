# D-0012 Braiser 内部可以使用 CDP，Agent 只用固定动作

- 状态：implemented
- 重要性：正常选定
- 日期：2026-11-13
- 参见：[P-05](../principles/product.md)

## 主题和方案

主题：设计初衷里写着"不使用 JS 或 CDP"。这句话可以理解成两种意思：Agent 不需要写 JS、不需要调 CDP；或者 Braiser 内部也不用 CDP。Braiser 现在内部已经用 CDP 发现可点击元素、设置上传文件。agent 问作者指哪一种，作者确认是前一种。

方案：对 Agent 只暴露 Braiser 定义的固定动作，不要求 Agent 写 JS 或调用 CDP。Braiser 内部实现可以使用 CDP，例如发送真实的点击和输入事件、读取 Chrome 计算好的无障碍树、进入 iframe。现有的 `debug.inject_js`、`debug.cdp_command` 仍然只用于调试。

## 备选方案

- Braiser 内部也不用 CDP：所有页面交互都只通过 content script 和常规 DOM API 完成。

## 与备选方案的优劣

- 和「内部也不用 CDP」比：不用 CDP 能少一个权限和提示条，但拿不到 Chrome 计算好的无障碍树、真实的输入事件和跨 frame 的调试能力，现有实现要大面积改写。
- 代价：扩展需要 `debugger` 权限，使用时 Chrome 会显示正在被调试的提示条（推断，现有实现已经如此）。
- 备选更好的条件：作者改变对"简单操作"的理解，或者 CDP 带来的提示条、权限、稳定性问题影响使用时。
