import {
  estimateReadingTimeMinutes,
  languageFamily,
  normalizeLanguageTag,
  weightedScore,
  type DigestItem,
  type RawArticle,
  type ScoredArticle
} from '@daily-blog/core';
import type { ModelPipelineConfig as PipelineConfig } from '@daily-blog/config';
import { buildHighlightsPrompt, buildLocalFallbackHighlights, buildScoringPrompt, buildSynthesisPrompt } from './prompts.js';
import { scoreSchema, synthesisSchema } from './schemas.js';
import type { ChatMessage, TextCompletionClient } from './clientTypes.js';

interface ScoreRecord {
  relevance: number;
  depth: number;
  timeliness: number;
  originality: number;
  category: ScoredArticle['category'];
  keywords: string[];
}

export interface AiExecutionPolicy {
  scoringBatchSize: number;
  scoringConcurrency: number;
  synthesisBatchSize: number;
  synthesisConcurrency: number;
  requestTimeoutMs: number;
  providerLimits: Partial<Record<'openrouter' | 'siliconflow' | 'deepseek' | 'moonshot' | 'minimax', number>>;
}

export interface ScoreMetrics {
  batchCount: number;
}

export interface SynthesisMetrics {
  batchCount: number;
  jsonRetryCount: number;
  missingIndexRetryCount: number;
  fallbackCount: number;
}

export interface SynthesisResult {
  items: DigestItem[];
  warnings: string[];
  metrics: SynthesisMetrics;
}

export interface HighlightsResult {
  text: string;
  fallbackUsed: boolean;
}

const FALLBACK_REASON_TEMPLATES = {
  zh: [
    '内容覆盖了可验证的技术事实与实现细节，适合作为快速判断是否深读的入口。',
    '文章提供了明确的问题背景和方法线索，便于技术读者高效评估价值。',
    '该内容保留了关键工程信息，可用于后续深入阅读前的优先级判断。'
  ],
  en: [
    'The piece includes verifiable technical details and implementation signals for quick triage.',
    'It outlines a clear problem context and method path that supports fast engineering evaluation.',
    'The content captures concrete engineering evidence and helps prioritize deeper reading.'
  ]
} as const;

const FALLBACK_WHYREAD_TEMPLATES = {
  zh: [
    '可用于快速确认该主题的核心结论与工程取舍。',
    '适合用来建立问题上下文，再决定是否投入深读时间。',
    '有助于把握该方向的实现思路与风险边界。'
  ],
  en: [
    'Useful for quickly verifying key conclusions and engineering tradeoffs on this topic.',
    'Helps establish context before deciding whether to invest in a full read.',
    'Clarifies practical implementation direction and key risk boundaries.'
  ]
} as const;

function langMode(language: string): 'zh' | 'en' {
  return languageFamily(language) === 'zh' ? 'zh' : 'en';
}

function clampScore(input: number): number {
  return Math.max(1, Math.min(10, Math.round(input)));
}

function chunk<T>(items: T[], size: number): T[][] {
  const output: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    output.push(items.slice(i, i + size));
  }
  return output;
}

async function mapConcurrent<T, R>(
  input: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const result: R[] = new Array(input.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, input.length) }, async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= input.length) break;
      result[idx] = await fn(input[idx] as T, idx);
    }
  });

  await Promise.all(workers);
  return result;
}

function defaultScore(article: RawArticle): ScoredArticle {
  const scoreBreakdown = { relevance: 5, depth: 5, timeliness: 5, originality: 5 };
  return {
    ...article,
    scoreBreakdown,
    totalScore: weightedScore({ scoreBreakdown }),
    category: 'other',
    keywords: []
  };
}

function toMessages(prompt: string): ChatMessage[] {
  return [{ role: 'user', content: prompt }];
}

