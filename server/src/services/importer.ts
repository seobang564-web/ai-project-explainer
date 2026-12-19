// 项目导入：读取 zip（来自上传或 GitHub），过滤掉无关文件，返回保留下来的文本文件。
// 全程只在内存里读取，不把压缩包解压到磁盘，更不会执行里面的任何代码。
import yauzl from "yauzl";
import { LOGIN_REQUIRED } from "../lib/mode";

// 可以直接告诉用户的错误（带 HTTP 状态码和中文说明）
export class ImportError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const MB = 1024 * 1024;

// 导入的上限。
//   本机模式：压缩包大小、文件大小、文件数量都不设上限（LIMITS 为 null）——用的是使用者自己电脑的内存。
//   登录模式：很多人共用一台服务器，压缩包又是整个读进内存的，一个超大的包就可能把服务器拖垮，所以要有上限。
export const LIMITS = LOGIN_REQUIRED
  ? {
      maxZipBytes: 100 * MB, // 上传的 zip / 从 GitHub 下载的 zip 最大体积
      maxFileBytes: 5 * MB, // 单个文件最大体积，超过的跳过
      maxFiles: 500, // 最多保留多少个文件
      maxTotalBytes: 50 * MB, // 保留文件解压后的总体积上限（防止压缩炸弹）
      maxEntries: 200_000, // zip 里最多允许多少个条目
    }
  : null;

export const ZIP_TOO_BIG = "压缩包超过 100MB，太大了。请删掉 node_modules、构建产物等目录后重新打包";

// 下面这个不是上限，而是用来认出"压缩过或机器生成的代码"：单行超过这个长度的文件没有讲解价值，跳过。
const GENERATED_LINE_CHARS = 20_000;

export interface ImportedFile {
  path: string; // 相对项目根目录，用 / 分隔
  content: string; // 换行统一为 \n
  sizeBytes: number;
}

// 各种原因跳过的文件数
export interface SkippedCounts {
  ignoredDir: number; // 在 node_modules、.git、dist 等目录里
  ignoredFile: number; // 锁文件、.env、日志、压缩过的 js 等
  binary: number; // 图片、字体、压缩包等二进制文件
  tooLarge?: number; // 登录模式（或旧版本）导入的项目才有：超过单文件大小上限
  generated: number; // 有超长行，像是压缩或生成的代码
  encoding: number; // 不是 UTF-8 / GBK 文本
  overLimit?: number; // 登录模式（或旧版本）导入的项目才有：超过文件数或总体积上限
}

export interface ImportResult {
  files: ImportedFile[];
  skipped: SkippedCounts;
}

// ---------- 过滤规则 ----------

const IGNORED_DIRS = new Set([
  "node_modules", "bower_components", "vendor", "site-packages", "Pods",
  ".git", ".svn", ".hg",
  "dist", "build", "out", "target", "obj", "coverage",
  ".next", ".nuxt", ".output", ".svelte-kit", ".angular", ".vercel", ".turbo",
  ".cache", ".parcel-cache", ".gradle", ".dart_tool", "DerivedData",
  "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", ".tox", ".ipynb_checkpoints",
  ".venv", "venv",
  ".idea", ".vscode", "__MACOSX",
]);

const IGNORED_FILES = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb",
  "poetry.lock", "pipfile.lock", "uv.lock", "cargo.lock", "composer.lock", "gemfile.lock", "go.sum",
  ".ds_store", "thumbs.db", "desktop.ini",
]);

const IGNORED_SUFFIXES = [".min.js", ".min.css", ".map", ".log", ".tsbuildinfo"];

// .env 里通常有密钥，不读取；只保留示例文件
const ENV_EXAMPLE = /^\.env\.(example|sample|template|dist)$/;

const BINARY_EXTENSIONS = new Set([
  // 图片
  "png", "jpg", "jpeg", "gif", "bmp", "ico", "icns", "webp", "avif", "svg", "tif", "tiff", "psd", "ai", "sketch", "fig",
  // 音视频
  "mp3", "wav", "flac", "ogg", "m4a", "mp4", "mov", "avi", "mkv", "webm", "flv",
  // 文档
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
  // 压缩包
  "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "tgz",
  // 编译产物
  "jar", "war", "class", "exe", "dll", "so", "dylib", "o", "a", "lib", "bin", "dat", "pyc", "pyo", "pyd", "wasm",
  // 字体
  "woff", "woff2", "ttf", "otf", "eot",
  // 数据库和模型权重
  "db", "sqlite", "sqlite3", "mdb", "pkl", "pickle", "npy", "npz", "pt", "pth", "h5", "onnx", "ckpt", "safetensors", "parquet",
  // 安装包
  "apk", "ipa", "dmg", "iso",
]);

type SkipReason = keyof SkippedCounts;

