// Overplay accounts: Supabase auth (Overplay project only), nav state, and game records.
(function () {
  const CFG = window.OP_MP || {};
  let resolveReady; const ready = new Promise(r => (resolveReady = r));
  const state = { sb: null, user: null, profile: null, tables: null };
  function load(src) { return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); }); }
  async function boot() {
    try {
      if (!window.OP_MP) await load("mp-config.js?v=" + Date.now().toString(36).slice(0, 5));
      const c = window.OP_MP || {};
      if (!c.url || !c.key) return resolveReady(state);
      if (!window.supabase) await load("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js");
      state.sb = window.supabase.createClient(c.url, c.key, { auth: { persistSession: true, autoRefreshToken: true } });
      const { data } = await state.sb.auth.getSession();
      state.user = data.session?.user || null;
      if (state.user) {
        // Make sure the account still exists on the server (e.g. after accounts were removed); otherwise sign out quietly.
        const chk = await state.sb.auth.getUser();
        if (chk.error && [401, 403, 404].includes(chk.error.status)) { await state.sb.auth.signOut({ scope: "local" }); state.user = null; }  // runs before the listener below is attached, so no reload loop
      }
      if (state.user) {
        const { data: p, error } = await state.sb.from("profiles").select("*").eq("id", state.user.id).maybeSingle();
        state.tables = !error; state.profile = p || { username: state.user.user_metadata?.username || "player" };
      }
      state.sb.auth.onAuthStateChange((_e, s) => { const was = !!state.user; state.user = s?.user || null; if (was !== !!state.user) setTimeout(() => location.reload(), 50); });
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
    a.append(av, nm); a.href = "account.html"; a.classList.add("on"); a.setAttribute("aria-label", "Your account, @" + u);
  }
  function unpaint() { const a = document.getElementById("acctlink"); if (!a || !a.classList.contains("on")) return; a.textContent = "Sign in"; a.classList.remove("on"); a.removeAttribute("aria-label"); }
  try { const c = JSON.parse(localStorage.getItem(ME) || "null"); if (c && c.u) paint(c.u, c.pic); } catch (e) {}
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
  window.ACCT = { ready, report, local, state };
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
