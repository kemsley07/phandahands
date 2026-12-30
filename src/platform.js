/*
 * PhandaHands platform: the R50 contact unlock and PhandaHands Plus (Payfast: card, instant EFT, Google Pay and more), worker profiles made from registrations,
 * chat between clients, workers and the PhandaHands team, client reviews and full-time hires,
 * and the admin tools (team, notepads, last-update banner, booking site usage).
 *
 * Settings (Cloudflare > Workers & Pages > phandahands > Settings > Variables and Secrets):
 *   PAYFAST_MERCHANT_ID   (secret) Payfast > Settings > Developer Settings > Merchant ID
 *   PAYFAST_MERCHANT_KEY  (secret) same page, Merchant Key
 *   PAYFAST_PASSPHRASE    (secret) the Salt Passphrase you set on that page (needed: it signs every payment)
 *   PAYFAST_SANDBOX       (secret, optional) "true" to use Payfast's sandbox (test, no real money). Leave it out for live payments.
 *   UNLOCK_FEE           (variable, optional) fee in rand to unlock one worker's contact details. Defaults to 50.
 *   PLUS_FEE             (variable, optional) PhandaHands Plus price in rand for one month. Defaults to 99.
 *   PLUS_MIN_RATING      (variable, optional) rating a worker needs to count as 5-star for Plus. Defaults to 4.5 (shows as 5 stars).
 * Payfast sends payment results (ITN) to https://phandahands.co.za/api/pay/notify: the site passes that address with every payment, so nothing to set in Payfast.
 */
import { json, str, readJson, randomId, cleanEmail, origin, today, adminList, teamList, isOwner } from "./accounts.js";
import { UPDATES } from "./updates.js";

function pfHost(env) {
  if (env.PAYFAST_BASE) return env.PAYFAST_BASE; // local tests only
  return payTest(env) ? "https://sandbox.payfast.co.za" : "https://www.payfast.co.za";
}
const MAX_MSG = 2000;

