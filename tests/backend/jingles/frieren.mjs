// A cut-down AnimeThemes answer for Frieren (findAnimeByExternalSite), in its own shape: titles and artist names
// are objects, every video lists the audio file cut from it.
const video = (file, resolution, size, audio = `${file}-NC`) => ({
  link: `https://v.animethemes.moe/${file}.webm`, resolution, size,
  audio: { link: `https://a.animethemes.moe/${audio}.ogg`, mimetype: 'audio/ogg', size: 3_700_000 },
});
export const FRIEREN = {
  slug: 'sousou_no_frieren', siteUrl: 'https://animethemes.moe/anime/sousou_no_frieren',
  animethemes: [
    { type: 'ED', sequence: 1, group: null, song: { title: { romaji: 'Anytime Anywhere', native: null }, performances: [{ as: null, alias: null, artist: { name: { main: 'milet' } } }] },
      animethemeentries: [
        { version: 1, episodes: '1-14, 16', videos: { nodes: [video('Frieren-ED1-NCBD1080', 1080, 59_000_000), video('Frieren-ED1', 720, 47_000_000)] } },
        { version: 2, episodes: '17-27', videos: { nodes: [video('Frieren-ED1v2', 720, 38_000_000)] } },
        { version: 3, episodes: '28', videos: { nodes: [] } }] },
    { type: 'OP', sequence: 2, group: null, song: { title: { romaji: 'Haru', native: 'ハル' }, performances: [{ as: null, alias: null, artist: { name: { main: 'Yorushika' } } }] },
      animethemeentries: [{ version: 1, episodes: '17-28', videos: { nodes: [video('Frieren-OP2', 720, 40_000_000)] } }] },
    { type: 'OP', sequence: 1, group: null, song: { title: { romaji: 'Yuusha', native: null }, performances: [{ as: null, alias: null, artist: { name: { main: 'YOASOBI' } } }] },
      animethemeentries: [{ version: 1, episodes: '1-16', videos: { nodes: [video('Frieren-OP1', 720, 41_000_000)] } }] },
    { type: 'ED', sequence: null, slug: 'ED1-TV', group: { name: 'TV Version' }, song: { title: { romaji: 'bliss', native: null }, performances: [] },
      animethemeentries: [{ version: 1, episodes: '1', videos: { nodes: [video('Frieren-ED1-TV', 720, 41_000_000)] } }] },
  ],
};
