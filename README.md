# IPO Pulse India — Cloudflare deployment bundle

## What is connected
- IPO calendar fields and issue metadata are read from the public `ipos.markets` issue index.
- The backend filters IPOs to current/live or future/upcoming dates and includes both Mainboard and SME. Use the dashboard buttons to filter.
- It requests per-symbol category subscription data from the documented public `ipos.markets` subscription API.
- Cloudflare Worker serves the site and `/api/ipos`, caches the last successful response in KV, and has a 10-minute Cron Trigger.
- Opening/reopening the site causes the browser to request `/api/ipos`; the backend refreshes if its cache is older than 10 minutes.

## Important limitations
1. This is a deployable integration, not a live verified production feed until deployed and tested. The subscription API response can evolve; if the upstream JSON field names differ, category subscription rows may show blank. No values are fabricated.
2. GMP is deliberately shown as unavailable. No authorized independent live GMP feed with confirmed republication rights has been established. Do not scrape/copy a third-party GMP website without checking its terms and current legal position.
3. IPO issue data is attributed to ipos.markets. Review its current API/data terms and attribution requirements before public use.
4. Exchange/issuer data may be delayed. A 10-minute polling interval does not mean upstream data changes every 10 minutes.
5. The site includes both Mainboard and SME. Use the filters to view either.
6. No domain name is included; Cloudflare provides a free `workers.dev` subdomain.

## Deploy (free tier)

### A. Create a Cloudflare account
1. Open https://dash.cloudflare.com/sign-up and create/sign into your account.
2. In the dashboard, go to **Workers & Pages → KV** (or **Storage & databases → KV**).
3. Create a KV namespace named `IPO_CACHE`.
4. Copy its Namespace ID.

### B. Upload this project to GitHub
1. Create a new GitHub repository, e.g. `ipo-pulse-india`.
2. Extract this ZIP on your computer.
3. Upload all files/folders from this project to the repository root (not the enclosing folder).

### C. Configure and deploy with Wrangler
Cloudflare Workers with static assets + scheduled trigger is used here. Easiest reliable path:
1. Install Node.js LTS on a computer.
2. Download/clone your GitHub repository.
3. In `wrangler.json`, replace `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` with the KV Namespace ID copied above.
4. Open a terminal in the project folder and run:
   `npx wrangler login`
   `npx wrangler deploy`
5. Follow the browser authorization prompt. Cloudflare will show the deployed `workers.dev` URL.

If you prefer no terminal, use Cloudflare's Git integration with a Workers project; configure the build/deploy command to run `npx wrangler deploy` and add the KV namespace binding in the project configuration. Do not deploy as a plain static Pages site because the API and cron worker are required.

### D. Verify
Open `https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/api/ipos`.
You should receive JSON with `updatedAt`, `fetchedAt`, and `ipos`.
Then open the root URL to see IPO Pulse India.

### E. Add to Android home screen
1. Open the deployed HTTPS URL in Chrome on Android.
2. Tap ⋮ → **Add to Home screen** or **Install app**.
3. Confirm. The shortcut opens the dashboard.

## Free-tier notes
Cloudflare lists a Workers Free allocation of 100,000 requests/day. KV includes 1 GB storage and 1,000 writes/day on the free tier. The scheduled job runs 144 times/day at 10-minute intervals, well within the stated KV write allowance for this single-cache use case. Check current limits before relying on them. Cloudflare Cron Triggers run in UTC.
