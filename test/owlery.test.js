import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';
import { LINE_MS, REST_MS } from '../src/config.js';
import { footer, SERVER } from '../src/codex-server.js';
import claude from '../src/hosts/claude.js';
import { pick, topStories } from '../src/pick.js';
import { refresh } from '../src/refresh.js';
import { claudeLines, storyLines } from '../src/render.js';
import { builtin } from '../src/sources/builtin.js';
import inshorts from '../src/sources/inshorts.js';
import { activeSources, add, allSources, removeSource, turn } from '../src/sources/registry.js';
import { feedTitle, parseFeed } from '../src/sources/rss.js';
import { read, write } from '../src/store.js';
import { parseReply, summarize } from '../src/summarize.js';
import { clean, width } from '../src/text.js';
import { PassThrough } from 'node:stream';
import { askTopics } from '../src/ask-topics.js';
import { isPublicPage, parseArticle } from '../src/article.js';
import { currentHeadline, recentStories } from '../src/headline.js';
import { chosenTopics, hasChosen, parseTopics, saveTopics, TOPICS } from '../src/topics.js';
import { stablePath } from '../src/stable-path.js';
import { costReport, recordCost } from '../src/cost.js';
import { describeEvery, parseEvery, refreshEvery, saveEvery, waitAfter } from '../src/schedule.js';
import { isWorking, setWorking } from '../src/working.js';
import { atom, entries, later, now, page, rss, unsafe } from './fixtures.js';

const { install, uninstall } = claude;
const BIN = new URL('../bin/owlery.js', import.meta.url).pathname;
const finshots = builtin[0];
const sources = [finshots, inshorts];
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'owlery-'));
  process.env.OWLERY_HOME = join(dir, 'home');
  process.env.CLAUDE_CONFIG_DIR = join(dir, 'claude');
  mkdirSync(process.env.CLAUDE_CONFIG_DIR);
});
const settingsFile = () => join(dir, 'claude', 'settings.json');
const get = (inshortsPage, finshotsFeed = rss) => async (url) => {
  const body = url.includes('finshots') ? finshotsFeed : inshortsPage;
  if (body instanceof Error) throw body;
  return body;
};
// Stands in for Claude. `change` adjusts each explanation; `repeats` answers the second question.
const reply = (input, task, { change = () => ({}), repeats = () => [] } = {}) => {
  const asked = JSON.parse(input);
  const answer = task.name === 'repeats'
    ? { repeats: repeats(asked.headlines) }
    : { stories: asked.stories.map((s) => ({ key: s.key, line: `Short: ${s.title}`, what: 'What.', why: 'Why.', gist: 'Gist.', topics: ['business'], rank: 4, ...change(s) })) };
  return JSON.stringify({ structured_output: answer });
};
const shorten = (s, known) => summarize(s, known, async (input, task) => reply(input, task));

test('finshots: reads the feed and skips roundups', () => {
  const out = finshots.parse(rss);
  assert.deepEqual(out.map((s) => s.title), ['Is your chai getting costlier?', 'Old story']);
  assert.equal(out[0].teaser, 'Why tea prices rose 18% & what comes next.');
  assert.match(out[0].body, /18% this year/);
});

test('inshorts: reads the page data and skips ads', () => {
  const out = inshorts.parse(page(entries));
  assert.deepEqual(out.map((s) => s.id), ['a1', 'b2']);
  assert.equal(out[0].url, 'https://inshorts.com/en/news/a1-slug');
  assert.throws(() => inshorts.parse('<html></html>'), /changed its page/);
});

test('refresh: drops old stories, and keeps earlier ones that left the page', async () => {
  await refresh({ sources, get: get(page(entries)), shorten, now });
  await refresh({ sources, get: get(page(later)), shorten, now });
  const ids = read('stories.json').stories.map((s) => s.id).sort();
  assert.deepEqual(ids, ['a1', 'b2', 'c3', 'https://finshots.in/archive/chai/']);
});

test('refresh: only sends new stories to Claude', async () => {
  const sent = [];
  const spy = (s, known) => (sent.push(s.length), shorten(s, known));
  await refresh({ sources, get: get(page(entries)), shorten: spy, now });
  await refresh({ sources, get: get(page(entries)), shorten: spy, now });
  assert.deepEqual(sent, [3, 0]);
});

