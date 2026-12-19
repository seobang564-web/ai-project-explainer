// 调用 OpenAI 接口格式的服务（OpenAI、DeepSeek、通义千问、Kimi、Ollama 等），用 OpenAI 官方的 SDK。
//
// 和 Claude 的差别（lib/anthropic.ts 里统一处理，调用方不用管）：
//   - 大多数服务只能保证"返回 JSON"，不能保证 JSON 的结构。所以把要求的结构（JSON Schema）写进提示词，
//     收到后用同一个 zod 结构检查一遍，不对就重新问一次。
//   - 没有官方的计 token 接口，发送前按字数估算。
//   - 没有"拒绝回答时自动换备用模型"。
import OpenAI from "openai";
import { z } from "zod";
import { compatCostUsd } from "./pricing";
import { compatModel, PRESETS, type CompatConfig, type Tier } from "./providers";
import { recordCall } from "./spending";

// 可以直接显示给用户看的错误。和 lib/anthropic.ts 的 AiError 是同一个意思，放在这里是为了避免两个文件互相引用
export class CompatAiError extends Error {}

// 每套设置对应一个客户端（不同用户的设置是不同的对象，不会串）。设置被替换后，旧的客户端会自动被回收
const clients = new WeakMap<CompatConfig, OpenAI>();

function clientFor(config: CompatConfig, options?: { timeout?: number; maxRetries?: number }): OpenAI {
  if (options) return new OpenAI({ apiKey: config.apiKey || "not-needed", baseURL: config.baseUrl, ...options });
  let client = clients.get(config);
  if (!client) {
    // 生成全景图这类请求可能要好几分钟
    client = new OpenAI({ apiKey: config.apiKey || "not-needed", baseURL: config.baseUrl, timeout: 15 * 60_000, maxRetries: 2 });
    clients.set(config, client);
  }
  return client;
}

// 把 zod 结构写成提示词里的一段说明
function formatInstruction(schema: z.ZodType): string {
  const jsonSchema = z.toJSONSchema(schema, { unrepresentable: "any" });
  return [
    "## 输出格式",
    "只输出一个 JSON 对象，不要输出任何其他文字，也不要用 ``` 包起来。",
    "这个 JSON 必须符合下面的 JSON Schema：字段名、类型、必填字段、枚举值都要完全一致，不要多出别的字段。",
    JSON.stringify(jsonSchema),
  ].join("\n");
}

// 从回答里取出 JSON。有的模型还是会包上 ``` 或者在前后加几句话
function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

type Body = Record<string, unknown>;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

interface CompatAsk<Schema extends z.ZodType> {
  config: CompatConfig;
  tier: Tier;
  system: string;
  user: string;
  schema: Schema;
  maxTokens: number;
  effort: "low" | "medium" | "high";
}

export async function askJsonCompat<Schema extends z.ZodType>(
  options: CompatAsk<Schema>,
): Promise<{ data: z.infer<Schema>; usage: { inputTokens: number; outputTokens: number } }> {
  const { config, tier, schema, maxTokens, effort } = options;
  const preset = PRESETS[config.provider];
  const model = compatModel(config, tier);
  const client = clientFor(config);

  let tokenParam: string = preset.tokenParam;
  let useJsonMode = true;
  const usage = { inputTokens: 0, outputTokens: 0 };
  const system = `${options.system}\n\n${formatInstruction(schema)}`;

  // 第一次格式不对时再问一次；参数不被接受时换个写法重发（不算次数）
  for (let attempt = 0, tries = 0; attempt < 2 && tries < 5; tries++) {
    const body: Body = {
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: options.user },
      ],
      [tokenParam]: maxTokens,
      ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
      ...(preset.sendEffort ? { reasoning_effort: effort } : {}),
      ...preset.extraBody,
    };

    let res: OpenAI.Chat.Completions.ChatCompletion;
    try {
      res = (await client.chat.completions.create(
        body as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
      )) as OpenAI.Chat.Completions.ChatCompletion;
    } catch (err) {
      // 有的服务只认 max_completion_tokens（OpenAI 的推理模型），有的不支持 JSON 模式。换个写法再试
      if (err instanceof OpenAI.BadRequestError) {
        const text = errorText(err);
        if (tokenParam === "max_tokens" && text.includes("max_completion_tokens")) {
          tokenParam = "max_completion_tokens";
          continue;
        }
        if (useJsonMode && text.includes("response_format")) {
          useJsonMode = false;
          continue;
        }
      }
      throw err;
    }

    const inputTokens = res.usage?.prompt_tokens ?? 0;
    const outputTokens = res.usage?.completion_tokens ?? 0;
    usage.inputTokens += inputTokens;
    usage.outputTokens += outputTokens;
    await recordCall({
      provider: config.provider,
      model: res.model || model,
      inputTokens,
      outputTokens,
      costUsd: compatCostUsd(config.prices[tier], inputTokens, outputTokens),
    });

    const choice = res.choices[0];
    if (choice?.finish_reason === "length") throw new CompatAiError("AI 的回答太长被截断了，请重试");
    if (choice?.finish_reason === "content_filter") throw new CompatAiError("AI 拒绝分析这份代码，可以换一个项目试试");

    const parsed = schema.safeParse(extractJson(choice?.message?.content ?? ""));
    if (parsed.success) return { data: parsed.data as z.infer<Schema>, usage };
    console.warn(`${config.provider} ${model} 返回的 JSON 结构不对（第 ${attempt + 1} 次）`, parsed.error.issues.slice(0, 3));
    attempt++;
  }
  throw new CompatAiError("AI 返回的内容格式不对，请重试。如果一直这样，可以在“设置”里换一个更强的模型");
}

