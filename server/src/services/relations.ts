// 文件之间的联系：谁引用了谁。
// 不让 AI 猜，而是用规则直接读代码里的 import / require / from 等语句，再对应到项目里真实存在的文件。
// 对应不上的（第三方库、写错的路径）一律不算。每条联系都记下是在第几行引入的，学生可以自己去核对。
//
// 这里只读文本、做字符串匹配，不执行任何用户代码。

export interface FileRelation {
  from: string; // 引用别人的文件
  to: string; // 被引用的文件
  line: number | null; // 在 from 的第几行引入的；来自 AI 摘要的联系没有行号
  source: "import" | "ai"; // import：按规则从代码里读出来的；ai：规则不支持这种语言时，取自 AI 写的文件摘要
}

interface SourceFile {
  path: string;
  content: string;
}

// ---------- 路径小工具 ----------

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i);
}

function extOf(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}

// 把 "a/b/../c/./d" 整理成 "a/c/d"；跳出项目根目录的返回 null
function joinPath(base: string, relative: string): string | null {
  const parts = base === "" ? [] : base.split("/");
  for (const part of relative.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

// 一个文件所在目录以及它的所有上级目录，从近到远，最后是项目根目录 ""
function ancestors(path: string): string[] {
  const out: string[] = [];
  let dir = dirOf(path);
  for (;;) {
    out.push(dir);
    if (dir === "") break;
    dir = dirOf(dir);
  }
  return out;
}

// 去掉路径后面的 ?query 和 #hash
function stripQuery(spec: string): string {
  return spec.replace(/[?#].*$/, "");
}

// ---------- 各种语言的规则 ----------

type Finder = (file: SourceFile, lines: string[], has: (path: string) => boolean, all: string[]) => { to: string; line: number }[];

const JS_EXTS = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts", "vue", "svelte"];
const JS_TRY_EXTS = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts", "vue", "svelte", "json", "css", "scss", "less"];

// JS / TS 的引入路径 → 项目里的文件
function resolveJs(fromPath: string, rawSpec: string, has: (path: string) => boolean): string | null {
  const spec = stripQuery(rawSpec);
  let bases: string[];
  if (spec.startsWith("./") || spec.startsWith("../") || spec === "." || spec === "..") {
    const joined = joinPath(dirOf(fromPath), spec);
    bases = joined === null ? [] : [joined];
  } else if (spec.startsWith("@/") || spec.startsWith("~/")) {
    // 常见的路径别名：@/ 指向 src/。项目可能有好几层（如 client/src），所以每一级上级目录都试一下
    bases = ancestors(fromPath).map((dir) => (dir === "" ? "" : `${dir}/`) + `src/${spec.slice(2)}`);
  } else {
    return null; // 第三方库
  }
  for (const base of bases) {
    if (has(base)) return base;
    for (const ext of JS_TRY_EXTS) if (has(`${base}.${ext}`)) return `${base}.${ext}`;
    // TypeScript 项目里常把 ./x.ts 写成 ./x.js
    const swapped = base.replace(/\.(js|jsx|mjs|cjs)$/, "");
    if (swapped !== base) {
      for (const ext of ["ts", "tsx", "mts", "cts"]) if (has(`${swapped}.${ext}`)) return `${swapped}.${ext}`;
    }
    for (const ext of ["ts", "tsx", "js", "jsx", "mjs", "vue"]) if (has(`${base}/index.${ext}`)) return `${base}/index.${ext}`;
  }
  return null;
}

const JS_PATTERNS = [
  /\bfrom\s*["']([^"'\n]+)["']/g, // import x from '...' / export ... from '...'（多行 import 的最后一行也是这个样子）
  /^\s*import\s*["']([^"'\n]+)["']/g, // import '...'
  /\b(?:require|import)\s*\(\s*["']([^"'\n]+)["']\s*\)/g, // require('...') / import('...')
];

const findJs: Finder = (file, lines, has) => {
  const found: { to: string; line: number }[] = [];
  lines.forEach((line, i) => {
    const trimmed = line.trimStart();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) return; // 注释里的不算
    for (const pattern of JS_PATTERNS) {
      for (const match of line.matchAll(pattern)) {
        const to = resolveJs(file.path, match[1]!, has);
        if (to) found.push({ to, line: i + 1 });
      }
    }
  });
  return found;
};

// Python 的模块名（a.b.c）→ 项目里的文件
function resolvePython(fromPath: string, module: string, names: string[], has: (path: string) => boolean): string[] {
  const dots = module.match(/^\.+/)?.[0].length ?? 0;
  const parts = module.slice(dots).split(".").filter(Boolean);
  let roots: string[];
  if (dots > 0) {
    // 相对引入：一个点是当前目录，每多一个点往上一级
    const base = joinPath(dirOf(fromPath), "../".repeat(dots - 1));
    roots = base === null ? [] : [base];
  } else {
    roots = ancestors(fromPath);
  }
  const out: string[] = [];
  for (const root of roots) {
    const base = [root, ...parts].filter(Boolean).join("/");
    // from pkg import name：name 可能是 pkg 目录下的一个模块
    for (const name of names) {
      const sub = [base, name].filter(Boolean).join("/");
      if (has(`${sub}.py`)) out.push(`${sub}.py`);
      else if (has(`${sub}/__init__.py`)) out.push(`${sub}/__init__.py`);
    }
    if (parts.length > 0) {
      if (has(`${base}.py`)) out.push(`${base}.py`);
      else if (has(`${base}/__init__.py`)) out.push(`${base}/__init__.py`);
    }
    if (out.length > 0) break; // 离得最近的那一级找到了就不再往上找
  }
  return out;
}

const findPython: Finder = (file, lines, has) => {
  const found: { to: string; line: number }[] = [];
  lines.forEach((line, i) => {
    const from = line.match(/^\s*from\s+([.\w]+)\s+import\s+(.+)/);
    if (from) {
      const names = from[2]!
        .replace(/[()\\]/g, "")
        .split(",")
        .map((n) => n.trim().split(/\s+as\s+/)[0]!.trim())
        .filter((n) => /^\w+$/.test(n));
      for (const to of resolvePython(file.path, from[1]!, names, has)) found.push({ to, line: i + 1 });
      return;
    }
    const plain = line.match(/^\s*import\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*)\s*(?:#.*)?$/);
    if (plain) {
      for (const item of plain[1]!.split(",")) {
        const module = item.trim().split(/\s+as\s+/)[0]!.trim();
        for (const to of resolvePython(file.path, module, [], has)) found.push({ to, line: i + 1 });
      }
    }
  });
  return found;
};

// Java / Kotlin：import a.b.C → 路径以 a/b/C.java 结尾的文件
const findJava: Finder = (_file, lines, _has, all) => {
  const found: { to: string; line: number }[] = [];
  lines.forEach((line, i) => {
    const match = line.match(/^\s*import\s+(?:static\s+)?([\w.]+?)(?:\.\*)?\s*;?\s*$/);
    if (!match) return;
    const parts = match[1]!.split(".");
    // import static a.b.C.method 时，最后一段是方法名，所以去掉一段再试一次
    for (const cut of [parts, parts.slice(0, -1)]) {
      if (cut.length < 2) continue;
      const tail = cut.join("/");
      const hits = all.filter((p) => p === `${tail}.java` || p.endsWith(`/${tail}.java`) || p === `${tail}.kt` || p.endsWith(`/${tail}.kt`));
      if (hits.length === 1) {
        found.push({ to: hits[0]!, line: i + 1 });
        break;
      }
    }
  });
  return found;
};

// 网页和样式里写的地址 → 项目里的文件
function resolveUrl(fromPath: string, rawSpec: string, has: (path: string) => boolean, tryExts: string[] = []): string | null {
  const spec = stripQuery(rawSpec.trim());
  if (spec === "" || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(spec)) return null; // http:、data: 等外部地址
  const candidates: string[] = [];
  if (spec.startsWith("/")) {
    // 以 / 开头：相对网站根目录。根目录可能是这个文件的任意一级上级目录，或者其中的 public/
    for (const dir of ancestors(fromPath)) {
      const prefix = dir === "" ? "" : `${dir}/`;
      candidates.push(prefix + spec.slice(1), `${prefix}public/${spec.slice(1)}`);
    }
  } else {
    const joined = joinPath(dirOf(fromPath), spec);
    if (joined !== null) candidates.push(joined);
  }
  for (const base of candidates) {
    if (has(base)) return base;
    for (const ext of tryExts) if (has(`${base}.${ext}`)) return `${base}.${ext}`;
    // Sass 的局部文件名前面带下划线：@use 'vars' 对应 _vars.scss
    const slash = base.lastIndexOf("/");
    const partial = `${base.slice(0, slash + 1)}_${base.slice(slash + 1)}`;
    for (const ext of tryExts) if (has(`${partial}.${ext}`)) return `${partial}.${ext}`;
  }
  return null;
}

const findHtml: Finder = (file, lines, has) => {
  const found: { to: string; line: number }[] = [];
  lines.forEach((line, i) => {
    for (const match of line.matchAll(/<(?:script|link|iframe)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
      const to = resolveUrl(file.path, match[1]!, has);
      if (to) found.push({ to, line: i + 1 });
    }
  });
  return found;
};

const findCss: Finder = (file, lines, has) => {
  const found: { to: string; line: number }[] = [];
  lines.forEach((line, i) => {
    for (const match of line.matchAll(/@(?:import|use|forward)\s+(?:url\(\s*)?["']?([^"')\s;]+)/g)) {
      const to = resolveUrl(file.path, match[1]!, has, ["css", "scss", "sass", "less"]);
      if (to) found.push({ to, line: i + 1 });
    }
  });
  return found;
};

const FINDERS: Record<string, Finder> = {
  ...Object.fromEntries(JS_EXTS.map((ext) => [ext, findJs])),
  py: findPython,
  java: findJava,
  kt: findJava,
  html: findHtml,
  htm: findHtml,
  css: findCss,
  scss: findCss,
  sass: findCss,
  less: findCss,
};

// 规则支持这种文件吗（不支持的可以退回去用 AI 摘要里写的依赖）
export function hasImportRules(path: string): boolean {
  return extOf(path) in FINDERS;
}

// ---------- 对外的两个函数 ----------

// 按规则找出所有文件之间的引用关系。同一对文件只记第一次引入的那一行。
export function findImportRelations(files: SourceFile[]): FileRelation[] {
  const all = files.map((f) => f.path);
  const set = new Set(all);
  const has = (path: string) => set.has(path);
  const relations: FileRelation[] = [];
  for (const file of files) {
    const finder = FINDERS[extOf(file.path)];
    if (!finder) continue;
    const lines = file.content.split("\n");
    const seen = new Set<string>();
    for (const hit of finder(file, lines, has, all)) {
      if (hit.to === file.path || seen.has(hit.to)) continue;
      seen.add(hit.to);
      relations.push({ from: file.path, to: hit.to, line: hit.line, source: "import" });
    }
  }
  return relations;
}

// 规则不支持的语言：把 AI 摘要里写的"依赖"对应到真实文件。只有唯一对得上的才算，对不上的全部丢掉。
export function matchSummaryDependencies(fromPath: string, dependsOn: string[], allPaths: string[]): FileRelation[] {
  const relations: FileRelation[] = [];
  const seen = new Set<string>();
  for (const raw of dependsOn) {
    const dep = raw.trim().replace(/^\.\//, "").replace(/^\/+/, "");
    if (dep === "") continue;
    let hits = allPaths.filter((p) => p === dep || p.endsWith(`/${dep}`));
    if (hits.length === 0 && !dep.includes("/")) {
      // 只写了文件名、没写扩展名的情况：按"去掉扩展名的文件名"来对
      hits = allPaths.filter((p) => {
        const name = p.slice(p.lastIndexOf("/") + 1);
        const dot = name.lastIndexOf(".");
        return dot > 0 && name.slice(0, dot) === dep;
      });
    }
    const to = hits.length === 1 ? hits[0]! : null;
    if (!to || to === fromPath || seen.has(to)) continue;
    seen.add(to);
    relations.push({ from: fromPath, to, line: null, source: "ai" });
  }
  return relations;
}
