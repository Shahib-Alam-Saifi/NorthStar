# NORTHSTAR — Incident Intelligence Platform

**Project version:** 1.1.0

**Find the signal. Fix with confidence.**

NORTHSTAR helps developers, DevOps engineers, and SREs investigate software incidents by turning raw application logs into structured, evidence-backed analysis with Gemini AI.

## What it does

### Core Evidence-Backed Investigation Pipeline
- Analyze pasted application logs and `.log` / `.txt` uploads.
- Detect severity patterns and group repeated alerts.
- Generate Gemini-powered incident summaries and root-cause hypotheses.
- Verify cited evidence against the submitted log lines.
- Redact secrets (`Bearer` tokens, API keys, DB passwords, private keys) client- and server-side prior to AI analysis.
- Show affected-service context and an interactive 3D/2D service topology.
- Ask multi-turn follow-up questions about an investigation.
- Export Markdown, plain-text, and JSON incident reports.

### B3 — AI On-Call Engineer Capabilities
- **Webhook Ingestion:** Receive Prometheus Alertmanager v4 (`POST /api/webhooks/alertmanager`) and generic JSON alerts (`POST /api/webhooks/generic`) with timing-safe HMAC-SHA256 (`X-Hub-Signature-256`) or shared-secret (`X-Webhook-Secret`) authentication (fail-closed in production).
- **Incident Lifecycle & Deduplication:** Persistent `open → investigating → resolved` state machine with escalation, reopening, and restart-safe fingerprint deduplication.
- **Automated AI Triage:** Eligible alerts automatically trigger the Gemini investigation pipeline (using attached application logs when supplied, or clearly labeled `[NORTHSTAR-AUTO]` synthetic metadata logs when absent) and link the resulting analysis back to the incident.
- **Slack & Email Relay Notifications:** Dispatches incident opened, investigating, escalated, and resolved notifications with 3× exponential backoff retry, per-incident/event cooldowns, severity thresholds, and console fallback when `SLACK_WEBHOOK_URL` is unset.
- **Time-Based Escalation Policy:** Background SLA evaluator (`ESCALATION_SLA_MINUTES`, default 15m) auto-escalates unresolved High/Critical incidents.
- **Multi-Service Log Correlation:** Correlates up to 5 service log streams chronologically (`POST /api/investigations/correlate`) and detects upstream-to-downstream error propagation.
- **Runbook Matching & Deployment Correlation:** Matches incidents against built-in and user-supplied SRE runbooks (all remediations advisory and human-approved) and correlates recent deployments within a 60-minute lookback window.
- **Live Metrics & Postmortems:** Real stored incident metrics (`GET /api/metrics`) and incident-level postmortem generation (`GET /api/incidents/live/:id/postmortem`).
- **Clear DEMO vs. Live Separation:** Simulated scenarios (`DEMO Scenarios` tab) are strictly separated from real persisted incidents (`Live Incidents` tab).

## Requirements

- Node.js 22 or newer.
- A Gemini API key for live AI investigations.

## Run locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env` in the project root:

   ```env
   GEMINI_API_KEY=your_gemini_api_key
   PORT=3000
   # Optional: retain redacted server-side investigation records across restarts
   STORAGE_MODE=file
   STORAGE_DIR=./data
   ```

   Keep this key private. The Gemini key is read by the server and must never be placed in frontend code. The `.env.example` file intentionally contains blank secret values; do not commit your real `.env` file. The default model IDs are `gemini-3.8-flash` (primary) and `gemini-3.5-flash-lite` (fallback). Change them with `GEMINI_PRIMARY_MODEL` and `GEMINI_FALLBACK_MODEL` if your API project does not have access to those models. Confirm model availability and quota in your Google AI Studio project.

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open the local URL printed by the server (normally `http://localhost:3000`).

