import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  generateDigestMarkdown,
  languageFamily,
  type DailyDigest,
  type DailyDigestIndexEntry,
  type DailyDigestRunReport
} from '@daily-blog/core';

interface DigestIndex {
  generatedAt: string;
  digests: DailyDigestIndexEntry[];
}

export interface PersistResult {
  markdownPath: string;
  jsonPath: string;
  indexPath: string;
  reportPath: string;
}

async function readIndex(indexPath: string): Promise<DigestIndex> {
  try {
    const content = await readFile(indexPath, 'utf8');
    return JSON.parse(content) as DigestIndex;
  } catch {
    return { generatedAt: new Date().toISOString(), digests: [] };
  }
}

function buildEntry(digest: DailyDigest): DailyDigestIndexEntry {
  const en = languageFamily(digest.language) !== 'zh';
  const keywords = new Map<string, number>();
  const sources = new Map<string, number>();

  for (const item of digest.items) {
    sources.set(item.sourceName, (sources.get(item.sourceName) ?? 0) + 1);
    for (const keyword of item.keywords) {
      keywords.set(keyword.toLowerCase(), (keywords.get(keyword.toLowerCase()) ?? 0) + 1);
    }
  }

  return {
    date: digest.date,
    title: en ? `Daily Blog Digest ${digest.date}` : `Daily Blog 精选 ${digest.date}`,
    itemCount: digest.items.length,
    generatedAt: digest.generatedAt,
    topTags: [...keywords.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k]) => k),
    topSources: [...sources.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name]) => name)
  };
}

export async function persistDigest(
  digest: DailyDigest,
  outputDir: string,
  options: { dryRun?: boolean; report?: DailyDigestRunReport } = {}
): Promise<PersistResult> {
  const dir = resolve(process.cwd(), outputDir);
  const markdownPath = resolve(dir, `${digest.date}.md`);
  const jsonPath = resolve(dir, `${digest.date}.json`);
  const indexPath = resolve(dir, 'index.json');
  const reportPath = resolve(dir, `${digest.date}.report.json`);

  if (options.dryRun) {
    return { markdownPath, jsonPath, indexPath, reportPath };
  }

  await mkdir(dir, { recursive: true });

  await writeFile(markdownPath, generateDigestMarkdown(digest), 'utf8');
  await writeFile(jsonPath, JSON.stringify(digest, null, 2), 'utf8');
  if (options.report) {
    await writeFile(reportPath, JSON.stringify(options.report, null, 2), 'utf8');
  }

  const index = await readIndex(indexPath);
  const entry = buildEntry(digest);
  const filtered = index.digests.filter((item) => item.date !== digest.date);
  filtered.push(entry);
  filtered.sort((a, b) => b.date.localeCompare(a.date));

  await writeFile(
    indexPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        digests: filtered
      },
      null,
      2
    ),
    'utf8'
  );

  return { markdownPath, jsonPath, indexPath, reportPath };
}

export async function readDigestJson(path: string): Promise<DailyDigest> {
  const content = await readFile(path, 'utf8');
  return JSON.parse(content) as DailyDigest;
}
