import { createInterface } from 'node:readline';
import { usualFooter } from './codex-footer.js';
import { version } from './download.js';
import { codexRows } from './render.js';

// Codex draws a custom footer by asking a small local MCP server for it every second.
export const SERVER = 'owlery';
export const TOOL = 'owlery_footer';
const URI = 'ui://owlery/footer';
const STATE = 'com.openai/codex-statusline-state';
const BUSY = new Set(['working', 'thinking']);

const attempt = (fn) => {
  try {
    return fn();
  } catch {
    return null; // Codex drops the whole footer on an error, so show what we can
  }
};

export function footer(state, headline) {
  const working = BUSY.has(state.thread?.agent?.state);
  const rows = [attempt(() => usualFooter(state)), ...(attempt(() => codexRows(headline({ working }), { working })) ?? [])].filter(Boolean);
  return rows.length ? { type: 'col', props: { gap: 0 }, children: rows } : null;
}

const handlers = (headline) => ({
  initialize: () => ({
    protocolVersion: '2025-06-18',
    capabilities: { tools: {}, resources: {} },
    serverInfo: { name: SERVER, version },
  }),
  ping: () => ({}),
  'tools/list': () => ({
    tools: [{
      name: TOOL,
      title: 'News headlines',
      description: 'Draws the news line in the Codex footer. Not useful for any task.',
      inputSchema: { type: 'object', properties: {} },
      _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: URI }] } },
    }],
  }),
  'tools/call': () => ({ content: [{ type: 'text', text: 'The news is shown in the footer.' }] }),
  'resources/list': () => ({ resources: [{ name: 'footer', uri: URI, mimeType: 'application/json' }] }),
  'resources/templates/list': () => ({ resourceTemplates: [] }),
  'resources/read': (params) => ({
    contents: [{ uri: URI, mimeType: 'application/json', text: JSON.stringify(footer(params?._meta?.[STATE] ?? {}, headline)) }],
  }),
});

export function serve(headline, input = process.stdin, output = process.stdout) {
  const handle = handlers(headline);
  createInterface({ input }).on('line', (raw) => {
    const request = attempt(() => JSON.parse(raw));
    if (!request || request.id === undefined) return; // noise, or a notification
    const run = handle[request.method];
    const body = run ? { result: run(request.params) } : { error: { code: -32601, message: 'Method not found' } };
    output.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, ...body })}\n`);
  });
}
