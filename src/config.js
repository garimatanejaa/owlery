import { homedir } from 'node:os';
import { join } from 'node:path';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const REST_MS = 3 * MINUTE; // how long a headline stays up when it's your turn
export const REFRESH_MS = 30 * MINUTE; // how often we look for new stories
export const LINE_MS = 7_000; // time to read one line of a story
export const LINE_WIDTH = 90; // a comfortable line. Codex doesn't tell us how wide the window is
export const LOCK_STALE_MS = 10 * MINUTE;
export const FETCH_TIMEOUT_MS = 15_000;
export const AI_TIMEOUT_MS = 2 * MINUTE;
export const AI_BATCH = 8; // stories per request: small ones finish quickly, and one failing loses little
export const AI_PARALLEL = 3;
export const MAX_AGE_MS = 24 * HOUR;
export const MAX_STORIES = 15;
export const MIN_PER_SOURCE = 4; // places on the short list each site can always compete for
export const LATEST_PER_SOURCE = 6; // read from each site per refresh
export const STATUS_REFRESH_SECONDS = 5; // how often Claude Code redraws the line
export const WORKING_STALE_MS = 30 * MINUTE; // pressing Esc may never tell us it stopped

export const home = () => process.env.OWLERY_HOME || join(homedir(), '.owlery');
export const claudeSettingsPath = () =>
  join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'settings.json');
export const codexConfigPath = () => join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'config.toml');
export const aiEnabled = () => process.env.OWLERY_AI !== 'off';
