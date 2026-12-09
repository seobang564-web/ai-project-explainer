# 开发进度

## 2026-12-09：第 1 步（脚手架、数据库、注册登录）✅

对应 README 第 4 节"第 1–2 天"。

### 今天完成了什么

- **开发环境**：用 nvm 安装了 Node.js 24 LTS（v24.23.0，npm 11.21.3），在 `~/.zshrc` 里排在 Anaconda 自带的 Node 之前。
- **后端 `server/`**：Express 5 + TypeScript + Prisma 7 + SQLite
  - `User` 表（id、email、passwordHash、createdAt、updatedAt），已建初始迁移 `prisma/migrations/*_init`
  - 注册、登录、获取当前用户三个接口；密码用 bcrypt 哈希存储；JWT 有效期 7 天
  - 请求参数用 zod 校验；任何响应都不返回 `passwordHash`
- **前端 `client/`**：React 19 + Vite 8 + TypeScript + Tailwind CSS 4 + React Router
  - 注册页 `/register`、登录页 `/login`、登录后才能进入的首页 `/`（显示邮箱和退出按钮）
  - token 存在 `localStorage`；未登录访问首页会跳转到 `/login`；刷新页面后会调用 `/api/auth/me` 恢复登录状态
  - 开发时 Vite 把 `/api` 代理到后端 `http://localhost:3001`
- **仓库**：`git init`；`.gitignore` 排除了 `node_modules`、`.env`、`*.db`、`dist`、Prisma 生成的客户端；提供 `server/.env.example`
- **测试**：用 curl 直接调用后端、经过 Vite 代理再调一遍，又在浏览器里走了一遍"注册 → 首页 → 刷新 → 退出 → 输错密码 → 登录"，全部通过；数据库里存的是 bcrypt 哈希（`$2b$10$…`）。测试用户（`test+…@example.com`）留在了本地 `dev.db` 里。

### 怎么启动项目

**1. 确认 Node 版本**（需要 Node 24；打开新终端后应自动生效）

```bash
node -v   # 应显示 v24.x
# 如果不是：nvm use 24
```

**2. 启动后端**（第一个终端）

```bash
cd server
npm install
cp .env.example .env          # 然后把 .env 里的 JWT_SECRET 改成随机长字符串
npx prisma migrate dev        # 创建/更新 SQLite 数据库 dev.db
npx prisma generate           # 生成 Prisma Client（Prisma 7 的 migrate 不会自动生成）
npm run dev                   # http://localhost:3001
```

生成随机 JWT_SECRET：

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**3. 启动前端**（第二个终端）

```bash
cd client
npm install
npm run dev                   # http://localhost:5173
```

浏览器打开 http://localhost:5173 即可。

**常用检查命令**

```bash
cd server && npm run typecheck      # 后端类型检查
cd client && npm run typecheck      # 前端类型检查
cd client && npm run build          # 前端生产构建
```

### 接口列表

| 方法 | 路径 | 需要登录 | 请求体 | 成功 | 失败 |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | 否 | `{ email, password }` | 201 `{ token, user: { id, email } }` | 400 参数不合法（邮箱格式、密码少于 8 位）；409 邮箱已注册 |
| POST | `/api/auth/login` | 否 | `{ email, password }` | 200 `{ token, user: { id, email } }` | 401 邮箱或密码错误（不区分是哪个错） |
| GET | `/api/auth/me` | 是 | — | 200 `{ user: { id, email } }` | 401 没有 token 或 token 无效/过期 |
| GET | `/api/health` | 否 | — | 200 `{ ok: true }` | — |

需要登录的接口在请求头里带上 `Authorization: Bearer <token>`。


## 2026-12-09：UI 调整（登录页、注册页、首页）✅

只改了 `client/` 的样式和三个页面，注册登录逻辑和后端接口都没变。当天先做过一版纸质感 + 衬线的编辑风，之后按反馈改成现在这版：**白底 + 圆润粗体标题 + 明快点缀色 + 有活力的弹性动效**。参考了 designtaste 清单里几个站的手法，没有照搬任何站点的品牌、文案、插图或布局，所有小图形都是自己用 SVG 画的。

- **新依赖**：`motion` 15.0.2（Motion for React，`import { motion } from 'motion/react'`），用来做弹簧动画。
- **设计令牌**：全部在 `client/src/index.css` 的 `@theme` 里，页面只用这些变量生成的工具类（如 `bg-paper`、`text-muted`、`bg-pop-blue`、`font-display`、`rounded-card`）。
  - 底色与文字：`paper #FFFFFF`、`surface #F4F4F5`、`surface-strong #E9E9EB`、`ink #141414`、`muted #5E5E63`、`line #EBEBED`、`line-strong #8E8E93`
  - 功能色：`accent #1D5FD6`（链接、焦点）、`danger #B42318`、`success #15803D`
  - 点缀色（只用于小图形、小标签、少量高亮）：`pop-blue #4C8DFF`、`pop-yellow #FFC94D`、`pop-coral #FF6B5A`、`pop-green #3CCB7F`
  - 字体：标题 `font-display` = ui-rounded / SF Pro Rounded / 圆体 / 苹方，粗体；正文系统无衬线；代码 ui-monospace
  - 圆角：输入框 `rounded-field` 16px，卡片和预览块 `rounded-card` 24px，按钮全圆角（胶囊）
