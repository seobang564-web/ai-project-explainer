// 登录凭证：登录成功后签发一个 JWT，放在浏览器的 cookie 里，有效期 7 天。
//
// cookie 设了 HttpOnly（页面里的脚本读不到它）和 SameSite=Strict（别的网站发起的请求不会带上它）。
// 凭证里只有用户 id 和一个版本号；改密码时版本号加 1，之前发出去的凭证就全部失效。
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { derivedKey } from "./mode";

const COOKIE = "session";
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export interface SessionPayload {
  userId: string;
  tokenVersion: number;
}

export function signSession(payload: SessionPayload): string {
  return jwt.sign({ sub: payload.userId, v: payload.tokenVersion }, derivedKey("session"), {
    algorithm: "HS256",
    expiresIn: MAX_AGE_SECONDS,
  });
}

// 凭证无效或过期时返回 null
export function readSession(req: Request): SessionPayload | null {
  const token = cookieValue(req.headers.cookie, COOKIE);
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, derivedKey("session"), { algorithms: ["HS256"] });
    if (typeof decoded === "string" || typeof decoded.sub !== "string" || typeof decoded.v !== "number") return null;
    return { userId: decoded.sub, tokenVersion: decoded.v };
  } catch {
    return null;
  }
}

function cookieValue(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq !== -1 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

// 经过 HTTPS 访问时（服务器上由 Nginx 转发并标明），cookie 加上 Secure，只在加密连接里发送
function cookieOptions(req: Request) {
  return { httpOnly: true, sameSite: "strict" as const, secure: req.secure, path: "/" };
}

export function setSessionCookie(req: Request, res: Response, payload: SessionPayload): void {
  res.cookie(COOKIE, signSession(payload), { ...cookieOptions(req), maxAge: MAX_AGE_SECONDS * 1000 });
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(COOKIE, cookieOptions(req));
}
