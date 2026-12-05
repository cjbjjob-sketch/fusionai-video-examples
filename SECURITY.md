# Security and private task records

Read credentials only from `FUSIONAI_API_KEY`. Never include keys in commands, source files, screenshots, issues or commits. Keep local task records, returned signed URLs and generated outputs in the ignored `outputs/` directory. The CLI does not load `.env` files.

API requests do not follow redirects. Media downloads receive no Authorization header. Use only API origins and assets you trust; hostname validation is not a DNS firewall. An explicitly configured API origin receives your key.

For a submission timeout, retain the original task record and idempotency key. Do not submit again with another key. Contact support through the [FusionAI contact page](https://www.fusionai.tv/contact) and provide a request/task ID through the support channel, not a public issue. For a credential exposure, revoke the key in your developer console.

Report client vulnerabilities privately to server@fusionai.tv. A public report should contain only a redacted reproduction and client version.
