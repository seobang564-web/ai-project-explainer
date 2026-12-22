// 项目解析（纯规则，不调用 AI）：识别每个文件的语言、项目用到的技术、依赖列表。
// 每一条结论都带上出处（哪个文件、第几行），方便学生自己核对。

export interface SourceFile {
  path: string;
  content: string;
  lineCount: number;
}

export interface LanguageStat {
  name: string;
  files: number;
  lines: number;
}

export interface Technology {
  name: string;
  category: string;
  evidence: { path: string; line: number | null };
}

export interface Dependency {
  name: string;
  version: string | null;
  kind: "runtime" | "dev";
  ecosystem: string; // npm / pip / maven / gradle / go / cargo / composer
  manifest: string; // 在哪个文件里声明的
  line: number | null;
}

export interface Analysis {
  languages: LanguageStat[];
  technologies: Technology[];
  dependencies: Dependency[];
}

// ---------- 语言识别 ----------

const LANGUAGE_BY_EXT: Record<string, string> = {
  ts: "TypeScript", tsx: "TypeScript", mts: "TypeScript", cts: "TypeScript",
  js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript",
  vue: "Vue", svelte: "Svelte",
  html: "HTML", htm: "HTML", css: "CSS", scss: "SCSS", sass: "SCSS", less: "Less",
  wxml: "WXML", wxss: "WXSS",
  py: "Python", ipynb: "Jupyter Notebook",
  java: "Java", kt: "Kotlin", kts: "Kotlin", scala: "Scala", jsp: "JSP",
  c: "C", h: "C", cpp: "C++", cc: "C++", cxx: "C++", hpp: "C++",
  cs: "C#", go: "Go", rs: "Rust", php: "PHP", rb: "Ruby", swift: "Swift", dart: "Dart", lua: "Lua", r: "R",
  sql: "SQL", prisma: "Prisma",
  sh: "Shell", bash: "Shell", zsh: "Shell", bat: "Batch", ps1: "PowerShell",
  json: "JSON", yaml: "YAML", yml: "YAML", toml: "TOML", xml: "XML", ini: "配置", cfg: "配置", conf: "配置",
  properties: "配置", gradle: "Gradle",
  md: "Markdown", markdown: "Markdown", txt: "文本", csv: "CSV",
  ejs: "模板", hbs: "模板", pug: "模板",
};

const LANGUAGE_BY_NAME: Record<string, string> = {
  dockerfile: "Dockerfile",
  makefile: "Makefile",
  "cmakelists.txt": "CMake",
  ".gitignore": "配置",
  ".env.example": "配置",
};

export function detectLanguage(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  if (LANGUAGE_BY_NAME[name]) return LANGUAGE_BY_NAME[name];
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "其他";
  return LANGUAGE_BY_EXT[name.slice(dot + 1)] ?? "其他";
}

// ---------- 已知技术：依赖名 → [展示名, 分类] ----------

type Known = Record<string, [string, string]>;

const FRONTEND = "前端";
const BACKEND = "后端";
const DATABASE = "数据库";
const TOOLING = "构建与工具";
const TESTING = "测试";
const AI = "AI 与数据";
const DESKTOP = "桌面与移动端";