test('refresh: one site being down does not lose the other, or earlier stories', async () => {
  await refresh({ sources, get: get(page(entries)), shorten, now });
  await refresh({ sources, get: get(new Error('HTTP 503'), new Error('HTTP 503')), shorten, now });
  assert.equal(read('stories.json').stories.length, 3);
  assert.deepEqual(read('stories.json').errors, { Finshots: 'HTTP 503', Inshorts: 'HTTP 503' });
});

test('refresh: two at once only run once', async () => {
  const ran = await Promise.all([1, 2].map(() => refresh({ sources, get: get(page(entries)), shorten, now })));
  assert.deepEqual(ran.sort(), [false, true]);
});

test('without Claude, the site wording is used and Claude is tried again later', async () => {
  const broken = (s) => summarize(s, [], async () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); });
  await refresh({ sources, get: get(page(entries)), shorten: broken, now });
  const { stories, errors } = read('stories.json');
  assert.equal(stories.find((s) => s.id === 'a1').line, 'Metro fares in Pune to rise from January 1');
  assert.match(errors.Claude, /not found/);
  await refresh({ sources, get: get(page(entries)), shorten, now });
  assert.match(read('stories.json').stories.find((s) => s.id === 'a1').line, /^Short:/);
});

const story = (id, rank, source = 'Inshorts') => {
  const url = `https://${source.toLowerCase()}.com/x`;
  return { id, rank, publishedAt: now, line: id, what: 'What it is.', why: 'Why it matters.', gist: 'The details.', short: true, topics: ['india'], source, url, coverage: [{ source, url }] };
};

test('pick: holds a headline, moves on, then loops, with fluff left out', () => {
  const top = topStories([story('low', 2), story('fluff', 1), story('high', 5)], now);
  let shown = {};
  const at = (t) => { const r = pick(top, shown, now + t, () => 10); shown = r.shown; return r.story.id; };
  assert.deepEqual([at(0), at(9), at(10), at(20)], ['high', 'high', 'low', 'high']);
});

test('while working, stories play one after another; when it is your turn, one stays put', () => {
  saveTopics(['india']);
  const stories = [story('both', 5), { ...story('what', 4), why: '' }, { ...story('plain', 3), what: '', gist: 'plain' }];
  write('stories.json', { attemptedAt: now + REST_MS, stories });
  const playing = (working) => (t) => currentHeadline('unused', { working, now: now + t * LINE_MS }).story.id;
  // Each gets one line's time for the headline, plus one for every line under it.
  assert.deepEqual([0, 2, 3, 4, 5, 6].map(playing(true)), ['both', 'both', 'what', 'what', 'plain', 'both']);
  assert.deepEqual([7, 12, 20].map(playing(false)), ['both', 'both', 'both']);
});

test('unexplained stories are left out, and raw ones only show when there is nothing better', () => {
  const ids = (...stories) => topStories(stories, now).map((s) => s.id);
  const bare = { ...story('Qwen-SVG', 5), what: '', why: '', gist: '' };
  const raw = { ...story('raw', 5), short: false, what: undefined };
  assert.deepEqual(ids(bare, raw, story('ok', 3)), ['ok']);
  assert.deepEqual(ids(bare, raw), ['raw']);
});

test('terminal escape codes and hidden characters never reach the screen', () => {
  assert.equal(clean('Hi\x1b[31m red\x1b]8;;evil\x07 ‮abc\r\nnext'), 'Hi red ]8;;evil abc next');
});

