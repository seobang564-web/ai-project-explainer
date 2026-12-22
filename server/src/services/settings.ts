// 本机设置：用哪家 AI，以及各家的 key、模型、价格。
// 都存在本机数据库的 Setting 表里（数据库文件不进仓库），只有后端读；给前端的 key 只有"有没有、从哪来、末四位"。
import { z } from "zod";
import { checkApiKey, currentApiKey, hasApiKey, setSavedApiKey } from "../lib/anthropic";
import { checkCompatConfig } from "../lib/openaiCompat";
import { prisma } from "../lib/prisma";
import {
  PRESETS,
  PROVIDER_IDS,
  providerState,
  setProviderState,
  type CompatConfig,
  type CompatProviderId,
  type ProviderState,
} from "../lib/providers";

const API_KEY = "anthropicApiKey";
const PROVIDER_KEY = "aiProvider"; // 用哪家，以及别家的设置（JSON）

// 可以直接告诉使用者的错误
export class SettingsError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// 服务器启动时调用：把上次在"设置"里存的 key 和服务商设置读进内存
export async function loadSavedApiKey(): Promise<void> {
  const [row, providerRow] = await Promise.all([
    prisma.setting.findUnique({ where: { key: API_KEY } }),
    prisma.setting.findUnique({ where: { key: PROVIDER_KEY } }),
  ]);
  setSavedApiKey(row?.value ?? null);
  if (providerRow) {
    try {
      setProviderState(JSON.parse(providerRow.value) as ProviderState);
    } catch {
      console.error("读取服务商设置失败，先用 Claude");
    }
  }
}

function keyHint(key: string): string | null {
  return key.length >= 12 ? key.slice(-4) : null; // 末四位，方便认出是哪个 key
}

// Claude 的 key 的状态
function claudeKeyStatus() {
  const current = currentApiKey();
  if (!current) return { configured: false as const, source: null, hint: null };
  return {
    configured: true as const,
    source: current.source, // "app" 在设置里填的 / "env" 来自 server/.env
    hint: keyHint(current.key),
  };
}

// 给前端看的状态：现在用哪家、能不能用了。绝不返回完整的 key
export function apiKeyStatus() {
  const { active } = providerState();
  const claude = claudeKeyStatus();
  const compat = active === "anthropic" ? null : providerState().configs[active];
  return {
    provider: active,
    providerName: PRESETS[active].name,
    configured: hasApiKey(),
    // 下面三项说的是现在这家的 key
    source: compat ? (compat.apiKey ? ("app" as const) : null) : claude.source,
    hint: compat ? keyHint(compat.apiKey) : claude.hint,
    claude, // Claude 的 key 单独再给一份，设置里的 Claude 那一栏用
  };
}

// 各家的预设和已经保存的设置（不含 key 本身）
export function providerSettings() {
  const state = providerState();
  return {
    active: state.active,
    presets: PROVIDER_IDS.map((id) => {
      const { tokenParam: _t, sendEffort: _s, extraBody: _e, ...rest } = PRESETS[id];
      return rest;
    }),
    saved: Object.fromEntries(
      Object.entries(state.configs).map(([id, c]) => {
        const { apiKey, ...rest } = c;
        return [id, { ...rest, hasKey: apiKey !== "", keyHint: keyHint(apiKey) }];
      }),
    ),
  };
}

async function persistProviderState(next: ProviderState): Promise<void> {
  const value = JSON.stringify(next);
  await prisma.setting.upsert({ where: { key: PROVIDER_KEY }, create: { key: PROVIDER_KEY, value }, update: { value } });
  setProviderState(next);
}

const priceSchema = z.object({ input: z.number().min(0).max(1000), output: z.number().min(0).max(1000) }).nullable();

export const providerInputSchema = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("anthropic") }),
  z.object({
    provider: z.enum(PROVIDER_IDS.filter((id) => id !== "anthropic") as [CompatProviderId, ...CompatProviderId[]]),
    baseUrl: z.string().trim().max(500),
    apiKey: z.string().trim().max(1000).optional(), // 不填就用之前保存的
    strongModel: z.string().trim().max(200),
    fastModel: z.string().trim().max(200),
    prices: z.object({ strong: priceSchema, fast: priceSchema }),
  }),
]);

