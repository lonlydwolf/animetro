// The sync feature as screens see it: backup sync's switch, your Simkl client ID and login, what a backup would change,
// and sending it. Nothing here runs on its own: only when you press a button. Screens import this file only.
export { syncOn, setSyncOn, simklClient, setSimklClient, simklConnected, simklDisconnect } from './settings.js';
export { startLogin, waitForLogin, type DeviceCode } from './login.js';
export { backupList } from './list.js';
export { simklLibrary, send } from './simkl.js';
export { plan, requests, SIMKL_LABEL, type Change, type LibraryRow, type SimklStatus, type SyncEntry, type SyncPlan } from './plan.js';
