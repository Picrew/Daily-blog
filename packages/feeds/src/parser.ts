import { XMLParser } from 'fast-xml-parser';
import { stripHtml } from '@daily-blog/core';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: true
});

interface ParsedFeedItem {
  title: string;
  link: string;
  publishedAt: string;
  excerpt: string;
}

function toArray<T>(value: T | T[] | undefined | null): T[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function normalizeText(value: unknown): string {
  if (typeof value === 'string') return stripHtml(value);
  if (typeof value === 'number') return String(value);
  if (!value || typeof value !== 'object') return '';

  const obj = value as Record<string, unknown>;
  if (typeof obj['#text'] === 'string') return stripHtml(obj['#text']);
  if (typeof obj['__cdata'] === 'string') return stripHtml(obj['__cdata']);
  if (typeof obj['content'] === 'string') return stripHtml(obj['content']);
  return '';
}

function extractAtomLink(linkNode: unknown): string {
  const links = toArray(linkNode as Record<string, unknown> | undefined);
  for (const link of links) {
    if (!link || typeof link !== 'object') continue;
    const candidate = link as Record<string, unknown>;
    const rel = candidate['@_rel'];
    const href = candidate['@_href'];
    if (typeof href === 'string' && (rel === 'alternate' || !rel)) {
      return href;
    }
  }
  const first = links[0] as Record<string, unknown> | undefined;
  if (first && typeof first['@_href'] === 'string') return String(first['@_href']);
  return '';
}

function extractRssItems(doc: Record<string, unknown>): ParsedFeedItem[] {
  const channel = (doc.rss as Record<string, unknown> | undefined)?.channel as
    | Record<string, unknown>
    | undefined;
  if (!channel) return [];
  const items = toArray(channel.item as Record<string, unknown> | undefined);

  return items
    .map((item) => {
      const link = normalizeText(item.link) || normalizeText(item.guid);
      const publishedAt =
        normalizeText(item.pubDate) || normalizeText(item['dc:date']) || normalizeText(item.date);
      const excerpt =
        normalizeText(item.description) || normalizeText(item['content:encoded']) || normalizeText(item.content);
      return {
        title: normalizeText(item.title),
        link,
        publishedAt,
        excerpt
      };
    })
    .filter((item) => item.title && item.link && item.publishedAt);
}

function extractRdfItems(doc: Record<string, unknown>): ParsedFeedItem[] {
  const rdf = (doc['rdf:RDF'] as Record<string, unknown> | undefined) ?? (doc.RDF as Record<string, unknown> | undefined);
  if (!rdf) return [];

  const items = toArray(rdf.item as Record<string, unknown> | undefined);
  return items
    .map((item) => {
      const link = normalizeText(item.link) || normalizeText(item.guid);
      const publishedAt =
        normalizeText(item.pubDate) || normalizeText(item['dc:date']) || normalizeText(item.date);
      const excerpt =
        normalizeText(item.description) || normalizeText(item['content:encoded']) || normalizeText(item.content);

      return {
        title: normalizeText(item.title),
        link,
        publishedAt,
        excerpt
      };
    })
    .filter((item) => item.title && item.link && item.publishedAt);
}

function extractAtomItems(doc: Record<string, unknown>): ParsedFeedItem[] {
  const feed = doc.feed as Record<string, unknown> | undefined;
  if (!feed) return [];
  const entries = toArray(feed.entry as Record<string, unknown> | undefined);

  return entries
    .map((entry) => {
      const excerpt = normalizeText(entry.summary) || normalizeText(entry.content);
      return {
        title: normalizeText(entry.title),
        link: extractAtomLink(entry.link),
        publishedAt: normalizeText(entry.published) || normalizeText(entry.updated),
        excerpt
      };
    })
    .filter((item) => item.title && item.link && item.publishedAt);
}

export function parseFeedXml(xml: string): ParsedFeedItem[] {
  const parsed = parser.parse(xml) as Record<string, unknown>;
  if (parsed.rss) return extractRssItems(parsed);
  if (parsed['rdf:RDF'] || parsed.RDF) return extractRdfItems(parsed);
  if (parsed.feed) return extractAtomItems(parsed);
  return [];
}
