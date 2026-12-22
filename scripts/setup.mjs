// npm run setup：第一次使用前运行一次，以后每次更新代码（git pull）之后也运行一次。
// 做的事：装前后端的依赖 → 建好（或升级）本机数据库 → 生成数据库访问代码 → 打包前端页面。
import { checkNode, CLIENT, fail, run, SERVER, step } from "./common.mjs";

checkNode();
try {
  step("安装后端的依赖（第一次会比较久）");
  await run("npm", ["install"], SERVER);
  step("安装前端的依赖");
  await run("npm", ["install"], CLIENT);
  step("创建或升级本机数据库 server/dev.db（你的项目和学习记录都存在这里）");
  await run("npx", ["prisma", "migrate", "deploy"], SERVER, { quiet: true });
  await run("npx", ["prisma", "generate"], SERVER, { quiet: true });
  step("打包前端页面");
  await run("npx", ["vite", "build", "--logLevel", "error"], CLIENT);
} catch (err) {
  fail(err instanceof Error ? err.message : String(err), "上面是出错时的输出。检查一下网络，然后再运行一次 npm run setup。");
}
console.log("\n✔ 装好了。接下来运行 npm start 启动，然后用浏览器打开 http://localhost:3001\n");
