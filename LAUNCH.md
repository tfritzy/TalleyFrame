# Launching Tallyframe

Do these in order. Each step says which value to copy. Every value ends up as a GitHub Actions secret (step 9), and the GitHub workflow deploys everything from there. Never paste a key into chat, an issue or a commit.

Everything except the database URL, Stripe and email can be changed later. Stripe can stay in test mode until you are ready to take real money.

## 0. GitHub repository

1. Connect your GitHub account to Claude at https://claude.ai/connect-github, and install the Claude GitHub app on the repository when asked.
2. Create an empty repository named `tallyframe` (or ask Claude to create a private one), and tell Claude its name. Claude pushes the code there.
3. The secrets in step 9 go into that repository's settings. Claude never needs to see them.

## 1. Domain (Cloudflare)

1. Sign up at cloudflare.com and add your domain (buy it in Cloudflare Registrar, or point an existing domain's nameservers at Cloudflare).
2. Decide your site address, for example `https://tallyframe.app`. This is `PUBLIC_BASE_URL`.
3. Decide a support address on that domain, for example `support@tallyframe.app`. This is `SUPPORT_EMAIL`. Cloudflare Email Routing (Email > Email Routing) can forward it to your inbox for free.

## 2. Database (Neon)

1. Sign up at neon.tech and create a project. Pick the region closest to Modal's default (AWS us-east-1).
2. Dashboard > your project > **Connect**. Choose the pooled connection string and copy it.
   - `DATABASE_URL`, for example `postgresql://user:pass@ep-xxx-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require`
3. Nothing else to do: the app creates its tables on first start.

## 3. File storage (Cloudflare R2)

1. Cloudflare dashboard > **R2 Object Storage** > Create bucket, named `tallyframe`. R2 asks for a card even on the free tier.
   - `S3_BUCKET=tallyframe`
2. R2 overview page, right side: **Account ID**.
   - `S3_ENDPOINT_URL=https://<ACCOUNT_ID>.r2.cloudflarestorage.com`
3. R2 > **Manage API tokens** > Create API token, permission "Object Read & Write", limited to the `tallyframe` bucket.
   - `S3_ACCESS_KEY_ID`: "Access Key ID"
   - `S3_SECRET_ACCESS_KEY`: "Secret Access Key" (shown once)
4. Bucket > **Settings** > CORS policy. Browsers upload straight to R2 and play videos from it, so paste this with your domain:

```json
[
  {
    "AllowedOrigins": ["https://tallyframe.app"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag", "Content-Length"],
    "MaxAgeSeconds": 3600
  }
]
```

## 4. Email for sign-in links (Resend)

1. Sign up at resend.com. **Domains** > Add domain > your domain. Add the DNS records it shows in Cloudflare (DNS > Records) and wait for "Verified".
2. **API Keys** > Create API key with "Sending access".
   - `RESEND_API_KEY` 
   - `EMAIL_FROM=Tallyframe <hello@tallyframe.app>` (any address on the verified domain)

Without this, nobody can sign in, because sign-in is by emailed link.

## 5. Payments (Stripe, test mode first)

Leave the dashboard's **Test mode** switch on until launch. Test keys start with `sk_test_`.

1. **Product catalog** > Add product, three times. Copy each price's ID (starts with `price_`):
   - "Starter", $14.00, recurring monthly: `STRIPE_PRICE_STARTER`
   - "Pro", $49.00, recurring monthly: `STRIPE_PRICE_PRO`
   - "500 extra minutes", $15.00, one-time: `STRIPE_PRICE_MINUTES`
   The single-video price is computed per video, so it needs no product.
2. **Developers > API keys** > Secret key.
   - `STRIPE_SECRET_KEY` 
3. **Developers > Webhooks** > Add endpoint:
   - URL: `https://tallyframe.app/api/billing/webhook`
   - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
   - After saving, reveal the **Signing secret**: `STRIPE_WEBHOOK_SECRET`
4. **Settings > Billing > Customer portal**: turn on "Cancel subscriptions" and "Switch plans" (add Starter and Pro), then save. The "Manage billing" button opens this.
5. **Settings > Business details** and **Public details**: your business name, support email and statement descriptor. Stripe shows these on checkout and receipts.

To go live: switch off test mode, repeat steps 1 to 3 (live mode has its own products, keys and webhook), and replace the five Stripe secrets in GitHub.

## 6. Shared proxy secret

Make one long random string, for example by running `openssl rand -hex 32` on your computer. This is `PROXY_SECRET`. It lets the API trust the visitor address that the website passes along, which the rate limits use.

## 7. Modal (API and GPU workers)

1. Sign up at modal.com.
2. Dashboard > **Settings** > **API Tokens** > New token. Copy both values:
   - `MODAL_TOKEN_ID`
   - `MODAL_TOKEN_SECRET`

You don't create the Modal secret or run any deploy command yourself: the GitHub workflow does both on every push.

## 8. Cloudflare Pages access

1. Cloudflare dashboard > your profile (top right) > **API Tokens** > Create Token > Create Custom Token. Give it the permission **Account > Cloudflare Pages > Edit** for your account.
   - `CLOUDFLARE_API_TOKEN`
2. The **Account ID** is on the right side of your domain's Overview page (it's the same one you used for R2).
   - `CLOUDFLARE_ACCOUNT_ID`

