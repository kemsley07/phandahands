/*
 * PhandaHands dashboards: the client and worker dashboard (/account.html), chat, and the extra admin tools
 * (last-update banner, booking site usage, team admins, notepads, unlocks, profiles, reviews, team messages).
 * Uses the helpers app.js puts on window.PH. Load it before app.js.
 */
(function () {
  function P() { return window.PH; }
  function get(u) {
    return fetch(u, { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) throw new Error(j.error || "Could not load."); return j; });
  }
  function when(ms) {
    if (!ms) return "";
    var d = new Date(ms);
    return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }) + " " + d.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });
  }
  function qs(k) { return new URLSearchParams(location.search).get(k); }
  function stars(n) { return new Array((n || 0) + 1).join("&#9733;") + '<span class="off">' + new Array(5 - (n || 0) + 1).join("&#9733;") + "</span>"; }
  function tabsHtml(list, on) {
    return '<div class="tabs wrap-tabs dash-tabs" role="tablist">' + list.map(function (t) {
      return '<button type="button" class="tab' + (t[0] === on ? " on" : "") + '" data-tab="' + t[0] + '">' + t[1] + '<i class="dot" data-dot="' + t[0] + '" hidden></i></button>';
    }).join("") + "</div>" + list.map(function (t) { return '<div class="pane" data-pane="' + t[0] + '"' + (t[0] === on ? "" : " hidden") + "></div>"; }).join("");
  }
  function wireTabs(box, onShow) {
    var $$ = P().$$;
    $$(".dash-tabs .tab", box).forEach(function (t) {
      t.addEventListener("click", function () {
        var k = t.getAttribute("data-tab");
        $$(".dash-tabs .tab", box).forEach(function (x) { x.classList.toggle("on", x === t); });
        $$(".pane", box).forEach(function (p) { if (p.parentNode === box) p.hidden = p.getAttribute("data-pane") !== k; });
        var u = new URL(location.href); u.searchParams.set("tab", k); u.searchParams.delete("worker"); history.replaceState(null, "", u.pathname + u.search);
        if (onShow) onShow(k);
      });
    });
  }
  function pane(box, k) { return box.querySelector('.pane[data-pane="' + k + '"]'); }

  /* ---------- chat ---------- */
  /* opts: { team: true for the admin's team inbox, worker: start or open a chat with this worker, onUnread(n) } */
  function chat(el, opts) {
    var H = P(), esc = H.esc, $ = H.$, $$ = H.$$, api = H.api;
    opts = opts || {};
    var team = !!opts.team, cur = null, last = 0, timer = null, listTimer = null, data = { threads: [], canStart: [] };
    el.innerHTML = '<div class="chat"><div class="chat-list"><p class="small">Loading...</p></div><div class="chat-main"><p class="small chat-empty">' +
      (team ? "Pick a conversation." : "Pick a conversation, or message the PhandaHands team.") + "</p></div></div>";
    var listEl = $(".chat-list", el), main = $(".chat-main", el);
    function q() { return team ? "&team=1" : ""; }
    function loadList() {
      return get("/api/chat/threads?x=1" + q()).then(function (j) {
        data = j;
        var unread = j.threads.filter(function (t) { return t.unread && (!cur || cur.id !== t.id); }).length;
        if (opts.onUnread) opts.onUnread(unread);
        var hasSupport = j.threads.some(function (t) { return t.kind === "support"; });
        listEl.innerHTML = (j.threads.length || j.canStart.length || !team ? "" : '<p class="small">No messages yet.</p>') + j.threads.map(function (t) {
          return '<button type="button" class="chat-item' + (cur && cur.id === t.id ? " on" : "") + '" data-id="' + esc(t.id) + '"><b>' + esc(t.title) + "</b>" + (t.unread && (!cur || cur.id !== t.id) ? ' <i class="dot"></i>' : "") +
            '<span class="small">' + esc(t.preview || "") + "</span><span class=\"small\">" + esc(when(t.last_at)) + "</span></button>";
        }).join("") + (team ? "" : (j.canStart || []).map(function (s) {
          return '<button type="button" class="chat-item new" data-worker="' + esc(s.worker) + '" data-on="' + (s.onChat ? 1 : 0) + '"><b>' + esc(s.name) + "</b><span class=\"small\">" + (s.onChat ? "Start a chat" : "Not on chat yet") + "</span></button>";
        }).join("") + (hasSupport ? "" : '<button type="button" class="chat-item new" data-support="1"><b>PhandaHands team</b><span class="small">Ask us anything</span></button>'));
        $$(".chat-item", listEl).forEach(function (b) {
          b.addEventListener("click", function () {
            if (b.getAttribute("data-id")) open(data.threads.filter(function (t) { return t.id === b.getAttribute("data-id"); })[0]);
            else if (b.getAttribute("data-support")) open({ id: null, kind: "support", title: "PhandaHands team", support: true });
            else open({ id: null, kind: "worker", title: b.querySelector("b").textContent, worker: b.getAttribute("data-worker"), offChat: b.getAttribute("data-on") === "0" });
          });
        });
        return j;
      }).catch(function (e) { listEl.innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
    }
    function bubble(m) {
      var who = m.mine ? "You" : m.role === "team" ? "PhandaHands team" : "";
      return '<div class="msg' + (m.mine ? " me" : "") + '"><p>' + esc(m.body).replace(/\n/g, "<br>") + '</p><span class="small">' + (who ? esc(who) + " &middot; " : "") + esc(when(m.at)) + "</span></div>";
    }
    function poll() {
      if (!cur || !cur.id || document.hidden) return;
      get("/api/chat/messages?thread=" + encodeURIComponent(cur.id) + "&after=" + last + q()).then(function (j) {
        if (!j.messages.length) return;
        var box = $(".msgs", main); if (!box) return;
        var stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
        var empty = $(".msgs-empty", box); if (empty) empty.remove();
        box.insertAdjacentHTML("beforeend", j.messages.map(bubble).join(""));
        last = j.messages[j.messages.length - 1].at;
        if (stick) box.scrollTop = box.scrollHeight;
      }).catch(function () {});
    }
    function open(t) {
      if (!t) return;
      cur = t; last = 0;
      $$(".chat-item", listEl).forEach(function (b) { b.classList.toggle("on", !!t.id && b.getAttribute("data-id") === t.id); });
      el.querySelector(".chat").classList.add("open");
      main.innerHTML = '<div class="chat-head"><button type="button" class="btn small ghost chat-back">Back</button><b>' + esc(t.title) + '</b></div><div class="msgs"><p class="small msgs-empty">' +
        (t.offChat ? "This worker isn't on PhandaHands chat yet. Please phone or WhatsApp them using the number on your Unlocked Contacts tab." : t.id ? "Loading..." : "Say hello. Your message starts the conversation.") + "</p></div>" +
        (t.offChat ? "" : '<form class="chat-form"><textarea rows="2" maxlength="2000" placeholder="Type a message" required></textarea><button class="btn green" type="submit">Send</button></form><p class="err" hidden></p>') +
        (team ? "" : '<p class="small">Keep it friendly. Never send ID numbers, bank details or passwords on chat.</p>');
      $(".chat-back", main).addEventListener("click", function () { el.querySelector(".chat").classList.remove("open"); cur = null; loadList(); });
      var form = $(".chat-form", main);
      if (form) {
        var ta = $("textarea", form);
        ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width:760px)").matches) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit")); } });
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var body = ta.value.trim(); if (!body) return;
          var btn = $("button", form), err = $(".err", main); btn.disabled = true; err.hidden = true;
          var payload = { body: body };
          if (cur.id) { payload.thread = cur.id; if (team) payload.team = true; }
          else if (cur.support) payload.support = true;
          else payload.worker = cur.worker;
          api("/api/chat/send", payload).then(function (r) {
            btn.disabled = false; ta.value = "";
            if (!cur.id) { cur.id = r.thread; loadList(); }
            poll();
          }).catch(function (x) { btn.disabled = false; err.textContent = x.message; err.hidden = false; });
        });
      }
      if (t.id) {
        get("/api/chat/messages?thread=" + encodeURIComponent(t.id) + q()).then(function (j) {
          var box = $(".msgs", main);
          box.innerHTML = j.messages.length ? j.messages.map(bubble).join("") : '<p class="small msgs-empty">No messages yet.</p>';
          if (j.messages.length) last = j.messages[j.messages.length - 1].at;
          box.scrollTop = box.scrollHeight;
          loadList();
        }).catch(function (e) { $(".msgs", main).innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
      }
    }
    loadList().then(function () {
      if (opts.worker) {
        var t = data.threads.filter(function (x) { return x.kind === "worker" && x.worker === opts.worker; })[0];
        var s = (data.canStart || []).filter(function (x) { return x.worker === opts.worker; })[0];
        if (t) open(t); else if (s) open({ id: null, kind: "worker", title: s.name, worker: s.worker, offChat: !s.onChat });
      }
    });
    clearInterval(timer); timer = setInterval(poll, 8000);
    clearInterval(listTimer); listTimer = setInterval(function () { if (!document.hidden) loadList(); }, 30000);
    return { refresh: loadList };
  }

  /* ---------- client and worker dashboard ---------- */
  function account(box, a) {
    var H = P(), esc = H.esc, $ = H.$, $$ = H.$$, R = H.R, u = a.user;
    var worker = u.role === "worker";
    var tabs = worker ? [["profile", "My profile"], ["messages", "Messages"], ["account", "Account"]]
      : [["unlocked", "Unlocked Contacts"], ["review", "Review Worker"], ["hired", "Hired Full Time"], ["messages", "Messages"], ["account", "Account"]];
    var on = qs("tab"); if (!tabs.some(function (t) { return t[0] === on; })) on = tabs[0][0];
    box.innerHTML = "<h1>Hi " + esc((u.name || "there").split(" ")[0]) + "</h1>" + tabsHtml(tabs, on);
    var chatStarted = false;
    function dot(k, n) { var d = box.querySelector('[data-dot="' + k + '"]'); if (d) d.hidden = !n; }
    function show(k) {
      if (k === "messages" && !chatStarted) { chatStarted = true; chat(pane(box, "messages"), { worker: qs("worker"), onUnread: function (n) { dot("messages", n); } }); }
    }
    wireTabs(box, show);
    // Unread badge on Messages even before the tab is opened.
    get("/api/chat/threads").then(function (j) { if (!chatStarted) dot("messages", j.threads.filter(function (t) { return t.unread; }).length); }).catch(function () {});

    // Account tab (both roles)
    var acc = pane(box, "account");
    acc.innerHTML = "<div class='card'><p><b>Name:</b> " + esc(u.name || "-") + "<br><b>Email:</b> " + esc(u.email || "-") + "</p></div>" +
      '<div id="acc-plus"></div><div id="acc-reqs"></div>' + (worker ? "" : '<div class="card"><h3>Find a worker</h3><p>Search vetted workers near you and unlock the one you want.</p><a class="btn" href="/workers.html">Find a worker</a></div>') +
      (a.admin ? '<div class="card hl"><h3>Admin</h3><p>The team dashboard.</p><a class="btn" href="/admin.html">Open admin</a></div>' : "") +
      '<p><button class="btn ghost" type="button" id="acc-out">Sign out</button></p>';
    $("#acc-out").addEventListener("click", H.signout);
    if (!worker) get("/api/plus/me").then(function (j) {
      var end = j.ends_at ? new Date(j.ends_at).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" }) : "";
      $("#acc-plus").innerHTML = j.active ? '<div class="card guarantee"><h3>PhandaHands Plus</h3><p>Active until <b>' + esc(end) + '</b>. Unlock any 5-star worker with one tap, with no unlock fee.</p><a class="btn small" href="/workers.html?five=1">See 5-star workers</a></div>'
        : '<div class="card hl"><h3>PhandaHands Plus</h3><p>' + R(j.fee) + ' a month for easy booking with 5-star workers: unlock them with one tap, no unlock fee.</p><a class="btn small" href="/plus.html">See Plus</a></div>';
    }).catch(function () {});
    get("/api/request/mine").then(function (j) {
      if (!j.requests.length) return;
      var st = { "new": "Received", matching: "Shortlisting candidates", interview: "Interviewing", placed: "Placed", sent: "Passed to a tradesperson", callout: "Call-out booked", quoted: "Quote given", won: "Job going ahead", lost: "Closed", cancelled: "Cancelled" };
      $("#acc-reqs").innerHTML = '<div class="card"><h3>Your care and quote requests</h3><table class="tbl">' + j.requests.map(function (x) {
        return "<tr><td><b>" + esc(x.id) + "</b><br><span class='small'>" + esc(x.what || (x.kind === "care" ? "Care" : "Quote job")) + "</span></td><td>" + esc(st[x.status] || x.status) + "</td></tr>";
      }).join("") + "</table></div>";
    }).catch(function () {});

    if (worker) { workerProfile(pane(box, "profile")); show(on); return; }

    // Client tabs
    var U = null;
    function loadMine() {
      return get("/api/unlock/mine").then(function (j) { U = j; renderUnlocked(); renderReview(); renderHired(); }).catch(function (e) {
        ["unlocked", "review", "hired"].forEach(function (k) { pane(box, k).innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
      });
    }
    function nameOf(wid) { var x = (U.unlocks || []).filter(function (z) { return z.worker === wid; })[0]; return x ? x.firstName : wid; }
    function renderUnlocked() {
      var el = pane(box, "unlocked"), hired = {};
      (U.hires || []).forEach(function (h) { hired[h.worker_id] = 1; });
      el.innerHTML = '<p class="muted">Workers whose contact details you unlocked for ' + R(U.fee) + ". Contact them directly to agree the work, days and pay.</p>" +
        (U.unlocks.length ? U.unlocks.map(function (x) {
          var c = x.contact || {}, tel = H.phone(c.phone || ""), wa = tel.replace(/[^0-9]/g, "");
          return '<div class="card"><h3>' + esc(c.name || x.firstName) + ' <span class="small">' + esc((x.services || []).map(H.svcLabel).join(", ")) + "</span></h3>" +
            (c.phone ? '<p><b>Phone:</b> <a href="tel:' + esc(tel) + '">' + esc(c.phone) + "</a>" + (c.email ? '<br><b>Email:</b> <a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a>" : "") + "</p>" : c.email ? '<p><b>Email:</b> <a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a></p>" : '<p class="small">Contact details are being updated. Message the PhandaHands team.</p>') +
            '<p class="small">Unlocked ' + esc(when(x.paid_at)) + (hired[x.worker] ? " &middot; <b>Hired full time</b>" : "") + '</p><div class="row">' +
            (c.phone ? '<a class="btn small" href="https://wa.me/' + esc(wa) + '">WhatsApp</a>' : "") +
            '<button type="button" class="btn small ghost go-msg" data-w="' + esc(x.worker) + '">Message</button>' +
            '<button type="button" class="btn small ghost go-rev" data-w="' + esc(x.worker) + '">Review</button>' +
            (hired[x.worker] ? "" : '<button type="button" class="btn small ghost go-hire" data-w="' + esc(x.worker) + '">Hired full time</button>') +
            '<a class="btn small ghost" href="/worker.html?id=' + encodeURIComponent(x.worker) + '">Profile</a></div></div>';
        }).join("") : '<div class="card"><p>You haven&#39;t unlocked anyone yet. Find a worker, open their profile and tap Request this worker.</p><a class="btn" href="/workers.html">Find a worker</a></div>');
      $$(".go-msg", el).forEach(function (b) { b.addEventListener("click", function () { var w = b.getAttribute("data-w"); chatStarted = false; pane(box, "messages").innerHTML = ""; history.replaceState(null, "", "/account.html?tab=messages&worker=" + encodeURIComponent(w)); clickTab("messages", w); }); });
      $$(".go-rev", el).forEach(function (b) { b.addEventListener("click", function () { clickTab("review"); var f = box.querySelector('.rev[data-w="' + b.getAttribute("data-w") + '"]'); if (f) f.scrollIntoView({ block: "center" }); }); });
      $$(".go-hire", el).forEach(function (b) { b.addEventListener("click", function () { clickTab("hired"); var s = $("#hire-w"); if (s) { s.value = b.getAttribute("data-w"); s.focus(); } }); });
    }
    function clickTab(k, w) {
      var t = box.querySelector('.dash-tabs .tab[data-tab="' + k + '"]');
      if (k === "messages" && w && !chatStarted) {
        $$(".dash-tabs .tab", box).forEach(function (x) { x.classList.toggle("on", x === t); });
        $$(".pane", box).forEach(function (p) { if (p.parentNode === box) p.hidden = p.getAttribute("data-pane") !== k; });
        chatStarted = true; chat(pane(box, "messages"), { worker: w, onUnread: function (n) { dot("messages", n); } }); return;
      }
      if (t) t.click();
    }
    function renderReview() {
      var el = pane(box, "review"), rv = U.reviews || {};
      var STATUS = { pending: "Waiting for the PhandaHands team to check it", approved: "Published on their profile", hidden: "Not published" };
      el.innerHTML = '<p class="muted">Tell other clients how it went. Reviews show on the worker&#39;s profile once the PhandaHands team has checked them.</p>' +
        (U.unlocks.length ? U.unlocks.map(function (x) {
          var r = rv[x.worker] || {};
          return '<form class="card rev" data-w="' + esc(x.worker) + '"><h3>' + esc(x.firstName) + "</h3>" + (r.status ? '<p class="small">Your review: ' + esc(STATUS[r.status] || r.status) + "</p>" : "") +
            '<div class="f"><label>Stars</label><div class="starpick">' + [1, 2, 3, 4, 5].map(function (n) {
              return '<label><input type="radio" name="s-' + esc(x.worker) + '" value="' + n + '"' + (r.stars === n ? " checked" : "") + "><span>" + n + " &#9733;</span></label>";
            }).join("") + "</div></div>" +
            '<div class="f"><label>Your review</label><textarea maxlength="1000" placeholder="What did they do? Were they on time? Would you book them again?">' + esc(r.text || "") + "</textarea></div>" +
            '<p class="err" hidden></p><button class="btn small" type="submit">' + (r.status ? "Update review" : "Send review") + '</button> <span class="small saved" hidden>Thank you, sent.</span></form>';
        }).join("") : '<div class="card"><p>Once you unlock a worker and they do the work, you can review them here.</p></div>');
      $$(".rev", el).forEach(function (f) {
        f.addEventListener("submit", function (e) {
          e.preventDefault();
          var s = f.querySelector("input[type=radio]:checked"), err = $(".err", f), btn = $("button", f);
          err.hidden = true; btn.disabled = true;
          H.api("/api/review", { worker: f.getAttribute("data-w"), stars: s ? s.value : 0, text: $("textarea", f).value }).then(function () {
            btn.disabled = false; $(".saved", f).hidden = false;
          }).catch(function (x) { btn.disabled = false; err.textContent = x.message; err.hidden = false; });
        });
      });
    }
    function renderHired() {
      var el = pane(box, "hired");
      var hires = U.hires || [], placements = U.placements || [];
      var notHired = U.unlocks.filter(function (x) { return !hires.some(function (h) { return h.worker_id === x.worker; }); });
      el.innerHTML = '<p class="muted">Workers you&#39;ve taken on full time. It keeps their details in one place, and helps us know who is busy.</p>' +
        (hires.length || placements.length ? hires.map(function (h) {
          return '<div class="card"><h3>' + esc(nameOf(h.worker_id)) + "</h3><p class=\"small\">" + (h.since ? "Since " + esc(h.since.split("-").reverse().join("/")) : "Hired") + (h.note ? " &middot; " + esc(h.note) : "") + '</p><div class="row"><a class="btn small ghost" href="/worker.html?id=' + encodeURIComponent(h.worker_id) + '">Profile</a><button type="button" class="btn small ghost un-hire" data-w="' + esc(h.worker_id) + '">No longer working for me</button></div></div>';
        }).join("") + placements.map(function (p) {
          return '<div class="card guarantee"><h3>' + esc(p.what) + (p.who ? ": " + esc(p.who) : "") + '</h3><p class="small">Placed through PhandaHands &middot; ref ' + esc(p.id) + (p.model ? " &middot; " + (p.model === "subscription" ? "subscription" : "private placement") : "") + "</p></div>";
        }).join("") : '<div class="card"><p>No one yet.</p></div>') +
        (notHired.length ? '<form class="card" id="hire-f"><h3>Add someone you hired full time</h3><div class="two-col"><div class="f"><label for="hire-w">Worker</label><select id="hire-w">' + H.opts(notHired.map(function (x) { return { v: x.worker, l: x.firstName }; }), "") + '</select></div>' +
          '<div class="f"><label for="hire-since">Started on</label><input id="hire-since" type="date"></div></div><div class="f"><label for="hire-note">Note <span class="req">(optional)</span></label><input id="hire-note" maxlength="300" placeholder="e.g. Mon to Fri, live-out"></div><p class="err" hidden></p><button class="btn small" type="submit">Save</button></form>' : "");
      $$(".un-hire", el).forEach(function (b) { b.addEventListener("click", function () { H.api("/api/hire", { worker: b.getAttribute("data-w"), hired: false }).then(loadMine).catch(function (x) { alert(x.message); }); }); });
      var f = $("#hire-f");
      if (f) f.addEventListener("submit", function (e) {
        e.preventDefault();
        H.api("/api/hire", { worker: $("#hire-w").value, since: $("#hire-since").value, note: $("#hire-note").value }).then(loadMine).catch(function (x) { var er = $(".err", f); er.textContent = x.message; er.hidden = false; });
      });
    }
    ["unlocked", "review", "hired"].forEach(function (k) { pane(box, k).innerHTML = "<p>Loading...</p>"; });
    loadMine();
    show(on);
  }
  function workerProfile(el) {
    var H = P(), esc = H.esc;
    el.innerHTML = '<div id="wp-reg"><p>Loading...</p></div><div id="wp-prof"></div>';
    var DOCS = { avatar: "Profile photo", id: "ID", cv: "CV", police: "Police clearance", firstaid: "First aid", cert: "Trade certificate", bizdoc: "Company registration" };
    get("/api/worker/me").then(function (j) {
      var w = el.querySelector("#wp-reg");
      if (j.registration) {
        var st = { "new": "Received: we will check your ID and call your references.", checking: "We are checking your ID and references.", approved: "Approved: your profile is being set up.", declined: "Not approved. Please message the PhandaHands team if you have questions." }[j.registration.status] || "Received";
        var sent = j.uploads.filter(function (x) { return x.sent; });
        w.innerHTML = '<div class="card guarantee"><h3>Your registration</h3><p><b>Reference:</b> ' + esc(j.registration.id) + "<br><b>Status:</b> " + esc(st) + "</p>" +
          '<p class="small">Documents sent: ' + esc(sent.map(function (x) { return DOCS[x.kind] || x.kind; }).join(", ") || "none") + ". Only the PhandaHands team can see your documents.</p>" +
          (sent.some(function (x) { return x.kind === "avatar"; }) ? "" : '<p class="small">No profile photo yet. <a href="/join.html">Send your registration again with a photo</a>, or send one to the PhandaHands team on Messages.</p>') + "</div>";
      } else {
        w.innerHTML = '<div class="card hl"><h3>Finish your worker registration</h3><p>Fill in your details, add a photo and upload your ID to join PhandaHands.</p><a class="btn" href="/join.html">Register now</a></div>';
      }
    }).catch(function () {});
    get("/api/worker/profile").then(function (j) {
      if (!j.profile) return;
      var p = j.profile;
      el.querySelector("#wp-prof").innerHTML = '<div class="card"><h3>Your public profile</h3><p>' + (p.published ? "Live on Find a worker." : "Not showing yet. The PhandaHands team will publish it.") + "</p>" +
        '<p class="small">' + p.unlocks + " client" + (p.unlocks === 1 ? " has" : "s have") + " unlocked your contact details so far.</p>" +
        (p.published ? '<a class="btn small ghost" href="/worker.html?id=' + encodeURIComponent(p.id) + '">See your profile</a>' : "") + "</div>";
    }).catch(function () {});
  }

  /* ---------- admin extras ---------- */
  function admin(box, a) {
    var H = P(), esc = H.esc, $ = H.$, $$ = H.$$, R = H.R, api = H.api, C = H.C;
    var top = box.querySelector("#adm-top");
    get("/api/admin/extras").then(function (X) {
      var U = X.usage, up = X.updates[0] || {};
      var stamp = X.deployedAt ? when(Date.parse(X.deployedAt)) : (up.date || "").split("-").reverse().join("/");
      var html = '<div class="card hl update-banner"><p class="small">Last site update: <b>' + esc(stamp) + "</b></p><h3>" + esc(up.title || "") + "</h3><ul>" + (up.summary || []).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul>" +
        (X.updates.length > 1 ? "<details><summary class=\"small\">Earlier updates</summary>" + X.updates.slice(1).map(function (x) { return '<p class="small"><b>' + esc(x.date.split("-").reverse().join("/")) + ": " + esc(x.title) + "</b><br>" + esc((x.summary || []).join(" ")) + "</p>"; }).join("") + "</details>" : "") + "</div>";
      if (!X.payments.on) html += '<p class="err">Unlocks and Plus can&#39;t take payments yet: the Payfast secrets (PAYFAST_MERCHANT_ID, PAYFAST_MERCHANT_KEY, PAYFAST_PASSPHRASE) aren&#39;t set in Cloudflare. Clients see a message to try again soon.</p>';
      else if (X.payments.test) html += '<p class="badge warn">Payfast is in SANDBOX mode: no real money is taken.</p>';
      html += '<div class="tiles usage">' +
        '<div class="tile hl"><b>' + U.users + '</b><span>Booking site users</span><small>' + U.users30 + " in 30 days &middot; " + U.views30 + " views of Find a worker and booking pages</small></div>" +
        '<div class="tile hl"><b>' + R(X.money.total) + "</b><span>Money in</span><small>" + R(X.money.total30) + " in 30 days &middot; unlocks " + R(X.money.unlocks) + " &middot; bookings " + R(X.money.bookings) + " &middot; placements " + R(X.money.placements) + " &middot; quote fees " + R(X.money.quotes) + " &middot; Plus " + R(X.money.plus) + "</small></div>" +
        '<div class="tile"><b>' + X.money.plusMembers + "</b><span>Plus members</span><small>active now, " + R(X.plusFee) + " a month</small></div>" +
        '<div class="tile"><b>' + (X.money.bookingsDone + X.money.bookingsPaid) + "</b><span>Bookings completed</span><small>" + X.money.bookingsDone + " done &middot; " + X.money.bookingsPaid + " paid, not done yet</small></div>" +
        '<div class="tile"><b>' + U.unlocksPaid + "</b><span>Contacts unlocked</span><small>" + R(U.unlockRevenue) + " paid in total</small></div>" +
        '<div class="tile"><b>' + U.unreadSupport + "</b><span>Unread team chats</span><small>" + U.messages7 + " messages this week</small></div></div>";
      html += '<div class="grid two"><div class="card" id="adm-team"></div><div class="card" id="adm-notes"></div></div>';
      top.innerHTML = html;
      team(X); notes(X);
      unlocks(X); profiles(X); reviews(X);
      if (U.unreadSupport) { var t = box.querySelector('.tab[data-tab="m"]'); if (t) t.textContent = "Messages (" + U.unreadSupport + " new)"; }
      var mStarted = false, mt = box.querySelector('.tab[data-tab="m"]');
      if (mt) mt.addEventListener("click", function () { if (!mStarted) { mStarted = true; var mp = box.querySelector('.pane[data-pane="m"]'); mp.innerHTML = '<div id="bc"></div><div id="team-chat"></div>'; broadcast($("#bc", mp), X); chat($("#team-chat", mp), { team: true }); } });
    }).catch(function (e) { top.innerHTML = '<p class="err">Could not load the team tools: ' + esc(e.message) + "</p>"; });

    /* One message to every registered worker: in their PhandaHands chat, and a WhatsApp list to send it by hand. */
    function broadcast(el, X) {
      var draft = "Hi {name}, thank you for signing up with PhandaHands. We're building the platform step by step and slowly getting to where we need to be. We'll let you know as soon as clients can find you on the site. Thank you for your patience. The PhandaHands team";
      el.innerHTML = '<details class="card hl"><summary><b>Message all registered workers</b> <span class="small">' + X.registeredWorkers + " worker" + (X.registeredWorkers === 1 ? "" : "s") + "</span></summary>" +
        '<p class="small">{name} becomes each worker&#39;s first name. Sending puts it in their PhandaHands Messages. They see it when they sign in, so you can also send it on WhatsApp below.</p>' +
        '<textarea id="bc-text" rows="5" maxlength="2000">' + esc(draft) + '</textarea><p class="err" hidden id="bc-err"></p><div class="row"><button type="button" class="btn small" id="bc-send">Send to all ' + X.registeredWorkers + ' in PhandaHands chat</button><button type="button" class="btn small ghost" id="bc-wa">Show WhatsApp list</button></div><div id="bc-list"></div></details>';
      $("#bc-send").addEventListener("click", function () {
        var txt = $("#bc-text").value;
        if (!confirm("Send this to all " + X.registeredWorkers + " registered workers?")) return;
        var b = $("#bc-send"); b.disabled = true;
        api("/api/admin/broadcast", { body: txt }).then(function (r) { b.textContent = "Sent to " + r.sent; }).catch(function (e) { b.disabled = false; var er = $("#bc-err"); er.textContent = e.message; er.hidden = false; });
      });
      $("#bc-wa").addEventListener("click", function () {
        get("/api/admin/worker-list").then(function (j) {
          var txt = $("#bc-text").value;
          $("#bc-list").innerHTML = '<table class="tbl">' + j.workers.map(function (w) {
            var first = (w.name || "").split(" ")[0] || "there", num = H.phone(w.phone || "").replace(/[^0-9]/g, "");
            return "<tr><td>" + esc(w.name || "-") + '<br><span class="small">' + esc(w.phone || "no number") + " &middot; " + esc(w.status) + "</span></td><td>" + (num ? '<a class="btn small" target="_blank" rel="noopener" href="https://wa.me/' + esc(num) + "?text=" + encodeURIComponent(txt.replace(/\{name\}/g, first)) + '">WhatsApp</a>' : "") + "</td></tr>";
          }).join("") + "</table>";
        }).catch(function (e) { $("#bc-list").innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
      });
    }
    function team(X) {
      var el = $("#adm-team");
      el.innerHTML = "<h3>Team admins</h3><p class=\"small\">Admins sign in on this page with <b>Continue with Google</b>, using the Google account for their email.</p><table class=\"tbl\">" +
        X.team.owners.map(function (e) { return "<tr><td>" + esc(e) + '</td><td class="small">Owner</td></tr>'; }).join("") +
        X.team.added.map(function (t) { return "<tr><td>" + esc(t.email) + '<br><span class="small">added by ' + esc(t.added_by || "") + "</span></td><td>" + (X.owner ? '<button type="button" class="btn small ghost t-rm" data-e="' + esc(t.email) + '">Remove</button>' : '<span class="small">Admin</span>') + "</td></tr>"; }).join("") + "</table>" +
        (X.owner ? '<form id="t-add" class="row"><input type="email" id="t-email" placeholder="second.admin@gmail.com" required><button class="btn small" type="submit">Add admin</button></form><p class="err" hidden id="t-err"></p>' : '<p class="small">Only an owner can add or remove admins.</p>');
      $$(".t-rm", el).forEach(function (b) { b.addEventListener("click", function () { if (!confirm("Remove " + b.getAttribute("data-e") + " as an admin?")) return; api("/api/admin/team", { email: b.getAttribute("data-e"), action: "remove" }).then(function () { location.reload(); }).catch(function (e) { alert(e.message); }); }); });
      var f = $("#t-add");
      if (f) f.addEventListener("submit", function (e) { e.preventDefault(); api("/api/admin/team", { email: $("#t-email").value }).then(function () { location.reload(); }).catch(function (x) { var er = $("#t-err"); er.textContent = x.message; er.hidden = false; }); });
    }
    function notes(X) {
      var el = $("#adm-notes"), mine = X.notes.filter(function (n) { return n.mine; })[0] || { body: "" };
      var others = X.notes.filter(function (n) { return !n.mine && n.body; });
      el.innerHTML = "<h3>My notepad</h3><p class=\"small\">Only you can edit this. Notes, bugs, changes to ask for. Saves as you type.</p>" +
        '<textarea id="n-body" rows="8" maxlength="20000" placeholder="e.g. Bug: the area filter misses Hilton. Change: add Pinetown.">' + esc(mine.body) + '</textarea><p class="small" id="n-st">' + (mine.updated_at ? "Saved " + esc(when(mine.updated_at)) : "") + "</p>" +
        others.map(function (n) { return '<details class="note-other"><summary><b>' + esc(n.email) + "&#39;s notepad</b> <span class=\"small\">" + esc(when(n.updated_at)) + '</span></summary><div class="note-ro">' + esc(n.body).replace(/\n/g, "<br>") + "</div></details>"; }).join("");
      var t = $("#n-body"), st = $("#n-st"), timer = null, lastSaved = mine.body;
      function save() {
        if (t.value === lastSaved) return;
        var v = t.value; st.textContent = "Saving...";
        api("/api/admin/note", { body: v }).then(function () { lastSaved = v; st.textContent = "Saved " + when(Date.now()); }).catch(function (e) { st.textContent = "Not saved: " + e.message; });
      }
      t.addEventListener("input", function () { clearTimeout(timer); st.textContent = "Typing..."; timer = setTimeout(save, 1200); });
      t.addEventListener("blur", save);
      window.addEventListener("beforeunload", function (e) { if (t.value !== lastSaved) { save(); e.preventDefault(); } });
    }
    function unlocks(X) {
      var el = box.querySelector('.pane[data-pane="u"]');
      var S = { pending: "Pending", paid: "Paid", failed: "Failed", abandoned: "Abandoned", cancelled: "Cancelled" };
      el.innerHTML = '<p class="small">Clients pay ' + R(X.fee) + " through Payfast to unlock a worker&#39;s contact details. A client who paid another way (or deserves a free one) can be given an unlock below.</p>" +
        (X.unlocks.length ? '<div class="card"><table class="tbl"><tr><th>Client and worker</th><th>Status</th><th></th></tr>' + X.unlocks.map(function (u) {
          return "<tr><td>" + esc(u.account.name || "-") + '<br><span class="small">' + esc(u.account.email || "") + " &rarr; " + esc(u.worker) + " &middot; " + esc(u.id) + " &middot; " + esc(when(u.created_at)) + "</span>" +
            (u.area || u.service || u.phone ? '<br><span class="small">' + esc([u.service, u.area, u.phone].filter(Boolean).join(" &middot; ")) + "</span>" : "") +
            (u.notified === 1 ? '<br><span class="small">Worker told to expect the call</span>' : u.notified === 2 ? '<br><span class="small err">Worker isn&#39;t on PhandaHands chat: let them know this client will call</span>' : "") + "</td><td>" + esc(S[u.status] || u.status) + (u.amount ? " " + R(u.amount) : "") + (u.provider_ref ? '<br><span class="small">' + esc(u.provider_ref) + "</span>" : "") + "</td><td>" +
            (u.status === "paid" ? "" : '<button type="button" class="btn small ghost u-act" data-a="paid" data-id="' + esc(u.id) + '">Mark paid</button>') + "</td></tr>";
        }).join("") + "</table></div>" : "<p>No unlocks yet.</p>") +
        "<h3>PhandaHands Plus</h3>" + (X.memberships.length ? '<div class="card"><table class="tbl"><tr><th>Member</th><th>Status</th></tr>' + X.memberships.map(function (m) {
          return "<tr><td>" + esc(m.account.name || "-") + '<br><span class="small">' + esc(m.account.email || "") + " &middot; " + esc(m.id) + " &middot; " + esc(when(m.created_at)) + "</span></td><td>" + esc(S[m.status] || m.status) + (m.amount ? " " + R(m.amount) : "") +
            (m.status === "paid" && m.ends_at ? '<br><span class="small">until ' + esc(when(m.ends_at)) + "</span>" : "") + (m.provider_ref ? '<br><span class="small">' + esc(m.provider_ref) + "</span>" : "") + "</td></tr>";
        }).join("") + "</table></div>" : "<p>No Plus members yet.</p>") +
        '<form class="card" id="gp-f"><h3>Give a client a month of Plus</h3><div class="two-col"><div class="f"><label>Client&#39;s account email</label><input id="gp-email" type="email" required></div><div class="f"><label>Amount paid (R)</label><input id="gp-amt" type="number" min="0" value="0"></div></div><div class="f"><label>Note</label><input id="gp-note" maxlength="80" placeholder="e.g. paid by EFT 30/12"></div><p class="err" hidden></p><button class="btn small" type="submit">Give 30 days of Plus</button></form>' +
        '<form class="card" id="g-f"><h3>Give a client an unlock</h3><div class="two-col"><div class="f"><label>Client&#39;s account email</label><input id="g-email" type="email" required></div><div class="f"><label>Worker</label><select id="g-w">' +
        H.opts(workerOptions(X), "") + '</select></div></div><div class="two-col"><div class="f"><label>Amount paid (R)</label><input id="g-amt" type="number" min="0" value="0"></div><div class="f"><label>Note</label><input id="g-note" maxlength="80" placeholder="e.g. paid by EFT 30/12"></div></div><p class="err" hidden></p><button class="btn small" type="submit">Give unlock</button></form>';
      $$(".u-act", el).forEach(function (b) {
        b.addEventListener("click", function () {
          var act = b.getAttribute("data-a"), note = "";
          if (act === "paid") { note = prompt("How was it paid? (e.g. EFT 30/12)"); if (note === null) return; }
          api("/api/admin/unlock", { id: b.getAttribute("data-id"), action: act, note: note }).then(function () { location.reload(); }).catch(function (e) { alert(e.message); });
        });
      });
      $("#gp-f").addEventListener("submit", function (e) {
        e.preventDefault();
        api("/api/admin/grant-plus", { email: $("#gp-email").value, amount: $("#gp-amt").value, note: $("#gp-note").value }).then(function () { location.reload(); })
          .catch(function (x) { var er = $("#gp-f .err"); er.textContent = x.message; er.hidden = false; });
      });
      $("#g-f").addEventListener("submit", function (e) {
        e.preventDefault();
        api("/api/admin/grant", { email: $("#g-email").value, worker: $("#g-w").value, amount: $("#g-amt").value, note: $("#g-note").value }).then(function () { location.reload(); })
          .catch(function (x) { var er = $("#g-f .err"); er.textContent = x.message; er.hidden = false; });
      });
    }
    function workerOptions(X) {
      var o = X.listed.map(function (w) { return { v: w.id, l: w.firstName + " (" + w.id + (w.sample ? ", sample" : "") + ")" }; });
      X.profiles.filter(function (p) { return p.public; }).forEach(function (p) { o.push({ v: p.worker_id, l: p.public.firstName + " (" + p.worker_id + ")" }); });
      return o;
    }
    function profiles(X) {
      var el = box.querySelector('.pane[data-pane="p"]');
      var byReg = {}; X.profiles.forEach(function (p) { if (p.reg_id) byReg[p.reg_id] = p; });
      var contactOnly = {}; X.profiles.forEach(function (p) { if (!p.public) contactOnly[p.worker_id] = p; });
      var waiting = X.approved.filter(function (r) { return !byReg[r.id]; });
      var labelToId = {}; (C.services || []).forEach(function (s) { labelToId[s.label] = s.id; });
      function fromReg(r) {
        var d = r.data || {}, full = d["Full name"] || d["Contact person"] || r.account.name || "";
        var slug = (full.split(" ")[0] || "worker").toLowerCase().replace(/[^a-z]/g, "") + "-" + r.id.slice(2, 6).toLowerCase();
        return { worker_id: slug, reg_id: r.id, avatar: r.avatar, consent: d["Consent to share name and number with clients who unlock"] === "Yes",
          public: { firstName: full.split(" ")[0], services: String(d["Services"] || "").split(", ").map(function (l) { return labelToId[l] || ""; }).filter(Boolean),
            skills: String(d["Skills"] || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean),
            areas: [d["Lives in"]].concat(String(d["Will travel to"] || "").split(", ")).filter(Boolean).filter(function (v, i, a) { return a.indexOf(v) === i; }),
            days: String(d["Days available"] || "").split(", ").filter(Boolean), languages: String(d["Languages"] || "").split(", ").concat(d["Other language"] ? [d["Other language"]] : []).filter(Boolean),
            experienceYears: d["Years of experience"] || 0, bio: d["Short bio"] || "", verifiedId: true, verifiedRefs: true, business: d["Registering as"] === "Business" },
          contact: { name: full, phone: d["WhatsApp number"] || "", email: r.account.email || "" }, published: true, isNew: true };
      }
      function form(p) {
        var pub = p.public || {};
        var chk = function (k, l) { return '<label class="chk"><input type="checkbox" data-p="' + k + '"' + (pub[k] ? " checked" : "") + "> " + l + "</label>"; };
        return '<form class="pf" data-reg="' + esc(p.reg_id || "") + '" data-new="' + (p.isNew ? 1 : 0) + '">' +
          (p.isNew && !p.consent ? '<p class="err">This worker registered before the consent to share their number existed. Get their OK (WhatsApp or chat) before you publish or save their number.</p>' : "") +
          '<div class="two-col"><div class="f"><label>Worker id (in the profile link)</label><input data-k="worker_id" value="' + esc(p.worker_id) + '"' + (p.isNew ? "" : " readonly") + '></div><div class="f"><label>First name shown</label><input data-p="firstName" value="' + esc(pub.firstName || "") + '"></div></div>' +
          '<div class="f"><label>Services (ids, comma separated)</label><input data-p="services" value="' + esc((pub.services || []).join(", ")) + '"><p class="small">' + esc((C.services || []).map(function (s) { return s.id; }).join(", ")) + "</p></div>" +
          '<div class="f"><label>Skills (comma separated)</label><input data-p="skills" value="' + esc((pub.skills || []).join(", ")) + '"></div>' +
          '<div class="f"><label>Areas (comma separated, as in config.js)</label><input data-p="areas" value="' + esc((pub.areas || []).join(", ")) + '"></div>' +
          '<div class="two-col"><div class="f"><label>Days</label><input data-p="days" value="' + esc((pub.days || []).join(", ")) + '"></div><div class="f"><label>Languages</label><input data-p="languages" value="' + esc((pub.languages || []).join(", ")) + '"></div></div>' +
          '<div class="two-col"><div class="f"><label>Years of experience</label><input type="number" data-p="experienceYears" value="' + esc(pub.experienceYears || 0) + '"></div><div class="f"><label>Photo</label><p class="small">' + (p.avatar || p.photo_id ? "From their registration" : "None uploaded") + "</p></div></div>" +
          '<div class="f"><label>Bio</label><textarea data-p="bio" maxlength="400">' + esc(pub.bio || "") + "</textarea></div>" +
          '<div class="checks">' + chk("verifiedId", "ID checked") + chk("verifiedRefs", "References checked") + chk("verifiedPolice", "Police clearance checked") + chk("firstAid", "First aid") + chk("business", "Business") + chk("featured", "Featured") + "</div>" +
          "<h4>Contact details clients unlock</h4>" + contactFields(p.contact) +
          '<label class="chk"><input type="checkbox" data-k="published"' + (p.published ? " checked" : "") + '> Show on Find a worker</label>' +
          '<p class="err" hidden></p><div class="row"><button class="btn small" type="submit">' + (p.isNew ? "Create profile" : "Save") + "</button>" + (p.isNew ? "" : '<button type="button" class="btn small ghost pf-del">Delete profile</button>') + '</div><span class="small saved" hidden>Saved</span></form>';
      }
      function contactFields(c) {
        c = c || {};
        return '<div class="two-col"><div class="f"><label>Full name</label><input data-c="name" value="' + esc(c.name || "") + '"></div><div class="f"><label>Phone / WhatsApp</label><input data-c="phone" value="' + esc(c.phone || "") + '"></div></div><div class="f"><label>Email <span class="req">(optional)</span></label><input data-c="email" type="email" value="' + esc(c.email || "") + '"></div>';
      }
      var html = '<p class="small">A worker appears on Find a worker once they have a profile here (or are in workers.json), and a client can unlock them once they have contact details. Phone numbers are never public: the site only sends them to clients who paid.</p>';
      html += "<h3>Approved, no profile yet (" + waiting.length + ")</h3>" + (waiting.length ? waiting.map(function (r) {
        var p = fromReg(r);
        return '<details class="card"><summary>' + esc(p.contact.name) + ' <span class="small">' + esc(r.id) + (p.consent ? "" : " &middot; no consent recorded") + "</span></summary>" + form(p) + "</details>";
      }).join("") : '<p class="small">None. Approve a registration on the Workers tab first.</p>');
      var pubs = X.profiles.filter(function (p) { return p.public; });
      html += "<h3>Profiles (" + pubs.length + ")</h3>" + (pubs.length ? pubs.map(function (p) {
        return '<details class="card"><summary>' + esc(p.public.firstName) + ' <span class="small">' + esc(p.worker_id) + " &middot; " + (p.published ? "showing" : "hidden") + " &middot; " + (p.contact && (p.contact.phone || p.contact.email) ? "contact set" : "<b>no contact</b>") + "</span></summary>" + form(p) + "</details>";
      }).join("") : '<p class="small">None yet.</p>');
      html += '<h3>Contact details for workers in workers.json</h3><div class="card"><table class="tbl">' + X.listed.map(function (w) {
        var c = (contactOnly[w.id] || {}).contact || {};
        return '<tr><td><b>' + esc(w.firstName) + '</b> <span class="small">' + esc(w.id) + (w.sample ? " (sample)" : "") + "</span></td><td>" + (c.phone || c.email ? esc(c.name || "") + " " + esc(c.phone || "") + " " + esc(c.email || "") : '<span class="small">not set, so it can&#39;t be unlocked</span>') + "</td></tr>";
      }).join("") + '</table><form id="lc-f"><div class="f"><label>Worker</label><select id="lc-w">' + H.opts(X.listed.map(function (w) { return { v: w.id, l: w.firstName + " (" + w.id + ")" }; }), "") + "</select></div>" + contactFields({}) +
        '<p class="err" hidden></p><button class="btn small" type="submit">Save contact</button></form></div>';
      el.innerHTML = html;
      $$("form.pf", el).forEach(function (f) {
        f.addEventListener("submit", function (e) {
          e.preventDefault();
          var pub = {}, contact = {};
          $$("[data-p]", f).forEach(function (i) { pub[i.getAttribute("data-p")] = i.type === "checkbox" ? i.checked : i.value; });
          ["services", "skills", "areas", "days", "languages"].forEach(function (k) { pub[k] = String(pub[k] || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean); });
          $$("[data-c]", f).forEach(function (i) { contact[i.getAttribute("data-c")] = i.value; });
          var body = { worker_id: f.querySelector('[data-k="worker_id"]').value, public: pub, contact: contact, published: f.querySelector('[data-k="published"]').checked, reg_id: f.getAttribute("data-reg") };
          var er = $(".err", f); er.hidden = true;
          api("/api/admin/profile", body).then(function () { if (f.getAttribute("data-new") === "1") location.reload(); else { var s = $(".saved", f); s.hidden = false; setTimeout(function () { s.hidden = true; }, 2500); } })
            .catch(function (x) { er.textContent = x.message; er.hidden = false; });
        });
        var del = $(".pf-del", f);
        if (del) del.addEventListener("click", function () {
          if (!confirm("Delete this profile? It disappears from Find a worker. Clients who unlocked it keep nothing new.")) return;
          api("/api/admin/profile", { worker_id: f.querySelector('[data-k="worker_id"]').value, action: "delete" }).then(function () { location.reload(); }).catch(function (x) { alert(x.message); });
        });
      });
      var lc = $("#lc-f");
      if (lc) {
        function fill() { var c = (contactOnly[$("#lc-w").value] || {}).contact || {}; $$("[data-c]", lc).forEach(function (i) { i.value = c[i.getAttribute("data-c")] || ""; }); }
        $("#lc-w").addEventListener("change", fill); fill();
        lc.addEventListener("submit", function (e) {
          e.preventDefault();
          var contact = {}; $$("[data-c]", lc).forEach(function (i) { contact[i.getAttribute("data-c")] = i.value; });
          api("/api/admin/profile", { worker_id: $("#lc-w").value, contact: contact }).then(function () { location.reload(); }).catch(function (x) { var er = $(".err", lc); er.textContent = x.message; er.hidden = false; });
        });
      }
    }
    function reviews(X) {
      var el = box.querySelector('.pane[data-pane="r"]');
      var pend = X.reviews.filter(function (r) { return r.status === "pending"; }).length;
      var t = box.querySelector('.tab[data-tab="r"]'); if (t && pend) t.textContent = "Reviews (" + pend + " new)";
      el.innerHTML = '<p class="small">Clients can review workers they unlocked. A review shows on the worker&#39;s profile once you publish it.</p>' + (X.reviews.length ? X.reviews.map(function (r) {
        return '<div class="card"><p><span class="stars">' + stars(r.stars) + "</span> <b>" + esc(r.worker) + '</b> <span class="small">by ' + esc(r.account.name || "") + " (" + esc(r.account.email || "") + ") &middot; " + esc(when(r.created_at)) + "</span></p><p>" + esc(r.text) + '</p><div class="row">' +
          (r.status === "approved" ? '<span class="badge ok">Published</span><button type="button" class="btn small ghost rv-act" data-s="hidden" data-id="' + esc(r.id) + '">Hide</button>'
            : '<button type="button" class="btn small rv-act" data-s="approved" data-id="' + esc(r.id) + '">Publish</button>' + (r.status === "hidden" ? '<span class="badge warn">Hidden</span>' : '<button type="button" class="btn small ghost rv-act" data-s="hidden" data-id="' + esc(r.id) + '">Hide</button>')) + "</div></div>";
      }).join("") : "<p>No reviews yet.</p>");
      $$(".rv-act", el).forEach(function (b) { b.addEventListener("click", function () { api("/api/admin/review", { id: b.getAttribute("data-id"), status: b.getAttribute("data-s") }).then(function () { location.reload(); }).catch(function (e) { alert(e.message); }); }); });
    }
  }

  window.PHDash = { account: account, admin: admin, chat: chat };
})();
