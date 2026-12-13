import { Router } from "express";
import { z } from "zod";
import {
  apiKeyStatus,
  clearApiKey,
  providerInputSchema,
  providerSettings,
  saveApiKey,
  saveProvider,
  SettingsError,
  spendingSummary,
  testCurrentApiKey,
} from "../services/settings";

export const settingsRouter = Router();

// 现在的设置：用哪家、有没有 key、从哪来、末四位；各家的预设和保存过的设置；以及累计花了多少钱
settingsRouter.get("/", async (_req, res) => {
  res.json({ apiKey: apiKeyStatus(), provider: providerSettings(), spending: await spendingSummary() });
});

// 切换用哪家 AI（换成别家时会先检测能不能用）
settingsRouter.put("/provider", async (req, res) => {
  const parsed = providerInputSchema.safeParse(req.body);
  if (!parsed.success) throw new SettingsError(400, "设置的内容不完整，请检查后再保存");
  await saveProvider(parsed.data);
  res.json({ apiKey: apiKeyStatus(), provider: providerSettings() });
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
