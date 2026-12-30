(function () {
  var C = window.PH_CONFIG || {};
  var NL = String.fromCharCode(10);
  var DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function R(n) { return "R" + Math.round(n).toLocaleString("en-ZA"); }
  function get(path) { return path.split(".").reduce(function (o, k) { return o == null ? o : o[k]; }, C); }
  function qs(k) { return new URLSearchParams(location.search).get(k); }
  function svc(id) { return (C.services || []).filter(function (x) { return x.id === id; })[0]; }
  function svcLabel(id) { var s = svc(id); return s ? s.label : id; }
  /* Flat-priced day/week work. Placements (nanny, housekeeper) and trades (plumber, carpenter...) are quoted, not booked by the hour. */
  function bookable(s) { return s && !s.care && !s.trade && s.price; }
  function careSvcs() { return (C.services || []).filter(function (s) { return s.care; }); }
  function tradeSvcs() { return (C.services || []).filter(function (s) { return s.trade; }); }
  var CARE = C.care || {}, QT = C.quotes || {};
  /* Quote jobs: PhandaHands adds feePct % to the call-out fee and to the final quote. */
  function quoteFee(amount) { return Math.round((parseFloat(String(amount || "").replace(/[^0-9.]/g, "")) || 0) * (QT.feePct || 0)) / 100; }
  function Rc(n) { return "R" + n.toLocaleString("en-ZA", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  var CARE_LABEL = { housekeeper: "Full-time housekeeper", nanny: "Nanny" };
  function dur(id) { return (C.durations || []).filter(function (x) { return x.id === id; })[0]; }
  var P = C.pricing || {};
  /* Flat PhandaHands price for one visit (like SweepSouth): base + perHour x hours, plus weekend extra. */
  function visitPrice(id, hours, day) {
    var s = svc(id); if (!s) return 0;
    return Math.round(s.price[0] + s.price[1] * hours) + ((P.weekend || {})[day] || 0);
  }
  function weeklyPct(n) {
    var pct = 0; (P.weeklyDiscounts || []).forEach(function (d) { if (n >= d.minDays) pct = Math.max(pct, d.pct); }); return pct;
  }
  function hrs(h) { return (Math.round(h * 10) / 10) + (h === 1 ? " hr" : " hrs"); }
  function dayOf(iso) { if (!iso) return ""; var d = new Date(iso + "T12:00:00"); return DAYS[(d.getDay() + 6) % 7]; }
  function ddmmyyyy(v) { if (!v) return ""; var p = v.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; }
  function phone(v) { v = (v || "").replace(/[^0-9+]/g, ""); if (v.charAt(0) === "0") v = "+27" + v.slice(1); return v; }
  function allSuburbs() { var a = []; (C.regions || []).forEach(function (r) { r.suburbs.forEach(function (s) { a.push(s); }); }); return a; }
  function regionOf(sub) { var f = (C.regions || []).filter(function (r) { return r.suburbs.indexOf(sub) > -1; })[0]; return f ? f.name : ""; }
  function opts(list, sel, blank) {
    return (blank ? '<option value="">' + esc(blank) + "</option>" : "") + list.map(function (o) {
      var v = typeof o === "string" ? o : o.v, l = typeof o === "string" ? o : o.l;
      return '<option value="' + esc(v) + '"' + (v === sel ? " selected" : "") + ">" + esc(l) + "</option>";
    }).join("");
  }
  function checks(name, list) {
    return list.map(function (o) {
      var v = typeof o === "string" ? o : o.v, l = typeof o === "string" ? o : o.l;
      return '<label class="chk"><input type="checkbox" name="' + name + '" value="' + esc(v) + '"> ' + esc(l) + "</label>";
    }).join("");
  }
  function checked(form, name) { return $$('input[name="' + name + '"]:checked', form).map(function (i) { return i.value; }); }
  var WA_ON = !!C.whatsapp && !/^270+$/.test(C.whatsapp);
  function waUrl(text) { return "https://wa.me/" + C.whatsapp + "?text=" + encodeURIComponent(text); }
  function sendAndThank(type, msg, extra) {
    var data = extra || {}; data.type = type; data.msg = msg;
    try { sessionStorage.setItem("ph_last", JSON.stringify(data)); } catch (e) {}
    window.open(waUrl(msg), "_blank");
    location.href = "/thanks.html";
  }
  function stamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }
  /* Sends a form to Web3Forms. fields: ordered list of [label, value]. */
  function sendEmail(form, subject, fields, errSel, onOk, onFail) {
    var btn = $('button[type="submit"]', form), label = btn ? btn.textContent : "";
    var err = $(errSel); if (err) err.hidden = true;
    var data = { access_key: C.web3formsKey, subject: subject, from_name: (form.elements.from_name || {}).value || "PhandaHands Website",
      botcheck: !!(form.elements.botcheck && form.elements.botcheck.checked) };
    fields.concat([["Date and time submitted", stamp()]]).forEach(function (f) { data[f[0]] = f[1] === "" || f[1] == null ? "-" : String(f[1]); });
    if (btn) { btn.disabled = true; btn.textContent = "Sending..."; }
    fetch("https://api.web3forms.com/submit", {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(data)
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.success) throw new Error(j.message || "Send failed"); }); })
      .then(onOk)
      .catch(function () {
        if (btn) { btn.disabled = false; btn.textContent = label; }
        if (onFail) { onFail(); return; }
        alertBox(errSel, "Sorry, your form could not be sent. Please check your connection and try again.");
      });
  }
  function showThanks(form, d) {
    var box = document.createElement("div");
    box.id = "thanks"; box.className = "card"; box.setAttribute("role", "status");
    box.innerHTML = thanksHtml(d, true);
    form.parentNode.replaceChild(box, form);
    fillConfig();
    box.style.scrollMarginTop = "90px";
    box.scrollIntoView({ block: "start" });
  }
  function bookingRef() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    var abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", r = "";
    for (var i = 0; i < 4; i++) r += abc.charAt(Math.floor(Math.random() * abc.length));
    return "PH-" + String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + "-" + r;
  }
  function payUrl(ref, amount, name, ph) {
    var q = new URLSearchParams(); if (ref) q.set("ref", ref); if (amount) q.set("amount", amount.toFixed(2)); if (name) q.set("name", name); if (ph) q.set("phone", ph);
    return "/pay.html?" + q.toString();
  }
  function refCode(name, ph) {
    var n = (name || "").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4) || "PH";
    var d = (ph || "").replace(/[^0-9]/g, "").slice(-3);
    return "PH-" + n + d;
  }
  var workersCache, siteX = {};
  /* Workers come from workers.json (hand-made) and from profiles the team publishes on the dashboard (/api/workers). */
  function loadWorkers() {
    if (workersCache) return Promise.resolve(workersCache);
    return Promise.all([
      fetch("/workers.json", { cache: "no-cache" }).then(function (r) { return r.json(); }),
      fetch("/api/workers").then(function (r) { return r.json(); }).catch(function () { return {}; })
    ]).then(function (a) {
      var list = a[0].filter(function (w) { return w.approved === true; }), x = a[1] || {};
      siteX = x;
      (x.workers || []).forEach(function (w) { if (!list.some(function (o) { return o.id === w.id; })) list.push(w); });
      var rv = x.reviews || {}, un = x.unlockable || [];
      list.forEach(function (w) {
        if (rv[w.id]) w.reviews = rv[w.id].concat(w.reviews || []);
        if (w.fromSite && x.ratings && x.ratings[w.id]) w.reviewCount = x.ratings[w.id].n;
        w.unlockable = un.indexOf(w.id) > -1;
      });
      workersCache = list;
      return workersCache;
    });
  }
  function unlockFee() { return (siteX && siteX.fee) || (C.unlock || {}).fee || 50; }
  function plusFee() { return (siteX && siteX.plus && siteX.plus.fee) || (C.plus || {}).monthly || 99; }
  /* 5-star for PhandaHands Plus: rated minRating or more (4.5+ shows as 5 stars). */
  function isFive(w) { var m = (siteX && siteX.plus && siteX.plus.minRating) || (C.plus || {}).minRating || 4.5; return Number(w.rating || 0) >= m; }
  /* Can a client unlock this worker's contact details? Nannies and housekeepers stay on placements unless config says otherwise. */
  function canUnlock(w) { return !!w.unlockable && wantsContact(w); }
  /* Request this worker = get their number (R50, or free with Plus for 5-star workers). The client arranges days, hours and pay with the worker.
     Nannies and housekeepers stay on placements unless config unlock.careWorkers is true. */
  function wantsContact(w) { return !(isCare(w) && !(C.unlock || {}).careWorkers); }

  /* ---------- accounts ---------- */
  /* AUTH resolves to { on: sign-in switched on, user, admin, providers }. If sign-in isn't set up, nothing is gated. */
  var AUTH = Promise.all([
    fetch("/api/auth/providers", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return {}; }),
    fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" }).then(function (r) { return r.json(); }).catch(function () { return {}; })
  ]).then(function (a) {
    var p = a[0] || {}, m = a[1] || {};
    return { on: !!p.ready, user: m.user || null, admin: !!m.admin, providers: p };
  });
  function here() { return location.pathname + location.search; }
  function signinUrl(role, next) { return "/signin-" + (role === "worker" ? "worker" : "client") + ".html?next=" + encodeURIComponent(next || here()); }
  function api(path, body) {
    return fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || "Something went wrong. Please try again."); return j; }); });
  }
  function gIcon() { return '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>'; }
  function fIcon() { return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#fff" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>'; }
  /* Sign-in buttons and email forms, used on the sign-in pages and on the worker registration page. */
  function signinBox(role, next, prov) {
    var q = "?role=" + role + "&next=" + encodeURIComponent(next);
    var social = (prov.google ? '<a class="btn social google" href="/api/auth/google/start' + q + '">' + gIcon() + "<span>Continue with Google</span></a>" : "") +
      (prov.facebook ? '<a class="btn social facebook" href="/api/auth/facebook/start' + q + '">' + fIcon() + "<span>Continue with Facebook</span></a>" : "");
    return '<div class="authbox">' + (social ? '<div class="socials">' + social + '</div><p class="or"><span>or use your email</span></p>' : "") +
      '<div class="tabs" role="tablist"><button type="button" class="tab on" data-tab="in">Sign in</button><button type="button" class="tab" data-tab="up">Create account</button></div>' +
      '<form class="auth-in"><div class="f"><label for="ai-email">Email</label><input id="ai-email" type="email" autocomplete="email" required></div>' +
      '<div class="f"><label for="ai-pw">Password</label><input id="ai-pw" type="password" autocomplete="current-password" required></div>' +
      '<p class="err" hidden></p><button class="btn big green" type="submit">Sign in</button>' +
      '<p class="small">Forgot your password? Email <a href="mailto:' + esc(C.email) + '?subject=Reset%20my%20password">' + esc(C.email) + "</a> and we will help you get back in.</p></form>" +
      '<form class="auth-up" hidden><div class="f"><label for="au-name">Full name</label><input id="au-name" autocomplete="name" required maxlength="100"></div>' +
      '<div class="f"><label for="au-email">Email</label><input id="au-email" type="email" autocomplete="email" required></div>' +
      '<div class="f"><label for="au-pw">Password (at least 8 characters)</label><input id="au-pw" type="password" autocomplete="new-password" minlength="8" required></div>' +
      '<p class="err" hidden></p><button class="btn big green" type="submit">Create account</button></form></div>';
  }
  function wireSignin(box, role, next) {
    $$(".tab", box).forEach(function (t) {
      t.addEventListener("click", function () {
        $$(".tab", box).forEach(function (x) { x.classList.toggle("on", x === t); });
        $(".auth-in", box).hidden = t.getAttribute("data-tab") !== "in";
        $(".auth-up", box).hidden = t.getAttribute("data-tab") !== "up";
      });
    });
    function go(form, path, body) {
      var btn = $('button[type="submit"]', form), label = btn.textContent, err = $(".err", form);
      err.hidden = true; btn.disabled = true; btn.textContent = "Please wait...";
      api(path, body).then(function () { location.href = next; }).catch(function (e) {
        btn.disabled = false; btn.textContent = label; err.textContent = e.message; err.hidden = false;
      });
    }
    $(".auth-in", box).addEventListener("submit", function (e) {
      e.preventDefault(); go(e.target, "/api/auth/email/signin", { email: $("#ai-email", box).value, password: $("#ai-pw", box).value });
    });
    $(".auth-up", box).addEventListener("submit", function (e) {
      e.preventDefault(); go(e.target, "/api/auth/email/signup", { name: $("#au-name", box).value, email: $("#au-email", box).value, password: $("#au-pw", box).value, role: role });
    });
  }
  var SIGNIN_ERR = { cancelled: "Sign-in was cancelled. Please try again.", expired: "That sign-in took too long. Please try again.", failed: "We couldn't sign you in with that account. Please try again or use your email.", unavailable: "That sign-in option isn't available yet. Please use your email." };
  function initSignin() {
    var role = document.body.getAttribute("data-role") === "worker" ? "worker" : "client";
    var next = qs("next"); if (!next || next.charAt(0) !== "/" || next.charAt(1) === "/") next = "/account.html";
    var box = $("#signin");
    AUTH.then(function (a) {
      if (a.user) { location.replace(next); return; }
      var other = role === "worker" ? '<a href="' + signinUrl("client", "/workers.html") + '">Looking for a worker? Sign in here</a>' : '<a href="' + signinUrl("worker", "/join.html") + '">Are you a worker? Sign in here</a>';
      var head = role === "worker" ? "<h1>Worker sign in</h1><p class='muted'>Sign in or create your free account to register with PhandaHands, upload your documents and see your status.</p>"
        : "<h1>Sign in</h1><p class='muted'>Sign in or create a free account to unlock workers&#39; contact details, message them and keep track of who you hired. It takes less than a minute, and we take you straight back to where you were.</p>";
      if (!a.on) { box.innerHTML = head + '<p class="err">Sign-in is being set up. Please try again in a few minutes.</p>'; return; }
      box.innerHTML = head + (qs("error") ? '<p class="err">' + esc(SIGNIN_ERR[qs("error")] || SIGNIN_ERR.failed) + "</p>" : "") + signinBox(role, next, a.providers) + '<p class="small switch">' + other + "</p>";
      wireSignin(box, role, next);
    });
  }
  function signout() { api("/api/auth/signout").catch(function () {}).then(function () { location.href = "/"; }); }
  function initAccount() {
    var box = $("#account");
    if (window.PHDash) { AUTH.then(function (a) {
      if (!a.on) { box.innerHTML = '<p class="err">Sign-in is being set up. Please try again in a few minutes.</p>'; return; }
      if (!a.user) { location.replace(signinUrl("client", "/account.html" + location.search)); return; }
      window.PHDash.account(box, a);
    }); return; }
    AUTH.then(function (a) {
      if (!a.on) { box.innerHTML = '<p class="err">Sign-in is being set up. Please try again in a few minutes.</p>'; return; }
      if (!a.user) { location.replace(signinUrl("client", "/account.html")); return; }
      var u = a.user;
      var html = "<h1>Hi " + esc((u.name || "there").split(" ")[0]) + "</h1><div class='card'><p><b>Name:</b> " + esc(u.name || "-") + "<br><b>Email:</b> " + esc(u.email || "-") + "</p></div>";
      html += '<div id="acc-worker"></div><div id="acc-reqs"></div><div class="card"><h3>Book a worker</h3><p>Find a vetted worker near you and send a booking request.</p><a class="btn" href="/workers.html">Find a worker</a></div>';
      if (a.admin) html += '<div class="card hl"><h3>Admin</h3><p>See worker registrations and their documents.</p><a class="btn" href="/admin.html">Open admin</a></div>';
      html += '<p><button class="btn ghost" type="button" id="acc-out">Sign out</button></p>';
      box.innerHTML = html;
      $("#acc-out").addEventListener("click", signout);
      fetch("/api/request/mine", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (j) {
        var box2 = $("#acc-reqs"); if (!box2 || !j.ok || !j.requests.length) return;
        var st = { "new": "Received", matching: "Shortlisting candidates", interview: "Interviewing", placed: "Placed", sent: "Passed to a tradesperson", callout: "Call-out booked", quoted: "Quote given", won: "Job going ahead", lost: "Closed", cancelled: "Cancelled" };
        box2.innerHTML = '<div class="card"><h3>Your care and quote requests</h3><table class="tbl">' + j.requests.map(function (x) {
          return "<tr><td><b>" + esc(x.id) + "</b><br><span class='small'>" + esc(x.what || (x.kind === "care" ? "Care" : "Quote job")) + "</span></td><td>" + esc(st[x.status] || x.status) + "</td></tr>";
        }).join("") + "</table></div>";
      }).catch(function () {});
      fetch("/api/worker/me", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (j) {
        var w = $("#acc-worker"); if (!w || !j.ok) return;
        if (j.registration) {
          var st = { "new": "Received: we will check your ID and call your references.", checking: "We are checking your ID and references.", approved: "Approved: your profile is being set up.", declined: "Not approved. Please contact us if you have questions." }[j.registration.status] || "Received";
          w.innerHTML = '<div class="card guarantee"><h3>Your worker registration</h3><p><b>Reference:</b> ' + esc(j.registration.id) + "<br><b>Status:</b> " + esc(st) + "</p>" +
            '<p class="small">Documents sent: ' + esc(j.uploads.filter(function (x) { return x.sent; }).map(function (x) { return { id: "ID", cv: "CV", police: "Police clearance", firstaid: "First aid", cert: "Trade certificate", bizdoc: "Company registration" }[x.kind] || x.kind; }).join(", ") || "none") + ". Only the PhandaHands team can see them.</p></div>";
        } else if (u.role === "worker") {
          w.innerHTML = '<div class="card hl"><h3>Finish your worker registration</h3><p>Fill in your details and upload your ID to join PhandaHands.</p><a class="btn" href="/join.html">Register now</a></div>';
        }
      }).catch(function () {});
    });
  }
  function initAdmin() {
    var box = $("#admin");
    AUTH.then(function (a) {
      if (!a.user) { location.replace(signinUrl("client", "/admin.html")); return; }
      if (!a.admin) { box.innerHTML = '<p class="err">This page is for the PhandaHands team only. Team members sign in with Continue with Google, using the Google account an owner added on the Team card.</p><p><button class="btn ghost" type="button" id="adm-out">Sign out and switch account</button></p>'; $("#adm-out").addEventListener("click", signout); return; }
      var get = function (u) { return fetch(u, { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) throw new Error(j.error); return j; }); };
      var dt = function (ms) { var d = new Date(ms); return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" }); };
      var tile = function (n, l, sub) { return '<div class="tile"><b>' + esc(n) + "</b><span>" + esc(l) + "</span>" + (sub ? '<small>' + esc(sub) + "</small>" : "") + "</div>"; };
      var fieldsTable = function (f) { return '<table class="tbl">' + Object.keys(f).map(function (k) { return "<tr><td>" + esc(k) + "</td><td>" + esc(f[k]) + "</td></tr>"; }).join("") + "</table>"; };
      Promise.all([get("/api/admin/summary"), get("/api/admin/registrations"), get("/api/admin/requests")]).then(function (res) {
        var S = res[0], R = res[1].registrations, T = S.totals, Q = res[2].requests;
        var CAREQ = Q.filter(function (x) { return x.kind === "care"; }), JOBS = Q.filter(function (x) { return x.kind === "quote"; });
        var TR = T.requests || { care: { n: 0, fresh: 0 }, quote: { n: 0, fresh: 0 } };
        var regNew = (T.registrations["new"] || 0) + (T.registrations.checking || 0);
        var regAll = Object.keys(T.registrations).reduce(function (a, k) { return a + T.registrations[k]; }, 0);
        var max = Math.max.apply(null, S.daily.map(function (d) { return d.views; }).concat([1]));
        var html = '<div id="adm-top"></div><div class="tiles">' +
          tile(T.visitorsToday, "Visitors today", T.visitors7 + " this week") +
          tile(T.views7, "Page views", "last 7 days") +
          tile(T.bookings7, "Booking requests", T.bookings + " in total") +
          tile(regNew, "Workers to check", regAll + " registered") +
          tile(TR.care.fresh, "New care requests", TR.care.n + " in total") +
          tile(TR.quote.fresh, "New quote jobs", TR.quote.n + " in total") +
          tile(T.users.client || 0, "Client accounts", "") +
          tile(T.users.worker || 0, "Worker accounts", "") + "</div>";
        html += '<div class="card"><h3>Visitors, last 14 days</h3><div class="bars">' + S.daily.map(function (d) {
          return '<div class="bar" title="' + esc(d.day) + ": " + d.visitors + " visitors, " + d.views + ' views"><i style="height:' + Math.round(d.views / max * 100) + '%"></i><span>' + esc(d.day.slice(8)) + "</span></div>";
        }).join("") + '</div><p class="small">Bars show page views per day. Counting started on 20 Dec 2026. ' + T.visitors30 + " visitors in the last 30 days.</p>" +
          (S.topPages.length ? '<table class="tbl"><tr><th>Top pages, 7 days</th><th>Views</th></tr>' + S.topPages.map(function (p) { return "<tr><td>" + esc(p.path) + "</td><td>" + p.n + "</td></tr>"; }).join("") + "</table>" : "") + "</div>";
        html += '<div class="tabs wrap-tabs" role="tablist"><button type="button" class="tab on" data-tab="b">Bookings (' + S.bookings.length + ')</button><button type="button" class="tab" data-tab="n">Care (' + CAREQ.length + ')</button><button type="button" class="tab" data-tab="q">Quote jobs (' + JOBS.length + ')</button><button type="button" class="tab" data-tab="w">Workers (' + R.length + ')</button><button type="button" class="tab" data-tab="c">Accounts (' + S.accounts.length + ')</button>' +
          (window.PHDash ? '<button type="button" class="tab" data-tab="u">Unlocks</button><button type="button" class="tab" data-tab="p">Profiles</button><button type="button" class="tab" data-tab="r">Reviews</button><button type="button" class="tab" data-tab="m">Messages</button>' : "") + "</div>";
        var reqCard = function (x) {
          var f = x.fields || {}, ad = x.admin || {}, care = x.kind === "care";
          var stl = care ? [{ v: "new", l: "New: initiation fee not paid yet" }, { v: "matching", l: "Initiation paid, shortlisting" }, { v: "interview", l: "Family interviewing" }, { v: "placed", l: "Placed" }, { v: "cancelled", l: "Cancelled" }]
            : [{ v: "new", l: "New" }, { v: "sent", l: "Sent to tradesperson" }, { v: "callout", l: "Call-out booked" }, { v: "quoted", l: "Quote given" }, { v: "won", l: "Job going ahead" }, { v: "lost", l: "Lost / not going ahead" }, { v: "cancelled", l: "Cancelled" }];
          var inp = function (k, l, ph) { return '<div class="f"><label>' + l + '</label><input data-k="' + k + '" maxlength="500" value="' + esc(ad[k] || "") + '" placeholder="' + esc(ph || "") + '"></div>'; };
          var photos = (x.photos || []).map(function (id, i) { return '<a class="btn small" target="_blank" rel="noopener" href="/api/admin/file/' + encodeURIComponent(id) + '">Photo ' + (i + 1) + "</a>"; }).join(" ");
          var urgent = /emergency/i.test(f["How soon"] || "");
          return '<details class="card req" data-id="' + esc(x.id) + '"><summary>' + (urgent ? '<span class="badge warn">Emergency</span> ' : "") + esc(f["Care needed"] || f["Trade"] || "Request") + " &middot; " + esc(f["Suburb"] || "") + " &middot; " + esc(f["Name"] || x.account.name || "") +
            ' <span class="small">' + esc(dt(x.created_at)) + " &middot; " + esc((stl.filter(function (o) { return o.v === x.status; })[0] || {}).l || x.status) + (ad.linked ? " &middot; " + esc(ad.linked) : "") + "</span></summary>" +
            '<p class="small">Ref ' + esc(x.id) + " &middot; account " + esc(x.account.email || "-") + "</p>" + (photos ? '<div class="row">' + photos + "</div>" : "") +
            '<div class="f"><label>Status</label><select data-k="status">' + opts(stl, x.status) + "</select></div>" +
            inp("linked", care ? "Candidate matched" : "Tradesperson linked", care ? "Name and worker ref" : "Name or business") +
            (care ? "" : inp("callout", "Their call-out fee", "e.g. R350") + inp("quote", "Their quote for the job", "e.g. R12,500")) +
            (care ? '<div class="f"><label>Placed as</label><select data-k="model">' + opts([{ v: "", l: "Not decided" }, { v: "subscription", l: "Subscription (" + Rc(CARE.subscriptionMonthly || 0) + " a month)" }, { v: "private", l: "Private placement (once-off fee)" }], ad.model || "") + "</select></div>" +
              '<p class="small">Fees for this role: initiation ' + Rc(CARE.initiationFee || 0) + ", private placement " + Rc(((CARE.placementFees || {})[{ "Full-time housekeeper": "housekeeper", "Nanny": "nanny" }[f["Care needed"]]]) || 0) + ", subscription " + Rc(CARE.subscriptionMonthly || 0) + " a month.</p>"
              : '<p class="small qfee">PhandaHands ' + (QT.feePct || 0) + "%: " + Rc(quoteFee(ad.callout)) + " on the call-out, " + Rc(quoteFee(ad.quote)) + " on the quote, <b>" + Rc(quoteFee(ad.callout) + quoteFee(ad.quote)) + " in total</b>, added to the client&#39;s bill.</p>") +
            inp("fee", care ? "Fees paid so far" : "Fee collected so far", "e.g. R399") + inp("note", "Notes", "") +
            '<p><button type="button" class="btn small save-req">Save</button> <span class="small saved" hidden>Saved</span></p>' + fieldsTable(f) + "</details>";
        };
        html += '<div class="pane" data-pane="n" hidden>' + (CAREQ.length ? CAREQ.map(reqCard).join("") : "<p>No placement requests yet. Families send them from the Nannies and housekeepers page.</p>") + "</div>";
        html += '<div class="pane" data-pane="q" hidden>' + (JOBS.length ? JOBS.map(reqCard).join("") : "<p>No quote jobs yet. Clients send them from the Get a quote page.</p>") + "</div>";
        html += '<div class="pane" data-pane="b">' + (S.bookings.length ? S.bookings.map(function (b) {
          var f = b.fields || {};
          var sel = '<select class="bst" data-id="' + esc(b.id) + '">' + opts([{ v: "new", l: "New" }, { v: "confirmed", l: "Worker confirmed" }, { v: "paid", l: "Paid" }, { v: "done", l: "Done" }, { v: "cancelled", l: "Cancelled" }], b.status) + "</select>";
          return '<details class="card"><summary>' + esc(f["Service"] || "Booking") + " &middot; " + esc(f["Name"] || b.account.name || "") + ' <span class="small">' + esc(f["Date"] || f["Start date"] || "") + " &middot; " + esc(f["Total due"] || f["Total per week"] || f["Total per 2 weeks"] || "") + " &middot; " + esc(b.status) + "</span></summary>" +
            '<p class="small">Ref ' + esc(b.id) + " &middot; sent " + esc(dt(b.created_at)) + " &middot; account " + esc(b.account.email || "-") + '</p><div class="f"><label>Status</label>' + sel + "</div>" + fieldsTable(f) + "</details>";
        }).join("") : "<p>No booking requests yet. New ones show here as well as in your Gmail.</p>") + "</div>";
        html += '<div class="pane" data-pane="w" hidden>' + (R.length ? R.map(function (r) {
          var f = r.fields || {};
          var DOC = { avatar: "Profile photo", id: "Open ID", cv: "Open CV", police: "Police clearance", firstaid: "First aid cert", cert: "Trade cert / work", bizdoc: "Company registration" };
          var docs = r.docs.map(function (x) { return '<a class="btn small" target="_blank" rel="noopener" href="/api/admin/file/' + encodeURIComponent(x.id) + '">' + esc(DOC[x.kind] || x.kind) + "</a>"; }).join(" ") || '<span class="small">No documents</span>';
          var has = function (k) { return r.docs.some(function (x) { return x.kind === k; }); };
          var hasCv = has("cv"), biz = f["Registering as"] === "Business", care = f["Care work"] === "Yes", trade = f["Trade work"] === "Yes";
          var sel = '<select data-id="' + esc(r.id) + '" class="st">' + opts([{ v: "new", l: "New" }, { v: "checking", l: "Checking" }, { v: "approved", l: "Approved" }, { v: "declined", l: "Declined" }], r.status) + "</select>";
          var ck = r.checks || {}, list = [["id", "ID checked"], ["refs", "References phoned"]];
          if (care) list.push(["police", "Police clearance checked"], ["interview", "Interviewed"]);
          if (f["Nanny work"] === "Yes") list.push(["firstaid", "First aid certificate checked"]);
          if (trade) list.push(["trade", "Trade work or certificate checked"]);
          if (biz) list.push(["business", "Business details checked"]);
          var done = list.filter(function (c) { return ck[c[0]]; }).length;
          var checksHtml = '<div class="f"><label>Checks done (' + done + " of " + list.length + ')</label><div class="checks chks" data-id="' + esc(r.id) + '">' + list.map(function (c) {
            return '<label class="chk"><input type="checkbox" value="' + c[0] + '"' + (ck[c[0]] ? " checked" : "") + "> " + esc(c[1]) + "</label>";
          }).join("") + "</div></div>";
          var tags = (biz ? '<span class="badge">Business</span> ' : "") + (care ? '<span class="badge feat">Placement</span> ' : "") + (trade ? '<span class="badge">Trade</span> ' : "");
          return '<details class="card"><summary>' + tags + esc(biz ? (f["Business name"] || "") + " (" + (f["Contact person"] || "") + ")" : f["Full name"] || r.account.name || r.id) + ' <span class="small">' + esc(f["Services"] || "") + " &middot; ID " + (has("id") ? "&#10003;" : "missing") + (care ? " &middot; police clearance " + (has("police") ? "&#10003;" : "<b>missing</b>") : " &middot; CV " + (hasCv ? "&#10003;" : "none")) + " &middot; checks " + done + "/" + list.length + " &middot; " + esc(r.status) + "</span></summary>" +
            '<p class="small">Ref ' + esc(r.id) + " &middot; sent " + esc(dt(r.created_at)) + " &middot; account " + esc(r.account.email || "no email") + "</p><div class='row'>" + docs + "</div>" +
            (care && !has("police") ? '<p class="small err">No police clearance certificate yet. Don\'t place this person with a family until you have checked one.</p>' : "") +
            checksHtml + '<div class="f"><label>Status</label>' + sel + "</div>" + fieldsTable(f) + "</details>";
        }).join("") : "<p>No worker registrations yet.</p>") + "</div>";
        html += '<div class="pane" data-pane="c" hidden>' + (S.accounts.length ? '<div class="card"><table class="tbl"><tr><th>Name</th><th>Type</th><th>Joined</th></tr>' + S.accounts.map(function (u) {
          return "<tr><td>" + esc(u.name || "-") + '<br><span class="small">' + esc(u.email || "no email") + " &middot; " + esc(u.via) + "</span></td><td>" + (u.role === "worker" ? "Worker" + (u.registered ? "" : '<br><span class="small">not registered yet</span>') : "Client" + (u.bookings ? '<br><span class="small">' + u.bookings + " booking" + (u.bookings === 1 ? "" : "s") + "</span>" : "") + (u.requests ? '<br><span class="small">' + u.requests + " care or quote request" + (u.requests === 1 ? "" : "s") + "</span>" : "")) + "</td><td>" + esc(new Date(u.created_at).toLocaleDateString("en-ZA")) + "</td></tr>";
        }).join("") + "</table></div>" : "<p>No accounts yet.</p>") + "</div>";
        html += '<div class="pane" data-pane="u" hidden></div><div class="pane" data-pane="p" hidden></div><div class="pane" data-pane="r" hidden></div><div class="pane" data-pane="m" hidden></div>';
        html += '<p class="small">Signed in as ' + esc(a.user.email) + '. <a href="#" id="adm-refresh">Refresh</a></p>';
        box.innerHTML = html;
        $$(".tab", box).forEach(function (t) {
          t.addEventListener("click", function () {
            $$(".tab", box).forEach(function (x) { x.classList.toggle("on", x === t); });
            $$(".pane", box).forEach(function (p) { p.hidden = p.getAttribute("data-pane") !== t.getAttribute("data-tab"); });
          });
        });
        $$(".st", box).forEach(function (s) { s.addEventListener("change", function () { api("/api/admin/status", { id: s.getAttribute("data-id"), status: s.value }).catch(function (e) { alert(e.message); }); }); });
        $$(".bst", box).forEach(function (s) { s.addEventListener("change", function () { api("/api/admin/booking-status", { id: s.getAttribute("data-id"), status: s.value }).catch(function (e) { alert(e.message); }); }); });
        $$(".chks", box).forEach(function (g) {
          g.addEventListener("change", function () {
            var c = {}; $$("input:checked", g).forEach(function (i) { c[i.value] = true; });
            api("/api/admin/checks", { id: g.getAttribute("data-id"), checks: c }).catch(function (e) { alert(e.message); });
          });
        });
        $$(".save-req", box).forEach(function (b) {
          b.addEventListener("click", function () {
            var card = b.closest(".req"), body = { id: card.getAttribute("data-id") };
            $$("[data-k]", card).forEach(function (el) { body[el.getAttribute("data-k")] = el.value; });
            var qf = $(".qfee", card);
            if (qf) qf.innerHTML = "PhandaHands " + (QT.feePct || 0) + "%: " + Rc(quoteFee(body.callout)) + " on the call-out, " + Rc(quoteFee(body.quote)) + " on the quote, <b>" + Rc(quoteFee(body.callout) + quoteFee(body.quote)) + " in total</b>, added to the client&#39;s bill.";
            b.disabled = true;
            api("/api/admin/request", body).then(function () { b.disabled = false; var s2 = $(".saved", card); s2.hidden = false; setTimeout(function () { s2.hidden = true; }, 2500); })
              .catch(function (e) { b.disabled = false; alert(e.message); });
          });
        });
        $("#adm-refresh").addEventListener("click", function (e) { e.preventDefault(); location.reload(); });
        if (window.PHDash) window.PHDash.admin(box, a);
      }).catch(function () { box.innerHTML = '<p class="err">Could not load the dashboard. Please refresh.</p>'; });
    });
  }
  /* Signed-out visitors who tap a booking link go to sign-in first, then back to the same booking. */
  function gateBookingLinks() {
    document.addEventListener("click", function (e) {
      var a = e.target.closest ? e.target.closest('a[href]') : null; if (!a) return;
      var u; try { u = new URL(a.getAttribute("href"), location.href); } catch (x) { return; }
      if (u.origin !== location.origin || (u.pathname !== "/book.html" && u.pathname !== "/book")) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      AUTH.then(function (s) { location.href = s.on && !s.user ? signinUrl("client", u.pathname + u.search) : u.pathname + u.search; });
    });
  }

  /* ---------- layout ---------- */
  function header() {
    var h = $("#hdr"); if (!h) return;
    h.innerHTML = '<div class="wrap nav"><a class="logo" href="/"><img src="/logo.svg?v=3" alt="" width="34" height="34">Phanda<span>Hands</span></a>' +
      '<button class="menu" aria-label="Menu" type="button">Menu</button><nav>' +
      '<a href="/workers.html">Find a worker</a><a href="/care.html">Nannies &amp; housekeepers</a><a href="/quote.html">Get a quote</a><a href="/join.html">Become a worker</a>' +
      '<a href="/plus.html">Plus</a><a href="/business.html">For business</a>' +
      '<a href="/pricing.html">Pricing</a><a href="/faq.html">FAQ</a><a href="/signin-client.html" id="nav-acc" class="nav-acc" hidden>Sign in</a></nav></div>';
    $(".menu", h).addEventListener("click", function () { document.body.classList.toggle("open"); });
    AUTH.then(function (a) {
      var l = $("#nav-acc"); if (!l || !a.on) return;
      if (a.user) { l.textContent = "My dashboard"; l.href = "/account.html"; }
      else l.href = signinUrl(document.body.getAttribute("data-page") === "join" ? "worker" : "client", document.body.getAttribute("data-page") === "join" ? "/join.html" : "/account.html");
      l.hidden = false;
    });
  }
  function footer() {
    var f = $("#ftr"); if (!f) return;
    var areas = (C.areaPages || []).map(function (a) { return '<a href="/' + a.slug + '.html">' + esc(a.label) + "</a>"; }).join("");
    f.innerHTML = '<div class="wrap fgrid"><div><div class="logo"><img src="/logo.svg?v=3" alt="" width="34" height="34">Phanda<span>Hands</span></div><p>Trusted hands, found in minutes.</p>' +
      '<p class="small">PhandaHands is a matching platform. We are not an employer or labour broker. Workers are independent. Clients pay a once-off fee to unlock a worker&#39;s contact details and agree the work with them directly.</p>' +
      '<p>' + (WA_ON ? '<a href="https://wa.me/' + C.whatsapp + '">WhatsApp ' + esc(C.whatsappDisplay) + '</a><br>' : "") + '<a href="mailto:' + esc(C.email) + '">' + esc(C.email) + "</a></p></div>" +
      '<div><h4>PhandaHands</h4><a href="/about.html">About</a><a href="/pricing.html">Pricing &amp; fees</a><a href="/faq.html">FAQ</a><a href="/contact.html">Contact</a><a href="/plus.html">PhandaHands Plus</a><a href="/business.html">For business</a><a href="/care.html">Nannies and housekeepers</a><a href="/placement-terms.html">Placement terms</a><a href="/quote.html">Plumbers, carpenters and builders</a></div>' +
      '<div><h4>Legal</h4><a href="/terms.html">Terms of use</a><a href="/worker-terms.html">Worker terms</a><a href="/privacy.html">Privacy (POPIA)</a><a href="/cancellation.html">Cancellation policy</a></div>' +
      '<div><h4>Areas</h4>' + areas + "</div></div>" +
      '<div class="wrap small copy">&copy; ' + new Date().getFullYear() + " PhandaHands. KwaZulu-Natal, South Africa.</div>";
  }
  function fillConfig() {
    $$("[data-c]").forEach(function (el) {
      var v = get(el.getAttribute("data-c"));
      if (v == null) return;
      el.textContent = el.getAttribute("data-fmt") === "r" ? R(v) : v;
    });
    $$("[data-wa]").forEach(function (a) {
      if (WA_ON) a.href = waUrl(a.getAttribute("data-wa") || "Hi PhandaHands");
      else { a.href = "mailto:" + C.email; if (/whatsapp/i.test(a.textContent)) a.textContent = "Email us"; }
    });
    if (!WA_ON) $$('[data-c="whatsappDisplay"]').forEach(function (el) { var c = el.closest(".card"); if (c) c.hidden = true; });
    $$("[data-price]").forEach(function (el) {
      var a = el.getAttribute("data-price").split(":"); el.textContent = R(visitPrice(a[0], parseFloat(a[1])));
    });
    var pt = $("#price-table");
    if (pt) pt.innerHTML = "<tr><th>Service</th><th>4 hours</th><th>8 hours</th><th>Each extra hour</th></tr>" + (C.services || []).filter(bookable).map(function (s) {
      return "<tr><td>" + esc(s.label) + (s.businessOnly ? ' <span class="small">(business)</span>' : "") + "</td><td>" + R(visitPrice(s.id, 4)) + "</td><td>" + R(visitPrice(s.id, 8)) + "</td><td>" + R(s.price[1]) + "</td></tr>";
    }).join("");
    var st = $("#size-table");
    if (st) st.innerHTML = "<tr><th>Home size</th><th>Suggested time</th><th>Price</th></tr>" + (C.homeSizes || []).map(function (h) {
      return "<tr><td>" + esc(h.label) + "</td><td>" + hrs(h.hours) + "</td><td>" + R(visitPrice("cleaning", h.hours)) + "</td></tr>";
    }).join("");
    var wd = $("#weekly-discounts");
    if (wd) wd.innerHTML = "<li><b>1-2 days a week:</b> no service fee</li>" + (P.weeklyDiscounts || []).map(function (d, i, a) {
      var nx = a[i + 1]; return "<li><b>" + d.minDays + (nx ? "-" + (nx.minDays - 1) : "+") + " days a week:</b> " + d.pct + "% off, and no service fee</li>";
    }).join("");

  }

  /* ---------- workers ---------- */
  function avatar(w, big) {
    var s = big ? 120 : 72;
    return w.photo ? '<img class="av" src="' + esc(w.photo) + '" alt="' + esc(w.firstName) + '" width="' + s + '" height="' + s + '" loading="lazy">'
      : '<span class="av" style="width:' + s + "px;height:" + s + 'px">' + esc(w.firstName.charAt(0)) + "</span>";
  }
  function badges(w) {
    return '<div class="badges">' + (w.verifiedId ? '<span class="badge ok">ID checked</span>' : "") +
      (w.verifiedRefs ? '<span class="badge ok">References checked</span>' : "") +
      (w.verifiedPolice ? '<span class="badge ok">Police clearance checked</span>' : "") +
      (w.firstAid ? '<span class="badge ok">First aid</span>' : "") +
      (w.business ? '<span class="badge">Business</span>' : "") +
      (w.featured ? '<span class="badge feat">Featured</span>' : "") +
      (isFive(w) ? '<span class="badge five">5-star &middot; Plus</span>' : "") +
      (w.sample ? '<span class="badge warn">SAMPLE</span>' : "") + "</div>";
  }
  function stars(w) {
    if (w.fromSite) return w.reviewCount ? '<span class="stars">&#9733; ' + Number(w.rating || 0).toFixed(1) + "</span> &middot; " + w.reviewCount + " review" + (w.reviewCount === 1 ? "" : "s") : '<span class="badge">New on PhandaHands</span>';
    return '<span class="stars">&#9733; ' + Number(w.rating || 0).toFixed(1) + "</span> &middot; " + (w.jobs || 0) + " PhandaHands jobs";
  }
  var pick = {}; // the area and service the client chose on Request a worker
  function card(w) {
    return '<article class="card worker">' +
      '<div class="wtop">' + avatar(w) + "<div><h3>" + esc(w.firstName) + "</h3><div class='small'>" + stars(w) + "</div>" +
      "</div></div>" + badges(w) +
      '<p class="small"><b>Services:</b> ' + esc(w.services.map(svcLabel).join(", ")) + ((w.skills || []).length ? "<br><b>Skills:</b> " + esc(w.skills.join(", ")) : "") + "<br><b>Areas:</b> " + esc(w.areas.join(", ")) +
      "<br><b>Experience:</b> " + esc(w.experienceYears) + " yrs &middot; <b>Languages:</b> " + esc(w.languages.join(", ")) + "</p>" +
      "<p>" + esc(w.bio) + "</p>" +
      '<div class="row">' + (wantsContact(w) ? '<a class="btn" href="/worker.html?id=' + encodeURIComponent(w.id) + (pick.area ? "&area=" + encodeURIComponent(pick.area) : "") + (pick.service ? "&service=" + encodeURIComponent(pick.service) : "") + '#unlock">Request this worker</a>'
        : '<a class="btn" href="' + requestHref(w) + '">' + (isCare(w) ? "Request " + esc(w.firstName) : isTrade(w) ? "Get a quote" : "Request this worker") + "</a>") +
      '<a class="btn ghost" href="/worker.html?id=' + encodeURIComponent(w.id) + '">View profile</a></div></article>';
  }
  function isCare(w) { return w.services.some(function (id) { var s = svc(id); return s && s.care; }); }
  function isTrade(w) { return w.services.every(function (id) { var s = svc(id); return s && s.trade; }); }
  function requestHref(w) {
    if (isCare(w)) return "/care.html?worker=" + encodeURIComponent(w.id);
    if (isTrade(w)) return "/quote.html?worker=" + encodeURIComponent(w.id) + "&trade=" + encodeURIComponent(w.services[0]);
    return "/book.html?worker=" + encodeURIComponent(w.id);
  }
  function sortWorkers(list) {
    return list.slice().sort(function (a, b) {
      return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (b.rating || 0) - (a.rating || 0) || (b.jobs || 0) - (a.jobs || 0);
    });
  }
  /* Request a worker: sign up, select area, choose service, choose worker (then pay on their profile). */
  function initWorkers() {
    var f = $("#filters"), out = $("#results"), gate = $("#w-gate");
    $("#f-service").innerHTML = opts((C.services || []).filter(function (s) { return !s.businessOnly; }).map(function (s) { return { v: s.id, l: s.label }; }), qs("service"), "Choose a service");
    $("#f-area").innerHTML = opts(allSuburbs(), qs("area"), "Choose your area");
    $("#f-day").innerHTML = opts(DAYS, "", "Any day");
    if (qs("q")) $("#f-q").value = qs("q");
    if (qs("five")) $("#f-five").checked = true;
    AUTH.then(function (a) {
      if (a.on && !a.user) {
        var back = "/workers.html" + location.search;
        gate.innerHTML = '<div class="card hl"><h2>Step 1: sign up</h2><p>Create your free account to request a worker. It takes less than a minute, and we bring you straight back here.</p>' +
          '<a class="btn big" href="' + signinUrl("client", back) + '">Sign up or sign in</a></div>';
        return;
      }
      f.hidden = false; run();
    });
    function run() {
      var s = $("#f-service").value, a = $("#f-area").value, d = $("#f-day").value, q = $("#f-q").value.trim().toLowerCase();
      pick = { area: a, service: s };
      var u = new URL(location.href); ["area", "service"].forEach(function (k) { if (pick[k]) u.searchParams.set(k, pick[k]); else u.searchParams.delete(k); }); history.replaceState(null, "", u.pathname + u.search);
      if (!a || !s) { $("#count").textContent = ""; out.innerHTML = '<div class="card"><p>' + (!a ? "Choose your area" : "Now choose a service") + " to see the workers who can help you.</p></div>"; return; }
      loadWorkers().then(function (all) {
        var list = sortWorkers(all.filter(function (w) {
          var hay = [w.firstName, w.bio, w.services.map(svcLabel).join(" "), (w.skills || []).join(" "), (w.languages || []).join(" ")].join(" ").toLowerCase();
          return w.services.indexOf(s) > -1 && (w.areas.indexOf(a) > -1 || w.areas.indexOf(regionOf(a)) > -1) &&
            (!q || q.split(/\s+/).every(function (t) { return hay.indexOf(t) > -1; })) &&
            (!$("#f-five").checked || isFive(w)) && (!d || (w.days || []).indexOf(d) > -1);
        }));
        $("#count").textContent = list.length + (list.length === 1 ? " worker" : " workers") + " for " + svcLabel(s) + " in " + a;
        out.innerHTML = list.length ? list.map(card).join("") :
          '<div class="card"><p>No one for ' + esc(svcLabel(s)) + " in " + esc(a) + ' yet. Tell us what you need and we will find someone.</p><a class="btn" href="/account.html?tab=messages">Message the PhandaHands team</a></div>';
      }).catch(function () { out.innerHTML = '<p class="card">Could not load workers. Please refresh.</p>'; });
    }
    f.addEventListener("input", run); f.addEventListener("change", run);
  }
  function initProfile() {
    var id = qs("id"), box = $("#profile");
    loadWorkers().then(function (all) {
      var w = all.filter(function (x) { return x.id === id; })[0];
      if (!w) { box.innerHTML = '<p>Worker not found. <a href="/workers.html">See all workers</a></p>'; return; }
      document.title = w.firstName + " | PhandaHands";
      var rev = (w.reviews || []).map(function (r) {
        return '<div class="review"><div class="stars">' + new Array((r.stars || 5) + 1).join("&#9733;") + "</div><p>" + esc(r.text) + '</p><div class="small">' + esc(r.name) + ", " + esc(r.date) + "</div></div>";
      }).join("") || "<p class='small'>No reviews yet. Reviews come only from PhandaHands bookings.</p>";
      box.innerHTML = '<div class="card"><div class="wtop">' + avatar(w, true) + "<div><h1>" + esc(w.firstName) + "</h1><div>" + stars(w) + "</div></div></div>" + badges(w) +
        "<p>" + esc(w.bio) + '</p><table class="tbl"><tr><td>Services</td><td>' + esc(w.services.map(svcLabel).join(", ")) + "</td></tr>" + ((w.skills || []).length ? "<tr><td>Skills</td><td>" + esc(w.skills.join(", ")) + "</td></tr>" : "") + "<tr><td>Areas</td><td>" + esc(w.areas.join(", ")) +
        "</td></tr><tr><td>Experience</td><td>" + esc(w.experienceYears) + " years</td></tr><tr><td>Languages</td><td>" + esc(w.languages.join(", ")) +
        "</td></tr><tr><td>Available</td><td>" + esc((w.days || []).join(", ")) + "</td></tr></table>" +
        (wantsContact(w) ? '<div id="unlock" class="unlock"></div>'
          : '<a class="btn big" href="' + requestHref(w) + '">' + (isTrade(w) && !isCare(w) ? "Get a quote from " : "Request ") + esc(w.firstName) + "</a>") + "</div>" +
        '<div class="card"><h2>Reviews</h2>' + rev + "</div>";
      if (wantsContact(w)) unlockBox($("#unlock"), w);
    });
  }
  /* The R50 contact unlock on a worker's profile. Payment runs through Payfast; the contact details come from the server only once paid. */
  function unlockBox(el, w) {
    var feeTxt = R(unlockFee()), st = qs("unlock");
    var note = st === "paid" ? '<p class="ok">Payment received. Here are ' + esc(w.firstName) + "&#39;s details.</p>"
      : st === "pending" ? '<p class="small">Your payment is still being confirmed by the bank. Refresh this page in a minute.</p>'
      : st === "failed" ? '<p class="err">The payment didn&#39;t go through. You can try again.</p>' : "";
    AUTH.then(function (a) {
      var pitch = "<h2>Request " + esc(w.firstName) + "</h2><p>Pay a once-off <b>" + feeTxt + "</b> and we send you " + esc(w.firstName) + "&#39;s name and phone number straight away, and let " + esc(w.firstName) + " know to expect your call. You agree the days, the hours and the pay directly.</p>";
      if (a.on && !a.user) {
        el.innerHTML = pitch + '<a class="btn big" href="' + signinUrl("client", "/worker.html?id=" + encodeURIComponent(w.id) + "#unlock") + '">Sign in to request ' + esc(w.firstName) + "</a>";
        return;
      }
      if (!a.on) { el.innerHTML = pitch + '<p class="small">Requests open soon.</p>'; return; }
      if (!w.unlockable) { el.innerHTML = "<h2>Request " + esc(w.firstName) + "</h2><p>We&#39;re still adding " + esc(w.firstName) + "&#39;s contact number. Please message the PhandaHands team and we&#39;ll put you in touch.</p><a class=\"btn big\" href=\"/account.html?tab=messages\">Message the PhandaHands team</a>"; return; }
      fetch("/api/unlock/contact?worker=" + encodeURIComponent(w.id), { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
        if (j.ok && j.unlocked) {
          var c = j.contact || {}, tel = phone(c.phone || ""), wa = tel.replace(/[^0-9]/g, "");
          el.innerHTML = note.replace(/<p class="(small|err)">.*<\/p>/, "") + '<div class="card guarantee"><h2>' + esc(c.name || w.firstName) + "</h2>" +
            (c.phone ? '<p><b>Phone:</b> <a href="tel:' + esc(tel) + '">' + esc(c.phone) + '</a></p><div class="row"><a class="btn" href="https://wa.me/' + esc(wa) + "?text=" + encodeURIComponent("Hi " + w.firstName + ", I found you on PhandaHands.") + '">WhatsApp ' + esc(w.firstName) + "</a>" : '<div class="row">') +
            '<a class="btn ghost" href="/account.html?tab=messages&worker=' + encodeURIComponent(w.id) + '">Message on PhandaHands</a></div>' +
            (c.email ? '<p class="small"><b>Email:</b> <a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a></p>" : "") +
            '<p class="small">After the work, please <a href="/account.html?tab=review">leave a review</a>. If you hire ' + esc(w.firstName) + ' full time, mark it on <a href="/account.html?tab=hired">your dashboard</a>.</p></div>';
          return;
        }
        var free = j.plus && j.fiveStar, goTxt = free ? "Request " + w.firstName + " free with Plus" : "Request " + w.firstName + ": " + feeTxt;
        if (st === "pending" && (el._polled = (el._polled || 0) + 1) <= 10) { el.innerHTML = note; setTimeout(function () { unlockBox(el, w); }, 3000); return; }
        var myAreas = w.areas.filter(function (x) { return allSuburbs().indexOf(x) > -1; });
        (C.regions || []).forEach(function (r) { if (w.areas.indexOf(r.name) > -1) r.suburbs.forEach(function (x) { if (myAreas.indexOf(x) < 0) myAreas.push(x); }); });
        var form = '<div class="two-col"><div class="f"><label for="ul-area">Your area</label><select id="ul-area">' + opts(myAreas, qs("area") || "", "Choose your area") + '</select></div>' +
          '<div class="f"><label for="ul-svc">Service</label><select id="ul-svc">' + opts(w.services.map(function (x) { return { v: x, l: svcLabel(x) }; }), qs("service") || (w.services.length === 1 ? w.services[0] : ""), "Choose a service") + "</select></div></div>" +
          '<div class="f"><label for="ul-phone">Your phone number</label><input id="ul-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="082 123 4567"><p class="small">We tell ' + esc(w.firstName) + " to expect your call from this number.</p></div>";
        el.innerHTML = (st === "pending" ? "" : note) + pitch + form + '<p class="err" id="ul-err" hidden></p><button class="btn big" type="button" id="ul-go">' + goTxt + '</button>' +
          (free ? '<p class="small">' + esc(w.firstName) + " is a 5-star worker, so your PhandaHands Plus covers this unlock.</p>"
            : (j.fiveStar ? '<p class="small"><b>' + esc(w.firstName) + ' is a 5-star worker.</b> With <a href="/plus.html">PhandaHands Plus</a> (' + R(j.plusFee || plusFee()) + " a month) you request 5-star workers with one tap and no fee.</p>" : "") +
              '<p class="small">Pay by card, instant EFT or Google Pay through Payfast. Once-off, for this worker only. See <a href="/terms.html#unlock">how unlocking works</a>.</p>');
        $("#ul-go").addEventListener("click", function () {
          var ar = $("#ul-area").value, sv = $("#ul-svc").value, ph = $("#ul-phone").value.trim();
          if (!ar || !sv) { alertBox("#ul-err", "Please choose your area and the service you need."); return; }
          if (ph.replace(/[^0-9]/g, "").length < 9) { alertBox("#ul-err", "Please enter your phone number, so " + w.firstName + " knows it's you when you call."); return; }
          var b = $("#ul-go"); b.disabled = true; b.textContent = free ? "Requesting..." : "Opening secure payment...";
          api("/api/unlock/start", { worker: w.id, area: ar, service: svcLabel(sv), phone: phone(ph) }).then(function (r) {
            if (r.paid) location.replace("/worker.html?id=" + encodeURIComponent(w.id) + "&unlock=paid#unlock");
            else goPay(r);
          }).catch(function (e) { b.disabled = false; b.textContent = goTxt; alertBox("#ul-err", e.message); });
        });
      }).catch(function () { el.innerHTML = pitch + '<p class="err">Could not load this. Please refresh.</p>'; });
      if (location.hash === "#unlock") setTimeout(function () { el.scrollIntoView({ block: "center" }); }, 50);
    });
  }

  /* ---------- booking ---------- */
  function initBook() {
    var form = $("#book"), wid = qs("worker") || qs("invite"), invite = qs("invite"), worker = null, manual = false;
    var minH = P.minHours || 3, maxH = P.maxHours || 10;
    $("#b-suburb").innerHTML = opts(allSuburbs(), "", "Choose suburb");
    $("#b-size").innerHTML = opts((C.homeSizes || []).map(function (h) { return { v: h.id, l: h.label }; }), "small");
    $("#b-extras").innerHTML = checks("extras", (C.extras || []).map(function (x) { return { v: x.id, l: x.label }; }));
    $("#b-days").innerHTML = checks("bdays", DAYS);
    function setServices(list) { $("#b-service").innerHTML = opts(list.map(function (s) { return { v: s.id, l: s.label }; }), qs("service") || "", "Choose service"); }
    setServices((C.services || []).filter(function (s) { return bookable(s) && !s.businessOnly; }));
    if (qs("ref")) $("#b-ref").value = qs("ref");
    function suggested() {
      var s = svc($("#b-service").value); if (!s) return 4;
      if (!s.home) return s.hours || 4;
      var h = ((C.homeSizes || []).filter(function (x) { return x.id === $("#b-size").value; })[0] || { hours: 4 }).hours;
      checked(form, "extras").forEach(function (id) { var x = (C.extras || []).filter(function (e) { return e.id === id; })[0]; if (x) h += x.hours; });
      return h;
    }
    function hours() { return parseFloat($("#b-hours").value) || suggested(); }
    function setHours(h) { h = Math.max(minH, Math.min(maxH, Math.round(h * 2) / 2)); $("#b-hours").value = h; $("#b-hours-show").textContent = h; }
    $("#b-less").addEventListener("click", function () { manual = true; setHours(hours() - 0.5); estimate(); });
    $("#b-more").addEventListener("click", function () { manual = true; setHours(hours() + 0.5); estimate(); });
    ["#b-service", "#b-size"].forEach(function (id) { $(id).addEventListener("change", function () { manual = false; }); });
    $("#b-extras").addEventListener("change", function () { manual = false; });
    function estimate() {
      var s = svc($("#b-service").value), rec = $("#b-recurring").value, once = rec === "none";
      $("#b-home").hidden = !(s && s.home);
      $("#b-days-f").hidden = once;
      $("#b-date-l").textContent = once ? "Date" : "Start date";
      if (!manual) setHours(suggested());
      var h = hours();
      $$('#b-days input[name="bdays"]').forEach(function (i) { i.parentNode.lastChild.textContent = " " + i.value + (s ? " (" + R(visitPrice(s.id, h, i.value)) + ")" : ""); });
      if (!s) { $("#est").innerHTML = '<span class="small">Choose a service to see your price.</span>'; return { fixed: 0 }; }
      var tpd = $("#b-transport") && $("#b-transport").checked ? (C.transport ? C.transport.perDay : 0) : 0;
      var lines = [], total, out = { hours: h };
      if (once) {
        var day = dayOf($("#b-date").value), price = visitPrice(s.id, h, day), fee = invite ? 0 : P.serviceFee;
        var wk = (P.weekend || {})[day];
        lines.push(["Booking price", hrs(h) + (wk ? ", " + day + " +" + R(wk) : ""), R(price)]);
        lines.push(["Service fee", invite ? "first booking free, invited by your worker" : "once-off bookings only", R(fee)]);
        if (tpd) lines.push(["Transport sponsorship", "paid in full to your worker", R(tpd)]);
        total = price + fee + tpd;
        lines.push(["<b>Total due</b>", "", "<b>" + R(total) + "</b>"]);
        out.breakdown = "Booking price " + R(price) + " (" + hrs(h) + (wk ? ", weekend +" + R(wk) : "") + "), service fee " + R(fee) + (tpd ? ", transport " + R(tpd) : "");
      } else {
        var days = checked(form, "bdays"), sub = days.reduce(function (a, d) { return a + visitPrice(s.id, h, d); }, 0);
        var pct = weeklyPct(days.length), disc = Math.round(sub * pct / 100), tr = tpd * days.length;
        var per = rec === "weekly" ? "week" : "2 weeks";
        if (!days.length) { $("#est").innerHTML = '<span class="small">Choose the days you want your worker.</span>'; return { fixed: 0 }; }
        lines.push(["Booking price", days.length + (days.length === 1 ? " day" : " days") + " x " + hrs(h) + " (" + days.join(", ") + ")", R(sub)]);
        if (disc) lines.push(["Multi-day discount", pct + "% off", "-" + R(disc)]);
        lines.push(["Service fee", "none on regular bookings", R(0)]);
        if (tr) lines.push(["Transport sponsorship", "paid in full to your worker", R(tr)]);
        total = sub - disc + tr;
        lines.push(["<b>Total per " + per + "</b>", "", "<b>" + R(total) + "</b>"]);
        out.breakdown = "Booking price " + R(sub) + " (" + days.length + " days x " + hrs(h) + ")" + (disc ? ", " + pct + "% multi-day discount -" + R(disc) : "") + ", no service fee" + (tr ? ", transport " + R(tr) : "") + ", total per " + per;
      }
      $("#est").innerHTML = '<div class="card">' + lines.map(function (l) {
        return '<div class="eline"><span>' + l[0] + (l[1] ? ' <span class="small">(' + esc(l[1]) + ")</span>" : "") + "</span><b>" + l[2] + "</b></div>";
      }).join("") + '<p class="small">One flat price set by PhandaHands. You pay PhandaHands and we pay your worker, so no cash is needed. Weekly bookings are held in escrow and released to your worker as the work is done. Plus members pay no service fee on up to ' + C.plus.includedBookings + " once-off bookings a month. Every " + C.loyaltyEvery + "th service fee is free.</p></div>";
      out.fixed = total; out.days = once ? [] : checked(form, "bdays");
      return out;
    }
    form.addEventListener("input", estimate); form.addEventListener("change", estimate);
    var workerReady = Promise.resolve();
    if (wid) {
      workerReady = loadWorkers().then(function (all) {
        worker = all.filter(function (x) { return x.id === wid; })[0];
        if (worker) {
          $("#b-worker").innerHTML = '<div class="card wsel">' + avatar(worker) + "<div><b>" + esc(worker.firstName) + "</b><br>" + stars(worker) +
            (invite ? '<br><span class="badge ok">Invited by ' + esc(worker.firstName) + ": first service fee free</span>" : "") + "</div></div>";
          setServices((C.services || []).filter(function (s) { return worker.services.indexOf(s.id) > -1 && bookable(s) && !s.businessOnly; }));
          if (worker.services.length === 1) $("#b-service").value = worker.services[0];
        }
        estimate();
      });
    }
    estimate();
    var DRAFT = "ph_book_draft";
    function saveDraft() {
      var d = { url: here(), v: {}, c: {} };
      $$("input, select, textarea", form).forEach(function (el) {
        if (!el.id && !el.name) return;
        if (el.type === "checkbox") { if (el.name) d.c[el.name + "|" + el.value] = el.checked; else d.v[el.id] = el.checked; }
        else if (el.id && el.type !== "hidden" || el.id === "b-hours") d.v[el.id] = el.value;
      });
      d.manual = manual;
      try { sessionStorage.setItem(DRAFT, JSON.stringify(d)); } catch (x) {}
    }
    function restoreDraft() {
      var d; try { d = JSON.parse(sessionStorage.getItem(DRAFT) || "null"); } catch (x) { d = null; }
      if (!d || d.url !== here()) return false;
      sessionStorage.removeItem(DRAFT);
      Object.keys(d.v).forEach(function (id) { var el = document.getElementById(id); if (!el) return; if (el.type === "checkbox") el.checked = d.v[id]; else el.value = d.v[id]; });
      $$('input[type="checkbox"][name]', form).forEach(function (el) { var k = el.name + "|" + el.value; if (k in d.c) el.checked = d.c[k]; });
      manual = !!d.manual; if (manual && d.v["b-hours"]) setHours(parseFloat(d.v["b-hours"]));
      estimate();
      return true;
    }
    var authState = { on: false, user: null };
    AUTH.then(function (a) {
      authState = a;
      var restore = function () {
        var back = restoreDraft();
        if (a.user) {
          if (a.user.name && !$("#b-name").value) $("#b-name").value = a.user.name;
          if (a.user.email && !$("#b-email").value) $("#b-email").value = a.user.email;
        }
        if (back && a.user) $("#b-worker").insertAdjacentHTML("afterend", '<p class="card guarantee" role="status">You are signed in. Check your details below and press <b>Send request</b>.</p>');
      };
      workerReady.then(restore, restore);
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (authState.on && !authState.user) { saveDraft(); location.href = signinUrl("client", here()); return; }
      var est = estimate(), rec = $("#b-recurring"), sv = svc($("#b-service").value);
      if (!est.fixed) { alertBox("#b-err", rec.value === "none" ? "Please choose a service." : "Please choose at least one day."); return; }
      var name = $("#b-name").value.trim(), ph = phone($("#b-phone").value), once = rec.value === "none";
      var bref = bookingRef();
      var fields = [
        ["Booking reference", bref],
        ["Worker", worker ? worker.firstName + " (" + worker.id + ")" : "Please match me"],
        ["Service", svcLabel($("#b-service").value)],
        ["Home size", sv && sv.home ? $("#b-size").options[$("#b-size").selectedIndex].text : ""],
        ["Pets", sv && sv.home ? $("#b-pets").value : ""],
        ["Extra tasks", sv && sv.home ? checked(form, "extras").map(function (id) { return ((C.extras || []).filter(function (x) { return x.id === id; })[0] || {}).label || id; }).join(", ") : ""],
        ["Hours per visit", est.hours],
        ["How often", rec.options[rec.selectedIndex].text],
        [once ? "Date" : "Start date", ddmmyyyy($("#b-date").value) + (once ? " (" + dayOf($("#b-date").value) + ")" : "")],
        ["Days", once ? "" : est.days.join(", ")],
        ["Start time", $("#b-time").value],
        ["Suburb", $("#b-suburb").value],
        ["Street address", $("#b-address").value.trim()],
        ["Transport sponsorship", $("#b-transport").checked ? "Yes" : "No"],
        ["Notes for worker", $("#b-notes").value.trim()],
        ["Name", name],
        ["Phone (WhatsApp)", ph],
        ["Email", $("#b-email").value.trim()],
        ["Referral code", $("#b-ref").value.trim()]];
      if (invite) fields.push(["Invited by worker", invite + " (first service fee free)"]);
      fields.push(["Price breakdown", est.breakdown], [once ? "Total due" : "Total per " + (rec.value === "weekly" ? "week" : "2 weeks"), R(est.fixed)]);
      if (worker) fields.push(["Rebook link", C.siteUrl + "/book.html?worker=" + encodeURIComponent(worker.id)]);
      var em = $("#b-email").value.trim(); if (em) fields.push(["replyto", em]);
      var d0 = { type: "booking", bookRef: bref, amount: est.fixed, per: once ? "" : (rec.value === "weekly" ? "week" : "2 weeks"), phone: ph, worker: worker ? worker.id : "", workerName: worker ? worker.firstName : "", name: name, ref: refCode(name, ph) };
      var mail = function () { sendEmail(form, "New Client Booking Request - PhandaHands", fields, "#b-err", function () { showThanks(form, d0); }); };
      if (authState.on && authState.user) {
        var obj = {}; fields.forEach(function (f) { obj[f[0]] = f[1]; });
        api("/api/worker/booking", { fields: obj }).then(mail, mail);
      } else mail();
    });
  }

  /* ---------- thank you ---------- */
  function initThanks() {
    var d = {}; try { d = JSON.parse(sessionStorage.getItem("ph_last") || "{}"); } catch (e) {}
    $("#thanks").innerHTML = thanksHtml(d, false);
  }
  function thanksHtml(d, inline) {
    var html = "";
    var resend = !inline && d.msg ? '<p><a class="btn ghost" href="' + waUrl(d.msg) + '" target="_blank" rel="noopener">WhatsApp didn’t open? Tap to send</a></p>' : "";
    if (d.type === "join") {
      html = "<h1>Thanks, " + esc(d.name || "") + "!</h1><p>Your registration has been sent to us" + (inline ? "." : " on WhatsApp.") + "</p>" +
        "<ol><li>" + (WA_ON ? "<b>Send us a clear photo of yourself on WhatsApp</b> to " + esc(C.whatsappDisplay) + " for your profile." : "<b>We will contact you on WhatsApp</b> to collect a photo of you for your profile.") + "</li><li>We check your ID and call your two references." + (d.care ? " For long-term placements we also check your police clearance certificate and invite you to a short interview." : "") + "</li><li>Once approved, your profile goes live and clients can request you.</li></ol>" +
        '<p class="small">Tip: invite your existing clients. Their first service fee is free and the jobs count toward your ranking. Your invite link will be shared once you are approved.</p>' + resend;
    } else if (d.type === "care") {
      var fee = CARE.initiationFee || 0;
      html = "<h1>Request sent" + (d.name ? ", " + esc(d.name) : "") + "</h1><p>Your reference: <b>" + esc(d.reqRef || "") + "</b></p>" +
        "<ol><li><b>Pay the " + R(fee) + " initiation fee</b> to start the search. It covers finding and vetting candidates and is not refundable.</li><li>We shortlist vetted candidates and send them to you on WhatsApp.</li><li>You interview them and choose, then pick a subscription or a private placement.</li></ol>" +
        (fee ? '<p><a class="btn big" href="' + payUrl(d.reqRef, fee, d.fullName, d.phone) + '">Pay ' + R(fee) + " now with Ozow</a></p>" : "") +
        "<p class='small'>You can see the status on <a href='/account.html'>My account</a>. <a href='/placement-terms.html'>Placement and Subscription Terms</a></p>";
    } else if (d.type === "quote") {
      html = "<h1>Job sent" + (d.name ? ", " + esc(d.name) : "") + "</h1><p>Your reference: <b>" + esc(d.reqRef || "") + "</b></p><ol><li>We find a vetted tradesperson in your area" + (d.urgent ? ", as fast as we can" : "") + ".</li><li>We send you who it is and their call-out fee on WhatsApp, with our " + (QT.feePct || 0) + "% added. Nothing is passed on until you agree.</li><li>They come out, see the job and give you a quote. If you go ahead, we add " + (QT.feePct || 0) + "% to the quote.</li></ol><p class='small'>You can see the status on <a href='/account.html'>My account</a>.</p>";
    } else if (d.type === "business") {
      html = "<h1>Quote request sent</h1><p>We will reply within " + C.confirmHours + " working hours with available workers and a quote.</p>" + resend;
    } else {
      html = "<h1>Request sent" + (d.name ? ", " + esc(d.name) : "") + "!</h1><p>Here is what happens next:</p>" +
        "<ol><li>We confirm your worker’s availability on WhatsApp (usually within " + C.confirmHours + " hours).</li>" +
        "<li>You make one payment to PhandaHands online with Ozow instant EFT to lock in your booking. No cash needed.</li>" +
        "<li>We introduce you to your worker.</li><li>We pay your worker. You leave a review.</li></ol>" +
        (d.bookRef ? '<div class="card"><p><b>Your booking reference: ' + esc(d.bookRef) + "</b></p>" +
          (d.amount ? "<p>Total" + (d.per ? " for your first " + d.per : "") + ": <b>" + R(d.amount) + '</b>. You can pay now to lock in your booking. If your worker is not available, we will refund you in full.</p><p><a class="btn" href="' + payUrl(d.bookRef, d.amount, d.name, d.phone) + '">Pay ' + R(d.amount) + " now with Ozow</a></p>"
            : "<p>Once we confirm your worker we will send you the final amount and a link to pay securely with Ozow.</p>") + "</div>" : "") + resend +
        (d.worker ? '<p><a class="btn big" href="/book.html?worker=' + encodeURIComponent(d.worker) + '">Book ' + esc(d.workerName) + " again</a></p>" : "") +
        (d.ref ? '<div class="card hl"><b>Your referral code: ' + esc(d.ref) + "</b><p class='small'>Share it. When a friend books with it, you both get " + R(C.referral.customerDiscount) + ' off your next booking.</p><a class="btn small" href="https://wa.me/?text=' +
          encodeURIComponent("I use PhandaHands to book trusted workers. Use my code " + d.ref + " for R" + C.referral.customerDiscount + " off: " + C.siteUrl + "/book.html?ref=" + d.ref) + '" target="_blank" rel="noopener">Share on WhatsApp</a></div>' : "");
    }
    return html;
  }

  /* ---------- join ---------- */
  function initJoin() {
    var form = $("#join"), gate = $("#j-gate"), uploaded = {}, authOn = false;
    AUTH.then(function (a) {
      authOn = a.on;
      if (a.on && !a.user) {
        gate.innerHTML = '<div class="card guarantee"><h3>Step 1: sign in</h3><p>Create your free worker account or sign in first. It keeps your ID and documents private and lets you check your status later.</p>' +
          signinBox("worker", "/join.html", a.providers) + "</div>";
        wireSignin(gate, "worker", "/join.html");
        return;
      }
      form.hidden = false;
      sections();
      if (!a.on) { $$(".upload", form).forEach(function (el) { el.hidden = true; }); return; }
      gate.innerHTML = '<p class="small">Signed in as <b>' + esc(a.user.name || a.user.email || "you") + "</b>.</p>";
      if (a.user.name && !$("#j-name").value) $("#j-name").value = a.user.name;
      fetch("/api/worker/me", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j.ok) return;
        if (j.registration) gate.innerHTML += '<div class="card hl"><p>We already have your registration (reference <b>' + esc(j.registration.id) + '</b>). You can see its status on <a href="/account.html">My account</a>. Only send this form again if your details changed.</p></div>';
        (j.uploads || []).filter(function (u) { return !u.sent; }).forEach(function (u) { if (!uploaded[u.kind]) { uploaded[u.kind] = u; upMsg(u.kind, "ok", "Uploaded: " + u.name); } });
      }).catch(function () {});
    });
    function upMsg(kind, cls, text) {
      var m = $('.upload[data-kind="' + kind + '"] .up-msg', form); if (!m) return;
      m.className = "up-msg " + cls; m.textContent = text;
    }
    $$(".upload", form).forEach(function (box) {
      var kind = box.getAttribute("data-kind"), input = $('input[type="file"]', box);
      input.addEventListener("change", function () {
        var f = input.files && input.files[0]; if (!f) return;
        if (kind === "avatar") {
          if (!/^image\//.test(f.type) && !/\.(jpe?g|png|heic|webp)$/i.test(f.name)) { upMsg(kind, "bad", "Please choose a photo (JPG or PNG)."); input.value = ""; return; }
          upMsg(kind, "busy", "Preparing your photo...");
          shrinkPhoto(f).then(function (blob) { send(blob, "profile-photo.jpg"); }).catch(function () {
            if (/^image\/(jpeg|png)$/.test(f.type) && f.size <= 5 * 1024 * 1024) send(f, f.name);
            else { upMsg(kind, "bad", "We couldn't read that photo. Please take a new one or choose a JPG or PNG."); input.value = ""; }
          });
          return;
        }
        var okType = /\.(pdf|jpe?g|png)$/i.test(f.name) || /^(application\/pdf|image\/(jpeg|png))$/.test(f.type);
        if (!okType) { upMsg(kind, "bad", "Please choose a PDF, JPG or PNG file."); input.value = ""; return; }
        if (f.size > 5 * 1024 * 1024) { upMsg(kind, "bad", "That file is too big. Please choose one under 5 MB."); input.value = ""; return; }
        send(f, f.name);
      });
      function send(f, name) {
        var fd = new FormData(); fd.append("file", f, name);
        upMsg(kind, "busy", "Uploading " + name + "...");
        fetch("/api/worker/upload?kind=" + kind, { method: "POST", body: fd, credentials: "same-origin" })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || "Upload failed. Please try again."); return j; }); })
          .then(function (j) {
            uploaded[kind] = j; upMsg(kind, "ok", "Uploaded: " + j.name);
            if (kind === "avatar") { var pv = $("#j-avatar-pv"); if (pv) { pv.src = URL.createObjectURL(f); pv.hidden = false; } }
          })
          .catch(function (e) { delete uploaded[kind]; input.value = ""; upMsg(kind, "bad", e.message || "Upload failed. Please try again."); });
      }
    });
    /* Profile photo: square-ish JPEG, at most 1000 px, so phone photos stay well under 5 MB. */
    function shrinkPhoto(file) {
      return new Promise(function (ok, bad) {
        var img = new Image(), url = URL.createObjectURL(file);
        img.onload = function () {
          var max = 1000, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
          var c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
          if (!c.toBlob) return bad();
          c.toBlob(function (b) { b ? ok(b) : bad(); }, "image/jpeg", 0.85);
        };
        img.onerror = function () { URL.revokeObjectURL(url); bad(); };
        img.src = url;
      });
    }
    $("#j-area").innerHTML = opts(allSuburbs(), "", "Choose your area");
    $("#j-travel").innerHTML = checks("travel", allSuburbs());
    var asOpt = function (s) { return { v: s.id, l: s.label }; };
    $("#j-services").innerHTML = checks("services", (C.services || []).filter(bookable).map(asOpt));
    $("#j-care").innerHTML = checks("services", careSvcs().map(asOpt));
    $("#j-trades").innerHTML = checks("services", tradeSvcs().map(asOpt));
    /* Show the business, care and trade parts only when they apply. */
    function sections() {
      var sel = checked(form, "services").map(svc).filter(Boolean);
      var biz = ($('input[name="wtype"]:checked', form) || {}).value === "business";
      var care = sel.some(function (s) { return s.care; }), carer = sel.some(function (s) { return s.carer; }), trade = sel.some(function (s) { return s.trade; });
      $("#j-biz").hidden = !biz; $("#j-bname").required = biz;
      $("#j-name-l").textContent = biz ? "Owner or contact person's full name" : "Full name";
      $("#j-care-f").hidden = !carer; $("#j-carewho").required = carer; $("#j-careyrs").required = carer;
      $("#j-trade-f").hidden = !trade;
      $$(".care-only", form).forEach(function (el) { el.hidden = !care || (el.classList.contains("upload") && !authOn); });
      $$(".carer-only", form).forEach(function (el) { el.hidden = !carer || !authOn; });
      $$(".trade-only", form).forEach(function (el) { el.hidden = !trade || !authOn; });
      $$(".biz-only", form).forEach(function (el) { el.hidden = !biz || !authOn; });
      $("#j-careconsent").required = care;
    }
    form.addEventListener("change", sections); sections();
    $("#j-days").innerHTML = checks("days", DAYS);
    $("#j-langs").innerHTML = checks("langs", C.languages || []);
    function hint() {
      var sel = checked(form, "services").filter(function (id) { return bookable(svc(id)); }), pct = (P.workerPayPct || 70) / 100;
      $("#j-hint").innerHTML = sel.length ? "You earn about: " + sel.map(function (id) { var s = svc(id); return s.label + " " + R(visitPrice(id, 8) * pct) + " for an 8-hour day"; }).join(" &middot; ") + " (plus any transport sponsorship in full)."
        : checked(form, "services").length ? "Long-term placements and trade jobs are not paid by the hour: families set a daily rate or monthly pay, and you quote for trade jobs." : "Choose your services to see what you can earn.";
    }
    form.addEventListener("change", hint); hint();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var sv = checked(form, "services");
      if (!sv.length) { alertBox("#j-err", "Please choose at least one service."); return; }
      var v = function (id) { return $(id).value.trim(); };
      var biz = ($('input[name="wtype"]:checked', form) || {}).value === "business";
      var selS = sv.map(svc).filter(Boolean), care = selS.some(function (s) { return s.care; }), carer = selS.some(function (s) { return s.carer; }), trade = selS.some(function (s) { return s.trade; });
      var fields = [["Registering as", biz ? "Business" : "Individual"]];
      if (biz) fields.push(["Business name", v("#j-bname")], ["Company registration number", v("#j-breg")], ["People in team", v("#j-bteam")], ["Website or Facebook", v("#j-blink")]);
      fields = fields.concat([
        [biz ? "Contact person" : "Full name", v("#j-name")], ["SA ID number", v("#j-id")], ["WhatsApp number", phone(v("#j-phone"))],
        ["Lives in", v("#j-area")], ["Will travel to", checked(form, "travel").join(", ")], ["Services", sv.map(svcLabel).join(", ")], ["Skills", v("#j-skills")],
        ["Years of experience", v("#j-exp")], ["Days available", checked(form, "days").join(", ")],
        ["Languages", checked(form, "langs").join(", ")], ["Other language", v("#j-otherlang")], ["Short bio", v("#j-bio")],
        ["Reference 1 name", v("#j-r1n")], ["Reference 1 phone", phone(v("#j-r1p"))],
        ["Reference 2 name", v("#j-r2n")], ["Reference 2 phone", phone(v("#j-r2p"))],
        ["POPIA consent for ID and reference checks", "Yes"], ["Consent to share name and number with clients who unlock", "Yes"], ["Agrees to Worker Terms", "Yes"]]);
      if (care) fields.push(["Care work", "Yes"], ["Consent to police clearance check", "Yes"]);
      if (carer) fields.push(["Nanny work", "Yes"], ["Has looked after", v("#j-carewho")], ["Years as a nanny", v("#j-careyrs")], ["Live-in", v("#j-livein")], ["First aid", v("#j-firstaid")]);
      if (trade) fields.push(["Trade work", "Yes"], ["Call-out fee", v("#j-callout")], ["Qualifications", v("#j-quals")]);
      var done = function () { showThanks(form, { type: "join", name: v("#j-name").split(" ")[0], care: care }); };
      if (!authOn) { sendEmail(form, "New Worker Registration - PhandaHands", fields, "#j-err", done); return; }
      if (!uploaded.avatar) { alertBox("#j-err", "Please add a profile photo of yourself. Wait until it says Uploaded, then send."); return; }
      if (!uploaded.id) { alertBox("#j-err", "Please upload a copy of your ID. Wait until it says Uploaded, then send."); return; }
      var obj = {}; fields.forEach(function (f) { obj[f[0]] = f[1]; });
      var btn = $('button[type="submit"]', form); btn.disabled = true; btn.textContent = "Sending...";
      api("/api/worker/register", { fields: obj }).then(function (r) {
        btn.disabled = false; btn.textContent = "Send registration";
        var names = { avatar: "profile photo", id: "ID", cv: "CV", police: "police clearance", firstaid: "first aid certificate", cert: "trade certificate or work photos", bizdoc: "company registration" };
        fields.push(["Registration reference", r.id], ["Documents", (r.kinds || ["id"]).map(function (k) { return names[k] || k; }).join(", ") + " uploaded." + (care && (r.kinds || []).indexOf("police") < 0 ? " No police clearance yet." : "") + " View them at " + C.siteUrl + "/admin.html"]);
        sendEmail(form, "New Worker Registration - PhandaHands", fields, "#j-err", done);
      }).catch(function (e) { btn.disabled = false; btn.textContent = "Send registration"; alertBox("#j-err", e.message); });
    });
  }
  function alertBox(sel, msg) { var el = $(sel); if (el) { el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: "center" }); } }

  /* ---------- business ---------- */
  function initBusiness() {
    var form = $("#biz");
    $("#z-service").innerHTML = opts((C.services || []).filter(bookable).map(function (s) { return { v: s.id, l: s.label }; }), "", "Choose service");
    $("#z-duration").innerHTML = opts((C.durations || []).map(function (d) { return { v: d.id, l: d.label }; }).concat([{ v: "ongoing", l: "Ongoing / contract" }]), "full");
    function est() {
      var s = svc($("#z-service").value), dv = $("#z-duration").value, d = dur(dv), n = parseInt($("#z-workers").value, 10) || 1;
      if (!s) { $("#z-est").innerHTML = '<span class="small">Choose a service for an estimate.</span>'; return ""; }
      var day = visitPrice(s.id, 8), t;
      if (!d) t = "Ongoing contracts are quoted per month. Guide: " + R(day) + " per worker per 8-hour day.";
      else { var one = visitPrice(s.id, d.hours), job = one * d.days * n;
        t = "Estimated " + R(job) + " (" + n + (n === 1 ? " worker" : " workers") + " x " + d.days + (d.days === 1 ? " day" : " days") + " x " + R(one) + "). Flat PhandaHands rates, no service fee on business bookings."; }
      $("#z-est").textContent = t; return t;
    }
    form.addEventListener("input", est); form.addEventListener("change", est); est();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = function (id) { return $(id).value.trim(); }, dd = $("#z-duration");
      var em = v("#z-email"), fields = [["Company", v("#z-company")], ["Service", svcLabel(v("#z-service"))], ["Workers needed", v("#z-workers")],
        ["Duration", dd.options[dd.selectedIndex].text], ["Site address", v("#z-address")], ["Start date", ddmmyyyy(v("#z-date"))],
        ["Contact person", v("#z-name")], ["Phone", phone(v("#z-phone"))], ["Email", em], ["Details", v("#z-notes")], ["Estimate", est()]];
      if (em) fields.push(["replyto", em]);
      sendEmail(form, "New Business Quote Request - PhandaHands", fields, "#z-err", function () { showThanks(form, { type: "business", name: v("#z-name") }); });
    });
  }

  /* ---------- care placements and quote jobs ---------- */
  /* Shows a sign-in box until the visitor is signed in, then the form. */
  function gateForm(form, gate, next, why) {
    return AUTH.then(function (a) {
      if (a.on && !a.user) {
        gate.innerHTML = '<div class="card guarantee"><h3>Step 1: sign in</h3><p>' + why + "</p>" + signinBox("client", next, a.providers) + "</div>";
        wireSignin(gate, "client", next);
        return a;
      }
      form.hidden = false;
      if (a.user) gate.innerHTML = '<p class="small">Signed in as <b>' + esc(a.user.name || a.user.email || "you") + "</b>.</p>";
      return a;
    });
  }
  function fillMe(a, pre) {
    if (!a || !a.user) return;
    if (a.user.name && !$("#" + pre + "-name").value) $("#" + pre + "-name").value = a.user.name;
    if (a.user.email && !$("#" + pre + "-email").value) $("#" + pre + "-email").value = a.user.email;
  }
  function submitRequest(form, kind, fields, errSel, subject, thanks) {
    var btn = $('button[type="submit"]', form), label = btn.textContent;
    var obj = {}; fields.forEach(function (f) { obj[f[0]] = f[1]; });
    btn.disabled = true; btn.textContent = "Sending...";
    api("/api/request", { kind: kind, fields: obj }).then(function (r) {
      btn.disabled = false; btn.textContent = label;
      thanks.reqRef = r.id;
      var mf = [["Reference", r.id]].concat(fields);
      if (kind === "quote") mf.push(["Photos", r.photos ? r.photos + " added. View them at " + C.siteUrl + "/admin.html" : "None"]);
      var em = obj["Email"]; if (em) mf.push(["replyto", em]);
      // The request is already saved (it shows on the dashboard), so the thank-you shows even if the email fails.
      var done = function () { showThanks(form, thanks); };
      sendEmail(form, subject, mf, errSel, done, done);
    }).catch(function (e) { btn.disabled = false; btn.textContent = label; alertBox(errSel, e.message); });
  }
  function initCare() {
    var form = $("#care");
    var TASKS = {
      housekeeper: ["Laundry and ironing", "Cooking", "Help with the children", "Pet care", "Live-in"],
      nanny: ["Cooking for the children", "School and activity lifts", "Homework help", "Light housework", "Children's laundry", "Overnight care"]
    };
    $("#c-housetasks").innerHTML = checks("htasks", TASKS.housekeeper);
    $("#c-kidtasks").innerHTML = checks("ktasks", TASKS.nanny);
    $("#c-arr").innerHTML = opts(CARE.arrangements || [], "", "Choose arrangement");
    $("#c-days").innerHTML = checks("cdays", DAYS);
    $("#c-suburb").innerHTML = opts(allSuburbs(), "", "Choose suburb");
    $("#c-lang").innerHTML = opts(C.languages || [], "", "No preference");
    var wid = qs("worker"), worker = null;
    function type() { return ($('input[name="ctype"]:checked', form) || {}).value || "nanny"; }
    function minRate(t) { return (CARE.minDailyRate || {})[t] || 0; }
    function sync() {
      var t = type(), m = $("#c-model").value, min = minRate(t);
      $("#c-house").hidden = t !== "housekeeper"; $("#c-kids").hidden = t !== "nanny";
      $("#c-rate-f").hidden = m !== "subscription"; $("#c-rate").required = m === "subscription"; $("#c-rate").min = min || 0;
      $("#c-budget-f").hidden = m === "subscription";
      $("#c-rate-hint").textContent = (min ? "At least " + R(min) + " a day for a " + CARE_LABEL[t].toLowerCase() + ". " : "") + "All of it goes to them. PhandaHands takes no cut.";
      var place = (CARE.placementFees || {})[t];
      var lines = [["Initiation fee", "to start, not refundable", R(CARE.initiationFee || 0)]];
      if (m === "subscription") lines.push(["Subscription", "once you have chosen your candidate", R(CARE.subscriptionMonthly || 0) + " a month"]);
      else if (m === "private") lines.push(["Private placement fee", CARE_LABEL[t].toLowerCase() + ", once-off, once you have chosen your candidate", R(place || 0)]);
      else lines.push(["Then either", "subscription, or a once-off private placement fee", R(CARE.subscriptionMonthly || 0) + " a month or " + R(place || 0)]);
      $("#c-fee").innerHTML = '<div class="card">' + lines.map(function (l) {
        return '<div class="eline"><span>' + esc(l[0]) + ' <span class="small">(' + esc(l[1]) + ")</span></span><b>" + esc(l[2]) + "</b></div>";
      }).join("") + '<p class="small">You pay only the ' + R(CARE.initiationFee || 0) + " initiation fee now. " + (m === "private" ? "With a private placement you become the employer: UIF, COIDA and an employment contract are your responsibility." : m === "subscription" ? "Your daily rate is paid through PhandaHands and goes to your candidate in full." : "You decide after the interviews.") + "</p></div>";
    }
    form.addEventListener("change", sync); form.addEventListener("input", sync);
    var pre = qs("type");
    if (pre && TASKS[pre]) $('input[name="ctype"][value="' + pre + '"]', form).checked = true;
    sync();
    if (wid) loadWorkers().then(function (all) {
      worker = all.filter(function (x) { return x.id === wid; })[0];
      if (worker) {
        $("#c-worker").innerHTML = '<div class="card wsel">' + avatar(worker) + "<div><b>" + esc(worker.firstName) + "</b><br>" + stars(worker) + "</div></div>";
        var first = ["nanny", "housekeeper"].filter(function (x) { return worker.services.indexOf(x) > -1; })[0];
        if (first) { $('input[name="ctype"][value="' + first + '"]', form).checked = true; sync(); }
      }
    });
    gateForm(form, $("#c-gate"), here(), "Create a free account or sign in first. It keeps your family's details private and lets you follow your request.").then(function (a) { fillMe(a, "c"); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = function (id) { return $(id).value.trim(); }, t = type(), days = checked(form, "cdays"), m = v("#c-model"), mo = $("#c-model");
      if (!days.length) { alertBox("#c-err", "Please choose the days you need them."); return; }
      if (m === "subscription" && (parseFloat(v("#c-rate")) || 0) < minRate(t)) { alertBox("#c-err", "The daily rate for a " + CARE_LABEL[t].toLowerCase() + " must be at least " + R(minRate(t)) + "."); return; }
      var fields = [["Care needed", CARE_LABEL[t]], ["Candidate asked for", worker ? worker.firstName + " (" + worker.id + ")" : "Please match me"]];
      if (t === "housekeeper") fields.push(["Home size", v("#c-hsize")], ["Also do", checked(form, "htasks").join(", ")]);
      else fields.push(["Number of children", v("#c-nkids")], ["Ages", v("#c-ages")], ["Also do", checked(form, "ktasks").join(", ")]);
      fields = fields.concat([["Arrangement", v("#c-arr")], ["Days", days.join(", ")], ["Hours", v("#c-hours")], ["Start date", ddmmyyyy(v("#c-start"))],
        ["How long", v("#c-length")], ["Suburb", v("#c-suburb")], ["Area", regionOf(v("#c-suburb"))], ["Language", v("#c-lang")], ["Must have", checked(form, "musts").join(", ")],
        ["Employment model", mo.options[mo.selectedIndex].text], ["Daily rate (subscription)", m === "subscription" ? R(parseFloat(v("#c-rate"))) : ""], ["Monthly pay in mind", m === "subscription" ? "" : v("#c-budget")],
        ["Notes", v("#c-notes")], ["Name", v("#c-name")], ["Phone (WhatsApp)", phone(v("#c-phone"))], ["Email", v("#c-email")],
        ["Initiation fee due", R(CARE.initiationFee || 0)], ["Placement fee for this role", R((CARE.placementFees || {})[t] || 0)], ["Agrees to Placement and Subscription Terms", "Yes"]]);
      submitRequest(form, "care", fields, "#c-err", "New Placement Request (" + CARE_LABEL[t] + ") - PhandaHands", { type: "care", name: v("#c-name").split(" ")[0], phone: phone(v("#c-phone")), fullName: v("#c-name") });
    });
  }
  function initQuote() {
    var form = $("#quote"), photos = [];
    $("#q-trade").innerHTML = opts(tradeSvcs().map(function (s) { return { v: s.id, l: s.label }; }).concat([{ v: "other", l: "Something else" }]), qs("trade") || "", "Choose a trade");
    $("#q-urgency").innerHTML = opts(((C.quotes || {}).urgency || []).map(function (u) { return { v: u.id, l: u.label }; }), "week");
    $("#q-suburb").innerHTML = opts(allSuburbs(), "", "Choose suburb");
    var wid = qs("worker");
    $("#q-example").textContent = "Example: a " + R(350) + " call-out fee and a " + R(10000) + " quote means " + Rc(quoteFee(350) + quoteFee(10000)) + " to PhandaHands (" + Rc(quoteFee(350)) + " + " + Rc(quoteFee(10000)) + ").";
    function msg(cls, text) { var m = $("#q-photo-msg"); m.className = "up-msg " + cls; m.textContent = text; }
    function list() {
      $("#q-photos").innerHTML = photos.map(function (p) { return '<li>' + esc(p.name) + ' <button type="button" class="btn ghost small" data-rm="' + esc(p.id) + '">Remove</button></li>'; }).join("");
      $("#q-photo").disabled = photos.length >= 3;
    }
    $("#q-photos").addEventListener("click", function (e) {
      var id = e.target.getAttribute && e.target.getAttribute("data-rm"); if (!id) return;
      api("/api/request/photo-remove", { id: id }).then(function () { photos = photos.filter(function (p) { return p.id !== id; }); list(); msg("", ""); }).catch(function (x) { msg("bad", x.message); });
    });
    $("#q-photo").addEventListener("change", function () {
      var input = $("#q-photo"), f = input.files && input.files[0]; if (!f) return;
      if (!(/\.(jpe?g|png)$/i.test(f.name) || /^image\/(jpeg|png)$/.test(f.type))) { msg("bad", "Please choose a JPG or PNG photo."); input.value = ""; return; }
      if (f.size > 5 * 1024 * 1024) { msg("bad", "That photo is too big. Please choose one under 5 MB."); input.value = ""; return; }
      var fd = new FormData(); fd.append("file", f, f.name); msg("busy", "Uploading " + f.name + "...");
      fetch("/api/worker/upload?kind=photo", { method: "POST", body: fd, credentials: "same-origin" })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || "Upload failed. Please try again."); return j; }); })
        .then(function (j) { photos.push({ id: j.id, name: j.name }); input.value = ""; msg("ok", "Added: " + j.name); list(); })
        .catch(function (x) { input.value = ""; msg("bad", x.message || "Upload failed. Please try again."); });
    });
    gateForm(form, $("#q-gate"), here(), "Create a free account or sign in first. It keeps your address and photos private and lets you follow your job.").then(function (a) {
      fillMe(a, "q");
      if (a.on && a.user) fetch("/api/request/photos", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (j) { if (j.ok) { photos = j.photos; list(); } }).catch(function () {});
      if (!a.on) $("#q-photo").closest(".f").hidden = true;
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = function (id) { return $(id).value.trim(); }, u = $("#q-urgency"), tr = v("#q-trade");
      var fields = [["Trade", tr === "other" ? "Something else" : svcLabel(tr)], ["Tradesperson asked for", wid || "Please match me"], ["How soon", u.options[u.selectedIndex].text],
        ["Job description", v("#q-desc")], ["Budget", v("#q-budget")], ["Materials", v("#q-materials")], ["Suburb", v("#q-suburb")], ["Area", regionOf(v("#q-suburb"))],
        ["Street address", v("#q-address")], ["Best time to visit", v("#q-when")], ["Name", v("#q-name")], ["Phone (WhatsApp)", phone(v("#q-phone"))], ["Email", v("#q-email")],
        ["PhandaHands fee", (QT.feePct || 0) + "% of the call-out fee and " + (QT.feePct || 0) + "% of the final quote, paid by the client on top"]];
      submitRequest(form, "quote", fields, "#q-err", "New Quote Job (" + fields[0][1] + (u.value === "emergency" ? ", EMERGENCY" : "") + ") - PhandaHands", { type: "quote", name: v("#q-name").split(" ")[0], urgent: u.value === "emergency" });
    });
  }

  /* ---------- payments (Ozow) ---------- */
  function initPay() {
    var form = $("#pay"), btn = $('button[type="submit"]', form);
    ["ref", "amount", "name", "phone"].forEach(function (k) { var v = qs(k); if (v) $("#p-" + k).value = v; });
    fetch("/api/ozow/status").then(function (r) { return r.json(); }).then(function (st) {
      if (!st.enabled) alertBox("#p-err", "Online payments are being set up. Please contact us on " + C.email + " to pay for your booking.");
      else if (st.test) $("h1").insertAdjacentHTML("afterend", '<p class="badge warn">TEST MODE: no real money is taken</p>');
    }).catch(function () {});
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      $("#p-err").hidden = true; btn.disabled = true; var label = btn.textContent; btn.textContent = "Connecting to Ozow...";
      fetch("/api/ozow/start", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: $("#p-ref").value.trim(), amount: $("#p-amount").value, name: $("#p-name").value.trim(), phone: phone($("#p-phone").value) }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          if (!j.ok) throw new Error(j.error || "");
          var f = document.createElement("form"); f.method = "POST"; f.action = j.action;
          Object.keys(j.fields).forEach(function (k) { var i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = j.fields[k]; f.appendChild(i); });
          document.body.appendChild(f); f.submit();
        }).catch(function (err) {
          btn.disabled = false; btn.textContent = label;
          alertBox("#p-err", (err && err.message) || "Sorry, we could not start your payment. Please try again.");
        });
    });
  }
  function initPaid() {
    var st = qs("status") || "", ref = qs("ref") || "", amt = parseFloat(qs("amount")) || 0, box = $("#paid");
    var refTxt = ref ? " for booking <b>" + esc(ref) + "</b>" : "";
    var retry = '<p><a class="btn" href="' + payUrl(ref, amt) + '">Try again</a></p>';
    if (st === "complete") box.innerHTML = "<h1>Payment received</h1><p>Thank you. Your payment" + (amt ? " of <b>" + R(amt) + "</b>" : "") + refTxt + " was successful. We will introduce you to your worker and pay them once the job is done.</p>";
    else if (st === "cancelled") box.innerHTML = "<h1>Payment cancelled</h1><p>Your payment" + refTxt + " was cancelled and no money was taken.</p>" + retry;
    else if (st === "pendinginvestigation" || st === "pending") box.innerHTML = "<h1>Payment pending</h1><p>Your payment" + refTxt + " is being checked by your bank. We will let you know as soon as it clears.</p>";
    else box.innerHTML = "<h1>Payment not completed</h1><p>Something went wrong with your payment" + refTxt + ". No money was taken. Please try again, or contact us on " + esc(C.email) + ".</p>" + retry;
  }

  /* Send the browser to Payfast's checkout with the signed fields from the server. */
  function goPay(r) {
    if (r.url) { location.href = r.url; return; }
    var f = document.createElement("form"); f.method = "POST"; f.action = r.action;
    Object.keys(r.fields).forEach(function (k) { var i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = r.fields[k]; f.appendChild(i); });
    document.body.appendChild(f); f.submit();
  }
  /* ---------- PhandaHands Plus ---------- */
  function initPlus() {
    var box = $("#plus-box"); if (!box) return;
    var st = qs("plus");
    var note = st === "paid" ? '<p class="ok">Payment received. Welcome to PhandaHands Plus.</p>' : st === "pending" ? '<p class="small">Your payment is being confirmed. This page updates by itself.</p>' : st === "failed" ? '<p class="err">The payment didn&#39;t go through. You can try again.</p>' : "";
    AUTH.then(function (a) {
      if (a.on && !a.user) { box.innerHTML = note + '<a class="btn big" href="' + signinUrl("client", "/plus.html") + '">Sign in to join Plus</a>'; return; }
      if (!a.on) { box.innerHTML = note + '<p class="small">Joining opens soon.</p>'; return; }
      fetch("/api/plus/me", { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
        if (st === "pending" && !j.active && (box._polled = (box._polled || 0) + 1) <= 10) { box.innerHTML = note; setTimeout(initPlus, 3000); return; }
        if (st === "pending" && j.active) note = '<p class="ok">Payment received. Welcome to PhandaHands Plus.</p>';
        var fee = R(j.fee || (C.plus || {}).monthly || 99), five = '<a class="btn big green" href="/workers.html?five=1">See 5-star workers</a>';
        if (j.active) {
          var end = new Date(j.ends_at).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" });
          box.innerHTML = note + '<p class="ok">You&#39;re on PhandaHands Plus until <b>' + esc(end) + "</b>.</p>" + five +
            '<p class="small"><button type="button" class="btn small ghost" id="pl-go">Add another month for ' + fee + "</button></p>";
        } else box.innerHTML = note + '<button type="button" class="btn big" id="pl-go">Join Plus for ' + fee + ' a month</button><p class="err" id="pl-err" hidden></p>';
        var b = $("#pl-go");
        if (b) b.addEventListener("click", function () {
          var label = b.textContent; b.disabled = true; b.textContent = "Opening secure payment...";
          api("/api/plus/start", {}).then(function (r) { goPay(r); }).catch(function (e) {
            b.disabled = false; b.textContent = label;
            if ($("#pl-err")) alertBox("#pl-err", e.message); else alert(e.message);
          });
        });
      }).catch(function () { box.innerHTML = note + '<p class="err">Could not load this. Please refresh.</p>'; });
    });
  }

  /* ---------- home ---------- */
  function initHome() {
    var box = $("#home-workers"); if (!box) return;
    loadWorkers().then(function (all) { box.innerHTML = sortWorkers(all).slice(0, 3).map(card).join(""); });
  }

  window.PH = { AUTH: AUTH, api: api, esc: esc, $: $, $$: $$, R: R, opts: opts, checks: checks, svc: svc, svcLabel: svcLabel, phone: phone, signinUrl: signinUrl, signout: signout, loadWorkers: loadWorkers, allSuburbs: allSuburbs, DAYS: DAYS, C: C, unlockFee: unlockFee };
  header(); footer(); fillConfig();
  var page = document.body.getAttribute("data-page");
  var map = { signin: initSignin, account: initAccount, admin: initAdmin, workers: initWorkers, worker: initProfile, book: initBook, thanks: initThanks, join: initJoin, business: initBusiness, care: initCare, quote: initQuote, home: initHome, pay: initPay, paid: initPaid, plus: initPlus };
  if (map[page]) map[page]();
  gateBookingLinks();
  if (page !== "admin" && page !== "account") {
    try { var tb = JSON.stringify({ path: location.pathname }); if (!(navigator.sendBeacon && navigator.sendBeacon("/api/auth/track", tb))) fetch("/api/auth/track", { method: "POST", body: tb, keepalive: true }); } catch (e) {}
  }
  if (page === "thanks") fillConfig();
})();
