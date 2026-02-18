import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { languageFamily, normalizeLanguageTag, type DigestItem } from '@daily-blog/core';
import type { ModelPipelineConfig } from '@daily-blog/config';
import { z } from 'zod';
import type { TextCompletionClient } from './clientTypes.js';
import { buildStyleGuardPrompt } from './prompts.js';

const DEFAULT_BANNED_TERMS = {
  zh: [
    '颠覆性',
    '致命',
    '史诗级',
    '必看',
    '最强',
    '最尖锐',
    '革命性',
    '神作',
    '爆炸性',
    '无敌',
    '吊打',
    '彻底改变',
    '完美方案',
    '闭眼入',
    '值得一看',
    '这篇文章介绍了',
    '这篇文章讲述了',
    '毫无疑问',
    '绝对'
  ],
  en: [
    'game-changing',
    'must-read',
    'ultimate',
    'best ever',
    'killer feature',
    'revolutionary',
    'groundbreaking',
    'no-brainer',
    'perfect solution',
    'without a doubt',
    'obviously',
    'you should definitely',
    'everyone must',
    'world-class'
  ]
} as const;

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function defaultTermsFor(language: string): string[] {
  return languageFamily(language) === 'zh' ? [...DEFAULT_BANNED_TERMS.zh] : [...DEFAULT_BANNED_TERMS.en];
}

function loadBannedTerms(language: string): string[] {
  const workspaceRoot = process.env.INIT_CWD ?? process.cwd();
  const normalized = normalizeLanguageTag(language);
  const short = normalized.toLowerCase().split('-')[0];
  const path = resolve(workspaceRoot, `skills/prompt-editorial/references/banned-lexicon.${short}.txt`);
  if (!existsSync(path)) return defaultTermsFor(normalized);

  try {
    const content = readFileSync(path, 'utf8');
    const lines = content
      .split(/\r?\n/)
      .map((row) => row.trim())
      .filter(Boolean);
    if (lines.length === 0) return defaultTermsFor(normalized);
    return lines;
  } catch {
    return defaultTermsFor(normalized);
  }
}

const patternCache = new Map<string, RegExp[]>();

function getHypePatterns(language: string): RegExp[] {
  const normalized = normalizeLanguageTag(language);
  const cached = patternCache.get(normalized);
  if (cached) return cached;

  const patterns = loadBannedTerms(normalized).map((term) => new RegExp(escapeRegExp(term), 'gi'));
  patternCache.set(normalized, patterns);
  return patterns;
}

const rewriteSchema = z.object({
  summary: z.string().min(1),
  reason: z.string().min(1),
  whyRead: z.string().min(1)
});

const highlightsSchema = z.object({
  text: z.string().min(1)
});

export interface StyleGuardStats {
  rewrittenItems: number;
  rewrittenHighlights: boolean;
  flaggedItems: number;
}

export interface GuardResult {
  items: DigestItem[];
  highlights: string;
  stats: StyleGuardStats;
  warnings: string[];
}

const CJK_CHAR_PATTERN = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g;

function countCjkChars(text: string): number {
  return (text.match(CJK_CHAR_PATTERN) ?? []).length;
}

function violatesLanguageConstraint(text: string, language: string): boolean {
  const family = languageFamily(language);
  const cjkCount = countCjkChars(text);
  const sampleLength = Math.max(text.trim().length, 1);

  if (family === 'zh') {
    return cjkCount < 2;
  }

  return cjkCount > Math.max(4, Math.floor(sampleLength * 0.15));
}

function containsHype(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(text);
  });
}

