import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RawArticle, ScoredArticle } from '@daily-blog/core';

type PromptKey = 'scoring' | 'synthesis' | 'highlights' | 'style_guard';

const promptWarnings = new Set<string>();
const templateCache = new Map<PromptKey, string>();

const PROMPT_FILE_MAP: Record<PromptKey, string> = {
  scoring: 'scoring.zh.md',
  synthesis: 'synthesis.zh.md',
  highlights: 'highlights.zh.md',
  style_guard: 'style-guard.zh.md'
};

const DEFAULT_SCORING_TEMPLATE = `你是技术编辑部的选题策展人，需要判断“今天是否值得读”。

评分规则（每项 1-10 整数）：
- relevance: 对技术从业者的现实价值
- depth: 论证深度与信息密度
- timeliness: 与近期技术讨论的相关性
- originality: 观点或方法的新颖度

分类 category 只能是：ai-ml, security, engineering, tools, opinion, other。
关键词 keywords 给 2-4 个英文短词。

禁止：
- 空泛评价
- 套话
- 输出 JSON 之外的任何文字

待评估文章：
{{ARTICLES_BLOCK}}

返回 JSON：
{
  "results": [
    {
      "index": 0,
      "relevance": 8,
      "depth": 7,
      "timeliness": 9,
      "originality": 7,
      "category": "engineering",
      "keywords": ["rust", "compiler", "performance"]
    }
  ]
}`;

const DEFAULT_SYNTHESIS_TEMPLATE = `你是中文科技编辑部作者，输出必须保守、可验证、无夸张语气。

要求：
1) titleZh：自然、准确、非机器翻译腔。
2) summary：4-6 句，直接进入要点，保留关键技术名词与结论。
3) reason：1 句客观判断，不能使用“颠覆性/必看/最强/致命”这类词。
4) reasonEvidence：1-2 条，必须引用摘要片段中的事实点（不得编造）。
5) linkAnalysis：
   - whyRead: 一句话
   - keyEvidence: 2-4 条具体论据
   - credibilitySignals: 2-3 条来源可信信号
   - targetReaders: 2-4 类读者
   - caveats: 1-3 条局限或不确定性

风格守卫：
- 禁止“这篇文章介绍了…”“值得一看”等空话
- 禁止模板化鸡汤与营销措辞
- 不要编造原文没有给出的事实
- 输出严格 JSON

文章列表：
{{ARTICLES_BLOCK}}

返回 JSON：
{
  "results": [
    {
      "index": 0,
      "titleZh": "中文标题",
      "summary": "中文摘要",
      "reason": "推荐理由",
      "reasonEvidence": ["证据1"],
      "linkAnalysis": {
        "whyRead": "...",
        "keyEvidence": ["..."],
        "credibilitySignals": ["..."],
        "targetReaders": ["..."],
        "caveats": ["..."]
      }
    }
  ]
}`;

const DEFAULT_HIGHLIGHTS_TEMPLATE = `根据下面的当日技术精选，写 3-5 句中文“今日看点”。
要求：
- 归纳 2-3 个趋势，不逐条复述文章
- 风格像科技媒体导语，克制、具体、证据导向
- 避免“颠覆性/史诗级/必看/最强/致命”等夸张词
- 每句都要能在候选列表中找到对应依据
- 不使用“AI 正在改变世界”这类空泛句式

候选：
{{ARTICLES_BLOCK}}

直接返回纯文本，不要 JSON。`;

const DEFAULT_STYLE_GUARD_TEMPLATE = `请将以下中文技术摘要改写为保守、证据导向、无夸张语气的表达。
要求：
1. 仅保留事实判断，不要营销词。
2. 不得新增原文没有的事实。
3. 输出 JSON：{"summary":"...","reason":"...","whyRead":"..."}。

输入：
summary: {{SUMMARY}}
reason: {{REASON}}
whyRead: {{WHY_READ}}`;

function workspaceRoot(): string {
  return process.env.INIT_CWD ?? process.cwd();
}

