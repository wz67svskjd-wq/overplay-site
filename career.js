/* Overplay career stats: the "Career" card on player pages and the "All-time" card on club pages.
   Data: data/pc/<player>.json, data/cc/<club>.json, data/career_meta.json (website/career_data.py).
   League matches, with an "All competitions" view that adds the domestic, European and South American cups (pc "x", cc "gA"/"pA"/"aA"). Our numbers come from our licensed match data; the full career before our coverage comes from
   Wikipedia (CC BY-SA 4.0, credited with a link to the article). */
(function () {
  "use strict";
  const CSS = `
.cr-box{background:var(--card);border-radius:16px;padding:18px 20px;box-shadow:0 1px 2px #1d0f3812}
.cr-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;margin:0 0 12px}
.cr-head b{font:400 30px/1 Anton,Impact,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums}
.cr-head span{font:600 14px Inter,sans-serif;color:var(--ink)}
.cr-src{font:500 12px Inter,sans-serif;color:var(--mute)}
.cr-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.cr-tiles div{border-radius:12px;padding:10px 12px;background:color-mix(in srgb,var(--lav) 16%,transparent)}
.cr-tiles b{display:block;font:400 26px/1 Anton,Impact,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums}
.cr-tiles span{display:block;margin-top:5px;font:800 10px Inter,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:var(--mute)}
.cr-cap{margin:0 0 8px;font:800 11px Inter,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:var(--mute)}
.cr-t{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums;table-layout:fixed;margin-top:16px}
.cr-t th{font:700 10px Inter,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:var(--mute);text-align:right;padding:0 4px 8px}
.cr-t td{padding:8px 4px;border-top:1px solid var(--rule);text-align:right;white-space:nowrap}
.cr-t .l{text-align:left}.cr-t col.se{width:64px}.cr-t col.lg{width:48px}.cr-t col.n{width:40px}
.cr-t td.se{color:var(--mute);font-size:13px}
.cr-t td.cl{overflow:hidden;text-overflow:ellipsis}
.cr-t td.cl a,.cr-t td.cl span.c{display:inline-flex;align-items:center;gap:7px;max-width:100%;color:inherit;text-decoration:none;font-weight:600;vertical-align:middle}
.cr-t td.cl a:hover{text-decoration:underline;text-underline-offset:3px}
.cr-t td.cl em{font-style:normal;overflow:hidden;text-overflow:ellipsis}
.cr-t td.cl img{width:18px;height:18px;object-fit:contain;flex:none}
.cr-t td.lg{color:var(--mute);font-size:12px}
.cr-t tr.w td{color:var(--mute)}.cr-t tr.w td.cl span.c{font-weight:500}
.cr-t tr.w td.lg{font-size:11px}.cr-t tr.w td.se{font-size:11px;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis}
.cr-t td.g{font-weight:700}
.cr-more{margin-top:12px;background:none;border:1.5px solid var(--rule);color:var(--ink);border-radius:999px;padding:9px 16px;font:700 13px Inter,sans-serif;cursor:pointer}
.cr-more:hover{border-color:var(--ink)}
.cr-note{margin:12px 0 0;font:500 12px/1.45 Inter,sans-serif;color:var(--mute)}
.cr-note a{color:inherit;text-underline-offset:2px}
@media(max-width:420px){.cr-box{padding:16px 14px}.cr-t{font-size:13px}.cr-t col.se{width:60px}.cr-t col.lg{width:40px}.cr-t col.n{width:32px}.cr-tiles b{font-size:22px}.cr-head b{font-size:26px}}
.cr-seg{display:inline-flex;gap:2px;padding:2px;border-radius:9px;background:color-mix(in srgb,var(--mute) 10%,transparent);margin:0 0 12px}
.cr-seg button{border:0;background:none;color:var(--mute);font:600 12px Inter,sans-serif;padding:5px 10px;border-radius:7px;cursor:pointer;min-height:28px}
.cr-seg button[aria-pressed=true]{background:var(--card);color:var(--ink);box-shadow:0 1px 2px #1d0f3826}
.cr-club .cr-lists{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
.cr-club h3{margin:0 0 6px;font:800 11px Inter,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:var(--mute)}
.cr-club ol{list-style:none;margin:0;padding:0}
.cr-club li{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--rule);font-size:14px}
.cr-club li:first-child{border-top:0}
.cr-club li i{font-style:normal;font-weight:800;font-size:12px;color:var(--mute)}
.cr-club li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.cr-club li span a{color:inherit;text-decoration:none}.cr-club li span a:hover{text-decoration:underline;text-underline-offset:3px}
.cr-club li b{font-variant-numeric:tabular-nums}
@media(max-width:760px){.cr-club .cr-lists{grid-template-columns:1fr;gap:14px}}`;
  const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const num = n => Number(n || 0).toLocaleString("en-GB");
  const plur = (n, w, p) => `${num(n)} ${n === 1 ? w : (p || w + "s")}`;
  // cal: 0 European season, 1 calendar year, a year > 1: calendar seasons before it, provider "end year" seasons from it (J1 2027 = 2026/27)
  const label = (s, cal) => cal < 0 ? (s > -cal ? `${s}/${String(s + 1).slice(2)}` : String(s)) : cal > 1 ? (s >= cal ? `${s - 1}/${String(s).slice(2)}` : String(s)) : cal ? String(s) : `${s}/${String(s + 1).slice(2)}`;
  const crest = (id, local) => `<img src="${local ? `crests/${Number(id)}.png` : `https://media.api-sports.io/football/teams/${Number(id)}.png`}" alt="" loading="lazy" width="18" height="18">`;
  const files = get("data/files.json");
  const meta = files.then(l => l && l.includes("career_meta.json") ? get("data/career_meta.json") : null);
  const clubList = files.then(l => l && l.includes("clubs.json") ? get("data/clubs.json") : null).then(l => new Set((l || []).map(x => x[0])));

  // one quiet line on what the numbers cover, from the data itself (new leagues appear automatically)
  function coverage(M) {
    const f = Object.values(M.lg).map(v => v[3]).filter(Boolean).sort((a, b) => a - b);
    if (!f.length) return "League games only.";
    const a = f.filter(y => y <= f[0] + 1), b = f.filter(y => y > f[0] + 1);
    return `League games: ${a.length} leagues from ${label(f[0], 0)}${b.length ? `, ${b.length} more from ${label(b[0], 0)} or later` : ""}.`;
  }

  // ------------------------------------------------------------------ player page
  function playerCard(id, D, M, CL) {
    const L = M.lg, gk = !!D.gk, S = D.s || [];
    const cal = c => L[c] && L[c][1];
    const tot = S.reduce((t, r) => { t[0] += r[3]; t[1] += r[4]; t[2] += r[5] || 0; if (r[6] != null) { t[3] += r[6]; t[4]++; } if (r[7] != null) t[5] += r[7]; return t; }, [0, 0, 0, 0, 0, 0]);
    const since = S.length ? S[S.length - 1][0] : null, seasons = new Set(S.map(r => r[0])).size;
    const W = D.w;
    // Wikipedia rows that end before his first season in our data: earlier years, never overlapping our numbers
    let earlier = [];
    if (W && W.r && since) {
      const firstCal = cal(S[S.length - 1][2]);
      earlier = W.r.filter(r => { const m = String(r[0]).match(/^(\d{4})(?:–(\d{4})?)?$/); if (!m) return false; if (m[0].endsWith("–")) return false; const end = +(m[2] || m[1]); return end < since || (end === since && !firstCal); }).reverse();
    } else if (W && W.r && !since) earlier = W.r.slice().reverse();
    const rows = [];
    const clubCell = (tid, nm, local) => CL.has(Number(tid)) ? `<a href="club?id=${Number(tid)}">${crest(tid, local)}<em>${esc(nm)}</em></a>` : `<span class="c">${crest(tid, local)}<em>${esc(nm)}</em></span>`;
    S.forEach(r => {
      const c = D.c[r[1]] || ["", 0];
      const nums = gk ? [r[3], r[6] == null ? "–" : r[6], r[7] == null ? "–" : r[7]] : [r[3], r[4], r[5] == null ? "–" : r[5]];
      rows.push(`<tr><td class="l se">${label(r[0], cal(r[2]))}</td><td class="l cl">${clubCell(r[1], c[0], c[1])}</td><td class="lg" title="${esc(L[r[2]] ? L[r[2]][0] : r[2])}">${esc(L[r[2]] ? L[r[2]][2] : r[2])}</td><td>${nums[0]}</td><td class="g">${nums[1]}</td><td>${nums[2]}</td></tr>`);
    });
    earlier.forEach(r => {
      rows.push(`<tr class="w"><td class="l se">${esc(String(r[0]).replace(/^(\d{4})–(\d\d)(\d\d)$/, "$1–$3"))}</td><td class="l cl"><span class="c"><em>${esc(r[1])}${r[4] ? " (loan)" : ""}</em></span></td><td class="lg" title="Wikipedia">Wiki</td><td>${r[2] == null ? "–" : r[2]}</td><td class="g">${gk ? "–" : (r[3] == null ? "–" : r[3])}</td><td>–</td></tr>`);
    });
    const SHOW = 6;
    let head = "";
    // the Wikipedia total must cover at least what we count ourselves; a stale or partial infobox is not shown as a career total
    if (W && W.tot && (W.tot[0] || W.tot[1]) && W.tot[0] >= tot[0] && W.tot[1] >= tot[1]) {
      head = `<p class="cr-head"><b>${gk ? num(W.tot[0]) : num(W.tot[1])}</b><span>${gk ? "league apps in his career" : `league goals in ${plur(W.tot[0], "app")}`}</span><span class="cr-src">Full career, Wikipedia${W.u ? `, as of ${esc(W.u)}` : ""}</span></p>`;
    }
    const aFrom = Math.min(...S.filter(r => r[5] != null).map(r => r[0]), 9999);
    const csFrom = gk ? Math.min(...S.filter(r => r[6] != null).map(r => r[0]), 9999) : 9999;
    const tiles = since ? (gk
      ? [[num(tot[0]), "Apps"], [tot[4] ? num(tot[3]) : "–", csFrom < 9999 ? `Clean sheets from ${label(csFrom, cal(S.find(r => r[0] === csFrom)[2]))}` : "Clean sheets"], [num(tot[5]), "Conceded"]]
      : [[num(tot[0]), "Apps"], [num(tot[1]), "Goals"], [aFrom < 9999 ? num(tot[2]) : "–", aFrom > since && aFrom < 9999 ? `Assists from ${label(aFrom, cal(S.find(r => r[0] === aFrom)[2]))}` : "Assists"]]) : null;
    const csSeasons = gk ? S.filter(r => r[6] != null).map(r => r[0]) : [];
    const notes = [coverage(M)];
    const po = [...new Set(S.filter(r => (M.po || []).includes(r[2])).map(r => L[r[2]][2]))];
    if (po.length) notes.push(`Play-off games count as league games in ${po.join(", ")}.`);
    if (gk && since) notes.push(csSeasons.length ? `Clean sheets (60+ minutes, nothing conceded) only for seasons with match data, from ${label(csFrom, cal(S.find(r => r[0] === csFrom)[2]))}; earlier seasons show –.` : "Clean sheets are counted only for seasons with match data, so none are shown here.");
    if (W && (head || earlier.length)) notes.push(`${head ? "Full career" : "Earlier clubs"}${head && earlier.length ? " and earlier clubs" : ""}: <a href="https://en.wikipedia.org/wiki/${encodeURIComponent(W.t.replace(/ /g, "_"))}" target="_blank" rel="noopener">Wikipedia</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.`);
    const table = rs => rs.length ? `<table class="cr-t"><colgroup><col class="se"><col><col class="lg"><col class="n"><col class="n"><col class="n"></colgroup><thead><tr><th class="l">Season</th><th class="l">Club</th><th>Comp</th><th>Apps</th><th>${gk ? "CS" : "G"}</th><th>${gk ? "GA" : "A"}</th></tr></thead><tbody>${rs.map((r, i) => i < SHOW ? r : r.replace("<tr", "<tr hidden")).join("")}</tbody></table>${rs.length > SHOW ? `<button type="button" class="cr-more">Show all ${rs.length} rows</button>` : ""}` : "";
    const lgView = `${tiles ? `<p class="cr-cap">In our data since ${label(since, cal(S[S.length - 1][2]))} · ${plur(seasons, "season")}</p><div class="cr-tiles">${tiles.map(t => `<div><b>${t[0]}</b><span>${t[1]}</span></div>`).join("")}</div>` : `<p class="cr-cap">No league seasons in our data yet</p>`}${table(rows)}`;
    // all competitions: the league rows plus every cup season we have (domestic cups, European and South American cups)
    const X = D.x || [], CU = M.cups || {};
    let allView = "";
    if (X.length) {
      const xt = X.reduce((t, r) => { t[0] += r[3]; t[1] += r[4]; t[2] += r[5] || 0; return t; }, [0, 0, 0]);
      const all = S.map(r => ({ s: r[0], c: cal(r[2]), r, cup: 0 })).concat(X.map(r => ({ s: r[0], c: CU[r[2]] ? CU[r[2]][1] : 0, r, cup: 1 })))
        .sort((a, b) => b.s - a.s || a.c - b.c || a.cup - b.cup);
      const arows = all.map(o => { const r = o.r, c = D.c[r[1]] || ["", 0];
        const nm = o.cup ? (CU[r[2]] || [r[2], 0, r[2]]) : (L[r[2]] || [r[2], 0, r[2]]);
        const nums = o.cup ? [r[3], gk ? "–" : r[4], gk ? "–" : (r[5] == null ? "–" : r[5])] : gk ? [r[3], r[6] == null ? "–" : r[6], r[7] == null ? "–" : r[7]] : [r[3], r[4], r[5] == null ? "–" : r[5]];
        return `<tr><td class="l se">${label(r[0], o.c)}</td><td class="l cl">${clubCell(r[1], c[0], c[1])}</td><td class="lg" title="${esc(nm[0])}">${esc(nm[2])}</td><td>${nums[0]}</td><td class="g">${nums[1]}</td><td>${nums[2]}</td></tr>`; });
      const at = gk ? [[num(tot[0] + xt[0]), "Apps"], [num(tot[0]), "League apps"], [num(xt[0]), "Cup apps"]]
        : [[num(tot[0] + xt[0]), "Apps"], [num(tot[1] + xt[1]), "Goals"], [aFrom < 9999 ? num(tot[2] + xt[2]) : "–", "Assists"]];
      allView = `<p class="cr-cap">Leagues and cups · ${plur(X.length, "cup season")}</p><div class="cr-tiles">${at.map(t => `<div><b>${t[0]}</b><span>${t[1]}</span></div>`).join("")}</div>${table(arows)}`;
    }
    const seg = allView ? `<div class="cr-seg" role="group" aria-label="Career stats for"><button type="button" data-cv="lg" aria-pressed="true">League</button><button type="button" data-cv="all" aria-pressed="false">All competitions</button></div>` : "";
    const allNote = allView ? ` All competitions adds the domestic cups and the European and South American cups: from our match data for the recent seasons, earlier seasons as the data provider lists them.` : " Cup games are not included.";
    const html = `<section class="psec" id="career-sec"><h2>Career</h2><div class="cr-box">
      ${head}${seg}
      <div data-cv="lg">${lgView}</div>${allView ? `<div data-cv="all" hidden>${allView}</div>` : ""}
      <p class="cr-note">${notes.join(" ")}${allNote}</p></div></section>`;
    return html;
  }

  function mountPlayer(id) {
    const main = document.getElementById("main"); if (!main) return;
    let done = false;
    const go = () => {
      if (done || !main.querySelector(".share")) return;
      done = true; obs.disconnect();
      Promise.all([get(`data/pc/${id}.json`), meta, clubList]).then(([D, M, CL]) => {
        if (!D || !M || (!D.s.length && !D.w)) return;
        const t = document.createElement("div"); t.innerHTML = playerCard(id, D, M, CL);
        const sec = t.firstElementChild;
        sec.dataset.o = 50;  // after this season's sections, before honours and transfers
        const cols = [...main.querySelectorAll(".cols > div")];
        if (cols.length) { (cols.length > 1 && cols[1].offsetHeight < cols[0].offsetHeight ? cols[1] : cols[0]).append(sec); if (typeof window.rebalance === "function") window.rebalance(); }
        else main.insertBefore(sec, main.querySelector(".share"));
        sec.querySelectorAll(".cr-more").forEach(b => { b.onclick = () => { b.parentElement.querySelectorAll("tr[hidden]").forEach(r => r.hidden = false); b.remove(); if (typeof window.rebalance === "function") window.rebalance(); }; });
        const sg = sec.querySelector(".cr-seg");
        if (sg) sg.addEventListener("click", e => { const bt = e.target.closest("button[data-cv]"); if (!bt) return; sg.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === bt))); sec.querySelectorAll("div[data-cv]").forEach(d => d.hidden = d.dataset.cv !== bt.dataset.cv); if (typeof window.rebalance === "function") window.rebalance(); });
      });
    };
    const obs = new MutationObserver(go);
    obs.observe(main, { childList: true });
    go();
  }

  // ------------------------------------------------------------------ club page
  function clubCard(D, M) {
    const lab = s => label(s, D.cal);
    const list = (k, unit) => D[k] && D[k].length ? `<ol>${D[k].map((p, i) => `<li><i>${i + 1}</i><span>${p[3] ? `<a href="player?id=${Number(p[0])}">${esc(p[1])}</a>` : esc(p[1])}</span><b>${num(p[2])}</b></li>`).join("")}</ol>` : `<p class="note">None yet.</p>`;
    const af = D.af && D.af > D.from ? ` <span style="font-weight:600;letter-spacing:0;text-transform:none">from ${lab(D.af)}</span>` : "";
    const lists = sfx => `<div class="cr-lists"><div><h3>Top scorers</h3>${list("g" + sfx)}</div><div><h3>Most appearances</h3>${list("p" + sfx)}</div><div><h3>Most assists${af}</h3>${list("a" + sfx)}</div></div>`;
    const has = !!(D.gA || D.pA);
    return `<section class="card cr-club" id="career-club"><h2>All-time · ${lab(D.from)} to ${lab(D.to)}</h2>
      ${has ? `<div class="cr-seg" role="group" aria-label="All-time leaders for"><button type="button" data-cv="lg" aria-pressed="true">League</button><button type="button" data-cv="all" aria-pressed="false">All competitions</button></div>` : ""}
      <div data-cv="lg">${lists("")}</div>${has ? `<div data-cv="all" hidden>${lists("A")}</div>` : ""}
      <p class="cr-note">League games for this club in our data (${plur(D.n, "player")}).${has ? " All competitions adds the domestic, European and South American cup games we have." : " Cup games are not included."}</p></section>`;
  }

  function mountClub(id) {
    const body = document.getElementById("body"); if (!body) return;
    let D = null, M = null, asked = false;
    const place = () => {
      if (!D || !M || document.getElementById("career-club")) return;
      const pro = body.querySelector("#pro");
      const onOverview = document.querySelector('#tabs button[data-t="overview"][aria-pressed="true"]');
      if (!pro || !onOverview) return;
      const t = document.createElement("div"); t.innerHTML = clubCard(D, M);
      const sec = t.firstElementChild;
      body.insertBefore(sec, pro);
      const sg = sec.querySelector(".cr-seg");
      if (sg) sg.addEventListener("click", e => { const bt = e.target.closest("button[data-cv]"); if (!bt) return; sg.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === bt))); sec.querySelectorAll("div[data-cv]").forEach(d => d.hidden = d.dataset.cv !== bt.dataset.cv); });
    };
    const start = () => {
      if (asked) return place();
      asked = true;
      meta.then(m => {
        if (!m || !(m.cc || []).includes(id)) return;
        return get(`data/cc/${id}.json`).then(d => { if (d) { D = d; M = m; place(); } });
      });
    };
    const obs = new MutationObserver(() => { if (body.querySelector("#pro")) start(); });
    obs.observe(body, { childList: true });
    if (body.querySelector("#pro")) start();
  }

  const id = +(window.OPID || new URLSearchParams(location.search).get("id") || 0);
  if (!id) return;
  const mount = document.getElementById("career-mount");
  if (!mount) return;
  if (mount.dataset.k === "club") mountClub(id); else mountPlayer(id);
})();