const NPM_KNOWN: Known = {
  react: ["React", FRONTEND], vue: ["Vue", FRONTEND], "@angular/core": ["Angular", FRONTEND], svelte: ["Svelte", FRONTEND],
  next: ["Next.js", FRONTEND], nuxt: ["Nuxt", FRONTEND],
  "react-router": ["React Router", FRONTEND], "react-router-dom": ["React Router", FRONTEND], "vue-router": ["Vue Router", FRONTEND],
  redux: ["Redux", FRONTEND], "@reduxjs/toolkit": ["Redux", FRONTEND], zustand: ["Zustand", FRONTEND],
  pinia: ["Pinia", FRONTEND], vuex: ["Vuex", FRONTEND],
  antd: ["Ant Design", FRONTEND], "element-plus": ["Element Plus", FRONTEND], "element-ui": ["Element UI", FRONTEND],
  "@mui/material": ["MUI", FRONTEND], tailwindcss: ["Tailwind CSS", FRONTEND], bootstrap: ["Bootstrap", FRONTEND],
  sass: ["Sass", FRONTEND], axios: ["Axios", FRONTEND], echarts: ["ECharts", FRONTEND], "chart.js": ["Chart.js", FRONTEND],
  three: ["Three.js", FRONTEND], mermaid: ["Mermaid", FRONTEND], motion: ["Motion", FRONTEND], "framer-motion": ["Motion", FRONTEND],
  express: ["Express", BACKEND], koa: ["Koa", BACKEND], fastify: ["Fastify", BACKEND], "@nestjs/core": ["NestJS", BACKEND],
  "socket.io": ["Socket.IO", BACKEND], ws: ["WebSocket", BACKEND], jsonwebtoken: ["JWT", BACKEND],
  bcrypt: ["bcrypt", BACKEND], bcryptjs: ["bcrypt", BACKEND], passport: ["Passport", BACKEND], multer: ["Multer", BACKEND],
  zod: ["Zod", BACKEND],
  prisma: ["Prisma", DATABASE], "@prisma/client": ["Prisma", DATABASE], mongoose: ["MongoDB", DATABASE], mongodb: ["MongoDB", DATABASE],
  mysql: ["MySQL", DATABASE], mysql2: ["MySQL", DATABASE], pg: ["PostgreSQL", DATABASE],
  sqlite3: ["SQLite", DATABASE], "better-sqlite3": ["SQLite", DATABASE], redis: ["Redis", DATABASE], ioredis: ["Redis", DATABASE],
  sequelize: ["Sequelize", DATABASE], typeorm: ["TypeORM", DATABASE], "drizzle-orm": ["Drizzle", DATABASE],
  vite: ["Vite", TOOLING], webpack: ["Webpack", TOOLING], typescript: ["TypeScript", TOOLING], eslint: ["ESLint", TOOLING],
  jest: ["Jest", TESTING], vitest: ["Vitest", TESTING], cypress: ["Cypress", TESTING], "@playwright/test": ["Playwright", TESTING],
  electron: ["Electron", DESKTOP], "@tauri-apps/api": ["Tauri", DESKTOP], "react-native": ["React Native", DESKTOP],
  expo: ["Expo", DESKTOP], "@dcloudio/uni-app": ["uni-app", DESKTOP],
  openai: ["OpenAI SDK", AI], "@anthropic-ai/sdk": ["Claude SDK", AI], langchain: ["LangChain", AI],
};

const PIP_KNOWN: Known = {
  flask: ["Flask", BACKEND], django: ["Django", BACKEND], fastapi: ["FastAPI", BACKEND], tornado: ["Tornado", BACKEND],
  uvicorn: ["Uvicorn", BACKEND], gunicorn: ["Gunicorn", BACKEND], celery: ["Celery", BACKEND], pyjwt: ["JWT", BACKEND],
  requests: ["Requests", BACKEND],
  sqlalchemy: ["SQLAlchemy", DATABASE], pymysql: ["MySQL", DATABASE], "mysql-connector-python": ["MySQL", DATABASE],
  psycopg2: ["PostgreSQL", DATABASE], "psycopg2-binary": ["PostgreSQL", DATABASE], pymongo: ["MongoDB", DATABASE],
  redis: ["Redis", DATABASE],
  numpy: ["NumPy", AI], pandas: ["pandas", AI], matplotlib: ["Matplotlib", AI], "scikit-learn": ["scikit-learn", AI],
  torch: ["PyTorch", AI], tensorflow: ["TensorFlow", AI], keras: ["Keras", AI], "opencv-python": ["OpenCV", AI],
  transformers: ["Transformers", AI], openai: ["OpenAI SDK", AI], anthropic: ["Claude SDK", AI], langchain: ["LangChain", AI],
  streamlit: ["Streamlit", FRONTEND], gradio: ["Gradio", FRONTEND],
  beautifulsoup4: ["BeautifulSoup", TOOLING], scrapy: ["Scrapy", TOOLING], selenium: ["Selenium", TOOLING],
  pytest: ["pytest", TESTING],
  pyqt5: ["PyQt", DESKTOP], pyqt6: ["PyQt", DESKTOP], pyside6: ["PySide", DESKTOP], pygame: ["Pygame", DESKTOP],
};

