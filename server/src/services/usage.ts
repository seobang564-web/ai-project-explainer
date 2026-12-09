// 每日用量限制（README 3.4）：每个用户每天能用多少次"分析"、多少次"对话"，防止 AI 额度被刷光。
//
// 分析（analysis）：让 AI 生成一份东西——全景图、功能清单、功能追踪、文件讲解、概念清单、出一组题、开一场答辩、布置一组任务。
// 对话（chat）：和 AI 一问一答——对代码提问、答辩里的每次回答、提交一次任务检查。
//
// 规则：
// - 读已经存下来的结果不算次数（同一个项目只分析一次，见 README 约束 5）。
// - 开始做的时候先占一次（pending），做完了记为 done，做失败了把这一次退回去（删掉记录）。
// - 按服务器本地时间的 0 点清零。
import { prisma } from "../lib/prisma";

export type UsageKind = "analysis" | "chat";

// 上限数值可以在 server/.env 里改（README 第 7 节"待确定"的那一项）
function readLimit(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isInteger(raw) && raw >= 0 ? raw : fallback;
}

export function dailyLimits(): Record<UsageKind, number> {
  return {
    analysis: readLimit("DAILY_ANALYSIS_LIMIT", 20),
    chat: readLimit("DAILY_CHAT_LIMIT", 60),
  };
}

// 服务器本地日期，例如 "2026-12-09"
function dayKey(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// 下一次清零的时间：明天本地 0 点
function nextReset(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

const KIND_NAMES: Record<UsageKind, string> = { analysis: "分析", chat: "对话" };

// 次数用完时给用户看的一句话
export function limitMessage(kind: UsageKind): string {
  const max = dailyLimits()[kind];
  return `今天的${KIND_NAMES[kind]}次数（${max} 次）已经用完了，明天 0 点恢复。已经生成好的内容仍然可以看。`;
}

// 同一个用户的"数一数 + 记一笔"要排队做，否则两个请求同时到达时可能都以为还有名额。
// 服务器只有一个进程，所以在内存里排队就够了。
const queues = new Map<string, Promise<unknown>>();

function inQueue<T>(userId: string, work: () => Promise<T>): Promise<T> {
  const previous = queues.get(userId) ?? Promise.resolve();
  const next = previous.then(work, work);
  const settled = next.catch(() => undefined);
  queues.set(userId, settled);
  void settled.then(() => {
    if (queues.get(userId) === settled) queues.delete(userId);
  });
  return next;
}

// 一次"可能要用掉一次额度"的操作。各个功能在真正要调用 AI 的那一刻才 reserve()，
// 所以读缓存、重复点击都不会扣次数。
export class UsageGate {
  private eventId: string | null = null;
  private readonly userId: string;
  private readonly projectId: string | null;
  readonly kind: UsageKind;
  readonly action: string;

  constructor(userId: string, kind: UsageKind, action: string, projectId: string | null) {
    this.userId = userId;
    this.kind = kind;
    this.action = action;
    this.projectId = projectId;
  }

  // 占一次。今天的次数已经用完时返回 false
  reserve(): Promise<boolean> {
    if (this.eventId) return Promise.resolve(true);
    return inQueue(this.userId, async () => {
      const day = dayKey(new Date());
      const used = await prisma.usageEvent.count({ where: { userId: this.userId, kind: this.kind, day } });
      if (used >= dailyLimits()[this.kind]) return false;
      const event = await prisma.usageEvent.create({
        data: { userId: this.userId, kind: this.kind, action: this.action, projectId: this.projectId, day },
        select: { id: true },
      });
      this.eventId = event.id;
      return true;
    });
  }

  // 做完了：这一次算数
  async commit(): Promise<void> {
    if (!this.eventId) return;
    await prisma.usageEvent.updateMany({ where: { id: this.eventId }, data: { status: "done" } }).catch(() => undefined);
  }

  // 没做成（失败了，或者发现别的请求已经在做了）：把这一次退回去
  async refund(): Promise<void> {
    if (!this.eventId) return;
    const id = this.eventId;
    this.eventId = null;
    await prisma.usageEvent.deleteMany({ where: { id } }).catch(() => undefined);
  }
}

// 今天用了多少、上限多少、什么时候清零（给顶栏显示）
export async function getUsage(userId: string) {
  const now = new Date();
  const day = dayKey(now);
  const groups = await prisma.usageEvent.groupBy({ by: ["kind"], where: { userId, day }, _count: { _all: true } });
  const used = (kind: UsageKind) => groups.find((g) => g.kind === kind)?._count._all ?? 0;
  const limits = dailyLimits();
  return {
    day,
    resetAt: nextReset(now),
    analysis: { used: used("analysis"), max: limits.analysis },
    chat: { used: used("chat"), max: limits.chat },
  };
}

// 服务器启动时调用：上次服务器停掉时还没做完的操作，把占的次数退回去
export async function clearInterruptedUsage(): Promise<void> {
  await prisma.usageEvent.deleteMany({ where: { status: "pending" } });
}

// 各个"开始生成"函数的结果：started 刚启动 / exists 已经有了或正在做 / limit 今天的次数用完了
export type StartResult = "started" | "exists" | "limit";
