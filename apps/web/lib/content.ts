import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DailyDigest, DailyDigestIndexEntry, DigestItem } from '@daily-blog/core';

interface DigestIndexFile {
  generatedAt: string;
  digests: DailyDigestIndexEntry[];
}

const thisDir = dirname(fileURLToPath(import.meta.url));

function resolveContentDir(): string {
  const envDir = process.env.DAILY_BLOG_CONTENT_DIR;
  if (envDir && existsSync(envDir)) {
    return envDir;
  }

  const candidates = [
    resolve(process.cwd(), 'content/digests'),
    resolve(process.cwd(), '../../content/digests'),
    resolve(thisDir, '../../../content/digests')
  ];

  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }

  return candidates[0]!;
}

async function readJson<T>(path: string): Promise<T> {
  const raw = await readFile(path, 'utf8');
  return JSON.parse(raw) as T;
}

export async function getDigestIndex(): Promise<DailyDigestIndexEntry[]> {
  try {
    const path = resolve(resolveContentDir(), 'index.json');
    const data = await readJson<DigestIndexFile>(path);
    return data.digests ?? [];
  } catch {
    return [];
  }
}

export async function getDigestByDate(date: string): Promise<DailyDigest | null> {
  try {
    const path = resolve(resolveContentDir(), `${date}.json`);
    return await readJson<DailyDigest>(path);
  } catch {
    return null;
  }
}

export async function getLatestDigest(): Promise<DailyDigest | null> {
  const index = await getDigestIndex();
  if (index.length === 0) return null;
  return getDigestByDate(index[0]!.date);
}

export async function getAllDigests(): Promise<DailyDigest[]> {
  const index = await getDigestIndex();
  const all = await Promise.all(index.map((entry) => getDigestByDate(entry.date)));
  return all.filter((item): item is DailyDigest => Boolean(item));
}

export async function getItemsBySourceId(sourceId: string): Promise<DigestItem[]> {
  const digests = await getAllDigests();
  return digests.flatMap((digest) => digest.items.filter((item) => item.sourceId === sourceId));
}

export async function getItemsByTag(tag: string): Promise<DigestItem[]> {
  const normalized = tag.toLowerCase();
  const digests = await getAllDigests();
  return digests.flatMap((digest) =>
    digest.items.filter((item) => item.keywords.some((keyword) => keyword.toLowerCase() === normalized))
  );
}

export function buildTagHeat(items: DigestItem[]): Array<{ tag: string; count: number }> {
  const map = new Map<string, number>();
  for (const item of items) {
    for (const keyword of item.keywords) {
      const key = keyword.toLowerCase();
      map.set(key, (map.get(key) ?? 0) + 1);
    }
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([tag, count]) => ({ tag, count }));
}

export function buildSourceHeat(items: DigestItem[]): Array<{ sourceId: string; sourceName: string; count: number }> {
  const map = new Map<string, { sourceId: string; sourceName: string; count: number }>();
  for (const item of items) {
    const existing = map.get(item.sourceId);
    if (existing) {
      existing.count += 1;
      continue;
    }
    map.set(item.sourceId, {
      sourceId: item.sourceId,
      sourceName: item.sourceName,
      count: 1
    });
  }

  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 20);
}
