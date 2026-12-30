# 0005. 登录用 JWT，存在 localStorage

## 状态

被 [0010](0010-local-first-tool.md) 取代。2026-12-19 重新加入登录时改用了 cookie，见 [0013](0013-cookie-session-and-encrypted-keys.md)。

## 日期

2026-12-09（2026-12-30 事后补记）

## 背景

最初的计划是部署到公网，所有人共用服务器上的 API key。需要登录来区分用户，并限制每个人的用量，防止额度被刷光。

## 决定

- 用邮箱和密码注册登录，密码用 bcrypt 哈希后存库。
- 登录成功后，后端签发 7 天有效的 JWT。
- 前端把 token 存在 `localStorage`，请求时放进 `Authorization: Bearer` 请求头。刷新页面后调用 `/api/auth/me` 恢复登录状态。

## 考虑过的其他方案

当时没有记录。需求文档写的就是邮箱、密码和 JWT，没有讨论 token 应该存在哪里。

## 后果

- 后端不用保存登录状态，实现简单。
- 页面里的脚本能读到 `localStorage`，一旦页面被注入脚本，token 就可能被偷走。
- 签发出去的 token 在过期之前没有办法作废，改密码也不行。
- 这套代码在 2026-12-13 整个删除。

## 依据

- [`docs/requirements.md`](../requirements.md) 第 2 节、3.4 节
- [`docs/progress.md`](../progress.md) 第 1 步
- 旧代码不在当前的 main 里，迁移文件 [`20261209013456_init`](../../server/prisma/migrations/20261209013456_init/migration.sql) 里还能看到当时的用户表
