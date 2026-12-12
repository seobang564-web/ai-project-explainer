import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // 没有 .env 时用默认位置（和 src/lib/prisma.ts 里的默认值一致），这样不做任何配置也能跑起来
  datasource: { url: process.env["DATABASE_URL"] ?? "file:./dev.db" },
});
