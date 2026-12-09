import jwt from "jsonwebtoken";

const secret = process.env.JWT_SECRET;
if (!secret) {
  throw new Error("JWT_SECRET 未设置，请在 server/.env 中配置");
}
const JWT_SECRET: string = secret;

export interface TokenPayload {
  sub: string; // 用户 id
  email: string;
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

export function verifyToken(token: string): TokenPayload {
  const decoded = jwt.verify(token, JWT_SECRET);
  if (typeof decoded === "string" || typeof decoded.sub !== "string") {
    throw new Error("无效的 token");
  }
  return { sub: decoded.sub, email: String(decoded.email) };
}