function fee(env) { const n = parseInt(env.UNLOCK_FEE || "50", 10); return n >= 5 && n <= 5000 ? n : 50; }
function plusFee(env) { const n = parseInt(env.PLUS_FEE || "99", 10); return n >= 5 && n <= 5000 ? n : 99; }
function plusMin(env) { const n = parseFloat(env.PLUS_MIN_RATING || "4.5"); return n > 0 && n <= 5 ? n : 4.5; }
const PLUS_DAYS = 30;
function payOn(env) { return !!(env.PAYFAST_MERCHANT_ID && env.PAYFAST_MERCHANT_KEY); }
function payTest(env) { return String(env.PAYFAST_SANDBOX || "").toLowerCase() === "true"; }
function parse(t, d) { try { return t ? JSON.parse(t) : d; } catch (e) { return d; } }
function ref(prefix) { return prefix + randomId(8).toUpperCase().replace(/[-_]/g, "X"); }
function cleanId(v) { return str(v, 60).toLowerCase().replace(/[^a-z0-9-]/g, ""); }
function list(v, max) { return (Array.isArray(v) ? v : String(v || "").split(",")).map((x) => str(x, 60)).filter(Boolean).slice(0, max || 40); }
async function hmac512hex(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* workers.json (the hand-made list) read from the site's own files. */
async function listedWorkers(request, env) {
  try {
    const r = await env.ASSETS.fetch(new Request(new URL("/workers.json", request.url).toString()));
    const a = await r.json();
    return Array.isArray(a) ? a.filter((w) => w && w.approved === true) : [];
  } catch (e) { return []; }
}

/* ---------- PhandaHands Plus ---------- */
async function activePlus(env, userId) {
  return env.DB.prepare("SELECT ends_at FROM memberships WHERE user_id = ? AND status = 'paid' AND ends_at > ? ORDER BY ends_at DESC LIMIT 1").bind(userId, Date.now()).first();
}
/* A worker's rating: from approved reviews for site profiles, and from workers.json (plus any approved reviews) for listed workers. */
async function ratingOf(request, env, wid) {
  const rv = await env.DB.prepare("SELECT AVG(stars) AS avg, COUNT(*) AS n FROM reviews WHERE worker_id = ? AND status = 'approved'").bind(wid).first();
  const lw = (await listedWorkers(request, env)).find((w) => w.id === wid);
  if (lw) return Number(lw.rating) || 0;
  return rv && rv.n ? Math.round(rv.avg * 10) / 10 : 0;
}
async function fiveStar(request, env, wid) { return (await ratingOf(request, env, wid)) >= plusMin(env); }
async function plusMe(env, user) {
  const m = await activePlus(env, user.id);
  return json({ ok: true, active: !!m, ends_at: m ? m.ends_at : null, fee: plusFee(env), minRating: plusMin(env), on: payOn(env) });
}
async function plusStart(request, env, user) {
  if (!payOn(env)) return json({ ok: false, error: "Online payment for PhandaHands Plus is being switched on. Please try again soon." }, 503);
  const id = ref("PL-"), amount = plusFee(env);
  await env.DB.prepare("INSERT INTO memberships (id, user_id, amount, status, provider, created_at) VALUES (?, ?, ?, 'pending', 'payfast', ?)").bind(id, user.id, amount, Date.now()).run();
  return json({ ok: true, ref: id, ...(await payfastForm(env, request, id, user, amount, "PhandaHands Plus (30 days)", "/api/plus/return")) });
}
/* One paid month, added after any month the member still has left. */
async function grantMonth(env, id, providerRef) {
  const row = await env.DB.prepare("SELECT user_id, status FROM memberships WHERE id = ?").bind(id).first();
  if (!row || row.status === "paid") return;
  const cur = await activePlus(env, row.user_id);
  const start = cur ? cur.ends_at : Date.now();
  await env.DB.prepare("UPDATE memberships SET status = 'paid', paid_at = ?, starts_at = ?, ends_at = ?, provider_ref = ? WHERE id = ? AND status != 'paid'").bind(Date.now(), start, start + PLUS_DAYS * 864e5, providerRef, id).run();
}
async function plusReturn(request, env) {
  const id = str(new URL(request.url).searchParams.get("ref"), 40);
  const row = id ? await env.DB.prepare("SELECT status FROM memberships WHERE id = ?").bind(id).first() : null;
  const st = !row ? "failed" : row.status === "paid" ? "paid" : row.status === "pending" ? "pending" : "failed";
  return Response.redirect(origin(env, request) + "/plus.html?plus=" + st, 303);
}

/* ---------- Payfast ---------- */
/* Payfast's encoding: like encodeURIComponent, with spaces as "+". */
function pfEnc(v) { return encodeURIComponent(String(v).trim()).replace(/%20/g, "+"); }
async function md5hex(text) {
  const buf = await crypto.subtle.digest("MD5", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function pfParamString(pairs) { return pairs.filter(([, v]) => v !== "" && v != null).map(([k, v]) => k + "=" + pfEnc(v)).join("&"); }
async function pfSign(env, paramString) {
  return md5hex(paramString + (env.PAYFAST_PASSPHRASE ? "&passphrase=" + pfEnc(env.PAYFAST_PASSPHRASE) : ""));
}
/* The fields the browser posts to Payfast's checkout. Order matters: it is the order of Payfast's form fields. */
async function payfastForm(env, request, id, user, amount, item, back) {
  const o = origin(env, request);
  const name = String(user.name || "").trim().split(" ")[0] || "";
  const pairs = [
    ["merchant_id", env.PAYFAST_MERCHANT_ID], ["merchant_key", env.PAYFAST_MERCHANT_KEY],
    ["return_url", o + back + "?ref=" + id], ["cancel_url", o + back + "?ref=" + id + "&cancelled=1"], ["notify_url", o + "/api/pay/notify"],
    ["name_first", name.replace(/[^A-Za-z -]/g, "").slice(0, 100)], ["email_address", cleanEmail(user.email)],
    ["m_payment_id", id], ["amount", amount.toFixed(2)], ["item_name", item]
  ].filter(([, v]) => v !== "" && v != null);
  const fields = Object.fromEntries(pairs);
  fields.signature = await pfSign(env, pfParamString(pairs));
  return { action: pfHost(env) + "/eng/process", fields };
}
/* Payfast's Instant Transaction Notification. Checked three ways before anything is marked paid:
   our signature, Payfast's own confirmation of the same data, and the amount we asked for. */
async function payNotify(request, env) {
  if (!payOn(env)) return new Response("off", { status: 503 });
  const raw = await request.text();
  const pairs = [];
  for (const part of raw.split("&")) {
    if (!part) continue;
    const i = part.indexOf("="), k = decodeURIComponent((i < 0 ? part : part.slice(0, i)).replace(/\+/g, " ")), v = i < 0 ? "" : decodeURIComponent(part.slice(i + 1).replace(/\+/g, " "));
    pairs.push([k, v]);
  }
  const data = Object.fromEntries(pairs);
  const rest = pairs.filter(([k]) => k !== "signature");
  const paramString = rest.map(([k, v]) => k + "=" + pfEnc(v)).join("&");
  if (!data.signature || (await pfSign(env, paramString)) !== String(data.signature).toLowerCase()) { console.log("Payfast ITN bad signature", data.m_payment_id); return new Response("bad signature", { status: 400 }); }
  if (String(data.merchant_id) !== String(env.PAYFAST_MERCHANT_ID)) return new Response("wrong merchant", { status: 400 });
  let valid = false;
  try {
    const r = await fetch(pfHost(env) + "/eng/query/validate", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: paramString });
    valid = (await r.text()).trim() === "VALID";
  } catch (e) { console.log("Payfast validate error", String(e && e.message)); }
  if (!valid) { console.log("Payfast ITN not confirmed", data.m_payment_id); return new Response("not confirmed", { status: 400 }); }
  const id = str(data.m_payment_id, 40), status = String(data.payment_status || "").toUpperCase();
  const table = id.startsWith("PL-") ? "memberships" : id.startsWith("UL-") ? "unlocks" : "";
  if (!table) return new Response("ok");
  const row = await env.DB.prepare("SELECT amount, status FROM " + table + " WHERE id = ?").bind(id).first();
  if (!row) return new Response("ok");
  if (status === "COMPLETE") {
    if (Math.abs(parseFloat(data.amount_gross) - row.amount) > 0.01) { console.log("Payfast ITN amount mismatch", id, data.amount_gross); return new Response("amount", { status: 400 }); }
    if (table === "memberships") await grantMonth(env, id, "payfast " + str(data.pf_payment_id, 40));
    else {
      await env.DB.prepare("UPDATE unlocks SET status = 'paid', paid_at = ?, provider_ref = ? WHERE id = ? AND status != 'paid'").bind(Date.now(), "payfast " + str(data.pf_payment_id, 40), id).run();
      await notifyWorker(request, env, id);
    }
  } else if (status === "CANCELLED" || status === "FAILED") {
    await env.DB.prepare("UPDATE " + table + " SET status = ? WHERE id = ? AND status = 'pending'").bind(status === "FAILED" ? "failed" : "cancelled", id).run();
  }
  return new Response("ok");
}

/* ---------- public profiles ---------- */
function publicProfile(row, rating) {
  const p = parse(row.public, {});
  return {
    id: row.worker_id, firstName: p.firstName || "Worker", photo: row.photo_id ? "/api/photo/" + encodeURIComponent(row.worker_id) : "",
    services: list(p.services), skills: list(p.skills, 20), areas: list(p.areas), days: list(p.days), languages: list(p.languages),
    experienceYears: Number(p.experienceYears) || 0, bio: p.bio || "",
    verifiedId: !!p.verifiedId, verifiedRefs: !!p.verifiedRefs, verifiedPolice: !!p.verifiedPolice, firstAid: !!p.firstAid, business: !!p.business,
    rating: rating ? rating.avg : 0, jobs: 0, featured: !!p.featured, approved: true, reviews: [], fromSite: true
  };
}
async function reviewsByWorker(env) {
  const r = await env.DB.prepare("SELECT r.worker_id, r.stars, r.text, r.created_at, u.name FROM reviews r LEFT JOIN users u ON u.id = r.user_id WHERE r.status = 'approved' ORDER BY r.created_at DESC LIMIT 1000").all();
  const by = {};
  (r.results || []).forEach((x) => {
    const d = new Date(x.created_at + 2 * 3600e3).toISOString().slice(0, 10).split("-").reverse().join("/");
    (by[x.worker_id] = by[x.worker_id] || []).push({ name: String(x.name || "Client").split(" ")[0], stars: x.stars, date: d, text: x.text });
  });
  const rating = {};
  Object.keys(by).forEach((k) => { const a = by[k]; rating[k] = { avg: Math.round(a.reduce((s, x) => s + x.stars, 0) / a.length * 10) / 10, n: a.length }; });
  return { by, rating };
}
async function publicWorkers(env) {
  const rows = await env.DB.prepare("SELECT worker_id, public, photo_id FROM profiles WHERE published = 1 AND public IS NOT NULL ORDER BY created_at DESC LIMIT 500").all();
  const rv = await reviewsByWorker(env);
  const workers = (rows.results || []).map((r) => publicProfile(r, rv.rating[r.worker_id]));
  const unlockable = await env.DB.prepare("SELECT worker_id FROM profiles WHERE contact IS NOT NULL AND contact != '{}' AND (public IS NULL OR published = 1)").all();
  return json({ ok: true, workers, reviews: rv.by, ratings: rv.rating, unlockable: (unlockable.results || []).map((x) => x.worker_id), fee: fee(env), plus: { fee: plusFee(env), minRating: plusMin(env) } }, 200, { "cache-control": "public, max-age=60" });
}
async function profilePhoto(env, wid) {
  const row = await env.DB.prepare("SELECT p.photo_id, u.mime FROM profiles p JOIN uploads u ON u.id = p.photo_id WHERE p.worker_id = ? AND p.published = 1").bind(wid).first();
  if (!row) return json({ ok: false, error: "Not found" }, 404);
  const data = await env.FILES.get("doc:" + row.photo_id, "arrayBuffer");
  if (!data) return json({ ok: false, error: "Not found" }, 404);
  return new Response(data, { headers: { "content-type": row.mime, "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" } });
}

/* ---------- contact unlock ---------- */
function cleanPhone(v) { return str(v, 20).replace(/[^0-9+ ]/g, "").trim(); }
async function saveMeta(env, id, b) {
  await env.DB.prepare("INSERT OR REPLACE INTO unlock_meta (id, area, service, phone, notified) VALUES (?, ?, ?, ?, 0)").bind(id, str(b.area, 60), str(b.service, 40), cleanPhone(b.phone)).run();
}
/* Once an unlock is paid: tell the worker in their PhandaHands Messages who will call, from where and for what. Runs once per unlock. */
async function notifyWorker(request, env, id) {
  const m = await env.DB.prepare("SELECT um.*, un.worker_id, un.user_id, u.name FROM unlock_meta um JOIN unlocks un ON un.id = um.id LEFT JOIN users u ON u.id = un.user_id WHERE um.id = ? AND um.notified = 0 AND un.status = 'paid'").bind(id).first();
  if (!m) return;
  await env.DB.prepare("UPDATE unlock_meta SET notified = 1 WHERE id = ?").bind(id).run();
  const p = await env.DB.prepare("SELECT user_id, public FROM profiles WHERE worker_id = ?").bind(m.worker_id).first();
  if (!p || !p.user_id) { await env.DB.prepare("UPDATE unlock_meta SET notified = 2 WHERE id = ?").bind(id).run(); return; } // 2 = worker not on PhandaHands chat: the team tells them
  const first = parse(p.public, {}).firstName || "there", client = String(m.name || "A client").trim().split(" ")[0] || "A client";
  const svc = m.service ? " for " + m.service : "", area = m.area ? " in " + m.area : "";
  const body = "Hi " + first + ", " + client + svc + area + " has requested you on PhandaHands and has your number. Please expect a call" + (m.phone ? " from " + m.phone : "") + ". You agree the days, hours and pay with them directly.";
  const now = Date.now();
  let t = await env.DB.prepare("SELECT id FROM threads WHERE kind = 'support' AND client_id = ?").bind(p.user_id).first();
  if (!t) { t = { id: ref("TH-") }; await env.DB.prepare("INSERT INTO threads (id, kind, client_id, created_at, last_at) VALUES (?, 'support', ?, ?, ?)").bind(t.id, p.user_id, now, now).run(); }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO messages (id, thread_id, sender_id, sender_role, body, created_at) VALUES (?, ?, 'system', 'team', ?, ?)").bind(randomId(12), t.id, body, now),
    env.DB.prepare("UPDATE threads SET last_at = ?, last_preview = ? WHERE id = ?").bind(now, body.slice(0, 80), t.id),
    env.DB.prepare("INSERT INTO thread_reads (thread_id, reader, read_at) VALUES (?, 'team', ?) ON CONFLICT(thread_id, reader) DO UPDATE SET read_at = excluded.read_at").bind(t.id, now)
  ]);
}
async function contactFor(env, wid) {
  const row = await env.DB.prepare("SELECT public, contact, published FROM profiles WHERE worker_id = ?").bind(wid).first();
  if (!row) return null;
  const c = parse(row.contact, {});
  if (!c.phone && !c.email) return null;
  return { row, contact: { name: c.name || "", phone: c.phone || "", email: c.email || "" } };
}
async function workerExists(request, env, wid, row) {
  if (row.public) return row.published === 1;
  return (await listedWorkers(request, env)).some((w) => w.id === wid);
}
async function paidUnlock(env, userId, wid) {
  return env.DB.prepare("SELECT id FROM unlocks WHERE user_id = ? AND worker_id = ? AND status = 'paid'").bind(userId, wid).first();
}
async function unlockStart(request, env, user) {
  const b = await readJson(request);
  const wid = cleanId(b && b.worker);
  if (!wid) return json({ ok: false, error: "Bad request" }, 400);
  if (await paidUnlock(env, user.id, wid)) return json({ ok: true, paid: true });
  if (cleanPhone(b.phone).replace(/[^0-9]/g, "").length < 9) return json({ ok: false, error: "Please enter your phone number, so the worker knows it's you when you call." }, 400);
  const c = await contactFor(env, wid);
  if (!c || !(await workerExists(request, env, wid, c.row))) return json({ ok: false, error: "This worker's contact details aren't ready to unlock yet. Please message the PhandaHands team from your dashboard and we will help." }, 409);
  if ((await activePlus(env, user.id)) && (await fiveStar(request, env, wid))) {
    const pid = ref("UL-");
    await env.DB.prepare("INSERT INTO unlocks (id, user_id, worker_id, amount, status, provider, provider_ref, created_at, paid_at) VALUES (?, ?, ?, 0, 'paid', 'plus', 'PhandaHands Plus', ?, ?)").bind(pid, user.id, wid, Date.now(), Date.now()).run();
    await saveMeta(env, pid, b);
    await notifyWorker(request, env, pid);
    return json({ ok: true, paid: true, plus: true });
  }
  if (!payOn(env)) return json({ ok: false, error: "Online payment for unlocking contacts is being switched on. Please try again soon, or message the PhandaHands team from your dashboard." }, 503);
  const id = ref("UL-"), amount = fee(env);
  await env.DB.prepare("INSERT INTO unlocks (id, user_id, worker_id, amount, status, provider, created_at) VALUES (?, ?, ?, ?, 'pending', 'payfast', ?)").bind(id, user.id, wid, amount, Date.now()).run();
  await saveMeta(env, id, b);
  return json({ ok: true, ref: id, ...(await payfastForm(env, request, id, user, amount, "PhandaHands contact unlock", "/api/unlock/return")) });
}
async function unlockReturn(request, env) {
  const u = new URL(request.url);
  const id = str(u.searchParams.get("ref"), 40);
  const row = id ? await env.DB.prepare("SELECT worker_id, status FROM unlocks WHERE id = ?").bind(id).first() : null;
  if (!row) return Response.redirect(origin(env, request) + "/workers.html", 303);
  const st = row.status === "paid" ? "paid" : u.searchParams.get("cancelled") ? "failed" : row.status === "pending" ? "pending" : "failed";
  return Response.redirect(origin(env, request) + "/worker.html?id=" + encodeURIComponent(row.worker_id) + "&unlock=" + st, 303);
}
async function unlockContact(request, env, user) {
  const wid = cleanId(new URL(request.url).searchParams.get("worker"));
  if (!wid) return json({ ok: false, error: "Bad request" }, 400);
  const paid = await paidUnlock(env, user.id, wid);
  if (!paid) {
    const plus = !!(await activePlus(env, user.id)), five = await fiveStar(request, env, wid);
    return json({ ok: true, unlocked: false, fee: fee(env), plus, fiveStar: five, plusFee: plusFee(env) });
  }
  const c = await contactFor(env, wid);
  return json({ ok: true, unlocked: true, contact: c ? c.contact : null });
}

