import { LINE_MS, LINE_WIDTH } from './config.js';
import { fit, wholeSentences, width, wrap } from './text.js';

const HEADLINE = '\x1b[36m'; // Claude Code greys out plain text
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';
const MAX_SUMMARY = 240;
const href = (story) => new URL(story.url).href;
const hasMore = (story) => story.gist && story.gist !== story.line;
const link = (url, text) => `\x1b]8;;${url}\x07${text}\x1b]8;;\x07`;

/** What goes under the headline: what it is, then why it matters. Without Claude, the site's own summary. */
function explanation(story) {
  if (story.what) return [story.what, story.why].filter(Boolean);
  return hasMore(story) ? [wholeSentences(story.gist, MAX_SUMMARY)] : [];
}

/** The explanation as lines of a comfortable length, or just its first part. */
export function storyLines(story, { firstPart = false } = {}) {
  const parts = explanation(story);
  return (firstPart ? parts.slice(0, 1) : parts).flatMap((part) => wrap(part, LINE_WIDTH));
}

/** "NDTV", "NDTV, BBC" or "NDTV, BBC +2" */
function credit({ coverage }) {
  const names = coverage.map((c) => c.source);
  return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '');
}

/** For Claude Code: the headline and what it is, plus why it matters while the agent is busy. All in full. */
export function claudeLines({ story, message }, { columns, working }) {
  if (!story) return [`🦉 ${message}`];
  const max = Math.max(columns - 4, 30); // Claude Code pads each side
  const headline = wrap(`🦉 ${story.line}`, max);
  const source = ` · ${credit(story)}`;
  const styled = headline.map((l) => link(href(story), `${HEADLINE}${l}${RESET}`));
  if (width(headline.at(-1)) + width(source) <= max) styled.push(`${styled.pop()}${DIM}${source}${RESET}`);
  else styled.push(`${DIM}${fit(source.trim(), max)}${RESET}`);
  const under = explanation(story).slice(0, working ? 2 : 1).flatMap((part) => wrap(part, max));
  return [...styled, ...under];
}

/** For Codex: the same thing as the UI tree it draws its footer from. */
export function codexRows({ story, since, message }, { working, now = Date.now() }) {
  if (!story) return [{ type: 'text', children: [`🦉 ${message}`] }];
  const dim = (children) => ({ type: 'text', props: { color: 'status-metadata' }, children });
  const headline = {
    type: 'text',
    children: ['🦉 ', { type: 'link', props: { href: href(story) }, children: [story.line] }, dim([` · ${credit(story)}`])],
  };
  const lines = storyLines(story, { firstPart: !working });
  if (!lines.length) return [headline];
  // Codex allows three footer lines in all, so the story plays one line at a time.
  // Its first line stays up twice as long, to leave time for the headline.
  const turn = Math.max(Math.floor((now - since) / LINE_MS) - 1, 0);
  return [headline, dim([lines[working ? Math.min(turn, lines.length - 1) : turn % lines.length]])];
}

export function more(story) {
  const links = story.coverage.map((c) => `${c.source}: ${href(c)}`).join('\n');
  return [story.line, hasMore(story) ? story.gist : story.what, links].filter(Boolean).join('\n\n');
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
