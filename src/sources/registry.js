import { download } from '../download.js';
import { read, write } from '../store.js';
import { clean } from '../text.js';
import { chosenTopics, matches } from '../topics.js';
import { builtin } from './builtin.js';
import { feed, feedTitle, parseFeed } from './rss.js';

// What the person changed: { off: [names], added: [{ name, url }] }
const FILE = 'sources.json';
const choices = () => ({ off: [], added: [], ...read(FILE, {}) });
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/**
 * Every source, with `on` (the person hasn't turned it off) and `active` (we read it now).
 * Ones they added themselves are always read, whatever their topics.
 */
export function allSources() {
  const { off, added } = choices();
  const chosen = chosenTopics();
  const all = [...builtin, ...added.map((s) => ({ ...feed(s), added: true }))];
  return all.map((s) => {
    const on = !off.includes(s.name);
    return { ...s, on, active: on && (Boolean(s.added) || matches(s.topics, chosen)) };
  });
}

export const activeSources = () => allSources().filter((s) => s.active);

function find(name) {
  const source = allSources().find((s) => same(s.name, name ?? ''));
  if (!source) throw new Error(`There's no source called "${name ?? ''}". Run "owlery sources" to see them all.`);
  return source;
}

export function turn(name, on) {
  const source = find(name);
  const { off, added } = choices();
  const others = off.filter((n) => n !== source.name);
  write(FILE, { off: on ? others : [...others, source.name], added });
  return find(name);
}

export async function add(address, name, get = download) {
  const url = /^https:\/\//.test(address ?? '') ? new URL(address).href : null;
  if (!url) throw new Error('Give me the https:// address of an RSS feed, like: owlery add https://example.com/feed');
  const xml = await get(url);
  if (!parseFeed(xml).length) throw new Error("That address isn't an RSS or Atom feed with dated stories in it.");
  const label = clean(name || feedTitle(xml) || new URL(url).hostname).slice(0, 24).trim();
  if (allSources().some((s) => same(s.name, label))) {
    throw new Error(`There's already a source called "${label}". Pick another name: owlery add ${url} "My name"`);
  }
  const { off, added } = choices();
  write(FILE, { off, added: [...added, { name: label, url }] });
  return label;
}

export function removeSource(name) {
  const source = find(name);
  const { off, added } = choices();
  if (!added.some((s) => s.name === source.name)) {
    throw new Error(`${source.name} comes with owlery, so it can't be removed. Turn it off with: owlery off "${source.name}"`);
  }
  write(FILE, { off: off.filter((n) => n !== source.name), added: added.filter((s) => s.name !== source.name) });
  return source.name;
}
