
const { esc, toast } = OP;
const $ = id => document.getElementById(id), app = $("app");
const ICON = {
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-9.2-9.3C1.6 7.2 4 4 7.3 4c2 0 3.6 1.1 4.7 2.8C13.1 5.1 14.7 4 16.7 4 20 4 22.4 7.2 21.2 10.7 19.5 15.4 12 20 12 20z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.2 2.3h3.3l-7.2 8.3 8.5 11.2h-6.6l-5.2-6.8-6 6.8H1.7l7.7-8.8L1.3 2.3H8l4.7 6.2zm-1.1 17.5h1.8L7.1 4.1h-2z"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.4z"/></svg>',
  tick: '<svg viewBox="0 0 12 12" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2l2.2 2.2 4.8-4.8"/></svg>'
};
const ago = d => { const s = (Date.now() - new Date(d)) / 1000; return s < 3600 ? Math.max(1, Math.round(s / 60)) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }); };
const fdate = (d, long) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", long ? { weekday: "long", day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" });
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
let WHO = null, LG = "", DESK = "", PART1 = "", Q = "";
let PART = [], OFF = [], NEWS = [], ST = [], UPD = "", S = { sb: null, user: null, profile: null }, filt = "all", GL = false;
const TEAM = new Map(), PLAYER = new Map();

/* ---------- data: chart model from an article's table ---------- */
const num = v => { if (typeof v === "number") return v; const s = String(v).replace(/,/g, "").replace(/%$/, ""); return /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : null; };
const PREF = ["Rating", "Per 90", "Mins per goal", "Conversion", "Accuracy", "Win rate", "Pts", "Assists", "Goals", "Clean sheets", "Scored", "Yellow", "Saves"];
const MC = new Map(), secsOf = a => a.sections || (a.tb ? [{ table: a.tb }] : []);
function model(a) {
  const secs = secsOf(a), ck = a.slug + ":" + secs.length; if (MC.has(ck)) return MC.get(ck);
  const t = (secs.find(s => s.table && !s.table.nochart) || secs.find(s => s.table) || {}).table; let m = null;
  if (t && t.rows.length && !t.nochart) {   // nochart: tables with no single number worth ranking (e.g. fixtures)
    const H = t.head, ix = n => H.indexOf(n), isN = i => t.rows.every(r => num(r[i]) !== null);
    let vi = PREF.map(ix).find(i => i >= 0 && isN(i)) ?? -1;
    if (vi < 0) for (let i = H.length - 1; i >= 0; i--) if (H[i] !== "#" && isN(i)) { vi = i; break; }
    if (vi >= 0) {
      const li = ["Player", "Keeper", "Leader"].map(ix).find(i => i >= 0) ?? 1, isTeam = H[li] === "Leader" || H[li] === "Club";
      const club = ix("Club"), lg = ix("League"), mt = ix("Match"), gap = ix("Gap");
      const base = H.slice(3).find(h => h !== "Mins" && h !== "Apps" && h !== "Per 90" && isN(H.indexOf(h)));
      const LBL = { Rating: "Overplay Rating", Pts: "Points", Yellow: "Yellow cards", Scored: "Penalties scored", Conversion: "Shot conversion", "Win rate": "Duels won", Accuracy: ix("Passes") >= 0 ? "Pass accuracy" : "Shots on target", "Per 90": (ix("Tackles") >= 0 && ix("Interceptions") >= 0 ? "Tackles + interceptions" : base || "") + " per 90" };
      const inv = H[vi] === "Mins per goal";
      const rows = t.rows.map(r => ({ name: String(r[li]), team: isTeam ? String(r[li]) : club >= 0 ? String(r[club]) : "", player: isTeam ? "" : String(r[li]), sub: [club >= 0 && !isTeam ? r[club] : null, lg >= 0 ? r[lg] : null, mt >= 0 ? r[mt] : null, gap >= 0 ? r[gap] : null].filter(Boolean).join(" · "), lg: lg >= 0 ? String(r[lg]) : "", gap: gap >= 0 ? String(r[gap]) : "", form: ix("Last five") >= 0 ? String(r[ix("Last five")]) : "", v: num(r[vi]), raw: String(r[vi]) })).sort((x, y) => inv ? x.v - y.v : y.v - x.v);
      m = { label: LBL[H[vi]] || H[vi], rows, inv };
    }
  }
  MC.set(ck, m); return m;
}
const readMins = a => a.min || Math.max(1, Math.round(a.sections.reduce((n, s) => n + (s.p ? s.p.split(/\s+/).length : s.table ? s.table.rows.length * s.table.head.length * .6 : 0), 0) / 200));

/* ---------- crests ---------- */
const crestImg = id => `<img src="crests/${Number(id)}.png" alt="" loading="lazy" onerror="this.onerror=function(){this.remove()};this.src='https://media.api-sports.io/football/teams/${Number(id)}.png'">`;
const cslot = (r, cls = "cr") => `<span class="${cls}" data-t="${esc(r.team || "")}" data-p="${esc(r.player || "")}"></span>`;
function fillCrests(root) {
  root.querySelectorAll("[data-t]:not([data-done])").forEach(el => {
    const id = TEAM.get(norm(el.dataset.t)) || PLAYER.get(norm(el.dataset.p));
    if (id) { el.innerHTML = crestImg(id); el.dataset.done = 1; }
    else if (GL) { el.innerHTML = `<em>${esc((el.dataset.t || el.dataset.p || "?").replace(/^(FC|AC|AS|SC|1\.)\s+/i, "").slice(0, 1))}</em>`; el.dataset.done = 1; }
  });
  linkPlayers(root);
}
// player names in charts and tables link to their player page
const PID = new Map(), PIDN = new Map();
function linkPlayers(root) {
  if (!PID.size && !PIDN.size) return;
  root.querySelectorAll("span.cr[data-p]:not([data-pl])").forEach(el => {
    const nm = el.dataset.p; if (!nm || el.closest("a")) return;
    el.dataset.pl = 1;
    const tid = TEAM.get(norm(el.dataset.t || ""));
    const id = (tid && PID.get(norm(nm) + "|" + tid)) || PIDN.get(norm(nm));
    const b = el.parentNode && el.parentNode.querySelector("b");
    if (id && b && !b.querySelector("a")) b.innerHTML = `<a class="plk" href="player?id=${Number(id)}">${b.innerHTML}</a>`;
  });
}

