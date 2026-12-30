# 0002. 前后端分离，React + Express，全用 TypeScript

## 状态

已采纳

## 日期

2026-12-09（2026-12-30 事后补记）

## 背景

项目要在两周内做完，需要一个能展示图和代码的网页，以及一个负责解析项目、调用 AI、存数据的后端。API key 只能放在后端，所以不能做成只有前端的应用。

## 决定

- 前端 `client/` 用 React + Vite + TypeScript + Tailwind CSS，做成单页应用。
- 后端 `server/` 用 Node.js + Express + TypeScript，提供 REST 接口。
- 图用 Mermaid 渲染，代码高亮用 Shiki。
- 两边是两个独立的 npm 包，各有自己的 `package.json`。开发时 Vite 把 `/api` 转发给后端。

## 考虑过的其他方案

当时没有记录。需求文档直接给出了选型，没有写理由，也没有写和别的框架的比较。

下面的理由是 2026-12-30 补记时对照现在的代码整理、并由项目作者确认的，不是当时的记录：

- **TypeScript**。前后端用同一种语言，一个人开发时不用来回切换。
- **React**。页面多，交互和状态也多，例如生成进度、选中代码提问、答辩对话。拆成组件后，同一个部件可以在很多页面里复用。
- **Express**。后端主要是读写 SQLite 和调用 AI，接口不复杂，轻量的框架就够用。
- 两者都很成熟，遇到问题容易找到资料。

## 后果

- 前后端用同一种语言，开发时只需要 Node 一套环境。
- 接口的数据类型在两边各写一份，改接口时两边都要改。
- 开发时要开两个终端。2026-12-13 起，使用者运行 `npm start` 时，后端会顺便提供打包好的页面，只占一个端口。
- Vite 8 和 Prisma 7 要求 Node 22.12 以上。

## 依据

- [`docs/requirements.md`](../requirements.md) 第 2 节、第 5 节第 2 条、第 6 节
- [`docs/progress.md`](../progress.md) 第 1 步、2026-12-13“开源前的四项优化”
- [`client/package.json`](../../client/package.json)、[`client/vite.config.ts`](../../client/vite.config.ts)
- [`server/package.json`](../../server/package.json)、[`server/src/index.ts`](../../server/src/index.ts)
