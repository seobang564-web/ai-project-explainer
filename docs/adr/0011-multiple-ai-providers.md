# 0011. 支持别家 AI，所有调用走同一个入口

## 状态

已采纳

## 日期

2026-12-13（2026-12-30 事后补记）

## 背景

改成使用者自己填 key 以后（[0010](0010-local-first-tool.md)），有人手里可能只有别家 AI 的 key。当时所有功能都直接按 Claude 的模型名调用。

很多服务都兼容 OpenAI 的接口格式，但不像 Claude 那样能保证返回的 JSON 结构，也没有计 token 的接口。

## 决定

- 默认仍然用 Claude。设置里可以换成 OpenAI、DeepSeek、通义千问、Kimi、Ollama，或者自定义的 OpenAI 格式服务。同一时间只用一家。
- 所有功能只通过 `lib/anthropic.ts` 的 `askJson` 和 `countRequestTokens` 调用 AI。用别家时，这两个函数自动转到 `lib/openaiCompat.ts`，功能代码不用改。
- 把原来的 Sonnet 和 Haiku 对应成强模型和快模型，每家各填两个。
- 别家的 JSON 结构靠三步保证。把 JSON Schema 写进提示词，收到后用同一个 zod 结构检查，不对就再问一次。
- 别家的 token 数用字数估算再乘 1.25，同样遵守 10 万的上限。
- 各家的地址、模型和价格集中写在 `lib/providers.ts`。

## 考虑过的其他方案

当时没有记录。

## 后果

- 加一家兼容 OpenAI 格式的服务，一般只需要加一段预设。
- 使用者可以用本机的 Ollama，代码不会发出去。
- 提示词是按 Claude 调的，换成别家后的讲解质量没有比较过。
- 做完时没有别家的真实 key，只用假服务测过，实际使用可能遇到没想到的差异。
- 别家没有拒绝回答时自动换备用模型的功能，token 数和费用的估算也更粗略。
- 各功能里写的仍然是 Claude 的模型名，靠名字里有没有 `haiku` 判断属于哪一档。以后换模型名时要注意这一点。

## 依据

- [`docs/progress.md`](../progress.md) 2026-12-13“支持别家 AI 的 key”
- [`server/src/lib/anthropic.ts`](../../server/src/lib/anthropic.ts)、[`server/src/lib/openaiCompat.ts`](../../server/src/lib/openaiCompat.ts)
- [`server/src/lib/providers.ts`](../../server/src/lib/providers.ts) 的 `PRESETS` 和 `tierOf`
