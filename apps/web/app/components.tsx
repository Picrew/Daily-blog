import Link from 'next/link';
import type { DigestItem } from '@daily-blog/core';

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <section className="panel empty">
      <h2>{title}</h2>
      <p>{description}</p>
    </section>
  );
}

export function DigestCard({ item }: { item: DigestItem }) {
  return (
    <article className="card">
      <div className="card-head">
        <span className="meta">{item.sourceName}</span>
        <span className="score">评分 {item.totalScore.toFixed(2)}</span>
      </div>
      <h3>{item.titleZh}</h3>
      <p className="summary">{item.summary}</p>
      <p className="reason">推荐：{item.reason}</p>
      <ul className="analysis">
        <li><strong>为什么读：</strong>{item.linkAnalysis.whyRead}</li>
        <li><strong>关键论据：</strong>{item.linkAnalysis.keyEvidence.join('；')}</li>
        <li><strong>可信信号：</strong>{item.linkAnalysis.credibilitySignals.join('；')}</li>
        <li><strong>适合读者：</strong>{item.linkAnalysis.targetReaders.join('、')}</li>
        <li><strong>局限：</strong>{item.linkAnalysis.caveats.join('；')}</li>
      </ul>
      <div className="tags">
        {item.keywords.map((tag) => (
          <Link key={tag} href={`/tags/${encodeURIComponent(tag.toLowerCase())}`} className="tag">
            #{tag}
          </Link>
        ))}
      </div>
      <div className="actions">
        <Link href={`/sources/${item.sourceId}`}>来源页</Link>
        <a href={item.link} target="_blank" rel="noreferrer">原文链接</a>
      </div>
    </article>
  );
}

export function TopNav() {
  return (
    <header className="top-nav">
      <Link href="/" className="brand">Daily Blog 编辑部</Link>
      <nav>
        <Link href="/archive">归档</Link>
      </nav>
    </header>
  );
}