/* ---------- the client's dashboard: unlocked contacts, reviews, full-time hires ---------- */
async function myUnlocks(request, env, user) {
  const rows = await env.DB.prepare("SELECT worker_id, MIN(paid_at) AS paid_at FROM unlocks WHERE user_id = ? AND status = 'paid' GROUP BY worker_id ORDER BY paid_at DESC").bind(user.id).all();
  const listed = await listedWorkers(request, env);
  const out = [];
  for (const r of rows.results || []) {
    const c = await contactFor(env, r.worker_id);
    const prof = c && c.row.public ? parse(c.row.public, {}) : null;
    const lw = listed.find((w) => w.id === r.worker_id);
    out.push({ worker: r.worker_id, firstName: (prof && prof.firstName) || (lw && lw.firstName) || r.worker_id, services: (prof && prof.services) || (lw && lw.services) || [], paid_at: r.paid_at, contact: c ? c.contact : null });
  }
  const rv = await env.DB.prepare("SELECT worker_id, stars, text, status FROM reviews WHERE user_id = ?").bind(user.id).all();
  const hires = await env.DB.prepare("SELECT worker_id, since, note, created_at FROM hires WHERE user_id = ? ORDER BY created_at DESC").bind(user.id).all();
  const placed = await env.DB.prepare("SELECT id, data, admin, created_at FROM requests WHERE user_id = ? AND kind = 'care' AND status = 'placed' ORDER BY created_at DESC").bind(user.id).all();
  return json({ ok: true, fee: fee(env), unlocks: out,
    reviews: Object.fromEntries((rv.results || []).map((x) => [x.worker_id, { stars: x.stars, text: x.text, status: x.status }])),
    hires: hires.results || [],
    placements: (placed.results || []).map((x) => { const f = parse(x.data, {}), a = parse(x.admin, {}); return { id: x.id, what: f["Care needed"] || "Placement", who: a.linked || "", model: a.model || "", created_at: x.created_at }; })
  });
}
async function saveReview(env, user, b) {
  const wid = cleanId(b && b.worker), stars = parseInt(b && b.stars, 10), text = str(b && b.text, 1000);
  if (!wid || !(stars >= 1 && stars <= 5)) return json({ ok: false, error: "Please choose 1 to 5 stars." }, 400);
  if (text.length < 10) return json({ ok: false, error: "Please write a few words about the work (at least 10 characters)." }, 400);
  if (!(await paidUnlock(env, user.id, wid))) return json({ ok: false, error: "You can review workers whose contact details you unlocked." }, 403);
  const old = await env.DB.prepare("SELECT id FROM reviews WHERE user_id = ? AND worker_id = ?").bind(user.id, wid).first();
  if (old) await env.DB.prepare("UPDATE reviews SET stars = ?, text = ?, status = 'pending', created_at = ? WHERE id = ?").bind(stars, text, Date.now(), old.id).run();
  else await env.DB.prepare("INSERT INTO reviews (id, user_id, worker_id, stars, text, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)").bind(ref("RV-"), user.id, wid, stars, text, Date.now()).run();
  return json({ ok: true });
}
async function saveHire(env, user, b) {
  const wid = cleanId(b && b.worker);
  if (!wid) return json({ ok: false, error: "Bad request" }, 400);
  if (b.hired === false) { await env.DB.prepare("DELETE FROM hires WHERE user_id = ? AND worker_id = ?").bind(user.id, wid).run(); return json({ ok: true }); }
  if (!(await paidUnlock(env, user.id, wid))) return json({ ok: false, error: "Unlock this worker's contact details first." }, 403);
  await env.DB.prepare("INSERT INTO hires (user_id, worker_id, since, note, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, worker_id) DO UPDATE SET since = excluded.since, note = excluded.note")
    .bind(user.id, wid, str(b.since, 20), str(b.note, 300), Date.now()).run();
  return json({ ok: true });
}

