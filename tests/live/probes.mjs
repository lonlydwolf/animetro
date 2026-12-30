// What test:live may ask: fixed, public, read-only questions, the most useful first. They check that the fixtures still
// look like the real thing, above all that every AniList field the fixtures (and so the app) know still exists.
import { readFileSync } from 'node:fs';
import { buildSchema, isObjectType } from 'graphql';

const ANILIST = 'https://graphql.anilist.co/', KITSU = 'https://kitsu.io/api/edge';
const sdl = () => buildSchema(readFileSync(new URL('../support/services/anilist.graphql', import.meta.url), 'utf8'));
// the fixtures' own simplifications of AniList's schema
const OURS = new Set(['Image', 'Name', 'CountStat', 'StatusStat', 'FormatStat', 'LengthStat', 'ReleaseYearStat', 'StartYearStat', 'GenreStat', 'TagStat', 'CountryStat', 'CoverImage', 'UserStats']);
const need = (ok, what) => { if (!ok) throw new Error(what); };

export const LINE_QUERY = `query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id title{english romaji} format status episodes duration season seasonYear startDate{year month day}
  averageScore popularity isAdult tags{name} coverImage{large color} bannerImage nextAiringEpisode{episode timeUntilAiring}
  relations{edges{relationType(version:2) node{id type relations{edges{relationType(version:2) node{id type}}}}}}}}}`;

export const PROBES = {
  anilist: [
    {
      name: 'schema', url: ANILIST, query: '{ __schema { types { name fields(includeDeprecated: true) { name } } } }',
      check({ data }) {
        const live = new Map(data.__schema.types.map(t => [t.name, new Set(t.fields?.map(f => f.name))])), gone = [];
        for (const t of Object.values(sdl().getTypeMap())) {
          if (!isObjectType(t) || t.name.startsWith('__') || OURS.has(t.name)) continue;
          if (!live.has(t.name)) { gone.push(t.name); continue; }
          for (const f of Object.keys(t.getFields())) if (!live.get(t.name).has(f)) gone.push(`${t.name}.${f}`);
        }
        need(!gone.length, `AniList no longer has: ${gone.join(', ')}`);
      },
    },
    { name: 'search', url: ANILIST, query: 'query($s: String) { Page(page: 1, perPage: 2) { pageInfo { hasNextPage } media(type: ANIME, search: $s, isAdult: false, sort: [SEARCH_MATCH]) { id title { romaji english } format episodes } } }', variables: { s: 'train' }, check: ({ data }) => need(data.Page.media.length > 0, 'the search found nothing') },
    { name: 'schedule', url: ANILIST, query: '{ Page(page: 1, perPage: 2) { airingSchedules(sort: [TIME]) { episode airingAt media { id } } } }', check: ({ data }) => need(data.Page.airingSchedules.length > 0, 'no schedule') },
    {
      // the line page's own query (backend/watch-order/line.ts; tests/backend/watch-order/line.test.mjs keeps the two the
      // same), for a full batch: whether AniList still takes a question about each show's relations and their relations
      name: 'relations', url: ANILIST, query: LINE_QUERY, variables: { ids: Array.from({ length: 50 }, (_, i) => i + 1) },
      check({ data }) {
        const near = data.Page.media.flatMap(m => m.relations.edges);
        need(near.some(e => e.node.type === 'ANIME' && e.node.relations.edges.some(f => f.relationType && f.node.id)), 'no relations of relations');
      },
    },
  ],
  kitsu: [
    { name: 'mapping', url: `${KITSU}/mappings?filter[externalSite]=anilist/anime&filter[externalId]=1&include=item&fields[anime]=id`, check: d => need(d.included?.some(i => i.type === 'anime'), 'no mapping for AniList ID 1') },
    { name: 'episodes', url: `${KITSU}/anime/1/episodes?page[limit]=2&page[offset]=0&sort=number&fields[episodes]=number,canonicalTitle,titles,airdate,length,thumbnail,description`, check: d => need(d.meta?.count > 0 && 'canonicalTitle' in d.data[0].attributes, 'the episode list changed shape') },
  ],
  animethemes: [
    { name: 'openings', url: 'https://graphql.animethemes.moe/', query: 'query($id:[Int!]){ findAnimeByExternalSite(site: ANILIST, id: $id){ slug animethemes(type: OP){ type sequence slug animethemeentries{ videos{ nodes{ link audio{ link } } } } } } }', variables: { id: [1] }, check: ({ data }) => need(data.findAnimeByExternalSite[0]?.animethemes.length > 0, 'no openings for AniList ID 1') },
  ],
};
