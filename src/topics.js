import { read, write } from './store.js';

export const MAX_TOPICS = 5;
export const TOPICS = [
  { id: 'india', name: 'India', about: 'national news' },
  { id: 'world', name: 'World', about: 'the big international stories' },
  { id: 'business', name: 'Business', about: 'money, markets and the economy' },
  { id: 'startups', name: 'Startups', about: 'funding, launches and IPOs' },
  { id: 'tech', name: 'Tech', about: 'software, security and tech policy' },
  { id: 'ai', name: 'AI', about: 'new models, products and research' },
  { id: 'science', name: 'Science', about: 'space, climate and discoveries' },
  { id: 'sports', name: 'Sports', about: 'cricket first, then the rest' },
  { id: 'movies', name: 'Movies', about: 'films, shows and the people in them' },
];
const DEFAULT = ['india', 'world', 'business', 'tech', 'ai'];
const FILE = 'topics.json';

export const hasChosen = () => read(FILE, null) !== null;

export function chosenTopics() {
  const saved = read(FILE, DEFAULT).filter((id) => TOPICS.some((t) => t.id === id));
  return saved.length ? saved : DEFAULT;
}

export const matches = (topics, chosen) => topics.some((t) => chosen.includes(t));
export const namesOf = (ids) => TOPICS.filter((t) => ids.includes(t.id)).map((t) => t.name).join(', ');

/** Reads "1 3 5", "ai, sports" or a mix. Throws a message the person can act on. */
export function parseTopics(text) {
  const words = text.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const ids = words.map((word) => {
    const topic = TOPICS[Number(word) - 1] ?? TOPICS.find((t) => t.id === word);
    if (!topic) throw new Error(`I don't have a topic called "${word}". Use the numbers or names in the list.`);
    return topic.id;
  });
  const unique = [...new Set(ids)];
  if (!unique.length) throw new Error('Choose at least one topic.');
  if (unique.length > MAX_TOPICS) throw new Error(`That's ${unique.length} topics. Choose ${MAX_TOPICS} at most.`);
  return unique;
}

export const saveTopics = (ids) => write(FILE, ids);
