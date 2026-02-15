import Link from 'next/link';
import { TopNav } from '../components';
import { getDigestIndex } from '../../lib/content';

export const dynamic = 'force-static';

export default async function ArchivePage() {
  const index = await getDigestIndex();

  return (
    <main className="page">
      <TopNav />
      <section className="panel">
        <h1>历史归档</h1>
        <p>按日期查看每日输出。</p>
        <ul className="archive-list">
          {index.map((entry) => (
            <li key={entry.date}>
              <Link href={`/digest/${entry.date}`}>{entry.date}</Link>
              <span>{entry.itemCount} 篇</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
