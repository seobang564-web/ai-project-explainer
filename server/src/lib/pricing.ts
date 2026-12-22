// 价格和费用计算。用在两个地方：
//   1. 每次调用之后记一笔实际花费（lib/anthropic.ts）；
//   2. 生成之前估算大概要花多少（services/estimate.ts）。
//
// Claude 的价格是 2026 年 12 月 Anthropic 官方的标价（美元 / 每百万 token），以官网为准：
// https://platform.claude.com/docs/en/about-claude/pricing
// 改价格只需要改这里。别家服务的价格在"设置"里填（预设值见 lib/providers.ts）。
import { activeCompatConfig, tierOf } from "./providers";

interface Price {
  input: number;
  output: number;
  // 单次请求的输入超过这么多 token 后，整个请求换成下面的价格（Haiku 5.5 才有）
  longPromptOver?: number;
  longInput?: number;
  longOutput?: number;
}

const PRICES: Record<string, Price> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, longPromptOver: 100_000, longInput: 0.5, longOutput: 2.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  // 模型因为安全策略拒绝回答时，服务端可能换成备用模型回答；备用模型按它自己的价格算
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-4-8": { input: 5, output: 25 },
};

// 不认识的模型按 Sonnet 的价格算，宁可算多一点
const FALLBACK_PRICE: Price = { input: 2, output: 10 };

function priceOf(model: string): Price {
  // 返回的模型名有时带日期后缀，按前缀匹配
  const key = Object.keys(PRICES).find((name) => model === name || model.startsWith(`${name}-2`));
  return key ? PRICES[key]! : FALLBACK_PRICE;
}

// 一次请求的费用，单位是美元
export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = priceOf(model);
  const long = p.longPromptOver !== undefined && inputTokens > p.longPromptOver;
  const inputRate = long ? p.longInput! : p.input;
  const outputRate = long ? p.longOutput! : p.output;
  return (inputTokens * inputRate + outputTokens * outputRate) / 1_000_000;
}

// 换成别家服务时，按设置里填的这一档的价格算；没填价格时返回 null（算不出金额）
export function compatCostUsd(price: { input: number; output: number } | null, inputTokens: number, outputTokens: number): number | null {
  if (!price) return null;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}

// 估算时用：model 是 lib/anthropic.ts 里 MODELS 的 Claude 模型名。现在用别家时换成那一档的价格
export function estimateCostUsd(claudeModel: string, inputTokens: number, outputTokens: number): number | null {
  const config = activeCompatConfig();
  if (!config) return costUsd(claudeModel, inputTokens, outputTokens);
  return compatCostUsd(config.prices[tierOf(claudeModel)], inputTokens, outputTokens);
}
