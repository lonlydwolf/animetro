// The Mac app's updates as screens see them: is there a newer release, and what is in it. Animetro only says so; it never
// downloads or replaces anything itself.
export { checkNow, checkQuietly, knownUpdate } from './check.js';
export { dmgOf, noteLines, pageOf, type Release } from './release.js';
export { canBeOutdated } from '../../platform/latest-release.js';
