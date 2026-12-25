// Overplay creator features (Creator / Founding accounts): secure file delivery from the PRIVATE Supabase bucket "pro",
// the "Become a creator" lock, and one-click post graphics (1080x1350 PNG, canvas only, no libraries).
// Creator files are downloaded with the signed-in user's own session; the bucket's storage policy lets only creators
// and moderators read. Nothing creator-only is ever in the public site files.
//
//   OP_PRO.status()        -> Promise<{ signedIn, creator, username, dev }>
//   OP_PRO.file(path, as)  -> Promise<object|string|Blob|null>   (as: "json" default, "text", "blob"); null if not allowed / missing
//   OP_PRO.match(id)       -> Promise<object|null>  creator match analysis (mx/<id>.json)
//   OP_PRO.download(path, name) -> saves a creator file (CSV) on the device
//   OP_PRO.lock(opts)      -> HTML string of the locked panel  { title, text, compact }
//   OP_PRO.post(spec)      -> opens the "Make a post" preview with a 1080x1350 PNG (see draw() for the spec)
//
// Local test mode (never in production): on localhost / 127.0.0.1 only, open a page with ?pro=1 to act as a creator and
// read files from /private/ served by website/dev_serve.py; ?pro=0 turns it off.
window.OP_PRO = (() => {
  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && location.protocol === "http:";
  let DEV = false;
  if (LOCAL) {
    try {
      const q = new URLSearchParams(location.search).get("pro");
      if (q === "1") sessionStorage.setItem("op.devpro", "1");
      if (q === "0") sessionStorage.removeItem("op.devpro");
      DEV = sessionStorage.getItem("op.devpro") === "1";
    } catch (e) {}
  }
  // base styles for the lock, buttons and the post preview, so any page that loads pro.js (e.g. match pages) gets them
  try {
    if (!document.getElementById("pro-css")) {
      const st = document.createElement("style"); st.id = "pro-css";
      st.textContent = `.pro-brand{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin:10px 0 4px}.pro-brand label{display:flex;flex-direction:column;gap:4px;font:700 12px Inter,sans-serif;color:var(--mute,#a99bd0);flex:1;min-width:160px}.pro-brand input[type=text]{font:16px Inter,sans-serif;padding:8px 10px;border-radius:10px;border:1.5px solid #ffffff2a;background:#ffffff0d;color:inherit}.pro-brand input[type=file]{font-size:13px;color:inherit}
.pro-eyb{font:800 11px Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--lav)}
.pro-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:0 20px;border-radius:10px;border:0;background:var(--lav);color:var(--pd);font:800 15px Inter,sans-serif;text-decoration:none;cursor:pointer;white-space:nowrap;transition:background .15s}
.pro-btn:hover{background:#d6c9ff}
.pro-btn.ghost{background:transparent;color:var(--w);box-shadow:inset 0 0 0 1.5px #4a3590}
.pro-btn.ghost:hover{box-shadow:inset 0 0 0 1.5px var(--lav);background:#ffffff08}
.pro-btn.sm{min-height:38px;padding:0 14px;font-size:14px}
.pro-btn:disabled{opacity:.45;cursor:default}
.pro-btn svg{width:17px;height:17px;flex:none}
.pro-lock{display:flex;align-items:center;gap:18px;padding:22px 24px;border-radius:16px;background:#160c34;box-shadow:inset 0 0 0 1.5px #c3b2ff40}
.pro-lock-ic{flex:none;width:48px;height:48px;border-radius:50%;display:grid;place-items:center;background:#c3b2ff1f;color:var(--lav)}
.pro-lock-tx{flex:1}
.pro-lock h3{font:400 26px/1 Anton,Impact,sans-serif;text-transform:uppercase;margin:6px 0 6px;color:var(--w)}
.pro-lock p{color:#cfc4ec;font-size:15px;line-height:1.45;max-width:60ch}
.pro-lock-bt{display:flex;gap:10px;flex-wrap:wrap}
.pro-lock.sm{padding:16px 18px}.pro-lock.sm h3{font-size:20px}
@media(max-width:700px){.pro-lock{flex-direction:column;align-items:flex-start}.pro-lock-bt{width:100%}.pro-lock-bt .pro-btn{flex:1}}
.pro-modal{position:fixed;inset:0;z-index:100;background:#05030fcc;display:grid;place-items:center;padding:16px;overflow-y:auto}
.pro-modal-box{width:min(520px,100%);background:#120a2b;border:1px solid #2c1d57;border-radius:18px;padding:20px;max-height:calc(100dvh - 32px);overflow-y:auto}
.pro-modal-hd{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px}
.pro-modal-hd h3{font:400 28px/1 Anton,Impact,sans-serif;text-transform:uppercase;margin:6px 0 0}
.pro-x{flex:none;width:44px;height:44px;border-radius:10px;border:0;background:#ffffff0d;color:var(--w);font:400 28px/1 Inter,sans-serif;cursor:pointer}
.pro-x:hover{background:#ffffff1a}
.pro-modal-img{width:100%;height:auto;border-radius:10px;aspect-ratio:1080/1350;background:#1d0f38}
.pro-modal-note{color:#b9aed6;font-size:13px;line-height:1.45;margin:12px 0 14px}
.pro-modal-bt{display:flex;gap:10px;flex-wrap:wrap}.pro-modal-bt .pro-btn{flex:1 1 130px;padding:0 12px}`;
      document.head.append(st);
    }
  } catch (e) {}
  const PATH = /^(mx|compare|values|scout|reports|csv)\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.(json|csv)$/;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let stP = null;
  function status() {
    if (stP) return stP;
    stP = (async () => {
      if (DEV) return { signedIn: true, creator: true, username: "localcreator", dev: true };
      const A = window.ACCT;
      if (!A) return { signedIn: false, creator: false, username: null, dev: false };
      const s = await A.ready;
      const p = s.profile || {};
      return { signedIn: !!s.user, creator: !!(s.user && s.tables && (p.is_creator || p.is_moderator)), username: p.username || null, dev: false };
    })().catch(() => ({ signedIn: false, creator: false, username: null, dev: false }));
    return stP;
  }
  const cache = new Map();
  function file(path, as) {
    as = as || "json";
    if (typeof path !== "string" || !PATH.test(path) || path.includes("..")) return Promise.resolve(null);
    const key = as + ":" + path;
    if (cache.has(key)) return cache.get(key);
    const p = (async () => {
      const st = await status();
      if (!st.creator) return null;
      let blob = null;
      if (DEV) {
        const r = await fetch("/private/" + path, { cache: "no-store" });
        if (!r.ok) return null;
        blob = await r.blob();
      } else {
        const s = await window.ACCT.ready;
        if (!s.sb) return null;
        const { data, error } = await s.sb.storage.from("pro").download(path);
        if (error || !data) return null;
        blob = data;
      }
      if (as === "blob") return blob;
      const t = await blob.text();
      if (as === "text") return t;
      try { return JSON.parse(t); } catch (e) { return null; }
    })().catch(() => null);
    cache.set(key, p);
    p.then(v => { if (v == null) cache.delete(key); });
    return p;
  }
  const match = id => /^\d{1,12}$/.test(String(id)) ? file(`mx/${id}.json`) : Promise.resolve(null);
  async function download(path, name) {
    const b = await file(path, "blob");
    if (!b) { toast("This download is for OverPRO members"); return false; }
    const blob = new Blob([b], { type: path.endsWith(".csv") ? "text/csv" : "application/json" });
    save(blob, name || path.split("/").pop());
    return true;
  }
  function save(blob, name) {
    const u = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = u; a.download = name; a.rel = "noopener"; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
  function toast(m) { if (window.OP && OP.toast) OP.toast(m); }

  document.addEventListener("click", e => { const a = e.target.closest && e.target.closest(".pro-lock a"); if (a) window.opTrack && opTrack("cta", { game: page(), val: "pro-lock" }); });
  const LOCK_IC = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10.5" width="16" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>';
  let lockSeen = false;
  const page = () => (window.OPPG || location.pathname.split("/").pop() || "index").replace(/\.html$/, "").slice(0, 40);
  // OverPRO is for later while overproOpen is false in mp-config.js: no button and no price, only a cross with "Work in progress"
  const open = () => !!(window.OP_MP || {}).overproOpen;
  const get = cls => open() ? `<a class="${cls}" href="account#upgrade">Get OverPRO</a>` : `<span class="opwip"><i></i>Work in progress</span>`;
  function lock(o) {
    o = o || {};
    if (!lockSeen) { lockSeen = true; window.opTrack && opTrack("pro_view", { game: page(), val: "lock" }); }
    return `<div class="pro-lock${o.compact ? " sm" : ""}"><span class="pro-lock-ic">${LOCK_IC}</span><div class="pro-lock-tx"><div class="pro-eyb">OverPRO</div><h3>${esc(o.title || "For OverPRO members")}</h3><p>${esc(o.text || "OverPRO members get the full analysis, Overplay Value, scouting tools and post graphics.")}</p></div><div class="pro-lock-bt">${get("pro-btn")}${o.signedIn === false ? `<a class="pro-btn ghost" href="account">Sign in</a>` : ""}</div></div>`;
  }

  // ---------------- post graphics ----------------
  // spec: { tag, head ("TEXT WITH [MARKED] PHRASE"), sub, kind: "duel"|"list"|"big"|"bars", file (name), ... }
  //  duel: a:{name, sub, big, crest}, b:{...}, bigLabel, ring:"a"|"b", rows:[[label, va, vb, better(0 a,1 b,-1 none)]]
  //  list: rows:[[rank, name, sub, value, crest]], ring index (default 0)
  //  big:  value, label, rows:[[label, value]]
  //  bars: items:[[label, pct 0-1]], ring index
  const C = { bg: "#1D0F38", panel: "#3a2370", lav: "#C3B2FF", w: "#F4F2EE", mut: "#B9AED6", dim: "#4A3590" };
  const imgCache = {};
  function img(src) {
    if (!src) return Promise.resolve(null);
    if (!imgCache[src]) imgCache[src] = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    return imgCache[src];
  }
  async function fonts() {
    if (!document.fonts || !document.fonts.load) return;
    try { await Promise.all(["400 100px Anton", "800 28px Inter", "600 28px Inter", "900 28px Inter"].map(f => document.fonts.load(f))); } catch (e) {}
  }
  function fit(x, text, max, size, weight, family) {
    let s = size;
    do { x.font = `${weight} ${s}px ${family}`; if (x.measureText(text).width <= max) break; s -= 2; } while (s > 14);
    return s;
  }
  function ellip(x, text, max) {
    text = String(text ?? "");
    if (x.measureText(text).width <= max) return text;
    while (text.length > 1 && x.measureText(text + "…").width > max) text = text.slice(0, -1);
    return text + "…";
  }
  function ring(x, cx, cy, r) { x.save(); x.strokeStyle = C.lav; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke(); x.restore(); }
  function ringRect(x, X, Y, w, h) { x.save(); x.strokeStyle = C.lav; x.lineWidth = 5; const r = h / 2; x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); x.stroke(); x.restore(); }
  // headline: words, one [marked phrase] gets the lavender marker; returns the y below the headline
  function headline(x, head, X, Y, max) {
    const toks = [];
    String(head || "").toUpperCase().replace(/\[([^\]]+)\]|([^\s\[\]]+)/g, (m0, mk, w) => { if (mk) mk.split(/\s+/).forEach(t => t && toks.push([t, 1])); else toks.push([w, 0]); return ""; });
    let size = 100, lines;
    for (; size >= 60; size -= 6) {
      x.font = `400 ${size}px Anton`;
      lines = [[]]; let lw = 0; const sp = x.measureText(" ").width;
      for (const t of toks) {
        const w = x.measureText(t[0]).width;
        if (lines[lines.length - 1].length && lw + sp + w > max) { lines.push([]); lw = 0; }
        lw += (lines[lines.length - 1].length ? sp : 0) + w; lines[lines.length - 1].push(t);
      }
      if (lines.length <= 3) break;
    }
    const lh = size * 1.02, sp = x.measureText(" ").width;
    x.textBaseline = "alphabetic";
    lines.forEach((ln, i) => {
      const base = Y + size * .9 + i * lh;
      let cx = X, run = null;
      ln.forEach((t, j) => {   // one marker block per run of marked words on a line
        const w = x.measureText(t[0]).width;
        if (t[1]) { if (!run) run = [cx]; run[1] = cx + w; }
        if (run && (!t[1] || j === ln.length - 1 || !ln[j + 1][1])) { x.fillStyle = C.lav; x.fillRect(run[0] - 12, base - size * .97, run[1] - run[0] + 24, size * 1.07); run = null; }
        cx += w + sp;
      });
      cx = X;
      ln.forEach(t => { x.fillStyle = t[1] ? C.bg : C.w; x.fillText(t[0], cx, base); cx += x.measureText(t[0]).width + sp; });
    });
    return Y + lines.length * lh + 8;
  }
  // brand: the creator's own optional handle and logo. Templates are blank by default (no Overplay or Instagram branding).
  async function draw(spec, brand) {
    brand = brand || {};
    await fonts();
    const cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1350;
    const x = cv.getContext("2d"), M = 72, IW = 1080 - 2 * M;
    const bgG = x.createLinearGradient(0, 0, 270, 1350); bgG.addColorStop(0, "#2F1857"); bgG.addColorStop(1, "#1D0F38"); x.fillStyle = bgG; x.fillRect(0, 0, 1080, 1350); // Overplay purple, no logo
    if (brand.logo) { const lg = await img(brand.logo); if (lg) { const h = 64, w = Math.min(360, h * lg.width / lg.height); x.drawImage(lg, M, M - 12, w, w * lg.height / lg.width); } }
    // tag
    x.font = "800 26px Inter"; x.fillStyle = C.lav; x.textBaseline = "alphabetic";
    if (x.letterSpacing !== undefined) x.letterSpacing = "3px";
    x.fillText("● " + String(spec.tag || "STATS").toUpperCase(), M, 196);
    if (x.letterSpacing !== undefined) x.letterSpacing = "0px";
    let y = headline(x, spec.head, M, 226, IW);
    if (spec.sub) { x.font = "600 30px Inter"; x.fillStyle = C.mut; x.fillText(ellip(x, spec.sub, IW), M, y + 30); y += 56; }
    y += 28;
    const bottom = 1350 - 116;
    const kind = spec.kind || "big";
    if (kind === "duel") await duel(x, spec, M, y, IW, bottom);
    else if (kind === "list") await list(x, spec, M, y, IW, bottom);
    else if (kind === "bars") bars(x, spec, M, y, IW, bottom);
    else big(x, spec, M, y, IW, bottom);
    const handle = String(brand.handle || "").replace(/^@+/, "").replace(/[^\w.]/g, "").slice(0, 30);
    if (handle) { x.font = "600 26px Inter"; x.fillStyle = C.mut; x.textBaseline = "alphabetic"; x.fillText("@" + handle, M, 1350 - M); }
    return cv;
  }
  async function duel(x, s, X, Y, W, B) {
    const half = W / 2, cols = [X + half / 2, X + half + half / 2];
    const sides = [s.a, s.b];
    for (let i = 0; i < 2; i++) {
      const p = sides[i] || {}, cx = cols[i];
      const cr = await img(p.crest);
      let ty = Y;
      if (cr) { x.drawImage(cr, cx - 28, ty, 56, 56); ty += 70; }
      x.textAlign = "center"; x.fillStyle = C.w;
      fit(x, String(p.name || "").toUpperCase(), half - 40, 52, 400, "Anton");
      x.fillText(String(p.name || "").toUpperCase(), cx, ty + 48);
      x.font = "600 24px Inter"; x.fillStyle = C.mut; x.fillText(ellip(x, p.sub || "", half - 40), cx, ty + 84);
      x.font = "400 140px Anton"; x.fillStyle = C.w; x.fillText(String(p.big ?? "–"), cx, ty + 296);
      if ((s.ring === "a" && i === 0) || (s.ring === "b" && i === 1)) ring(x, cx, ty + 240, 118);
    }
    const lblY = Y + (sides.some(p => p && p.crest) ? 70 : 0) + 404;
    x.textAlign = "center"; x.font = "800 22px Inter"; x.fillStyle = C.mut;
    if (x.letterSpacing !== undefined) x.letterSpacing = "2px";
    x.fillText(String(s.bigLabel || "").toUpperCase(), X + W / 2, lblY);
    if (x.letterSpacing !== undefined) x.letterSpacing = "0px";
    const rows = (s.rows || []).slice(0, Math.max(0, Math.floor((B - lblY - 20) / 70)));
    let ry = lblY + 30;
    for (const r of rows) {
      x.fillStyle = C.panel; x.fillRect(X, ry, W, 62);
      x.font = "600 24px Inter"; x.fillStyle = C.mut; x.textAlign = "center"; x.fillText(ellip(x, r[0], W * .42), X + W / 2, ry + 40);
      x.font = "400 36px Anton";
      x.textAlign = "left"; x.fillStyle = r[3] === 0 ? C.lav : C.w; x.fillText(String(r[1] ?? "–"), X + 24, ry + 45);
      x.textAlign = "right"; x.fillStyle = r[3] === 1 ? C.lav : C.w; x.fillText(String(r[2] ?? "–"), X + W - 24, ry + 45);
      ry += 70;
    }
    x.textAlign = "left";
  }
  async function list(x, s, X, Y, W, B) {
    const rows = s.rows || [], n = Math.min(rows.length, Math.max(1, Math.floor((B - Y) / 92)));
    const ri = s.ring ?? 0, step = Math.min(118, Math.floor((B - Y) / Math.max(n, 1))), pad = Math.round((step - 92) / 2);
    for (let i = 0; i < n; i++) {
      const r = rows[i], ry = Y + i * step + Math.max(0, pad);
      x.fillStyle = C.panel; x.fillRect(X, ry, W, 78);
      x.font = "400 40px Anton"; x.fillStyle = C.mut; x.textAlign = "left"; x.fillText(String(r[0]), X + 22, ry + 54);
      let nx = X + 90;
      const cr = await img(r[4]);
      if (cr) { x.drawImage(cr, nx, ry + 17, 44, 44); nx += 60; }
      x.font = "800 30px Inter"; x.fillStyle = C.w; x.fillText(ellip(x, r[1], W - (nx - X) - 200), nx, ry + 38);
      x.font = "600 21px Inter"; x.fillStyle = C.mut; x.fillText(ellip(x, r[2] || "", W - (nx - X) - 200), nx, ry + 64);
      x.font = "400 46px Anton"; x.fillStyle = C.w; x.textAlign = "right"; const vs = String(r[3]); x.fillText(vs, X + W - 28, ry + 56);
      if (i === ri) { const vw = x.measureText(vs).width; ringRect(x, X + W - 28 - vw - 22, ry + 6, vw + 44, 66); }
      x.textAlign = "left";
    }
  }
  function big(x, s, X, Y, W, B) {
    const cy = Y + 190;
    x.textAlign = "center"; x.fillStyle = C.w;
    fit(x, String(s.value ?? ""), 300, 190, 400, "Anton");
    x.fillText(String(s.value ?? ""), X + W / 2, cy + 66);
    ring(x, X + W / 2, cy, 175);
    x.font = "800 26px Inter"; x.fillStyle = C.mut;
    if (x.letterSpacing !== undefined) x.letterSpacing = "2px";
    x.fillText(String(s.label || "").toUpperCase(), X + W / 2, cy + 240);
    if (x.letterSpacing !== undefined) x.letterSpacing = "0px";
    let ry = cy + 290;
    for (const r of (s.rows || []).slice(0, Math.max(0, Math.floor((B - ry) / 74)))) {
      x.fillStyle = C.panel; x.fillRect(X, ry, W, 62);
      x.textAlign = "left"; x.font = "600 26px Inter"; x.fillStyle = C.mut; x.fillText(ellip(x, r[0], W * .66), X + 24, ry + 41);
      x.textAlign = "right"; x.font = "400 36px Anton"; x.fillStyle = C.w; x.fillText(String(r[1]), X + W - 24, ry + 45);
      ry += 74;
    }
    x.textAlign = "left";
  }
  function bars(x, s, X, Y, W, B) {
    const it = s.items || [], ri = s.ring ?? 0, bh = 120, gap = 40;
    it.slice(0, 4).forEach((t, i) => {
      const y = Y + 30 + i * (bh + gap), pct = Math.max(0, Math.min(1, +t[1] || 0));
      x.font = "800 28px Inter"; x.fillStyle = C.w; x.textAlign = "left"; x.fillText(ellip(x, t[0], W * .6), X, y);
      x.fillStyle = C.panel; x.fillRect(X, y + 18, W, bh - 40);
      x.fillStyle = i === ri ? C.lav : C.dim; x.fillRect(X, y + 18, Math.max(6, W * pct), bh - 40);
      const lbl = Math.round(pct * 100) + "%";
      x.font = "400 58px Anton"; x.textAlign = "right"; x.fillStyle = i === ri ? C.bg : C.w;
      const inside = W * pct > 200;
      if (!inside) x.fillStyle = C.w;
      const tx = inside ? X + W * pct - 18 : X + W * pct + 18 + x.measureText(lbl).width;
      x.fillText(lbl, tx, y + bh - 34);
      if (i === ri) { const vw = x.measureText(lbl).width; ringRect(x, tx - vw - 16, y + 10, vw + 32, bh - 24); }
    });
    x.textAlign = "left";
  }
  let modal = null;
  async function post(spec) {
    const st = await status();
    if (!st.creator) { location.href = "account#upgrade"; return; }
    let brand = {};
    try { brand = JSON.parse(localStorage.getItem("op.brand") || "{}") || {}; } catch (e) { brand = {}; }
    let cv = await draw(spec, brand);
    let blob = await new Promise(r => cv.toBlob(r, "image/png"));
    if (!blob) { toast("Could not make the image"); return; }
    const name = (spec.file || "post").replace(/[^a-z0-9-]+/gi, "-").toLowerCase().slice(0, 60) + ".png";
    let url = URL.createObjectURL(blob);
    if (modal) modal.remove();
    modal = document.createElement("div");
    modal.className = "pro-modal"; modal.setAttribute("role", "dialog"); modal.setAttribute("aria-modal", "true"); modal.setAttribute("aria-label", "Your post");
    const canShare = navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: "image/png" })] });
    modal.innerHTML = `<div class="pro-modal-box"><div class="pro-modal-hd"><div><div class="pro-eyb">Make a post</div><h3>Ready for Instagram</h3></div><button type="button" class="pro-x" aria-label="Close">×</button></div>
      <img class="pro-modal-img" alt="Post preview" src="${url}">
      <div class="pro-brand"><label>Your handle <input type="text" data-b="handle" maxlength="30" placeholder="@yourname (optional)" value="${esc(brand.handle || "")}"></label><label>Your logo <input type="file" data-b="logo" accept="image/png,image/jpeg,image/webp"></label>${brand.logo ? `<button type="button" class="pro-btn ghost" data-a="nologo">Remove logo</button>` : ""}</div>
      <p class="pro-modal-note">1080 × 1350 PNG, blank template: add your own handle and logo if you like (saved on this device). Put the data source in your caption.</p>
      <div class="pro-modal-bt"><button type="button" class="pro-btn" data-a="dl">Download PNG</button>${canShare ? `<button type="button" class="pro-btn ghost" data-a="share">Share</button>` : ""}<button type="button" class="pro-btn ghost" data-a="studio">Edit in studio</button></div></div>`;
    document.body.append(modal);
    const close = () => { modal && modal.remove(); modal = null; URL.revokeObjectURL(url); document.removeEventListener("keydown", onKey); };
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    modal.addEventListener("click", async e => {
      if (e.target === modal || e.target.closest(".pro-x")) return close();
      const a = e.target.closest("[data-a]"); if (!a) return;
      if (a.dataset.a === "dl") save(blob, name);
      if (a.dataset.a === "share") { try { await navigator.share({ files: [new File([blob], name, { type: "image/png" })] }); } catch (err) {} }
      if (a.dataset.a === "studio") {
        // the studio rebuilds the post from its spec as editable layers (text, data blocks); the picture is only a fallback
        try { sessionStorage.setItem("op.studio.spec", JSON.stringify(spec)); location.href = "studio"; }
        catch (err) {
          try { sessionStorage.setItem("op.studio.import", cv.toDataURL("image/jpeg", .92)); sessionStorage.setItem("op.studio.import.name", name.replace(/\.png$/, ".jpg")); location.href = "studio"; }
          catch (err2) { toast("Too big to move to the studio: download it and upload it there"); }
        }
      }
    });
    const redraw = async () => {
      try { localStorage.setItem("op.brand", JSON.stringify(brand)); } catch (e) {}
      cv = await draw(spec, brand);
      const b2 = await new Promise(r => cv.toBlob(r, "image/png")); if (!b2) return;
      URL.revokeObjectURL(url); blob = b2; url = URL.createObjectURL(blob);
      modal.querySelector(".pro-modal-img").src = url;
      const nl = modal.querySelector('[data-a="nologo"]'); if (nl) nl.hidden = !brand.logo;
    };
    const hIn = modal.querySelector('[data-b="handle"]');
    let ht; hIn.addEventListener("input", () => { clearTimeout(ht); ht = setTimeout(() => { brand.handle = hIn.value; redraw(); }, 300); });
    modal.querySelector('[data-b="logo"]').addEventListener("change", e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      if (f.size > 1500000) { toast("Logo too big: use an image under 1.5 MB"); return; }
      const rd = new FileReader();
      rd.onload = () => { brand.logo = String(rd.result); redraw(); };
      rd.readAsDataURL(f);
    });
    modal.addEventListener("click", e => { if (e.target.closest('[data-a="nologo"]')) { delete brand.logo; redraw(); } });
    modal.querySelector(".pro-x").focus();
  }
  // ---------------- shared formatting ----------------
  function money(v) {
    if (v == null) return "–";
    if (v >= 1e9) return "€" + (Math.round(v / 1e8) / 10).toString().replace(/\.0$/, "") + "B";
    if (v >= 1e6) return "€" + (v >= 1e8 ? Math.round(v / 1e6) : (Math.round(v / 1e5) / 10)).toString().replace(/\.0$/, "") + "M";
    if (v >= 1e3) return "€" + Math.round(v / 1e3) + "K";
    return "€" + v;
  }
  // ---------------- followed players and saved searches (Supabase, own rows only; local test mode: this browser) ----------------
  const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  async function sb() { const st = await status(); if (!st.creator || DEV) return null; const s = await window.ACCT.ready; return s.sb && s.user ? s : null; }
  let folP = null;
  const follows = {
    list() {
      return folP || (folP = (async () => {
        if (DEV) return new Set(LS.get("op.dev.follows") || []);
        const s = await sb(); if (!s) return new Set();
        const { data, error } = await s.sb.from("pro_follows").select("player_id").order("created_at", { ascending: false });
        return new Set(error ? [] : data.map(r => Number(r.player_id)));
      })().catch(() => new Set()));
    },
    async toggle(id) {
      id = Number(id); const set = await follows.list(), on = !set.has(id);
      if (DEV) { on ? set.add(id) : set.delete(id); LS.set("op.dev.follows", [...set]); return on; }
      const s = await sb(); if (!s) return set.has(id);
      const r = on ? await s.sb.from("pro_follows").insert({ player_id: id }) : await s.sb.from("pro_follows").delete().eq("player_id", id).eq("user_id", s.user.id);
      if (r.error) { toast(on ? "Could not follow right now" : "Could not unfollow right now"); return set.has(id); }
      on ? set.add(id) : set.delete(id); return on;
    }
  };
  const searches = {
    async list() {
      if (DEV) return LS.get("op.dev.searches") || [];
      const s = await sb(); if (!s) return [];
      const { data, error } = await s.sb.from("pro_searches").select("id,name,query,created_at").order("created_at", { ascending: false }).limit(50);
      return error ? [] : data;
    },
    async save(name, query) {
      name = String(name || "").trim().slice(0, 60); if (!name) return null;
      if (DEV) { const L = LS.get("op.dev.searches") || []; const row = { id: Date.now(), name, query, created_at: new Date().toISOString() }; L.unshift(row); LS.set("op.dev.searches", L.slice(0, 50)); return row; }
      const s = await sb(); if (!s) return null;
      const { data, error } = await s.sb.from("pro_searches").insert({ name, query }).select("id,name,query,created_at").single();
      if (error) { toast("Could not save the search"); return null; }
      return data;
    },
    async remove(id) {
      if (DEV) { LS.set("op.dev.searches", (LS.get("op.dev.searches") || []).filter(r => r.id !== id)); return true; }
      const s = await sb(); if (!s) return false;
      const { error } = await s.sb.from("pro_searches").delete().eq("id", id).eq("user_id", s.user.id);
      return !error;
    }
  };
  // locked panel for the public match-analysis teaser
  const matchLock = o => lock({ title: "Full match analysis", text: "OverPRO members get the full analysis now: every turning point, the game changer and how the match was won.", signedIn: o && o.signedIn, compact: o && o.compact });
  return { status, file, match, matchLock, download, lock, open, get, post, draw, money, esc, follows, searches, dev: () => DEV };
})();
