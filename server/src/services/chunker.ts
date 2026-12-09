// 代码切分：把每个文件按行切成若干块，并估算每块的 token 数。
// README 约束：单次 AI 请求不能超过 10 万 token。这里把每块控制在 8000 左右，
// 之后的功能可以把多块拼在一次请求里，仍然远低于上限。

export const CHUNK_MAX_TOKENS = 8000;

export interface Chunk {
  index: number;
  startLine: number; // 从 1 开始
  endLine: number; // 包含这一行
  tokenEstimate: number;
}

// 粗略估算 token 数：
// 英文、数字、符号大约 3 个字符 1 个 token；中文等其他字符按 1 个字 1.5 个 token。
// 实测比官方计数少两成左右，所以只用来决定在哪里切；真正调用 AI 前一律用官方接口重新数（见 lib/anthropic.ts）。
export function estimateTokens(text: string): number {
  let ascii = 0;
  let other = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) < 128) ascii++;
    else other++;
  }
  return Math.ceil(ascii / 3 + other * 1.5);
}

// 把内容拆成行。末尾的换行不算多出来的一行；空文件是 0 行。
export function splitLines(content: string): string[] {
  if (content === "") return [];
  const lines = content.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export function chunkLines(lines: string[], maxTokens = CHUNK_MAX_TOKENS): Chunk[] {
  const chunks: Chunk[] = [];
  if (lines.length === 0) return chunks;

  let start = 0; // 当前块的第一行（下标从 0 开始）
  let tokens = 0; // 当前块已累计的 token
  // 可以下刀的位置：空行之后的第一行。优先选"顶格写"的行（通常是新的函数 / 类的开头）。
  let cutTopLevel = -1;
  let cutAny = -1;
  let tokensAtTopLevel = 0;
  let tokensAtAny = 0;

  const push = (from: number, to: number, t: number) => {
    chunks.push({ index: chunks.length, startLine: from + 1, endLine: to + 1, tokenEstimate: t });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const lineTokens = estimateTokens(line) + 1; // +1 是换行

    // 放不下了：在合适的位置切一刀。用 while 是因为切完之后剩下的部分加上这一行仍可能放不下
    while (tokens > 0 && tokens + lineTokens > maxTokens) {
      let cut = i;
      let cutTokens = tokens;
      if (cutTopLevel > start) {
        cut = cutTopLevel;
        cutTokens = tokensAtTopLevel;
      } else if (cutAny > start) {
        cut = cutAny;
        cutTokens = tokensAtAny;
      }
      push(start, cut - 1, cutTokens);
      tokens -= cutTokens;
      start = cut;
      cutTopLevel = -1;
      cutAny = -1;
    }

    // 记录候选下刀位置：上一行是空行、这一行不是；并且块已经用了一半以上（避免切出很碎的小块）
    if (i > start && tokens >= maxTokens / 2 && line.trim() !== "" && lines[i - 1]!.trim() === "") {
      cutAny = i;
      tokensAtAny = tokens;
      if (!/^\s/.test(line)) {
        cutTopLevel = i;
        tokensAtTopLevel = tokens;
      }
    }

    tokens += lineTokens;
  }
  push(start, lines.length - 1, tokens);
  return chunks;
}
