# 0009. 文件引用关系按规则解析，不让 AI 猜

## 状态

已采纳

## 日期

2026-12-09（2026-12-30 事后补记）

## 背景

文件讲解页要画出一个文件用到了谁、谁用到了它。这种关系明确写在代码的 import、require、from 等语句里，可以准确得到。

## 决定

- 用规则读代码里的引用语句，再对应到项目里真实存在的文件，并记下在第几行引入。第三方库和对应不上的路径不算。
- 支持 JS、TS、Vue、Svelte、Python、Java、Kotlin、HTML、CSS、SCSS、LESS。能处理相对路径、`@/` 别名、省略扩展名、`index` 文件和 Python 的包。
- 其他语言退回到 AI 摘要里写的依赖，只保留能对上真实文件的，在图上画成虚线并标明是 AI 推测。

## 考虑过的其他方案

- **全部让 AI 判断**。没有采用，因为能用规则准确得到的东西不需要猜。只在没有规则的语言里作为后备。

其他方案当时没有记录，例如用各语言的语法解析器。

## 后果

- 主流语言的关系图可以核对，也不花 token。
- 规则是字符串匹配，不是完整的语法分析。写法特别的引用（例如运行时拼出来的路径）会漏掉。
- 支持一种新语言要自己写规则。

## 依据

- [`docs/progress.md`](../progress.md) 第 5 步
- [`server/src/services/relations.ts`](../../server/src/services/relations.ts)
- [`client/src/components/RelationDiagram.tsx`](../../client/src/components/RelationDiagram.tsx)
