import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { claudeSettingsPath, STATUS_REFRESH_SECONDS } from '../config.js';
import { read, remove, write } from '../store.js';

const PREVIOUS = 'previous-statusline.json';
const HOOKS = { UserPromptSubmit: 'busy', Stop: 'idle', StopFailure: 'idle' };
// Matches what we write, and "owlery line" added by hand as the README shows.
const isOurs = (command) => /(^|\/)owlery(\.js")? (line|busy|idle)$/.test(command ?? '');

function readSettings(path) {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error(`${path} isn't valid JSON, so I left it alone. Fix it and try again.`);
  }
}

const save = (path, settings) => writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`);

/** A copy of `hooks` without ours, and without the empty groups that would leave behind. */
function withoutOurs(hooks = {}) {
  const kept = {};
  for (const [event, groups] of Object.entries(hooks)) {
    const left = groups
      .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !isOurs(h.command)) }))
      .filter((g, i) => g.hooks.length || !groups[i].hooks?.length);
    if (left.length || !groups.length) kept[event] = left;
  }
  return kept;
}

export const previousStatusLine = () => read(PREVIOUS, null);

export default {
  name: 'Claude Code',

  available: () => existsSync(dirname(claudeSettingsPath())) || !spawnSync('claude', ['--version']).error,

  install(script) {
    const path = claudeSettingsPath();
    const settings = readSettings(path);
    const firstTime = !isOurs(settings.statusLine?.command);
    mkdirSync(dirname(path), { recursive: true });

    // If there's already a status line, keep it and add the headline under it.
    if (firstTime) {
      if (existsSync(path)) copyFileSync(path, `${path}.before-owlery`);
      if (settings.statusLine) write(PREVIOUS, settings.statusLine);
      else remove(PREVIOUS);
    }
    const previous = previousStatusLine();
    settings.statusLine = {
      ...previous,
      type: 'command',
      command: `node "${script}" line`,
      refreshInterval: Math.min(previous?.refreshInterval ?? STATUS_REFRESH_SECONDS, STATUS_REFRESH_SECONDS),
    };
    settings.hooks = withoutOurs(settings.hooks);
    for (const [event, action] of Object.entries(HOOKS)) {
      const ours = { hooks: [{ type: 'command', command: `node "${script}" ${action}`, async: true }] };
      settings.hooks[event] = [...(settings.hooks[event] ?? []), ours];
    }
    save(path, settings);
    return previous ? 'on. Your existing status line stays, with the news under it.' : 'on.';
  },

  uninstall() {
    const path = claudeSettingsPath();
    const settings = readSettings(path);
    if (!isOurs(settings.statusLine?.command)) return 'was not on.';
    const previous = previousStatusLine();
    if (previous) settings.statusLine = previous;
    else delete settings.statusLine;
    settings.hooks = withoutOurs(settings.hooks);
    if (!Object.keys(settings.hooks).length) delete settings.hooks;
    save(path, settings);
    remove(PREVIOUS);
    return 'off, and your settings are back to how they were.';
  },
};
