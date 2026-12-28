// My pass's data: who is riding, their AniList statistics with the rider rank worked out from them, and what they
// are watching now. One identity lookup (me(), cached per tab), then one query.
import type { Media, Rider, ScoreFormat, UserAnimeStatistics, With } from '../integrations/anilist/types.js';
import { gql } from '../integrations/anilist/gql.js';
import { me, UnknownUser } from '../account/index.js';
import { ride, type Ride } from './rider-tier.js';

// What My pass asks AniList for: these statistics always come back, as numbers or (possibly empty) lists.
export type ProfileStats = With<UserAnimeStatistics, 'count' | 'episodesWatched' | 'minutesWatched' | 'statuses' | 'genres'>;
export type CurrentMedia = Pick<Media, 'id' | 'status' | 'episodes' | 'isAdult' | 'title' | 'coverImage' | 'nextAiringEpisode'>; // its episode and timeUntilAiring
export interface Current { progress: number; media: CurrentMedia }

export interface Profile {
  rider: Rider; // canWrite is false for a username-only (read-only) rider
  since: number; // the year the rider joined AniList, in local time
  stats: ProfileStats;
  planned: number; // shows on the Planning list
  scoreFormat: ScoreFormat | null | undefined; // how the rider's scores are written
  rank: Ride;
  // up to 12 Watching entries, most recently updated first, as AniList sent them: 18+ ones included, since
  // whether to show those is the viewer's setting
  current: Current[];
}

export type ProfileResult =
  | { kind: 'signed-out' } // no login token and no username saved
  | { kind: 'unknown-user'; username: string; message: string } // the saved username has no AniList account (any more)
  | { kind: 'rider'; profile: Profile };

interface ProfileData {
  User: { createdAt: number; mediaListOptions?: { scoreFormat?: ScoreFormat | null } | null; statistics: { anime: ProfileStats } };
  current: { mediaList: Current[] };
}

// Rejects only when the rider can't be known or their data can't be read (offline, AniList down): the screen
// shows that error and a way out. A saved username AniList no longer knows is an answer, not an error.
export async function getProfile(): Promise<ProfileResult> {
  let rider: Rider | null;
  try { rider = await me(); } catch (err) {
    if (!(err instanceof UnknownUser)) throw err;
    return { kind: 'unknown-user', username: err.username, message: err.message };
  }
  if (!rider) return { kind: 'signed-out' };
  const d = await gql<ProfileData>(`query($u:Int){
    User(id:$u){ createdAt mediaListOptions{ scoreFormat } statistics{anime{ count episodesWatched minutesWatched meanScore statuses{ status count }
      genres(limit:30,sort:COUNT_DESC){ genre count } formats{ format count } releaseYears(limit:200){ releaseYear count } lengths{ length count }
      countries{ country count } studios(limit:1,sort:COUNT_DESC){ count } voiceActors(limit:1,sort:COUNT_DESC){ count }
      staff(limit:1,sort:COUNT_DESC){ count } scores{ count } startYears{ startYear count } }} }
    current: Page(perPage:12){ mediaList(userId:$u,type:ANIME,status:CURRENT,sort:UPDATED_TIME_DESC){ progress media{ id status episodes isAdult title{english romaji} coverImage{medium color} nextAiringEpisode{episode timeUntilAiring} } } }
  }`, { u: rider.id });
  const stats = d.User.statistics.anime;
  return {
    kind: 'rider',
    profile: {
      rider,
      since: new Date(d.User.createdAt * 1000).getFullYear(),
      stats,
      planned: stats.statuses.find(x => x.status === 'PLANNING')?.count || 0,
      scoreFormat: d.User.mediaListOptions?.scoreFormat,
      rank: ride(stats),
      current: d.current.mediaList,
    },
  };
}
