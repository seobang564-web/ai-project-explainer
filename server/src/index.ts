import "dotenv/config";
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

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
