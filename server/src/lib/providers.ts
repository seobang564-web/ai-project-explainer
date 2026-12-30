// 用哪家 AI。默认是 Claude；也可以换成用 OpenAI 接口格式的服务（OpenAI、DeepSeek、通义千问、Kimi、本机的 Ollama 等）。
//
// 每个用户各有一份设置，同一时间只用一家。每家的设置（地址、key、模型、价格）分开保存在数据库的 Setting 表里
// （见 services/settings.ts），换来换去不会丢。这个文件的下半部分是这些设置在内存里的那一份。
import { LOGIN_REQUIRED } from "./mode";
import { currentUserId } from "./userContext";

export const PROVIDER_IDS = ["anthropic", "openai", "deepseek", "qwen", "kimi", "ollama", "custom"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export type CompatProviderId = Exclude<ProviderId, "anthropic">;

// 美元 / 每百万 token
export interface Price {
  input: number;
  output: number;
}

// 每个功能用"强模型"还是"快模型"。Claude 下分别是 Sonnet 和 Haiku（见 lib/anthropic.ts 的 MODELS）
export type Tier = "strong" | "fast";

export interface Preset {
  id: ProviderId;
  name: string;
  baseUrl: string;
  strongModel: string;
  fastModel: string;
  prices: { strong: Price | null; fast: Price | null }; // null：不知道价格，只显示 token 数
  needsKey: boolean;
  // 发请求时的细节差异
  tokenParam: "max_tokens" | "max_completion_tokens"; // OpenAI 的推理模型只认后一个
  sendEffort: boolean; // 是否把"思考多深"传给 reasoning_effort（只有 OpenAI 认）
  extraBody?: Record<string, unknown>;
  altBaseUrls?: string[]; // 这一家的其他官方地址（比如中国站）。登录模式下地址只能从 baseUrl 和这里面选
  keyUrl: string | null; // 在哪里创建 key
  note: string; // 显示在设置里的一句说明
}

// 预设值。地址、模型名、价格是 2026-12-13 从各家官方文档核对的；没能从官网核对的价格留空（null），
// 使用者可以在设置里自己填。改预设只改这里。
export const PRESETS: Record<ProviderId, Preset> = {
  anthropic: {
    id: "anthropic",
    name: "Claude",
    baseUrl: "https://api.anthropic.com",
    strongModel: "claude-sonnet-5-5",
    fastModel: "claude-haiku-5-5",
    prices: { strong: { input: 2, output: 10 }, fast: { input: 0.1, output: 0.5 } },
    needsKey: true,
    tokenParam: "max_tokens",
    sendEffort: false,
    keyUrl: "https://platform.claude.com/",
    note: "推荐。这个工具的提示词是按 Claude 调的，讲解质量最稳定。",
  },
  // https://developers.openai.com/api/docs/pricing
  openai: {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    strongModel: "gpt-5.6-terra",
    fastModel: "gpt-5.6-luna",
    prices: { strong: { input: 2, output: 12 }, fast: { input: 0.2, output: 1.2 } },
    needsKey: true,
    tokenParam: "max_completion_tokens",
    sendEffort: true,
    keyUrl: "https://platform.openai.com/api-keys",
    note: "GPT 系列模型。",
  },
  // https://api-docs.deepseek.com/quick_start/pricing （按高峰时段的价格算；非高峰时段半价，实际会更便宜）
  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com",
    strongModel: "deepseek-v4-pro",
    fastModel: "deepseek-flash",
    prices: { strong: { input: 1.32, output: 3.96 }, fast: { input: 0.3, output: 1.2 } },
    needsKey: true,
    tokenParam: "max_tokens",
    sendEffort: false,
    keyUrl: "https://platform.deepseek.com/api_keys",
    note: "价格按高峰时段算，非高峰时段半价。",
  },
  // https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope
  qwen: {
    id: "qwen",
    name: "通义千问",
    baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    strongModel: "qwen3.7-plus",
    fastModel: "qwen3.8-flash",
    prices: { strong: null, fast: null },
    needsKey: true,
    tokenParam: "max_tokens",
    sendEffort: false,
    // 千问的部分模型只有在不思考的模式下才能保证返回 JSON
    extraBody: { enable_thinking: false },
    altBaseUrls: ["https://dashscope.aliyuncs.com/compatible-mode/v1"],
    keyUrl: null,
    note: "阿里云百炼。默认是国际站地址；用中国站的 key 要把地址改成 https://dashscope.aliyuncs.com/compatible-mode/v1。价格请到百炼控制台查后填上。",
  },
  kimi: {
    id: "kimi",
    name: "Kimi",
    baseUrl: "https://api.moonshot.ai/v1",
    strongModel: "kimi-k2.6",
    fastModel: "kimi-k2.6",
    prices: { strong: null, fast: null },
    needsKey: true,
    tokenParam: "max_tokens",
    sendEffort: false,
    altBaseUrls: ["https://api.moonshot.cn/v1"],
    keyUrl: null,
    note: "月之暗面。默认是国际站地址；用中国站的 key 要把地址改成 https://api.moonshot.cn/v1。模型名和价格请以 Kimi 开放平台为准。",
  },
  ollama: {
    id: "ollama",
    name: "Ollama（本机）",
    baseUrl: "http://127.0.0.1:11434/v1",
    strongModel: "",
    fastModel: "",
    prices: { strong: { input: 0, output: 0 }, fast: { input: 0, output: 0 } },
    needsKey: false,
    tokenParam: "max_tokens",
    sendEffort: false,
    keyUrl: null,
    note: "在你自己的电脑上跑开源模型，不花钱，代码也不会发出去。要先装好 Ollama 并下载模型（ollama pull 模型名）。小模型讲得会比较浅，也更容易返回格式不对的内容。",
  },
  custom: {
    id: "custom",
    name: "自定义",
    baseUrl: "",
    strongModel: "",
    fastModel: "",
    prices: { strong: null, fast: null },
    needsKey: false,
    tokenParam: "max_tokens",
    sendEffort: false,
    keyUrl: null,
    note: "任何兼容 OpenAI 接口格式（/chat/completions）的服务，比如各种中转站、OpenRouter、本机的 LM Studio。",
  },
};

