// Follow clubs, competitions and players. Signed-in users only; each user sees and changes only their own rows.
//   club    public.team_follows   (team_id,   max 50)   supabase/017_live.sql
//   comp    public.comp_follows   (comp_code, max 30)   supabase/024_follows_more.sql
//   player  public.player_follows (player_id, max 100)  supabase/024_follows_more.sql
//   page    public.news_follows   (page_id,   max 40)   supabase/033_news_follows.sql   Overplay News pages (spain, europe, mls ...);
//           until that table exists they are kept on the device and added to the account the first time the table answers
// The star is shown to everyone; when a signed-out visitor taps it, a small message next to the star explains that
// following needs an account (and that accounts open soon, while they are closed). If the competition / player tables
// are not created yet, those stars say so and change nothing; club following keeps working regardless.
// Markup: <button class="fstar" data-follow="<id>" data-kind="club|comp|player" data-name="<name>"></button>
//   data-kind can also be "page". It defaults to "club", so older markup keeps working. Add class "pill" for the labelled
//   "Follow / Following" button (dark heroes), "pill lite" on a light page background, "sm" for a small star.
// API: OPFOLLOW.list() / has(id) = clubs (as before); comps(), players(), has(id, kind), button(id, name, cls, kind),
//   on(fn) (called after every change of any kind; fn gets the club id set, as before), ready, signedIn(), closed().
//   fav() = the favourite team (0 = none yet), setFav(id, name) follows it and remembers it in the account; list() starts with it.
(function () {
  const STAR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3.6l2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.62 6.9 19.3l.98-5.68L3.75 9.6l5.7-.83z" fill="currentColor" fill-opacity="0" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  const css = `.fstar{display:inline-grid;place-items:center;flex:none;width:32px;height:32px;margin:-6px -4px;padding:0;border:0;border-radius:50%;background:none;color:var(--mute);cursor:pointer;-webkit-tap-highlight-color:transparent;position:relative;z-index:2}
.fstar:hover{color:var(--ink);background:color-mix(in srgb,var(--lav) 18%,transparent)}
.fstar[aria-pressed=true]{color:light-dark(#2f1857,#c3b2ff)}
.fstar[aria-pressed=true] path{fill-opacity:1}
.fstar.sm{width:28px;height:28px}.fstar.sm svg{width:15px;height:15px}
.fstar.pill{width:auto;height:40px;margin:0;padding:0 16px 0 12px;gap:8px;grid-auto-flow:column;border-radius:999px;font:700 14px Inter,sans-serif;color:#fff;background:#ffffff14;box-shadow:inset 0 0 0 1.5px #c3b2ff66}
.fstar.pill:hover{background:#ffffff24;color:#fff}
.fstar.pill[aria-pressed=true]{background:#c3b2ff;color:#1d0f38;box-shadow:none}
.fstar.pill.lite{height:36px;padding:0 14px 0 10px;font-size:13px;color:var(--ink);background:color-mix(in srgb,var(--lav) 12%,transparent);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--lav) 70%,transparent)}
.fstar.pill.lite:hover{background:color-mix(in srgb,var(--lav) 24%,transparent);color:var(--ink)}
.fstar.pill.lite[aria-pressed=true]{background:light-dark(#2f1857,#c3b2ff);color:light-dark(#fff,#1d0f38);box-shadow:none}
.fpop{position:absolute;z-index:60;max-width:min(280px,calc(100vw - 24px));padding:10px 12px;border-radius:10px;background:#1d0f38;color:#fff;font:500 13px/1.4 Inter,sans-serif;box-shadow:0 0 0 1px #c3b2ff59,0 6px 24px #07051a59;text-align:left}
.fpop b{display:block;font-weight:700;margin-bottom:2px}
.fpop a{color:#c3b2ff;font-weight:700}
.fpop::before{content:"";position:absolute;top:-5px;left:var(--ax,20px);width:10px;height:10px;background:#1d0f38;transform:rotate(45deg)}
.fpop.up::before{top:auto;bottom:-5px}`;
  // per kind: table, column, limit, words, cache key
  const K = {
    club: { t: "team_follows", col: "team_id", max: 50, many: "clubs", one: "this club", ck: "op.follows",
      why: "Your teams, their live scores and results then show on your Home page.", soon: "Then your teams, their live scores and results show on your Home page." },
    comp: { t: "comp_follows", col: "comp_code", max: 30, many: "competitions", one: "this competition", ck: "op.follows.comp",
      why: "Their live scores and next matches then show on your Home page.", soon: "Then their live scores and next matches show on your Home page." },
    player: { t: "player_follows", col: "player_id", max: 100, many: "players", one: "this player", ck: "op.follows.player",
      why: "Their latest Overplay Ratings then show on your Home page.", soon: "Then their latest Overplay Ratings show on your Home page." },
    page: { t: "news_follows", col: "page_id", max: 40, many: "news pages", one: "this page", ck: "op.follows.page",
      why: "Its stories then show under Following on the blog.", soon: "Then its stories show under Following on the blog." },
  };
  const COMP_RE = /^[a-z]{3}\.(\d(\.\d)?|[a-z_]+)$|^(uefa|conmebol)\.[a-z.]+$/;  // leagues (eng.1), domestic cups (eng.fa, esp.copa_del_rey), continental cups
  const kindOf = b => K[b && b.dataset && b.dataset.kind] ? b.dataset.kind : "club";
  const PAGE_RE = /^[a-z][a-z-]{1,23}$/, MISSING = /relation|does not exist|schema cache|not find the table|42P01|PGRST205/i;
  const norm = (kind, v) => kind === "comp" || kind === "page" ? String(v == null ? "" : v) : Number(v);
  const valid = (kind, v) => kind === "comp" ? COMP_RE.test(v) : kind === "page" ? PAGE_RE.test(v) : Number.isInteger(v) && v > 0;
  const S = { user: null, sb: null, closed: false, loaded: false, ids: { club: new Set(), comp: new Set(), player: new Set(), page: new Set() }, broken: { club: false, comp: false, player: false, page: false }, local: false };
  const subs = [];
  let resolveReady; const ready = new Promise(r => (resolveReady = r));

  function addCss() { if (document.getElementById("fstar-css")) return; const s = document.createElement("style"); s.id = "fstar-css"; s.textContent = css; document.head.append(s); }
  function paint(root) {
    (root || document).querySelectorAll("button.fstar[data-follow]").forEach(b => {
      const kind = kindOf(b), id = norm(kind, b.dataset.follow), on = S.ids[kind].has(id), nm = b.dataset.name || K[kind].one;
      if (!b.firstElementChild) b.innerHTML = STAR + (b.classList.contains("pill") ? "<span></span>" : "");
      b.type = "button";
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", (on ? "Unfollow " : "Follow ") + nm);
      b.title = on ? "Following " + nm + " (tap to unfollow)" : "Follow " + nm;
      const t = b.querySelector("span"); if (t) t.textContent = on ? "Following" : "Follow";
    });
  }
  function emit() { paint(); subs.forEach(fn => { try { fn(S.ids.club); } catch (e) {} }); }

  let pop = null, popT = 0;
  function closePop() { if (pop) { pop.remove(); pop = null; } clearTimeout(popT); }
  function message(btn, html) {
    closePop();
    pop = document.createElement("div"); pop.className = "fpop"; pop.setAttribute("role", "status"); pop.innerHTML = html;
    document.body.append(pop);
    const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, vw = document.documentElement.clientWidth;
    let left = r.left + r.width / 2 - 20; left = Math.max(12, Math.min(left, vw - w - 12));
    const below = r.bottom + h + 14 < innerHeight;
    pop.style.left = left + scrollX + "px";
    pop.style.top = (below ? r.bottom + 10 : r.top - h - 10) + scrollY + "px";
    pop.classList.toggle("up", !below);
    pop.style.setProperty("--ax", Math.max(8, Math.min(w - 18, r.left + r.width / 2 - left - 5)) + "px");
    popT = setTimeout(closePop, 5000);
  }
  document.addEventListener("click", e => { if (pop && !pop.contains(e.target) && !e.target.closest("button.fstar")) closePop(); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape") closePop(); });
  addEventListener("scroll", () => { if (pop) closePop(); }, { passive: true });

  function signInMsg(kind = "club") {
    const k = K[kind] || K.club, head = `<b>Sign in to follow ${kind === "club" ? "teams" : k.many}</b>`;
    return S.closed ? head + "Accounts open soon. " + k.soon
      : head + k.why + ' <a href="account">Sign in</a>';
  }
  const SWITCHING = "<b>Following competitions and players is being switched on</b>Please try again soon.";
  async function toggle(btn) {
    const kind = kindOf(btn), k = K[kind], id = norm(kind, btn.dataset.follow);
    if (!valid(kind, id)) return;
    await ready;
    if (!S.user || !S.sb) { message(btn, signInMsg(kind)); return; }
    if (S.broken[kind]) { message(btn, kind === "club" ? "<b>Following is not switched on yet</b>Please try again later." : SWITCHING); return; }
    const set = S.ids[kind], on = set.has(id);
    if (!on && set.size >= k.max) { message(btn, `<b>You follow ${k.max} ${k.many}</b>That is the most. Unfollow one to add another.`); return; }
    on ? set.delete(id) : set.add(id); save(kind); emit();
    if (kind === "page" && S.local) { if (!on) window.opTrack && opTrack("follow", { game: "page" }); return; }   // kept on this device until the table exists
    const q = on ? S.sb.from(k.t).delete().eq("user_id", S.user.id).eq(k.col, id) : S.sb.from(k.t).insert({ user_id: S.user.id, [k.col]: id });
    let error = null;
    try { ({ error } = await q); } catch (e) { error = { message: String(e && e.message || e) }; }
    if (!on && (!error || /duplicate/i.test(error.message || ""))) window.opTrack && opTrack("follow", kind === "club" ? { game: "club", team: btn.dataset.name || null } : { game: kind });
    if (error && kind === "page" && MISSING.test((error.message || "") + " " + (error.code || ""))) { S.local = true; save(kind); return; }
    if (error && !/duplicate/i.test(error.message || "")) {
      on ? set.add(id) : set.delete(id); save(kind); emit();
      const missing = kind !== "club" && MISSING.test((error.message || "") + " " + (error.code || ""));
      if (missing) { S.broken[kind] = true; message(btn, SWITCHING); return; }
      message(btn, `<b>Could not ${on ? "unfollow" : "follow"}</b>${new RegExp("\\b" + k.max + "\\b").test(error.message || "") ? `You can follow up to ${k.max} ${k.many}.` : "Please try again."}`);
    }
  }
  function save(kind) { try { if (S.user) localStorage.setItem(K[kind].ck, JSON.stringify({ u: S.user.id, ids: [...S.ids[kind]], ...(kind === "page" && S.local ? { local: 1 } : {}) })); } catch (e) {} }
  document.addEventListener("click", e => { const b = e.target.closest("button.fstar[data-follow]"); if (!b) return; e.preventDefault(); e.stopPropagation(); toggle(b); });

  async function loadKind(kind) {
    const k = K[kind], set = S.ids[kind]; let mine = false;
    try { const c = JSON.parse(localStorage.getItem(k.ck) || "null"); if (c && c.u === S.user.id) mine = !!c.local, c.ids.forEach(i => { const v = norm(kind, i); if (valid(kind, v)) set.add(v); }); } catch (e) {}
    try {
      const { data, error } = await S.sb.from(k.t).select(k.col).order("created_at");
      if (error && kind === "page") { if (MISSING.test((error.message || "") + " " + (error.code || ""))) S.local = true; else S.broken.page = true; return; }   // the device's own list stays
      if (error) { S.broken[kind] = true; if (kind !== "club") set.clear(); return; }
      if (kind === "page" && mine && set.size) { const have = new Set((data || []).map(r => r.page_id)), add = [...set].filter(i => !have.has(i)); if (add.length) { const r = await S.sb.from(k.t).insert(add.map(i => ({ user_id: S.user.id, page_id: i }))); if (r.error) return; add.forEach(i => data.push({ page_id: i })); } }
      set.clear(); (data || []).forEach(r => { const v = norm(kind, r[k.col]); if (valid(kind, v)) set.add(v); }); save(kind);
    } catch (e) { S.broken[kind] = true; if (kind !== "club") set.clear(); }
  }
  async function boot() {
    addCss(); paint();
    try {
      const st = window.ACCT ? await window.ACCT.ready : null;
      S.closed = !!(st && st.closed);
      S.user = st && st.user || null; S.sb = st && st.sb || null;
      if (S.user && S.sb) {
        // cached ids paint at once, then the database answer replaces them
        await Promise.all(Object.keys(K).map(loadKind));
      } else { try { Object.values(K).forEach(k => localStorage.removeItem(k.ck)); } catch (e) {} }
    } catch (e) { Object.keys(K).forEach(k => (S.broken[k] = true)); }
    S.loaded = true; resolveReady(S); emit();
    // pages render stars after loading their data: keep new ones painted
    new MutationObserver(ms => { if (ms.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches("button.fstar") || n.querySelector("button.fstar"))))) paint(); }).observe(document.body, { childList: true, subtree: true });
  }
  // The favourite team: one of the clubs you follow. Kept in your own account details (fav_team), so it is the same on every device;
  // without it, the club you followed first.
  const fav = () => { const v = Number(((S.user || {}).user_metadata || {}).fav_team); return S.ids.club.has(v) ? v : [...S.ids.club][0] || 0; };
  async function setFav(id, name) {   // "" when it worked, otherwise what went wrong
    id = Number(id); if (!valid("club", id)) return "error";
    await ready; const set = S.ids.club, k = K.club;
    if (!S.user || !S.sb) return "signin"; if (S.broken.club) return "off";
    if (!set.has(id)) {
      if (set.size >= k.max) return "max";
      let error = null; try { ({ error } = await S.sb.from(k.t).insert({ user_id: S.user.id, team_id: id })); } catch (e) { error = { message: String(e && e.message || e) }; }
      if (error && !/duplicate/i.test(error.message || "")) return "error";
      set.add(id); save("club"); window.opTrack && opTrack("follow", { game: "club", team: name || null });
    }
    if (fav() !== id || !((S.user.user_metadata || {}).fav_team)) {
      let bad = true; try { const { data, error } = await S.sb.auth.updateUser({ data: { fav_team: id } }); if (!error) { bad = false; S.user = data && data.user || S.user; S.user.user_metadata = Object.assign({}, S.user.user_metadata, { fav_team: id }); } } catch (e) {}
      if (bad && fav() !== id) { emit(); return "error"; }   // the very first club counts as the favourite anyway
    }
    emit(); return "";
  }
  const clean = s => String(s == null ? "" : s).replace(/[&<>"']/g, "");
  window.OPFOLLOW = {
    ready,
    has: (id, kind = "club") => { const k = K[kind] ? kind : "club"; return S.ids[k].has(norm(k, id)); },
    list: () => { const f = fav(); return f ? [f, ...[...S.ids.club].filter(i => i !== f)] : []; }, fav, setFav, comps: () => [...S.ids.comp], players: () => [...S.ids.player], pages: () => [...S.ids.page],
    available: (kind = "club") => !S.broken[K[kind] ? kind : "club"],
    signedIn: () => !!S.user, closed: () => S.closed,
    on(fn) { subs.push(fn); if (S.loaded) { try { fn(S.ids.club); } catch (e) {} } },
    paint,
    button: (id, name, cls = "", kind = "club") => {
      const k = K[kind] ? kind : "club", nm = clean(name);
      return `<button type="button" class="fstar ${cls}" data-follow="${clean(k === "comp" || k === "page" ? id : Number(id))}"${k === "club" ? "" : ` data-kind="${k}"`} data-name="${nm}" aria-pressed="false" aria-label="Follow ${nm || K[k].one}"></button>`;
    },
    signInMsg: kind => signInMsg(kind),
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
