#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '../src/codex-server.js';
import { version } from '../src/download.js';
import { askTopics } from '../src/ask-topics.js';
import { costReport } from '../src/cost.js';
import { currentHeadline, problems, recentStories, today } from '../src/headline.js';
import claude, { previousStatusLine } from '../src/hosts/claude.js';
import codex from '../src/hosts/codex.js';
import { refresh } from '../src/refresh.js';
import * as render from '../src/render.js';
import { describeEvery, parseEvery, refreshEvery, saveEvery } from '../src/schedule.js';
import { add, allSources, removeSource, turn } from '../src/sources/registry.js';
import { read } from '../src/store.js';
import { chosenTopics, hasChosen, namesOf, parseTopics, saveTopics, TOPICS } from '../src/topics.js';
import { stablePath } from '../src/stable-path.js';
import { isWorking, setWorking } from '../src/working.js';

const SCRIPT = stablePath(fileURLToPath(import.meta.url));
const SILENT = new Set(['line', 'busy', 'idle']); // run by Claude Code: never show it an error
const [command, ...rest] = process.argv.slice(2);
const [argument] = rest;
const name = rest.join(' '); // so "owlery off hacker news" works without quotes

const readInput = () => (process.stdin.isTTY ? '' : readFileSync(0, 'utf8'));
const sessionOf = (input) => {
  try {
    return JSON.parse(input).session_id;
  } catch {
    return undefined;
  }
};

function printPreviousStatusLine(input) {
  const previous = previousStatusLine();
  if (!previous?.command) return;
  const { stdout } = spawnSync(previous.command, { shell: true, input, timeout: 5000 });
  const text = stdout?.toString().trimEnd();
  if (text) console.log(text);
}

async function runRefresh(quiet) {
  if (!quiet) console.log('Getting the news (this can take up to a minute)…');
  const ran = await refresh();
  if (quiet) return;
  if (!ran) return console.log('A refresh is already running.');
  for (const [name, why] of Object.entries(problems())) console.log(`Problem with ${name}: ${why}`);
  console.log(`\n${render.list(today()) || 'No stories yet.'}`);
}

const canAsk = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

async function changeTopics() {
  if (!name && !canAsk()) {
    // For example, typed as "!owlery topics" inside Claude Code
    return console.log(`Your topics:\n\n${render.topicList(TOPICS, chosenTopics())}\n\nTo change them: owlery topics india ai sports`);
  }
  const topics = name ? parseTopics(name) : await askTopics();
  saveTopics(topics);
  console.log(`\nYour topics: ${namesOf(topics)}.`);
  await runRefresh(false);
}

function turnSource(on) {
  const source = turn(name, on);
  if (!on) return console.log(`${source.name} is off.`);
  console.log(source.active
    ? `${source.name} is on. Its stories arrive with the next refresh.`
    : `${source.name} is on, but it's only read for ${namesOf(source.topics)}. Add that with: owlery topics`);
}

function eachHost(action) {
  const hosts = { claude, codex };
  if (argument && !hosts[argument]) throw new Error(`I only know "claude" and "codex", not "${argument}".`);
  const chosen = argument ? [hosts[argument]] : Object.values(hosts).filter((h) => h.available());
  if (!chosen.length) throw new Error("I couldn't find Claude Code or Codex on this computer.");
  for (const host of chosen) {
    try {
      console.log(`${host.name}: ${host[action](SCRIPT)}`);
    } catch (e) {
      console.log(`${host.name}: ${e.message}`); // one failing shouldn't stop the other
      process.exitCode = 1;
    }
  }
}

const commands = {
  line() {
    const input = readInput();
    printPreviousStatusLine(input);
    const working = isWorking(sessionOf(input));
    const columns = Number(process.env.COLUMNS) || 80;
    console.log(render.claudeLines(currentHeadline(SCRIPT, { working }), { columns, working }).join('\n'));
  },
  busy: () => setWorking(sessionOf(readInput()), true),
  idle: () => setWorking(sessionOf(readInput()), false),
  'codex-footer': () => serve((state) => currentHeadline(SCRIPT, state)),
  refresh: () => runRefresh(argument === '--quiet'),
  more() {
    const stories = today();
    const n = Number(argument);
    const story = n ? stories[n - 1] : stories.find((s) => s.id === read('shown.json', {}).id) ?? stories[0];
    console.log(story ? render.more(story) : 'No story to show. Try: owlery refresh');
  },
  list() {
    console.log(render.list(today()) || 'No stories yet. Try: owlery refresh');
    const why = problems().Claude;
    if (why) console.log(`\nClaude couldn't explain some stories, so they may be missing or in the site's own words.\nReason: ${why}`);
  },
  sources: () => console.log(`${render.sources(allSources(), recentStories(), problems())}

owlery off NAME, owlery on NAME, owlery add FEED-ADDRESS [NAME], owlery remove NAME`),
  topics: changeTopics,
  every() {
    if (name) saveEvery(parseEvery(name));
    console.log(`owlery looks for new stories every ${describeEvery(refreshEvery())}.`);
    if (!name) console.log('To change it: owlery every 1h');
  },
  cost: () => console.log(costReport()),
  on: () => turnSource(true),
  off: () => turnSource(false),
  add: async () => console.log(`Added ${await add(argument, rest.slice(1).join(' '))}. Its stories arrive with the next refresh.`),
  remove: () => console.log(`Removed ${removeSource(name)}.`),
  '--version': () => console.log(version),
  async install() {
    if (!hasChosen() && canAsk()) {
      saveTopics(await askTopics());
      console.log();
    }
    eachHost('install');
    await runRefresh(false);
    console.log(`\nYour topics: ${namesOf(chosenTopics())}. Change them anytime with: owlery topics`);
    console.log('Restart Claude Code or Codex, then look at the bottom of the screen.');
  },
  uninstall: () => eachHost('uninstall'),
};

if (!commands[command]) {
  console.log(`owlery: the news at the bottom of Claude Code and Codex, while they work

  owlery install     turn it on in both (or: owlery install claude, owlery install codex)
  owlery more        the story behind the headline on screen, and who reported it
  owlery list        today's short list ("owlery more 3" opens number 3)
  owlery topics      choose what you read about, up to 5 topics
  owlery sources     where the news comes from, and how to change it
  owlery every 2h    how often to look for new stories (2 hours unless you change it)
  owlery cost        what Claude's part is costing you
  owlery refresh     get new stories now
  owlery uninstall   turn it off`);
} else {
  try {
    await commands[command]();
  } catch (e) {
    if (SILENT.has(command)) process.exit(0);
    console.error(e.message);
    process.exit(1);
  }
}