/* ---------- chat ---------- */
/* What this person may do in a thread: "client", "worker", "team" or null. */
function roleIn(t, user, admin, asTeam) {
  if (!t) return null;
  if (asTeam && admin && t.kind === "support") return "team";
  if (t.client_id === user.id) return "client";
  if (t.kind === "worker" && t.worker_user_id && t.worker_user_id === user.id) return "worker";
  return null;
}
async function workerNames(request, env) {
  const names = {};
  (await listedWorkers(request, env)).forEach((w) => { names[w.id] = w.firstName; });
  const r = await env.DB.prepare("SELECT worker_id, public FROM profiles WHERE public IS NOT NULL").all();
  (r.results || []).forEach((x) => { names[x.worker_id] = parse(x.public, {}).firstName || x.worker_id; });
  return names;
}
async function chatThreads(request, env, user, admin) {
  const team = new URL(request.url).searchParams.get("team") === "1" && admin;
  const reader = team ? "team" : user.id;
  const sql = team
    ? "SELECT t.*, u.name AS cname, u.role AS crole, r.read_at FROM threads t LEFT JOIN users u ON u.id = t.client_id LEFT JOIN thread_reads r ON r.thread_id = t.id AND r.reader = ? WHERE t.kind = 'support' ORDER BY t.last_at DESC LIMIT 200"
    : "SELECT t.*, u.name AS cname, u.role AS crole, r.read_at FROM threads t LEFT JOIN users u ON u.id = t.client_id LEFT JOIN thread_reads r ON r.thread_id = t.id AND r.reader = ? WHERE t.client_id = ? OR (t.kind = 'worker' AND t.worker_user_id = ?) ORDER BY t.last_at DESC LIMIT 100";
  const rows = team ? await env.DB.prepare(sql).bind(reader).all() : await env.DB.prepare(sql).bind(reader, user.id, user.id).all();
  const names = await workerNames(request, env);
  const threads = (rows.results || []).map((t) => {
    const mine = t.client_id === user.id && !team;
    let title;
    if (t.kind === "support") title = team ? (t.cname || "Someone") + (t.crole === "worker" ? " (worker)" : " (client)") : "PhandaHands team";
    else title = mine ? (names[t.worker_id] || t.worker_id) : String(t.cname || "Client").split(" ")[0] + " (client)";
    return { id: t.id, kind: t.kind, title, worker: t.worker_id, last_at: t.last_at, preview: t.last_preview || "", unread: !!(t.last_at && (!t.read_at || t.read_at < t.last_at)) };
  });
  // Workers whose contacts this client unlocked but hasn't messaged yet, so the client can start a chat.
  let canStart = [];
  if (!team) {
    const u = await env.DB.prepare("SELECT DISTINCT un.worker_id, p.user_id FROM unlocks un LEFT JOIN profiles p ON p.worker_id = un.worker_id WHERE un.user_id = ? AND un.status = 'paid'").bind(user.id).all();
    canStart = (u.results || []).filter((x) => !threads.some((t) => t.kind === "worker" && t.worker === x.worker_id)).map((x) => ({ worker: x.worker_id, name: names[x.worker_id] || x.worker_id, onChat: !!x.user_id }));
  }
  return json({ ok: true, threads, canStart, team });
}
async function chatMessages(request, env, user, admin) {
  const u = new URL(request.url);
  const tid = str(u.searchParams.get("thread"), 40), team = u.searchParams.get("team") === "1";
  const t = await env.DB.prepare("SELECT * FROM threads WHERE id = ?").bind(tid).first();
  const role = roleIn(t, user, admin, team);
  if (!role) return json({ ok: false, error: "Not found" }, 404);
  const after = Number(u.searchParams.get("after") || 0);
  const r = await env.DB.prepare("SELECT id, sender_id, sender_role, body, created_at FROM messages WHERE thread_id = ? AND created_at > ? ORDER BY created_at LIMIT 300").bind(tid, after).all();
  await env.DB.prepare("INSERT INTO thread_reads (thread_id, reader, read_at) VALUES (?, ?, ?) ON CONFLICT(thread_id, reader) DO UPDATE SET read_at = excluded.read_at").bind(tid, role === "team" ? "team" : user.id, Date.now()).run();
  return json({ ok: true, role, messages: (r.results || []).map((m) => ({ id: m.id, mine: role === "team" ? m.sender_role === "team" : m.sender_id === user.id && m.sender_role === role, role: m.sender_role, body: m.body, at: m.created_at })) });
}
async function chatSend(request, env, user, admin) {
  const b = await readJson(request);
  const body = str(b && b.body, MAX_MSG);
  if (!body) return json({ ok: false, error: "Please type a message." }, 400);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM messages WHERE sender_id = ? AND created_at > ?").bind(user.id, Date.now() - 10 * 60000).first();
  if (recent && recent.n >= 40) return json({ ok: false, error: "You're sending a lot of messages. Please wait a few minutes." }, 429);
  let t = null, role = null;
  if (b.thread) {
    t = await env.DB.prepare("SELECT * FROM threads WHERE id = ?").bind(str(b.thread, 40)).first();
    role = roleIn(t, user, admin, !!b.team);
  } else if (b.support) {
    t = await env.DB.prepare("SELECT * FROM threads WHERE kind = 'support' AND client_id = ?").bind(user.id).first();
    if (!t) { t = { id: ref("TH-"), kind: "support", client_id: user.id }; await env.DB.prepare("INSERT INTO threads (id, kind, client_id, created_at, last_at) VALUES (?, 'support', ?, ?, ?)").bind(t.id, user.id, Date.now(), Date.now()).run(); }
    role = "client";
  } else if (b.worker) {
    const wid = cleanId(b.worker);
    if (!(await paidUnlock(env, user.id, wid))) return json({ ok: false, error: "Unlock this worker's contact details to message them." }, 403);
    const p = await env.DB.prepare("SELECT user_id FROM profiles WHERE worker_id = ?").bind(wid).first();
    if (!p || !p.user_id) return json({ ok: false, error: "This worker isn't on PhandaHands chat yet. Please use their phone number." }, 409);
    if (p.user_id === user.id) return json({ ok: false, error: "You can't message yourself." }, 400);
    t = await env.DB.prepare("SELECT * FROM threads WHERE kind = 'worker' AND client_id = ? AND worker_id = ?").bind(user.id, wid).first();
    if (!t) { t = { id: ref("TH-"), kind: "worker", client_id: user.id, worker_id: wid, worker_user_id: p.user_id }; await env.DB.prepare("INSERT INTO threads (id, kind, client_id, worker_id, worker_user_id, created_at, last_at) VALUES (?, 'worker', ?, ?, ?, ?, ?)").bind(t.id, user.id, wid, p.user_id, Date.now(), Date.now()).run(); }
    role = "client";
  }
  if (!t || !role) return json({ ok: false, error: "Not found" }, 404);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO messages (id, thread_id, sender_id, sender_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(randomId(12), t.id, user.id, role, body, now),
    env.DB.prepare("UPDATE threads SET last_at = ?, last_preview = ? WHERE id = ?").bind(now, body.slice(0, 80), t.id),
    env.DB.prepare("INSERT INTO thread_reads (thread_id, reader, read_at) VALUES (?, ?, ?) ON CONFLICT(thread_id, reader) DO UPDATE SET read_at = excluded.read_at").bind(t.id, role === "team" ? "team" : user.id, now)
  ]);
  return json({ ok: true, thread: t.id });
}

