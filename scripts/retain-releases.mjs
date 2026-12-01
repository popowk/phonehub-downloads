import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAsset, selectReleases } from './releases.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const source = join(root, 'public');
const { current, previous, files } = selectReleases(root);

for (const file of files.values()) readAsset(root, file);
for (const file of files.values()) {
  if (!file.original) continue;
  const target = join(source, file.path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, readAsset(root, file));
}
if (previous) {
  writeFileSync(join(root, 'pages-previous.json'), JSON.stringify(previous, null, 2) + '\n');
}

let removed = 0;
for (const directory of ['components', 'versions']) {
  const path = join(source, 'phonehub', directory);
  if (!existsSync(path)) continue;
  for (const entry of readdirSync(path, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const asset = join(entry.parentPath, entry.name);
    if (files.has(relative(source, asset).split(sep).join('/'))) continue;
    rmSync(asset);
    removed++;
  }
}
const versions = [current.version, previous?.version].filter(Boolean).join(', ');
console.log(`Retained PhoneHub ${versions}; removed ${removed} obsolete assets.`);
