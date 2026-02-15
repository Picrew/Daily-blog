import type { CategoryId, ScoredArticle } from './types.js';

const DEFAULT_SOFT_PENALTY_PATTERNS = ['premium', 'paywalled', 'subscriber-only'];

export interface EligibilityThresholds {
  relevanceMin: number;
  depthMin: number;
  timelinessMin: number;
}

export interface CategoryMixPolicy {
  techCategories: CategoryId[];
  broadCategories: CategoryId[];
  techMinRatio: number;
  broadMaxRatio: number;
}

export interface SelectionQualityPolicy {
  topN: number;
  maxPerSource: number;
  eligibility: EligibilityThresholds;
  categoryMix: CategoryMixPolicy;
  softPenaltyPatterns?: string[];
  softPenaltyValue?: number;
}

export interface QualitySelectionResult {
  eligible: ScoredArticle[];
  selected: ScoredArticle[];
  penalizedCount: number;
  skippedByCategoryMix: number;
}

function sortByScore(items: ScoredArticle[]): ScoredArticle[] {
  return [...items].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return b.publishedAt.localeCompare(a.publishedAt);
  });
}

export function filterEligibleArticles(
  scoredArticles: ScoredArticle[],
  thresholds: EligibilityThresholds
): ScoredArticle[] {
  return scoredArticles.filter(
    (item) =>
      item.scoreBreakdown.relevance >= thresholds.relevanceMin &&
      item.scoreBreakdown.depth >= thresholds.depthMin &&
      item.scoreBreakdown.timeliness >= thresholds.timelinessMin
  );
}

function hasPenaltySignal(article: ScoredArticle, patterns: string[]): boolean {
  const text = `${article.title} ${article.link}`.toLowerCase();
  return patterns.some((pattern) => text.includes(pattern.toLowerCase()));
}

export function applySoftPenalty(
  scoredArticles: ScoredArticle[],
  patterns = DEFAULT_SOFT_PENALTY_PATTERNS,
  penaltyValue = 0.35
): { penalized: ScoredArticle[]; penalizedCount: number } {
  let penalizedCount = 0;

  const penalized = scoredArticles.map((item) => {
    if (!hasPenaltySignal(item, patterns)) return item;
    penalizedCount += 1;
    return {
      ...item,
      totalScore: Number(Math.max(0, item.totalScore - penaltyValue).toFixed(3))
    };
  });

  return { penalized, penalizedCount };
}

function canUseSource(item: ScoredArticle, perSource: Map<string, number>, maxPerSource: number): boolean {
  const current = perSource.get(item.sourceId) ?? 0;
  return current < maxPerSource;
}

function pushItem(item: ScoredArticle, output: ScoredArticle[], perSource: Map<string, number>): void {
  output.push(item);
  perSource.set(item.sourceId, (perSource.get(item.sourceId) ?? 0) + 1);
}

function categoryCounts(items: ScoredArticle[]): Record<CategoryId, number> {
  const counts: Record<CategoryId, number> = {
    'ai-ml': 0,
    security: 0,
    engineering: 0,
    tools: 0,
    opinion: 0,
    other: 0
  };

  for (const item of items) {
    counts[item.category] += 1;
  }

  return counts;
}

export function selectWithQualityPolicy(
  scoredArticles: ScoredArticle[],
  policy: SelectionQualityPolicy
): QualitySelectionResult {
  const eligible = filterEligibleArticles(scoredArticles, policy.eligibility);
  const { penalized, penalizedCount } = applySoftPenalty(
    eligible,
    policy.softPenaltyPatterns,
    policy.softPenaltyValue
  );

  const sorted = sortByScore(penalized);
  const selected: ScoredArticle[] = [];
  const perSource = new Map<string, number>();

  const broadSet = new Set(policy.categoryMix.broadCategories);
  const techSet = new Set(policy.categoryMix.techCategories);
  const broadMax = Math.floor(policy.topN * policy.categoryMix.broadMaxRatio);
  const techMin = Math.ceil(policy.topN * policy.categoryMix.techMinRatio);

  const skippedBroad: ScoredArticle[] = [];
  let skippedByCategoryMix = 0;

  for (const item of sorted) {
    if (selected.length >= policy.topN) break;
    if (!canUseSource(item, perSource, policy.maxPerSource)) continue;

    if (broadSet.has(item.category)) {
      const broadCount = selected.filter((x) => broadSet.has(x.category)).length;
      if (broadCount >= broadMax) {
        skippedBroad.push(item);
        skippedByCategoryMix += 1;
        continue;
      }
    }

    pushItem(item, selected, perSource);
  }

  if (selected.length < policy.topN) {
    for (const item of skippedBroad) {
      if (selected.length >= policy.topN) break;
      if (!canUseSource(item, perSource, policy.maxPerSource)) continue;
      pushItem(item, selected, perSource);
    }
  }

  if (selected.length < policy.topN) {
    for (const item of sorted) {
      if (selected.length >= policy.topN) break;
      if (selected.some((x) => x.id === item.id)) continue;
      if (!canUseSource(item, perSource, policy.maxPerSource)) continue;
      pushItem(item, selected, perSource);
    }
  }

  const techCount = selected.filter((item) => techSet.has(item.category)).length;
  if (techCount < techMin) {
    const techCandidates = sorted.filter((item) => techSet.has(item.category) && !selected.some((x) => x.id === item.id));
    const broadSelected = [...selected]
      .filter((item) => broadSet.has(item.category))
      .sort((a, b) => a.totalScore - b.totalScore);

    for (const techItem of techCandidates) {
      if (selected.filter((item) => techSet.has(item.category)).length >= techMin) break;
      if (!canUseSource(techItem, perSource, policy.maxPerSource)) continue;

      const replaceTarget = broadSelected.find((b) => {
        const sourceCount = perSource.get(b.sourceId) ?? 0;
        return b.sourceId !== techItem.sourceId || sourceCount > 1;
      });
      if (!replaceTarget) break;

      const idx = selected.findIndex((item) => item.id === replaceTarget.id);
      if (idx < 0) continue;

      selected[idx] = techItem;
      perSource.set(techItem.sourceId, (perSource.get(techItem.sourceId) ?? 0) + 1);
      perSource.set(replaceTarget.sourceId, Math.max(0, (perSource.get(replaceTarget.sourceId) ?? 1) - 1));

      const broadIdx = broadSelected.findIndex((item) => item.id === replaceTarget.id);
      if (broadIdx >= 0) broadSelected.splice(broadIdx, 1);
    }
  }

  const counts = categoryCounts(selected);
  void counts;

  return {
    eligible,
    selected: sortByScore(selected).slice(0, policy.topN),
    penalizedCount,
    skippedByCategoryMix
  };
}
