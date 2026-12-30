# PhandaHands website

Trusted hands, found in minutes. Plain HTML/CSS/JS site for phandahands.co.za, hosted on Cloudflare Workers (static assets). Every push to "main" redeploys automatically.

All site files live in "/public". "wrangler.jsonc" (root) tells Cloudflare to serve that folder. "src/index.js" is a small Worker that handles Ozow payments (/api/ozow/...).

## Ozow payments

Clients pay on /pay.html (the booking thank-you links there with the amount filled in when the total is fixed; otherwise send the client a link like /pay.html?ref=PH-261214-AB12&amount=450).

Switch it on in Cloudflare: Workers & Pages > phandahands > Settings > Variables and Secrets. Add these as type **Secret**:

- OZOW_SITE_CODE: from your Ozow merchant dashboard
- OZOW_PRIVATE_KEY: from your Ozow merchant dashboard (merchant details)
- OZOW_IS_TEST: "true" to test (no real money), "false" to go live

In the Ozow dashboard you can leave the site's notify/success/cancel/error URLs blank: the site sends them with every payment. Payments show in your Ozow dashboard; results are also logged in the Worker's logs.

## Sign-in, worker documents and admin

- Workers sign in at /signin-worker.html, clients at /signin-client.html (Google, Facebook, or email and password). Clients can browse without signing in, but must sign in to send a booking request; they come straight back to the booking they were on.
- Workers sign in, then register on /join.html with a profile photo (required, JPG or PNG, shrunk on the phone before upload), their ID (required) and CV (optional): PDF, JPG or PNG up to 5 MB.
- Documents are kept in a private Cloudflare KV store (binding FILES); account data in a D1 database (binding DB). Cloudflare creates both on deploy. Nothing is public: files are only sent to admins.
- **Admin:** /admin.html lists registrations, opens documents and sets a status. Only emails in ADMIN_EMAILS (wrangler.jsonc) who sign in with **Continue with Google** can open it.
- **Google sign-in:** put the Client ID in GOOGLE_CLIENT_ID (wrangler.jsonc) and the secret in Cloudflare as GOOGLE_CLIENT_SECRET. Redirect URI: https://phandahands.co.za/api/auth/google/callback
- **Facebook sign-in:** App ID in FACEBOOK_APP_ID (wrangler.jsonc), secret in Cloudflare as FACEBOOK_APP_SECRET. Redirect URI: https://phandahands.co.za/api/auth/facebook/callback. Data deletion page: /data-deletion.html
- The Google and Facebook buttons only show once both their ID and secret are set.
- Forgot password: there is no reset email yet; people are asked to email phandahands@gmail.com.

## Change fees, prices, areas or contact details

Everything lives in **public/config.js**. Lines marked "[EDIT]" are the ones to change:

- **WhatsApp number**: set "whatsapp" to the number in international format with no + or spaces (e.g. 27821234567), and "whatsappDisplay" to how it should look on the site (e.g. +27 82 123 4567).
- **Email**: "email".
- **Prices** (flat, like SweepSouth): each service's "price" [base, per hour] in "services"; the "pricing" block (service fee on once-off bookings, weekend extras, weekly multi-day discounts, worker pay share, min/max hours); "homeSizes" and "extras" set the suggested cleaning hours. "fees.directHireRelease" is the direct hire release fee.
- **Plus, Featured, referral and loyalty**: "plus", "featured", "referral", "loyaltyEvery".
- **Areas**: add or remove suburbs in "regions". They appear in every area dropdown and filter.
- **Web3Forms key**: "web3formsKey". The worker registration, booking and business quote forms email phandahands@gmail.com through it.

To edit on GitHub: open the file, click the pencil icon, change the value, then **Commit changes**. The live site updates within a minute or two.

## Add or approve a worker

Workers are stored in **public/workers.json** (a list). Only workers with "approved": true are shown.

1. Open public/workers.json and click the pencil icon.
2. Copy an existing worker block (from { to }) and paste it after the last one, with a comma between blocks.
3. Fill in the fields:
   - "id": unique, lowercase, e.g. "lindiwe-04"
   - "firstName": first name only (never surname)
   - "photo": image URL or path, e.g. "/img/lindiwe.jpg" (upload the photo to public/img/). Leave "" to show an initial.
   - "skills": optional list of what they're good at, e.g. ["ironing", "deep cleaning"] (shown on the card and searchable)
   - "services": ids from config.js: cleaning, office, gardening, labour, moving, painting, handyman, promoter (business only)
   - "areas": suburb names exactly as in config.js
   - "experienceYears", "languages", "days" (Mon, Tue, Wed, Thu, Fri, Sat, Sun), "bio"
   - "verifiedId", "verifiedRefs": true once checked
   - "rating", "jobs": update from PhandaHands bookings only
   - "featured": true if they pay for a Featured listing
   - "reviews": list of { "name", "stars", "date" (DD/MM/YYYY), "text" }
   - "approved": false while you check them, true to publish
4. Commit changes.

Never put phone numbers, surnames, ID numbers or addresses in workers.json. The file is public.

**Before launch: delete the 3 SAMPLE workers** (they have "sample": true).

## Contact unlock (R50), chat and the client and worker dashboards

