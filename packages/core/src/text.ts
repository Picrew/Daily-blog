import { createHash } from 'node:crypto';

export function stripHtml(value: string): string {
  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTitle(value: string): string {
  return stripHtml(value)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hashText(value: string): string {
  return createHash('sha1').update(value).digest('hex');
}

export function canonicalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    parsed.searchParams.forEach((_, key) => {
      if (key.startsWith('utm_') || key === 'ref') {
        parsed.searchParams.delete(key);
      }
    });
    const result = parsed.toString();
    return result.endsWith('/') ? result.slice(0, -1) : result;
  } catch {
    return url.trim();
  }
}

export function estimateReadingTimeMinutes(input: string): number {
  const chars = stripHtml(input).length;
  const minutes = Math.ceil(chars / 350);
  return Math.max(2, Math.min(25, minutes));
}

export function toDate(value: string): Date | null {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}