const strip = (l) => l.replace(/\x1b\]8;;.*?\x07/g, '').replace(/\x1b\[\d*m/g, '');

test('status line: everything shows in full, in any window, and nothing is wider than it', () => {
  const long = (w) => Array.from({ length: 22 }, (_, i) => `${w}${i}`).join(' ');
  const s = { ...story('x', 3), line: long('headline'), what: long('what'), why: long('why') };
  for (const columns of [50, 80, 120]) {
    const show = (working) => claudeLines({ story: s }, { columns, working }).map(strip);
    for (const l of show(true)) assert.ok(width(l) <= columns - 4, `${width(l)} > ${columns - 4}`);
    const all = show(true).join(' ');
    for (const part of [s.line, s.what, s.why, '· Inshorts']) assert.ok(all.includes(part), part);
    assert.ok(!all.includes('…'));
    assert.ok(show(false).join(' ').includes(s.what) && !show(false).join(' ').includes(s.why));
  }
});

test('working: tracked per session, and forgotten if a session never reports back', () => {
  setWorking('a', true, 0);
  setWorking('b', true, 0);
  setWorking('b', false, 1);
  assert.deepEqual([isWorking('a', 1), isWorking('b', 1), isWorking('a', 31 * 60_000)], [true, false, false]);
});

const codexState = (state) => ({
  app: { cli_version: '0.175.0' },
  config: { statusline_items: ['model-with-reasoning', 'current-dir', 'not-a-real-item', 'thread-name'] },
  thread: { name: null, agent: { state }, model: { display_name: 'gpt', reasoning_level: 'high' }, workspace: { cwd: '/w' }, usage: { context: {} } },
});

test('codex: keeps the usual footer, and plays what it is, then why it matters', () => {
  const playing = (state, lines) => {
    const headline = () => ({ story: story('Hello', 4), since: Date.now() - lines * LINE_MS });
    return footer(codexState(state), headline).children;
  };
  const [usual, headline, under] = playing('working', 0);
  assert.match(JSON.stringify(usual), /gpt high.*\/w/);
  assert.match(JSON.stringify(headline), /Hello/);
  assert.deepEqual(under.children, ['What it is.']);
  assert.deepEqual(playing('working', 1)[2].children, ['What it is.']); // time for the headline too
  assert.deepEqual(playing('working', 2)[2].children, ['Why it matters.']);
  assert.deepEqual(playing('ready', 2)[2].children, ['What it is.']);
});

test('a summary from the site ends at the end of a sentence, not in the middle', () => {
  const first = 'The party has doubts about the pace of adding new voters and has asked for Form 9, the lists of such additions.';
  const raw = { ...story('x', 4), short: false, what: undefined, gist: `${first} This came after Mr. A. Sharma paid Rs. 500 and said that some people had been left out. ${'And there is a good deal more to say about it. '.repeat(5).trim()}` };
  const text = storyLines(raw).join(' ');
  assert.ok(text.startsWith(first) && text.endsWith('left out.'), text);
  assert.ok(storyLines(raw).every((l) => width(l) <= 90));
  // One very long sentence is still shown whole.
  const single = `${'word '.repeat(70).trim()}.`;
  assert.equal(storyLines({ ...raw, gist: single }).join(' '), single);
});

test('codex: a news problem never takes the usual footer down', () => {
  const out = footer(codexState('ready'), () => { throw new Error('disk full'); });
  assert.equal(out.children.length, 1);
  assert.doesNotThrow(() => footer({}, () => ({ message: 'x' })));
});

test('install keeps other settings and an existing status line; uninstall restores them', () => {
  const original = { model: 'opus', statusLine: { type: 'command', command: 'echo mine', padding: 2 }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }], PreToolUse: [] } };
  writeFileSync(settingsFile(), JSON.stringify(original));
  install(BIN);
  install(BIN); // twice on purpose
  const now_ = JSON.parse(readFileSync(settingsFile()));
  assert.equal(now_.model, 'opus');
  assert.equal(now_.statusLine.padding, 2);
  assert.match(now_.statusLine.command, /owlery\.js" line$/);
  assert.equal(now_.hooks.Stop.length, 2);
  assert.match(uninstall(), /^off/);
  assert.deepEqual(JSON.parse(readFileSync(settingsFile())), original);
});

