// Notes of the GitHub Release of a tag: its section of CHANGELOG.md.
// Usage: node apps/mobile/scripts/release-notes.mjs v1.2.3 → prints the [1.2.3] section (docs/mobile.md).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TAG = /^v(\d+\.\d+\.\d+)$/;
const LINK_DEFINITION = /^\[[^\]]+\]:\s*\S+/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Notes of the release of `tag` from the text of the CHANGELOG: the lines under `## [X.Y.Z]`, up to the next
 * `## ` heading or the link definitions at the end. With `repository` (`owner/repo`), relative links point to
 * the file at the tag on GitHub. Throws if the tag is not v<major>.<minor>.<patch> or the section is missing or empty.
 */
export function releaseNotes(changelog, tag, { repository } = {}) {
  const match = TAG.exec(tag);
  if (!match) throw new Error(`Not a v<major>.<minor>.<patch> tag: ${tag}`);
  const version = match[1];
  const heading = new RegExp(`^## \\[${escapeRegExp(version)}\\](\\s|$)`);

  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => heading.test(line));
  if (start === -1) throw new Error(`CHANGELOG.md has no section [${version}]`);

  const section = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ') || LINK_DEFINITION.test(line)) break;
    section.push(line);
  }
  while (section.length > 0 && section[0].trim() === '') section.shift();
  while (section.length > 0 && section.at(-1).trim() === '') section.pop();
  if (section.length === 0) throw new Error(`CHANGELOG.md section [${version}] is empty`);

  const notes = `${section.join('\n')}\n`;
  if (!repository) return notes;
  return notes.replace(/\]\(([^)\s]+)\)/g, (link, target) =>
    target.startsWith('#') || target.startsWith('/') || SCHEME.test(target)
      ? link
      : `](https://github.com/${repository}/blob/${tag}/${target})`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const changelog = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../../CHANGELOG.md'),
      'utf8',
    );
    const notes = releaseNotes(changelog, process.argv[2] ?? '', {
      repository: process.env.GITHUB_REPOSITORY || undefined,
    });
    process.stdout.write(notes);
  } catch (error) {
    console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
