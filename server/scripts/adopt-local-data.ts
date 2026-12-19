// 把"本机用户"名下的项目和花费记录转到一个账号名下。
// 用在：一个原来不用登录的部署改成登录模式之后，把之前导入的项目交给它的主人。
//
//   cd server
//   npx tsx scripts/adopt-local-data.ts 邮箱        （这个邮箱要先在网站上注册好）
//
// 只转项目和花费记录。之前在"设置"里填的 API key 不转（它没有加密，会被直接删掉），到网站的"设置"里重新填。
// 那个账号已经导入过同一份代码的项目会跳过，留在本机用户名下。
import "dotenv/config";
import { LOCAL_USER_EMAIL, LOCAL_USER_ID } from "../src/lib/mode";
import { prisma } from "../src/lib/prisma";

const email = process.argv[2]?.trim().toLowerCase();
if (!email || email === LOCAL_USER_EMAIL) {
  console.error("用法：npx tsx scripts/adopt-local-data.ts 邮箱");
  process.exit(1);
}
const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
if (!user) {
  console.error(`没有 ${email} 这个账号。请先在网站上用这个邮箱注册`);
  process.exit(1);
}

const [localProjects, mine] = await Promise.all([
  prisma.project.findMany({ where: { userId: LOCAL_USER_ID }, select: { id: true, name: true, contentHash: true } }),
  prisma.project.findMany({ where: { userId: user.id }, select: { contentHash: true } }),
]);
const already = new Set(mine.map((p) => p.contentHash));
const movable = localProjects.filter((p) => !already.has(p.contentHash));

const [projects, calls, settings] = await prisma.$transaction([
  prisma.project.updateMany({ where: { id: { in: movable.map((p) => p.id) } }, data: { userId: user.id } }),
  prisma.aiCall.updateMany({ where: { userId: LOCAL_USER_ID }, data: { userId: user.id } }),
  prisma.setting.deleteMany({ where: { userId: LOCAL_USER_ID } }),
]);
console.log(`转给 ${email}：${projects.count} 个项目、${calls.count} 笔花费记录。`);
if (movable.length < localProjects.length) {
  console.log(`跳过了 ${localProjects.length - movable.length} 个项目（这个账号已经导入过同一份代码）。`);
}
if (settings.count > 0) console.log("之前保存的 API key 设置已经删除，请到网站的“设置”里重新填。");
