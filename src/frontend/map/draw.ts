// Drawing My map: the snake layout of one line, its SVG, the station markers, the line colors and what each state is
// called. Markup only, no DOM: it loads title() and esc() from modules without a page start-up, so tests run it in
// plain Node. The lines themselves come from backend/map.
import { title } from '../../backend/integrations/anilist/media.js';
import { esc } from '../shell/escape.js';
import type { Line, Station, StationState } from '../../backend/map/index.js';
import type { Level } from '../../backend/watch-order/index.js';

export const PALETTE: readonly string[] = ['#f39700', '#e60012', '#00a7db', '#00a650', '#9b7cb6', '#00ada9', '#d7c447', '#bb641d', '#e85298', '#9caeb7', '#6cbb5a', '#3a7bd5'];

// Snake layout: stations left to right, U-turn, right to left... within `width`.
// Returns station points and an SVG path that runs through them with rounded U-turns.
export interface Point { x: number; y: number; row: number }
export function snake(n: number, width: number, { gap = 64, pad = 44, row = 128, top = 92 }: { gap?: number; pad?: number; row?: number; top?: number } = {}): { pts: Point[]; d: string; height: number; per: number } {
  const per = Math.max(2, Math.floor((width - pad * 2) / gap) + 1);
  const pts = Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / per), k = i % per, x = pad + (r % 2 ? per - 1 - k : k) * gap;
    return { x, y: top + r * row, row: r };
  });
  const first = pts[0];
  let d = first ? `M${first.x} ${first.y}` : '';
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    if (a.row === b.row) d += ` L${b.x} ${b.y}`;
    else { const bulge = a.row % 2 ? -row * .42 : row * .42; d += ` C${a.x + bulge} ${a.y} ${b.x + bulge} ${b.y} ${b.x} ${b.y}`; }
  }
  const rows = (pts.at(-1)?.row ?? -1) + 1;
  return { pts, d, height: top + (rows - 1) * row + 46, per };
}

export const STATE: Readonly<Record<StationState, string>> = {
  done: 'Ridden', here: 'You are here', paused: 'Paused', dropped: 'Dropped',
  planned: 'On your Planning list', unridden: 'Not ridden yet', soon: 'Under construction',
};

// Optional, for drawing a line with more on it (Shared carriage): mark(station, x, y, color, pulse) draws a station's
// marker, tip(station) says what its state is in the tooltip, head is HTML added to the line's heading.
export type Mark = (s: Station, x: number, y: number, color: string | undefined, pulse: boolean) => string;
export interface LineLook { mark?: Mark; tip?: (s: Station) => string; head?: string }
export function lineSvg(l: Line, width: number, svc: Level = 'rapid', { mark = (s, x, y, c, pulse) => marker(s.state, x, y, c, pulse), tip = s => STATE[s.state], head = '' }: LineLook = {}): string {
  const { pts, d, height } = snake(l.total, width);
  const letter = (title(l.anchor).match(/[A-Za-z]/)?.[0] || 'A').toUpperCase();
  const here = l.stations.findIndex(s => s.state === 'here');
  return `
    <article class="mline" style="--c:${l.color}">
      <a class="mline-head" href="line.html?id=${l.anchor.id}&stops=${svc}">
        <span class="roundel" aria-hidden="true">${letter}</span>
        <b>${esc(title(l.anchor))}</b>
        <span class="hint" style="margin:0">${l.done} of ${l.total} ridden${l.complete ? ' · end to end' : ''}</span>${head}
      </a>
      <svg class="mline-map" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(title(l.anchor))}: ${l.done} of ${l.total} stations ridden">
        <path d="${d}" class="track" />
        <path d="${d}" class="track-color" stroke="${l.color}" />
        ${pts.map((p, i) => {
          const s = l.stations[i]!, name = title(s); // one point per station
          return `<a href="anime.html?id=${s.id}">
            <title>${esc(name)} (${s.format ? s.format.replace('_', ' ') : ''}${s.startDate?.year ? `, ${s.startDate.year}` : ''}): ${esc(tip(s))}</title>
            ${mark(s, p.x, p.y, l.color, i === here)}
            <text x="${p.x + 6}" y="${p.y - 16}" transform="rotate(-32 ${p.x + 6} ${p.y - 16})" class="st-name${s.state === 'unridden' || s.state === 'soon' ? ' dim' : ''}">${esc(name.length > 20 ? name.slice(0, 19) + '…' : name)}</text>
            <text x="${p.x}" y="${p.y + 27}" class="st-code">${letter}${String(i + 1).padStart(2, '0')}</text>
          </a>`;
        }).join('')}
      </svg>
    </article>`;
}

