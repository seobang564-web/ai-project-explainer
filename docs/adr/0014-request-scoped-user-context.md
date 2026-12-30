# 0014. 用请求上下文传递当前用户

## 状态

已采纳

## 日期

2026-12-19（2026-12-30 事后补记）

## 背景

登录模式（[0012](0012-one-codebase-two-modes.md)）下，每次调用 AI 都要用发请求的那个人的 key，花费也要记在他名下。

调用 AI 的代码在很深的地方，全景图、出题、答辩等功能都会用到。生成任务在请求返回之后还会在后台继续跑（[0008](0008-background-jobs-and-cached-results.md)），那时也要知道是谁的任务。

## 决定

- 用 Node 自带的 AsyncLocalStorage 保存当前用户。请求通过登录检查后，后面的代码都在这个用户的上下文里运行，包括后台任务。
- 需要知道是谁的地方调用 `currentUserId()`，例如取 key、选服务商和记花费。
- 没有上下文时直接报错，不退回到任何默认用户。
- Claude 的客户端每次调用都新建，不在不同用户之间共用。

## 考虑过的其他方案

- **把用户 id 一层层传下去**。没有采用，每个功能的函数都要改。
- **没有上下文时退回到默认用户**。没有采用，宁可这次失败，也不能用错别人的 key。

## 后果

- 加入登录模式时，各个功能调用 AI 的代码没有改。
- 依赖是隐式的。只看函数的参数，看不出它需要当前用户。
- 不是由请求触发的代码（例如脚本或启动时的任务）如果要调用 AI，必须先用 `runAsUser` 指定用户，否则会报错。

## 依据

- [`docs/progress.md`](../progress.md) 2026-12-19“登录模式”
- [`server/src/lib/userContext.ts`](../../server/src/lib/userContext.ts)、[`server/src/middleware/auth.ts`](../../server/src/middleware/auth.ts)
- [`server/src/lib/providers.ts`](../../server/src/lib/providers.ts) 的 `myAi`、[`server/src/lib/spending.ts`](../../server/src/lib/spending.ts)
