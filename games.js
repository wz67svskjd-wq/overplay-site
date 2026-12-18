// Overplay games: shared helpers (data, crests, flags, player search, storage).
window.OP = (() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const crest = id => id ? `<img class="crest" src="https://media.api-sports.io/football/teams/${Number(id)}.png" alt="" loading="lazy">` : "";
  const flag = code => code ? `<img class="flag" src="https://flagcdn.com/${esc(code)}.svg" alt="" loading="lazy">` : "";
  const norm = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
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
  const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  function toast(msg) {
    const t = document.createElement("div"); t.className = "toast pop"; t.textContent = msg; document.body.append(t);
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
  return { esc, crest, flag, norm, POS, SHORT, load, rnd, pick, shuffle, store, seeded, today, toast, search };
})();