When `STORAGE_MODE=file` is enabled, the server writes redacted investigation records and demo simulations to `STORAGE_DIR` using an atomic JSON file update. The default is `STORAGE_MODE=memory`, which keeps server data only until restart. File mode is intended for a single-instance server with a persistent local disk; do not use it on ephemeral/serverless storage. The browser separately caches up to 20 investigation analysis summaries for refresh continuity and deliberately omits raw log bodies. Browser-cached evidence excerpts, notes, and AI analysis may still contain sensitive operational details.

The NORTHSTAR splash screen is shown once per browser profile. Clear the `northstar.splashSeen` key from browser local storage if you want to replay it during a presentation. The header System Status control checks `/api/health` on load and periodically while the tab is visible. It confirms backend reachability and whether a Gemini key is configured; it cannot verify that the key is valid or that model quota is available.

## Production build and start

```bash
npm run build
npm start
```

The `start` command uses `tsx` to run the TypeScript Express server. The server serves the built Vite application from `dist` when `NODE_ENV=production`.

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Express + Vite development server |
| `npm run build` | Build the frontend into `dist` |
| `npm run lint` | Run the TypeScript compiler check |
| `npm test` | Run log parsing and security utility tests |
| `npm start` | Start the server |

## Main project structure

```text
src/
  components/       React pages and reusable UI
  data/             Clearly labelled demo scenarios and telemetry
  types/            Frontend domain types
  utils/            Client-side log parsing and display helpers
  App.tsx           Application state and navigation
  index.css         NORTHSTAR theme tokens and global styles

server/
  middleware/       Request validation
  routes/           HTTP API routes
  services/         Gemini, preprocessing, evidence validation, reports
  utils/            Security and API error handling
  types.ts          Backend domain types

server.ts           Express server entry point
```

## API overview

- `GET /api/health` — server, Gemini configuration, and persistence status.
- `POST /api/investigations` — analyze submitted logs (supports SSE progress).
- `POST /api/investigations/sample` — run a labelled demo scenario through Gemini.
- `POST /api/investigations/followup` — ask a follow-up question.
- `GET /api/incidents` — demo incident directory.
- `POST /api/simulations/start` — start a demo simulation.

## Demo walkthrough

1. Open NORTHSTAR and enter the workspace.
2. Choose the database connection failure demo or upload a small `.log` / `.txt` file.
3. Run the Gemini investigation.
4. Review observed symptoms, verified log evidence, root-cause hypotheses, and confidence.
5. Explore the service topology and incident timeline.
6. Generate a Markdown or TXT report.

Demo metrics, topology states, and sample incidents are simulated and are labelled in the interface. They are not live production telemetry. The Reports page can export a JSON analysis backup for the current browser session; raw log contents are excluded, but evidence excerpts, notes, and follow-up answers may still contain sensitive operational information. Store exported backups securely.

## Data and security notes

- Server persistence defaults to in-memory. Set `STORAGE_MODE=file` and a persistent `STORAGE_DIR` to retain redacted investigation records across restarts. The JSON file is created with restrictive permissions where supported and has a 25MB safety limit.
- Browser refresh continuity stores up to 20 analysis summaries in local storage without raw log bodies. This is local to the current browser profile and is not a substitute for authentication or encrypted user data storage.
- This project does not currently implement user authentication or tenant isolation. Do not deploy it with real customer or production logs on a public endpoint until authentication, authorization, per-user data isolation, and an appropriate retention policy have been implemented.
- Secret redaction is best-effort. Review logs before submitting them and do not submit credentials.
- API responses use `Cache-Control: no-store`. Forwarded client IP headers are ignored unless `TRUST_PROXY=true` is explicitly set for a deployment behind a trusted reverse proxy.
- AI hypotheses are investigative suggestions, not confirmed root causes. Verify findings with system telemetry and human engineering review.
- NORTHSTAR does not execute remediation commands or make production infrastructure changes.

## Current product scope

NORTHSTAR is a hackathon/demo-oriented incident intelligence MVP. Demo telemetry and scenarios are intentionally simulated. Live AI analysis requires a valid server-side `GEMINI_API_KEY`.
