// What the rider chose about 18+ titles. Screens read it here and pass { adult } to the backend features they ask.
import { store } from '../../platform/storage.js';

const KEY = { adult: 'animetro.adult', blur: 'animetro.blur' } as const;
// 18+ titles stay hidden until the rider opts in (header "18+" button).
export const prefs = {
  adult: () => store.get(KEY.adult) === '1',
  blur: () => store.get(KEY.blur) !== '0',
  set(adult: boolean, blur: boolean) { store.set(KEY.adult, adult ? '1' : null); store.set(KEY.blur, blur ? null : '0'); },
};
