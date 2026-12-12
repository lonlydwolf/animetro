// A throwaway certificate for the guard's HTTPS side, made when a run first needs it and kept only in memory. Nothing
// trusts it but the test browsers, which are told to accept any certificate. openssl ships with macOS and the CI images.
import { execFileSync } from 'node:child_process';

let made;
export function certificate() {
  if (made) return made;
  let pem;
  try {
    pem = execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '2', '-subj', '/CN=Animetro test guard', '-keyout', '/dev/stdout', '-out', '/dev/stdout'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) { throw new Error(`The test guard needs the openssl command to make its certificate (${e.code ?? e.message}).`, { cause: e }); }
  const part = name => pem.match(new RegExp(`-----BEGIN ${name}-----[\\s\\S]+?-----END ${name}-----`))?.[0];
  made = { key: part('PRIVATE KEY') ?? part('RSA PRIVATE KEY'), cert: part('CERTIFICATE') };
  if (!made.key || !made.cert) throw new Error("openssl didn't give the test guard a certificate.");
  return made;
}
