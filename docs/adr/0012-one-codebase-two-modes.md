# 0012. 同一份代码，两种运行模式

## 状态

已采纳

## 日期

2026-12-19（2026-12-30 事后补记）

## 背景

网站后来还是放到了公网上。本机版没有登录，所有访问者会共用一个 key，看到同一份项目。

项目作者决定，公网上的每个人都要注册登录，用自己的 key，不做收费。下载到自己电脑上用的版本保持不用登录。

## 决定

- 一份代码支持两种模式，由 `server/.env` 里的 `REQUIRE_LOGIN` 决定，判断集中在 `lib/mode.ts`：
  - **本机模式**（默认）。不用登录，只有这台电脑能访问。
  - **登录模式**（`REQUIRE_LOGIN=1`）。每个人注册登录，只能看到自己的项目，用自己填的 key。必须同时设置 `APP_SECRET`，否则拒绝启动。
- 两种模式用同一套表。项目、设置和花费都属于某个用户，本机模式固定用一个 id 为 `local` 的本机用户，它没有密码，不能登录。
- 项目接口在一处统一检查归属，别人的项目一律返回 404。
- 登录模式多了几条限制：
  - 不能用 Ollama 和自定义地址，其他几家只能用官方地址。否则任何注册的人都能让服务器去访问任意地址，包括内网。
  - 恢复导入上限，压缩包 100MB，单个文件 5MB，最多 500 个文件，同时最多 4 个导入。
  - 不使用 `.env` 里的 `ANTHROPIC_API_KEY`，避免没填 key 的人花服务器主人的钱。

## 考虑过的其他方案

- **公网上所有人共用一个 key 和同一份项目**。项目作者明确否决。
- **收费**。项目作者明确不做。

把本机版和公网版分成两份代码的方案，当时没有记录。

## 后果

- 功能只写一次，两种用法都能用。本机模式升级后，原来的数据都还在。
- 新功能要在两种模式下都考虑一遍，测试量变大。凡是读写用户数据的地方都要带上用户。
- 默认是没有登录的本机模式。部署时漏掉 `REQUIRE_LOGIN=1`，就会以没有登录的方式运行。后端仍然只监听本机地址，并拒绝 Host 不是本机的请求。
- 后端在两种模式下都只监听 `127.0.0.1`，登录模式需要在前面放一个反向代理负责 HTTPS。
- 从本机模式改成登录模式后，旧数据要用脚本转给一个账号。
- 还没有邮箱验证、自己找回密码、注销账号，每个账号的项目数量也没有上限。

## 依据

- [`docs/progress.md`](../progress.md) 2026-12-19“登录模式”
- [`README.md`](../../README.md) 的“放到服务器上给多人用”
- [`server/src/lib/mode.ts`](../../server/src/lib/mode.ts)、[`server/src/middleware/auth.ts`](../../server/src/middleware/auth.ts)、[`server/src/routes/projects.ts`](../../server/src/routes/projects.ts)
- [`server/src/services/importer.ts`](../../server/src/services/importer.ts) 的 `LIMITS`、[`server/src/lib/providers.ts`](../../server/src/lib/providers.ts) 的 `providerAllowed`
- [`server/scripts/adopt-local-data.ts`](../../server/scripts/adopt-local-data.ts)