test('install works with no settings file, and refuses to touch a broken one', () => {
  install(BIN);
  uninstall();
  assert.deepEqual(JSON.parse(readFileSync(settingsFile())), {});
  writeFileSync(settingsFile(), '{ oops');
  assert.throws(() => install(BIN), /isn't valid JSON/);
  assert.equal(readFileSync(settingsFile(), 'utf8'), '{ oops');
});

test('the real command prints the old status line with the headline under it', () => {
  writeFileSync(settingsFile(), JSON.stringify({ statusLine: { type: 'command', command: 'read x; echo "got $x"' } }));
  install(BIN);
  write('stories.json', { attemptedAt: Date.now(), stories: [{ ...story('Hello', 4), publishedAt: Date.now() }] });
  const { command } = JSON.parse(readFileSync(settingsFile())).statusLine;
  const out = execFileSync('sh', ['-c', command], { input: '{"a":1}\n', env: { ...process.env, COLUMNS: '80' } }).toString().split('\n');
  assert.equal(out[0], 'got {"a":1}');
  assert.match(out[1], /Hello/);
  assert.ok(existsSync(join(dir, 'home', 'shown.json')));
});

test('reads Claude replies in either form', () => {
  const stories = [{ key: 'n0', line: 'x', gist: 'y', rank: 3 }];
  assert.deepEqual(parseReply(JSON.stringify({ structured_output: { stories } })), { stories });
  assert.deepEqual(parseReply(JSON.stringify({ result: '```json\n' + JSON.stringify({ stories }) + '\n```' })), { stories });
  assert.throws(() => parseReply(JSON.stringify({ is_error: true, result: 'not signed in' })), /not signed in/);
});

test('feeds: reads Atom too, keeps titles literal, and skips entries without a safe link', () => {
  const [only, ...rest] = parseFeed(atom);
  assert.equal(rest.length, 0);
  assert.equal(only.title, 'Why Vec<T> is fast');
  assert.equal(only.url, 'https://example.com/vec?a=1&b=2');
  assert.equal(feedTitle(atom), 'Example Blog');
  assert.deepEqual(parseFeed(unsafe), []);
});

test('sources: can be turned off, on, added and removed', async () => {
  assert.equal(turn('hacker NEWS', false).name, 'Hacker News');
  assert.ok(!activeSources().some((s) => s.name === 'Hacker News'));
  turn('Hacker News', true);
  assert.ok(activeSources().some((s) => s.name === 'Hacker News'));

  const fetchAtom = async () => atom;
  assert.equal(await add('https://example.com/feed', '', fetchAtom), 'Example Blog');
  assert.equal(activeSources().at(-1).parse(atom)[0].source, 'Example Blog');
  await assert.rejects(add('https://example.com/feed', '', fetchAtom), /already a source/);
  await assert.rejects(add('http://example.com/feed', '', fetchAtom), /https/);
  await assert.rejects(add('https://example.com/', '', async () => '<html></html>'), /isn't an RSS/);
  assert.equal(removeSource('example blog'), 'Example Blog');
  assert.throws(() => removeSource('NDTV'), /can't be removed/);
  assert.throws(() => turn('nope', false), /no source called/);
});

const asked = { teaser: 't', body: 'b', publishedAt: now, plain: { line: 'x', rank: 3, topics: ['startups'] } };
const fibe = ['Inc42', 'MediaNama', 'NDTV'].map((source) => ({ ...asked, id: source, title: 'Fibe IPO', source, url: `https://${source}.com` }));

test('the same event from several sites becomes one headline that credits them all', async () => {
  const known = [{ ...fibe[0], line: 'Fibe IPO', what: 'W', gist: 'G', rank: 4, short: true, topics: ['startups'] }];
  const { stories } = await summarize(fibe.slice(1), known, async (input, task) =>
    reply(input, task, { repeats: () => [{ key: 's2', sameAs: 's1' }, { key: 's1', sameAs: 's0' }] }));
  assert.deepEqual(stories.map((s) => s.sameAs), ['Inc42', 'Inc42']); // s2 -> s1 -> the original
  const [top, ...others] = topStories([...known, ...stories], now);
  assert.equal(others.length, 0);
  assert.match(claudeLines({ story: top }, { columns: 100, working: false })[0], / · Inc42, MediaNama \+1/);
  // If the first site is turned off, the others' version still shows.
  assert.ok(topStories(stories, now).length > 0);
});

test('a story can only repeat an earlier one, never itself, a later one or a made-up one', async () => {
  const pairs = [['s0', 's1'], ['s1', 's1'], ['s2', 'zz'], ['zz', 's0']].map(([key, sameAs]) => ({ key, sameAs }));
  const { stories } = await summarize(fibe, [], async (input, task) => reply(input, task, { repeats: () => pairs }));
  assert.deepEqual(stories.map((s) => s.sameAs), [null, null, null]);
});

test('many stories go to Claude in small batches, and one failing only affects its own', async () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ ...asked, id: `n${i}`, title: `T${i}`, source: 'NDTV', url: 'https://ndtv.com' }));
  const sizes = [];
  let running = 0;
  let most = 0;
  const { stories, error } = await summarize(many, [], async (input, task) => {
    if (task.name === 'repeats') return reply(input, task);
    const batch = JSON.parse(input).stories;
    sizes.push(batch.length);
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running--;
    if (batch[0].title === 'T8') throw new Error('Claude took longer than 2 minutes');
    return reply(input, task);
  });
  assert.deepEqual([sizes, most], [[8, 8, 4], 3]);
  assert.match(error, /longer than 2 minutes/);
  assert.deepEqual(stories.map((s) => s.id), many.map((s) => s.id));
  assert.deepEqual(stories.filter((s) => !s.short).map((s) => s.title), many.slice(8, 16).map((s) => s.title));
});

