import { randomUUID, createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { mkdir, readFile, writeFile, rename, copyFile, unlink, open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export class VideoError extends Error {
  constructor(message, details = {}) { super(message); this.name = 'VideoError'; Object.assign(this, details); }
}

export function publicUrl(value) {
  let u;
  try { u = new URL(value); } catch { throw new VideoError('Expected a public HTTPS URL.'); }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || isIP(u.hostname)
    || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/i.test(u.hostname)) {
    throw new VideoError('Expected a public HTTPS URL without credentials or a nonstandard port.');
  }
  return u;
}

export function apiBase(value = 'https://www.fusionai.tv') {
  const u = publicUrl(value);
  if (u.search || u.hash || u.pathname !== '/') throw new VideoError('API base must be an HTTPS origin, without /v1 or a path.');
  return u.origin;
}

function redact(value, key = '') {
  let text = String(value);
  if (key) text = text.split(key).join('[redacted]');
  return text.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/sk-fusion-[\w-]+/g, '[redacted]')
    .replace(/https:\/\/[^\s"<>]+/g, match => { try { const u = new URL(match); return u.origin + u.pathname + (u.search ? '?[redacted]' : ''); } catch { return '[URL]'; } });
}

export function retryDelay(value, fallback = 10_000, now = Date.now()) {
  if (!value) return fallback;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - now;
  return Number.isFinite(delay) ? Math.max(1000, delay) : fallback;
}

export async function apiRequest(path, { base, key, method = 'GET', body, idempotencyKey, timeoutMs = 30_000, fetchImpl = fetch }) {
  if (!key) throw new VideoError('Set FUSIONAI_API_KEY in your shell. Do not put it in source code or command arguments.');
  let response;
  try {
    response = await fetchImpl(apiBase(base) + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new VideoError(method === 'POST' ? 'Submission transport failed; outcome may be unknown. Do not create another record or submit with a new key.' : 'API transport failed. Continue querying the existing task later.', { uncertain: method === 'POST' });
  }
  const requestId = response.headers.get('x-request-id');
  let data;
  try { data = await response.json(); }
  catch { throw new VideoError('API returned an unreadable response. Preserve the record and request ID.', { status: response.status, requestId, uncertain: method === 'POST' }); }
  if (!response.ok) throw new VideoError(redact(data?.error?.message || `API returned HTTP ${response.status}.`, key), {
    status: response.status, requestId, type: redact(data?.error?.type || 'api_error', key),
    retryAfterMs: retryDelay(response.headers.get('retry-after')), uncertain: method === 'POST' && response.status >= 500,
  });
  return { data, requestId, retryAfterMs: retryDelay(response.headers.get('retry-after')) };
}

export function validateRequest(input, model) {
  if (!input || Array.isArray(input) || typeof input !== 'object') throw new VideoError('Request must be a JSON object.');
  const allowed = new Set(['model', 'prompt', 'mode', 'seconds', 'quality', 'aspect_ratio', 'audio', 'reference_images']);
  for (const field of Object.keys(input)) if (!allowed.has(field)) throw new VideoError(`Unsupported request field: ${field}`);
  if (typeof input.model !== 'string' || !input.model.trim()) throw new VideoError('model is required. Use the exact ID from /v1/models.');
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  const mode = input.mode ?? 'text_to_video';
  if (!prompt || prompt.length > 6000) throw new VideoError('Provide a nonempty prompt within 6000 characters.');
  if (!['text_to_video', 'image_to_video', 'first_last_frame', 'reference_images'].includes(mode)) throw new VideoError('Unsupported video mode.');
  const images = input.reference_images ?? [];
  if (!Array.isArray(images) || images.some(image => typeof image !== 'string' || image.length > 8000)) throw new VideoError('reference_images must be an array of HTTPS URLs.');
  images.forEach(publicUrl);
  if (mode === 'image_to_video' && images.length !== 1) throw new VideoError('image_to_video requires one first-frame image.');
  if (mode === 'first_last_frame' && images.length !== 2) throw new VideoError('first_last_frame requires two images.');
  if (mode === 'text_to_video' && images.length) throw new VideoError('text_to_video does not accept reference images.');
  if (input.audio !== undefined && typeof input.audio !== 'boolean') throw new VideoError('audio must be a boolean.');
  if (input.seconds !== undefined && (!Number.isInteger(input.seconds) || input.seconds <= 0)) throw new VideoError('seconds must be a positive integer.');
  let result = { ...input, prompt, mode, reference_images: images, audio: input.audio === true };
  if (model) {
    if (model.id !== input.model || model.protocol !== 'video-async') throw new VideoError('Choose a published video-async model from your current /v1/models response.');
    const op = model.capabilities?.operations?.[mode];
    if (!op) throw new VideoError('This model does not expose the requested mode.');
    result = { ...result, quality: input.quality ?? op.defaultQuality, seconds: input.seconds ?? op.defaultDuration, aspect_ratio: input.aspect_ratio ?? op.defaultRatio };
    if (!op.qualities?.includes(result.quality)) throw new VideoError('Unsupported quality for this model.');
    if (!(op.durationsByQuality?.[result.quality] || op.durations || []).includes(result.seconds)) throw new VideoError('Unsupported duration for this quality.');
    if (!op.aspectRatios?.includes(result.aspect_ratio)) throw new VideoError('Unsupported aspect_ratio for this model.');
    if (result.audio && !op.supportsAudio) throw new VideoError('This model does not support audio.');
    if (images.length < op.minImages || images.length > op.maxImages) throw new VideoError('Reference count is outside this model’s limits.');
    if (prompt.length > (op.maxPromptLength || 6000)) throw new VideoError('Prompt exceeds this model’s limit.');
    const policy = op.promptLengthPolicy;
    if (policy?.enforcement === 'hard' && ((prompt.match(/[\u3400-\u9fff]/g) || []).length > policy.chineseCharacters
      || (prompt.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length > policy.englishWords)) throw new VideoError('Prompt exceeds this model’s language-specific limit.');
  }
  if (Buffer.byteLength(JSON.stringify(result)) > 60_000) throw new VideoError('Request exceeds 60 KB.');
  return result;
}

export async function readJson(file) { return JSON.parse(await readFile(file, 'utf8')); }
export async function saveRecord(file, record, exclusive = false) {
  await mkdir(dirname(resolve(file)), { recursive: true });
  if (exclusive) return writeFile(file, JSON.stringify(record, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  const tmp = file + '.part-' + randomUUID();
  try { await writeFile(tmp, JSON.stringify(record, null, 2) + '\n', { flag: 'wx', mode: 0o600 }); await rename(tmp, file); }
  finally { await unlink(tmp).catch(() => {}); }
}

function requestHash(body) { return createHash('sha256').update(JSON.stringify(body)).digest('hex'); }
function validateTask(data, expectedId) {
  if (!data || typeof data.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(data.id)
    || (expectedId && data.id !== expectedId) || !['queued', 'processing', 'completed', 'failed'].includes(data.status)) {
    throw new VideoError('Unrecognized task response. Preserve the request record; do not submit again.');
  }
}
export async function loadRecord(file) {
  const record = await readJson(file);
  if (record.schema !== 1 || apiBase(record.base) !== record.base || requestHash(record.request) !== record.requestHash) throw new VideoError('Record is invalid or its request was changed. Restore the original record.');
  return record;
}

export async function submit(input, file, options) {
  if (!options.confirmPaid) throw new VideoError('A real submission requires --confirm-paid. Use --dry-run to preview.');
  const catalog = await apiRequest('/v1/models', options);
  const model = catalog.data?.data?.find(item => item.id === input.model);
  if (!model) throw new VideoError('Model is absent from the current authenticated catalog.');
  const body = validateRequest(input, model);
  const record = { schema: 1, base: apiBase(options.base), state: 'submitting', submittedAt: new Date().toISOString(), idempotencyKey: randomUUID(), requestHash: requestHash(body), request: body };
  await saveRecord(file, record, true);
  try {
    const response = await apiRequest('/v1/videos', { ...options, method: 'POST', body, idempotencyKey: record.idempotencyKey, timeoutMs: options.submitTimeoutMs ?? 210_000 });
    record.requestId = response.requestId;
    validateTask(response.data);
    record.task = response.data;
    record.retryAfterMs = response.retryAfterMs;
    record.state = response.data.needs_attention ? 'needs-attention' : response.data.status;
    await saveRecord(file, record);
    return record;
  } catch (error) {
    record.state = error.uncertain || !error.status || error.status < 400 ? 'submission-unknown' : 'rejected';
    record.requestId ||= error.requestId;
    record.error = { status: error.status, type: error.type, message: redact(error.message, options.key) };
    await saveRecord(file, record);
    throw error;
  }
}

export async function status(file, options) {
  const record = await loadRecord(file);
  if (!record.task?.id) throw new VideoError('No acknowledged task ID. Preserve the idempotency key and contact support; do not create another submission.');
  const response = await apiRequest('/v1/videos/' + encodeURIComponent(record.task.id), { ...options, base: record.base });
  validateTask(response.data, record.task.id);
  record.task = response.data;
  record.state = response.data.needs_attention ? 'needs-attention' : response.data.status;
  record.requestId = response.requestId || record.requestId;
  record.checkedAt = new Date().toISOString();
  record.retryAfterMs = response.retryAfterMs;
  await saveRecord(file, record);
  return record;
}

export async function wait(file, options) {
  const timeoutMs = options.timeoutMs ?? 600_000;
  const intervalMs = options.intervalMs ?? 10_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || !Number.isFinite(intervalMs) || intervalMs <= 0) throw new VideoError('Timeout and interval must be positive.');
  const now = options.now ?? Date.now, sleep = options.sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    let delay;
    try {
      const record = await status(file, { ...options, timeoutMs: Math.max(1, Math.min(30_000, deadline - now())) });
      options.onStatus?.(record);
      if (record.state === 'needs-attention') throw new VideoError('Submission receipt needs verification. Stop polling and contact support with the recorded task ID.');
      if (record.state === 'failed') throw new VideoError('Video task failed. Inspect the saved response and billing record before choosing a new generation.');
      if (record.state === 'completed') return record;
      delay = Math.max(intervalMs, record.retryAfterMs);
    } catch (error) {
      if (![429, 500, 502, 503, 504].includes(error.status)) throw error;
      delay = Math.max(intervalMs, error.retryAfterMs || 10_000);
    }
    if (now() + delay >= deadline) break;
    await sleep(delay);
  }
  throw new VideoError('Polling deadline reached. The task may still be running. Resume with wait using the same record.', { exitCode: 2 });
}

export async function download(file, output, { fetchImpl = fetch, maxBytes = 512 * 1024 * 1024 } = {}) {
  const record = await loadRecord(file);
  if (record.task?.status !== 'completed' || !record.task.data?.[0]?.url) throw new VideoError('A completed task with an output URL is required.');
  let url = publicUrl(record.task.data[0].url), response;
  const signal = AbortSignal.timeout(120_000);
  for (let i = 0; i <= 5; i++) {
    // Asset requests never receive the API bearer token, including on redirects.
    response = await fetchImpl(url.href, { redirect: 'manual', signal });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!location || i === 5) throw new VideoError('Invalid asset redirect chain.');
    url = publicUrl(new URL(location, url).href);
  }
  if (response.status !== 200 || !response.body) throw new VideoError(`Download returned HTTP ${response.status}. Query the existing task or contact support; do not regenerate.`);
  if (Number(response.headers.get('content-length')) > maxBytes) { await response.body.cancel(); throw new VideoError('Download exceeds size limit.'); }
  await mkdir(dirname(resolve(output)), { recursive: true });
  const tmp = output + '.part-' + randomUUID();
  let bytes = 0;
  const hash = createHash('sha256');
  try {
    const handle = await open(tmp, 'wx', 0o600);
    await pipeline(Readable.fromWeb(response.body), new Transform({ transform(chunk, encoding, cb) {
      bytes += chunk.length;
      if (bytes > maxBytes) return cb(new VideoError('Download exceeds size limit.'));
      hash.update(chunk); cb(null, chunk);
    } }), handle.createWriteStream());
    const handleRead = await open(tmp, 'r');
    const header = Buffer.alloc(12);
    try { await handleRead.read(header, 0, 12, 0); } finally { await handleRead.close(); }
    if (bytes < 12 || header.toString('ascii', 4, 8) !== 'ftyp') throw new VideoError('Downloaded file is not an MP4 container. No output was saved.');
    await copyFile(tmp, output, constants.COPYFILE_EXCL);
    return { output: resolve(output), bytes, sha256: hash.digest('hex'), note: 'MP4 container signature checked; inspect playback and visual quality separately.' };
  } finally { await unlink(tmp).catch(() => {}); }
}

export function summary(record) {
  return { state: record.state, taskId: record.task?.id, requestId: record.requestId, model: record.request.model, needsAttention: Boolean(record.task?.needs_attention), hasOutput: Boolean(record.task?.data?.[0]?.url) };
}