/* ---------- the worker's own profile ---------- */
async function myProfile(env, user) {
  const p = await env.DB.prepare("SELECT worker_id, public, published, photo_id FROM profiles WHERE user_id = ? AND public IS NOT NULL").bind(user.id).first();
  if (!p) return json({ ok: true, profile: null });
  const n = await env.DB.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM unlocks WHERE worker_id = ? AND status = 'paid'").bind(p.worker_id).first();
  return json({ ok: true, profile: { id: p.worker_id, published: p.published === 1, firstName: parse(p.public, {}).firstName || "", photo: !!p.photo_id, unlocks: (n && n.n) || 0 } });
}

/* ---------- admin ---------- */
async function adminExtras(request, env, user) {
  const meta = env.CF_VERSION_METADATA || {};
  const owners = adminList(env), team = await teamList(env);
  const notes = await env.DB.prepare("SELECT email, body, updated_at FROM admin_notes ORDER BY email").all();
  const d30 = today(29);
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  const r = await env.DB.batch([
    q("SELECT COUNT(DISTINCT uid) AS n FROM (SELECT user_id AS uid FROM bookings UNION SELECT user_id FROM requests UNION SELECT user_id FROM unlocks UNION SELECT client_id FROM threads WHERE kind = 'worker')"),
    q("SELECT COUNT(DISTINCT uid) AS n FROM (SELECT user_id AS uid FROM bookings WHERE created_at > ?1 UNION SELECT user_id FROM requests WHERE created_at > ?1 UNION SELECT user_id FROM unlocks WHERE created_at > ?1)", Date.now() - 30 * 864e5),
    q("SELECT COALESCE(SUM(views),0) AS n FROM pageviews WHERE day >= ? AND path IN ('/workers', '/worker', '/book', '/care', '/quote')", d30),
    q("SELECT COUNT(*) AS n, COALESCE(SUM(amount),0) AS r FROM unlocks WHERE status = 'paid'"),
    q("SELECT un.id, un.worker_id, un.amount, un.status, un.created_at, un.paid_at, un.provider_ref, u.name, u.email, um.area, um.service, um.phone, um.notified FROM unlocks un LEFT JOIN users u ON u.id = un.user_id LEFT JOIN unlock_meta um ON um.id = un.id ORDER BY un.created_at DESC LIMIT 200"),
    q("SELECT worker_id, user_id, reg_id, public, contact, photo_id, published, updated_at FROM profiles ORDER BY updated_at DESC LIMIT 500"),
    q("SELECT r.id, r.worker_id, r.stars, r.text, r.status, r.created_at, u.name, u.email FROM reviews r LEFT JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC LIMIT 200"),
    q("SELECT COUNT(*) AS n FROM threads t LEFT JOIN thread_reads r ON r.thread_id = t.id AND r.reader = 'team' WHERE t.kind = 'support' AND (r.read_at IS NULL OR r.read_at < t.last_at)"),
    q("SELECT COUNT(*) AS n FROM messages WHERE created_at > ?", Date.now() - 7 * 864e5),
    q("SELECT r.id, r.data, r.status, u.name, u.email, (SELECT id FROM uploads x WHERE x.registration_id = r.id AND x.kind = 'avatar' LIMIT 1) AS avatar FROM registrations r LEFT JOIN users u ON u.id = r.user_id WHERE r.status = 'approved' ORDER BY r.created_at DESC LIMIT 300"),
    q("SELECT data, status, created_at FROM bookings WHERE status IN ('paid', 'done')"),
    q("SELECT kind, admin, created_at FROM requests"),
    q("SELECT amount, paid_at FROM unlocks WHERE status = 'paid'"),
    q("SELECT COUNT(DISTINCT user_id) AS n FROM registrations"),
    q("SELECT m.id, m.amount, m.status, m.created_at, m.paid_at, m.ends_at, m.provider_ref, u.name, u.email FROM memberships m LEFT JOIN users u ON u.id = m.user_id ORDER BY m.created_at DESC LIMIT 300"),
    q("SELECT COUNT(DISTINCT user_id) AS n FROM memberships WHERE status = 'paid' AND ends_at > ?", Date.now())
  ]);
  const rows = (i) => r[i].results || [];
  const one = (i, k) => (rows(i)[0] || {})[k || "n"] || 0;
  const listed = (await listedWorkers(request, env)).map((w) => ({ id: w.id, firstName: w.firstName, sample: !!w.sample }));
  // Money in: unlock fees (paid), bookings marked paid or done (their "Total due"), and fees the team logged on care and quote requests.
  const rand = (v) => { const n = parseFloat(String(v || "").replace(/[^0-9.]/g, "")); return isFinite(n) ? n : 0; };
  const m30 = Date.now() - 30 * 864e5;
  const money = { unlocks: 0, bookings: 0, placements: 0, quotes: 0, total30: 0, bookingsDone: 0, bookingsPaid: 0 };
  rows(12).forEach((x) => { money.unlocks += x.amount || 0; if (x.paid_at > m30) money.total30 += x.amount || 0; });
  rows(10).forEach((b) => { const v = rand(parse(b.data, {})["Total due"]); money.bookings += v; if (b.created_at > m30) money.total30 += v; if (b.status === "done") money.bookingsDone++; else money.bookingsPaid++; });
  rows(11).forEach((x) => { const v = rand(parse(x.admin, {}).fee); if (x.kind === "care") money.placements += v; else money.quotes += v; if (x.created_at > m30) money.total30 += v; });
  money.plus = 0; money.plusMembers = one(15);
  rows(14).forEach((x) => { if (x.status === "paid") { money.plus += x.amount || 0; if (x.paid_at > m30) money.total30 += x.amount || 0; } });
  money.total = money.unlocks + money.bookings + money.placements + money.quotes + money.plus;
  return json({ ok: true,
    me: user.email, owner: isOwner(env, user),
    deployedAt: meta.timestamp || null, version: meta.id || null, updates: UPDATES,
    team: { owners, added: team },
    notes: (notes.results || []).map((n) => ({ email: n.email, body: n.body || "", updated_at: n.updated_at, mine: n.email === String(user.email).toLowerCase() })),
    usage: { users: one(0), users30: one(1), views30: one(2), unlocksPaid: one(3), unlockRevenue: one(3, "r"), unreadSupport: one(7), messages7: one(8) },
    money, registeredWorkers: one(13), plusFee: plusFee(env),
    memberships: rows(14).map((x) => ({ id: x.id, amount: x.amount, status: x.status, created_at: x.created_at, paid_at: x.paid_at, ends_at: x.ends_at, provider_ref: x.provider_ref, account: { name: x.name, email: x.email } })), fee: fee(env), payments: { on: payOn(env), test: payTest(env) },
    unlocks: rows(4).map((x) => ({ id: x.id, worker: x.worker_id, amount: x.amount, status: x.status, created_at: x.created_at, paid_at: x.paid_at, provider_ref: x.provider_ref, area: x.area, service: x.service, phone: x.phone, notified: x.notified, account: { name: x.name, email: x.email } })),
    profiles: rows(5).map((x) => ({ worker_id: x.worker_id, user_id: x.user_id, reg_id: x.reg_id, public: parse(x.public, null), contact: parse(x.contact, {}), photo_id: x.photo_id, published: x.published === 1, updated_at: x.updated_at })),
    reviews: rows(6).map((x) => ({ id: x.id, worker: x.worker_id, stars: x.stars, text: x.text, status: x.status, created_at: x.created_at, account: { name: x.name, email: x.email } })),
    approved: rows(9).map((x) => ({ id: x.id, data: parse(x.data, {}), avatar: x.avatar, account: { name: x.name, email: x.email } })),
    listed
  });
}
async function adminTeam(request, env, user) {
  if (!isOwner(env, user)) return json({ ok: false, error: "Only an owner (an email in ADMIN_EMAILS) can add or remove admins." }, 403);
  const b = await readJson(request);
  const email = cleanEmail(b && b.email);
  if (!email) return json({ ok: false, error: "Please enter a valid email address." }, 400);
  if (b.action === "remove") await env.DB.prepare("DELETE FROM admin_team WHERE email = ?").bind(email).run();
  else {
    if (adminList(env).includes(email)) return json({ ok: false, error: "That email is already an owner." }, 400);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM admin_team").first();
    if (n && n.n >= 10) return json({ ok: false, error: "You can have up to 10 team admins." }, 400);
    await env.DB.prepare("INSERT OR IGNORE INTO admin_team (email, added_by, created_at) VALUES (?, ?, ?)").bind(email, user.email, Date.now()).run();
  }
  return json({ ok: true });
}
async function adminNote(request, env, user) {
  const b = await readJson(request);
  const body = String((b && b.body) || "").slice(0, 20000);
  await env.DB.prepare("INSERT INTO admin_notes (email, body, updated_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at").bind(String(user.email).toLowerCase(), body, Date.now()).run();
  return json({ ok: true, updated_at: Date.now() });
}
async function adminUnlock(request, env) {
  const b = await readJson(request);
  const id = str(b && b.id, 40);
  const row = await env.DB.prepare("SELECT status FROM unlocks WHERE id = ?").bind(id).first();
  if (!row) return json({ ok: false, error: "Not found" }, 404);
  if (b.action === "paid") { await env.DB.prepare("UPDATE unlocks SET status = 'paid', paid_at = ?, provider = COALESCE(provider, 'manual'), provider_ref = ? WHERE id = ?").bind(Date.now(), "manual: " + str(b.note, 80), id).run(); await notifyWorker(request, env, id); return json({ ok: true }); }
  if (b.action === "cancel") { await env.DB.prepare("UPDATE unlocks SET status = 'cancelled' WHERE id = ?").bind(id).run(); return json({ ok: true }); }
  return json({ ok: false, error: "Bad request" }, 400);
}
/* Grant a client an unlock by hand (they paid by EFT, or as a goodwill replacement). */
async function adminGrant(request, env) {
  const b = await readJson(request);
  const email = cleanEmail(b && b.email), wid = cleanId(b && b.worker);
  if (!email || !wid) return json({ ok: false, error: "Enter the client's email and the worker's id." }, 400);
  const u = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (!u) return json({ ok: false, error: "No account with that email. The client must create an account first." }, 404);
  await env.DB.prepare("INSERT INTO unlocks (id, user_id, worker_id, amount, status, provider, provider_ref, created_at, paid_at) VALUES (?, ?, ?, ?, 'paid', 'manual', ?, ?, ?)")
    .bind(ref("UL-"), u.id, wid, parseInt(b.amount, 10) || 0, "manual: " + str(b.note, 80), Date.now(), Date.now()).run();
  return json({ ok: true });
}
/* Give a client a month of Plus by hand (paid by EFT, or a goodwill month). */
async function adminGrantPlus(request, env) {
  const b = await readJson(request);
  const email = cleanEmail(b && b.email);
  const u = email && await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (!u) return json({ ok: false, error: "No account with that email. The client must create an account first." }, 404);
  const id = ref("PL-");
  await env.DB.prepare("INSERT INTO memberships (id, user_id, amount, status, provider, created_at) VALUES (?, ?, ?, 'pending', 'manual', ?)").bind(id, u.id, parseInt(b.amount, 10) || 0, Date.now()).run();
  await grantMonth(env, id, "manual: " + str(b.note, 80));
  return json({ ok: true });
}
async function adminProfile(request, env) {
  const b = await readJson(request);
  const wid = cleanId(b && b.worker_id);
  if (!wid || wid.length < 3) return json({ ok: false, error: "Worker id: use lowercase letters, numbers and dashes, e.g. thandi-07." }, 400);
  const old = await env.DB.prepare("SELECT * FROM profiles WHERE worker_id = ?").bind(wid).first();
  if (b.action === "delete") { await env.DB.prepare("DELETE FROM profiles WHERE worker_id = ?").bind(wid).run(); return json({ ok: true }); }
  const contact = JSON.stringify({ name: str(b.contact && b.contact.name, 100), phone: str(b.contact && b.contact.phone, 30), email: cleanEmail(b.contact && b.contact.email) });
  let pub = null, regId = old ? old.reg_id : null, userId = old ? old.user_id : null, photo = old ? old.photo_id : null;
  if (b.public) {
    const p = b.public;
    if (!old || !old.public) {
      const listed = await listedWorkers(request, env);
      if (listed.some((w) => w.id === wid)) return json({ ok: false, error: "That id is already used in workers.json. Please pick another." }, 409);
    }
    pub = JSON.stringify({ firstName: str(p.firstName, 40).split(" ")[0], services: list(p.services), skills: list(p.skills, 20), areas: list(p.areas), days: list(p.days, 7), languages: list(p.languages, 10),
      experienceYears: Math.max(0, Math.min(60, parseInt(p.experienceYears, 10) || 0)), bio: str(p.bio, 400),
      verifiedId: !!p.verifiedId, verifiedRefs: !!p.verifiedRefs, verifiedPolice: !!p.verifiedPolice, firstAid: !!p.firstAid, business: !!p.business, featured: !!p.featured });
    if (b.reg_id) {
      const reg = await env.DB.prepare("SELECT id, user_id FROM registrations WHERE id = ?").bind(str(b.reg_id, 40)).first();
      if (reg) {
        regId = reg.id; userId = reg.user_id;
        const av = await env.DB.prepare("SELECT id FROM uploads WHERE registration_id = ? AND kind = 'avatar' ORDER BY created_at DESC LIMIT 1").bind(reg.id).first();
        if (av) photo = av.id;
      }
    }
  } else if (old && old.public) pub = old.public;
  await env.DB.prepare("INSERT INTO profiles (worker_id, user_id, reg_id, public, contact, photo_id, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(worker_id) DO UPDATE SET user_id = excluded.user_id, reg_id = excluded.reg_id, public = excluded.public, contact = excluded.contact, photo_id = excluded.photo_id, published = excluded.published, updated_at = excluded.updated_at")
    .bind(wid, userId, regId, pub, contact, photo, pub && b.published ? 1 : 0, old ? old.created_at : Date.now(), Date.now()).run();
  return json({ ok: true });
}
/* Send one team message to every worker who registered, in their PhandaHands chat. {name} becomes their first name. */
async function adminBroadcast(request, env, user) {
  const b = await readJson(request);
  const text = str(b && b.body, MAX_MSG);
  if (text.length < 10) return json({ ok: false, error: "Please write the message first." }, 400);
  const r = await env.DB.prepare("SELECT r.user_id, r.data, u.name FROM registrations r JOIN users u ON u.id = r.user_id GROUP BY r.user_id").all();
  const people = r.results || [];
  if (b.preview) return json({ ok: true, count: people.length });
  const now = Date.now(); let sent = 0;
  for (const p of people) {
    const d = parse(p.data, {});
    const first = String(d["Full name"] || d["Contact person"] || p.name || "").trim().split(" ")[0] || "there";
    const body = text.replace(/\{name\}/g, first);
    let t = await env.DB.prepare("SELECT id FROM threads WHERE kind = 'support' AND client_id = ?").bind(p.user_id).first();
    if (!t) { t = { id: ref("TH-") }; await env.DB.prepare("INSERT INTO threads (id, kind, client_id, created_at, last_at) VALUES (?, 'support', ?, ?, ?)").bind(t.id, p.user_id, now, now).run(); }
    await env.DB.batch([
      env.DB.prepare("INSERT INTO messages (id, thread_id, sender_id, sender_role, body, created_at) VALUES (?, ?, ?, 'team', ?, ?)").bind(randomId(12), t.id, user.id, body, now),
      env.DB.prepare("UPDATE threads SET last_at = ?, last_preview = ? WHERE id = ?").bind(now, body.slice(0, 80), t.id),
      env.DB.prepare("INSERT INTO thread_reads (thread_id, reader, read_at) VALUES (?, 'team', ?) ON CONFLICT(thread_id, reader) DO UPDATE SET read_at = excluded.read_at").bind(t.id, now)
    ]);
    sent++;
  }
  return json({ ok: true, sent });
}
/* Registered workers' first names and WhatsApp numbers, for sending the same message on WhatsApp. */
async function adminWorkerList(env) {
  const r = await env.DB.prepare("SELECT r.id, r.user_id, r.data, r.status, r.created_at, u.name FROM registrations r JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC").all();
  const seen = {}, out = [];
  (r.results || []).forEach((x) => { if (seen[x.user_id]) return; seen[x.user_id] = 1; const d = parse(x.data, {}); out.push({ reg: x.id, status: x.status, name: d["Full name"] || d["Contact person"] || x.name || "", phone: d["WhatsApp number"] || "" }); });
  return json({ ok: true, workers: out });
}
async function adminReview(request, env) {
  const b = await readJson(request);
  if (!b || !["approved", "hidden", "pending"].includes(b.status)) return json({ ok: false, error: "Bad request" }, 400);
  await env.DB.prepare("UPDATE reviews SET status = ? WHERE id = ?").bind(b.status, str(b.id, 40)).run();
  return json({ ok: true });
}

