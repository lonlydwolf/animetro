// Backup sync is paused in the app (src/backend/sync/switch.ts), and no setting, address or stored key turns it on. Its
// tests still run it: they swap the switch's answer for true in their own copy, as the module is loaded.
//   Node: import './backup-sync-on.mjs' first, then the app's modules with `await import(...)` (modules imported
//   statically in the same file are loaded before it runs).
//   Browsers: `test.use({ backupSync: true })` (tests/e2e/fixtures.mjs).
export const SWITCH = /\/js\/backend\/sync\/switch\.js$/;
const OFF = 'export const BACKUP_SYNC = false;';

/** The compiled switch with backup sync on. Throws if it no longer says what this expects, rather than test it off. */
export function on(source) {
  if (!source.includes(OFF)) throw new Error(`switch.js doesn't say "${OFF}" any more: change tests/support/backup-sync.mjs with it`);
  return source.replace(OFF, 'export const BACKUP_SYNC = true;');
}

/** Node's module hook (registered by backup-sync-on.mjs): the switch loads with backup sync on. */
export async function load(url, context, next) {
  const result = await next(url, context);
  if (!SWITCH.test(url)) return result;
  const source = typeof result.source === 'string' ? result.source : new TextDecoder().decode(result.source);
  return { ...result, source: on(source) };
}