## 9. GitHub: where every key goes

Keys go into GitHub, never into chat. Don't paste any of these values into a message to Claude or anyone else.

In the repository: **Settings** > **Secrets and variables** > **Actions** > **New repository secret**. Add each of these with exactly this name:

| Secret | Comes from | Where to find it |
|---|---|---|
| `PUBLIC_BASE_URL` | You | Your site address, like `https://tallyframe.app` (step 1) |
| `SUPPORT_EMAIL` | You | Your support address (step 1) |
| `DATABASE_URL` | Neon | Project > Connect, pooled string (step 2) |
| `S3_ENDPOINT_URL` | Cloudflare R2 | `https://<Account ID>.r2.cloudflarestorage.com` (step 3) |
| `S3_BUCKET` | Cloudflare R2 | `tallyframe` (step 3) |
| `S3_ACCESS_KEY_ID` | Cloudflare R2 | R2 > Manage API tokens (step 3) |
| `S3_SECRET_ACCESS_KEY` | Cloudflare R2 | Same token, shown once (step 3) |
| `RESEND_API_KEY` | Resend | API Keys (step 4) |
| `EMAIL_FROM` | You | Like `Tallyframe <hello@tallyframe.app>` (step 4) |
| `STRIPE_SECRET_KEY` | Stripe | Developers > API keys (step 5) |
| `STRIPE_WEBHOOK_SECRET` | Stripe | Developers > Webhooks > your endpoint > Signing secret (step 5) |
| `STRIPE_PRICE_STARTER` | Stripe | Product catalog > Starter > price ID (step 5) |
| `STRIPE_PRICE_PRO` | Stripe | Product catalog > Pro > price ID (step 5) |
| `STRIPE_PRICE_MINUTES` | Stripe | Product catalog > 500 extra minutes > price ID (step 5) |
| `PROXY_SECRET` | You | The random string (step 6) |
| `MODAL_TOKEN_ID` | Modal | Settings > API Tokens (step 7) |
| `MODAL_TOKEN_SECRET` | Modal | Same token (step 7) |
| `CLOUDFLARE_API_TOKEN` | Cloudflare | Profile > API Tokens (step 8) |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare | Domain Overview page (step 8) |

### What happens on each push to main

The workflow in `.github/workflows/deploy.yml`:

1. Runs the backend and frontend tests. Nothing deploys if they fail.
2. Checks that all 19 secrets are set and names any that are missing.
3. Copies the app's secrets into a Modal secret named `tallyframe`.
4. Deploys the API and GPU workers to Modal. Modal bills by the second and scales to zero.
5. Builds the website and deploys it to a Cloudflare Pages project named `tallyframe`, pointing it at the Modal API.

Pull requests run only the tests.

### After the first successful deploy

1. Cloudflare dashboard > **Workers & Pages** > `tallyframe` > **Custom domains** > add your domain. Until then the site is at `https://tallyframe.pages.dev`.
2. If you change `PUBLIC_BASE_URL` or any key later, update the GitHub secret and re-run the workflow (Actions > Test and deploy > Run workflow).

## 10. Check it

1. Open the site, sign in with your email, and count a short video on the free plan.
2. Draw a line, open the report, and download the CSV.
3. Buy Starter with Stripe's test card `4242 4242 4242 4242`, any future date and any CVC. Your plan should change within a few seconds.
4. Sign out, then pay for one video as a guest with the same test card. The results email should arrive when the count finishes.
5. In Stripe, check the webhook endpoint shows only successful (200) deliveries.

Before taking real money: have the Terms and Privacy drafts on the site reviewed, switch Stripe to live (step 5), put the live Stripe values into the GitHub secrets, and re-run the workflow.
