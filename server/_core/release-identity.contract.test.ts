import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const release = readFileSync(resolve(__dirname, './release.ts'), 'utf8');

describe('HRB production release identity contract', () => {
  it('prefers the running production artifact SHA over mutable environment metadata', () => {
    expect(release).toContain('const environmentCommit = normalizeSha(readEnv("HRB_RELEASE_COMMIT") ?? readEnv("GIT_COMMIT_SHA"));');
    expect(release).toContain('const artifactCommit = readArtifactCommit();');
    expect(release).toContain('process.env.NODE_ENV === "production"');
    expect(release).toContain('? artifactCommit ?? environmentCommit');
    expect(release).toContain(': environmentCommit ?? artifactCommit');
    expect(release).not.toContain('normalizeSha(readEnv("HRB_RELEASE_COMMIT") ?? readEnv("GIT_COMMIT_SHA")) ?? readArtifactCommit()');
  });

  it('derives the production artifact SHA from the release directory and still fails readiness closed on mismatch', () => {
    expect(release).toContain('const releaseDirectory = path.resolve(import.meta.dirname, "..");');
    expect(release).toContain('return normalizeSha(path.basename(releaseDirectory));');
    expect(release).toContain('const canonicalAligned = Boolean(commit && canonicalHead && commit === canonicalHead);');
    expect(release).toContain('running artifact does not match canonical remote head');
  });

  it('keeps the public version and readiness surfaces bound to the same release identity', () => {
    expect(release).toContain('function respondVersion(res: Response)');
    expect(release).toContain('const identity = releaseIdentity();');
    expect(release).toContain('app.get(["/version", "/api/version"]');
    expect(release).toContain('app.get("/ready"');
    expect(release).toContain('checkReleaseIdentity(release)');
  });
});