function policyWithDefaults(policy?: Partial<AiExecutionPolicy>): AiExecutionPolicy {
  return {
    scoringBatchSize: Math.max(1, policy?.scoringBatchSize ?? 10),
    scoringConcurrency: Math.max(1, policy?.scoringConcurrency ?? 2),
    synthesisBatchSize: Math.max(1, policy?.synthesisBatchSize ?? 6),
    synthesisConcurrency: Math.max(1, policy?.synthesisConcurrency ?? 2),
    requestTimeoutMs: Math.max(5000, policy?.requestTimeoutMs ?? 90000),
    providerLimits: policy?.providerLimits ?? {}
  };
}

function normalizeExcerpt(text: string): string {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  return trimmed.slice(0, 240);
}

function fallbackSummary(base: ScoredArticle, language: string): string {
  const mode = langMode(language);
  const excerpt = normalizeExcerpt(base.excerpt);
  if (!excerpt) {
    if (mode === 'en') {
      return `${base.title} provides a clear problem setup. Verify source details before deep reading.`;
    }
    return `${base.title} 提供了明确的问题背景，建议结合原文核对细节后再深入阅读。`;
  }

  if (mode === 'en') {
    return `${excerpt} The excerpt helps establish context and implementation direction. Confirm details in the source post.`;
  }
  return `${excerpt} 文中信息可用于快速理解问题背景与实现路径，建议结合原文补充上下文。`;
}

function fallbackDigestItem(base: ScoredArticle, rowIndex: number, language: string): DigestItem {
  const mode = langMode(language);
  const evidence = normalizeExcerpt(base.excerpt) || base.title;
  const reasonTemplates = mode === 'en' ? FALLBACK_REASON_TEMPLATES.en : FALLBACK_REASON_TEMPLATES.zh;
  const whyReadTemplates = mode === 'en' ? FALLBACK_WHYREAD_TEMPLATES.en : FALLBACK_WHYREAD_TEMPLATES.zh;
  const reason = reasonTemplates[rowIndex % reasonTemplates.length] ?? reasonTemplates[0]!;
  const whyRead = whyReadTemplates[rowIndex % whyReadTemplates.length] ?? whyReadTemplates[0]!;

  return {
    ...base,
    titleZh: base.title,
    summary: fallbackSummary(base, language),
    reason,
    reasonEvidence: [evidence],
    linkAnalysis: {
      whyRead,
      keyEvidence: [evidence],
      credibilitySignals:
        mode === 'en'
          ? [`Source: ${base.sourceName}`, `Published: ${base.publishedAt.slice(0, 10)}`]
          : [`来源：${base.sourceName}`, `发布时间：${base.publishedAt.slice(0, 10)}`],
      targetReaders:
        mode === 'en'
          ? ['Engineers', 'Technical leads']
          : ['工程师', '技术团队负责人'],
      caveats:
        mode === 'en'
          ? ['This entry used deterministic fallback text. Validate details in the original post.']
          : ['该条目由结构化兜底生成，建议以原文为准。']
    },
    readingTimeMinutes: estimateReadingTimeMinutes(`${base.title} ${base.excerpt}`)
  };
}

export async function scoreArticlesDetailed(
  articles: RawArticle[],
  client: TextCompletionClient,
  modelConfig: PipelineConfig,
  options?: Partial<AiExecutionPolicy>,
  language = 'zh-CN'
): Promise<{ items: ScoredArticle[]; metrics: ScoreMetrics }> {
  const normalizedLanguage = normalizeLanguageTag(language);
  const execution = policyWithDefaults(options);
  const byIndex = new Map<number, ScoreRecord>();
  const batches = chunk(
    articles.map((item, index) => ({
      index,
      title: item.title,
      sourceName: item.sourceName,
      excerpt: item.excerpt,
      publishedAt: item.publishedAt
    })),
    execution.scoringBatchSize
  );

  await mapConcurrent(batches, execution.scoringConcurrency, async (batch) => {
    try {
      const prompt = buildScoringPrompt(batch, normalizedLanguage);
      const response = await client.completeWithFallback(
        modelConfig.scoringModel,
        modelConfig.fallbackModels,
        async (modelName) =>
          client.completeText(modelName, toMessages(prompt), {
            temperature: 0.2,
            maxTokens: 4096,
            purpose: 'score_batch'
          })
      );

      const parsed = scoreSchema.parse(JSON.parse(response.replace(/^```json\s*/i, '').replace(/```$/, '').trim()));
      for (const row of parsed.results) {
        byIndex.set(row.index, {
          relevance: clampScore(row.relevance),
          depth: clampScore(row.depth),
          timeliness: clampScore(row.timeliness),
          originality: clampScore(row.originality),
          category: row.category,
          keywords: row.keywords.slice(0, 4)
        });
      }
    } catch {
      for (const row of batch) {
        byIndex.set(row.index, {
          relevance: 5,
          depth: 5,
          timeliness: 5,
          originality: 5,
          category: 'other',
          keywords: []
        });
      }
    }
  });

  return {
    items: articles.map((article, index) => {
      const score = byIndex.get(index);
      if (!score) return defaultScore(article);

      const scoreBreakdown = {
        relevance: score.relevance,
        depth: score.depth,
        timeliness: score.timeliness,
        originality: score.originality
      };

      return {
        ...article,
        scoreBreakdown,
        totalScore: weightedScore({ scoreBreakdown }),
        category: score.category,
        keywords: score.keywords
      };
    }),
    metrics: {
      batchCount: batches.length
    }
  };
}

