# Launching Tallyframe

Everything deploys from GitHub Actions when you push to `main`. Nothing is deployed until you set the repository variable `DEPLOY_ENABLED` to `true`, so you can add the accounts and secrets below first.

All keys live in **GitHub → Settings → Secrets and variables → Actions → Secrets**. The deploy job copies the keys to Railway and Modal itself, so you never set them there by hand.

## 1. Accounts

| Service | What it's for | Cost to start |
| --- | --- | --- |
| [Cloudflare](https://dash.cloudflare.com) | Hosts the site (Pages) and stores videos (R2) | Free tier, R2 has no egress fees |
| [Railway](https://railway.com) | Runs the API and the Postgres database, always on | Usage-based, a few dollars a month at low traffic |
| [Modal](https://modal.com) | Runs the GPU counting, only while a video processes | Pay per second of GPU use; needs a payment method for GPUs |
| [Stripe](https://stripe.com) | Subscriptions, minute packs and one-video payments | Per-transaction fees |
| [Resend](https://resend.com) | Sign-in links and "results ready" emails | Free tier |

You also need a domain for the site (for example `tallyframe.com`) that you can add DNS records to, ideally on Cloudflare.

## 2. Secrets

| Secret | Where to find it |
| --- | --- |
| `PUBLIC_URL` | The site's address with no trailing slash, e.g. `https://tallyframe.com`. Used in emails, Stripe redirects and storage CORS. |
| `SECRET_KEY` | Make one: `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Signs sessions and results links; changing it signs everyone out. |
| `RAILWAY_TOKEN` | Railway → your project → Settings → Tokens → create a **project token** for the production environment. |
| `WORKER_DATABASE_URL` | Railway → the Postgres service → Variables → `DATABASE_PUBLIC_URL`. The GPU worker on Modal uses this to write progress and results. The API itself connects over Railway's private network. |
| `API_ORIGIN` | Railway → the `api` service → Settings → Networking → Generate domain. Use it with `https://`, e.g. `https://api-production-1234.up.railway.app`. The site forwards `/api` requests here. |
| `MODAL_TOKEN_ID` | Modal → Settings → API tokens → New token. Used to deploy the worker and by the API to start counts. |
| `MODAL_TOKEN_SECRET` | Shown with the token above. |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard → any domain's overview page, right column, or Workers & Pages → Account details. |
| `CLOUDFLARE_API_TOKEN` | Cloudflare → My Profile → API Tokens → Create token → "Edit Cloudflare Workers" template, plus Account → Cloudflare Pages → Edit. |
| `R2_ACCOUNT_ID` | Same as `CLOUDFLARE_ACCOUNT_ID`. |
| `R2_BUCKET` | Cloudflare → R2 → Create bucket, e.g. `tallyframe`. Keep it private. |
| `R2_ACCESS_KEY_ID` | R2 → Manage R2 API tokens → Create API token with **Object Read & Write** and **Admin Read & Write** on that bucket (admin is needed so the deploy can set CORS). |
| `R2_SECRET_ACCESS_KEY` | Shown with the token above. |
| `STRIPE_SECRET_KEY` | Stripe → Developers → API keys → Secret key (`sk_live_…`, or `sk_test_…` while testing). |
| `STRIPE_PRICE_STARTER` | Stripe → Product catalog → Add product "Starter", recurring $14/month. Copy the price ID (`price_…`). |
| `STRIPE_PRICE_PRO` | Same for "Pro", recurring $49/month. |
| `STRIPE_WEBHOOK_SECRET` | Stripe → Developers → Webhooks → Add endpoint `https://<your domain>/api/v1/stripe/webhook` with events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`. Copy the signing secret (`whsec_…`). |
| `RESEND_API_KEY` | Resend → API Keys → Create API key (sending access). |
| `EMAIL_FROM` | The sender, e.g. `Tallyframe <hello@tallyframe.com>`. Its domain must be verified in Resend → Domains. |
| `CONTACT_EMAIL` | Optional. The support address shown on the Terms and Privacy pages. |

Minute packs and one-video payments are created on the fly, so they need no Stripe products. Prices, plan limits and multipliers live in `api/tallyframe/plans.py`.

In Stripe, also turn on the customer portal (Settings → Billing → Customer portal) so people can change or cancel plans.

## 3. Set up Railway

1. Create a project in Railway.
2. Add a database: **+ Create → Database → PostgreSQL**. Keep the service name `Postgres`.
3. Add an empty service for the API: **+ Create → Empty service**, and name it `api`. Don't connect it to the GitHub repo; GitHub Actions deploys it so it gets the same tested code and keys as the rest.
4. Generate a domain for `api` (Settings → Networking) and save it as `API_ORIGIN`.

## 4. Go live

1. Add all the secrets above.
2. Add the repository **variable** `DEPLOY_ENABLED` = `true` (Secrets and variables → Actions → Variables).
3. Push to `main`, or run the workflow by hand from the Actions tab. After the tests pass, the deploy job:
   - pushes the worker's keys to a Modal secret called `tallyframe` and deploys the GPU worker,
   - sets the API's variables on Railway, links its database, and deploys it (migrations run before each release),
   - sets CORS on the R2 bucket so browsers can upload and play videos,
   - builds the site and deploys it to a Cloudflare Pages project called `tallyframe`.
4. In Cloudflare → Workers & Pages → tallyframe → Custom domains, add your domain.
5. Before going live, read and edit the draft Terms and Privacy pages (see `legal/README.md`).

The first deploy takes longer because Modal builds the GPU image and downloads the models.

## What runs where

- **Railway:** the API, always on, and Postgres. Every 15 minutes the API retries stuck counts, deletes expired results and clears abandoned uploads. Running more than one API instance is fine; only one does this at a time.
- **Modal:** the GPU worker. The API starts one per count and Modal retries it if a machine fails. A retried count picks up from progress saved about once a minute, and a retried live stream keeps the minutes it already recorded and records only the rest. Nothing runs, and nothing is billed, when no video is processing.
- **Cloudflare:** the site, and video storage in R2.

## Costs at rest

With no traffic you pay for the always-on API and database on Railway, and for stored videos in R2 (free results are deleted after 7 days, paid after 30 or 90). GPU time is billed only while a count is processing.
