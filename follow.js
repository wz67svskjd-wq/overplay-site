// Follow clubs, competitions and players. Signed-in users only; each user sees and changes only their own rows.
//   club    public.team_follows   (team_id,   max 50)   supabase/017_live.sql
//   comp    public.comp_follows   (comp_code, max 30)   supabase/024_follows_more.sql
//   player  public.player_follows (player_id, max 100)  supabase/024_follows_more.sql
// The star is shown to everyone; when a signed-out visitor taps it, a small message next to the star explains that
// following needs an account (and that accounts open soon, while they are closed). If the competition / player tables
// are not created yet, those stars say so and change nothing; club following keeps working regardless.
// Markup: <button class="fstar" data-follow="<id>" data-kind="club|comp|player" data-name="<name>"></button>
//   data-kind defaults to "club", so older markup keeps working. Add class "pill" for the labelled
//   "Follow / Following" button (dark heroes), "pill lite" on a light page background, "sm" for a small star.
// API: OPFOLLOW.list() / has(id) = clubs (as before); comps(), players(), has(id, kind), button(id, name, cls, kind),
//   on(fn) (called after every change of any kind; fn gets the club id set, as before), ready, signedIn(), closed().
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
  };
  const COMP_RE = /^[a-z]{3}\.(\d(\.\d)?|[a-z_]+)$|^(uefa|conmebol)\.[a-z.]+$/;  // leagues (eng.1), domestic cups (eng.fa, esp.copa_del_rey), continental cups
  const kindOf = b => K[b && b.dataset && b.dataset.kind] ? b.dataset.kind : "club";
  const norm = (kind, v) => kind === "comp" ? String(v == null ? "" : v) : Number(v);
  const valid = (kind, v) => kind === "comp" ? COMP_RE.test(v) : Number.isInteger(v) && v > 0;
  const S = { user: null, sb: null, closed: false, loaded: false, ids: { club: new Set(), comp: new Set(), player: new Set() }, broken: { club: false, comp: false, player: false } };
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
    const q = on ? S.sb.from(k.t).delete().eq("user_id", S.user.id).eq(k.col, id) : S.sb.from(k.t).insert({ user_id: S.user.id, [k.col]: id });
    let error = null;
    try { ({ error } = await q); } catch (e) { error = { message: String(e && e.message || e) }; }
    if (!on && (!error || /duplicate/i.test(error.message || ""))) window.opTrack && opTrack("follow", kind === "club" ? { game: "club", team: btn.dataset.name || null } : { game: kind });
    if (error && !/duplicate/i.test(error.message || "")) {
      on ? set.add(id) : set.delete(id); save(kind); emit();
      const missing = kind !== "club" && /relation|does not exist|schema cache|not find the table|42P01|PGRST205/i.test((error.message || "") + " " + (error.code || ""));
      if (missing) { S.broken[kind] = true; message(btn, SWITCHING); return; }
      message(btn, `<b>Could not ${on ? "unfollow" : "follow"}</b>${new RegExp("\\b" + k.max + "\\b").test(error.message || "") ? `You can follow up to ${k.max} ${k.many}.` : "Please try again."}`);
    }
  }
  function save(kind) { try { if (S.user) localStorage.setItem(K[kind].ck, JSON.stringify({ u: S.user.id, ids: [...S.ids[kind]] })); } catch (e) {} }
  document.addEventListener("click", e => { const b = e.target.closest("button.fstar[data-follow]"); if (!b) return; e.preventDefault(); e.stopPropagation(); toggle(b); });

  async function loadKind(kind) {
    const k = K[kind], set = S.ids[kind];
    try { const c = JSON.parse(localStorage.getItem(k.ck) || "null"); if (c && c.u === S.user.id) c.ids.forEach(i => { const v = norm(kind, i); if (valid(kind, v)) set.add(v); }); } catch (e) {}
    try {
      const { data, error } = await S.sb.from(k.t).select(k.col).order("created_at");
      if (error) { S.broken[kind] = true; if (kind !== "club") set.clear(); return; }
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
  const clean = s => String(s == null ? "" : s).replace(/[&<>"']/g, "");
  window.OPFOLLOW = {
    ready,
    has: (id, kind = "club") => { const k = K[kind] ? kind : "club"; return S.ids[k].has(norm(k, id)); },
    list: () => [...S.ids.club], comps: () => [...S.ids.comp], players: () => [...S.ids.player],
    available: (kind = "club") => !S.broken[K[kind] ? kind : "club"],
    signedIn: () => !!S.user, closed: () => S.closed,
    on(fn) { subs.push(fn); if (S.loaded) { try { fn(S.ids.club); } catch (e) {} } },
    paint,
    button: (id, name, cls = "", kind = "club") => {
      const k = K[kind] ? kind : "club", nm = clean(name);
      return `<button type="button" class="fstar ${cls}" data-follow="${clean(k === "comp" ? id : Number(id))}"${k === "club" ? "" : ` data-kind="${k}"`} data-name="${nm}" aria-pressed="false" aria-label="Follow ${nm || K[k].one}"></button>`;
    },
    signInMsg: kind => signInMsg(kind),
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
