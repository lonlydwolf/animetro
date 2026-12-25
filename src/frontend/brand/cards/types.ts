// What a share card is given, and what every pack draws from it. The pages build the data from what they show; a pack
// changes how a card looks, never what it says.
import type { ScoreText } from '../../../backend/history/index.js';

export type CardStopState = 'done' | 'here' | 'todo' | 'soon';
/** kind: the small line above a stop's name ('Movie', '12 ep'); without it the card says "Stop 3". */
export interface CardStop { name: string; state: CardStopState; kind?: string }
export interface LineCardData { name: string; color: string; banner: string | null | undefined; stops: CardStop[]; facts: string[]; progress: number | null; approx?: boolean; rider?: string | null }

export interface PassStamp { k: string; got: boolean; c: string }
export interface PassCardData {
  name: string; avatar: string | null | undefined; banner: string | null | undefined; color: string; since: string | number;
  tier: { name: string; jp: string; c: string }; points: number; next: { at: number; name: string } | null | undefined; pct: number;
  persona: string; stats: [value: string, label: string][]; stamps: [got: number, total: number]; stampList: PassStamp[];
}

/**
 * no is the printed serial ('0455'), which the card writes as KDA-0455. cover is null for an 18+ show while 18+ covers
 * are blurred: the card leaves the picture out rather than show it. stops: how many the show has; without it the number
 * in kind ('TV · 24 stops') counts.
 */
export interface StubCardData {
  no: string; name: string; color: string | null | undefined; cover: string | null; adult?: boolean; kind: string; origin: string; terminus: string; single: boolean;
  boarded: string | null | undefined; arrived: string | null | undefined; ride: string | null; days: number | null; score: Pick<ScoreText, 'text' | 'out'> | null;
  rewatch: string | null; rider: string; nth: string; stops?: number;
}

/** covers leaves out 18+ covers while they're blurred. busiest is null in a year with completions but no episodes logged. */
export interface YearCardData {
  year: number; rider: string; span: string; eps: number; time: string; days: number; streak: { days: number; text: string | null };
  busiest: { name: string; color: string | null; eps: number; time: string } | null; months: number[]; busiestMonth: number | null;
  monthNames: string[]; completed: number; covers: string[]; districts: string[];
}

export type G = CanvasRenderingContext2D;
/** What a stamp says: "Terminus" ("End credits" for a movie) over the arrival date. */
export type StampData = Pick<StubCardData, 'single' | 'arrived'>;
/** Her head (the pack's mark.svg, null if it didn't load) and the show's color, for the packs that ink or light it. */
export interface StampInk { mark: HTMLImageElement | null; color: string }

/** The five functions of a pack's card file. The four cards are canvases of 1200 × 675, drawn at 2x; ticket draws the stamp. */
export interface PackCards {
  ticket(s: StubCardData): Promise<HTMLCanvasElement>;
  line(l: LineCardData): Promise<HTMLCanvasElement>;
  pass(p: PassCardData): Promise<HTMLCanvasElement>;
  year(y: YearCardData): Promise<HTMLCanvasElement>;
  /** On g, centered on x, y, with radius r. */
  stamp(g: G, x: number, y: number, r: number, s: StampData, ink: StampInk): void;
}
