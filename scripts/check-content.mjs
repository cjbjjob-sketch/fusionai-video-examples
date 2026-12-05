import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import assert from 'node:assert/strict';
const root = resolve(import.meta.dirname, '..'), files = [];
async function walk(dir) { for (const e of await readdir(dir, { withFileTypes: true })) { if (['.git','node_modules','outputs'].includes(e.name)) continue; const file = resolve(dir, e.name); if (e.isDirectory()) await walk(file); else files.push(file); } }
await walk(root);
for (const file of files) {
  const text = await readFile(file, 'utf8');
  if (/GOCSPX-[A-Za-z0-9_-]+|(?:AKIA|LTAI)[A-Za-z0-9]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{20,}|sk-fusion-[A-Za-z0-9_-]{16,}/.test(text)) throw new Error('Possible credential: ' + relative(root, file));
  if (/[?&](?:Signature|x-oss-signature|X-Amz-Signature)=/i.test(text)) throw new Error('Possible signed asset URL: ' + relative(root, file));
  if (file.endsWith('.json')) JSON.parse(text);
  if (!file.endsWith('.md')) continue;
  for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
    const link = match[1].split('#')[0]; if (!link || /^[a-z]+:/i.test(link)) continue;
    const target = resolve(dirname(file), decodeURIComponent(link));
    assert.ok(!relative(root, target).startsWith('..'), 'Link escapes repository');
    assert.ok(await stat(target).catch(() => false), `Broken link ${link} in ${relative(root, file)}`);
  }
}
const evidence = JSON.parse(await readFile(resolve(root, 'examples/fashion-image-to-video/evidence.json'), 'utf8'));
assert.equal(evidence.received.durationSeconds, 5); assert.equal(evidence.received.width, 720); assert.equal(evidence.received.height, 1280);
assert.ok(Object.values(evidence.media).every(url => new URL(url).hostname === 'www.fusionai.tv'));
assert.ok(evidence.limits.length >= 4);
console.log(`Checked ${files.length} files: JSON, local Markdown links, credential patterns and historical evidence.`);
