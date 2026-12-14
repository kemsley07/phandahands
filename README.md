# PhandaHands website

Trusted hands, found in minutes. Plain HTML/CSS/JS site for phandahands.co.za, hosted on Cloudflare Workers (static assets). Every push to "main" redeploys automatically.

All site files live in "/public". "wrangler.jsonc" (root) tells Cloudflare to serve that folder.

## Change fees, prices, areas or contact details

Everything lives in **public/config.js**. Lines marked "[EDIT]" are the ones to change:

- **WhatsApp number**: set "whatsapp" to the number in international format with no + or spaces (e.g. 27821234567), and "whatsappDisplay" to how it should look on the site (e.g. +27 82 123 4567).
- **Email**: "email".
- **Booking fees**: the "fees" block (half day, full day, week, recurring, business %, business minimum, direct hire release fee).
- **Plus, Featured, referral and loyalty**: "plus", "featured", "referral", "loyaltyEvery".
- **Suggested worker rates**: the "rate" range on each item in "services".
- **Areas**: add or remove suburbs in "regions". They appear in every area dropdown and filter.
- **Bank / EFT / SnapScan**: the "payment" block.

To edit on GitHub: open the file, click the pencil icon, change the value, then **Commit changes**. The live site updates within a minute or two.

## Add or approve a worker

Workers are stored in **public/workers.json** (a list). Only workers with "approved": true are shown.

1. Open public/workers.json and click the pencil icon.
2. Copy an existing worker block (from { to }) and paste it after the last one, with a comma between blocks.
3. Fill in the fields:
   - "id": unique, lowercase, e.g. "lindiwe-04"
   - "firstName": first name only (never surname)
   - "photo": image URL or path, e.g. "/img/lindiwe.jpg" (upload the photo to public/img/). Leave "" to show an initial.
   - "services": ids from config.js: cleaning, office, gardening, labour, moving, painting, handyman
   - "areas": suburb names exactly as in config.js
   - "rate", "experienceYears", "languages", "days" (Mon, Tue, Wed, Thu, Fri, Sat, Sun), "bio"
   - "verifiedId", "verifiedRefs": true once checked
   - "rating", "jobs": update from PhandaHands bookings only
   - "featured": true if they pay for a Featured listing
   - "reviews": list of { "name", "stars", "date" (DD/MM/YYYY), "text" }
   - "approved": false while you check them, true to publish
4. Commit changes.

Never put phone numbers, surnames, ID numbers or addresses in workers.json. The file is public.

**Before launch: delete the 3 SAMPLE workers** (they have "sample": true).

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