export async function scoreArticles(
  articles: RawArticle[],
  client: TextCompletionClient,
  modelConfig: PipelineConfig,
  options?: Partial<AiExecutionPolicy>,
  language = 'zh-CN'
): Promise<ScoredArticle[]> {
  const result = await scoreArticlesDetailed(articles, client, modelConfig, options, language);
  return result.items;
}

export async function synthesizeItems(
  articles: ScoredArticle[],
  client: TextCompletionClient,
  modelConfig: PipelineConfig,
  options?: Partial<AiExecutionPolicy>,
  language = 'zh-CN'
): Promise<DigestItem[]> {
  const { items } = await synthesizeItemsDetailed(articles, client, modelConfig, options, language);
  return items;
}

export async function synthesizeItemsDetailed(
  articles: ScoredArticle[],
  client: TextCompletionClient,
  modelConfig: PipelineConfig,
  options?: Partial<AiExecutionPolicy>,
  language = 'zh-CN'
): Promise<SynthesisResult> {
  const normalizedLanguage = normalizeLanguageTag(language);
  const en = langMode(normalizedLanguage) === 'en';
  const execution = policyWithDefaults(options);
  const result = new Map<number, DigestItem>();
  const warnings: string[] = [];
  const metrics: SynthesisMetrics = {
    batchCount: 0,
    jsonRetryCount: 0,
    missingIndexRetryCount: 0,
    fallbackCount: 0
  };

  const batches = chunk(
    articles.map((item, index) => ({
      index,
      title: item.title,
      link: item.link,
      sourceName: item.sourceName,
      excerpt: item.excerpt
    })),
    execution.synthesisBatchSize
  );

  metrics.batchCount = batches.length;

  const parsePayload = (raw: string) => {
    const trimmed = raw.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    try {
      return synthesisSchema.parse(JSON.parse(trimmed));
    } catch {
      const start = trimmed.indexOf('{');
      const end = trimmed.lastIndexOf('}');
      if (start >= 0 && end > start) {
        const sliced = trimmed.slice(start, end + 1);
        return synthesisSchema.parse(JSON.parse(sliced));
      }
      throw new Error('invalid-json-payload');
    }
  };

  await mapConcurrent(batches, execution.synthesisConcurrency, async (batch) => {
    const expectedIndexes = new Set(batch.map((row) => row.index));
    const emitted = new Set<number>();

    const fillFallback = (rowIndex: number, reason: string): void => {
      const base = articles[rowIndex];
      if (!base) return;
      warnings.push(`synthesis fallback: index=${rowIndex}, reason=${reason}`);
      metrics.fallbackCount += 1;
      result.set(rowIndex, fallbackDigestItem(base, rowIndex, normalizedLanguage));
    };

    const applyParsedRows = (rows: ReturnType<typeof synthesisSchema.parse>['results'], allowed: Set<number>): void => {
      for (const row of rows) {
        if (!allowed.has(row.index)) {
          warnings.push(`synthesis dropped unexpected index=${row.index}`);
          continue;
        }

        const base = articles[row.index];
        if (!base) continue;
        emitted.add(row.index);

        result.set(row.index, {
          ...base,
          titleZh: row.titleZh,
          summary: row.summary,
          reason: row.reason,
          reasonEvidence: row.reasonEvidence.slice(0, 2),
          linkAnalysis: {
            whyRead: row.linkAnalysis.whyRead,
            keyEvidence: row.linkAnalysis.keyEvidence.slice(0, 4),
            credibilitySignals: row.linkAnalysis.credibilitySignals.slice(0, 3),
            targetReaders: row.linkAnalysis.targetReaders.slice(0, 4),
            caveats: row.linkAnalysis.caveats.slice(0, 3)
          },
          readingTimeMinutes: estimateReadingTimeMinutes(`${row.summary} ${base.excerpt}`)
        });
      }
    };

    try {
      const prompt = buildSynthesisPrompt(batch, normalizedLanguage);
      const raw = await client.completeWithFallback(
        modelConfig.summaryModel,
        modelConfig.fallbackModels,
        async (modelName) =>
          client.completeText(modelName, toMessages(prompt), {
            temperature: 0.4,
            maxTokens: 8192,
            purpose: 'synthesize_batch'
          })
      );

      try {
        const parsed = parsePayload(raw);
        applyParsedRows(parsed.results, expectedIndexes);
      } catch {
        const retryPrompt = `${prompt}\n\n${
          en
            ? 'Your previous output was not valid JSON. Return strict JSON only with no extra text.'
            : '上一次输出不是合法 JSON。请严格只输出 JSON，禁止任何额外文本。'
        }`;
        const retried = await client.completeWithFallback(
          modelConfig.summaryModel,
          modelConfig.fallbackModels,
          async (modelName) =>
            client.completeText(modelName, toMessages(retryPrompt), {
              temperature: 0.2,
              maxTokens: 8192,
              purpose: 'synthesize_batch'
            })
        );
        const parsed = parsePayload(retried);
        applyParsedRows(parsed.results, expectedIndexes);
        metrics.jsonRetryCount += 1;
        warnings.push(`synthesis json-retry succeeded for batch size=${batch.length}`);
      }

      const missingIndexes = [...expectedIndexes].filter((idx) => !emitted.has(idx));
      if (missingIndexes.length > 0) {
        const missingRows = batch.filter((row) => missingIndexes.includes(row.index));
        const missingPrompt = `${buildSynthesisPrompt(missingRows, normalizedLanguage)}\n\n${
          en
            ? 'You missed some indexes. Output JSON for only these indexes. Do not repeat other indexes.'
            : '你刚才遗漏了部分 index。只输出这些 index 的 JSON 结果，不要重复其它 index。'
        }`;

        try {
          const secondRaw = await client.completeWithFallback(
            modelConfig.summaryModel,
            modelConfig.fallbackModels,
            async (modelName) =>
              client.completeText(modelName, toMessages(missingPrompt), {
                temperature: 0.2,
                maxTokens: 6144,
                purpose: 'synthesize_batch'
              })
          );
          const secondParsed = parsePayload(secondRaw);
          applyParsedRows(secondParsed.results, new Set(missingIndexes));
          metrics.missingIndexRetryCount += missingIndexes.length;
        } catch {
          warnings.push(`synthesis targeted retry failed for indexes=${missingIndexes.join(',')}`);
        }
      }

      for (const idx of expectedIndexes) {
        if (!emitted.has(idx)) {
          fillFallback(idx, 'missing-index-from-model');
        }
      }
    } catch {
      for (const row of batch) {
        fillFallback(row.index, 'invalid-json-or-schema');
      }
    }
  });

  return {
    items: articles.map((_, idx) => result.get(idx)).filter((item): item is DigestItem => Boolean(item)),
    warnings,
    metrics
  };
}