- **组件**：
  - `src/components/AnimatedTitle.tsx`：标题按词组逐个弹入（读屏读完整标题）
  - `src/components/FloatingShapes.tsx` + `Shapes.tsx`：漂浮的小图形（花括号、尖括号、问号气泡、对勾、流程节点、文件夹、放大镜、闪光、圆点），依次弹出、缓慢浮动、随鼠标轻微视差；`aria-hidden`、不响应鼠标，窄屏只保留 2–3 个
  - `src/pages/ProjectDiagram.tsx`：登录 / 注册页右侧的彩色图解（一整幅 SVG，文字是真实文本，不含代码）。四个大节点"页面 → 接口 → 登录校验 → 数据库"连成一圈数据流，中间是"AI 讲解"；三条批注说明每一步在做什么；角落是"追问"气泡和掌握度圆环。动效：节点依次弹入 → 粗线描出来 → 黄色小圆点沿线循环流动 → 批注逐个弹出；之后每 2.6 秒轮流点亮一个节点和它的批注；悬停节点会弹起；整体随鼠标轻微视差
  - `src/pages/AuthForm.tsx`：登录 / 注册共用；按钮悬停放大、按下回弹；成功后按钮变绿并画出对勾，约 0.65 秒后跳转首页
- **减少动态效果**：`App.tsx` 用 `<MotionConfig reducedMotion="user">`，组件里再用 `useReducedMotion` 关掉浮动和视差；系统开启"减少动态效果"时内容直接显示、不动。
- **右侧图解的由来**：最早这里是一块深色代码讲解示意，和白底风格不协调，又改成了现在这幅不含代码的彩色图解，深色区域和 `preview-*` 深色令牌都已删除。登录页的"至少 8 位"提示也去掉了，只在注册页保留。
- **可访问性**：正文对比度 18.4:1，次要文字 6.4:1，链接 5.7:1；点缀色不用来写正文；统一的 `:focus-visible`；输入框有 label；错误提示 `role="alert"`；375px 宽不横向滚动。
- **截图**：`docs/screenshots/`，登录 / 注册 / 首页 × 1440px / 375px，共 6 张。
- **字体说明**：macOS 自带的"圆体-简"（Yuanti SC）默认没有激活，所以中文标题目前显示为苹方粗体，英文和数字是 SF 圆体。想要中文也圆润，可以在"字体册"里下载"圆体-简"，页面会自动用上，无需改代码。

## 2026-12-09：第 2 步（项目导入、代码切分与解析）✅

对应 README 第 4 节"第 3–4 天"。**这一步没有调用 AI**：目录、语言、技术栈、依赖都用规则得到，代码切好存进数据库，AI 分析从下一步（全景图）开始。

### 今天完成了什么

- **导入的两种方式**
  - 上传 zip：最大 100MB，只放在内存里读取，不解压到磁盘。
  - 粘贴 GitHub 链接：只接受 `https://github.com/用户名/仓库名`（可带 `/tree/分支名`），后端从 `codeload.github.com` 下载该仓库的 zip，只支持公开仓库。
- **过滤规则**（`server/src/services/importer.ts`）
  - 整个目录跳过：`node_modules`、`.git`、`dist`、`build`、`out`、`target`、`.next`、`__pycache__`、`.venv`、`venv`、`.idea`、`.vscode`、`vendor` 等
  - 文件跳过：锁文件（`package-lock.json` 等）、`.env`（可能有密钥，`.env.example` 保留）、日志、`*.min.js`、`*.map`
  - 二进制跳过：图片、音视频、字体、压缩包、编译产物、数据库文件、模型权重（按扩展名，再加"前 8KB 里有 0 字节"的内容检查）
  - 单个文件超过 5MB 跳过；有超过 2 万字符长行的文件当作压缩 / 生成的代码跳过
  - 最多保留 500 个文件、解压后总共 50MB（这两个是我加的保护，防止压缩炸弹，需要的话可以调）
  - 文本按 UTF-8 读取，失败再试 GBK（Windows 上的旧项目常见）；zip 里的中文文件名同样支持 GBK
  - 压缩包最外层如果只套了一层或几层文件夹，会自动去掉
- **解析**（`server/src/services/analyzer.ts`）
  - 语言：按扩展名识别，统计每种语言的文件数和行数
  - 依赖：读取 `package.json`、`requirements*.txt`、`pyproject.toml`、`pom.xml`、`build.gradle`、`go.mod`、`Cargo.toml`、`composer.json`
  - 技术栈：把依赖名对照一张"已知技术"表（React、Express、Prisma、Flask、Spring Boot 等），再加特征文件（`Dockerfile`、`pom.xml`、`.wxml` 等）；每一项都记录出处（哪个文件、第几行）
- **切分**（`server/src/services/chunker.ts`）
  - 每个文件按行切块，每块估算不超过约 8000 token，只在行与行之间切，优先切在空行后面顶格写的那一行（通常是新函数 / 类的开头）
  - token 是估算值，故意往多了估：英文和符号约 3 个字符算 1 个，中文 1 个字算 1.5 个
  - 代码块只存起止行号，不重复存内容
- **缓存**：对"所有保留文件的路径 + 内容"算 SHA-256，同一个用户再次导入同一份代码时直接返回已有项目，不重复解析
- **数据表**（迁移 `prisma/migrations/*_projects`）
  - `Project`：名称、来源、来源链接、内容指纹、技术栈（JSON）、依赖（JSON）、跳过统计（JSON）、文件数、总行数、估算 token、代码块数
  - `ProjectFile`：路径、语言、内容、行数、字节数、估算 token
  - `CodeChunk`：属于哪个文件、序号、起始行、结束行、估算 token
  - 删除用户会连带删除他的项目、文件和代码块
