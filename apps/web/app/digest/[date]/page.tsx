import { notFound } from 'next/navigation';
import { DigestCard, TopNav } from '../../components';
import { getDigestByDate, getDigestIndex } from '../../../lib/content';

export const dynamic = 'force-static';

export async function generateStaticParams() {
  const index = await getDigestIndex();
  return index.map((entry) => ({ date: entry.date }));
}

export default async function DigestDetailPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  const digest = await getDigestByDate(date);
  if (!digest) notFound();

  return (
    <main className="page">
      <TopNav />
      <section className="hero small">
        <p className="label">日报详情</p>
        <h1>{digest.date}</h1>
        <p>{digest.highlights}</p>
      </section>
      <section className="grid">
        {digest.items.map((item) => (
          <DigestCard key={item.id} item={item} />
        ))}
      </section>
    </main>
  );
}
