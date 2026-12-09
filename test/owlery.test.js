import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';
import { LINE_MS, REST_MS } from '../src/config.js';
import { footer } from '../src/codex-server.js';
import claude from '../src/hosts/claude.js';
import { pick, topStories } from '../src/pick.js';
import { refresh } from '../src/refresh.js';
import { claudeLines, codexRows } from '../src/render.js';
import { builtin } from '../src/sources/builtin.js';
import inshorts from '../src/sources/inshorts.js';
import { activeSources, add, allSources, removeSource, turn } from '../src/sources/registry.js';
import { feedTitle, parseFeed } from '../src/sources/rss.js';
import { read, write } from '../src/store.js';
import { parseReply, summarize } from '../src/summarize.js';
import { clean, width } from '../src/text.js';
import { PassThrough } from 'node:stream';
import { askTopics } from '../src/ask-topics.js';
import { currentHeadline, recentStories } from '../src/headline.js';
import { chosenTopics, hasChosen, parseTopics, saveTopics, TOPICS } from '../src/topics.js';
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
const reply = (input, change = () => ({})) =>
  JSON.stringify({ structured_output: { stories: JSON.parse(input).stories.map((s) => ({ key: s.key, line: `Short: ${s.title}`, gist: 'Gist.', topics: ['business'], rank: 4, sameAs: '', ...change(s) })) } });
const shorten = (s, known) => summarize(s, known, async (input) => reply(input));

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
  return { id, rank, publishedAt: now, line: id, gist: 'Gist.', topics: ['india'], source, url, coverage: [{ source, url }] };
};

test('pick: holds a headline, moves on, then loops, with fluff left out', () => {
  const top = topStories([story('low', 2), story('fluff', 1), story('high', 5)], now);
  let shown = {};
  const at = (t) => { const r = pick(top, shown, now + t, () => 10); shown = r.shown; return r.story.id; };
  assert.deepEqual([at(0), at(9), at(10), at(20)], ['high', 'high', 'low', 'high']);
});

test('while working, stories play one after another; when it is your turn, one stays put', () => {
  saveTopics(['india']);
  const long = { ...story('long', 5), gist: 'Plenty of words in this one. '.repeat(8).trim() }; // three lines
  write('stories.json', { attemptedAt: now + REST_MS, stories: [long, story('short', 4), { ...story('bare', 3), gist: '' }] });
  const playing = (working) => (t) => currentHeadline('unused', { working, now: now + t * LINE_MS }).story.id;
  // Each gets one line's time for the headline, plus one for every line of its story.
  assert.deepEqual([0, 3, 4, 5, 6, 7].map(playing(true)), ['long', 'long', 'short', 'short', 'bare', 'long']);
  assert.deepEqual([8, 12, 20].map(playing(false)), ['long', 'long', 'long']);
});

test('terminal escape codes and hidden characters never reach the screen', () => {
  assert.equal(clean('Hi\x1b[31m red\x1b]8;;evil\x07 ‮abc\r\nnext'), 'Hi red ]8;;evil abc next');
});

test('status line fits the window, with the fuller story only while working', () => {
  const s = { ...story('x', 3), line: 'A very long headline about something '.repeat(5), gist: 'Plenty of words in this one. '.repeat(20) };
  const strip = (l) => l.replace(/\x1b\]8;;.*?\x07/g, '').replace(/\x1b\[\d*m/g, '');
  for (const columns of [50, 80, 120]) {
    const lines = claudeLines({ story: s }, { columns, working: true }).map(strip);
    assert.equal(lines.length, 3);
    for (const l of lines) assert.ok(width(l) <= columns - 4, `${width(l)} > ${columns - 4}`);
    assert.match(lines[2], /…$/);
    assert.equal(claudeLines({ story: s }, { columns, working: false }).length, 1);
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

test('codex: keeps the usual footer, and adds the fuller story only while working', () => {
  const headline = () => ({ story: { ...story('Hello', 4), gist: 'The gist.' }, since: Date.now() });
  const busy = footer(codexState('working'), headline);
  assert.equal(busy.children.length, 3);
  assert.match(JSON.stringify(busy.children[0]), /gpt high.*\/w/);
  assert.match(JSON.stringify(busy), /The.*gist\./);
  assert.doesNotMatch(JSON.stringify(footer(codexState('ready'), headline)), /gist/);
});

test('codex: plays a long story one line at a time, losing no words', () => {
  const s = { ...story('x', 4), gist: 'One two three four five six seven. '.repeat(8).trim() };
  const since = 12_345; // always starts from the story's first line, whatever the time
  const at = (i) => codexRows({ story: s, since }, { working: true, now: since + i * LINE_MS })[1].children[0];
  const parts = [0, 1, 2, 3, 4].map(at);
  assert.equal(parts[0], parts[1]); // time for the headline too
  assert.equal(parts.slice(1, 4).join(' ').slice(0, 200), s.gist.slice(0, 200));
  assert.ok(parts.every((p) => width(p) <= 90));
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
  assert.deepEqual(parseReply(JSON.stringify({ structured_output: { stories } })), stories);
  assert.deepEqual(parseReply(JSON.stringify({ result: '```json\n' + JSON.stringify({ stories }) + '\n```' })), stories);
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
  const known = [{ id: 'Inc42', line: 'Fibe IPO' }];
  const { stories } = await summarize(fibe.slice(1), known, async (input) =>
    reply(input, ({ key }) => ({ sameAs: key === 'n0' ? 'k0' : 'n0' })));
  assert.deepEqual(stories.map((s) => s.sameAs), ['Inc42', 'Inc42']); // n1 -> n0 -> the original
  const [top, ...others] = topStories([{ ...fibe[0], line: 'Fibe IPO', gist: 'G', rank: 4 }, ...stories], now);
  assert.equal(others.length, 0);
  assert.match(claudeLines({ story: top }, { columns: 100, working: false })[0], / · Inc42, MediaNama \+1/);
  // If the first site is turned off, the others' version still shows.
  assert.ok(topStories(stories, now).length > 0);
});

test('a story can only repeat an earlier one, never itself or a later one', async () => {
  const { stories } = await summarize(fibe, [], async (input) => reply(input, ({ key }) => ({ sameAs: { n0: 'n1', n1: 'n1', n2: 'zz' }[key] })));
  assert.deepEqual(stories.map((s) => s.sameAs), [null, null, null]);
});

test('one busy site cannot fill the short list, unless it is the only one', () => {
  const many = Array.from({ length: 20 }, (_, i) => story(`n${i}`, 5, 'NDTV'));
  const others = ['BBC', 'Inc42', 'MediaNama'].map((site) => story(site, 2, site));
  assert.equal(topStories([...many, ...others], now).filter((s) => s.source === 'NDTV').length, 4);
  assert.equal(topStories(many, now).length, 15);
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
  const result = askTopics(input, output);
  for (const line of lines) {
    await new Promise((r) => setTimeout(r, 10));
    if (line === null) input.end();
    else input.write(`${line}\n`);
  }
  return { topics: await result, said: String(output.read()) };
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
  const answer = JSON.stringify({ structured_output: { stories: [{ key: 'n0', line: 'L', gist: '', topics: [], rank: 9, sameAs: '' }] } });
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