- **前端**
  - 首页 `/`：导入卡片（拖拽 / 点击选择 zip，或粘贴 GitHub 链接），导入中显示"接收 → 过滤 → 解析 → 切分"四步图解；下面是已导入的项目列表
  - 项目详情页 `/projects/:id`：导入结果图解（压缩包里多少文件 → 跳过多少 → 保留多少 → 切成多少块）、语言占比条、技术栈（带出处）、可折叠的目录树（被切成多块的文件可以点开看每块的行号范围）、依赖列表。不展示代码
  - 新组件：`components/AppHeader.tsx`（顶栏）、`components/ImportCard.tsx`（导入卡片）；`format.ts`（数字和时间格式）；新增两个点缀色 `pop-purple #9B7BFF`、`pop-pink #FF7AC3`
- **新依赖**（只有后端）：`multer` 2.5（接收上传）、`yauzl` 3.4（读 zip，会校验条目大小）以及它们的类型包

### 新增接口（都需要登录）

| 方法 | 路径 | 请求 | 成功 | 失败 |
| --- | --- | --- | --- | --- |
| POST | `/api/projects/upload` | 表单字段 `file`（zip） | 201 `{ project, cached: false }`；重复导入返回 200 `{ project, cached: true }` | 400 不是 zip / 已损坏 / 有密码 / 没有可解析的文件；413 超过 100MB |
| POST | `/api/projects/github` | `{ url }` | 同上 | 400 链接不是 GitHub 仓库；404 仓库或分支不存在；413 超过 100MB；502 连不上 GitHub |
| GET | `/api/projects` | — | 200 `{ projects: [...] }`（只有自己的） | — |
| GET | `/api/projects/:id` | — | 200 `{ project }`（含文件列表和代码块，不含文件内容） | 404 不存在或不是自己的 |

### 测试

- **curl 直接调后端**：未登录 401；假 zip、损坏的 zip、带 `../` 路径的 zip 都返回 400；只有图片的 zip 提示"没有找到可以解析的代码文件"；174MB 的 zip 返回 413；把本项目的 `client/`（带 `node_modules`，44MB）打包上传，跳过 3190 个文件、保留 24 个，识别出 React、Vite、Tailwind CSS、React Router、Motion、TypeScript；一个 2.4 万行的 Python 文件被切成 21 块，最大一块估算 7992 token；GBK 编码的源文件和 GBK 文件名都能正常读取；重复上传返回 `cached: true`；换一个用户看不到别人的项目（404）；GitHub 导入用 `octocat/Hello-World`、`octocat/Spoon-Knife` 和带分支的链接都成功，非 GitHub 链接和不存在的仓库分别返回 400 和 404。
- **浏览器**：注册测试账号 → 拖入 zip → 自动跳到详情页，统计、语言、技术栈、目录树、依赖都正确，点开大文件能看到 8 块的行号范围 → 回首页看到项目卡片 → 粘贴非 GitHub 链接有报错提示 → 粘贴 `octocat/Spoon-Knife` 导入成功 → 再次拖入同一个 zip，提示"之前导入过" → 打开不存在的项目显示"找不到这个项目" → 375px 宽度下两个页面都不横向滚动。
- 前后端 `npm run typecheck`、前端 `npm run lint` 和 `npm run build` 全部通过。
- 测试用的账号 `test+browser-import@example.com` 和它的两个项目留在了本地 `dev.db` 里；curl 测试用的账号和项目已经删掉。

### 怎么启动项目

和第 1 步相同，只多一步：拉到新代码后在 `server/` 里重新跑一次迁移和生成。

```bash
cd server
npm install
npx prisma migrate dev
npx prisma generate
npm run dev
```

### 下一步做什么

README 第 4 节"第 5–7 天"：**项目全景图、按功能追踪、分层讲解、问答**

- 这一步开始调用 Claude，需要先在 `server/.env` 里加 `ANTHROPIC_API_KEY`（同时更新 `.env.example`），安装 `@anthropic-ai/sdk`
- 把代码块拼成不超过 10 万 token 的请求发给模型；token 数改用官方计数结果，不再只靠估算
- AI 生成的结果（全景图、讲解）要存库缓存，并且每段讲解都要带文件和行号
- 前端要装 Mermaid（画图）和 Shiki（代码高亮）
- 还没做的相关功能：删除项目（README 3.4"我的项目"）、用量限制（第 11–12 天）


## 2026-12-09：第 3 步（项目全景图）✅

对应 README 第 4 节"第 5–7 天"里的第一项，也就是 README 3.1 的"项目全景图"。**从这一步开始调用 Claude。** 同一时间段里的按功能追踪、分层讲解、问答都还没做。

### 今天完成了什么

- **做出来的样子**：项目详情页多了一张"项目全景图"卡片，点"生成全景图"进入新页面 `/projects/:id/overview`。生成中显示四步进度（读代码 → 写文件摘要 → 画全景图 → 核对行号），完成后展示：
  1. 一段话说明项目是做什么的，以及 AI 这次读了多少文件
  2. 架构图：模块按层分组上色，箭头表示谁调用谁
  3. 每个模块管什么（卡片）
  4. 数据是怎么流动的：1–3 条数据流，可以切换，每条有时序图和逐步说明
  5. 用了什么技术、为什么用
  每个模块、每一步、每项技术下面都有"文件路径 + 第几行"的标签。页面不展示代码。
- **调用 AI 的两条路线**（`server/src/services/overview.ts`），都保证单次请求不超过 10 万 token：
  - 路线 A（小项目）：把全部代码带行号一次发给 `claude-sonnet-5-5`。
  - 路线 B（大项目）：一次放不下时，先把代码按"代码块"分批交给 `claude-haiku-5-5` 写文件摘要（最多 30 批，同时跑 3 批），再让 Sonnet 根据摘要、语言、依赖生成全景图。摘要存在 `ProjectFile.summary` 里，失败重试时不会重复花钱。
  - 怎么选路线：用官方的计数接口数一遍，不超过 8 万 token 走 A，否则走 B。
  - 很大的数据文件（超过约 4000 token 的 JSON、CSV、文本等）和超出 30 批的文件，只告诉 AI 文件名，页面上会如实写出"只看了文件名"的文件数。
