# AI 项目讲解平台

帮你真正读懂自己用 AI 做出来的项目：不只是讲解代码，还会检验你是不是真的懂了。

这是一个**在你自己电脑上运行**的免费开源工具：

- 不用注册和登录，打开就能用。
- 没有次数上限，也没有文件大小上限。
- 你的项目和学习记录都存在这台电脑的一个数据库文件里。
- 讲解由 Claude 生成，需要你填一个自己的 Claude API key，费用按用量算在你自己的账号上。

![新手引导](docs/screenshots/guide-welcome.jpg)

---

## 它能做什么

导入一个项目（上传 zip，或者粘贴 GitHub 公开仓库的链接），然后分三步走：

| 阶段 | 功能 | 说明 |
| --- | --- | --- |
| 看懂全貌 | 项目全景图 | 架构图、模块关系、数据流，用了什么技术、为什么用 |
| | 按功能追踪 | 选一个功能（比如"登录"），看它从界面到接口、数据库再返回的完整链路和对应代码 |
| 深入细节 | 文件讲解 | 每个文件是干嘛的、谁用到了谁；选中几行代码就能提问 |
| | 概念清单 | 项目涉及的知识点，以及它们出现在代码的哪里 |
| 验证理解 | 针对代码出题 | 用你自己的代码出选择题，比如"删掉这行会发生什么" |
| | 答辩模拟 | AI 扮演老师连续追问 |
| | 小改动任务 | 布置小任务让你自己动手改，AI 检查改得对不对 |
| | 掌握度地图 | 哪些模块已经掌握、哪些是盲区，可以导出成答辩准备材料 |

每段讲解都标了对应的文件和行号，方便你自己核对（AI 可能讲错）。

---

## 开始使用

### 需要准备

- [Node.js](https://nodejs.org/) 24 或更新的版本（`node -v` 可以查看）
- 一个 Claude API key，在 [Claude 控制台](https://platform.claude.com/) 创建。可以先启动，之后在页面里再填

### 安装

```bash
git clone https://github.com/seobang564-web/ai-project-explainer.git
cd ai-project-explainer
```

后端（第一次需要建数据库）：

```bash
cd server
npm install
npx prisma migrate deploy   # 创建本机的数据库文件 server/dev.db
npx prisma generate         # 生成数据库访问代码
```

前端：

```bash
cd client
npm install
```

### 启动

需要开两个终端，两个都要一直开着。

```bash
cd server
npm run dev    # 后端，http://localhost:3001
```

```bash
cd client
npm run dev    # 前端，http://localhost:5173
```

然后用浏览器打开 <http://localhost:5173>。

### 第一次打开

会自动弹出四步的新手引导：认识这个工具、填 API key、导入第一个项目、推荐的学习顺序。之后想再看，点右上角的"新手引导"。

API key 有两种填法，任选一种：

1. 在页面右上角的"设置"里粘贴（推荐）。保存前会先检测它能不能用。
2. 把 `server/.env.example` 复制成 `server/.env`，写在 `ANTHROPIC_API_KEY` 里，然后重启后端。

两边都填了的话，用"设置"里的那个。

### 以后更新

拉取新代码之后，在 `server/` 里重新运行一次：

```bash
npm install && npx prisma migrate deploy && npx prisma generate
```

---

## 你的数据在哪

| 数据 | 位置 |
| --- | --- |
| 导入的项目、生成的讲解、答题和答辩记录 | `server/dev.db`（SQLite 文件） |
| 在"设置"里填的 API key | 同一个文件里，只有后端会读，页面上只显示末四位 |
| 新手引导看没看过 | 浏览器的本地存储 |

- 想备份：复制 `server/dev.db`。
- 想清空重来：停掉后端，删掉 `server/dev.db`，再运行 `npx prisma migrate deploy`。
- `dev.db` 和 `.env` 都不会被提交到 git。

### 哪些内容会离开你的电脑

只有两种情况：

- **让 AI 生成讲解、出题、点评时**，相关的代码和你的回答会发给 Claude 的接口（Anthropic）。
- **用 GitHub 链接导入时**，会从 GitHub 下载那个仓库的压缩包。

除此之外没有任何上传，也没有统计。后端只监听 `127.0.0.1`，同一个 Wi-Fi 下的其他设备访问不到。

### 关于费用和大项目

这个工具本身不收费，也不限制项目大小。但每次生成都会调用 Claude，按用量计费：

- 项目越大，生成越慢，花的 API 费用越多。第一次建议先用一个小项目试试。
- 每个环节生成一次就存下来了，以后再打开不会重新生成，也不再花钱。
- 很大的项目会自动拆成多次请求（每次不超过 10 万 token）。特别大的项目里，排在后面的一部分文件 AI 只会看到文件名，页面上会写明有几个。

模型分工：`claude-haiku-5-5` 负责量大的活（文件摘要、概念清单、出题），`claude-sonnet-5-5` 负责需要跨文件推理的活（全景图、功能追踪、答辩、检查任务）。

---

## 安全

- **不运行你的代码**：导入的代码只会被读取和分析。
- **自动跳过无关文件**：`node_modules`、`.git`、构建产物、图片等二进制文件、`.env`。
- **只能本机访问**：没有登录，所以后端只接受来自这台电脑的请求。请不要把 3001 端口转发或暴露到公网。

---

## 技术栈和目录

| 层 | 选型 |
| --- | --- |
| 前端 | React + Vite + TypeScript + Tailwind CSS，Mermaid 画图，Shiki 代码高亮 |
| 后端 | Node.js + Express + TypeScript |
| 数据库 | SQLite + Prisma |
| 大模型 | Claude API（官方 SDK `@anthropic-ai/sdk`） |

```
├── README.md              本文件
├── docs/
│   ├── progress.md        开发进度：每一步做了什么、怎么测的
│   └── requirements.md    最初的需求文档（留作记录）
├── client/                前端
│   └── src/
│       ├── pages/         每个页面一个文件
│       ├── components/    共用的组件（新手引导、设置、导入卡片等）
│       └── api.ts         调用后端的所有函数
└── server/                后端
    ├── prisma/            数据库表结构和迁移
    └── src/
        ├── routes/        接口
        ├── services/      每个功能的逻辑（导入、全景图、出题等）
        └── lib/anthropic.ts   调用 Claude 的唯一入口
```

开发时常用的命令（`client/` 和 `server/` 里都有）：`npm run typecheck`，前端另有 `npm run lint` 和 `npm run build`。
