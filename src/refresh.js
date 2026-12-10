import { readArticle } from './article.js';
import { LATEST_PER_SOURCE, MAX_AGE_MS } from './config.js';
import { download } from './download.js';
import { activeSources } from './sources/registry.js';
import { read, withLock, write } from './store.js';
import { summarize } from './summarize.js';

const isRecent = (now) => (s) => now - s.publishedAt < MAX_AGE_MS;

/** Keeps today's earlier stories, because most sites only list their latest few. */
export function merge(known, fetched) {
  const byId = new Map(known.map((s) => [s.id, s]));
  for (const story of fetched) if (!byId.has(story.id)) byId.set(story.id, story);
  return [...byId.values()];
}

async function fetchAll(sources, get, now) {
  const results = await Promise.allSettled(sources.map(async (s) => s.parse(await get(s.url))));
  const errors = {};
  const stories = results.flatMap((r, i) => {
    if (r.status === 'fulfilled' && r.value.length) {
      return r.value.filter(isRecent(now)).sort((a, b) => b.publishedAt - a.publishedAt).slice(0, LATEST_PER_SOURCE);
    }
    errors[sources[i].name] = r.reason?.cause?.code ?? r.reason?.message ?? 'no stories found';
    return [];
  });
  return { stories, errors };
}

/** Some sites only send a title, which explains nothing. For those, read the page it links to. */
async function fillIn(stories, get) {
  const pages = await Promise.allSettled(stories.map(async (s) => (s.body ? null : readArticle(s.url, get))));
  return stories.map((s, i) => {
    const page = pages[i].value; // missing if it couldn't be read: the story is then left out, not guessed at
    return page ? { ...s, teaser: page.summary, body: page.text } : s;
  });
}

export async function refresh({ sources = activeSources(), get = download, shorten = summarize, now = Date.now() } = {}) {
  return withLock('refresh.lock', async () => {
    const cache = read('stories.json', { stories: [] });
    write('stories.json', { ...cache, attemptedAt: now });

    const { stories: fetched, errors } = await fetchAll(sources, get, now);
    const all = merge(cache.stories.filter(isRecent(now)), fetched);
    const unread = await fillIn(all.filter((s) => !s.short), get);
    const { stories: fresh, error } = await shorten(unread, all.filter((s) => s.short && !s.sameAs));
    if (error) errors.Claude = error;

    // The full text is only needed until it's been shortened.
    const freshById = new Map(fresh.map(({ body, ...s }) => [s.id, s.short ? s : { ...s, body }]));
    // One site being down is fine. This is for when there's no news at all, or nobody to explain it.
    const failed = Boolean(error) || sources.every((s) => errors[s.name]);
    write('stories.json', { attemptedAt: now, errors, failed, stories: all.map((s) => freshById.get(s.id) ?? s) });
  });
}
