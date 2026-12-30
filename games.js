// Overplay games: shared helpers (data, crests, flags, player search, storage).
window.OP = (() => {
  const NMF = { "GO Ahead Eagles": "Go Ahead Eagles", "Europa Fc": "Europa FC", "Atletico DE Rafaela": "Atlético de Rafaela", "St Joseph S Fc": "St Joseph's FC" };  // spelling mistakes in the source data, corrected wherever a name is shown
  const esc = s => (Object.hasOwn(NMF, s) ? NMF[s] : String(s ?? "")).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const crest = id => id > 0 ? `<img class="crest" src="crests/${Number(id)}.png" onerror="this.onerror=null;this.src='https://media.api-sports.io/football/teams/${Number(id)}.png'" alt="" loading="lazy">` : "";
  const flag = code => code ? `<img class="flag" src="https://flagcdn.com/${esc(code)}.svg" alt="" loading="lazy">` : "";
  // search-friendly form: no accents, letters that don't decompose spelled out (Ødegaard = odegaard, Groß = gross), curly quotes and hyphens evened out
  const LETTER = { "ø": "o", "æ": "ae", "œ": "oe", "ß": "ss", "ł": "l", "đ": "d", "ð": "d", "þ": "th", "ı": "i", "’": "'", "‘": "'", "`": "'", "-": " " };
  const norm = s => String(s).toLowerCase().replace(/[øæœßłđðþı’‘`-]/g, c => LETTER[c]).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
  const POS = { G: "Goalkeeper", D: "Defender", M: "Midfielder", F: "Forward" };
  const SHORT = { G: "GK", D: "DEF", M: "MID", F: "FWD" };
  // where he really plays this season (role and side from his lineups, website/roles_data.py): RB, LW, DM ... else DEF/MID/FWD
  const roleShort = p => { const r = p && p.role; if (!r) return SHORT[p && p.pos] || ""; if (r === "FB") return p.side === "L" ? "LB" : p.side === "R" ? "RB" : "FB"; if (r === "W") return p.side === "L" ? "LW" : p.side === "R" ? "RW" : "W"; return r; };
  const ROLE_NAME = { GK: "Goalkeeper", CB: "Centre-back", RB: "Right-back", LB: "Left-back", FB: "Full-back", DM: "Defensive midfielder", CM: "Central midfielder", AM: "Attacking midfielder", RW: "Right winger", LW: "Left winger", W: "Winger", ST: "Striker" };
  const roleName = p => ROLE_NAME[roleShort(p)] || POS[p && p.pos] || "";
  let cache;
  // loadAll: every player in the bank (player pages, compare). load: the game pool, without the leagues kept out of the
  // games (games.json "xl": 1, comps_config.json "games": false: e.g. MLS, Liga MX, Brasileirão), so daily puzzles stay on our core leagues
  // the bank comes in two packed files (website/games_pack.py): the players of the daily games first, everybody else only where a page needs them
  const unpack = o => {
    const n = o.c[0][0] ? o.c[0][2].length : o.c[0][1].length, out = Array.from({ length: n }, () => ({}));
    o.k.forEach((k, j) => {
      const c = o.c[j]; if (c[0]) { for (let i = 0; i < n; i++) if (c[2][i] !== c[3]) out[i][k] = c[1][c[2][i]]; return; }
      const gone = c[2] && c[2].length ? new Set(c[2]) : null; for (let i = 0; i < n; i++) if (c[2] ? !gone || !gone.has(i) : c[1][i] !== null) out[i][k] = c[1][i];
    });
    for (let i = 0; i < n; i++) { const x = out[i].x = {}; for (let j = 0; j < o.x.length; j++) { const v = o.xc[j][i]; if (v !== null) x[o.x[j]] = v; } }
    return out;
  };
  const file = u => fetch(u).then(r => { if (!r.ok) throw 0; return r.json(); }), whole = () => file("data/games.json").then(d => d.players);
  let gcache = null, core = null;
  const coreFile = () => core || (core = file("data/gp-core.json").then(o => ({ at: o.at, n: o.n, p: unpack(o) })));
  const load = () => gcache || (gcache = coreFile().then(o => o.p.slice(), () => loadAll().then(ps => ps.filter(p => !p.xl))));
  function loadAll() { return cache || (cache = Promise.all([coreFile(), file("data/gp-rest.json").then(unpack)]).then(([o, rest]) => {
    if (o.n !== o.p.length + rest.length) throw 0;   // the two files are from different days
    const all = new Array(o.n); o.at.forEach((i, j) => { all[i] = o.p[j]; }); let j = 0; for (let i = 0; i < o.n; i++) if (!all[i]) all[i] = rest[j++]; return all;
  }).catch(whole)); }
  const rnd = n => Math.floor(Math.random() * n);
  const pick = a => a[rnd(a.length)];
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const store = {
    get(k, d) { try { const v = localStorage.getItem("op." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("op." + k, JSON.stringify(v)); } catch (e) {} }
  };
  // seeded random for daily puzzles
  const seeded = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const dayLabel = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  function toast(msg, ms) {
    document.querySelectorAll("body > .toast").forEach(x => x.remove());  // one message at a time, newest wins
    const t = document.createElement("div"); t.className = "toast pop"; t.setAttribute("role", "status"); t.textContent = msg; document.body.append(t);
    setTimeout(() => t.remove(), ms || 1800);
  }
  // autocomplete over a player list; onPick(player). opts.history: true adds former players and the full current squads
  // from data/history.json (loaded on the first search), "current" adds only this season's squad players
  const NM = new WeakMap();
  function search(input, list, onPick, opts) {
    opts = opts || {};
    const ul = document.createElement("ul"); ul.hidden = true; ul.setAttribute("role", "listbox"); input.parentNode.append(ul);
    input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list"); input.autocomplete = "off";
    // phones: no auto-capitals or autocorrect ("yamal" must not become "Jamal"), and a Search key on the keyboard
    input.setAttribute("autocapitalize", "off"); input.setAttribute("autocorrect", "off"); input.setAttribute("spellcheck", "false"); input.setAttribute("enterkeyhint", "search");
    let hits = [], sel = 0;
    const draw = () => {
      ul.innerHTML = hits.map((p, i) => `<li role="option" data-i="${i}" aria-selected="${i === sel}">${crest(p.teamId)}<span><b>${esc(p.full)}</b><small>${p.former ? (p.now ? `Now ${esc(p.now)} · ${esc(p.team)} until ${esc(p.former)}` : `${esc(p.team)} · ${p.legend ? "legend" : "former"} · ${esc(p.former)}`) : `${esc(p.team)} · ${roleShort(p)}`}</small></span></li>`).join("");
      ul.hidden = !hits.length;
    };
    input.addEventListener("input", () => {
      const q = norm(input.value.trim()); sel = 0;
      // best matches first: whole name, then a word that starts with what was typed, then anything containing it
      const rank = p => { let k = NM.get(p); if (!k) NM.set(p, k = [norm(p.full), norm(p.name)]); const [f, n] = k; if (f === q || n === q) return 0; if ((" " + f).includes(" " + q) || (" " + n).includes(" " + q)) return 1; return f.includes(q) || n.includes(q) ? 2 : 9; };
      hits = q.length < 2 ? [] : list().map(p => [rank(p), p]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 8).map(x => x[1]);
      // former players (data/history.json): loaded on the first search, listed after current players with the same rank
      if (opts.history && q.length >= 2) {
        if (!HIST) history().then(h => { if (h && input.isConnected && input.value.trim()) input.dispatchEvent(new Event("input")); });
        else {
          const cur = list(), ids = new Set(cur.map(p => p.id));
          const more = histFind(q).filter(p => !ids.has(p.id) && (opts.history !== "current" || !p.former)).map(p => [rank(p), p]);
          const mine = cur.map(p => [rank(p), p]).filter(x => x[0] < 9);
          hits = mine.concat(more).sort((a, b) => a[0] - b[0] || !!a[1].former - !!b[1].former || (a[1].f || 3) - (b[1].f || 3) || (b[1].apps || 0) - (a[1].apps || 0)).slice(0, 8).map(x => x[1]);
        }
      }
      draw();
    });
    input.addEventListener("keydown", e => {
      if (ul.hidden) return;
      if (e.key === "ArrowDown") { sel = (sel + 1) % hits.length; draw(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { sel = (sel - 1 + hits.length) % hits.length; draw(); e.preventDefault(); }
      else if (e.key === "Enter") { e.preventDefault(); choose(sel); }
      else if (e.key === "Escape") { ul.hidden = true; }
    });
    ul.addEventListener("mousedown", e => { const li = e.target.closest("li"); if (li) { e.preventDefault(); choose(+li.dataset.i); } });
    input.addEventListener("blur", () => setTimeout(() => ul.hidden = true, 120));
    function choose(i) { const p = hits[i]; if (!p) return; input.value = ""; hits = []; ul.hidden = true; onPick(p); }
  }
  // ---- former players: data/history.json (every league appearance in our 10 leagues since 2010) + data/legends.json, loaded lazily
  // player: { id, full, name, flag, pos (main), born, teams: [club ids, latest first], last (season start year), apps, f (fame 1-3), teamId, team, former }
  let HIST = null, histP = null;
  function history() {
    return histP || (histP = Promise.all([fetch("data/history.json").then(r => r.ok ? r.json() : null), load().catch(() => []), legends()]).then(([d, cur, L]) => {
      if (!d) return null;
      const FN = {}, TL = {}, yr = new Date().getFullYear();  // nation names and leagues from this season's players
      (cur || []).forEach(p => { if (p.flag) FN[p.flag] = p.nat; TL[p.teamId] = [p.lg, p.league]; });
      const byId = {}, idx = {}, curS = Math.max(0, ...Object.values(d.seasons || {}).flat());
      for (const id in d.players) {
        const [full, fl, pos, born, teams, last, apps, f] = d.players[id];
        const p = { id: +id, full, name: full, nf: norm(full), flag: fl, pos, born, teams, last, apps, f: f || 3, teamId: teams[0], team: d.clubs[teams[0]] || "", former: last < curS ? `${last}/${String(last + 1).slice(2)}` : "", nat: FN[fl] || "", g: 0, a: 0, min: 0, r: null, no: null };
        if (!p.former) { const t = TL[p.teamId] || []; p.lg = t[0] || ""; p.league = t[1] || ""; p.age = born ? yr - born : null; }
        byId[id] = p;
        new Set(p.nf.split(" ").map(w => w.slice(0, 2))).forEach(k => k.length === 2 && (idx[k] = idx[k] || []).push(p));
      }
      // legends (data/legends.json, from Wikidata): earlier eras, ids "w<number>", careers with years in p.car
      if (L) {
        Object.assign(d.clubs, L.clubs);
        // full careers for players we already have from the API: older clubs are added after the API ones, nothing is replaced
        for (const id in L.ext || {}) { const p = byId[id]; if (!p) continue; p.car = L.ext[id]; if (p.former) { const now = L.ext[id].filter(c => c[2] === 0 && c[1] >= p.last).pop(); if (now && d.clubs[now[0]]) p.now = d.clubs[now[0]]; } if (L.extf && L.extf[id]) p.f = Math.min(p.f || 3, L.extf[id]); L.ext[id].forEach(c => c[0] > 0 && !p.teams.includes(c[0]) && p.teams.push(c[0])); }
        for (const id in L.players) {
          const [full, fl, pos, born, teams, last, apps, f, car, nt, nat, sl] = L.players[id];
          const y0 = Math.min(...car.map(c => c[1] || 9999)), p = { id, legend: true, full, name: full, nf: norm(full), flag: fl, pos, born, teams, last, apps, f, car, nt, teamId: teams[0], team: d.clubs[teams[0]] || "", former: y0 < 9999 ? `${y0}–${last || ""}` : "legend", sl: sl || 0, nat: nat || FN[fl] || "", g: 0, a: 0, min: 0, r: null, no: null };
          byId[id] = p;
          new Set(p.nf.split(" ").map(w => w.slice(0, 2))).forEach(k => k.length === 2 && (idx[k] = idx[k] || []).push(p));
        }
      }
      return HIST = { byId, idx, clubs: d.clubs, season: curS };
    }).catch(() => null));
  }
  // legends and managers (Wikidata, CC0): separate files, loaded only with history / by the games that use them
  let legP = null, mgrP = null;
  const legends = () => legP || (legP = fetch("data/legends.json").then(r => r.ok ? r.json() : null).catch(() => null));
  const managers = () => mgrP || (mgrP = fetch("data/managers.json").then(r => r.ok ? r.json() : null).catch(() => null));
  // "Manager: Ajax (1985–88), Barcelona (1988–96)" for a player who became a head coach, or "" (managers.json, Wikidata)
  const mgrLine = id => managers().then(M => {
    if (!M) return "";
    const m = Object.values(M.managers).find(x => String(x[6]) === String(id));
    if (!m || !m[4].length) return "";
    const yy = j => j[1] ? ` (${j[1]}${j[2] && j[2] !== j[1] ? "–" + String(j[2]).slice(2) : j[2] ? "" : "–"})` : "";
    return "Manager: " + m[4].map(j => (j[0] ? M.clubs[j[0]] || "" : j[3] || "") + yy(j)).filter(x => x && !x.startsWith(" ")).slice(-6).join(", ");
  });
  // why a player does not fit a club x condition square (Grid, Tic-Tac-Toe): "Yan Couto never played for Como"
  function whyNot(p, r, c) {
    const atClub = p.teamId === r.id || playedFor(p.id, r.id);
    if (!atClub) return `Not a match: ${p.full} never played for ${r.name}`;
    const label = c.text || c.name || "";
    if (p.teamId !== r.id && !c.h) return `Not a match: ${p.full} is not at ${r.name} this season (${label} counts this season only)`;
    if (/^Played for /.test(label)) return `Not a match: ${p.full} never ${label.charAt(0).toLowerCase() + label.slice(1)}`;
    return `Not a match: ${p.full} played for ${r.name}, but not ${label}`;
  }
  // flash a square red and shake it
  const missFlash = el => { if (!el) return; el.classList.remove("missflash"); void el.offsetWidth; el.classList.add("missflash"); setTimeout(() => el.classList.remove("missflash"), 900); };
  // players with a name word that starts with the query (indexed by its first two letters)
  const histFind = q => HIST ? (HIST.idx[q.slice(0, 2)] || []).filter(p => (" " + p.nf).includes(" " + q)) : [];
  // did this player play for this club in our leagues (this season or earlier)? false until history has loaded
  const playedFor = (id, team) => !!(HIST && HIST.byId[id] && HIST.byId[id].teams.includes(team));
  // ---- difficulty: easy = famous (f 1), medium = plus regular starters (f <= 2), hard = everyone
  const LEVELS = { easy: ["Easy", "Easy: players everybody knows"], medium: ["Medium", "Medium: plus the well-known regulars"], hard: ["Hard", "Hard: every player, deep cuts included"] };
  // somebody new starts on Easy; who has played before keeps the level he knows (Medium was the standard until 30 Dec 2026)
  const LV0 = (() => { let d = store.get("lvl0", null); if (!d) { d = "easy"; try { for (let i = 0; i < localStorage.length; i++) if (/^op\..+\.medium$/.test(localStorage.key(i))) d = "medium"; } catch (e) {} store.set("lvl0", d); } return LEVELS[d] ? d : "easy"; })();
  const level = game => { const v = store.get("lvl." + game, LV0); return LEVELS[v] ? v : LV0; };
  // a player's photo with his club badge (free-licence photo, faces.js); no photo: the badge alone
  const hasFace = p => !!(p && window.OPFace && OPFace.has(p.id));
  const face = (p, badge = true) => hasFace(p) ? `<span class="pface">${OPFace.html(p.id, p.full)}${badge ? crest(p.teamId) : ""}</span>` : `<span class="pface nof">${crest(p.teamId)}</span>`;
  const facesReady = () => window.OPFace ? Promise.race([OPFace.ready, new Promise(r => setTimeout(r, 4000))]) : Promise.resolve();
  // Easy and Medium ask only about players we have a photo of (nearly all of them)
  const withFace = (list, lv) => { const f = lv === "hard" ? [] : list.filter(hasFace); return f.length > list.length * .5 ? f : list; };
  // the games that compare players: Easy only the superstars, Medium top to good players, Hard good to medium ones (never unknown ones)
  const STAR = { easy: [1, 50], medium: [1, 150], hard: [100, 300] };
  const stars = (players, lv) => { const [a, b] = STAR[lv] || STAR.medium, l = players.filter(p => p.s >= a && p.s <= b), f = l.filter(hasFace); return l.length < 20 ? pool(players, lv === "hard" ? "medium" : lv) : f.length > l.length * .5 ? f : l; };
  const starHints = () => { LEVELS.easy[1] = "Easy: only the superstars"; LEVELS.medium[1] = "Medium: top players and good ones"; LEVELS.hard[1] = "Hard: good and average players"; };
  const pool = (players, lv) => lv === "easy" ? players.filter(p => (p.f || 3) === 1) : lv === "medium" ? players.filter(p => (p.f || 3) <= 2) : players.slice();
  // picker: three pills plus a hint line; onChange(level) fires when the level changes
  // several pickers for one game (menu + result screen) stay in sync; onChange(level) fires on a change
  const pickers = {};
  function diff(el, game, onChange) {
    if (typeof el === "string") el = document.getElementById(el);
    if (!el) return;
    el.classList.add("diff");
    const draw = x => {
      const lv = level(game);
      x.innerHTML = `<div class="pills" role="radiogroup" aria-label="Difficulty">${Object.entries(LEVELS).map(([k, v]) => `<button type="button" role="radio" data-l="${k}" aria-checked="${k === lv}" tabindex="${k === lv ? 0 : -1}">${v[0]}</button>`).join("")}</div><span class="hint">${LEVELS[lv][1]}</span>`;
    };
    const set = n => {
      store.set("lvl." + game, n);
      (pickers[game] = (pickers[game] || []).filter(x => x.isConnected)).forEach(draw);
      onChange && onChange(n);
    };
    (pickers[game] = pickers[game] || []).push(el); draw(el);
    el.onclick = e => { const b = e.target.closest("button[data-l]"); if (b && b.dataset.l !== level(game)) set(b.dataset.l); };
    el.onkeydown = e => {
      if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      const ks = Object.keys(LEVELS), n = ks[(ks.indexOf(level(game)) + (e.key === "ArrowRight" ? 1 : 2)) % 3];
      set(n); el.querySelector(`[data-l="${n}"]`).focus(); e.preventDefault();
    };
  }
  // best score per difficulty (local display only)
  const best = (game, lv) => store.get(`best.${game}.${lv}`, 0);
  const setBest = (game, lv, v) => { if (v > best(game, lv)) { store.set(`best.${game}.${lv}`, v); return true; } return false; };
  // ---- game pages: a back button in the sticky nav (always reachable) and a compact header
  // bottom sheet (phones) / centred card (desktop); returns a close function
  function sheet(title, html, opts) {
    opts = opts || {};
    document.querySelectorAll(".gsheet-wrap").forEach(x => x.remove());
    const w = document.createElement("div"); w.className = "gsheet-wrap";
    w.innerHTML = `<div class="gsheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="gsheet-grip" aria-hidden="true"></div><h2>${esc(title)}</h2><div class="gsheet-body">${html}</div><button type="button" class="gbtn gsheet-ok">${esc(opts.ok || "Got it")}</button></div>`;
    const last = document.activeElement;
    const close = () => { w.classList.remove("on"); document.documentElement.classList.remove("gsheet-open"); setTimeout(() => w.remove(), 200); try { last && last.focus && last.focus({ preventScroll: true }); } catch (e) {} };
    w.addEventListener("click", e => { if (e.target === w || e.target.closest(".gsheet-ok")) close(); });
    w.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
    document.body.append(w); document.documentElement.classList.add("gsheet-open");
    requestAnimationFrame(() => { w.classList.add("on"); const b = w.querySelector(".gsheet-ok"); try { b.focus({ preventScroll: true }); } catch (e) {} });
    return close;
  }
  function backBar() {
    const GAME_PAGES = /(^|\/)(career|manager|higher-lower|whoami|guess|grid|blind|budget|shirt-name|group-stage|tictactoe|career-path|missing-xi|world-domination|half-a-yard)(\.html)?$/;  // only real game pages get the back button
    if (!document.body.classList.contains("g") || !GAME_PAGES.test(location.pathname) || document.querySelector(".gback")) return;
    document.body.classList.add("gp");
    const home = document.querySelector("nav .home"); if (!home) return;
    const a = document.createElement("a"); a.className = "gback"; a.href = "games"; a.innerHTML = '<span aria-hidden="true">←</span> <span class="ob-l">All games</span>';  // back.js: history back when you came from this site
    home.after(a);
    if (window.OPBack) OPBack.wire(a);
    a.addEventListener("click", () => { try { window.dispatchEvent(new Event("op:leave")); } catch (e) {} });
    // long descriptions become a "How to play" button that opens a bottom sheet, so the board fits on one screen
    const fold = () => document.querySelectorAll(".ghead .gsub").forEach(p => {
      const head = p.closest(".ghead"), text = p.innerHTML;
      const b = document.createElement("button"); b.type = "button"; b.className = "howbtn"; b.textContent = "How to play";
      b.addEventListener("click", () => {
        const lv = head && document.querySelector(".diff .pills") ? `<ul class="gsheet-lv">${Object.keys(LEVELS).map(k => `<li><b>${LEVELS[k][0]}</b>${esc(LEVELS[k][1].split(": ")[1] || "")}</li>`).join("")}</ul>` : "";
        sheet("How to play", `<p>${text}</p>${lv}`);
      });
      p.replaceWith(b);
    });
    fold();
    scrollRows();
    const main = document.querySelector("main");
    if (main && window.MutationObserver) new MutationObserver(() => { if (main.querySelector(".ghead .gsub")) fold(); scrollRows(); fit(); }).observe(main, { childList: true, subtree: true });
  }
  // horizontally scrolling rows (stat chips, control bars): fade the edge that has more to show
  function scrollRows() {
    document.querySelectorAll(".cats,.gbar,.hright,.opp").forEach(el => {
      if (el.dataset.sr) return; el.dataset.sr = "1";
      const upd = () => { const max = el.scrollWidth - el.clientWidth; el.classList.toggle("fade-r", max > 2 && el.scrollLeft < max - 2); el.classList.toggle("fade-l", el.scrollLeft > 2); };
      el.addEventListener("scroll", upd, { passive: true }); addEventListener("resize", upd); setTimeout(upd, 50); setTimeout(upd, 600);
      // keep the chosen chip in view
      el.addEventListener("click", e => { const b = e.target.closest("button"); if (b && el.scrollWidth > el.clientWidth) { const r = b.getBoundingClientRect(), R = el.getBoundingClientRect(); if (r.left < R.left + 24 || r.right > R.right - 24) el.scrollBy({ left: r.left - R.left - (R.width - r.width) / 2, behavior: "smooth" }); } setTimeout(upd, 350); });
    });
  }
  // bring the game area to the top of the screen (under the sticky nav)
  function focusGame(el) {
    el = typeof el === "string" ? document.getElementById(el) : el || document.querySelector("main");
    const nav = document.querySelector("nav"); if (!el) return;
    const y = el.getBoundingClientRect().top + scrollY - (nav ? nav.offsetHeight : 0) - 8;
    if (Math.abs(scrollY - y) > 4 && y > 0) scrollTo({ top: y, behavior: "smooth" });
  }
  // scroll so an element (a result card) is fully visible above the phone's bottom toolbar and below the sticky nav
  function reveal(el) {
    if (typeof el === "string") el = document.getElementById(el);
    if (!el) return;
    setTimeout(() => {
      const r = el.getBoundingClientRect(), nav = document.querySelector("nav"), top = (nav ? nav.offsetHeight : 0) + 8, bottom = innerHeight - (innerWidth <= 760 ? 84 : 16);
      let dy = 0;
      if (r.bottom > bottom) dy = r.bottom - bottom;
      if (r.top - dy < top) dy = r.top - top;
      if (Math.abs(dy) > 2) scrollBy({ top: dy, behavior: "smooth" });
    }, 60);
  }
  // [data-fit] elements get --fit: the screen height left below their top edge (page scrolled to the top)
  function fit() {
    document.querySelectorAll("[data-fit]").forEach(el => {
      const top = el.getBoundingClientRect().top + scrollY;
      el.style.setProperty("--fit", Math.max(260, innerHeight - top - 12) + "px");
    });
  }
  addEventListener("resize", fit); addEventListener("load", fit);
  if (window.ResizeObserver) document.addEventListener("DOMContentLoaded", () => { const h = document.querySelector(".ghead"); if (h) new ResizeObserver(fit).observe(h); });
  const safeBar = () => { try { backBar(); } catch (e) { console.warn("game chrome", e); } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", safeBar); else safeBar();
  // copy a result to the clipboard (falls back to the share sheet, then a hidden textarea)
  function share(text, msg) {
    window.opTrack && opTrack("share", { game: (location.pathname.split("/").pop() || "games").replace(/\.html$/, "").slice(0, 40), val: /#room=/.test(text) ? "invite" : "copy" });
    const done = () => toast(msg || "Result copied");
    const fallback = () => {
      const t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px"; document.body.append(t);
      t.select(); try { t.setSelectionRange(0, text.length); } catch (e) {}
      let ok = false; try { ok = document.execCommand("copy"); } catch (e) {} t.remove();
      if (ok) return done();
      if (navigator.share) return void navigator.share({ text }).catch(() => {});
      toast("Couldn't copy");
    };
    try { if (navigator.clipboard && window.isSecureContext) return void navigator.clipboard.writeText(text).then(done, fallback); } catch (e) {}
    fallback();
  }
  // records for games the account server doesn't track yet: kept on this device in the same shape as ACCT.local
  const SERVER_GAMES = ["career", "higher-lower", "whoami", "grid", "blind", "budget"];
  function record(game, r = {}) {
    try {
      if (window.ACCT && SERVER_GAMES.includes(game)) return void ACCT.report(game, r).catch(() => {});
      const k = "op.rec." + game; let L; try { L = JSON.parse(localStorage.getItem(k)); } catch (e) {}
      L = L || { best: 0, wins_bot: 0, wins_players: 0, plays: 0 };
      L.plays++; if (r.best != null) L.best = Math.max(L.best, r.best); if (r.winBot) L.wins_bot++; if (r.winPlayer) L.wins_players++;
      localStorage.setItem(k, JSON.stringify(L));
    } catch (e) {}
  }
  // daily seed: same puzzle for everyone on a given day and difficulty
  const daySeed = (game, lv) => { let h = 2166136261; for (const c of game + lv) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (today() * 31 + (h >>> 0)) | 0; };
  // the one address search engines should keep for this page ("team/barcelona" for club?id=529); pages_build.py writes it in the data as "u"
  const canon = u => {
    let l = document.querySelector('link[rel="canonical"]');
    if (!u) { if (l) l.remove(); return; }
    if (!l) { l = document.createElement("link"); l.rel = "canonical"; document.head.append(l); }
    l.href = "https://overplay.info/" + u;
  };
  // match files are stored gzipped to save room on the site (pack_mx.py): data/mx/<id>.bin. A plain <id>.json works too.
  const mx = async id => {
    const u = "data/mx/" + Number(id);
    try {
      let r = await fetch(u + ".bin");
      if (!r.ok) r = await fetch(u + ".json");
      if (!r.ok) return null;
      let b = new Uint8Array(await r.arrayBuffer());
      if (b[0] === 31 && b[1] === 139) b = window.DecompressionStream ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()) : unzip(b);
      return JSON.parse(new TextDecoder().decode(b));
    } catch (e) { return null; }
  };
  // for browsers without DecompressionStream (Safari before 16.4): unpacks one gzip file (RFC 1951)
  const unzip = b => {
    const n = b.length, size = (b[n - 4] | b[n - 3] << 8 | b[n - 2] << 16 | b[n - 1] << 24) >>> 0, out = new Uint8Array(size);
    let i = 10, o = 0, hold = 0, have = 0;   // 10 bytes of gzip header, no names inside
    const bits = k => { while (have < k) { hold |= b[i++] << have; have += 8; } const v = hold & ((1 << k) - 1); hold >>>= k; have -= k; return v; };
    const tree = L => { const c = new Uint16Array(16), at = new Uint16Array(16), s = []; L.forEach(l => c[l]++); c[0] = 0; for (let k = 1; k < 16; k++) at[k] = at[k - 1] + c[k - 1]; L.forEach((l, k) => { if (l) s[at[l]++] = k; }); return { c, s }; };
    const read = t => { let code = 0, first = 0, at = 0; for (let k = 1; k < 16; k++) { code |= bits(1); const c = t.c[k]; if (code - c < first) return t.s[at + code - first]; at += c; first = (first + c) << 1; code <<= 1; } throw Error("bad file"); };
    const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DX = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    for (let last = 0; !last;) {
      last = bits(1); const type = bits(2); let T, D;
      if (type === 0) { hold = have = 0; const len = b[i] | b[i + 1] << 8; i += 4; out.set(b.subarray(i, i + len), o); i += len; o += len; continue; }
      if (type === 1) { T = tree(Array.from({ length: 288 }, (_, k) => k < 144 ? 8 : k < 256 ? 9 : k < 280 ? 7 : 8)); D = tree(Array(30).fill(5)); }
      else {
        const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, C = Array(19).fill(0), L = [];
        for (let k = 0; k < nc; k++) C[[16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15][k]] = bits(3);
        const H = tree(C);
        while (L.length < nl + nd) { const v = read(H); if (v < 16) L.push(v); else { const x = v === 16 ? L[L.length - 1] : 0; let k = v === 16 ? 3 + bits(2) : v === 17 ? 3 + bits(3) : 11 + bits(7); while (k--) L.push(x); } }
        T = tree(L.slice(0, nl)); D = tree(L.slice(nl));
      }
      for (let v; (v = read(T)) !== 256;) { if (v < 256) out[o++] = v; else { let k = LB[v - 257] + bits(LX[v - 257]); const d = read(D), far = DB[d] + bits(DX[d]); while (k--) { out[o] = out[o - far]; o++; } } }
    }
    return out;
  };
  return { stars, starHints, face, hasFace, facesReady, withFace, mx, unzip, canon, history, legends, managers, histClubs: () => HIST ? HIST.clubs : {}, histAll: () => HIST ? HIST.byId : {}, mgrLine, whyNot, missFlash, playedFor, histInfo: id => HIST && HIST.byId[id] || null, reveal, sheet, share, record, daySeed, dayLabel, esc, crest, flag, norm, POS, SHORT, roleShort, roleName, load, loadAll, rnd, pick, shuffle, store, seeded, today, toast, search, LEVELS, level, pool, diff, best, setBest, focusGame, fit };
})();
