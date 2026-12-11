// Which host the page runs in, for the few things only one of them can do.

// Running inside the macOS app (pages load from animetro://) rather than a browser.
export const inApp = location.protocol === 'animetro:';
