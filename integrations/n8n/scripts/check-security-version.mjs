import { pathToFileURL } from 'node:url';

// Only the verified 2.x patched release lines; unknown majors and prereleases fail closed.
export function isPatched2x(version) {
  const m = /^(2)\.(\d+)\.(\d+)$/.exec(version);
  if (!m) return false;
  const minor = Number(m[2]), patch = Number(m[3]);
  return minor > 42 || (minor === 42 && patch >= 1) || (minor === 41 && patch >= 4);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const patched = isPatched2x(process.argv[2] ?? '');
  console.log(patched ? 'N8N_SECURITY_VERSION=PASS' : 'N8N_SECURITY_VERSION=BLOCKED_OR_UNKNOWN');
  process.exitCode = patched ? 0 : 1;
}
