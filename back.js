// One back button for every page that sits a level down (club, player, match, nation, games, OverPRO tools, blog
// articles, account sub-pages, Studio). Loaded on every page with the nav (build.py adds it after acct.js).
//
//   Markup: <a class="opback" href="creator"><svg/><span>OverPRO</span></a>  (or OPBack.html(href, label))
//   The existing .pback (club, player, match, nation) and .gback (games) pills are wired the same way.
//
// Click: if the previous page is on this site (same-origin referrer and history.length > 1) it goes back in history,
// so filters and scroll position come back. Otherwise it follows the href: the page's logical parent.
// Label: the parent's name ("Barcelona", "Games"). When history would land somewhere else (you came from a different
// page on the site), the label reads "Back" so it never promises the wrong destination.
//
//   OPBack.html(href, label, cls) -> HTML string of a pill
//   OPBack.set(href, label, el)    -> update a pill's destination once data has loaded (default: the first pill)
//   OPBack.wire(el)                -> wire a pill created after load (pills in the page HTML are wired automatically)
(function () {
  if (window.OPBack) return;
  var ARROW = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3L5 8l5 5"/></svg>';
  var SEL = "a.opback,a.pback,a.gback";
  try {
    if (!document.getElementById("opback-css")) {
      var st = document.createElement("style"); st.id = "opback-css";
      st.textContent = ".opback{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 16px 0 11px;border-radius:999px;border:1.5px solid var(--rule,#d9d2e6);color:var(--ink,#1d0f38);background:transparent;font:600 14px/1 Inter,sans-serif;text-decoration:none;white-space:nowrap;max-width:100%;transition:background .15s,border-color .15s,color .15s}"
        + ".opback span{overflow:hidden;text-overflow:ellipsis}"
        + ".opback:hover{border-color:#c3b2ff;background:color-mix(in srgb,#c3b2ff 18%,transparent)}"
        + ".opback:focus-visible{outline:2px solid #c3b2ff;outline-offset:2px}"
        + ".opback svg{flex:none;width:16px;height:16px}"
        + ".opback.dark{border-color:#c3b2ff66;color:#fff;background:#ffffff0d}.opback.dark:hover{background:#c3b2ff;color:#1d0f38;border-color:#c3b2ff}"
        + ".opback-row{display:flex;align-items:center;gap:12px;margin:0 0 18px}"
        + "@media(max-width:760px){.opback{min-height:38px;font-size:13.5px}.opback-row{margin-bottom:14px}}";
      (document.head || document.documentElement).appendChild(st);
    }
  } catch (e) {}
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var clean = function (p) { return String(p || "/").replace(/\/index(\.html)?$/, "/").replace(/\.html$/, "") || "/"; };
  function ref() {
    try {
      if (!document.referrer || history.length < 2) return null;
      var u = new URL(document.referrer);
      if (u.origin !== location.origin) return null;
      if (clean(u.pathname) === clean(location.pathname) && u.search === location.search) return null;  // a reload
      return u;
    } catch (e) { return null; }
  }
  function labelEl(a) { return a.querySelector(".ob-l") || a.querySelector("span:last-child"); }
  // keep the destination's name only when history.back() really lands on that page
  function relabel(a) {
    var r = ref(), l = labelEl(a); if (!l) return;
    if (!a.dataset.obLabel) a.dataset.obLabel = l.textContent;
    var dest; try { dest = new URL(a.getAttribute("href") || "/", location.href); } catch (e) { dest = null; }
    var same = !r || !dest || (clean(r.pathname) === clean(dest.pathname) && (!dest.search || r.search === dest.search));
    l.textContent = same ? a.dataset.obLabel : "Back";
    if (!a.getAttribute("aria-label") || a.dataset.obAria) { a.setAttribute("aria-label", same ? "Back to " + a.dataset.obLabel : "Back to the previous page"); a.dataset.obAria = "1"; }
  }
  function wire(a) {
    if (!a || a.__opback) return a; a.__opback = 1;
    relabel(a);
    a.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (ref()) { e.preventDefault(); history.back(); }
    });
    return a;
  }
  function html(href, label, cls) {
    return '<a class="opback' + (cls ? " " + esc(cls) : "") + '" href="' + esc(href || "/") + '">' + ARROW + '<span>' + esc(label || "Back") + '</span></a>';
  }
  function set(href, label, el) {
    var a = el || document.querySelector(SEL); if (!a) return;
    if (href) a.setAttribute("href", href);
    if (label) { a.dataset.obLabel = label; var l = labelEl(a); if (l) l.textContent = label; }
    a.__opback ? relabel(a) : wire(a);
  }
  function scan() { try { document.querySelectorAll(SEL).forEach(wire); } catch (e) {} }
  window.OPBack = { html: html, set: set, wire: wire, ARROW: ARROW };
  scan();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else setTimeout(scan, 0);
})();
