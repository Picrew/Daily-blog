import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DigestItem } from '@daily-blog/core';
import type { ModelPipelineConfig } from '@daily-blog/config';
import { z } from 'zod';
import type { TextCompletionClient } from './clientTypes.js';
import { buildStyleGuardPrompt } from './prompts.js';

const DEFAULT_BANNED_TERMS = [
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
];

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadBannedTerms(): string[] {
  const workspaceRoot = process.env.INIT_CWD ?? process.cwd();
  const path = resolve(workspaceRoot, 'skills/prompt-editorial/references/banned-lexicon.zh.txt');
  if (!existsSync(path)) return DEFAULT_BANNED_TERMS;

  try {
    const content = readFileSync(path, 'utf8');
    const lines = content
      .split(/\r?\n/)
      .map((row) => row.trim())
      .filter(Boolean);
    if (lines.length === 0) return DEFAULT_BANNED_TERMS;
    return lines;
  } catch {
    return DEFAULT_BANNED_TERMS;
  }
}

const HYPE_PATTERNS = loadBannedTerms().map((term) => new RegExp(escapeRegExp(term), 'g'));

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

function containsHype(text: string): boolean {
  return HYPE_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(text);
  });
}

function stripHypeWords(text: string): string {
  let output = text;
  for (const pattern of HYPE_PATTERNS) {
    output = output.replace(pattern, '高关注度');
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
  modelConfig: ModelPipelineConfig
): Promise<{ summary: string; reason: string; whyRead: string } | null> {
  const prompt = buildStyleGuardPrompt(item.summary, item.reason, item.linkAnalysis.whyRead);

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
  modelConfig: ModelPipelineConfig
): Promise<string | null> {
  const prompt = `将下面的“今日看点”改写为克制、可验证、非夸张语气。\n`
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
  options: { concurrency?: number } = {}
): Promise<GuardResult> {
  const warnings: string[] = [];
  let rewrittenItems = 0;
  let flaggedItems = 0;

  const flagged = items.map((item) => ({
    item,
    flagged: containsHype(collectItemText(item))
  }));

  flaggedItems = flagged.filter((row) => row.flagged).length;
  const concurrency = Math.max(1, options.concurrency ?? 1);

  const guardedItems = await mapConcurrent(flagged, concurrency, async ({ item, flagged: isFlagged }) => {
    if (!isFlagged) return item;

    if (client) {
      const rewrite = await rewriteItemTone(item, client, modelConfig);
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
      summary: stripHypeWords(item.summary),
      reason: stripHypeWords(item.reason),
      linkAnalysis: {
        ...item.linkAnalysis,
        whyRead: stripHypeWords(item.linkAnalysis.whyRead)
      }
    };
  });

  let rewrittenHighlights = false;
  let guardedHighlights = highlights;
  if (containsHype(highlights)) {
    if (client) {
      const rewritten = await rewriteHighlightsTone(highlights, client, modelConfig);
      if (rewritten) {
        guardedHighlights = rewritten;
        rewrittenHighlights = true;
      } else {
        warnings.push('style-guard fallback sanitization for highlights');
        guardedHighlights = stripHypeWords(highlights);
      }
    } else {
      guardedHighlights = stripHypeWords(highlights);
    }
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
