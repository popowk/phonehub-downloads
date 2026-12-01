import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const source = join(root, 'public');
const output = join(root, 'dist');
const launcher = 'phonehub/PhoneHub.exe';
const componentRoot = join(source, 'phonehub', 'components');
const fileLimit = 25_000_000;
const packageLimit = 1_024_000_000;
const manifest = JSON.parse(readFileSync(join(root, 'pages-assets.json'), 'utf8'));

if (manifest.schema !== 1 || typeof manifest.version !== 'string' || !Array.isArray(manifest.files)) {
  throw new Error('Invalid pages-assets.json. Generate it with the PhoneHub Pages release.');
}

const files = new Set();
for (const file of manifest.files) {
  if (typeof file.path !== 'string' || !(file.path === launcher ||
      /^phonehub\/components\/[a-z0-9-]+(?:\.zip|\/(?:parts\.json|part-\d+\.bin))$/.test(file.path)) ||
      files.has(file.path) || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > fileLimit ||
      typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256)) {
    throw new Error('Invalid file entry in pages-assets.json: ' + file.path);
  }
  const data = readFileSync(join(source, file.path));
  const digest = createHash('sha256').update(data).digest('hex');
  if (data.length !== file.size || digest !== file.sha256) {
    throw new Error('Pages file does not match the release manifest: ' + file.path);
  }
  files.add(file.path);
}
if (!files.has(launcher) || files.size < 2) {
  throw new Error('The Pages release manifest must include the launcher and its public components.');
}

if (dirname(output) !== root) throw new Error('Invalid Pages output directory.');
rmSync(output, { recursive: true, force: true });
cpSync(source, output, {
  recursive: true,
  filter: (path) => path !== componentRoot && path !== join(source, launcher)
});
for (const file of files) {
  const target = join(output, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(source, file), target);
}

let count = 0;
let bytes = 0;
for (const entry of readdirSync(output, { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory()) continue;
  const size = statSync(join(entry.parentPath, entry.name)).size;
  if (size > fileLimit) throw new Error('ESA file size limit exceeded: ' + entry.name);
  count++;
  bytes += size;
}
if (count > 2_000 || bytes > packageLimit) throw new Error('ESA Pages package limit exceeded.');
console.log(`Staged PhoneHub ${manifest.version}: ${count} files, ${bytes} bytes.`);
