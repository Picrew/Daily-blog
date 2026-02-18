import { CATEGORY_META } from './constants.js';
import { languageFamily, normalizeLanguageTag } from './i18n.js';
import type { DailyDigest, DigestItem } from './types.js';

function useEnglishUi(language: string): boolean {
  return languageFamily(language) !== 'zh';
}

function formatTimeAgo(iso: string, language: string): string {
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (useEnglishUi(language)) {
    if (mins < 60) return `${mins}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return iso.slice(0, 10);
  }

  if (mins < 60) return `${mins} 分钟前`;
  if (hours < 24) return `${hours} 小时前`;
  if (days < 7) return `${days} 天前`;
  return iso.slice(0, 10);
}

function categoryLabel(category: string, language: string): string {
  if (!useEnglishUi(language)) {
    return CATEGORY_META[category as keyof typeof CATEGORY_META]?.label ?? category;
  }

  const enMap: Record<string, string> = {
    'ai-ml': 'AI / Machine Learning',
    security: 'Security / Privacy',
    engineering: 'Engineering / Architecture',
    tools: 'Tools / Open Source',
    opinion: 'Opinion / Industry',
    other: 'Other'
  };
  return enMap[category] ?? category;
}

function renderLinkAnalysis(item: DigestItem, language: string): string {
  const p = item.linkAnalysis;
  if (useEnglishUi(language)) {
    return [
      `- Why read: ${p.whyRead}`,
      `- Key evidence: ${p.keyEvidence.join('; ')}`,
      `- Credibility signals: ${p.credibilitySignals.join('; ')}`,
      `- Target readers: ${p.targetReaders.join(', ')}`,
      `- Caveats: ${p.caveats.join('; ')}`
    ].join('\n');
  }

  return [
    `- 为什么值得读：${p.whyRead}`,
    `- 关键论据：${p.keyEvidence.join('；')}`,
    `- 可信信号：${p.credibilitySignals.join('；')}`,
    `- 适合读者：${p.targetReaders.join('、')}`,
    `- 可能局限：${p.caveats.join('；')}`
  ].join('\n');
}

export function generateDigestMarkdown(digest: DailyDigest): string {
  const language = normalizeLanguageTag(digest.language);
  const en = useEnglishUi(language);

  const lines: string[] = [];
  lines.push(en ? `# Daily Blog Digest - ${digest.date}` : `# Daily Blog 精选 - ${digest.date}`);
  lines.push('');
  lines.push(
    en
      ? `> Window: last ${digest.rangeHours}h | Selected: ${digest.items.length} | Generated: ${digest.generatedAt} | Language: ${language}`
      : `> 覆盖窗口：最近 ${digest.rangeHours} 小时 | 入选：${digest.items.length} 篇 | 生成时间：${digest.generatedAt} | 语言：${language}`
  );
  lines.push('');
  lines.push(en ? '## Highlights' : '## 今日看点');
  lines.push('');
  lines.push(digest.highlights);
  lines.push('');
  lines.push(en ? '## Stats' : '## 数据概览');
  lines.push('');
  lines.push('| Dimension | Value |');
  lines.push('|---|---:|');
  lines.push(en ? `| Sources scanned | ${digest.stats.successSourceCount}/${digest.stats.sourceCount} |` : `| 扫描源 | ${digest.stats.successSourceCount}/${digest.stats.sourceCount} |`);
  lines.push(en ? `| Articles fetched | ${digest.stats.fetchedCount} |` : `| 抓取文章 | ${digest.stats.fetchedCount} |`);
  lines.push(en ? `| In-window articles | ${digest.stats.filteredCount} |` : `| 窗口内文章 | ${digest.stats.filteredCount} |`);
  lines.push(en ? `| Final selected | ${digest.stats.selectedCount} |` : `| 最终入选 | ${digest.stats.selectedCount} |`);
  lines.push('');
  lines.push('---');
  lines.push('');

  const byCategory = new Map<string, DigestItem[]>();
  for (const item of digest.items) {
    const list = byCategory.get(item.category) ?? [];
    list.push(item);
    byCategory.set(item.category, list);
  }

  const ordered = [...byCategory.entries()].sort((a, b) => b[1].length - a[1].length);

  let index = 0;
  for (const [category, items] of ordered) {
    const meta = CATEGORY_META[category as keyof typeof CATEGORY_META];
    const emoji = meta?.emoji ?? '•';
    lines.push(`## ${emoji} ${categoryLabel(category, language)}`);
    lines.push('');

    for (const item of items) {
      index += 1;
      lines.push(`### ${index}. ${item.titleZh}`);
      lines.push('');
      lines.push(
        en
          ? `[Original](${item.link}) · ${item.sourceName} · ${formatTimeAgo(item.publishedAt, language)} · Score ${item.totalScore.toFixed(2)}`
          : `[原文链接](${item.link}) · ${item.sourceName} · ${formatTimeAgo(item.publishedAt, language)} · 评分 ${item.totalScore.toFixed(2)}`
      );
      lines.push('');
      lines.push(item.summary);
      lines.push('');
      lines.push(en ? `Why selected: ${item.reason}` : `推荐理由：${item.reason}`);
      if (item.reasonEvidence.length > 0) {
        lines.push('');
        lines.push(en ? `Evidence: ${item.reasonEvidence.join('; ')}` : `理由依据：${item.reasonEvidence.join('；')}`);
      }
      lines.push('');
      lines.push(renderLinkAnalysis(item, language));
      lines.push('');
      lines.push(en ? `Keywords: ${item.keywords.join(', ')}` : `关键词：${item.keywords.join('、')}`);
      lines.push('');
      lines.push('---');
      lines.push('');
    }
  }

  lines.push(en ? '*Note: summaries and analysis are model-assisted. Validate with source links when needed.*' : '*注：摘要和分析由模型辅助生成，建议结合原文判断。*');
  lines.push('');
  return lines.join('\n');
}
