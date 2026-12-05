#!/usr/bin/env node
import { apiBase, apiRequest, validateRequest, readJson, submit, status, wait, download, summary, VideoError } from '../src/video.mjs';

const help = `FusionAI video examples · Node.js 22+
  models [--output outputs/models.json]
  submit --request examples/fashion-image-to-video/request.json --dry-run
  submit --request request.json --record outputs/task.json --confirm-paid
  status --record outputs/task.json
  wait --record outputs/task.json [--timeout 600] [--interval 10]
  download --record outputs/task.json --output outputs/fashion.mp4

Environment: FUSIONAI_API_KEY; optional FUSIONAI_API_BASE_URL (HTTPS origin).
Dry run is offline. A real submit discovers current models and sends ONE POST.
Records are private local files. Preserve them to resume; never commit them.
No automatic submission retry. Download does not create another generation.`;

function parse(argv) {
  const [command = 'help', ...args] = argv;
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const name = args[i];
    if (!['--output', '--request', '--record', '--timeout', '--interval', '--dry-run', '--confirm-paid'].includes(name) || name in opts) throw new VideoError(`Unknown or repeated option: ${name}`);
    if (['--dry-run', '--confirm-paid'].includes(name)) opts[name] = true;
    else { if (!args[i + 1] || args[i + 1].startsWith('--')) throw new VideoError(`Value required: ${name}`); opts[name] = args[++i]; }
  }
  const allowed = { help: [], models: ['--output'], submit: ['--request', '--record', '--dry-run', '--confirm-paid'], status: ['--record'], wait: ['--record', '--timeout', '--interval'], download: ['--record', '--output'] };
  if (!allowed[command]) throw new VideoError(`Unknown command: ${command}`);
  for (const key of Object.keys(opts)) if (!allowed[command].includes(key)) throw new VideoError(`${key} is not supported by ${command}.`);
  return { command, opts };
}

try {
  const { command, opts } = parse(process.argv.slice(2));
  const options = { base: apiBase(process.env.FUSIONAI_API_BASE_URL), key: process.env.FUSIONAI_API_KEY };
  const required = name => { if (!opts[name]) throw new VideoError(`Required: ${name}`); return opts[name]; };
  if (command === 'help') console.log(help);
  else if (command === 'models') {
    const response = await apiRequest('/v1/models', options);
    const models = { object: 'list', data: (response.data.data || []).filter(model => model.protocol === 'video-async') };
    if (opts['--output']) { const { saveRecord } = await import('../src/video.mjs'); await saveRecord(opts['--output'], models, true); }
    console.log(JSON.stringify(models, null, 2));
  } else if (command === 'submit') {
    if (Boolean(opts['--dry-run']) === Boolean(opts['--confirm-paid'])) throw new VideoError('Choose exactly one of --dry-run or --confirm-paid.');
    const body = validateRequest(await readJson(required('--request')));
    if (opts['--dry-run']) {
      console.log(JSON.stringify({ offline: true, method: 'POST', endpoint: options.base + '/v1/videos', request: { ...body, reference_images: body.reference_images.map(value => { const u = new URL(value); return u.origin + u.pathname + (u.search ? '?[redacted]' : ''); }) }, note: 'Local shape only; current model availability, limits and pricing require authenticated discovery.' }, null, 2));
    } else console.log(JSON.stringify(summary(await submit(body, required('--record'), { ...options, confirmPaid: true })), null, 2));
  } else if (command === 'status' || command === 'wait') {
    const seconds = (name, fallback) => { const n = opts[name] === undefined ? fallback : Number(opts[name]); if (!Number.isFinite(n) || n <= 0) throw new VideoError(`${name} must be positive seconds.`); return n * 1000; };
    const record = command === 'status' ? await status(required('--record'), options) : await wait(required('--record'), { ...options, timeoutMs: seconds('--timeout', 600), intervalMs: seconds('--interval', 10), onStatus: value => console.error(JSON.stringify(summary(value))) });
    console.log(JSON.stringify(summary(record), null, 2));
    if (record.state === 'failed' || record.state === 'needs-attention') process.exitCode = 1;
  } else console.log(JSON.stringify(await download(required('--record'), required('--output')), null, 2));
} catch (error) {
  const message = error instanceof VideoError ? error.message : error.code === 'EEXIST' ? 'Record/output already exists. Resume the original task or choose a new download filename.' : 'Local operation failed. Preserve the task record and check the file path or response.';
  console.error(JSON.stringify({ error: message, type: error.type, status: error.status, requestId: error.requestId, uncertain: error.uncertain }, null, 2));
  process.exitCode = error.exitCode || 1;
}
