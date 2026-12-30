// 调用 AI 的统一入口。默认用 Claude；在"设置"里换成别家（OpenAI 接口格式）时，askJson 和 countRequestTokens
// 会自动转到 lib/openaiCompat.ts，各个功能的代码不用管现在用的是哪家。
//
// 下面说的都是 Claude 的情况。
// API key 由使用者自己提供，有两个来源，前一个优先：
//   1. 在页面的"设置"里填的（每个用户各存各的，在数据库的 Setting 表里，见 services/settings.ts）
//   2. server/.env 里的 ANTHROPIC_API_KEY —— 只在本机模式下有效。登录模式下不看它：
//      不然没填 key 的人都会花服务器主人的钱
// key 只在后端使用，不会原样出现在任何接口的返回值里（页面上只显示末四位）。
// "现在是谁在用"由 lib/userContext.ts 决定，这里的函数都不用传用户 id。
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { estimateTokens } from "../services/chunker";
import { askJsonCompat, describeCompatError } from "./openaiCompat";
import { LOGIN_REQUIRED } from "./mode";
import { costUsd } from "./pricing";
import { activeCompatConfig, myAi, PRESETS, tierOf } from "./providers";
import { recordCall } from "./spending";

// 模型分工。换成别家时，Haiku 那几项用"快模型"，其余用"强模型"（见 lib/providers.ts）
export const MODELS = {
  overview: "claude-sonnet-5-5", // 全景图：需要跨文件推理
  summary: "claude-haiku-5-5", // 逐文件摘要：量大、难度低
  featureList: "claude-haiku-5-5", // 列出项目有哪些功能：属于项目解析
  locate: "claude-haiku-5-5", // 大项目里先挑出和某个功能相关的文件
  trace: "claude-sonnet-5-5", // 功能链路追踪：需要跨文件推理
  question: "claude-haiku-5-5", // 回答"这几行代码是什么意思"：属于逐文件讲解
  concepts: "claude-haiku-5-5", // 概念清单：列出项目涉及的知识点
  quiz: "claude-haiku-5-5", // 针对代码出选择题
  defense: "claude-sonnet-5-5", // 答辩模拟：准备话题、评价回答、追问，需要跨文件推理
  tasks: "claude-haiku-5-5", // 小改动任务：布置任务（和出题类似）
  taskCheck: "claude-sonnet-5-5", // 小改动任务：判断学生改得对不对，需要推理改动的后果
  mastery: "claude-haiku-5-5", // 掌握度地图：把每个文件归到全景图的某个模块
} as const;

// 单次请求不超过 10 万 token（为了讲解质量和速度；大项目会自动拆成多次）。平时按 8 万来装，留出余量。
export const REQUEST_TOKEN_BUDGET = 80_000;
export const REQUEST_TOKEN_HARD_LIMIT = 100_000;

// 更新"设置"里填的 Claude key 在内存里的那一份（保存或清除时调用，见 services/settings.ts）
export function setSavedApiKey(key: string | null): void {
  myAi().claudeKey = key?.trim() || null;
}

// 现在用的是哪个 key、从哪来的；都没有时返回 null
export function currentApiKey(): { key: string; source: "app" | "env" } | null {
  const saved = myAi().claudeKey;
  if (saved) return { key: saved, source: "app" };
  if (LOGIN_REQUIRED) return null; // 登录模式下每个人只能用自己填的 key
  const fromEnv = process.env.ANTHROPIC_API_KEY?.trim();
  return fromEnv ? { key: fromEnv, source: "env" } : null;
}

// 现在用的这家 AI 能不能用了（Claude：有 key；别家：在设置里保存过）
export function hasApiKey(): boolean {
  const compat = activeCompatConfig();
  if (compat) return compat.strongModel !== "" && (compat.apiKey !== "" || !PRESETS[compat.provider].needsKey);
  return currentApiKey() !== null;
}

// 用发出这次请求的用户的 key 建一个客户端。每次调用都新建：不同的人 key 不一样，不能共用
export function getAnthropic(): Anthropic {
  const current = currentApiKey();
  if (!current) throw new AiError("还没有填 API key。请点右上角的“设置”填好之后再试");
  return new Anthropic({ apiKey: current.key });
}

// 检测一个 key 能不能用：请求一次模型列表（不花钱）。能用返回 null，不能用返回可以给使用者看的原因
export async function checkApiKey(key: string): Promise<string | null> {
  try {
    await new Anthropic({ apiKey: key, maxRetries: 1, timeout: 20_000 }).models.list({ limit: 1 });
    return null;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return "这个 key 无效。请确认复制完整，没有多余的空格";
    if (err instanceof Anthropic.PermissionDeniedError) return "这个 key 没有权限调用 Claude，请到 Claude 控制台检查";
    if (err instanceof Anthropic.APIConnectionError) return "连不上 Claude 的服务，没法检测。请检查网络后再试";
    if (err instanceof Anthropic.RateLimitError) return "Claude 的服务现在请求太多，过一会儿再检测";
    return "检测失败，请稍后再试";
  }
}

// 可以直接显示给用户看的 AI 错误（不含内部细节）
export class AiError extends Error {}

// 一次请求太大（超过 10 万 token）。调用方可以把内容拆小后重试。
export class RequestTooLargeError extends Error {
  tokens: number;
  constructor(tokens: number) {
    super(`request has ${tokens} tokens`);
    this.tokens = tokens;
  }
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
}

