import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const launcher = 'phonehub/PhoneHub.exe';
export const fileLimit = 25_000_000;

function parseRelease(data) {
  const release = JSON.parse(data);
  if (release.schema !== 1 || typeof release.version !== 'string' ||
      !/^\d+\.\d+\.\d+(?:-[a-z0-9]+(?:[.-][a-z0-9]+)*)?$/i.test(release.version) ||
      !Array.isArray(release.files)) throw new Error('Invalid PhoneHub Pages release manifest.');

  const paths = new Set();
  for (const file of release.files) {
    if (typeof file.path !== 'string' || !(file.path === launcher ||
        /^phonehub\/components\/[a-z0-9-]+(?:\.zip|\/(?:parts\.json|part-\d+\.bin))$/.test(file.path)) ||
        paths.has(file.path) || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > fileLimit ||
        typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256)) {
      throw new Error('Invalid PhoneHub Pages file: ' + file.path);
    }
    paths.add(file.path);
  }
  if (!paths.has(launcher) || paths.size < 2) throw new Error('The release must include the launcher and its components.');
  return release;
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, maxBuffer: fileLimit + 1024 });
}

function previousFromGit(root, version) {
  if (!existsSync(join(root, '.git'))) return null;
  const revisions = git(root, ['log', '--first-parent', '--diff-filter=AM', '--format=%H', '--', 'pages-assets.json']).toString().trim();
  for (const revision of revisions.split(/\r?\n/).filter(Boolean)) {
    const release = parseRelease(git(root, ['show', revision + ':pages-assets.json']));
    if (release.version !== version) return { release, revision };
  }
  return null;
}

export function selectReleases(root) {
  const current = parseRelease(readFileSync(join(root, 'pages-assets.json')));
  const savedPath = join(root, 'pages-previous.json');
  const saved = existsSync(savedPath) ? parseRelease(readFileSync(savedPath)) : null;
  const history = previousFromGit(root, current.version);
  const previous = history?.release ?? (saved?.version !== current.version ? saved : null);
  const files = new Map(current.files.map((file) => [file.path, file]));
  for (const file of previous?.files ?? []) {
    const path = file.path === launcher ? `phonehub/versions/${previous.version}/PhoneHub.exe` : file.path;
    const shared = files.get(path);
    if (shared) {
      if (shared.size !== file.size || shared.sha256 !== file.sha256) {
        throw new Error('Retained releases disagree on a shared file: ' + path);
      }
    } else {
      files.set(path, { ...file, path, original: file.path, revision: history?.revision });
    }
  }
  return { current, previous, files };
}

function matches(file, data) {
  return data.length === file.size && createHash('sha256').update(data).digest('hex') === file.sha256;
}

export function readAsset(root, file) {
  const path = join(root, 'public', file.path);
  if (existsSync(path)) {
    const data = readFileSync(path);
    if (matches(file, data)) return data;
  }
  if (file.revision) {
    const data = git(root, ['show', file.revision + ':public/' + file.original]);
    if (matches(file, data)) return data;
  }
  throw new Error('Pages file does not match its release manifest: ' + file.path);
}
