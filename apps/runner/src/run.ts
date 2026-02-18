import { resolve } from 'node:path';
import {
  dedupeArticles,
  filterByWindow,
  normalizeLanguageTag,
  selectWithQualityPolicy,
  type CategoryId,
  type DailyDigest,
  type DailyDigestRunReport,
  type DigestItem,
  type FeedFetchOutcome,
  type RawArticle,
  type ScoredArticle
} from '@daily-blog/core';
import {
  buildRunConfig,
  hasAnyProvider,
  loadEnv,
  loadModelPipelineConfig,
  loadRunPolicyConfig,
  type ModelPipelineConfig,
  type ProviderConfig,
  type RunConfig,
  type RunPolicyConfig
} from '@daily-blog/config';
import {
  buildDryRunScore,
  buildDryRunSynthesis,
  createAiBackend,
  getPromptLoadWarnings,
  providerForModel,
  resetPromptLoadWarnings,
  type ProviderId
} from '@daily-blog/ai';
import { fetchAllFeeds, loadSources, type FetchResult } from '@daily-blog/feeds';
import { persistDigest, type PersistResult } from '@daily-blog/storage';

export interface RunDigestOptions {
  date?: string;
  hours?: number;
  topN?: number;
  concurrency?: number;
  timeoutMs?: number;
  outputDir?: string;
  language?: string;
  model?: string;
  policyPath?: string;
  coverageMode?: 'warn' | 'error';
  maxWindowHours?: number;
  fetchRetries?: number;
  aiBackend?: 'ts' | 'python';
  dryRun?: boolean;
}

export interface RunRangeOptions extends Omit<RunDigestOptions, 'date'> {
  from: string;
  to: string;
}

export interface RunDigestOutput {
  digest: DailyDigest;
  report: DailyDigestRunReport;
  files: PersistResult;
}

interface RunnerDeps {
  now: () => Date;
  loadSources: typeof loadSources;
  fetchAllFeeds: typeof fetchAllFeeds;
  persistDigest: typeof persistDigest;
}

const DEFAULT_DEPS: RunnerDeps = {
  now: () => new Date(),
  loadSources,
  fetchAllFeeds,
  persistDigest
};

const PROVIDER_KEY_MAP: Record<ProviderId, keyof ProviderConfig> = {
  openrouter: 'OPENROUTER_API_KEY',
  siliconflow: 'SILICONFLOW_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  moonshot: 'MOONSHOT_API_KEY',
  minimax: 'MINIMAX_API_KEY'
};

export function applyModelOverride(
  baseModelConfig: ModelPipelineConfig,
  overrideModel?: string
): ModelPipelineConfig {
  if (!overrideModel) return baseModelConfig;
  return {
    ...baseModelConfig,
    scoringModel: overrideModel,
    summaryModel: overrideModel,
    insightModel: overrideModel
  };
}

export function assertModelProviderConfigured(
  model: string,
  env: ProviderConfig
): { provider: ProviderId; requiredEnvKey: keyof ProviderConfig } {
  const provider = providerForModel(model);
  const requiredEnvKey = PROVIDER_KEY_MAP[provider];
  if (!env[requiredEnvKey]) {
    throw new Error(
      `Model '${model}' maps to provider '${provider}', but ${requiredEnvKey} is not configured in .env`
    );
  }
  return { provider, requiredEnvKey };
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDateInput(input: string): Date {
  if (input === 'today') return new Date();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    throw new Error(`Invalid date: ${input}. Expected YYYY-MM-DD or today.`);
  }
  const parsed = new Date(`${input}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date: ${input}. Expected YYYY-MM-DD or today.`);
  }
  return parsed;
}

function endOfDate(dateInput: string, now: () => Date): Date {
  if (dateInput === 'today') return now();
  return new Date(`${dateInput}T23:59:59.999Z`);
}