export async function generateHighlightsDetailed(
  items: ScoredArticle[],
  rawItems: RawArticle[],
  client: TextCompletionClient,
  modelConfig: PipelineConfig,
  language = 'zh-CN'
): Promise<HighlightsResult> {
  const normalizedLanguage = normalizeLanguageTag(language);
  try {
    const prompt = buildHighlightsPrompt(items, normalizedLanguage);
    const text = await client.completeWithFallback(
      modelConfig.insightModel,
      modelConfig.fallbackModels,
      async (modelName) =>
        client.completeText(modelName, toMessages(prompt), {
          temperature: 0.4,
          maxTokens: 1500,
          purpose: 'generate_highlights'
        })
    );

    const cleaned = text.trim();
    if (cleaned.length < 30) {
      return {
        text: buildLocalFallbackHighlights(rawItems, normalizedLanguage),
        fallbackUsed: true
      };
    }

    return {
      text: cleaned,
      fallbackUsed: false
    };
  } catch {
    return {
      text: buildLocalFallbackHighlights(rawItems, normalizedLanguage),
      fallbackUsed: true
    };
  }
}

export async function generateHighlights(
  items: ScoredArticle[],
  rawItems: RawArticle[],
  client: TextCompletionClient,
  modelConfig: PipelineConfig,
  language = 'zh-CN'
): Promise<string> {
  const result = await generateHighlightsDetailed(items, rawItems, client, modelConfig, language);
  return result.text;
}

