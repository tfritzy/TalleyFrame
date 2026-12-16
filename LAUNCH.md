# Launching Tallyframe

Everything deploys from GitHub Actions. Nothing deploys until the repository variable `DEPLOY_ENABLED` is `true`. Then:

- **QA** (`https://qa.tallyframe.app`) deploys on every push to `main`.
- **Production** (`https://tallyframe.app`) deploys when you run the workflow by hand: Actions → CI and deploy → Run workflow → target `production`.

Each one has its own Railway project, database, Modal worker, Pages project and Stripe webhook. They share the R2 bucket (every key starts with a random ID, and cleanup only touches its own records) and the Stripe test-mode account.

The app's settings live on Railway, as variables on each project's `api` service. The deploy job reads them from there with that project's token and passes the ones the GPU worker needs to Modal, so GitHub only holds the Railway and Cloudflare tokens.

## What's already set up

| Service | State |
| --- | --- |
| Railway (QA) | Project `tallyframe` (US East) with `Postgres` and an empty `api` service at `https://api-production-d3b6890c.up.railway.app`. Postgres has a public TCP proxy so the Modal worker can reach it. Every variable QA needs is set. |
| Railway (production) | Not set up yet. A spare project, `tallyframe-qa`, has its own `Postgres` and `api` and can become production. |
| Cloudflare | Domain `tallyframe.app`. R2 bucket `tallyframe` with CORS for `https://tallyframe.app`, `https://www.tallyframe.app` and `https://qa.tallyframe.app`. Pages project `tallyframe` with the apex and `www`, and Pages project `tallyframe-qa` with `qa.tallyframe.app`. |
| Stripe (test mode) | Products Starter ($14/month) and Pro ($49/month). Webhooks to `https://tallyframe.app/api/v1/stripe/webhook` and `https://qa.tallyframe.app/api/v1/stripe/webhook` with the four events the app uses. Customer portal with plan switching between Starter and Pro. |
| Resend | Domain `tallyframe.app`, verified. Sending-only API keys `tallyframe-api` (used by QA) and `tallyframe-qa`, both limited to that domain. |
| Modal | QA uses the app `tallyframe-qa`; production will use `tallyframe`. |
| Neon | Not used. Postgres runs on Railway. |

Variables on the QA `api` service (project `tallyframe`):

`PUBLIC_URL` (`https://qa.tallyframe.app`), `SECRET_KEY`, `DATABASE_URL` (references Postgres), `WORKER_DATABASE_URL` (references the Postgres TCP proxy), `API_ORIGIN`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (for the QA webhook), `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `RESEND_API_KEY`, `EMAIL_FROM` (`Tallyframe QA <qa@tallyframe.app>`), `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`, `MODAL_APP` (`tallyframe-qa`).

## What's left for QA

### 1. Add two GitHub secrets

GitHub → the repo → Settings → Secrets and variables → Actions → Secrets.

| Secret | Where to get it |
| --- | --- |
| `RAILWAY_TOKEN` | Railway → `tallyframe` → Settings → Tokens → create a **project token** for its `production` environment. |
| `CLOUDFLARE_API_TOKEN` | Cloudflare → My Profile → API Tokens → Create token → Custom token, with **Account → Cloudflare Pages → Edit**. Covers both Pages projects. |

### 2. Turn on deploys

Add the repository **variable** `DEPLOY_ENABLED` = `true` (Secrets and variables → Actions → Variables). The next push to `main` deploys QA, or run the workflow by hand with target `qa`. After the tests pass, the deploy job:

- reads the settings from the Railway `api` service and stops with a clear error if any are missing,
- pushes the worker's settings to a Modal secret named after `MODAL_APP` and deploys that GPU worker,
- deploys the API to Railway (migrations run before each release),
- builds the site and deploys it to the Cloudflare Pages project `tallyframe-qa`.

The first deploy takes longer because Modal builds the GPU image and downloads the models. Modal needs a payment method on the account before it runs GPUs.

Optional: add `CONTACT_EMAIL` on the `api` service, the support address shown on the Terms and Privacy pages.

## What's left for production

1. A Railway project for production with `Postgres` (with a public TCP proxy) and an `api` service with a public domain, in US East. The spare `tallyframe-qa` project already has these.
2. On its `api` service, the same variables as QA, except: `PUBLIC_URL` = `https://tallyframe.app`, its own `SECRET_KEY`, `API_ORIGIN` = its own domain, `STRIPE_WEBHOOK_SECRET` from the `https://tallyframe.app/...` webhook (Stripe → Developers → Webhooks → that endpoint → Signing secret), `EMAIL_FROM` = `Tallyframe <hello@tallyframe.app>`, and `MODAL_APP` = `tallyframe` (or leave it out).
3. The GitHub secret `RAILWAY_TOKEN_PRODUCTION`: a project token for that project's environment.
4. Read and edit the draft Terms and Privacy pages (see `legal/README.md`).
5. Actions → CI and deploy → Run workflow → target `production`. It deploys to the Pages project `tallyframe`.

## Stripe customer portal

Stripe → Settings → Billing → Customer portal → turn off **Pause subscriptions**. (Paused subscriptions drop to the free plan in the app, so it's safe either way, but turning it off avoids confusing customers.)

## Switching Stripe to live mode

In live mode, create the Starter and Pro products and the production webhook again (same URL and events), then replace `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER` and `STRIPE_PRICE_PRO` on the production `api` service and redeploy. Keep QA on test mode.

## Changing the domain

Update `PUBLIC_URL` on Railway, add the new domain to the Pages project, update the Stripe webhook URL and the Resend domain, and run `deploy/r2_cors.py` with the R2 variables and an R2 token that has Admin Read & Write to update the bucket's CORS.

## What runs where

- **Railway:** the API, always on, and Postgres. Every 15 minutes the API retries stuck counts, deletes expired results and clears abandoned uploads. Running more than one API instance is fine; only one does this at a time.
- **Modal:** the GPU worker. The API starts one per count and Modal retries it if a machine fails. A retried count picks up from progress saved about once a minute, and a retried live stream keeps the minutes it already recorded and records only the rest. Nothing runs, and nothing is billed, when no video is processing.
- **Cloudflare:** the site, and video storage in R2.

## Costs at rest

With no traffic you pay for the always-on API and database on Railway, twice (production and QA), and for stored videos in R2 (free results are deleted after 7 days, paid after 30 or 90). GPU time is billed only while a count is processing. Prices, plan limits and multipliers live in `api/tallyframe/plans.py`; minute packs and one-video payments are created on the fly and need no Stripe products.
