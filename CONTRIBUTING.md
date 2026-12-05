# Contributing

Use Node.js 22+ and run `npm test` and `npm run check`. No install step or API key is required for local checks. Do not add real credentials, private task records or signed asset URLs to fixtures. CI must never call a paid generation endpoint.

For a new model example, confirm the current public API contract, record the actual inputs and selected parameters, then measure and review the returned file. Distinguish a tested API call from a suggested workflow. Do not describe a model as universally available or infer image/video-reference support from its name.

Use stable public evidence with permission and include the test date and limitations. Avoid duplicate examples that change only a model name without a tested reason. Document behavioral changes and add tests for meaningful failure cases.
