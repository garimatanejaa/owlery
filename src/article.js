import { isIP } from 'node:net';
import { download } from './download.js';
import { clean, decodeEntities, htmlToText } from './text.js';

const MAX_PAGE_BYTES = 1_000_000;
const MAX_TEXT = 3000;
const MIN_LIST_ITEM = 60; // shorter ones are mostly menus and tags

/** Links come from other people's feeds, so never follow one to this computer or a private network. */
export function isPublicPage(address) {
  const { protocol, hostname } = new URL(address);
  const isName = hostname.includes('.') && !isIP(hostname) && !hostname.startsWith('[');
  return /^https?:$/.test(protocol) && isName && !/\.(local|localhost|internal|lan|home|test)\.?$/.test(hostname);
}

function metaDescription(html) {
  for (const [meta] of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (!/(?:name|property)=["']?(?:og:)?description["'\s>]/i.test(meta)) continue;
    const content = meta.match(/content="([^"]*)"|content='([^']*)'/i);
    const text = clean(decodeEntities(content?.[1] ?? content?.[2] ?? ''));
    if (text) return text;
  }
  return '';
}

/** The page's own description, plus the words in its main part. */
export function parseArticle(html) {
  const main = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? html;
  const paragraphs = [...main.matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map(([, tag, inner]) => ({ tag: tag.toLowerCase(), text: htmlToText(inner) }))
    .filter(({ tag, text }) => tag === 'p' || text.length >= MIN_LIST_ITEM)
    .map(({ text }) => text);
  const summary = metaDescription(html);
  return { summary, text: clean([summary, ...paragraphs].join(' ')).slice(0, MAX_TEXT) };
}

export async function readArticle(url, get = download) {
  if (!isPublicPage(url)) throw new Error('not a public web page');
  return parseArticle(await get(url, { type: /html/, maxBytes: MAX_PAGE_BYTES }));
}