test('if only finding repeats fails, the explanations are kept', async () => {
  const { stories, error } = await summarize(fibe, [], async (input, task) => {
    if (task.name === 'repeats') throw new Error('busy');
    return reply(input, task);
  });
  assert.equal(error, 'busy');
  assert.ok(stories.every((s) => s.short && s.what));
});

test('one busy site cannot fill the short list, unless it is the only one', () => {
  const many = Array.from({ length: 80 }, (_, i) => story(`n${i}`, 5, 'NDTV'));
  const others = ['BBC', 'Inc42', 'MediaNama'].map((site) => story(site, 2, site));
  assert.equal(topStories([...many, ...others], now).filter((s) => s.source === 'NDTV').length, 15);
  assert.equal(topStories(many, now).length, 60);
});

test('topics: accepts numbers or names, and explains what is wrong', () => {
  assert.deepEqual(parseTopics('1, AI sports 1'), ['india', 'ai', 'sports']);
  assert.throws(() => parseTopics('1 2 3 4 5 6'), /6 topics. Choose 5 at most/);
  assert.throws(() => parseTopics('1 cooking'), /"cooking"/);
  assert.throws(() => parseTopics('0'), /"0"/);
  assert.throws(() => parseTopics('  '), /at least one/);
});

test('topics: every one has a source, and choosing decides which are read', () => {
  for (const { id } of TOPICS) assert.ok(builtin.some((s) => s.topics.includes(id)), id);
  assert.equal(hasChosen(), false);
  saveTopics(['ai']);
  assert.equal(hasChosen(), true);
  assert.deepEqual(activeSources().map((s) => s.name), ['TechCrunch']);
  write('topics.json', ['gone-in-a-later-version']);
  assert.equal(chosenTopics().length, 5);
});

test('topics: stories outside them are hidden, and come back when chosen again', async () => {
  await add('https://example.com/feed', 'Mine', async () => atom);
  const about = (id, topics, source) => ({ ...story(id, 4, source), topics });
  write('stories.json', { stories: [about('a', ['india'], 'Inshorts'), about('b', ['sports'], 'Inshorts'), about('c', [], 'Mine')] });
  saveTopics(['sports']);
  assert.deepEqual(recentStories().map((s) => s.id), ['b', 'c']); // "c" is from a feed they added themselves
  saveTopics(['india', 'sports']);
  assert.deepEqual(recentStories().map((s) => s.id), ['a', 'b', 'c']);
});

async function answering(...lines) {
  const input = new PassThrough();
  const output = new PassThrough();
  let said = '';
  output.on('data', (chunk) => (said += chunk));
  const result = askTopics(input, output);
  for (const line of lines) {
    await new Promise((r) => setTimeout(r, 10));
    if (line === null) input.end();
    else input.write(`${line}\n`);
  }
  return { topics: await result, said };
}

test('asking for topics: asks again after a mistake, Enter keeps the current ones, leaving changes nothing', async () => {
  const { topics, said } = await answering('1 2 3 4 5 6', '6 8');
  assert.deepEqual(topics, ['ai', 'sports']);
  assert.match(said, /Choose 5 at most/);
  saveTopics(['movies']);
  assert.deepEqual((await answering('')).topics, ['movies']);
  await assert.rejects(answering(null), /Nothing was changed/);
});

