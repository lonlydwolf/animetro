// Kodama, the stationmaster, where docs/brand.md places her: as drawn (never recoloured, mirrored or filtered), from the
// supplied 1x and 2x pictures, and always beside real text that says the same, so her picture has no alt text.
// Never on an error, account or sign-in screen, not even while one loads: tests/e2e/kodama.spec.mjs checks those.

export type Pose = 'beckon' | 'nap' | 'point';
// the sizes the pictures were drawn for (the share cards draw point at 540 themselves)
interface Sizes { beckon: 144 | 256; nap: 256; point: 200 }
type Size<P extends Pose> = Sizes[P];

/** Her picture, `size` CSS pixels square. */
export const kodama = <P extends Pose>(pose: P, size: Size<P>, extra = ''): string =>
  `<img class="kodama${extra ? ` ${extra}` : ''}" src="img/brand/kodama-${pose}-${size}.png" srcset="img/brand/kodama-${pose}-${size}@2x.png 2x" width="${size}" height="${size}" alt="" draggable="false">`;

/** An empty journey or collection, after AniList answered that there is nothing: Kodama napping, a heading, a line and where to go. */
export const emptyState = (heading: string, text: string, action: readonly [href: string, label: string] = ['search.html', 'Discover anime →']): string => `
  <div class="kodama-empty">
    ${kodama('nap', 256)}
    <h2>${heading}</h2>
    <p>${text}</p>
    <a class="btn" href="${action[0]}">${action[1]}</a>
  </div>`;
