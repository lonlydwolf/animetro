// Real public answers as fixtures. Nothing records by itself: `npm run test:live -- … --record` keeps what its own
// read-only questions got, and importAnswer() takes a JSON answer saved some other way. Only questions known to be about
// shows are kept or sent: anything else might be about a person, and is refused. A test opts in with
// world.recordings = load('<folder>').
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getNamedType, isCompositeType, parse, TypeInfo, validate, visit, visitWithTypeInfo } from 'graphql';
import { serviceFor } from './hosts.mjs';
import { carriesSecret, redactJson, redactUrl } from './redact.mjs';
import { schema as anilist } from './services/anilist.mjs';
import { schema as animethemes } from './services/animethemes.mjs';
import { recordingKey } from './world.mjs';

// The types whose fields are the same whoever asks and about nobody's account. A type that isn't here is refused.
const PUBLIC = {
  anilist: { schema: anilist, types: 'Query Page PageInfo Media MediaTitle CoverImage MediaTag FuzzyDate Studio StudioConnection MediaTrailer AiringSchedule AiringScheduleConnection MediaRank ExternalLink StreamingEpisode ScoreDistribution MediaStats Name Image Character CharacterEdge CharacterConnection Staff Recommendation RecommendationConnection MediaEdge MediaConnection'.split(' ') },
  animethemes: { schema: animethemes, types: Object.keys(animethemes.getTypeMap()) },
};
const KITSU = /^\/api\/edge\/(mappings|anime\/\d+\/episodes)$/;
const KEEP_HEADERS = ['content-type', 'x-ratelimit-limit', 'x-ratelimit-remaining'];

/** Why a request may not be recorded or sent by the live check, or null: it writes, carries a secret, or isn't known to be public. */
export function refusal({ service, url, query, variables = {} }) {
  const at = new URL(url);
  if (serviceFor(at.hostname) !== service) return `${at.hostname} isn't ${service}`;
  if (carriesSecret(url, query, variables)) return 'it carries a token, a code or an email address, or names one';
  if (service === 'kitsu') return query === undefined && KITSU.test(at.pathname) && [null, 'item'].includes(at.searchParams.get('include')) ? null : `${at.pathname} isn't one of the Kitsu addresses known to be public`;
  if (!Object.hasOwn(PUBLIC, service)) return `${service}'s answers are somebody's, or not known to be public`;
  const { schema, types } = PUBLIC[service];
  let doc;
  try { doc = parse(query ?? ''); } catch (e) { return `it isn't a GraphQL query (${e.message})`; }
  const write = doc.definitions.find(d => d.kind === 'OperationDefinition' && d.operation !== 'query');
  if (write) return `it is a ${write.operation}`;
  const [unknown] = validate(schema, doc);
  if (unknown) return `it isn't known to be public: ${unknown.message}`;
  let why = null;
  const info = new TypeInfo(schema);
  visit(doc, visitWithTypeInfo(info, { Field(n) { const type = getNamedType(info.getType()); if (isCompositeType(type) && !type.name.startsWith('__') && !types.includes(type.name)) why ??= `${n.name.value} is about a person`; } }));
  return why;
}

/** A recording of one exchange, cleaned: { key, service, method, url, query?, variables?, reply }. Throws if it may not be kept. */
export function importAnswer({ service, method = 'GET', url, query, variables = {}, status = 200, headers = {}, body }) {
  const why = refusal({ service, url, query, variables });
  if (why) throw new Error(`Not recorded: ${why}.`);
  return {
    key: recordingKey({ method, url: new URL(url), body: query ? JSON.stringify({ query, variables }) : '' }), service, method, url: redactUrl(url), ...(query && { query, variables }),
    reply: { status, headers: Object.fromEntries(Object.entries(headers).filter(([h]) => KEEP_HEADERS.includes(h.toLowerCase()))), body: JSON.stringify(redactJson(typeof body === 'string' ? JSON.parse(body) : body)) },
  };
}
export function save(folder, recording) {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${recording.service}-${recording.key}.json`);
  writeFileSync(file, `${JSON.stringify(recording, null, 2)}\n`);
  return file;
}
/** The recordings in a folder (or one file). One that may not be kept, or whose request was edited since, is refused. */
export function load(path) {
  const files = statSync(path).isDirectory() ? readdirSync(path).filter(f => f.endsWith('.json')).sort().map(f => join(path, f)) : [path];
  return files.map(f => {
    const r = JSON.parse(readFileSync(f, 'utf8')), why = refusal(r);
    if (why) throw new Error(`${f} can't be used: ${why}.`);
    if (r.key !== recordingKey({ method: r.method, url: new URL(r.url), body: r.query ? JSON.stringify({ query: r.query, variables: r.variables }) : '' })) throw new Error(`${f} answers another request than its key says: record it again.`);
    return r;
  });
}