- **How it works:** clients search Find a worker, open a profile and pay a once-off fee (UNLOCK_FEE in wrangler.jsonc, R50) to see the worker's name and phone number. Payment runs through **Payfast** (card, instant EFT, Google Pay and more). The number only ever comes from the server once Payfast confirms the payment; it is never in the page or in workers.json.
- **Switch payments on:** in Payfast > Settings > Developer Settings, set a Salt Passphrase. In Cloudflare (Workers & Pages > phandahands > Settings > Variables and Secrets) add three Secrets: PAYFAST_MERCHANT_ID, PAYFAST_MERCHANT_KEY and PAYFAST_PASSPHRASE. To test with Payfast's sandbox first, add PAYFAST_SANDBOX = true and use sandbox credentials; delete it for live. Nothing to set for notifications: the site sends https://phandahands.co.za/api/pay/notify with every payment. Turn on Google Pay under Payfast > Settings > Payment Methods. Until the keys are set, the Unlock and Join Plus buttons say payments are being switched on and nobody is charged.
- **Which workers can be unlocked:** a worker needs contact details. On /admin.html > Profiles: turn an approved registration into a public profile (photo, first name, services, areas) with its contact details, or add contact details for a worker already in workers.json. Nannies and housekeepers stay on the placement flow unless config.js unlock.careWorkers is true.
- **Paid another way?** Admin > Unlocks > Give a client an unlock.
- **Client dashboard** (/account.html, also where /signin-client.html lands once signed in): Unlocked Contacts, Review Worker, Hired Full Time, Messages, Account. Reviews show on profiles once an admin publishes them (Admin > Reviews).
- **Worker dashboard** (same page for worker accounts): My profile, Messages, Account.
- **Chat:** a client can message a worker they unlocked (if the worker has a PhandaHands account), and anyone can message the PhandaHands team. Admins answer in Admin > Messages. Client-worker chats are private to them.

## PhandaHands Plus

- R99 (PLUS_FEE in wrangler.jsonc) for 30 days, paid on /plus.html through Payfast, same settings as the unlock. It doesn't renew by itself.
- Members unlock 5-star workers (rating PLUS_MIN_RATING or more, default 4.5, which shows as 5 stars) with one tap and no unlock fee. Workers below that still cost the unlock fee.
- A worker's rating: workers.json "rating" for hand-made workers; the average of published reviews for site profiles.
- Admin > Unlocks lists Plus members and can give a client 30 days by hand.

## Admin team, notepads, last-update banner

- **Owners** are the emails in ADMIN_EMAILS (wrangler.jsonc). An owner adds or removes other admins on the **Team admins** card of /admin.html. Every admin signs in with **Continue with Google** using the Google account for that email.
- **Notepads:** each admin has their own notepad on the dashboard (saves as you type) and can read the others'.
- **Last update banner:** shows the date and time Cloudflare deployed the site and the newest entry in src/updates.js. Add an entry at the top of that file with each change.
- **Booking site users:** distinct accounts that sent a booking, a care or quote request, started an unlock, or messaged a worker.

## Placements (nannies, housekeepers) and quote jobs

- **Placements** (/care.html, terms on /placement-terms.html), modelled on SweepSouth Placements: the family sends a request and pays the initiation fee (R399, Ozow link on the thank-you page). You shortlist and they interview. Then either a **private placement** (once-off fee per role, they employ the candidate directly and take on UIF/COIDA) or a **subscription** (R99 a month, they set a daily rate at or above the minimum, 100% goes to the candidate through PhandaHands). All figures are in "care" in public/config.js.
- Workers tick Nanny or Full-time housekeeper on /join.html and can upload a police clearance (and first aid for nannies). Elderly care was taken out on 21 Dec 2026. Each registration has a checks list on /admin.html. Don't place anyone until their police clearance is checked.
- **Quote jobs** (/quote.html): clients describe a bigger job with up to 3 photos. PhandaHands adds "quotes.feePct" (2%) to the tradesperson's call-out fee and to the final quote; the client pays it on top. The Quote jobs tab on /admin.html works out the fee from the call-out fee and quote you enter.
- **Individual or business**: workers choose this when they register.
- Subscription billing (R99 a month) and weekly payouts to subscribed candidates are done by hand for now: the dashboard records who is on which model.
- To list someone on /workers.html, add them to workers.json with their service ids (housekeeper, nanny, plumbing, carpentry...). Optional flags: "verifiedPolice", "firstAid", "business".

## Booking links

- Rebook a worker: /book.html?worker=WORKER_ID
- Worker invite (first booking fee free): /book.html?invite=WORKER_ID
- Referral code prefilled: /book.html?ref=CODE

## Area landing pages

The 12 suburb pages (e.g. cleaners-umhlanga.html) are listed in config.js "areaPages" (footer links) and sitemap.xml. To add one, copy an existing page, change the text, add it to both lists.

## Still to do before launch

- Replace every [EDIT] value in config.js (including "web3formsKey", the Web3Forms access key for phandahands@gmail.com: the worker registration and booking forms email submissions there)
- Have a lawyer review Terms, Worker Terms, Privacy Policy and Cancellation Policy (marked [EDIT &ndash; lawyer to review])
- Remove SAMPLE workers
