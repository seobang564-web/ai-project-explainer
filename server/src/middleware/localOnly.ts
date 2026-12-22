// 这个工具没有登录，靠"只有这台电脑能访问"来保护数据和 API key：
// 1. 服务器只监听 127.0.0.1（见 index.ts），同一个 Wi-Fi 下的其他设备连不上；
// 2. 这里再挡住"你在浏览器里打开的其他网站偷偷请求本机"的情况：
//    - Host 必须是本机地址（防止恶意域名解析到 127.0.0.1）；
//    - 请求带着来源（Origin）时，来源也必须是本机页面。
import type { NextFunction, Request, Response } from "express";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLocalUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function localOnly(req: Request, res: Response, next: NextFunction) {
  const { host, origin } = req.headers;
  const hostOk = host !== undefined && isLocalUrl(`http://${host}`);
  const originOk = origin === undefined || isLocalUrl(origin);
  // 较新的浏览器会标出请求是不是从别的网站发来的
  const crossSite = req.headers["sec-fetch-site"] === "cross-site";
  if (!hostOk || !originOk || crossSite) {
    res.status(403).json({ error: "只能在这台电脑上访问" });
    return;
  }
  next();
}
