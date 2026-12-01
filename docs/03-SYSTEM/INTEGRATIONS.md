---
doc: integrations
status: intended
last_updated: 2026-12-01
---
# Integrations

> Only the local SQLite database is configured `[OBSERVED 1 Dec, P1]`. PRD §6.2 keeps hospital systems, payments, insurance and extra channels **out of the first release** `[CONFIRMED]`.

| Service | Purpose | Status | Env vars | Failure behaviour |
|---|---|---|---|---|
| Anthropic API | Draft discharge summary, staff case summary, patient explanation (D-06) | Proposed, not set up (Q-22) | `ANTHROPIC_API_KEY`, `LLM_MODE` | Falls back to manual path; banner "assist unavailable" (Sc-E) |
| SQLite file (local, libsql) | App database (D-02, D-12) | **Built 1 Dec**; default `file:data/careflow.db` | `DATABASE_URL` | Operation fails visibly; no fake success |
| Notifications | In-app only (D-09) | Proposed | — | n/a (internal) |

## Explicitly not integrated (first release)
HIS / EMR · payment gateway · insurance / TPA · pharmacy / inventory · SMS / WhatsApp / email · identity provider for patients.

## Rules
- No sensitive or real patient data to any external service (§9.6). Synthetic data only, even in `live` mode.
- New env vars go into `.env.example` and this table in the same change.
