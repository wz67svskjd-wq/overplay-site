// Overplay accounts: Supabase auth (Overplay project only), nav state, and game records.
(function () {
  // Free accounts opened by the founder on 20 Dec 2026 (closed 19 Dec until launch). Set to false to close sign-up and sign-in again.
  // The team can still sign in on their own device by opening account?team=1 once (account?team=0 undoes it).
  const ACCOUNTS_OPEN = true;
  const CFG = window.OP_MP || {};
  let resolveReady; const ready = new Promise(r => (resolveReady = r));
  const state = { sb: null, user: null, profile: null, tables: null };
  function load(src) { return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); }); }
  // your own profile row, private fields included (picture under review, payment date): those are not readable for anyone else
  async function myProfile() {
    const r = await state.sb.rpc("my_profile");
    if (!r.error) return { data: Array.isArray(r.data) ? r.data[0] || null : r.data, error: null };
    return state.sb.from("profiles").select("*").eq("id", state.user.id).maybeSingle();   // before 029_security_hardening.sql has been run
  }
  // One browser, several people: what is kept on this device (records, brand kit, where you were in the Studio) belongs to the account
  // that was signed in. When someone else signs in, or you sign out, it is put aside and comes back when you sign in again.
  const SHARED = /^op\.(owner$|keep\.|me$|team$|next$|fv$|live|follows|dev\.)/;   // about the device itself, or already kept per account
  const OWNED = k => k === "overplay-half-a-yard-1" || (/^op\./.test(k) && !SHARED.test(k));
  function deviceFor(uid) {
    try {
      const was = localStorage.getItem("op.owner") || ""; uid = uid || ""; if (was === uid) return;
      const keep = u => "op.keep." + u, read = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
      const now = {}; Object.keys(localStorage).filter(OWNED).forEach(k => { now[k] = localStorage.getItem(k); });
      if (was) { localStorage.setItem(keep(was), JSON.stringify(now)); Object.keys(now).forEach(k => localStorage.removeItem(k)); }
      const mine = uid && read(keep(uid));
      if (mine) for (const k of Object.keys(mine)) if (OWNED(k)) {
        let v = mine[k];   // records made signed out just before count too: the best of both
        if (!was && now[k] && /^op\.rec\./.test(k)) { try { const a = JSON.parse(v), b = JSON.parse(now[k]); for (const f in b) a[f] = Math.max(+a[f] || 0, +b[f] || 0); v = JSON.stringify(a); } catch (e) {} }
        localStorage.setItem(k, v);
      }
      if (uid) { localStorage.setItem("op.owner", uid); localStorage.removeItem(keep(uid)); } else localStorage.removeItem("op.owner");
    } catch (e) {}
  }
  async function boot() {
    try {
      if (!window.OP_MP) await load("mp-config.js?v=" + Date.now().toString(36).slice(0, 5));
      const c = window.OP_MP || {};
      if (!c.url || !c.key) return resolveReady(state);
      // accounts closed until launch: no sign-in for visitors; the team can open account?team=1 once on their own device
      let team = false;
      try { if (/[?&]team=1/.test(location.search)) localStorage.setItem("op.team", "1"); if (/[?&]team=0/.test(location.search)) localStorage.removeItem("op.team"); team = localStorage.getItem("op.team") === "1"; } catch (e) {}
      if (!ACCOUNTS_OPEN && !team) {
        state.closed = true;
        try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token$/.test(k) || k === "op.me").forEach(k => localStorage.removeItem(k)); } catch (e) {}
        const a = document.getElementById("acctlink"); if (a) { a.textContent = "Accounts soon"; a.classList.remove("on"); a.removeAttribute("href"); a.setAttribute("aria-disabled", "true"); a.style.opacity = ".6"; a.style.pointerEvents = "none"; }
        return resolveReady(state);
      }
      if (!window.supabase) await load("vendor/supabase/supabase.js?v=2.45.4");
      state.sb = window.supabase.createClient(c.url, c.key, { auth: { persistSession: true, autoRefreshToken: true } });
      const { data } = await state.sb.auth.getSession();
      state.user = data.session?.user || null; let prof = null;
      if (state.user) {
        // Make sure the account still exists on the server (e.g. after accounts were removed); otherwise sign out quietly.
        // Both questions at the same time: the profile no longer waits for the check.
        prof = myProfile().catch(e => ({ data: null, error: e })); const chk = await state.sb.auth.getUser();
        if (chk.error && [401, 403, 404].includes(chk.error.status)) { await state.sb.auth.signOut({ scope: "local" }); state.user = null; }  // runs before the listener below is attached, so no reload loop
      }
      deviceFor(state.user && state.user.id);
      if (state.user) {
        const { data: p, error } = await prof;
        state.tables = !error; state.profile = p || { username: state.user.user_metadata?.username || "player" };
      }
      state.sb.auth.onAuthStateChange((_e, s) => { const was = !!state.user; state.user = s?.user || null; if (_e === "SIGNED_OUT" || _e === "SIGNED_IN") deviceFor(state.user && state.user.id); if (was !== !!state.user) setTimeout(() => location.reload(), 50); });
    } catch (e) { console.warn("accounts unavailable", e.message); }
    nav(); resolveReady(state);
  }
  // The menu shows your name straight away from a small local copy (no "Sign in" flash on every page),
  // then confirms with the server and corrects it if needed.
  const ME = "op.me";
  function paint(u, pic) {
    const a = document.getElementById("acctlink"); if (!a) return;
    const okPic = typeof pic === "string" && /^https:\/\/zhmbfmjtagdrknilepqm\.supabase\.co\/storage\/v1\/object\/public\/avatars\//.test(pic);
    a.textContent = "";
    const av = document.createElement("span"); av.className = "acct-av";
    if (okPic) { const im = document.createElement("img"); im.src = pic; im.alt = ""; av.append(im); } else av.textContent = (u || "?").slice(0, 1).toUpperCase();
    const nm = document.createElement("span"); nm.className = "acct-nm"; nm.textContent = u;
    a.append(av, nm); a.href = "account"; a.classList.add("on"); a.setAttribute("aria-label", "Your account, @" + u);
  }
  function unpaint() { const a = document.getElementById("acctlink"); if (!a || !a.classList.contains("on")) return; a.textContent = "Sign in"; a.classList.remove("on"); a.removeAttribute("aria-label"); }
  const CLOSED = (() => { try { return !ACCOUNTS_OPEN && localStorage.getItem("op.team") !== "1" && !/[?&]team=1/.test(location.search); } catch (e) { return false; } })();
  const closedLink = () => { const a = document.getElementById("acctlink"); if (a) { a.textContent = "Accounts soon"; a.classList.remove("on"); a.removeAttribute("href"); a.setAttribute("aria-disabled", "true"); a.style.opacity = ".6"; a.style.pointerEvents = "none"; } };
  if (CLOSED) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", closedLink); else closedLink(); }
  else { try { const c = JSON.parse(localStorage.getItem(ME) || "null"); if (c && c.u) paint(c.u, c.pic); } catch (e) {} }
  function nav() {
    if (state.user) {
      const u = state.profile?.username || "me", pic = state.profile?.avatar_url || null;
      paint(u, pic);
      try { localStorage.setItem(ME, JSON.stringify({ u, pic })); } catch (e) {}
    } else if (state.sb) {  // only when the server really says "not signed in" (not when offline)
      try { localStorage.removeItem(ME); } catch (e) {}
      unpaint();
    }
  }
  // records: always kept on this device; synced to the account when signed in
  const KEY = g => "op.rec." + g;
  function local(g) { try { return JSON.parse(localStorage.getItem(KEY(g))) || { best: 0, wins_bot: 0, wins_players: 0, plays: 0 }; } catch (e) { return { best: 0, wins_bot: 0, wins_players: 0, plays: 0 }; } }
  async function report(game, r = {}) {
    const L = local(game);
    L.plays++; if (r.best != null) L.best = Math.max(L.best, r.best); if (r.winBot) L.wins_bot++; if (r.winPlayer) L.wins_players++;
    try { localStorage.setItem(KEY(game), JSON.stringify(L)); } catch (e) {}
    const s = await ready; if (!s.user || !s.sb) return;
    try {
      const { data: row } = await s.sb.from("scores").select("*").eq("user_id", s.user.id).eq("game", game).maybeSingle();
      const n = row || { best: 0, wins_bot: 0, wins_players: 0, plays: 0 };
      await s.sb.from("scores").upsert({ user_id: s.user.id, game, best: Math.max(+n.best, r.best ?? 0), wins_bot: n.wins_bot + (r.winBot ? 1 : 0), wins_players: n.wins_players + (r.winPlayer ? 1 : 0), plays: n.plays + 1, updated_at: new Date().toISOString() });
    } catch (e) {}
  }
  window.ACCT = { ready, report, local, state, myProfile };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
