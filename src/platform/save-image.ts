// Save image, as a screen asks for it: the share dialog hands over the picture and a file name, and the host saves
// it its own way. A browser downloads it (browser/); the Mac app opens its Save dialog (macos/). An Android
// version would add its own folder and one more branch here.
import { inMacApp } from './macos/bridge.js';
import * as browser from './browser/save-image.js';
import * as macos from './macos/save-image.js';

export const saveImage = (image: Blob, filename: string): Promise<void> =>
  (inMacApp() ? macos.saveImage : browser.saveImage)(image, filename);

// The button's words: the Mac app asks where to save first (hence the …); a browser downloads straight away.
export const saveImageLabel = (): string => (inMacApp() ? 'Save image…' : 'Save image');
