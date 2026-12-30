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
  'graphql.animethemes.moe': 'animethemes',
  'a.animethemes.moe': 'media',
  'v.animethemes.moe': 'media',
  'www.youtube-nocookie.com': 'youtube',
};
// Only the Mac app itself asks these (macos/Animetro.swift); the pages may not, so they aren't in the policy or in KNOWN_HOSTS.
const APP_HOSTS = { 'api.github.com': 'github' };
export const KNOWN_HOSTS = Object.keys(HOSTS);
const ALL = { ...HOSTS, ...APP_HOSTS };
export const serviceFor = host => (Object.hasOwn(ALL, host.toLowerCase()) ? ALL[host.toLowerCase()] : undefined);
