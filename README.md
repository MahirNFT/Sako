# SAKO — Autonomous Engineering OS

Think it. Build it. Ship it.

## 0.1.0 Foundation

A dependency-free, local, single-operator engineering workspace for Node.js 22+. Real GitHub App installation repository discovery with read-only short-lived tokens, API quota visibility, and optional local Ollama planning. No GitHub writes, remote execution, production deployment or paid service provisioning. Checklist mode is explicitly non-AI.

## Run

1. Install Node.js 22+.
2. Create a GitHub App in your GitHub settings. Set repository Contents permission to Read-only (Metadata is mandatory). Install the app on selected repositories. Generate a private key and save it **outside this repository**.
3. Copy .env.example to .env locally. Fill the App ID, installation ID and absolute path to the private key. Do not commit credentials.
4. Run npm start and open http://127.0.0.1:4317.
5. Optional: install Ollama locally, download a compatible model and set SAKO_MODEL to its name. Only the selected repository name and typed objective are sent to the local model; source code is not indexed yet.
6. Run npm run check and npm test.

Local use only: server binds to loopback, checks Host/Origin and API header. This is **not** a multi-user authentication system. Do not expose it using a tunnel or public reverse proxy. No secrets are returned to the browser. Local OS access is the trust boundary.

## Roadmap

- 0.1: local workspace, GitHub read connection, planning, CI.
- 0.2: repository context, isolated branches, validated patches, explicit approval, pull requests.
- 0.3: sandboxed execution, tests, workflow monitoring and bounded repair.
- 0.4: durable missions, agent orchestration and independent review.
- 0.5: cloud connectors and resource budgets.
- 0.6: secure multi-user backend, mobile clients and notifications.
- 0.7: persistent project intelligence.
- 0.8: verified deployment, safe incident recovery.
- 0.9: team policies, commercial controls and auditability.
- 1.0: security review and production acceptance.

Each milestone requires real tests and evidence. No free-tier evasion or automatic spending. No claim of autonomy before execution is implemented.

## Security

Only install the GitHub App on repositories you authorize. Report vulnerabilities privately; never open an issue containing credentials. The repository is public; keep project secrets and private keys outside it.
