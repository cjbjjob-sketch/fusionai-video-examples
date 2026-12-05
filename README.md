# FusionAI Video Examples — Image-to-Video API for Ecommerce

Runnable Node.js examples for turning a reviewed product image into an asynchronous video task with [FusionAI](https://www.fusionai.tv/studio/video). Discover current video models, submit once, resume polling and download the result without starting another generation.

[简体中文](README.zh-CN.md) · [API documentation](https://www.fusionai.tv/openapi/docs) · [Fashion API walkthrough](https://www.fusionai.tv/learn/video/image-to-video-api-fashion-tutorial) · [Image agent skills](https://github.com/cjbjjob-sketch/fusionai-skills)

[![Checks](https://github.com/cjbjjob-sketch/fusionai-video-examples/actions/workflows/check.yml/badge.svg)](https://github.com/cjbjjob-sketch/fusionai-video-examples/actions/workflows/check.yml)

## A real fashion image-to-video case

![First-frame reference: an adult model wearing a green dress against a gray background](https://www.fusionai.tv/tutorial-media/seedance-fashion/green-linen-dress-first-frame.webp)

**[Watch the 5-second result](https://www.fusionai.tv/tutorial-media/seo-20261203/fashion-api-result.mp4)** · [Request, evidence and quality notes](examples/fashion-image-to-video/README.md)

On December 3, 2026, an actual Open API task using `video-wan3-video` completed with a 720 × 1280, five-second clip. The brief asked for a small weight shift and hand movement while keeping the green dress, belt and camera framing consistent. This is an AI-generated fashion demonstration, not footage of a customer or proof of physical fit.

The request selected `1K`; the measured output was **720 × 1280**, not 1080p. This historical run predates this CLI. Local tests verify client behavior with fixtures; they do not prove current model availability or generation quality. See the [evidence record](examples/fashion-image-to-video/evidence.json).

## What you can do

| Command | Purpose |
| --- | --- |
| `models` | Read currently available `video-async` models, capabilities and prices |
| `submit --dry-run` | Preview local request shape offline |
| `submit --confirm-paid` | Validate against the current catalog, save intent and send one POST |
| `status` | Query a task using its saved record |
| `wait` | Poll with a deadline and server `Retry-After`; resume after interruption |
| `download` | Save a completed MP4 independently, without sending the API key to the media host |

The client has no npm dependencies and requires **Node.js 22+**. This release focuses on public HTTPS image references and MP4 outputs. Workspace model names and Open API model IDs are different: use the exact ID returned by your catalog.

## Quick start

```bash
git clone https://github.com/cjbjjob-sketch/fusionai-video-examples.git
cd fusionai-video-examples
node scripts/fusionai-video.mjs help
node scripts/fusionai-video.mjs submit --request examples/fashion-image-to-video/request.json --dry-run
```

Offline preview sends no network request and needs no credential. It does not check current availability, account access or prices.

### 1. Configure your account

Use an approved FusionAI developer account and your own key from the [developer console](https://www.fusionai.tv/openapi/console). The default API origin is `https://www.fusionai.tv`. Set `FUSIONAI_API_BASE_URL` only for another trusted gateway; it must be an HTTPS origin without `/v1`.

Enter the key without adding it to shell history:

```bash
# Bash
read -rsp "FusionAI API key: " FUSIONAI_API_KEY; echo
export FUSIONAI_API_KEY
```

```powershell
# PowerShell
$credential = Read-Host 'FusionAI API key' -AsSecureString
$env:FUSIONAI_API_KEY = [System.Net.NetworkCredential]::new('', $credential).Password
Remove-Variable credential
```

The CLI reads environment variables; it does not load `.env`. Keep records and downloads in ignored `outputs/`. Records can contain prompts, reference URLs and signed download links; do not publish them.

### 2. Discover models before choosing parameters

```bash
node scripts/fusionai-video.mjs models --output outputs/video-models.json
```

Check `id`, `protocol`, `capabilities.operations.image_to_video`, allowed durations, qualities, aspect ratios and `pricing`. The historical `video-wan3-video` example is not a promise that this model remains enabled for every account. For another model, copy the request and adjust it to that model's published limits. [Request contract →](docs/API.md)

### 3. Submit once after checking the cost

```bash
node scripts/fusionai-video.mjs submit --request examples/fashion-image-to-video/request.json --record outputs/fashion-task.json --confirm-paid
```

This can incur charges. The client first reads the current model catalog, then validates the request, creates the record exclusively, saves an idempotency key and sends **one** `POST /v1/videos`. It never retries the POST automatically. An existing record is not overwritten by another submission.

If submission times out, keep the original record. A task may already exist even if no task ID reached the client. Do not start again with a new record or key. [Recovery instructions →](docs/TROUBLESHOOTING.md)

### 4. Poll and resume the same task

```bash
node scripts/fusionai-video.mjs status --record outputs/fashion-task.json
node scripts/fusionai-video.mjs wait --record outputs/fashion-task.json --timeout 600 --interval 10
```

Stopping the terminal or reaching the local deadline does not cancel the server task. Run `wait` again with the same record. The poller uses the recorded API origin, honors longer `Retry-After` values and only retries selected temporary GET errors. `needs_attention` stops polling so the submission receipt can be checked.

Exit codes: `0` completed command, `1` error/failed task/needs attention, `2` local polling deadline. A `status` command can exit successfully with a pending task; read its `state`.

### 5. Download without regenerating

```bash
node scripts/fusionai-video.mjs download --record outputs/fashion-task.json --output outputs/fashion.mp4
```

The downloader follows public HTTPS redirects without an Authorization header, checks an MP4 container signature, uses a partial file, returns a SHA-256 digest and refuses to overwrite an existing output. The default maximum is 512 MiB. Inspect playback and product details separately; a valid MP4 header is not a visual quality check.

Download failure or an expired URL is a retrieval problem. Query the existing task and check access or contact support; do not pay for a new generation to fix a download. Querying does not guarantee an expired URL is refreshed.

## Review before publishing

Watch the full clip and compare the start, middle and end against the source. Check face and garment continuity, neckline, straps, belt buckle, hem, hands, crop, frame transitions and any generated sound or text. Record what changed and what is usable. A successful task status alone is not approval for a product listing.

## Development

```bash
npm test
npm run check
```

Tests use mocked HTTP responses and temporary local files. They require no key, make no paid calls and cover ambiguous submission, idempotency records, rate-limit backoff, resumable polling, safe media download and output collisions. CI runs on Linux and Windows with Node.js 22 and 24.

## Related resources

- [FusionAI image skills and CLI](https://github.com/cjbjjob-sketch/fusionai-skills): image generation, reference editing and ecommerce photography planning.
- [Video Studio](https://www.fusionai.tv/studio/video): interactive video creation.
- [Shoppable Drama Studio](https://www.fusionai.tv/studio/video/drama-craft): script and shot-based product storytelling in the workspace. This client does not implement the drama project API.
- [Detailed API fashion tutorial](https://www.fusionai.tv/learn/video/image-to-video-api-fashion-tutorial): source preparation, task handling and result inspection.

## License and support

Code and documentation: [MIT](LICENSE). Linked media and brand/model names retain their respective rights; see [media attribution](docs/MEDIA.md). Ask client questions through [Issues](https://github.com/cjbjjob-sketch/fusionai-video-examples/issues). For a private API task, use [FusionAI support](https://www.fusionai.tv/contact). Do not paste credentials, private references or signed output URLs into a public issue. [Security →](SECURITY.md)
