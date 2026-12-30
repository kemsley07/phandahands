/*
 * PhandaHands Worker: serves the site from /public and handles Ozow payments.
 * Accounts, the R50 contact unlock and Plus (Payfast), chat and the admin tools are in accounts.js and platform.js.
 *
 * Ozow settings are Cloudflare secrets (Workers & Pages > phandahands > Settings > Variables and Secrets):
 *   OZOW_SITE_CODE    your Ozow site code
 *   OZOW_PRIVATE_KEY  your Ozow private key
 *   OZOW_IS_TEST      "true" while testing, "false" for live payments (defaults to "true")
 */
import { handleAccounts } from "./accounts.js";

const OZOW_URL = "https://pay.ozow.com";
const MIN_AMOUNT = 10;
const MAX_AMOUNT = 50000;

async function sha512(text) {
  const buf = await crypto.subtle.digest("SHA-512", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
function configured(env) { return !!(env.OZOW_SITE_CODE && env.OZOW_PRIVATE_KEY); }
function isTest(env) { return String(env.OZOW_IS_TEST || "true").toLowerCase() !== "false"; }
function clean(v, max) { return String(v == null ? "" : v).replace(/[^A-Za-z0-9 .,@+\-_/]/g, "").trim().slice(0, max); }

/* Start a payment: returns the fields the browser posts to Ozow. */
async function start(request, env) {
  if (!configured(env)) return json({ ok: false, error: "Online payments are not switched on yet." }, 503);
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: "Bad request" }, 400); }
  const amount = Math.round(parseFloat(body.amount) * 100) / 100;
  if (!(amount >= MIN_AMOUNT && amount <= MAX_AMOUNT)) return json({ ok: false, error: "Please enter an amount between R" + MIN_AMOUNT + " and R" + MAX_AMOUNT + "." }, 400);
  const ref = clean(body.reference, 30) || "PH" + Date.now().toString(36).toUpperCase();
  const origin = new URL(request.url).origin;
  const ret = origin + "/api/ozow/return?r=";
  // Order matters: it is the order of Ozow's post variables table.
  const f = [
    ["SiteCode", env.OZOW_SITE_CODE],
    ["CountryCode", "ZA"],
    ["CurrencyCode", "ZAR"],
    ["Amount", amount.toFixed(2)],
    ["TransactionReference", ref],
    ["BankReference", clean(ref, 20)],
    ["Optional1", clean(body.name, 50)],
    ["Optional2", clean(body.phone, 20)],
    ["Customer", clean(body.name, 100)],
    ["CancelUrl", ret + "cancel"],
    ["ErrorUrl", ret + "error"],
    ["SuccessUrl", ret + "success"],
    ["NotifyUrl", origin + "/api/ozow/notify"],
    ["IsTest", isTest(env) ? "true" : "false"]
  ].filter(([, v]) => v !== "");
  const hash = await sha512((f.map(([, v]) => v).join("") + env.OZOW_PRIVATE_KEY).toLowerCase());
  const fields = Object.fromEntries(f);
  fields.HashCheck = hash;
  return json({ ok: true, action: OZOW_URL, fields });
}

/* Check the hash Ozow sends back with a payment result. */
async function verify(p, env) {
  const order = ["SiteCode", "TransactionId", "TransactionReference", "Amount", "Status", "Optional1", "Optional2", "Optional3", "Optional4", "Optional5", "CurrencyCode", "IsTest", "StatusMessage"];
  const s = order.map((k) => p.get(k) || "").join("") + env.OZOW_PRIVATE_KEY;
  const mine = (await sha512(s.toLowerCase())).replace(/^0+/, "");
  const theirs = String(p.get("Hash") || "").toLowerCase().replace(/^0+/, "");
  return !!theirs && mine === theirs;
}
async function readParams(request) {
  const url = new URL(request.url);
  const p = new URLSearchParams(url.search);
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    if (form) for (const [k, v] of form) p.set(k, v);
  }
  return p;
}

/* Customer comes back from Ozow (success, cancel or error). */
async function back(request, env) {
  const p = await readParams(request);
  const ok = configured(env) && (await verify(p, env));
  const status = ok ? (p.get("Status") || "").toLowerCase() : (p.get("r") === "cancel" ? "cancelled" : "unknown");
  const q = new URLSearchParams({ status, ref: p.get("TransactionReference") || "", amount: p.get("Amount") || "" });
  return Response.redirect(new URL("/paid.html?" + q.toString(), request.url).toString(), 303);
}

/* Ozow's server-to-server notification. Results also appear in your Ozow merchant dashboard. */
async function notify(request, env) {
  const p = await readParams(request);
  const ok = configured(env) && (await verify(p, env));
  console.log("Ozow notify", JSON.stringify({ verified: ok, ref: p.get("TransactionReference"), id: p.get("TransactionId"), amount: p.get("Amount"), status: p.get("Status") }));
  return new Response(ok ? "OK" : "Invalid", { status: ok ? 200 : 400 });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/ozow/status") return json({ enabled: configured(env), test: isTest(env) });
    if (path === "/api/ozow/start" && request.method === "POST") return start(request, env);
    if (path === "/api/ozow/return") return back(request, env);
    if (path === "/api/ozow/notify" && request.method === "POST") return notify(request, env);
    if (path.startsWith("/api/") && !path.startsWith("/api/ozow/")) {
      const res = await handleAccounts(request, env, path);
      if (res) return res;
    }
    if (path.startsWith("/api/")) return json({ ok: false, error: "Not found" }, 404);
    return env.ASSETS.fetch(request);
  }
};