test('the real claude call: no tools, no nested-session marker, story text on stdin', async () => {
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  mkdirSync(process.env.OWLERY_HOME);
  const answer = JSON.stringify({ structured_output: { stories: [{ key: 'n0', line: 'L', what: '', why: '', gist: '', topics: [], rank: 9 }] } });
  const script = `#!${process.execPath}
const { writeFileSync, readFileSync } = require('node:fs');
writeFileSync(${JSON.stringify(join(dir, 'call.json'))}, JSON.stringify({ args: process.argv.slice(2), nested: process.env.CLAUDECODE ?? null, input: readFileSync(0, 'utf8') }));
console.log(${JSON.stringify(answer)});`;
  writeFileSync(join(bin, 'claude'), script);
  chmodSync(join(bin, 'claude'), 0o755);
  const { PATH, CLAUDECODE } = process.env;
  Object.assign(process.env, { PATH: `${bin}:${PATH}`, CLAUDECODE: '1' });
  try {
    const { stories, error } = await summarize([fibe[0]]);
    assert.equal(error, null);
    assert.deepEqual([stories[0].line, stories[0].rank], ['L', 5]);
    const call = JSON.parse(readFileSync(join(dir, 'call.json')));
    assert.equal(call.args[call.args.indexOf('--tools') + 1], '');
    assert.equal(call.nested, null);
    assert.match(call.input, /Fibe IPO/);
    assert.match(call.input, /"published":"\w{3} Dec 09 2026"/); // so it can write a date instead of "today"
  } finally {
    process.env.PATH = PATH;
    if (CLAUDECODE === undefined) delete process.env.CLAUDECODE;
    else process.env.CLAUDECODE = CLAUDECODE;
  }
});

const article = `<head><title>x</title><meta name="viewport" content="no"><meta property='og:description' content='A free editor for photos &amp; video.'></head>
<nav><p>Sign in</p></nav><article><ul><li>Tag one</li><li>Tag two</li></ul><p>Foo can now <b>edit video</b>.</p><script>bad()</script></article><footer><p>Cookies</p></footer>`;

test('articles: reads the description and the main part, not menus, tags or footers', () => {
  assert.deepEqual(parseArticle(article), {
    summary: 'A free editor for photos & video.',
    text: 'A free editor for photos & video. Foo can now edit video.',
  });
  assert.deepEqual(parseArticle('<p>Just this.</p>'), { summary: '', text: 'Just this.' });
});

