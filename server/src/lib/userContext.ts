// "这次请求是谁发的"。
//
// 每个请求通过登录检查之后（middleware/auth.ts），后面的代码都在这个用户的"上下文"里运行，
// 包括请求返回之后还在后台继续跑的生成任务。调用 AI、记花费的地方用 currentUserId() 知道该用谁的 key、记在谁名下，
// 不需要把用户 id 一层层传下去。
//
// 没有上下文时 currentUserId() 直接报错，而不是退回到某个默认用户：宁可这次失败，也不能用错别人的 key。
import { AsyncLocalStorage } from "node:async_hooks";

const storage = new AsyncLocalStorage<{ userId: string }>();

export function runAsUser<T>(userId: string, fn: () => T): T {
  return storage.run({ userId }, fn);
}

export function currentUserId(): string {
  const store = storage.getStore();
  if (!store) throw new Error("这段代码不在任何用户的请求里运行，不知道该用谁的设置");
  return store.userId;
}