// 只看路径就能判断要不要跳过；返回 null 表示先保留
function skipReasonByPath(path: string): SkipReason | null {
  const segments = path.split("/");
  const fileName = segments[segments.length - 1]!;
  for (const dir of segments.slice(0, -1)) {
    if (IGNORED_DIRS.has(dir) || dir.endsWith(".egg-info")) return "ignoredDir";
  }
  const lower = fileName.toLowerCase();
  if (IGNORED_FILES.has(lower)) return "ignoredFile";
  if (IGNORED_SUFFIXES.some((s) => lower.endsWith(s))) return "ignoredFile";
  if (lower === ".env" || (lower.startsWith(".env.") && !ENV_EXAMPLE.test(lower))) return "ignoredFile";
  const dot = lower.lastIndexOf(".");
  if (dot > 0 && BINARY_EXTENSIONS.has(lower.slice(dot + 1))) return "binary";
  return null;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });
const gbk = new TextDecoder("gb18030", { fatal: true });

// 把文件字节解码成文本。返回跳过原因或文本内容。
function decodeText(buf: Buffer): { text: string } | { skip: SkipReason } {
  // 前 8KB 里有 0 字节的，基本可以确定是二进制文件
  if (buf.subarray(0, 8192).includes(0)) return { skip: "binary" };
  let text: string;
  try {
    text = utf8.decode(buf);
  } catch {
    // Windows 上的旧项目（尤其是 C/C++、Java）常见 GBK 编码
    try {
      text = gbk.decode(buf);
    } catch {
      return { skip: "encoding" };
    }
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // 去掉 BOM
  text = text.replace(/\r\n?/g, "\n");
  // 有超长行的通常是压缩过或工具生成的代码，没有讲解价值
  let lineStart = 0;
  while (lineStart < text.length) {
    let lineEnd = text.indexOf("\n", lineStart);
    if (lineEnd === -1) lineEnd = text.length;
    if (lineEnd - lineStart > GENERATED_LINE_CHARS) return { skip: "generated" };
    lineStart = lineEnd + 1;
  }
  return { text };
}

// ---------- 读取 zip ----------

// zip 里的文件名：有 UTF-8 标记就按 UTF-8；没有的先试 UTF-8，不行再按 GBK（Windows 中文系统打的包）
function decodeEntryName(raw: Buffer, flags: number): string {
  if ((flags & 0x800) === 0) {
    try {
      return utf8.decode(raw);
    } catch {
      try {
        return gbk.decode(raw);
      } catch {
        return raw.toString("latin1");
      }
    }
  }
  return raw.toString("utf8");
}

function openZip(buffer: Buffer): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    // decodeStrings: false → 文件名由我们自己解码（为了支持 GBK），所以后面要手动校验文件名
    yauzl.fromBuffer(buffer, { lazyEntries: true, decodeStrings: false }, (err, zip) => {
      if (err || !zip) reject(new ImportError(400, "无法读取这个压缩包，请确认它是有效的 zip 文件"));
      else resolve(zip);
    });
  });
}

function readEntry(zip: yauzl.ZipFile, entry: yauzl.Entry): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (err, stream) => {
      if (err || !stream) return reject(err ?? new Error("无法读取条目"));
      const parts: Buffer[] = [];
      let size = 0;
      stream.on("data", (chunk: Buffer) => {
        size += chunk.length;
        // 双保险：实际解压出的大小超过上限就立刻停止（yauzl 自己也会校验声明的大小）
        if (LIMITS && size > LIMITS.maxFileBytes) {
          stream.destroy(new Error("条目实际大小超过上限"));
          return;
        }
        parts.push(chunk);
      });
      stream.on("error", reject);
      stream.on("end", () => resolve(Buffer.concat(parts)));
    });
  });
}

export async function readZip(buffer: Buffer): Promise<ImportResult> {
  // zip 文件以 "PK" 开头
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new ImportError(400, "请上传 zip 格式的压缩包");
  }
  const zip = await openZip(buffer);
  if (LIMITS && zip.entryCount > LIMITS.maxEntries) {
    zip.close();
    throw new ImportError(413, "压缩包里的文件太多了，请删掉 node_modules 等目录后重新打包");
  }

  const files: ImportedFile[] = [];
  const skipped: SkippedCounts = {
    ignoredDir: 0, ignoredFile: 0, binary: 0, generated: 0, encoding: 0,
    ...(LIMITS ? { tooLarge: 0, overLimit: 0 } : {}),
  };
  let totalBytes = 0;

  await new Promise<void>((resolve, reject) => {
    zip.on("error", () => reject(new ImportError(400, "压缩包已损坏，无法读取")));
    zip.on("end", resolve);
    zip.on("entry", (entry: yauzl.Entry) => {
      handleEntry(entry).then(() => zip.readEntry(), reject);
    });
    zip.readEntry();
  }).finally(() => zip.close());

  async function handleEntry(entry: yauzl.Entry) {
    const rawName = entry.fileName as unknown as Buffer;
    const path = decodeEntryName(rawName, entry.generalPurposeBitFlag).replace(/\\/g, "/");
    if (path.endsWith("/")) return; // 目录条目
    // 拒绝绝对路径和带 .. 的路径（虽然不写磁盘，路径还是会存库并展示）
    if (yauzl.validateFileName(path) !== null) {
      throw new ImportError(400, "压缩包里有不合法的文件路径");
    }
    const reason = skipReasonByPath(path);
    if (reason) {
      skipped[reason]++;
      return;
    }
    if (entry.isEncrypted()) {
      throw new ImportError(400, "不支持带密码的压缩包");
    }
    if (LIMITS) {
      if (entry.uncompressedSize > LIMITS.maxFileBytes) {
        skipped.tooLarge = (skipped.tooLarge ?? 0) + 1;
        return;
      }
      if (files.length >= LIMITS.maxFiles || totalBytes + entry.uncompressedSize > LIMITS.maxTotalBytes) {
        skipped.overLimit = (skipped.overLimit ?? 0) + 1;
        return;
      }
    }
    let data: Buffer;
    try {
      data = await readEntry(zip, entry);
    } catch {
      throw new ImportError(400, "压缩包已损坏，无法读取");
    }
    const decoded = decodeText(data);
    if ("skip" in decoded) {
      skipped[decoded.skip]++;
      return;
    }
    totalBytes += data.length;
    files.push({ path, content: decoded.text, sizeBytes: data.length });
  }

  return { files: stripCommonRoot(files), skipped };
}

