// Backup sync is paused. This is its one switch: while it's false, nothing in this feature talks to Simkl (no login,
// no read, no renewal, no write), screens don't offer it, and someone who set it up before can only make this browser
// forget their Simkl details. No setting, address or stored key turns it on. To bring it back, set it to true here.
// The tests switch it on by swapping this file's answer in their own copy (tests/support/backup-sync.mjs).
export const BACKUP_SYNC: boolean = false;
