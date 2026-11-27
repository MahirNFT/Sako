# Production readiness gates

- Audit upstream dependencies, provider requests, browser credential persistence and all nested licenses.
- Enforce authenticated server-side generation, per-user quotas and explicit cost approval.
- Implement consent controls for likeness and voice, appropriate media moderation and reporting, and generation provenance.
- Restrict uploads, validate content and size, and isolate untrusted media processing.
- Do not use CI runners for inference workloads or provision paid resources automatically.
- Verify each supported model and record actual outputs, latency and cost before advertising support.
