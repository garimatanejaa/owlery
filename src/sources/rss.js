import { clean, decodeEntities, htmlToText } from '../text.js';

const blocks = (xml, name) => [...xml.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => m[1]);

function tag(xml, name) {
  const raw = blocks(xml, name)[0] ?? '';
  const cdata = raw.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return cdata ? cdata[1] : decodeEntities(raw);
}

// Titles aren't HTML, so something like "Vec<T>" in one is meant literally.
const plainText = (s) => clean(decodeEntities(s));

function webUrl(text) {
  try {
    const url = new URL(text.trim());
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

const atomLink = (entry) => decodeEntities(entry.match(/<link\b(?![^>]*rel="(?!alternate))[^>]*href="([^"]+)"/)?.[1] ?? '');

const fromRss = (item) => ({
  url: webUrl(tag(item, 'link')),
  title: plainText(tag(item, 'title')),
  teaser: htmlToText(tag(item, 'description')),
  fullText: htmlToText(tag(item, 'content:encoded')),
  publishedAt: Date.parse(tag(item, 'pubDate') || tag(item, 'dc:date')),
  category: clean(tag(item, 'category')),
});

const fromAtom = (entry) => ({
  url: webUrl(atomLink(entry)),
  title: plainText(tag(entry, 'title')),
  teaser: htmlToText(tag(entry, 'summary')),
  fullText: htmlToText(tag(entry, 'content')),
  publishedAt: Date.parse(tag(entry, 'published') || tag(entry, 'updated')),
  category: '',
});

/** Reads any RSS or Atom feed. Entries without a title, web link or date are skipped. */
export function parseFeed(xml) {
  const found = [...blocks(xml, 'item').map(fromRss), ...blocks(xml, 'entry').map(fromAtom)];
  return found.filter((s) => s.title && s.url && s.publishedAt);
}

export const feedTitle = (xml) => plainText(tag(xml.split(/<(?:item|entry)[\s>]/)[0], 'title'));

/** Makes a source from a feed. `tidy` can adjust or drop (return null) each entry. */
export const feed = ({ name, url, topics = [], tidy = (s) => s }) => ({
  name,
  url,
  topics,
  parse: (xml) =>
    parseFeed(xml).map(tidy).filter(Boolean).map(({ url: link, title, teaser, body = teaser, publishedAt, rank = 3, line = title }) => ({
      id: link, source: name, url: link, title, teaser, body, publishedAt, plain: { line, rank, topics },
    })),
});
