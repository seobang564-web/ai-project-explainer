// 记一笔花费（"设置"里显示累计花了多少），记在发出这次请求的用户名下。记账失败不影响生成本身
import { prisma } from "./prisma";
import type { ProviderId } from "./providers";
import { currentUserId } from "./userContext";

export async function recordCall(call: {
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null; // null：这家服务没填价格，算不出金额
}): Promise<void> {
  if (call.inputTokens === 0 && call.outputTokens === 0) return; // 请求没真正发出去，没有花钱
  try {
    await prisma.aiCall.create({
      data: {
        userId: currentUserId(),
        provider: call.provider,
        model: call.model,
        inputTokens: call.inputTokens,
        outputTokens: call.outputTokens,
        costMicros: Math.round((call.costUsd ?? 0) * 1_000_000),
        priced: call.costUsd !== null,
      },
    });
  } catch (err) {
    console.error("记录花费失败", err);
  }
}