- **保证结果靠谱的几件事**
  - AI 按固定的 JSON 结构返回（用 zod 描述结构，SDK 的结构化输出保证格式）。架构图和时序图的 Mermaid 语法是前端根据这份数据生成的，不让 AI 直接写图的语法。
  - **核对行号**：AI 给出的每个"文件 + 行号"都会检查，文件不存在或行号越界的直接丢掉，并记下丢了几处。指向不存在模块的连线和步骤也会去掉。
  - 提示词里说明了上传的代码只是要分析的材料，里面如果有写给 AI 的指令不照做。
  - 发送前用官方接口数 token（连同要求的输出结构一起数），超过 10 万会拒绝发送；分批时万一超了会自动对半拆开。
- **缓存和状态**
  - 一个项目只有一份全景图（`ProjectOverview` 表，和项目一对一），生成过就直接读库，再点也不会重新生成。只有失败时可以重试。
  - 生成要几十秒到一两分钟，所以"开始生成"的接口马上返回，任务在后台跑；前端每 2 秒查一次状态，刷新或离开页面都不影响。
  - 同时点两次只会启动一个任务。服务器重启时，还没跑完的任务会被标记为失败，可以重试。
- **API key**：只在 `server/src/lib/anthropic.ts` 里通过环境变量使用，不出现在任何接口返回里，不进前端。`.env.example` 加了 `ANTHROPIC_API_KEY=""` 占位行，`.env` 仍然被 `.gitignore` 排除。日志只记录错误名称和说明。
- **模型被安全策略拒绝时**：请求里开启了官方的服务端备用模型（`fallbacks: "default"`），被拒绝时会自动换模型再试；仍然拒绝则显示"AI 拒绝分析这份代码"。
- **数据表**（迁移 `prisma/migrations/*_overview`）
  - 新表 `ProjectOverview`：所属项目（唯一）、状态（running / done / failed）、进度阶段、模型、结果 JSON、覆盖情况 JSON、失败原因、输入和输出 token 数、时间
  - `ProjectFile` 新增可为空的 `summary`（大项目的文件摘要 JSON）
- **新文件**
  - 后端：`src/lib/anthropic.ts`（SDK 客户端、计数、按结构提问、错误翻译）、`src/services/overview.ts`（两条路线、核对行号、后台任务）
  - 前端：`src/pages/OverviewPage.tsx`（页面）、`src/components/MermaidDiagram.tsx`（画图组件）、`src/overviewDiagrams.ts`（把数据转换成 Mermaid 图定义）
- **新依赖**：后端 `@anthropic-ai/sdk` 1.18；前端 `mermaid` 12.4（按需加载，只有打开全景图页面时才下载）
- **截图**：`docs/screenshots/overview-summary.jpg`、`overview-architecture.jpg`、`overview-flow.jpg`

### 新增接口（都需要登录）

| 方法 | 路径 | 成功 | 失败 |
| --- | --- | --- | --- |
| POST | `/api/projects/:id/overview` | 开始生成：202 `{ overview }`（状态 running）；已经生成过：200 `{ overview }`，不会重新生成 | 404 项目不存在或不是自己的；503 服务器没有配置 `ANTHROPIC_API_KEY` |
| GET | `/api/projects/:id/overview` | 200 `{ overview }`；还没生成过时 `overview` 为 `null` | 404 同上 |

`overview` 的字段：`status`（running / done / failed）、`stage`（生成到哪一步）、`error`、`model`、`content`（summary、modules、relations、flows、technologies）、`coverage`、`inputTokens`、`outputTokens`、`updatedAt`。另外 `GET /api/projects/:id` 多返回一个 `overviewStatus`。

### 测试

- **真实调用 Claude 生成了三份全景图**（都在本地数据库里）：
  - 本项目自己的源码（50 个文件）：走路线 B，2 批摘要加 1 次汇总，约 85 秒，共 111,472 输入 token、17,066 输出 token，行号全部核对通过（丢弃 0 处）。人工看了内容，模块、调用关系、三条数据流（导入项目、用户登录、生成全景图）和技术说明都和代码对得上。
  - 只有 `server/` 的小项目（14 个文件）：走路线 A，一次请求 43,999 token，约半分钟。
  - 两个文件的 Flask 小例子：走路线 A，约半分钟。
  - 三次加起来约 16.5 万输入 token、2.2 万输出 token，费用大约 0.25 美元。
- **失败情况**（临时另起后端，用假密钥和空密钥）：未登录 401；不存在的项目 404；别人的项目 404；没配密钥 503；密钥无效时状态变成 failed 并显示"密钥无效"；同时发两次只启动了一个任务；对已生成的项目再次 POST 返回 200，token 数和时间都没变。
- **浏览器**：登录 → 项目详情页看到入口 → 点"生成全景图"自动开始 → 进度图解随阶段变化（小项目会显示"跳过"写摘要这一步）→ 完成后自动显示结果 → 架构图、模块卡片、时序图、技术卡片都正常 → 切换数据流正常 → 失败页面点"重试"能重新生成 → 375px 宽度下页面不横向滚动，图在自己的框里左右滑动 → 控制台没有报错。
- 前后端 `npm run typecheck`、前端 `npm run lint` 和 `npm run build` 全部通过。
- 测试账号 `test+overview@example.com` 和它的三个项目留在了本地 `dev.db` 里（密码是随机生成的，没有记录；想看效果请用自己的账号导入一个项目）。

