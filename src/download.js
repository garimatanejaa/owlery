import { readFileSync } from 'node:fs';
import { FETCH_TIMEOUT_MS } from './config.js';

export const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export async function download(url) {
  const res = await fetch(url, {
    headers: { 'user-agent': `owlery/${version} (+https://github.com/garimatanejaa/owlery)` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
