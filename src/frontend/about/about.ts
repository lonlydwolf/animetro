// About Animetro: its icon, the name, the tagline and this version. Linked from the foot of My pass.
import { header } from '../shell/header.js';
import { packFile } from '../brand/kodama.js';
import { $ } from '../shell/dom.js';
import { VERSION } from '../shell/version.js';

header();
$<HTMLImageElement>('.about-icon').src = packFile('icon-macos.svg');
$('#version').textContent = VERSION;
