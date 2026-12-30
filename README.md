<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/logo-dark.svg">
    <img src="docs/media/logo.svg" alt="AI 项目讲解平台的标志：一个问号" width="130">
  </picture>
</p>

<h1 align="center">AI 项目讲解平台</h1>

<p align="center"><b>帮你真正读懂自己用 AI 做出来的项目，还会检验你是不是真的懂了。</b></p>

<p align="center">
  <img src="https://img.shields.io/badge/node-22.12%2B-339933?logo=nodedotjs&logoColor=white" alt="node 22.12+">
  <img src="https://img.shields.io/badge/react-19-087ea4?logo=react&logoColor=white" alt="react 19">
  <img src="https://img.shields.io/badge/typescript-7-3178c6?logo=typescript&logoColor=white" alt="typescript 7">
  <img src="https://img.shields.io/badge/sqlite-local-0f80cc?logo=sqlite&logoColor=white" alt="sqlite local">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-97ca00" alt="license MIT"></a>
</p>

<p align="center">
  <a href="docs/media/intro.mp4">介绍视频</a> ·
  <a href="#开始使用">开始使用</a> ·
  <a href="#它能做什么">它能做什么</a> ·
  <a href="#换成别家-ai">换成别家 AI</a> ·
  <a href="#你的数据在哪">你的数据在哪</a> ·
  <a href="#放到服务器上给多人用登录模式">多人使用</a> ·
  <a href="#技术栈和目录">技术栈</a>
</p>

---

这是一个**在你自己电脑上运行**的**免费开源工具**：

- **打开就能用。** 不用注册和登录，没有次数上限，也没有文件大小上限。
- **先看懂，再检验。** 从全景图、功能链路讲到每个文件，再用出题、答辩模拟和小改动任务检验你。
- **数据留在本机。** 你的项目和学习记录都存在这台电脑的一个数据库文件里（`server/dev.db`）。
- **AI 随你选。** 默认用 Claude，也可以换成 OpenAI、DeepSeek、通义千问、Kimi，或者在本机跑的 Ollama。需要你自己的 API key，费用按用量算在你自己的账号上。

