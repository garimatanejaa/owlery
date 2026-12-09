import { WORKING_STALE_MS } from './config.js';
import { read, write } from './store.js';

const FILE = 'working.json';
const recent = (sessions, now) =>
  Object.fromEntries(Object.entries(sessions).filter(([, since]) => now - since < WORKING_STALE_MS));

/** Remembers which Claude Code sessions are mid-task. (Codex tells us this itself.) */
export function setWorking(session, working, now = Date.now()) {
  if (!session) return;
  const { [session]: _, ...others } = recent(read(FILE, {}), now);
  write(FILE, working ? { ...others, [session]: now } : others);
}

export const isWorking = (session, now = Date.now()) => session in recent(read(FILE, {}), now);
