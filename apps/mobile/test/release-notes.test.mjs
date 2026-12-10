import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { releaseNotes } from '../scripts/release-notes.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const script = resolve(root, 'apps/mobile/scripts/release-notes.mjs');
const realChangelog = readFileSync(resolve(root, 'CHANGELOG.md'), 'utf8');

const CHANGELOG = `# Changelog

Intro.

## [Unreleased]

### Changed

- Something not released yet.

## [1.1.0] - 2026-02-01

Summary of 1.1.0.

### Antes de actualizar

- Back up first.

### Added

#### Group

- Feature A.


## [1.0.0] - 2026-01-01

### Added

- First release.

[Unreleased]: https://github.com/owner/repo/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/owner/repo/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/owner/repo/releases/tag/v1.0.0
`;

test('returns the section of the tag version without its heading', () => {
  assert.equal(
    releaseNotes(CHANGELOG, 'v1.1.0'),
    [
      'Summary of 1.1.0.',
      '',
      '### Antes de actualizar',
      '',
      '- Back up first.',
      '',
      '### Added',
      '',
      '#### Group',
      '',
      '- Feature A.',
      '',
    ].join('\n'),
  );
});

test('keeps the «Antes de actualizar» section of 0.4.0', () => {
  const notes = releaseNotes(realChangelog, 'v0.4.0');
  assert.ok(!notes.startsWith('## '), 'no heading');
  assert.ok(!notes.includes('## [0.3.0]'), 'stops at the next version');
  const before = notes.slice(
    notes.indexOf('### Antes de actualizar'),
    notes.indexOf('\n### ', notes.indexOf('### Antes de actualizar') + 1),
  );
  assert.ok(before.length > 0);
  const warnings = before.split('\n').filter((line) => line.startsWith('- '));
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /\*\*Un zip exportado con v0\.4\.0 no vuelve a una versión anterior\.\*\*/);
  assert.match(warnings[1], /\*\*Si desplegaste `main` con OIDC configurado antes de esta versión:\*\*/);
  // Same text as the CHANGELOG, untouched.
  for (const warning of warnings) assert.ok(realChangelog.includes(warning));
});

test('stops before the link definitions after the last section', () => {
  assert.equal(releaseNotes(CHANGELOG, 'v1.0.0'), '### Added\n\n- First release.\n');
});

test('fails when the changelog has no section for the version', () => {
  assert.throws(() => releaseNotes(CHANGELOG, 'v2.0.0'), {
    message: 'CHANGELOG.md has no section [2.0.0]',
  });
  // 0.4.0 matches neither 10.4.0 nor 0.4.0-rc.1.
  const lookalikes = '## [10.4.0] - 2026-01-01\n\n- Ten.\n\n## [0.4.0-rc.1]\n\n- Candidate.\n';
  assert.throws(() => releaseNotes(lookalikes, 'v0.4.0'), {
    message: 'CHANGELOG.md has no section [0.4.0]',
  });
});

test('fails when the section is empty', () => {
  const empty = '## [Unreleased]\n\n## [1.0.0] - 2026-01-01\n\n\n## [0.9.0]\n\n- Old.\n';
  assert.throws(() => releaseNotes(empty, 'v1.0.0'), {
    message: 'CHANGELOG.md section [1.0.0] is empty',
  });
  assert.throws(() => releaseNotes('## [1.0.0]\n\n[1.0.0]: https://example.com\n', 'v1.0.0'), /\[1\.0\.0\]/);
});

test('rejects tags that are not v<major>.<minor>.<patch>', () => {
  for (const tag of ['1.1.0', 'v1.1', 'v1.1.0-rc.1', 'vX.Y.Z', '']) {
    assert.throws(() => releaseNotes(CHANGELOG, tag), {
      message: `Not a v<major>.<minor>.<patch> tag: ${tag}`,
    });
  }
});

test('rewrites relative links to the tag blob when a repository is given', () => {
  const changelog = [
    '## [1.2.0]',
    '',
    '- See the [guide](docs/self-hosting.md#copia-del-volumen-data) and [readme](README.md).',
    '- Keep [site](https://example.com/a), [mail](mailto:a@example.com), [anchor](#added) and [root](/docs).',
    '',
  ].join('\n');
  assert.equal(
    releaseNotes(changelog, 'v1.2.0', { repository: 'owner/repo' }),
    [
      '- See the [guide](https://github.com/owner/repo/blob/v1.2.0/docs/self-hosting.md#copia-del-volumen-data) and [readme](https://github.com/owner/repo/blob/v1.2.0/README.md).',
      '- Keep [site](https://example.com/a), [mail](mailto:a@example.com), [anchor](#added) and [root](/docs).',
      '',
    ].join('\n'),
  );
  // Without a repository nothing changes.
  assert.equal(releaseNotes(changelog, 'v1.2.0'), `${changelog.split('\n').slice(2).join('\n').trimEnd()}\n`);
});

function cli(tag, env) {
  const { GITHUB_REPOSITORY: _, ...rest } = process.env;
  return spawnSync(process.execPath, [script, tag], {
    cwd: dirname(script),
    encoding: 'utf8',
    env: { ...rest, ...env },
  });
}

test('cli prints the notes of the tag', () => {
  const result = cli('v0.4.0', { GITHUB_REPOSITORY: 'alvarotloc/ikrive' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout, releaseNotes(realChangelog, 'v0.4.0', { repository: 'alvarotloc/ikrive' }));
  assert.match(
    result.stdout,
    /\]\(https:\/\/github\.com\/alvarotloc\/ikrive\/blob\/v0\.4\.0\/docs\/self-hosting\.md#copia-del-volumen-data\)/,
  );
  // Without GITHUB_REPOSITORY the links stay relative.
  const local = cli('v0.4.0', {});
  assert.equal(local.status, 0, local.stderr);
  assert.equal(local.stdout, releaseNotes(realChangelog, 'v0.4.0'));
});

test('cli prints a GitHub error and nothing on stdout when the section is missing', () => {
  const result = cli('v0.0.1', {});
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '::error::CHANGELOG.md has no section [0.0.1]\n');
});
