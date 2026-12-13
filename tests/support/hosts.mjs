// Every host Animetro's pages may contact (the same ones their Content-Security-Policy allows, plus AniList's site for
// the login), and the service it belongs to. The guard refuses every other host. tests/harness/guard.test.mjs checks this
// list against the CSP.
const HOSTS = {
  'graphql.anilist.co': 'anilist',
  'anilist.co': 'anilist-site', // the login page
  's4.anilist.co': 'images',
  'img1.ak.crunchyroll.com': 'images',
  'media.kitsu.app': 'images',
  'media.kitsu.io': 'images',
  'i.ytimg.com': 'images',
  'kitsu.io': 'kitsu',
  'api.simkl.com': 'simkl',
  'graphql.animethemes.moe': 'animethemes',
  'a.animethemes.moe': 'media',
  'v.animethemes.moe': 'media',
  'fonts.googleapis.com': 'fonts',
  'fonts.gstatic.com': 'fonts',
  'www.youtube-nocookie.com': 'youtube',
};
export const KNOWN_HOSTS = Object.keys(HOSTS);
export const serviceFor = host => (Object.hasOwn(HOSTS, host.toLowerCase()) ? HOSTS[host.toLowerCase()] : undefined);
