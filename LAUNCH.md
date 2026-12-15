# Launching Tallyframe

Everything deploys from GitHub Actions when you push to `main`. Nothing is deployed until you set the repository variable `DEPLOY_ENABLED` to `true`, so you can add the accounts and secrets below first.

All keys live in **GitHub → Settings → Secrets and variables → Actions → Secrets**. The deploy job pushes the app's keys to Modal itself, so you never set them in Modal by hand.

## 1. Accounts

| Service | What it's for | Cost to start |
| --- | --- | --- |
| [Cloudflare](https://dash.cloudflare.com) | Hosts the site (Pages) and stores videos (R2) | Free tier, R2 has no egress fees |
| [Modal](https://modal.com) | Runs the API and the GPU workers, scales to zero | Pay per second of use; needs a payment method for GPUs |
| [Neon](https://neon.tech) | Postgres database, scales to zero | Free tier |
| [Stripe](https://stripe.com) | Subscriptions, minute packs and one-video payments | Per-transaction fees |
| [Resend](https://resend.com) | Sign-in links and "results ready" emails | Free tier |

You also need a domain for the site (for example `tallyframe.com`) that you can add DNS records to, ideally on Cloudflare.

## 2. Secrets

| Secret | Where to find it |
| --- | --- |
| `PUBLIC_URL` | The site's address with no trailing slash, e.g. `https://tallyframe.com`. Used in emails, Stripe redirects and storage CORS. |
| `SECRET_KEY` | Make one: `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Signs sessions and results links; changing it signs everyone out. |
| `DATABASE_URL` | Neon → your project → Connection details. Use the **direct** connection string (not the pooled one), with `sslmode=require`. |
| `MODAL_TOKEN_ID` | Modal → Settings → API tokens → New token. |
| `MODAL_TOKEN_SECRET` | Shown with the token above. |
| `API_ORIGIN` | The API's Modal address: `https://<your-modal-workspace>--tallyframe-api.modal.run`. Your workspace name is in the Modal dashboard URL; the first deploy also prints this address. |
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

## 3. Go live

1. Add all the secrets above.
2. Add the repository **variable** `DEPLOY_ENABLED` = `true` (Secrets and variables → Actions → Variables).
3. Push to `main`, or run the workflow by hand from the Actions tab. The deploy job:
   - pushes the app's keys to a Modal secret called `tallyframe`,
   - sets CORS on the R2 bucket so browsers can upload and play videos,
   - deploys the API, the GPU worker and the 15-minute cleanup job to Modal,
   - runs database migrations,
   - builds the site and deploys it to a Cloudflare Pages project called `tallyframe`.
4. In Cloudflare → Workers & Pages → tallyframe → Custom domains, add your domain.
5. Before going live, read and edit the draft Terms and Privacy pages (see `legal/README.md`).

The first deploy takes longer because Modal builds the GPU image and downloads the models.

## Costs at rest

With no traffic, nothing runs: Modal and Neon scale to zero and Pages is static. You pay for stored videos in R2 (free results are deleted after 7 days, paid after 30 or 90) and for GPU time while a count is processing.
