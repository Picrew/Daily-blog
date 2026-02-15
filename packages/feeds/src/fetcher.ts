import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  canonicalizeUrl,
  hashText,
  stripHtml,
  type FeedFetchOutcome,
  type FeedFailureKind,
  type FeedSource,
  type RawArticle
} from '@daily-blog/core';
import { KARPATHY_90_SOURCES } from './data/karpathy90.js';
import { parseFeedXml } from './parser.js';

export interface FeedFetchOptions {
  timeoutMs: number;
  concurrency: number;
  userAgent?: string;
  fetchRetries?: number;
  cacheDir?: string;
  cacheTtlHours?: number;
}

export interface FetchSummary {
  totalSources: number;
  successSources: number;
  failedSources: number;
  articleCount: number;
}

export interface FetchResult {
  articles: RawArticle[];
  summary: FetchSummary;
  failedSourceIds: string[];
  outcomes: FeedFetchOutcome[];
  failureBuckets: {
    network: number;
    timeout: number;
    http: number;
    parsedZero: number;
    unknown: number;
  };
  cacheHits: number;
}

interface FeedOverrideConfig {
  disableIds?: string[];
  additions?: FeedSource[];
  overrides?: Record<string, Partial<FeedSource>>;
}

interface SourceFetchSuccess {
  ok: true;
  statusCode: number;
  elapsedMs: number;
  articles: RawArticle[];
}

interface SourceFetchFailure {
  ok: false;
  failureKind: FeedFailureKind;
  statusCode?: number;
  elapsedMs: number;
  errorMessage?: string;
}

type SourceFetchAttempt = SourceFetchSuccess | SourceFetchFailure;

interface SourceFetchOutcomeResult {
  sourceId: string;
  articles: RawArticle[];
  outcome: FeedFetchOutcome;
}

interface FeedCacheEntry {
  cachedAt: string;
  articles: RawArticle[];
}

function parsePublishedAt(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function buildArticle(source: FeedSource, item: { title: string; link: string; publishedAt: string; excerpt: string }): RawArticle | null {
  const publishedAt = parsePublishedAt(item.publishedAt);
  if (!publishedAt) return null;

  const link = canonicalizeUrl(item.link);
  const title = stripHtml(item.title);
  const excerpt = stripHtml(item.excerpt).slice(0, 600);
  const contentHash = hashText(`${title}\n${excerpt}`);

  return {
    id: hashText(`${source.id}:${link}`),
    sourceId: source.id,
    sourceName: source.name,
    sourceUrl: source.htmlUrl,
    title,
    link,
    publishedAt,
    excerpt,
    contentHash
  };
}

function isRetryable(kind: FeedFailureKind): boolean {
  return kind === 'network' || kind === 'timeout';
}

function toFailureKind(error: unknown): FeedFailureKind {
  if (error && typeof error === 'object' && 'name' in error && (error as { name?: string }).name === 'AbortError') {
    return 'timeout';
  }
  return 'network';
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function fetchSingleSourceAttempt(
  source: FeedSource,
  options: FeedFetchOptions,
  fetchImpl: typeof fetch
): Promise<SourceFetchAttempt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetchImpl(source.xmlUrl, {
      method: 'GET',
      headers: {
        'User-Agent': options.userAgent ?? 'daily-blog/0.1 (+https://github.com)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*'
      },
      signal: controller.signal
    });

    const elapsedMs = Date.now() - startedAt;
    if (!response.ok) {
      return {
        ok: false,
        failureKind: 'http',
        statusCode: response.status,
        elapsedMs,
        errorMessage: `HTTP ${response.status}`
      };
    }

    const xml = await response.text();
    const parsedItems = parseFeedXml(xml);
    const articles = parsedItems
      .map((item) => buildArticle(source, item))
      .filter((item): item is RawArticle => item !== null);

    if (articles.length === 0) {
      return {
        ok: false,
        failureKind: 'parsed-zero',
        statusCode: response.status,
        elapsedMs,
        errorMessage: 'Feed parsed but yielded no valid items'
      };
    }

    return {
      ok: true,
      statusCode: response.status,
      elapsedMs,
      articles
    };
  } catch (error) {
    return {
      ok: false,
      failureKind: toFailureKind(error),
      elapsedMs: Date.now() - startedAt,
      errorMessage: String(error)
    };
  } finally {
    clearTimeout(timer);
  }
}

function cacheFilePath(cacheDir: string, sourceId: string): string {
  return resolve(cacheDir, `${sourceId}.json`);
}

async function readCache(sourceId: string, cacheDir: string, cacheTtlHours: number): Promise<RawArticle[] | null> {
  const path = cacheFilePath(cacheDir, sourceId);
  try {
    const content = await readFile(path, 'utf8');
    const entry = JSON.parse(content) as FeedCacheEntry;
    const cachedAt = new Date(entry.cachedAt);
    if (Number.isNaN(cachedAt.getTime())) return null;

    const ageMs = Date.now() - cachedAt.getTime();
    if (ageMs > cacheTtlHours * 60 * 60 * 1000) return null;

    return entry.articles;
  } catch {
    return null;
  }
}

