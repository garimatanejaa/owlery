import { read, write } from './store.js';

const FILE = 'cost.json';
const KEEP_DAYS = 30;
const dayOf = (now) => new Date(now).toLocaleDateString('en-CA'); // like 2026-12-10, in local time

/** Adds up what Claude says each request was worth, per day. */
export function recordCost(usd, now = Date.now()) {
  if (!(usd > 0)) return;
  const days = { ...read(FILE, {}) };
  days[dayOf(now)] = (days[dayOf(now)] ?? 0) + usd;
  write(FILE, Object.fromEntries(Object.entries(days).sort().slice(-KEEP_DAYS)));
}

const money = (usd) => (usd < 0.01 ? 'under $0.01' : `$${usd.toFixed(2)}`);

export function costReport(now = Date.now()) {
  const days = read(FILE, {});
  const amounts = Object.values(days);
  if (!amounts.length) return 'Nothing recorded yet. owlery counts from its next refresh.';
  const total = amounts.reduce((a, b) => a + b, 0);
  return [
    `Today            ${money(days[dayOf(now)] ?? 0)}`,
    `Average per day  ${money(total / amounts.length)}  (over ${amounts.length} ${amounts.length === 1 ? 'day' : 'days'} of use)`,
    `Total            ${money(total)}  (last ${KEEP_DAYS} days of use at most)`,
    '',
    'With an API key, this is roughly what you pay.',
    "With a Claude plan (Pro, Max, Team), it isn't a bill: it counts towards your plan's usage limits.",
  ].join('\n');
}
