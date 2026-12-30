// 注册、登录、退出，以及"现在是谁"。只有登录模式下才有账号；本机模式下注册和登录接口不存在。
import { Router, type Request } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { LOCAL_USER_EMAIL, LOGIN_REQUIRED } from "../lib/mode";
import { BCRYPT_ROUNDS, passwordProblem } from "../lib/password";
import { prisma } from "../lib/prisma";
import { hit, reset, retryAfterSeconds, type Limit } from "../lib/rateLimit";
import { clearSessionCookie, setSessionCookie } from "../lib/session";
import { sessionUser } from "../middleware/auth";

export const authRouter = Router();

// 页面打开时先问这个：要不要登录、现在登录的是谁。本机模式下 loginRequired 为 false，页面直接进首页
authRouter.get("/session", async (req, res) => {
  if (!LOGIN_REQUIRED) {
    res.json({ loginRequired: false, user: null });
    return;
  }
  res.json({ loginRequired: true, user: await sessionUser(req) });
});

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().max(200).pipe(z.email()),
  password: z.string().max(500),
});

const MINUTE = 60_000;
// 连续输错密码：同一个地址对同一个邮箱 15 分钟最多错 8 次；另外按邮箱、按地址各有一个更宽的总数
const LOGIN_PAIR: Limit = { max: 8, windowMs: 15 * MINUTE };
const LOGIN_EMAIL: Limit = { max: 30, windowMs: 15 * MINUTE };
const LOGIN_IP: Limit = { max: 60, windowMs: 15 * MINUTE };
// 注册：同一个地址一小时最多 60 个（一个教室的人常常共用一个出口地址，所以不能太紧）
const REGISTER_IP: Limit = { max: 60, windowMs: 60 * MINUTE };

function clientIp(req: Request): string {
  return req.ip ?? "unknown";
}

function tooMany(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return { error: `试的次数太多了，请 ${minutes} 分钟后再试` };
}

// 只返回可以公开的字段，绝不返回 passwordHash
function publicUser(user: { id: string; email: string }) {
  return { id: user.id, email: user.email };
}

if (LOGIN_REQUIRED) {
  // 邮箱不存在时也照样算一次哈希，这样从响应时间上分不出"邮箱不存在"和"密码不对"
  const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

  authRouter.post("/auth/register", async (req, res) => {
    const ipKey = `register-ip:${clientIp(req)}`;
    const wait = retryAfterSeconds(ipKey, REGISTER_IP);
    if (wait > 0) {
      res.status(429).json(tooMany(wait));
      return;
    }
    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "邮箱格式不正确" });
      return;
    }
    const { email, password } = parsed.data;
    const problem = passwordProblem(password);
    if (problem) {
      res.status(400).json({ error: problem });
      return;
    }
    hit(ipKey, REGISTER_IP);

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    let user;
    try {
      user = await prisma.user.create({ data: { email, passwordHash } });
    } catch (err) {
      // 邮箱是唯一的：已经注册过（或者两个相同的请求同时到达）时会撞上唯一约束
      if (typeof err === "object" && err !== null && "code" in err && err.code === "P2002") {
        res.status(409).json({ error: "该邮箱已注册，可以直接登录" });
        return;
      }
      throw err;
    }
    setSessionCookie(req, res, { userId: user.id, tokenVersion: user.tokenVersion });
    res.status(201).json({ user: publicUser(user) });
  });

  authRouter.post("/auth/login", async (req, res) => {
    const parsed = credentialsSchema.safeParse(req.body);
    // 登录时不细分原因，统一说"邮箱或密码错误"
    const wrong = { error: "邮箱或密码错误" };
    if (!parsed.success) {
      res.status(401).json(wrong);
      return;
    }
    const { email, password } = parsed.data;
    const ip = clientIp(req);
    const keys: [string, Limit][] = [
      [`login:${ip}:${email}`, LOGIN_PAIR],
      [`login-email:${email}`, LOGIN_EMAIL],
      [`login-ip:${ip}`, LOGIN_IP],
    ];
    const wait = Math.max(...keys.map(([key, limit]) => retryAfterSeconds(key, limit)));
    if (wait > 0) {
      res.status(429).json(tooMany(wait));
      return;
    }

    const user = email === LOCAL_USER_EMAIL ? null : await prisma.user.findUnique({ where: { email } });
    const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
    if (!user || !user.passwordHash || !ok) {
      for (const [key, limit] of keys) hit(key, limit);
      res.status(401).json(wrong);
      return;
    }
    reset(keys[0]![0]); // 登录成功，这个地址对这个邮箱的错误次数清零
    setSessionCookie(req, res, { userId: user.id, tokenVersion: user.tokenVersion });
    res.json({ user: publicUser(user) });
  });

  authRouter.post("/auth/logout", (req, res) => {
    clearSessionCookie(req, res);
    res.status(204).end();
  });
}
