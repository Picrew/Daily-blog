import type { RawArticle, ScoredArticle } from './types.js';
import { canonicalizeUrl, hashText, normalizeTitle, toDate } from './text.js';
import { SCORE_WEIGHTS } from './constants.js';

export function dedupeArticles(input: RawArticle[]): RawArticle[] {
  const seen = new Set<string>();
  const result: RawArticle[] = [];

  for (const item of input) {
    const urlKey = canonicalizeUrl(item.link);
    const titleKey = normalizeTitle(item.title);
    const key = `${urlKey}::${titleKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ ...item, id: item.id || hashText(key) });
  }

  return result;
}

export function filterByWindow(
  articles: RawArticle[],
  hours: number,
  referenceTime: Date
): RawArticle[] {
  const windowMs = hours * 60 * 60 * 1000;
  const minTime = referenceTime.getTime() - windowMs;
  return articles.filter((item) => {
    const published = toDate(item.publishedAt);
    if (!published) return false;
    const ts = published.getTime();
    return ts >= minTime && ts <= referenceTime.getTime();
  });
}

export function weightedScore(article: {
  scoreBreakdown: { relevance: number; depth: number; timeliness: number; originality: number };
}): number {
  const b = article.scoreBreakdown;
  return Number(
    (
      b.relevance * SCORE_WEIGHTS.relevance +
      b.depth * SCORE_WEIGHTS.depth +
      b.timeliness * SCORE_WEIGHTS.timeliness +
      b.originality * SCORE_WEIGHTS.originality
    ).toFixed(3)
  );
}

export function selectTopArticles(
  scoredArticles: ScoredArticle[],
  topN: number,
  maxPerSource = 2
): ScoredArticle[] {
  const sorted = [...scoredArticles].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return b.publishedAt.localeCompare(a.publishedAt);
  });

  const selected: ScoredArticle[] = [];
  const perSource = new Map<string, number>();

  for (const item of sorted) {
    const count = perSource.get(item.sourceId) ?? 0;
    if (count >= maxPerSource) continue;
    selected.push(item);
    perSource.set(item.sourceId, count + 1);
    if (selected.length >= topN) break;
  }

  return selected;
}
