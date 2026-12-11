// Making values safe where they end up: text in markup (esc), addresses in attributes, colors in CSS, and file names.
// No DOM and no imports, so code that draws markup (the map's SVG, say) can use it without any page start-up.
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string | number | boolean | null | undefined): string => String(s ?? '').replace(/[&<>"']/g, c => ENTITIES[c] ?? c);

// Values from AniList that end up in attributes or CSS. Only plain https addresses and hex colors get through,
// so a malformed or hostile value can't break out of the attribute; missing values fall back quietly.
export const safeUrl = (u: string | null | undefined): string => (/^https:\/\/[^\s"'()<>\\]+$/i.test(u || '') ? esc(u) : '');
export function safeColor(c: string | null | undefined): string;
export function safeColor<F>(c: string | null | undefined, fallback: F): string | F;
export function safeColor(c: string | null | undefined, fallback: unknown = 'var(--rail)'): unknown { return c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : fallback; }
// File names built from titles or usernames: letters, digits, dots and dashes only.
export const safeFilename = (name: string | null | undefined): string => String(name || 'animetro').replace(/[^\w.-]+/g, '-').replace(/^[-.]+/, '').slice(0, 80) || 'animetro.png';
