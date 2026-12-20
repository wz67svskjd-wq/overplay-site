/* Overworld overlay: links marked data-ow="club:529" / "player:874" / "place:Q2807" / "country:es" open the football
   map in a full-screen sheet over the current page (iframe: overworld.html?embed=1#...). The page underneath keeps its
   scroll position; Esc, the Close button and the browser / phone back gesture close it; focus returns to the link.
   Without JavaScript (or with a modifier key) the link is a normal link to overworld.html#... */
(function () {
  "use strict";
  let dlg = null, frame = null, opener = null, pushed = false, scrollY = 0;
  const css = `.ow-sheet{position:fixed;inset:0;z-index:2147483000;display:none;background:#05030fcc;opacity:0;transition:opacity .18s ease}
.ow-sheet.on{display:block}.ow-sheet.in{opacity:1}
.ow-sheet iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#0b0820;transform:translateY(14px);transition:transform .22s cubic-bezier(.2,.8,.2,1)}
.ow-sheet.in iframe{transform:none}
html.ow-lock,html.ow-lock body{overflow:hidden!important}
@media (prefers-reduced-motion:reduce){.ow-sheet,.ow-sheet iframe{transition:none}}`;
  function build() {
    if (dlg) return;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    dlg = document.createElement("div");
    dlg.className = "ow-sheet"; dlg.setAttribute("role", "dialog"); dlg.setAttribute("aria-modal", "true"); dlg.setAttribute("aria-label", "Overworld map");
    document.body.appendChild(dlg);
  }
  function hashFor(spec) {
    const m = /^(club|player|place|country):([A-Za-z0-9_-]+)$/.exec(spec || "");
    return m ? `#${m[1]}=${encodeURIComponent(m[2])}` : "";
  }
  function open(spec, from) {
    build();
    opener = from || document.activeElement; scrollY = window.scrollY;
    // a fresh iframe each time: changing the src of a live iframe would add entries to the browser history
    frame = document.createElement("iframe"); frame.title = "Overworld: the football map of the world"; frame.setAttribute("allow", "fullscreen");
    frame.src = "overworld.html?embed=1" + hashFor(spec);
    dlg.appendChild(frame);
    document.documentElement.classList.add("ow-lock");
    dlg.classList.add("on"); requestAnimationFrame(() => requestAnimationFrame(() => dlg.classList.add("in")));
    try { history.pushState({ owSheet: 1 }, ""); pushed = true; } catch (_) { pushed = false; }
    const fr = frame; fr.addEventListener("load", () => { try { if (fr.isConnected) fr.contentWindow.focus(); } catch (_) {} }, { once: true });
  }
  function close(fromPop) {
    if (!dlg || !dlg.classList.contains("on")) return;
    dlg.classList.remove("in", "on");
    document.documentElement.classList.remove("ow-lock");
    const f = frame; frame = null;
    window.scrollTo(0, scrollY);
    if (pushed && !fromPop) { pushed = false; history.back(); } else pushed = false;
    const o = opener;
    try { f.blur(); } catch (_) {}
    f.remove();
    if (o && o.focus) { setTimeout(() => { try { window.focus(); } catch (_) {} o.focus({ preventScroll: true }); window.scrollTo(0, scrollY); }, 0); }
  }
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a[data-ow]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); open(a.getAttribute("data-ow"), a);
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && dlg && dlg.classList.contains("on")) close(false); });
  window.addEventListener("popstate", () => { if (dlg && dlg.classList.contains("on")) close(true); });
  window.addEventListener("message", e => {
    if (e.origin !== location.origin || !e.data || e.data.ow !== "close") return;
    close(false);
  });
  window.OWSheet = { open, close };

  // "On the map" pills for club, player and nation pages: only for what Overworld actually has (data/ow/links.json)
  const G = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9.2"/><ellipse cx="12" cy="12" rx="4.1" ry="9.2"/><path d="M12 2.8v18.4M3.4 8.6h17.2M3.4 15.4h17.2"/></svg>';
  let L = null;
  const links = () => L || (L = fetch("data/ow/links.json").then(r => r.ok ? r.json() : null).then(d => {
    if (!d) return null;
    const p = new Set(); let x = 0;
    for (const t of (d.p || "").split(",")) if (t) { x += parseInt(t, 36); p.add(x); }
    return { p, c: new Set(d.c || []), n: new Set(d.n || []) };
  }).catch(() => null));
  function pill(spec, label) {
    const a = document.createElement("a");
    const h = hashFor(spec);
    a.href = "overworld.html" + h; a.setAttribute("data-ow", spec); a.className = "ow-on";
    a.innerHTML = G + "<span>" + label + "</span>";
    if (!document.getElementById("ow-on-css")) {
      const st = document.createElement("style"); st.id = "ow-on-css";
      st.textContent = ".ow-on{display:inline-flex;align-items:center;gap:7px;padding:6px 12px 6px 10px;border-radius:999px;background:#2f1857;color:#fff!important;font:600 13px/1.2 Inter,system-ui,sans-serif;text-decoration:none!important;box-shadow:inset 0 0 0 1.5px #c3b2ff55;transition:box-shadow .15s;vertical-align:middle}.ow-on svg{color:#c3b2ff;flex:none}.ow-on:hover{box-shadow:inset 0 0 0 1.5px #c3b2ff}.ow-on:focus-visible{outline:2px solid #c3b2ff;outline-offset:2px}";
      document.head.appendChild(st);
    }
    return a;
  }
  window.OWLink = {
    player(id, host, label) { links().then(d => { if (d && d.p.has(+id) && host && !host.querySelector(".ow-on")) host.append(pill("player:" + id, label || "On the map")); }); },
    club(id, host, label) { links().then(d => { if (d && d.c.has(+id) && host && !host.querySelector(".ow-on")) host.append(pill("club:" + id, label || "On the map")); }); },
    country(code, host, label) { links().then(d => { if (d && d.n.has(code) && host && !host.querySelector(".ow-on")) host.append(pill("country:" + code, label || "On the map")); }); }
  };
})();
