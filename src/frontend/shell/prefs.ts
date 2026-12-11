// What the rider chose about 18+ titles. Screens hand the reader itself to the backend
// features they ask ({ adult: prefs.adult }), not its answer: another tab can switch 18+ off while AniList is still
// answering, so it's read when the shows are filtered.
import { store } from '../../platform/storage.js';

const KEY = { adult: 'animetro.adult', blur: 'animetro.blur' } as const;
// 18+ titles stay hidden until the rider opts in (header "18+" button).
export const prefs = {
  adult: () => store.get(KEY.adult) === '1',
  blur: () => store.get(KEY.blur) !== '0',
  set(adult: boolean, blur: boolean) { store.set(KEY.adult, adult ? '1' : null); store.set(KEY.blur, blur ? null : '0'); },
};
