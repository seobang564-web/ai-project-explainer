# 0006. 两档模型分工，单次请求不超过 10 万 token

## 状态

已采纳

## 日期

2026-12-09（2026-12-30 事后补记）

## 背景

各个功能对 AI 的要求差别很大。文件摘要和出题量大、难度低，架构图和答辩追问需要跨文件推理。两种模型的价格差很多，需求文档记录的价格是 Haiku 5.5 每百万 token 输入 0.10 美元、输出 0.50 美元，Sonnet 5.5 是 2 美元和 10 美元。

Haiku 5.5 单次提示词超过 10 万 token 后，整个请求按 5 倍价格计费。而一个项目的代码可以远远超过 10 万 token。

## 决定

- 量大、难度低的功能用 `claude-haiku-5-5`，需要跨文件推理或判断对错的功能用 `claude-sonnet-5-5`。分工集中写在 `lib/anthropic.ts` 的 `MODELS` 里。
- 单次请求最多 10 万 token，平时按 8 万来装。发送前用官方的计数接口数一遍，超过就拒绝发送，由调用方拆小后重试。
- 全景图分两条路线。项目放得下时，把全部代码一次发给 Sonnet。放不下时，先让 Haiku 分批写文件摘要，最多 30 批，再让 Sonnet 根据摘要生成。
- 功能追踪在大项目里先让 Haiku 挑出相关文件，再只把这些文件的代码发给 Sonnet。
- 文件摘要存库，各个功能共用。

## 考虑过的其他方案

当时没有记录全部用同一个模型之类的比较。

记录过一个没有采用的调整。第 4 步发现小项目每追踪一个功能都要发送全部代码，可以把先挑文件的门槛从 8 万降到 3 万来省钱。没有改，因为 AI 看到的代码会变少。

## 后果

- 大部分调用走便宜的模型，大项目也能处理。
- 大项目的讲解以摘要为依据，代码位置不如小项目精确。超出 30 批的文件，AI 只看得到文件名，页面上会写明数量。
- 按字数估算的 token 比官方计数少两成左右，所以估算只用来切分代码，发送前必须重新计数。
- 2026-12-13 去掉使用者的各种上限时，这个限制保留了下来，理由补充为讲解质量和速度。
- 别家 AI 没有计数接口，用的是放大后的估算，见 [0011](0011-multiple-ai-providers.md)。

## 依据

- [`docs/requirements.md`](../requirements.md) 第 2 节“模型分工”、第 5 节第 3 条
- [`docs/progress.md`](../progress.md) 第 3 步、第 4 步
- [`server/src/lib/anthropic.ts`](../../server/src/lib/anthropic.ts)、[`server/src/lib/pricing.ts`](../../server/src/lib/pricing.ts)
- [`server/src/services/overview.ts`](../../server/src/services/overview.ts)、[`server/src/services/features.ts`](../../server/src/services/features.ts)、[`server/src/services/chunker.ts`](../../server/src/services/chunker.ts)