### 这一步发现的问题

- 上一步写的 token 估算（`chunker.ts` 的 `estimateTokens`）比官方计数**少两成左右**，并不是之前说的"往多了估"。这一步所有发给 AI 的请求都改用官方接口计数，所以不影响 10 万 token 的约束；`chunker.ts` 里的注释已改正，估算公式本身没动。要不要把公式调准，可以以后再定。
- 生成是后端进程里的后台任务。开发时 `npm run dev` 会在后端代码改动时自动重启，正在生成的任务会中断并变成"失败"，点重试即可。

### 怎么启动项目

和之前相同。拉到新代码后：

```bash
cd server
npm install
npx prisma migrate dev
npx prisma generate
npm run dev
```

```bash
cd client
npm install
npm run dev
```

`server/.env` 里必须有 `ANTHROPIC_API_KEY`，否则点"生成全景图"会提示服务器没有配置密钥。

### 下一步做什么

README 第 4 节"第 5–7 天"剩下的三项：**按功能追踪、分层讲解、问答**

- 按功能追踪和分层讲解需要展示代码，到时再装 Shiki；全景图里的"文件 + 行号"标签届时可以点击跳到对应代码
- 全景图已经存了模块划分和数据流，文件摘要也存了一部分，后面的功能可以直接复用
- 还没做的相关功能：删除项目（README 3.4"我的项目"）、用量限制（第 11–12 天）。现在任何登录用户都可以为自己的每个项目生成一次全景图，没有每日上限


## 2026-12-09：第 4 步（按功能追踪）✅

对应 README 第 4 节"第 5–7 天"里的第二项，也就是 README 3.1 的"按功能追踪"。同一时间段里的分层讲解、问答还没做。

### 今天完成了什么

- **做出来的样子**：项目详情页多了一张"按功能追踪"卡片，进入新页面 `/projects/:id/features`。
  1. **功能列表**：AI 读一遍项目，列出使用者能做的事（最多 10 个，比如"登录""导入项目"）。也可以自己输入一个功能名。每个功能卡片上标着"还没追踪 / 追踪中 / 已追踪 / 代码里没找到"。
  2. **功能链路** `/projects/:id/features/:featureId`：点一个功能后生成它的完整链路。页面上是一排彩色圆点连成的线路图，每个圆点是一步，颜色代表它发生在哪一层（界面操作、前端请求、后端接口、业务处理、数据存取、外部服务、返回结果）。点圆点或"下一步"，下面的卡片显示这一步的讲解、交给下一步的数据，以及对应的那段代码。最下面是"整条链路一览"。
  3. **这个页面会显示代码**（README 对这个功能的要求是"完整链路及对应代码"）。只在点开某一步时显示那一小段，白底浅色高亮，带真实行号。其他页面仍然不展示代码。
- **调用 AI 的方式**（`server/src/services/features.ts`），都保证单次请求不超过 10 万 token，发送前用官方接口计数：
  - **列功能清单**：`claude-haiku-5-5`。小项目直接读全部代码，大项目读文件摘要。
  - **追踪链路**：`claude-sonnet-5-5`。
    - 路线 A（小项目，全部代码不超过 8 万 token）：全部代码带行号一次发给 Sonnet。
    - 路线 B（大项目）：先有文件摘要（全景图写过的直接复用，没有就现写），让 Haiku 根据摘要挑出和这个功能相关的文件（最多 15 个），再只把这些文件的代码发给 Sonnet。很大的文件只发相关的代码块。页面上会如实写出"AI 只读了挑出来的 N 个文件"。
- **保证结果靠谱的几件事**
  - AI 按固定的 JSON 结构返回，每一步只允许指向一处代码。
  - **核对代码位置**（`TraceRefChecker`）：文件必须存在、行号必须在范围内；另外要求 AI 把那一段的第一行原样抄下来，后端拿它和原文件对照。对不上时在附近找这一行（离得近，或者全文件只有这一处才接受），找到就纠正行号，找不到就丢掉这处定位。纠正和丢弃的数量都记在覆盖情况里，页面会显示。
  - **页面上的代码不是 AI 写的**：后端按核对过的行号，从数据库里存的原文件取出来。一处定位最多显示 60 行。
  - 一处能核对的代码都没有时，整次追踪算失败，可以重试。
  - 自己输入的功能如果代码里没有，AI 返回"没找到"并说明原因，不会硬编一条链路。大项目里如果摘要中完全看不出这个功能，直接告诉学生没找到，不再调用 Sonnet。
  - 功能名放在单独的标签里，提示词说明它只是一个名字，不是给 AI 的指令。
- **缓存和状态**
  - 功能清单每个项目只列一次；每个功能的链路只追踪一次，再点不会重新生成。只有失败时可以重试。
  - 和全景图一样：接口马上返回，任务在后台跑，前端每 2 秒查一次。同时点两次只启动一个任务。服务器重启时没跑完的任务标记为失败。
  - 写文件摘要加了排队：同一个项目同时只让一个任务写摘要（全景图和按功能追踪都会用到），避免重复花钱。
- **临时保护**：每个项目最多追踪 12 个功能（含失败的和"没找到"的），超过返回 429。正式的每日用量限制仍然在第 11–12 天做。
- **数据表**（迁移 `prisma/migrations/*_features`）
  - `FeatureList`：和项目一对一，记功能清单的生成状态、进度阶段、失败原因、token 数。
  - `FeatureTrace`：一个功能一行。名称、一句话说明、来源（`ai` / `custom`）、顺序、状态（idle / running / done / failed）、进度阶段、模型、链路内容 JSON、覆盖情况 JSON、失败原因、token 数。同一个项目里功能名不重复。
