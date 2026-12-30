# 0003. 数据库用 SQLite + Prisma

## 状态

已采纳

## 日期

2026-12-09（2026-12-30 事后补记）

## 背景

平台要保存导入的项目、AI 生成的讲解和学生的答题记录。需求文档希望开发阶段零配置，并且上线时可以换成 PostgreSQL。

## 决定

- 数据存在一个 SQLite 文件里，默认是 `server/dev.db`，不进仓库。
- 用 Prisma 定义表结构、生成迁移和访问数据库。
- 全景图、链路、题目选项这类结构复杂的内容，以 JSON 文本存在一个字段里。

## 考虑过的其他方案

- **PostgreSQL**。需求文档把它列为上线后可以换的选项。开发阶段没有用，因为 SQLite 不需要任何配置。

其他方案当时没有记录。

## 后果

- 使用者不用安装数据库，备份就是复制一个文件。后来改成本机工具（[0010](0010-local-first-tool.md)）时，这一点正好合适。
- 表结构的每次变化都有迁移文件，更新代码后数据库能自动升级，旧数据会保留。
- 存成 JSON 的内容不能直接用数据库查询里面的字段，要读出来再处理。
- 换 PostgreSQL 只是设想，没有试过。现有的迁移是按 SQLite 写的，换的时候要重新处理。

## 依据

- [`docs/requirements.md`](../requirements.md) 第 2 节
- [`server/prisma/schema.prisma`](../../server/prisma/schema.prisma)、[`server/prisma/migrations/`](../../server/prisma/migrations)
- [`server/src/lib/prisma.ts`](../../server/src/lib/prisma.ts)
