// 简单的次数限制，记在内存里（服务器重启后清零）。用来挡住反复试密码、批量注册。
// 用法：先 retryAfterSeconds(key) 看是不是已经超了，没超再做事，然后用 hit(key) 记一次。
interface Window {
  count: number;
  resetAt: number; // 这一轮从什么时候起重新计数（毫秒时间戳）
}

const windows = new Map<string, Window>();

export interface Limit {
  max: number; // 一轮里最多几次
  windowMs: number; // 一轮多长
}

// 已经超过次数时，返回还要等多少秒；没超过返回 0
export function retryAfterSeconds(key: string, limit: Limit): number {
  const w = windows.get(key);
  const now = Date.now();
  if (!w || w.resetAt <= now) return 0;
  return w.count >= limit.max ? Math.ceil((w.resetAt - now) / 1000) : 0;
}

export function hit(key: string, limit: Limit): void {
  const now = Date.now();
  const w = windows.get(key);
  if (!w || w.resetAt <= now) {
    if (windows.size > 50_000) prune(now); // 防止被大量不同的 key 撑爆内存
    windows.set(key, { count: 1, resetAt: now + limit.windowMs });
  } else {
    w.count++;
  }
}

export function reset(key: string): void {
  windows.delete(key);
}

function prune(now: number): void {
  for (const [key, w] of windows) if (w.resetAt <= now) windows.delete(key);
  if (windows.size > 50_000) windows.clear(); // 还是太多：全部清掉，总比内存耗尽好
}
