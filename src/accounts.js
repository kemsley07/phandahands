import { handlePlatform, handlePublic } from "./platform.js";
/*
 * PhandaHands accounts: sign-in (Google, Facebook, email), worker registration with private ID/CV uploads,
 * and the admin view of registrations.
 *
 * Storage (Cloudflare, see README):
 *   DB     D1 database: users, sessions, uploads, registrations (tables are created automatically)
 *   FILES  KV namespace: the uploaded ID and CV files. Never public: files are only sent to signed-in admins.
 *
 * Settings:
 *   GOOGLE_CLIENT_ID      (variable, wrangler.jsonc)   GOOGLE_CLIENT_SECRET (secret)
 *   FACEBOOK_APP_ID       (variable, wrangler.jsonc)   FACEBOOK_APP_SECRET  (secret)
 *   SESSION_SECRET        (secret) any long random text, signs sign-in cookies
 *   ADMIN_EMAILS          (variable) comma-separated emails that can open /admin.html
 *   SITE_ORIGIN           (variable) https://phandahands.co.za
 */

const SESSION_DAYS = 30;
const MAX_FILE = 5 * 1024 * 1024;
const FB_VERSION = "v21.0";
const PBKDF2_ITER = 100000; // Workers' maximum

/* ---------- small helpers ---------- */
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
}
function b64url(buf) {
  let s = ""; const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function randomId(bytes = 24) { return b64url(crypto.getRandomValues(new Uint8Array(bytes))); }
async function sha256(text) { return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))); }
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}
function safeEq(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
export function str(v, max) { return String(v == null ? "" : v).trim().slice(0, max); }
export function cleanEmail(v) { const e = str(v, 200).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : ""; }
function role(v) { return v === "worker" ? "worker" : "client"; }
function safeNext(v, r) {
  const n = String(v || "");
  if (n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") && !n.startsWith("/api/") && n.length < 500) return n;
  return "/account.html";
}
function getCookie(request, name) {
  const c = request.headers.get("cookie") || "";
  for (const part of c.split(";")) {
    const i = part.indexOf("=");
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}
export function origin(env, request) { return (env.SITE_ORIGIN || new URL(request.url).origin).replace(/\/$/, ""); }
/* Share cookies between phandahands.co.za and www.phandahands.co.za */
function cookieDomain(request) {
  const h = new URL(request.url).hostname;
  return h === "phandahands.co.za" || h.endsWith(".phandahands.co.za") ? "; Domain=phandahands.co.za" : "";
}
function cookie(request, name, value, maxAge) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return name + "=" + encodeURIComponent(value) + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + maxAge + secure + cookieDomain(request);
}
function redirect(to, cookies = []) {
  const h = new Headers({ location: to, "cache-control": "no-store" });
  cookies.forEach((c) => h.append("set-cookie", c));
  return new Response(null, { status: 302, headers: h });
}
/* Block cross-site form posts (CSRF): POSTs must come from our own pages. */
function sameOrigin(request, env) {
  const o = request.headers.get("origin");
  if (!o) return true;
  const allowed = [new URL(request.url).origin, origin(env, request)];
  try { const u = new URL(o); if (u.hostname.endsWith(".phandahands.co.za") || u.hostname === "phandahands.co.za") return true; } catch (e) { return false; }
  return allowed.includes(o);
}
/* Owners: the emails in ADMIN_EMAILS (wrangler.jsonc). Only owners can add or remove other admins. */
export function adminList(env) { return String(env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean); }
export async function teamList(env) {
  const r = await env.DB.prepare("SELECT email, added_by, created_at FROM admin_team ORDER BY created_at").all();
  return r.results || [];
}
/* Admin needs a Google sign-in with a listed email (an owner, or a team member an owner added on the dashboard):
   Google has checked that the email belongs to them. Email/password sign-ups are never admin. */
export function isOwner(env, user) { return !!(user && user.email && user.google_id && adminList(env).includes(user.email.toLowerCase())); }
export async function isAdmin(env, user) {
  if (!user || !user.email || !user.google_id) return false;
  if (adminList(env).includes(user.email.toLowerCase())) return true;
  const row = await env.DB.prepare("SELECT email FROM admin_team WHERE email = ?").bind(user.email.toLowerCase()).first();
  return !!row;
}
function ready(env) { return !!(env.DB && env.FILES); }
/* Signing key for sign-in cookies: SESSION_SECRET if set, otherwise one made once and kept in the private store. */
let secretCache = "";
async function signingSecret(env) {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (secretCache) return secretCache;
  let s = await env.FILES.get("cfg:secret");
  if (!s) { s = randomId(32); await env.FILES.put("cfg:secret", s); }
  return (secretCache = s);
}

/* ---------- database ---------- */
let schemaDone = false;
export async function schema(env) {
  if (schemaDone) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT, name TEXT, role TEXT, google_id TEXT, facebook_id TEXT, pw_hash TEXT, pw_salt TEXT, created_at INTEGER)"),
    env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email)"),
    env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS users_google ON users(google_id)"),
    env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS users_facebook ON users(facebook_id)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id TEXT, expires INTEGER)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, user_id TEXT, kind TEXT, filename TEXT, mime TEXT, size INTEGER, created_at INTEGER, registration_id TEXT)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS registrations (id TEXT PRIMARY KEY, user_id TEXT, data TEXT, status TEXT, created_at INTEGER)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS login_fails (email TEXT, at INTEGER)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, user_id TEXT, data TEXT, status TEXT, created_at INTEGER)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS pageviews (day TEXT, path TEXT, views INTEGER, PRIMARY KEY (day, path))"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS visits (day TEXT, vid TEXT, PRIMARY KEY (day, vid))"),
    // Placement requests (nanny, housekeeper) and quote jobs (plumber, carpenter...). kind = care | quote.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, kind TEXT, user_id TEXT, data TEXT, status TEXT, admin TEXT, created_at INTEGER)"),
    // The team's checklist for each worker registration (police clearance checked, references phoned...).
    env.DB.prepare("CREATE TABLE IF NOT EXISTS reg_checks (reg_id TEXT PRIMARY KEY, data TEXT)"),
    // Admin team (added by an owner on the dashboard) and each admin's own notepad.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS admin_team (email TEXT PRIMARY KEY, added_by TEXT, created_at INTEGER)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS admin_notes (email TEXT PRIMARY KEY, body TEXT, updated_at INTEGER)"),
    // Worker profiles made from a registration (public = shown on Find a worker), and the private contact details
    // clients unlock for the fee. A row with public NULL only holds contact details for a worker listed in workers.json.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS profiles (worker_id TEXT PRIMARY KEY, user_id TEXT, reg_id TEXT, public TEXT, contact TEXT, photo_id TEXT, published INTEGER DEFAULT 0, created_at INTEGER, updated_at INTEGER)"),
    // Contact unlocks: a client pays the fee once per worker.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS unlocks (id TEXT PRIMARY KEY, user_id TEXT, worker_id TEXT, amount INTEGER, status TEXT, provider TEXT, provider_ref TEXT, created_at INTEGER, paid_at INTEGER)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS unlocks_user ON unlocks(user_id, worker_id)"),
    // What the client asked for (area, service) and the number they'll call from, used to tell the worker to expect the call.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS unlock_meta (id TEXT PRIMARY KEY, area TEXT, service TEXT, phone TEXT, notified INTEGER DEFAULT 0)"),
    // Chat: client <-> worker (after an unlock) and anyone <-> the PhandaHands team (kind = support).
    env.DB.prepare("CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, kind TEXT, client_id TEXT, worker_id TEXT, worker_user_id TEXT, created_at INTEGER, last_at INTEGER, last_preview TEXT)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, thread_id TEXT, sender_id TEXT, sender_role TEXT, body TEXT, created_at INTEGER)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread_id, created_at)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS thread_reads (thread_id TEXT, reader TEXT, read_at INTEGER, PRIMARY KEY (thread_id, reader))"),
    // Client reviews of workers they unlocked (shown once an admin approves them) and workers they hired full time.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, user_id TEXT, worker_id TEXT, stars INTEGER, text TEXT, status TEXT, created_at INTEGER)"),
    // PhandaHands Plus: each paid row is one month (PLUS_DAYS) of membership.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS memberships (id TEXT PRIMARY KEY, user_id TEXT, amount INTEGER, status TEXT, starts_at INTEGER, ends_at INTEGER, provider TEXT, provider_ref TEXT, created_at INTEGER, paid_at INTEGER)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS hires (user_id TEXT, worker_id TEXT, since TEXT, note TEXT, created_at INTEGER, PRIMARY KEY (user_id, worker_id))")
  ]);
  schemaDone = true;
}
function publicUser(u) { return u ? { id: u.id, name: u.name || "", email: u.email || "", role: u.role || "client" } : null; }