// Phone menu: the Menu button opens the nav links as a full-width sheet.
(function () {
  function init() {
    const btn = document.querySelector("nav .menu-btn"), nav = btn && btn.closest("nav"), links = document.getElementById("navlinks");
    if (!btn || !links) return;
    const set = open => { nav.classList.toggle("open", open); btn.setAttribute("aria-expanded", String(open)); };
    btn.addEventListener("click", () => { const open = !nav.classList.contains("open"); set(open); if (open) { const f = links.querySelector("a"); if (f) f.focus(); } });
    links.addEventListener("click", e => { if (e.target.closest("a")) set(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && nav.classList.contains("open")) { set(false); btn.focus(); } });
    document.addEventListener("click", e => { if (nav.classList.contains("open") && !nav.contains(e.target)) set(false); });
    matchMedia("(min-width: 901px)").addEventListener("change", e => { if (e.matches) set(false); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();

// Visit counting: no cookies, no IP address saved. Skipped when "Do Not Track" or Global Privacy Control is on.
// The browser keeps one thing for statistics: the date of its first visit ("op.fv", a date only, no ID), so returning
// visitors can be counted by start day. Signed-in visitors send their session so account retention can be counted;
// the database keeps only a one-way code of the account. window.opTrack(name, {game, team, val}) records an action.
(function () {
  var Q = [];
  window.opTrack = function (name, o) { try { Q.push([name, o || {}]); } catch (e) {} };   // replaced below once counting is allowed
  try {
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === "file:") return;
    if (navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl) return;
    if (navigator.webdriver) return;
    var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : null;
    if (!id) return;
    var t0 = Date.now(), shown = 0, last = document.visibilityState === "visible" ? t0 : 0, sent = false;
    var today = (function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); })(new Date());
    var fv = null;
    try { fv = localStorage.getItem("op.fv"); if (!/^\d{4}-\d{2}-\d{2}$/.test(fv || "") || fv > today) { fv = today; localStorage.setItem("op.fv", fv); } } catch (e) {}
    function token() {   // the signed-in user's access token, if there is a valid one; otherwise the public key
      try {
        var k = Object.keys(localStorage).find(function (x) { return /^sb-.*-auth-token$/.test(x); });
        var s = k && JSON.parse(localStorage.getItem(k));
        if (s && s.access_token && (!s.expires_at || s.expires_at * 1000 > Date.now() + 30000)) return s.access_token;
      } catch (e) {}
      return null;
    }
    function call(fn, body, retry, anon) {
      var c = window.OP_MP || {};
      if (!c.url || !c.key) return;
      var t = anon ? null : token();
      fetch(c.url + "/rest/v1/rpc/" + fn, { method: "POST", keepalive: true, headers: { apikey: c.key, Authorization: "Bearer " + (t || c.key), "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(function (r) { if (!r.ok && retry) retry(r.status); }).catch(function () {});
    }
    // one name per page: /blog and /blog.html count as the same page, /index and /index.html as "/"
    function path() { if (window.OPPG) return "/" + window.OPPG; var p = (location.pathname || "/").replace(/\.html$/, ""); if (p === "/index" || p === "") p = "/"; return p.slice(0, 120); }
    function start() {
      var b = { p_id: id, p_path: path(), p_ref: document.referrer ? document.referrer.slice(0, 200) : null, p_w: window.innerWidth || null };
      if (fv) b.p_cohort = fv;
      // until the database knows p_cohort (or if a stale session is refused), count the view the old way
      call("track_view", b, function () { delete b.p_cohort; call("track_view", b, null, true); });
      window.opTrack = function (name, o) {
        try {
          o = o || {};
          call("track_event", { p_name: String(name).slice(0, 30), p_game: o.game ? String(o.game).slice(0, 40) : null, p_team: o.team ? String(o.team).slice(0, 60) : null,
                                p_val: o.val != null ? String(o.val).slice(0, 40) : null, p_path: path(), p_w: window.innerWidth || null });
        } catch (e) {}
      };
      Q.splice(0).forEach(function (q) { window.opTrack(q[0], q[1]); });
    }
    var tries = 0, go = function wait() { if (window.OP_MP) start(); else if (tries++ < 40) setTimeout(wait, 150); };
    if (document.prerendering) { sent = true; document.addEventListener("prerenderingchange", function () { sent = false; t0 = last = Date.now(); go(); }, { once: true }); }   // prepared in the background while somebody pointed at a link: a visit only once it is opened
    else go();
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") last = Date.now();
      else if (last) { shown += Date.now() - last; last = 0; }
    });
    addEventListener("pagehide", function () {
      if (sent) return; sent = true;
      if (last) shown += Date.now() - last;
      call("track_time", { p_id: id, p_secs: Math.round(shown / 1000) });
    });
  } catch (e) {}
})();
