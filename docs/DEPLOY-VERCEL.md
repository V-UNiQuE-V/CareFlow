# Deploy CareFlow on Vercel (step by step)

CareFlow is a prototype with **synthetic data only**. This guide puts a demo online. Do not put real patient data in it.

## Why a hosted database is needed

CareFlow stores everything in a SQLite file (`data/careflow.db`). Vercel's filesystem is read-only and is wiped between runs, so saves, approvals and the audit log would fail or vanish. The fix is a **hosted libSQL database** (Turso, free tier). The code already speaks libSQL; it only needs two settings: `DATABASE_URL` and `DATABASE_AUTH_TOKEN`.

## Part 1. Create the database (Turso, about 5 minutes)

1. Go to <https://turso.tech> and sign up (GitHub login works).
2. Create a database, e.g. `careflow-demo`. Pick the region closest to your Vercel region.
3. Open the database. Copy its **URL** (looks like `libsql://careflow-demo-yourname.turso.io`).
4. Create a **token** (database page, "Generate token" / "Create token"). Copy it. Treat it like a password.

## Part 2. Fill the database once (from your computer)

The tables and the demo case are created by two commands. Run them from the project folder. In Git Bash:

```bash
export DATABASE_URL="libsql://careflow-demo-yourname.turso.io"
export DATABASE_AUTH_TOKEN="paste-the-token-here"
npx pnpm@9.15.9 install
npx pnpm@9.15.9 db:seed
```

It prints `seeded CF-DEMO-001; patient access token: <token>`. **Save that patient token**: the patient page is `https://<your-site>/p/<token>`.

Run `db:seed` **once** on an empty database. To start over, create a new empty Turso database (the `--reset` option only works on local files) and seed again.

## Part 3. Deploy on Vercel

1. Push this repo to GitHub (it is already at `V-UNiQuE-V/CareFlow`, branch `main`).
2. Go to <https://vercel.com/v-unique-v> → **Add New… → Project** → import `CareFlow`.
3. Framework preset: **Next.js** (auto-detected). Leave build and install commands as default (Vercel uses pnpm from the lockfile). Node version 20 or newer.
4. Open **Environment Variables** and add:

| Name | Value |
|---|---|
| `DATABASE_URL` | the `libsql://…` URL from Part 1 |
| `DATABASE_AUTH_TOKEN` | the token from Part 1 |
| `LLM_MODE` | `fixture` (recommended, see Part 4) |

5. Click **Deploy**. Open the URL, pick **"Who is signing in?"**, choose a person, then follow the README's "Try it in 10 minutes".

### Check before you share the link

- **Anyone with the link can act as any role.** Sign-in is a demo switcher, not real authentication. Keep the data synthetic. In Vercel, project **Settings → Deployment Protection** can require a Vercel login to view the site.
- The cookie is `secure` in production, which is fine on Vercel's https.
- Seeded due times are placeholders, so tasks may show "overdue". This is expected.
- Redeploys do not reset the database. Saved changes stay in Turso.

## Part 4. AI: keep it free and safe

The app works with **no key at all**:

- `LLM_MODE=fixture` → the AI buttons return recorded sample answers for the demo case `CF-DEMO-001`. No account, no cost, same result every time. **Use this for the Vercel demo.**
- `LLM_MODE` unset or `off` → every AI control says AI is off. The app still works by hand.
- `LLM_MODE=live` → a real model answers on every click, for any case. On a public link, strangers can use up your free quota, so use it only for a private test.

### Getting a free key (only if you want `live`)

Never paste a key into chat, a commit or the README. Put it only in `.env` (local) or Vercel's Environment Variables.

| Provider | Where | Free? | Set these |
|---|---|---|---|
| **Groq** (open models such as `gpt-oss-20b`) | <https://console.groq.com/keys> → Create API Key | Free tier with rate limits | `LLM_MODE=live`, `LLM_PROVIDER=groq`, `GROQ_API_KEY=…`, optional `LLM_MODEL=openai/gpt-oss-20b` |
| **OpenRouter** (many models, some free ones end in `:free`) | <https://openrouter.ai/keys> → Create Key | Free models with daily request limits (higher if you add credit) | `LLM_PROVIDER=openrouter`, `OPENROUTER_API_KEY=…`, `LLM_BASE_URL=https://openrouter.ai/api/v1` (**with the slash**: `api/v1`), `LLM_MODEL=<a model id>` |
| **Anthropic** (default provider, paid) | <https://console.anthropic.com> | Not free | `ANTHROPIC_API_KEY=…` |

Limits and free model names change often. Check the provider's page before relying on them.

Other free routes that `[ASSUMED]` could work through the OpenRouter-style adapter (any OpenAI-compatible endpoint via `LLM_BASE_URL`), **not tested here**: Google AI Studio's OpenAI-compatible endpoint, Cerebras, Hugging Face. A local open-source model (Ollama) also speaks that format, but it only runs on your own computer, not on Vercel.

Whichever model you use, the guards still reject any draft that claims an approval, clearance, payment or discharge, and a draft stays a draft until a doctor approves it.

## Part 5. Local `.env` (copy this into a file named `.env`, fill in only what you use)

```
LLM_MODE=fixture
LLM_PROVIDER=groq
ANTHROPIC_API_KEY=
GROQ_API_KEY=
OPENROUTER_API_KEY=
# LLM_BASE_URL=https://openrouter.ai/api/v1
# LLM_MODEL=
# Only for a hosted database:
# DATABASE_URL=libsql://...
# DATABASE_AUTH_TOKEN=
```

Save the same block as `.env.example` (without real values) so the next person knows the names. Never commit `.env`.

## If something goes wrong

| Symptom | Likely cause |
|---|---|
| Pages error with "SQLITE_READONLY" or "no such table" | `DATABASE_URL` not set on Vercel, or `db:seed` not run on that database |
| 401 / auth error from the database | `DATABASE_AUTH_TOKEN` missing or wrong |
| AI buttons say "AI is off" | `LLM_MODE` not set on Vercel (redeploy after adding variables) |
| AI says "service unavailable" in live mode | wrong key, model id, or missing `/` in `LLM_BASE_URL` |
| Sign-in list is empty | the database was not seeded |