async function currentUser(request, env) {
  const token = getCookie(request, "ph_s");
  if (!token) return null;
  const sid = await sha256(token);
  const row = await env.DB.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires > ?").bind(sid, Date.now()).first();
  return row || null;
}
async function startSession(request, env, userId) {
  const token = randomId(32);
  await env.DB.prepare("INSERT INTO sessions (id, user_id, expires) VALUES (?, ?, ?)").bind(await sha256(token), userId, Date.now() + SESSION_DAYS * 864e5).run();
  return cookie(request, "ph_s", token, SESSION_DAYS * 86400);
}

/* Find or create the account for an OAuth sign-in. Links to an existing account with the same (verified) email. */
async function oauthUser(env, provider, pid, email, name, r) {
  const col = provider === "google" ? "google_id" : "facebook_id";
  let u = await env.DB.prepare("SELECT * FROM users WHERE " + col + " = ?").bind(pid).first();
  if (u) return u;
  if (email) {
    u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    if (u) {
      // The email is proven by Google/Facebook. Anyone could have typed it into an email sign-up, so that password stops working.
      await env.DB.prepare("UPDATE users SET " + col + " = ?, pw_hash = NULL, pw_salt = NULL WHERE id = ?").bind(pid, u.id).run();
      await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id).run();
      u[col] = pid; return u;
    }
  }
  const id = randomId(12);
  await env.DB.prepare("INSERT INTO users (id, email, name, role, " + col + ", created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, email || null, str(name, 100), r, pid, Date.now()).run();
  return { id, email, name, role: r, [col]: pid };
}

