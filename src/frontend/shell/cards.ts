// A show's cover, and the poster card grids are made of.
import type { CardMedia, Media, MediaListStatus } from '../../backend/integrations/anilist/types.js';
import { listStatus } from '../../api.js';
import { prefs } from './prefs.js';
import { title } from '../../backend/integrations/anilist/media.js';
import { esc, safeColor, safeUrl } from './escape.js';
import { FORMAT, statusLabel } from './labels.js';

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; // 1x1 transparent GIF
type Covered = Pick<Media, 'coverImage'> | null | undefined;
export const cover = (m: Covered, size: 'extraLarge' | 'large' | 'medium' = 'large'): string => safeUrl(m?.coverImage?.[size] || m?.coverImage?.large || m?.coverImage?.medium) || BLANK;
export function tint(m: Covered): string;
export function tint<F>(m: Covered, fallback: F): string | F;
export function tint(m: Covered, fallback?: unknown): unknown { return safeColor(m?.coverImage?.color, fallback); }
// The class that blurs an 18+ cover until it's hovered, when the rider asked for that.
export const nsfw = (m: Pick<Media, 'isAdult'> | null | undefined): string => (m?.isAdult && prefs.blur() ? ' nsfw' : '');

// Poster card used in grids. `entry` is the rider's list entry, if any; `extra` is HTML under the title.
// CardMedia is the fields a card needs, as CARD (integrations/anilist/media.ts) asks for them.
export function card(m: CardMedia, entry?: { status?: MediaListStatus | null } | null, extra = ''): string {
  const color = tint(m, '#4b5684');
  const meta = [FORMAT[m.format ?? ''], m.seasonYear, m.episodes && m.format !== 'MOVIE' ? `${m.episodes} ep` : ''].filter(Boolean).join('  ');
  return `
    <a class="card${nsfw(m)}" href="anime.html?id=${m.id}" style="--c:${color}">
      <div class="poster">
        <img src="${cover(m)}" alt="" loading="lazy">
        ${m.averageScore ? `<span class="score">${m.averageScore}</span>` : ''}
        ${entry ? `<span class="ribbon s-${entry.status}">${statusLabel(entry.status)}</span>` : ''}
        ${m.isAdult ? '<span class="adult-badge">18+</span>' : ''}
      </div>
      <b>${esc(title(m))}</b>
      <small>${esc(meta)}</small>${extra}
    </a>`;
}

// Fills `el` with cards once the rider's list status is known. Pass `current` to skip the write when the
// caller's request went stale during that wait; returns whether it wrote.
export async function cards(el: Element, media: CardMedia[], { append = false, current = () => true }: { append?: boolean; current?: () => boolean } = {}): Promise<boolean> {
  const list = await listStatus(media.map(m => m.id));
  if (!current()) return false;
  const html = media.map(m => card(m, list.get(m.id))).join('');
  if (append) el.insertAdjacentHTML('beforeend', html); else el.innerHTML = html;
  return true;
}