// Java / Go 的依赖名是长坐标，用"包含某个片段"来匹配
const JVM_KNOWN: [string, string, string][] = [
  ["spring-boot", "Spring Boot", BACKEND], ["spring-security", "Spring Security", BACKEND],
  ["mybatis-plus", "MyBatis-Plus", DATABASE], ["mybatis", "MyBatis", DATABASE], ["data-jpa", "Spring Data JPA", DATABASE],
  ["mysql", "MySQL", DATABASE], ["postgresql", "PostgreSQL", DATABASE], ["redis", "Redis", DATABASE], ["druid", "Druid", DATABASE],
  ["jjwt", "JWT", BACKEND], ["java-jwt", "JWT", BACKEND], ["shiro", "Shiro", BACKEND], ["thymeleaf", "Thymeleaf", FRONTEND],
  ["lombok", "Lombok", TOOLING], ["junit", "JUnit", TESTING],
];

const GO_KNOWN: [string, string, string][] = [
  ["gin-gonic/gin", "Gin", BACKEND], ["labstack/echo", "Echo", BACKEND], ["gofiber/fiber", "Fiber", BACKEND],
  ["gorm.io/gorm", "GORM", DATABASE], ["go-sql-driver/mysql", "MySQL", DATABASE], ["go-redis", "Redis", DATABASE],
  ["golang-jwt", "JWT", BACKEND],
];

// 根据"项目里有某个文件"识别的技术：[文件名匹配, 展示名, 分类]
const FILE_SIGNALS: [RegExp, string, string][] = [
  [/(^|\/)Dockerfile$/i, "Docker", TOOLING],
  [/(^|\/)docker-compose\.ya?ml$/i, "Docker Compose", TOOLING],
  [/^\.github\/workflows\/.+\.ya?ml$/, "GitHub Actions", TOOLING],
  [/(^|\/)pom\.xml$/, "Maven", TOOLING],
  [/(^|\/)build\.gradle(\.kts)?$/, "Gradle", TOOLING],
  [/(^|\/)CMakeLists\.txt$/, "CMake", TOOLING],
  [/(^|\/)manage\.py$/, "Django", BACKEND],
  [/\.wxml$/, "微信小程序", DESKTOP],
];

// ---------- 依赖文件解析 ----------

// 在文件里找某段文字第一次出现在第几行（从 1 开始）
function lineOf(content: string, needle: string): number | null {
  const idx = content.indexOf(needle);
  if (idx === -1) return null;
  let line = 1;
  for (let i = 0; i < idx; i++) if (content.charCodeAt(i) === 10) line++;
  return line;
}

function lineAt(content: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i++) if (content.charCodeAt(i) === 10) line++;
  return line;
}

function isStringRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parsePackageJson(file: SourceFile): Dependency[] {
  let json: unknown;
  try {
    json = JSON.parse(file.content);
  } catch {
    return [];
  }
  if (!isStringRecord(json)) return [];
  const out: Dependency[] = [];
  for (const [field, kind] of [["dependencies", "runtime"], ["devDependencies", "dev"]] as const) {
    const deps = json[field];
    if (!isStringRecord(deps)) continue;
    for (const [name, version] of Object.entries(deps)) {
      out.push({
        name,
        version: typeof version === "string" ? version : null,
        kind,
        ecosystem: "npm",
        manifest: file.path,
        line: lineOf(file.content, `"${name}"`),
      });
    }
  }
  return out;
}

function parseComposerJson(file: SourceFile): Dependency[] {
  let json: unknown;
  try {
    json = JSON.parse(file.content);
  } catch {
    return [];
  }
  if (!isStringRecord(json)) return [];
  const out: Dependency[] = [];
  for (const [field, kind] of [["require", "runtime"], ["require-dev", "dev"]] as const) {
    const deps = json[field];
    if (!isStringRecord(deps)) continue;
    for (const [name, version] of Object.entries(deps)) {
      if (name === "php" || name.startsWith("ext-")) continue;
      out.push({
        name,
        version: typeof version === "string" ? version : null,
        kind,
        ecosystem: "composer",
        manifest: file.path,
        line: lineOf(file.content, `"${name}"`),
      });
    }
  }
  return out;
}

