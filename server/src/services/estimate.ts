// 生成之前估算这次大概要花多少钱。
//
// 只是估算：不调用 AI，也不调用官方的计 token 接口，只用导入时估算的每个文件的 token 数，
// 按各个功能实际的做法（一次读完还是先写文件摘要、用哪个模型、最多输出多少）算一遍。
// 给出两个数："大约"按常见情况算，"最多"按每次请求都用满输出上限算，实际花费一般不会超过它。
import { MODELS, REQUEST_TOKEN_BUDGET } from "../lib/anthropic";
import { estimateCostUsd } from "../lib/pricing";
import { activeCompatConfig, activeProvider, PRESETS } from "../lib/providers";
import { prisma } from "../lib/prisma";
import { BATCH_ESTIMATED_TOKENS, DATA_LANGUAGES, MAX_SUMMARY_BATCHES } from "./overview";

export const ESTIMATE_KINDS = ["overview", "guide", "features", "trace", "concepts", "quiz", "defense", "tasks", "mastery"] as const;
export type EstimateKind = (typeof ESTIMATE_KINDS)[number];

// 下面这些系数是拿已有项目实际用掉的 token 校准过的（2026-12-13）。
// 导入时的估算比真正发出去的少三到五成（发给 AI 时每行还要加行号），"大约"按 1.45 倍、"最多"按 1.7 倍算
const TYPICAL_FACTOR = 1.45;
const HIGH_FACTOR = 1.7;
const PROMPT_OVERHEAD = 5000; // 每次请求的说明文字、项目基本信息和输出格式
const SUMMARY_TOKENS_PER_FILE = 150; // 一个文件的摘要大约多长
const PICKED_TOKENS = 45_000; // 出题、布置任务时最多挑这么多代码（见 quiz.ts、tasks.ts）
const LOCATED_TOKENS = 50_000; // 大项目追踪功能时最多带这么多相关代码（见 features.ts）
const MASTERY_FILES = 400; // 掌握度地图最多让 AI 分这么多个文件（见 mastery.ts）
// 结果"大约"超过这个数时，前端点按钮之后会再确认一次。一般只有特别大的项目（要分很多批写摘要）才会超过
export const CONFIRM_USD = 0.3;
// 算不出金额（没填价格）或者不花钱（本机模型）时，按要读的量来决定：超过这么多 token 也再确认一次（会很慢）
const CONFIRM_TOKENS = 1_500_000;

// 不值得出题的文件类型（和 quiz.ts 一致）
const NOT_CODE = new Set(["JSON", "YAML", "TOML", "XML", "Markdown", "文本", "CSV", "配置", "其他", "Jupyter Notebook"]);

interface Call {
  model: string;
  input: number;
  output: number;
}

export interface Estimate {
  kind: EstimateKind;
  provider: string; // 现在用的是哪家，显示用
  // 两个金额：没填价格时为 null（只能告诉使用者大概要读多少 token）
  typicalUsd: number | null;
  highUsd: number | null;
  free: boolean; // 不花钱（本机的模型）
  inputTokens: number; // 大约要发给 AI 读的 token 数（所有请求加起来）
  summaryBatches: number; // 要先分几批写文件摘要；0 表示不用写，或者之前已经写好了
  needsConfirm: boolean;
}

interface FileInfo {
  language: string;
  lineCount: number;
  tokenEstimate: number;
  summarized: boolean;
}