// 一家 OpenAI 格式服务的设置
export interface CompatConfig {
  provider: CompatProviderId;
  baseUrl: string;
  apiKey: string; // 不需要 key 的服务（比如 Ollama）为空字符串
  strongModel: string;
  fastModel: string;
  prices: { strong: Price | null; fast: Price | null };
}

export interface ProviderState {
  active: ProviderId;
  configs: Partial<Record<CompatProviderId, CompatConfig>>;
}

// 登录模式下不能用的两家：它们的地址由使用者自己填，放在公网上等于让任何注册的人指挥服务器去访问任意地址
// （包括服务器自己和内网）。本机模式下没有这个问题。
const LOCAL_ONLY_PROVIDERS: ProviderId[] = ["ollama", "custom"];

export function providerAllowed(id: ProviderId): boolean {
  return !LOGIN_REQUIRED || !LOCAL_ONLY_PROVIDERS.includes(id);
}

// 这一家允许填哪些地址。本机模式不限制（返回 null）
export function allowedBaseUrls(id: CompatProviderId): string[] | null {
  if (!LOGIN_REQUIRED) return null;
  return [PRESETS[id].baseUrl, ...(PRESETS[id].altBaseUrls ?? [])];
}

// ---------- 每个用户的 AI 设置（内存里的那一份） ----------

// 一个用户的 AI 设置：在"设置"里填的 Claude key，以及用哪家、别家各自的设置
export interface UserAi {
  claudeKey: string | null;
  provider: ProviderState;
}

// 用户第一次发请求时从数据库读进来（services/settings.ts 的 ensureUserAi），之后保存设置时同步更新
const loaded = new Map<string, UserAi>();

export function userAiLoaded(userId: string): boolean {
  return loaded.has(userId);
}

export function setUserAi(userId: string, ai: UserAi): void {
  loaded.set(userId, ai);
}

// 发出这次请求的用户的设置。没有读进来过就报错，绝不退回到别人的设置
export function myAi(): UserAi {
  const ai = loaded.get(currentUserId());
  if (!ai) throw new Error("这个用户的 AI 设置还没有读进来");
  return ai;
}

export function providerState(): ProviderState {
  return myAi().provider;
}

export function setProviderState(next: ProviderState): void {
  myAi().provider = next;
}

export function activeProvider(): ProviderId {
  return providerState().active;
}

// 现在用的如果是 OpenAI 格式的服务，返回它的设置；用 Claude 时返回 null
export function activeCompatConfig(): CompatConfig | null {
  const state = providerState();
  if (state.active === "anthropic") return null;
  return state.configs[state.active] ?? null;
}

// lib/anthropic.ts 里每个功能写的是 Claude 的模型名，换成别家时按它属于哪一档来选模型
export function tierOf(claudeModel: string): Tier {
  return claudeModel.includes("haiku") ? "fast" : "strong";
}

export function compatModel(config: CompatConfig, tier: Tier): string {
  return tier === "fast" ? config.fastModel : config.strongModel;
}
