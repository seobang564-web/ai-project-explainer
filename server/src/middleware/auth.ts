import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "../lib/jwt";

// 在 req 上挂载当前登录用户的 id
declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "未登录" });
    return;
  }
  try {
    const payload = verifyToken(header.slice("Bearer ".length));
    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ error: "登录已失效，请重新登录" });
  }
}
