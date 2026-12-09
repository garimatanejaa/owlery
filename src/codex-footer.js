import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { clean } from './text.js';

const tilde = (path) => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);

function branch(cwd) {
  try {
    return readFileSync(join(cwd, '.git', 'HEAD'), 'utf8').match(/^ref: refs\/heads\/(.+)/)?.[1];
  } catch {
    return undefined;
  }
}

const limit = (state, minutes, label) => {
  const windows = (state.account?.rate_limits ?? []).flatMap((l) => [l.primary_limit, l.secondary_limit]);
  const found = windows.find((w) => w?.window_minutes === minutes);
  return found && `${label} ${Math.round(100 - found.used_percent)}% left`;
};
const percent = (n, label) => (n === undefined ? undefined : `${Math.round(n)}% ${label}`);

// A custom footer replaces Codex's own, so these draw back what the person had there.
const ITEMS = {
  model: ({ thread }) => [thread.model.display_name, 'status-model'],
  'model-with-reasoning': ({ thread: { model } }) => [[model.display_name, model.reasoning_level].filter(Boolean).join(' '), 'status-model'],
  reasoning: ({ thread }) => [thread.model.reasoning_level, 'status-model'],
  'current-dir': ({ thread }) => [tilde(thread.workspace.cwd), 'status-path'],
  'project-name': ({ thread }) => [basename(thread.workspace.cwd), 'status-path'],
  'git-branch': ({ thread }) => [branch(thread.workspace.cwd), 'status-branch'],
  'run-state': ({ thread }) => [thread.agent.state, 'status-state'],
  permissions: ({ thread }) => [thread.permissions?.display_name, 'status-mode'],
  'approval-mode': ({ thread }) => [thread.approval?.policy, 'status-mode'],
  'context-used': ({ thread }) => [percent(thread.usage.context.used_percentage, 'context used'), 'status-usage'],
  'context-remaining': ({ thread }) => {
    const used = thread.usage.context.used_percentage;
    return [used === undefined ? undefined : percent(100 - used, 'context left'), 'status-usage'];
  },
  'five-hour-limit': (state) => [limit(state, 300, '5h'), 'status-limit'],
  'weekly-limit': (state) => [limit(state, 10080, 'weekly'), 'status-limit'],
  'codex-version': ({ app }) => [`v${app.cli_version}`, 'status-metadata'],
  'thread-name': ({ thread }) => [thread.name, 'status-thread'],
};

export function usualFooter(state) {
  const parts = (state.config?.statusline_items ?? [])
    .map((id) => ITEMS[id]?.(state) ?? [])
    .filter(([text]) => text)
    .map(([text, color]) => ({ type: 'text', props: { color }, children: [clean(text)] }));
  const spaced = parts.flatMap((p, i) => (i ? [{ type: 'text', props: { color: 'status-metadata' }, children: ['·'] }, p] : [p]));
  return spaced.length ? { type: 'row', props: { gap: 1, wrap: 'wrap' }, children: spaced } : null;
}