/* ---------- routers ---------- */
/* No sign-in needed. */
export async function handlePublic(request, env, path) {
  if (path === "/api/workers") return publicWorkers(env);
  if (path === "/api/unlock/info") return json({ ok: true, fee: fee(env), on: payOn(env), test: payTest(env) });
  if (path === "/api/unlock/return") return unlockReturn(request, env);
  if (path === "/api/pay/notify" && request.method === "POST") return payNotify(request, env);
  if (path === "/api/plus/return") return plusReturn(request, env);
  const m = path.match(/^\/api\/photo\/([a-z0-9-]{1,60})$/);
  if (m) return profilePhoto(env, m[1]);
  return null;
}
/* Signed in. */
export async function handlePlatform(request, env, path, user, admin) {
  const post = request.method === "POST";
  if (path === "/api/unlock/start" && post) return unlockStart(request, env, user);
  if (path === "/api/plus/me") return plusMe(env, user);
  if (path === "/api/plus/start" && post) return plusStart(request, env, user);
  if (path === "/api/unlock/contact") return unlockContact(request, env, user);
  if (path === "/api/unlock/mine") return myUnlocks(request, env, user);
  if (path === "/api/review" && post) return saveReview(env, user, await readJson(request));
  if (path === "/api/hire" && post) return saveHire(env, user, await readJson(request));
  if (path === "/api/chat/threads") return chatThreads(request, env, user, admin);
  if (path === "/api/chat/messages") return chatMessages(request, env, user, admin);
  if (path === "/api/chat/send" && post) return chatSend(request, env, user, admin);
  if (path === "/api/worker/profile") return myProfile(env, user);
  if (path.startsWith("/api/admin/") && admin) {
    if (path === "/api/admin/extras") return adminExtras(request, env, user);
    if (path === "/api/admin/team" && post) return adminTeam(request, env, user);
    if (path === "/api/admin/note" && post) return adminNote(request, env, user);
    if (path === "/api/admin/unlock" && post) return adminUnlock(request, env);
    if (path === "/api/admin/grant" && post) return adminGrant(request, env);
    if (path === "/api/admin/grant-plus" && post) return adminGrantPlus(request, env);
    if (path === "/api/admin/profile" && post) return adminProfile(request, env);
    if (path === "/api/admin/review" && post) return adminReview(request, env);
    if (path === "/api/admin/broadcast" && post) return adminBroadcast(request, env, user);
    if (path === "/api/admin/worker-list") return adminWorkerList(env);
  }
  return null;
}
