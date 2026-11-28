# Cloudflare deployment

The Cloudflare workflow builds the pinned upstream with the SAKO overlay and a restricted public preview overlay, then deploys using the account-scoped CLOUDFLARE_API_TOKEN repository secret. No provider key is needed or accepted by the preview shell. No AI, R2, cache or other paid bindings are provisioned. The original local development build is unchanged. The intended Worker is sako on the primary account.

The preview removes upstream API route handlers and denies all /api routes in middleware; browser connections to external AI providers are blocked by CSP. It is not a production generation service. Upstream third-party dependencies and licenses, credential storage, safe media processing, inference provider access, quotas, moderation and security require further review before enabling generation.

CI performs a vinext compatibility check, dry-run build, direct deployment and public smoke tests. The deploy credential is supplied only to the deployment step. The adapter is installed during CI using the documented initializer; dependency pinning and reproducible lockfile work remain outstanding. Do not enable paid Workers or bypass account limits.
