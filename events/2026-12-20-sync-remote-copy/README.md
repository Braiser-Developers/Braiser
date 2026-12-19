# 事件：把 0.8.0 同步到远程服务器上的 Braiser 副本

- 日期：2026-12-20
- 状态：已结束
- 是什么：作者说以后每次更新完都要把远程服务器上的 Braiser 副本也更新；这次先把 0.8.0 同步到远端（远端原来还停在 0.1.0）。
- 结论：远端副本更新到 0.8.0，依赖已更新，`npm test` 30 个通过；远端正在运行的 MCP 进程还是启动时的旧代码，要重启会话才会换新构建。
- 参见：[D-0040](../../design/decisions/D-0040-remote-press-key-activate.md)、[远程访问](../../docs/remote-access.md)

## 做了什么

- 用 rsync 把本地仓库同步到远程 Linux 服务器上的 Braiser 副本（排除 `node_modules`、`.venv-markdown`、`downloads`、`.git`、`dist`）。
- 远端用 nvm 的 Node 24.18.0 执行 `npm install --ignore-scripts`，删掉旧 `dist` 后 `npm test`（会重新 build）通过 30 个测试。
- 同步后远端 `package.json` 版本是 0.8.0，`mcp/dist` 和 `extension/dist` 已重新构建。
- 远端当时有 3 个正在运行的 `mcp/dist/server.js` 进程（远端客户端会话），没有杀掉；它们要重启会话才会加载 0.8.0 的工具列表和策略。

## 规矩

已记进 `AGENTS.md`「工程规范」和 `docs/remote-access.md`：以后每次更新完，同步远程副本、更新依赖并 build，并提醒远端 MCP 会话需要重启。
