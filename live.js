// Overplay live scores for every page: reads public.live_matches (Supabase, filled once a minute by the
// "live-scores" Edge Function), keeps it fresh with Realtime (pages that show scores call OPLIVE.realtime()),
// falls back to polling, and shows a "Live" badge in the nav while any of our matches is being played.
// OPLIVE.details(id): one match's live stats, lineups and ratings (public.live_details), for the match page only.
// Read-only: the publishable key can only SELECT this table. Never breaks a page: every failure is silent.
(function () {
  const LIVE = ["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT", "SUSP"], DONE = ["FT", "AET", "PEN"], OFF = ["PST", "CANC", "ABD", "AWD", "WO"];
  const SBJS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js";
  const rows = new Map(), subs = [];
  let cfg = null, ok = false, loaded = false, wantRT = false, rtOk = false, rtStarted = false, timer = 0, lastFetch = 0, resolveReady;
  const ready = new Promise(r => (resolveReady = r));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- helpers other pages use
  const ko = r => Date.parse(r.kickoff);
  const isLive = r => !!r && LIVE.includes(r.status) && Date.now() - ko(r) < 5 * 3600e3;
  const isDone = r => !!r && DONE.includes(r.status);
  function label(r) {
    if (!r) return "";
    if (r.status === "HT") return "HT";
    if (r.status === "BT") return "Break";
    if (r.status === "P") return "Pens";
    if (r.status === "INT") return "Paused";
    if (r.status === "SUSP") return "Suspended";
    if (LIVE.includes(r.status)) return r.elapsed != null ? r.elapsed + (r.extra ? "+" + r.extra : "") + "'" : "Live";
    if (r.status === "FT") return "FT";
    if (r.status === "AET") return "AET";
    if (r.status === "PEN") return "Pens";
    if (r.status === "PST") return "Postponed";
    if (r.status === "CANC") return "Cancelled";
    if (OFF.includes(r.status)) return "Off";
    return new Date(ko(r)).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  // red cards per side ([home, away]); a second yellow counts as a red
  function reds(r) { const o = [0, 0]; (r && r.events || []).forEach(e => { if (e.t === "card" && /red|second yellow/i.test(e.d)) o[e.s ? 1 : 0]++; }); return o; }
  const mins = e => (e.m || 0) + (e.x || 0) / 100;
  const minute = e => e.m == null ? "" : e.m + (e.x ? "+" + e.x : "") + "'";
  const cardIc = d => /second yellow/i.test(d) ? `<i class="lvc ly2" role="img" aria-label="Second yellow card"></i>` : /red/i.test(d) ? `<i class="lvc lr" role="img" aria-label="Red card"></i>` : `<i class="lvc ly" role="img" aria-label="Yellow card"></i>`;
  const redIcons = n => n ? `<span class="lvr" aria-label="${n} red card${n > 1 ? "s" : ""}">${"<i></i>".repeat(Math.min(n, 3))}</span>` : "";
  // Timeline (newest first while live): goals, cards, subs, VAR. Returns an <ol> or "".
  function timeline(r, opts = {}) {
    const ev = (r.events || []).slice().sort((a, b) => mins(a) - mins(b));
    if (!ev.length) return "";
    let h = 0, a = 0;
    const items = ev.map(e => {
      let ic = "", main = "", sub = "";
      if (e.t === "goal") {
        const miss = /missed/i.test(e.d);
        if (!miss) { if (e.s) a++; else h++; }
        ic = miss ? `<i class="lvi miss">MISS</i>` : `<i class="lvi g">${/own/i.test(e.d) ? "OG" : /penalty/i.test(e.d) ? "PEN" : "GOAL"}</i>`;
        main = `<b>${esc(e.p || "Goal")}</b>`;
        sub = miss ? "Missed penalty" : [e.a && !/own/i.test(e.d) ? "Assist " + esc(e.a) : /own/i.test(e.d) ? "Own goal" : /penalty/i.test(e.d) ? "Penalty" : "", `${h}–${a}`].filter(Boolean).join(" · ");
      } else if (e.t === "card") {
        ic = cardIc(e.d); main = esc(e.p || e.d); sub = /second yellow/i.test(e.d) ? "Second yellow, sent off" : /red/i.test(e.d) ? "Red card" : "Yellow card";
      } else if (e.t === "subst") {
        ic = `<i class="lvi s" aria-label="Substitution"><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 2v9M1.5 8.5 4 11l2.5-2.5M12 14V5M9.5 7.5 12 5l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></i>`;
        main = `<b>${esc(e.a || "Substitute")}</b>`; sub = e.p ? "Off: " + esc(e.p) : "";
      } else if (e.t === "var") { ic = `<i class="lvi v">VAR</i>`; main = esc(e.d || "VAR check"); sub = e.p ? esc(e.p) : ""; }
      else return "";
      const cell = `<span class="lvt">${main}${sub ? `<small>${sub}</small>` : ""}</span>`;
      return e.s ? `<li><span></span><span class="lvm">${minute(e)}</span><span class="lve">${ic}${cell}</span></li>` : `<li><span class="lve h">${cell}${ic}</span><span class="lvm">${minute(e)}</span><span></span></li>`;
    }).filter(Boolean);
    if (opts.newestFirst) items.reverse();
    return `<ol class="lvtl">${items.join("")}</ol>`;
  }

  // ---------- styles (kept here so every page that loads live.js gets them)
  const css = `.lv-badge{display:inline-flex;align-items:center;gap:5px;margin-left:7px;padding:2px 7px 2px 6px;border-radius:999px;background:#e5293a;color:#fff;font:800 10px/1.4 Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;vertical-align:1px}
.lv-badge::before,.lv-dot{content:"";width:6px;height:6px;border-radius:50%;background:#fff;animation:lvp 1.6s ease-in-out infinite}
.menu-btn .lv-dot{position:absolute;top:6px;right:6px;width:8px;height:8px;background:#e5293a;box-shadow:0 0 0 2px #2f1857}
nav .menu-btn{position:relative}
@keyframes lvp{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){.lv-badge::before,.lv-dot{animation:none}}
.lvc{display:inline-block;flex:none;width:10px;min-width:0;height:14px;padding:0;border-radius:2px;vertical-align:-2px}
.lvc.ly{background:#f5c518}.lvc.lr{background:#e5293a}
.lvc.ly2{background:linear-gradient(135deg,#f5c518 0 50%,#e5293a 50% 100%)}
.lvr{display:inline-flex;gap:2px;flex:none;vertical-align:-1px}.lvr i{width:7px;height:10px;border-radius:1.5px;background:#e5293a}
.lvi{flex:none;display:inline-grid;place-items:center;font:800 9px Inter,sans-serif;letter-spacing:.05em;border-radius:4px;min-width:30px;height:18px;padding:0 4px;font-style:normal}
.lvi.g{background:var(--p,#2f1857);color:#fff}.lvi.s{background:color-mix(in srgb,var(--mute) 16%,transparent);color:var(--ink);min-width:22px}
.lvi.v{box-shadow:inset 0 0 0 1.5px var(--mute);color:var(--mute)}.lvi.miss{box-shadow:inset 0 0 0 1.5px #ff5c6c;color:light-dark(#b3303e,#ff8f9a)}
:root:not([data-theme=light]) .lvi.g{background:light-dark(#2f1857,#c3b2ff);color:light-dark(#fff,#1d0f38)}
ol.lvtl{list-style:none;margin:0;padding:0}
.lvtl li{display:grid;grid-template-columns:minmax(0,1fr) 48px minmax(0,1fr);align-items:center;gap:8px;padding:7px 0;border-top:1px solid var(--rule);font-size:14px}
.lvtl li:first-child{border-top:0}
.lvm{text-align:center;font:800 12px Inter,sans-serif;font-variant-numeric:tabular-nums;color:var(--mute)}
.lve{display:flex;align-items:center;gap:8px;min-width:0}.lve.h{justify-content:flex-end;text-align:right}
.lvt{min-width:0;line-height:1.3;overflow-wrap:break-word}
@media(max-width:560px){.lvtl li{grid-template-columns:minmax(0,1fr) 40px minmax(0,1fr);gap:6px;font-size:13px}.lve{gap:6px}}.lvt small{display:block;color:var(--mute);font-size:12px}
.lv-flash{animation:lvf 2.4s ease-out}@keyframes lvf{0%{background:color-mix(in srgb,#c3b2ff 45%,transparent)}100%{background:transparent}}`;
  function addCss() { if (document.getElementById("lv-css")) return; const s = document.createElement("style"); s.id = "lv-css"; s.textContent = css; document.head.append(s); }

  // ---------- nav badge
  function badge() {
    const n = [...rows.values()].filter(isLive).length;
    const a = document.querySelector('nav .links a[href="competition.html"]'), mb = document.querySelector("nav .menu-btn");
    if (!a) return;
    let b = a.querySelector(".lv-badge");
    if (n && !b) { b = document.createElement("span"); b.className = "lv-badge"; a.append(b); }
    if (b) { if (n) { b.textContent = "Live"; b.setAttribute("aria-label", `${n} match${n > 1 ? "es" : ""} live`); a.title = `${n} match${n > 1 ? "es" : ""} live now`; } else { b.remove(); a.removeAttribute("title"); } }
    if (mb) { let d = mb.querySelector(".lv-dot"); if (n && !d) { d = document.createElement("span"); d.className = "lv-dot"; d.setAttribute("aria-hidden", "true"); mb.append(d); } else if (!n && d) d.remove(); }
  }

  // ---------- data
  function emit(changed) { badge(); subs.forEach(fn => { try { fn(rows, changed); } catch (e) { console.warn("live update", e && e.message); } }); }
  async function config() {
    if (window.OP_MP && window.OP_MP.url) return window.OP_MP;
    if (window.ACCT && window.ACCT.ready) { try { await Promise.race([window.ACCT.ready, new Promise(r => setTimeout(r, 6000))]); } catch (e) {} }
    if (window.OP_MP && window.OP_MP.url) return window.OP_MP;
    await new Promise(res => { const s = document.createElement("script"); s.src = "mp-config.js"; s.onload = s.onerror = res; document.head.append(s); });
    return window.OP_MP && window.OP_MP.url ? window.OP_MP : null;
  }
  async function fetchAll() {
    if (!cfg) return;
    lastFetch = Date.now();
    try {
      const r = await fetch(cfg.url + "/rest/v1/live_matches?select=*&order=kickoff.asc", { headers: { apikey: cfg.key, Authorization: "Bearer " + cfg.key }, cache: "no-store" });
      if (!r.ok) { ok = false; return; }
      const list = await r.json();
      if (!Array.isArray(list)) return;
      ok = true;
      const changed = [];
      const seen = new Set();
      list.forEach(x => { seen.add(x.fixture_id); const o = rows.get(x.fixture_id); if (!o || o.updated_at !== x.updated_at) changed.push(x.fixture_id); rows.set(x.fixture_id, x); });
      [...rows.keys()].forEach(id => { if (!seen.has(id)) { rows.delete(id); changed.push(id); } });
      if (changed.length || !loaded) { loaded = true; emit(changed); }
    } catch (e) { ok = false; }
  }
  const busy = () => [...rows.values()].some(r => isLive(r) || (r.status === "NS" && ko(r) - Date.now() < 30 * 60e3 && Date.now() - ko(r) < 3 * 3600e3));
  function schedule() {
    clearTimeout(timer);
    // realtime on: a slow safety refresh; otherwise every minute while something is (about to be) live
    const ms = rtOk ? 5 * 60e3 : busy() ? (wantRT ? 60e3 : 120e3) : 10 * 60e3;
    timer = setTimeout(async () => { if (document.visibilityState === "visible") await fetchAll(); if (wantRT && !rtStarted && busy()) startRT(); schedule(); }, ms);
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && cfg && Date.now() - lastFetch > 30e3) fetchAll().then(schedule); });

  // ---------- realtime (only on pages that ask for it, and only while something is or is about to be live)
  async function startRT() {
    if (rtStarted || !cfg || !ok) return;
    rtStarted = true;
    try {
      let sb = window.ACCT && window.ACCT.state && window.ACCT.state.sb;  // reuse the signed-in client if there is one
      if (!sb) {
        if (!window.supabase) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = SBJS; s.onload = res; s.onerror = rej; document.head.append(s); });
        sb = (window.ACCT && window.ACCT.state && window.ACCT.state.sb) || window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "op-live-ro" } });
      }
      sb.channel("op-live").on("postgres_changes", { event: "*", schema: "public", table: "live_matches" }, p => {
        if (p.eventType === "DELETE") { const id = p.old && p.old.fixture_id; if (id != null && rows.delete(id)) emit([id]); return; }
        const x = p.new; if (!x || x.fixture_id == null) return;
        // a large unchanged value (e.g. a long event list) can be left out of a Realtime message: keep the one we have
        const o = rows.get(x.fixture_id), y = Object.assign({}, x);
        if (o) Object.keys(o).forEach(k => { if (y[k] === undefined) y[k] = o[k]; });
        rows.set(x.fixture_id, y); emit([x.fixture_id]);
      }).subscribe(st => {
        const was = rtOk; rtOk = st === "SUBSCRIBED";
        if (rtOk && !was) fetchAll();  // catch anything missed while connecting
        if (was !== rtOk) schedule();
      });
    } catch (e) { rtStarted = false; rtOk = false; }
  }

  // one match's live details (019 live_details: team stats, lineups, player stats, live ratings), fetched by the match page
  // when its live_matches row says they changed (details_at). Resolves to the row or null; never throws.
  async function details(id) {
    await ready;
    if (!cfg) return null;
    try {
      const r = await fetch(cfg.url + "/rest/v1/live_details?select=fixture_id,stats,lineups,players,rated,updated_at&fixture_id=eq." + Number(id), { headers: { apikey: cfg.key, Authorization: "Bearer " + cfg.key }, cache: "no-store" });
      if (!r.ok) return null;
      const list = await r.json();
      return Array.isArray(list) && list[0] && typeof list[0] === "object" ? list[0] : null;
    } catch (e) { return null; }
  }

  async function boot() {
    addCss();
    cfg = await config();
    if (!cfg) { resolveReady(rows); return; }
    await fetchAll();
    resolveReady(rows);
    if (wantRT && busy()) startRT();
    schedule();
  }
  window.OPLIVE = {
    ready, rows: () => rows, get: id => rows.get(Number(id)), ok: () => ok,
    on(fn) { subs.push(fn); if (loaded) { try { fn(rows, [...rows.keys()]); } catch (e) {} } },
    realtime() { wantRT = true; if (loaded && busy()) startRT(); if (loaded) schedule(); },
    details, isLive, isDone, label, reds, redIcons, timeline, minute, cardIc, LIVE, DONE, OFF, esc,
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
