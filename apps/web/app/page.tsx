import Link from 'next/link';
import { DigestCard, EmptyState, TopNav } from './components';
import { buildSourceHeat, buildTagHeat, getLatestDigest } from '../lib/content';

export const dynamic = 'force-static';

export default async function HomePage() {
  const digest = await getLatestDigest();

  if (!digest) {
    return (
      <main className="page">
        <TopNav />
        <EmptyState
          title="还没有日报"
          description="先运行: pnpm --filter @daily-blog/runner digest --date today"
        />
      </main>
    );
  }

  const tags = buildTagHeat(digest.items);
  const sources = buildSourceHeat(digest.items);

  return (
    <main className="page">
      <TopNav />
      <section className="hero">
        <p className="label">{digest.date} / Daily Brief</p>
        <h1>中文技术精选，按编辑部标准筛选</h1>
        <p>{digest.highlights}</p>
        <div className="hero-meta">
          <span>窗口 {digest.rangeHours} 小时</span>
          <span>入选 {digest.items.length} 篇</span>
          <span>抓取 {digest.stats.fetchedCount} 篇</span>
        </div>
      </section>

      <section className="panel">
        <h2>来源分布</h2>
        <div className="chips">
          {sources.map((source) => (
            <Link key={source.sourceId} href={`/sources/${source.sourceId}`} className="chip">
              {source.sourceName} · {source.count}
            </Link>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>标签热度</h2>
        <div className="chips">
          {tags.map((tag) => (
            <Link key={tag.tag} href={`/tags/${encodeURIComponent(tag.tag)}`} className="chip chip-tag">
              #{tag.tag} · {tag.count}
            </Link>
          ))}
        </div>
      </section>

      <section className="grid">
        {digest.items.map((item) => (
          <DigestCard key={item.id} item={item} />
        ))}
      </section>
    </main>
  );
}
