// Overplay games: shared helpers (data, crests, flags, player search, storage).
window.OP = (() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const crest = id => id ? `<img class="crest" src="https://media.api-sports.io/football/teams/${Number(id)}.png" alt="" loading="lazy">` : "";
  const flag = code => code ? `<img class="flag" src="https://flagcdn.com/${esc(code)}.svg" alt="" loading="lazy">` : "";
  // search-friendly form: no accents, letters that don't decompose spelled out (Ødegaard = odegaard, Groß = gross), curly quotes and hyphens evened out
  const LETTER = { "ø": "o", "æ": "ae", "œ": "oe", "ß": "ss", "ł": "l", "đ": "d", "ð": "d", "þ": "th", "ı": "i", "’": "'", "‘": "'", "`": "'", "-": " " };
  const norm = s => String(s).toLowerCase().replace(/[øæœßłđðþı’‘`-]/g, c => LETTER[c]).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
  const POS = { G: "Goalkeeper", D: "Defender", M: "Midfielder", F: "Forward" };
  const SHORT = { G: "GK", D: "DEF", M: "MID", F: "FWD" };
  let cache;
  const load = () => cache || (cache = fetch("data/games.json").then(r => r.json()).then(d => d.players));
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
  function toast(msg) {
    document.querySelectorAll("body > .toast").forEach(x => x.remove());  // one message at a time, newest wins
    const t = document.createElement("div"); t.className = "toast pop"; t.setAttribute("role", "status"); t.textContent = msg; document.body.append(t);
    setTimeout(() => t.remove(), 1800);
  }
  // autocomplete over a player list; onPick(player)
  function search(input, list, onPick) {
    const ul = document.createElement("ul"); ul.hidden = true; ul.setAttribute("role", "listbox"); input.parentNode.append(ul);
    input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list"); input.autocomplete = "off";
    let hits = [], sel = 0;
    const draw = () => {
      ul.innerHTML = hits.map((p, i) => `<li role="option" data-i="${i}" aria-selected="${i === sel}">${crest(p.teamId)}<span><b>${esc(p.full)}</b><small>${esc(p.team)} · ${SHORT[p.pos]}</small></span></li>`).join("");
      ul.hidden = !hits.length;
    };
    input.addEventListener("input", () => {
      const q = norm(input.value.trim()); sel = 0;
      hits = q.length < 2 ? [] : list().filter(p => norm(p.full).includes(q) || norm(p.name).includes(q)).slice(0, 8);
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
  // ---- difficulty: easy = famous (f 1), medium = plus regular starters (f <= 2), hard = everyone
  const LEVELS = { easy: ["Easy", "Easy: famous players from the big clubs"], medium: ["Medium", "Medium: plus regular starters"], hard: ["Hard", "Hard: every player, deep cuts included"] };
  const level = game => { const v = store.get("lvl." + game, "medium"); return LEVELS[v] ? v : "medium"; };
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
    (pickers[game] ||= []).push(el); draw(el);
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
  function backBar() {
    const GAME_PAGES = /(^|\/)(career|higher-lower|whoami|guess|grid|blind|budget|wordle|connections|tictactoe|career-path|missing-xi)\.html$/;  // only real game pages get the back button
    if (!document.body.classList.contains("g") || !GAME_PAGES.test(location.pathname) || document.querySelector(".gback")) return;
    document.body.classList.add("gp");
    const home = document.querySelector("nav .home"); if (!home) return;
    const a = document.createElement("a"); a.className = "gback"; a.href = "games.html"; a.textContent = "← All games";
    home.after(a);
    a.addEventListener("click", () => { try { window.dispatchEvent(new Event("op:leave")); } catch (e) {} });
    // long descriptions fold into a "How to play" toggle so the board fits on one screen
    const fold = () => document.querySelectorAll(".ghead .gsub").forEach(p => {
      const d = document.createElement("details"); d.className = "howto";
      d.innerHTML = `<summary>How to play</summary><p>${p.innerHTML}</p>`; p.replaceWith(d);
    });
    fold();
    const main = document.querySelector("main");
    if (main && window.MutationObserver) new MutationObserver(() => { if (main.querySelector(".ghead .gsub")) fold(); fit(); }).observe(main, { childList: true, subtree: true });
  }
  // bring the game area to the top of the screen (under the sticky nav)
  function focusGame(el) {
    el = typeof el === "string" ? document.getElementById(el) : el || document.querySelector("main");
    const nav = document.querySelector("nav"); if (!el) return;
    const y = el.getBoundingClientRect().top + scrollY - (nav ? nav.offsetHeight : 0) - 8;
    if (Math.abs(scrollY - y) > 4 && y > 0) scrollTo({ top: y, behavior: "smooth" });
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
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", backBar); else backBar();
  // copy a result to the clipboard (falls back to the share sheet, then a toast)
  function share(text) {
    const done = () => toast("Result copied");
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(done, () => fallback());
    fallback();
    function fallback() {
      if (navigator.share) { navigator.share({ text }).catch(() => {}); return; }
      const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0"; document.body.append(t); t.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast("Couldn't copy"); } t.remove();
    }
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
  return { share, record, daySeed, dayLabel, esc, crest, flag, norm, POS, SHORT, load, rnd, pick, shuffle, store, seeded, today, toast, search, LEVELS, level, pool, diff, best, setBest, focusGame, fit };
})();