同一份代码也可以放到服务器上给很多人用：打开“登录模式”后，每个人注册登录，只能看到自己的项目，用自己填的 API key。见下面的[放到服务器上给多人用](#放到服务器上给多人用登录模式)。

[![AI 项目讲解平台介绍视频](docs/media/intro.gif)](docs/media/intro.mp4)

<p align="center">▶ <a href="docs/media/intro.mp4">看完整介绍视频</a>（69 秒，有音乐，建议开声音）</p>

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

- [Node.js](https://nodejs.org/) 22.12 或更新的版本，推荐 24（`node -v` 可以查看）
- 一个 AI 服务的 API key。推荐 Claude，在 [Claude 控制台](https://platform.claude.com/) 创建；用别家的见下面的“换成别家 AI”。可以先启动，之后在页面里再填

### 安装（只需要一次）

```bash
git clone https://github.com/seobang564-web/ai-project-explainer.git
cd ai-project-explainer
npm run setup
```

`npm run setup` 会装好前后端的依赖、在本机建好数据库 `server/dev.db`、打包好页面，第一次大约一两分钟。

### 启动

```bash
npm start
```

看到"已经启动好了"之后，用浏览器打开 <http://localhost:3001>。这个终端要一直开着，用完按 `Ctrl+C` 停止。

如果提示端口 3001 被占用，可以换一个端口：macOS / Linux 用 `PORT=3005 npm start`，Windows PowerShell 用 `$env:PORT=3005; npm start`，然后打开对应的地址。

### 第一次打开

会自动弹出四步的新手引导：认识这个工具、填 API key、导入第一个项目、推荐的学习顺序。之后想再看，点右上角的"新手引导"。

![新手引导](docs/screenshots/guide-welcome.jpg)

API key 有两种填法，任选一种：

1. 在页面右上角的"设置"里粘贴（推荐）。保存前会先检测它能不能用。
2. 把 `server/.env.example` 复制成 `server/.env`，写在 `ANTHROPIC_API_KEY` 里，然后重启后端。

两边都填了的话，用"设置"里的那个。

### 换成别家 AI

点右上角的“设置”，在“用哪家 AI”里选一家，填好 key（地址和模型会自动填上推荐值），点“保存并改用”。保存前会用每个模型各发一个很短的请求，检测能不能用。

| 服务商 | 预设的强模型 / 快模型 | 说明 |
| --- | --- | --- |
| Claude（默认） | `claude-sonnet-5-5` / `claude-haiku-5-5` | 提示词是按 Claude 调的，讲解质量最稳定 |
| OpenAI | `gpt-5.6-terra` / `gpt-5.6-luna` | |
| DeepSeek | `deepseek-v4-pro` / `deepseek-flash` | 价格按高峰时段算，非高峰时段半价 |
| 通义千问 | `qwen3.7-plus` / `qwen3.8-flash` | 默认国际站地址；价格请自己到百炼控制台查了填上 |
| Kimi | `kimi-k2.6` | 默认国际站地址；模型名和价格请以 Kimi 开放平台为准 |
| Ollama（本机） | 自己填 | 在你的电脑上跑开源模型，不花钱，代码不会发出去 |
| 自定义 | 自己填 | 任何兼容 OpenAI 接口格式（`/chat/completions`）的服务 |

- **强模型**负责全景图、功能追踪、答辩和检查任务，**快模型**负责文件摘要、出题、概念清单这些量大的活。可以填同一个。
- 价格是用来估算和记账的。不知道就留空，生成前只显示要读多少 token。
- 同一时间只用一家。换来换去，之前生成的内容都保留，各家的设置也都记着。
- 换成别家以后，讲解的质量取决于那个模型。模型越小，讲得越浅，也越容易返回格式不对的内容（会自动重试一次）。用 Ollama 时，要选上下文够长的模型，并在 Ollama 里把上下文长度调大（这个工具一次最多发 10 万 token），不然大一点的项目会读不全。

### 以后更新

```bash
git pull
npm run setup
```

数据库会自动升级，之前导入的项目和学习记录都会保留。

### 想改代码（开发模式）

开发时前后端分开跑，改了代码会自动刷新。开两个终端：

```bash
cd server
npm run dev    # 后端，http://localhost:3001
```

```bash
cd client
npm run dev    # 前端，http://localhost:5173
```

然后打开 <http://localhost:5173>。提交前可以跑一下检查：两边都有 `npm run typecheck`，前端另有 `npm run lint`。

---

## 你的数据在哪

| 数据 | 位置 |
| --- | --- |
| 导入的项目、生成的讲解、答题和答辩记录 | `server/dev.db`（SQLite 文件） |
| 在"设置"里填的 API key | 同一个文件里，只有后端会读，页面上只显示末四位 |
| 用哪家 AI，以及别家的地址、key、模型、价格 | 同一个文件里 |
| 每次调用 AI 花了多少钱 | 同一个文件里（删除项目时不会删掉） |
| 新手引导看没看过 | 浏览器的本地存储 |

- 不想要某个项目了：在首页项目卡片右上角，或者项目页最下面点"删除"。会把它的讲解、答题、答辩记录一起删掉，不能恢复。
- 想备份：复制 `server/dev.db`。
- 想全部清空重来：停掉程序，删掉 `server/dev.db`，再运行 `npm run setup`。
- `dev.db` 和 `.env` 都不会被提交到 git。

### 哪些内容会离开你的电脑

只有两种情况：

- **让 AI 生成讲解、出题、点评时**，相关的代码和你的回答会发给你在设置里选的 AI 服务（默认是 Claude，也就是 Anthropic）。用本机的 Ollama 时不会发出去。
- **用 GitHub 链接导入时**，会从 GitHub 下载那个仓库的压缩包。

除此之外没有任何上传，也没有统计。后端只监听 `127.0.0.1`，同一个 Wi-Fi 下的其他设备访问不到。

### 关于费用和大项目

这个工具本身不收费，也不限制项目大小。但每次生成都会调用 AI，按用量算在你自己的 API key 上：

- **生成之前会告诉你大概花多少**：每个"生成"按钮下面都写着预计花费和最多花费。特别大的项目点了之后还会再确认一次。
- **花了多少能随时查**：右上角"设置"里有这个月和累计的花费（Claude 按官方价格估算，别家按你在设置里填的价格估算，实际以各家控制台的账单为准）。
- **大概的量级**（按我们自己项目的实际用量）：几十个文件的课程项目，生成一次全景图大约 $0.10 到 $0.40；一场答辩大约 $0.10 到 $0.50；出一组题、布置一组任务不到 $0.02。几百万 token 的特别大的项目，一次全景图大约 $0.40 到 $1。
- 每个环节生成一次就存下来了，以后再打开不会重新生成，也不再花钱。大项目写好的文件摘要，各个功能会共用。
- 很大的项目会自动拆成多次请求（每次不超过 10 万 token）。特别大的项目里，排在后面的一部分文件 AI 只会看到文件名，页面上会写明有几个。

![生成前的预计花费](docs/screenshots/cost-estimate.jpg)

模型分工：`claude-haiku-5-5` 负责量大的活（文件摘要、概念清单、出题），`claude-sonnet-5-5` 负责需要跨文件推理的活（全景图、功能追踪、答辩、检查任务）。换成别家时，分别对应设置里的“快模型”和“强模型”。

---

## 安全

- **不运行你的代码**：导入的代码只会被读取和分析。
- **自动跳过无关文件**：`node_modules`、`.git`、构建产物、图片等二进制文件、`.env`。
- **只能本机访问**：没有登录，所以后端只接受来自这台电脑的请求。请不要把 3001 端口转发或暴露到公网。要给别人用，请用下面的登录模式。

---

## 放到服务器上给多人用（登录模式）

默认是“本机模式”：不用登录，只有这台电脑能访问。想放到一台服务器上让很多人用，就打开“登录模式”。两种模式是同一份代码，只差 `server/.env` 里的两行：

```bash
REQUIRE_LOGIN=1
APP_SECRET="一长串随机字符"   # 生成：node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

登录模式下和本机模式不一样的地方：

| | 本机模式 | 登录模式 |
| --- | --- | --- |
| 谁能用 | 只有这台电脑 | 任何人都可以用邮箱和密码注册 |
| 项目、讲解、答题记录、花费 | 只有一份 | 每个账号各有各的，别人看不到，拿到链接也打不开 |
| API key | 存在 `dev.db` 里，或者写在 `.env` 里 | 每个人在“设置”里填自己的，加密后存在数据库里；`.env` 里的 `ANTHROPIC_API_KEY` 不起作用 |
| 能用哪些 AI | 全部 | Claude、OpenAI、DeepSeek、通义千问、Kimi，地址只能用官方的。不能用 Ollama 和自定义地址（否则任何注册的人都能让服务器去访问任意地址） |
| 导入的上限 | 没有 | 压缩包最大 100MB，单个文件最大 5MB，最多保留 500 个文件，同时最多 4 个人在导入 |

部署时要注意：

- 程序仍然只监听 `127.0.0.1`，前面要有一个反向代理（比如 Nginx）负责 HTTPS，并把请求原样转给它。转发时要带上 `Host`、`X-Forwarded-For`、`X-Forwarded-Proto` 这三个请求头：分别用来核对请求是不是本站页面发的、按访问者的地址限制试密码的次数、让登录凭证只在 HTTPS 下发送。
- `APP_SECRET` 要保密，并且不要换。换了之后所有人要重新登录，之前保存的 API key 也都解不开（要重新填）。
- **关于别人的 key**：key 加密后才存进数据库，数据库文件或备份单独泄露时看不出 key。但能登录服务器、同时看到 `.env` 和数据库的人仍然可以解开，所以你对用你网站的人负有保管责任，页面上填 key 的地方也写明了这一点。
- 网站不会发邮件，所以没有邮箱验证，也不能自己找回密码。有人忘了密码时，在服务器上运行（新密码在终端里输入，不会显示）：

  ```bash
  cd server
  npx tsx scripts/reset-password.ts 邮箱
  ```

- 一个原来没有登录的部署改成登录模式后，之前导入的项目都在“本机用户”名下，谁也看不到。先在网站上注册好自己的账号，再运行下面的命令把它们转到这个账号名下：

  ```bash
  cd server
  npx tsx scripts/adopt-local-data.ts 邮箱
  ```

还没有做的：页面上改密码、注销账号；每个账号的项目数量没有上限。

---

## 技术栈和目录

| 层 | 选型 |
| --- | --- |
| 前端 | React + Vite + TypeScript + Tailwind CSS，Mermaid 画图，Shiki 代码高亮 |
| 后端 | Node.js + Express + TypeScript |
| 数据库 | SQLite + Prisma |
| 大模型 | 默认 Claude API（官方 SDK `@anthropic-ai/sdk`）；别家走 OpenAI 接口格式（官方 SDK `openai`） |

```
├── README.md              本文件
├── LICENSE                MIT 许可证
├── package.json           npm run setup / npm start 的入口
├── scripts/               安装和启动脚本
├── docs/
│   ├── adr/               架构决策记录：重要的技术决定和理由
│   ├── progress.md        开发进度：每一步做了什么、怎么测的
│   └── requirements.md    最初的需求文档（留作记录）
├── client/                前端
│   └── src/
│       ├── pages/         每个页面一个文件
│       ├── components/    共用的组件（新手引导、设置、导入卡片等）
│       ├── session.ts     登录状态（登录模式才用得上）
│       └── api.ts         调用后端的所有函数
└── server/                后端
    ├── prisma/            数据库表结构和迁移
    ├── scripts/           登录模式下管服务器的人用的两个脚本（重设密码、转交旧数据）
    └── src/
        ├── routes/        接口（auth.ts 是注册登录）
        ├── middleware/    每个请求先过的关：是谁发的（auth.ts）、是不是本机或本站发的
        ├── services/      每个功能的逻辑（导入、全景图、出题等）
        ├── lib/mode.ts        本机模式还是登录模式
        ├── lib/userContext.ts “这次请求是谁发的”，调用 AI 和记花费时用
        ├── lib/secretBox.ts   登录模式下加密保存 API key
        ├── lib/anthropic.ts   调用 AI 的唯一入口（用别家时转到 lib/openaiCompat.ts）
        └── lib/providers.ts   各家 AI 服务的预设：地址、模型、价格
```

---

## 许可证

[MIT](LICENSE)。可以免费使用、修改和分发，包括商用，只需要保留许可证里的版权声明。
