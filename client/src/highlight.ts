// 代码高亮（Shiki）。链路页面的代码片段和文件讲解页面的代码查看器共用。
import { useEffect, useState } from 'react'
import type { HighlighterCore, LanguageRegistration } from 'shiki/core'

// 文件扩展名 → Shiki 的语言名。不在表里的按纯文本显示（不上色）
const LANG_BY_EXT: Record<string, string> = {
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
  vue: 'vue', svelte: 'svelte', html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less',
  json: 'json', yaml: 'yaml', yml: 'yaml', toml: 'toml', xml: 'xml', md: 'markdown',
  py: 'python', java: 'java', kt: 'kotlin', go: 'go', rs: 'rust', php: 'php', rb: 'ruby',
  c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', cs: 'csharp', swift: 'swift', dart: 'dart',
  sql: 'sql', sh: 'bash', bash: 'bash', zsh: 'bash', prisma: 'prisma', wxml: 'html', wxss: 'css',
}

// 每种语言的语法规则是单独的文件，用到哪种才下载哪种
const LANG_LOADERS: Record<string, () => Promise<{ default: LanguageRegistration[] }>> = {
  typescript: () => import('shiki/langs/typescript.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  vue: () => import('shiki/langs/vue.mjs'),
  svelte: () => import('shiki/langs/svelte.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  scss: () => import('shiki/langs/scss.mjs'),
  less: () => import('shiki/langs/less.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  toml: () => import('shiki/langs/toml.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  kotlin: () => import('shiki/langs/kotlin.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  php: () => import('shiki/langs/php.mjs'),
  ruby: () => import('shiki/langs/ruby.mjs'),
  c: () => import('shiki/langs/c.mjs'),
  cpp: () => import('shiki/langs/cpp.mjs'),
  csharp: () => import('shiki/langs/csharp.mjs'),
  swift: () => import('shiki/langs/swift.mjs'),
  dart: () => import('shiki/langs/dart.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  bash: () => import('shiki/langs/bash.mjs'),
  prisma: () => import('shiki/langs/prisma.mjs'),
  docker: () => import('shiki/langs/docker.mjs'),
}

const THEME = 'github-light'

// Shiki（代码高亮）只在第一次要显示代码时才加载，不拖慢其他页面
let highlighter: Promise<HighlighterCore> | null = null
function loadHighlighter(): Promise<HighlighterCore> {
  highlighter ??= Promise.all([
    import('shiki/core'),
    import('shiki/engine/javascript'),
    import('shiki/themes/github-light.mjs'),
  ]).then(([core, engine, theme]) =>
    core.createHighlighterCore({
      themes: [theme.default],
      langs: [],
      // forgiving：个别语法规则浏览器的正则引擎不支持时跳过它，而不是整段高亮失败
      engine: engine.createJavaScriptRegexEngine({ forgiving: true }),
    }),
  )
  return highlighter
}

export async function highlight(code: string, lang: string): Promise<Token[][]> {
  const shiki = await loadHighlighter()
  if (!shiki.getLoadedLanguages().includes(lang)) {
    const grammar = await LANG_LOADERS[lang]!()
    await shiki.loadLanguage(grammar.default)
  }
  return shiki.codeToTokens(code, { lang, theme: THEME }).tokens
}

export function languageOf(path: string): string | null {
  const name = path.split('/').pop() ?? ''
  if (name === 'Dockerfile') return 'docker'
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  const lang = LANG_BY_EXT[ext]
  return lang && lang in LANG_LOADERS ? lang : null
}

export interface Token {
  content: string
  color?: string
}

// 给一段代码上色。返回每一行的"带颜色的小片段"；还没加载好、这种语言不支持、或者关掉了，就返回 null（照常显示不上色的代码）。
// code 变了以后，旧的结果不会套在新代码上。
export function useHighlightedLines(path: string, lines: string[], enabled = true): Token[][] | null {
  const code = lines.join('\n')
  const [result, setResult] = useState<{ code: string; tokens: Token[][] } | null>(null)

  useEffect(() => {
    const lang = languageOf(path)
    if (!lang || !enabled) return
    let cancelled = false
    highlight(code, lang)
      .then((tokens) => {
        if (!cancelled) setResult({ code, tokens })
      })
      .catch(() => undefined) // 高亮失败不影响阅读，保持不上色的显示
    return () => {
      cancelled = true
    }
  }, [code, path, enabled])

  return enabled && result?.code === code && result.tokens.length === lines.length ? result.tokens : null
}
