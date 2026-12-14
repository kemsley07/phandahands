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
  function dur(id) { return (C.durations || []).filter(function (x) { return x.id === id; })[0]; }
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
  function sendEmail(form, subject, fields, errSel, onOk) {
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
  var workersCache;
  function loadWorkers() {
    if (workersCache) return Promise.resolve(workersCache);
    return fetch("/workers.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (list) {
      workersCache = list.filter(function (w) { return w.approved === true; });
      return workersCache;
    });
  }

  /* ---------- layout ---------- */
  function header() {
    var h = $("#hdr"); if (!h) return;
    h.innerHTML = '<div class="wrap nav"><a class="logo" href="/">Phanda<span>Hands</span></a>' +
      '<button class="menu" aria-label="Menu" type="button">Menu</button><nav>' +
      '<a href="/workers.html">Find a worker</a><a href="/join.html">Become a worker</a>' +
      '<a href="/plus.html">Plus</a><a href="/business.html">For business</a>' +
      '<a href="/pricing.html">Pricing</a><a href="/faq.html">FAQ</a></nav></div>';
    $(".menu", h).addEventListener("click", function () { document.body.classList.toggle("open"); });
  }
  function footer() {
    var f = $("#ftr"); if (!f) return;
    var areas = (C.areaPages || []).map(function (a) { return '<a href="/' + a.slug + '.html">' + esc(a.label) + "</a>"; }).join("");
    f.innerHTML = '<div class="wrap fgrid"><div><div class="logo">Phanda<span>Hands</span></div><p>Trusted hands, found in minutes.</p>' +
      '<p class="small">PhandaHands is a matching platform. We are not an employer or labour broker. Workers are independent. Customers pay PhandaHands and we pay the worker.</p>' +
      '<p>' + (WA_ON ? '<a href="https://wa.me/' + C.whatsapp + '">WhatsApp ' + esc(C.whatsappDisplay) + '</a><br>' : "") + '<a href="mailto:' + esc(C.email) + '">' + esc(C.email) + "</a></p></div>" +
      '<div><h4>PhandaHands</h4><a href="/about.html">About</a><a href="/pricing.html">Pricing &amp; fees</a><a href="/faq.html">FAQ</a><a href="/contact.html">Contact</a><a href="/plus.html">PhandaHands Plus</a><a href="/business.html">For business</a></div>' +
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
    var rates = $("#rate-table");
    if (rates) rates.innerHTML = (C.services || []).map(function (s) {
      return "<tr><td>" + esc(s.label) + "</td><td>" + R(s.rate[0]) + " &ndash; " + R(s.rate[1]) + " /hr</td></tr>";
    }).join("");
    var ps = $("#plus-save");
    if (ps) {
      var n = C.plus.includedBookings, payg = n * C.fees.fullDay, save = payg - C.plus.monthly;
      ps.innerHTML = n + " full-day bookings a month: " + R(payg) + " in booking fees pay-as-you-go, or " + R(C.plus.monthly) +
        " with Plus. <b>You save " + R(save) + " a month.</b>";
    }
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
      (w.featured ? '<span class="badge feat">Featured</span>' : "") +
      (w.sample ? '<span class="badge warn">SAMPLE</span>' : "") + "</div>";
  }
  function stars(w) { return '<span class="stars">&#9733; ' + Number(w.rating || 0).toFixed(1) + "</span> &middot; " + (w.jobs || 0) + " PhandaHands jobs"; }
  function card(w) {
    return '<article class="card worker">' +
      '<div class="wtop">' + avatar(w) + "<div><h3>" + esc(w.firstName) + "</h3><div class='small'>" + stars(w) + "</div>" +
      '<div class="rate">' + R(w.rate) + "/hr</div></div></div>" + badges(w) +
      '<p class="small"><b>Services:</b> ' + esc(w.services.map(svcLabel).join(", ")) + "<br><b>Areas:</b> " + esc(w.areas.join(", ")) +
      "<br><b>Experience:</b> " + esc(w.experienceYears) + " yrs &middot; <b>Languages:</b> " + esc(w.languages.join(", ")) + "</p>" +
      "<p>" + esc(w.bio) + "</p>" +
      '<div class="row"><a class="btn" href="/book.html?worker=' + encodeURIComponent(w.id) + '">Request this worker</a>' +
      '<a class="btn ghost" href="/worker.html?id=' + encodeURIComponent(w.id) + '">View profile</a></div></article>';
  }
  function sortWorkers(list) {
    return list.slice().sort(function (a, b) {
      return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (b.rating || 0) - (a.rating || 0) || (b.jobs || 0) - (a.jobs || 0);
    });
  }
  function initWorkers() {
    var f = $("#filters"), out = $("#results");
    $("#f-service").innerHTML = opts((C.services || []).map(function (s) { return { v: s.id, l: s.label }; }), qs("service"), "Any service");
    $("#f-area").innerHTML = opts(allSuburbs(), qs("area"), "Any area");
    $("#f-day").innerHTML = opts(DAYS, "", "Any day");
    function run() {
      loadWorkers().then(function (all) {
        var s = $("#f-service").value, a = $("#f-area").value, d = $("#f-day").value;
        var mn = parseFloat($("#f-min").value) || 0, mx = parseFloat($("#f-max").value) || 99999;
        var list = sortWorkers(all.filter(function (w) {
          return (!s || w.services.indexOf(s) > -1) &&
            (!a || w.areas.indexOf(a) > -1 || w.areas.indexOf(regionOf(a)) > -1) &&
            (!d || (w.days || []).indexOf(d) > -1) && w.rate >= mn && w.rate <= mx;
        }));
        $("#count").textContent = list.length + (list.length === 1 ? " worker" : " workers") + " available";
        out.innerHTML = list.length ? list.map(card).join("") :
          '<div class="card"><p>No workers match those filters yet. Tell us what you need and we will find someone.</p><a class="btn" href="/book.html">Send a request</a></div>';
      }).catch(function () { out.innerHTML = '<p class="card">Could not load workers. Please refresh.</p>'; });
    }
    f.addEventListener("input", run); f.addEventListener("change", run); run();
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
      box.innerHTML = '<div class="card"><div class="wtop">' + avatar(w, true) + "<div><h1>" + esc(w.firstName) + "</h1><div>" + stars(w) + '</div><div class="rate">' + R(w.rate) + "/hr</div></div></div>" + badges(w) +
        "<p>" + esc(w.bio) + '</p><table class="tbl"><tr><td>Services</td><td>' + esc(w.services.map(svcLabel).join(", ")) + "</td></tr><tr><td>Areas</td><td>" + esc(w.areas.join(", ")) +
        "</td></tr><tr><td>Experience</td><td>" + esc(w.experienceYears) + " years</td></tr><tr><td>Languages</td><td>" + esc(w.languages.join(", ")) +
        "</td></tr><tr><td>Available</td><td>" + esc((w.days || []).join(", ")) + '</td></tr></table><a class="btn big" href="/book.html?worker=' + encodeURIComponent(w.id) + '">Request ' + esc(w.firstName) + "</a></div>" +
        '<div class="card"><h2>Reviews</h2>' + rev + "</div>";
    });
  }

  /* ---------- booking ---------- */
  function initBook() {
    var form = $("#book"), wid = qs("worker") || qs("invite"), invite = qs("invite"), worker = null;
    $("#b-duration").innerHTML = opts((C.durations || []).map(function (d) { return { v: d.id, l: d.label }; }), "half");
    $("#b-suburb").innerHTML = opts(allSuburbs(), "", "Choose suburb");
    function setServices(list) { $("#b-service").innerHTML = opts(list.map(function (s) { return { v: s.id, l: s.label }; }), qs("service") || "", "Choose service"); }
    setServices((C.services || []).filter(function (s) { return !s.businessOnly; }));
    if (qs("ref")) $("#b-ref").value = qs("ref");
    function estimate() {
      var d = dur($("#b-duration").value) || C.durations[0], s = $("#b-service").value, rec = $("#b-recurring").value;
      var hours = d.hours, line1;
      if (worker) line1 = R(worker.rate * hours) + " <span class='small'>(" + R(worker.rate) + "/hr x " + hours + " hrs)</span>";
      else if (svc(s)) line1 = R(svc(s).rate[0] * hours) + " &ndash; " + R(svc(s).rate[1] * hours) + ' <span class="small">(' + hours + " hrs, depends on worker)</span>";
      else line1 = '<span class="small">Choose a service</span>';
      var fee = C.fees[d.fee];
      if (rec !== "none" && d.id !== "week") fee = C.fees.recurring;
      var feeTxt = invite ? R(0) + ' <span class="small">(first booking free, invited by your worker)</span>' : R(fee) + (rec !== "none" && d.id !== "week" ? ' <span class="small">per visit</span>' : "");
      var days = Math.max(1, Math.round(hours / (C.hoursPerDay || 8)));
      var tr = $("#b-transport") && $("#b-transport").checked ? (C.transport ? C.transport.perDay : 0) * days : 0;
      var lo = worker ? worker.rate * hours : (svc(s) ? svc(s).rate[0] * hours : 0), hi = worker ? lo : (svc(s) ? svc(s).rate[1] * hours : 0);
      var f0 = invite ? 0 : fee, total = lo ? (lo === hi ? R(lo + f0 + tr) : R(lo + f0 + tr) + " &ndash; " + R(hi + f0 + tr)) : "";
      $("#est").innerHTML = '<div class="eline"><span>Worker’s rate (you pay PhandaHands, we pay your worker)</span><b>' + line1 + "</b></div>" +
        '<div class="eline"><span>PhandaHands booking fee</span><b>' + feeTxt + "</b></div>" +
        (tr ? '<div class="eline"><span>Transport sponsorship (paid in full to your worker)</span><b>' + R(tr) + (days > 1 ? ' <span class="small">(' + days + " days)</span>" : "") + "</b></div>" : "") +
        (total ? '<div class="eline"><span><b>Total you pay PhandaHands</b>' + (rec !== "none" && d.id !== "week" ? " (per visit)" : "") + "</span><b>" + total + "</b></div>" : "") +
        '<p class="small">One payment, no cash needed. Weekly and longer bookings are held in escrow and released to your worker as the work is done. Plus members pay no booking fee on up to ' + C.plus.includedBookings + " bookings a month. Every " + C.loyaltyEvery + "th booking fee is free.</p>";
      return { line1: line1.replace(/<[^>]+>/g, ""), fee: f0, transport: tr, total: total.replace(/&ndash;/g, "-"), fixed: lo && lo === hi ? lo + f0 + tr : 0 };
    }
    form.addEventListener("input", estimate); form.addEventListener("change", estimate);
    if (wid) {
      loadWorkers().then(function (all) {
        worker = all.filter(function (x) { return x.id === wid; })[0];
        if (worker) {
          $("#b-worker").innerHTML = '<div class="card wsel">' + avatar(worker) + "<div><b>" + esc(worker.firstName) + "</b> &middot; " + R(worker.rate) + "/hr<br>" + stars(worker) +
            (invite ? '<br><span class="badge ok">Invited by ' + esc(worker.firstName) + ": first booking fee free</span>" : "") + "</div></div>";
          setServices((C.services || []).filter(function (s) { return worker.services.indexOf(s.id) > -1; }));
          if (worker.services.length === 1) $("#b-service").value = worker.services[0];
        }
        estimate();
      });
    }
    estimate();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var est = estimate(), d = dur($("#b-duration").value), rec = $("#b-recurring");
      var name = $("#b-name").value.trim(), ph = phone($("#b-phone").value);
      var bref = bookingRef();
      var fields = [
        ["Booking reference", bref],
        ["Worker", worker ? worker.firstName + " (" + worker.id + ")" : "Please match me"],
        ["Service", svcLabel($("#b-service").value)],
        ["Duration", d.label],
        ["Date", ddmmyyyy($("#b-date").value)],
        ["Start time", $("#b-time").value],
        ["Repeat", rec.options[rec.selectedIndex].text],
        ["Suburb", $("#b-suburb").value],
        ["Street address", $("#b-address").value.trim()],
        ["Transport sponsorship", est.transport ? "Yes, " + R(est.transport) : "No"],
        ["Notes for worker", $("#b-notes").value.trim()],
        ["Name", name],
        ["Phone (WhatsApp)", ph],
        ["Email", $("#b-email").value.trim()],
        ["Referral code", $("#b-ref").value.trim()]];
      if (invite) fields.push(["Invited by worker", invite + " (first booking fee free)"]);
      fields.push(["Estimate - worker's rate", est.line1.replace(/&ndash;/g, "-")], ["Estimate - booking fee", R(est.fee)]);
      if (est.total) fields.push(["Estimate - total", est.total]);
      if (worker) fields.push(["Rebook link", C.siteUrl + "/book.html?worker=" + encodeURIComponent(worker.id)]);
      var em = $("#b-email").value.trim(); if (em) fields.push(["replyto", em]);
      var d0 = { type: "booking", bookRef: bref, amount: est.fixed, phone: ph, worker: worker ? worker.id : "", workerName: worker ? worker.firstName : "", name: name, ref: refCode(name, ph) };
      sendEmail(form, "New Client Booking Request - PhandaHands", fields, "#b-err", function () { showThanks(form, d0); });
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
        "<ol><li>" + (WA_ON ? "<b>Send us your photo and a copy of your ID on WhatsApp</b> to " + esc(C.whatsappDisplay) + "." : "<b>We will contact you on WhatsApp</b> to collect your photo and a copy of your ID.") + "</li><li>We check your ID and call your two references.</li><li>Once approved, your profile goes live and clients can request you.</li></ol>" +
        '<p class="small">Tip: invite your existing clients. Their first booking fee is free and the jobs count toward your ranking. Your invite link will be shared once you are approved.</p>' + resend;
    } else if (d.type === "business") {
      html = "<h1>Quote request sent</h1><p>We will reply within " + C.confirmHours + " working hours with available workers and a quote.</p>" + resend;
    } else {
      html = "<h1>Request sent" + (d.name ? ", " + esc(d.name) : "") + "!</h1><p>Here is what happens next:</p>" +
        "<ol><li>We confirm your worker’s availability on WhatsApp (usually within " + C.confirmHours + " hours).</li>" +
        "<li>You make one payment to PhandaHands online with Ozow instant EFT to lock in your booking. No cash needed.</li>" +
        "<li>We introduce you to your worker.</li><li>We pay your worker. You leave a review.</li></ol>" +
        (d.bookRef ? '<div class="card"><p><b>Your booking reference: ' + esc(d.bookRef) + "</b></p>" +
          (d.amount ? "<p>Total: <b>" + R(d.amount) + '</b>. You can pay now to lock in your booking. If your worker is not available, we will refund you in full.</p><p><a class="btn" href="' + payUrl(d.bookRef, d.amount, d.name, d.phone) + '">Pay ' + R(d.amount) + " now with Ozow</a></p>"
            : "<p>Once we confirm your worker we will send you the final amount and a link to pay securely with Ozow.</p>") + "</div>" : "") + resend +
        (d.worker ? '<p><a class="btn big" href="/book.html?worker=' + encodeURIComponent(d.worker) + '">Book ' + esc(d.workerName) + " again</a></p>" : "") +
        (d.ref ? '<div class="card hl"><b>Your referral code: ' + esc(d.ref) + "</b><p class='small'>Share it. When a friend books with it, you both get " + R(C.referral.customerDiscount) + ' off your next booking fee.</p><a class="btn small" href="https://wa.me/?text=' +
          encodeURIComponent("I use PhandaHands to book trusted workers. Use my code " + d.ref + " for R" + C.referral.customerDiscount + " off: " + C.siteUrl + "/book.html?ref=" + d.ref) + '" target="_blank" rel="noopener">Share on WhatsApp</a></div>' : "");
    }
    return html;
  }

  /* ---------- join ---------- */
  function initJoin() {
    var form = $("#join");
    $("#j-area").innerHTML = opts(allSuburbs(), "", "Choose your area");
    $("#j-travel").innerHTML = checks("travel", allSuburbs());
    $("#j-services").innerHTML = checks("services", (C.services || []).map(function (s) { return { v: s.id, l: s.label }; }));
    $("#j-days").innerHTML = checks("days", DAYS);
    $("#j-langs").innerHTML = checks("langs", C.languages || []);
    function hint() {
      var sel = checked(form, "services");
      $("#j-hint").innerHTML = sel.length ? "Suggested: " + sel.map(function (id) { var s = svc(id); return s.label + " " + R(s.rate[0]) + "&ndash;" + R(s.rate[1]) + "/hr"; }).join(" &middot; ") : "Choose your services to see suggested rates.";
    }
    form.addEventListener("change", hint); hint();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var sv = checked(form, "services");
      if (!sv.length) { alertBox("#j-err", "Please choose at least one service."); return; }
      var v = function (id) { return $(id).value.trim(); };
      var fields = [
        ["Full name", v("#j-name")], ["SA ID number", v("#j-id")], ["WhatsApp number", phone(v("#j-phone"))],
        ["Lives in", v("#j-area")], ["Will travel to", checked(form, "travel").join(", ")], ["Services", sv.map(svcLabel).join(", ")],
        ["Years of experience", v("#j-exp")], ["Hourly rate", "R" + v("#j-rate")], ["Days available", checked(form, "days").join(", ")],
        ["Languages", checked(form, "langs").join(", ")], ["Other language", v("#j-otherlang")], ["Short bio", v("#j-bio")],
        ["Reference 1 name", v("#j-r1n")], ["Reference 1 phone", phone(v("#j-r1p"))],
        ["Reference 2 name", v("#j-r2n")], ["Reference 2 phone", phone(v("#j-r2p"))],
        ["POPIA consent for ID and reference checks", "Yes"], ["Agrees to Worker Terms", "Yes"]];
      sendEmail(form, "New Worker Registration - PhandaHands", fields, "#j-err", function () { showThanks(form, { type: "join", name: v("#j-name").split(" ")[0] }); });
    });
  }
  function alertBox(sel, msg) { var el = $(sel); if (el) { el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: "center" }); } }

  /* ---------- business ---------- */
  function initBusiness() {
    var form = $("#biz");
    $("#z-service").innerHTML = opts((C.services || []).map(function (s) { return { v: s.id, l: s.label }; }), "", "Choose service");
    $("#z-duration").innerHTML = opts((C.durations || []).map(function (d) { return { v: d.id, l: d.label }; }).concat([{ v: "ongoing", l: "Ongoing / contract" }]), "full");
    function est() {
      var s = svc($("#z-service").value), d = dur($("#z-duration").value), n = parseInt($("#z-workers").value, 10) || 1;
      if (!s || !d) { $("#z-est").innerHTML = '<span class="small">Choose a service and duration for an estimate.</span>'; return ""; }
      var mid = (s.rate[0] + s.rate[1]) / 2, job = mid * d.hours * n, fee = Math.max(C.fees.businessMin, job * C.fees.businessPct / 100);
      var t = "Estimated job value " + R(job) + " (" + n + " x " + d.hours + " hrs x ~" + R(mid) + "/hr). Booking fee: " + R(fee) + " (" + C.fees.businessPct + "%, min " + R(C.fees.businessMin) + ").";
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

  /* ---------- home ---------- */
  function initHome() {
    var box = $("#home-workers"); if (!box) return;
    loadWorkers().then(function (all) { box.innerHTML = sortWorkers(all).slice(0, 3).map(card).join(""); });
  }

  header(); footer(); fillConfig();
  var page = document.body.getAttribute("data-page");
  var map = { workers: initWorkers, worker: initProfile, book: initBook, thanks: initThanks, join: initJoin, business: initBusiness, home: initHome, pay: initPay, paid: initPaid };
  if (map[page]) map[page]();
  if (page === "thanks") fillConfig();
})();