// 切换服务商。换成别家时先检测这套设置能不能用，能用才保存
export async function saveProvider(input: z.infer<typeof providerInputSchema>): Promise<void> {
  const state = providerState();
  if (input.provider === "anthropic") {
    await persistProviderState({ ...state, active: "anthropic" });
    return;
  }
  const preset = PRESETS[input.provider];
  let url: URL;
  try {
    url = new URL(input.baseUrl);
  } catch {
    throw new SettingsError(400, "地址格式不对，应该像 https://api.example.com/v1 这样");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new SettingsError(400, "地址要以 http:// 或 https:// 开头");
  if (!input.strongModel || !input.fastModel) throw new SettingsError(400, "请填上两个模型的名字（可以填同一个）");
  const apiKey = input.apiKey || state.configs[input.provider]?.apiKey || "";
  if (/\s/.test(apiKey)) throw new SettingsError(400, "key 里不应该有空格");
  if (preset.needsKey && !apiKey) throw new SettingsError(400, "请粘贴这家服务的 API key");

  const config: CompatConfig = {
    provider: input.provider,
    baseUrl: input.baseUrl.replace(/\/+$/, ""),
    apiKey,
    strongModel: input.strongModel,
    fastModel: input.fastModel,
    prices: input.prices,
  };
  const problem = await checkCompatConfig(config);
  if (problem) throw new SettingsError(400, problem);
  await persistProviderState({ active: input.provider, configs: { ...state.configs, [input.provider]: config } });
}

// 保存一个新的 key。先检测能不能用，能用才存
export async function saveApiKey(raw: string): Promise<void> {
  const key = raw.trim();
  if (key.length < 20 || key.length > 400 || /\s/.test(key)) {
    throw new SettingsError(400, "这看起来不像一个 API key。它一般以 sk-ant- 开头，中间没有空格");
  }
  const problem = await checkApiKey(key);
  if (problem) throw new SettingsError(400, problem);
  await prisma.setting.upsert({ where: { key: API_KEY }, create: { key: API_KEY, value: key }, update: { value: key } });
  setSavedApiKey(key);
  // 填了 Claude 的 key，就是要用 Claude
  if (providerState().active !== "anthropic") await persistProviderState({ ...providerState(), active: "anthropic" });
}

// 清除在"设置"里存的 key（server/.env 里的不受影响）
export async function clearApiKey(): Promise<void> {
  await prisma.setting.deleteMany({ where: { key: API_KEY } });
  setSavedApiKey(null);
}

// 检测 Claude 的 key 能不能用（别家的设置在保存时检测）
export async function testCurrentApiKey(): Promise<void> {
  const current = currentApiKey();
  if (!current) throw new SettingsError(400, "还没有填 API key");
  const problem = await checkApiKey(current.key);
  if (problem) throw new SettingsError(400, problem);
}

// 累计花了多少钱（从开始记录那天算起），以及这个月花了多少（按这台电脑的时间算月份）
export async function spendingSummary() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [all, month, unpriced] = await Promise.all([
    prisma.aiCall.aggregate({ _sum: { costMicros: true }, _count: true, _min: { createdAt: true } }),
    prisma.aiCall.aggregate({ _sum: { costMicros: true }, where: { createdAt: { gte: monthStart } } }),
    prisma.aiCall.count({ where: { priced: false } }),
  ]);
  return {
    totalUsd: (all._sum.costMicros ?? 0) / 1_000_000,
    monthUsd: (month._sum.costMicros ?? 0) / 1_000_000,
    calls: all._count,
    unpricedCalls: unpriced, // 没填价格的服务调用的次数，没算进金额里
    since: all._min.createdAt?.toISOString() ?? null, // 第一笔记录的时间；还没花过钱时为空
  };
}
