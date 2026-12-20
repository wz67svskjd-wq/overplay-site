/* Overplay player faces: our own face crops (pf/<id>.jpg) of free-licence Wikimedia Commons photos.
   OPFace.ready resolves once data/faces.json is in; OPFace.html(id, name, size) gives a round face,
   or our drawn silhouette when we have no free photo of that player. */
(function () {
  const css = `.opf-fc{--s:32px;position:relative;flex:none;display:inline-block;width:var(--s);height:var(--s);border-radius:50%;overflow:hidden;vertical-align:middle;background:#e6e0f1 url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><path d='M7 64c1.6-11.5 11.3-18.6 25-18.6S55.4 52.5 57 64z' fill='%23a597c8'/><path d='M26.2 45.8 32 52.6l5.8-6.8z' fill='%23cbc1e2'/><rect x='27' y='35' width='10' height='11.5' rx='4' fill='%23b2a6d2'/><ellipse cx='32' cy='26.5' rx='10.6' ry='12.4' fill='%23bdb2da'/><path d='M21.3 25.6c-.6-9.4 4.2-13.6 10.7-13.6s11.4 4.2 10.7 13.6c-1.5-4.6-5.4-6.6-10.7-6.4-5.3-.2-9.2 1.8-10.7 6.4z' fill='%23998bc0'/></svg>") center/100% no-repeat}
.opf-fc img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 16%;background:#e6e0f1}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let F = null;
  const ready = fetch("data/faces.json").then(r => r.ok ? r.json() : null).then(d => { if (d && d.p) F = d; return F; }).catch(() => null);
  document.addEventListener("error", e => { const t = e.target; if (t && t.tagName === "IMG" && t.parentNode && t.parentNode.classList && t.parentNode.classList.contains("opf-fc")) t.remove(); }, true);
  function credit(id) { const f = F && F.p[id]; return f ? `Photo: ${f[1]}, ${(F.lic && F.lic[f[0]]) || ""}, Wikimedia Commons (cropped)` : ""; }
  function html(id, name, size) {
    const f = F && id && F.p[id], s = size ? ` style="--s:${Number(size)}px"` : "";
    if (!f) return `<span class="opf-fc"${s} role="img" aria-label="${esc(name || "Player")}"></span>`;
    return `<span class="opf-fc"${s}><img src="pf/${Number(id)}.jpg?${esc(f[2] || F.v || "")}" alt="${esc(name || "Player")}" loading="lazy" decoding="async" title="${esc(credit(id))}"></span>`;
  }
  window.OPFace = { ready, html, has: id => !!(F && F.p[id]), credit };
})();