test('articles: never opens an address on this computer or a private network', () => {
  for (const url of ['http://localhost:3000/', 'http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'http://192.168.1.1/admin', 'https://printer.local/', 'https://wiki/', 'ftp://example.com/']) {
    assert.equal(isPublicPage(url), false, url);
  }
  assert.equal(isPublicPage('https://example.com/a'), true);
});

test('refresh: when a site only sends titles, the linked page is read; others are not', async () => {
  const hackerNews = builtin.find((s) => s.name === 'Hacker News');
  const item = (title, link) => `<item><title>${title}</title><link>${link}</link><pubDate>Wed, 09 Dec 2026 10:00:00 GMT</pubDate><description><![CDATA[<a href="https://x.com">Comments</a>]]></description></item>`;
  const list = `<rss>${item('Foo 2.0', 'https://example.com/foo')}${item('Gone', 'https://example.com/gone')}${item('Router', 'http://192.168.1.1/')}</rss>`;
  const opened = [];
  const fetchPage = async (url) => {
    opened.push(url);
    if (url === hackerNews.url) return list;
    if (url === finshots.url) return rss;
    if (url.endsWith('/foo')) return article;
    throw new Error('HTTP 404');
  };
  let sent;
  const spy = (stories) => ((sent = stories), shorten(stories, []));
  await refresh({ sources: [finshots, hackerNews], get: fetchPage, shorten: spy, now });
  assert.deepEqual(opened.sort(), [finshots.url, hackerNews.url, 'https://example.com/foo', 'https://example.com/gone'].sort());
  const textOf = (title) => sent.find((s) => s.title === title).body;
  assert.match(textOf('Foo 2.0'), /can now edit video/);
  assert.equal(textOf('Gone'), '');
});

const answerFrom = (request) =>
  JSON.parse(execFileSync(process.execPath, [BIN, 'codex-footer'], { input: `${JSON.stringify({ jsonrpc: '2.0', ...request })}\n` }));
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

test('README: the Claude Code settings to add by hand work, and install takes them over cleanly', () => {
  const byHand = JSON.parse(readme.match(/```json\n([\s\S]*?)```/)[1]);
  writeFileSync(settingsFile(), JSON.stringify({ model: 'opus', ...byHand }));
  install(BIN);
  const after = JSON.parse(readFileSync(settingsFile()));
  // The same events and options, each once, so the news doesn't show twice.
  const shape = ({ statusLine, hooks }) => [statusLine.refreshInterval, Object.entries(hooks).map(([event, groups]) => [event, groups.map((g) => g.hooks.map((h) => [h.command.split(' ').at(-1), h.async]))])];
  assert.deepEqual(shape(after), shape(byHand));
  assert.equal(read('previous-statusline.json', null), null);
  uninstall();
  assert.deepEqual(JSON.parse(readFileSync(settingsFile())), { model: 'opus' });
});

test('README: the Codex steps to add by hand use the real names', () => {
  const [tool] = answerFrom({ id: 1, method: 'tools/list' }).result.tools;
  assert.ok(readme.includes(`pick **${tool.title}**`));
  assert.ok(readme.includes(`codex mcp add ${SERVER} -- owlery codex-footer`));
});

test('with Homebrew, the saved path survives an upgrade', () => {
  const inside = 'libexec/lib/node_modules/owlery/bin/owlery.js';
  assert.equal(stablePath(`/opt/homebrew/Cellar/owlery/0.1.1/${inside}`), `/opt/homebrew/opt/owlery/${inside}`);
  assert.equal(stablePath('/Users/me/code/owlery/bin/owlery.js'), '/Users/me/code/owlery/bin/owlery.js');
});

const HOUR = 3600e3;

test('how often: 2 hours by default, set in hours or minutes, within limits', () => {
  assert.equal(refreshEvery(), 2 * HOUR);
  for (const [text, hours] of [['1', 1], ['1h', 1], ['4 hours', 4], ['45m', 0.75], ['90 min', 1.5], ['1.5h', 1.5]]) assert.equal(parseEvery(text), hours * HOUR, text);
  for (const bad of ['', 'often', '5m', '13h', '0', '-2']) assert.throws(() => parseEvery(bad), undefined, bad);
  saveEvery(HOUR);
  assert.equal(refreshEvery(), HOUR);
  write('settings.json', { refreshMinutes: 1 }); // edited by hand to something too short
  assert.equal(refreshEvery(), 2 * HOUR);
  assert.deepEqual([0.5, 1, 1.5, 2].map((h) => describeEvery(h * HOUR)), ['30 minutes', 'hour', '1h 30m', '2 hours']);
});

test('how often: tries again sooner only when there was no news, or Claude failed', async () => {
  const failedAfter = async (options) => (await refresh({ sources, shorten, now, ...options }), read('stories.json').failed);
  const down = new Error('HTTP 503');
  assert.equal(await failedAfter({ get: get(page(entries)) }), false);
  assert.equal(await failedAfter({ get: get(down) }), false); // only one site is down
  assert.equal(await failedAfter({ get: get(down, down) }), true);
  assert.equal(await failedAfter({ get: get(page(entries)), shorten: async (s) => ({ stories: s, error: 'signed out' }) }), true);
  assert.deepEqual([waitAfter({ failed: true }), waitAfter({ failed: false })], [HOUR / 2, 2 * HOUR]);
});

test('cost: adds up what Claude reports, by day', async () => {
  assert.match(costReport(), /Nothing recorded/);
  const withCost = async (input, task) => JSON.stringify({ ...JSON.parse(reply(input, task)), total_cost_usd: 0.01 });
  await summarize(fibe, [], withCost); // one request to explain, one to find repeats
  assert.match(costReport(), /Today +\$0\.02\n/);
  recordCost(0.06, Date.now() - 24 * HOUR);
  recordCost(undefined);
  assert.match(costReport(), /Average per day +\$0\.04 +\(over 2 days/);
});