/* ---------- OAuth (Google, Facebook) ---------- */
async function stateCookie(request, env, provider, r, next) {
  const nonce = randomId(16);
  const payload = [provider, r, next, nonce, Date.now()].map(encodeURIComponent).join("|");
  const sig = await hmac(await signingSecret(env), payload);
  return { nonce, cookie: cookie(request, "ph_o", payload + "." + sig, 600) };
}
async function readState(request, env, provider, stateParam) {
  const raw = getCookie(request, "ph_o");
  const dot = raw.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = raw.slice(0, dot), sig = raw.slice(dot + 1);
  if (!safeEq(sig, await hmac(await signingSecret(env), payload))) return null;
  const [p, r, next, nonce, at] = payload.split("|").map(decodeURIComponent);
  if (p !== provider || !safeEq(nonce, String(stateParam || "")) || Date.now() - Number(at) > 600000) return null;
  return { role: role(r), next: safeNext(next, r) };
}
function providers(env) {
  return { google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), facebook: !!(env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET), email: true };
}
function signinPage(r) { return r === "worker" ? "/signin-worker.html" : "/signin-client.html"; }
function failBack(env, request, r, next, code) {
  return redirect(origin(env, request) + signinPage(r) + "?error=" + code + "&next=" + encodeURIComponent(next), [cookie(request, "ph_o", "", 0)]);
}

async function oauthStart(request, env, provider) {
  const url = new URL(request.url);
  const r = role(url.searchParams.get("role")), next = safeNext(url.searchParams.get("next"), r);
  if (!providers(env)[provider]) return failBack(env, request, r, next, "unavailable");
  const st = await stateCookie(request, env, provider, r, next);
  const cb = origin(env, request) + "/api/auth/" + provider + "/callback";
  let to;
  if (provider === "google") {
    to = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID, redirect_uri: cb, response_type: "code", scope: "openid email profile", state: st.nonce, prompt: "select_account"
    });
  } else {
    to = "https://www.facebook.com/" + FB_VERSION + "/dialog/oauth?" + new URLSearchParams({
      client_id: env.FACEBOOK_APP_ID, redirect_uri: cb, response_type: "code", scope: "public_profile,email", state: st.nonce
    });
  }
  return redirect(to, [st.cookie]);
}

async function oauthCallback(request, env, provider) {
  const url = new URL(request.url);
  const st = await readState(request, env, provider, url.searchParams.get("state"));
  if (!st) return failBack(env, request, "client", "", "expired");
  if (!url.searchParams.get("code")) return failBack(env, request, st.role, st.next, "cancelled");
  const cb = origin(env, request) + "/api/auth/" + provider + "/callback";
  let pid, email, name;
  try {
    if (provider === "google") {
      const t = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code: url.searchParams.get("code"), client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: cb, grant_type: "authorization_code" })
      }).then((r) => r.json());
      if (!t.access_token) throw new Error("google token");
      const p = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: "Bearer " + t.access_token } }).then((r) => r.json());
      if (!p.sub) throw new Error("google profile");
      pid = "g:" + p.sub; email = p.email_verified ? cleanEmail(p.email) : ""; name = p.name || p.given_name || "";
    } else {
      const t = await fetch("https://graph.facebook.com/" + FB_VERSION + "/oauth/access_token?" + new URLSearchParams({
        client_id: env.FACEBOOK_APP_ID, client_secret: env.FACEBOOK_APP_SECRET, redirect_uri: cb, code: url.searchParams.get("code")
      })).then((r) => r.json());
      if (!t.access_token) throw new Error("facebook token");
      const proof = await hmacHex(env.FACEBOOK_APP_SECRET, t.access_token);
      const p = await fetch("https://graph.facebook.com/" + FB_VERSION + "/me?" + new URLSearchParams({ fields: "id,name,email", access_token: t.access_token, appsecret_proof: proof })).then((r) => r.json());
      if (!p.id) throw new Error("facebook profile");
      pid = "f:" + p.id; email = cleanEmail(p.email); name = p.name || "";
    }
  } catch (e) {
    console.log("OAuth error", provider, String(e && e.message));
    return failBack(env, request, st.role, st.next, "failed");
  }
  await schema(env);
  const u = await oauthUser(env, provider, pid, email, name, st.role);
  const sc = await startSession(request, env, u.id);
  return redirect(origin(env, request) + st.next, [sc, cookie(request, "ph_o", "", 0)]);
}
async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* ---------- email + password ---------- */
async function hashPassword(pw, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: PBKDF2_ITER }, key, 256);
  return b64url(bits);
}
export async function readJson(request) { try { return await request.json(); } catch (e) { return null; } }