function stripHypeWords(text: string, patterns: RegExp[], replacement: string): string {
  let output = text;
  for (const pattern of patterns) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

function collectItemText(item: DigestItem): string {
  return [
    item.titleZh,
    item.summary,
    item.reason,
    item.linkAnalysis.whyRead,
    ...item.linkAnalysis.keyEvidence,
    ...item.linkAnalysis.credibilitySignals,
    ...item.linkAnalysis.caveats
  ].join('\n');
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

async function rewriteItemTone(
  item: DigestItem,
  client: TextCompletionClient,
  modelConfig: ModelPipelineConfig,
  language: string
): Promise<{ summary: string; reason: string; whyRead: string } | null> {
  const prompt = buildStyleGuardPrompt(item.summary, item.reason, item.linkAnalysis.whyRead, language);

  try {
    const raw = await client.completeWithFallback(
      modelConfig.summaryModel,
      modelConfig.fallbackModels,
      async (modelName) =>
        client.completeText(modelName, [{ role: 'user', content: prompt }], {
          temperature: 0.2,
          maxTokens: 1200,
          purpose: 'rewrite_style'
        })
    );

    const payload = raw.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = rewriteSchema.parse(JSON.parse(payload));
    return {
      summary: parsed.summary,
      reason: parsed.reason,
      whyRead: parsed.whyRead
    };
  } catch {
    return null;
  }
}

async function rewriteHighlightsTone(
  highlights: string,
  client: TextCompletionClient,
  modelConfig: ModelPipelineConfig,
  language: string
): Promise<string | null> {
  const en = languageFamily(language) !== 'zh';
  const prompt = en
    ? `Rewrite the following daily highlights in a conservative, evidence-based tone.\n`
      + `Requirements:\n`
      + `1. Do not use hype terms or absolute claims.\n`
      + `2. Keep original meaning and do not add facts.\n`
      + `3. Output JSON only: {"text":"..."}.\n\n`
      + `Original:\n${highlights}`
    : `将下面的“今日看点”改写为克制、可验证、非夸张语气。\n`
      + `要求：\n`
      + `1. 不得使用夸张词、绝对化判断。\n`
      + `2. 保留原意，不新增事实。\n`
      + `3. 仅输出 JSON：{"text":"..."}。\n\n`
      + `原文：${highlights}`;

  try {
    const raw = await client.completeWithFallback(
      modelConfig.insightModel,
      modelConfig.fallbackModels,
      async (modelName) =>
        client.completeText(modelName, [{ role: 'user', content: prompt }], {
          temperature: 0.2,
          maxTokens: 600,
          purpose: 'rewrite_style'
        })
    );

    const payload = raw.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    return highlightsSchema.parse(JSON.parse(payload)).text;
  } catch {
    return null;
  }
}

export async function applyConservativeStyleGuard(
  items: DigestItem[],
  highlights: string,
  client: TextCompletionClient | null,
  modelConfig: ModelPipelineConfig,
  options: { concurrency?: number } = {},
  language = 'zh-CN'
): Promise<GuardResult> {
  const normalizedLanguage = normalizeLanguageTag(language);
  const patterns = getHypePatterns(normalizedLanguage);
  const replacement = languageFamily(normalizedLanguage) === 'zh' ? '高关注度' : 'high-signal';
  const warnings: string[] = [];
  let rewrittenItems = 0;
  let flaggedItems = 0;

  const flagged = items.map((item) => ({
    item,
    flaggedByHype: containsHype(collectItemText(item), patterns),
    flaggedByLanguage: violatesLanguageConstraint(collectItemText(item), normalizedLanguage)
  }));

  flaggedItems = flagged.filter((row) => row.flaggedByHype || row.flaggedByLanguage).length;
  const concurrency = Math.max(1, options.concurrency ?? 1);

  const guardedItems = await mapConcurrent(flagged, concurrency, async ({ item, flaggedByHype, flaggedByLanguage }) => {
    const isFlagged = flaggedByHype || flaggedByLanguage;
    if (!isFlagged) return item;

    if (client) {
      const rewrite = await rewriteItemTone(item, client, modelConfig, normalizedLanguage);
      if (rewrite) {
        rewrittenItems += 1;
        return {
          ...item,
          summary: rewrite.summary,
          reason: rewrite.reason,
          linkAnalysis: {
            ...item.linkAnalysis,
            whyRead: rewrite.whyRead
          }
        };
      }
    }

    warnings.push(`style-guard fallback sanitization for item ${item.id}`);
    return {
      ...item,
      summary: stripHypeWords(item.summary, patterns, replacement),
      reason: stripHypeWords(item.reason, patterns, replacement),
      linkAnalysis: {
        ...item.linkAnalysis,
        whyRead: stripHypeWords(item.linkAnalysis.whyRead, patterns, replacement)
      }
    };
  });

  let rewrittenHighlights = false;
  let guardedHighlights = highlights;
  const highlightNeedsRewrite = containsHype(highlights, patterns)
    || violatesLanguageConstraint(highlights, normalizedLanguage);
  if (highlightNeedsRewrite) {
    if (client) {
      const rewritten = await rewriteHighlightsTone(highlights, client, modelConfig, normalizedLanguage);
      if (rewritten) {
        guardedHighlights = rewritten;
        rewrittenHighlights = true;
      } else {
        warnings.push('style-guard fallback sanitization for highlights');
        guardedHighlights = stripHypeWords(highlights, patterns, replacement);
      }
    } else {
      guardedHighlights = stripHypeWords(highlights, patterns, replacement);
    }
  }

  if (flagged.some((row) => row.flaggedByLanguage)) {
    warnings.push('style-guard language mismatch rewrite applied');
  }
  if (highlightNeedsRewrite && !containsHype(highlights, patterns)) {
    warnings.push('style-guard highlights language mismatch rewrite applied');
  }

  return {
    items: guardedItems,
    highlights: guardedHighlights,
    stats: {
      rewrittenItems,
      rewrittenHighlights,
      flaggedItems
    },
    warnings
  };
}
