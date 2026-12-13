// A throwaway certificate for the guard's HTTPS side, made when a run first needs it and kept only in memory. Nothing
// trusts it but the test browsers, which are told to accept any certificate. openssl ships with macOS and the CI images.
// It writes to files, removed at once: on Linux it can't open /dev/stdout, which Node makes a socket.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let made;
export function certificate() {
  if (made) return made;
  const dir = mkdtempSync(join(tmpdir(), 'animetro-certificate-')), key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem');
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '2', '-subj', '/CN=Animetro test guard', '-keyout', key, '-out', cert], { encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] });
    made = { key: readFileSync(key, 'utf8'), cert: readFileSync(cert, 'utf8') };
  } catch (e) { throw new Error(`The test guard couldn't make its certificate with the openssl command (${e.code ?? e.message}).`, { cause: e }); } finally { rmSync(dir, { recursive: true, force: true }); }
  return made;
}