export async function estimateCost(projectId: string, kind: EstimateKind): Promise<Estimate | null> {
  const rows = await prisma.projectFile.findMany({
    where: { projectId },
    select: { language: true, lineCount: true, tokenEstimate: true, summary: true },
  });
  if (rows.length === 0 && !(await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } }))) return null;
  const files: FileInfo[] = rows.map((r) => ({ ...r, summarized: r.summary !== null }));

  const typical: Call[] = [];
  const high: Call[] = [];
  const both = (model: string, input: number, inputHigh: number, output: number, outputHigh: number) => {
    typical.push({ model, input, output });
    high.push({ model, input: inputHigh, output: outputHigh });
  };

  const projectTokens = files.reduce((n, f) => n + f.tokenEstimate, 0);
  // 整个项目能不能一次读完；读不完就要先分批写文件摘要（见 overview.ts 的路线 A / 路线 B）
  const large = projectTokens * TYPICAL_FACTOR + PROMPT_OVERHEAD > REQUEST_TOKEN_BUDGET;
  // 读整个项目（小项目）或者读所有文件摘要（大项目）的那一次请求，输入有多大
  const wholeInput = (factor: number) =>
    large
      ? Math.min(REQUEST_TOKEN_BUDGET, files.length * SUMMARY_TOKENS_PER_FILE + PROMPT_OVERHEAD)
      : Math.round(projectTokens * factor) + PROMPT_OVERHEAD;
  const whole = (model: string, output: number, outputHigh: number) =>
    both(model, wholeInput(TYPICAL_FACTOR), large ? REQUEST_TOKEN_BUDGET : wholeInput(HIGH_FACTOR), output, outputHigh);

  // 写文件摘要：只算还没写过的（写过的会直接复用，不再花钱）
  let summaryBatches = 0;
  const summarize = () => {
    const pending = files.filter(
      (f) => !f.summarized && f.lineCount > 0 && !(DATA_LANGUAGES.has(f.language) && f.tokenEstimate > 4000),
    );
    const tokens = Math.min(
      pending.reduce((n, f) => n + f.tokenEstimate, 0),
      BATCH_ESTIMATED_TOKENS * MAX_SUMMARY_BATCHES,
    );
    if (tokens === 0) return;
    summaryBatches = Math.ceil(tokens / BATCH_ESTIMATED_TOKENS);
    // 一批一次请求，分开算（Haiku 单次超过 10 万 token 会换成更贵的价格，合在一起算会算错）
    const perBatch = tokens / summaryBatches;
    for (let i = 0; i < summaryBatches; i++) {
      both(
        MODELS.summary,
        Math.round(perBatch * TYPICAL_FACTOR) + PROMPT_OVERHEAD,
        Math.round(perBatch * HIGH_FACTOR) + PROMPT_OVERHEAD,
        3000,
        16_000,
      );
    }
  };

  // 挑一部分代码来出题、布置任务
  const pickedCode = () => {
    const code = files.filter((f) => !NOT_CODE.has(f.language) && f.lineCount >= 8).reduce((n, f) => n + f.tokenEstimate, 0);
    const tokens = Math.min(code, PICKED_TOKENS);
    return [Math.round(tokens * TYPICAL_FACTOR) + PROMPT_OVERHEAD, Math.round(tokens * HIGH_FACTOR) + PROMPT_OVERHEAD] as const;
  };

  switch (kind) {
    case "overview":
      if (large) summarize();
      whole(MODELS.overview, 5000, 32_000);
      break;
    case "guide":
      summarize(); // 文件讲解就是每个文件的摘要，不管项目大小都要写
      break;
    case "features":
      if (large) summarize();
      whole(MODELS.featureList, 2000, 4000);
      break;
    case "trace":
      if (large) {
        summarize();
        whole(MODELS.locate, 2000, 4000); // 先根据摘要挑出相关文件
        const located = Math.round(LOCATED_TOKENS * TYPICAL_FACTOR) + PROMPT_OVERHEAD;
        both(MODELS.trace, located, REQUEST_TOKEN_BUDGET, 3000, 16_000);
      } else {
        whole(MODELS.trace, 3000, 16_000);
      }
      break;
    case "concepts":
      if (large) summarize();
      whole(MODELS.concepts, 6000, 16_000);
      break;
    case "defense": {
      // 准备话题一次，然后每回答一题评价一次（6 个话题，最多再追问 2 次）
      if (large) summarize();
      whole(MODELS.defense, 4000, 12_000);
      for (let i = 0; i < 8; i++) {
        if (i < 6) typical.push({ model: MODELS.defense, input: 6000, output: 700 });
        high.push({ model: MODELS.defense, input: 30_000, output: 6000 });
      }
      break;
    }
    case "quiz": {
      const [input, inputHigh] = pickedCode();
      both(MODELS.quiz, input, inputHigh, 8000, 16_000);
      break;
    }
    case "tasks": {
      const [input, inputHigh] = pickedCode();
      both(MODELS.tasks, input, inputHigh, 8000, 16_000);
      break;
    }
    case "mastery": {
      const count = Math.min(files.length, MASTERY_FILES);
      const input = count * 60 + PROMPT_OVERHEAD;
      both(MODELS.mastery, input, Math.min(REQUEST_TOKEN_BUDGET, input * 2), Math.max(2000, count * 30), 16_000);
      break;
    }
  }

  // 有一次请求算不出金额，整个就算不出
  const sum = (calls: Call[]): number | null => {
    let total = 0;
    for (const c of calls) {
      const cost = estimateCostUsd(c.model, c.input, c.output);
      if (cost === null) return null;
      total += cost;
    }
    return total;
  };
  const typicalUsd = sum(typical);
  const highUsd = sum(high);
  const inputTokens = typical.reduce((n, c) => n + c.input, 0);
  const compat = activeCompatConfig();
  const free = compat !== null && compat.prices.strong?.input === 0 && compat.prices.strong.output === 0 && compat.prices.fast?.input === 0 && compat.prices.fast.output === 0;
  return {
    kind,
    provider: PRESETS[activeProvider()].name,
    typicalUsd,
    highUsd: typicalUsd === null || highUsd === null ? null : Math.max(typicalUsd, highUsd),
    free,
    inputTokens,
    summaryBatches,
    needsConfirm: typicalUsd === null || free ? inputTokens >= CONFIRM_TOKENS : typicalUsd >= CONFIRM_USD,
  };
}
