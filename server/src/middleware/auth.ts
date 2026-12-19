// 弄清"这次请求是谁发的"，并让后面的代码都在这个用户的上下文里运行（见 lib/userContext.ts）。
//   本机模式：不用登录，一律是本机用户。
//   登录模式：从 cookie 里的登录凭证认出用户；没登录或凭证失效的返回 401。
import type { NextFunction, Request, Response } from "express";
import { LOCAL_USER_ID, LOGIN_REQUIRED } from "../lib/mode";
import { prisma } from "../lib/prisma";
import { readSession } from "../lib/session";
import { runAsUser } from "../lib/userContext";
import { ensureUserAi } from "../services/settings";

// 在 req 上记下当前用户的 id
declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

// 凭证对应的用户；没登录、凭证过期、改过密码、账号已经不存在时返回 null
export async function sessionUser(req: Request): Promise<{ id: string; email: string } | null> {
  const session = readSession(req);
  if (!session || session.userId === LOCAL_USER_ID) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, tokenVersion: true },
  });
  if (!user || user.tokenVersion !== session.tokenVersion) return null;
  return { id: user.id, email: user.email };
}

export async function requireUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  let userId = LOCAL_USER_ID;
  if (LOGIN_REQUIRED) {
    const user = await sessionUser(req);
    if (!user) {
      res.status(401).json({ error: "请先登录" });
      return;
    }
    userId = user.id;
  }
  req.userId = userId;
  await ensureUserAi(userId); // 这个用户的 AI 设置（key 等）读进内存，后面的代码可以直接用
  runAsUser(userId, next);
}