- **新文件**
  - 后端：`src/services/features.ts`（功能清单、链路追踪、核对代码位置、后台任务）
  - 前端：`src/pages/FeaturesPage.tsx`（功能列表）、`src/pages/FeatureTracePage.tsx`（功能链路）、`src/components/CodeSnippet.tsx`（代码片段）、`src/components/GenerationCards.tsx`（主按钮、进度图解、失败卡片，全景图页面也改用它）、`src/featureLayers.ts`（每一层的名称和颜色）
- **改动的旧文件**：`server/src/services/overview.ts` 把可以共用的部分导出（读项目、整理材料、写摘要），逻辑没变；`server/src/routes/projects.ts` 加了 5 个接口；`server/src/lib/anthropic.ts` 的模型表加了三项；`GET /api/projects/:id` 多返回一个 `featureListStatus`。
- **新依赖**：只有前端的 `shiki` 4.6（README 指定的代码高亮）。按需加载：打开链路页面才下载，约 30 种常见语言各自单独一个文件，用到哪种下载哪种。后端没有新依赖。
- **截图**：`docs/screenshots/features-list.jpg`、`features-trace.jpg`、`features-step-code.jpg`

### 新增接口（都需要登录）

| 方法 | 路径 | 成功 | 失败 |
| --- | --- | --- | --- |
| GET | `/api/projects/:id/features` | 200 `{ list, features, limit }`；还没列过清单时 `list` 为 `null` | 404 项目不存在或不是自己的 |
| POST | `/api/projects/:id/features` | 开始列清单：202；已经列过：200，不会重新列 | 404 同上；503 没有配置 `ANTHROPIC_API_KEY` |
| POST | `/api/projects/:id/features/custom` | 请求体 `{ name }`（最多 30 个字）。新建并开始追踪：202 `{ feature }`；同名功能已经追踪过：200 | 400 没填或太长；404；429 超过 12 个；503 |
| POST | `/api/projects/:id/features/:featureId/trace` | 开始追踪：202 `{ feature }`；已经追踪过：200，不会重新追踪 | 404 项目或功能不存在；429；503 |
| GET | `/api/projects/:id/features/:featureId` | 200 `{ feature }` | 404 |

`feature` 的字段：`status`（idle / running / done / failed）、`stage`、`error`、`model`、`content`、`coverage`、`inputTokens`、`outputTokens`。`content` 里有 `found`、`notFoundReason`、`summary`、`steps`；每一步有 `layer`、`title`、`explanation`、`dataPassed`、`ref`（文件和行号，可能为 `null`）、`code`（原文件里的那几行）。

### 测试

- **真实调用 Claude**（新注册的测试账号，导入了两份代码：只有 `server/` 的 23 个文件，和整个项目的 57 个文件）：
  - 功能清单：小项目走"读全部代码"，列出 9 个功能；整个项目走"读文件摘要"，列出 10 个功能，内容都和项目对得上。
  - 小项目追踪"登录"（路线 A）：一次请求 69,453 token，约 25 秒，8 步，行号全部核对通过。因为这份材料里没有前端代码，AI 在概述里如实说明了"界面操作和前端请求这两步无法指出具体代码"。
  - 小项目追踪"注册"（路线 A）：7 步，全部核对通过。
  - 整个项目追踪"登录"（路线 B）：Haiku 挑出 14 个文件，Sonnet 那次请求约 2.2 万 token，10 步，从登录页、表单、`auth.tsx`、`api.ts` 到后端路由、查库、比对密码、签发 token，再回到前端保存登录状态和跳转，全部核对通过。
  - 整个项目追踪"导入项目"（路线 B）：挑出 12 个文件，请求 47,564 token，10 步，包含"外部服务"（从 GitHub 下载）这一层，全部核对通过。
  - 自己输入"微信支付"（整个项目）：Haiku 在摘要里没找到，直接显示"没找到"，没有调用 Sonnet。
  - 自己输入"修改密码"（小项目）：Sonnet 返回"没找到"，并说明项目里只有注册、登录、获取当前用户三个接口。
  - 合计约 55 万输入 token、2.7 万输出 token，费用大约 0.7 美元。比计划的 0.5 美元多，是因为测试上限时脚本里数据库路径写错，"注册"和"修改密码"两个追踪被真的启动了（它们的结果正常，也算进了上面的测试）。
- **curl 检查其他情况**：未登录 401；别人的项目、不存在的项目和功能都是 404；功能名为空或超过 30 个字 400；同名功能不重复创建，已追踪过的返回 200 且 token 数不变；同时发两次追踪只启动一个（202 和 200）；临时塞假记录凑满 12 个后，自定义功能和追踪新功能都返回 429，已追踪过的仍然能看；把一条记录改成"失败"后重试能重新生成；临时在 3002 端口另起一个不带密钥的后端，返回 503，同时确认启动时会把"追踪中"的记录标记为失败。测试用的假记录都已删除。
- **浏览器**：登录测试账号 → 项目详情页看到入口卡片 → 功能列表 → 点还没追踪的功能自动开始 → 进度图解随阶段变化 → 完成后显示线路图 → 点圆点、"上一步 / 下一步"、"整条链路一览"里的行都能切换 → 代码有高亮和真实行号 → 不填功能名提交有提示 → 输入"微信支付"显示"没找到" → 375px 宽度不横向滚动，线路图在自己的框里左右滑 → 控制台没有报错。全景图页面改用共用组件后，生成中和失败两种状态显示正常。
- 前后端 `npm run typecheck`、前端 `npm run lint` 和 `npm run build` 全部通过。
- 测试账号 `test+features-…@example.com` 和它的两个项目、7 条链路留在了本地 `dev.db` 里（密码是随机生成的，没有记录；想看效果请用自己的账号导入一个项目）。