// 用官方接口数一数这次请求有多少 token（这个接口本身不收费）。
// 要求模型返回的 JSON 结构也占 token，所以一起算进去，这样数出来的才是真正发出去的大小。
export async function countRequestTokens(model: string, system: string, user: string, schema: z.ZodType): Promise<number> {
  // 别家没有计 token 的接口，按字数估算。字数估算一般比实际少两成，所以乘 1.25；输出格式的说明大约 2000 token
  if (activeCompatConfig()) return Math.ceil(estimateTokens(system + user) * 1.25) + 2000;
  const res = await getAnthropic().beta.messages.countTokens({
    model,
    system,
    messages: [{ role: "user", content: user }],
    output_config: { format: betaZodOutputFormat(schema) },
  });
  return res.input_tokens;
}

interface AskOptions<Schema extends z.ZodType> {
  model: string;
  system: string;
  user: string;
  schema: Schema; // 要求模型按这个结构返回 JSON
  maxTokens: number;
  effort: "low" | "medium" | "high";
  knownTokens?: number; // 调用方已经数过 token 的话传进来，省一次计数请求
}

// 发一次请求，让模型按固定的 JSON 结构回答。
// 发送前先数 token，超过 10 万直接拒绝，调用方会把内容拆小后重试。
export async function askJson<Schema extends z.ZodType>(
  options: AskOptions<Schema>,
): Promise<{ data: z.infer<Schema>; usage: AiUsage; requestTokens: number }> {
  const { model, system, user, schema, maxTokens, effort } = options;
  const requestTokens = options.knownTokens ?? (await countRequestTokens(model, system, user, schema));
  if (requestTokens > REQUEST_TOKEN_HARD_LIMIT) throw new RequestTooLargeError(requestTokens);

  const compat = activeCompatConfig();
  if (compat) {
    const result = await askJsonCompat({ config: compat, tier: tierOf(model), system, user, schema, maxTokens, effort });
    return { ...result, requestTokens };
  }

  // 用流式接收：输出较长时不会因为等太久而超时。finalMessage() 会等到全部收完。
  const stream = getAnthropic().beta.messages.stream({
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
    output_config: { effort, format: betaZodOutputFormat(schema) },
    // 模型因为安全策略拒绝回答时，让服务端自动换一个备用模型再试一次
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });
  // 记下模型为什么停下来，以及用了多少 token。输出被截断时 JSON 不完整，SDK 在 finalMessage() 里解析会直接抛错，
  // 那时已经拿不到 message 了，所以要在这里提前记下来，才能告诉用户真正的原因，也才能把这次的花费记上
  let stopReason: string | null = null;
  const billed = { model, inputTokens: 0, outputTokens: 0 };
  stream.on("streamEvent", (event) => {
    if (event.type === "message_start") {
      billed.model = event.message.model;
      billed.inputTokens = event.message.usage.input_tokens;
    }
    if (event.type === "message_delta") {
      stopReason = event.delta.stop_reason;
      billed.outputTokens = event.usage.output_tokens;
    }
  });
  let message;
  try {
    message = await stream.finalMessage();
  } catch (err) {
    await recordClaudeCall(billed); // 回答出了问题也已经花了钱，照样记上
    if (stopReason === "max_tokens") throw new AiError("AI 的回答太长被截断了，请重试");
    if (stopReason === "refusal") throw new AiError("AI 拒绝分析这份代码，可以换一个项目试试");
    if (err instanceof Error && err.message.startsWith("Failed to parse structured output")) {
      throw new AiError("AI 返回的内容格式不对，请重试");
    }
    throw err;
  }
  const usage: AiUsage = {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
  await recordClaudeCall({ model: message.model, ...usage });

  if (message.stop_reason === "refusal") {
    throw new AiError("AI 拒绝分析这份代码，可以换一个项目试试");
  }
  if (message.stop_reason === "max_tokens") {
    throw new AiError("AI 的回答太长被截断了，请重试");
  }
  if (message.parsed_output == null) {
    throw new AiError("AI 返回的内容格式不对，请重试");
  }
  return { data: message.parsed_output as z.infer<Schema>, usage, requestTokens };
}

// 记一笔花费（"设置"里显示累计花了多少）
function recordClaudeCall(call: { model: string; inputTokens: number; outputTokens: number }): Promise<void> {
  return recordCall({ provider: "anthropic", ...call, costUsd: costUsd(call.model, call.inputTokens, call.outputTokens) });
}

// 把 SDK 抛出的错误翻译成可以给用户看的一句话。详细原因只写在服务器日志里。
export function describeAiError(err: unknown): string {
  if (err instanceof AiError) return err.message;
  const compat = describeCompatError(err);
  if (compat) return compat;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return "API key 无效或没有权限。请点右上角的“设置”重新填一个";
  }
  if (err instanceof Anthropic.RateLimitError) return "AI 服务现在请求太多，请过一会儿再试";
  if (err instanceof Anthropic.APIConnectionError) return "连不上 AI 服务，请检查网络后重试";
  if (err instanceof Anthropic.APIError) {
    if (typeof err.status === "number" && err.status >= 500) return "AI 服务暂时出了问题，请稍后重试";
    return "AI 服务拒绝了这次请求，请稍后重试";
  }
  return "生成失败，请重试";
}
