import { spawn } from 'node:child_process';
import { LINE_MS, REST_MS } from './config.js';
import { pick, topStories } from './pick.js';
import { storyLines } from './render.js';
import { waitAfter } from './schedule.js';
import { activeSources } from './sources/registry.js';
import { read, write } from './store.js';
import { chosenTopics, matches } from './topics.js';

const cache = () => read('stories.json', { stories: [] });

/** Stories from the sources in use, about the topics the person chose. */
export function recentStories() {
  const sources = new Map(activeSources().map((s) => [s.name, s]));
  const chosen = chosenTopics();
  return cache().stories.filter((s) => sources.has(s.source) && (sources.get(s.source).added || matches(s.topics, chosen)));
}

export const today = (now = Date.now()) => topStories(recentStories(), now);
export const problems = () => cache().errors ?? {};

/** Long enough to read the headline and then its story. */
const readingTime = (story) => LINE_MS * (1 + storyLines(story).length);

/**
 * The headline to show now, shared by every open Claude Code and Codex window.
 * While an agent is working, stories play one after another. Otherwise one stays put.
 */
export function currentHeadline(script, { working = false, now = Date.now() } = {}) {
  const { errors, failed, attemptedAt = 0 } = cache();
  if (now - attemptedAt > waitAfter({ failed })) {
    // Detached, so the screen never waits for the network.
    spawn(process.execPath, [script, 'refresh', '--quiet'], { detached: true, stdio: 'ignore' }).unref();
  }
  const before = read('shown.json', {});
  const { story, shown } = pick(today(now), before, now, working ? readingTime : () => REST_MS);
  if (shown !== before) write('shown.json', shown);
  if (story) return { story, since: shown.since };
  return { message: errors ? 'No headlines yet. Run: owlery refresh' : 'Getting the news…' };
}
