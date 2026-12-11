// Text into HTML: esc() makes any value safe inside markup or an attribute. No DOM and no imports, so code that
// draws markup (the map's SVG, say) can use it without loading ui.ts and the page start-up that comes with it.
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string | number | boolean | null | undefined): string => String(s ?? '').replace(/[&<>"']/g, c => ENTITIES[c] ?? c);