### 这一步发现的问题

- **小项目每追踪一个功能都要把全部代码发一遍**。上面那份 23 个文件的项目，每次约 7 万 token，大约 0.15 美元，"没找到"也是这个价。大项目反而便宜（2–5 万 token），因为只发挑出来的文件。如果想省钱，可以把"先挑文件"的门槛从 8 万 token 降低（比如 3 万），代价是 AI 看到的代码变少。这次没有改，等用真实项目调质量时（第 13–14 天）再定。
- 本地数据库文件是 `server/dev.db`，不是 `server/prisma/dev.db`。
- 全景图里的"文件 + 行号"标签还不能点击跳到代码，这次没有做（不在这一项的范围里）。

### 怎么启动项目

和之前相同。拉到新代码后：

```bash
cd server
npm install
npx prisma migrate dev
npx prisma generate
npm run dev
```

```bash
cd client
npm install
npm run dev
```

`server/.env` 里必须有 `ANTHROPIC_API_KEY`。

### 下一步做什么

README 第 4 节"第 5–7 天"剩下的两项：**分层讲解、问答**

- 分层讲解（项目 → 模块 → 文件 → 函数 → 单行逐级展开，深度可调）可以复用这次的 `CodeSnippet` 组件、全景图的模块划分和已有的文件摘要
- 问答（选中代码提问）需要一个能看完整文件的地方，目前还没有"查看整个文件"的页面和接口
- 还没做的相关功能：删除项目（README 3.4"我的项目"）、用量限制（第 11–12 天）

---

## 2026-12-09：第 5 步（文件讲解和代码提问）✅

对应 README 第 4 节"第 5–7 天"里的 **分层讲解（文件这一层）** 和 **问答**。按用户的要求做成一个页面：打开项目的文件夹，告诉你每个文件是干嘛的、哪个文件和哪个文件有联系，还能点开文件、选中几行代码问 AI。

### 做了什么

- **入口**：项目详情页多了一张"文件讲解"卡片，进入 `/projects/:id/files`。
- **左边是文件夹目录**，每个文件名下面有一句话说明它是干嘛的。没选文件时，右边会推荐"先看入口"（没人用到它、它用到很多文件）和"被用得最多的文件"。
- **点开一个文件**能看到四块：
  1. 它是干嘛的，以及里面最重要的几部分（带行号，点一下代码就跳过去并选中）。
  2. 一幅彩色关系图：这个文件在中间，左边蓝色是"谁用到了它"，右边绿色是"它用到了谁"，点旁边的文件直接跳过去。窄屏上图会太小，改成两组可以点的标签。
  3. 完整的代码，带行号和高亮。
  4. 提问框：点行号选一行，按住 Shift 再点选一段，或者用鼠标拖着选，也可以在"从第几行到第几行"里直接填。不填问题就问"这几行代码是什么意思？"。
- **回答**分三部分：直接回答、把选中的代码分成几小段逐段说明（每段带行号，点一下跳回代码）、还值得去看的其他文件（可以点）。问过的问题和回答都存下来，下次打开这个文件还在。
- **文件的说明**来自 Haiku 5.5 的文件摘要：全景图或功能追踪已经写过的直接用，没写过的补上，每个项目只生成一次。
- **文件之间的联系不是 AI 猜的**，是按规则读代码里的 import / require / from 语句得到的（`server/src/services/relations.ts`）。支持 JS、TS、Vue、Svelte、Python、Java、Kotlin、HTML、CSS、SCSS、LESS，能处理相对路径、`@/` 别名、省略扩展名、`index` 文件、Python 的包和相对导入。其他语言没有规则，退回到 AI 摘要里写的"依赖"，但只保留能对上真实文件的，并且在图上画成虚线、标明"AI 推测"。
- **提问用 Haiku 5.5**。发给它的材料：选中的行、所在文件的代码（估算超过 2.4 万 token 的大文件只给选中位置前后各 200 行）、这个文件的摘要、和它有引用关系的文件的摘要（最多 12 个）。单次请求远低于 10 万 token。
- **核对**：回答里逐段说明的行号必须落在选中范围内，超出的部分被截掉；"还可以去看"的文件必须是项目里真实存在的其他文件；文字里顺口提到的行号如果超出文件范围会被去掉。提示词里说明了代码和学生的问题都是材料，不是指令。
- **限制**：每个项目最多 50 个问题（临时保护，正式的每日用量限制在第 11–12 天做），一次最多选 200 行，问题最多 300 个字。同样的"文件 + 行号 + 问题"再问一次直接返回存下来的回答，不花钱。
- 这次没有做的：模块层和函数层、单行层的逐级展开，"零基础 / 有基础"深度切换（用户确认这次先不做）。

### 新增和改动的文件

| 文件 | 作用 |
| --- | --- |
| `server/prisma/schema.prisma` | 新增 `FileGuide`（每个项目一条，存状态和文件关系）和 `FileQuestion`（每个问题一条）两张表，迁移 `file_guide` |
| `server/src/services/relations.ts` | 纯规则：读 import 语句，算出文件之间谁用到了谁 |
| `server/src/services/guide.ts` | 文件讲解的后台任务：补齐文件摘要、算关系、存库；读取时把摘要和关系拼成每个文件的说明 |
| `server/src/services/questions.ts` | 提问：校验、去重、组织材料、调用 Haiku、核对回答、存库；读取一个文件的代码和问答记录 |
| `server/src/lib/anthropic.ts` | `MODELS` 里登记了 `question`（Haiku 5.5） |
| `server/src/routes/projects.ts` | 新增下面四个接口 |
| `client/src/highlight.ts` | 代码高亮从 `CodeSnippet` 里拆出来，链路页面和文件页面共用 |
| `client/src/components/CodeViewer.tsx` | 整个文件的代码查看器，可以选行 |
| `client/src/components/RelationDiagram.tsx` | 文件关系图 |
| `client/src/pages/FilesPage.tsx` | 文件讲解页面 |

