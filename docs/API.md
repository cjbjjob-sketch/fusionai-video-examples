# FusionAI asynchronous video API contract

Base origin: `https://www.fusionai.tv`. Authenticate API requests with `Authorization: Bearer <your-key>`. Do not send this header when downloading media from a returned URL.

## Discover

`GET /v1/models` returns a `data` array. Choose an exact model ID with `protocol: "video-async"`. Its public `capabilities.operations` defines supported modes and their limits: `qualities`, `durations` or `durationsByQuality`, `aspectRatios`, `minImages`, `maxImages`, `supportsAudio` and prompt limits. `pricing` is the current model/account-facing price information, not a fixed price embedded in these examples.

The sample model ID is historical. A model family name does not guarantee that every vendor capability is exposed through this API.

## Submit

`POST /v1/videos`, JSON body:

```json
{
  "model": "YOUR_PUBLISHED_VIDEO_MODEL_ID",
  "mode": "image_to_video",
  "prompt": "A small, natural movement with stable product detail.",
  "seconds": 5,
  "quality": "1K",
  "aspect_ratio": "9:16",
  "audio": false,
  "reference_images": ["https://www.example.com/public-first-frame.webp"]
}
```

These parameter values illustrate the schema; the selected model must actually support them. Allowed modes are `text_to_video`, `image_to_video`, `first_last_frame` and `reference_images`, subject to the model catalog. No video or audio reference upload, editing, extension or drama project endpoint is implemented by this client.

An `Idempotency-Key` identifies one submission for the developer account. Reusing it with different normalized parameters can return 409. The client writes one original payload and key before submitting and does not automatically resend a POST. Keep the original record if the transport fails; contact support if there is no acknowledged task ID. Never create a fresh key as an automatic retry.

HTTP 202 is normal for pending work. `X-Request-Id` is retained in the private record. Successful asynchronous responses contain an `id` and a `status`. A `needs_attention: true` response means the submission receipt needs verification; do not treat it as a failed, refunded task.

## Query

`GET /v1/videos/{task-id}` uses the same developer account. States:

| State | Meaning and next step |
| --- | --- |
| `queued` | Keep the original task record; query later unless attention is required |
| `processing` | Generation or result preparation is still pending |
| `completed` | Read output URLs from `data` and download separately |
| `failed` | Inspect the error and billing record before deciding whether to generate again |

Honor `Retry-After`; it can exceed the client's configured polling interval. The wait command retries selected temporary GET HTTP errors, never submission POSTs. Task queries remain separate from current model discovery, so an existing task can be checked even when a model is no longer listed.

## Retrieve

A completed response provides `data[0].url`, and may include `file_key` and `expires_at`. URLs can expire. The service may return a cached terminal result, so querying again does not promise a newly signed URL. Contact support when needed. A download problem is not a reason to submit another paid generation.

The CLI saves the first MP4 output, checks its container signature and reports a SHA-256 checksum. It does not decode the video, measure duration/resolution or run an automated visual-quality review. Use a media inspector and full playback for those checks.

See [official API documentation](https://www.fusionai.tv/openapi/docs) for the current supported service contract and [the fashion example](../examples/fashion-image-to-video/README.md) for measured results.
