import "dotenv/config";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import multer from "multer";
import { projectsRouter } from "./routes/projects";
import { settingsRouter } from "./routes/settings";
import { ImportError } from "./services/importer";
import { markInterruptedConcepts } from "./services/concepts";
import { markInterruptedDefenses } from "./services/defense";
import { markInterruptedFeatures } from "./services/features";
import { markInterruptedGuides } from "./services/guide";
import { markInterruptedOverviews } from "./services/overview";
import { markInterruptedQuizzes } from "./services/quiz";
import { markInterruptedTasks } from "./services/tasks";
import { markInterruptedMastery } from "./services/mastery";
import { loadSavedApiKey, SettingsError } from "./services/settings";
import { localOnly } from "./middleware/localOnly";

const app = express();
const PORT = Number(process.env.PORT ?? 3001);
// 只监听本机地址：这个工具没有登录，不能让同一个网络里的其他设备访问
const HOST = "127.0.0.1";

app.use(localOnly);
app.use(cors({ origin: ["http://localhost:5173", "http://127.0.0.1:5173"] }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/projects", projectsRouter);
app.use("/api/settings", settingsRouter);

// 用 npm start（根目录）启动时，页面也由这个服务器提供，只需要一个端口；
// 开发时（npm run dev）页面由 Vite 在 5173 端口提供，这里不管
const SERVE_CLIENT = process.env.SERVE_CLIENT === "1";
if (SERVE_CLIENT) {
  const dist = fileURLToPath(new URL("../../client/dist/", import.meta.url));
  app.use(express.static(dist));
  // 前端是单页应用：/projects/xxx 这类地址都返回同一个 index.html，由前端自己决定显示哪一页
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.sendFile("index.html", { root: dist });
  });
}

// 统一错误处理：不把内部错误细节暴露给前端
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // 导入项目时可以直接告诉用户的错误（文件格式不对、仓库找不到等）
  if (err instanceof ImportError || err instanceof SettingsError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  // 上传出错（比如一次选了多个文件）
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: "上传失败，请重新选择文件" });
    return;
  }
  // 请求体不是合法 JSON 等客户端错误，body-parser 会带上 4xx 状态码
  const status = typeof err === "object" && err !== null && "status" in err ? Number(err.status) : 500;
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: "请求格式错误" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "服务器内部错误" });
});

// 上次服务器停掉时还没生成完的全景图，标记为失败，让用户可以重试
await markInterruptedOverviews();
await markInterruptedFeatures();
await markInterruptedGuides();
await markInterruptedConcepts();
await markInterruptedQuizzes();
await markInterruptedDefenses();
await markInterruptedTasks();
await markInterruptedMastery();
await loadSavedApiKey(); // 上次在"设置"里填的 API key

const server = app.listen(PORT, HOST, () => {
  if (SERVE_CLIENT) {
    console.log(`\n  已经启动好了，用浏览器打开 http://localhost:${PORT}\n  （要停止，在这个终端里按 Ctrl+C）\n`);
  } else {
    console.log(`Server listening on http://localhost:${PORT}`);
  }
});
server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    console.error(`\n  端口 ${PORT} 已经被占用了。可能已经有一个在运行（看看别的终端窗口），或者别的程序占了这个端口。`);
    console.error(`  可以换一个端口启动，比如：PORT=3005 npm start\n`);
    process.exit(1);
  }
  throw err;
});
