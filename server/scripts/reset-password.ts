// 给一个账号重设密码（登录模式下用）。网站不会发邮件，所以忘记密码只能由管服务器的人在服务器上运行这个脚本：
//
//   cd server
//   npx tsx scripts/reset-password.ts 邮箱
//
// 新密码在终端里输入（不会显示出来，也不会留在命令历史里）。改完之后，这个账号在所有浏览器上都要重新登录。
import "dotenv/config";
import bcrypt from "bcryptjs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { LOCAL_USER_EMAIL } from "../src/lib/mode";
import { prisma } from "../src/lib/prisma";
import { BCRYPT_ROUNDS, passwordProblem } from "../src/lib/password";

// 输入的内容不回显：readline 的"输出"接到一个什么都不做的地方
const rl = createInterface({
  input: process.stdin,
  output: new Writable({ write: (_chunk, _encoding, done) => done() }),
  terminal: process.stdin.isTTY === true,
});
rl.on("SIGINT", () => process.exit(130)); // Ctrl+C 直接退出，什么都不改
const lines = rl[Symbol.asyncIterator]();

async function askHidden(prompt: string): Promise<string> {
  process.stdout.write(prompt);
  const next = await lines.next();
  process.stdout.write("\n");
  if (next.done) {
    console.error("没有读到输入，没有修改");
    process.exit(1);
  }
  return next.value;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const email = process.argv[2]?.trim().toLowerCase();
if (!email || email === LOCAL_USER_EMAIL) fail("用法：npx tsx scripts/reset-password.ts 邮箱");
const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
if (!user) fail(`没有 ${email} 这个账号`);
const password = await askHidden("新密码（至少 8 位，输入时不显示）：");
const problem = passwordProblem(password);
if (problem) fail(problem);
if ((await askHidden("再输入一次：")) !== password) fail("两次输入的不一样，没有修改");
rl.close();
await prisma.user.update({
  where: { id: user.id },
  // tokenVersion 加 1：之前发出去的登录凭证全部失效
  data: { passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS), tokenVersion: { increment: 1 } },
});
console.log(`已经改好。${email} 需要用新密码重新登录。`);
process.exit(0);
