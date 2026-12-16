// Switches backup sync on for the modules a Node test imports after this one (see backup-sync.mjs).
import { register } from 'node:module';

register('./backup-sync.mjs', import.meta.url);
