// Follow teams. Signed-in users follow clubs (public.team_follows, max 50, own rows only, see supabase/017_live.sql).
// The star is shown to everyone; when a signed-out visitor taps it, a small message right next to the star explains
// that following needs an account (and that accounts open soon, while they are closed).
// Markup: <button class="fstar" data-follow="<teamId>" data-name="<club name>"></button>  (add class "pill" for the
// labelled "Follow / Following" button). follow.js fills in the icon and state; pages can call OPFOLLOW.on(fn).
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
.fpop{position:absolute;z-index:60;max-width:min(280px,calc(100vw - 24px));padding:10px 12px;border-radius:10px;background:#1d0f38;color:#fff;font:500 13px/1.4 Inter,sans-serif;box-shadow:0 0 0 1px #c3b2ff59,0 6px 24px #07051a59;text-align:left}
.fpop b{display:block;font-weight:700;margin-bottom:2px}
.fpop a{color:#c3b2ff;font-weight:700}
.fpop::before{content:"";position:absolute;top:-5px;left:var(--ax,20px);width:10px;height:10px;background:#1d0f38;transform:rotate(45deg)}
.fpop.up::before{top:auto;bottom:-5px}`;
  const S = { ids: new Set(), user: null, sb: null, closed: false, loaded: false, broken: false };
  const subs = [];
  let resolveReady; const ready = new Promise(r => (resolveReady = r));
  const CK = "op.follows";

  function addCss() { if (document.getElementById("fstar-css")) return; const s = document.createElement("style"); s.id = "fstar-css"; s.textContent = css; document.head.append(s); }
  function paint(root) {
    (root || document).querySelectorAll("button.fstar[data-follow]").forEach(b => {
      const id = Number(b.dataset.follow), on = S.ids.has(id), nm = b.dataset.name || "this club";
      if (!b.firstElementChild) b.innerHTML = STAR + (b.classList.contains("pill") ? "<span></span>" : "");
      b.type = "button";
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", (on ? "Unfollow " : "Follow ") + nm);
      b.title = on ? "Following " + nm + " (tap to unfollow)" : "Follow " + nm;
      const t = b.querySelector("span"); if (t) t.textContent = on ? "Following" : "Follow";
    });
  }
  function emit() { paint(); subs.forEach(fn => { try { fn(S.ids); } catch (e) {} }); }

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

  function signInMsg() {
    return S.closed ? "<b>Sign in to follow teams</b>Accounts open soon. Then your teams, their live scores and results show on your Home page."
      : '<b>Sign in to follow teams</b>Your teams, their live scores and results then show on your Home page. <a href="account.html">Sign in</a>';
  }
  async function toggle(btn) {
    const id = Number(btn.dataset.follow); if (!id) return;
    await ready;
    if (!S.user || !S.sb) { message(btn, signInMsg()); return; }
    if (S.broken) { message(btn, "<b>Following is not switched on yet</b>Please try again later."); return; }
    const on = S.ids.has(id);
    if (!on && S.ids.size >= 50) { message(btn, "<b>You follow 50 clubs</b>That is the most. Unfollow one to add another."); return; }
    on ? S.ids.delete(id) : S.ids.add(id); save(); emit();
    const q = on ? S.sb.from("team_follows").delete().eq("user_id", S.user.id).eq("team_id", id) : S.sb.from("team_follows").insert({ user_id: S.user.id, team_id: id });
    const { error } = await q;
    if (error && !/duplicate/i.test(error.message || "")) {
      on ? S.ids.add(id) : S.ids.delete(id); save(); emit();
      message(btn, `<b>Could not ${on ? "unfollow" : "follow"}</b>${/50/.test(error.message || "") ? "You can follow up to 50 clubs." : "Please try again."}`);
    }
  }
  function save() { try { if (S.user) localStorage.setItem(CK, JSON.stringify({ u: S.user.id, ids: [...S.ids] })); } catch (e) {} }
  document.addEventListener("click", e => { const b = e.target.closest("button.fstar[data-follow]"); if (!b) return; e.preventDefault(); e.stopPropagation(); toggle(b); });

  async function boot() {
    addCss(); paint();
    try {
      const st = window.ACCT ? await window.ACCT.ready : null;
      S.closed = !!(st && st.closed);
      S.user = st && st.user || null; S.sb = st && st.sb || null;
      if (S.user && S.sb) {
        try { const c = JSON.parse(localStorage.getItem(CK) || "null"); if (c && c.u === S.user.id) { c.ids.forEach(i => S.ids.add(Number(i))); emit(); } } catch (e) {}
        const { data, error } = await S.sb.from("team_follows").select("team_id").order("created_at");
        if (error) S.broken = true;
        else { S.ids.clear(); (data || []).forEach(r => S.ids.add(Number(r.team_id))); save(); }
      } else { try { localStorage.removeItem(CK); } catch (e) {} }
    } catch (e) { S.broken = true; }
    S.loaded = true; resolveReady(S); emit();
    // pages render stars after loading their data: keep new ones painted
    new MutationObserver(ms => { if (ms.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches("button.fstar") || n.querySelector("button.fstar"))))) paint(); }).observe(document.body, { childList: true, subtree: true });
  }
  window.OPFOLLOW = {
    ready, has: id => S.ids.has(Number(id)), list: () => [...S.ids], signedIn: () => !!S.user, closed: () => S.closed,
    on(fn) { subs.push(fn); if (S.loaded) { try { fn(S.ids); } catch (e) {} } },
    paint, button: (id, name, cls = "") => `<button type="button" class="fstar ${cls}" data-follow="${Number(id)}" data-name="${String(name || "").replace(/[&<>"']/g, "")}" aria-pressed="false" aria-label="Follow ${String(name || "").replace(/[&<>"']/g, "")}"></button>`,
    signInMsg: () => signInMsg(),
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
