import { LINE_MS, LINE_WIDTH } from './config.js';
import { fit, width, wrap } from './text.js';

const DIM = '\x1b[2m';
const RESET = '\x1b[0m';
const href = (story) => new URL(story.url).href;
const hasMore = (story) => story.gist && story.gist !== story.line;
const link = (url, text) => `\x1b]8;;${url}\x07${text}\x1b]8;;\x07`;

/** The story as lines of a comfortable length. Empty if the headline already says it all. */
export const storyLines = (story) => (hasMore(story) ? wrap(story.gist, LINE_WIDTH, Infinity) : []);

/** "NDTV", "NDTV, BBC" or "NDTV, BBC +2" */
function credit({ coverage }) {
  const names = coverage.map((c) => c.source);
  return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '');
}

/** For Claude Code: a headline, plus the fuller story while the agent is busy. */
export function claudeLines({ story, message }, { columns, working }) {
  if (!story) return [`🦉 ${message}`];
  const max = Math.max(columns - 4, 30); // Claude Code pads each side
  const tail = ` · ${credit(story)}`;
  const headline = link(href(story), fit(story.line, max - width('🦉 ') - width(tail)));
  const details = working && hasMore(story) ? wrap(story.gist, max, 2) : [];
  return [`🦉 ${headline}${DIM}${tail}${RESET}`, ...details.map((l) => `${DIM}${l}${RESET}`)];
}

/** For Codex: the same thing as the UI tree it draws its footer from. */
export function codexRows({ story, since, message }, { working, now = Date.now() }) {
  if (!story) return [{ type: 'text', children: [`🦉 ${message}`] }];
  const dim = (children) => ({ type: 'text', props: { color: 'status-metadata' }, children });
  const headline = {
    type: 'text',
    children: ['🦉 ', { type: 'link', props: { href: href(story) }, children: [story.line] }, dim([` · ${credit(story)}`])],
  };
  const lines = storyLines(story);
  if (!working || !lines.length) return [headline];
  // Codex allows three footer lines in all, so the story plays one line at a time.
  // Its first line stays up twice as long, to leave time for the headline.
  const turn = Math.floor((now - since) / LINE_MS) - 1;
  return [headline, dim([lines[Math.min(Math.max(turn, 0), lines.length - 1)]])];
}

export function more(story) {
  const links = story.coverage.map((c) => `${c.source}: ${href(c)}`).join('\n');
  return [story.line, hasMore(story) && story.gist, links].filter(Boolean).join('\n\n');
}

export const list = (stories) => stories.map((s, i) => `${String(i + 1).padStart(2)}. ${s.line} (${credit(s)})`).join('\n');

export const topicList = (topics, chosen) =>
  topics.map((t, i) => `  ${i + 1}  ${chosen.includes(t.id) ? '●' : '○'} ${t.name.padEnd(9)} ${t.about}`).join('\n');

export function sources(all, stories, problems) {
  const longest = Math.max(...all.map((s) => s.name.length));
  const today = (name) => stories.filter((s) => s.source === name).length;
  const status = (s) => {
    if (!s.on) return 'off';
    if (!s.active) return 'not in your topics';
    if (problems[s.name]) return `problem: ${problems[s.name]}`;
    return `${today(s.name)} in the last day`;
  };
  return all.map((s) => `${s.active ? '●' : '○'} ${s.name.padEnd(longest)}  ${status(s).padEnd(20)}  ${new URL(s.url).hostname}`).join('\n');
}