export function buildDryRunScore(articles: RawArticle[]): ScoredArticle[] {
  return articles.map((article) => {
    const text = `${article.title} ${article.excerpt}`.toLowerCase();

    const scoreBreakdown = {
      relevance: text.includes('llm') || text.includes('ai') ? 8 : 6,
      depth: text.includes('benchmark') || text.includes('analysis') ? 8 : 6,
      timeliness: 7,
      originality: text.includes('new') || text.includes('release') ? 8 : 6
    };

    let category: ScoredArticle['category'] = 'engineering';
    if (text.includes('security') || text.includes('vulnerability')) category = 'security';
    else if (text.includes('llm') || text.includes('ai')) category = 'ai-ml';
    else if (text.includes('tool') || text.includes('open source')) category = 'tools';
    else if (text.includes('opinion') || text.includes('career')) category = 'opinion';

    return {
      ...article,
      scoreBreakdown,
      totalScore: weightedScore({ scoreBreakdown }),
      category,
      keywords: text
        .split(/\W+/)
        .filter((word) => word.length > 4)
        .slice(0, 4)
    };
  });
}

export function buildDryRunSynthesis(items: ScoredArticle[], language = 'zh-CN'): DigestItem[] {
  const mode = langMode(language);
  const reasonTemplates = mode === 'en' ? FALLBACK_REASON_TEMPLATES.en : FALLBACK_REASON_TEMPLATES.zh;
  const whyReadTemplates = mode === 'en' ? FALLBACK_WHYREAD_TEMPLATES.en : FALLBACK_WHYREAD_TEMPLATES.zh;

  return items.map((item, index) => ({
    ...item,
    titleZh: item.title,
    summary: fallbackSummary(item, language),
    reason: reasonTemplates[index % reasonTemplates.length] ?? reasonTemplates[0]!,
    reasonEvidence: [normalizeExcerpt(item.excerpt) || item.title],
    linkAnalysis: {
      whyRead: whyReadTemplates[index % whyReadTemplates.length] ?? whyReadTemplates[0]!,
      keyEvidence: [normalizeExcerpt(item.excerpt) || item.title],
      credibilitySignals:
        mode === 'en'
          ? [`Source: ${item.sourceName}`, `Published: ${item.publishedAt.slice(0, 10)}`]
          : [`来源：${item.sourceName}`, `发布时间：${item.publishedAt.slice(0, 10)}`],
      targetReaders:
        mode === 'en'
          ? ['Backend engineers', 'AI engineers']
          : ['后端工程师', 'AI 工程师'],
      caveats:
        mode === 'en'
          ? ['Confirm full context in the source article.']
          : ['建议结合原文确认上下文。']
    },
    readingTimeMinutes: estimateReadingTimeMinutes(item.excerpt)
  }));
}