// 一行 pip 依赖，如 flask==3.0.0、requests>=2.0、uvicorn[standard]
function parsePipSpec(spec: string): { name: string; version: string | null } | null {
  const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(.*)$/.exec(spec.trim());
  if (!m) return null;
  const rest = m[2]!.split(";")[0]!.trim();
  return { name: m[1]!, version: rest === "" ? null : rest.replace(/^==\s*/, "") };
}

function parseRequirements(file: SourceFile): Dependency[] {
  const out: Dependency[] = [];
  file.content.split("\n").forEach((raw, i) => {
    const line = raw.split("#")[0]!.trim();
    if (line === "" || line.startsWith("-")) return;
    const spec = parsePipSpec(line);
    if (spec) out.push({ ...spec, kind: "runtime", ecosystem: "pip", manifest: file.path, line: i + 1 });
  });
  return out;
}

// 不引入 TOML 解析库，只按行读出常见写法
function parsePyproject(file: SourceFile): Dependency[] {
  const out: Dependency[] = [];
  let section = "";
  let inArray = false;
  file.content.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    const header = /^\[(.+)\]$/.exec(line);
    if (header) {
      section = header[1]!;
      inArray = false;
      return;
    }
    // [project] 下的 dependencies = ["flask>=3.0", ...]
    if (section === "project" && /^dependencies\s*=\s*\[/.test(line)) inArray = true;
    if (inArray) {
      for (const m of line.matchAll(/["']([^"']+)["']/g)) {
        const spec = parsePipSpec(m[1]!);
        if (spec) out.push({ ...spec, kind: "runtime", ecosystem: "pip", manifest: file.path, line: i + 1 });
      }
      if (line.includes("]")) inArray = false;
      return;
    }
    // Poetry：[tool.poetry.dependencies] 下的 flask = "^3.0"
    if (section === "tool.poetry.dependencies" || section === "tool.poetry.group.dev.dependencies") {
      const m = /^([A-Za-z0-9._-]+)\s*=\s*(?:"([^"]*)"|\{.*?version\s*=\s*"([^"]*)".*\})?/.exec(line);
      if (m && m[1] !== "python") {
        out.push({
          name: m[1]!,
          version: m[2] ?? m[3] ?? null,
          kind: section.includes("dev") ? "dev" : "runtime",
          ecosystem: "pip",
          manifest: file.path,
          line: i + 1,
        });
      }
    }
  });
  return out;
}

function parsePom(file: SourceFile): Dependency[] {
  const out: Dependency[] = [];
  for (const block of file.content.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)) {
    const body = block[1]!;
    const tag = (name: string) => new RegExp(`<${name}>\\s*([^<]+?)\\s*</${name}>`).exec(body)?.[1] ?? null;
    const groupId = tag("groupId");
    const artifactId = tag("artifactId");
    if (!artifactId) continue;
    out.push({
      name: groupId ? `${groupId}:${artifactId}` : artifactId,
      version: tag("version"),
      kind: tag("scope") === "test" ? "dev" : "runtime",
      ecosystem: "maven",
      manifest: file.path,
      line: lineAt(file.content, block.index),
    });
  }
  return out;
}

