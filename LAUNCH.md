# Launching Tallyframe

Everything deploys from GitHub Actions when you push to `main`. Nothing deploys until the repository variable `DEPLOY_ENABLED` is `true`.

The app's settings live on Railway, as variables on the `api` service. The deploy job reads them from there with the Railway project token and passes the ones the GPU worker needs to Modal, so GitHub only holds two secrets.

## What's already set up

| Service | State |
| --- | --- |
| Railway | Project `tallyframe` (US East) with `Postgres` and an empty `api` service. `api` has the domain `https://api-production-d3b6890c.up.railway.app`. Postgres has a public TCP proxy so the Modal worker can reach it. |
| Cloudflare | Domain `tallyframe.app`. R2 bucket `tallyframe` with CORS for `https://tallyframe.app` and `https://www.tallyframe.app`. Pages project `tallyframe` with both domains attached. |
| Stripe (test mode) | Products Starter ($14/month) and Pro ($49/month). Webhook to `https://tallyframe.app/api/v1/stripe/webhook` with the four events the app uses. Customer portal with plan switching between Starter and Pro. |
| Resend | Domain `tallyframe.app`, verified. A sending-only API key named `tallyframe-api`, limited to that domain. |
| Neon | Not used. Postgres runs on Railway. |

Variables already set on the Railway `api` service:

`PUBLIC_URL`, `SECRET_KEY`, `DATABASE_URL` (references Postgres), `WORKER_DATABASE_URL` (references the Postgres TCP proxy), `API_ORIGIN`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `RESEND_API_KEY`, `EMAIL_FROM` (`Tallyframe <hello@tallyframe.app>`).

## What's left

### 1. Add these variables to the Railway `api` service

Railway → `tallyframe` → `api` → Variables → New variable. Add them all, then deploy nothing yet (the first deploy comes from GitHub).

| Variable | Where to get it |
| --- | --- |
| `R2_ACCESS_KEY_ID` | Cloudflare → R2 → Manage API tokens → Create API token. Permission **Object Read & Write**, applied to the bucket `tallyframe` only. Copy the Access Key ID. |
| `R2_SECRET_ACCESS_KEY` | The Secret Access Key shown with the token above. |
| `STRIPE_SECRET_KEY` | Stripe (test mode) → Developers → API keys → Secret key, `sk_test_…`. |
| `STRIPE_WEBHOOK_SECRET` | Stripe (test mode) → Developers → Webhooks → the `tallyframe.app` endpoint → Signing secret → Reveal, `whsec_…`. |
| `MODAL_TOKEN_ID` | Modal → Settings → API tokens → New token. The API uses it to start counts, and the deploy uses it to publish the worker. |
| `MODAL_TOKEN_SECRET` | Shown with the token above. |
| `CONTACT_EMAIL` | Optional. The support address shown on the Terms and Privacy pages. |

Modal needs a payment method on the account before it runs GPUs.

### 2. Add two GitHub secrets

GitHub → the repo → Settings → Secrets and variables → Actions → Secrets.

| Secret | Where to get it |
| --- | --- |
| `RAILWAY_TOKEN` | Railway → `tallyframe` → Settings → Tokens → create a **project token** for `production`. |
| `CLOUDFLARE_API_TOKEN` | Cloudflare → My Profile → API Tokens → Create token → Custom token, with **Account → Cloudflare Pages → Edit**. |

### 3. Stripe customer portal

Stripe → Settings → Billing → Customer portal → turn off **Pause subscriptions**. (Paused subscriptions drop to the free plan in the app, so it's safe either way, but turning it off avoids confusing customers.)

### 4. Go live

1. Read and edit the draft Terms and Privacy pages (see `legal/README.md`).
2. Add the repository **variable** `DEPLOY_ENABLED` = `true` (Secrets and variables → Actions → Variables).
3. Push to `main`, or rerun the workflow from the Actions tab. After the tests pass, the deploy job:
   - reads the settings from the Railway `api` service and stops with a clear error if any are missing,
   - pushes the worker's settings to a Modal secret called `tallyframe` and deploys the GPU worker,
   - deploys the API to Railway (migrations run before each release),
   - builds the site and deploys it to the Cloudflare Pages project `tallyframe`.

The first deploy takes longer because Modal builds the GPU image and downloads the models.

### 5. Switching Stripe to live mode

In live mode, create the Starter and Pro products and the webhook again (same URL and events), then replace `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER` and `STRIPE_PRICE_PRO` on the Railway `api` service and redeploy.

## Changing the domain

Update `PUBLIC_URL` on Railway, add the new domain to the Pages project, update the Stripe webhook URL and the Resend domain, and run `deploy/r2_cors.py` with the R2 variables and an R2 token that has Admin Read & Write to update the bucket's CORS.

## What runs where

- **Railway:** the API, always on, and Postgres. Every 15 minutes the API retries stuck counts, deletes expired results and clears abandoned uploads. Running more than one API instance is fine; only one does this at a time.
- **Modal:** the GPU worker. The API starts one per count and Modal retries it if a machine fails. A retried count picks up from progress saved about once a minute, and a retried live stream keeps the minutes it already recorded and records only the rest. Nothing runs, and nothing is billed, when no video is processing.
- **Cloudflare:** the site, and video storage in R2.

## Costs at rest

With no traffic you pay for the always-on API and database on Railway, and for stored videos in R2 (free results are deleted after 7 days, paid after 30 or 90). GPU time is billed only while a count is processing. Prices, plan limits and multipliers live in `api/tallyframe/plans.py`; minute packs and one-video payments are created on the fly and need no Stripe products.
