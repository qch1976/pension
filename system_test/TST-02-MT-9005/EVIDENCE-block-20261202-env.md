# TST-02-MT-9005 / BUG-02-0024 GUI 验收环境阻塞记录（task-111）

- 执行人：tester worker4（Senior Wechat Software Tester YDL）
- 时间：2026-12-02 16:44–17:01（Asia/Shanghai）
- 性质：**环境阻塞（非产品 FAIL、非 harness 断言失败）**；未改任何产品码，矩阵/BUG 单未动。
- 证据原始文件（dev box 权威仓，未 commit）：
  `system_test/TST-02-MT-9005/logs/env-block-20261202-block-env.txt`

## 时间线（独立实测命令 + 输出）

| 时间 | 动作 | 结果 |
|---|---|---|
| 16:47 | 只读探针 connect 40215 → currentPage → data keys → disconnect（`temp/probe111.js`） | `{"ok":true,"tConnMs":28,"path":"pages/entry/entry","keys":1}` 口健康 |
| 16:48–16:53 | 3 个工程外 DOM 选择器探针（probe-dom111 a/b/c，均 connect/disconnect，无杀进程无重启） | a/b：`selectAllComponents('plan-card' / '.plan-card' / '#planList plan-card')` 全返 0（旧脚本注释已知现象）；c：automator 原生 `page.$$` 调用时抛 **`Cannot destructure property 'rawPath' of 't.getPageMetaByWebviewId(...)' as it is null`** |
| 16:54 | 重跑同一只读 probe111 | **同样 getPageMetaByWebviewId null**（16:47 成功，此后持续失败） |
| 16:55 | 只读诊断：query session / 端口 / cli 日志尾部 | session 2=Active；40215 LISTEN owner=PID 9560（微信开发者工具，Start 16:20:17）；node 进程数=0；keeper 日志 793B 止于 16:20:35 CLI_OK，无 utility exit / FORCE_CLOSE |
| 16:56 | 等待 60s 后只读复核 | 仍 null（排除瞬时抖动） |
| 16:57 | WeappLog 近 20 分钟关键词扫描 utility process exit/FORCE_CLOSE/PROJECT_OPENED/APPSVC_COMPILE | 零命中（无熔断信号、无脚本诱发强关） |
| 16:58 | §12.1-9 逃生第 1 级：丢弃句柄、新句柄重连只读 currentPage | 仍 null |
| 16:59 | §12.1-9 第 2 级：会话内 `mp.reLaunch('/pages/entry/entry')` + 30s 就绪轮询（15 次） | reLaunch 本身即 null 报错，15 次 currentPage 全 null；**会话内 API 无法恢复** |

## 判定

- 40215 WS 可连（TCP/握手正常），但 automator 后端解析不到任何 webview 页面（getPageMetaByWebviewId 恒 null）；
- session 2 仍 Active、端口与 DevTools 进程都在、无 utility exit/强关记录——**不是脚本生命周期问题，也不是产品缺陷复现**；
- §12.1-9 第 1/2 级（重连、reLaunch）均失败；第 3 级（保活侧重拉 cli auto 口）须 Manager 审批/执行，第 4 级 Stop-Process 禁止执行者自做。
- 按 AGENTS.md GUI 铁律第 3 条「currentPage 恒 null 即停手保现场报 Manager，不补连、不重启 IDE、不杀进程」，task-111 置 **Block**。

## 现场保留状态（勿动）

- DevTools PID 9560、40215 保持原状；无残留 node driver 进程；
- 工程外探针：`C:\Users\Administrator\Desktop\Wechat projects\temp\probe111.js / probe-reconnect111.js / probe-relaunch111.js / probe-dom111*.js`；
- 权威仓 HEAD=1a104b9，工作区仅新增本证据文件与 `temp/`（未跟踪），无产品码改动、无本地 commit。

## 恢复建议（供 Manager/保活方决策，非执行者自做）

1. 由保活方按 §12.1-9 第 3 级只重拉 40215 cli auto 口（keeper 三件套，不碰 IDE/utility），或在活动 session 2 内人工确认模拟器项目窗是否仍渲染 pension 首页；
2. 恢复判定：`node temp/probe111.js` 输出 `ok:true,path=pages/entry/entry`；
3. 恢复后 tester 复用同一 40215 续跑验收脚本（一次投递、脚本内 sleep 等待），无需重新拉起。
