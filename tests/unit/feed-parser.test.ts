import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseFeedXml } from '@daily-blog/feeds';

describe('feed parser', () => {
  it('parses rss items', () => {
    const xml = readFileSync(resolve(process.cwd(), 'tests/fixtures/sample-rss.xml'), 'utf8');
    const items = parseFeedXml(xml);

    expect(items).toHaveLength(2);
    expect(items[0]?.title).toBe('First Post');
    expect(items[0]?.excerpt).toContain('Alpha content');
  });

  it('parses atom items', () => {
    const xml = readFileSync(resolve(process.cwd(), 'tests/fixtures/sample-atom.xml'), 'utf8');
    const items = parseFeedXml(xml);

    expect(items).toHaveLength(1);
    expect(items[0]?.link).toBe('https://example.com/atom');
    expect(items[0]?.title).toBe('Atom Item');
  });

  it('parses rdf feeds', () => {
    const xml = readFileSync(resolve(process.cwd(), 'tests/fixtures/sample-rdf.xml'), 'utf8');
    const items = parseFeedXml(xml);

    expect(items).toHaveLength(1);
    expect(items[0]?.title).toBe('RDF Entry');
    expect(items[0]?.link).toBe('https://example.com/rdf-entry');
  });
});
