# 0013. 登录凭证放 HttpOnly cookie，API key 加密保存

## 状态

已采纳

## 日期

2026-12-19（2026-12-30 事后补记）

## 背景

登录模式（[0012](0012-one-codebase-two-modes.md)）下，服务器上会存着很多人的 API key，偷到登录凭证或数据库都会造成真实的损失。第一版登录把 token 放在 `localStorage`（[0005](0005-jwt-in-local-storage.md)），页面脚本能读到。

## 决定

登录凭证：

- 仍然用 JWT，7 天有效，改为放在 cookie 里。设置 HttpOnly 和 SameSite=Strict，经过 HTTPS 访问时加 Secure。
- 用户表有 `tokenVersion`，凭证里带着它。改密码时加 1，以前发出去的凭证全部失效。
- 会改动数据的请求如果带着来源，来源必须是本站，作为 SameSite 之外的第二道保险。
- 限制输错密码和注册的次数。登录失败不说明是邮箱不存在还是密码不对。

API key：

- 登录模式下用 AES-256-GCM 加密后再存库。加密时把属于谁的哪一项设置一起算进去，把密文搬到别人名下解不开。
- 签发凭证和加密用两把不同的密钥，都从 `APP_SECRET` 派生。
- 接口只告诉前端有没有 key、从哪来和末四位。
- 本机模式不加密，因为数据库和 `.env` 本来就在使用者自己的电脑上。

## 考虑过的其他方案

- **沿用 `localStorage` 存 token**。没有采用，当时认为 cookie 更稳妥。

其他方案当时没有记录，例如把会话存在服务器上，或者用专门的密钥管理服务。

## 后果

- 页面脚本读不到登录凭证，数据库文件单独泄露时看不出 key。
- 能同时看到 `.env` 和数据库的人仍然能解开 key。管理服务器的人负有保管责任，页面上也写明了这一点。
- `APP_SECRET` 不能换。换了以后所有人要重新登录，保存的 key 也要重新填。
- 每次请求都要查一次用户表来核对 `tokenVersion`。
- 次数限制记在内存里，后端重启就清零，也不能在多个进程之间共享。

## 依据

- [`docs/progress.md`](../progress.md) 2026-12-19“登录模式”
- [`server/src/lib/session.ts`](../../server/src/lib/session.ts)、[`server/src/lib/secretBox.ts`](../../server/src/lib/secretBox.ts)、[`server/src/lib/mode.ts`](../../server/src/lib/mode.ts) 的 `derivedKey`
- [`server/src/middleware/sameOrigin.ts`](../../server/src/middleware/sameOrigin.ts)、[`server/src/lib/rateLimit.ts`](../../server/src/lib/rateLimit.ts)、[`server/src/routes/auth.ts`](../../server/src/routes/auth.ts)
- [`server/scripts/reset-password.ts`](../../server/scripts/reset-password.ts)
