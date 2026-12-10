import { readFileSync } from 'node:fs';
import { FETCH_TIMEOUT_MS } from './config.js';

export const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

/** Gets a page as text. `type` refuses other kinds of file, and `maxBytes` stops reading early. */
export async function download(url, { type = /./, maxBytes = 10_000_000 } = {}) {
  const res = await fetch(url, {
    headers: { 'user-agent': `owlery/${version} (+https://github.com/garimatanejaa/owlery)` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const kind = res.headers.get('content-type') ?? 'unknown';
  if (!res.ok || !type.test(kind)) {
    await res.body?.cancel();
    throw new Error(res.ok ? `unexpected file type: ${kind}` : `HTTP ${res.status}`);
  }
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for await (const chunk of res.body) {
    text += decoder.decode(chunk, { stream: true });
    bytes += chunk.length;
    if (bytes >= maxBytes) break; // also closes the connection
  }
  return text + decoder.decode();
}
