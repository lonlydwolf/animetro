// Where the account is kept: your login token or username, client ID and one-time login state (localStorage), and a
// per-tab copy of your profile (sessionStorage) so each page doesn't spend a request asking "who am I?".
export const KEY = { token: 'animetro.token', client: 'animetro.client', user: 'animetro.user', me: 'animetro.me', state: 'animetro.loginState' } as const;
