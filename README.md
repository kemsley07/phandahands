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
- Workers sign in, then register on /join.html and upload their ID (required) and CV (optional): PDF, JPG or PNG up to 5 MB.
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

## Nannies, elderly carers and quote jobs

- **Care** (/care.html): families send a long-term placement request (nanny or elderly care). Care workers register on /join.html by ticking Nanny or Elderly care; they can upload a police clearance and first aid certificate. On /admin.html the Care tab lists requests (status, carer matched, fee charged, notes), and each worker has a checklist (ID, references, police clearance, first aid, interview). Don't place a carer until their police clearance is checked.
- **Quote jobs** (/quote.html): clients describe a bigger once-off job (plumber, electrician, carpenter and cupboards, builder, tiler, roofer, appliance repairs) with up to 3 photos. The Quote jobs tab on /admin.html shows the photos and lets you record the tradesperson linked, their call-out fee, their quote, your connection fee and the status.
- **Individual or business**: workers choose this when they register. Businesses give a business name, optional company registration number and team size.
- **Fees**: set "care.placementFee" and "quotes.connectionFee" in public/config.js (in rand). While they are null the site says the fee is confirmed in the quote. "quotes.feePaidBy" is "client" or "tradesperson".
- To list a carer or tradesperson on /workers.html, add them to workers.json with their service ids (nanny, eldercare, plumbing, carpentry...). Optional flags: "verifiedPolice": true, "firstAid": true, "business": true.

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
