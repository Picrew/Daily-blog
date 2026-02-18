export function normalizeLanguageTag(input?: string): string {
  const raw = (input ?? '').trim();
  if (!raw) return 'zh-CN';

  const lower = raw.toLowerCase();
  if (lower === 'zh' || lower === 'zh-cn' || lower === 'zh-hans') return 'zh-CN';
  if (lower.startsWith('zh-')) return 'zh-CN';

  if (lower === 'en' || lower === 'en-us' || lower === 'en-gb') return 'en';
  if (lower.startsWith('en-')) return 'en';

  return raw;
}

export function languageFamily(input?: string): 'zh' | 'en' | 'other' {
  const normalized = normalizeLanguageTag(input).toLowerCase();
  if (normalized.startsWith('zh')) return 'zh';
  if (normalized.startsWith('en')) return 'en';
  return 'other';
}

export function languageDisplayName(input?: string): string {
  const normalized = normalizeLanguageTag(input);
  const family = languageFamily(normalized);
  if (family === 'zh') return 'Simplified Chinese';
  if (family === 'en') return 'English';
  return normalized;
}

export function languageShortTag(input?: string): string {
  const normalized = normalizeLanguageTag(input).toLowerCase();
  if (normalized.startsWith('zh')) return 'zh';
  if (normalized.startsWith('en')) return 'en';
  const simple = normalized.split('-')[0];
  return simple || 'zh';
}
