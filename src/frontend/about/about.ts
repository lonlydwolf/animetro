// About Animetro: Kodama, the name, the tagline and this version. Linked from the foot of My pass. (Credits are in
// docs/brand.md, not here.)
import { header } from '../shell/header.js';
import { $ } from '../shell/dom.js';
import { VERSION } from '../shell/version.js';

header();
$('#version').textContent = VERSION;
