// npm start：启动这个工具。页面和后端都在同一个端口（默认 3001），用浏览器打开 http://localhost:3001。
// 每次启动都会先把数据库升级到最新、重新打包一次前端，这样 git pull 之后直接 npm start 也不会出问题。
import { spawn } from "node:child_process";
import { checkNode, CLIENT, fail, isSetUp, run, SERVER, step } from "./common.mjs";

checkNode();
if (!isSetUp()) fail("还没有安装好。请先运行 npm run setup");

try {
  step("检查数据库");
  await run("npx", ["prisma", "migrate", "deploy"], SERVER, { quiet: true });
  await run("npx", ["prisma", "generate"], SERVER, { quiet: true });
  step("打包前端页面");
  await run("npx", ["vite", "build", "--logLevel", "error"], CLIENT);
} catch (err) {
  fail(err instanceof Error ? err.message : String(err), "如果刚更新过代码，先运行一次 npm run setup。");
}

step("启动");
const server = spawn("npx", ["tsx", "src/index.ts"], {
  cwd: SERVER,
  shell: process.platform === "win32",
  stdio: "inherit",
  env: { ...process.env, SERVE_CLIENT: "1" },
});
// 按 Ctrl+C 时终端会同时通知子进程，这里只要等它退出
process.on("SIGINT", () => {});
process.on("SIGTERM", () => server.kill("SIGTERM"));
server.on("close", (code) => process.exit(code ?? 0));