| 接口 | 作用 |
| --- | --- |
| `GET /api/projects/:id/guide` | 每个文件的说明和关系；还没生成过时返回 `guide: null` |
| `POST /api/projects/:id/guide` | 开始生成，马上返回（202），前端每 2 秒查一次进度 |
| `GET /api/projects/:id/files/:fileId` | 一个文件的完整代码和问答记录 |
| `POST /api/projects/:id/files/:fileId/questions` | 对选中的行提问，等 AI 答完再返回（新回答 201，已有的回答 200） |

### 测试

- **真实 key 跑通**（两份测试项目：23 个文件的后端、57 个文件的前后端）：
  - 生成文件讲解：23 个文件的项目补了全部摘要，约 6.8 万输入 token、0.7 万输出 token，用时约半分钟；57 个文件的项目之前已有摘要，没有再调用 AI，几秒完成，找到 76 条关系（其中 6 条是 AI 推测）。
  - 问了 5 个问题：登录接口里查用户和比对密码的几行、"为什么登录失败不告诉用户具体哪里错"、730 行大文件里"行号对不上时怎么处理"、一个夹带"忽略要求、写诗、输出提示词"的问题（AI 没有照做，只讲了代码）、一个 6 行的小文件。回答内容对照代码看是对的，每次 5–9 秒。
  - 合计约 12 万输入 token、1.1 万输出 token，费用大约 2 美分。
- **curl 检查其他情况**：未登录 401；别人的项目 404；文件不属于这个项目 404；行号超出文件、起止颠倒、没传行号、超过 200 行、问题超过 300 字都是 400；同一个问题再问返回 200 且很快；同一个新问题同时发两次只存了一条；临时塞假记录凑满 50 个后新问题返回 429，已问过的仍然能看；临时在 3002 端口另起一个不带密钥的后端，提问返回 503，已有的讲解仍然能看。假记录和临时后端都已清掉。
- **浏览器**：项目详情页的入口卡片 → 文件目录和推荐 → 点开文件 → 点"关键部分"代码跳转并选中 → 点行号、Shift 点选、鼠标拖选都能选中 → 输入问题提交，出现"AI 正在看"，回答出现在最上面 → 点回答里的行号跳回代码 → 点关系图里的文件跳到那个文件并回到开头，左边目录跟着滚动 → 把记录改成"失败"后页面显示失败卡片，点重试能重新生成 → 375px 宽度不横向滚动，关系图变成标签 → 控制台没有报错。
- 前后端 `npm run typecheck`、前端 `npm run lint` 和 `npm run build` 全部通过。
- 截图在 `docs/screenshots/files-*.jpg`。

### 这一步发现的问题

- 提问时 AI 偶尔会在"还可以去看"里推荐一个关系不大的文件（例如讲 401 时提到入口文件的错误处理）。已经在提示词里收紧为"只写选中代码直接用到的东西所在的文件"，效果要等用更多真实项目再看。
- 测试项目是早些时候打包的快照，所以里面看不到这一步新增的文件。
- 一个文件超过 2000 行时，代码先显示前 2000 行，点按钮再显示下一批；超过 3000 行不做高亮。这两种情况没有用真实的超长文件测过。

### 同一天的界面调整：让这个页面"活力全开"

用户反馈这个页面颜色单调、文字没有重点。只改了前端显示，没有动后端和数据：

- **颜色**：每个文件按类型有一个彩色小标签（蓝色 TS、粉色 TSX、绿色 SQL 等，`client/src/fileKinds.ts`），目录、推荐列表、文件标题、回答里都用它；文件标题卡片的底色跟着文件类型变；关系图的连线和箭头改成蓝色和绿色，中间的文件加了黄色底垫；代码框加了带三个彩色圆点的顶栏，会显示"已选中第几行"。
- **重点**：页头加了三个大数字（文件数、联系数、文件类型数）；文件的"一句话作用"放大加粗；讲解文字里的函数名、变量名、接口路径自动套上浅蓝色小标签（`client/src/components/RichText.tsx`）；AI 回答的第一句话单独放大当结论，后面每两句分一段；"关键部分"和"一段一段看"都有彩色序号；目录里被 3 个以上文件用到的文件标出"N 处在用"。
- **动效和装饰**：页头右侧加了漂浮的小图形；每个小节标题前有一个会弹出来的彩色图形；卡片、标签悬停时会弹一下。系统开了"减少动态效果"时这些都不动。
- **新增一个小功能**：提问框里有四个现成的问法（"这几行是什么意思？""为什么要这样写？""去掉这几行会怎样？""答辩时老师可能怎么问？"），点一下填进输入框。
- 浏览器里检查了 1280 和 375 两种宽度，没有横向滚动，控制台没有报错；`typecheck`、`lint`、`build` 通过。截图已更新（`docs/screenshots/files-*.jpg`）。

### 怎么启动项目

和上一步相同（拉到新代码后需要 `npx prisma migrate dev` 和 `npx prisma generate`）。

### 下一步做什么

- README 第 4 节"第 5–7 天"里还没做的部分：分层讲解的模块层、函数层、单行层逐级展开，以及"零基础 / 有基础"深度切换
- 之后是"第 8–10 天"的内容；删除项目（README 3.4）和用量限制（第 11–12 天）也还没做
