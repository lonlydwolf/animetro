// The window around the page. In the Mac app that window is the app's own, so pages keep it in step; a browser's
// window belongs to the browser, so these do nothing there.
import { tellMac } from './macos/bridge.js';

// The livery's mode and page color (#rrggbb), so the title bar and window background match the page (and the
// next launch opens in them).
export const matchWindowLook = (mode: 'light' | 'dark', bg: string): void => tellMac({ type: 'look', mode, bg });

// How many scores are still being sent to AniList. The Mac app asks before closing or quitting while this is
// above 0, since it can't run the page's beforeunload.
export const reportSavesInFlight = (n: number): void => tellMac({ type: 'busy', n });
