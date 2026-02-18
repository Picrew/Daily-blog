import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { languageDisplayName, languageFamily, languageShortTag, normalizeLanguageTag, type RawArticle, type ScoredArticle } from '@daily-blog/core';

type PromptKey = 'scoring' | 'synthesis' | 'highlights' | 'style_guard';

type LanguageFamily = 'zh' | 'en' | 'other';

const promptWarnings = new Set<string>();
const templateCache = new Map<string, string>();

const PROMPT_FILE_BASE: Record<PromptKey, string> = {
  scoring: 'scoring',
  synthesis: 'synthesis',
  highlights: 'highlights',
  style_guard: 'style-guard'
};

const DEFAULT_SCORING_TEMPLATE_ZH = `你是技术编辑部的选题策展人，需要判断“今天是否值得读”。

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

const DEFAULT_SYNTHESIS_TEMPLATE_ZH = `你是中文科技编辑部作者，输出必须保守、可验证、无夸张语气。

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
      "titleZh": "本地化标题",
      "summary": "本地化摘要",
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

const DEFAULT_HIGHLIGHTS_TEMPLATE_ZH = `根据下面的当日技术精选，写 3-5 句中文“今日看点”。
要求：
- 归纳 2-3 个趋势，不逐条复述文章
- 风格像科技媒体导语，克制、具体、证据导向
- 避免“颠覆性/史诗级/必看/最强/致命”等夸张词
- 每句都要能在候选列表中找到对应依据
- 不使用“AI 正在改变世界”这类空泛句式

候选：
{{ARTICLES_BLOCK}}

直接返回纯文本，不要 JSON。`;

const DEFAULT_STYLE_GUARD_TEMPLATE_ZH = `请将以下技术摘要改写为保守、证据导向、无夸张语气的表达。
要求：
1. 仅保留事实判断，不要营销词。
2. 不得新增原文没有的事实。
3. 输出 JSON：{"summary":"...","reason":"...","whyRead":"..."}。

输入：
summary: {{SUMMARY}}
reason: {{REASON}}
whyRead: {{WHY_READ}}`;

const DEFAULT_SCORING_TEMPLATE_EN = `You are the editorial scorer for a daily technical digest.

Score each item with integer 1-10:
- relevance: practical value for engineers
- depth: technical depth and evidence density
- timeliness: relevance to current engineering discussions
- originality: novelty of method, evidence, or perspective

category must be one of: ai-ml, security, engineering, tools, opinion, other.
keywords should be 2-4 short English terms.

Hard rules:
- output JSON only
- no extra explanations

Items:
{{ARTICLES_BLOCK}}

Return JSON:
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

const DEFAULT_SYNTHESIS_TEMPLATE_EN = `You are a technical editor writing concise, evidence-based digest entries.

Required fields:
1) titleZh: localized title in target language.
2) summary: 4-6 sentences, concrete and technical.
3) reason: one objective recommendation sentence.
4) reasonEvidence: 1-2 factual points grounded in input excerpt.
5) linkAnalysis:
   - whyRead
   - keyEvidence (2-4)
   - credibilitySignals (2-3)
   - targetReaders (2-4)
   - caveats (1-3)

Style guard:
- no hype words
- no generic praise
- no fabricated facts
- JSON only

Items:
{{ARTICLES_BLOCK}}

