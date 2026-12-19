// 把"导入 → 解析 → 切分 → 存库"串起来，并负责把数据库里的记录整理成接口返回的格式。
import { createHash, randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma";
import { analyzeProject, detectLanguage, type Analysis, type Dependency } from "./analyzer";
import { chunkLines, estimateTokens, splitLines, CHUNK_MAX_TOKENS, type Chunk } from "./chunker";
import { ImportError, readZip, type SkippedCounts } from "./importer";

interface NewProject {
  userId: string; // 导入到谁名下
  name: string;
  source: "zip" | "github";
  sourceUrl: string | null;
  zip: Buffer;
}

// 导入一个项目。同一个用户导入过同一份代码时，直接返回已有的解析结果（cached: true）。
// 不同的用户导入同一份代码，各有各的一份，互不影响。
export async function importProject(input: NewProject): Promise<{ id: string; cached: boolean }> {
  // 1. 读 zip、过滤无关文件
  const { files, skipped } = await readZip(input.zip);
  if (files.length === 0) {
    throw new ImportError(400, "压缩包里没有找到可以解析的代码文件");
  }
  files.sort((a, b) => a.path.localeCompare(b.path));

  // 2. 用"路径 + 内容"算指纹，查缓存
  const hash = createHash("sha256");
  for (const f of files) hash.update(f.path).update("\0").update(f.content).update("\0");
  const contentHash = hash.digest("hex");

  const mine = { userId_contentHash: { userId: input.userId, contentHash } };
  const existing = await prisma.project.findUnique({ where: mine, select: { id: true } });
  if (existing) return { id: existing.id, cached: true };

  // 3. 切分：每个文件按行切块，估算 token
  const prepared = files.map((f) => {
    const lines = splitLines(f.content);
    const chunks: Chunk[] = chunkLines(lines);
    return {
      id: randomUUID(),
      path: f.path,
      language: detectLanguage(f.path),
      content: f.content,
      lineCount: lines.length,
      sizeBytes: f.sizeBytes,
      tokenEstimate: estimateTokens(f.content),
      chunks,
    };
  });

  // 4. 解析：语言、技术栈、依赖
  const analysis = analyzeProject(prepared);

  // 5. 存库（项目、文件、代码块在同一个事务里，要么都成功要么都不写）
  const projectId = randomUUID();
  const fileRows = prepared.map(({ chunks: _chunks, ...file }) => ({ ...file, projectId }));
  const chunkRows = prepared.flatMap((file) => file.chunks.map((c) => ({ ...c, fileId: file.id })));
  const skippedCount = Object.values(skipped).reduce((a, b) => a + b, 0);

  try {
    await prisma.$transaction([
      prisma.project.create({
        data: {
          id: projectId,
          userId: input.userId,
          name: input.name,
          source: input.source,
          sourceUrl: input.sourceUrl,
          contentHash,
          techStack: JSON.stringify({ languages: analysis.languages, technologies: analysis.technologies }),
          dependencies: JSON.stringify(analysis.dependencies),
          skipped: JSON.stringify(skipped),
          fileCount: prepared.length,
          totalLines: prepared.reduce((sum, f) => sum + f.lineCount, 0),
          totalTokens: prepared.reduce((sum, f) => sum + f.tokenEstimate, 0),
          chunkCount: chunkRows.length,
          skippedCount,
        },
      }),
      // 分批插入，避免一条 SQL 的参数太多
      ...batches(fileRows, 50).map((data) => prisma.projectFile.createMany({ data })),
      ...batches(chunkRows, 200).map((data) => prisma.codeChunk.createMany({ data })),
    ]);
  } catch (err) {
    // 两个相同的导入请求同时到达时，后一个会撞上唯一约束，这时返回先存进去的那个
    if (typeof err === "object" && err !== null && "code" in err && err.code === "P2002") {
      const winner = await prisma.project.findUnique({ where: mine, select: { id: true } });
      if (winner) return { id: winner.id, cached: true };
    }
    throw err;
  }
  return { id: projectId, cached: false };
}

function batches<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

// ---------- 整理成接口返回的格式 ----------

type TechStack = Pick<Analysis, "languages" | "technologies">;

interface ProjectRow {
  id: string;
  name: string;
  source: string;
  sourceUrl: string | null;
  techStack: string;
  fileCount: number;
  totalLines: number;
  totalTokens: number;
  chunkCount: number;
  skippedCount: number;
  createdAt: Date;
}

function summarize(p: ProjectRow) {
  const techStack = JSON.parse(p.techStack) as TechStack;
  return {
    id: p.id,
    name: p.name,
    source: p.source,
    sourceUrl: p.sourceUrl,
    fileCount: p.fileCount,
    totalLines: p.totalLines,
    totalTokens: p.totalTokens,
    chunkCount: p.chunkCount,
    skippedCount: p.skippedCount,
    createdAt: p.createdAt,
    techStack,
  };
}

// 一个用户自己的项目列表
export async function listProjects(userId: string) {
  const rows = await prisma.project.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
  return rows.map(summarize);
}

// 这个项目是不是这个用户的。别人的项目和不存在的项目不做区分，都是 false
export async function ownsProject(userId: string, id: string): Promise<boolean> {
  return (await prisma.project.count({ where: { id, userId } })) > 0;
}

// 有没有这个项目
export async function projectExists(id: string): Promise<boolean> {
  return (await prisma.project.count({ where: { id } })) > 0;
}

// 项目详情。不返回文件内容（这一步的页面不需要）。
export async function getProject(id: string) {
  const row = await prisma.project.findUnique({
    where: { id },
    include: {
      overview: { select: { status: true } },
      featureList: { select: { status: true } },
      fileGuide: { select: { status: true } },
      conceptList: { select: { status: true } },
      masteryMap: { select: { status: true } },
      _count: { select: { quizRounds: true, defenses: true, taskRounds: true } },
      files: {
        orderBy: { path: "asc" },
        select: {
          id: true, path: true, language: true, lineCount: true, sizeBytes: true, tokenEstimate: true,
          chunks: {
            orderBy: { index: "asc" },
            select: { index: true, startLine: true, endLine: true, tokenEstimate: true },
          },
        },
      },
    },
  });
  if (!row) return null;
  return {
    ...summarize(row),
    dependencies: JSON.parse(row.dependencies) as Dependency[],
    skipped: JSON.parse(row.skipped) as SkippedCounts,
    chunkMaxTokens: CHUNK_MAX_TOKENS,
    overviewStatus: row.overview?.status ?? null, // 全景图：null 还没生成 / running / done / failed
    featureListStatus: row.featureList?.status ?? null, // 按功能追踪的功能清单：同上
    fileGuideStatus: row.fileGuide?.status ?? null, // 文件讲解：同上
    conceptListStatus: row.conceptList?.status ?? null, // 概念清单：同上
    quizRoundCount: row._count.quizRounds, // 出过几组题
    defenseCount: row._count.defenses, // 开过几场答辩模拟
    taskRoundCount: row._count.taskRounds, // 布置过几组小改动任务
    masteryMapStatus: row.masteryMap?.status ?? null, // 掌握度地图的准备状态：同上
    files: row.files,
  };
}

// 删除一个项目，以及它的文件、讲解、答题、答辩、任务、掌握度等所有记录（数据库里都设了级联删除）。
// 花费记录（AiCall）不跟项目关联，会留下来，累计花费不会因为删项目而变少。
// 还有内容正在生成时不让删：生成任务写到一半发现项目没了会出错。
export type DeleteResult = "deleted" | "not_found" | "busy";

export async function deleteProject(id: string): Promise<DeleteResult> {
  const project = await prisma.project.findUnique({
    where: { id },
    select: {
      overview: { select: { status: true } },
      featureList: { select: { status: true } },
      fileGuide: { select: { status: true } },
      conceptList: { select: { status: true } },
      masteryMap: { select: { status: true } },
      _count: {
        select: {
          features: { where: { status: "running" } },
          quizRounds: { where: { status: "running" } },
          taskRounds: { where: { status: "running" } },
          defenses: { where: { status: "preparing" } },
        },
      },
    },
  });
  if (!project) return "not_found";
  const singles = [project.overview, project.featureList, project.fileGuide, project.conceptList, project.masteryMap];
  const counts = Object.values(project._count);
  if (singles.some((row) => row?.status === "running") || counts.some((n) => n > 0)) return "busy";
  await prisma.project.delete({ where: { id } });
  return "deleted";
}
