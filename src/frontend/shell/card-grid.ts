// A grid of poster cards with your list status on them. Apart from cards.ts because it loads the library feature, which
// the header (on every page) has no use for.
import type { CardMedia } from '../../backend/integrations/anilist/types.js';
import { listStatus } from '../../backend/library/index.js';
import { card } from './cards.js';

// Fills `el` with cards once the rider's list status is known. Pass `current` to skip the write when the
// caller's request went stale during that wait; returns whether it wrote.
export async function cards(el: Element, media: CardMedia[], { append = false, current = () => true }: { append?: boolean; current?: () => boolean } = {}): Promise<boolean> {
  const list = await listStatus(media.map(m => m.id));
  if (!current()) return false;
  const html = media.map(m => card(m, list.get(m.id))).join('');
  if (append) el.insertAdjacentHTML('beforeend', html); else el.innerHTML = html;
  return true;
}
