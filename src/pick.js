import { MAX_AGE_MS, MAX_STORIES, MIN_PER_SOURCE } from './config.js';

const byImportance = (a, b) => b.rank - a.rank || b.publishedAt - a.publishedAt;

/** Every site that ran the story, the one we quote first. */
const withCoverage = (story, repeats) => {
  const coverage = [story, ...repeats.filter((r) => r.sameAs === story.id)].map(({ source, url }) => ({ source, url }));
  return { ...story, coverage: coverage.filter((c, i) => coverage.findIndex((x) => x.source === c.source) === i) };
};

/** Claude had enough to explain it. A headline nobody can follow is worse than none. */
const isExplained = (s) => s.short && Boolean(s.what || s.gist);

/** The day's short list: no fluff or repeats, most important first, never long enough to feel like a backlog. */
export function topStories(stories, now) {
  const ids = new Set(stories.map((s) => s.id));
  const isRepeat = (s) => ids.has(s.sameAs); // not if the original is gone, say because its site was turned off
  const repeats = stories.filter(isRepeat);
  const current = stories.filter((s) => !isRepeat(s) && s.rank > 1 && now - s.publishedAt < MAX_AGE_MS);
  const explained = current.filter(isExplained);
  // The sites' own wording is only a stand-in for when Claude couldn't explain anything.
  const worthShowing = explained.length ? explained : current.filter((s) => !s.short);

  // Share the list out between sites, with more each when only a few have news.
  const sites = new Set(worthShowing.map((s) => s.source)).size;
  const share = Math.max(MIN_PER_SOURCE, Math.ceil(MAX_STORIES / sites));
  const perSource = {};
  return worthShowing
    .sort(byImportance)
    .filter((s) => (perSource[s.source] = (perSource[s.source] ?? 0) + 1) <= share)
    .slice(0, MAX_STORIES)
    .map((s) => withCoverage(s, repeats));
}

/**
 * Decides what is on screen. The current story stays for `holdFor(story)`, then the next one
 * comes up: new stories first, and after that the one seen longest ago.
 */
export function pick(top, shown, now, holdFor) {
  const current = top.find((s) => s.id === shown.id);
  if (current && now - shown.since < holdFor(current)) return { story: current, shown };
  const seen = shown.seen ?? {};
  const story = [...top].sort((a, b) => (seen[a.id] ?? 0) - (seen[b.id] ?? 0))[0];
  if (!story) return { story: null, shown };
  const stillListed = Object.fromEntries(top.filter((s) => seen[s.id]).map((s) => [s.id, seen[s.id]]));
  return { story, shown: { id: story.id, since: now, seen: { ...stillListed, [story.id]: now } } };
}
