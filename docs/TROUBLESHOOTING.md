# Recover a task without duplicating generation

| Symptom | Next action |
| --- | --- |
| HTTP 401 | Check the environment key and account. Never paste it into a public issue. |
| HTTP 402 | Check the API balance; workspace subscription credits and API billing are different products. |
| HTTP 403 / model missing | Refresh `/v1/models` and confirm developer access and model availability. |
| HTTP 400 | Correct parameters using the selected model's capabilities before authorizing a new submission. |
| HTTP 409 | Preserve the original idempotency key and payload. Do not attach an existing key to a changed request. |
| HTTP 429 on polling | Wait for `Retry-After`. The CLI's wait command backs off selected GET errors. |
| POST timeout / 5xx / unreadable response | The request may have reached the service. Keep the private record and original idempotency key. Do not start another task with a new record. Contact support if no task ID was acknowledged. |
| `needs_attention` | Stop and ask support to verify the recorded submission. It is not a definitive failure or refund. |
| Polling deadline / terminal closed | Continue `wait` with the same record. Local interruption does not cancel the remote generation. |
| GET network error | Continue querying the same task later. The client stops on a transport failure and never creates a replacement task. |
| Completed, download failed | Retry download with the same record after checking access. Do not resubmit generation. |
| Signed URL expired | Query the original task and contact support if necessary. The terminal URL may be cached and not refreshed by polling. |
| Output already exists | Compare the existing file or choose another download filename. Download refuses to overwrite it. |
| MP4 signature invalid | Keep the original task response. The server may have returned an error document; do not publish it as a video. |
| Task completed but visual quality is poor | Inspect the prompt/reference and review every frame. A new creative iteration is a separate, potentially billable task. |

Use one process per task-record file. Keep records under ignored `outputs/`; do not manually edit their original request. `Ctrl+C` during a download may leave a `.part-*` file, which is ignored by Git; remove it after confirming that no downloader is running.

For private task support, send only the necessary request/task ID through [FusionAI support](https://www.fusionai.tv/contact). Public issues should describe client behavior using synthetic/redacted fixtures.
