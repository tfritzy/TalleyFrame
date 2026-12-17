# Launching Tallyframe

Everything deploys from GitHub Actions:

- **QA** (`https://qa.tallyframe.app`) deploys on every push to `main`.
- **Production** (`https://tallyframe.app`) deploys when you run the workflow by hand: Actions → CI and deploy → Run workflow → target `production`.

Each one has its own Railway project, database, Modal worker, Pages project and Stripe webhook. They share the R2 bucket (every key starts with a random ID, and cleanup only touches its own records) and the Stripe test-mode account.

The app's settings live on Railway, as variables on each project's `api` service. The deploy job reads them from there with that project's token and passes the ones the GPU worker needs to Modal, so GitHub only holds the Railway and Cloudflare tokens.

## What's already set up

| Service | State |
| --- | --- |
| Railway (QA) | Project `tallyframe` (US East) with `Postgres` and an empty `api` service at `https://api-production-d3b6890c.up.railway.app`. Postgres has a public TCP proxy so the Modal worker can reach it. Every variable QA needs is set. |
| Railway (production) | Project `tallyframe-qa` (US East; the name is left over, rename it in Railway if you like) with its own `Postgres` (public TCP proxy) and `api` at `https://api-production-89c64e6f.up.railway.app`. |
| Cloudflare | Domain `tallyframe.app`. R2 bucket `tallyframe` with CORS for `https://tallyframe.app`, `https://www.tallyframe.app` and `https://qa.tallyframe.app`. Pages project `tallyframe` with the apex and `www`, and Pages project `tallyframe-qa` with `qa.tallyframe.app`. |
| Stripe (test mode) | Products Starter ($14/month) and Pro ($49/month). Webhooks to `https://tallyframe.app/api/v1/stripe/webhook` and `https://qa.tallyframe.app/api/v1/stripe/webhook` with the four events the app uses. Customer portal with plan switching between Starter and Pro. |
| Resend | Domain `tallyframe.app`, verified. Sending-only API keys `tallyframe-api` (used by QA) and `tallyframe-qa` (used by production), both limited to that domain. |
| Modal | QA uses the app `tallyframe-qa`; production will use `tallyframe`. |
| Neon | Not used. Postgres runs on Railway. |

Variables on the QA `api` service (project `tallyframe`):

`PUBLIC_URL` (`https://qa.tallyframe.app`), `SECRET_KEY`, `DATABASE_URL` (references Postgres), `WORKER_DATABASE_URL` (references the Postgres TCP proxy), `API_ORIGIN`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (for the QA webhook), `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `RESEND_API_KEY`, `EMAIL_FROM` (`Tallyframe QA <qa@tallyframe.app>`), `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`, `MODAL_APP` (`tallyframe-qa`), `PROXY_SECRET`.

## QA deploys

QA is private. Cloudflare Access lets only Tyler's email open `qa.tallyframe.app` and `tallyframe-qa.pages.dev` (sign in with a one-time code by email); only the Stripe webhook path is left open. Its GPU worker runs one container at a time, so extra counts wait in line. Production scales normally.

Both `api` services have a `PROXY_SECRET` variable. The deploy gives the same value to the site, which sends it with every API call, and the API refuses requests without it (except `/v1/health`). That keeps the Railway addresses from going around the site.

QA is fully set up. The GitHub secrets `RAILWAY_TOKEN` (a project token for the `tallyframe` project's `production` environment) and `CLOUDFLARE_API_TOKEN` (a custom token with **Account → Cloudflare Pages → Edit**, covering both Pages projects) are in place, and Modal has a payment method.

Every push to `main` deploys QA, or run the workflow by hand with target `qa`. After the tests pass, the deploy job:

- reads the settings from the Railway `api` service and stops with a clear error if any are missing,
- pushes the worker's settings to a Modal secret named after `MODAL_APP` and deploys that GPU worker,
- deploys the API to Railway (the API applies pending database migrations each time it starts),
- builds the site and deploys it to the Cloudflare Pages project `tallyframe-qa`.

Optional: add `CONTACT_EMAIL` on the `api` service, the support address shown on the Terms and Privacy pages.

Variables on the production `api` service (project `tallyframe-qa`):

`PUBLIC_URL` (`https://tallyframe.app`), `SECRET_KEY` (its own), `DATABASE_URL`, `WORKER_DATABASE_URL`, `API_ORIGIN` (`https://api-production-89c64e6f.up.railway.app`), `R2_ACCOUNT_ID`, `R2_BUCKET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `RESEND_API_KEY`, `EMAIL_FROM` (`Tallyframe <hello@tallyframe.app>`), `MODAL_APP` (`tallyframe`), `PROXY_SECRET`, and a `STRIPE_WEBHOOK_SECRET` that still holds the QA webhook's secret.

## What's left for production

1. On the production `api` service, add `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `STRIPE_SECRET_KEY`, `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`, with the same values as QA.
2. Replace `STRIPE_WEBHOOK_SECRET` there with the signing secret of the `https://tallyframe.app/api/v1/stripe/webhook` endpoint (Stripe → Developers → Webhooks → that endpoint → Signing secret → Reveal).
3. Add the GitHub secret `RAILWAY_TOKEN_PRODUCTION`: Railway → `tallyframe-qa` → Settings → Tokens → a project token for its `production` environment.
4. Read and edit the draft Terms and Privacy pages (see `legal/README.md`).
5. Actions → CI and deploy → Run workflow → target `production`. It deploys the worker as the Modal app `tallyframe`, the API to the production project and the site to the Pages project `tallyframe`.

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
