// The TypeScript side of the Mac app's bridge: the one place in src/ that talks to window.webkit.messageHandlers.
// macos/Animetro.swift (userContentController) receives these messages, checks each one, and ignores anything
// else, so the validation stays on the Swift side.
declare global {
  interface Window { webkit?: { messageHandlers?: { animetro?: { postMessage(message: unknown): void } } } }
}

// What a page may tell the Mac app.
export type MacMessage =
  | { type: 'save'; name: string; data: string } // a PNG as base64, saved through a native Save dialog
  | { type: 'look'; mode: 'light' | 'dark'; bg: string } // the livery's mode and page color (#rrggbb), for the window
  | { type: 'busy'; n: number }; // scores Rapid rating is still sending to AniList

// (globalThis: the pages' own code also runs in plain Node, in the tests, where there is no window)
const handler = () => (globalThis.window as Window | undefined)?.webkit?.messageHandlers?.animetro;

// The page is running inside the Mac app (its window installed the handler).
export const inMacApp = (): boolean => !!handler();

// Says it to the Mac app; does nothing anywhere else.
export function tellMac(message: MacMessage): void {
  handler()?.postMessage(message);
}
