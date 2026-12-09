import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { codexConfigPath } from '../config.js';
import { SERVER, TOOL } from '../codex-server.js';
import { read, remove, write } from '../store.js';

const FEATURE = 'tui_extensions_statusline';
const MIN = [0, 171]; // first version with custom status lines
const NOTE = 'codex-install.json';
const SETTING = `status_line_provider = { server = "${SERVER}", tool = "${TOOL}" }`;
const ANY_PROVIDER = /^[ \t]*(?:tui\.)?status_line_provider[ \t]*=.*$/m;

const config = () => (existsSync(codexConfigPath()) ? readFileSync(codexConfigPath(), 'utf8') : '');

function codex(...args) {
  const r = spawnSync('codex', args, { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`"codex ${args.slice(0, 2).join(' ')}" failed: ${r.error?.message ?? r.stderr.trim().slice(-300)}`);
  return r.stdout;
}

const isSupported = (version) => {
  const [major, minor] = version.match(/(\d+)\.(\d+)/)?.slice(1).map(Number) ?? [0, 0];
  return major > MIN[0] || minor >= MIN[1];
};

const addSetting = (toml) =>
  /^\[tui\][ \t]*$/m.test(toml)
    ? toml.replace(/^\[tui\][ \t]*$/m, `[tui]\n${SETTING}`)
    : `${toml.trimEnd()}\n\n[tui]\n${SETTING}\n`;

export default {
  name: 'Codex',

  available: () => !spawnSync('codex', ['--version']).error,

  install(script) {
    const version = codex('--version').trim();
    if (!isSupported(version)) return `skipped: you have ${version}, and it needs 0.171 or newer. Update Codex and run this again.`;
    const path = codexConfigPath();
    const before = config();
    const current = before.match(ANY_PROVIDER)?.[0];
    if (current && !current.includes(`"${SERVER}"`)) return 'skipped: another add-on already draws your Codex footer, so I left it alone.';

    const hadFeature = new RegExp(`^${FEATURE}\\s.*\\strue\\s*$`, 'm').test(codex('features', 'list'));
    const note = read(NOTE, { enabledFeature: !hadFeature });
    if (before && !current) copyFileSync(path, `${path}.before-owlery`);
    try {
      if (!hadFeature) codex('features', 'enable', FEATURE);
      const env = process.env.OWLERY_HOME ? ['--env', `OWLERY_HOME=${process.env.OWLERY_HOME}`] : [];
      codex('mcp', 'add', SERVER, ...env, '--', 'node', script, 'codex-footer');
      if (!current) writeFileSync(path, addSetting(config()));
      codex('mcp', 'list'); // fails if Codex can't read its settings any more
    } catch (e) {
      if (before) writeFileSync(path, before);
      throw new Error(`${e.message}\nI put your Codex settings back as they were.`);
    }
    write(NOTE, note);
    return 'on. It uses a Codex feature that is still experimental, so a Codex update could change it.';
  },

  uninstall() {
    const note = read(NOTE, null);
    if (!note) return 'was not on.';
    const toml = config();
    if (toml.match(ANY_PROVIDER)?.[0].includes(`"${SERVER}"`)) {
      writeFileSync(codexConfigPath(), toml.replace(new RegExp(`${ANY_PROVIDER.source}\\n?`, 'm'), '').replace(/\n*\[tui\]\s*$/, '\n'));
    }
    codex('mcp', 'remove', SERVER);
    if (note.enabledFeature) codex('features', 'disable', FEATURE);
    remove(NOTE);
    return 'off.';
  },
};
