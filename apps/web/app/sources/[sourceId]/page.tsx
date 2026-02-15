import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DigestCard, TopNav } from '../../components';
import { getAllDigests, getItemsBySourceId } from '../../../lib/content';

export const dynamic = 'force-static';

export async function generateStaticParams() {
  const digests = await getAllDigests();
  const ids = new Set<string>();
  for (const digest of digests) {
    for (const item of digest.items) ids.add(item.sourceId);
  }
  return [...ids].map((sourceId) => ({ sourceId }));
}

export default async function SourcePage({ params }: { params: Promise<{ sourceId: string }> }) {
  const { sourceId } = await params;
  const items = await getItemsBySourceId(sourceId);
  if (items.length === 0) notFound();

  const sourceName = items[0]!.sourceName;

  return (
    <main className="page">
      <TopNav />
      <section className="hero small">
        <p className="label">来源分析</p>
        <h1>{sourceName}</h1>
        <p>该来源在历史日报中共入选 {items.length} 次。</p>
        <Link href="/archive">查看所有日期</Link>
      </section>
      <section className="grid">
        {items.map((item) => (
          <DigestCard key={`${item.id}-${item.publishedAt}`} item={item} />
        ))}
      </section>
    </main>
  );
}
