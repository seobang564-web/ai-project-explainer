// 本机设置。目前只有一项：使用者自己的 Claude API key。
// key 存在本机数据库的 Setting 表里（数据库文件不进仓库），只有后端读；给前端的只有"有没有、从哪来、末四位"。
import { checkApiKey, currentApiKey, setSavedApiKey } from "../lib/anthropic";
import { prisma } from "../lib/prisma";

const API_KEY = "anthropicApiKey";

// 可以直接告诉使用者的错误
export class SettingsError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// 服务器启动时调用：把上次在"设置"里存的 key 读进内存
export async function loadSavedApiKey(): Promise<void> {
  const row = await prisma.setting.findUnique({ where: { key: API_KEY } });
  setSavedApiKey(row?.value ?? null);
}

// 给前端看的状态。绝不返回完整的 key
export function apiKeyStatus() {
  const current = currentApiKey();
  if (!current) return { configured: false as const, source: null, hint: null };
  return {
    configured: true as const,
    source: current.source, // "app" 在设置里填的 / "env" 来自 server/.env
    hint: current.key.length >= 12 ? current.key.slice(-4) : null, // 末四位，方便认出是哪个 key
  };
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
}

// 清除在"设置"里存的 key（server/.env 里的不受影响）
export async function clearApiKey(): Promise<void> {
  await prisma.setting.deleteMany({ where: { key: API_KEY } });
  setSavedApiKey(null);
}

// 检测现在用的这个 key 能不能用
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
  const [all, month] = await Promise.all([
    prisma.aiCall.aggregate({ _sum: { costMicros: true }, _count: true, _min: { createdAt: true } }),
    prisma.aiCall.aggregate({ _sum: { costMicros: true }, where: { createdAt: { gte: monthStart } } }),
  ]);
  return {
    totalUsd: (all._sum.costMicros ?? 0) / 1_000_000,
    monthUsd: (month._sum.costMicros ?? 0) / 1_000_000,
    calls: all._count,
    since: all._min.createdAt?.toISOString() ?? null, // 第一笔记录的时间；还没花过钱时为空
  };
}