Return JSON:
{
  "results": [
    {
      "index": 0,
      "titleZh": "Localized title",
      "summary": "Localized summary",
      "reason": "Why selected",
      "reasonEvidence": ["Evidence"],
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

const DEFAULT_HIGHLIGHTS_TEMPLATE_EN = `Write 3-5 sentences of daily highlights from the selected technical items.
Requirements:
- summarize 2-3 macro trends
- do not rewrite item-by-item bullets
- conservative, evidence-oriented tone
- no hype wording
- plain text only

Items:
{{ARTICLES_BLOCK}}`;

const DEFAULT_STYLE_GUARD_TEMPLATE_EN = `Rewrite the following digest text into a conservative, evidence-based tone.
Rules:
1. Keep facts only, no marketing language.
2. Do not add any fact not present in input.
3. Output JSON only: {"summary":"...","reason":"...","whyRead":"..."}

Input:
summary: {{SUMMARY}}
reason: {{REASON}}
whyRead: {{WHY_READ}}`;

function workspaceRoot(): string {
  return process.env.INIT_CWD ?? process.cwd();
}

function templateFallbackByLanguage(key: PromptKey, family: LanguageFamily): string {
  if (family === 'zh') {
    if (key === 'scoring') return DEFAULT_SCORING_TEMPLATE_ZH;
    if (key === 'synthesis') return DEFAULT_SYNTHESIS_TEMPLATE_ZH;
    if (key === 'highlights') return DEFAULT_HIGHLIGHTS_TEMPLATE_ZH;
    return DEFAULT_STYLE_GUARD_TEMPLATE_ZH;
  }

  if (family === 'en' || family === 'other') {
    if (key === 'scoring') return DEFAULT_SCORING_TEMPLATE_EN;
    if (key === 'synthesis') return DEFAULT_SYNTHESIS_TEMPLATE_EN;
    if (key === 'highlights') return DEFAULT_HIGHLIGHTS_TEMPLATE_EN;
    return DEFAULT_STYLE_GUARD_TEMPLATE_EN;
  }

  if (key === 'scoring') return DEFAULT_SCORING_TEMPLATE_EN;
  if (key === 'synthesis') return DEFAULT_SYNTHESIS_TEMPLATE_EN;
  if (key === 'highlights') return DEFAULT_HIGHLIGHTS_TEMPLATE_EN;
  return DEFAULT_STYLE_GUARD_TEMPLATE_EN;
}

function resolveTemplateCandidates(key: PromptKey, language: string): string[] {
  const base = PROMPT_FILE_BASE[key];
  const normalized = normalizeLanguageTag(language).toLowerCase();
  const short = languageShortTag(language).toLowerCase();

  const candidates = [
    `${base}.${normalized}.md`,
    `${base}.${short}.md`,
    `${base}.en.md`,
    `${base}.zh.md`
  ];
  return [...new Set(candidates)];
}

function loadTemplateFromSkill(key: PromptKey, language: string): string | null {
  const dir = resolve(workspaceRoot(), 'skills/prompt-editorial/references');
  const files = resolveTemplateCandidates(key, language);

  for (const filename of files) {
    const path = resolve(dir, filename);
    if (!existsSync(path)) continue;
    try {
      const content = readFileSync(path, 'utf8').trim();
      if (content) return content;
    } catch {
      continue;
    }
  }

  promptWarnings.add(
    `prompt template missing for key=${key}, language=${language}; fallback to built-in ${key}; tried ${files.join(', ')}`
  );
  return null;
}

function getTemplate(key: PromptKey, language: string): string {
  const normalized = normalizeLanguageTag(language);
  const cacheKey = `${key}:${normalized}`;
  const cached = templateCache.get(cacheKey);
  if (cached) return cached;

  const loaded = loadTemplateFromSkill(key, normalized);
  const fallback = templateFallbackByLanguage(key, languageFamily(normalized));
  const selected = loaded ?? fallback;
  templateCache.set(cacheKey, selected);
  return selected;
}

function renderTemplate(template: string, replacements: Record<string, string>): string {
  let output = template;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.replaceAll(`{{${token}}}`, value);
  }
  return output;
}

function outputLanguageDirective(language: string): string {
  const normalized = normalizeLanguageTag(language);
  return `\n\nOutput Language Constraint:\n- Write every natural-language field strictly in ${languageDisplayName(normalized)} (language tag: ${normalized}).\n- Translate source-language sentences into the target language; do not keep full sentences in another language.\n- Keep technical terms, project names, and APIs in original form only when translation is ambiguous.\n- If any sentence is not in target language, rewrite it before final output.`;
}

export function resetPromptLoadWarnings(): void {
  promptWarnings.clear();
  templateCache.clear();
}

export function getPromptLoadWarnings(): string[] {
  return [...promptWarnings];
}

export function buildScoringPrompt(
  articles: Array<{ index: number; title: string; excerpt: string; sourceName: string; publishedAt: string }>,
  language = 'zh-CN'
): string {
  const normalized = normalizeLanguageTag(language);
  const en = languageFamily(normalized) === 'en';

  const block = articles
    .map(
      (item) =>
        en
          ? `Index ${item.index}\nSource: ${item.sourceName}\nPublished: ${item.publishedAt}\nTitle: ${item.title}\nExcerpt: ${item.excerpt.slice(0, 360)}`
          : `Index ${item.index}\n来源: ${item.sourceName}\n发布时间: ${item.publishedAt}\n标题: ${item.title}\n摘要: ${item.excerpt.slice(0, 360)}`
    )
    .join('\n\n---\n\n');

  return renderTemplate(getTemplate('scoring', normalized), {
    ARTICLES_BLOCK: block
  });
}

export function buildSynthesisPrompt(
  articles: Array<{ index: number; title: string; link: string; excerpt: string; sourceName: string }>,
  language = 'zh-CN'
): string {
  const normalized = normalizeLanguageTag(language);
  const en = languageFamily(normalized) === 'en';

  const block = articles
    .map(
      (item) =>
        en
          ? `Index ${item.index}\nSource: ${item.sourceName}\nTitle: ${item.title}\nLink: ${item.link}\nExcerpt: ${item.excerpt.slice(0, 640)}`
          : `Index ${item.index}\n来源: ${item.sourceName}\n标题: ${item.title}\n链接: ${item.link}\n摘要片段: ${item.excerpt.slice(0, 640)}`
    )
    .join('\n\n---\n\n');

  return `${renderTemplate(getTemplate('synthesis', normalized), {
    ARTICLES_BLOCK: block
  })}${outputLanguageDirective(normalized)}`;
}

export function buildHighlightsPrompt(items: ScoredArticle[], language = 'zh-CN'): string {
  const normalized = normalizeLanguageTag(language);
  const en = languageFamily(normalized) === 'en';

  const block = items
    .slice(0, 12)
    .map((item, idx) =>
      en
        ? `${idx + 1}. [${item.category}] ${item.title} | keywords: ${item.keywords.join(', ')}`
        : `${idx + 1}. [${item.category}] ${item.title} | 关键词: ${item.keywords.join(', ')}`
    )
    .join('\n');

  return `${renderTemplate(getTemplate('highlights', normalized), {
    ARTICLES_BLOCK: block
  })}${outputLanguageDirective(normalized)}`;
}

export function buildStyleGuardPrompt(summary: string, reason: string, whyRead: string, language = 'zh-CN'): string {
  const normalized = normalizeLanguageTag(language);
  return `${renderTemplate(getTemplate('style_guard', normalized), {
    SUMMARY: summary,
    REASON: reason,
    WHY_READ: whyRead
  })}${outputLanguageDirective(normalized)}`;
}

export function buildLocalFallbackHighlights(items: RawArticle[], language = 'zh-CN'): string {
  const normalized = normalizeLanguageTag(language);
  const en = languageFamily(normalized) !== 'zh';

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
    return en
      ? 'Today\'s selected entries focus on engineering practice and tool evolution. Start with the top three by score for a quick signal read.'
      : '今天的入选内容以工程实践和工具迭代为主，建议优先阅读评分最高的前三篇，快速把握关键变化。';
  }

  return en
    ? `Today\'s discussion concentrates on ${top.join(', ')}. The selected items emphasize practical engineering tradeoffs and evidence-backed execution details.`
    : `今天的讨论集中在 ${top.join('、')} 等方向。入选文章整体强调“可落地的工程方法”与“真实场景验证”，建议先看 Top 3 再按标签深入。`;
}
