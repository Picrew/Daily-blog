export type CategoryId =
  | 'ai-ml'
  | 'security'
  | 'engineering'
  | 'tools'
  | 'opinion'
  | 'other';

export interface FeedSource {
  id: string;
  name: string;
  xmlUrl: string;
  htmlUrl: string;
  enabled: boolean;
  tags: string[];
}

export type FeedFailureKind = 'network' | 'timeout' | 'http' | 'parsed-zero' | 'unknown';

export interface FeedFetchOutcome {
  sourceId: string;
  sourceName: string;
  xmlUrl: string;
  ok: boolean;
  failureKind?: FeedFailureKind;
  statusCode?: number;
  elapsedMs: number;
  attempts: number;
  articleCount: number;
  fromCache: boolean;
  errorMessage?: string;
}

export interface RawArticle {
  id: string;
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  title: string;
  link: string;
  publishedAt: string;
  excerpt: string;
  contentHash: string;
}

export interface ScoreBreakdown {
  relevance: number;
  depth: number;
  timeliness: number;
  originality: number;
}

export interface ScoredArticle extends RawArticle {
  scoreBreakdown: ScoreBreakdown;
  totalScore: number;
  category: CategoryId;
  keywords: string[];
}

export interface LinkAnalysis {
  whyRead: string;
  keyEvidence: string[];
  credibilitySignals: string[];
  targetReaders: string[];
  caveats: string[];
}

export interface DigestItem extends ScoredArticle {
  titleZh: string;
  summary: string;
  reason: string;
  reasonEvidence: string[];
  linkAnalysis: LinkAnalysis;
  readingTimeMinutes: number;
}

export interface DailyDigest {
  date: string;
  rangeHours: number;
  topN: number;
  language: string;
  highlights: string;
  generatedAt: string;
  stats: {
    sourceCount: number;
    successSourceCount: number;
    fetchedCount: number;
    filteredCount: number;
    selectedCount: number;
  };
  items: DigestItem[];
}

export interface DailyDigestIndexEntry {
  date: string;
  title: string;
  itemCount: number;
  generatedAt: string;
  topTags: string[];
  topSources: string[];
}

export interface DailyDigestRunReport {
  date: string;
  generatedAt: string;
  model: {
    scoringModel: string;
    summaryModel: string;
    insightModel: string;
    fallbackModels: string[];
  };
  fetchMetrics: {
    sourceCount: number;
    successSources: number;
    failedSources: number;
    successRatio: number;
    fetchedCount: number;
    cacheHits: number;
    failureBuckets: {
      network: number;
      timeout: number;
      http: number;
      parsedZero: number;
      unknown: number;
    };
    failedSourceIds: string[];
  };
  window: {
    requestedHours: number;
    windowHoursSequence: number[];
    windowUsedHours: number;
    autoExpanded: boolean;
  };
  candidateMetrics: {
    dedupedCount: number;
    recentCount: number;
    eligibleCount: number;
    selectedCount: number;
  };
  selectionMetrics: {
    topN: number;
    selectedCount: number;
    categoryCounts: Record<CategoryId, number>;
  };
  styleGuardStats: {
    rewrittenItems: number;
    rewrittenHighlights: boolean;
    flaggedItems: number;
  };
  runtimeMetrics: {
    aiBackend: 'ts' | 'python';
    durationsMs: {
      fetch: number;
      score: number;
      synthesis: number;
      highlights: number;
      styleGuard: number;
      total: number;
    };
    aiCalls: {
      scoreBatches: number;
      synthesisBatches: number;
      synthesisJsonRetryCount: number;
      synthesisMissingIndexRetryCount: number;
      synthesisFallbackCount: number;
      highlightsFallbackUsed: boolean;
      styleGuardItemRewrites: number;
    };
  };
  warnings: string[];
}
