import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { home, LOCK_STALE_MS } from './config.js';

const pathOf = (name) => join(home(), name);

export function read(name, fallback) {
  try {
    return JSON.parse(readFileSync(pathOf(name), 'utf8'));
  } catch {
    return fallback;
  }
}

// Write-then-rename, so several Claude Code windows never read a half-written file.
export function write(name, value) {
  mkdirSync(home(), { recursive: true });
  const tmp = pathOf(`${name}.${process.pid}.tmp`);
  writeFileSync(tmp, JSON.stringify(value, null, 2));
  renameSync(tmp, pathOf(name));
}

export const remove = (name) => rmSync(pathOf(name), { force: true });

/** Runs `job` unless another process is already running it. Returns false if skipped. */
export async function withLock(name, job) {
  const lock = pathOf(name);
  mkdirSync(home(), { recursive: true });
  try {
    if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) rmSync(lock, { force: true });
  } catch {
    // no lock yet
  }
  try {
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST') return false;
    throw e;
  }
  try {
    await job();
    return true;
  } finally {
    rmSync(lock, { force: true });
  }
}
