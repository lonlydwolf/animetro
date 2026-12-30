// About Animetro: its icon, the name, the tagline, this version and, in the Mac app, a look for a newer one. Linked from the foot of My pass.
import { header } from '../shell/header.js';
import { packFile } from '../brand/kodama.js';
import { $ } from '../shell/dom.js';
import { VERSION } from '../shell/version.js';
import { updateButton } from '../updates/updates.js';

header();
$<HTMLImageElement>('.about-icon').src = packFile('icon-macos.svg');
$('#version').textContent = VERSION;
updateButton($('.about-card'));
