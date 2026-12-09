import { clean } from '../text.js';

const topics = ['india', 'world', 'business', 'sports', 'movies'];
const MARKER = 'window.__STATE__ = ';

/** Returns the JSON object starting at `start`, ignoring whatever script follows it. */
function sliceObject(s, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return s.slice(start, i + 1);
  }
  throw new Error('Inshorts page data is cut off');
}

export function parse(html) {
  const at = html.indexOf(MARKER);
  if (at < 0) throw new Error('Inshorts changed its page layout');
  const state = JSON.parse(sliceObject(html, at + MARKER.length));
  return (state.news_list?.list ?? [])
    .filter((entry) => entry.news_type === 'NEWS' && entry.news_obj?.title) // skips ads
    .map(({ news_obj: n }) => ({
      id: n.hash_id,
      source: 'Inshorts',
      url: `https://inshorts.com/en/news/${encodeURIComponent(n.old_hash_id)}`,
      title: clean(n.title),
      teaser: clean(n.content),
      body: clean(n.content),
      publishedAt: n.created_at,
      plain: { line: clean(n.title), rank: 3, topics },
    }));
}

export default { name: 'Inshorts', url: 'https://inshorts.com/en/read', topics, parse };
