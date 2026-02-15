import { CATEGORY_META } from './constants.js';
import type { DailyDigest, DigestItem } from './types.js';

function formatTimeAgo(iso: string): string {
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 60) return `${mins} 分钟前`;
  if (hours < 24) return `${hours} 小时前`;
  if (days < 7) return `${days} 天前`;
  return iso.slice(0, 10);
}

function renderLinkAnalysis(item: DigestItem): string {
  const p = item.linkAnalysis;
  return [
    `- 为什么值得读：${p.whyRead}`,
    `- 关键论据：${p.keyEvidence.join('；')}`,
    `- 可信信号：${p.credibilitySignals.join('；')}`,
    `- 适合读者：${p.targetReaders.join('、')}`,
    `- 可能局限：${p.caveats.join('；')}`
  ].join('\n');
}

export function generateDigestMarkdown(digest: DailyDigest): string {
  const lines: string[] = [];
  lines.push(`# Daily Blog 精选 - ${digest.date}`);
  lines.push('');
  lines.push(`> 覆盖窗口：最近 ${digest.rangeHours} 小时 | 入选：${digest.items.length} 篇 | 生成时间：${digest.generatedAt}`);
  lines.push('');
  lines.push('## 今日看点');
  lines.push('');
  lines.push(digest.highlights);
  lines.push('');
  lines.push('## 数据概览');
  lines.push('');
  lines.push('| 维度 | 数值 |');
  lines.push('|---|---:|');
  lines.push(`| 扫描源 | ${digest.stats.successSourceCount}/${digest.stats.sourceCount} |`);
  lines.push(`| 抓取文章 | ${digest.stats.fetchedCount} |`);
  lines.push(`| 窗口内文章 | ${digest.stats.filteredCount} |`);
  lines.push(`| 最终入选 | ${digest.stats.selectedCount} |`);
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
    lines.push(`## ${meta.emoji} ${meta.label}`);
    lines.push('');

    for (const item of items) {
      index += 1;
      lines.push(`### ${index}. ${item.titleZh}`);
      lines.push('');
      lines.push(`[原文链接](${item.link}) · ${item.sourceName} · ${formatTimeAgo(item.publishedAt)} · 评分 ${item.totalScore.toFixed(2)}`);
      lines.push('');
      lines.push(item.summary);
      lines.push('');
      lines.push(`推荐理由：${item.reason}`);
      if (item.reasonEvidence.length > 0) {
        lines.push('');
        lines.push(`理由依据：${item.reasonEvidence.join('；')}`);
      }
      lines.push('');
      lines.push(renderLinkAnalysis(item));
      lines.push('');
      lines.push(`关键词：${item.keywords.join('、')}`);
      lines.push('');
      lines.push('---');
      lines.push('');
    }
  }

  lines.push('*注：摘要和分析由模型辅助生成，建议结合原文判断。*');
  lines.push('');
  return lines.join('\n');
}