/* ---------- photos and their credit ---------- */
const okPhoto = ph => ph && typeof ph.src === "string" && (/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(ph.src) || (ph.source === "Pexels" && /^https:\/\/images\.pexels\.com\/photos\/\d+\//.test(ph.src)) || (ph.source === "Pixabay" && /^blog-img\/pixabay-\d+\.(jpg|png)$/.test(ph.src)) || (ph.source === "Unsplash" && /^blog-img\/unsplash-[\w-]+\.jpg$/.test(ph.src)));
const pbURL = u => typeof u === "string" && /^https:\/\/pixabay\.com\//.test(u) ? u : "https://pixabay.com/";
const pxURL = u => typeof u === "string" && /^https:\/\/www\.pexels\.com\//.test(u) ? u : "https://www.pexels.com/";
const phPos = ph => /^\d{1,3}% \d{1,3}%$/.test(ph.pos || "") ? ` style="object-position:${ph.pos}"` : "";
const usURL = u => /^https:\/\/unsplash\.com\//.test(u || "") ? u : "https://unsplash.com/";
const whoOf = ph => String(ph.artist || "").replace(/^No machine-readable author provided\.\s*(.+?) assumed.*$/, "$1");
const photoCredit = ph => ph.source === "Unsplash" ? (ph.artist && ph.artist !== "Unsplash" ? `Photo: <a href="${esc(usURL(ph.artist_url || ph.page))}" target="_blank" rel="noopener">${esc(ph.artist)}</a> on <a href="${esc(usURL(ph.page))}" target="_blank" rel="noopener">Unsplash</a>` : `Photo: <a href="${esc(usURL(ph.page))}" target="_blank" rel="noopener">Unsplash</a>`) : ph.source === "Pixabay" ? (ph.artist && ph.artist !== "Pixabay" ? `Photo: <a href="${esc(pbURL(ph.artist_url || ph.page))}" target="_blank" rel="noopener">${esc(ph.artist)}</a> on <a href="${esc(pbURL(ph.page))}" target="_blank" rel="noopener">Pixabay</a>` : `Photo: <a href="${esc(pbURL(ph.page))}" target="_blank" rel="noopener">Pixabay</a>`) : ph.source === "Pexels" ? (ph.artist && ph.artist !== "Pexels" ? `Photo: <a href="${esc(pxURL(ph.artist_url || ph.page))}" target="_blank" rel="noopener">${esc(ph.artist)}</a> on <a href="${esc(pxURL(ph.page))}" target="_blank" rel="noopener">Pexels</a>` : `Photo: <a href="${esc(pxURL(ph.page))}" target="_blank" rel="noopener">Pexels</a>`) : `Photo: <a href="${esc(ph.page)}" target="_blank" rel="noopener">${esc(whoOf(ph) || "Wikimedia Commons")}</a>, ${ph.licence_url ? `<a href="${esc(ph.licence_url)}" target="_blank" rel="noopener">${esc(ph.licence)}</a>` : esc(ph.licence)}, via Wikimedia Commons`;
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;


/* ---------- leagues ---------- */
const COMPS = [{"code": "eng.1", "name": "Premier League", "short": "Premier League", "lid": 39}, {"code": "eng.2", "name": "Championship", "short": "Championship", "lid": 40}, {"code": "eng.3", "name": "League One", "short": "League One", "lid": 41}, {"code": "eng.4", "name": "League Two", "short": "League Two", "lid": 42}, {"code": "eng.5", "name": "National League", "short": "National League", "lid": 43}, {"code": "esp.1", "name": "LaLiga", "short": "LaLiga", "lid": 140}, {"code": "esp.2", "name": "LaLiga Hypermotion", "short": "LaLiga 2", "lid": 141}, {"code": "esp.3.1", "name": "Primera Federación Group 1", "short": "1ª Federación G1", "lid": 435}, {"code": "esp.3.2", "name": "Primera Federación Group 2", "short": "1ª Federación G2", "lid": 436}, {"code": "ita.1", "name": "Serie A", "short": "Serie A", "lid": 135}, {"code": "ita.2", "name": "Serie B", "short": "Serie B", "lid": 136}, {"code": "ita.3.1", "name": "Serie C Girone A", "short": "Serie C A", "lid": 138}, {"code": "ita.3.2", "name": "Serie C Girone B", "short": "Serie C B", "lid": 942}, {"code": "ita.3.3", "name": "Serie C Girone C", "short": "Serie C C", "lid": 943}, {"code": "ger.1", "name": "Bundesliga", "short": "Bundesliga", "lid": 78}, {"code": "ger.2", "name": "2. Bundesliga", "short": "2. Bundesliga", "lid": 79}, {"code": "ger.3", "name": "3. Liga", "short": "3. Liga", "lid": 80}, {"code": "fra.1", "name": "Ligue 1", "short": "Ligue 1", "lid": 61}, {"code": "fra.2", "name": "Ligue 2", "short": "Ligue 2", "lid": 62}, {"code": "ned.1", "name": "Eredivisie", "short": "Eredivisie", "lid": 88}, {"code": "ned.2", "name": "Eerste Divisie", "short": "Eerste Divisie", "lid": 89}, {"code": "por.1", "name": "Liga Portugal", "short": "Liga Portugal", "lid": 94}, {"code": "por.2", "name": "Liga Portugal 2", "short": "Liga Portugal 2", "lid": 95}, {"code": "bel.1", "name": "Jupiler Pro League", "short": "Pro League", "lid": 144}, {"code": "bel.2", "name": "Challenger Pro League", "short": "Challenger Pro League", "lid": 145}, {"code": "tur.1", "name": "Süper Lig", "short": "Süper Lig", "lid": 203}, {"code": "tur.2", "name": "TFF 1. Lig", "short": "1. Lig", "lid": 204}, {"code": "gre.1", "name": "Super League Greece", "short": "Super League", "lid": 197}, {"code": "cze.1", "name": "Chance Liga", "short": "Chance Liga", "lid": 345}, {"code": "cze.2", "name": "Czech FNL", "short": "FNL", "lid": 346}, {"code": "nor.1", "name": "Eliteserien", "short": "Eliteserien", "lid": 103}, {"code": "nor.2", "name": "Norwegian 1st Division", "short": "1. divisjon", "lid": 104}, {"code": "pol.1", "name": "Ekstraklasa", "short": "Ekstraklasa", "lid": 106}, {"code": "pol.2", "name": "I Liga", "short": "I Liga", "lid": 107}, {"code": "den.1", "name": "Danish Superliga", "short": "Danish Superliga", "lid": 119}, {"code": "den.2", "name": "Danish 1st Division", "short": "1st Division DK", "lid": 120}, {"code": "aut.1", "name": "Austrian Bundesliga", "short": "Austrian Bundesliga", "lid": 218}, {"code": "aut.2", "name": "Austrian 2. Liga", "short": "2. Liga AT", "lid": 219}, {"code": "sui.1", "name": "Swiss Super League", "short": "Swiss Super League", "lid": 207}, {"code": "sui.2", "name": "Challenge League", "short": "Challenge League", "lid": 208}, {"code": "sco.1", "name": "Scottish Premiership", "short": "Scottish Premiership", "lid": 179}, {"code": "sco.2", "name": "Scottish Championship", "short": "Scottish Championship", "lid": 180}, {"code": "sco.3", "name": "Scottish League One", "short": "Scottish League One", "lid": 183}, {"code": "swe.1", "name": "Allsvenskan", "short": "Allsvenskan", "lid": 113}, {"code": "swe.2", "name": "Superettan", "short": "Superettan", "lid": 114}, {"code": "isr.1", "name": "Ligat ha'Al", "short": "Ligat ha'Al", "lid": 383}, {"code": "cyp.1", "name": "Cypriot First Division", "short": "Cyprus First Division", "lid": 318}, {"code": "cro.1", "name": "SuperSport HNL", "short": "HNL", "lid": 210}, {"code": "srb.1", "name": "Serbian SuperLiga", "short": "Serbian SuperLiga", "lid": 286}, {"code": "hun.1", "name": "Hungarian NB I", "short": "NB I", "lid": 271}, {"code": "ukr.1", "name": "Ukrainian Premier League", "short": "Ukrainian PL", "lid": 333}, {"code": "svn.1", "name": "Slovenian PrvaLiga", "short": "PrvaLiga", "lid": 373}, {"code": "svk.1", "name": "Slovak Niké liga", "short": "Niké liga", "lid": 332}, {"code": "rou.1", "name": "Romanian SuperLiga", "short": "Romanian SuperLiga", "lid": 283}, {"code": "aze.1", "name": "Azerbaijan Premier League", "short": "Azerbaijan PL", "lid": 419}, {"code": "bul.1", "name": "Bulgarian First League", "short": "Bulgarian First League", "lid": 172}, {"code": "kaz.1", "name": "Kazakhstan Premier League", "short": "Kazakhstan PL", "lid": 389}, {"code": "bih.1", "name": "Premijer Liga BiH", "short": "Premijer Liga BiH", "lid": 315}, {"code": "arm.1", "name": "Armenian Premier League", "short": "Armenian PL", "lid": 342}, {"code": "lva.1", "name": "Virslīga", "short": "Virslīga", "lid": 365}, {"code": "alb.1", "name": "Kategoria Superiore", "short": "Kategoria Superiore", "lid": 310}, {"code": "ltu.1", "name": "A Lyga", "short": "A Lyga", "lid": 362}, {"code": "fin.1", "name": "Veikkausliiga", "short": "Veikkausliiga", "lid": 244}, {"code": "geo.1", "name": "Erovnuli Liga", "short": "Erovnuli Liga", "lid": 327}, {"code": "gib.1", "name": "Gibraltar Football League", "short": "Gibraltar FL", "lid": 758}, {"code": "and.1", "name": "Primera Divisió", "short": "Primera Divisió", "lid": 312}, {"code": "blr.1", "name": "Belarusian Premier League", "short": "Belarus PL", "lid": 116}, {"code": "est.1", "name": "Meistriliiga", "short": "Meistriliiga", "lid": 329}, {"code": "fro.1", "name": "Betri deildin", "short": "Betri deildin", "lid": 367}, {"code": "isl.1", "name": "Besta deild", "short": "Besta deild", "lid": 164}, {"code": "irl.1", "name": "League of Ireland Premier Division", "short": "LOI Premier", "lid": 357}, {"code": "kos.1", "name": "Kosovo Superliga", "short": "Kosovo Superliga", "lid": 664}, {"code": "lux.1", "name": "BGL Ligue", "short": "BGL Ligue", "lid": 261}, {"code": "mkd.1", "name": "Macedonian First League", "short": "Macedonian First League", "lid": 371}, {"code": "mlt.1", "name": "Maltese Premier League", "short": "Maltese PL", "lid": 393}, {"code": "mda.1", "name": "Moldovan Super Liga", "short": "Moldovan Super Liga", "lid": 394}, {"code": "mne.1", "name": "Montenegrin First League", "short": "Montenegrin First League", "lid": 355}, {"code": "nir.1", "name": "NIFL Premiership", "short": "NIFL Premiership", "lid": 408}, {"code": "smr.1", "name": "Campionato Sammarinese", "short": "Campionato Sammarinese", "lid": 404}, {"code": "wal.1", "name": "Cymru Premier", "short": "Cymru Premier", "lid": 110}, {"code": "bra.1", "name": "Brasileirão Série A", "short": "Brasileirão", "lid": 71}, {"code": "bra.2", "name": "Brasileirão Série B", "short": "Série B BR", "lid": 72}, {"code": "arg.1", "name": "Liga Profesional", "short": "Liga Profesional", "lid": 128}, {"code": "arg.2", "name": "Primera Nacional", "short": "Primera Nacional", "lid": 129}, {"code": "usa.1", "name": "Major League Soccer", "short": "MLS", "lid": 253}, {"code": "usa.2", "name": "USL Championship", "short": "USL Championship", "lid": 255}, {"code": "mex.1", "name": "Liga MX", "short": "Liga MX", "lid": 262}, {"code": "mex.2", "name": "Liga de Expansión MX", "short": "Liga de Expansión", "lid": 263}, {"code": "col.1", "name": "Primera A", "short": "Primera A", "lid": 239}, {"code": "uru.1", "name": "Primera División Uruguay", "short": "Primera Uruguay", "lid": 268}, {"code": "ind.1", "name": "Indian Super League", "short": "ISL", "lid": 323}, {"code": "ksa.1", "name": "Saudi Pro League", "short": "Saudi Pro League", "lid": 307}, {"code": "jpn.1", "name": "J1 League", "short": "J1 League", "lid": 98}, {"code": "jpn.2", "name": "J2 League", "short": "J2 League", "lid": 99}, {"code": "eng.fa", "name": "FA Cup", "short": "FA Cup", "lid": 45}, {"code": "eng.league_cup", "name": "EFL Cup", "short": "EFL Cup", "lid": 48}, {"code": "esp.copa_del_rey", "name": "Copa del Rey", "short": "Copa del Rey", "lid": 143}, {"code": "ger.dfb_pokal", "name": "DFB-Pokal", "short": "DFB-Pokal", "lid": 81}, {"code": "ita.coppa_italia", "name": "Coppa Italia", "short": "Coppa Italia", "lid": 137}, {"code": "fra.coupe_de_france", "name": "Coupe de France", "short": "Coupe de France", "lid": 66}, {"code": "ned.knvb_beker", "name": "KNVB Beker", "short": "KNVB Beker", "lid": 90}, {"code": "por.taca_de_portugal", "name": "Taça de Portugal", "short": "Taça de Portugal", "lid": 96}, {"code": "por.taca_da_liga", "name": "Taça da Liga", "short": "Taça da Liga", "lid": 97}, {"code": "bel.belgian_cup", "name": "Belgian Cup", "short": "Belgian Cup", "lid": 147}, {"code": "tur.turkish_cup", "name": "Turkish Cup", "short": "Turkish Cup", "lid": 206}, {"code": "gre.greek_cup", "name": "Greek Cup", "short": "Greek Cup", "lid": 199}, {"code": "cze.czech_cup", "name": "Czech Cup", "short": "Czech Cup", "lid": 347}, {"code": "nor.norwegian_cup", "name": "Norwegian Cup", "short": "Norwegian Cup", "lid": 105}, {"code": "pol.polish_cup", "name": "Polish Cup", "short": "Polish Cup", "lid": 108}, {"code": "den.danish_cup", "name": "Danish Cup", "short": "Danish Cup", "lid": 121}, {"code": "aut.austrian_cup", "name": "ÖFB-Cup", "short": "ÖFB-Cup", "lid": 220}, {"code": "sui.swiss_cup", "name": "Swiss Cup", "short": "Swiss Cup", "lid": 209}, {"code": "sco.scottish_cup", "name": "Scottish Cup", "short": "Scottish Cup", "lid": 181}, {"code": "sco.league_cup", "name": "Scottish League Cup", "short": "Scottish League Cup", "lid": 185}, {"code": "swe.svenska_cupen", "name": "Svenska Cupen", "short": "Svenska Cupen", "lid": 115}, {"code": "isr.state_cup", "name": "Israel State Cup", "short": "Israel State Cup", "lid": 384}, {"code": "cyp.cypriot_cup", "name": "Cypriot Cup", "short": "Cypriot Cup", "lid": 321}, {"code": "cro.croatian_cup", "name": "Croatian Cup", "short": "Croatian Cup", "lid": 212}, {"code": "srb.serbian_cup", "name": "Serbian Cup", "short": "Serbian Cup", "lid": 732}, {"code": "hun.magyar_kupa", "name": "Magyar Kupa", "short": "Magyar Kupa", "lid": 273}, {"code": "ukr.ukrainian_cup", "name": "Ukrainian Cup", "short": "Ukrainian Cup", "lid": 335}, {"code": "svn.slovenian_cup", "name": "Slovenian Cup", "short": "Slovenian Cup", "lid": 375}, {"code": "svk.slovak_cup", "name": "Slovak Cup", "short": "Slovak Cup", "lid": 680}, {"code": "rou.cupa_romaniei", "name": "Cupa României", "short": "Cupa României", "lid": 285}, {"code": "aze.azerbaijan_cup", "name": "Azerbaijan Cup", "short": "Azerbaijan Cup", "lid": 420}, {"code": "bul.bulgarian_cup", "name": "Bulgarian Cup", "short": "Bulgarian Cup", "lid": 174}, {"code": "kaz.kazakhstan_cup", "name": "Kazakhstan Cup", "short": "Kazakhstan Cup", "lid": 498}, {"code": "bih.bosnian_cup", "name": "Bosnian Cup", "short": "Bosnian Cup", "lid": 314}, {"code": "arm.armenian_cup", "name": "Armenian Cup", "short": "Armenian Cup", "lid": 709}, {"code": "lva.latvian_cup", "name": "Latvian Cup", "short": "Latvian Cup", "lid": 658}, {"code": "alb.albanian_cup", "name": "Albanian Cup", "short": "Albanian Cup", "lid": 707}, {"code": "ltu.lithuanian_cup", "name": "Lithuanian Cup", "short": "Lithuanian Cup", "lid": 661}, {"code": "fin.finnish_cup", "name": "Finnish Cup", "short": "Finnish Cup", "lid": 246}, {"code": "geo.david_kipiani_cup", "name": "David Kipiani Cup", "short": "David Kipiani Cup", "lid": 672}, {"code": "and.copa_constitucio", "name": "Copa Constitució", "short": "Copa Constitució", "lid": 655}, {"code": "blr.belarusian_cup", "name": "Belarusian Cup", "short": "Belarusian Cup", "lid": 486}, {"code": "est.estonian_cup", "name": "Estonian Cup", "short": "Estonian Cup", "lid": 657}, {"code": "fro.logmanssteypid", "name": "Løgmanssteypið", "short": "Løgmanssteypið", "lid": 491}, {"code": "isl.icelandic_cup", "name": "Icelandic Cup", "short": "Icelandic Cup", "lid": 167}, {"code": "irl.fai_cup", "name": "FAI Cup", "short": "FAI Cup", "lid": 359}, {"code": "kos.kosovar_cup", "name": "Kosovar Cup", "short": "Kosovar Cup", "lid": 665}, {"code": "lux.luxembourg_cup", "name": "Luxembourg Cup", "short": "Luxembourg Cup", "lid": 721}, {"code": "mkd.macedonian_cup", "name": "Macedonian Cup", "short": "Macedonian Cup", "lid": 756}, {"code": "mlt.fa_trophy", "name": "Maltese FA Trophy", "short": "Maltese FA Trophy", "lid": 821}, {"code": "mda.moldovan_cup", "name": "Moldovan Cup", "short": "Moldovan Cup", "lid": 674}, {"code": "mne.montenegrin_cup", "name": "Montenegrin Cup", "short": "Montenegrin Cup", "lid": 723}, {"code": "nir.irish_cup", "name": "Irish Cup", "short": "Irish Cup", "lid": 757}, {"code": "nir.league_cup", "name": "Northern Irish League Cup", "short": "NI League Cup", "lid": 559}, {"code": "smr.coppa_titano", "name": "Coppa Titano", "short": "Coppa Titano", "lid": 729}, {"code": "wal.welsh_cup", "name": "Welsh Cup", "short": "Welsh Cup", "lid": 112}, {"code": "bra.copa_do_brasil", "name": "Copa do Brasil", "short": "Copa do Brasil", "lid": 73}, {"code": "arg.copa_argentina", "name": "Copa Argentina", "short": "Copa Argentina", "lid": 130}, {"code": "usa.open_cup", "name": "US Open Cup", "short": "US Open Cup", "lid": 257}, {"code": "col.copa_colombia", "name": "Copa Colombia", "short": "Copa Colombia", "lid": 241}, {"code": "uru.copa_uruguay", "name": "Copa Uruguay", "short": "Copa Uruguay", "lid": 930}, {"code": "ksa.kings_cup", "name": "King's Cup", "short": "King's Cup", "lid": 504}, {"code": "jpn.emperors_cup", "name": "Emperor's Cup", "short": "Emperor's Cup", "lid": 102}, {"code": "jpn.league_cup", "name": "J.League Cup", "short": "J.League Cup", "lid": 101}, {"code": "uefa.champions", "name": "Champions League", "short": "Champions League", "lid": 2}, {"code": "uefa.europa", "name": "Europa League", "short": "Europa League", "lid": 3}, {"code": "uefa.europa.conf", "name": "Conference League", "short": "Conference League", "lid": 848}, {"code": "conmebol.libertadores", "name": "Copa Libertadores", "short": "Libertadores", "lid": 13}, {"code": "conmebol.sudamericana", "name": "Copa Sudamericana", "short": "Sudamericana", "lid": 11}];
const CBY = Object.fromEntries(COMPS.map(c => [c.code, c]));
const lgOf = x => { const s = new Set(); (x.tags || []).forEach(t => { if (t.t === "comp" && t.code) s.add(t.code); if (t.t === "club" && t.lg) s.add(t.lg); }); (x.lgs || []).forEach(c => s.add(c)); return s; };
// every club and player a story talks about: its own tags first, then the others named in the text (xc, xp: player_news.py), the opponent and the people
const clubsOf = x => { const m = new Map(); (x.tags || []).forEach(t => { if (t.t === "club" && t.id) m.set(Number(t.id), t.n); }); [...(x.vs ? [x.vs] : []), ...(x.xc || [])].forEach(c => { if (c[0] && !m.has(Number(c[0]))) m.set(Number(c[0]), c[1]); }); return m; };
const playersOf = x => { const m = new Map(); [...(x.pl || PEOPLE[x.slug] || []), ...(x.xp || [])].forEach(p => { if (p[0] && !m.has(Number(p[0]))) m.set(Number(p[0]), p[1]); }); return m; };
const usedLeagues = () => { const s = new Set(); [NEWS, ST, PART].forEach(L => L.forEach(x => lgOf(x).forEach(c => s.add(c)))); return COMPS.filter(c => s.has(c.code)); };

/* ---------- our news pages ---------- */
const DESKS = [{"id": "premier-league", "n": "Overplay Premier League", "s": "Premier League", "flag": "gb-eng", "c": ["eng.1", "eng.fa", "eng.league_cup"], "d": "Every Premier League match, the FA Cup and the EFL Cup."}, {"id": "spain", "n": "Overplay Spain", "s": "Spain", "flag": "es", "c": ["esp.1", "esp.2", "esp.3.1", "esp.3.2", "esp.copa_del_rey"], "d": "LaLiga, LaLiga Hypermotion and the Copa del Rey."}, {"id": "europe", "n": "Overplay Europe", "s": "Europe", "icon": "stars", "c": ["uefa.champions", "uefa.europa", "uefa.europa.conf"], "d": "The Champions League, Europa League and Conference League, and leagues across the continent."}, {"id": "italy", "n": "Overplay Italy", "s": "Italy", "flag": "it", "c": ["ita.1", "ita.2", "ita.3.1", "ita.3.2", "ita.3.3", "ita.coppa_italia"], "d": "Serie A, Serie B and the Coppa Italia."}, {"id": "germany", "n": "Overplay Germany", "s": "Germany", "flag": "de", "c": ["ger.1", "ger.2", "ger.3", "ger.dfb_pokal"], "d": "The Bundesliga, the 2. Bundesliga and the DFB-Pokal."}, {"id": "france", "n": "Overplay France", "s": "France", "flag": "fr", "c": ["fra.1", "fra.2", "fra.coupe_de_france"], "d": "Ligue 1, Ligue 2 and the Coupe de France."}, {"id": "latam", "n": "Overplay LATAM", "s": "LATAM", "icon": "south", "c": ["bra.1", "bra.2", "bra.copa_do_brasil", "arg.1", "arg.2", "arg.copa_argentina", "mex.1", "mex.2", "col.1", "col.copa_colombia", "uru.1", "uru.copa_uruguay", "conmebol.libertadores", "conmebol.sudamericana"], "d": "Brazil, Argentina, Mexico, Colombia and Uruguay, the Libertadores and the Sudamericana."}, {"id": "mls", "n": "Overplay MLS", "s": "MLS", "flag": "us", "c": ["usa.1", "usa.2", "usa.open_cup"], "d": "Major League Soccer, the USL Championship and the US Open Cup."}, {"id": "transfers", "n": "Overplay Transfers", "s": "Transfers", "icon": "swap", "c": [], "d": "Signings, loans, renewals and rumours. A rumour is always labelled as one."}, {"id": "stats", "n": "Overplay Stats", "s": "Stats", "icon": "bars", "c": [], "d": "Rankings, ratings, scoring races and seasons in numbers."}, {"id": "women", "n": "Overplay Women", "s": "Women", "icon": "women", "c": [], "d": "The WSL, the NWSL, Liga F and the Women's Champions League."}, {"id": "netherlands", "n": "Overplay Netherlands", "s": "Netherlands", "flag": "nl", "c": ["ned.1", "ned.2", "ned.knvb_beker"], "d": "The Eredivisie, the Eerste Divisie and the KNVB Beker."}, {"id": "portugal", "n": "Overplay Portugal", "s": "Portugal", "flag": "pt", "c": ["por.1", "por.2", "por.taca_de_portugal", "por.taca_da_liga"], "d": "Liga Portugal and the Portuguese cups."}, {"id": "efl", "n": "Overplay EFL", "s": "EFL", "flag": "gb-eng", "c": ["eng.2", "eng.3", "eng.4", "eng.5", "eng.league_cup"], "d": "The Championship, League One, League Two and the National League."}, {"id": "scotland", "n": "Overplay Scotland", "s": "Scotland", "flag": "gb-sct", "c": ["sco.1", "sco.2", "sco.3", "sco.scottish_cup", "sco.league_cup"], "d": "The Premiership, the Championship and the Scottish cups."}, {"id": "turkey", "n": "Overplay Türkiye", "s": "Türkiye", "flag": "tr", "c": ["tur.1", "tur.2", "tur.turkish_cup"], "d": "The Süper Lig, the TFF 1. Lig and the Turkish Cup."}, {"id": "belgium", "n": "Overplay Belgium", "s": "Belgium", "flag": "be", "c": ["bel.1", "bel.2", "bel.belgian_cup"], "d": "The Pro League, the Challenger Pro League and the Belgian Cup."}, {"id": "asia", "n": "Overplay Asia", "s": "Asia", "icon": "globe", "c": ["ksa.1", "ksa.kings_cup", "jpn.1", "jpn.2", "jpn.emperors_cup", "jpn.league_cup", "ind.1"], "d": "The Saudi Pro League, the J1 League and the Indian Super League."}, {"id": "international", "n": "Overplay International", "s": "International", "icon": "globe", "c": [], "d": "National teams, FIFA and the game around the world."}], DBY = Object.fromEntries(DESKS.map(d => [d.id, d])), DC = {}, DN = {};   // DC: stories per page, DN: newsroom story -> pages
const COMPD = {}; DESKS.forEach(d => d.c.forEach(c => { if (!COMPD[c]) COMPD[c] = d.id; }));
const desksOf = it => { if (it.k === "s") return it.x.dk; if (it.k === "d") return ["stats"]; if (it.k === "p") return it.x.dk || []; if (DN[it.x.slug]) return DN[it.x.slug]; const c = [...lgOf(it.x)].find(c => COMPD[c]); return [...(/^(Transfer|Rumour)$/.test(it.x.tag) ? ["transfers"] : []), c ? COMPD[c] : "international"]; };
const SIGN = {
  stars: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + [...Array(10)].map((_, i) => { const a = i * Math.PI / 5; return `<circle cx="${(12 + 8.2 * Math.sin(a)).toFixed(1)}" cy="${(12 - 8.2 * Math.cos(a)).toFixed(1)}" r="1.7"/>`; }).join("") + "</svg>",
  south: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9.2 2.6c2-.6 3.700.2 5 1.200 1.400 1 3.700 1.500 4.600 2.900.8 1.300-.1 2.500-.6 3.700-.6 1.600-.3 2.600-1.700 3.700-1 .8-2.200 1-2.800 2.200-.5 1-.9 1.500-1.300 2.500-.4 1.100.3 2.400-.9 2.800-1.300.4-2-1.700-2.200-2.900-.4-2.400.2-4.700-.6-6.700C8 10.200 6.100 9.600 5.800 7.400 5.500 5.400 7.300 3.200 9.200 2.600z"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8.800"/><path d="M3.200 12h17.600M12 3.200c5 5 5 12.600 0 17.600-5-5-5-12.600 0-17.600z"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.500h15M15 4.500l4 4-4 4M20 15.500H5M9 11.500l-4 4 4 4"/></svg>',
  women: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.500" r="5.200"/><path d="M12 13.700v7.300M8.600 17.600h6.800"/></svg>',
  bars: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.600" stroke-linecap="round" aria-hidden="true"><path d="M5.500 19v-5M12 19V5M18.500 19v-9"/></svg>'
};
const deskAv = (d, v) => `<span class="xv"${v ? ` style="--v:${v}px"` : ""}><span class="xav o">${OPF}</span>${d ? `<i class="fg ${d.icon || ""}">${d.flag ? `<img src="flags/${d.flag}.png" alt="">` : SIGN[d.icon] || ""}</i>` : ""}</span>`;
const pagesIFollow = () => { const f = F(); return f && f.pages ? f.pages().map(i => DBY[i]).filter(Boolean) : []; };
function srcList(a) {
  const L = ((a.sections.find(s => s.src) || {}).src || []).filter(x => Array.isArray(x) && /^https:\/\/[^\s"'<>]+$/.test(String(x[1])));
  return L.map(([d, u]) => `<a href="${esc(u)}" target="_blank" rel="nofollow noopener">${esc(d)}</a>`).join(", ");
}

/* ---------- icons ---------- */
const ic = (d, x = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${x}>${d}</svg>`;
const I = {
  home: ic('<path class="f" d="M4 10.4 12 3.6l8 6.8V20a.8.8 0 0 1-.8.8h-4.4v-6H9.2v6H4.8A.8.8 0 0 1 4 20z"/>'),
  news: ic('<path class="f" d="M4 5.2h12.4V19a1.8 1.8 0 0 0 1.8 1.8H5.8A1.8 1.8 0 0 1 4 19z"/><path d="M16.4 9.4H20V19a1.8 1.8 0 0 1-1.8 1.8M7 9h6.4M7 12.6h6.4M7 16.2h4"/>').replace('class="f" ', ""),
  data: ic('<path d="M5 20v-7M12 20V4.5M19 20v-10.500"/>', ' style="stroke-width:2.6"'),
  art: ic('<path d="M12 6.400C10.200 5 7.600 4.500 3.600 4.600v13.600c4-.1 6.600.4 8.400 1.800 1.800-1.400 4.400-1.900 8.400-1.800V4.600c-4-.1-6.600.4-8.400 1.800zM12 6.400V20"/>'),
  save: ic('<path class="f" d="M6 4.200h12v16.300l-6-4.600-6 4.600z"/>'),
  find: ic('<circle cx="10.800" cy="10.800" r="6.800"/><path d="M20.400 20.400l-4.700-4.700"/>'),
  pages: ic('<circle class="f" cx="8" cy="8.300" r="4.300"/><circle cx="17.300" cy="7" r="2.900"/><circle cx="16.500" cy="16.500" r="4"/><circle cx="7" cy="17.700" r="2.500"/>'),
  ball: ic('<circle cx="12" cy="12" r="8.700"/><path d="M12 8.200l3.600 2.600-1.400 4.200H9.800l-1.400-4.200zM12 3.300v4.900M20.300 9.700l-4.700 1.100M17.200 19l-3-4M6.800 19l3-4M3.700 9.700l4.700 1.100"/>'),
  plus: ic('<path d="M12 5v14M5 12h14"/>', ' style="stroke-width:2.200"'),
  more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.900"/><circle cx="12" cy="12" r="1.900"/><circle cx="19" cy="12" r="1.900"/></svg>',
  share: ic('<path d="M12 15V3.800M7.700 7.800 12 3.500l4.300 4.300M4.500 13v5.700a1.800 1.800 0 0 0 1.800 1.800h11.400a1.800 1.800 0 0 0 1.800-1.800V13"/>'),
  back: ic('<path d="M20 12H4.500M11 5l-7 7 7 7"/>', ' style="stroke-width:2.200"'),
  clock: ic('<circle cx="12" cy="12" r="8.500"/><path d="M12 7.300V12l3 2"/>'),
  flag: ic('<path d="M5 21V4h13l-2.500 4.300L18 12.600H5"/>'),
  link: ic('<path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>'),
  star: ic('<path d="M12 3.600l2.550 5.170 5.700.830-4.130 4.020.980 5.680L12 16.620 6.900 19.300l.980-5.680L3.750 9.600l5.700-.830z"/>'),
  x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.2 2.3h3.3l-7.2 8.3 8.500 11.200h-6.600l-5.200-6.800-6 6.800H1.700l7.700-8.800L1.300 2.300H8l4.700 6.200zm-1.100 17.500h1.800L7.100 4.100h-2z"/></svg>',
  wa: ic('<path d="M3.500 20.500l1.300-4.200A8.500 8.500 0 1 1 8 19.400z"/>'),
  tick: '<svg class="tk" viewBox="0 0 22 22" aria-label="Verified" role="img"><path fill="currentColor" d="M20.400 11c0-1.400-.8-2.600-1.900-3.200.4-1.300.1-2.700-.8-3.600-1-1-2.400-1.200-3.600-.8C13.600 2.300 12.400 1.500 11 1.500S8.400 2.300 7.900 3.400c-1.200-.4-2.600-.2-3.600.8-.9.9-1.200 2.300-.8 3.600C2.400 8.400 1.600 9.600 1.600 11s.8 2.600 1.900 3.200c-.4 1.300-.1 2.700.8 3.600 1 1 2.400 1.200 3.600.8.500 1.100 1.700 1.900 3.100 1.900s2.600-.8 3.100-1.900c1.200.4 2.600.2 3.600-.8.900-.9 1.200-2.300.8-3.600 1.100-.6 1.900-1.800 1.900-3.200z"/><path fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M7.300 11.200l2.500 2.500 4.900-5"/></svg>'
};

/* ---------- where everything lives ---------- */
const TABS = {
  home: [["all", "For you"], ["following", "Following"]],
  news: [["news", "All"], ["results", "Results"], ["previews", "Previews"], ["transfers", "Transfers"], ["teamnews", "Team news"]],
  data: [["overplay", "All"], ["ratings", "Ratings"], ["stats", "Stats"], ["tables", "Tables"]],
  articles: [["articles", "All"], ["partners", "Partners"], ["reviews", "Reviews"], ["analysis", "Analysis"]], saved: [["saved", "Saved"]], explore: [["explore", "News pages"]]
};
const GROUP = Object.fromEntries(Object.entries(TABS).flatMap(([g, t]) => t.map(([k]) => [k, g])));
const MENU = [["home", "all", "Home", I.home], ["news", "news", "News", I.news], ["articles", "articles", "Articles", I.art], ["data", "overplay", "Stats", I.data], ["saved", "saved", "Saved", I.save], ["explore", "explore", "News pages", I.pages, 1]];
const NTAG = { results: ["Result", "Match report"], previews: ["Preview"], transfers: ["Transfer", "Rumour"], teamnews: ["Injury", "Sanction", "Coach"] };
const fhref = k => k === "all" ? "blog" : "blog#f=" + k;
const hrefOf = it => it.x.u ? "story/" + it.x.u : "blog#" + it.key;   // the address of a post
const F = () => window.OPFOLLOW, FO = () => window["OP" + "Face"];

/* ---------- one list for everything we publish ---------- */
const isoTime = d => Date.parse(d + "T12:00:00");
const N = x => ({ k: "n", key: "a=" + x.slug, x, t: x.ts || isoTime(x.date), exact: !!x.ts });
const P = x => ({ k: "p", key: "c=" + x.id, x, t: x.ts || isoTime(x.date) });
const D = x => ({ k: "d", key: "a=" + x.slug, x, t: isoTime(x.date) });
const R = x => ({ k: "s", key: "a=" + x.slug, x, t: x.ts, exact: true });
const newest = L => L.sort((a, b) => b.t - a.t || !!a.x.pn - !!b.x.pn);   // the match report first, then the players of that match
// one short story per player and match (stories_players.py). The big ones are in ST like everything else; the long list is only loaded when somebody wants it
let PST = [], PLP = null, PLD = false;
const loadPl = () => PLP || (PLP = J("data/pstories.json", { st: [] }).then(d => { PST = d.st || []; PLD = true; }));
const withPl = () => newest([...everything(), ...PST.map(R)]);
const stories = () => ST.filter(x => x.tag !== "Preview" || x.sc[6] * 1000 > Date.now()).map(R);   // a preview goes when the match starts
const newsAll = () => newest([...NEWS.map(N), ...stories().filter(it => it.x.tag === "Match report" || it.x.tag === "Preview" || it.x.pn), ...PART.filter(p => p.translated_from).map(P)]);
const everything = () => newest([...NEWS.map(N), ...stories(), ...PART.map(P)]);
const PEOPLE = {};
// what somebody follows that this story is about: a news page, a club, a league or a player
const mineOf = it => {
  const f = F(); if (!f || !f.signedIn()) return null;
  const T = it.x.tags || [], cl = f.list(), co = f.comps(), pl = f.players ? f.players() : [], pg = f.pages ? f.pages() : [];
  const c = T.find(t => t.t === "club" && cl.includes(Number(t.id))); if (c) return { n: c.n, w: 46 };
  const p = pl.length && (it.x.pl || PEOPLE[it.x.slug] || []).find(p => pl.includes(Number(p[0]))); if (p) return { n: p[1], w: 40 };
  const c2 = cl.length && [...clubsOf(it.x)].find(([i]) => cl.includes(i)); if (c2) return { n: c2[1], w: 28 };   // it talks about the club, but is about another one
  const p2 = pl.length && [...playersOf(it.x)].find(([i]) => pl.includes(i)); if (p2) return { n: p2[1], w: 28 };
  const k = T.find(t => t.t === "comp" && co.includes(t.code)); if (k) return { n: k.n, w: 26 };
  const d = desksOf(it).find(d => pg.includes(d)); return d ? { n: DBY[d].n, w: 30, page: d } : null;
};
// one feed out of everything: a fixed rhythm of news, match reports, articles and stats, the freshest and most important of each,
// and never the same page or club again and again
const isRep = x => !!x.translated_from && /\d-\d|\b(lose|beat|defeat|sweep past)\b/.test(x.title);   // a translated partner article about one match
const sort1 = it => it.x.pn ? "player" : it.k === "n" ? "news" : it.k === "p" ? "partner" : it.k === "d" ? "data" : { "Match report": "report", Preview: "preview", "On a run": "data", Stats: "data", Ratings: "data", Feature: "read" }[it.x.tag] || "review";
// how big the stage is, 16 to 100 per competition (stories_data.py). For you leans a little to the bigger leagues; what you follow comes first
// whatever its size, and a small club beating a big one (x.up) is for everybody
let REACH = {}, CW = {}; const reach = c => REACH[c] ?? (/\.1$/.test(c) ? 24 : 16), stage = it => { const L = [...lgOf(it.x)]; return L.length ? Math.max(...L.map(reach)) : 62; };
const UPH = 120, isUp = it => !!it.x.up && Date.now() - it.t < UPH * 36e5, sortFY = it => isUp(it) ? "up" : sort1(it), pairOf = x => (x.tags || []).filter(t => t.t === "club").slice(0, 2).map(t => t.id).sort().join("-");
const worth = (it, m, UP) => { const s = stage(it); let v = isUp(it) ? it.x.imp + 20 : it.k === "s" ? it.x.long ? it.x.imp : it.x.imp + (100 - s) * .2 : it.k === "d" ? 100 : 100 - (100 - s) * .35; if (it.k === "n" && UP.has(pairOf(it.x))) v += 25; return m ? Math.max(v, 100) + m.w : v; };
// articles from other publishers have their own places in the feed (founder, 26 Dec: "i havent see any of them in the blog for a long time"); their age counts from the day we published them
const AGE = { news: .9, report: .8, player: .8, preview: .5, partner: .3, read: .06, review: .3, data: .25 }, RHYTHM = ["news", "report", "partner", "up", "news", "player", "read", "news", "partner", "data", "news", "preview", "up", "partner", "review", "news", "report", "player", "news", "partner", "data", "read", "news", "report"];
const born = it => it.k === "p" && it.x.added ? Math.max(it.t, Date.parse(it.x.added) || 0) : it.t;
function mix(L, rhythm = RHYTHM, kind = sort1) {
  const now = Date.now(), Q1 = {}, out = [], last = [], UP = new Set(ST.filter(x => x.up).map(pairOf)); let left = L.length, turn = 0;
  L.forEach(it => { const m = mineOf(it), h = Math.max(0, (now - born(it)) / 36e5); (Q1[kind(it)] ||= []).push({ it, m, d: desksOf(it)[0] || it.x.publisher || "", c: (it.x.tags || []).filter(t => t.t === "club").map(t => t.id), s: worth(it, m, UP) - Math.min(90, h * (isUp(it) ? .5 : AGE[sort1(it)])) }); });
  Object.values(Q1).forEach(q => q.sort((a, b) => b.s - a.s));
  const kinds = Object.keys(Q1), R1 = rhythm || kinds;
  while (left) {
    let k = R1[turn++ % R1.length]; if (!Q1[k] || !Q1[k].length) { if (turn % R1.length || kinds.some(k => R1.includes(k) && Q1[k].length)) continue; k = kinds.find(k => Q1[k].length); }
    const W = Q1[k], n = Math.min(W.length, 60); let bi = 0, bv = -1e9;
    for (let i = 0; i < n; i++) { const w = W[i]; let v = w.s; if (v < bv) break; last.forEach((p, j) => { if (p.d === w.d) v -= ([30, 18, 9, 5][j] || 0) * (w.m ? .4 : 1); if (w.c.some(c => p.c.includes(c))) v -= w.m ? 30 : 45; }); if (v > bv) bv = v, bi = i; }
    const [w] = W.splice(bi, 1); left--; last.unshift(w); last.length = Math.min(last.length, 9); out.push(w.m && !w.m.page ? { ...w.it, why: w.m.n } : w.it);
  }
  return out;
}
let FY = null;
const forYou = () => FY || (FY = mix([...everything(), ...OFF.filter(a => a.slug !== "top-rated-players").map(D)], RHYTHM, sortFY));   // worked out once; again when somebody follows something
const isLong = it => it.k === "p" || it.k === "s" && !!it.x.long;
const PARTS = { news: ["News", it => it.k === "n"], reports: ["Match reports", it => it.x.tag === "Match report" || it.x.tag === "Result"], articles: ["Articles", it => isLong(it) || it.k === "d" || it.k === "s" && !it.x.sc] };
const ofDesk = d => newest([...everything(), ...PST.map(R), ...(d === "stats" ? OFF.map(D) : [])].filter(it => desksOf(it).includes(d)));
// News and the country pages go by the clock: an article from another publisher that we put online in the last ten days takes the third place, the eighth, and so on
const weave = L => {
  const isNew = it => it.k === "p" && it.x.added && Date.now() - born(it) < 864e6, A = L.filter(isNew), B = L.filter(it => !isNew(it));
  A.forEach((it, i) => B.splice(2 + i * 5, 0, it)); return B;
};
function listFor(k) {
  if (DESK) { const L = ofDesk(DESK); return PARTS[PART1] ? L.filter(PARTS[PART1][1]) : PART1 ? L.filter(it => lgOf(it.x).has(PART1)) : weave(L); }
  if (WHO) { const is = it => (WHO.k === "club" ? clubsOf : playersOf)(it.x).has(WHO.id); return [...withPl().filter(is), ...OFF.map(D).filter(is)]; }   // the rankings of this morning after the news
  if (LG) return withPl().filter(it => lgOf(it.x).has(LG));
  if (k === "all") return forYou();
  if (k === "following") return withPl().map(it => { const m = mineOf(it); return m ? m.page ? it : { ...it, why: m.n } : null; }).filter(Boolean);
  if (k === "news") return weave(newsAll().filter(it => it.k !== "s" || it.x.imp >= 48));
  if (NTAG[k]) return newsAll().filter(it => it.k === "p" ? k === "results" && isRep(it.x) : NTAG[k].includes(it.x.tag));
  if (k === "overplay") return [...OFF.map(D), ...mix(stories().filter(it => sort1(it) === "data"), null)];
  if (GROUP[k] === "data") { const t = { ratings: ["Ratings"], stats: ["Stats", "On a run"], tables: ["Tables"] }[k]; return [...OFF.filter(a => t.includes(a.tag)).map(D), ...stories().filter(it => t.includes(it.x.tag))]; }
  if (k === "partners") return newest(PART.map(P));
  if (GROUP[k] === "articles") return mix(everything().filter(isLong).filter(it => k === "articles" || (k === "analysis") === (it.k === "p" || it.x.tag === "Feature")), k === "articles" ? ["partner", "read", "review"] : null);
  if (k === "saved") { const all = new Map([...withPl(), ...OFF.map(D)].map(x => [x.key, x])); return saved().map(k => all.get(k)).filter(Boolean); }
  return [];
}

/* ---------- saved posts: kept on this device ---------- */
const saved = () => { try { const a = JSON.parse(localStorage.getItem("op.saved") || "[]"); return Array.isArray(a) ? a.filter(x => typeof x === "string") : []; } catch (e) { return []; } };
function toggleSave(key) {
  const L = saved(), i = L.indexOf(key); i < 0 ? L.unshift(key) : L.splice(i, 1);
  try { localStorage.setItem("op.saved", JSON.stringify(L.slice(0, 200))); } catch (e) { toast("This browser doesn't let us save"); return i >= 0; }
  toast(i < 0 ? "Saved on this device" : "Removed from Saved"); return i < 0;
}

/* ---------- small pieces ---------- */
const when = it => {
  const d = new Date(it.t), s = (Date.now() - it.t) / 1000, full = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + (it.exact ? ", " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "");
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
  const t = it.k === "d" && isoDay(d) === isoDay(new Date()) ? "Today" : !it.exact || s > 864e2 ? day : s < 3600 ? Math.max(1, Math.round(s / 60)) + "m" : Math.round(s / 3600) + "h";
  return `<time datetime="${d.toISOString()}" title="${esc(full)}">${t}</time>`;
};
const OPF = '<img src="opf.png" alt="" width="300" height="96">';
const initials = n => esc(String(n || "?").replace(/^The /, "").split(/\s+/).map(w => w[0]).join("").slice(0, 2));
const ours = it => it.k !== "p";
const pageOf = it => DBY[DESK && VIEW === "feed" && !Q && desksOf(it).includes(DESK) ? DESK : desksOf(it)[0]];
const avOf = it => ours(it) ? `<a class="avl" href="blog#d=${(pageOf(it) || {}).id || "international"}" tabindex="-1" aria-hidden="true">${deskAv(pageOf(it))}</a>` : `<span class="xav p">${initials(it.x.publisher)}</span>`;
const nameOf = it => ours(it) ? (pageOf(it) || { n: "Overplay News" }).n : it.x.publisher;
const nameRow = it => ours(it) && pageOf(it) ? `<b><a href="blog#d=${pageOf(it).id}">${esc(nameOf(it))}</a></b>${I.tick}` : `<b>${esc(nameOf(it))}</b>`;
const kindOf = it => it.k === "p" ? (isRep(it.x) ? "Match report" : it.x.translated_from ? "Article" : "Analysis") : it.x.tag || "News";
const byRow = it => `<div class="xby">${nameRow(it)}${kindOf(it) === "Rumour" ? '<span class="r">Rumour</span>' : it.x.up ? '<span class="r u">Upset</span>' : `<span class="m kd">${esc(kindOf(it))} ·</span>`}<span class="m">${when(it)}</span><button class="xmo" data-more aria-label="More options">${I.more}</button></div>`;
const small = src => src.replace(/\/(1280|1920)px-/, "/960px-");
const photo = (ph, href, eager) => { const img = `<img src="${esc(small(ph.src))}" data-full="${esc(ph.src)}" alt="" loading="${eager ? "eager" : "lazy"}" decoding="async"${phPos(ph)} onerror="this.onerror=null;this.src=this.dataset.full">`; return href ? `<a class="xph" href="${href}" tabindex="-1" aria-hidden="true">${img}</a>` : `<div class="xph">${img}</div>`; };
const tagRow = (x, all) => {   // the clubs, players and leagues of a story; a tap shows everything about that club or player. Under an opened story all of them, in the feed the first ones
  const own = (x.tags || []).filter(t => t.t !== "club"), C = [...clubsOf(x)], P = [...playersOf(x)], c = C.slice(0, all ? 12 : 3), p = P.slice(0, all ? 12 : 3);
  return c.length || p.length || own.length ? `<div class="xtg">${c.map(([i, n]) => `<a href="blog#club=${i}"><img src="crests/${i}.png" alt="" loading="lazy" onerror="this.remove()">${esc(n)}</a>`).join("")}${p.map(([i, n]) => `<a class="n" href="blog#player=${i}">${esc(n)}</a>`).join("")}${own.slice(0, 2).map(t => t.code ? `<a class="n" href="competition?c=${encodeURIComponent(t.code)}">${esc(t.n)}</a>` : `<span class="n">${esc(t.n)}</span>`).join("")}</div>` : "";
};
// a match in one card: the ground (when we hold a free photo of it), the score or the kick-off, and who scored
const gphoto = x => okPhoto(x.photo) ? x.photo : null;
function matchCard(x, eager) {
  const [h, hi, a, ai, hg, ag, p1, p2, pw] = x.sc, ph = gphoto(x), pre = hg === null, tm = (n, i, c) => `<span class="tm ${c}">${c === "h" ? `<span>${esc(n)}</span>${crestImg(i)}` : `${crestImg(i)}<span>${esc(n)}</span>`}</span>`;
  const d = pre ? new Date(p1 * 1000) : null, mid = pre ? `<span class="rs k">${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}<small>${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</small></span>` : `<span class="rs">${Number(hg)}<i>–</i>${Number(ag)}${p1 != null ? `<small>${pw ? `${p2}–${p1}` : `${p1}–${p2}`} on penalties</small>` : ""}</span>`;
  const by = s => { const m = new Map(); (x.gl || []).forEach(([t, n, min]) => { if (t !== s) return; const pen = / \((pen|og)\)$/.exec(n), k = pen ? n.slice(0, pen.index) : n; m.set(k, [...(m.get(k) || []), min + "'" + (pen ? ` (${pen[1]})` : "")]); }); const L = [...m]; return L.slice(0, 5).map(([n, t]) => `<li>${esc(n)} ${esc(t.join(", "))}</li>`).join("") + (L.length > 5 ? `<li>and ${L.length - 5} more</li>` : ""); };
  return `<div class="xbox xsc">${ph ? `<img class="gr" src="${esc(small(ph.src))}" data-full="${esc(ph.src)}" alt="" width="960" height="480" loading="${eager ? "eager" : "lazy"}" decoding="async" onerror="this.remove()">` : ""}<div class="ln">${tm(h, hi, "h")}${mid}${tm(a, ai, "a")}</div>${(x.gl || []).length ? `<div class="gs"><ul>${by(0)}</ul>${I.ball}<ul>${by(1)}</ul></div>` : ""}</div>`;
}
const runCard = x => { const t = (x.tags || []).find(t => t.t === "club"); return t && x.form ? `<div class="xbox xrn"><span class="fc" style="--s:58px" data-ok>${crestImg(t.id)}</span><span><b>${esc(t.n)}</b>${formDots(x.form)}</span></div>` : ""; };
// a small chart: columns, a three-way split, or a list of clubs. The numbers are always written next to the marks
function figure(x) {
  const g = x.fig, h = `<b class="t">${esc(g.t)}</b>`;
  if (g.cols) { const m = Math.max(...g.cols.map(c => c[1])); return `<div class="xbox xfg">${h}<div class="cl">${g.cols.map(([l, v]) => `<span class="${v === m ? "hi" : ""}"><em>${v}%</em><i style="height:${Math.round(v / m * 132)}px"></i><small>${esc(l)}</small></span>`).join("")}</div></div>`; }
  if (g.bars) { const m = Math.max(...g.bars.map(b => b[1])); return `<div class="xbox xfg">${h}${g.bars.map(([l, v, soft]) => `<div class="br${soft ? "" : " hi"}"><small>${esc(l)}</small><span><i style="width:${(v / m * 100).toFixed(1)}%"></i><em>${v}</em></span></div>`).join("")}</div>`; }
  if (g.split) return `<div class="xbox xfg">${h}<div class="lg">${g.split.k.map((k, i) => `<span><i class="s${i}"></i>${esc(k)}</span>`).join("")}</div>${g.split.r.map(([l, ...v]) => `<div class="sp"><small>${esc(l)}</small><span>${v.map((n, i) => `<i class="s${i}" style="flex:${n}" title="${esc(g.split.k[i])}: ${n}%">${n >= 9 ? n + "%" : ""}</i>`).join("")}</span></div>`).join("")}</div>`;
  return `<div class="xbox xdc"><span class="lb">${esc(g.t)}</span><ol>${g.clubs.map(([n, c, v], i) => `<li><span class="k">${i + 1}</span>${fc({ team: n }, 34)}<span><b>${esc(n)}</b><small><span>${esc(c)}</span></small></span><span class="v">${esc(v)}</span></li>`).join("")}</ol></div>`;
}
const txt = s => esc(s).replace(/\b\d{1,2}-\d{1,2}\b/g, '<span class="nb">$&</span>');   // a score never breaks over two lines
// one player in one match: who he is, our rating and the score
function playerCard(x) {
  const [id, n] = x.pl[0], c = x.tags[0], [h, hg, ag, a, p1, p2] = x.st, home = h === c.n, ci = Number(c.id), oi = Number(x.vs[0]);
  return `<div class="xbox xpc"><div class="who"><span class="fc" style="--s:56px" data-pid="${Number(id)}" data-ci="${ci}" data-pn="${esc(n)}"></span><span><b>${esc(n)}</b><small>${esc(c.n)}</small></span>${x.r ? `<span class="rg"><b>${Number(x.r).toFixed(1)}</b><small>Overplay Rating</small></span>` : ""}</div><div class="ln"><span class="${home ? "me" : ""}">${esc(h)}</span>${crestImg(home ? ci : oi)}<b>${Number(hg)}–${Number(ag)}</b>${crestImg(home ? oi : ci)}<span class="${home ? "" : "me"}">${esc(a)}</span></div>${p1 != null ? `<small class="pn">${Number(p1)}–${Number(p2)} on penalties</small>` : ""}</div>`;
}
const picOf = (x, href, eager) => x.pn ? playerCard(x) : x.fig ? figure(x) : x.sc ? matchCard(x, eager) : gphoto(x) ? photo(x.photo, href, eager) : x.tb ? dataCard(x) : runCard(x) || tagRow(x);
const groundCredit = x => gphoto(x) ? (x.g ? esc(x.g) + ". " : "") + photoCredit(x.photo) : "";
// two clubs side by side, when a match story has no photo
function versus(x) {
  const v = Array.isArray(x.vs) ? x.vs.slice(0, 2) : [], nm = id => ((x.tags || []).find(t => t.t === "club" && Number(t.id) === Number(id)) || {}).n;
  return v.length === 2 && v.every(nm) ? `<div class="xbox xvs"><span>${crestImg(v[0])}${esc(nm(v[0]))}</span><i>${x.tag === "Result" || x.tag === "Preview" ? "v" : ""}</i><span>${crestImg(v[1])}${esc(nm(v[1]))}</span></div>` : "";
}
const fc = (r, s) => `<span class="fc" style="--s:${s}px" data-pn="${esc(r.player || "")}" data-tn="${esc(r.team || "")}"></span>`;
const club1 = r => r.player && r.team ? `<small><span class="mc" data-t="${esc(r.team)}"></span><span>${esc(r.team)}</span></small>` : r.lg || r.sub ? `<small><span>${esc(r.lg || r.sub.split(" · ")[0])}</span></small>` : "";
const formDots = s => `<span class="frm" aria-label="Last five: ${esc(s)}">${[...s].map(c => `<i class="${/[WDL]/.test(c) ? c : "D"}">${esc(c)}</i>`).join("")}</span>`;
// the ranking itself: the leader large, the rest under it
function dataCard(a, full) {
  const m = model(a), t = (secsOf(a).find(s => s.table) || {}).table;
  if (!m) {
    const mi = t ? t.head.indexOf("Match") : -1, di = t ? t.head.indexOf("Day") : -1, ci = t ? t.head.indexOf("Competition") : -1; if (mi < 0) return "";
    return `<div class="xbox xdc"><ul>${t.rows.slice(0, full ? 10 : 5).map(r => { const [h, w] = String(r[mi]).split(" v "); return `<li class="fx"><span class="fxc">${fc({ team: h }, 32)}${w ? fc({ team: w }, 32) : ""}</span><span><b>${esc(r[mi])}</b>${ci >= 0 ? `<small><span>${esc(r[ci])}</span></small>` : ""}</span><span class="d">${di >= 0 ? esc(r[di]) : ""}</span></li>`; }).join("")}</ul></div>`;
  }
  const R = m.rows, tie = R.length > 1 && R[0].v === R[1].v, hero = !tie, v = r => r.form ? formDots(r.form) : `<span class="v">${esc(r.raw)}</span>`;
  const list = R.slice(hero ? 1 : 0, full ? 10 : hero ? 4 : 5);
  return `<div class="xbox xdc">${hero ? `<div class="top">${fc(R[0], 62)}<span><b>${esc(R[0].name)}</b>${club1(R[0])}</span><span class="v">${esc(R[0].raw)}</span></div>` : ""}<span class="lb">${esc(R[0].form ? "Last five matches" : m.label)}</span><ol start="${hero ? 2 : 1}">${list.map((r, i) => `<li><span class="k">${i + (hero ? 2 : 1)}</span>${fc(r, 34)}<span><b>${esc(r.name)}</b>${club1(r)}</span>${v(r)}</li>`).join("")}</ol></div>`;
}
let FR = false;
function fillFaces(root) {
  const O = FO();
  root.querySelectorAll(".fc:not([data-ok])").forEach(el => {
    const { pn, tn } = el.dataset, tid = Number(el.dataset.ci) || TEAM.get(norm(tn)) || (pn ? PLAYER.get(norm(pn)) : 0), pid = Number(el.dataset.pid) || (pn ? (tid && PID.get(norm(pn) + "|" + tid)) || PIDN.get(norm(pn)) : 0);
    if (pn && FR && O && pid && O.has(pid)) { el.innerHTML = O.html(pid, pn); el.dataset.ok = 1; return; }
    if (tid) { if (!el.dataset.c) { el.innerHTML = crestImg(tid); el.dataset.c = 1; } } else if (GL && !el.firstChild) el.innerHTML = `<em>${esc((tn || pn || "?").slice(0, 1))}</em>`;
    if (!pn || (FR && PID.size)) el.dataset.ok = 1;
  });
}
const paint = root => { root.querySelectorAll(".tw").forEach(e => e.classList.toggle("mo", e.scrollWidth > e.clientWidth + 2)); fillCrests(root); fillFaces(root); const f = F(); f && f.paint && f.paint(root); };

/* ---------- a post in the feed ---------- */
const actions = it => {
  const on = saved().includes(it.key);
  return `<div class="xac"><a href="${esc(hrefOf(it))}">${I.clock}<span>${minsOf(it)} min read</span></a><button data-save aria-pressed="${on}">${I.save}<span>${on ? "Saved" : "Save"}</span></button><button data-share>${I.share}<span>Share</span></button></div>`;
};
const minsOf = it => it.k === "p" ? partMins(it.x) : readMins(it.x);
const partMins = a => Math.max(1, Math.round(String(a.html || "").replace(/<[^>]+>/g, " ").split(/\s+/).length / 230));
const clip = (s, n) => { s = String(s || ""); if (s.length <= n) return [s, false]; const c = s.slice(0, n), i = Math.max(c.lastIndexOf(". "), c.lastIndexOf("? ")); return i > n * .55 ? [c.slice(0, i + 1), true] : [c.slice(0, c.lastIndexOf(" ")) + "…", true]; };
function item(it, i = 9) {
  const x = it.x, href = hrefOf(it); let ctx = "", body = "", pic = "", cred = "";
  if (it.why) ctx = `<div class="ctx">${I.star}<span>Because you follow ${esc(it.why)}</span></div>`;
  if (it.k === "n") {
    const ps = x.sections.filter(s => s.p).map(s => s.p), [t, more] = clip(ps[0] || x.dek, 230);
    body = `<div class="tx"><p>${esc(t)}${more || ps.length > 1 ? ` <button class="mo" data-all>Show more</button>` : ""}</p></div>`;
    const ph = okPhoto(x.photo); pic = ph ? photo(x.photo, href, i < 2) : versus(x) || tagRow(x);
    const c = [x.via ? `Via ${esc(x.via)}` : "", ph ? photoCredit(x.photo) : ""].filter(Boolean).join(" · "); if (c) cred = `<p class="xcr">${c}</p>`;
  } else if (it.k === "s") {
    body = `<div class="tx"><p>${esc(x.dek)}</p></div>`; pic = picOf(x, href, i < 2); const c = groundCredit(x); if (c) cred = `<p class="xcr">${c}</p>`;
  } else if (it.k === "d") { body = `<div class="tx"><p>${esc(x.dek)}</p></div>`; pic = dataCard(x); }
  else if (it.k === "p") {
    body = `<div class="tx"><p>${esc(clip(x.dek, 260)[0])}</p></div>`;
    if (okPhoto(x.photo)) { pic = photo(x.photo, href, i < 2); }
    cred = `<p class="xcr">By ${esc(x.author)}${okPhoto(x.photo) ? " · " + photoCredit(x.photo) : ""}</p>`;
  }
  return `<article class="xp" data-key="${esc(it.key)}">${ctx}${avOf(it)}<div>${byRow(it)}${x.title ? `<h3><a href="${href}">${esc(x.title)}</a></h3>` : ""}${body}${pic}${cred}${actions(it)}</div></article>`;
}

/* ---------- side pieces ---------- */
function inNews() {
  // everything of the last seven days counts: news, match stories, articles from other publishers and the player stories (CW: counted by stories_data.py)
  const wk = Date.now() - 7 * 864e5, n = new Map();
  [...NEWS.map(N), ...stories(), ...PART.map(P)].forEach(it => { if (born(it) < wk) return; clubsOf(it.x).forEach((name, id) => { const o = n.get(id) || { id, n: name, c: CW[id] || 0, s: 16 }; o.c++; const t = (it.x.tags || []).find(t => t.t === "club" && Number(t.id) === id); if (t) o.s = Math.max(o.s, reach(t.lg || "")); n.set(id, o); }); });
  const L = [...n.values()].sort((a, b) => b.c * (60 + b.s) - a.c * (60 + a.s)).slice(0, 5).sort((a, b) => b.c - a.c); if (L.length < 3) return "";
  return `<section class="xs"><h2>In the news this week</h2><ul>${L.map(c => `<li><a class="nt" href="blog#club=${c.id}" tabindex="-1" aria-hidden="true"><span class="fc" style="--s:40px" data-ok>${crestImg(c.id)}</span></a><a href="blog#club=${c.id}"><b>${esc(c.n)}</b><small><span>${c.c} ${c.c === 1 ? "story" : "stories"}</span></small></a>${follow(c.id, c.n)}</li>`).join("")}</ul></section>`;
}
const follow = (id, n, kind) => `<button type="button" class="fstar fw" data-follow="${esc(id)}"${kind ? ` data-kind="${kind}"` : ""} data-name="${esc(n)}"><span>Follow</span></button>`;
function topRated() {
  const a = OFF.find(x => x.slug === "top-rated-players"), m = a && model(a); if (!m) return "";
  return `<section class="xs"><h2>Top rated this season</h2><ol>${m.rows.slice(0, 5).map(r => `<li>${fc(r, 40)}<span><b>${esc(r.name)}</b>${club1(r)}</span><span class="v">${esc(r.raw)}</span></li>`).join("")}</ol><a class="all" href="blog#a=${a.slug}">Show more</a></section>`;
}
const foot = () => `<p class="xft">Facts need a source, rumours stay rumours.<br><a href="terms">Terms</a><a href="terms#privacy">Privacy</a>${S.profile?.is_moderator ? '<a href="mod">Moderation</a>' : ""}</p>`;
const searchBox = id => `<label class="xq">${I.find}<input id="${id}" type="search" placeholder="Search club, player or league" aria-label="Search the blog" autocomplete="off" enterkeyhint="search" value="${esc(Q)}"><button type="button" data-clear aria-label="Clear search"${Q ? "" : " hidden"}>×</button></label>`;
const pageRow = d => `<li><a href="blog#d=${d.id}" tabindex="-1" aria-hidden="true">${deskAv(d, 46)}</a><a href="blog#d=${d.id}"><b>${esc(d.n)}${I.tick}</b><p>${esc(d.d)}</p></a>${follow(d.id, d.n, "page")}</li>`;
function toFollow() {   // three pages to follow, the busiest first
  const have = new Set(pagesIFollow().map(d => d.id)), L = DESKS.filter(d => !have.has(d.id)).slice(0, 3); if (!L.length) return "";
  return `<section class="xs"><h2>Pages to follow</h2><ul>${L.map(d => `<li><a class="nt" href="blog#d=${d.id}" tabindex="-1" aria-hidden="true">${deskAv(d, 42)}</a><a href="blog#d=${d.id}"><b class="w">${esc(d.n)}</b><small><span>${DC[d.id] ? DC[d.id] + " stories" : "New page"}</span></small></a>${follow(d.id, d.n, "page")}</li>`).join("")}</ul><a class="all" href="blog#f=explore">All news pages</a></section>`;
}
// a row of round pages: all of ours on Home (phones and small screens), what you follow on Following
function strip(k) {
  const one = d => `<a href="blog#d=${d.id}">${deskAv(d, 56)}<span>${esc(d.s)}</span></a>`, add = `<a href="blog#f=explore"><span class="rd">${I.plus}</span><span>${k === "following" ? "Add" : "All"}</span></a>`;
  if (k === "all") { const have = pagesIFollow(); return `<div role="navigation" class="xst wide" aria-label="News pages">${[...have, ...DESKS.filter(d => !have.includes(d))].slice(0, 10).map(one).join("")}${add}</div>`; }
  const f = F(); if (!f || !f.signedIn()) return ""; const nm = new Map(); [...NEWS, ...ST].forEach(x => (x.tags || []).forEach(t => { if (t.t === "club" && t.id) nm.set(Number(t.id), t.n); }));
  const L = [...pagesIFollow().map(one), ...f.list().map(i => `<a href="blog#club=${i}"><span class="rd">${crestImg(i)}</span><span>${esc(nm.get(i) || CLUBN[i] || "Club")}</span></a>`), ...f.comps().filter(c => CBY[c]).map(c => `<a href="blog#lg=${encodeURIComponent(c)}"><span class="rd">${lgLogo(CBY[c])}</span><span>${esc(CBY[c].short)}</span></a>`)];
  return L.length ? `<div role="navigation" class="xst" aria-label="What you follow">${L.join("")}${add}</div>` : "";
}
const CLUBN = {};
const lgLogo = c => `<img class="lgl" src="icons/comps/${Number(c.lid)}.png" alt="" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">`;
let LGALL = false;
function left() {
  const g = WHO || LG || DESK || VIEW === "read" ? "" : GROUP[filt], mine = pagesIFollow(), L = [...mine, ...DESKS.filter(d => !mine.includes(d))], on = L.findIndex(d => d.id === DESK);
  $("xn").innerHTML = MENU.map(([k, f, t, svg, only]) => `<a class="i${only ? " only" : ""}" href="${fhref(f)}"${g === k ? ' aria-current="page"' : ""} title="${t}">${svg}<span>${t}</span></a>`).join("") + `<h2>News pages</h2><div class="xps">${L.filter((d, i) => i < 8 || i === on).map(d => `<a href="blog#d=${d.id}"${DESK === d.id ? ' aria-current="page"' : ""}>${deskAv(d, 28)}<span>${esc(d.s)}</span></a>`).join("")}<a class="all" href="blog#f=explore"><span>All ${L.length} pages</span></a></div>`;
  $("xb").innerHTML = [["home", "all", "Home", I.home], ["news", "news", "News", I.news], ["explore", "explore", "Pages", I.pages], ["articles", "articles", "Articles", I.art], ["saved", "saved", "Saved", I.save]].map(([k, f, t, svg]) => `<a href="${fhref(f)}"${g === k || (k === "explore" && (LG || DESK)) ? ' aria-current="page"' : ""}>${svg}<span>${t}</span></a>`).join("");
}
function side() {
  const box = $("xr"), typing = document.activeElement && document.activeElement.id === "bq"; if (typing) return;
  box.innerHTML = searchBox("bq") + toFollow() + inNews() + topRated() + foot(); paint(box); stick();
}
// a side column that is taller than the screen scrolls along and stops at its end
function stick() { const top = innerWidth <= 900 ? 64 : 78; ["xn", "xr"].forEach(id => { const e = $(id); if (e) e.style.top = Math.min(top, innerHeight - e.offsetHeight) + "px"; }); }

/* ---------- the feed ---------- */
let VIEW = "feed", LIST = [], SHOWN = 0, KEY = "all", NAV = false, DEPTH = Number((history.state || {}).d) || 0, IO = null; const MEM = {}, STEP = 14, AUTO = 56;
const head = (html, back) => `<header class="xh"><div class="xtt">${back ? `<button class="xbk" data-back aria-label="Back">${I.back}</button>` : ""}${html}</div></header>`;
function deskTop() {
  const d = DBY[DESK], all = ofDesk(DESK), total = PLD ? all.length : DC[DESK] || all.length, lg = d.c.filter(c => CBY[c] && all.some(it => lgOf(it.x).has(c))), day = all.filter(it => it.exact && Date.now() - it.t < 864e5).length, at = "blog#d=" + d.id;
  const chips = [["", "All"], ...Object.entries(PARTS).filter(([, [, f]]) => { const n = all.filter(f).length; return n && n < all.length; }).map(([k, [l]]) => [k, l]), ...(lg.length > 1 ? lg.slice(0, 8).map(c => [c, CBY[c].short]) : [])];
  return head(`<h2>${esc(d.n)}<small>${total} ${total === 1 ? "story" : "stories"}</small></h2>`, true) + `<section class="xdk"><div class="tp">${deskAv(d, 84)}${follow(d.id, d.n, "page")}</div><h1>${esc(d.n)}${I.tick}</h1><p>${esc(d.d)}</p>${day ? `<small>${day} new in the last 24 hours</small>` : ""}</section>${chips.length > 1 ? `<div role="navigation" class="xch" aria-label="Show">${chips.map(([k, l]) => `<a href="${at}${k ? "&s=" + encodeURIComponent(k) : ""}"${k === PART1 ? ' aria-current="page"' : ""}>${esc(l)}</a>`).join("")}</div>` : ""}`;
}
function topBar() {
  if (DESK) return deskTop();
  if (WHO) {
    const L = LIST.map(it => (WHO.k === "club" ? clubsOf : playersOf)(it.x).get(WHO.id)).filter(Boolean), n = L[0] || (WHO.k === "club" ? CLUBN[WHO.id] : "") || (WHO.k === "club" ? "Club" : "Player"), k = LIST.length;
    if (L[0]) document.title = `${n} news · Overplay`;
    return head(`${WHO.k === "club" ? `<img class="lgl" src="crests/${WHO.id}.png" alt="" onerror="this.remove()">` : ""}<h1>${esc(n)}<small>${needPl() ? "Loading" : `${k} ${k === 1 ? "story" : "stories"}`}</small></h1><span class="r"><a href="${WHO.k === "club" ? "club" : "player"}?id=${WHO.id}">${WHO.k === "club" ? "Club" : "Player"} page</a>${L[0] ? follow(WHO.id, n, WHO.k === "club" ? "" : "player") : ""}</span>`, true);
  }
  if (LG) { const c = CBY[LG]; return head(`${lgLogo(c)}<h1>${esc(c.name)}<small>${LIST.length} ${LIST.length === 1 ? "story" : "stories"}</small></h1><span class="r"><a href="competition?c=${encodeURIComponent(c.code)}">League page</a>${follow(c.code, c.name, "comp")}</span>`); }
  const T = TABS[GROUP[filt]];
  if (filt === "explore") return `<header class="xh"><h1 class="sr">News pages</h1><div class="xexp" style="padding:8px 16px">${searchBox("bq2")}</div></header>`;
  if (T.length > 1) return `<h1 class="sr">${filt === "all" ? "Overplay blog" : esc(T.find(t => t[0] === filt)[1])}</h1><header class="xh"><div class="xt" role="group" aria-label="Show">${T.map(([k, l]) => `<button data-f="${k}" aria-pressed="${k === filt}">${l}</button>`).join("")}<button class="xfs" data-fs aria-label="Search the blog">${I.find}</button></div></header>${T === TABS.home ? strip(filt) : ""}`;
  return head(`<h1>${esc(T[0][1])}${filt === "saved" ? "<small>Kept on this device</small>" : ""}</h1>`);
}
const none = (t, p, b = "") => `<div class="empty"><h2>${t}</h2><p>${p}</p>${b}</div>`;
function emptyFor() {
  const f = F();
  if (filt === "following") {
    const pages = `<ul class="xpl">${DESKS.map(pageRow).join("")}</ul>`;
    if (!f || !f.signedIn()) return none("Your own football news", "Sign in and follow news pages, clubs and leagues. Their stories show here.", `<a class="xw" href="account">Sign in</a>`) + pages;
    return none("Pick what you want to read", "Follow a few of these pages, or clubs and leagues anywhere on Overplay.") + pages;
  }
  if (filt === "saved") return none("Nothing saved yet", "Tap Save under a post to keep it here for later.");
  return none("Nothing here yet", "New stories are added every day.");
}
function moreItems(n) {
  const el = $("xf"); if (!el) return; const from = SHOWN, to = Math.min(LIST.length, from + n); if (to <= from) return;
  const d = document.createElement("div"); d.innerHTML = LIST.slice(from, to).map((x, i) => item(x, from + i)).join(""); SHOWN = to; paint(d);
  el.append(...d.childNodes); ending();
}
function ending() {
  const e = $("xe"); if (!e) return; if (IO) { IO.disconnect(); IO = null; }
  if (!LIST.length) { e.innerHTML = ""; return; }
  if (SHOWN >= LIST.length) { e.innerHTML = LIST.length > 4 ? "You've seen everything here" : ""; return; }
  if (SHOWN >= AUTO && SHOWN % AUTO < STEP) { e.innerHTML = `<button data-older>Show older posts</button>`; return; }
  e.innerHTML = '<div class="xspin"></div>'; IO = new IntersectionObserver(x => { if (x.some(y => y.isIntersecting)) moreItems(STEP); }, { rootMargin: "900px 0px" }); IO.observe(e);
}
const needPl = () => !PLD && (WHO || DESK || LG ? !PARTS[PART1] : (filt === "following" ? !!(F() && F().signedIn()) : filt === "saved" && saved().some(k => k.startsWith("a=m-"))));
const keyOf = () => WHO ? WHO.k + ":" + WHO.id : DESK ? "d:" + DESK + ":" + PART1 : LG ? "lg:" + LG : filt;
function feed(restore) {
  VIEW = "feed"; KEY = keyOf(); const m = restore && MEM[KEY];
  LIST = filt === "explore" && !WHO && !LG && !DESK ? [] : listFor(filt); SHOWN = 0;
  $("xm").innerHTML = topBar() + `<div id="xf"></div><div class="xend" id="xe"></div>`;
  if (filt === "explore" && !WHO && !LG && !DESK) { explore(); }
  else if (needPl()) { $("xe").innerHTML = '<div class="xspin"></div>'; const k = KEY; loadPl().then(() => { if (VIEW === "feed" && KEY === k) feed(restore); }); }   // the player stories come first
  else if (!LIST.length) { $("xf").innerHTML = emptyFor(); $("xe").innerHTML = ""; }
  else moreItems(m ? Math.max(STEP, m.n) : STEP);
  paint($("xm")); left(); scrollTo({ top: m ? m.y : 0, behavior: "instant" });
}
function explore() {
  const L = usedLeagues(), box = $("xf"); $("xe").innerHTML = ""; if (IO) { IO.disconnect(); IO = null; }
  if (norm(Q).length >= 2) return results();
  const n = LGALL ? L.length : 10;
  box.innerHTML = `<ul class="xpl">${DESKS.map(pageRow).join("")}</ul><div class="xexp">${L.length ? `<section class="xs"><h2>One league</h2><div class="lgg">${L.slice(0, n).map(c => `<a href="blog#lg=${encodeURIComponent(c.code)}">${lgLogo(c)}<span>${esc(c.short)}</span></a>`).join("")}</div>${L.length > 10 ? `<button class="all" data-lgall>${LGALL ? "Show fewer" : `All ${L.length} leagues`}</button>` : ""}</section>` : ""}${inNews()}${foot()}</div>`; paint(box);
}
// search: in place of the feed, under the same search field
let SRN = null;
const NICK = { barca: "barcelona", juve: "juventus", spurs: "tottenham", psg: "paris saint germain", atleti: "atletico madrid", "man utd": "manchester united", "man united": "manchester united", "man city": "manchester city" }, nick = q => { for (const k in NICK) if ((" " + q + " ").includes(" " + k + " ")) return (" " + q + " ").replace(" " + k + " ", " " + NICK[k] + " ").trim(); return q; };   // the names people type
function results() {
  const words = nick(norm(Q)).split(" ").filter(Boolean), hit = t => { const n = norm(t); return words.every(w => n.includes(w)); }, tags = x => [...(x.tags || []).map(t => t.n), ...clubsOf(x).values()].join(" ");
  if (!PLD) loadPl().then(() => { if (norm(Q).length >= 2 && $("xf") && (VIEW === "search" || filt === "explore")) { results(); found(); } });   // the player stories join the results
  LIST = [...withPl().filter(({ x }) => hit(`${x.title} ${x.dek} ${tags(x)} ${[...playersOf(x).values()].join(" ")} ${x.via || ""} ${x.publisher || ""} ${x.tag || ""}`)), ...OFF.filter(a => hit(`${a.title} ${a.dek} ${a.tag} ${((a.sections.find(s => s.table) || {}).table || { rows: [] }).rows.slice(0, 10).map(r => r.join(" ")).join(" ")}`)).map(D)];
  SHOWN = 0; SRN = LIST.length; const el = $("xf"), pg = DESKS.filter(d => hit(`${d.n} ${d.d} ${d.c.map(c => CBY[c] ? CBY[c].name : "").join(" ")}`)).slice(0, 3);
  if (pg.length && LIST.length) { el.innerHTML = `<ul class="xpl">${pg.map(pageRow).join("")}</ul>`; moreItems(STEP); }
  else if (!LIST.length) { el.innerHTML = none(`Nothing found for “${esc(Q.trim())}”`, "Try a club, a player or a league."); $("xe").innerHTML = ""; if (IO) { IO.disconnect(); IO = null; } } else { el.innerHTML = ""; moreItems(STEP); }
}
let qt = 0, qt2 = 0, qlast = "";
const found = () => { const s = VIEW === "search" && $("xm").querySelector(".xtt small"); if (s) s.textContent = SRN ? `${SRN} result${SRN === 1 ? "" : "s"} for “${Q.trim()}”` : ""; };
function onSearch(inp) {
  Q = inp.value; const x = inp.parentNode.querySelector("[data-clear]"); if (x) x.hidden = !Q;
  clearTimeout(qt); qt = setTimeout(() => {
    const on = norm(Q).length >= 2, inEx = inp.id === "bq2";
    if (inEx) return explore();
    if (on) { if (VIEW !== "search") { remember(); VIEW = "search"; } $("xm").innerHTML = head(`<h1>Search<small>${esc(Q.trim())}</small></h1>`, true) + '<div id="xf"></div><div class="xend" id="xe"></div>'; results(); found(); scrollTo({ top: 0, behavior: "instant" }); }
    else if (VIEW === "search") route(true);
  }, 140);
  // one event per typed query, no query text
  clearTimeout(qt2); qt2 = setTimeout(() => { const q = inp.value.trim().toLowerCase(); if (q.length < 2 || q === qlast) return; qlast = q; const n = SRN; window.opTrack && opTrack("search", { game: "blog", val: n == null ? null : n ? (n <= 5 ? "1-5" : "6+") : "0" }); }, 1500);
}

/* ---------- reading one post ---------- */
const isNews = a => /^news-/.test(a.slug || "");
const url = key => location.origin + at(key);
const byKey = key => { const id = key.slice(2); if (key[0] === "a") { const n = NEWS.find(x => x.slug === id), d = OFF.find(x => x.slug === id), s = ST.find(x => x.slug === id) || PST.find(x => x.slug === id); return n ? N(n) : d ? D(d) : s ? R(s) : null; } if (key[0] === "c") { const p = PART.find(x => x.id === id); return p ? P(p) : null; } return null; };
/* addresses: a story with its own page lives at /story/<u>, everything else behind the # of /blog */
const at = key => { const it = key[1] === "=" ? byKey(key) : null; return it && it.x.u ? "/story/" + it.x.u : "/blog" + (key ? "#" + key : ""); };
const allOwn = () => [...NEWS, ...OFF, ...ST], keyIn = h => { if (h === "blog") return ""; if (h.startsWith("blog#")) return h.slice(5); const u = h.startsWith("story/") && h.slice(6), x = u && allOwn().find(x => x.u === u); return x ? "a=" + x.slug : null; };
const PAGE = (() => { try { return JSON.parse($("story-data").textContent); } catch (e) { return null; } })();   // the story this page was made for
let CUR = "", LASTU = "", PRE = app.querySelector("article[data-pre]");
const canon = it => { let l = document.querySelector('link[rel="canonical"]'); if (!it || !it.x.u) { if (l) l.remove(); return; } if (!l) { l = document.createElement("link"); l.rel = "canonical"; document.head.append(l); } l.href = "https://overplay.info/story/" + it.x.u; };
const shareTitle = it => it.x.title + " | Overplay";
function shareBar(it) {
  const u = url(it.key), t = shareTitle(it), on = saved().includes(it.key);
  return `<div class="share"><button data-save aria-pressed="${on}">${I.save}<span>${on ? "Saved" : "Save"}</span></button><button data-copy="${esc(u)}">${I.link}<span>Copy link</span></button><a href="https://wa.me/?text=${encodeURIComponent(t + " " + u)}" target="_blank" rel="noopener">${I.wa}<span>WhatsApp</span></a><a href="https://twitter.com/intent/tweet?text=${encodeURIComponent(t)}&url=${encodeURIComponent(u)}" target="_blank" rel="noopener" aria-label="Share on X">${I.x}</a></div>`;
}
const longDate = it => new Date(it.t).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + (it.exact ? ", " + new Date(it.t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "");
function reader(it, meta, html, after = "") {
  VIEW = "read"; const x = it.x; if (x.title) document.title = x.title + " · Overplay"; canon(it);
  if (PRE && PRE.isConnected && PRE.dataset.key === it.key) {   // the story is already on the screen (it came with the page): only the parts that depend on the visitor are renewed
    const m = PRE.querySelector(".xau .m"), sh = PRE.querySelector(".share"), mo = $("xmore"), box = document.createElement("div"); if (m) m.innerHTML = meta; if (sh) sh.outerHTML = shareBar(it);
    if (mo && after) { box.innerHTML = after; mo.replaceWith(...box.childNodes); } paint($("xm")); left(); return;
  }
  PRE = null;
  $("xm").innerHTML = head("<h2>Post</h2>", true) + `<article class="xa" data-key="${esc(it.key)}"><div class="xau">${avOf(it)}<div><div class="xby">${nameRow(it)}${kindOf(it) === "Rumour" ? '<span class="r">Rumour</span>' : it.x.up ? '<span class="r u">Upset</span>' : ""}</div><span class="m">${meta}</span></div><button class="xmo" data-more aria-label="More options">${I.more}</button></div>${html}</article>${after}`;
  paint($("xm")); left(); scrollTo({ top: 0, behavior: "instant" });
}
function gone() { VIEW = "read"; canon(null); $("xm").innerHTML = head("<h2>Post</h2>", true) + none("This story is no longer here", "Match stories stay up for about a week.", `<a class="xw" href="blog">See the latest</a>`); left(); }
const moreOf = L => L.length ? `<h2 class="xsec">More posts</h2>${L.map(x => item(x)).join("")}` : "";
// stories from our match data: the text is loaded when somebody opens one
const TEXT = {};
const textOf = x => { const f = x.f || x.dk[0]; return TEXT[f] || (TEXT[f] = fetch(`data/stories/${f}.json`).then(r => r.json()).catch(e => { delete TEXT[f]; throw e; })); };
function near(it) {   // more about the same clubs, then the same league, then the same page
  const x = it.x, c = new Set((x.tags || []).filter(t => t.t === "club").map(t => Number(t.id))), lg = lgOf(x), ds = new Set(desksOf(it)), who = x.pn && x.pl[0][0], L = (who ? withPl() : everything()).filter(o => o.key !== it.key && (!o.x.pn || o.x.big || o.x.pl[0][0] === who || o.x.mid === x.mid));
  const v = o => (who && (o.x.pl || PEOPLE[o.x.slug] || []).some(p => p[0] === who) ? 140 : 0) + (x.mid && o.x.mid === x.mid ? 60 : 0) + ((o.x.tags || []).some(t => t.t === "club" && c.has(Number(t.id))) ? 100 : [...clubsOf(o.x).keys()].some(i => c.has(i)) ? 45 : 0) + ([...lgOf(o.x)].some(c => lg.has(c)) ? 40 : 0) + (desksOf(o).some(d => ds.has(d)) ? 20 : 0) + (o.k === "n" ? 12 : 0) - Math.min(60, (Date.now() - o.t) / 864e5 * 6);
  return L.map(o => [v(o), o]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(o => o[1]);
}
function story(it) {
  const x = it.x, top = secs => { const a = { ...x, sections: secs }; return x.pn ? playerCard(x) : x.fig ? figure(x) : x.sc ? matchCard(x, true) : gphoto(x) ? photo(x.photo, "", true) : x.tag === "Stats" || x.tag === "Ratings" ? dataCard(a, true) : x.tb && x.tag === "Feature" ? dataCard(x) : runCard(x); };
  const c = groundCredit(x), page = (x.tags || []).find(t => t.t === "comp" && t.code);
  const show = (bd, pic) => reader(it, `${esc(x.tag)} · ${longDate(it)} · ${readMins(x)} min read`, `<h1>${esc(x.title)}</h1>${pic}${c ? `<p class="xcr">${c}</p>` : ""}<div class="bd">${bd}</div><div class="xlk">${x.pn ? `<a class="wbtn" href="player?id=${Number(x.pl[0][0])}">Player page</a>` : ""}${x.mid ? `<a class="wbtn${x.pn ? " o" : ""}" href="match?id=${Number(x.mid)}">Match page</a>` : ""}${page ? `<a class="wbtn${x.mid ? " o" : ""}" href="competition?c=${encodeURIComponent(page.code)}">${esc(page.n)}</a>` : ""}</div>${tagRow(x, true)}<p class="xnt"><b>Data:</b> Overplay, licensed match data. ${x.by ? `Numbers up to ${new Date(it.t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : "Compiled automatically from the match record."}</p>${shareBar(it)}`, moreOf(near(it)));
  if (!(PAGE && PAGE.slug === x.slug)) show('<div class="xspin"></div>', top([]));
  (PAGE && PAGE.slug === x.slug && PAGE.secs ? Promise.resolve({ [x.slug]: PAGE.secs }) : textOf(x)).then(T => { const secs = T[x.slug]; if (CUR !== it.key) return; if (!secs) throw 0; let first = x.tag === "Stats" || x.tag === "Ratings"; const y = scrollY; show(secs.map(s => s.h ? `<h2>${esc(s.h)}</h2>` : s.p ? `<p>${txt(s.p)}</p>` : s.table ? (first ? (first = false, "") : table(s.table)) : "").join(""), top(secs)); scrollTo({ top: y, behavior: "instant" }); }).catch(() => { const b = $("xm").querySelector(".bd"); if (b && CUR === it.key) b.innerHTML = `<p>${esc(x.dek)}</p><p>The rest of this story couldn't load. Please try again.</p>`; });
}
function article(slug) {
  const it = byKey("a=" + slug); if (!it && !PLD && slug.startsWith("m-")) { VIEW = "read"; $("xm").innerHTML = head("<h2>Post</h2>", true) + '<div class="xspin"></div>'; left(); return loadPl().then(() => { if (CUR === "a=" + slug) article(slug); }); }
  if (!it) return gone();
  if (it.k === "s") return story(it);
  const a = it.x, nw = it.k === "n";
  const rel = nw ? near(it) : [...OFF.filter(x => x.tag === a.tag && x.slug !== slug), ...OFF.filter(x => x.tag !== a.tag)].slice(0, 4).map(D);
  const ps = a.sections.map(s => s.p ? `<p>${esc(s.p)}</p>` : s.table ? (model(a) ? `<details class="xft2"><summary>See the full table</summary>${table(s.table)}</details>` : table(s.table)) : "").join("");
  const src = srcList(a);
  reader(it, `${esc(a.tag)} · ${nw ? longDate(it) : fdate(a.date, true)} · ${readMins(a)} min read`,
    `<h1>${esc(a.title)}</h1>${nw ? "" : `<p class="dek">${esc(a.dek)}</p>`}${nw && okPhoto(a.photo) ? photo(a.photo, "", true) + `<p class="xcr">${photoCredit(a.photo)}</p>` : nw ? versus(a) : dataCard(a, true)}<div class="bd">${ps}</div>${tagRow(a, true)}<p class="xnt">${nw ? `${src ? `<b>Sources:</b> ${src}<br>` : ""}Written by the Overplay Newsroom from these reports. Each fact is attributed to its source.` : "<b>Data:</b> Overplay, licensed match data. Updated every morning."}</p>${shareBar(it)}`, moreOf(rel));
}
function partnerArticle(id) {
  const it = byKey("c=" + id); if (!it) return gone(); const a = it.x;
  reader(it, `${fdate(a.date, true)} · ${partMins(a)} min read`, `<h1>${esc(a.title)}</h1><p class="dek">${esc(a.dek)}</p><p class="xcr" style="font-size:14px">By <b>${esc(a.author)}</b>${a.role ? ", " + esc(a.role) : ""}</p>${okPhoto(a.photo) ? photo(a.photo, "", true) + `<p class="xcr">${photoCredit(a.photo)}. Illustrative photo chosen by Overplay.</p>` : ""}
  <p class="xnt">${a.translated_from ? `Translated from ${esc(a.translated_from)} by Overplay and lightly edited (embedded social posts removed). Original: <a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.original_title || "article")}</a>. This translation is also published under <a href="${esc(a.licence_url)}" target="_blank" rel="noopener">${esc(a.licence)}</a>.<br>` : ""}This article is republished from <a href="${esc(a.publisher_url || "https://theconversation.com")}" target="_blank" rel="noopener">${esc(a.publisher)}</a> ${/^CC /.test(a.licence) ? `under a <a href="${esc(a.licence_url)}" target="_blank" rel="noopener">Creative Commons licence (${esc(a.licence)})</a>` : `under its <a href="${esc(a.licence_url)}" target="_blank" rel="noopener">free reproduction policy</a>`}. <a href="${esc(a.url)}" target="_blank" rel="noopener">Read the original article</a>.</p>
  <div class="bd">${a.html}</div>${a.pixel && /^https:\/\/counter\.theconversation\.com\//.test(a.pixel) ? `<img src="${esc(a.pixel)}" alt="The Conversation" width="1" height="1" referrerpolicy="no-referrer-when-downgrade" style="border:0">` : ""}
  <p class="xnt">Republished from <a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.publisher)}</a> (${esc(a.licence)}). ${a.translated_from ? "Translated and lightly edited by Overplay." : "Overplay has not edited this article."} Opinions are the author's own.</p>${tagRow(a, true)}${shareBar(it)}`, moreOf(newest(PART.filter(x => x.id !== id).map(P)).slice(0, 4)));
}
/* ---------- small windows and menus ---------- */
function ask(title, text, label, href) {
  const d = document.createElement("div"); d.className = "compose"; d.innerHTML = `<div class="box sm" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="row3"><button type="button" class="wbtn o">Not now</button><a class="wbtn" href="${esc(href)}">${esc(label)}</a></div></div>`;
  const close = () => { d.remove(); removeEventListener("keydown", k); }, k = e => { if (e.key === "Escape") close(); };
  d.onclick = e => { if (e.target === d || e.target.closest("button")) close(); }; addEventListener("keydown", k); document.body.append(d); d.querySelector("a").focus();
}
function needAcct() { if (!S.user) { ask("Create a free account", "To send a report we need to know who it is from. It takes a minute.", "Create account", "account#signup"); return true; } return false; }
let POP = null;
function closePop() { if (POP) { const b = POP.btn; POP.el.remove(); POP = null; b.setAttribute("aria-expanded", "false"); } }
function menu(btn, html) {
  if (POP && POP.btn === btn) return closePop(); closePop();
  const el = document.createElement("div"); el.className = "bpop"; el.innerHTML = html; document.body.append(el); const f = F(); f && f.paint && f.paint(el);
  const r = btn.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, up = r.bottom + h + 70 > innerHeight && r.top > h + 90;
  el.style.left = Math.max(12, Math.min(r.right - w, document.documentElement.clientWidth - w - 12)) + scrollX + "px"; el.style.top = (up ? r.top - h - 4 : r.bottom + 4) + scrollY + "px";
  POP = { el, btn }; btn.setAttribute("aria-expanded", "true"); const a = el.querySelector("a,button"); a && a.focus({ preventScroll: true });
}
document.addEventListener("click", e => { if (POP && !POP.el.contains(e.target) && !POP.btn.contains(e.target)) closePop(); }, true);
document.addEventListener("keydown", e => { if (e.key === "Escape" && POP) { const b = POP.btn; closePop(); b.focus(); } });
function sharePost(btn, it) {
  const u = url(it.key), t = shareTitle(it);
  if (navigator.share && matchMedia("(pointer:coarse)").matches) { navigator.share({ title: t, url: u }).then(() => window.opTrack && opTrack("share", { game: "blog", val: "phone" }), () => {}); return; }
  menu(btn, `<button data-copy="${esc(u)}">${I.link}Copy link</button><a class="sx" href="https://wa.me/?text=${encodeURIComponent(t + " " + u)}" target="_blank" rel="noopener">${I.wa}WhatsApp</a><a class="sx" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(t)}&url=${encodeURIComponent(u)}" target="_blank" rel="noopener">${I.x}Post on X</a>`);
  POP && (POP.it = it);
}
function moreMenu(btn, it) {
  const clubs = (it.x.tags || []).filter(t => t.t === "club" && t.id).slice(0, 2), pg = ours(it) && pageOf(it);
  menu(btn, (pg ? `<button type="button" class="fstar" data-follow="${pg.id}" data-kind="page" data-name="${esc(pg.n)}">${I.star}<span>Follow</span><i>${esc(pg.n)}</i></button>` : "") + clubs.map(t => `<button type="button" class="fstar" data-follow="${Number(t.id)}" data-name="${esc(t.n)}">${I.star}<span>Follow</span><i>${esc(t.n)}</i></button>`).join("") + `<button data-copy="${esc(url(it.key))}">${I.link}Copy link</button><button data-report>${I.flag}Report this story</button>`);
  POP && (POP.it = it);
}
document.addEventListener("click", e => {
  const c = e.target.closest(".bpop [data-copy],.share [data-copy]"), sx = e.target.closest(".bpop .sx,.share a[href]");
  if (c) { navigator.clipboard?.writeText(c.dataset.copy).then(() => toast("Link copied"), () => toast(c.dataset.copy)); window.opTrack && opTrack("share", { game: "blog", val: "copy" }); closePop(); return; }
  if (sx) { window.opTrack && opTrack("share", { game: "blog", val: /wa\.me/.test(sx.href) ? "whatsapp" : "x" }); closePop(); return; }
  if (e.target.closest(".bpop [data-report]") && POP) { const it = POP.it; closePop(); reportIt({ target: (it.k === "p" ? "c:" : "a:") + (it.k === "p" ? it.x.id : it.x.slug) }, "story"); }
});
function table(t) {
  const H = t.head, numC = H.map((h, i) => h === "#" || t.rows.every(r => num(r[i]) !== null)), m = model({ slug: "__", sections: [{ table: t }] }); MC.clear();
  const clubC = H.map(h => h === "Club" || h === "Leader"), hiC = m ? H.findIndex(h => m.label === h || (PREF.includes(h) && m.rows[0].raw === String(t.rows[0][H.indexOf(h)]))) : -1;
  return `<div class="tw" tabindex="0"><table class="rt"><thead><tr>${H.map((h, i) => `<th class="${numC[i] ? "nu" : ""}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map(r => `<tr>${r.map((c, i) => `<td class="${numC[i] ? "nu" : ""}${i === hiC ? " hi" : ""}">${clubC[i] ? `<span class="cl">${cslot({ team: String(c) })}${esc(c)}</span>` : esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
const WHY = ["Something in it is wrong", "It uses my picture or text", "It is offensive", "Something else"];
function askWhy(what) {
  return new Promise(done => {
    const d = document.createElement("div"), back = document.activeElement; d.className = "compose";
    d.innerHTML = `<form class="box sm why" role="dialog" aria-modal="true" aria-label="Report this ${esc(what)}"><h3>Report this ${esc(what)}</h3><p>What is the problem? We check every report.</p>${WHY.map((t, i) => `<label><input type="radio" name="why" value="${i}"><span>${t}</span></label>`).join("")}<textarea name="more" maxlength="200" rows="2" placeholder="Tell us more (optional)" aria-label="Tell us more, optional"></textarea><div class="row3"><button type="button" class="wbtn o">Cancel</button><button type="submit" class="wbtn" disabled>Send report</button></div></form>`;
    const f = d.firstChild, end = v => { d.remove(); removeEventListener("keydown", k); back && back.focus && back.focus({ preventScroll: true }); done(v); }, k = e => { if (e.key === "Escape") end(null); };
    f.onchange = () => { f.querySelector("[type=submit]").disabled = !f.why.value; };
    f.onsubmit = e => { e.preventDefault(); if (f.why.value) end(WHY[f.why.value] + (f.more.value.trim() ? ": " + f.more.value.trim() : "")); };
    f.querySelector("[type=button]").onclick = () => end(null); d.onclick = e => { if (e.target === d) end(null); };
    addEventListener("keydown", k); document.body.append(d); f.querySelector("input").focus();
  });
}
async function reportIt(ref, what) {
  if (needAcct()) return;
  const reason = await askWhy(what);
  if (!reason) return;
  const { error } = await S.sb.from("reports").insert({ ...ref, user_id: S.user.id, reason: reason.trim().slice(0, 300) });
  toast(error ? "Couldn't send the report. Try again later." : "Thanks. A moderator will look at it.");
}
/* ---------- routing + boot ---------- */
const BLOG_TITLE = "Blog · Overplay";
try { history.scrollRestoration = "manual"; } catch (e) {}
const remember = () => { if (VIEW === "feed") MEM[KEY] = { y: scrollY, n: SHOWN }; };
let ry = 0; addEventListener("scroll", () => { if (POP) closePop(); clearTimeout(ry); ry = setTimeout(remember, 120); }, { passive: true });
addEventListener("resize", stick);
function route(restore) {
  document.title = BLOG_TITLE; Q = ""; const bq = $("bq"); if (bq && bq.value) { bq.value = ""; bq.parentNode.querySelector("[data-clear]").hidden = true; }
  const m = /^\/story\/([^/]+?)(?:\.html)?$/.exec(location.pathname), own = m && allOwn().find(x => x.u === m[1]);
  const h = new URLSearchParams(m ? "a=" + (own ? own.slug : "-") : location.hash.slice(1)), back = restore === true || !NAV; NAV = false; closePop();
  CUR = h.get("a") ? "a=" + h.get("a") : h.get("c") ? "c=" + h.get("c") : "";
  if (!m && CUR && at(CUR).startsWith("/story/")) try { history.replaceState(history.state, "", at(CUR)); } catch (e) {}   // an old link to a story: show its own address
  LASTU = location.href; if (!CUR) canon(null);
  if (h.get("a")) return article(h.get("a"));
  if (h.get("c")) return partnerArticle(h.get("c"));
  const wk = ["club", "player"].find(k => Number(h.get(k)) > 0); WHO = wk ? { k: wk, id: Number(h.get(wk)) } : null;
  DESK = !WHO && DBY[h.get("d")] ? h.get("d") : ""; PART1 = DESK && (PARTS[h.get("s")] || CBY[h.get("s")]) ? h.get("s") : "";
  LG = !WHO && !DESK && CBY[h.get("lg")] ? h.get("lg") : ""; filt = GROUP[h.get("f")] ? h.get("f") : "all";
  feed(back);
}
const go = key => { NAV = true; DEPTH++; remember(); const u = at(key); if (location.pathname + location.hash !== u) history.pushState({ d: DEPTH }, "", u); route(); };
const moved = () => { if (location.href === LASTU) return; DEPTH = Number((history.state || {}).d) || 0; route(); };   // DEPTH: how many steps back stay inside the blog   // Back, Forward, or an address typed by hand
app.addEventListener("input", e => { if (e.target.id === "bq" || e.target.id === "bq2") onSearch(e.target); });
app.addEventListener("keydown", e => { if (e.key === "Escape" && /^bq2?$/.test(e.target.id || "")) { e.target.value = ""; onSearch(e.target); } });
app.addEventListener("click", e => {
  const q = s => e.target.closest(s); let b;
  if (q(".share [data-copy],.share a,button.fstar")) return;
  if (b = q("[data-clear]")) { e.preventDefault(); const i = b.parentNode.querySelector("input"); i.value = ""; onSearch(i); i.focus(); return; }
  if (b = q("[data-fs]")) { e.preventDefault(); go("f=explore"); return setTimeout(() => { const i = $("bq2"); if (i) i.focus(); }, 60); }
  if (b = q("[data-f]")) { e.preventDefault(); return go(b.dataset.f === "all" ? "" : "f=" + b.dataset.f); }
  if (b = q("[data-back]")) { if (VIEW === "search") { route(true); return; } if (DEPTH > 0) history.back(); else go(""); return; }
  if (q("[data-lgall]")) { LGALL = !LGALL; explore(); return; }
  if (q("[data-older]")) return moreItems(STEP);
  const card = q("[data-key]"), it = card && byKey(card.dataset.key);
  if (it) {
    if (b = q("[data-save]")) { const on = toggleSave(it.key); b.setAttribute("aria-pressed", String(on)); b.querySelector("span").textContent = on ? "Saved" : "Save"; return; }
    if (b = q("[data-share]")) return sharePost(b, it);
    if (b = q("[data-more]")) return moreMenu(b, it);
    if (b = q("[data-all]")) { const L = srcList(it.x); b.closest(".tx").innerHTML = it.x.sections.filter(s => s.p).map(s => `<p>${esc(s.p)}</p>`).join("") + (L ? `<p class="xcr">Sources: ${L}</p>` : ""); return; }
  }
  const a = q("a[href]");
  if (a) { const k = keyIn(a.getAttribute("href")); if (k !== null && !(e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); go(k); } return; }
  // a tap anywhere on a post opens it
  if (it && card.classList.contains("xp") && !q("button,input,label,select") && !String(getSelection())) go(it.key);
});
if (!$("xm")) app.innerHTML = `<div class="x3"><div class="xn" id="xn" role="navigation" aria-label="Blog"></div><section class="xm" id="xm"><div class="ld"><div class="xspin"></div></div></section><aside class="xr" id="xr"></aside></div><div class="xb5" id="xb" role="navigation" aria-label="Blog sections"></div>`;
const J = (u, d) => fetch(u).then(r => r.ok ? r.json() : Promise.reject(r.status)).catch(e => { if (d === undefined) throw e; return d; });
Promise.all([J("data/blog.json"), J("data/stories.json", {}), J("data/partners.json", { articles: [] }), J("data/blog_photos.json", { photos: {} })]).then(([b, st, pa, bp]) => {
  PART = pa.articles || []; ST = st.st || []; REACH = st.w || {}; CW = st.cw || {}; Object.assign(DN, st.nd); Object.assign(PEOPLE, st.np); (st.desks || []).forEach(d => { DC[d.id] = d.k; });
  NEWS = b.articles.filter(isNews); OFF = b.articles.filter(a => !isNews(a)); UPD = b.updated; const PD = st.pd || {}, GR = st.g || {};
  const BP = (bp && bp.photos) || {};  // Commons photos picked per story (blog_photos_data.py); they replace any older automatic pick
  NEWS.forEach(a => { if (okPhoto(BP[a.slug])) a.photo = BP[a.slug]; }); PART.forEach(a => { if (okPhoto(BP[a.id])) a.photo = BP[a.id]; if (PD[a.id]) Object.assign(a, PD[a.id]);  (a.dk || []).forEach(d => { DC[d] = (DC[d] || 0) + 1; }); }); ST.forEach(a => { if (a.g && GR[a.g]) a.photo = GR[a.g]; });
  if (PAGE && !allOwn().some(x => x.slug === PAGE.slug)) (PAGE.k === "s" ? ST : isNews(PAGE.x) ? NEWS : OFF).push(PAGE.x);   // an older story keeps its page
  if (PAGE) { const x = allOwn().find(x => x.slug === PAGE.slug); if (!x.u) x.u = PAGE.u; }
  route(); side(); addEventListener("hashchange", moved); addEventListener("popstate", moved);
  // names in the ranking cards -> badges, faces and player pages
  const ids = J("data/stories/ids.json", { p: {}, t: {} }).then(d => { Object.entries(d.t).forEach(([n, i]) => { TEAM.set(norm(n), i); CLUBN[i] = CLUBN[i] || n; }); Object.entries(d.p).forEach(([k, i]) => { const c = k.lastIndexOf("|"), n = norm(k.slice(0, c)), t = TEAM.get(norm(k.slice(c + 1))); PID.set(n + "|" + t, i); PIDN.set(n, i); }); GL = true; paint(app); });
  // our own free-licence player faces; the file loads after the posts are on screen
  const faces = new Promise(r => { const s = document.createElement("script"); s.src = "faces.js"; s.onload = () => (FO() ? FO().ready : Promise.resolve()).then(r); s.onerror = r; document.head.append(s); });
  Promise.all([ids, faces]).then(() => { FR = true; app.querySelectorAll(".fc[data-ok]:not([data-c=''])").forEach(e => { if (e.dataset.pn && !e.querySelector(".opf-fc")) delete e.dataset.ok; }); fillFaces(app); });
  const soft = () => { if (VIEW === "feed" && scrollY < 260) feed(true); else left(); };   // new information never moves what someone is reading
  const f = F(); if (f) { let first = true; f.on(() => { const any = f.signedIn(); FY = null; if (first) { first = false; if (any) { side(); if (VIEW === "feed") soft(); } return; } left(); if (VIEW === "feed" && !WHO && !DESK && !LG && filt === "following") feed(true); }); }
  ACCT.ready.then(async s => {
    S = s;
    side();
    if (CUR) return; soft();
  });
}).catch(e => { console.error(e); if (PRE && PRE.isConnected) return; $("xm").innerHTML = `<div class="ld">The blog couldn't load. Please refresh.</div>`; });

