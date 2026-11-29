# Changelog

## 1.1.0 — 2026-11-22
- Replaced unverified/invalid-looking Gemini default model IDs with current documented stable model IDs: `gemini-3.8-flash` and `gemini-3.5-flash-lite`.
- Updated fallback retry handling to follow the configured fallback model instead of a hard-coded legacy model name.
- Updated environment example, setup documentation, and package version.


## Hackathon readiness update

### Reliability and code quality
- Added explicit TypeScript Node ambient types so backend globals are included in project type checking.
- Added focused automated tests for log parsing, source line-number preservation, severity classification, repeated-alert grouping, secret redaction, metadata sanitization, and untrusted-log boundaries.
- Improved raw multipart upload handling for interrupted connections and duplicate file parts.
- Improved Gemini model fallback behavior: malformed model output and unavailable model IDs can fall through to the configured backup model.
- Added environment-based Gemini primary/fallback model configuration.

### Security and privacy
- Added baseline HTTP security headers and disabled Express `X-Powered-By` disclosure.
- API responses are marked `no-store` to reduce accidental caching of investigation data.
- Forwarded client IP headers are trusted only when `TRUST_PROXY=true` is explicitly configured.
- Generic internal server errors now return a safe client message while diagnostic detail remains in server logs.
- Increased investigation IDs to 128 bits of random data to make accidental enumeration substantially harder. This is not a substitute for authentication.
- Kept the documentation explicit that this MVP has no user authentication or tenant isolation and must not receive real customer production logs on a public endpoint.

### Product experience
- The NORTHSTAR splash experience now appears once per browser profile, with a documented way to replay it for a presentation.
- Updated setup instructions, security notes, model configuration, and test commands.

## Verification performed in this workspace
- TypeScript/TSX syntax transpilation: 37 of 37 files passed.
- Log parser smoke checks: 6 assertions passed.
- Security utility smoke checks: 6 assertions passed.
- Full dependency install, Vite production build, and full TypeScript type-check were not completed because package installation timed out in this environment. Run `npm install`, `npm test`, `npm run lint`, and `npm run build` in the target environment before presenting the build as fully verified.


## Product workflow improvements

### Operational visibility
- Added a live System Status control in the application header. It checks backend reachability, reports whether a Gemini key is configured, and displays the current in-memory persistence mode. It explicitly avoids claiming that a configured key is valid or that quota is available.
- Health checks refresh on initial load, every 30 seconds while the tab is visible, and when the user manually requests a refresh.

### Investigation portability
- Added a JSON analysis-backup export for all investigations currently loaded in the Reports workspace.
- Raw log contents are excluded from the backup by default; the export includes a privacy notice because evidence excerpts, notes, and follow-up answers can still contain sensitive information.

### UX accuracy
- Clarified that resetting the browser workspace does not delete server-side in-memory records.


## v2.1 — Persistence & workspace continuity

- Added opt-in server-side JSON persistence with atomic writes, restrictive file permissions where supported, schema checks, and a 25MB safety limit.
- Added startup restore for recent redacted investigations and demo simulations.
- Exposed actual persistence mode and storage warnings through the health endpoint.
- Added browser refresh continuity for up to 20 investigation analysis summaries while deliberately excluding raw log bodies.
- Updated setup and security documentation for persistent storage.
