// Where the account is kept: your login token or username, client ID and one-time login state, and a copy of
// your profile (localStorage), with a note per tab that this tab has asked for it (sessionStorage): see identity.ts.
export const KEY = { token: 'animetro.token', client: 'animetro.client', user: 'animetro.user', me: 'animetro.me', state: 'animetro.loginState' } as const;
