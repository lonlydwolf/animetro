// Opening jingles, on or off. Off by default; while it's off, nothing is asked of AnimeThemes or loaded from it.
import { store } from '../../platform/storage.js';

const KEY = 'animetro.jingles'; // '1' while on, absent while off
export const jinglesOn = () => store.get(KEY) === '1';
export const setJingles = (on: boolean): void => store.set(KEY, on ? '1' : null);
// Calls back with the new setting when another tab (or window of the app) switches it, so an open page can stop its
// audio and drop what it had queued: off in one tab means off in all of them. Returns a function that stops listening.
export function onJinglesChange(callback: (on: boolean) => void): () => void {
  const heard = (e: StorageEvent) => {
    if (e.storageArea && e.storageArea !== localStorage) return;
    if (e.key === KEY || e.key === null) callback(jinglesOn()); // null: all of this site's storage was cleared
  };
  addEventListener('storage', heard);
  return () => removeEventListener('storage', heard);
}