export function toDateRange(from: string, to: string): string[] {
  const start = parseDateInput(from);
  const end = parseDateInput(to);
  if (start.getTime() > end.getTime()) {
    throw new Error('`from` must not be later than `to`.');
  }

  const dates: string[] = [];
  const cursor = new Date(start);
  while (cursor.getTime() <= end.getTime()) {
    dates.push(formatDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function buildDigest(
  date: string,
  rangeHours: number,
  topN: number,
  language: string,
  sourceCount: number,
  successSourceCount: number,
  fetchedCount: number,
  filteredCount: number,
  items: DigestItem[],
  highlights: string
): DailyDigest {
  return {
    date,
    rangeHours,
    topN,
    language,
    highlights,
    generatedAt: new Date().toISOString(),
    stats: {
      sourceCount,
      successSourceCount,
      fetchedCount,
      filteredCount,
      selectedCount: items.length
    },
    items
  };
}

function fallbackHighlights(items: RawArticle[], language: string): string {
  const normalized = normalizeLanguageTag(language);
  const en = !normalized.startsWith('zh');

  if (items.length === 0) {
    return en
      ? 'No items matched the current window. Expand the window and run again.'
      : '今天没有命中时间窗口内的内容，建议扩大抓取窗口后重试。';
  }
  return en
    ? 'Today\'s selected items focus on practical engineering work, tooling evolution, and applied AI delivery. Read the top three first, then drill down by tags.'
    : '今天的入选内容以工程实践、工具演进和 AI 应用落地为主，建议先读 Top 3，再按标签深入。';
}

function buildOfflineDryRunArticles(sources: Awaited<ReturnType<typeof loadSources>>, now: Date): RawArticle[] {
  const seeds = [
    'LLM inference routing and eval gates',
    'Incident response playbook for credential stuffing',
    'Rust service latency optimization',
    'Open-source release engineering checklist',
    'Database schema migration postmortem'
  ];

  return sources.slice(0, 24).map((source, index) => {
    const publishedAt = new Date(now.getTime() - index * 90 * 60 * 1000).toISOString();
    const seed = seeds[index % seeds.length] ?? 'Engineering practice';
    const title = `${seed} @ ${source.name}`;
    const excerpt = `${seed}. Focus on practical tradeoffs, metrics, and rollout strategy for production teams.`;

    return {
      id: `dry-${source.id}-${index}`,
      sourceId: source.id,
      sourceName: source.name,
      sourceUrl: source.htmlUrl,
      title,
      link: `${source.htmlUrl.replace(/\/$/, '')}/dry-run/${index + 1}`,
      publishedAt,
      excerpt,
      contentHash: `${source.id}-${index}`
    };
  });
}

function buildDryRunFetchResult(sources: Awaited<ReturnType<typeof loadSources>>, refTime: Date): FetchResult {
  const articles = buildOfflineDryRunArticles(sources, refTime);
  const outcomes: FeedFetchOutcome[] = sources.map((source, index) => ({
    sourceId: source.id,
    sourceName: source.name,
    xmlUrl: source.xmlUrl,
    ok: true,
    elapsedMs: 1,
    attempts: 1,
    articleCount: index < articles.length ? 1 : 0,
    fromCache: false
  }));

  return {
    articles,
    summary: {
      totalSources: sources.length,
      successSources: sources.length,
      failedSources: 0,
      articleCount: articles.length
    },
    failedSourceIds: [],
    outcomes,
    failureBuckets: {
      network: 0,
      timeout: 0,
      http: 0,
      parsedZero: 0,
      unknown: 0
    },
    cacheHits: 0
  };
}

function resolveWindowHoursSequence(
  requestedHours: number,
  policy: RunPolicyConfig,
  maxWindowHours?: number
): number[] {
  const values = new Set<number>([requestedHours, ...policy.windowHoursSequence]);
  let sequence = [...values].sort((a, b) => a - b).filter((value) => value >= requestedHours);

  if (maxWindowHours && maxWindowHours > 0) {
    sequence = sequence.filter((value) => value <= maxWindowHours);
  }

  if (sequence.length === 0) {
    sequence = [requestedHours];
  }

  return sequence;
}

function categoryCountMap(items: ScoredArticle[]): Record<CategoryId, number> {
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

function nowMs(): number {
  return Date.now();
}

async function runForDate(
  dateArg: string,
  options: RunDigestOptions,
  deps: RunnerDeps = DEFAULT_DEPS
): Promise<RunDigestOutput> {
  const startedAt = nowMs();
  resetPromptLoadWarnings();

  const workspaceRoot = process.env.INIT_CWD ?? process.cwd();
  const outputDir = options.outputDir
    ? resolve(workspaceRoot, options.outputDir)
    : resolve(workspaceRoot, 'content/digests');

  const env = loadEnv(workspaceRoot);
  const runConfig: RunConfig = buildRunConfig({
    hours: options.hours,
    topN: options.topN,
    concurrency: options.concurrency,
    timeoutMs: options.timeoutMs,
    outputDir,
    language: options.language
  });
  const outputLanguage = normalizeLanguageTag(runConfig.language);

  const runPolicy = await loadRunPolicyConfig(
    options.policyPath ? resolve(workspaceRoot, options.policyPath) : resolve(workspaceRoot, 'config/run-policy.json')
  );

  const modelConfig = applyModelOverride(
    await loadModelPipelineConfig(resolve(workspaceRoot, 'config/model-pipeline.json')),
    options.model
  );

  const aiBackendId: 'ts' | 'python' = options.aiBackend ?? 'ts';

  if (options.model && !options.dryRun) {
    const modelCheck = assertModelProviderConfigured(options.model, env);
    console.log(
      `[digest] model override: ${options.model} (provider=${modelCheck.provider}, required=${modelCheck.requiredEnvKey})`
    );
  }

  console.log(
    `[digest] effective models: scoring=${modelConfig.scoringModel}, summary=${modelConfig.summaryModel}, insight=${modelConfig.insightModel}`
  );
  console.log(`[digest] ai backend: ${aiBackendId}`);
  console.log(`[digest] output language: ${outputLanguage}`);

  const sources = await deps.loadSources(resolve(workspaceRoot, 'feeds.override.json'));
  const refTime = endOfDate(dateArg, deps.now);

  const fetchStart = nowMs();
  const fetched = options.dryRun
    ? buildDryRunFetchResult(sources, refTime)
    : await deps.fetchAllFeeds(sources, {
        concurrency: runConfig.concurrency,
        timeoutMs: runConfig.timeoutMs,
        fetchRetries: options.fetchRetries ?? runPolicy.fetchRetries,
        cacheDir: resolve(workspaceRoot, 'content/cache/feeds'),
        cacheTtlHours: runPolicy.cacheTtlHours
      });
  const fetchDuration = nowMs() - fetchStart;

  const deduped = dedupeArticles(fetched.articles);
  const warnings: string[] = [];

  const windowSequence = resolveWindowHoursSequence(
    runConfig.hours,
    runPolicy,
    options.maxWindowHours
  );
  let recent = filterByWindow(deduped, windowSequence[0]!, refTime);
  let windowUsedHours = windowSequence[0]!;

  for (const hours of windowSequence) {
    const candidates = filterByWindow(deduped, hours, refTime);
    recent = candidates;
    windowUsedHours = hours;
    if (candidates.length >= runPolicy.minCandidates) break;
  }

  const successRatio = sources.length > 0 ? fetched.summary.successSources / sources.length : 0;
  if (successRatio < runPolicy.minSuccessRatio) {
    warnings.push(
      `low feed success ratio: ${(successRatio * 100).toFixed(1)}% < ${(runPolicy.minSuccessRatio * 100).toFixed(1)}%`
    );
  }

  const coverageMode = options.coverageMode ?? runPolicy.lowCoverageMode;
  if (recent.length < runPolicy.minCandidates) {
    const message = `low coverage: candidates=${recent.length}, minCandidates=${runPolicy.minCandidates}, windowUsed=${windowUsedHours}h`;
    if (coverageMode === 'error') {
      throw new Error(message);
    }
    warnings.push(message);
  }

  const effectiveTopN = options.topN ?? runPolicy.targetTopN;
  const readabilityThreshold = Math.min(8, effectiveTopN);

  let scored: ScoredArticle[];
  let selected: ScoredArticle[];
  let items: DigestItem[];
  let highlights: string;
  let eligibleCount = 0;
  let styleGuardStats = {
    rewrittenItems: 0,
    rewrittenHighlights: false,
    flaggedItems: 0
  };

  let scoreDuration = 0;
  let synthDuration = 0;
  let highlightsDuration = 0;
  let styleGuardDuration = 0;
  let scoreBatches = 0;
  let synthBatches = 0;
  let synthJsonRetryCount = 0;
  let synthMissingIndexRetryCount = 0;
  let synthFallbackCount = 0;
  let highlightsFallbackUsed = false;

  if (options.dryRun || !hasAnyProvider(env)) {
    scored = buildDryRunScore(recent);
    const qualityResult = selectWithQualityPolicy(scored, {
      topN: effectiveTopN,
      maxPerSource: runPolicy.maxPerSource,
      eligibility: runPolicy.eligibility,
      categoryMix: {
        techCategories: runPolicy.categoryMix.techCategories,
        broadCategories: runPolicy.categoryMix.broadCategories,
        techMinRatio: runPolicy.categoryMix.techMinRatio,
        broadMaxRatio: runPolicy.categoryMix.broadMaxRatio
      }
    });

    eligibleCount = qualityResult.eligible.length;
    selected = qualityResult.selected;

    if (selected.length < readabilityThreshold && eligibleCount >= readabilityThreshold) {
      const relaxed = selectWithQualityPolicy(scored, {
        topN: effectiveTopN,
        maxPerSource: runPolicy.maxPerSource + 1,
        eligibility: runPolicy.eligibility,
        categoryMix: {
          techCategories: runPolicy.categoryMix.techCategories,
          broadCategories: runPolicy.categoryMix.broadCategories,
          techMinRatio: runPolicy.categoryMix.techMinRatio,
          broadMaxRatio: runPolicy.categoryMix.broadMaxRatio
        }
      });
      if (relaxed.selected.length > selected.length) {
        selected = relaxed.selected;
        warnings.push(
          `selection relaxed once: maxPerSource ${runPolicy.maxPerSource} -> ${runPolicy.maxPerSource + 1}, selected=${selected.length}`
        );
      }
    }

    items = buildDryRunSynthesis(selected, outputLanguage);
    highlights = fallbackHighlights(recent, outputLanguage);
    highlightsFallbackUsed = true;
    if (qualityResult.skippedByCategoryMix > 0) {
      warnings.push(`category-mix skipped=${qualityResult.skippedByCategoryMix}`);
    }
  } else {
    const aiBackend = createAiBackend(aiBackendId, {
      workspaceRoot,
      providerConfig: env,
      requestTimeoutMs: runPolicy.ai.requestTimeoutMs,
      providerLimits: runPolicy.ai.providerLimits
    });

    try {
      const scoreStart = nowMs();
      const scoredResult = await aiBackend.score(recent, modelConfig, {
        scoringBatchSize: runPolicy.ai.scoringBatchSize,
        scoringConcurrency: runPolicy.ai.scoringConcurrency,
        synthesisBatchSize: runPolicy.ai.synthesisBatchSize,
        synthesisConcurrency: runPolicy.ai.synthesisConcurrency,
        requestTimeoutMs: runPolicy.ai.requestTimeoutMs,
        providerLimits: runPolicy.ai.providerLimits
      }, outputLanguage);
      scored = scoredResult.items;
      scoreBatches = scoredResult.metrics.batchCount;
      scoreDuration = nowMs() - scoreStart;

      const qualityResult = selectWithQualityPolicy(scored, {
        topN: effectiveTopN,
        maxPerSource: runPolicy.maxPerSource,
        eligibility: runPolicy.eligibility,
        categoryMix: {
          techCategories: runPolicy.categoryMix.techCategories,
          broadCategories: runPolicy.categoryMix.broadCategories,
          techMinRatio: runPolicy.categoryMix.techMinRatio,
          broadMaxRatio: runPolicy.categoryMix.broadMaxRatio
        }
      });

      eligibleCount = qualityResult.eligible.length;
      selected = qualityResult.selected;
      if (qualityResult.eligible.length < effectiveTopN) {
        warnings.push(`eligible articles ${qualityResult.eligible.length} < topN ${effectiveTopN}`);
      }
      if (qualityResult.penalizedCount > 0) {
        warnings.push(`soft-penalty applied to ${qualityResult.penalizedCount} articles`);
      }

      if (selected.length < readabilityThreshold && eligibleCount >= readabilityThreshold) {
        const relaxed = selectWithQualityPolicy(scored, {
          topN: effectiveTopN,
          maxPerSource: runPolicy.maxPerSource + 1,
          eligibility: runPolicy.eligibility,
          categoryMix: {
            techCategories: runPolicy.categoryMix.techCategories,
            broadCategories: runPolicy.categoryMix.broadCategories,
            techMinRatio: runPolicy.categoryMix.techMinRatio,
            broadMaxRatio: runPolicy.categoryMix.broadMaxRatio
          }
        });
        if (relaxed.selected.length > selected.length) {
          selected = relaxed.selected;
          warnings.push(
            `selection relaxed once: maxPerSource ${runPolicy.maxPerSource} -> ${runPolicy.maxPerSource + 1}, selected=${selected.length}`
          );
        }
      }

      const synthStart = nowMs();
      const synthesized = await aiBackend.synthesize(selected, modelConfig, {
        scoringBatchSize: runPolicy.ai.scoringBatchSize,
        scoringConcurrency: runPolicy.ai.scoringConcurrency,
        synthesisBatchSize: runPolicy.ai.synthesisBatchSize,
        synthesisConcurrency: runPolicy.ai.synthesisConcurrency,
        requestTimeoutMs: runPolicy.ai.requestTimeoutMs,
        providerLimits: runPolicy.ai.providerLimits
      }, outputLanguage);
      synthDuration = nowMs() - synthStart;
      synthBatches = synthesized.metrics.batchCount;
      synthJsonRetryCount = synthesized.metrics.jsonRetryCount;
      synthMissingIndexRetryCount = synthesized.metrics.missingIndexRetryCount;
      synthFallbackCount = synthesized.metrics.fallbackCount;

      items = synthesized.items;
      warnings.push(...synthesized.warnings);

      const highlightsStartTs = nowMs();
      const highlightsResult = await aiBackend.highlights(selected, recent, modelConfig, outputLanguage);
      highlightsDuration = nowMs() - highlightsStartTs;
      highlights = highlightsResult.text;
      highlightsFallbackUsed = highlightsResult.fallbackUsed;

      const styleStartTs = nowMs();
      const guarded = await aiBackend.styleGuard(items, highlights, modelConfig, {
        concurrency: runPolicy.ai.styleGuardConcurrency
      }, outputLanguage);
      styleGuardDuration = nowMs() - styleStartTs;

      items = guarded.items;
      highlights = guarded.highlights;
      styleGuardStats = guarded.stats;
      warnings.push(...guarded.warnings);
    } finally {
      await aiBackend.close();
    }
  }

  if (items.length < readabilityThreshold) {
    warnings.push(`selected items below readability threshold: ${items.length}`);
  }

  warnings.push(...getPromptLoadWarnings());

  const date = dateArg === 'today' ? formatDate(deps.now()) : dateArg;
  const digest = buildDigest(
    date,
    windowUsedHours,
    effectiveTopN,
    outputLanguage,
    sources.length,
    fetched.summary.successSources,
    fetched.summary.articleCount,
    recent.length,
    items,
    highlights
  );

  const totalDuration = nowMs() - startedAt;

  const report: DailyDigestRunReport = {
    date,
    generatedAt: new Date().toISOString(),
    model: {
      scoringModel: modelConfig.scoringModel,
      summaryModel: modelConfig.summaryModel,
      insightModel: modelConfig.insightModel,
      fallbackModels: modelConfig.fallbackModels
    },
    fetchMetrics: {
      sourceCount: sources.length,
      successSources: fetched.summary.successSources,
      failedSources: fetched.summary.failedSources,
      successRatio: Number(successRatio.toFixed(4)),
      fetchedCount: fetched.summary.articleCount,
      cacheHits: fetched.cacheHits,
      failureBuckets: fetched.failureBuckets,
      failedSourceIds: fetched.failedSourceIds
    },
    window: {
      requestedHours: runConfig.hours,
      windowHoursSequence: windowSequence,
      windowUsedHours,
      autoExpanded: windowUsedHours !== runConfig.hours
    },
    candidateMetrics: {
      dedupedCount: deduped.length,
      recentCount: recent.length,
      eligibleCount,
      selectedCount: items.length
    },
    selectionMetrics: {
      topN: effectiveTopN,
      selectedCount: items.length,
      categoryCounts: categoryCountMap(selected)
    },
    styleGuardStats,
    runtimeMetrics: {
      aiBackend: aiBackendId,
      durationsMs: {
        fetch: fetchDuration,
        score: scoreDuration,
        synthesis: synthDuration,
        highlights: highlightsDuration,
        styleGuard: styleGuardDuration,
        total: totalDuration
      },
      aiCalls: {
        scoreBatches,
        synthesisBatches: synthBatches,
        synthesisJsonRetryCount: synthJsonRetryCount,
        synthesisMissingIndexRetryCount: synthMissingIndexRetryCount,
        synthesisFallbackCount: synthFallbackCount,
        highlightsFallbackUsed,
        styleGuardItemRewrites: styleGuardStats.rewrittenItems
      }
    },
    warnings
  };

  const files = await deps.persistDigest(digest, runConfig.outputDir, {
    dryRun: options.dryRun,
    report
  });

  return { digest, report, files };
}

export async function runDigest(options: RunDigestOptions): Promise<RunDigestOutput> {
  const date = options.date ?? 'today';
  return runForDate(date, options, DEFAULT_DEPS);
}

export async function runDigestRange(options: RunRangeOptions): Promise<RunDigestOutput[]> {
  const dates = toDateRange(options.from, options.to);
  const results: RunDigestOutput[] = [];
  for (const date of dates) {
    results.push(await runForDate(date, options, DEFAULT_DEPS));
  }
  return results;
}

export async function runDigestWithDeps(
  options: RunDigestOptions,
  deps: Partial<RunnerDeps>
): Promise<RunDigestOutput> {
  const merged: RunnerDeps = {
    ...DEFAULT_DEPS,
    ...deps
  };

  const date = options.date ?? 'today';
  return runForDate(date, options, merged);
}
