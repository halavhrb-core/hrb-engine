import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyReleaseIdentity } from './verify-release-identity.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'hrb-release-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  let dir = join(root, 'candidate');
  mkdirSync(dir);
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Test fixture');
  writeFileSync(join(dir, 'source.js'), 'export const value = 1;\n');
  mkdirSync(join(dir, 'dist'));
  writeFileSync(join(dir, 'dist/index.js'), 'generated bundle');
  git('add', '.');
  git('commit', '-qm', 'synthetic fixture');
  const sha = git('rev-parse', 'HEAD');
  renameSync(dir, join(root, sha));
  dir = join(root, sha);
  return { root, dir, sha, git };
}

test('accepts clean release and current symlink with matching bundle', t => {
  const f = fixture(t);
  symlinkSync(f.dir, join(f.root, 'current'));
  const hash = createHash('sha256').update('generated bundle').digest('hex');
  assert.deepEqual(verifyReleaseIdentity(join(f.root, 'current'), f.sha, hash), {
    actualSha: f.sha, sourceClean: true, bundleVerified: true,
  });
});
test('rejects a release renamed to a different commit even if the name matches expected', t => {
  const f = fixture(t);
  const wrong = 'a'.repeat(40);
  const destination = join(f.root, wrong);
  renameSync(f.dir, destination);
  assert.throws(() => verifyReleaseIdentity(destination, wrong), /GIT_SHA_MISMATCH/);
  assert.throws(() => verifyReleaseIdentity(destination, f.sha), /DIRECTORY_SHA_MISMATCH/);
});
test('rejects tracked source edits', t => {
  const f = fixture(t);
  writeFileSync(join(f.dir, 'source.js'), 'changed');
  assert.throws(() => verifyReleaseIdentity(f.dir, f.sha), /SOURCE_DIRTY/);
});
test('rejects staged source edits', t => {
  const f = fixture(t);
  writeFileSync(join(f.dir, 'source.js'), 'changed');
  f.git('add', 'source.js');
  assert.throws(() => verifyReleaseIdentity(f.dir, f.sha), /SOURCE_DIRTY/);
});
test('rejects untracked runtime source', t => {
  const f = fixture(t);
  writeFileSync(join(f.dir, 'router.js'), 'untracked');
  assert.throws(() => verifyReleaseIdentity(f.dir, f.sha), /SOURCE_DIRTY/);
});
test('allows generated output but verifies its expected digest', t => {
  const f = fixture(t);
  mkdirSync(join(f.dir, 'artifacts'));
  writeFileSync(join(f.dir, 'artifacts/report.json'), '{}');
  writeFileSync(join(f.dir, 'dist/index.js'), 'rebuilt');
  assert.equal(verifyReleaseIdentity(f.dir, f.sha).sourceClean, true);
  assert.throws(() => verifyReleaseIdentity(f.dir, f.sha, '0'.repeat(64)), /BUNDLE_MISMATCH/);
});
test('fails closed for malformed expectations and missing repository', t => {
  const f = fixture(t);
  assert.throws(() => verifyReleaseIdentity(f.dir, 'short'), /INVALID_EXPECTED_SHA/);
  assert.throws(() => verifyReleaseIdentity(f.dir, f.sha, 'short'), /INVALID_BUNDLE_SHA256/);
  assert.throws(() => verifyReleaseIdentity(f.root, f.sha));
});
test('rejects a nested directory that inherits a parent Git repository', t => {
  const f = fixture(t);
  const nested = join(f.dir, f.sha);
  mkdirSync(nested);
  assert.throws(() => verifyReleaseIdentity(nested, f.sha), /NOT_REPOSITORY_ROOT/);
});
