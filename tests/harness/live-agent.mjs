// One of several agents asking at once, for live.test.mjs: node live-agent.mjs <port> <state folder> <requests>
import { LiveClient } from '../live/client.mjs';

const [port, state, n] = process.argv.slice(2);
const client = new LiveClient({ service: 'anilist', budget: +n, state, gap: 60, locate: () => `http://127.0.0.1:${port}/` });
for (let i = 0; i < +n; i++) await client.ask({ url: 'https://graphql.anilist.co/', query: '{ Media(id: 1) { id } }' });
