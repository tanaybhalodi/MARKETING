# Dealer Desk

Payment reminders and WhatsApp marketing for **Ahmedabad Home Appliances**, **Ahmedabad Home Appliances (Clock Division)** and **VK Associates**.

- **Dealers**: one record per mobile number (the Customer ID), imported from your Excel sheets and merged, never duplicated.
- **Payment Reminders**: upload the ledger workbook, keep balances per company, send reminders.
- **WhatsApp Marketing**: pick dealers by company, category, customer type and location, then send a message with price lists or product images.

Every send can go two ways:

- **Manual WhatsApp** opens each dealer's chat with the message already typed. You press send. No setup needed.
- **WhatsApp Cloud API** sends automatically. It needs a Meta business account and approved templates (see [Connect the WhatsApp Cloud API](#connect-the-whatsapp-cloud-api-optional)).

---

## Run it on your computer

Needs **Node.js 22** and **PostgreSQL 14 or newer**.

```bash
cp .env.example .env     # fill in DATABASE_URL, SECRET_KEY, ADMIN_EMAIL, ADMIN_PASSWORD
npm install
npm run db:migrate       # creates the tables
npm run db:seed          # adds the 3 companies, the product categories and the first admin
npm run dev              # open http://localhost:3000 and log in with ADMIN_EMAIL / ADMIN_PASSWORD
```

Make a `SECRET_KEY` with `openssl rand -base64 32`. Keep it safe: if it changes, the WhatsApp token saved in Settings must be entered again.

## Put it online

### Option A: free, with Render and Supabase

This costs nothing on the free plans. Render runs the app, Supabase keeps the database and the uploaded files, and cron-job.org keeps the app awake. Free plans change from time to time, so check each site's limits when you sign up.

1. **Code on GitHub**: create a private repository and upload this folder to it.
2. **Supabase** (database and files), at [supabase.com](https://supabase.com):
   - Create a project in the region *South Asia (Mumbai)*. Use a database password made of letters and numbers only.
   - Click *Connect*, choose *Session pooler* and copy the URI. Put your password in it and add `?sslmode=no-verify` at the end. That is your `DATABASE_URL`.
   - In *Storage*, create a private bucket named `media`. Then open *Storage → Settings → S3 Connection*, copy the endpoint and the region, and create an access key. These give `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`; `S3_BUCKET` is `media`.
3. **Render** (the app), at [render.com](https://render.com):
   - *New → Web Service*, connect GitHub and pick the repository. Language *Docker*, region *Singapore*, instance type *Free*.
   - Add the environment variables: `DATABASE_URL`, `SECRET_KEY` (a long random text), `ADMIN_EMAIL`, `ADMIN_PASSWORD` and the five `S3_*` values.
   - Create the service. The first build takes several minutes. When it is live, copy its address (`https://….onrender.com`), add it as `APP_URL` and save; Render redeploys.
   - Open the address and log in with your admin email and password. The companies, categories and admin are created on the first start.
4. **Keep it awake**, at [cron-job.org](https://cron-job.org): add a free job that opens `https://….onrender.com/login` every 10 minutes. A free Render app sleeps after 15 minutes without visits (the next visit then takes about a minute) and WhatsApp API sending pauses while it sleeps. One app awake all month fits in Render's free monthly hours.

Free-plan limits to know: Render gives 512 MB of memory and no terminal (this is why the app sets itself up on start). Supabase gives a 500 MB database, plenty for thousands of dealers, and 1 GB of files, and it pauses a project after a week without use; the app checks the database every few seconds while it is awake, so step 4 also prevents that. Export the dealer list to Excel now and then as a backup.

### Option B: your own server with Docker

Any small Linux server (DigitalOcean, Hetzner, AWS Lightsail, …) with Docker installed. Nothing sleeps and files stay on the server's own disk:

```bash
cp .env.example .env     # set APP_URL=https://your-domain, SECRET_KEY, ADMIN_EMAIL, ADMIN_PASSWORD, POSTGRES_PASSWORD
docker compose up -d --build
```

- The app listens on port 3000. Put HTTPS in front of it (Caddy, nginx with Let's Encrypt, or Cloudflare). WhatsApp webhooks only work over HTTPS.
- Every start applies new database migrations; the first start also creates the companies, categories and first admin.
- Data lives in two Docker volumes: `pgdata` (the database) and `uploads` (price lists, images, logos). Back up both.

### Option C: Vercel or another serverless host

Vercel's free plan is for non-commercial use only, so a business needs its paid plan. Nothing keeps running between requests there, so:

1. Set `QUEUE_MODE=cron` and a long random `CRON_SECRET`.
2. Call `GET https://your-domain/api/cron/whatsapp` every minute with the header `Authorization: Bearer <CRON_SECRET>`. On Vercel add a `vercel.json` with `{"crons":[{"path":"/api/cron/whatsapp","schedule":"* * * * *"}]}`; Vercel sends that header itself when `CRON_SECRET` is set. Check that your plan allows a cron every minute.
3. Use S3-compatible storage (`S3_*` variables: Supabase Storage, AWS S3, Cloudflare R2 or DigitalOcean Spaces), since there is no lasting disk.
4. Run `npm run db:migrate` and `npm run db:seed` once from your computer with `DATABASE_URL` pointing at the production database.

---

## Connect the WhatsApp Cloud API (optional)

Manual WhatsApp works without any of this.

1. **Meta app**: at [developers.facebook.com](https://developers.facebook.com) create an app of type *Business*, add the **WhatsApp** product, then add and verify your business phone number.
2. **IDs**: *WhatsApp → API Setup* shows the **Phone number ID** and the **WhatsApp Business Account ID**.
3. **Permanent access token**: in [business.facebook.com](https://business.facebook.com) open *Settings → Users → System users*, add an admin system user, assign it your app and your WhatsApp account, then *Generate token* with the permissions `whatsapp_business_messaging` and `whatsapp_business_management`. (The temporary token on API Setup expires after 24 hours.)
4. **App secret**: *App settings → Basic → App secret*.
5. Open **Settings → WhatsApp** in this app, enter the four values, click **Save**, then **Test connection**. You can put them in `.env` instead (`WHATSAPP_*`); values there win, and none of them is ever shown in the browser.
6. **Webhook**: copy the *Webhook callback URL* and the *Webhook verify token* from Settings into Meta under *WhatsApp → Configuration → Webhook*, click *Verify and save*, then **subscribe to the `messages` field**. This brings back the delivered and read ticks and dealers' STOP replies.
7. **Templates**: create them in *WhatsApp Manager → Message templates*. Once Meta approves them, click **Sync templates** in Settings.
8. Set **Messages per second** and **Daily sending limit** in Settings. The daily limit is your messaging tier in WhatsApp Manager; new numbers start low.

**Suggested reminder template**: category *Utility*, name for example `payment_reminder`.

```
Dear {{1}},
This is a friendly reminder regarding your outstanding payment.
Your current outstanding balance with {{2}} is ₹{{3}}.
Bills: {{4}}
Kindly arrange the payment at your earliest convenience. Thank you.
```

When you send, fill {{1}} with *Dealer name*, {{2}} with *Company name*, {{3}} with *Outstanding amount* and {{4}} with *Bill list (one line)*.

**Suggested marketing template**: category *Marketing*, header *Document* (for a price list PDF) or *Image*.

```
Hello {{1}}, please find our latest {{2}} price list attached.
Reply STOP to stop these messages.
```

Fill {{1}} with *Dealer name* and {{2}} with *Fixed text…* (for example "LED Lighting"). You choose the header file from the Media Library when you send.

**Consent**: Meta requires opt-in, so API messages only go to dealers marked *WhatsApp opt-in*. Mark them in the dealer form, with an opt-in column in the dealer import, or by selecting dealers and choosing *More → Mark as opted in*. A dealer who replies STOP (or taps a "Stop promotions" button) is marked *Opted out* and skipped by every send, manual or API, until they reply START.

---

## Daily use

**Payment reminders**

1. *Payment Reminders → Import outstanding*, then upload the ledger workbook with all its tabs.
2. Choose the company for each tab. Columns are detected, and your choices are remembered for next time.
3. Review the tabs: *Changes*, *New dealers*, *Unmatched*, *Set to ₹0*, *Combined*, *Invalid & duplicates* and *No change*. For each unmatched party choose *Create a new dealer*, *Link to an existing dealer* (remembered next time) or *Skip*.
4. Confirm. Then tick dealers (or use the filters) and click **Send reminders**. Choose *Manual WhatsApp* or *WhatsApp API*.

With Manual WhatsApp, click **Open WhatsApp**, press send in WhatsApp, then come back and click **Mark as sent, next**. The app never marks a manual message as sent by itself.

**Marketing**

1. *WhatsApp Marketing*: set the filters, untick anyone you want to leave out, write the message, add files from the Media Library and choose the method.
2. Click **Review campaign**, then **Start campaign**.
3. In manual mode, use **Download** or **Share files** first. Then for each dealer click **Open WhatsApp**, attach the files in WhatsApp (click-to-chat links cannot attach files), send, and click **Mark as sent, next**.

Progress, delivery ticks and failures for every campaign are on *Campaign History*.

## How imports match records

- **Mobile numbers** are cleaned up: `+91`, `91`, `0091`, a leading `0`, spaces and hyphens are removed. Landlines and short numbers are listed as invalid. When a cell holds two numbers, the second becomes the alternate mobile.
- **Dealer import**: the same mobile on several rows or tabs becomes one dealer, with their companies and categories combined. Existing dealers are matched by mobile. You see every change (old → new) before saving and choose *Only fill empty fields of existing dealers*, *Replace existing values with the file's* or *Leave existing dealers unchanged*.
- **Outstanding import**: each tab belongs to one company, and balances are kept per dealer per company, never added across companies. A tab with a bill number or bill date column is read bill by bill (the bills are totalled per party); otherwise it is read party-wise. Parties are matched by mobile, then by a remembered link, then by exact name.
- **Paid-up dealers**: if a dealer had a balance with a company and is missing from that company's new tab, you choose either *Set their balance to ₹0* (the sheet lists everyone who owes) or *Leave their balance as it is*.

## Security

- Passwords are hashed (scrypt). Sessions use httpOnly cookies, sent over HTTPS only when `APP_URL` starts with `https://`. Only admins can open Settings and manage users.
- The WhatsApp token and app secret come from `.env`, or are stored encrypted (AES-256-GCM, with `SECRET_KEY`) when saved in Settings. They are never sent to the browser.
- Webhooks are accepted only with Meta's signature made with your app secret.
- Uploaded files are served only to logged-in users.

## Development

```bash
npm test             # unit tests: phone numbers, amounts, dates, import planning, WhatsApp
npm run typecheck
npm run build
```

```
prisma/              database schema, migrations, seed
src/app/(app)/       pages: dashboard, dealers, reminders, marketing, campaigns, media, settings
src/app/api/         dealer export, private files, WhatsApp webhook, cron
src/lib/             import planning, parsing, messages, WhatsApp client and send queue
src/components/      UI kit and shared components
tests/               unit tests
```

Stack: Next.js 16, TypeScript, Tailwind CSS, Radix UI, Lucide icons, PostgreSQL with Prisma 7, SheetJS, the official WhatsApp Cloud API.

## Known limits

- Excel files are read in the browser with SheetJS 0.18.5, the last version on npm, which has published security advisories for crafted files. Only logged-in staff can upload files. To move to the fixed version run `npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`.
- Run a single app instance: the sending speed limit and the login-attempt limit are kept in memory per process.
- One WhatsApp number sends for all three companies. Each message names its company and uses that company's signature.
- The product categories (Clock, Electric with Power Strip under it, Home Appliances, LED Lighting) come from `prisma/seed.ts`. Edit that file to change them.
