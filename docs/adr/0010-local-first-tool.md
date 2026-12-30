# 0010. 改成本机运行的开源工具，去掉登录和用量上限

## 状态

部分被 [0012](0012-one-codebase-two-modes.md) 取代。本机运行仍然是默认方式。“不部署到公网、没有登录”这一部分不再成立。

## 日期

2026-12-13（2026-12-30 事后补记）

## 背景

原计划的最后一步是部署到公网，由服务器出 API key，靠登录和每日上限（分析 20 次、对话 60 次）防止额度被刷光。

2026-12-13，项目作者决定不部署到公网，目标是把它做成一个可以免费开源的工具，下载后在自己电脑上运行，数据存在本地。

## 决定

- 删除注册登录、JWT、用户表和每日用量限制，打开就能用。
- 去掉压缩包大小、文件大小和文件数量的上限。单次请求 10 万 token 的限制保留，见 [0006](0006-model-tiers-and-token-budget.md)。
- API key 由使用者自己填，存在本机数据库里，保存前先检测。写在 `server/.env` 里也可以。
- 没有登录以后，靠只允许本机访问来保护数据和 key。后端只监听 `127.0.0.1`，并拒绝 Host 或来源不是本机的请求。
- 用 `npm run setup` 安装，用 `npm start` 启动。以 MIT 许可证发布。
- 生成之前显示预计花费，每次调用 AI 都记一笔花费。

## 考虑过的其他方案

- **按原计划部署到公网，由服务器出 key**。没有采用，因为目标改成了免费开源的本机工具。当时没有记录更具体的比较。

## 后果

- 使用者不用注册，数据留在自己电脑上，费用算在自己的 key 上。
- 使用者要自己安装 Node、准备 API key，门槛比打开网页高。
- 没有登录，端口一旦暴露到公网，任何人都能读到数据、花掉 key 的额度。README 里写了警告。
- 只检查来源还不够，所以同时检查 Host，防止恶意域名解析到 `127.0.0.1`。
- 6 天后又有了多人使用的需要，删掉的登录以新的方式加了回来，见 [0012](0012-one-codebase-two-modes.md)。

## 依据

- [`docs/progress.md`](../progress.md) 2026-12-13“改成在自己电脑上运行的开源工具”和“开源前的四项优化”
- [`server/src/middleware/localOnly.ts`](../../server/src/middleware/localOnly.ts)、[`server/src/index.ts`](../../server/src/index.ts)
- [`scripts/`](../../scripts)、[`server/src/services/estimate.ts`](../../server/src/services/estimate.ts)、[`server/src/lib/spending.ts`](../../server/src/lib/spending.ts)
