# SAKO — Creative Intelligence Studio

**Imagine. Generate. Create.**

SAKO is an independent creative studio built on the MIT-licensed [Open Generative AI](https://github.com/Anil-matcha/Open-Generative-AI) source (formerly referred to as Open Higgsfield AI). No affiliation with Higgsfield or upstream providers is implied.

## Foundation 0.1.0

The upstream engine is included as a pinned Git submodule at `7746dd22068175ede684c455529bdd3d12a2f07d`. Nested modules provide the workflow, agent and design packages. SAKO's reproducible preparation script creates a separate branded build workspace; upstream history and license are retained.

The upstream includes image, video, cinema, audio, lip-sync, motion and workflow interfaces. Inclusion is not proof that each model works or is free. SAKO has not yet verified individual generation endpoints or model licenses.

## Local setup

Requires Git and Node.js 22+.

```sh
git clone --recurse-submodules https://github.com/MahirNFT/Sako.git
cd Sako
npm run setup
npm run dev
```

Open http://127.0.0.1:3000. The upstream UI supports provider-key configuration; compatible local models may also be available. Do not enter a paid provider key unless you understand its billing. No account, paid white-label service or API key has been created by SAKO.

To build and serve locally: npm run build, then npm start. Run npm test for overlay tests. To rebuild the overlay from scratch, remove the generated .sako/studio directory yourself and rerun setup.

## Safety and release gates

This is a local development foundation, not a public SaaS deployment. Do not expose the dev server publicly. Upstream provider calls and browser key persistence require a security and privacy review before public release. Public operation requires authentication, tenant isolation, server-side credentials, explicit spending consent, abuse prevention, consent for likeness/voice use, output provenance and appropriate content moderation. No claim of unlimited free inference.

Use GitHub Actions for software builds and tests only, not GPU generation. Local inference requires compatible hardware and separately licensed models.

## Roadmap

1. 0.1: upstream integration, SAKO identity, build verification.
2. 0.2: image studio with verified local or authorized provider inference, budget controls.
3. 0.3: video generation with durable jobs and progress.
4. 0.4: cinema studio, shot planning, camera controls.
5. 0.5: character consistency and consent workflows.
6. 0.6: audio, voice and lip synchronization.
7. 0.7: storyboard, timeline and movie export.
8. 0.8: bounded creative agents and workflow orchestration.
9. 0.9: mobile-first PWA, Android and secure backend.
10. 1.0: production security, quality and commercial launch.

## Attribution

Original upstream copyright and MIT license are in LICENSE and upstream/LICENSE. Nested components retain their own licenses; audit those before redistribution. Original engineering workspace preserved on archive/engineering-foundation.