// 检测一套设置能不能用：用每个模型各发一个很短的请求（会花一点点钱，不到一分钱）。
// 能用返回 null，不能用返回可以给使用者看的原因
export async function checkCompatConfig(config: CompatConfig): Promise<string | null> {
  const preset = PRESETS[config.provider];
  const client = clientFor(config, { timeout: 60_000, maxRetries: 1 });
  for (const model of new Set([config.strongModel, config.fastModel])) {
    try {
      await client.chat.completions.create({
        model,
        messages: [{ role: "user", content: "回复 ok" }],
        [preset.tokenParam]: 200,
        ...preset.extraBody,
      } as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming);
    } catch (err) {
      if (err instanceof OpenAI.AuthenticationError) return "这个 key 无效。请确认复制完整，并且和地址是同一家（同一个地区）的";
      if (err instanceof OpenAI.PermissionDeniedError) return `这个 key 没有权限使用模型 ${model}`;
      if (err instanceof OpenAI.NotFoundError) return `找不到模型 ${model}，或者地址不对。请核对模型名和地址`;
      if (err instanceof OpenAI.APIConnectionError) return `连不上 ${config.baseUrl}。请检查地址和网络${config.provider === "ollama" ? "，并确认 Ollama 已经打开" : ""}`;
      if (err instanceof OpenAI.RateLimitError) return "服务商说请求太多或者余额不足，请到它的控制台看看";
      if (err instanceof OpenAI.BadRequestError) {
        // max_completion_tokens 的问题在正式调用时会自动处理，这里不算失败
        if (errorText(err).includes("max_completion_tokens")) continue;
        return `服务商拒绝了这个请求：${errorText(err).slice(0, 200)}`;
      }
      if (err instanceof OpenAI.APIError) return `检测失败：${errorText(err).slice(0, 200)}`;
      return "检测失败，请稍后再试";
    }
  }
  return null;
}

// 把 SDK 抛出的错误翻译成一句话；不是这个 SDK 的错误时返回 null
export function describeCompatError(err: unknown): string | null {
  if (err instanceof CompatAiError) return err.message;
  if (err instanceof OpenAI.AuthenticationError || err instanceof OpenAI.PermissionDeniedError) {
    return "API key 无效或没有权限。请点右上角的“设置”检查";
  }
  if (err instanceof OpenAI.NotFoundError) return "找不到设置里填的模型，请点右上角的“设置”核对模型名和地址";
  if (err instanceof OpenAI.RateLimitError) return "AI 服务说请求太多或者余额不足，请过一会儿再试";
  if (err instanceof OpenAI.APIConnectionError) return "连不上 AI 服务，请检查网络和设置里的地址";
  if (err instanceof OpenAI.APIError) {
    if (typeof err.status === "number" && err.status >= 500) return "AI 服务暂时出了问题，请稍后重试";
    return "AI 服务拒绝了这次请求，请稍后重试";
  }
  return null;
}
