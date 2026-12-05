import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { apiRequest, apiBase, validateRequest, retryDelay, submit, loadRecord, status, wait, download } from '../src/video.mjs';

const request = { model: 'video-fixture', mode: 'image_to_video', prompt: 'An adult model shifts her weight gently.', quality: '1K', seconds: 5, aspect_ratio: '9:16', audio: false, reference_images: ['https://www.example.com/reference.webp'] };
const op = { qualities: ['1K'], durations: [5, 10], defaultQuality: '1K', defaultDuration: 5, aspectRatios: ['9:16'], defaultRatio: '9:16', minImages: 1, maxImages: 1, supportsAudio: false };
const model = { id: request.model, protocol: 'video-async', capabilities: { operations: { image_to_video: op } } };
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });
const task = (state = 'queued', extra = {}) => ({ id: 'vid_fixture', status: state, model: request.model, ...extra });
async function fixture(t, submitResponse = () => json(task(), 202)) {
  const dir = await mkdtemp(join(tmpdir(), 'fusionai-video-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'task.json');
  const calls = [];
  const options = { key: 'local-fixture-key', confirmPaid: true, fetchImpl: async (url, init) => {
    calls.push({ url, ...init });
    return url.endsWith('/v1/models') ? json({ data: [model] }) : submitResponse(url, init);
  } };
  return { dir, file, calls, options };
}

test('CLI offline preview requires no key or network and does not write a record', () => {
  const r = spawnSync(process.execPath, ['scripts/fusionai-video.mjs', 'submit', '--request', 'examples/fashion-image-to-video/request.json', '--dry-run'], { cwd: new URL('..', import.meta.url), env: { ...process.env, FUSIONAI_API_KEY: '', FUSIONAI_API_BASE_URL: '' }, encoding: 'utf8' });
  // Empty override is an invalid base, not a reason to silently send to a different host.
  assert.equal(r.status, 1);
  const env = { ...process.env }; delete env.FUSIONAI_API_KEY; delete env.FUSIONAI_API_BASE_URL;
  const ok = spawnSync(process.execPath, ['scripts/fusionai-video.mjs', 'submit', '--request', 'examples/fashion-image-to-video/request.json', '--dry-run'], { cwd: new URL('..', import.meta.url), env, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr); assert.equal(JSON.parse(ok.stdout).offline, true);
});
test('reject unknown parameters and unsafe URLs', () => {
  assert.throws(() => validateRequest({ ...request, seed: 1 }), /Unsupported/);
  for (const image of ['http://example.com/a.png', 'https://127.0.0.1/a.png', 'https://localhost/a.png', 'https://u:p@example.com/a.png', 'https://example.com:8443/a.png']) {
    assert.throws(() => validateRequest({ ...request, reference_images: [image] }), /HTTPS/);
  }
  assert.throws(() => apiBase('https://www.fusionai.tv/v1'), /origin/);
});
test('validate capabilities, duration, ratio, audio, reference count and prompt policy', () => {
  assert.equal(validateRequest(request, model).seconds, 5);
  for (const change of [{ seconds: 6 }, { seconds: '5' }, { quality: '4K' }, { aspect_ratio: '1:1' }, { audio: true }, { audio: 'false' }, { reference_images: [] }]) {
    assert.throws(() => validateRequest({ ...request, ...change }, model));
  }
  assert.throws(() => validateRequest(request, { ...model, protocol: 'openai-images' }));
  const strict = structuredClone(model); strict.capabilities.operations.image_to_video.promptLengthPolicy = { enforcement: 'hard', chineseCharacters: 2, englishWords: 2 };
  assert.throws(() => validateRequest(request, strict), /language-specific/);
});
test('API errors redact key and signed URL queries', async () => {
  await assert.rejects(apiRequest('/v1/models', { key: 'local-fixture-key', fetchImpl: async () => json({ error: { type: 'fixture', message: 'local-fixture-key Bearer secret https://example.com/a?fixture_token=private' } }, 401) }), error => !/private|local-fixture-key|Bearer secret/.test(error.message) && error.status === 401);
});
test('missing API key prevents any network call', async () => {
  await assert.rejects(apiRequest('/v1/models', { fetchImpl: () => assert.fail('network') }), /FUSIONAI_API_KEY/);
});
test('Retry-After supports seconds and dates without shortening long backoff', () => {
  assert.equal(retryDelay('120'), 120000);
  assert.equal(retryDelay('Thu, 01 Jan 1970 00:02:00 GMT', 10000, 0), 120000);
  assert.equal(retryDelay('invalid'), 10000);
});
test('submission saves intent before one POST, records receipt and uses idempotency', async t => {
  const f = await fixture(t, async (url, init) => {
    const intent = await loadRecord(f.file);
    assert.equal(intent.state, 'submitting');
    assert.equal(init.headers['Idempotency-Key'], intent.idempotencyKey);
    assert.equal(init.redirect, 'error');
    return json(task(), 202, { 'x-request-id': 'req_fixture', 'retry-after': '20' });
  });
  const record = await submit(request, f.file, f.options);
  assert.equal(record.task.id, 'vid_fixture'); assert.equal(record.requestId, 'req_fixture');
  assert.equal(record.retryAfterMs, 20000); assert.equal(f.calls.filter(c => c.method === 'POST').length, 1);
  await assert.rejects(submit(request, f.file, f.options), { code: 'EEXIST' });
  assert.equal(f.calls.filter(c => c.method === 'POST').length, 1);
});
test('billable submission requires explicit confirmation', async t => {
  const f = await fixture(t);
  await assert.rejects(submit(request, f.file, { ...f.options, confirmPaid: false }), /confirm-paid/); assert.equal(f.calls.length, 0);
});
test('missing model prevents record creation and billable request', async t => {
  const f = await fixture(t);
  await assert.rejects(submit({ ...request, model: 'missing' }, f.file, f.options), /absent/);
  assert.equal(f.calls.filter(c => c.method === 'POST').length, 0); assert.deepEqual(await readdir(f.dir), []);
});
test('POST transport failure never retries and retains unknown submission', async t => {
  const f = await fixture(t, () => { throw new Error('network'); });
  await assert.rejects(submit(request, f.file, f.options), /outcome may be unknown/);
  assert.equal((await loadRecord(f.file)).state, 'submission-unknown');
  assert.equal(f.calls.filter(c => c.method === 'POST').length, 1);
  await assert.rejects(status(f.file, f.options), /No acknowledged task/);
});
test('unreadable or malformed POST receipt does not trigger another generation', async t => {
  for (const response of [() => new Response('<html>Error</html>', { status: 502 }), () => json({ status: 'queued' }, 202)]) {
    const f = await fixture(t, response);
    await assert.rejects(submit(request, f.file, f.options));
    assert.equal((await loadRecord(f.file)).state, 'submission-unknown'); assert.equal(f.calls.filter(c => c.method === 'POST').length, 1);
  }
});
test('explicit 409 rejection is recorded without retry', async t => {
  const f = await fixture(t, () => json({ error: { type: 'idempotency_conflict', message: 'Conflict' } }, 409));
  await assert.rejects(submit(request, f.file, f.options), error => error.status === 409);
  assert.equal((await loadRecord(f.file)).state, 'rejected'); assert.equal(f.calls.length, 2);
});
test('task polling uses recorded origin, accepts HTTP 202 and never POSTs', async t => {
  const f = await fixture(t); await submit(request, f.file, f.options);
  const calls = [];
  const record = await status(f.file, { ...f.options, base: 'https://different.example.com', fetchImpl: async (url, init) => {
    calls.push({ url, init }); return json(task('processing'), 202);
  } });
  assert.equal(record.state, 'processing'); assert.equal(calls[0].url, 'https://www.fusionai.tv/v1/videos/vid_fixture'); assert.equal(calls[0].init.method, 'GET');
});
test('task ID mismatch does not overwrite original response', async t => {
  const f = await fixture(t); await submit(request, f.file, f.options);
  await assert.rejects(status(f.file, { ...f.options, fetchImpl: async () => json({ ...task(), id: 'wrong' }) }), /Unrecognized/);
  assert.equal((await loadRecord(f.file)).task.id, 'vid_fixture');
});
test('modified record cannot be used', async t => {
  const f = await fixture(t); await submit(request, f.file, f.options);
  const j = await loadRecord(f.file); j.request.prompt = 'Changed'; await writeFile(f.file, JSON.stringify(j));
  await assert.rejects(loadRecord(f.file), /changed/);
});
test('wait respects Retry-After on GET 429 and resumes to completion', async t => {
  const f = await fixture(t); await submit(request, f.file, f.options);
  let time = 0, n = 0; const sleeps = [];
  const result = await wait(f.file, { ...f.options, timeoutMs: 60000, now: () => time, sleep: async ms => { sleeps.push(ms); time += ms; }, fetchImpl: async () => ++n === 1 ? json({}, 429, { 'retry-after': '20' }) : json(task('completed', { data: [{ url: 'https://example.com/a.mp4' }] })) });
  assert.equal(result.state, 'completed'); assert.deepEqual(sleeps, [20000]);
});
test('wait stops at deadline and preserves task for resuming', async t => {
  const f = await fixture(t); await submit(request, f.file, f.options);
  let time = 0;
  await assert.rejects(wait(f.file, { ...f.options, timeoutMs: 15000, now: () => time, sleep: async ms => { time += ms; } }), error => error.exitCode === 2);
  assert.equal((await loadRecord(f.file)).task.id, 'vid_fixture');
});
test('needs_attention and terminal failure stop polling immediately', async t => {
  for (const response of [task('queued', { needs_attention: true }), task('failed')]) {
    const f = await fixture(t); await submit(request, f.file, f.options); let calls = 0;
    await assert.rejects(wait(f.file, { ...f.options, fetchImpl: async () => { calls++; return json(response); } }));
    assert.equal(calls, 1);
  }
});
const mp4 = Buffer.from([0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0]);
async function completed(t) {
  const f = await fixture(t, () => json(task('completed', { data: [{ url: 'https://assets.example.com/fashion.mp4?fixture_token=private' }] })));
  await submit(request, f.file, f.options); return f;
}
test('download follows HTTPS redirect without credentials and refuses overwrite', async t => {
  const f = await completed(t), output = join(f.dir, 'out.mp4'); let calls = 0;
  const fetchImpl = async (url, init) => { assert.equal(init.headers, undefined); return calls++ % 2 === 0 ? new Response(null, { status: 302, headers: { location: 'https://cdn.example.com/fashion.mp4' } }) : new Response(mp4, { status: 200 }); };
  const result = await download(f.file, output, { fetchImpl });
  assert.equal(result.bytes, mp4.length); assert.match(result.sha256, /^[a-f0-9]{64}$/);
  await assert.rejects(download(f.file, output, { fetchImpl }), { code: 'EEXIST' }); assert.deepEqual(await readFile(output), mp4);
});
test('download rejects unsafe redirects and HTML masquerading as MP4', async t => {
  const f = await completed(t);
  for (const fetchImpl of [async () => new Response(null, { status: 302, headers: { location: 'http://example.com/a' } }), async () => new Response('<html>expired</html>', { status: 200 })]) {
    await assert.rejects(download(f.file, join(f.dir, 'out.mp4'), { fetchImpl }));
    assert.deepEqual(await readdir(f.dir), ['task.json']);
  }
});
test('stream size limit removes partial file and keeps completed task', async t => {
  const f = await completed(t);
  await assert.rejects(download(f.file, join(f.dir, 'out.mp4'), { maxBytes: 8, fetchImpl: async () => new Response(mp4) }), /size limit/);
  assert.deepEqual(await readdir(f.dir), ['task.json']); assert.equal((await loadRecord(f.file)).state, 'completed');
});
test('download failure does not regenerate', async t => {
  const f = await completed(t); const before = f.calls.length;
  await assert.rejects(download(f.file, join(f.dir, 'out.mp4'), { fetchImpl: async () => new Response(null, { status: 403 }) }), /do not regenerate/);
  assert.equal(f.calls.length, before);
});