function parseGradle(file: SourceFile): Dependency[] {
  const out: Dependency[] = [];
  const re = /^\s*(implementation|api|compileOnly|runtimeOnly|annotationProcessor|testImplementation|testRuntimeOnly|androidTestImplementation)\s*\(?\s*["']([^"']+)["']/;
  file.content.split("\n").forEach((raw, i) => {
    const m = re.exec(raw);
    if (!m) return;
    const [group, artifact, version] = m[2]!.split(":");
    if (!group || !artifact) return;
    out.push({
      name: `${group}:${artifact}`,
      version: version ?? null,
      kind: m[1]!.toLowerCase().includes("test") ? "dev" : "runtime",
      ecosystem: "gradle",
      manifest: file.path,
      line: i + 1,
    });
  });
  return out;
}

function parseGoMod(file: SourceFile): Dependency[] {
  const out: Dependency[] = [];
  let inRequire = false;
  file.content.split("\n").forEach((raw, i) => {
    const line = raw.split("//")[0]!.trim();
    if (line.startsWith("require (")) {
      inRequire = true;
      return;
    }
    if (inRequire && line === ")") {
      inRequire = false;
      return;
    }
    const m = inRequire ? /^(\S+)\s+(\S+)$/.exec(line) : /^require\s+(\S+)\s+(\S+)$/.exec(line);
    if (m) out.push({ name: m[1]!, version: m[2]!, kind: "runtime", ecosystem: "go", manifest: file.path, line: i + 1 });
  });
  return out;
}

function parseCargo(file: SourceFile): Dependency[] {
  const out: Dependency[] = [];
  let section = "";
  file.content.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    const header = /^\[(.+)\]$/.exec(line);
    if (header) {
      section = header[1]!;
      return;
    }
    if (section !== "dependencies" && section !== "dev-dependencies") return;
    const m = /^([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]*)"|\{.*?version\s*=\s*"([^"]*)".*\})?/.exec(line);
    if (!m) return;
    out.push({
      name: m[1]!,
      version: m[2] ?? m[3] ?? null,
      kind: section === "dev-dependencies" ? "dev" : "runtime",
      ecosystem: "cargo",
      manifest: file.path,
      line: i + 1,
    });
  });
  return out;
}

function parseManifest(file: SourceFile): Dependency[] {
  const name = file.path.slice(file.path.lastIndexOf("/") + 1);
  if (name === "package.json") return parsePackageJson(file);
  if (name === "composer.json") return parseComposerJson(file);
  if (/^requirements[\w.-]*\.txt$/i.test(name)) return parseRequirements(file);
  if (name === "pyproject.toml") return parsePyproject(file);
  if (name === "pom.xml") return parsePom(file);
  if (name === "build.gradle" || name === "build.gradle.kts") return parseGradle(file);
  if (name === "go.mod") return parseGoMod(file);
  if (name === "Cargo.toml") return parseCargo(file);
  return [];
}

function knownTechnology(dep: Dependency): [string, string] | null {
  const lower = dep.name.toLowerCase();
  if (dep.ecosystem === "npm") return NPM_KNOWN[lower] ?? null;
  if (dep.ecosystem === "pip") return PIP_KNOWN[lower.replace(/_/g, "-")] ?? null;
  const table = dep.ecosystem === "go" ? GO_KNOWN : dep.ecosystem === "maven" || dep.ecosystem === "gradle" ? JVM_KNOWN : [];
  for (const [fragment, name, category] of table) {
    if (lower.includes(fragment)) return [name, category];
  }
  return null;
}

// ---------- 入口 ----------

// 不算"编程语言"的文件类型，不计入语言占比
const NOT_CODE = new Set(["JSON", "YAML", "TOML", "XML", "Markdown", "文本", "CSV", "配置", "其他", "Jupyter Notebook"]);

export function analyzeProject(files: SourceFile[]): Analysis {
  // 语言统计
  const byLanguage = new Map<string, LanguageStat>();
  for (const file of files) {
    const name = detectLanguage(file.path);
    if (NOT_CODE.has(name)) continue;
    const stat = byLanguage.get(name) ?? { name, files: 0, lines: 0 };
    stat.files++;
    stat.lines += file.lineCount;
    byLanguage.set(name, stat);
  }
  const languages = [...byLanguage.values()].sort((a, b) => b.lines - a.lines);

  // 依赖：按文件路径排序，保证每次结果顺序一致
  const dependencies: Dependency[] = [];
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    dependencies.push(...parseManifest(file));
  }

  // 技术栈：先看依赖，再看特征文件；同名只保留第一次出现的出处
  const technologies = new Map<string, Technology>();
  for (const dep of dependencies) {
    const known = knownTechnology(dep);
    if (known && !technologies.has(known[0])) {
      technologies.set(known[0], { name: known[0], category: known[1], evidence: { path: dep.manifest, line: dep.line } });
    }
  }
  for (const file of files) {
    for (const [pattern, name, category] of FILE_SIGNALS) {
      if (pattern.test(file.path) && !technologies.has(name)) {
        technologies.set(name, { name, category, evidence: { path: file.path, line: null } });
      }
    }
  }

  return { languages, technologies: [...technologies.values()], dependencies };
}