async function emailSignup(request, env) {
  const b = await readJson(request); if (!b) return json({ ok: false, error: "Bad request" }, 400);
  const email = cleanEmail(b.email), name = str(b.name, 100), pw = String(b.password || ""), r = role(b.role);
  if (!name) return json({ ok: false, error: "Please enter your name." }, 400);
  if (!email) return json({ ok: false, error: "Please enter a valid email address." }, 400);
  if (pw.length < 8) return json({ ok: false, error: "Your password needs at least 8 characters." }, 400);
  const existing = await env.DB.prepare("SELECT id, pw_hash FROM users WHERE email = ?").bind(email).first();
  if (existing) return json({ ok: false, error: existing.pw_hash ? "This email already has an account. Please sign in instead." : "This email already has an account. Please use Continue with Google or Facebook." }, 409);
  const salt = randomId(16), id = randomId(12);
  await env.DB.prepare("INSERT INTO users (id, email, name, role, pw_hash, pw_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, email, name, r, await hashPassword(pw, salt), salt, Date.now()).run();
  const sc = await startSession(request, env, id);
  return json({ ok: true, user: publicUser({ id, email, name, role: r }) }, 200, { "set-cookie": sc });
}

async function emailSignin(request, env) {
  const b = await readJson(request); if (!b) return json({ ok: false, error: "Bad request" }, 400);
  const email = cleanEmail(b.email), pw = String(b.password || "");
  const wrong = json({ ok: false, error: "That email and password don't match. Please try again." }, 401);
  if (!email || !pw) return wrong;
  const since = Date.now() - 15 * 60000;
  const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_fails WHERE email = ? AND at > ?").bind(email, since).first();
  if (fails && fails.n >= 10) return json({ ok: false, error: "Too many tries. Please wait 15 minutes and try again." }, 429);
  const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  if (!u || !u.pw_hash) {
    await env.DB.prepare("INSERT INTO login_fails (email, at) VALUES (?, ?)").bind(email, Date.now()).run();
    return u ? json({ ok: false, error: "This account uses Google or Facebook. Please use that button to sign in." }, 401) : wrong;
  }
  if (!safeEq(await hashPassword(pw, u.pw_salt), u.pw_hash)) {
    await env.DB.prepare("INSERT INTO login_fails (email, at) VALUES (?, ?)").bind(email, Date.now()).run();
    return wrong;
  }
  await env.DB.prepare("DELETE FROM login_fails WHERE email = ? OR at < ?").bind(email, since).run();
  const sc = await startSession(request, env, u.id);
  return json({ ok: true, user: publicUser(u) }, 200, { "set-cookie": sc });
}

async function signout(request, env) {
  const token = getCookie(request, "ph_s");
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE id = ? OR expires < ?").bind(await sha256(token), Date.now()).run();
  return json({ ok: true }, 200, { "set-cookie": cookie(request, "ph_s", "", 0) });
}

/* ---------- uploads (ID and CV) ---------- */
function sniff(bytes) {
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return { mime: "application/pdf", ext: "pdf" };
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  return null;
}
/* Worker documents: avatar (profile photo, JPG or PNG), id (required), cv, police (police clearance, care work), firstaid, cert (trade certificate or proof of work), bizdoc (business registration).
   Client documents: photo (up to 3 photos of a quote job). */
const WORKER_KINDS = ["id", "cv", "police", "firstaid", "cert", "bizdoc", "avatar"];
const MAX_PHOTOS = 3;
async function upload(request, env, user) {
  const kind = new URL(request.url).searchParams.get("kind");
  if (!WORKER_KINDS.includes(kind) && kind !== "photo") return json({ ok: false, error: "Unknown document type." }, 400);
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_FILE + 100000) return json({ ok: false, error: "That file is too big. Please upload a file under 5 MB." }, 413);
  const form = await request.formData().catch(() => null);
  const file = form && form.get("file");
  if (!file || typeof file === "string") return json({ ok: false, error: "No file was received. Please choose the file again." }, 400);
  if (file.size === 0) return json({ ok: false, error: "That file is empty. Please choose another one." }, 400);
  if (file.size > MAX_FILE) return json({ ok: false, error: "That file is too big. Please upload a file under 5 MB." }, 413);
  const buf = await file.arrayBuffer();
  const type = sniff(new Uint8Array(buf.slice(0, 8)));
  if (!type) return json({ ok: false, error: "Please upload a PDF, JPG or PNG file." }, 415);
  if ((kind === "photo" || kind === "avatar") && type.ext === "pdf") return json({ ok: false, error: "Please add a photo (JPG or PNG)." }, 415);
  if (kind === "photo") {
    // Job photos add up (max 3) until the quote request is sent.
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM uploads WHERE user_id = ? AND kind = 'photo' AND registration_id IS NULL").bind(user.id).first();
    if (n && n.n >= MAX_PHOTOS) return json({ ok: false, error: "You can add up to " + MAX_PHOTOS + " photos." }, 400);
  } else {
    // Replace this person's earlier upload of the same kind that isn't part of a sent registration yet.
    const old = await env.DB.prepare("SELECT id FROM uploads WHERE user_id = ? AND kind = ? AND registration_id IS NULL").bind(user.id, kind).all();
    for (const o of old.results || []) { await env.FILES.delete("doc:" + o.id); }
    await env.DB.prepare("DELETE FROM uploads WHERE user_id = ? AND kind = ? AND registration_id IS NULL").bind(user.id, kind).run();
  }
  const id = randomId(18);
  const name = str(file.name, 120).replace(/[^\w .()-]/g, "_") || kind + "." + type.ext;
  await env.FILES.put("doc:" + id, buf, { metadata: { mime: type.mime, user: user.id, kind } });
  await env.DB.prepare("INSERT INTO uploads (id, user_id, kind, filename, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, user.id, kind, name, type.mime, file.size, Date.now()).run();
  return json({ ok: true, id, kind, name, size: file.size });
}

/* ---------- worker registration ---------- */
async function register(request, env, user) {
  const b = await readJson(request); if (!b || typeof b.fields !== "object") return json({ ok: false, error: "Bad request" }, 400);
  const pending = await env.DB.prepare("SELECT id, kind FROM uploads WHERE user_id = ? AND registration_id IS NULL AND kind != 'photo'").bind(user.id).all();
  const docs = pending.results || [];
  if (!docs.some((d) => d.kind === "id")) return json({ ok: false, error: "Please upload a copy of your ID first." }, 400);
  const fields = {};
  Object.keys(b.fields).slice(0, 40).forEach((k) => { fields[str(k, 80)] = str(b.fields[k], 2000); });
  const id = "W-" + randomId(6).toUpperCase().replace(/[-_]/g, "X");
  await env.DB.prepare("INSERT INTO registrations (id, user_id, data, status, created_at) VALUES (?, ?, ?, 'new', ?)").bind(id, user.id, JSON.stringify(fields), Date.now()).run();
  await env.DB.prepare("UPDATE uploads SET registration_id = ? WHERE user_id = ? AND registration_id IS NULL AND kind != 'photo'").bind(id, user.id).run();
  return json({ ok: true, id, kinds: [...new Set(docs.map((d) => d.kind))], cv: docs.some((d) => d.kind === "cv") });
}
async function myRegistration(env, user) {
  const r = await env.DB.prepare("SELECT id, status, created_at FROM registrations WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
  const ups = await env.DB.prepare("SELECT id, kind, filename, size, registration_id FROM uploads WHERE user_id = ? AND kind != 'photo' ORDER BY created_at DESC").bind(user.id).all();
  return json({ ok: true, registration: r || null, uploads: (ups.results || []).map((u) => ({ id: u.id, kind: u.kind, name: u.filename, size: u.size, sent: !!u.registration_id })) });
}

/* ---------- admin ---------- */
async function adminRegistrations(env) {
  const regs = await env.DB.prepare("SELECT r.id, r.data, r.status, r.created_at, u.name, u.email FROM registrations r LEFT JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC LIMIT 500").all();
  const ups = await env.DB.prepare("SELECT id, kind, filename, mime, size, registration_id FROM uploads WHERE registration_id IS NOT NULL AND kind != 'photo'").all();
  const chk = await env.DB.prepare("SELECT reg_id, data FROM reg_checks").all();
  const byReg = {}, checks = {};
  (ups.results || []).forEach((u) => { (byReg[u.registration_id] = byReg[u.registration_id] || []).push({ id: u.id, kind: u.kind, name: u.filename, mime: u.mime, size: u.size }); });
  (chk.results || []).forEach((c) => { try { checks[c.reg_id] = JSON.parse(c.data || "{}"); } catch (e) {} });
  return json({ ok: true, registrations: (regs.results || []).map((r) => ({
    id: r.id, status: r.status, created_at: r.created_at, account: { name: r.name, email: r.email },
    fields: JSON.parse(r.data || "{}"), docs: byReg[r.id] || [], checks: checks[r.id] || {}
  })) });
}
async function adminStatus(request, env) {
  const b = await readJson(request);
  const st = b && ["new", "checking", "approved", "declined"].includes(b.status) ? b.status : "";
  if (!st || !b.id) return json({ ok: false, error: "Bad request" }, 400);
  await env.DB.prepare("UPDATE registrations SET status = ? WHERE id = ?").bind(st, str(b.id, 40)).run();
  return json({ ok: true });
}
async function adminFile(env, id) {
  const row = await env.DB.prepare("SELECT filename, mime FROM uploads WHERE id = ?").bind(id).first();
  if (!row) return json({ ok: false, error: "Not found" }, 404);
  const data = await env.FILES.get("doc:" + id, "arrayBuffer");
  if (!data) return json({ ok: false, error: "Not found" }, 404);
  return new Response(data, { headers: {
    "content-type": row.mime, "content-disposition": 'inline; filename="' + row.filename.replace(/"/g, "") + '"',
    "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex"
  } });
}

/* ---------- traffic (simple counts for the owner dashboard) ---------- */
export function today(offset = 0) {
  // South African date (UTC+2)
  return new Date(Date.now() + 2 * 3600e3 - offset * 864e5).toISOString().slice(0, 10);
}
async function track(request, env) {
  const ua = request.headers.get("user-agent") || "";
  if (/bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(ua)) return new Response(null, { status: 204 });
  const b = await readJson(request) || {};
  let path = str(b.path, 120).split("?")[0].replace(/\.html$/, "") || "/";
  if (!path.startsWith("/") || /^\/(admin|account|api)/.test(path)) return new Response(null, { status: 204 });
  if (path === "/index") path = "/";
  const day = today();
  const vid = (await sha256((request.headers.get("cf-connecting-ip") || "") + "|" + ua + "|" + day + "|" + (await signingSecret(env)))).slice(0, 22);
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO visits (day, vid) VALUES (?, ?)").bind(day, vid),
    env.DB.prepare("INSERT INTO pageviews (day, path, views) VALUES (?, ?, 1) ON CONFLICT(day, path) DO UPDATE SET views = views + 1").bind(day, path)
  ]);
  return new Response(null, { status: 204 });
}

/* ---------- booking requests (kept so the owner dashboard can list them; they are still emailed too) ---------- */
async function saveBooking(request, env, user) {
  const b = await readJson(request); if (!b || typeof b.fields !== "object") return json({ ok: false, error: "Bad request" }, 400);
  const fields = {};
  Object.keys(b.fields).slice(0, 40).forEach((k) => { fields[str(k, 80)] = str(b.fields[k], 2000); });
  const id = str(fields["Booking reference"], 30) || "PH-" + randomId(6);
  await env.DB.prepare("INSERT OR REPLACE INTO bookings (id, user_id, data, status, created_at) VALUES (?, ?, ?, 'new', ?)").bind(id, user.id, JSON.stringify(fields), Date.now()).run();
  return json({ ok: true, id });
}

/* ---------- care placements and quote jobs ---------- */
function cleanFields(obj) {
  const fields = {};
  Object.keys(obj || {}).slice(0, 40).forEach((k) => { fields[str(k, 80)] = str(obj[k], 3000); });
  return fields;
}
async function saveRequest(request, env, user) {
  const b = await readJson(request);
  const kind = b && (b.kind === "care" || b.kind === "quote") ? b.kind : "";
  if (!kind || typeof b.fields !== "object") return json({ ok: false, error: "Bad request" }, 400);
  const fields = cleanFields(b.fields);
  const id = (kind === "care" ? "CR-" : "QJ-") + randomId(6).toUpperCase().replace(/[-_]/g, "X");
  await env.DB.prepare("INSERT INTO requests (id, kind, user_id, data, status, admin, created_at) VALUES (?, ?, ?, ?, 'new', '{}', ?)")
    .bind(id, kind, user.id, JSON.stringify(fields), Date.now()).run();
  let photos = 0;
  if (kind === "quote") {
    const r = await env.DB.prepare("UPDATE uploads SET registration_id = ? WHERE user_id = ? AND kind = 'photo' AND registration_id IS NULL").bind(id, user.id).run();
    photos = (r.meta && r.meta.changes) || 0;
  }
  return json({ ok: true, id, photos });
}
async function myPhotos(env, user) {
  const ups = await env.DB.prepare("SELECT id, filename, size FROM uploads WHERE user_id = ? AND kind = 'photo' AND registration_id IS NULL ORDER BY created_at").bind(user.id).all();
  return json({ ok: true, photos: (ups.results || []).map((u) => ({ id: u.id, name: u.filename, size: u.size })) });
}
async function removePhoto(request, env, user) {
  const b = await readJson(request);
  const id = str(b && b.id, 40);
  const row = await env.DB.prepare("SELECT id FROM uploads WHERE id = ? AND user_id = ? AND kind = 'photo' AND registration_id IS NULL").bind(id, user.id).first();
  if (!row) return json({ ok: false, error: "Not found" }, 404);
  await env.FILES.delete("doc:" + id);
  await env.DB.prepare("DELETE FROM uploads WHERE id = ?").bind(id).run();
  return json({ ok: true });
}
async function myRequests(env, user) {
  const r = await env.DB.prepare("SELECT id, kind, data, status, created_at FROM requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").bind(user.id).all();
  return json({ ok: true, requests: (r.results || []).map((x) => {
    const f = JSON.parse(x.data || "{}");
    return { id: x.id, kind: x.kind, status: x.status, created_at: x.created_at, what: f["Care needed"] || f["Trade"] || "" };
  }) });
}
const REQ_STATUS = {
  care: ["new", "matching", "interview", "placed", "cancelled"],
  quote: ["new", "sent", "callout", "quoted", "won", "lost", "cancelled"]
};
async function adminRequests(env) {
  const r = await env.DB.prepare("SELECT q.id, q.kind, q.data, q.status, q.admin, q.created_at, u.name, u.email FROM requests q LEFT JOIN users u ON u.id = q.user_id ORDER BY q.created_at DESC LIMIT 300").all();
  const ph = await env.DB.prepare("SELECT id, registration_id FROM uploads WHERE kind = 'photo' AND registration_id IS NOT NULL").all();
  const photos = {};
  (ph.results || []).forEach((p) => { (photos[p.registration_id] = photos[p.registration_id] || []).push(p.id); });
  return json({ ok: true, requests: (r.results || []).map((x) => ({
    id: x.id, kind: x.kind, status: x.status, created_at: x.created_at, account: { name: x.name, email: x.email },
    fields: JSON.parse(x.data || "{}"), admin: JSON.parse(x.admin || "{}"), photos: photos[x.id] || []
  })) });
}
async function adminRequestUpdate(request, env) {
  const b = await readJson(request);
  if (!b || !b.id) return json({ ok: false, error: "Bad request" }, 400);
  const row = await env.DB.prepare("SELECT kind, admin FROM requests WHERE id = ?").bind(str(b.id, 40)).first();
  if (!row) return json({ ok: false, error: "Not found" }, 404);
  const admin = JSON.parse(row.admin || "{}");
  ["linked", "callout", "quote", "fee", "note", "model"].forEach((k) => { if (k in b) admin[k] = str(b[k], 500); });
  let status = null;
  if (b.status) { if (!REQ_STATUS[row.kind].includes(b.status)) return json({ ok: false, error: "Bad status" }, 400); status = b.status; }
  await env.DB.prepare("UPDATE requests SET admin = ?, status = COALESCE(?, status) WHERE id = ?").bind(JSON.stringify(admin), status, str(b.id, 40)).run();
  return json({ ok: true });
}
const CHECK_KEYS = ["id", "refs", "police", "firstaid", "interview", "trade", "business"];
async function adminChecks(request, env) {
  const b = await readJson(request);
  if (!b || !b.id || typeof b.checks !== "object") return json({ ok: false, error: "Bad request" }, 400);
  const c = {}; CHECK_KEYS.forEach((k) => { if (b.checks[k]) c[k] = true; });
  await env.DB.prepare("INSERT INTO reg_checks (reg_id, data) VALUES (?, ?) ON CONFLICT(reg_id) DO UPDATE SET data = excluded.data").bind(str(b.id, 40), JSON.stringify(c)).run();
  return json({ ok: true });
}

/* ---------- owner dashboard summary ---------- */
async function adminSummary(env) {
  const d7 = today(6), d30 = today(29), d14 = today(13), wk = Date.now() - 7 * 864e5;
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  const r = await env.DB.batch([
    q("SELECT COUNT(*) AS n FROM visits WHERE day = ?", today()),
    q("SELECT COUNT(*) AS n FROM visits WHERE day >= ?", d7),
    q("SELECT COUNT(*) AS n FROM visits WHERE day >= ?", d30),
    q("SELECT COALESCE(SUM(views),0) AS n FROM pageviews WHERE day >= ?", d7),
    q("SELECT role, COUNT(*) AS n FROM users GROUP BY role"),
    q("SELECT status, COUNT(*) AS n FROM registrations GROUP BY status"),
    q("SELECT COUNT(*) AS n FROM bookings"),
    q("SELECT COUNT(*) AS n FROM bookings WHERE created_at > ?", wk),
    q("SELECT day, COUNT(*) AS n FROM visits WHERE day >= ? GROUP BY day", d14),
    q("SELECT day, SUM(views) AS n FROM pageviews WHERE day >= ? GROUP BY day", d14),
    q("SELECT path, SUM(views) AS n FROM pageviews WHERE day >= ? GROUP BY path ORDER BY n DESC LIMIT 10", d7),
    q("SELECT b.id, b.data, b.status, b.created_at, u.email, u.name FROM bookings b LEFT JOIN users u ON u.id = b.user_id ORDER BY b.created_at DESC LIMIT 100"),
    q("SELECT u.id, u.name, u.email, u.role, u.created_at, u.google_id IS NOT NULL AS g, u.facebook_id IS NOT NULL AS f, (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id) AS bookings, (SELECT COUNT(*) FROM registrations r WHERE r.user_id = u.id) AS regs, (SELECT COUNT(*) FROM requests x WHERE x.user_id = u.id) AS reqs FROM users u ORDER BY u.created_at DESC LIMIT 200"),
    q("SELECT kind, COUNT(*) AS n, SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS fresh FROM requests GROUP BY kind")
  ]);
  const rows = (i) => r[i].results || [];
  const one = (i) => (rows(i)[0] || {}).n || 0;
  const reqs = { care: { n: 0, fresh: 0 }, quote: { n: 0, fresh: 0 } };
  rows(13).forEach((x) => { if (reqs[x.kind]) reqs[x.kind] = { n: x.n || 0, fresh: x.fresh || 0 }; });
  const byKey = (i, k) => { const o = {}; rows(i).forEach((x) => { o[x[k] || "client"] = x.n; }); return o; };
  const days = []; for (let i = 13; i >= 0; i--) days.push(today(i));
  const vMap = {}, pMap = {}; rows(8).forEach((x) => { vMap[x.day] = x.n; }); rows(9).forEach((x) => { pMap[x.day] = x.n; });
  return json({ ok: true,
    totals: { visitorsToday: one(0), visitors7: one(1), visitors30: one(2), views7: one(3), users: byKey(4, "role"), registrations: byKey(5, "status"), bookings: one(6), bookings7: one(7), requests: reqs },
    daily: days.map((d) => ({ day: d, visitors: vMap[d] || 0, views: pMap[d] || 0 })),
    topPages: rows(10),
    bookings: rows(11).map((b) => ({ id: b.id, status: b.status, created_at: b.created_at, account: { name: b.name, email: b.email }, fields: JSON.parse(b.data || "{}") })),
    accounts: rows(12).map((u) => ({ name: u.name, email: u.email, role: u.role, created_at: u.created_at, via: u.g ? "Google" : u.f ? "Facebook" : "Email", bookings: u.bookings, requests: u.reqs, registered: u.regs > 0 }))
  });
}
async function adminBookingStatus(request, env) {
  const b = await readJson(request);
  const st = b && ["new", "confirmed", "paid", "done", "cancelled"].includes(b.status) ? b.status : "";
  if (!st || !b.id) return json({ ok: false, error: "Bad request" }, 400);
  await env.DB.prepare("UPDATE bookings SET status = ? WHERE id = ?").bind(st, str(b.id, 40)).run();
  return json({ ok: true });
}

/* ---------- router ---------- */
export async function handleAccounts(request, env, path) {
  if (path === "/api/auth/providers") return json({ ...providers(env), ready: ready(env) });
  if (!ready(env)) return json({ ok: false, error: "Sign-in is being set up. Please try again soon.", user: null }, 503);
  if (request.method === "POST" && !sameOrigin(request, env)) return json({ ok: false, error: "Forbidden" }, 403);
  await schema(env);

  if (path === "/api/auth/google/start") return oauthStart(request, env, "google");
  if (path === "/api/auth/facebook/start") return oauthStart(request, env, "facebook");
  if (path === "/api/auth/google/callback") return oauthCallback(request, env, "google");
  if (path === "/api/auth/facebook/callback") return oauthCallback(request, env, "facebook");
  if (path === "/api/auth/email/signup" && request.method === "POST") return emailSignup(request, env);
  if (path === "/api/auth/email/signin" && request.method === "POST") return emailSignin(request, env);
  if (path === "/api/auth/signout" && request.method === "POST") return signout(request, env);
  if (path === "/api/auth/track" && request.method === "POST") return track(request, env);
  const pub = await handlePublic(request, env, path);
  if (pub) return pub;

  const user = await currentUser(request, env);
  if (path === "/api/auth/me") return json({ ok: true, user: publicUser(user), admin: await isAdmin(env, user) });
  if (!user) return json({ ok: false, error: "Please sign in first." }, 401);

  if (path === "/api/worker/upload" && request.method === "POST") return upload(request, env, user);
  if (path === "/api/worker/register" && request.method === "POST") return register(request, env, user);
  if (path === "/api/worker/me") return myRegistration(env, user);
  if (path === "/api/worker/booking" && request.method === "POST") return saveBooking(request, env, user);
  if (path === "/api/request" && request.method === "POST") return saveRequest(request, env, user);
  if (path === "/api/request/mine") return myRequests(env, user);
  if (path === "/api/request/photos") return myPhotos(env, user);
  if (path === "/api/request/photo-remove" && request.method === "POST") return removePhoto(request, env, user);

  const admin = await isAdmin(env, user);
  const plat = await handlePlatform(request, env, path, user, admin);
  if (plat) return plat;

  if (path.startsWith("/api/admin/")) {
    if (!admin) return json({ ok: false, error: "Admins only." }, 403);
    if (path === "/api/admin/registrations") return adminRegistrations(env);
    if (path === "/api/admin/status" && request.method === "POST") return adminStatus(request, env);
    if (path === "/api/admin/summary") return adminSummary(env);
    if (path === "/api/admin/booking-status" && request.method === "POST") return adminBookingStatus(request, env);
    if (path === "/api/admin/requests") return adminRequests(env);
    if (path === "/api/admin/request" && request.method === "POST") return adminRequestUpdate(request, env);
    if (path === "/api/admin/checks" && request.method === "POST") return adminChecks(request, env);
    const m = path.match(/^\/api\/admin\/file\/([\w-]{10,40})$/);
    if (m) return adminFile(env, m[1]);
  }
  return null;
}
