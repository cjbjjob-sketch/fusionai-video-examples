# Fashion image-to-video: a restrained catalog shot

[English project guide](../../README.md) · [中文使用说明](../../README.zh-CN.md) · [Full walkthrough on FusionAI](https://www.fusionai.tv/learn/video/image-to-video-api-fashion-tutorial)

## Purpose

Turn one reviewed first frame into a small, observable pose change. The brief uses an adult model wearing a green dress, a fixed camera and stable lighting. It is a catalog-motion example, not an action sequence or a multi-shot commercial.

![AI-generated first-frame fashion reference](https://www.fusionai.tv/tutorial-media/seedance-fashion/green-linen-dress-first-frame.webp)

**[Play the actual API result](https://www.fusionai.tv/tutorial-media/seo-20261203/fashion-api-result.mp4)**

## Recorded request and output

| Field | Historical observation |
| --- | --- |
| Test date | December 3, 2026 |
| API model ID | `video-wan3-video` |
| Mode | `image_to_video` |
| Reference | One public HTTPS first-frame image |
| Selected settings | 5 seconds, `1K`, `9:16`, audio false |
| Measured returned file | 5 seconds, 720 × 1280 |
| Task result | Completed |

See [request.json](request.json) for the actual prompt and [evidence.json](evidence.json) for the public evidence summary. The CLI was created after this paid API run; it is not the tool that generated this historical result. No private task IDs, account identifiers, keys or signed URLs are published here.

## What to look for

The six-frame sample review shows a small weight shift and a hand moving toward the hip, with stable overall framing and the green dress silhouette. The square neckline, straps and belt remain recognizable in sampled frames. This is not a claim of exact pixel preservation: fabric, face and hand details need full playback and comparison in every new output.

The requested `1K` quality label must not be described as measured native 1080p. No new voice or music was requested. The example is not evidence of physical fit, a photographed customer or an actual clothing brand endorsement.

## Reproduce the workflow

1. Discover currently published models with `models`; confirm this model and mode are still available.
2. Copy `request.json` if you need to adapt the prompt or parameters. Use the current catalog's limits and prices.
3. Run the offline preview, then submit once with `--confirm-paid` and a new private record in `outputs/`.
4. Use `wait` with the same record. If the submission is uncertain, follow [recovery guidance](../../docs/TROUBLESHOOTING.md).
5. Download, watch the entire clip and write your own quality notes. A new run can differ from the historical clip.

For a different creative task, change the brief around one visible action. Increasing camera motion, body motion and scene changes together makes it harder to tell whether the garment was preserved.
