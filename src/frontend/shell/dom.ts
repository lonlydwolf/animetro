// Finding things on the page: elements, the control an event happened on, and the address's query. No imports.

// An element the page's HTML (or the markup a script just wrote) is known to have. Missing means the page and its
// script are out of step, so it throws a clear error instead of handing back null to fail later.
export function $<E extends Element = HTMLElement>(s: string, el: ParentNode = document): E {
  const found = el.querySelector<E>(s);
  if (!found) throw new Error(`Animetro: nothing on this page matches ${s}`);
  return found;
}
// An element that may or may not be there right now (shown only in some states, or made on first use).
export const $maybe = <E extends Element = HTMLElement>(s: string, el: ParentNode = document): E | null => el.querySelector<E>(s);
// The element an event happened on, for delegated handlers: closest(e, sel) finds the control it belongs to.
export const closest = <E extends Element = HTMLElement>(e: Event, s: string): E | null => (e.target as Element | null)?.closest<E>(s) ?? null;
// The page address's query (?id=…).
export const qs = (): URLSearchParams => new URLSearchParams(location.search);
