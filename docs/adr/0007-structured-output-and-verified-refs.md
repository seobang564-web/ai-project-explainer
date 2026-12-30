# 0007. AI 按固定结构返回，代码位置由后端核对

## 状态

已采纳

## 日期

2026-12-09（2026-12-30 事后补记）

## 背景

AI 可能讲错，也可能给出不存在的文件或行号。使用者是正在学习的学生，不一定看得出错误。需求文档要求每段讲解都标明对应的文件和行号，方便核对。

## 决定

- 用 zod 描述每个功能要的数据结构，通过 Claude 的结构化输出让 AI 按这个结构返回 JSON。
- 架构图和时序图的 Mermaid 语法由前端根据这份数据生成，不让 AI 直接写。
- 后端核对 AI 给出的每一处代码位置：
  - 全景图检查文件是否存在、行号是否在范围内，不对的丢掉。
  - 功能追踪、概念清单、出题、答辩和小改动任务更严格。AI 要把那一段的第一行原样抄下来，后端和原文件对照。对不上时在附近找这一行，找到就纠正行号，找不到就丢掉。
- 页面上显示的代码由后端按核对过的行号从数据库里的原文件取，不用 AI 返回的代码。
- 全景图、功能追踪、概念清单和出题会记下丢弃了多少。

## 考虑过的其他方案

- **让 AI 直接写 Mermaid 语法**。没有采用，图由前端生成。

其他方案当时没有记录。

## 后果

- 页面上的代码一定是使用者自己的原文，点开的位置真实存在。
- 核对的是位置，不是讲解的内容。位置对了，解释仍然可能是错的，所以页面仍然要标出行号让人自己看。
- 核对不通过的内容会消失。一处能核对的代码都没有时，整次功能追踪算失败，要重试。
- 抄写第一行会多用一些输出 token。
- 新功能只要涉及代码位置，就应该复用 `TraceRefChecker`。

## 依据

- [`docs/requirements.md`](../requirements.md) 第 5 节第 4 条
- [`docs/progress.md`](../progress.md) 第 3 步、第 4 步、第 6 步
- [`server/src/services/overview.ts`](../../server/src/services/overview.ts) 的 `RefChecker`、[`server/src/services/features.ts`](../../server/src/services/features.ts) 的 `TraceRefChecker`
- [`client/src/overviewDiagrams.ts`](../../client/src/overviewDiagrams.ts)
