// The looks Kodama comes in. A pack is three things: its folder, web/packs/<id>/ (the same file names in every pack), its
// share cards, cards/<id>.ts, and its entry here. The first pack is the one everybody starts with, and it is what the
// app's icon and link previews show whatever is chosen. docs/brand.md says how to add one.
import type { PackCards } from './cards/types.js';

export interface Pack {
  readonly id: string; // also its folder's name
  readonly name: string;
  readonly about: string; // a few words under its name where you choose one
  readonly cards: () => Promise<PackCards>; // its drawing code, loaded when the first card is asked for
  readonly coverFirst?: boolean; // its stubs start with the cover instead of ending with it
}

export const PACKS: readonly [Pack, ...Pack[]] = [
  { id: 'shadow-play', name: 'Shadow Play', about: 'Cut paper, two lamps', cards: () => import('./cards/shadow-play.js') },
  { id: 'signal', name: 'Signal', about: 'Half black, half white', cards: () => import('./cards/signal.js') },
  { id: 'night-network', name: 'Night Network', about: 'A lit line at night', cards: () => import('./cards/night-network.js') },
  { id: 'paper-lantern', name: 'Paper Lantern', about: 'Folded, and lit from inside', cards: () => import('./cards/paper-lantern.js'), coverFirst: true },
];

/** The pack with this id; the first one for an id the app doesn't know, or none. */
export const packOf = (id: string | null | undefined): Pack => PACKS.find(p => p.id === id) ?? PACKS[0];
