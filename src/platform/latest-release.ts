// Which release of Animetro is the latest. Only the Mac app can be out of date: a browser gets the pages as they are
// now, so there this isn't available and nothing is asked.
import { inMacApp } from './macos/bridge.js';
import * as macos from './macos/latest-release.js';

export const canBeOutdated = inMacApp;

// What GitHub says about it, unchecked (backend/updates/release.ts reads it). Rejects when there is no answer.
export const latestRelease = (): Promise<unknown> => (inMacApp() ? macos.latestRelease() : Promise.reject(new Error('Only the Mac app has releases')));
