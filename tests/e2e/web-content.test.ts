import { resolve } from 'node:path';

describe('web content loader', () => {
  beforeAll(() => {
    process.env.DAILY_BLOG_CONTENT_DIR = resolve(process.cwd(), 'tests/fixtures/digests');
  });

  afterAll(() => {
    delete process.env.DAILY_BLOG_CONTENT_DIR;
  });

  it('loads latest digest and index', async () => {
    const { getDigestIndex, getLatestDigest } = await import('../../apps/web/lib/content');
    const index = await getDigestIndex();
    const latest = await getLatestDigest();

    expect(index.length).toBeGreaterThan(0);
    expect(latest?.date).toBe('2026-02-15');
  });

  it('resolves digest by date and tag lookup', async () => {
    const { getDigestByDate, getItemsByTag } = await import('../../apps/web/lib/content');

    const digest = await getDigestByDate('2026-02-15');
    const tagged = await getItemsByTag('llm');

    expect(digest?.items.length).toBeGreaterThan(0);
    expect(tagged.length).toBeGreaterThan(0);
  });
});
