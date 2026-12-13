import { Router } from "express";
import { z } from "zod";
import { apiKeyStatus, clearApiKey, saveApiKey, SettingsError, spendingSummary, testCurrentApiKey } from "../services/settings";

export const settingsRouter = Router();

// 现在的设置：有没有 API key、从哪来、末四位；以及累计花了多少钱
settingsRouter.get("/", async (_req, res) => {
  res.json({ apiKey: apiKeyStatus(), spending: await spendingSummary() });
});

const keySchema = z.object({ key: z.string().max(1000) });

// 保存 API key（会先检测能不能用）
settingsRouter.put("/api-key", async (req, res) => {
  const parsed = keySchema.safeParse(req.body);
  if (!parsed.success) throw new SettingsError(400, "请粘贴你的 API key");
  await saveApiKey(parsed.data.key);
  res.json({ apiKey: apiKeyStatus() });
});

// 清除在设置里存的 API key
settingsRouter.delete("/api-key", async (_req, res) => {
  await clearApiKey();
  res.json({ apiKey: apiKeyStatus() });
});

// 检测现在用的 API key 能不能用
settingsRouter.post("/api-key/test", async (_req, res) => {
  await testCurrentApiKey();
  res.json({ ok: true });
});
