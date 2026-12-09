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

export async function refresh({ sources = activeSources(), get = download, shorten = summarize, now = Date.now() } = {}) {
  return withLock('refresh.lock', async () => {
    const cache = read('stories.json', { stories: [] });
    write('stories.json', { ...cache, attemptedAt: now });

    const { stories: fetched, errors } = await fetchAll(sources, get, now);
    const all = merge(cache.stories.filter(isRecent(now)), fetched);
    const { stories: fresh, error } = await shorten(all.filter((s) => !s.short), all.filter((s) => s.short && !s.sameAs));
    if (error) errors.Claude = error;

    // The full text is only needed until it's been shortened.
    const freshById = new Map(fresh.map(({ body, ...s }) => [s.id, s.short ? s : { ...s, body }]));
    write('stories.json', { attemptedAt: now, errors, stories: all.map((s) => freshById.get(s.id) ?? s) });
  });
}
