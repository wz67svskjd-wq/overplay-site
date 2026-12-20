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
.lvdt{display:inline-block;width:7px;height:7px;border-radius:50%;background:#e5293a;flex:none;animation:lvp 1.4s ease-in-out infinite}
.lvsc{display:inline-flex;align-items:center;gap:4px;flex:none;padding:1px 6px;border-radius:999px;background:color-mix(in srgb,#e5293a 10%,transparent);color:light-dark(#b3202f,#ff8f9a);font:700 11px/1.5 Inter,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap}
.lvsc b{font-weight:800}
.lvbr{display:none}
@media(max-width:640px){.lvsc{padding:0 5px;font-size:10.5px}.lt .tm div:has(.lvbr){flex-wrap:wrap;row-gap:1px;padding:5px 0}.lt .tm div:has(.lvbr) .lvbr{display:block;flex-basis:100%;height:0;order:2}.lt .tm div:has(.lvbr) .fstar{order:1}.lt .tm div:has(.lvbr) .lvsc,.lt .tm div:has(.lvbr) .lvmv{order:3}.lt .tm div:has(.lvbr) .lvsc{margin-left:26px}}
.lvmv{flex:none;font:800 10px/1 Inter,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap}.lvmv.up{color:light-dark(#1a7f4b,#5fd69a)}.lvmv.dn{color:light-dark(#b3303e,#ff8f9a)}
tr.lv-mv{position:relative;z-index:3}
tr.lvrow td{background:color-mix(in srgb,#e5293a 4%,var(--card,transparent))}
.lvpv{font-weight:500!important;opacity:.8}
[data-fx]{cursor:pointer}
[data-fx].pv{outline:1.5px dashed currentColor;outline-offset:1px;opacity:.75}
[data-fx]:focus-visible{outline:2px solid var(--lav,#c3b2ff);outline-offset:2px}
.fxpop{position:absolute;z-index:70;display:block;min-width:168px;max-width:min(240px,calc(100vw - 16px));padding:9px 12px 10px;border-radius:10px;background:#1d0f38;color:#fff;font:500 12px/1.35 Inter,sans-serif;box-shadow:0 0 0 1px #c3b2ff59,0 6px 24px #07051a59;text-align:center;text-decoration:none}
.fxpop::after{content:"";position:absolute;bottom:-5px;left:var(--ax,20px);width:10px;height:10px;background:#1d0f38;transform:rotate(45deg)}
.fxpop.dn::after{bottom:auto;top:-5px}
.fxpop small{display:block;color:#cfc4ec;font:700 10px Inter,sans-serif;letter-spacing:.05em;text-transform:uppercase}
.fxpop small em{font-style:normal;color:#ff8f9a}
.fxpop .fxs{display:flex;align-items:center;justify-content:center;gap:12px;margin:7px 0 4px}
.fxpop .fxs img{width:28px;height:28px;object-fit:contain;background:#fff;border-radius:6px;padding:2px}
.fxpop .fxs b{font:400 24px/1 Anton,Impact,sans-serif;letter-spacing:.02em;font-variant-numeric:tabular-nums}
.fxpop .fxn{display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:11px;color:#e9e4f7}
.fxpop .fxn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fxpop .fxgo{display:block;margin-top:7px;padding-top:6px;border-top:1px solid #ffffff1f;color:#c3b2ff;font-weight:700}
a.fxpop:hover .fxgo{text-decoration:underline}
@media (prefers-reduced-motion:reduce){.lvdt{animation:none}}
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

  // ---------- finished matches stay known for the rest of the day: the server drops a finished row 6 hours after full time,
  // the static files only catch up with the next build. Kept in this browser for 30 hours after kick-off (no events, small).
  const CK = "op-live-done";
  function recall() {
    try { const o = JSON.parse(localStorage.getItem(CK) || "{}"), now = Date.now(); return Object.values(o).filter(x => x && x.fixture_id && now - ko(x) < 30 * 3600e3).map(x => Object.assign({}, x, { _c: 1 })); } catch (e) { return []; }
  }
  function remember(list) {
    try {
      const o = {}, now = Date.now();
      recall().concat(list.filter(isDone)).forEach(x => { if (now - ko(x) < 30 * 3600e3) { const y = Object.assign({}, x); delete y.events; delete y._c; o[x.fixture_id] = y; } });
      localStorage.setItem(CK, JSON.stringify(o));
    } catch (e) {}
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
      remember(list);
      [...rows.keys()].forEach(id => { if (!seen.has(id) && !(rows.get(id) || {})._c) { rows.delete(id); changed.push(id); } });
      recall().forEach(x => { if (!rows.has(x.fixture_id)) { rows.set(x.fixture_id, x); changed.push(x.fixture_id); } });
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
        if (p.eventType === "DELETE") { const id = p.old && p.old.fixture_id, o = rows.get(id); if (o && isDone(o)) { o._c = 1; return; } if (id != null && rows.delete(id)) emit([id]); return; }
        const x = p.new; if (!x || x.fixture_id == null) return;
        // a large unchanged value (e.g. a long event list) can be left out of a Realtime message: keep the one we have
        const o = rows.get(x.fixture_id), y = Object.assign({}, x);
        if (o) Object.keys(o).forEach(k => { if (y[k] === undefined) y[k] = o[k]; });
        rows.set(x.fixture_id, y); if (isDone(y)) remember([y]); emit([x.fixture_id]);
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

  // ---------- live league tables
  // A table from data/comp/<code>.json (rows [rank, tid, p, w, d, l, gf, ga, gd, pts, form, zone, home, away, last5]) plus every
  // league match it does not hold yet: finished ones at the final score, in-progress ones as if they ended now (the usual
  // "live table"). A match counts once: the static fixture list says what the table already holds, and each club's played
  // count guards against a table that is ahead of or behind its fixture list. Knockout, qualifying and play-off rounds never
  // count; split seasons (Apertura / Clausura) only count in their own stage's tables.
  const STG = /^(Apertura|Clausura|Intermedio|Torneo Intermedio)\b/;
  const stageOf = s => (STG.exec(String(s || "").replace(/^[^:·]*:\s*/, "")) || [])[1] || "";
  const REG = s => /(^|· )Round \d+$|^Matchday \d+$/.test(s || "");
  function shortRound(r) {
    r = r || ""; let m;
    if ((m = /^Regular Season - (\d+)/.exec(r))) return "Round " + m[1];
    if ((m = /^League Stage - (\d+)/.exec(r))) return "Matchday " + m[1];
    if ((m = /^(Apertura|Clausura|Intermedio|Torneo Intermedio)\s*-\s*(\d+)$/.exec(r))) return m[1] + " · Round " + m[2];
    return r;
  }
  const fxCache = new WeakMap();
  function fixIndex(C) {
    let ix = fxCache.get(C); if (ix) return ix;
    ix = new Map();
    (C.rounds || []).forEach(([rd, ms]) => (ms || []).forEach(m => ix.set(m[0], { id: m[0], ts: m[1], st: m[2], hid: m[3], aid: m[4], sh: m[5], sa: m[6], pg: m[7], rd })));
    fxCache.set(C, ix); return ix;
  }
  const dkey = ms => new Date(ms).toDateString();
  const wdl = (f, a) => f > a ? "W" : f === a ? "D" : "L";
  const short3 = n => String(n || "").replace(/^(FC|AFC|AC|AS|SS|SSC|RC|RCD|CF|SC|SV|VfB|VfL|TSG|1\. FC|CA|CD|SL|SK|NK|FK|KV|KRC|RSC)\s+/i, "").slice(0, 3).toUpperCase();
  const key = r => [r[9], r[8], r[6]];
  const above = (a, b) => { const x = key(a.r), y = key(b.r); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return a.i < b.i; };
  // re-sort: clubs whose numbers did not change keep the provider's order between them (head-to-head leagues stay right);
  // changed clubs are placed by points, goal difference, goals for
  function reorder(objs, moved) {
    const U = objs.filter(o => !moved.has(o.r[1])), K = objs.filter(o => moved.has(o.r[1])).sort((a, b) => above(a, b) ? -1 : 1), out = [];
    let i = 0, j = 0;
    while (i < U.length || j < K.length) out.push(j >= K.length || (i < U.length && above(U[i], K[j])) ? U[i++] : K[j++]);
    return out;
  }
  function bump(r, f, hg, ag, sign) {
    const home = f.hid === r[1], gf = home ? hg : ag, ga = home ? ag : hg, x = wdl(gf, ga), pts = x === "W" ? 3 : x === "D" ? 1 : 0;
    r[2] += sign; r[3] += sign * (x === "W"); r[4] += sign * (x === "D"); r[5] += sign * (x === "L");
    r[6] += sign * gf; r[7] += sign * ga; r[8] += sign * (gf - ga); r[9] += sign * pts;
    const s = home ? r[12] : r[13];
    if (s) { s[0] += sign; s[1] += sign * (x === "W"); s[2] += sign * (x === "D"); s[3] += sign * (x === "L"); s[4] += sign * gf; s[5] += sign * ga; s[6] += sign * pts; }
    return x;
  }
  const cloneRow = r => { const c = r.slice(); c[12] = r[12] && r[12].slice(); c[13] = r[13] && r[13].slice(); c[14] = r[14] && r[14].slice(); return c; };
  function liveTable(C, tb, gname) {
    const out = { rows: tb || [], info: new Map(), changed: false, today: false };
    if (!C || !tb || !tb.length) return out;
    const ix = fixIndex(C), gst = stageOf(gname), now = Date.now(), today = dkey(now);
    const elig = rd => REG(rd) && (!gst || !stageOf(rd) || stageOf(rd) === gst);
    const byT = new Map(); tb.forEach(r => byT.set(r[1], []));
    const take = f => { [f.hid, f.aid].forEach(t => { const L = byT.get(t); if (L) L.push(f); }); };
    const lv = id => { const x = rows.get(id); return x && x.comp === C.code && (isLive(x) || isDone(x)) ? x : null; };
    ix.forEach(f => { if (elig(f.rd)) take(Object.assign({}, f, { sDone: DONE.includes(f.st), L: lv(f.id) })); });
    rows.forEach(x => { if (x.comp === C.code && !ix.has(x.fixture_id) && (isLive(x) || isDone(x)) && elig(shortRound(x.round))) take({ id: x.fixture_id, ts: ko(x) / 1000, hid: x.home_id, aid: x.away_id, pg: 1, sDone: false, L: x }); });
    const ent = (f, hg, ag, live) => ({ f, hg, ag, live });
    const rowsNew = [], rowsBase = [], moved = new Set(), movedB = new Set();
    tb.forEach((row, i) => {
      const t = row[1], L = (byT.get(t) || []).sort((a, b) => a.ts - b.ts || a.id - b.id);
      const sd = L.filter(f => f.sDone), ex = L.filter(f => !f.sDone && f.L), diff = row[2] - sd.length;
      const counted = (diff < 0 ? sd.slice(0, sd.length + diff) : sd).map(f => ent(f, f.sh, f.sa, false));
      const apply = [];
      if (diff < 0) sd.slice(diff).forEach(f => { if (now - f.ts * 1000 < 4 * 864e5) apply.push(ent(f, f.sh, f.sa, false)); });
      ex.forEach((f, k) => { const e = ent(f, f.L.home_goals ?? 0, f.L.away_goals ?? 0, isLive(f.L)); if (k < diff) counted.push(e); else apply.push(e); });
      const r = cloneRow(row), b = cloneRow(row);
      const lettersOf = es => es.map(e => wdl(e.f.hid === t ? e.hg : e.ag, e.f.hid === t ? e.ag : e.hg)).join("");
      const fs = String(row[10] || ""), formOk = !!fs && lettersOf(counted.slice(-fs.length)) === fs;
      apply.forEach(e => { bump(r, e.f, e.hg, e.ag, 1); });
      if (apply.length) {
        moved.add(t);
        if (fs) r[10] = (fs + lettersOf(apply)).slice(-5);
      }
      const merged = counted.concat(apply).sort((x, y) => x.f.ts - y.f.ts);
      if (apply.length && r[14]) {
        const l5 = merged.slice(-5), s = [l5.length, 0, 0, 0, 0, 0, 0, ""];
        l5.forEach(e => { const home = e.f.hid === t, gf = home ? e.hg : e.ag, ga = home ? e.ag : e.hg, x = wdl(gf, ga); s[1] += x === "W"; s[2] += x === "D"; s[3] += x === "L"; s[4] += gf; s[5] += ga; s[6] += x === "W" ? 3 : x === "D" ? 1 : 0; s[7] += x; });
        r[14] = s;
      }
      counted.forEach(e => { if (e.f.sDone && dkey(e.f.ts * 1000) === today) { bump(b, e.f, e.hg, e.ag, -1); movedB.add(t); } });
      if (apply.length || movedB.has(t)) out.today = true;
      const fx = merged.slice(-5).map(e => ({ id: e.f.id, ts: e.f.ts, c: C.code, hid: e.f.hid, aid: e.f.aid, hg: e.hg, ag: e.ag, side: e.f.hid === t ? "H" : "A", pg: e.f.pg || e.f.L ? 1 : 0, live: e.live ? 1 : 0, hn: (C.teams || {})[e.f.hid] || (e.f.L && e.f.L.home_name) || "", an: (C.teams || {})[e.f.aid] || (e.f.L && e.f.L.away_name) || "" }));
      const now5 = apply.filter(e => e.live || dkey(e.f.ts * 1000) === today).map(e => { const home = e.f.hid === t, opp = home ? e.f.aid : e.f.hid; return { id: e.f.id, live: e.live, gf: home ? e.hg : e.ag, ga: home ? e.ag : e.hg, home, opp, abbr: short3((C.teams || {})[opp] || (e.f.L && (home ? e.f.L.away_name : e.f.L.home_name))), lab: e.f.L ? label(e.f.L) : "FT" }; });
      out.info.set(t, { fx: formOk || !fs ? fx : null, now: now5, pv: apply.some(e => e.live), d: 0 });
      rowsNew.push({ r, i }); rowsBase.push({ r: b, i });
    });
    if (!out.today) return out;
    const rk = tb.map(r => r[0]), zn = tb.map(r => r[11]);
    const fin = reorder(rowsNew, moved), base = reorder(rowsBase, movedB), bi = new Map();
    base.forEach((o, k) => bi.set(o.r[1], k));
    out.rows = fin.map((o, k) => { o.r[0] = rk[k]; o.r[11] = zn[k]; const inf = out.info.get(o.r[1]); inf.d = bi.get(o.r[1]) - k; return o.r; });
    out.changed = moved.size > 0;
    return out;
  }

  // FLIP: rows tagged data-tk glide from where they were to where the new render puts them
  function flip(root, render) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches, before = new Map();
    if (!reduce && root) root.querySelectorAll("tr[data-tk]").forEach(e => before.set(e.dataset.tk, e.getBoundingClientRect().top));
    render();
    if (reduce || !before.size || !root) return;
    root.querySelectorAll("tr[data-tk]").forEach(e => {
      const b = before.get(e.dataset.tk); if (b == null) return;
      const dy = b - e.getBoundingClientRect().top; if (Math.abs(dy) < 1) return;
      e.classList.add("lv-mv"); e.style.transition = "none"; e.style.transform = `translateY(${dy}px)`;
      requestAnimationFrame(() => requestAnimationFrame(() => { e.style.transition = "transform .7s cubic-bezier(.2,.7,.2,1)"; e.style.transform = ""; }));
      setTimeout(() => { e.classList.remove("lv-mv"); e.style.transition = ""; }, 800);
    });
  }
  // the small marks a live table row carries: pulsing dot + score + minute for a match in progress, ▲/▼ against this morning
  function mark(inf) {
    if (!inf) return "";
    const n = (inf.now || []).find(x => x.live);
    const sc = n ? `<span class="lvsc" title="Live: ${n.home ? "home" : "away"} v ${esc(n.abbr)}"><i class="lvdt" aria-hidden="true"></i>${n.gf}–${n.ga}<span class="ab"> ${esc(n.abbr)}</span> <b>${esc(n.lab)}</b></span>` : "";
    const mv = inf.d ? `<span class="lvmv ${inf.d > 0 ? "up" : "dn"}" aria-label="${inf.d > 0 ? "Up" : "Down"} ${Math.abs(inf.d)} today">${inf.d > 0 ? "▲" : "▼"}${Math.abs(inf.d)}</span>` : "";
    return (sc ? `<span class="lvbr"></span>` : "") + sc + mv;
  }

  // ---------- result pop-ups on W/D/L chips
  // A chip carries data-fx="fixture,ts,comp,homeId,awayId,homeGoals,awayGoals,H|A,page 0|1,live 0|1" and data-fxn="Home|Away".
  // Computer: hover or keyboard focus shows it. Phone: tap shows it (one at a time), tap it to open the match, tap outside to close.
  const fxAttr = o => ` data-fx="${[o.id, o.ts, esc(o.c), o.hid, o.aid, o.hg, o.ag, o.side, o.pg ? 1 : 0, o.live ? 1 : 0].join(",")}" data-fxn="${esc(o.hn)}|${esc(o.an)}"`;
  function chip(o, tag, cls) {
    const home = o.side === "H", gf = home ? o.hg : o.ag, ga = home ? o.ag : o.hg, x = wdl(gf, ga);
    const lab = `${o.live ? "Live, " : ""}${x === "W" ? "Win" : x === "D" ? "Draw" : "Defeat"} ${gf}–${ga} ${home ? "v" : "at"} ${home ? o.an : o.hn}`;
    tag = tag || "i";
    const href = tag === "a" ? ` href="match.html?id=${Number(o.id)}"` : ` tabindex="0" role="button"`;
    return `<${tag} class="${x}${o.live ? " pv" : ""}${cls ? " " + cls : ""}"${href}${fxAttr(o)} aria-label="${esc(lab)}">${x}</${tag}>`;
  }
  const api = { crest: id => `crests/${Number(id)}.png`, abbr: c => String(c || "").toUpperCase() };
  let pop = null, popFor = null, hideT = 0, lastPtr = "mouse";
  function closeFx() { clearTimeout(hideT); if (pop) pop.remove(); if (popFor) popFor.removeAttribute("aria-describedby"); pop = null; popFor = null; }
  function openFx(el) {
    if (popFor === el) { clearTimeout(hideT); return; }
    closeFx();
    const v = (el.dataset.fx || "").split(","), nm = (el.dataset.fxn || "|").split("|");
    if (v.length < 10) return;
    const [id, ts, c, hid, aid, hg, ag, side, pg, live] = v;
    const d = new Date(+ts * 1000).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    const cr = t => `<img src="${api.crest(t)}" alt="" width="28" height="28" onerror="this.onerror=null;this.src='https://media.api-sports.io/football/teams/${Number(t)}.png'">`;
    const inner = `<small>${esc(d)} · ${esc(api.abbr(c))} · ${side === "H" ? "Home" : "Away"}${live === "1" ? ` · <em>Live</em>` : ""}</small><span class="fxs">${cr(hid)}<b>${Number(hg)}–${Number(ag)}</b>${cr(aid)}</span><span class="fxn"><span>${esc(nm[0])}</span><span>${esc(nm[1])}</span></span>${pg === "1" ? `<span class="fxgo">Match page ›</span>` : ""}`;
    pop = document.createElement(pg === "1" ? "a" : "div");
    pop.className = "fxpop"; pop.id = "fxpop"; pop.setAttribute("role", "tooltip");
    if (pg === "1") { pop.href = "match.html?id=" + Number(id); pop.tabIndex = -1; }
    pop.innerHTML = inner;
    document.body.append(pop);
    popFor = el; el.setAttribute("aria-describedby", "fxpop");
    const r = el.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, vw = document.documentElement.clientWidth;
    const left = Math.max(8, Math.min(vw - w - 8, r.left + r.width / 2 - w / 2)), below = r.top - h - 10 < 8;
    pop.style.left = left + scrollX + "px";
    pop.style.top = (below ? r.bottom + 9 : r.top - h - 9) + scrollY + "px";
    pop.classList.toggle("dn", below);
    pop.style.setProperty("--ax", Math.max(8, Math.min(w - 18, r.left + r.width / 2 - left - 5)) + "px");
    pop.addEventListener("pointerenter", () => clearTimeout(hideT));
    pop.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") hideT = setTimeout(closeFx, 160); });
  }
  const chipOf = t => t && t.closest ? t.closest("[data-fx]") : null;
  let downAt = 0;
  document.addEventListener("pointerdown", e => { lastPtr = e.pointerType || "mouse"; downAt = Date.now(); }, true);
  document.addEventListener("pointerover", e => { if (e.pointerType !== "mouse") return; const c = chipOf(e.target); if (c) openFx(c); });
  document.addEventListener("pointerout", e => { if (e.pointerType !== "mouse") return; const c = chipOf(e.target); if (c && c === popFor && !c.contains(e.relatedTarget) && !(pop && pop.contains(e.relatedTarget))) hideT = setTimeout(closeFx, 160); });
  document.addEventListener("focusin", e => { const c = chipOf(e.target); if (c && c === e.target && Date.now() - downAt > 600) openFx(c); });  // keyboard focus only; taps and clicks are handled below
  document.addEventListener("focusout", e => { if (popFor && e.target === popFor && !(pop && pop.contains(e.relatedTarget))) hideT = setTimeout(closeFx, 120); });
  document.addEventListener("click", e => {
    const c = chipOf(e.target);
    if (c) {
      if (lastPtr !== "mouse") { e.preventDefault(); if (popFor === c) closeFx(); else openFx(c); return; }
      if (c.tagName !== "A" && popFor !== c) openFx(c);
      return;
    }
    if (pop && !pop.contains(e.target)) closeFx();
  });
  document.addEventListener("keydown", e => {
    const c = chipOf(e.target);
    if (e.key === "Escape" && pop) { const f = popFor; closeFx(); if (f) f.focus(); }
    else if (c && c.tagName !== "A" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); const pg = (c.dataset.fx || "").split(",")[8]; if (pg === "1") location.href = "match.html?id=" + Number(c.dataset.fx.split(",")[0]); else openFx(c); }
  });
  addEventListener("scroll", () => { if (pop) closeFx(); }, { passive: true, capture: true });
  addEventListener("resize", () => { if (pop) closeFx(); });

  async function boot() {
    addCss();
    recall().forEach(x => rows.set(x.fixture_id, x));
    cfg = await config();
    if (!cfg) { loaded = true; emit([...rows.keys()]); resolveReady(rows); return; }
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
    liveTable, flip, mark, chip, fxAttr, shortRound, closeFx,
    refresh: () => (cfg ? fetchAll() : Promise.resolve()),
    set crest(f) { api.crest = f; }, get crest() { return api.crest; },
    set abbr(f) { api.abbr = f; }, get abbr() { return api.abbr; },
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