function loadTemplateFromSkill(key: PromptKey): string | null {
  const path = resolve(workspaceRoot(), 'skills/prompt-editorial/references', PROMPT_FILE_MAP[key]);
  if (!existsSync(path)) {
    promptWarnings.add(`prompt template missing: ${path}, fallback to built-in ${key}`);
    return null;
  }

  try {
    const content = readFileSync(path, 'utf8').trim();
    if (!content) {
      promptWarnings.add(`prompt template empty: ${path}, fallback to built-in ${key}`);
      return null;
    }
    return content;
  } catch {
    promptWarnings.add(`prompt template unreadable: ${path}, fallback to built-in ${key}`);
    return null;
  }
}

function getTemplate(key: PromptKey): string {
  const cached = templateCache.get(key);
  if (cached) return cached;

  const loaded = loadTemplateFromSkill(key);
  const fallback =
    key === 'scoring'
      ? DEFAULT_SCORING_TEMPLATE
      : key === 'synthesis'
      ? DEFAULT_SYNTHESIS_TEMPLATE
      : key === 'highlights'
      ? DEFAULT_HIGHLIGHTS_TEMPLATE
      : DEFAULT_STYLE_GUARD_TEMPLATE;

  const selected = loaded ?? fallback;
  templateCache.set(key, selected);
  return selected;
}

function renderTemplate(template: string, replacements: Record<string, string>): string {
  let output = template;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.replaceAll(`{{${token}}}`, value);
  }
  return output;
}

export function resetPromptLoadWarnings(): void {
  promptWarnings.clear();
  templateCache.clear();
}

export function getPromptLoadWarnings(): string[] {
  return [...promptWarnings];
}

export function buildScoringPrompt(
  articles: Array<{ index: number; title: string; excerpt: string; sourceName: string; publishedAt: string }>
): string {
  const block = articles
    .map(
      (item) =>
        `Index ${item.index}\n来源: ${item.sourceName}\n发布时间: ${item.publishedAt}\n标题: ${item.title}\n摘要: ${item.excerpt.slice(0, 360)}`
    )
    .join('\n\n---\n\n');

  return renderTemplate(getTemplate('scoring'), {
    ARTICLES_BLOCK: block
  });
}

export function buildSynthesisPrompt(
  articles: Array<{ index: number; title: string; link: string; excerpt: string; sourceName: string }>
): string {
  const block = articles
    .map(
      (item) =>
        `Index ${item.index}\n来源: ${item.sourceName}\n标题: ${item.title}\n链接: ${item.link}\n摘要片段: ${item.excerpt.slice(0, 640)}`
    )
    .join('\n\n---\n\n');

  return renderTemplate(getTemplate('synthesis'), {
    ARTICLES_BLOCK: block
  });
}

export function buildHighlightsPrompt(items: ScoredArticle[]): string {
  const block = items
    .slice(0, 12)
    .map((item, idx) => `${idx + 1}. [${item.category}] ${item.title} | 关键词: ${item.keywords.join(', ')}`)
    .join('\n');

  return renderTemplate(getTemplate('highlights'), {
    ARTICLES_BLOCK: block
  });
}

export function buildStyleGuardPrompt(summary: string, reason: string, whyRead: string): string {
  return renderTemplate(getTemplate('style_guard'), {
    SUMMARY: summary,
    REASON: reason,
    WHY_READ: whyRead
  });
}

export function buildLocalFallbackHighlights(items: RawArticle[]): string {
  const topics = new Map<string, number>();
  for (const item of items) {
    const text = `${item.title} ${item.excerpt}`.toLowerCase();
    const dictionary = ['llm', 'security', 'rust', 'python', 'inference', 'open source', 'database'];
    for (const keyword of dictionary) {
      if (text.includes(keyword)) {
        topics.set(keyword, (topics.get(keyword) ?? 0) + 1);
      }
    }
  }

  const top = [...topics.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([word]) => word);

  if (top.length === 0) {
    return '今天的入选内容以工程实践和工具迭代为主，建议优先阅读评分最高的前三篇，快速把握关键变化。';
  }

  return `今天的讨论集中在 ${top.join('、')} 等方向。入选文章整体强调“可落地的工程方法”与“真实场景验证”，建议先看 Top 3 再按标签深入。`;
}
