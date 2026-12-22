// setup.mjs 和 start.mjs 共用的小工具。只用 Node 自带的模块，装依赖之前也能运行。
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const SERVER = fileURLToPath(new URL("../server", import.meta.url));
export const CLIENT = fileURLToPath(new URL("../client", import.meta.url));

// 依赖要求 Node 22.12 以上（Vite 和 Prisma 的最低要求）；开发和测试用的是 Node 24
export function checkNode() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major > 22 || (major === 22 && minor >= 12)) return;
  fail(
    `你的 Node.js 版本是 ${process.versions.node}，太旧了，需要 22.12 或更新的版本（推荐 24）。`,
    "到 https://nodejs.org/ 下载安装 LTS 版本后，重新打开终端再运行。",
  );
}

// 第一次使用前要先运行 npm run setup
export function isSetUp() {
  return (
    existsSync(`${SERVER}/node_modules`) &&
    existsSync(`${CLIENT}/node_modules`) &&
    existsSync(`${SERVER}/src/generated/prisma`)
  );
}

export function step(text) {
  console.log(`\n▶ ${text}`);
}

export function fail(...lines) {
  console.error(`\n✖ ${lines.join("\n  ")}\n`);
  process.exit(1);
}

// 运行一条命令。quiet 时不显示输出，只有出错时才把输出打出来
export function run(command, args, cwd, { quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      // Windows 上 npm、npx 是 .cmd 文件，要经过 shell 才能运行
      shell: process.platform === "win32",
      stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let output = "";
    child.stdout?.on("data", (d) => (output += d));
    child.stderr?.on("data", (d) => (output += d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else {
        if (quiet) process.stderr.write(output);
        reject(new Error(`${command} ${args.join(" ")} 失败（退出码 ${code}）`));
      }
    });
  });
}
