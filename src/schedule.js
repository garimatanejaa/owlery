import { read, write } from './store.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DEFAULT = 2 * HOUR;
const SHORTEST = 30 * MINUTE;
const LONGEST = 12 * HOUR;
const FILE = 'settings.json';

/** How long to wait between looking for new stories. */
export function refreshEvery() {
  const saved = read(FILE, {}).refreshMinutes * MINUTE;
  return saved >= SHORTEST && saved <= LONGEST ? saved : DEFAULT;
}

/** When something went wrong (offline, say), try again sooner than the usual wait. */
export const waitAfter = ({ failed }) => (failed ? Math.min(SHORTEST, refreshEvery()) : refreshEvery());

/** Reads "2", "2h", "1.5 hours" or "45m". A plain number means hours. */
export function parseEvery(text) {
  const [, number, unit = 'h'] = text.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(m|min|mins|minutes?|h|hrs?|hours?)?$/) ?? [];
  if (!number) throw new Error('Tell me how often, like: owlery every 1h, or owlery every 45m');
  const ms = Number(number) * (unit.startsWith('m') ? MINUTE : HOUR);
  if (ms < SHORTEST || ms > LONGEST) throw new Error('Choose something from 30 minutes to 12 hours.');
  return ms;
}

export const saveEvery = (ms) => write(FILE, { ...read(FILE, {}), refreshMinutes: Math.round(ms / MINUTE) });

export function describeEvery(ms) {
  const minutes = Math.round(ms / MINUTE);
  if (minutes % 60) return minutes < 60 ? `${minutes} minutes` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return minutes === 60 ? 'hour' : `${minutes / 60} hours`;
}
