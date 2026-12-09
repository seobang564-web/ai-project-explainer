// 调用 Claude 的统一入口。API key 只从后端环境变量（server/.env）读取，
// 不会出现在任何接口的返回值里，也不会进前端。
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

// 模型分工（见 README 第 2 节）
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

// README 约束：单次请求不超过 10 万 token。平时按 8 万来装，留出余量。
export const REQUEST_TOKEN_BUDGET = 80_000;
export const REQUEST_TOKEN_HARD_LIMIT = 100_000;

export function hasApiKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

let client: Anthropic | null = null;

// 第一次用到时才创建。SDK 会自己读取环境变量 ANTHROPIC_API_KEY。
export function getAnthropic(): Anthropic {
  client ??= new Anthropic();
  return client;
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
// 发送前先数 token，超过 10 万直接拒绝，保证不会违反 README 的约束。
export async function askJson<Schema extends z.ZodType>(
  options: AskOptions<Schema>,
): Promise<{ data: z.infer<Schema>; usage: AiUsage; requestTokens: number }> {
  const { model, system, user, schema, maxTokens, effort } = options;
  const requestTokens = options.knownTokens ?? (await countRequestTokens(model, system, user, schema));
  if (requestTokens > REQUEST_TOKEN_HARD_LIMIT) throw new RequestTooLargeError(requestTokens);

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
  // 记下模型为什么停下来。输出被截断时 JSON 不完整，SDK 在 finalMessage() 里解析会直接抛错，
  // 那时已经拿不到 message 了，所以要在这里提前记下来，才能告诉用户真正的原因
  let stopReason: string | null = null;
  stream.on("streamEvent", (event) => {
    if (event.type === "message_delta") stopReason = event.delta.stop_reason;
  });
  let message;
  try {
    message = await stream.finalMessage();
  } catch (err) {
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

// 把 SDK 抛出的错误翻译成可以给用户看的一句话。详细原因只写在服务器日志里。
export function describeAiError(err: unknown): string {
  if (err instanceof AiError) return err.message;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return "AI 服务的密钥无效或没有权限，请检查 server/.env 里的 ANTHROPIC_API_KEY";
  }
  if (err instanceof Anthropic.RateLimitError) return "AI 服务现在请求太多，请过一会儿再试";
  if (err instanceof Anthropic.APIConnectionError) return "连不上 AI 服务，请检查网络后重试";
  if (err instanceof Anthropic.APIError) {
    if (typeof err.status === "number" && err.status >= 500) return "AI 服务暂时出了问题，请稍后重试";
    return "AI 服务拒绝了这次请求，请稍后重试";
  }
  return "生成失败，请重试";
}
