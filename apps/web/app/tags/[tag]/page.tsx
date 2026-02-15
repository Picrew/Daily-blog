import { notFound } from 'next/navigation';
import { DigestCard, TopNav } from '../../components';
import { getAllDigests, getItemsByTag } from '../../../lib/content';

export const dynamic = 'force-static';

export async function generateStaticParams() {
  const digests = await getAllDigests();
  const tags = new Set<string>();
  for (const digest of digests) {
    for (const item of digest.items) {
      for (const keyword of item.keywords) tags.add(keyword.toLowerCase());
    }
  }
  return [...tags].map((tag) => ({ tag }));
}

export default async function TagPage({ params }: { params: Promise<{ tag: string }> }) {
  const { tag } = await params;
  const items = await getItemsByTag(tag);
  if (items.length === 0) notFound();

  return (
    <main className="page">
      <TopNav />
      <section className="hero small">
        <p className="label">标签分析</p>
        <h1>#{tag}</h1>
        <p>该标签在历史日报中出现 {items.length} 次。</p>
      </section>
      <section className="grid">
        {items.map((item) => (
          <DigestCard key={`${item.id}-${item.sourceId}`} item={item} />
        ))}
      </section>
    </main>
  );
}
