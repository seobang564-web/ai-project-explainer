// 登录模式下代替 localOnly：挡住"别的网站偷偷替已登录的用户发请求"。
// 登录凭证的 cookie 已经设了 SameSite=Strict（别的网站发起的请求不会带上它），这里是第二道保险：
// 会改动数据的请求（POST、PUT、DELETE）如果带着来源，来源必须是这个网站自己。
import type { NextFunction, Request, Response } from "express";

// 开发时页面由 Vite 在 5173 端口提供，再转发到后端，这时来源和后端的地址不一样
const DEV_ORIGINS = new Set(["http://localhost:5173", "http://127.0.0.1:5173"]);
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function sameOrigin(req: Request, res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const { origin, host } = req.headers;
  let originOk = origin === undefined || DEV_ORIGINS.has(origin);
  if (!originOk && origin !== undefined) {
    try {
      originOk = new URL(origin).host === host;
    } catch {
      originOk = false;
    }
  }
  // 较新的浏览器会标出请求是不是从别的网站发来的
  const site = req.headers["sec-fetch-site"];
  const siteOk = site === undefined || site === "same-origin" || site === "none";
  if (!originOk || !siteOk) {
    res.status(403).json({ error: "这个请求不是从本站的页面发出的" });
    return;
  }
  next();
}