// 很多压缩包（包括 GitHub 下载的）最外层只有一个文件夹，把这种"所有文件共用的外层文件夹"去掉。
// 可能套了不止一层（比如 桌面/我的项目/...），所以一层一层去，直到根目录下出现分叉。
function stripCommonRoot(files: ImportedFile[]): ImportedFile[] {
  let current = files;
  while (current.length > 0) {
    const first = current[0]!.path;
    const slash = first.indexOf("/");
    if (slash === -1) break;
    const prefix = first.slice(0, slash + 1);
    if (!current.every((f) => f.path.startsWith(prefix))) break;
    current = current.map((f) => ({ ...f, path: f.path.slice(prefix.length) }));
  }
  return current;
}

// ---------- GitHub ----------

export interface GithubRepo {
  owner: string;
  repo: string;
  ref: string | null; // 链接里带 /tree/<分支> 时的分支名
  url: string; // 规范化后的仓库地址
}

const NAME = /^[A-Za-z0-9_.-]+$/;

// 只接受 https://github.com/<owner>/<repo> 这种链接，其他一律拒绝
export function parseGithubUrl(input: string): GithubRepo {
  const bad = new ImportError(400, "请粘贴 GitHub 仓库链接，例如 https://github.com/用户名/仓库名");
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    throw bad;
  }
  if (url.hostname !== "github.com" && url.hostname !== "www.github.com") throw bad;
  if (url.username || url.password || url.port) throw bad;
  const parts = url.pathname.split("/").filter(Boolean);
  const owner = parts[0];
  const repo = parts[1]?.replace(/\.git$/, "");
  if (!owner || !repo || !NAME.test(owner) || !NAME.test(repo) || repo === "." || repo === "..") throw bad;
  let ref: string | null = null;
  if (parts[2] === "tree" && parts[3]) {
    let decodedRef: string;
    try {
      decodedRef = decodeURIComponent(parts[3]);
    } catch {
      throw bad;
    }
    if (!NAME.test(decodedRef)) throw bad;
    ref = decodedRef;
  }
  return { owner, repo, ref, url: `https://github.com/${owner}/${repo}` };
}

// 本机模式：大仓库下载得慢，给足时间，只是为了网络卡死时不会一直挂着。登录模式：最多等 2 分钟
const DOWNLOAD_TIMEOUT_MS = (LOGIN_REQUIRED ? 2 : 30) * 60_000;

// 下载公开仓库的 zip。地址是我们自己拼的，主机固定为 codeload.github.com，不会请求别的地方。
export async function downloadGithubZip(target: GithubRepo): Promise<Buffer> {
  const refPath = target.ref ? `refs/heads/${encodeURIComponent(target.ref)}` : "HEAD";
  const zipUrl = `https://codeload.github.com/${target.owner}/${target.repo}/zip/${refPath}`;
  let res: Response;
  try {
    res = await fetch(zipUrl, { redirect: "error", signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  } catch {
    throw new ImportError(502, "连接 GitHub 失败，请稍后再试，或者改用上传 zip");
  }
  if (res.status === 404) {
    throw new ImportError(404, "找不到这个仓库或分支。只支持公开仓库，请检查链接");
  }
  if (!res.ok || !res.body) {
    throw new ImportError(502, `从 GitHub 下载失败（${res.status}），请稍后再试`);
  }

  const tooBig = new ImportError(413, "这个仓库超过 100MB，太大了");
  if (LIMITS && Number(res.headers.get("content-length") ?? 0) > LIMITS.maxZipBytes) throw tooBig;

  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (LIMITS && size > LIMITS.maxZipBytes) {
        await reader.cancel();
        throw tooBig;
      }
      parts.push(value);
    }
  } catch (err) {
    if (err instanceof ImportError) throw err;
    throw new ImportError(502, "从 GitHub 下载中断了，请稍后再试");
  }
  return Buffer.concat(parts);
}
