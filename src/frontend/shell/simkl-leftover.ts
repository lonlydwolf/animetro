// Backup sync to Simkl is gone, and with it the button that made this browser forget the Simkl client ID and login it
// kept. So every page removes them as it opens. Nothing is sent: a login stays valid at Simkl until it runs out.
import { store } from '../../platform/storage.js';

// all that any version stored for it: whether it was on, the client ID, the login, and when the last write went out
const KEYS = ['animetro.sync', 'animetro.simkl.client', 'animetro.simkl.token', 'animetro.simkl.lastWrite'];
export const forgetSimkl = (): void => KEYS.forEach(k => store.set(k, null));