async function writeCache(sourceId: string, cacheDir: string, articles: RawArticle[]): Promise<void> {
  const path = cacheFilePath(cacheDir, sourceId);
  await mkdir(cacheDir, { recursive: true });
  const payload: FeedCacheEntry = {
    cachedAt: new Date().toISOString(),
    articles
  };
  await writeFile(path, JSON.stringify(payload), 'utf8');
}

async function fetchSingleSource(
  source: FeedSource,
  options: FeedFetchOptions,
  fetchImpl: typeof fetch
): Promise<SourceFetchOutcomeResult> {
  const retries = Math.max(0, options.fetchRetries ?? 0);
  const cacheDir = options.cacheDir;
  const cacheTtlHours = options.cacheTtlHours ?? 72;

  let lastFailure: SourceFetchFailure | null = null;
  let elapsedMs = 0;
  let attempts = 0;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    attempts = attempt + 1;
    const result = await fetchSingleSourceAttempt(source, options, fetchImpl);
    elapsedMs += result.elapsedMs;

    if (result.ok) {
      if (cacheDir) {
        await writeCache(source.id, cacheDir, result.articles);
      }

      return {
        sourceId: source.id,
        articles: result.articles,
        outcome: {
          sourceId: source.id,
          sourceName: source.name,
          xmlUrl: source.xmlUrl,
          ok: true,
          statusCode: result.statusCode,
          elapsedMs,
          attempts,
          articleCount: result.articles.length,
          fromCache: false
        }
      };
    }

    lastFailure = result;
    if (!isRetryable(result.failureKind) || attempt >= retries) {
      break;
    }

    await sleep(350 * (attempt + 1));
  }

  if (cacheDir) {
    const cached = await readCache(source.id, cacheDir, cacheTtlHours);
    if (cached && cached.length > 0) {
      return {
        sourceId: source.id,
        articles: cached,
        outcome: {
          sourceId: source.id,
          sourceName: source.name,
          xmlUrl: source.xmlUrl,
          ok: true,
          elapsedMs,
          attempts,
          articleCount: cached.length,
          fromCache: true,
          errorMessage: lastFailure?.errorMessage
        }
      };
    }
  }

  return {
    sourceId: source.id,
    articles: [],
    outcome: {
      sourceId: source.id,
      sourceName: source.name,
      xmlUrl: source.xmlUrl,
      ok: false,
      failureKind: lastFailure?.failureKind ?? 'unknown',
      statusCode: lastFailure?.statusCode,
      elapsedMs,
      attempts,
      articleCount: 0,
      fromCache: false,
      errorMessage: lastFailure?.errorMessage
    }
  };
}

export async function loadSources(
  overridePath = resolve(process.cwd(), 'feeds.override.json')
): Promise<FeedSource[]> {
  let sources = [...KARPATHY_90_SOURCES];

  try {
    const content = await readFile(overridePath, 'utf8');
    const parsed = JSON.parse(content) as FeedSource[] | FeedOverrideConfig;

    if (Array.isArray(parsed)) {
      sources = parsed;
      return sources.filter((item) => item.enabled !== false);
    }

    const disabled = new Set(parsed.disableIds ?? []);
    const overrides = parsed.overrides ?? {};
    const additions = parsed.additions ?? [];

    sources = sources
      .map((item) => ({ ...item, ...(overrides[item.id] ?? {}) }))
      .filter((item) => !disabled.has(item.id));

    for (const add of additions) {
      if (!sources.some((item) => item.id === add.id)) {
        sources.push(add);
      }
    }
  } catch {
    // override file is optional
  }

  return sources.filter((item) => item.enabled !== false);
}

export async function fetchAllFeeds(
  sources: FeedSource[],
  options: FeedFetchOptions,
  fetchImpl: typeof fetch = fetch
): Promise<FetchResult> {
  const batches: FeedSource[][] = [];
  for (let i = 0; i < sources.length; i += options.concurrency) {
    batches.push(sources.slice(i, i + options.concurrency));
  }

  const all: RawArticle[] = [];
  const outcomes: FeedFetchOutcome[] = [];

  for (const batch of batches) {
    const results = await Promise.all(batch.map((source) => fetchSingleSource(source, options, fetchImpl)));

    for (const result of results) {
      all.push(...result.articles);
      outcomes.push(result.outcome);
    }
  }

  const failedSourceIds = outcomes.filter((item) => !item.ok).map((item) => item.sourceId);
  const cacheHits = outcomes.filter((item) => item.ok && item.fromCache).length;

  const failureBuckets = {
    network: outcomes.filter((item) => item.failureKind === 'network').length,
    timeout: outcomes.filter((item) => item.failureKind === 'timeout').length,
    http: outcomes.filter((item) => item.failureKind === 'http').length,
    parsedZero: outcomes.filter((item) => item.failureKind === 'parsed-zero').length,
    unknown: outcomes.filter((item) => item.failureKind === 'unknown').length
  };

  return {
    articles: all,
    summary: {
      totalSources: sources.length,
      successSources: outcomes.filter((item) => item.ok).length,
      failedSources: failedSourceIds.length,
      articleCount: all.length
    },
    failedSourceIds,
    outcomes,
    failureBuckets,
    cacheHits
  };
}