// Station markers: Tokyo-Metro style rings, filled in as you ride.
export function marker(state: StationState | undefined, x: number, y: number, color: string | undefined, pulse = false): string {
  const r = 9;
  switch (state) {
    case 'done': return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${color}" stroke-width="5"/>`;
    case 'here': return `${pulse ? `<circle cx="${x}" cy="${y}" r="${r + 6}" class="pulse" fill="${color}"/>` : ''}<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${color}" stroke-width="5"/><circle cx="${x}" cy="${y}" r="3.5" fill="${color}"/>`;
    case 'paused': return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${color}" stroke-width="5"/><rect x="${x - 3}" y="${y - 3.5}" width="2" height="7" fill="${color}"/><rect x="${x + 1}" y="${y - 3.5}" width="2" height="7" fill="${color}"/>`;
    case 'dropped': return `<circle cx="${x}" cy="${y}" r="${r}" style="fill:var(--rail);stroke:var(--dim)" stroke-width="3"/><path d="M${x - 4} ${y - 4} L${x + 4} ${y + 4} M${x + 4} ${y - 4} L${x - 4} ${y + 4}" style="stroke:var(--dim)" stroke-width="2.4"/>`;
    case 'planned': return `<circle cx="${x}" cy="${y}" r="${r}" style="fill:var(--night)" stroke="${color}" stroke-width="3" stroke-dasharray="4 3"/>`;
    case 'soon': return `<circle cx="${x}" cy="${y}" r="${r}" style="fill:var(--night);stroke:var(--dim)" stroke-width="2.5" stroke-dasharray="2 3"/>`;
    default: return `<circle cx="${x}" cy="${y}" r="${r}" style="fill:var(--night);stroke:color-mix(in srgb, var(--rail) 50%, var(--dim))" stroke-width="3.5"/>`;
  }
}

// ---- markers ------------------------------------------------------------------
// Shape says who rode it, at a glance and without color: a ring is you (your usual marker), a rounded square is
// your friend, and a pill, the metro's transfer-station mark, is both of you.
export const WHO: Readonly<Record<'both' | 'me' | 'friend', string>> = { both: 'You both rode', me: 'You rode', friend: 'rode' };
// s: a station, or just who rode it (and its state) for a legend
export function riderMarker(s: Pick<Station, 'who'> & { state?: StationState }, x: number, y: number, color: string | undefined, pulse = false): string {
  const r = 9;
  if (s.who === 'both') return `${pulse ? `<circle cx="${x}" cy="${y}" r="${r + 6}" class="pulse" fill="${color}"/>` : ''}<rect x="${x - r - 6}" y="${y - r}" width="${2 * r + 12}" height="${2 * r}" rx="${r}" fill="#fff" stroke="${color}" stroke-width="5"/><circle cx="${x - 5}" cy="${y}" r="2.6" fill="${color}"/><circle cx="${x + 5}" cy="${y}" r="2.6" fill="${color}"/>`;
  if (s.who === 'friend') return `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="4" fill="#fff" stroke="${color}" stroke-width="5"/>`;
  return marker(s.state, x, y, color, pulse);
}
