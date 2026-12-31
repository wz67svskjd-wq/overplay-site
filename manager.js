/* Overplay Manager engine, part 1: state, random numbers, dates, players, clubs, values.
   The engine is plain JS with no DOM access, so the same files run in the browser and in the Node stress test.
   All engine parts share one namespace object, MG, and one live save, MG.S. */
"use strict";
var MG = (typeof MG !== "undefined" && MG) || {};
(function (M) {
  M.VERSION = 2;
  M.EPOCH = Date.UTC(2026, 6, 1);           // day 0 = 1 July 2026
  M.DAY = 864e5;
  M.LEAGUES = ["eng.1", "esp.1", "ger.1", "ita.1", "fra.1", "por.1", "ned.1", "bel.1", "tur.1", "cze.1", "eng.2", "esp.2", "ger.2"];
  M.COUNTRY_CODE = { England: "eng", Spain: "esp", Germany: "ger", Italy: "ita", France: "fra", Portugal: "por", Netherlands: "ned", Belgium: "bel", Turkey: "tur", Czechia: "cze" };
  M.CUP_NAMES = { eng: "FA Cup", esp: "Copa del Rey", ger: "DFB-Pokal", ita: "Coppa Italia", fra: "Coupe de France", por: "Taça de Portugal", ned: "KNVB Cup", bel: "Belgian Cup", tur: "Turkish Cup", cze: "Czech Cup" };
  M.SUPER_NAMES = { eng: "Community Shield", esp: "Supercopa de España", ger: "DFL-Supercup", ita: "Supercoppa Italiana", fra: "Trophée des Champions", por: "Supertaça", ned: "Johan Cruijff Schaal", bel: "Belgian Super Cup", tur: "Turkish Super Cup", cze: "Czech Super Cup" };
  M.EURO = { ucl: "Champions League", uel: "Europa League", uecl: "Conference League", usc: "UEFA Super Cup" };
  // money in euros. League income per club and season (TV + commercial pool), in millions.
  M.LEAGUE_MONEY = { "eng.1": 120, "esp.1": 70, "ger.1": 62, "ita.1": 58, "fra.1": 40, "por.1": 14, "ned.1": 13, "bel.1": 10, "tur.1": 18, "cze.1": 4, "eng.2": 20, "esp.2": 7, "ger.2": 13 };
  // what the same player earns in each league. The gaps between England, Spain, Germany and Italy follow the published 2025/26 league totals
  // (2.41, 1.46, 1.20 and 1.17 billion euros); the smaller leagues are estimates. WAGE_TOP: how far the giants pay above the rest of their league.
  M.WAGE_FACTOR = { "eng.1": 1.5, "esp.1": 1.25, "ger.1": 1.35, "ita.1": 1.12, "fra.1": 1.1, "por.1": 0.55, "ned.1": 0.67, "bel.1": 0.7, "tur.1": 1, "cze.1": 0.3, "eng.2": 1, "esp.2": 0.55, "ger.2": 0.6, "": 0.45 };
  M.WAGE_TOP = { "eng.1": 0.2, "esp.1": 0.4, "ger.1": 0.35, "fra.1": 0.5, "por.1": 0.6 };
  M.WAGE_OLD = { "eng.1": 1.5, "esp.1": 1.1, "ger.1": 1.1, "ita.1": 1.05, "fra.1": 0.95, "por.1": 0.5, "ned.1": 0.55, "bel.1": 0.5, "tur.1": 0.75, "cze.1": 0.3, "eng.2": 0.6, "esp.2": 0.35, "ger.2": 0.45 };  // careers from before 23 December 2026
  M.leaguePay = function (c) { return (M.WAGE_FACTOR[c ? c.lg : ""] || 0.45) * (c ? 1 + (M.WAGE_TOP[c.lg] || 0) * Math.max(0, c.rep - 72) / 20 : 1); };

  // ---------- random numbers (seeded, stored in the save so a career replays the same way) ----------
  M.rnd = function () {
    var S = M.S; var t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  M.ri = function (a, b) { return a + Math.floor(M.rnd() * (b - a + 1)); };
  M.pick = function (a) { return a[Math.floor(M.rnd() * a.length)]; };
  M.chance = function (p) { return M.rnd() < p; };
  M.gauss = function () { var u = 1 - M.rnd(), v = M.rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  M.poisson = function (l) { var L = Math.exp(-l), k = 0, p = 1; do { k++; p *= M.rnd(); } while (p > L); return k - 1; };
  M.shuffle = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(M.rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  M.wpick = function (items, w) {  // weighted pick; w = array of weights or function
    var tot = 0, ws = [], i;
    for (i = 0; i < items.length; i++) { var x = typeof w === "function" ? w(items[i]) : w[i]; x = x > 0 ? x : 0; ws.push(x); tot += x; }
    if (tot <= 0) return items.length ? items[Math.floor(M.rnd() * items.length)] : null;
    var r = M.rnd() * tot;
    for (i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  };
  M.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  // ---------- dates ----------
  M.date = function (d) { return new Date(M.EPOCH + d * M.DAY); };
  M.dayOf = function (y, m, dd) { return Math.round((Date.UTC(y, m, dd) - M.EPOCH) / M.DAY); };  // m is 0-based
  M.seasonStart = function (y) { return M.dayOf(y, 6, 1); };
  M.seasonOf = function (d) { var dt = M.date(d), y = dt.getUTCFullYear(); return dt.getUTCMonth() >= 6 ? y : y - 1; };
  M.weekShift = function (y) { return 7 * Math.round((M.seasonStart(y) - M.seasonStart(2026)) / 7); };  // keeps weekdays of the 2026/27 calendar
  M.MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  M.MONTHS_L = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  M.WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  M.fmtDate = function (d, long) { var t = M.date(d); return t.getUTCDate() + " " + (long ? M.MONTHS_L : M.MONTHS)[t.getUTCMonth()] + " " + t.getUTCFullYear(); };
  M.slabel = function (y) { return y + "/" + String(y + 1).slice(2); };
  M.age = function (p, d) { return Math.floor(((d == null ? M.S.d : d) - p.bd) / 365.25); };

  // ---------- money ----------
  M.money = function (v) {
    var a = Math.abs(v), s = v < 0 ? "-" : "";
    if (a >= 1e9) return s + "€" + (a / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return s + "€" + (a >= 1e8 ? Math.round(a / 1e6) : (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")) + "M";
    if (a >= 1e3) return s + "€" + Math.round(a / 1e3) + "K";
    return s + "€" + Math.round(a);
  };
  M.roundFee = function (v) {  // fees and values in steps that look like real negotiations
    if (v >= 1e8) return Math.round(v / 5e6) * 5e6;
    if (v >= 2e7) return Math.round(v / 1e6) * 1e6;
    if (v >= 2e6) return Math.round(v / 1e5) * 1e5;
    if (v >= 2e5) return Math.round(v / 5e4) * 5e4;
    return Math.max(0, Math.round(v / 1e4) * 1e4);
  };
  M.roundWage = function (v) { return v >= 1e5 ? Math.round(v / 5e3) * 5e3 : v >= 1e4 ? Math.round(v / 500) * 500 : Math.max(500, Math.round(v / 100) * 100); };

  // ---------- positions ----------
  M.POS = ["GK", "RB", "CB", "LB", "CDM", "CM", "CAM", "RW", "LW", "ST"];
  M.POSNAME = { GK: "goalkeeper", RB: "right-back", CB: "centre-back", LB: "left-back", RWB: "right wing-back", LWB: "left wing-back", CDM: "holding midfielder", CM: "midfielder", CAM: "attacking midfielder", RM: "right midfielder", LM: "left midfielder", RW: "right winger", LW: "left winger", ST: "striker", CF: "forward" };
  M.GROUP = { GK: "GK", RB: "DEF", CB: "DEF", LB: "DEF", RWB: "DEF", LWB: "DEF", CDM: "MID", CM: "MID", CAM: "MID", RM: "MID", LM: "MID", RW: "ATT", LW: "ATT", ST: "ATT", CF: "ATT" };
  // penalty (OVR points) for a player of natural position `nat` playing in slot `slot`
  // the same job on the same side costs nothing (left wing and left midfield, full-back and wing-back)
  var NEAR = {
    GK: {}, CB: { CDM: 5, RB: 5, LB: 5, RWB: 8, LWB: 8, CM: 10 },
    RB: { RWB: 0, LB: 4, CB: 5, RM: 3, LWB: 4, CDM: 8, RW: 6, CM: 10 }, LB: { LWB: 0, RB: 4, CB: 5, LM: 3, RWB: 4, CDM: 8, LW: 6, CM: 10 },
    CDM: { CM: 1, CB: 5, CAM: 6, RB: 8, LB: 8, RM: 9, LM: 9 }, CM: { CDM: 2, CAM: 2, RM: 4, LM: 4, CF: 8, RW: 7, LW: 7, ST: 11, CB: 10 },
    CAM: { CM: 3, CF: 2, RM: 4, LM: 4, RW: 4, LW: 4, ST: 6, CDM: 8 },
    RW: { RM: 0, LW: 2, LM: 2, CF: 4, CAM: 4, ST: 5, RWB: 8, CM: 9 }, LW: { LM: 0, RW: 2, RM: 2, CF: 4, CAM: 4, ST: 5, LWB: 8, CM: 9 },
    ST: { CF: 0, RW: 5, LW: 5, CAM: 5, RM: 7, LM: 7, CM: 12 },
    // only as a second position (nobody has one of these as his main one)
    LM: { LW: 0, RM: 2, LWB: 3, RW: 2, CAM: 4, CM: 5, LB: 6, ST: 7 }, RM: { RW: 0, LM: 2, RWB: 3, LW: 2, CAM: 4, CM: 5, RB: 6, ST: 7 },
    LWB: { LB: 0, LM: 2, RWB: 4, RB: 4, LW: 5, CB: 7 }, RWB: { RB: 0, RM: 2, LWB: 4, LB: 4, RW: 5, CB: 7 }
  };
  M.posPen = function (nat, slot) {
    if (nat === slot) return 0;
    if (nat === "GK" || slot === "GK") return 45;
    var n = NEAR[nat] && NEAR[nat][slot];
    return n != null ? n : 20;
  };
  // the same for one player: he loses nothing in the other positions he really plays (p.alt), half in those he has filled in (p.alt2), and is measured from the nearest one
  M.penFor = function (p, slot) {
    var v = M.posPen(p.pos, slot), a = p.alt, i;
    if (v && a && p.pos !== "GK") for (i = 0; i < a.length; i++) v = Math.min(v, M.posPen(a[i], slot));
    if (v && p.alt2 && p.alt2.indexOf(slot) >= 0) v = Math.min(3, Math.floor((v - 1) / 2));  // he has really started there a few times: under half of it, never more than 3
    return v;
  };
  // "LM CAM ~LB": plays left midfield and attacking midfield too, and has filled in at left-back
  M.setAlt = function (p, txt) {
    var a = [], b = []; String(txt || "").split(" ").forEach(function (q) { if (!q) return; if (q.charAt(0) === "~") b.push(q.slice(1)); else if (q !== p.pos) a.push(q); });
    if (a.length) { (p.alt || []).forEach(function (q) { if (a.indexOf(q) < 0) a.push(q); }); p.alt = a; } if (b.length) p.alt2 = b; else delete p.alt2;
  };
  M.plays = function (p, slot) { return p.pos === slot || !!(p.alt && p.alt.indexOf(slot) >= 0); };
  // generated players: some of them have a second position, most do not (fixed by their number, so it never changes)
  var ALSO = { LW: [["LM", 0.5], ["RW", 0.22], ["ST", 0.12], ["CAM", 0.12]], RW: [["RM", 0.5], ["LW", 0.22], ["ST", 0.12], ["CAM", 0.12]], ST: [["CAM", 0.1], ["LW", 0.08], ["RW", 0.08]],
    CAM: [["CM", 0.25], ["ST", 0.14], ["LM", 0.14], ["RM", 0.14]], CM: [["CDM", 0.35], ["CAM", 0.24]], CDM: [["CM", 0.45], ["CB", 0.1]], CB: [["RB", 0.08], ["LB", 0.06], ["CDM", 0.06]],
    RB: [["RWB", 0.4], ["CB", 0.1], ["RM", 0.08]], LB: [["LWB", 0.4], ["CB", 0.1], ["LM", 0.08]] };
  M.altGen = function (p) {
    var h = (Math.imul(p.id | 0, 2654435761) ^ 0x5bd1e995) >>> 0, out = [];
    (ALSO[p.pos] || []).forEach(function (x) { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; if ((h ^ (h >>> 13)) >>> 0 < x[1] * 4294967296) out.push(x[0]); });
    return out.slice(0, 2);
  };
  M.FORMATIONS = {  // slot position and pitch spot (x 0-100 left->right, y 0-100 own goal->opponent goal)
    "4-3-3": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CM", 70, 48], ["CDM", 50, 40], ["CM", 30, 48], ["RW", 80, 74], ["ST", 50, 82], ["LW", 20, 74]],
    "4-4-2": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["RM", 84, 54], ["CM", 60, 48], ["CM", 40, 48], ["LM", 16, 54], ["ST", 60, 80], ["ST", 40, 80]],
    "4-2-3-1": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CDM", 60, 40], ["CDM", 40, 40], ["RM", 80, 64], ["CAM", 50, 64], ["LM", 20, 64], ["ST", 50, 84]],
    "4-1-2-1-2": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CDM", 50, 38], ["CM", 70, 52], ["CM", 30, 52], ["CAM", 50, 66], ["ST", 60, 82], ["ST", 40, 82]],
    "4-1-4-1": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CDM", 50, 38], ["RM", 84, 58], ["CM", 62, 54], ["CM", 38, 54], ["LM", 16, 58], ["ST", 50, 84]],
    "4-5-1": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["RM", 84, 56], ["CM", 66, 50], ["CDM", 50, 42], ["CM", 34, 50], ["LM", 16, 56], ["ST", 50, 82]],
    "3-5-2": [["GK", 50, 5], ["CB", 72, 20], ["CB", 50, 18], ["CB", 28, 20], ["RWB", 88, 46], ["CM", 64, 50], ["CDM", 50, 40], ["CM", 36, 50], ["LWB", 12, 46], ["ST", 60, 80], ["ST", 40, 80]],
    "3-4-3": [["GK", 50, 5], ["CB", 72, 20], ["CB", 50, 18], ["CB", 28, 20], ["RM", 86, 50], ["CM", 60, 46], ["CM", 40, 46], ["LM", 14, 50], ["RW", 76, 76], ["ST", 50, 84], ["LW", 24, 76]],
    "5-3-2": [["GK", 50, 5], ["RWB", 88, 30], ["CB", 70, 20], ["CB", 50, 18], ["CB", 30, 20], ["LWB", 12, 30], ["CM", 68, 48], ["CDM", 50, 42], ["CM", 32, 48], ["ST", 60, 78], ["ST", 40, 78]],
    "4-4-1-1": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["RM", 84, 52], ["CM", 60, 46], ["CM", 40, 46], ["LM", 16, 52], ["CAM", 50, 66], ["ST", 50, 85]],
    "4-2-1-3": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CDM", 60, 40], ["CDM", 40, 40], ["CAM", 50, 60], ["RW", 80, 74], ["ST", 50, 84], ["LW", 20, 74]],
    "4-2-2-2": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CDM", 60, 40], ["CDM", 40, 40], ["CAM", 74, 62], ["CAM", 26, 62], ["ST", 60, 82], ["ST", 40, 82]],
    "4-1-3-2": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CDM", 50, 38], ["RM", 82, 58], ["CM", 50, 55], ["LM", 18, 58], ["ST", 60, 82], ["ST", 40, 82]],
    "4-3-1-2": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CM", 72, 46], ["CM", 50, 42], ["CM", 28, 46], ["CAM", 50, 64], ["ST", 60, 82], ["ST", 40, 82]],
    "4-3-2-1": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CM", 72, 44], ["CDM", 50, 40], ["CM", 28, 44], ["CAM", 66, 65], ["CAM", 34, 65], ["ST", 50, 84]],
    "4-2-4": [["GK", 50, 5], ["RB", 84, 26], ["CB", 62, 20], ["CB", 38, 20], ["LB", 16, 26], ["CM", 60, 46], ["CM", 40, 46], ["RW", 84, 74], ["ST", 60, 82], ["ST", 40, 82], ["LW", 16, 74]],
    "3-4-2-1": [["GK", 50, 5], ["CB", 72, 20], ["CB", 50, 18], ["CB", 28, 20], ["RWB", 88, 46], ["CM", 60, 44], ["CM", 40, 44], ["LWB", 12, 46], ["CAM", 68, 66], ["CAM", 32, 66], ["ST", 50, 84]],
    "3-4-1-2": [["GK", 50, 5], ["CB", 72, 20], ["CB", 50, 18], ["CB", 28, 20], ["RWB", 88, 46], ["CM", 60, 44], ["CM", 40, 44], ["LWB", 12, 46], ["CAM", 50, 63], ["ST", 60, 82], ["ST", 40, 82]],
    "3-1-4-2": [["GK", 50, 5], ["CB", 72, 20], ["CB", 50, 18], ["CB", 28, 20], ["CDM", 50, 37], ["RM", 86, 54], ["CM", 63, 52], ["CM", 37, 52], ["LM", 14, 54], ["ST", 60, 82], ["ST", 40, 82]],
    "5-4-1": [["GK", 50, 5], ["RWB", 88, 28], ["CB", 70, 20], ["CB", 50, 18], ["CB", 30, 20], ["LWB", 12, 28], ["RM", 82, 54], ["CM", 60, 46], ["CM", 40, 46], ["LM", 18, 54], ["ST", 50, 82]],
    "5-2-3": [["GK", 50, 5], ["RWB", 88, 30], ["CB", 70, 20], ["CB", 50, 18], ["CB", 30, 20], ["LWB", 12, 30], ["CM", 60, 46], ["CM", 40, 46], ["RW", 78, 74], ["ST", 50, 82], ["LW", 22, 74]],
    "5-2-1-2": [["GK", 50, 5], ["RWB", 88, 30], ["CB", 70, 20], ["CB", 50, 18], ["CB", 30, 20], ["LWB", 12, 30], ["CM", 62, 44], ["CM", 38, 44], ["CAM", 50, 62], ["ST", 60, 82], ["ST", 40, 82]]
  };
  // ---------- a shape of your own ----------
  // It is written out as its eleven positions, "GK-RB-CB-CB-LB-CDM-CM-CM-CAM-ST-ST", so it needs nothing else to be saved, played or read back.
  var ORD = ["GK", "RB", "RWB", "CB", "LB", "LWB", "CDM", "RM", "CM", "CAM", "LM", "RW", "ST", "CF", "LW"], OWN = {}, MOST = { GK: 1, RB: 1, RWB: 1, LB: 1, LWB: 1, CB: 3, CDM: 3, RM: 1, CM: 3, CAM: 3, LM: 1, RW: 1, ST: 3, LW: 1 };
  var ROW = { CB: [20, 14], CDM: [40, 11], CM: [48, 13], CAM: [64, 15], ST: [82, 10] };  // height, and half the room between two of them
  var count = function (l, r) { return l.filter(function (p) { return r.test(p); }).length; };
  function lay(l) {  // the places of a shape of your own on the pitch
    var three = count(l, /^CB$/) > 2, n = {}, k = {}; l.forEach(function (p) { n[p] = (n[p] || 0) + 1; });
    return l.map(function (p) {
      var i = k[p] = (k[p] || 0) + 1; i--;
      if (p === "GK") return [p, 50, 5]; if (/^[RL]B$/.test(p)) return [p, p === "RB" ? 84 : 16, 26]; if (/WB$/.test(p)) return [p, p === "RWB" ? 88 : 12, three ? 44 : 32];
      if (/^[RL]M$/.test(p)) return [p, p === "RM" ? 84 : 16, 56]; if (/^[RL]W$/.test(p)) return [p, p === "RW" ? 80 : 20, 74];
      var r = ROW[p] || ROW.ST, w = n[p] === 3 ? Math.max(20, r[1] * 1.6) : r[1], x = 50 + ((n[p] - 1) / 2 - i) * (n[p] === 3 ? w : 2 * w); return [p, Math.round(x), r[0] - (p === "CB" && n[p] === 3 && i === 1 ? 2 : 0)];
    });
  }
  M.shape11 = function (f) {  // the eleven places of a shape: one of the list, or one of your own
    var F = M.FORMATIONS[f]; if (F) return F; if (OWN[f]) return OWN[f]; var l = String(f || "").split("-");
    return l.length === 11 && l[0] === "GK" && l.every(function (p) { return MOST[p]; }) ? OWN[f] = lay(l) : M.FORMATIONS["4-3-3"];
  };
  M.isOwn = function (f) { return !M.FORMATIONS[f] && String(f || "").split("-").length === 11; };
  M.shapeName = function (f) {  // how it is written: 4-2-3-1
    if (!M.isOwn(f)) return f; var l = f.split("-"), wb = count(l, /WB$/), three = count(l, /^CB$/) > 2, am = count(l, /^CAM$/), wide = count(l, /^[RL]M$/);
    return [count(l, /^(CB|RB|LB)$/) + (three ? 0 : wb), count(l, /^(CDM|CM)$/) + (three ? wb : 0) + (am ? 0 : wide), am ? am + wide : 0, count(l, /^(RW|LW|ST|CF)$/)].filter(Boolean).join("-");
  };
  M.shapeFault = function (l) {  // what a team cannot do without, or ""
    var n = {}, d = count(l, /^([RL]?W?B|CB)$/), m = count(l, /^(CDM|CM|CAM|RM|LM)$/), a = count(l, /^(RW|LW|ST|CF)$/); l.forEach(function (p) { n[p] = (n[p] || 0) + 1; });
    if (count(l, /^GK$/) !== 1) return "You need one goalkeeper."; var full = l.filter(function (p) { return n[p] > (MOST[p] || 0); })[0]; if (full) return "There is no room for another " + M.POSNAME[full] + ".";
    if (n.RB && n.RWB || n.LB && n.LWB) return "One man is enough on that side of the defence."; if ((n.CB || 0) < 2) return "Keep at least two centre-backs."; if (d < 3) return "Keep at least three defenders."; if (d > 5) return "Five defenders is the most."; if (m < 2) return "Keep at least two midfielders."; if (a < 1) return "Keep at least one forward."; if (a > 4) return "Four forwards is the most."; return "";
  };
  // men in places, [{id, pos, x}]: the listed shape with exactly these places, or one of your own; the order from right to left stays
  M.seat = function (men, prefer) {
    var key = function (l) { return l.map(function (p) { return ORD.indexOf(p) + 10; }).sort().join(); }, pl = men.map(function (o) { return o.pos; }), k = key(pl), F = M.FORMATIONS, fit = function (f) { return F[f] && key(F[f].map(function (s) { return s[0]; })) === k; };
    var form = fit(prefer) ? prefer : Object.keys(F).filter(fit)[0], by = men.slice().sort(function (a, b) { return ORD.indexOf(a.pos) - ORD.indexOf(b.pos) || b.x - a.x; }); if (!form) form = by.map(function (o) { return o.pos; }).join("-");
    var used = [], S11 = M.shape11(form), slots = new Array(11).fill(null);
    S11.map(function (s, i) { return [s, i]; }).sort(function (a, b) { return b[0][1] - a[0][1]; }).forEach(function (q) { var o = by.filter(function (x) { return x.pos === q[0][0] && used.indexOf(x) < 0; })[0]; if (o) { used.push(o); slots[q[1]] = o.id == null ? null : o.id; } });
    return { form: form, slots: slots };
  };
  M.moveTo = function (form, slots, i, pos) {  // the man in place i goes to another position: {form, slots}, or {err}
    var F = M.shape11(form); if (F[i][0] === "GK" || pos === "GK") return { err: "Your goalkeeper stays in goal." };
    var l = F.map(function (s, j) { return j === i ? pos : s[0]; }), e = M.shapeFault(l); if (e) return { err: e };
    return M.seat(F.map(function (s, j) { return { id: slots[j], pos: l[j], x: j === i ? s[1] + 0.5 * (s[1] > 50 ? -1 : 1) : s[1] }; }), form);
  };
  // slot weights in team attack / defence / midfield ratings
  M.W_ATT = { GK: 0, CB: 0.12, RB: 0.35, LB: 0.35, RWB: 0.5, LWB: 0.5, CDM: 0.35, CM: 0.65, RM: 0.8, LM: 0.8, CAM: 0.95, RW: 1, LW: 1, CF: 1, ST: 1.05 };
  M.W_DEF = { GK: 1.3, CB: 1.1, RB: 0.85, LB: 0.85, RWB: 0.65, LWB: 0.65, CDM: 0.9, CM: 0.5, RM: 0.3, LM: 0.3, CAM: 0.22, RW: 0.15, LW: 0.15, CF: 0.12, ST: 0.1 };
  M.W_MID = { GK: 0, CB: 0.15, RB: 0.25, LB: 0.25, RWB: 0.35, LWB: 0.35, CDM: 0.9, CM: 1, RM: 0.6, LM: 0.6, CAM: 0.85, RW: 0.4, LW: 0.4, CF: 0.3, ST: 0.2 };
  M.ATTR = { out: ["PAC", "SHO", "PAS", "DRI", "DEF", "PHY"], gk: ["DIV", "HAN", "KIC", "REF", "SPD", "POS"] };

  // ---------- player value and wage (game scale; not Overplay Value) ----------
  // price by overall at 27-28, in millions, fitted to Overplay Value for about 4,600 real players (test/values.js)
  M.WORTH = [[45, 0.02], [55, 0.1], [62, 0.3], [70, 1.2], [75, 2.8], [78, 6.3], [81, 13.5], [84, 27], [86, 42], [88, 63], [90, 98], [92, 140], [96, 210]];
  M.value = function (p, d) {
    var a = M.age(p, d), o = p.ovr, w = M.WORTH, i = 1; while (i < w.length - 1 && o > w[i][0]) i++;
    var v = 1e6 * w[i - 1][1] * Math.pow(w[i][1] / w[i - 1][1], Math.max(0, o - w[i - 1][0]) / (w[i][0] - w[i - 1][0]));
    var af = a <= 19 ? 1.7 : a <= 21 ? 1.55 : a <= 23 ? 1.32 : a <= 26 ? 1.1 : a <= 28 ? 1 : a === 29 ? 0.78 : a === 30 ? 0.65 : a === 31 ? 0.47 : a === 32 ? 0.36 : a === 33 ? 0.36 : 0.3; if (af > 1 && o >= 88) af = 1 + (af - 1) * 0.65;
    var pf = a <= 24 ? 1 + Math.max(0, p.pot - o) * 0.045 : 1;
    var cf = p.ce != null ? (p.ce - M.seasonOf(d == null ? M.S.d : d) <= 0 ? 0.65 : p.ce - M.seasonOf(d == null ? M.S.d : d) === 1 ? 0.88 : 1) : 1;
    if (p.inj > 60) cf *= 0.85;
    return M.roundFee(Math.max(10000, v * af * pf * cf));
  };
  M.baseWage = function (p, tid) {
    var c = M.S.c[tid];
    var w = 250 * Math.exp(0.135 * (p.ovr - 45)) * M.leaguePay(c) * (c ? 0.7 + c.rep / 160 : 1);
    if (M.age(p) <= 20) w *= 0.7;
    return M.roundWage(w);
  };
  M.stars = function (rep) { return M.clamp(Math.round((0.5 + rep / 22) * 2) / 2, 0.5, 5); };

  // ---------- squad roles (FIFA 17 style), with the share of minutes each role expects ----------
  M.ROLES = ["Crucial", "Important", "Rotation", "Sporadic", "Prospect"];
  M.ROLE_MIN = [0.75, 0.55, 0.3, 0.1, 0.1];
  M.roleFor = function (p, c) {  // the role a player expects at this club
    var lvl = M.clubLevel(c.id), a = M.age(p);
    if (a <= 20 && p.ovr < lvl - 3) return 4;
    if (p.ovr >= lvl + 3) return 0;
    if (p.ovr >= lvl - 1) return 1;
    if (p.ovr >= lvl - 5) return 2;
    return 3;
  };

  // ---------- form/morale labels ----------
  M.formLabel = function (f) { return f >= 7.3 ? "Excellent" : f >= 6.95 ? "Good" : f >= 6.6 ? "Okay" : f >= 6.3 ? "Poor" : "Very poor"; };
  M.moraleLabel = function (m) { return m >= 80 ? "Very happy" : m >= 62 ? "Happy" : m >= 45 ? "Content" : m >= 28 ? "Unhappy" : "Leaving"; };

  // ---------- club helpers ----------
  M.clubLevel = function (tid) {  // average OVR of the club's best XI by natural positions (cached until the squad or a rating changes)
    var S = M.S, c = S.c[tid];
    if (c._lvl && c._lvlD !== -1) return c._lvl;
    var ps = c.sq.map(function (id) { return S.p[id]; }).filter(Boolean).sort(function (a, b) { return b.ovr - a.ovr; });
    var need = { GK: 1, DEF: 4, MID: 3, ATT: 3 }, got = { GK: 0, DEF: 0, MID: 0, ATT: 0 }, sum = 0, n = 0;
    ps.forEach(function (p) { var g = M.GROUP[p.pos]; if (got[g] < need[g]) { got[g]++; sum += p.ovr; n++; } });
    var lvl = n ? sum / n : 60;
    if (n < 11) lvl = (sum + (11 - n) * 50) / 11;
    c._lvl = lvl; c._lvlD = S.d;
    return lvl;
  };
  M.clubName = function (tid) { var c = M.S.c[tid]; return c ? c.n : "Free agent"; };
  M.leagueName = function (code) { var l = M.S.leagues[code]; return l ? l.name : code; };
  M.compName = function (cid) {
    var S = M.S;
    if (S.leagues[cid]) return S.leagues[cid].name;
    if (M.EURO[cid]) return M.EURO[cid];
    var k = cid.split(".");
    if (k[1] === "cup") return M.CUP_NAMES[k[0]];
    if (k[1] === "sup") return M.SUPER_NAMES[k[0]];
    if (k[1] === "po") return (S.leagues[k[0] + ".2"] ? S.leagues[k[0] + ".2"].name : "") + " play-off";
    if (k[1] === "rpo") return "Relegation play-off";
    return cid;
  };

  // ---------- generated people (youth intakes, regens, coaches): real first names and surnames recombined ----------
  M.genName = function (flag) {
    var W = M.W, pool = (W.names && (W.names[flag] || W.names[M.pick(Object.keys(W.names))]));
    var a = M.pick(pool[0]), b = M.pick(pool[1]), tries = 0;
    while (M.S.names && M.S.names[a + " " + b] && tries++ < 8) { a = M.pick(pool[0]); b = M.pick(pool[1]); }
    return a + " " + b;
  };

  M.newPlayerId = function () { return M.S.nextPid++; };
})(MG);
if (typeof module !== "undefined") module.exports = MG;

/* Overplay Manager engine, part 2: new career, competitions, fixtures, tables, knockout ties, qualification. */
"use strict";
var MG = (typeof MG !== "undefined" && MG) || {};
(function (M) {
  // European places (league phase) per country, by league position; the rest of each 36 come from the guest clubs.
  M.EURO_SLOTS = {
    eng: [4, 2, 1], esp: [4, 2, 1], ita: [4, 2, 1], ger: [4, 2, 1], fra: [4, 2, 1],
    por: [3, 2, 1], ned: [2, 2, 2], bel: [2, 2, 1], tur: [1, 2, 2], cze: [1, 1, 2]
  };
  // promotion / relegation between the playable divisions: [top, second, direct places, play-off kind]
  M.PROMO = [
    { top: "eng.1", sec: "eng.2", down: 3, up: 2, po: "four" },
    { top: "esp.1", sec: "esp.2", down: 3, up: 2, po: "four" },
    { top: "ger.1", sec: "ger.2", down: 2, up: 2, po: "rel" }
  ];
  M.reserveTeam = function (n) { return / (II|B)$/.test(n); };

  // ---------------- new career ----------------
  M.addReal = function (r, col) {  // one real player from world.json into his club
      var S = M.S;
      var bd = r[col.born] ? Math.round((Date.parse(r[col.born] + "T00:00:00Z") - M.EPOCH) / M.DAY) : Math.round(-(r[col.age] + 0.5) * 365.25);
      var p = { id: r[col.id], n: r[col.n], tid: String(r[col.tid]), flag: r[col.flag] || "", bd: bd, pos: r[col.pos], ovr: r[col.ovr], pot: r[col.pot],
        at: [r[col.a1], r[col.a2], r[col.a3], r[col.a4], r[col.a5], r[col.a6]], h: r[col.h] || 0, ph: r[col.ph] ? 1 : 0, gen: 0 };
      if (col.alt != null && r[col.alt]) M.setAlt(p, r[col.alt]);
      if (!S.c[p.tid]) return;
      S.p[p.id] = p; S.c[p.tid].sq.push(p.id);
      var own = col.own != null ? String(r[col.own] || "") : "";
      if (own && S.c[own] && own !== p.tid) { p.own = own; p.lu = M.seasonStart(2027) - 1; p.lw = 0; (S.c[own].lo = S.c[own].lo || []).push(p.id); }  // a real loan this season
      return p;
  };
  M.firstTerms = function (p) {
      var a = M.age(p), yrs = a >= 33 ? M.ri(0, 1) : a >= 30 ? M.ri(0, 2) : p.ovr >= 82 ? M.ri(2, 4) : a <= 20 ? M.ri(1, 4) : M.ri(0, 4);  // no real contract data: lengths are generated, longer for key players
      p.ce = 2026 + yrs; p.w = M.roundWage(M.baseWage(p, p.tid) * (0.85 + M.rnd() * 0.3));
      M.initPlayerState(p);
  };
  M.newGame = function (W, o) {
    M.W = W;
    var seed = (o.seed >>> 0) || 1;
    var S = M.S = { v: M.VERSION, rt: W.rt || 0, ad: (W.added || []).length, al: 2, wg: 2, fair: 1, nm: 1, id: o.id || ("c" + seed.toString(36)), rng: seed, created: Date.now(), d: 0, y: 2026,
      c: {}, p: {}, leagues: {}, comps: {}, fx: [], fxSeq: 1, news: [], inbox: [], inSeq: 1, nextPid: 9000000,
      tr: { offers: [], scout: [], short: [], log: [], seq: 1 }, hist: { seasons: [], bdo: [], records: {} }, names: {},
      flags: {}, mgr: null, user: null, stats: { matches: 0 } };
    var guestsByCty = {};
    // clubs
    Object.keys(W.clubs).forEach(function (id) {
      var r = W.clubs[id], lg = r[1], cty = r[2];
      var c = { id: id, n: r[0], lg: lg, cty: cty, cc: M.COUNTRY_CODE[cty] || "", crest: r[3], k1: r[4], k2: r[5], guest: r[7], str: r[6], sq: [], titles: {}, coach: null };
      var lb = lg ? ({ "eng.1": 4, "esp.1": 2, "ger.1": 2, "ita.1": 2, "fra.1": 0 }[lg] || (lg.slice(-1) === "2" ? -8 : -3)) : -4;
      var lt = 0, ut = 0, hl = W.history[lg] || {}, hu = W.history["uefa.champions"] || {};
      (hl.titles || []).forEach(function (t) { if (t[0] === id) lt = t[1]; });
      (hu.titles || []).forEach(function (t) { if (t[0] === id) ut = t[1]; });
      c.rep = M.clamp(Math.round(55 + 26 * r[6] + lb + Math.min(10, 2 * Math.log(1 + lt) + 3 * Math.log(1 + ut))), 12, 96);
      c.realTitles = { league: lt, ucl: ut };
      S.c[id] = c;
      if (c.guest) (guestsByCty[cty] = guestsByCty[cty] || []).push(id);
    });
    // players
    var col = {}; W.pcols.forEach(function (k, i) { col[k] = i; });
    W.players.forEach(function (r) { M.addReal(r, col); });
    // contracts, wages, morale, form, fitness
    Object.keys(S.p).forEach(function (id) { M.firstTerms(S.p[id]); });
    // fill guest clubs that we have few player records for with generated squad players (clearly marked as generated)
    Object.keys(S.c).forEach(function (id) {
      var c = S.c[id];
      while (c.sq.length < 22) M.genSquadPlayer(c, { pos: M.thinPos(c) });
      M.fillGaps(c, false);
      c.sq.forEach(function (pid) { S.p[pid].role = M.roleFor(S.p[pid], c); });
    });
    // leagues and the first season's real fixtures
    W.leagues.forEach(function (l) {
      S.leagues[l.code] = { code: l.code, name: l.name, cty: l.country, cc: M.COUNTRY_CODE[l.country], tier: l.tier, teams: l.teams.slice() };
    });
    S.tpl = {};  // calendar templates from the real 2026/27 dates (days since 1 July) used for later seasons
    W.leagues.forEach(function (l) {
      S.tpl[l.code] = l.rounds.map(function (r) {  // each round's real dates; postponed games are pulled back to the round's weekend
        var ds = r.map(function (m) { return m[0]; }).sort(function (a, b) { return a - b; }), md = ds[Math.floor(ds.length / 2)];
        return ds.map(function (d) { return Math.abs(d - md) <= 3 ? d : md; }).sort(function (a, b) { return a - b; });
      });
    });
    S.tplEuro = {};
    Object.keys(W.europe).forEach(function (k) { S.tplEuro[k] = W.europe[k].rounds.map(function (r) { return r.map(function (m) { return m[0]; }).sort(function (a, b) { return a - b; }); }); });
    S.guests = guestsByCty;
    // coaches
    Object.keys(S.c).forEach(function (id) { var c = S.c[id]; c.coach = M.newCoach(c, -M.ri(30, 900)); });
    // finances
    Object.keys(S.c).forEach(function (id) { M.initFinance(S.c[id]); });
    // reference shape of the world (top 100 and mean OVR) that the yearly re-rating keeps
    var all = Object.keys(S.p).map(function (id) { return S.p[id].ovr; }).sort(function (a, b) { return b - a; });
    S.ref = { q: [], n: all.length, pot: Object.keys(S.p).map(function (id) { return S.p[id]; }).filter(function (p) { var a = M.age(p); return a >= 18 && a <= 21; }).map(function (p) { return p.pot; }).sort(function (a, b) { return b - a; }) };  // 401 quantiles of today's OVR distribution, best first
    for (var qi = 0; qi <= 400; qi++) S.ref.q.push(all[Math.min(all.length - 1, Math.round(qi / 400 * (all.length - 1)))]);
    // every club's way of playing
    Object.keys(S.c).forEach(function (id) { M.styleFor(id); });
    // the season
    M.startSeason(2026, W);
    Object.keys(S.leagues).forEach(function (k) { M.setExpected(k); });
    // the manager
    M.news("The summer transfer window is open", "Clubs can sign players until 1 September.", "transfers");
    M.news("The " + M.slabel(2026) + " season begins", "Pre-season is under way. The league seasons start in August, the Champions League, Europa League and Conference League league phases in September.", "league");
    S.mgr = { n: o.name || "Manager", face: o.face || "", flag: o.flag || "", rep: 40, hist: [], trophies: [], conf: 60, tid: null };
    M.takeJob(o.tid, true);
    return S;
  };

  M.flagOfCountry = function (cty) {
    return { England: "gb-eng", Spain: "es", Germany: "de", Italy: "it", France: "fr", Portugal: "pt", Netherlands: "nl", Belgium: "be", Turkey: "tr", Czechia: "cz",
      Norway: "no", Austria: "at", Greece: "gr", Ukraine: "ua", Azerbaijan: "az", Slovakia: "sk", Scotland: "gb-sct", Switzerland: "ch", Denmark: "dk", Croatia: "hr",
      Serbia: "rs", Poland: "pl", Sweden: "se", Israel: "il", Cyprus: "cy", Hungary: "hu", Romania: "ro", Bulgaria: "bg", Slovenia: "si", Kazakhstan: "kz" }[cty] || "";
  };

  M.initPlayerState = function (p) {
    p.mor = 60 + M.ri(-8, 12); p.frm = 6.7; p.fit = 100; p.inj = 0; p.injn = ""; p.sus = 0; p.ycs = 0;
    p.st = M.emptyStats(); p.car = p.car || []; p.peak = Math.max(p.peak || 0, p.ovr); p.dv = 0; p.lr = []; p.sc = 0;
    p.tl = 0; p.since = p.since == null ? -M.ri(60, 1500) : p.since;
  };
  M.emptyStats = function () { return { ap: 0, mn: 0, g: 0, a: 0, cs: 0, rt: 0, yc: 0, rc: 0, mom: 0, lg: 0, lgg: 0 }; };

  M.newCoach = function (c, since) {  // q: how well he reads opponents and develops players (0-1); bigger clubs attract better coaches
    return { n: M.genName(M.flagOfCountry(c.cty)), since: since == null ? M.S.d : since, q: Math.round(100 * M.clamp(0.2 + c.rep / 170 + M.gauss() * 0.14, 0.08, 0.97)) / 100 };
  };
  M.DEPTH = { GK: 2, RB: 2, CB: 4, LB: 2, CDM: 2, CM: 3, CAM: 1, RW: 2, LW: 2, ST: 3 };  // a normal squad
  M.MIN = { GK: 2, RB: 1, CB: 3, LB: 1, MID: 4, ATT: 3 };                               // never fewer than this
  M.posCount = function (c) { var S = M.S, n = {}; M.POS.forEach(function (p) { n[p] = 0; }); c.sq.forEach(function (id) { var p = S.p[id]; if (p && p.tid === c.id) n[p.pos]++; }); return n; };
  M.thinPos = function (c) { var n = M.posCount(c), best = "CM", bv = -9; M.POS.forEach(function (p) { var v = (M.DEPTH[p] - n[p]) / M.DEPTH[p] + (p === "GK" && n[p] < 2 ? 2 : 0) + M.rnd() * 0.05; if (v > bv) { bv = v; best = p; } }); return best; };
  M.fillGaps = function (c, youth) {  // academy players for positions without cover (marked as generated)
    var n = M.posCount(c), out = [], add = function (pos) { var o = { pos: pos, age: youth ? M.ri(17, 19) : M.ri(18, 23) }; if (youth) o.youth = 1; var p = M.genSquadPlayer(c, o); if (youth) p.role = 4; n[pos]++; out.push(p); };
    ["GK", "RB", "LB", "CB"].forEach(function (k) { while (n[k] < M.MIN[k]) add(k); });
    while (n.CDM + n.CM + n.CAM < M.MIN.MID) add("CM");
    while (n.RW + n.LW + n.ST < M.MIN.ATT || n.ST < 1) add(n.ST < 1 ? "ST" : n.RW <= n.LW ? "RW" : "LW");
    return out;
  };
  M.genSquadPlayer = function (c, o) {  // a generated player for a club (youth intake or filler); o: {ovr, pot, age, pos, flag}
    var S = M.S; o = o || {};
    var lvl = c.sq.length ? M.clubLevel(c.id) : 60 + c.str * 8;
    var pos = o.pos || M.wpick(["GK", "CB", "CB", "RB", "LB", "CDM", "CM", "CM", "CAM", "RW", "LW", "ST", "ST"], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    var age = o.age || M.ri(18, 29);
    var ovr = o.ovr || Math.round(M.clamp(lvl - 6 + M.gauss() * 3, 45, 80));
    var grow = Math.max(0, (24 - age)) * 1.6;
    var pot = o.pot || Math.round(M.clamp(ovr + grow * (0.6 + M.rnd() * 0.6), ovr, 92));
    var flag = o.flag || M.flagOfCountry(c.cty) || "";
    var id = M.newPlayerId(), n = M.genName(flag);
    var p = { id: id, n: n, tid: c.id, flag: flag, bd: S.d - Math.round((age + M.rnd()) * 365.25), pos: pos, ovr: ovr, pot: pot, at: M.genAttrs(pos, ovr, age), h: 0, ph: 0, gen: 1, since: S.d }; p.alt = M.altGen(p); if (!p.alt.length) delete p.alt;
    p.ce = M.seasonOf(S.d) + (o.youth ? 3 : M.ri(1, 3)); p.w = M.baseWage(p, c.id);
    M.initPlayerState(p); p.since = S.d;
    S.p[id] = p; S.names[n] = 1; c.sq.push(id); c._lvlD = -1;
    return p;
  };
  var TPL = { ST: [2, 4, -8, 0, -38, 1], RW: [7, -2, -3, 4, -38, -9], LW: [7, -2, -3, 4, -38, -9], CAM: [-1, -1, 3, 3, -32, -10], CM: [-6, -8, 3, 0, -6, -2],
    CDM: [-9, -14, 0, -5, 2, 3], LB: [4, -24, -5, -4, -1, -3], RB: [4, -24, -5, -4, -1, -3], CB: [-12, -32, -12, -18, 3, 4], GK: [2, -1, -8, 3, -18, 0] };
  M.genAttrs = function (pos, ovr, age) {
    return TPL[pos].map(function (t, i) { var v = ovr + t + (i === 0 && pos !== "GK" ? M.clamp((25 - age) * 0.7, -6, 5) : 0) + M.gauss() * 3; return Math.round(M.clamp(v, 15, 97)); });
  };

  M.initFinance = function (c) {
    var S = M.S, inc = (M.LEAGUE_MONEY[c.lg] || 5) * 1e6;
    var wages = c.sq.reduce(function (s, id) { return s + (S.p[id] ? S.p[id].w : 0); }, 0);
    c.bal = M.roundFee(inc * (0.35 + c.rep / 110) + wages * 20);
    c.tb = M.roundFee(Math.max(1e5, c.bal * (0.35 + c.rep / 400)));
    c.wb = M.roundWage(wages * 1.08);
    c.fin = { tv: 0, gate: 0, prize: 0, spon: 0, tin: 0, tout: 0, wages: 0, run: 0 };
  };

  // ---------------- fixtures ----------------
  M.addFx = function (d, comp, rd, h, a, extra) {
    var S = M.S, f = { i: S.fxSeq++, d: d, c: comp, rd: rd, h: h, a: a, hg: null, ag: null };
    if (extra) for (var k in extra) f[k] = extra[k];
    S.fx.push(f); if (S._fxDay) (S._fxDay[d] = S._fxDay[d] || []).push(f);
    return f;
  };
  M.indexFx = function () {
    var S = M.S; S._fxDay = {}; S._fxById = {};
    S.fx.forEach(function (f) { (S._fxDay[f.d] = S._fxDay[f.d] || []).push(f); S._fxById[f.i] = f; });
  };
  M.fxById = function (i) { var S = M.S; if (!S._fxById || !S._fxById[i]) M.indexFx(); return S._fxById[i]; };
  M.busy = function (tid, d) {  // does the club play on day d, the day before or the day after?
    var S = M.S; if (!S._fxDay) M.indexFx();
    for (var k = d - 1; k <= d + 1; k++) { var l = S._fxDay[k]; if (l) for (var i = 0; i < l.length; i++) if (l[i].h === tid || l[i].a === tid) return true; }
    return false;
  };
  M.freeDay = function (teams, target, span) {  // closest free day to target for all teams
    span = Math.max(span || 6, 40);  // span = preferred window; keeps looking (later first) until a free day is found
    for (var o = 0; o <= span; o++) {
      var c = o <= 3 ? [target + o, target - o] : [target + o, target + o];
      for (var j = 0; j < 2; j++) { var d = c[j], ok = true; for (var t = 0; t < teams.length; t++) if (M.busy(teams[t], d)) { ok = false; break; } if (ok && d > M.S.d) return d; }
    }
    return target + span + 1;
  };

  // no club plays twice within two days: league games that collide with a cup or European date move a day or two
  M.resolveClashes = function () {
    var S = M.S; M.indexFx();
    var near = function (tid, d, self) { for (var k = d - 1; k <= d + 1; k++) { var l = S._fxDay[k]; if (l) for (var i = 0; i < l.length; i++) if (l[i] !== self && (l[i].h === tid || l[i].a === tid)) return l[i]; } return null; };
    var moved = 0;
    S.fx.slice().sort(function (a, b) { return a.d - b.d; }).forEach(function (f) {
      if (f.hg != null) return;
      var o = near(f.h, f.d, f) || near(f.a, f.d, f); if (!o) return;
      var mv = S.leagues[f.c] ? f : S.leagues[o.c] ? o : f;  // move the league game
      var offs = [1, -1, 2, -2, 3, -3, 4, -4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
      for (var i = 0; i < offs.length; i++) {
        var d = mv.d + offs[i]; if (d <= S.d) continue;
        if (!near(mv.h, d, mv) && !near(mv.a, d, mv)) {
          var l = S._fxDay[mv.d]; l.splice(l.indexOf(mv), 1);
          mv.d = d; (S._fxDay[d] = S._fxDay[d] || []).push(mv); moved++; break;
        }
      }
    });
    return moved;
  };

  // round robin (circle method): n teams -> 2(n-1) rounds, home/away balanced, second half mirrored
  M.roundRobin = function (teams) {
    var t = teams.slice(); if (t.length % 2) t.push(null);
    var n = t.length, rounds = [];
    for (var r = 0; r < n - 1; r++) {
      var rd = [];
      for (var i = 0; i < n / 2; i++) {
        var a = t[i], b = t[n - 1 - i];
        if (a && b) rd.push(r % 2 === 0 ? (i === 0 ? [a, b] : [b, a]) : (i === 0 ? [b, a] : [a, b]));
      }
      rounds.push(rd);
      t.splice(1, 0, t.pop());
    }
    var second = rounds.map(function (rd) { return rd.map(function (m) { return [m[1], m[0]]; }); });
    return rounds.concat(second);
  };

  M.leagueFixtures = function (code, y, W) {
    var S = M.S, L = S.leagues[code];
    L.tbl = {}; L.teams.forEach(function (t) { L.tbl[t] = [0, 0, 0, 0, 0, 0, 0, ""]; });
    if (y === 2026 && W) {  // the real 2026/27 fixtures
      var wl = W.leagues.filter(function (l) { return l.code === code; })[0];
      wl.rounds.forEach(function (r, ri) { r.forEach(function (m) { M.addFx(m[0], code, ri + 1, m[1], m[2]); }); });
      return;
    }
    var tpl = S.tpl[code], shift = M.weekShift(y), rr = M.roundRobin(M.shuffle(L.teams.slice()));
    var nr = Math.min(rr.length, tpl.length);
    for (var ri = 0; ri < rr.length; ri++) {
      var days = tpl[Math.min(ri, tpl.length - 1)];
      if (ri >= tpl.length) days = tpl[tpl.length - 1].map(function (x) { return x + 7 * (ri - tpl.length + 1); });
      rr[ri].forEach(function (m, k) { M.addFx(days[Math.min(k, days.length - 1)] + shift, code, ri + 1, m[0], m[1]); });
    }
  };

  // ---------------- season start ----------------
  M.startSeason = function (y, W) {
    var S = M.S; S.y = y;
    S.fx = S.fx.filter(function (f) { return f.d >= M.seasonStart(y) && f.hg == null; });  // (kept only when a fixture was scheduled ahead)
    S.comps = {}; M.indexFx();
    Object.keys(S.leagues).forEach(function (code) {
      M.leagueFixtures(code, y, W);
      S.comps[code] = { id: code, kind: "league", name: S.leagues[code].name, cc: S.leagues[code].cc };
    });
    M.indexFx();
    M.europeStart(y, W);
    M.indexFx();
    M.cupsStart(y);
    M.superCups(y, W);
    M.indexFx();
    M.resolveClashes();
    S.flags = { y: y };
  };

  // ---------------- Europe ----------------
  M.EURO_KO_DATES = {  // days since 1 July 2026 for 2026/27 (shifted by whole weeks for later seasons)
    ucl: { po: [231, 238], r16: [252, 259], qf: [280, 287], sf: [301, 308], f: [332] },
    uel: { po: [233, 240], r16: [254, 261], qf: [282, 289], sf: [303, 310], f: [322] },
    uecl: { po: [233, 240], r16: [254, 261], qf: [282, 289], sf: [303, 310], f: [329] }
  };
  M.europeStart = function (y, W) {
    var S = M.S, shift = M.weekShift(y);
    ["ucl", "uel", "uecl"].forEach(function (k) {
      var teams;
      if (y === 2026) teams = W.europe[k].teams.slice();
      else teams = (S.qual && S.qual[k]) ? S.qual[k].slice() : [];
      if (teams.length < 36) return;
      var comp = S.comps[k] = { id: k, kind: "euro", name: M.EURO[k], teams: teams, tbl: {}, ties: {}, stage: "lp" };
      teams.forEach(function (t) { comp.tbl[t] = [0, 0, 0, 0, 0, 0, 0, ""]; });
      if (y === 2026) {
        W.europe[k].rounds.forEach(function (r, ri) { r.forEach(function (m) { M.addFx(m[0], k, "Matchday " + (ri + 1), m[1], m[2]); }); });
      } else {
        var md = S.tplEuro[k].length, rr = M.bestEuroDraw(teams, md);
        rr.forEach(function (rd, ri) {
          var days = S.tplEuro[k][ri];
          rd.forEach(function (m, j) { M.addFx(days[Math.min(j, days.length - 1)] + shift, k, "Matchday " + (ri + 1), m[0], m[1]); });
        });
      }
    });
    if (y > 2026 && S.usc && S.usc.length === 2) {  // UEFA Super Cup: last season's Champions League and Europa League winners
      S.comps.usc = { id: "usc", kind: "super", name: M.EURO.usc, teams: S.usc.slice() };
      M.addFx(M.freeDay(S.usc, M.dayOf(y, 7, 12)), "usc", "Final", S.usc[0], S.usc[1], { ko: 1, neutral: 1, final: 1, noet: 1, tie: "usc:F" });
      S.comps.usc.ties = { "usc:F": { id: "usc:F", rd: "Final", a: S.usc[0], b: S.usc[1], fx: [], w: null } };
    }
  };
  M.bestEuroDraw = function (teams, md) {  // a league-phase draw: md different opponents, few same-country games
    var S = M.S, best = null, bestBad = 1e9;
    for (var tr = 0; tr < 30; tr++) {
      var rr = M.roundRobin(M.shuffle(teams.slice())), idx = M.shuffle(rr.slice(0, 35).map(function (_, i) { return i; })).slice(0, md);
      var rounds = idx.map(function (i) { return rr[i]; }), bad = 0;
      rounds.forEach(function (rd) { rd.forEach(function (m) { if (S.c[m[0]].cty === S.c[m[1]].cty) bad++; }); });
      var home = {}; rounds.forEach(function (rd) { rd.forEach(function (m) { home[m[0]] = (home[m[0]] || 0) + 1; }); });
      teams.forEach(function (t) { bad += Math.abs((home[t] || 0) - md / 2) * 0.5; });
      if (bad < bestBad) { bestBad = bad; best = rounds; }
      if (bad === 0) break;
    }
    return best;
  };
  M.sortTable = function (tbl, teams, h2hComp) {
    var S = M.S;
    return teams.slice().sort(function (a, b) {
      var x = tbl[a], z = tbl[b];
      return z[6] - x[6] || (z[4] - z[5]) - (x[4] - x[5]) || z[4] - x[4] || z[1] - x[1] || (S.c[a].n < S.c[b].n ? -1 : 1);
    });
  };
  M.leagueTable = function (code) { var L = M.S.leagues[code]; return M.sortTable(L.tbl, L.teams); };
  M.euroTable = function (k) { var c = M.S.comps[k]; return M.sortTable(c.tbl, c.teams); };

  M.euroAfterLP = function (k) {  // build knockout play-offs after the league phase
    var S = M.S, c = S.comps[k], t = M.euroTable(k), shift = M.weekShift(S.y), D = M.EURO_KO_DATES[k];
    c.stage = "po"; c.seeds = t.slice(0, 8); c.lpRank = t.slice();
    c.out = t.slice(24);
    var ties = [];
    for (var i = 0; i < 8; i++) ties.push(M.makeTie(k, "Knockout play-offs", t[23 - i], t[8 + i], D.po.map(function (x) { return x + shift; })));
    c.round = M.ids(ties);
  };
  M.makeTie = function (k, rd, a, b, days, single) {  // two-legged tie: a at home first, b at home second (b is the higher seed)
    var S = M.S, c = S.comps[k], id = k + ":" + rd + ":" + a + ":" + b;
    var tie = { id: id, rd: rd, a: a, b: b, fx: [], w: null };
    if (single || days.length === 1) {
      var f = M.addFx(M.freeDay([a, b], days[0], 2), k, rd, a, b, { ko: 1, tie: id, final: rd === "Final" ? 1 : 0, neutral: rd === "Final" ? 1 : 0 });
      tie.fx.push(f.i);
    } else {
      var f1 = M.addFx(M.freeDay([a, b], days[0], 2), k, rd, a, b, { tie: id, leg: 1 });
      var f2 = M.addFx(M.freeDay([a, b], Math.max(days[1], f1.d + 3), 2), k, rd, b, a, { tie: id, leg: 2, ko: 1, first: f1.i });
      tie.fx.push(f1.i, f2.i);
    }
    c.ties[id] = tie; if (S.user && (a === S.user.tid || b === S.user.tid) && M.onDraw) M.onDraw(k, tie);
    return tie;
  };
  M.tieDone = function (k, tie, winner) {
    var S = M.S, c = S.comps[k]; tie.w = winner;
    if (c.kind === "cup" && c.round) M.pay(winner, (M.LEAGUE_MONEY[c.cc + ".1"] || 5) * 1e6 * (M.CUP_MONEY[c.round.length] || 0.002), "prize", c.name + ": " + (c.round.length === 1 ? "winning the final" : "rounds won"));
    if (!c.round) return;
    var all = M.rt(c).every(function (t) { return t.w; });
    if (!all) return;
    var ws = M.rt(c).map(function (t) { return t.w; }), shift = M.weekShift(S.y), next;
    if (c.kind === "euro") {
      var D = M.EURO_KO_DATES[k];
      if (c.stage === "po") {  // seeds 1-8 meet the play-off winners (seed i vs winner of tie between 9+i/24-i -> mirrored)
        next = []; for (var i = 0; i < 8; i++) next.push(M.makeTie(k, "Round of 16", ws[7 - i], c.seeds[i], D.r16.map(function (x) { return x + shift; })));
        c.stage = "r16";
      } else if (c.stage === "r16") { next = M.pairUp(k, "Quarter-finals", ws, D.qf.map(function (x) { return x + shift; })); c.stage = "qf"; }
      else if (c.stage === "qf") { next = M.pairUp(k, "Semi-finals", ws, D.sf.map(function (x) { return x + shift; })); c.stage = "sf"; }
      else if (c.stage === "sf") { next = [M.makeTie(k, "Final", ws[0], ws[1], [D.f[0] + shift], true)]; c.stage = "f"; }
      else if (c.stage === "f") { c.stage = "done"; c.winner = ws[0]; c.runner = tie.a === ws[0] ? tie.b : tie.a; M.compWon(k, c.winner, c.runner); return; }
      c.round = M.ids(next); return;
    }
    if (c.kind === "cup") {
      if (c.round.length === 1) { c.stage = "done"; c.winner = ws[0]; c.runner = tie.a === ws[0] ? tie.b : tie.a; M.compWon(k, c.winner, c.runner); return; }
      M.cupNextRound(k, ws); return;
    }
    if (c.kind === "po") { M.playoffNext(k, ws); return; }
  };
  M.pairUp = function (k, rd, ws, days) {
    var out = [];
    for (var i = 0; i < ws.length; i += 2) out.push(M.makeTie(k, rd, ws[i], ws[i + 1], days));
    return out;
  };

  // ---------------- domestic cups (single match, extra time and penalties; the final on neutral ground) ----------------
  M.CUP_DAYS = [57, 85, 120, 155, 197, 225, 260, 295, 323];  // candidate midweek dates (late Aug ... final mid May)
  M.cupsStart = function (y) {
    var S = M.S;
    Object.keys(M.CUP_NAMES).forEach(function (cc) {
      var teams = [];
      Object.keys(S.leagues).forEach(function (code) { if (S.leagues[code].cc === cc) teams = teams.concat(S.leagues[code].teams); });
      if (teams.length < 4) return;
      var id = cc + ".cup", n = teams.length, p2 = 1; while (p2 * 2 <= n) p2 *= 2;
      var rounds = Math.log2(p2) + (n > p2 ? 1 : 0);
      var days = M.CUP_DAYS.slice(M.CUP_DAYS.length - rounds);
      var c = S.comps[id] = { id: id, kind: "cup", name: M.CUP_NAMES[cc], cc: cc, teams: teams.slice(), ties: {}, days: days, ri: 0, stage: "r" };
      var bySt = teams.slice().sort(function (a, b) { return S.c[b].rep - S.c[a].rep; });
      if (n > p2) {  // preliminary round for the lower-ranked clubs, the others enter in the next round
        var play = bySt.slice(bySt.length - 2 * (n - p2)); c.byes = bySt.slice(0, bySt.length - 2 * (n - p2));
        c.round = M.ids(M.drawCup(id, play));
      } else { c.byes = []; c.round = M.ids(M.drawCup(id, bySt)); }
    });
  };
  M.cupRoundName = function (nTeams) { return nTeams === 2 ? "Final" : nTeams === 4 ? "Semi-finals" : nTeams === 8 ? "Quarter-finals" : (nTeams & (nTeams - 1)) ? "First round" : "Round of " + nTeams; };
  M.ids = function (ties) { return ties.map(function (t) { return t.id; }); };
  M.rt = function (c) { return (c.round || []).map(function (id) { return c.ties[id]; }).filter(Boolean); };
  M.drawCup = function (id, teams) {
    var S = M.S, c = S.comps[id], t = M.shuffle(teams.slice()), ties = [], shift = M.weekShift(S.y);
    var rd = M.cupRoundName(t.length), day = c.days[c.ri] + shift;
    if (rd === "Final") day = M.dayOf(S.y + 1, 4, 20) + ((6 - M.date(M.dayOf(S.y + 1, 4, 20)).getUTCDay() + 7) % 7);
    for (var i = 0; i < t.length; i += 2) ties.push(M.makeTie(id, rd, t[i], t[i + 1], [day], true));
    c.ri++;
    return ties;
  };
  M.cupNextRound = function (id, winners) {
    var c = M.S.comps[id], t = winners.concat(c.byes || []); c.byes = [];
    c.round = M.ids(M.drawCup(id, t));
  };

  // super cups (early August): league champion vs cup winner (league runner-up when the same club won both)
  M.superCups = function (y, W) {
    var S = M.S;
    Object.keys(M.SUPER_NAMES).forEach(function (cc) {
      var a, b;
      if (y === 2026) {
        var lg = W.history[cc + ".1"], cupKey = { eng: "eng.fa", esp: "esp.copa_del_rey", ger: "ger.dfb_pokal", ita: "ita.coppa_italia", fra: "fra.coupe_de_france" }[cc];
        var cu = cupKey && W.history[cupKey];
        if (!lg || !cu || !lg.champs.length || !cu.champs.length) return;
        if (lg.champs[0][0] !== 2025 || cu.champs[0][0] !== 2025) return;
        a = lg.champs[0][1]; b = cu.champs[0][1];
        if (a === b) return;
      } else {
        var last = S.lastWinners || {};
        a = last[cc + ".1"]; b = last[cc + ".cup"];
        if (a === b) b = last[cc + ".1:2"];
      }
      if (!a || !b || !S.c[a] || !S.c[b] || a === b) return;
      var id = cc + ".sup";
      S.comps[id] = { id: id, kind: "super", name: M.SUPER_NAMES[cc], cc: cc, teams: [a, b], ties: {} };
      var d = M.freeDay([a, b], M.dayOf(y, 7, 8) + ((6 - M.date(M.dayOf(y, 7, 8)).getUTCDay() + 7) % 7) - (cc === "eng" ? 0 : 0));
      var f = M.addFx(d, id, "Final", a, b, { ko: 1, neutral: 1, final: 1, noet: 1, tie: id + ":F" });
      S.comps[id].ties[id + ":F"] = { id: id + ":F", rd: "Final", a: a, b: b, fx: [f.i], w: null };
    });
  };

  // ---------------- promotion play-offs (after the league season) ----------------
  M.startPlayoffs = function (code) {  // called when the second-division season is over
    var S = M.S, pr = M.PROMO.filter(function (x) { return x.sec === code; })[0]; if (!pr) return;
    var tab = M.leagueTable(code).filter(function (t) { return !M.reserveTeam(S.c[t].n); });
    var id = code.split(".")[0] + ".po", d0 = S.d + 3;
    if (pr.po === "four") {
      var c = S.comps[id] = { id: id, kind: "po", name: M.compName(id), teams: tab.slice(2, 6), ties: {}, stage: "sf", lg: code, top: pr.top };
      c.round = M.ids([M.makeTie(id, "Semi-finals", tab[5], tab[2], [d0, d0 + 3]), M.makeTie(id, "Semi-finals", tab[4], tab[3], [d0, d0 + 3])]);
    } else {
      var top = M.leagueTable(pr.top), a = tab[2], b = top[top.length - 3];
      var rid = code.split(".")[0] + ".rpo";
      var r = S.comps[rid] = { id: rid, kind: "po", name: M.compName(rid), teams: [a, b], ties: {}, stage: "f", lg: code, top: pr.top, rel: 1 };
      r.round = M.ids([M.makeTie(rid, "Final", a, b, [d0, d0 + 4])]);
    }
  };
  M.playoffNext = function (id, ws) {
    var S = M.S, c = S.comps[id];
    if (c.stage === "sf") { c.stage = "f"; c.round = M.ids([M.makeTie(id, "Final", ws[0], ws[1], [S.d + 6], true)]); return; }
    c.stage = "done"; c.winner = ws[0]; M.compWon(id, ws[0], null);
  };

  M.compWon = function (cid, w, r) {
    var S = M.S, c = S.comps[cid]; if (c.kind === "euro" && M.EURO_MONEY[cid]) M.pay(w, M.EURO_MONEY[cid][7] * 0.35, "prize", c.name + ": winning the final");
    c.winner = w; if (r) c.runner = r;
    if (c.kind !== "po") {
      (S.c[w].titles[cid] = S.c[w].titles[cid] || []).push(S.y);
      M.onTrophy && M.onTrophy(cid, w, r);
    }
  };
})(MG);

/* Overplay Manager engine, part 3: line-ups, tactics and the match engine.
   One minute-by-minute engine for every match: quick sim runs it to the end at once, slow sim and the 2D view step it
   live, so substitutions and tactical changes made during a match change the rest of it.

   How a match is decided (every number below is used by the engine AND by the explanations in M.matchup / M.why):
   - Each side's chance to score in a minute comes from three lanes (left, centre, right). In every lane the attackers who
     play there meet the defenders who play there: ratings, pace, dribbling, fatigue and instructions.
   - Plans meet plans. Every plan is good against some plans and bad against others (TACT below); no plan is best.
     Against a middle-of-the-road opponent every plan is worth the same, so the squad and the opponent decide what works.
   - Attacking or defensive mentality opens or closes the game for BOTH sides: good for the better team or when chasing. */
"use strict";
var MG = (typeof MG !== "undefined" && MG) || {};
(function (M) {
  var MU = Math.log(1.26), HOME = 0.27, SCALE = 26, MIDS = 75;  // calibrated with test/league.js on world.json
  var LN = ["L", "C", "R"], HOWS = ["open", "counter", "through", "cross", "long", "set", "press"];
  var XGM = [0.95, 1.55, 1.75, 0.85, 0.35, 0.75, 1.5];
  M.LANE_NAME = { L: "left", C: "centre", R: "right" };

  // ---------- plans ----------
  // the couplings between two plans; a = side 0, b = side 1; values are log goals, positive = good for a.
  // each line is anti-symmetric: what a gains, b loses, and against a balanced plan the gain is zero
  var TACT = [
    ["press", 0.10, function (a, b) { return b[1] * a[3] - a[1] * b[3]; }],   // a high press catches slow build-up; quick, direct play goes past it
    ["space", 0.10, function (a, b) { return a[3] * b[4] - b[3] * a[4]; }],   // fast attacks run in behind a high line, and into a wall against a deep one
    ["commit", 0.12, function (a, b) { return a[0] * b[4] - b[0] * a[4]; }],   // sending men forward pays against a high line, and is punished by a deep block that breaks
    ["stretch", 0.12, function (a, b) { return b[2] * a[4] - a[2] * b[4]; }], // width pulls a deep block apart; a high line squeezes a stretched team
    ["break", 0.10, function (a, b) { return a[3] * b[0] - b[3] * a[0]; }],   // quick breaks hurt a team that commits forward
    ["switch", 0.085, function (a, b) { return a[2] * b[1] - b[2] * a[1]; }]    // wide teams play around a press; a press traps a narrow team
  ];
  // shapes: how wide, how many central midfielders, two strikers or one, a back three/five or a back four
  var SH = {
    "4-3-3": [0.9, 0.1, -0.2, -0.6], "4-4-2": [0.5, -1, 0.9, -0.6], "4-2-3-1": [0.5, 0.3, -0.5, -0.5], "4-1-2-1-2": [-1, 1, 0.7, -0.5], "4-1-4-1": [0.4, 0.6, -0.8, -0.4],
    "4-5-1": [0.2, 0.8, -0.9, -0.3], "3-5-2": [-0.6, 0.7, 0.7, 0.8], "3-4-3": [0.9, -0.9, 0.1, 0.8], "5-3-2": [-0.7, 0.2, 0.7, 1],
    "4-4-1-1": [0.5, -0.3, -0.1, -0.5], "4-2-1-3": [0.9, 0.2, -0.2, -0.6], "4-2-2-2": [-0.5, 0.5, 0.8, -0.5], "4-1-3-2": [0.4, -0.3, 0.8, -0.6], "4-3-1-2": [-1, 1, 0.7, -0.5], "4-3-2-1": [-0.8, 1, -0.4, -0.5],
    "4-2-4": [0.9, -1, 0.9, -0.7], "3-4-2-1": [-0.3, 0.4, -0.3, 0.8], "3-4-1-2": [-0.5, 0.2, 0.7, 0.8], "3-1-4-2": [0, 0.5, 0.7, 0.7], "5-4-1": [0.2, -0.5, -0.8, 1], "5-2-3": [0.7, -0.9, 0, 1], "5-2-1-2": [-0.7, 0.1, 0.7, 1]
  };
  function shv(f) {  // the same four numbers for a shape of your own, read from its places
    if (SH[f]) return SH[f]; if (OWNV[f]) return OWNV[f]; var n = {}; M.shape11(f).forEach(function (s) { n[s[0]] = (n[s[0]] || 0) + 1; }); var c = function (p) { return n[p] || 0; }, w = c("RW") + c("LW"), h = c("RM") + c("LM"), wb = c("RWB") + c("LWB"), st = c("ST"), k = function (v, a, b) { return Math.round(M.clamp(v, a, b) * 100) / 100; };
    return OWNV[f] = [k(-1 + 0.95 * w + 0.75 * h + 0.2 * wb, -1, 0.9), k((c("CDM") + c("CM") + c("CAM") - 2) * 1.1 - 1 + 0.12 * h + 0.2 * wb, -1, 1), k(st > 1 ? 0.75 : st ? -0.85 + 0.3 * w + 0.2 * c("CAM") : -1, -1, 0.9), c("CB") > 2 ? (wb ? 0.9 : 0.8) : -0.5];
  }
  var OWNV = {}, SHK = [
    ["wide", 0.05, function (a, b) { return a[0] * b[1] - b[0] * a[1]; }],     // wide shapes go round a packed middle
    ["middle", 0.055, function (a, b) { return a[1] * b[2] - b[1] * a[2]; }],  // extra central midfielders beat a shape with two up front and a thin middle
    ["back3", 0.04, function (a, b) { return a[3] * b[2] - b[3] * a[2]; }],     // a third centre-back leaves a spare man against two strikers
    ["wing3", 0.045, function (a, b) { return a[0] * b[3] - b[0] * a[3]; }],     // wingers attack the space beside a back three
    ["twoup", 0.04, function (a, b) { return a[2] * b[0] - b[2] * a[0]; }]      // two strikers occupy both centre-backs of an open 4-3-3
  ];
  var FORMS = Object.keys(SH), USE = { "4-3-3": 3, "4-2-3-1": 3, "4-4-2": 2, "3-4-3": 1, "3-5-2": 1, "5-3-2": 1, "4-1-4-1": 1, "4-5-1": 1, "4-1-2-1-2": 1 }, SHT = {}, MEAN = {};
  function rawShape(f, g) { var v = 0; SHK.forEach(function (k) { v += k[1] * k[2](shv(f), shv(g)); }); return v; }
  (function () {  // table of shape against shape, centred so that no shape is better than the others on average
    var tw = 0; FORMS.forEach(function (f) { if (!USE[f]) USE[f] = /^(4-1-3-2|4-3-2-1|4-2-4|3-1-4-2|5-2-3|5-2-1-2)$/.test(f) ? 0.1 : 0.45; tw += USE[f]; }); USE._ = tw;
    FORMS.forEach(function (f) { SHT[f] = {}; FORMS.forEach(function (g) { SHT[f][g] = shapeOf(f, g); }); });
  })();
  function meanShape(f) { if (MEAN[f] == null) { MEAN[f] = 0; FORMS.forEach(function (g) { MEAN[f] += rawShape(f, g) * USE[g] / USE._; }); } return MEAN[f]; }
  function shapeOf(f, g) { return rawShape(f, g) - meanShape(f) + meanShape(g); }
  M.shapeEdge = function (f, g) { if (!f || !g) return 0; var t = SHT[f] || (SHT[f] = {}); return t[g] != null ? t[g] : (t[g] = shapeOf(f, g)); };
  M.FORMS_USED = USE;
  M.vec = function (t) { return [(t.ment - 2) / 2, t.press - 1, t.width - 1, t.tempo - 1, (t.line == null ? 1 : t.line) - 1]; };
  M.planEdge = function (a, b) { var v = 0; for (var i = 0; i < TACT.length; i++) v += TACT[i][1] * TACT[i][2](a, b); return v; };

  // named styles: [mentality, press, width, tempo, line], shapes the coach likes
  M.STYLES = {
    "High press": { v: [3, 2, 1, 1, 2], f: ["4-3-3", "4-2-3-1", "3-4-3", "4-2-2-2"], d: "win the ball high up the pitch" },
    "Possession": { v: [3, 1, 1, 0, 2], f: ["4-3-3", "4-2-3-1", "4-1-4-1", "3-4-2-1"], d: "keep the ball and wait for the gap" },
    "Counter-attack": { v: [1, 1, 1, 2, 0], f: ["4-2-3-1", "4-4-2", "5-3-2", "4-4-1-1"], d: "sit in and break at speed" },
    "Direct": { v: [2, 1, 1, 2, 1], f: ["4-4-2", "3-5-2", "4-3-3", "3-4-1-2"], d: "move the ball forward early" },
    "Low block": { v: [1, 0, 0, 1, 0], f: ["5-3-2", "4-5-1", "4-1-4-1", "5-4-1"], d: "defend deep with everyone behind the ball" },
    "Wing play": { v: [2, 1, 2, 1, 1], f: ["4-3-3", "3-4-3", "4-4-2", "4-2-1-3"], d: "attack down the sides and cross" },
    "Midfield control": { v: [2, 1, 0, 0, 1], f: ["4-1-2-1-2", "3-5-2", "4-1-4-1", "4-3-1-2"], d: "crowd the middle and play through it" },
    "Balanced": { v: [2, 1, 1, 1, 1], f: ["4-2-3-1", "4-4-2", "4-3-3"], d: "have no fixed way of playing and adapt to the opponent" }
  };
  M.tacOf = function (st) { return { ment: st.ment, press: st.press, width: st.width, tempo: st.tempo, line: st.line, lane: st.lane || "" }; };

  // ---------- availability and effective rating ----------
  M.available = function (p) { return p && p.inj <= 0 && p.sus <= 0; };
  M.eff = function (p, slot) {  // rating in this position today: position, form (±2), morale, and fitness below 90
    var f = (p.frm - 6.7) * 1.8;
    return p.ovr - M.penFor(p, slot) + (f > 2 ? 2 : f < -2 ? -2 : f) + (p.mor - 60) / 25 - (p.fit < 90 ? (90 - p.fit) * 0.16 : 0);
  };

  // ---------- best assignment of players to slots (Hungarian method, so no greedy mistakes) ----------
  function assign(val, n, k) {  // val[i*k+j] = value of player j in slot i (n slots <= k players); returns player index per slot
    var u = new Float64Array(n + 1), v = new Float64Array(k + 1), pj = new Int32Array(k + 1), way = new Int32Array(k + 1), minv = new Float64Array(k + 1), used = new Uint8Array(k + 1), i, j;
    for (i = 1; i <= n; i++) {
      pj[0] = i; var j0 = 0; minv.fill(1e9); used.fill(0);
      do {
        used[j0] = 1; var i0 = pj[j0], d = 1e9, j1 = 0;
        for (j = 1; j <= k; j++) if (!used[j]) {
          var cur = -val[(i0 - 1) * k + j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < d) { d = minv[j]; j1 = j; }
        }
        for (j = 0; j <= k; j++) if (used[j]) { u[pj[j]] += d; v[j] -= d; } else minv[j] -= d;
        j0 = j1;
      } while (pj[j0] !== 0);
      do { var j2 = way[j0]; pj[j0] = pj[j2]; j0 = j2; } while (j0);
    }
    var out = new Array(n); for (j = 1; j <= k; j++) if (pj[j]) out[pj[j] - 1] = j - 1;
    return out;
  }
  M.squadOf = function (tid) {
    var S = M.S, out = [], sq = S.c[tid].sq;
    for (var i = 0; i < sq.length; i++) { var p = S.p[sq[i]]; if (p && p.tid === tid) out.push(p); }
    return out;
  };
  // no club ever plays without a goalkeeper: with every keeper out, one is called up from the academy
  M.ensureKeeper = function (tid) {
    var S = M.S, c = S.c[tid], ps = M.squadOf(tid);
    if (ps.some(function (p) { return p.pos === "GK" && M.available(p); })) return null;
    var p = M.genSquadPlayer(c, { pos: "GK", age: M.ri(18, 20), youth: 1, ovr: Math.round(M.clamp(M.clubLevel(tid) - 12, 45, 68)) }); p.role = 4;
    if (M.isUser && M.isUser(tid)) M.mail("Academy director", p.n + " called up", "No goalkeeper is fit to play, so " + p.n + " (" + M.age(p) + ") has been promoted from the academy as cover.");
    return p;
  };
  // rotate: falsy = strongest side today; true or {rest, easy} = the coach thinks about the next match as well
  M.pickLineup = function (tid, form, rotate) {
    var S = M.S, F = M.shape11(form), n = F.length;
    M.ensureKeeper(tid);
    var pool = M.squadOf(tid).filter(M.available), k = Math.max(pool.length, n), val = new Float64Array(n * k), i, j;
    var rest = rotate ? (rotate.rest || 0) : 0, easy = rotate ? (rotate.easy || 0) : 0, base = pool.map(function (p) {
      var b = M.eff(p, p.pos);
      if (rotate) {
        if (p.fit < 88) b -= (88 - p.fit) * (0.12 + 0.25 * rest);                      // tired legs
        if (rest && p.fit < 97 && p.role <= 1) b -= 2.5 * rest;                         // key men saved for the bigger match
        if (easy && p.role === 4) b += Math.min(5, Math.max(0, p.pot - p.ovr) * 0.35) * easy;  // a youngster gets his chance in the easier match
        if (p.ycs % 5 === 4 && rest) b -= 1;
      }
      return b;
    });
    for (i = 0; i < n; i++) for (j = 0; j < k; j++) val[i * k + j] = j < pool.length ? base[j] - M.penFor(pool[j], F[i][0]) : -60;
    var a = assign(val, n, k), used = {}, slots = a.map(function (x) { var p = pool[x]; if (p) used[p.id] = 1; return p ? p.id : undefined; });
    return { form: form, slots: slots, bench: M.pickBench(pool.filter(function (p) { return !used[p.id]; })) };
  };
  M.reseat = function (ids, form) {  // the same eleven in another shape, everybody where he suits best; no new names
    var S = M.S, F = M.shape11(form), ps = ids.map(function (id) { return S.p[id]; }).filter(Boolean), n = F.length, k = Math.max(ps.length, n), val = new Float64Array(n * k), i, j;
    for (i = 0; i < n; i++) for (j = 0; j < k; j++) val[i * k + j] = j < ps.length ? ps[j].ovr - M.penFor(ps[j], F[i][0]) : -60;
    return assign(val, n, k).map(function (x) { return ps[x] ? ps[x].id : undefined; });
  };
  M.pickBench = function (rest) {  // nine substitutes: a keeper, cover for every line, then the best of the rest
    rest = rest.slice().sort(function (a, b) { return b.ovr + b.fit * 0.03 - a.ovr - a.fit * 0.03; });
    var out = [], got = {}, cap = { GK: 1, DEF: 2, MID: 2, ATT: 2 };
    rest.forEach(function (p) { var g = M.GROUP[p.pos]; if ((got[g] || 0) < cap[g]) { got[g] = (got[g] || 0) + 1; out.push(p.id); } });
    rest.forEach(function (p) { if (out.length < 9 && p.pos !== "GK" && out.indexOf(p.id) < 0) out.push(p.id); });
    return out;
  };
  M.formationFits = function (tid) {  // every shape with the value of the best eleven in it, best first
    var S = M.S, st = S.c[tid].style, like = st && M.STYLES[st.name] ? M.STYLES[st.name].f : [], co = S.c[tid].coach;
    if (like.length > 3) like = hash("shape" + tid + "|" + (co ? co.n : "")) < 0.34 ? [like[3]].concat(like.slice(0, 3)) : like.slice(0, 3);  // one coach in three swears by something less common
    M.ensureKeeper(tid);
    var pool = M.squadOf(tid).filter(function (p) { return p.inj < 21; }), k = Math.max(pool.length, 11), rows = {};
    var row = function (pos) { if (rows[pos]) return rows[pos]; var a = rows[pos] = new Float64Array(k).fill(30); for (var j = 0; j < pool.length; j++) a[j] = pool[j].ovr - M.penFor(pool[j], pos); return a; };  // the same position comes back in most shapes: worked out once
    return Object.keys(M.FORMATIONS).map(function (f) {
      var F = M.FORMATIONS[f], n = F.length, val = new Float64Array(n * k), i, v = 0;
      for (i = 0; i < n; i++) val.set(row(F[i][0]), i * k);
      assign(val, n, k).forEach(function (x, i) { v += val[i * k + x]; });
      return [f, v + (like.indexOf(f) >= 0 ? 8 - 2 * like.indexOf(f) : 0)];  // a coach gives up a little quality for the shape he believes in
    }).sort(function (a, b) { return b[1] - a[1]; });
  };
  M.bestFormation = function (tid) { return M.formationFits(tid)[0][0]; };

  // the user's saved line-up, repaired if someone is injured or suspended (the assistant picks the best stand-in)
  // The usual team is S.user. What is changed on the day of a match is a copy, S.user.day, and counts for that match only.
  M.plan = function () { var U = M.S.user, D = U.day; return D && D.d === M.S.d && D.tid === U.tid ? D : U; };
  M.dayPlan = function () {
    var U = M.S.user; if (M.plan() === U) U.day = { d: M.S.d, tid: U.tid, form: U.form, xi: (U.xi || []).slice(), bench: (U.bench || []).slice(), tac: Object.assign({}, U.tac), inst: Object.assign({}, U.inst), setp: Object.assign({}, U.setp) };
    return U.day;
  };
  // A stand-in keeps the place warm. U.cov: {p: who cannot play, by: who plays there now, u: rested until this day, f: the man he was covering for himself}
  M.cover = function (was, now, rest) {  // after every change of the usual eleven: who made way only because he could not play?
    var S = M.S, U = S.user, C = U.cov || [];
    was.forEach(function (id, i) {
      if (!id || now.indexOf(id) >= 0) return; var p = S.p[id], by = now[i], own = C.filter(function (c) { return c.by === id; })[0];
      if (by) C.forEach(function (c) { if (c.by === id) c.by = by; });
      if (by && p && p.tid === U.tid && (rest || !M.available(p))) { C = C.filter(function (c) { return c.p !== id; }); C.push({ p: id, by: by, u: M.available(p) ? rest || 0 : 0, f: own ? own.p : 0 }); }
    });
    U.cov = C.filter(function (c) { return now.indexOf(c.p) < 0; });
  };
  M.comeBack = function () {  // whoever can play again gets his place back
    var S = M.S, U = S.user; if (!U || !U.cov || !U.cov.length) return; var F = M.shape11(U.form), drop = function (id, all) { U.cov = U.cov.filter(function (c) { return c.p !== id && !(all && c.f === id); }); };
    U.cov.slice().sort(function (a, b) { return (a.f ? 1 : 0) - (b.f ? 1 : 0); }).forEach(function (c) {
      if (U.cov.indexOf(c) < 0) return; var p = S.p[c.p]; if (!p || p.tid !== U.tid || U.xi.indexOf(c.p) >= 0) return drop(c.p);
      if (!M.available(p) || S.d <= c.u) return;
      var i = U.xi.indexOf(c.by), bv = 0;
      if (i < 0 || M.penFor(p, F[i][0]) > 6) { i = -1; U.xi.forEach(function (id, j) { var q = S.p[id], g = M.penFor(p, F[j][0]) > 4 ? 0 : !q ? 99 : (p.ovr - M.penFor(p, F[j][0])) - (q.ovr - M.penFor(q, F[j][0])); if (g > bv) { bv = g; i = j; } }); }  // another shape since then: the place where he helps most
      drop(c.p, 1); if (i < 0) return;
      var out = U.xi[i], b = (U.bench || []).indexOf(c.p); U.xi[i] = c.p; U.cov.forEach(function (x) { if (x.by === out) x.by = c.p; });
      if (b >= 0) { if (out) U.bench[b] = out; else U.bench.splice(b, 1); } else if (out && U.bench.length < 9 && U.bench.indexOf(out) < 0) U.bench.push(out);
      U.back = (U.back || []).filter(function (x) { return x !== c.p; }).concat(c.p).slice(-3);
    });
  };
  M.userLineup = function (warn) {
    M.comeBack(); var S = M.S, U = M.plan(), tid = U.tid, F = M.shape11(U.form), notes = [];
    var gk = M.ensureKeeper(tid); if (gk) notes.push(gk.n + " comes up from the academy to keep goal");
    var slots = (U.xi || []).slice(0, F.length), used = {};
    slots.forEach(function (id, i) { var p = S.p[id]; if (!p || p.tid !== tid || !M.available(p) || used[id]) { if (p && p.tid === tid) notes.push(p.n + (p.inj > 0 ? " is injured" : p.sus > 0 ? " is suspended" : " is unavailable")); slots[i] = null; } else used[id] = 1; });
    var pool = M.squadOf(tid).filter(function (p) { return M.available(p) && !used[p.id]; });
    for (var i = 0; i < F.length; i++) if (!slots[i]) {
      var best = null, bv = -1e9;
      pool.forEach(function (p) { if (used[p.id]) return; var v = M.eff(p, F[i][0]); if (v > bv) { bv = v; best = p; } });
      if (best) { slots[i] = best.id; used[best.id] = 1; notes.push(best.n + " comes in at " + F[i][0]); }
    }
    var bench = (U.bench || []).filter(function (id) { var p = S.p[id]; return p && p.tid === tid && M.available(p) && !used[id]; }).slice(0, 9);
    bench.forEach(function (id) { used[id] = 1; });
    var left = pool.filter(function (p) { return !used[p.id]; });
    if (!bench.some(function (id) { return S.p[id].pos === "GK"; })) {  // always a keeper among the substitutes when there is one
      var bg = left.filter(function (p) { return p.pos === "GK"; }).sort(function (a, b) { return b.ovr - a.ovr; })[0];
      if (bg) { if (bench.length >= 9) bench.pop(); bench.unshift(bg.id); used[bg.id] = 1; }
    }
    M.pickBench(left).forEach(function (id) { if (bench.length < 9 && !used[id]) { bench.push(id); used[id] = 1; } });
    if (warn) { var was = (U.xi || []).slice(0, F.length); U.xi = slots.slice(); U.bench = (U.bench || []).filter(function (id) { return U.xi.indexOf(id) < 0; }); if (U === S.user) M.cover(was, U.xi); S.user.back = []; }
    return { form: U.form, slots: slots, bench: bench, notes: notes };
  };

  // ---------- squad profile and club identity ----------
  // attribute levels are compared after taking out what is normal for the position (a full-back is always quicker than a
  // centre-back), so "pace 80" on this scale means "as quick as a typical 80-rated player in that position"
  M.posNorm = function () {
    if (M._norm && M._normW === M.W) return M._norm;
    var W = M.W, N = {}, col = {}; W.pcols.forEach(function (k, i) { col[k] = i; });
    M.POS.forEach(function (p) { N[p] = [0, 0, 0, 0, 0, 0, 0]; });
    W.players.forEach(function (r) { var n = N[r[col.pos]]; if (!n) return; n[6]++; for (var i = 0; i < 6; i++) n[i] += r[col.a1 + i] - r[col.ovr]; });
    M.POS.forEach(function (p) { var n = N[p]; for (var i = 0; i < 6; i++) n[i] = n[6] ? n[i] / n[6] : 0; });
    N.RM = N.RW; N.LM = N.LW; N.RWB = N.RB; N.LWB = N.LB; N.CF = N.ST;
    M._norm = N; M._normW = W; return N;
  };
  M.lvlAttr = function (p, i) { return p.at[i] - M.posNorm()[p.pos][i]; };
  M.profile = function (tid) {  // what this squad is good at, relative to its own overall level
    var S = M.S, ps = M.squadOf(tid).sort(function (a, b) { return b.ovr - a.ovr; }), g = { DEF: [], MID: [], ATT: [], W: [], CB: [], FB: [] };
    ps.forEach(function (p) {
      var k = M.GROUP[p.pos]; if (k !== "GK" && g[k].length < { DEF: 4, MID: 3, ATT: 3 }[k]) g[k].push(p);
      if ((p.pos === "RW" || p.pos === "LW") && g.W.length < 2) g.W.push(p); if (p.pos === "CB" && g.CB.length < 2) g.CB.push(p); if ((p.pos === "RB" || p.pos === "LB") && g.FB.length < 2) g.FB.push(p);
    });
    var av = function (l, i) { return l.length ? l.reduce(function (s, p) { return s + (i < 0 ? p.ovr : M.lvlAttr(p, i)); }, 0) / l.length : 60; }, L = M.clubLevel(tid);
    return { lvl: L, attPace: av(g.ATT, 0) - L, build: (av(g.MID, 2) + av(g.DEF, 2)) / 2 - L, defPace: av(g.DEF, 0) - L, air: (av(g.ATT, 5) + av(g.CB, 5)) / 2 - L,
      energy: (av(g.MID, 5) + av(g.MID, 0) + av(g.ATT, 0)) / 3 - L, wings: g.W.length ? (av(g.W, -1) + av(g.W, 3)) / 2 - L : -4, cross: av(g.FB, 2) - L, mid: av(g.MID, -1) - L, cbs: av(g.CB, -1) - L };
  };
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  M.hash = hash;
  M.leagueZ = function (tid) {  // strength against its own league: 0 = average club, 1 = one standard deviation better
    var S = M.S, c = S.c[tid], ids = S.leagues[c.lg] ? S.leagues[c.lg].teams : null; if (!ids) return M.clamp((M.clubLevel(tid) - 71) / 5, -1.5, 1.5);
    var K = S._lz = S._lz && S._lz.d === S.d ? S._lz : { d: S.d }; var e = K[c.lg];
    if (!e) { var l = ids.map(M.clubLevel), m = l.reduce(function (a, b) { return a + b; }, 0) / l.length; e = K[c.lg] = [m, Math.max(1, Math.sqrt(l.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / l.length))]; }
    return M.clamp((M.clubLevel(tid) - e[0]) / e[1], -2.5, 2.5);
  };
  // a club's identity: what suits the squad, how strong it is in its league, and the coach's own taste (stable per club and coach)
  M.styleFor = function (tid) {
    var S = M.S, c = S.c[tid], q = M.profile(tid), z = M.leagueZ(tid), key = tid + "|" + (c.coach ? c.coach.n : "") + "|";
    var sc = {
      "High press": [0.05 + 0.55 * z + 0.22 * q.energy + 0.12 * q.defPace, "an energetic midfield and front line"],
      "Possession": [0.15 + 0.6 * z + 0.3 * q.build + 0.05 * q.mid, "good passers at the back and in midfield"],
      "Counter-attack": [0.15 - 0.35 * z + 0.28 * q.attPace, "quick forwards"],
      "Direct": [0.1 - 0.1 * z + 0.26 * q.air, "strong, physical forwards"],
      "Low block": [-0.7 * z + 0.15 * q.cbs, "solid centre-backs"],
      "Wing play": [0.2 + 0.1 * z + 0.2 * q.wings + 0.12 * q.cross, "good wingers and full-backs who can cross"],
      "Midfield control": [0.1 * z + 0.3 * q.mid - 0.12 * q.wings, "their best players in central midfield"],
      "Balanced": [0.15, "a squad without one clear strength"]
    }, best = null, bv = -1e9;
    Object.keys(sc).forEach(function (k) { var v = sc[k][0] + (hash(key + k) - 0.5) * 2.4 + (c.style && c.style.name === k && c.style.coach === (c.coach && c.coach.n) ? 0.9 : 0); if (v > bv) { bv = v; best = k; } });
    var v = M.STYLES[best].v, st = { name: best, ment: v[0], press: v[1], width: v[2], tempo: v[3], line: v[4], lane: "", form: "", why: sc[best][1], coach: c.coach ? c.coach.n : "" };
    if (z > 1.3 && st.ment < 3) st.ment++; else if (z < -1.3 && st.ment > 1) st.ment--;
    c.style = st;
    var L = 0, R = 0; M.squadOf(tid).forEach(function (p) { if (p.pos === "LW") L = Math.max(L, p.ovr); if (p.pos === "RW") R = Math.max(R, p.ovr); });
    if (L && R && Math.abs(L - R) >= 5) st.lane = L > R ? "L" : "R";
    var fits = M.formationFits(tid); st.form = c.form = fits[0][0];
    c.forms = fits.slice(0, 3).map(function (x) { return [x[0], Math.round((x[1] - fits[0][1]) * 10) / 10]; });
    return st;
  };

  // ---------- one side in a match ----------
  M.newOn = function (p, slot, min) {
    var a = M.age(p);
    return { slot: slot, st: p.fit, rt: 0, g: 0, a: 0, yc: 0, in: min, out: null, sot: 0, day: M.gauss() * 0.33, id: p.id, p: p, dr: 0.27, legs: (1.24 - p.at[5] / 420) * (a >= 32 ? 1.14 : a >= 30 ? 1.06 : 1), age: a };
  };
  M.mkSide = function (tid, lu, tac, inst, setp, isUser) {
    var T = { tid: tid, user: !!isUser, form: lu.form, slots: lu.slots.slice(), bench: lu.bench.slice(), on: {}, used: [], subs: 0, maxSubs: 5, notes: lu.notes || [],
      tac: Object.assign({ ment: 2, press: 1, width: 1, tempo: 1, line: 1, lane: "" }, tac), inst: Object.assign({}, inst || {}), setp: Object.assign({}, setp || {}), red: 0, dirty: true, pt: 0, guard: "", read: 0 };
    T.slots.forEach(function (id, i) { if (id) T.on[id] = M.newOn(M.S.p[id], i, 0); });
    M.autoSetPieces(T);
    return T;
  };
  M.slotPos = function (T, i) { return M.shape11(T.form)[i][0]; };
  M.onPitch = function (T) { var out = []; for (var i = 0; i < T.slots.length; i++) { var id = T.slots[i], o = id && T.on[id]; if (o && o.out == null) out.push(id); } return out; };
  M.autoSetPieces = function (T) {
    var S = M.S, ids = M.onPitch(T), outf = ids.filter(function (id) { return S.p[id].pos !== "GK"; });
    var top = function (l, f) { var b = null, bv = -1e9; l.forEach(function (id) { var v = f(S.p[id]); if (v > bv) { bv = v; b = id; } }); return b; };
    var gone = function (k) { var id = T.setp[k]; return !id || !T.on[id] || T.on[id].out != null; };
    if (gone("pen")) T.setp.pen = top(outf, function (p) { return p.at[1]; });
    if (gone("fk")) T.setp.fk = top(outf, function (p) { return p.at[1] + p.at[2]; });
    if (gone("ck")) T.setp.ck = top(outf, function (p) { return p.at[2]; });
    if (gone("cap")) T.setp.cap = top(ids, function (p) { return M.age(p) + p.ovr / 4; });
  };

  // what each individual instruction does: attack, defence, share of play moved to the centre, extra running, shots, chances made
  M.INST = {
    join: { a: 5, d: -4, run: 0.04, as: 1.3 }, stay: { a: -4, d: 2.5, run: -0.02 }, forward: { a: 4, d: -4, run: 0.03, sh: 1.45 }, cover: { a: -4, d: 4 },
    behind: { a: 1, pace: 1.5, run: 0.04, sh: 1.3 }, deep: { a: -1, mid: 4, sh: 0.75, as: 1.4 }, inside: { cen: 0.45, sh: 1.3, as: 0.85 }, wide: { cen: -0.15, sh: 0.75, as: 1.35 }
  };
  // team strength by lane, from the players on the pitch: rating in position, fatigue, instructions
  M.rate = function (T) {
    if (!T.dirty) return;
    var F = M.shape11(T.form), N = M.posNorm(), act = [], i, k;
    var aS = [0, 0, 0], aM = [0, 0, 0], dS = [0, 0, 0], dM = [0, 0, 0], ap = [0, 0, 0], ad = [0, 0, 0], aw = [0, 0, 0], dp = [0, 0, 0], dd = [0, 0, 0], dw = [0, 0, 0], a0 = 0, d0 = 0, m0 = 0, Mi = 0, mM = 0;
    var bS = 0, bW = 0, pS = 0, pW = 0, hS = 0, hW = 0, gS = 0, gW = 0, st = 0, ns = 0, lanes = [[], [], []], hole = [0, 0, 0];
    for (i = 0; i < F.length; i++) {
      var f = F[i], pos = f[0], wA = M.W_ATT[pos], wD = M.W_DEF[pos], wM = M.W_MID[pos], r = M.clamp((f[1] - 50) / 34, 0, 1), l = M.clamp((50 - f[1]) / 34, 0, 1), sh = [l, 1 - l - r, r];
      var id = T.slots[i], o = id ? T.on[id] : null, ins = M.INST[T.inst[i]] || null;
      a0 += wA; d0 += wD; m0 += wM;
      if (!o || o.out != null) { if (pos !== "GK") for (k = 0; k < 3; k++) hole[k] += sh[k] * (wA + wD); continue; }
      var p = o.p, tired = o.st < 72 ? (72 - o.st) * 0.2 : 0, e = M.eff(p, pos) - tired, ea = e + (ins && ins.a || 0), ed = e + (ins && ins.d || 0) - (o.care ? 3 : 0), n = N[p.pos];
      if (ins && ins.cen && wA) { var cv = ins.cen, side = r > l ? 2 : 0; if (cv > 0) { sh = sh.slice(); var mv = sh[side] * cv; sh[side] -= mv; sh[1] += mv; } }
      o.pos = pos; o.w = wA; o.d = wD; o.m = wM; o.ins = ins; o.x = sh; act.push(o); st += o.st; ns++;
      Mi += wM * (e + (ins && ins.mid || 0)); mM += wM;
      if (pos === "GK") { T.gk = o; bS += 0.3 * (p.at[2] - n[2]); bW += 0.3; for (k = 0; k < 3; k++) { dS[k] += wD / 3 * ed; dM[k] += wD / 3; } continue; }
      var pac = p.at[0] - n[0] - tired * 1.6, dri = p.at[3] - n[3], def = p.at[4] - n[4], pw = ins && ins.pace || 1;
      for (k = 0; k < 3; k++) if (sh[k] > 0) {
        aS[k] += wA * sh[k] * ea; aM[k] += wA * sh[k]; dS[k] += wD * sh[k] * ed; dM[k] += wD * sh[k];
        if (wA >= 0.5) { var w1 = wA * sh[k] * pw; ap[k] += w1 * pac; ad[k] += w1 * dri; aw[k] += w1; }
        if (wD >= 0.6) { var w2 = wD * sh[k]; dp[k] += w2 * pac; dd[k] += w2 * def; dw[k] += w2; }
      }
      if (wD >= 0.45) { bS += (p.at[2] - n[2]) * 1; bW += 1; }                      // playing out: passing of defenders and midfielders
      if (wM >= 0.3 || wA >= 0.8) { pS += (p.at[0] - n[0]) * 0.5 + (p.at[5] - n[5]) * 0.5; pW += 1; }  // winning it back: legs and strength of midfield and attack
      if (wA >= 1) { hS += p.at[5] - n[5]; hW += 1; } else if (wA >= 0.35 && (r > 0.5 || l > 0.5)) { hS += (p.at[2] - n[2]) * 0.7; hW += 0.7; }
      if (pos === "CB") { gS += p.at[5] - n[5]; gW += 1; }
    }
    var tA = 0, tAm = 0, tD = 0, tDm = 0; for (k = 0; k < 3; k++) { tA += aS[k]; tAm += aM[k]; tD += dS[k]; tDm += dM[k]; }
    tA = tAm ? tA / tAm : 40; tD = tDm ? tD / tDm : 40;
    var gA = (1 - tAm / a0) * 58, gD = (1 - tDm / d0) * 58;  // men missing after a red card or an injury with no substitutes left
    T.A = tA - gA; T.D = tD - gD; T.Mi = (mM ? Mi / mM : 40) - (1 - mM / m0) * 24;
    T.la = T.la || [0, 0, 0]; T.ld = T.ld || [0, 0, 0]; T.nat = T.nat || [0, 0, 0]; T.ap = ap; T.ad = ad; T.dp = dp; T.dd = dd;
    for (k = 0; k < 3; k++) {
      T.la[k] = (aM[k] > 0.25 ? 0.65 * aS[k] / aM[k] + 0.35 * tA : tA - 1.5) - gA; T.ld[k] = (dM[k] > 0.45 ? 0.62 * dS[k] / dM[k] + 0.38 * tD : tD - 1.5) - gD - hole[k] * 1.5;
      T.nat[k] = 0.5 * [0.3, 0.4, 0.3][k] + 0.5 * aM[k] / Math.max(0.1, tAm);
      ap[k] = aw[k] > 0.2 ? ap[k] / aw[k] : tA - 2; ad[k] = aw[k] > 0.2 ? ad[k] / aw[k] : tA - 2; dp[k] = dw[k] > 0.2 ? dp[k] / dw[k] : tD - 2; dd[k] = dw[k] > 0.2 ? dd[k] / dw[k] : tD - 2;
    }
    T.bq = bW ? bS / bW : 60; T.pq = pW ? pS / pW : 60; T.hq = hW ? hS / hW : 60; T.gq = gW ? gS / gW : 60;
    T.legs = ns ? st / ns : 60; T.act = act; T.ment = (T.tac.ment - 2) * 2;
    T.dirty = false; T.ver = (T.ver || 0) + 1;  // M.stepMinute refreshes the match when a side has been rated again
  };

  // ---------- two plans and two teams against each other ----------
  // pair() fills R: goals per 90 minutes for both sides, and the share and strength of each lane. `out` collects the reasons.
  var R = { l: [0, 0], s: [[0, 0, 0], [0, 0, 0]], e: [[0, 0, 0], [0, 0, 0]] };
  function clampE(v) { return v > 22 ? 22 : v < -22 ? -22 : v; }
  function pair(X, vx, Y, vy, home, out) {
    var G = 0, i, k, v, px = vx, py = vy;
    // a press fades when the legs go
    if (vx[1] > 0 && X.legs < 78) { px = vx.slice(); px[1] *= M.clamp((X.legs - 42) / 36, 0.2, 1); }
    if (vy[1] > 0 && Y.legs < 78) { py = vy.slice(); py[1] *= M.clamp((Y.legs - 42) / 36, 0.2, 1); }
    for (i = 0; i < TACT.length; i++) { v = TACT[i][1] * TACT[i][2](px, py); G += v; if (out) out.push([TACT[i][0], v]); }
    v = M.shapeEdge(X.form, Y.form); G += v; if (out) out.push(["shape", v]);
    // the same plan depends on who has to carry it out
    v = M.clamp(0.011 * ((X.pq - Y.bq) * (0.4 + 0.6 * px[1]) * (px[1] < -0.6 ? 0 : 1) - (Y.pq - X.bq) * (0.4 + 0.6 * py[1]) * (py[1] < -0.6 ? 0 : 1)), -0.25, 0.25); G += v; if (out) out.push(["pressq", v]);
    v = M.clamp(0.009 * ((X.hq - Y.gq) * (0.5 + 0.5 * vx[2]) - (Y.hq - X.gq) * (0.5 + 0.5 * vy[2])), -0.2, 0.2); G += v; if (out) out.push(["air", v]);
    v = M.clamp(0.008 * ((X.bq - Y.bq) * (0.5 - 0.25 * (vx[3] + vy[3]))), -0.15, 0.15); G += v; if (out) out.push(["build", v]);
    v = (X.Mi - Y.Mi) / MIDS; G += v; if (out) out.push(["mid", v]);
    if (X.read) { G -= X.read; if (out) out.push(["read", -X.read]); } if (Y.read) { G += Y.read; if (out) out.push(["read", Y.read]); }
    var open = 0.09 * (vx[0] + vy[0]) * 2 * 0.62 + 0.035 * (vx[3] + vy[3]);  // both sides' chances rise when either team opens up
    for (var s = 0; s < 2; s++) {
      var T = s ? Y : X, O = s ? X : Y, vt = s ? vy : vx, vo = s ? vx : vy, sh = R.s[s], ed = R.e[s], tot = 0, lam = 0, li = T.tac.lane ? LN.indexOf(T.tac.lane) : -1, gi = O.guard ? 2 - LN.indexOf(O.guard) : -1;
      var lf = (0.55 + 0.45 * vo[4]) * (1 + 0.25 * vt[3]);  // pace counts for most against a high line, for little against a deep one
      for (k = 0; k < 3; k++) {
        var q = 2 - k, du = 0.0105 * clampE(T.ap[k] - O.dp[q]) * lf + 0.006 * clampE(T.ad[k] - O.dd[q]);
        ed[k] = (T.la[k] - O.ld[q]) / SCALE + du + (gi === k ? -0.16 : gi >= 0 ? 0.045 : 0);
        sh[k] = T.nat[k] * (k !== 1 ? 1 + 0.28 * vt[2] : 1 - 0.18 * vt[2]) * Math.exp(ed[k] * 0.6) * (li === k ? 1.75 : 1); tot += sh[k];
      }
      for (k = 0; k < 3; k++) { sh[k] /= tot; lam += sh[k] * Math.exp(ed[k]) * (li === k ? 0.93 : 1); }  // a side that always goes the same way is a little easier to defend
      R.l[s] = Math.exp(MU + open + (s ? -G : G) / 2 + (s ? -home : home) / 2) * lam;
    }
    return R;
  }
  M.pair = function (X, Y, home, out) { M.rate(X); M.rate(Y); return pair(X, M.vec(X.tac), Y, M.vec(Y.tac), home || 0, out); };
  M.outlook = function (X, Y, home) { var r = M.pair(X, Y, home); return [r.l[0], r.l[1]]; };  // expected goals of both sides over 90 minutes

  // ---------- how good is a plan? league points a coach can expect from here ----------
  function phi(z) { var t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; }
  M.points = function (lt, lo, diff, left, ko) {  // lt/lo: goals per 90 for and against, diff: goal difference now, left: share of the match left
    var mu = diff + (lt - lo) * left, sg = Math.sqrt(0.05 + (lt + lo) * left), w = 1 - phi((0.5 - mu) / sg), nl = 1 - phi((-0.5 - mu) / sg), d = nl - w;
    return ko ? 3 * w + 1.5 * d : 3 * w + d;
  };
  var KEYS = ["ment", "press", "width", "tempo", "line"], LIM = [4, 2, 2, 2, 2];
  // the coach compares his own plan with nearby ones. A better coach sees more of the difference and changes more.
  M.choosePlan = function (T, O, home, side, o) {  // o: {diff, left, ko, q (coach 0-1), max steps, only, vo (what he expects from the opponent), base}
    M.rate(T); M.rate(O);
    var tac = Object.assign({}, T.tac), vo = o.vo || M.vec(O.tac), base = o.base || T.tac, lf = o.left == null ? 1 : Math.max(0.05, o.left), noise = (1 - o.q) * 0.09 * lf, steps = 0, lane0 = T.tac.lane;
    function val(t) {
      var v = M.vec(t), r = side ? pair(O, vo, T, v, home) : pair(T, v, O, vo, home);
      var dev = 0; for (var i = 0; i < 5; i++) dev += Math.abs(t[KEYS[i]] - base[KEYS[i]]);
      return M.points(r.l[side], r.l[1 - side], o.diff || 0, o.left == null ? 1 : o.left, o.ko) - dev * (0.02 + 0.02 * (1 - o.q)) * (o.loose ? 0.5 : 1) * lf;
    }
    var cur = val(tac), first = cur;
    while (steps < (o.max || 1)) {
      var bk = -1, bd = 0, bv = cur + 0.012 * lf;
      for (var i = 0; i < 5; i++) {
        if (o.only != null && o.only !== i) continue;
        for (var d = -1; d <= 1; d += 2) {
          var k = KEYS[i], nv = tac[k] + d; if (nv < 0 || nv > LIM[i]) continue;
          if (o.lim && Math.abs(nv - base[k]) > o.lim) continue;
          tac[k] = nv; var x = val(tac) + (noise ? (M.rnd() - 0.5) * noise : 0); tac[k] = nv - d;
          if (x > bv) { bv = x; bk = i; bd = d; }
        }
      }
      if (bk < 0) break;
      tac[KEYS[bk]] += bd; cur = val(tac); steps++;
    }
    if (o.lanes) {  // attack the weaker side when it is worth it
      T.tac.lane = ""; var b0 = val(tac), bl = "", r0 = side ? R.e[1] : R.e[0], top = r0[0] > r0[2] ? "L" : "R";
      T.tac.lane = top; if (val(tac) > b0 + 0.02 * lf) bl = top;
      T.tac.lane = lane0; tac.lane = bl;
    }
    return { tac: tac, gain: cur - first };
  };

  // ---------- the user's habits: what opponents have seen in his last matches ----------
  M.habit = function () {
    var U = M.S.user, h = U && U.hab; if (!h || !h.length) return null;
    var w = 0, v = [0, 0, 0, 0, 0], fm = {}, ln = {};
    h.forEach(function (x, i) { var k = Math.pow(0.8, h.length - 1 - i); w += k; var y = M.vec(x); for (var j = 0; j < 5; j++) v[j] += y[j] * k; fm[x.form] = (fm[x.form] || 0) + k; if (x.lane) ln[x.lane] = (ln[x.lane] || 0) + k; });
    var top = Object.keys(fm).sort(function (a, b) { return fm[b] - fm[a]; })[0], lane = Object.keys(ln).sort(function (a, b) { return ln[b] - ln[a]; })[0];
    return { v: v.map(function (x) { return x / w; }), form: top, lane: lane && ln[lane] > w * 0.5 ? lane : "", n: h.length };
  };
  M.samePlan = function (a, b) { var d = 0; for (var i = 0; i < 5; i++) d += Math.abs(a[KEYS[i]] - b[KEYS[i]]); return d + (a.form !== b.form ? 1.5 : 0) + ((a.lane || "") !== (b.lane || "") ? 0.5 : 0); };
  M.readCount = function (plan) {  // how many of the last matches in a row were played with (almost) this plan
    var U = M.S.user, h = U && U.hab || [], n = 0;
    for (var i = h.length - 1; i >= 0; i--) { if (M.samePlan(h[i], plan) <= 1) n++; else break; }
    return n;
  };

  // ---------- match state ----------
  M.nextFxOf = function (tid, d) {  // the club's next match after day d (within five days)
    var S = M.S; if (!S._fxDay) M.indexFx();
    for (var k = d + 1; k <= d + 5; k++) { var l = S._fxDay[k]; if (l) for (var i = 0; i < l.length; i++) if (l[i].h === tid || l[i].a === tid) return l[i]; }
    return null;
  };
  M.weight = function (f, tid) {  // how much a match matters to a club (0-1)
    var S = M.S, E = S.comps[f.c], o = f.h === tid ? f.a : f.h, gap = S.c[tid] && S.c[o] ? M.clubLevel(tid) - M.clubLevel(o) : 0, w;
    if (f.final) return 1;
    if (E && E.kind === "euro") w = f.tie ? 0.95 : 0.75; else if (E && E.kind === "cup") w = 0.4; else if (E && E.kind === "super") w = 0.6; else w = 0.7;
    return M.clamp(w - M.clamp((gap - 6) * 0.03, 0, 0.3), 0.15, 1);
  };
  M.aiPrepare = function (f, tid, opp) {
    if (!M.isUser(opp)) return M.aiPick(f, tid, opp);
    var S = M.S, x = f.pl; if (!x || x.t !== tid || x.s.some(function (id) { return id && (!S.p[id] || S.p[id].tid !== tid || !M.available(S.p[id])); })) { var r0 = S.rng; S.rng = Math.floor(M.hash("xi" + (S.id || "") + "-" + f.i) * 2147483647) | 0; var l = M.aiPick(f, tid, opp); S.rng = r0;  // the same choice whether you look at the report or not
      x = f.pl = { t: tid, f: l.form, s: l.slots, b: l.bench }; }
    return { form: x.f, slots: x.s.slice(), bench: x.b.slice() };
  };
  M.aiPick = function (f, tid, opp) {  // line-up and shape for this match
    var S = M.S, c = S.c[tid], q = c.coach && c.coach.q != null ? c.coach.q : 0.5, form = c.form, nx = M.nextFxOf(tid, f.d), w = M.weight(f, tid), rest = 0, easy = 0;
    if (nx) { var w2 = M.weight(nx, tid); rest = M.clamp((w2 - w) * 1.6 + (nx.d - f.d <= 4 ? 0.25 : 0), 0, 1); }
    if (M.clubLevel(tid) - M.clubLevel(opp) >= 5 && w < 0.75) easy = 1;
    var oc = S.c[opp], hab = M.isUser(opp) ? M.habit() : null, of = hab ? hab.form : oc.form;
    if (c.forms && of && M.chance(0.35 + q * 0.5)) {  // a second or third shape that suits this opponent better, when the squad can play it
      var bv = -1e9; c.forms.forEach(function (x) { var v = of ? M.shapeEdge(x[0], of) * 0.75 + x[1] / 11 / SCALE * 2 : -9; if (x[0] === form) v += 0.03; if (v > bv) { bv = v; form = x[0]; } });
    }
    return M.pickLineup(tid, form, { rest: rest, easy: easy });
  };
  // when a match is only simulated, the assistant leaves out men who are too tired to start (the saved line-up does not change)
  M.restTired = function (lu, tid) {
    var S = M.S, F = M.shape11(lu.form);
    lu.slots = lu.slots.slice(); lu.bench = lu.bench.slice();
    lu.slots.forEach(function (id, i) {
      var p = S.p[id]; if (!p || p.fit >= 84 || F[i][0] === "GK") return;
      var best = null, bv = M.eff(p, F[i][0]) - (84 - p.fit) * 0.3;
      M.squadOf(tid).forEach(function (q) { if (!M.available(q) || lu.slots.indexOf(q.id) >= 0 || q.pos === "GK") return; var v = M.eff(q, F[i][0]); if (v > bv) { bv = v; best = q; } });
      if (!best) return;
      var b = lu.bench.indexOf(best.id); if (b >= 0) lu.bench[b] = p.id;
      lu.slots[i] = best.id; lu.notes.push(p.n + " is rested, " + best.n + " starts");
    });
    return lu;
  };
  M.startMatch = function (f, quick) {
    var S = M.S, sides = [f.h, f.a].map(function (tid, s) {
      var isUser = !!(S.user && S.user.tid === tid), c = S.c[tid];
      if (isUser) return M.mkSide(tid, quick ? M.restTired(M.userLineup(true), tid) : M.userLineup(true), M.plan().tac, M.plan().inst, M.plan().setp, true);
      if (!c.style) M.styleFor(tid); if (!c.form) c.form = M.bestFormation(tid);
      return M.mkSide(tid, M.aiPrepare(f, tid, s ? f.h : f.a), M.tacOf(c.style), {}, {}, false);
    });
    var m = { f: f, t: sides, min: 0, sc: [0, 0], ev: [], st: { poss: [0, 0], sh: [0, 0], sot: [0, 0], xg: [0, 0], cor: [0, 0], fou: [0, 0], off: [0, 0], yc: [0, 0], rc: [0, 0] },
      ko: !!f.ko, et: false, pens: null, done: false, half: 1, phase: "h1", agg: null, ball: 50, ho: [{}, {}], lx: [[0, 0, 0], [0, 0, 0]], ed: {} };
    if (f.first) { var f1 = M.fxById(f.first); m.agg = f1 ? [f1.ag, f1.hg] : [0, 0]; }  // first leg score from this home side's view
    m.home = f.neutral ? 0 : HOME;
    m.keep = !!(sides[0].user || sides[1].user || f.final);
    // the coaches' plans: each AI coach prepares for what he has seen of the opponent, not for what he is about to do
    [0, 1].forEach(function (s) {
      var T = sides[s], O = sides[1 - s], c = S.c[T.tid]; if (T.user) { T.start = Object.assign({ form: T.form }, T.tac); return; }
      var q = c.coach && c.coach.q != null ? c.coach.q : 0.5, vo, loose = 0;
      if (O.user) {
        var hb = M.habit(), plan = Object.assign({ form: O.form }, O.tac), n = M.readCount(plan);
        var sure = M.clamp(0.2 + n * 0.025, 0.2, 0.45);  // the more often they have seen the plan, the surer they are; a change makes them guess again
        vo = (hb ? hb.v : M.vec(M.tacOf(S.c[O.tid].style || M.styleFor(O.tid)))).map(function (x) { return x * sure; }); loose = n >= 10;
        O.read = Math.round(1000 * 0.05 * M.clamp((n - 4) / 12, 0, 1) * (0.5 + 0.5 * q)) / 1000; O.readN = n;
        if (hb && hb.lane && n >= 3) T.guard = hb.lane === "L" ? "R" : hb.lane === "R" ? "L" : "C";
      } else vo = M.vec(O.tac);
      var ch = M.choosePlan(T, O, m.home, s, { q: q, max: loose ? 3 : q > 0.66 ? 3 : q > 0.33 ? 2 : 1, vo: vo, base: M.tacOf(c.style), loose: loose, ko: m.ko, lanes: q > 0.4, diff: m.agg ? (s ? m.agg[1] - m.agg[0] : m.agg[0] - m.agg[1]) : 0 });
      T.plan = ch.tac;
    });
    sides.forEach(function (T) { if (T.plan) { Object.assign(T.tac, T.plan); T.base = Object.assign({}, T.plan); T.start = Object.assign({ form: T.form }, T.plan); delete T.plan; T.dirty = true; } });
    return m;
  };

  // ---------- a match in progress, put away and picked up again (somebody closes the page at 71 minutes) ----------
  M.packMatch = function (m) {
    return JSON.stringify(Object.assign({}, m, { f: m.f.i, rng: M.S.rng, hw: null, t: m.t.map(function (T) { var on = {}; Object.keys(T.on).forEach(function (id) { on[id] = Object.assign({}, T.on[id], { p: 0 }); }); return Object.assign({}, T, { on: on, act: null, gk: null }); }) }));
  };
  M.unpackMatch = function (j) {
    var S = M.S, m = typeof j === "string" ? JSON.parse(j) : j, ok = true; m.f = M.fxById(m.f); if (!m.f || m.f.hg != null) return null;
    m.t.forEach(function (T) { Object.keys(T.on).forEach(function (id) { var p = S.p[id]; if (!p) ok = false; T.on[id].p = p; }); T.dirty = true; }); if (!ok) return null;
    M.rate(m.t[0]); M.rate(m.t[1]); m.t[0].dirty = m.t[1].dirty = true; S.rng = m.rng; delete m.rng; return m;
  };

  // ---------- chances per minute, refreshed when something changes and every few minutes for fatigue ----------
  M.refresh = function (m) {
    var X = m.t[0], Y = m.t[1], s, k, i; M.rate(X); M.rate(Y);
    var vx = M.vec(X.tac), vy = M.vec(Y.tac), key = X.tac.lane + Y.tac.lane;
    var r = pair(X, vx, Y, vy, m.home); void key;
    m.lam = [r.l[0], r.l[1]]; if (X.lift || Y.lift || X.mark || Y.mark) M.lifts(m); m.lane = [r.s[0].slice(), r.s[1].slice()]; m.edge = [r.e[0].slice(), r.e[1].slice()];
    m.ls = [0, 0]; m.hw = [null, null];
    for (s = 0; s < 2; s++) {
      var T = m.t[s], O = m.t[1 - s], vt = s ? vy : vx, vo = s ? vx : vy;
      m.ls[s] = 12.4 * Math.pow(m.lam[s] / 1.36, 0.55) * Math.exp(-0.07 * vo[4] + 0.05 * vt[3]);
      var W = [], tot = 0, xs = 0, cnt = 0;
      for (k = 0; k < 3; k++) {
        var sh = m.lane[s][k] * Math.exp(m.edge[s][k]), fl = k !== 1;
        var w = [1, 0.17 * Math.exp(0.55 * vt[3] - 0.6 * vt[0] + 0.7 * vo[0]), (fl ? 0.16 : 0.27) * Math.exp(0.65 * vo[4] + 0.2 * vt[3] + 0.012 * clampE(T.ap[k] - O.dp[2 - k])), (fl ? 0.55 : 0.06) * Math.exp(0.4 * vt[2] - 0.2 * vt[3]),
          (fl ? 0.12 : 0.42) * Math.exp(-0.5 * vo[4]), 0.2, 0.1 * Math.exp(0.9 * vt[1] - 0.35 * vo[3])], t = 0;
        for (i = 0; i < 7; i++) t += w[i];
        for (i = 0; i < 7; i++) { w[i] = w[i] / t * sh; W.push(w[i]); tot += w[i]; xs += w[i] * XGM[i]; }
      }
      void cnt; m.hw[s] = W; m.hw[s].tot = tot; m.hw[s].mu = xs / tot;
      // stamina per minute: pressing and playing fast cost legs
      var run = 0.255 + 0.045 * vt[1] + 0.025 * vt[3] + 0.01 * vt[4];
      T.act.forEach(function (o) { o.dr = (o.pos === "GK" ? 0.06 : run + (o.ins && o.ins.run || 0)) * o.legs; });
    }
    // possession: midfield quality first, then style (keeping the ball, pressing, holding a high line)
    var z = (X.Mi - Y.Mi) / 9 + 0.02 * (X.bq - Y.bq) - 0.17 * (vx[3] - vy[3]) + 0.09 * (vx[1] - vy[1]) + 0.08 * (vx[4] - vy[4]) + 0.06 * (vx[0] - vy[0]) + (m.home ? 0.08 : 0) + (shv(X.form)[1] - shv(Y.form)[1]) * 0.05;
    m.pH = 1 / (1 + Math.exp(-z)); m.next = m.min + 6; if (X.lift || Y.lift) m.next = Math.min(m.next, M.liftEnd(m)); m.refN = (m.refN || 0) + 1;
    if (m.keep) { note(m); if (m.min <= 1 || m.min === 46 || m.t[0].red + m.t[1].red !== m._rd) { m._rd = m.t[0].red + m.t[1].red; noteText(m); } }
  };
  function note(m) {  // running average of every edge, for the report after the match
    var out = []; pair(m.t[0], M.vec(m.t[0].tac), m.t[1], M.vec(m.t[1].tac), m.home, out);
    out.forEach(function (x) { m.ed[x[0]] = (m.ed[x[0]] || 0) + x[1]; }); m.edN = (m.edN || 0) + 1;
    for (var s = 0; s < 2; s++) for (var k = 0; k < 3; k++) { var z = "lane" + s + k; m.ed[z] = (m.ed[z] || 0) + m.edge[s][k]; }
  }

  // ---------- one minute ----------
  M.stepMinute = function (m) {
    var out = [], s, i, T, O;
    m.min++;
    var min = m.min;
    if (min === 46 && !m.et) m.half = 2; if (min === 91) m.half = 3; if (min === 106) m.half = 4;
    for (s = 0; s < 2; s++) { T = m.t[s]; if (!T.user || m.auto) M.aiCoach(m, s, out); }
    if (m.t[0].dirty || m.t[1].dirty || !m.lam || min >= m.next || m.v0 !== m.t[0].ver || m.v1 !== m.t[1].ver) { if (min >= m.next) m.t[0].dirty = m.t[1].dirty = true; M.refresh(m); m.v0 = m.t[0].ver; m.v1 = m.t[1].ver; }
    // spells: nobody is on top for ninety minutes. m.sw wanders around 0 (plus = the home side) and changes who has the ball
    // and who gets the chances right now; over a whole match it averages out, so it does not make either side better.
    m.sw = 0.85 * (m.sw || 0) * (min === 46 || min === 91 ? 0.4 : 1) + 0.53 * M.gauss();
    var tm = min <= 15 ? 0.85 : min >= 76 ? 1.18 : 1, possH = 1 / (1 + Math.exp(-(Math.log(m.pH / (1 - m.pH)) + 0.8 * m.sw)));
    var shown = 0.5 + 0.22 * Math.tanh((possH - 0.5) / 0.22);  // the share people see: even one-sided games stay near 70%
    m.st.poss[0] += shown; m.st.poss[1] += 1 - shown; m.lastPoss = possH;
    m.ball = M.clamp(m.ball + (possH - 0.5) * 6 + (M.rnd() - 0.5) * 18, 5, 95);
    for (s = 0; s < 2; s++) {
      T = m.t[s]; O = m.t[1 - s];
      var adv = ((s === 0 ? possH : 1 - possH) - 0.5) * 0.006, act = T.act;
      for (i = 0; i < act.length; i++) {  // legs, and midfielders of the side on top see their ratings creep up
        var o = act[i]; o.st -= o.dr; if (o.st < 10) o.st = 10; o.rt += adv * o.m;
      }
      if (M.chance(0.00155 * (T.tac.ment > 2 ? 1.12 : 1))) { M.penalty(m, s, out); continue; }
      var spell = Math.exp((s ? -0.34 : 0.34) * m.sw - 0.058), pg = m.lam[s] * 0.93 / 90 * tm * spell, ps = m.ls[s] / 90 * tm * spell;
      if (M.chance(ps)) M.shot(m, s, Math.min(0.6, pg / ps), out);
      else if (M.chance(3.2 / 90)) { m.st.cor[s]++; }
      if (M.chance(M.offRate(T, O) / 90)) M.offside(m, s, out);
      if (M.chance(0.012 * 5)) { var df = act[Math.floor(M.rnd() * act.length)]; if (df && df.d >= 0.8) df.rt += 0.075 * (df.p.at[4] / 70); }
      if (M.chance(0.0014 * (T.legs < 70 ? 1 + (70 - T.legs) / 50 : 1))) { var hurt = M.wpick(act, function (o) { return 1 + (100 - o.st) / 22; }); if (hurt && T.on[hurt.id].out == null) M.injury(m, s, hurt.id, out); }
      if (M.chance((10.5 + 1.2 * (T.tac.press - 1)) / 90)) { m.st.fou[s]++; if (M.chance(0.185 * (T.tac.press === 2 ? 1.1 : 1))) M.card(m, s, out); }
    }
    if (min === 45 && !m.et) out.push({ m: 45, t: "ht" });
    for (i = 0; i < out.length; i++) { var e = out[i]; if (e.t !== "miss" && e.t !== "save" && e.t !== "corner" && !e.kept) m.ev.push(e); }
    return out;
  };
  // offsides: about two a side in a match. A high line catches more runners, a deep one hardly any; fast football and men who run in behind are caught more often
  M.offRate = function (T, O) { return 1.8 * [0.55, 1, 1.55][O.tac.line == null ? 1 : O.tac.line] * [0.8, 1, 1.25][T.tac.tempo == null ? 1 : T.tac.tempo]; };
  M.offside = function (m, s, out) {
    var T = m.t[s], men = T.act.filter(function (o) { return o.out == null && o.pos !== "GK"; }); if (men.length < 3) return;
    var w = function (o) { return (/^(ST|CF)$/.test(o.pos) ? 6 : /^(LW|RW)$/.test(o.pos) ? 3.2 : /^(CAM|LM|RM)$/.test(o.pos) ? 1.3 : 0.12) * (o.ins && T.inst && T.inst[o.slot] === "behind" ? 1.6 : 1); }, r = M.wpick(men, w);
    var by = M.wpick(men.filter(function (o) { return o !== r; }), function (o) { return /^(CM|CAM|CDM)$/.test(o.pos) ? 3 : 1; }), pos = M.shape11(T.form)[T.on[r.id].slot][1];
    m.st.off[s]++; out.push({ m: m.min, t: "off", s: s, p: r.id, a: by.id, lane: pos < 34 ? "L" : pos > 66 ? "R" : "C", kept: 1 });
  };
  // one chance: where it comes from, how it is made, who shoots. xg is the real probability that the engine then rolls.
  M.shot = function (m, s, q, out) {
    var T = m.t[s], O = m.t[1 - s], W = m.hw[s], r = M.rnd() * W.tot, i = 0;
    while (i < 20 && (r -= W[i]) > 0) i++;
    var k = Math.floor(i / 7), h = i % 7, how = HOWS[h], lane = LN[k];
    var xg = M.clamp(q * XGM[h] / W.mu * (0.45 + M.rnd() * 1.1), 0.01, 0.85);
    var shooter = M.pickShooter(T, k, h); if (!shooter) return;
    var on = T.on[shooter], cr = null, e;
    m.st.sh[s]++; m.st.xg[s] += xg; m.lx[s][k] += xg; var ho = m.ho[s][how] = m.ho[s][how] || [0, 0]; ho[0]++;
    if (M.chance(xg)) { ho[1]++; M.goal(m, s, shooter, out, false, { lane: lane, how: how, xg: Math.round(xg * 100) / 100 }); return; }
    // the chance was made by someone: he gets credit too; a defender who blocks or clears gets credit
    if (M.chance(0.7)) { cr = M.pickAssister(T, shooter, k, h); if (cr && T.on[cr]) T.on[cr].rt += 0.05 + xg * 0.15; }
    var onT = M.chance(0.3 + xg * 0.3), big = xg >= 0.25; xg = Math.round(xg * 100) / 100;
    if (onT) { m.st.sot[s]++; on.rt += 0.08; on.sot++; var gk = M.keeper(O); if (gk) O.on[gk].rt += 0.1 + xg * 0.4; if (gk) O.on[gk].sv = (O.on[gk].sv || 0) + 1; e = { m: m.min, t: "save", s: s, p: shooter, c: cr, big: big, gk: gk }; }
    else {
      if (big) on.rt -= 0.08;
      var bl = M.wpick(O.act, function (o) { return o.d >= 0.8 ? 1 : 0.1; }); var blk = bl && M.chance(0.4); if (blk) bl.rt += 0.06;
      e = { m: m.min, t: "miss", s: s, p: shooter, c: cr, big: big, bl: blk ? bl.id : null, res: blk ? "block" : ["wide", "wide", "over", "over", "post"][(m.min * 7 + m.st.sh[s] * 3 + s) % 5] };
    }
    e.lane = lane; e.how = how; e.xg = xg; if (m.keep) e.seq = M.seqOf(m, e); out.push(e);
    if (M.chance(0.28)) { m.st.cor[s]++; out.push({ m: m.min, t: "corner", s: s }); }
  };
  // how the chance came about, as steps on the pitch: {p, x, y, a, o}. x: 0 own goal, 100 their goal. y: 0 the attacker's
  // left touchline, 100 his right. o: 1 for a man of the defending side. Uses its own numbers, so watching never changes a result.
  M.spot = function (T, id) { var o = T.on[id], f = M.shape11(T.form)[o ? o.slot : 10] || ["ST", 50, 82]; return [f[2], f[1]]; };
  M.seqOf = function (m, e) {
    var T = m.t[e.s], O = m.t[1 - e.s], n = 0, h0 = "q" + m.f.i + "." + m.min + "." + e.s + "." + m.st.sh[e.s], R = function (a, b) { return a + (b - a) * hash(h0 + "." + n++); }, out = [];
    var side = e.lane === "L" ? 0 : e.lane === "R" ? 2 : 1, ly = side === 0 ? [6, 22] : side === 2 ? [78, 94] : [38, 62], p = e.p, a = e.a || e.c || null; if (a === p || a && !T.on[a]) a = null;
    var add = function (id, act, x, y, opp) { var z = { p: +id, x: Math.round(x), y: Math.round(M.clamp(y, 2, 98)), a: act }; if (opp) z.o = 1; out.push(z); return z; };
    var men = T.act.filter(function (o) { return o.out == null && o.pos !== "GK" && String(o.id) !== String(p) && String(o.id) !== String(a); }), near = function (x, y) { var b = null, bv = 1e9; men.forEach(function (o) { var q = M.spot(T, o.id), v = Math.abs(q[0] - x) + Math.abs(q[1] - y) * 0.7 + R(0, 12); if (v < bv) { bv = v; b = o; } }); if (b) men.splice(men.indexOf(b), 1); return b ? b.id : null; };
    var foe = function (x, y) { var b = null, bv = 1e9; O.act.forEach(function (o) { if (o.out != null || o.pos === "GK") return; var q = M.spot(O, o.id), v = Math.abs(100 - q[0] - x) + Math.abs(100 - q[1] - y); if (v < bv) { bv = v; b = o; } }); return b ? b.id : null; };
    var close = e.xg >= 0.25, sx = close ? R(89, 94) : R(82, 89), sy = side === 1 ? R(40, 60) : side === 0 ? R(26, 44) : R(56, 74), d;
    if (e.how === "pen") { sx = 89; sy = 50; }
    else if (e.how === "set") {
      sx = R(90, 95); sy = R(41, 59); if (a) { if (side === 1) add(a, "cross", R(68, 74), R(35, 65)); else add(a, "cross", 99, side === 0 ? 1 : 99); } else if ((d = foe(92, 50))) add(d, "clear", 93, R(42, 58), 1);
    } else if (e.how === "cross") {
      sx = R(89, 95); sy = R(42, 58); var cy = side === 1 ? (R(0, 1) < 0.5 ? 20 : 80) : side === 0 ? R(5, 14) : R(86, 95), f0 = near(48, cy); if (a) { if (f0) add(f0, "pass", R(46, 56), M.clamp(cy + R(-8, 8), 6, 94)); add(a, "carry", R(66, 74), cy); add(a, "cross", R(86, 93), cy); } else if ((d = foe(90, cy))) add(d, "clear", 91, R(40, 60), 1);
    } else if (e.how === "press") {
      var t0 = near(66, (ly[0] + ly[1]) / 2) || a; if (a && R(0, 1) < 0.5) t0 = a; if (!a) add(p, "tackle", R(68, 76), R(ly[0], ly[1])); else if (t0) { add(t0, "tackle", R(66, 74), R(ly[0], ly[1])); if (t0 !== a) add(t0, "pass", R(68, 76), R(ly[0], ly[1])); add(a, "pass", R(75, 82), R(ly[0], ly[1])); }
    } else if (e.how === "counter") {
      var t1 = near(24, 50); if (t1) add(t1, "tackle", R(20, 32), R(30, 70)); if (t1 && a) add(t1, "pass", R(24, 34), R(30, 70)); if (a) { add(a, "carry", R(46, 54), R(ly[0], ly[1])); add(a, "pass", R(70, 78), R(ly[0], ly[1])); } else add(p, "carry", R(40, 50), R(ly[0], ly[1]));
    } else if (e.how === "through") {
      var t2 = near(44, 50); if (a) { if (t2) add(t2, "pass", R(40, 50), R(35, 65)); add(a, "pass", R(58, 68), R(ly[0], ly[1])); } else if ((d = foe(70, 50))) add(d, "clear", R(66, 74), R(ly[0], ly[1]), 1); add(p, "carry", R(76, 82), sy + R(-6, 6));
    } else if (e.how === "long") { sx = R(70, 78); sy = R(28, 72); if (a) add(a, "pass", R(64, 74), M.clamp(sy + R(-22, 22), 6, 94)); else if ((d = foe(84, 50))) add(d, "clear", R(82, 88), R(38, 62), 1); }
    else {
      var t3 = near(46, 50), t4 = near(60, (ly[0] + ly[1]) / 2); if (a) { if (t3) add(t3, "pass", R(40, 52), R(32, 68)); if (t4) add(t4, "pass", R(56, 66), R(ly[0], ly[1])); add(a, "pass", R(74, 82), R(ly[0], ly[1])); } else { if ((d = foe(80, 50))) add(d, "clear", R(76, 84), R(35, 65), 1); add(p, "carry", R(74, 80), sy + R(-6, 6)); }
    }
    var x = add(p, "shot", sx, sy), res = e.t === "goal" ? "goal" : e.t === "save" ? "save" : e.t === "penmiss" ? (e.gk ? "save" : "wide") : e.res;
    x.to = res === "wide" ? [100, R(0, 1) < 0.5 ? Math.round(R(36, 43)) : Math.round(R(57, 64))] : res === "post" ? [100, R(0, 1) < 0.5 ? 45 : 55] : [100, Math.round(R(46, 54))]; if (res === "over") x.over = 1;
    e.head = (e.how === "cross" || e.how === "set" && !(side === 1 && a)) && R(0, 1) < 0.72 ? 1 : 0;
    e.end = res === "save" ? (R(0, 1) < 0.55 ? "held" : "parried") : res === "block" ? "blocked" : res === "wide" ? (x.to[1] < 50 ? "wideL" : "wideR") : res === "goal" ? undefined : res; if (e.end === undefined) delete e.end;
    if (res === "save" && e.gk) add(e.gk, "save", 98, x.to[1], 1);
    if (res === "block" && e.bl) { x.to = [Math.round(sx + 3), Math.round(sy)]; add(e.bl, "block", sx + 3, sy, 1); }
    return out;
  };
  // where a side stands with and without the ball, from its shape and instructions; same axes as seq
  M.shape = function (m, s) {
    var T = m.t[s], t = T.tac, F = M.shape11(T.form), out = { with: [], without: [], line: 0, width: 0, press: t.press }; if (T.dirty) M.rate(T);
    var back = 13 + 8.5 * t.line + 2 * t.press, deep = 34 + 7 * t.press + 2 * (t.ment - 2), nar = 0.66 + 0.07 * t.width + 0.04 * t.line, wide = 0.84 + 0.13 * t.width, up = 6 + 5 * t.line + 3.5 * (t.ment - 2), sh = t.lane === "L" ? -5 : t.lane === "R" ? 5 : 0, mn = 99, mx = 0, dl = 0, dn = 0;
    T.slots.forEach(function (id, i) {
      var o = id && T.on[id]; if (!o || o.out != null || !F[i]) return; var pos = F[i][0], y = F[i][1], x = F[i][2];
      if (pos === "GK") { out.with.push({ id: +id, pos: pos, x: 5 + 3 * t.line, y: 50 }); out.without.push({ id: +id, pos: pos, x: 3 + t.line, y: 50 }); return; }
      var ins = o.ins && T.inst && T.inst[i] || "", k = (x - 18) / 66, full = /B$/.test(pos) && pos !== "CB", wx = x * 0.9 + up + (full ? 5 * t.width : 0) + (t.tempo === 2 && k > 0.8 ? 4 : 0) + (ins === "join" || ins === "forward" ? 9 : ins === "stay" || ins === "cover" ? -7 : ins === "behind" ? 4 : ins === "deep" ? -8 : 0), wy = 50 + (y - 50) * wide * (ins === "inside" ? 0.6 : ins === "wide" ? 1.12 : 1) + sh;
      var ox = back + k * deep, oy = 50 + (y - 50) * nar, a = { id: +id, pos: pos, x: Math.round(M.clamp(wx, 8, 94)), y: Math.round(M.clamp(wy, 3, 97)) }, b = { id: +id, pos: pos, x: Math.round(M.clamp(ox, 6, 88)), y: Math.round(M.clamp(oy, 5, 95)) };
      out.with.push(a); out.without.push(b); mn = Math.min(mn, a.y); mx = Math.max(mx, a.y); if (M.W_DEF[pos] >= 0.8 && pos !== "CDM") { dl += b.x; dn++; }
    });
    out.line = dn ? Math.round(dl / dn) : 0; out.width = Math.max(0, mx - mn);
    out.note = (t.press === 2 ? "Pressing high" : t.press === 0 ? "Waiting in their own half" : "Pressing in midfield") + ", " + (t.line === 2 ? "a high line" : t.line === 0 ? "a deep line" : "a normal line") + ", " + (t.width === 2 ? "using the flanks" : t.width === 0 ? "narrow" : "normal width") + (t.lane ? ", most attacks " + (t.lane === "C" ? "through the middle" : "down the " + M.LANE_NAME[t.lane]) : "") + ".";
    return out;
  };
  // why a player was the best: only what he really did
  M.manWhy = function (m, s, id) {
    var T = m.t[s], o = T.on[id], l = [], pos = M.slotPos(T, o.slot), mins = (o.out != null ? o.out : m.min) - o.in;
    if (o.g) l.push(o.g === 1 ? "a goal" : o.g + " goals"); if (o.a) l.push(o.a === 1 ? "an assist" : o.a + " assists"); if (o.sv) l.push(o.sv + (o.sv === 1 ? " save" : " saves"));
    if (m.sc[1 - s] === 0 && mins >= 60 && M.W_DEF[pos] >= 0.65) l.push(m.done ? "a clean sheet" : "nothing conceded"); if (!o.g && o.sot > 1) l.push(o.sot + " shots on target");
    return (l.length ? l.slice(0, -1).join(", ") + (l.length > 1 ? " and " : "") + l[l.length - 1] + ", " : "") + "rating " + M.playerRating(m, s, id).toFixed(1);
  };
  M.best = function (m, side) {
    var b = null, bv = 0; [0, 1].forEach(function (s) { if (side != null && s !== side) return; Object.keys(m.t[s].on).forEach(function (id) { var r = M.playerRating(m, s, id); if (r > bv) { bv = r; b = { id: +id, s: s, why: "" }; } }); });
    if (b) b.why = M.manWhy(m, b.s, b.id); return b;
  };
  M.report = function (m) {  // half time and full time: the numbers, the players, what works and what does not
    var me = m.t[1].user ? 1 : 0, st = m.st, hp = Math.round(100 * st.poss[0] / Math.max(1, st.poss[0] + st.poss[1])), x = st.xg.map(function (v) { return Math.round(v * 10) / 10; });
    var row = function (k, t, a, b) { return { k: k, t: t, h: a, a: b }; }, good = [], bad = [];
    edges(m).forEach(function (e) { if (e[2] >= 0.05) (e[1] === me ? good : bad).push(e[3] + "."); });
    var h = m.ho[me], best = null, worst = null; Object.keys(h).forEach(function (k) { if (h[k][1] && (!best || h[k][1] > h[best][1])) best = k; if (h[k][0] >= 3 && !h[k][1] && (!worst || h[k][0] > h[worst][0])) worst = k; });
    if (best) good.unshift((h[best][1] === 1 ? "One goal" : h[best][1] + " goals") + " from " + (best === "long" ? "long range" : HOWT[best]) + "."); if (worst) bad.push(h[worst][0] + (worst === "long" ? " " : " shots from ") + HOWT[worst] + " without a goal.");
    var ow = m.ho[1 - me]; Object.keys(ow).forEach(function (k) { if (ow[k][1]) bad.unshift("Conceded " + (ow[k][1] === 1 ? "a goal" : ow[k][1] + " goals") + " from " + HOWT[k] + "."); });
    m.t[me].act.forEach(function (o) { if (o.out == null && o.st < 58) bad.push(o.p.n + " is tired (" + Math.round(o.st) + "% energy)."); });
    return { stats: [row("poss", "Possession", hp + "%", 100 - hp + "%"), row("sh", "Shots", st.sh[0], st.sh[1]), row("sot", "On target", st.sot[0], st.sot[1]), row("xg", "Expected goals", x[0], x[1]), row("cor", "Corners", st.cor[0], st.cor[1]), row("fou", "Fouls", st.fou[0], st.fou[1]), row("off", "Offsides", st.off[0], st.off[1]), row("yc", "Yellow cards", st.yc[0], st.yc[1]), row("rc", "Red cards", st.rc[0], st.rc[1])],
      players: [0, 1].map(function (s) { var T = m.t[s]; return Object.keys(T.on).map(function (id) { var o = T.on[id]; return { id: +id, r: M.playerRating(m, s, id), g: o.g, a: o.a, st: Math.round(o.st), mins: (o.out != null ? o.out : m.min) - o.in, slot: o.slot }; }).sort(function (a, b) { return a.slot - b.slot || b.mins - a.mins; }); }),
      good: good.slice(0, 3), bad: bad.slice(0, 3), mvp: M.best(m), best: M.best(m, me) };
  };
  M.keeper = function (T) {  // also right in the minute in which the keeper was replaced
    if (!T.dirty && T.gk && T.gk.out == null) return T.gk.id;
    for (var i = 0; i < T.slots.length; i++) { var id = T.slots[i], o = id && T.on[id]; if (o && o.out == null && M.slotPos(T, i) === "GK") return o.id != null ? o.id : id; }
    return null;
  };
  var W_SHOOT = { GK: 0, CB: 0.17, RB: 0.14, LB: 0.14, RWB: 0.18, LWB: 0.18, CDM: 0.18, CM: 0.4, RM: 0.5, LM: 0.5, CAM: 0.62, RW: 0.78, LW: 0.78, CF: 0.85, ST: 0.92 };
  var W_MAKE = { GK: 0.02, CB: 0.12, RB: 0.45, LB: 0.45, RWB: 0.55, LWB: 0.55, CDM: 0.35, CM: 0.7, RM: 0.75, LM: 0.75, CAM: 1, RW: 0.85, LW: 0.85, CF: 0.6, ST: 0.45 };
  M.pickShooter = function (T, k, h) {
    if (T.dirty) M.rate(T);
    var o = M.wpick(T.act, function (o) {
      var p = o.p, w = W_SHOOT[o.pos]; if (!w) return 0;
      if (h === 5) w = o.pos === "CB" ? 0.9 : o.pos === "ST" || o.pos === "CF" ? 1 : 0.35;             // set pieces: the tall ones
      if (h === 4) w = o.m * 0.8 + w * 0.3;                                                              // long shots: midfielders
      if (k != null && h !== 5) w *= 0.4 + 0.9 * o.x[k] + (h === 3 ? 0.5 * o.x[1] : 0);                    // the lane the attack came through; crosses are finished in the middle
      if (o.ins && o.ins.sh) w *= o.ins.sh; if (o.mk) w *= 0.55;
      var a = h === 5 || h === 3 ? (p.at[1] + p.at[5]) / 2 : h === 1 || h === 2 ? (p.at[1] * 2 + p.at[0]) / 3 : p.at[1];
      return w * Math.pow(a / 70, 2) * (o.st > 40 ? 1 : 0.8);
    });
    return o ? o.id : null;
  };
  M.pickAssister = function (T, scorer, k, h) {
    if (T.dirty) M.rate(T);
    var o = M.wpick(T.act, function (o) {
      if (o.id === scorer) return 0;
      var w = W_MAKE[o.pos]; if (h === 5 && o.id === T.setp.ck) return 6; if (k != null) w *= 0.35 + o.x[k] * (h === 3 ? 1.4 : 0.9);
      if (o.ins && o.ins.as) w *= o.ins.as; if (o.mk) w *= 0.7;
      return w * Math.pow(o.p.at[2] / 70, 2);
    });
    return o ? o.id : null;
  };
  M.goal = function (m, s, scorer, out, pen, x) {
    var T = m.t[s], O = m.t[1 - s], as = null, h = x ? HOWS.indexOf(x.how) : 0, k = x ? LN.indexOf(x.lane) : 1;
    m.sc[s]++; m.st.sot[s]++;
    if (!pen && M.chance(h === 6 ? 0.5 : h === 4 ? 0.6 : 0.8)) { as = M.pickAssister(T, scorer, k, h); if (as) { T.on[as].a++; T.on[as].rt += 0.65; } }
    if (T.on[scorer]) { T.on[scorer].g++; T.on[scorer].rt += pen ? 0.75 : 1.05; }
    O.act.forEach(function (o) {  // the goal counts against the keeper and the defenders, most of all those in the lane it came through
      if (o.out != null) return;
      if (o.pos === "GK") o.rt -= 0.32; else if (o.d >= 0.65) o.rt -= pen ? 0.05 : 0.06 + 0.26 * o.x[2 - k];
    });
    if (!pen && M.chance(0.12)) { var d = M.wpick(O.act, function (o) { return o.d * (0.3 + o.x[2 - k]); }); if (d) d.rt -= 0.45; }
    var e = { m: m.min, t: "goal", s: s, p: scorer, a: as, pen: pen ? 1 : 0, sc: m.sc.slice(), lane: x ? x.lane : "C", how: x ? x.how : "pen", xg: x ? x.xg : 0.76 };
    if (m.keep) e.seq = M.seqOf(m, e); out.push(e); m.goalAt = m.min;
  };
  M.penalty = function (m, s, out, now) {
    var S = M.S, T = m.t[s], O = m.t[1 - s];
    if (m.askPen && !now && T.user && !m.auto && !m.pend) { m.pend = { s: s, m: m.min }; out.push({ m: m.min, t: "pen", s: s, kept: 1 }); return; }  // the screen asks who takes it (M.penTake)
    var tk = T.setp.pen && T.on[T.setp.pen] && T.on[T.setp.pen].out == null ? T.setp.pen : M.pickShooter(T);
    if (!tk) return;
    var gk = M.keeper(O), conv = M.clamp(0.77 + (S.p[tk].at[1] - 78) / 220 - (gk ? (S.p[gk].at[0] - 76) / 300 : -0.1), 0.55, 0.92), xg = Math.round(conv * 100) / 100, ho = m.ho[s].pen = m.ho[s].pen || [0, 0];
    m.st.sh[s]++; m.st.xg[s] += conv; ho[0]++;
    if (M.chance(conv)) { ho[1]++; M.goal(m, s, tk, out, true, { lane: "C", how: "pen", xg: xg }); }
    else { var pe = { m: m.min, t: "penmiss", s: s, p: tk, pen: 1, gk: gk, lane: "C", how: "pen", xg: xg }; if (m.keep) pe.seq = M.seqOf(m, pe); out.push(pe); if (T.on[tk]) T.on[tk].rt -= 0.6; if (gk) O.on[gk].rt += 0.8; }
  };
  M.card = function (m, s, out) {
    var T = m.t[s];
    var o = M.wpick(T.act, function (o) { return o.out != null ? 0 : (o.pos === "GK" ? 0.12 : o.d + 0.4) * (o.yc ? 0.3 : 1) * (o.st < 55 ? 1.2 : 1) * (o.care ? 0.3 : 1); });
    if (!o) return;
    if (M.chance(0.022)) { M.sendOff(m, s, o.id, out, "red"); return; }
    o.yc++; o.rt -= 0.3; m.st.yc[s]++;
    if (o.yc >= 2) M.sendOff(m, s, o.id, out, "2y");
    else out.push({ m: m.min, t: "yc", s: s, p: o.id });
  };
  M.sendOff = function (m, s, id, out, kind) {
    var T = m.t[s], o = T.on[id];
    o.out = m.min; o.red = kind; o.rt -= 1.2; m.st.rc[s]++; T.red++;
    out.push({ m: m.min, t: "rc", s: s, p: id, k: kind });
    T.dirty = true;
    if (M.slotPos(T, o.slot) === "GK") M.newKeeper(m, s, o.slot); else M.closeGap(m, s, o.slot, T.user && !m.auto);
    M.autoSetPieces(T); M.rate(T);
  };
  // the keeper is off and cannot be replaced one for one: an outfield player makes way for the substitute keeper
  M.newKeeper = function (m, s, slot) {
    var S = M.S, T = m.t[s], gk = T.bench.filter(function (id) { return S.p[id] && S.p[id].pos === "GK"; })[0];
    if (!gk || T.subs >= T.maxSubs) {  // nobody left: a defender or midfielder with long legs puts the gloves on
      var man = null, mv = 1e9; T.slots.forEach(function (id, i) { var o = id && T.on[id]; if (!o || o.out != null || i === slot) return; var v = M.W_ATT[M.slotPos(T, i)] * 20 + M.eff(S.p[id], M.slotPos(T, i)) - (S.p[id].h || 180) * 0.3; if (v < mv) { mv = v; man = id; } });
      if (man) { var w = T.on[man]; T.slots[w.slot] = null; T.slots[slot] = man; w.slot = slot; T.dirty = true; } return;
    }
    var off = null, bv = 1e9; T.slots.forEach(function (id, i) { var o = id && T.on[id]; if (!o || o.out != null || i === slot) return; var v = M.W_DEF[M.slotPos(T, i)] * 60 + M.eff(S.p[id], M.slotPos(T, i)) * 0.4 + (o.g ? 8 : 0); if (v < bv) { bv = v; off = id; } });
    if (!off) return;
    var o = T.on[off], old = o.slot; T.slots[slot] = off; T.slots[old] = null; o.slot = slot; M.sub(m, s, off, gk);
  };
  // a defender is sent off: a defender comes on for a forward, or a midfielder drops into the gap
  // (while you are watching only the midfielder moves: a substitution is yours to make)
  M.closeGap = function (m, s, slot, noSub) {
    var T0 = m.t[s]; T0.gap = null;
    var S = M.S, T = m.t[s], pos = M.slotPos(T, slot); if (M.W_DEF[pos] < 0.8) return; var fw = null, fv = 1e9, mf = null, xv = -1e9, on = null, ov = -1e9;
    T.slots.forEach(function (id, i) { var o = id && T.on[id], q = M.slotPos(T, i); if (!o || o.out != null || i === slot || q === "GK") return; if (M.W_ATT[q] >= 0.8) { var v = M.eff(S.p[id], q) + (o.g ? 3 : 0); if (v < fv) { fv = v; fw = id; } } else if (M.W_DEF[q] < 0.8) { var u = M.eff(S.p[id], pos); if (u > xv) { xv = u; mf = id; } } });
    if (T.subs < T.maxSubs && !noSub) T.bench.forEach(function (id) { var p = S.p[id]; if (!p || p.pos === "GK" || M.penFor(p, pos) > 5) return; var v = M.eff(p, pos); if (v > ov) { ov = v; on = id; } });
    var go = on && fw && (ov >= xv - 3 || !mf) ? fw : mf; if (!go) return; var o = T.on[go], old = o.slot; T.slots[slot] = go; T.slots[old] = null; o.slot = slot; if (noSub) T.gap = { slot: slot, man: +go, old: old }; if (go === fw) M.sub(m, s, fw, on); T.dirty = true;
  };
  M.fillGap = function (m, s, off, on) {  // the defender from the bench takes the gap, the midfielder who dropped back returns to his place
    var T = m.t[s], g = T.gap, o = T.on[off]; if (!g || !o || o.out != null) return M.sub(m, s, off, on); var w = T.on[g.man];
    if (w && w.out == null && w.slot === g.slot && T.slots[g.old] == null && +off !== g.man) { T.slots[g.old] = g.man; w.slot = g.old; T.slots[o.slot] = null; T.slots[g.slot] = off; o.slot = g.slot; }
    T.gap = null; T.dirty = true; return M.sub(m, s, off, on);
  };
  M.INJURIES = [["Knock", 2, 6], ["Calf strain", 6, 14], ["Ankle sprain", 7, 21], ["Hamstring strain", 14, 35], ["Groin strain", 10, 28], ["Thigh strain", 12, 30],
    ["Knee sprain", 20, 45], ["Broken foot", 45, 80], ["Shoulder injury", 18, 40], ["Knee ligament damage", 70, 160], ["Achilles injury", 60, 120], ["Concussion", 7, 12]];
  M.injury = function (m, s, id, out) {
    var T = m.t[s], o = T.on[id];
    var ij = M.wpick(M.INJURIES, [30, 18, 16, 14, 8, 8, 6, 3, 4, 2, 1, 4]);
    o.inj = [ij[0], M.ri(ij[1], ij[2])];
    out.push({ m: m.min, t: "inj", s: s, p: id, n: ij[0] });
    o.st = Math.min(o.st, 30); T.dirty = true;
    if (T.user && !m.auto) { T.needSub = id; return; }
    if (!M.aiSub(m, s, id, true)) { o.out = m.min; T.dirty = true; if (M.slotPos(T, o.slot) === "GK") M.newKeeper(m, s, o.slot); }
  };

  // the user changes the line-up during the match: who comes on for whom, the shape, and everybody's place in it, all in one go
  // plan: {form, slots, inst, subs: [[off, on], ...]}. Nobody who has gone off comes back; places without a man stay empty (red card).
  M.rearrange = function (m, s, plan) {
    var T = m.t[s], out = [], hurt = T.needSub, moved = 0, was = T.form;
    (plan.subs || []).forEach(function (x) { if (M.sub(m, s, x[0], x[1])) out.push(m._subEv); });
    var on = M.onPitch(T), ok = {}, sl = plan.slots.map(function (id) { if (id == null || on.indexOf(id) < 0 || ok[id]) return null; ok[id] = 1; return id; });
    on.forEach(function (id) { if (!ok[id]) { var i = sl.indexOf(null); if (i >= 0) sl[i] = id; } });
    T.form = plan.form; T.inst = Object.assign({}, plan.inst || {}); T.slots = sl; T.gap = null; sl.forEach(function (id, i) { if (id == null) return; if (T.on[id].slot !== i) moved++; T.on[id].slot = i; });
    if (hurt && T.on[hurt] && T.on[hurt].out != null) T.needSub = null; T.dirty = true; M.autoSetPieces(T); M.rate(T);
    return { subs: out, form: was !== T.form, moved: moved };
  };
  M.ten = function (ids, form) {  // fewer than eleven in another shape: the place that stays open is one up front
    var S = M.S, F = M.shape11(form), ps = ids.map(function (id) { return S.p[id]; }).filter(Boolean), n = F.length, k = Math.max(ps.length, n), val = new Float64Array(n * k), i, j;
    for (i = 0; i < n; i++) for (j = 0; j < k; j++) val[i * k + j] = j < ps.length ? ps[j].ovr - M.penFor(ps[j], F[i][0]) : -20 - M.W_DEF[F[i][0]] * 60;
    return assign(val, n, k).map(function (x) { return ps[x] ? ps[x].id : null; });
  };

  // substitutions (user or AI): playerOut leaves, playerIn takes his slot
  M.sub = function (m, s, outId, inId) {
    var S = M.S, T = m.t[s];
    if (T.subs >= T.maxSubs || !T.on[outId] || T.on[outId].out != null || T.bench.indexOf(inId) < 0) return false;
    var o = T.on[outId], slot = o.slot;
    o.out = m.min;
    T.on[inId] = M.newOn(S.p[inId], slot, m.min);
    T.slots[slot] = inId; T.bench.splice(T.bench.indexOf(inId), 1); T.used.push(outId); T.subs++;
    if (T.needSub === outId) T.needSub = null;
    var e = { m: m.min, t: "sub", s: s, p: inId, o: outId }; m.ev.push(e); m._subEv = e;
    T.dirty = true;
    M.autoSetPieces(T);
    return true;
  };
  M.aiSub = function (m, s, outId, forced) {
    var S = M.S, T = m.t[s], o = T.on[outId]; if (!o || o.out != null) return false;
    var pos = M.slotPos(T, o.slot), best = null, bv = -1e9;
    T.bench.forEach(function (id) { var p = S.p[id]; if (!p || (p.pos === "GK") !== (pos === "GK")) return; var v = M.eff(p, pos); if (v > bv) { bv = v; best = id; } });
    if (!best && forced) T.bench.forEach(function (id) { var p = S.p[id]; if (p && !best && p.pos !== "GK") best = id; });
    if (!best) return false;
    if (!forced && bv < M.eff(S.p[outId], pos) - Math.max(0, 72 - o.st) * 0.5 - 1) return false;
    return M.sub(m, s, outId, best);
  };

  // ---------- the coach during the match ----------
  function tieDiff(m, s) { var d = m.sc[s] - m.sc[1 - s]; if (m.agg) d += s === 0 ? m.agg[0] - m.agg[1] : m.agg[1] - m.agg[0]; return d; }
  M.aiCoach = function (m, s, out) {  // every change a coach makes is told in the live match as well (kept: it is already in m.ev)
    var n = m.ev.length, i; M.aiCoach1(m, s, out);
    if (out) for (i = n; i < m.ev.length; i++) if (m.ev[i].t === "sub") out.push(Object.assign({ kept: 1 }, m.ev[i]));
  };
  M.aiCoach1 = function (m, s, out) {
    var S = M.S, T = m.t[s], O = m.t[1 - s], min = m.min;
    if (T.needSub && (!T.user || m.auto)) { if (!M.aiSub(m, s, T.needSub, true)) { T.on[T.needSub].out = m.min; T.dirty = true; } T.needSub = null; }
    if (min < 25) return;
    var c = S.c[T.tid], q = T.user ? 0.6 : c.coach && c.coach.q != null ? c.coach.q : 0.5, diff = tieDiff(m, s), lim = m.et ? 120 : 90;
    var look = min === 46 || min === 60 || min === 70 || min === 80 || min === 86 && Math.abs(diff) <= 2 || min === 30 && O.user || (m.goalAt && min === m.goalAt + 2 && min > 50);
    if (look && (!T.user || m.auto)) {  // when a match of yours is only simulated your assistant reacts as every other bench does, one step at a time from your plan
      var old = Object.assign({}, T.tac), left = Math.max(0.03, (lim - min) / 90);
      var ch = M.choosePlan(T, O, m.home, s, { q: q, max: min < 40 || T.user ? 1 : 2, diff: diff, left: left, ko: m.ko || m.f.leg === 2, vo: M.vec(O.tac).map(function (x) { return x * (0.25 + 0.4 * q); }), base: T.base || T.tac, lim: diff < 0 && min >= 70 ? 2 : 1, lanes: q > 0.5 && min >= 46 });
      if (diff <= -2 && min >= 60 && q > 0.25) { var b0 = (T.base || T.tac).ment, up = Math.min(4, b0 + (min >= 78 && diff === -2 ? 2 : 1)); if (ch.tac.ment < up) ch.tac.ment = up; }  // two behind: nothing left to protect
      // where are they hurting us? double up on that side
      var g0 = T.guard, lx = m.lx[1 - s], tl = lx[0] + lx[1] + lx[2], g = "";
      if (min >= 45 && tl > 0.5) for (var k = 0; k < 3; k++) if (lx[k] > tl * (k === 1 ? 0.62 : 0.5) && q > 0.3) g = LN[2 - k];
      if (g && g !== g0) T.guard = g;
      Object.assign(T.tac, ch.tac); T.dirty = true;
      var txt = planText(S.c[T.tid].n, old, T.tac, diff, left, S.c[O.tid].n, g && g !== g0 ? g : "");
      if (txt && out && !T.user) out.push({ m: min, t: "tac", s: s, k: txt[0], txt: txt[1] });
    }
    // four moments to change, a little different in every match; most coaches use four or five of their five changes
    if (!T.when) T.when = [M.ri(54, 61), M.ri(63, 69), M.ri(71, 77), M.ri(80, 86)];
    if (!T.want) T.want = M.wpick([5, 4, 3, 2], function (x) { return { 5: 48, 4: 34, 3: 15, 2: 3 }[x]; });
    if (T.subs < T.maxSubs && (T.when.indexOf(min) >= 0 || min === 100 || min === 46 && diff <= -2)) M.coachSubs(m, s, q, diff);
  };
  // how much a player needs minutes: what his role in the squad expects against what he has had so far
  M.needsMinutes = function (p) { return M.clamp(((M.ROLE_MIN[p.role == null ? 2 : p.role] || 0.1) - M.playShare(p)) * 11, -1.5, 5) + (p.mor < 45 ? 1 : 0); };
  M.coachSubs = function (m, s, q, diff) {
    var S = M.S, T = m.t[s], min = m.min, won = diff >= 2 && min >= 62, dead = won || diff <= -3 && min >= 62, w = T.when ? T.when.filter(function (x) { return x <= min; }).length : 4;
    if (T.dirty) M.rate(T);
    // by this moment he wants to have made so many changes; what a weaker man costs counts less when there are fewer minutes left
    var goal = Math.min(T.want || 4, [1, 1, 2, 4, 5][Math.min(4, w)]), left = Math.max(5, 90 - min), nx = won ? M.nextFxOf(T.tid, m.f.d) : null, n = 0;
    while (n++ < 5 && T.subs < T.maxSubs) {
      var must = T.subs >= goal, best = null, bv = must ? (min >= 80 ? 0.6 : 1.6) + 1.4 * (T.subs - goal) : (dead ? -9 : Math.abs(diff) <= 1 && min < 88 ? -2.5 : -5) * (1.1 - left / 90) * 2;
      T.act.forEach(function (o) {
        if (o.out != null || o.pos === "GK" || o.in > 0) return;
        var now = M.eff(o.p, o.pos) - (o.st < 72 ? (72 - o.st) * 0.2 : 0) - Math.max(0, 60 - (o.st - o.dr * left)) * 0.06, k = o.x[0] > 0.5 ? 0 : o.x[2] > 0.5 ? 2 : 1;
        if (o.yc && o.d >= 0.8 && diff >= -1) now -= 1.5;                                            // one more foul and he is off
        if (o.d >= 0.65 && m.edge) now -= M.clamp((m.edge[1 - s][2 - k] - 0.12) * 6, 0, 3) * q;        // his opponent is beating him
        if (o.rt < -0.5) now -= 1;
        if (o.d < 0.65) now -= 1;                                                                    // the men who run most come off first; a back four is changed less
        if (won && nx && o.p.role <= 1) now -= 4;                                                    // save the key men for the next match
        T.bench.forEach(function (id) {
          var p = S.p[id]; if (!p || p.pos === "GK") return; var pen = M.penFor(p, o.pos); if (pen > 9) return;
          var v = M.eff(p, o.pos) - now; if (!must) v += M.needsMinutes(p) - pen * 0.3;               // who has waited longest for a chance
          if (won && M.age(p) <= 21) v += 5 + Math.min(4, (p.pot - p.ovr) * 0.3);                     // minutes for the youngsters when it is won
          if (diff < 0 && min >= 66) v += (p.at[1] - o.p.at[1]) * 0.08;                               // chasing: finishers on
          if (diff > 0 && min >= 74) v += (p.at[4] - o.p.at[4]) * 0.05;                               // protecting a lead: defenders on
          if (v > bv) { bv = v; best = [o.id, id]; }
        });
      });
      if (!best) return;
      M.sub(m, s, best[0], best[1]); M.rate(T);
    }
  };
  function planText(n, a, b, diff, left, opp, guard) {
    var d = {}, big = null, bv = 0; KEYS.forEach(function (k) { d[k] = b[k] - a[k]; if (Math.abs(d[k]) > bv) { bv = Math.abs(d[k]); big = k; } });
    if (d.ment > 0) return ["ment", n + (diff < 0 ? " send more men forward in search of a goal" : " push forward")];
    if (d.ment < 0) return ["ment", n + (diff > 0 ? " drop off to protect the lead" : " become more careful")];
    if (guard) return ["guard", n + " put an extra man on their " + (guard === "C" ? "centre" : M.LANE_NAME[guard] + " side") + " to stop " + opp + " coming through there"];
    if (big === "press") return ["press", n + (d.press > 0 ? " start pressing higher up the pitch" : " stop pressing and wait in their own half")];
    if (big === "line") return ["line", n + (d.line > 0 ? " move their defence up the pitch" : " pull their defence back to take away the space behind it")];
    if (big === "width") return ["width", n + (d.width > 0 ? " start using the full width of the pitch" : " play narrower")];
    if (big === "tempo") return ["tempo", n + (d.tempo > 0 ? " play faster and more direct" : " slow the game down")];
    if ((a.lane || "") !== (b.lane || "") && b.lane) return ["lane", n + " turn their attacks to the " + M.LANE_NAME[b.lane]];
    return null;
  }

  // ---------- explanations: the same numbers the engine uses, in words ----------
  function big(a, b) { return Math.abs(a) >= Math.abs(b); }
  function planWord(key, A, a, B, b, an, bn) {  // why `key` favours side A (plan vector a, club name an) over side B
    switch (key) {
      case "press": return big(b[1] * a[3], a[1] * b[3]) ? (b[1] > 0 ? an + " play forward early, before " + bn + "'s press can reach the ball" : an + " are given time on the ball because " + bn + " do not press") : (a[1] > 0 ? an + "'s high press catches " + bn + "'s slow build-up" : an + " wait in their own half and " + bn + "'s hurried passes come to nothing");
      case "space": return big(a[3] * b[4], b[3] * a[4]) ? (b[4] > 0 ? an + "'s quick attacks run in behind " + bn + "'s high line" : an + " are patient against " + bn + "'s deep defence and find the gaps") : (a[4] < 0 ? an + "'s deep defence leaves " + bn + "'s fast attacks no space to run into" : an + "'s high line keeps " + bn + "'s slow attacks far from goal");
      case "commit": return big(a[0] * b[4], b[0] * a[4]) ? (b[4] > 0 ? an + " send men forward and " + bn + "'s high line leaves them room" : an + " do not overcommit against " + bn + "'s deep block") : (a[4] < 0 ? an + "'s deep block soaks up " + bn + "'s attacks and hits the space they leave" : an + "'s high line pins back a cautious " + bn);
      case "stretch": return big(b[2] * a[4], a[2] * b[4]) ? (a[4] > 0 ? an + "'s high line squeezes " + bn + ", who are spread too wide" : an + " defend deep and " + bn + "'s narrow attacks run into a crowd") : (b[4] < 0 ? an + "'s width pulls " + bn + "'s deep block apart" : an + " play straight through the middle of " + bn + "'s high line");
      case "break": return big(a[3] * b[0], b[3] * a[0]) ? (b[0] > 0 ? an + " break quickly into the space " + bn + " leave when they attack" : an + " keep the ball while " + bn + " stay back") : (a[0] < 0 ? an + " stay compact and " + bn + "'s fast breaks find nobody out of position" : an + " have men forward and " + bn + " are too slow to punish it");
      case "switch": return big(a[2] * b[1], b[2] * a[1]) ? (b[1] > 0 ? an + " use the width to play around " + bn + "'s press" : an + " find room between the lines because " + bn + " do not press") : (a[1] > 0 ? an + "'s press traps " + bn + "'s narrow team in the middle" : an + " sit back and wait for " + bn + "'s wide passes");
    }
    return "";
  }
  function shapeWord(f, g, an, bn) {
    var a = shv(f), b = shv(g), best = null, bv = 0; f = M.shapeName(f); g = M.shapeName(g); SHK.forEach(function (k) { var v = k[1] * k[2](a, b); if (v > bv) { bv = v; best = k[0]; } });
    var t = { wide: an + "'s wide " + f + " goes round " + bn + "'s packed middle", middle: an + " outnumber " + bn + " in midfield (" + f + " against " + g + ")", back3: an + " have a spare defender against " + bn + "'s strikers", wing3: an + "'s wide forwards attack the space beside " + bn + "'s back three", twoup: an + "'s two strikers keep both of " + bn + "'s centre-backs busy" }[best];
    return t || an + "'s " + f + " suits this match better than " + bn + "'s " + g;
  }
  function laneMen(T, O, k) {  // who attacks lane k, and who defends it
    var a = null, av = 0, d = null, dv = 0;
    T.act.forEach(function (o) { var v = o.w * o.x[k]; if (o.w >= 0.5 && v > av) { av = v; a = o; } });
    O.act.forEach(function (o) { var v = o.d * o.x[2 - k]; if (o.pos !== "GK" && v > dv) { dv = v; d = o; } });
    return [a, d];
  }
  function laneWord(T, O, k, v, an, bn) {
    var x = laneMen(T, O, k), a = x[0], d = x[1], where = k === 1 ? "through the middle" : "down the " + M.LANE_NAME[LN[k]];
    if (!a || !d) return an + " are stronger " + where;
    var pa = Math.round(a.p.at[0]), pd = Math.round(d.p.at[0]);
    if (d.st < 55 && a.st > d.st + 6) return a.p.n + " against a tired " + d.p.n + " (" + Math.round(d.st) + "% energy) " + where;
    if (pa - pd >= 8) return a.p.n + " (pace " + pa + ") is too quick for " + d.p.n + " (pace " + pd + ") " + where;
    if (a.p.at[3] - d.p.at[4] >= 6) return a.p.n + " (dribbling " + a.p.at[3] + ") against " + d.p.n + " (defending " + d.p.at[4] + ") " + where;
    if (a.p.ovr - d.p.ovr >= 3) return a.p.n + " (" + a.p.ovr + ") against " + d.p.n + " (" + d.p.ovr + ") " + where;
    return an + " have the better players " + where;
  }
  // every edge in the match right now, as [key, side it helps, size, words]. Size is in log goals: 0.10 = about 10% more chances for one side.
  function edges(m, vals) {
    var S = M.S, X = m.t[0], Y = m.t[1], nm = [S.c[X.tid].n, S.c[Y.tid].n], out = [], list = [], s, k;
    M.rate(X); M.rate(Y); var vx = M.vec(X.tac), vy = M.vec(Y.tac), r = pair(X, vx, Y, vy, m.home || 0, list), lanes = [r.e[0].slice(), r.e[1].slice()], sh = [r.s[0].slice(), r.s[1].slice()];
    list.forEach(function (x) {
      var key = x[0], v = vals && vals[key] != null ? vals[key] : x[1], w = v >= 0 ? 0 : 1, A = m.t[w], B = m.t[1 - w], a = w ? vy : vx, b = w ? vx : vy, an = nm[w], bn = nm[1 - w], t = "";
      if (Math.abs(v) < 0.02) return;
      if (key === "shape") t = shapeWord(A.form, B.form, an, bn);
      else if (key === "mid") t = an + " have the stronger midfield (" + Math.round(A.Mi) + " against " + Math.round(B.Mi) + ")";
      else if (key === "pressq") t = A.tac.press >= B.tac.press ? an + " win the ball back quickly from defenders who struggle to pass" : bn + " press, but " + an + " have the passers to play through it";
      else if (key === "air") t = an + " are stronger in the air and at crosses";
      else if (key === "build") t = an + " pass the ball out of defence better";
      else if (key === "read") { var P = B.user ? B : A; t = an + " have seen " + nm[1 - w] + "'s plan before: the same plan " + ((P.readN || 0) + 1) + " matches running"; }
      else t = planWord(key, A, a, B, b, an, bn);
      if (t) out.push([key, w, Math.abs(v), t]);
    });
    var avg = [0, 1].map(function (s) { return lanes[s][0] * sh[s][0] + lanes[s][1] * sh[s][1] + lanes[s][2] * sh[s][2]; });
    for (s = 0; s < 2; s++) for (k = 0; k < 3; k++) {
      var v = vals && vals["lane" + s + k] != null ? vals["lane" + s + k] : lanes[s][k];
      if (v > 0.07 && (v > avg[s] + 0.03 || v > 0.2)) out.push(["lane" + s + k, s, v * (0.6 + sh[s][k]), laneWord(m.t[s], m.t[1 - s], k, v, nm[s], nm[1 - s])]);
      if (v < -0.16) { var kd = 2 - k, dm = laneMen(m.t[s], m.t[1 - s], k)[1]; out.push(["def" + s + k, 1 - s, -v * (0.45 + sh[s][k]) * 0.8, nm[1 - s] + (dm && dm.p.ovr >= m.t[1 - s].D ? " are solid " + (k === 1 ? "in the centre" : "on their " + M.LANE_NAME[LN[kd]]) + " with " + dm.p.n : " give nothing away " + (k === 1 ? "in the centre" : "on their " + M.LANE_NAME[LN[kd]]))]); }
    }
    for (s = 0; s < 2; s++) if (m.t[s].red) out.push(["red" + s, 1 - s, 0.3 * m.t[s].red, nm[s] + " are down to " + (11 - m.t[s].red) + " players"]);
    for (s = 0; s < 2; s++) if (m.t[1 - s].legs < 62 && m.t[s].legs > m.t[1 - s].legs + 5) out.push(["legs" + s, s, (m.t[s].legs - m.t[1 - s].legs) * 0.012, nm[1 - s] + " are running out of energy (" + Math.round(m.t[1 - s].legs) + "% on average)"]);
    return out.sort(function (a, b) { return b[2] - a[2]; });
  }
  M.matchup = function (m) {  // the edges deciding this match right now, biggest first
    if (!m || !m.t) return [];
    return edges(m).slice(0, 6).map(function (x) { return { side: x[1], t: x[3], v: Math.round(x[2] * 100) / 100, k: x[0] }; });
  };
  function noteText(m) { edges(m).forEach(function (x) { m.tx = m.tx || {}; if (!m.tx[x[0] + x[1]]) m.tx[x[0] + x[1]] = x[3]; }); }
  function report(m) {  // kept with the match: the biggest edges over the whole match, chances by type and lane, plans, changes
    var n = m.edN || 1, vals = {}; Object.keys(m.ed).forEach(function (k) { vals[k] = m.ed[k] / n; });
    var e = edges(m, vals).slice(0, 5).map(function (x) { return [x[1], Math.round(x[2] * 100) / 100, m.tx && m.tx[x[0] + x[1]] || x[3], x[0]]; });
    return { e: e, ho: m.ho, lx: m.lx.map(function (l) { return l.map(function (x) { return Math.round(x * 100) / 100; }); }), pl: [m.t[0].start || null, m.t[1].start || null],
      tc: m.ev.filter(function (x) { return x.t === "tac"; }).map(function (x) { return [x.m, x.s, x.txt]; }), sq: [Math.round(m.t[0].A * 0.5 + m.t[0].D * 0.5), Math.round(m.t[1].A * 0.5 + m.t[1].D * 0.5)] };
  }
  var HOWT = { open: "open play", counter: "quick breaks", cross: "crosses", through: "balls in behind", long: "shots from distance", set: "set pieces", press: "winning the ball high up", pen: "penalties" };
  M.HOW_NAME = HOWT;
  M.why = function (f) {  // 2 to 4 short sentences on a finished match, only from what was recorded in it
    var S = M.S, out = []; if (!f || f.hg == null) return out;
    var h = S.c[f.h] ? S.c[f.h].n : "", a = S.c[f.a] ? S.c[f.a].n : "", nm = [h, a], st = f.st, W = f.wy, d = f.hg - f.ag, win = d > 0 ? 0 : d < 0 ? 1 : f.pens ? (f.pens[0] > f.pens[1] ? 0 : 1) : -1;
    if (st) {
      var x = st.xg, dx = x[0] - x[1], xs = x[0].toFixed(1) + " to " + x[1].toFixed(1);
      if (d === 0) out.push(Math.abs(dx) < 0.5 ? "A fair draw: the chances were even (" + xs + " expected goals)." : nm[dx > 0 ? 0 : 1] + " made the better chances (" + xs + " expected goals) but could not turn them into a win.");
      else { var wx = win === 0 ? dx : -dx; out.push(wx >= 0.4 ? nm[win] + " deserved it: they made the better chances (" + xs + " expected goals)." : wx > -0.4 ? "It was close: the chances were almost even (" + xs + " expected goals) and " + nm[win] + " finished theirs better." : nm[win] + " won against the run of play. " + nm[1 - win] + " made the better chances (" + xs + " expected goals)."); }
    }
    if (W && W.e && W.e.length) {
      var mine = W.e.filter(function (e) { return win < 0 || e[0] === win; })[0] || W.e[0], other = W.e.filter(function (e) { return e[0] !== mine[0]; })[0];
      out.push(win >= 0 && mine[0] !== win ? nm[mine[0]] + " had their moments, but it was not enough: " + mine[2] + "." : mine[2] + ".");
      if (win < 0 && other) out.push(other[2] + ".");
    }
    var ev = f.ev || [], rc = ev.filter(function (e) { return e[1] === "rc"; })[0];
    if (rc && rc[0] < 85) { var after = ev.filter(function (e) { return e[1] === "goal" && e[0] >= rc[0]; }), oth = after.filter(function (e) { return e[2] !== rc[2]; }).length; out.push(nm[rc[2]] + " played with ten after the red card in the " + M.ord(rc[0]) + " minute" + (oth ? " and conceded " + (oth === 1 ? "once" : oth === 2 ? "twice" : oth + " times") + " after it." : ".")); }
    var side = win >= 0 ? win : 0, gl = {}, tot = 0; ev.forEach(function (e) { if (e[1] === "goal" && (win < 0 || e[2] === side) && e[7]) { gl[e[7]] = (gl[e[7]] || 0) + 1; tot++; } });
    var top = Object.keys(gl).sort(function (p, q) { return gl[q] - gl[p]; })[0];
    if (out.length < 4 && tot >= 2 && top && gl[top] >= 2 && top !== "open") out.push(gl[top] + " of the " + tot + " goals" + (win >= 0 ? " for " + nm[win] : "") + " came from " + HOWT[top] + ".");
    else if (out.length < 4 && W && W.lx && win >= 0) { var l = W.lx[win], t = l[0] + l[1] + l[2], k = l.indexOf(Math.max(l[0], l[1], l[2])); if (t > 0.6 && l[k] > t * 0.5) out.push(Math.round(l[k] / t * 100) + "% of " + nm[win] + "'s threat came " + (k === 1 ? "through the middle." : "down the " + M.LANE_NAME[LN[k]] + ".")); }
    if (out.length < 4 && W && W.tc && W.tc.length) {
      var tc = W.tc.filter(function (t) { return t[0] >= 46 && ev.some(function (e) { return e[1] === "goal" && e[2] === t[1] && e[0] > t[0] && e[0] <= t[0] + 25; }); })[0];
      if (tc) out.push("In the " + M.ord(tc[0]) + " minute " + tc[2] + ", and scored after it.");
    }
    if (out.length < 2 && st) out.push(st.sh[0] === st.sh[1] ? "Both sides had " + st.sh[0] + " shots." : nm[st.sh[0] > st.sh[1] ? 0 : 1] + " had more shots (" + Math.max(st.sh[0], st.sh[1]) + " to " + Math.min(st.sh[0], st.sh[1]) + ").");
    return out.slice(0, 4);
  };

  // ---------- opposition report ----------
  M.sideNow = function (tid) {  // the side a club would send out today (not random, nothing is changed)
    var S = M.S, c = S.c[tid];
    if (M.isUser(tid)) return M.mkSideQuiet(tid, M.userLineup(false), M.plan().tac, M.plan().inst, true);
    if (!c.style) M.styleFor(tid);
    var f = S.user && M.userFxToday(); if (f && (f.h === tid || f.a === tid)) return M.mkSideQuiet(tid, M.aiPrepare(f, tid, S.user.tid), M.tacOf(c.style), {}, false);
    return M.mkSideQuiet(tid, M.pickLineup(tid, c.form || M.bestFormation(tid)), M.tacOf(c.style), {}, false);
  };
  M.mkSideQuiet = function (tid, lu, tac, inst, user) { var r = M.S.rng, T = M.mkSide(tid, lu, tac, inst, {}, user); M.S.rng = r; return T; };
  M.tacWords = function (from, to) {  // the change from one plan to another, as advice
    var w = [], d = function (k) { return to[k] - from[k]; };
    if (d("press") > 0) w.push("press higher"); if (d("press") < 0) w.push("press less");
    if (d("line") > 0) w.push("move the defence up"); if (d("line") < 0) w.push("defend deeper");
    if (d("width") > 0) w.push("play wider"); if (d("width") < 0) w.push("play narrower");
    if (d("tempo") > 0) w.push("play faster"); if (d("tempo") < 0) w.push("slow the game down");
    if (d("ment") > 0) w.push("be more attacking"); if (d("ment") < 0) w.push("be more careful");
    return w;
  };
  M.scout = function (tid) {
    var S = M.S, c = S.c[tid]; if (!c) return null;
    if (!c.style) M.styleFor(tid);
    var T = M.sideNow(tid), n = c.n, strong = [], weak = [], L = M.clubLevel(tid), k; M.rate(T);
    var tb = c.lg && S.leagues[c.lg] ? S.leagues[c.lg].tbl[tid] : null, add = function (l, k, v, t) { l.push({ k: k, t: t, v: v }); };
    var A = T.act.filter(function (o) { return o.pos !== "GK"; }), D = A.filter(function (o) { return o.d >= 0.65; }), F = A.filter(function (o) { return o.w >= 0.8; });
    F.forEach(function (o) { var p = o.p, v = M.lvlAttr(p, 0) - L; if (p.at[0] >= 82 && v > 1) add(strong, "pace", v, p.n + " (" + o.pos + ") is quick: pace " + p.at[0]); if (p.ovr >= L + 3) add(strong, "star", (p.ovr - L) * 1.3, p.n + " (" + o.pos + ", " + p.ovr + ") is well above the level of the team"); });
    D.forEach(function (o) {
      var p = o.p, slow = L - M.lvlAttr(p, 0), low = L - p.ovr, fl = o.pos !== "CB", sideN = o.x[2] > 0.5 ? "right" : o.x[0] > 0.5 ? "left" : "";
      if (slow >= 3) add(weak, "slow", slow * (fl ? 1.1 : 0.9), p.n + " (" + o.pos + ") is slow for his position: pace " + p.at[0] + (fl && sideN ? ". Attack their " + sideN : ""));
      if (low >= 3) add(weak, "weakman", low * 1.2, p.n + " (" + o.pos + ", " + p.ovr + ") is the weak link in their defence");
      if (M.penFor(p, o.pos) >= 5) add(weak, "outpos", M.penFor(p, o.pos), p.n + " (" + p.pos + ") has to play out of position at " + o.pos);
    });
    T.act.forEach(function (o) { if (o.p.fit < 82) add(weak, "tired", (90 - o.p.fit) * 0.35, o.p.n + " is tired (" + Math.round(o.p.fit) + "% fit)"); });
    var gk = T.gk; if (gk) { if (gk.p.ovr >= L + 2) add(strong, "gk", (gk.p.ovr - L) * 1.2, gk.p.n + " (" + gk.p.ovr + ") is a very good goalkeeper"); else if (gk.p.ovr <= L - 4) add(weak, "gk", (L - gk.p.ovr) * 1.1, gk.p.n + " (" + gk.p.ovr + ") is a weak goalkeeper: shoot on sight"); }
    if (T.Mi >= L + 1) add(strong, "mid", (T.Mi - L) * 2, "Their midfield is the best part of the team (" + Math.round(T.Mi) + ")"); else if (T.Mi <= L - 2) add(weak, "mid", (L - T.Mi) * 1.5, "Their midfield is weaker than the rest (" + Math.round(T.Mi) + ")");
    if (T.bq <= L - 2) add(weak, "build", (L - T.bq) * 1.4, "Their defenders and midfielders are poor passers: a high press can win the ball"); else if (T.bq >= L + 1.5) add(strong, "build", (T.bq - L) * 1.4, "They pass well from the back, so pressing them is risky");
    if (T.hq >= L + 2) add(strong, "air", (T.hq - L), "They are strong in the air and at set pieces"); if (T.gq <= L - 2.5) add(weak, "air", L - T.gq, "Their centre-backs lose out in the air: cross the ball");
    c.sq.forEach(function (id) { var p = S.p[id]; if (p && p.tid === tid && p.ovr >= L + 2 && !M.available(p)) add(weak, "missing", (p.ovr - L) * 1.5, p.n + " (" + p.ovr + ") is " + (p.inj > 0 ? "injured" : "suspended")); });
    var pl = M.STYLES[c.style.name], fm = c.style;
    add(strong, "style", 2, c.style.name + ": they " + pl.d);
    if (fm.line === 2) add(weak, "line", 2.5 + Math.max(0, L - T.dp[1]) * 0.6, "Their high line leaves space behind it for fast forwards"); if (fm.line === 0) add(weak, "deep", 1.5, "They defend deep and leave the sides open to wide teams");
    if (fm.press === 2) add(weak, "press", 1.4, "Their press costs energy: they fade late in matches");
    var cut = function (l) { var seen = {}, out = []; l.sort(function (a, b) { return b.v - a.v; }).forEach(function (x) { var kk = x.k + (x.k === "slow" || x.k === "weakman" ? "" : x.t); if (seen[kk] || out.length >= 4) return; seen[kk] = 1; out.push({ k: x.k, t: x.t }); }); return out; };
    var danger = T.act.slice().filter(function (o) { return o.pos !== "GK"; }).sort(function (a, b) { return dv(b) - dv(a); }).slice(0, 3).map(function (o) { return o.id; });
    function dv(o) { var p = o.p; return M.eff(p, o.pos) + o.w * 6 + (p.st.g * 0.35 + p.st.a * 0.2); }
    var tip = "", advice = null;
    if (S.user && S.user.tid !== tid) {
      var U = M.sideNow(S.user.tid), r = S.rng, ch = M.choosePlan(U, T, 0, 0, { q: 1, max: 3, base: U.tac, loose: 1 }), w = M.tacWords(U.tac, ch.tac), un = S.c[S.user.tid].n; S.rng = r;
      Object.assign(U.tac, ch.tac); U.tac.lane = ""; var pr = pair(U, M.vec(U.tac), T, M.vec(T.tac), 0), e = pr.e[0], lk = e[0] > e[2] ? 0 : 2;
      advice = ch.tac; tip = w.length ? w.join(", ") : "your current plan already suits this match";
      tip = tip.charAt(0).toUpperCase() + tip.slice(1) + ". ";
      if (e[lk] > e[2 - lk] + 0.05) { var men = laneMen(U, T, lk); advice = Object.assign({}, advice, { lane: LN[lk] }); tip += "Attack down the " + M.LANE_NAME[LN[lk]] + (men[0] && men[1] ? ": " + men[0].p.n + " against " + men[1].p.n + " is " + (e[lk] > 0 ? "your best chance." : "the more even duel.") : "."); }
      else { var ex = edges({ t: [U, T], home: 0 }).filter(function (x) { return x[1] === 0; })[0]; if (ex) tip += ex[3].replace(un + "'s", "Your").replace(un, "You").replace("You have", "You have") + "."; }
      for (k = 0; k < 1; k++) { var rd = M.readCount(Object.assign({ form: M.plan().form }, M.plan().tac)); if (rd >= 4) tip += " You have used this plan " + rd + " matches running" + (rd >= 14 ? " or more" : "") + ", so they will be ready for it."; }
    }
    return { style: Object.assign({}, c.style, { form: T.form }), form: tb ? tb[7] : "", xi: T.slots.slice(), strong: cut(strong), weak: cut(weak), danger: danger, tip: tip.trim(), plan: advice, lvl: Math.round(L) };
  };

  // ---------- the assistant ----------
  M.assistant = function () {
    var S = M.S, U = S.user, out = []; if (!U) return out;
    var c = S.c[U.tid], L = M.clubLevel(U.tid), F = M.shape11(U.form), xi = (U.xi || []).slice(0, 11), on = {}, add = function (v, k, t, act) { out.push({ v: v, k: k, t: t, act: act || null }); };
    var sq = M.squadOf(U.tid); xi.forEach(function (id) { if (id) on[id] = 1; });
    xi.forEach(function (id, i) {
      var p = S.p[id], pos = F[i][0]; if (!p || p.tid !== U.tid) return;
      var alt = null, av = -99; sq.forEach(function (q) { if (on[q.id] || !M.available(q)) return; var v = M.eff(q, pos); if (v > av) { av = v; alt = q; } });
      if (!M.available(p)) { add(9, "out", p.n + " is " + (p.inj > 0 ? "injured (" + M.duration(p.inj) + ")" : "suspended") + (alt ? ". " + alt.n + " is the best cover at " + pos : ""), { k: "swap", out: p.id, "in": alt ? alt.id : null, slot: i }); return; }
      if (p.fit < 80) add(6 + (80 - p.fit) / 10, "tired", p.n + " is tired (" + Math.round(p.fit) + "% fit)" + (alt && av > M.eff(p, pos) - 4 ? ". " + alt.n + " could start instead" : ". Rest him when you can"), alt ? { k: "swap", out: p.id, "in": alt.id, slot: i } : null);
      else if (alt && av >= M.eff(p, pos) + 2.5) add(4 + (av - M.eff(p, pos)) / 3, "better", alt.n + " is a better choice than " + p.n + " at " + pos + " right now", { k: "swap", out: p.id, "in": alt.id, slot: i });
      if (p.ycs % 5 === 4) add(2.5, "cards", p.n + " misses a match with his next yellow card", { k: "player", p: p.id });
    });
    var ex = sq.filter(function (p) { return p.ce <= S.y && !p.own && !p.pre && p.ovr >= L - 5; }).sort(function (a, b) { return b.ovr - a.ovr; });
    if (ex.length) add(M.date(S.d).getUTCMonth() <= 5 ? 7 : 5, "contract", (ex.length === 1 ? ex[0].n + "'s contract ends" : ex.slice(0, 3).map(function (p) { return p.n; }).join(", ") + (ex.length > 3 ? " and " + (ex.length - 3) + " more" : "") + " have contracts that end") + " this summer", { k: "contract", p: ex[0].id, all: ex.map(function (p) { return p.id; }) });
    var cnt = {}; sq.forEach(function (p) { cnt[p.pos] = (cnt[p.pos] || 0) + 1; });
    [["GK", ["GK"], 2, "goalkeeper"], ["CB", ["CB"], 4, "centre-back"], ["RB", ["RB"], 1, "right-back"], ["LB", ["LB"], 1, "left-back"], ["CM", ["CDM", "CM", "CAM"], 4, "midfielder"], ["ST", ["ST"], 2, "striker"]].forEach(function (x) {
      var n = x[1].reduce(function (s, k) { return s + (cnt[k] || 0); }, 0); if (n < x[2]) add(4 + (x[2] - n), "thin", n ? "Only " + n + " " + x[3] + (n > 1 ? "s" : "") + " in the squad" : "No " + x[3] + " in the squad", { k: "search", pos: x[0] });
    });
    var y = sq.filter(function (p) { return M.age(p) <= 21 && !on[p.id] && M.available(p) && p.ovr >= L - 5 && p.pot >= L + 1; }).sort(function (a, b) { return b.ovr - a.ovr; })[0];
    if (y) add(3, "youth", y.n + " (" + M.age(y) + ", " + y.ovr + ") is ready for more minutes and could reach " + M.potRange(y)[1], { k: "player", p: y.id });
    var un = sq.filter(function (p) { return p.mor < 35 && !p.own; }).sort(function (a, b) { return b.ovr - a.ovr; })[0];
    if (un) add(4.5, "unhappy", un.n + " is unhappy" + (un.role != null && M.share(un) < M.ROLE_MIN[un.role] * 0.7 ? ": he expects to play more" : ""), { k: "player", p: un.id });
    var nf = M.nextUserFx(), rd = M.readCount(Object.assign({ form: U.form }, U.tac));
    if (rd >= 4) add(3.5 + rd / 5, "habit", "You have used the same plan " + rd + " matches running" + (rd >= 14 ? " or more" : "") + ". Opponents are preparing for it", { k: "tactics" });
    if (nf && nf.d - S.d <= 4) { var o = nf.h === U.tid ? nf.a : nf.h; if (S.c[o]) add(3.2, "scout", "Read the report on " + S.c[o].n + " before the next match", { k: "scout", t: o }); }
    var bill = M.wageBill(U.tid); if (bill > c.wb) add(5, "wages", "Wages are " + M.money(bill - c.wb) + " a week over budget", { k: "finance" });
    return out.sort(function (a, b) { return b.v - a.v; }).slice(0, 7).map(function (x) { return { k: x.k, t: x.t, act: x.act }; });
  };

  // ---------- extra time, shoot-out, end ----------
  M.needsExtra = function (m) {
    if (!m.ko || m.et) return false;
    if (m.f.noet) { m.pk = m.sc[0] === m.sc[1]; return false; }  // super cups: straight to penalties
    if (m.agg) return m.sc[0] + m.agg[0] === m.sc[1] + m.agg[1];
    return m.sc[0] === m.sc[1];
  };
  // the shoot-out, one kick at a time: five each, then sudden death. A simulated match uses the same code.
  M.takers = function (m, s) {  // the suggested order: the penalty taker first, then the best finishers
    var S = M.S, T = m.t[s]; return M.onPitch(T).slice().sort(function (a, b) { return (b === T.setp.pen ? 1 : 0) - (a === T.setp.pen ? 1 : 0) || (S.p[a].pos === "GK" ? 1 : 0) - (S.p[b].pos === "GK" ? 1 : 0) || S.p[b].at[1] - S.p[a].at[1]; });
  };
  M.shootStart = function (m, order) {  // order: the user's takers (ids); anyone left out follows in the suggested order
    if (m.done || m.phase !== "pens") return null; if (m.sh && m.sh.k.length) return m.sh;
    var o = [0, 1].map(function (s) { var l = M.takers(m, s); if (order && m.t[s].user) { var mine = order.map(Number).filter(function (id, i, a) { return l.map(Number).indexOf(id) >= 0 && a.indexOf(id) === i; }); l = mine.concat(l.map(Number).filter(function (id) { return mine.indexOf(id) < 0; })); } return l; });
    return m.sh = { o: o, sc: [0, 0], k: [], n: [0, 0], first: m.sh ? m.sh.first : M.chance(0.5) ? 0 : 1 };
  };
  M.shootKick = function (m) {
    var S = M.S, H = m.sh || M.shootStart(m); if (!H || m.done) return null;
    var s = H.k.length % 2 ? 1 - H.first : H.first, tk = H.o[s][H.n[s] % H.o[s].length], gk = M.keeper(m.t[1 - s]), sudden = H.n[s] >= 5;
    var pr = M.clamp(0.75 + (S.p[tk].at[1] - 75) / 250 - (gk ? (S.p[gk].at[0] - 75) / 300 : 0), 0.55, 0.9), ok = M.chance(pr), res = ok ? "goal" : gk && M.chance(0.68) ? "saved" : "off";
    H.n[s]++; if (ok) H.sc[s]++;
    var a = H.sc[s], b = H.sc[1 - s], over;
    if (H.n[0] <= 5 && H.n[1] <= 5) { var la = 5 - H.n[s], lb = 5 - H.n[1 - s]; over = a > b + lb || b > a + la; } else over = H.n[0] === H.n[1] && a !== b;
    var K = { s: s, p: +tk, gk: gk ? +gk : null, res: res, dir: M.pick(["L", "L", "C", "R", "R"]), sc: H.sc.slice(), n: H.k.length + 1, sudden: sudden, over: over }; H.k.push(K);
    if (over) { m.pens = H.sc.slice(); m.kicks = H.k; m.done = true; m.phase = "done"; m.ev.push({ m: m.min, t: "pens", sc: m.pens }); }
    return K;
  };
  M.runToEnd = function (m) {  // quick sim (also used to finish a live match)
    m.auto = true;
    while (!m.done) M.step(m);
    return m;
  };
  M.step = function (m) {  // advances one minute, handling half time, full time, extra time and penalties; returns events
    if (m.done) return [];
    if (m.phase === "pens") {  // one kick a call, unless the screen steps through it with M.shootKick
      var K = M.shootKick(m), l = [Object.assign({ m: m.min, t: "kick" }, K)]; if (m.done) l.push({ m: m.min, t: "pens", sc: m.pens }, { m: m.min, t: "ft" }); return l;
    }
    var pre = m.pend ? M.penTake(m) : [];  // still waiting for a taker while the match is being finished: the regular man takes it
    if (m.done || pre.length && m.phase === "pens") return pre;
    var ev = pre.concat(M.stepMinute(m)); m.phase = m.et ? (m.min > 105 ? "et2" : "et1") : m.min > 45 ? "h2" : "h1";
    if (m.et && m.min === 105) ev.push({ m: 105, t: "etht" });
    if (m.pend) { m.held = 1; return ev; }
    M.endCheck(m, ev); return ev;
  };
  M.endCheck = function (m, ev) {  // is this the end of normal time, extra time or the match?
    if (m.min < (m.et ? 120 : 90)) return;
    if (M.needsExtra(m)) { m.et = true; ev.push({ m: m.min, t: "et" }); m.ev.push({ m: m.min, t: "et" }); m.t.forEach(function (T) { T.maxSubs = Math.max(T.maxSubs, 6); }); m.next = 0; m.phase = "et1"; }
    else if (m.ko && (m.et || m.pk) && M.needsExtra2(m)) { m.phase = "pens"; ev.push({ m: m.min, t: "shoot" }); }
    else { m.done = true; m.phase = "done"; ev.push({ m: m.min, t: "ft" }); }
  };
  M.needsExtra2 = function (m) { if (m.agg) return m.sc[0] + m.agg[0] === m.sc[1] + m.agg[1]; return m.sc[0] === m.sc[1]; };
  M.winnerSide = function (m) {
    var a = m.sc[0] + (m.agg ? m.agg[0] : 0), b = m.sc[1] + (m.agg ? m.agg[1] : 0);
    if (a !== b) return a > b ? 0 : 1;
    if (m.pens) return m.pens[0] > m.pens[1] ? 0 : 1;
    return -1;
  };
  M.playerRating = function (m, s, id) {  // live and final match rating, 3.0-10.0
    var S = M.S, T = m.t[s], o = T.on[id]; if (!o) return 6;
    var p = S.p[id], mins = (o.out != null ? o.out : m.min) - o.in;
    var f = Math.min(1, mins / 75);
    var gd = m.sc[s] - m.sc[1 - s], res = m.done ? (gd > 0 ? 0.3 : gd < 0 ? -0.25 : 0) : gd * 0.05;
    var pos = M.slotPos(T, o.slot), cs = 0;
    if (m.sc[1 - s] === 0 && mins >= 60 && m.done) cs = pos === "GK" ? 0.6 : M.W_DEF[pos] >= 0.65 ? 0.4 : 0;
    var r = 6.5 + o.rt + (pos === "CB" ? 0.1 * f : 0) + (o.day + (p.ovr - 72) * 0.012) * f + res * f + cs;
    return Math.round(M.clamp(r, 3, 10) * 10) / 10;
  };

  // ---------- after the final whistle: everything the result changes ----------
  // a player who keeps starting somewhere else learns the place: sooner when he is young, or when it is close to his own
  M.learnPos = function (p, slot) {
    var v = M.penFor(p, slot); if (!v || v > 9 || slot === "GK" || p.pos === "GK") return;
    var L = p.lp = p.lp || {}, a = M.age(p), need = Math.round((v <= 2 ? 6 : v <= 4 ? 10 : v <= 6 ? 15 : 20) * (a <= 21 ? 0.75 : a >= 30 ? 1.35 : 1));
    L[slot] = (L[slot] || 0) + 1; if (L[slot] < need) return;
    delete L[slot]; p.alt = (p.alt || []).concat([slot]);
    M.mail("Assistant coach", p.n + " has learned a new position", p.n + " has played " + need + " matches for us as a " + (M.POSNAME[slot] || slot) + " and now does it as well as his own job. He no longer loses anything there.");
  };
  M.finishMatch = function (m) {
    var S = M.S, f = m.f;
    f.hg = m.sc[0]; f.ag = m.sc[1];
    m.t.forEach(function (T) { if (T.dirty) M.rate(T); });
    if (m.pens) f.pens = m.pens;
    if (m.et) f.et = 1;
    var keep = (S.user && (f.h === S.user.tid || f.a === S.user.tid)) || f.final;
    f.ev = m.ev.filter(function (e) { return e.t === "goal" || e.t === "rc" || (keep && (e.t === "yc" || e.t === "sub" || e.t === "inj" || e.t === "penmiss")); })
      .map(function (e) { return keep && e.t === "goal" ? [e.m, e.t, e.s, e.p, e.a || null, e.pen || 0, e.lane, e.how, e.xg] : [e.m, e.t, e.s, e.p, e.a || e.o || null, e.pen || 0]; });
    var ratings = [[], []], mom = null, momR = 0;
    [0, 1].forEach(function (s) {
      var T = m.t[s], c = S.c[T.tid];
      Object.keys(T.on).forEach(function (id) {
        var o = T.on[id], p = S.p[id]; if (!p) return;
        var r = M.playerRating(m, s, id), mins = (o.out != null ? o.out : m.min) - o.in;
        ratings[s].push([+id, r, mins, o.g, o.a, o.in * 100 + o.slot]);
        if (r > momR) { momR = r; mom = +id; }
        var st = p.st; st.ap++; st.mn += mins; st.g += o.g; st.a += o.a; st.rt = Math.round((st.rt + r) * 10) / 10;
        if (S.leagues[f.c]) { st.lg++; st.lgg += o.g; }
        if (m.sc[1 - s] === 0 && mins >= 60 && (M.slotPos(T, o.slot) === "GK" || M.W_DEF[M.slotPos(T, o.slot)] >= 0.65)) st.cs++;
        if (o.yc) { st.yc += o.yc; p.ycs += o.yc >= 2 ? 0 : 1; if (p.ycs > 0 && p.ycs % 5 === 0 && o.yc === 1) { p.sus += 1; M.noteSusp && M.noteSusp(p, "five yellow cards"); } }
        if (o.red) { st.rc++; var bans = o.red === "red" ? M.ri(1, 3) : 1; p.sus += bans; M.noteSusp && M.noteSusp(p, o.red === "red" ? "a straight red card" : "two yellow cards", bans); }
        if (mins >= 20) { p.frm = Math.round((p.frm * 0.72 + r * 0.28) * 100) / 100; p.lr.push(r); if (p.lr.length > 12) p.lr.shift(); }
        p.fit = Math.round(Math.max(20, o.st)); if (S._sore) S._sore[p.id] = 1;
        if (o.inj) { p.inj = o.inj[1]; p.injn = o.inj[0]; M.onInjury && M.onInjury(p, o.inj); }
        p.played = S.d;
        if (S.user && T.tid === S.user.tid && mins >= 45) M.learnPos(p, M.slotPos(T, o.slot));
      });
      S.c[T.tid].sq.forEach(function (id) { var p = S.p[id]; if (p && p.inj > 0 && !T.on[id]) p.mi = (p.mi || 0) + 1; });
      delete f.pl;
      // suspended squad members serve a match
      c.sq.forEach(function (id) { var p = S.p[id]; if (p && p.tid === T.tid && p.sus > 0 && !T.on[id] && p.suspD !== S.d) { p.sus--; p.suspD = S.d; } });
    });
    ratings.forEach(function (l) { l.sort(function (a, b) { return a[5] - b[5]; }); l.forEach(function (r) { r.length = 5; }); });
    if (mom && S.p[mom]) S.p[mom].st.mom++;
    f.mom = mom; var usr = m.t[0].user ? 0 : m.t[1].user ? 1 : -1;
    if (keep) { var b0 = M.best(m); f.mw = { id: b0.id, why: b0.why }; f.mom = mom = b0.id; if (usr >= 0) { var b1 = M.best(m, usr); f.mu = { id: b1.id, why: b1.why }; } if (m.kicks) f.kx = m.kicks.map(function (k) { return [k.s, k.p, k.res]; }); }
    f.st = { poss: Math.round(100 * m.st.poss[0] / Math.max(1, m.st.poss[0] + m.st.poss[1])), sh: m.st.sh, sot: m.st.sot, xg: m.st.xg.map(function (x) { return Math.round(x * 10) / 10; }), cor: m.st.cor, fou: m.st.fou, off: m.st.off, yc: m.st.yc, rc: m.st.rc };
    if (keep) { f.lu = ratings; f.form = [m.t[0].form, m.t[1].form]; f.wy = report(m); }
    // the first time opponents have clearly worked out his plan, the user is told why matches get harder
    m.t.forEach(function (T) { if (T.user && S.user && T.readN === 7 && M.mail) M.mail("Assistant coach", "Opponents know our plan", "We have used almost the same plan in eight matches running. Coaches have seen it and prepare for it, which already costs us a few chances a match. A different shape, tempo or side to attack is enough to make them guess again."); });
    // what the user showed today is what the next opponents prepare for
    [0, 1].forEach(function (s) { var T = m.t[s]; if (!T.user || !S.user) return; var h = S.user.hab = S.user.hab || []; h.push(Object.assign({ form: T.form, ment: 2, press: 1, width: 1, tempo: 1, line: 1, lane: "" }, T.start || T.tac)); while (h.length > 14) h.shift(); });
    // tables
    var L = S.leagues[f.c], E = S.comps[f.c];
    if (L) M.addToTable(L.tbl, f);
    else if (E && E.kind === "euro" && E.stage === "lp") M.addToTable(E.tbl, f);
    // knockout ties
    if (f.tie && E && E.ties && E.ties[f.tie] && (f.ko || f.leg === 2)) {
      var ws = M.winnerSide(m), w = ws === 0 ? f.h : f.a;
      if (E.kind === "super") { E.ties[f.tie].w = w; M.compWon(f.c, w, w === f.h ? f.a : f.h); }
      else M.tieDone(f.c, E.ties[f.tie], w);
    }
    // money: the home club keeps the gate (finals: both share)
    var gate = M.gate(f);
    if (f.neutral) { S.c[f.h].bal += gate / 2; S.c[f.a].bal += gate / 2; S.c[f.h].fin.gate += gate / 2; S.c[f.a].fin.gate += gate / 2; }
    else { S.c[f.h].bal += gate; S.c[f.h].fin.gate += gate; }
    if (E && E.kind === "euro") M.euroPrize(f, E);
    S.stats.matches++; S._played = 1;
    M.onResult && M.onResult(f, m);
    return f;
  };
  M.addToTable = function (tbl, f) {
    var h = tbl[f.h], a = tbl[f.a]; if (!h || !a) return;
    h[0]++; a[0]++; h[4] += f.hg; h[5] += f.ag; a[4] += f.ag; a[5] += f.hg;
    if (f.hg > f.ag) { h[1]++; a[3]++; h[6] += 3; h[7] = (h[7] + "W").slice(-5); a[7] = (a[7] + "L").slice(-5); }
    else if (f.hg < f.ag) { a[1]++; h[3]++; a[6] += 3; h[7] = (h[7] + "L").slice(-5); a[7] = (a[7] + "W").slice(-5); }
    else { h[2]++; a[2]++; h[6]++; a[6]++; h[7] = (h[7] + "D").slice(-5); a[7] = (a[7] + "D").slice(-5); }
  };
  M.gate = function (f) {
    var S = M.S, c = S.c[f.h], k = S.comps[f.c] ? S.comps[f.c].kind : "league";
    var base = 25000 + c.rep * c.rep * 160;  // about €1.5M a home match for the biggest clubs
    if (c.lg && c.lg.slice(-1) === "2") base *= 0.6;
    return Math.round(base * (k === "euro" ? 1.5 : k === "cup" ? 0.7 : k === "super" ? 1.2 : 1) * (f.final ? 3 : 1));
  };
  M.EURO_MONEY = { ucl: [2.1e6, 0.7e6, 1.0e6, 11e6, 12.5e6, 15e6, 18.5e6, 18.6e6], uel: [0.45e6, 0.15e6, 0.3e6, 1.75e6, 2.5e6, 3.5e6, 6e6, 4.3e6], uecl: [0.4e6, 0.13e6, 0.2e6, 0.8e6, 1.3e6, 2e6, 3e6, 3.2e6] };
  M.euroPrize = function (f, E) {  // per win / draw in the league phase; reaching each knockout round is paid in tieDone via stage money
    var S = M.S, P = M.EURO_MONEY[f.c]; if (!P) return;
    if (E.stage === "lp" && !f.tie) {
      if (f.hg > f.ag) M.pay(f.h, P[0], "prize", E.name + ": wins in the league phase"); else if (f.hg < f.ag) M.pay(f.a, P[0], "prize", E.name + ": wins in the league phase"); else { M.pay(f.h, P[1], "prize", E.name + ": draws in the league phase"); M.pay(f.a, P[1], "prize", E.name + ": draws in the league phase"); }
    }
  };
  M.pay = function (tid, amt, k, why) { var c = M.S.c[tid]; if (!c) return; if (why && M.isUser(tid)) { var pz = M.S.mgr.pz = M.S.mgr.pz || {}; pz[why] = (pz[why] || 0) + amt; } c.bal += amt; c.fin[k] = (c.fin[k] || 0) + amt; };

  M.quickSim = function (f) { var m = M.startMatch(f, true); M.runToEnd(m); return M.finishMatch(m); };
})(MG);

/* Overplay Manager engine, part 3b: the bench during a match.
   - M.chanceNow: the chance to win, draw or lose from the strength on the pitch, the score and the minutes that are left.
   - M.talk: what the manager says at half-time or shouts from the line. Small, real and temporary; the wrong words cost something.
   - M.benchAsk / M.benchDo: the questions the assistant brings during a match. Every question comes from what really happens in
     this match, and every answer changes the match itself (plan, marking, substitutions). Only used when somebody is watching:
     quick sims never call this file, so results elsewhere stay exactly the same.
   Names in texts are written as {id}; the screen puts the surname in. */
"use strict";
var MG = (typeof MG !== "undefined" && MG) || {};
(function (M) {
  var LN = ["L", "C", "R"], SIDE = { L: "left", C: "middle", R: "right" };
  var nm = function (id) { return "{" + id + "}"; };
  var tie = function (m, s) { var d = m.sc[s] - m.sc[1 - s]; if (m.agg) d += s === 0 ? m.agg[0] - m.agg[1] : m.agg[1] - m.agg[0]; return d; };
  var outfield = function (T) { return T.act.filter(function (o) { return o.out == null && o.pos !== "GK"; }); };

  // ---------- the chance to win from here ----------
  M.chanceNow = function (m, sc) {  // [home, draw, away]; in a tie the draw is what goes to extra time or penalties
    sc = sc || m.sc; var lam = m.lam || M.outlook(m.t[0], m.t[1], m.home), lim = m.et ? 120 : 90, d = sc[0] - sc[1] + (m.agg ? m.agg[0] - m.agg[1] : 0), w = 0;
    if (m.pens) return m.pens[0] > m.pens[1] ? [1, 0, 0] : [0, 0, 1];
    for (var t = m.min + 1; t <= lim; t++) w += (t <= 15 ? 0.85 : t >= 76 ? 1.18 : 1) / 90;
    var P = [0, 1].map(function (s) { var mu = lam[s] * 0.93 * w + 0.00155 * 0.77 * 90 * w, p = Math.exp(-mu), l = [p]; for (var k = 1; k < 9; k++) { p *= mu / k; l.push(p); } return l; }), r = [0, 0, 0], q = 0;
    P[0].forEach(function (a, i) { P[1].forEach(function (b, j) { var x = d + i - j; r[x > 0 ? 0 : x < 0 ? 2 : 1] += a * b; q += a * b; }); });
    return r.map(function (x) { return x / q; });
  };

  // ---------- words ----------
  // who should be happy with this score? above 0: better than could be expected, below 0: worse
  M.versusHope = function (m, s) {
    var lv = [0, 1].map(function (i) { var l = m.t[i].act || []; return l.length ? l.reduce(function (x, o) { return x + o.p.ovr; }, 0) / l.length : 70; }), hope = M.clamp((lv[s] - lv[1 - s]) / 6 + (m.home ? (s ? -0.25 : 0.25) : 0), -1.2, 1.2) * Math.max(0.35, m.min / 90);
    return 0.65 * tie(m, s) + 0.35 * M.clamp(m.st.xg[s] - m.st.xg[1 - s], -2, 2) - hope;
  };
  M.TALK = { calm: ["Stay calm", "Keep the shape, keep the ball. Best when it is close or you lead."], demand: ["Demand more", "This is not good enough. Best when you should be doing better."], praise: ["Praise them", "More of the same. Best when they are doing well."] };
  M.talk = function (m, s, k, shout) {  // changes both sides' chances for a while; the answer says how it went down
    var T = m.t[s], over = M.versusHope(m, s), d = tie(m, s), a = 0, b = 0, men = outfield(T), mor = men.length ? men.reduce(function (x, o) { return x + (o.p.mor == null ? 60 : o.p.mor); }, 0) / men.length : 60, t;
    if (k === "calm") { if (d <= -2) { a = -0.01; b = 0; } else if (d >= 0 || over > -0.2) { a = 0.012; b = 0.04; } else { a = 0.005; b = 0.02; } }
    else if (k === "demand") { if (over < -0.15) { a = 0.055; b = 0.012; } else if (over < 0.45) { a = 0.025; b = 0; } else { a = -0.025; b = -0.015; } if (mor < 42 && a > 0) a *= 0.4; }
    else { if (over > 0.25) { a = 0.03; b = 0.03; } else if (over > -0.2) { a = 0.012; b = 0.012; } else { a = -0.02; b = -0.025; } }
    var r = a + b, good = r >= 0.035, bad = r < 0, f = shout ? 0.6 / (1 + 0.5 * (T.shouts || 0)) : 1;
    if (shout) T.shouts = (T.shouts || 0) + 1;
    T.lift = { a: a * f, d: b * f, to: m.min + (shout ? 10 : 20) }; T.dirty = true; T.said = m.min;
    t = good ? { calm: ["Heads clear. They know what to do.", "The nerves are gone and everybody knows his place."], demand: ["That hits home. They cannot wait to get back out.", "Nobody looks away. They know you are right."], praise: ["Shoulders back. They believe in this.", "They grow with every word."] }[k]
      : bad ? { calm: ["Too calm for this score. A few of them wanted to hear more.", "They nod, but nothing changes."], demand: ["They think they deserved better words than that.", "A few faces drop. They were doing well."], praise: ["Praise, for this? Some of them do not understand it.", "It sounds as if this is good enough. It is not."] }[k]
        : ["They listen, and get on with it.", "A few nods. No more than that.", "They have heard it before, but it does no harm."];
    return { k: k, ok: good ? 1 : bad ? -1 : 0, t: t[(m.min + m.sc[0] * 2 + m.sc[1] * 3 + (T.shouts || 0)) % t.length] };
  };
  M.canShout = function (m, s) { var T = m.t[s]; return !m.done && m.phase !== "pens" && (T.said == null || m.min - T.said >= 12); };
  M.lifts = function (m) {  // called when the chances are worked out again
    for (var s = 0; s < 2; s++) {
      var T = m.t[s], L = T.lift, k = T.mark; if (L) { if (m.min > L.to) T.lift = null; else { m.lam[s] *= 1 + L.a; m.lam[1 - s] *= 1 - L.d; } }
      if (k) { var o = m.t[1 - s].on[k]; if (!o || o.out != null) T.mark = null; else { m.lam[1 - s] *= 0.95; m.lam[s] *= 0.985; } }  // one man is taken out of the game, and one of yours with him
    }
  };
  M.liftEnd = function (m) { return Math.min(m.t[0].lift ? m.t[0].lift.to + 1 : 999, m.t[1].lift ? m.t[1].lift.to + 1 : 999); };

  // ---------- the penalty taker ----------
  M.penMen = function (m) {  // three men who could take it, the regular taker first
    var q = m.pend; if (!q) return []; var T = m.t[q.s], S = M.S, l = outfield(T).map(function (o) { return o.id; }).sort(function (a, b) { return S.p[b].at[1] - S.p[a].at[1]; }), r = T.setp.pen && T.on[T.setp.pen] && T.on[T.setp.pen].out == null ? T.setp.pen : l[0];
    return [r].concat(l.filter(function (id) { return String(id) !== String(r); })).slice(0, 3).map(function (id) { return { id: +id, fin: S.p[id].at[1], g: T.on[id].g, reg: String(id) === String(r) }; });
  };
  M.penTake = function (m, id) {  // resolves the penalty that was waiting for your choice; returns the events
    var q = m.pend, out = []; if (!q) return out; m.pend = null; var T = m.t[q.s]; if (id && T.on[id] && T.on[id].out == null) T.setp.pen = id;
    M.penalty(m, q.s, out, 1); out.forEach(function (e) { m.ev.push(e); });
    if (m.held) { m.held = 0; M.endCheck(m, out); } return out;
  };

  // ---------- what does a change do? worked out by the engine itself, on the plan only ----------
  M.tryPlan = function (m, s, ch) {  // [your chances, their chances] as a share of what they are now
    var T = m.t[s], X = m.t[0], Y = m.t[1], old = Object.assign({}, T.tac), g = T.guard, b = M.pair(X, Y, m.home).l.slice();
    Object.assign(T.tac, ch.tac || {}); if (ch.guard != null) T.guard = ch.guard; T.dirty = true; var n = M.pair(X, Y, m.home).l.slice();
    T.tac = old; T.guard = g; T.dirty = true; M.rate(T); return [n[s] / b[s] - 1, n[1 - s] / b[1 - s] - 1];
  };
  M.manNow = function (o) { return M.eff(o.p, o.pos) - (o.st < 72 ? (72 - o.st) * 0.2 : 0); };
  M.bestOn = function (m, s, o, used, w) {  // the best man on the bench for this place; w weighs finishing (+) or defending (-)
    var S = M.S, T = m.t[s], b = null, bv = -1e9; T.bench.forEach(function (id) { var p = S.p[id]; if (!p || p.pos === "GK" || used && used[id]) return; if (M.penFor(p, o.pos) > 7) return; var v = M.eff(p, o.pos) + (w ? w * 0.08 * (p.at[1] - p.at[4]) : 0); if (v > bv) { bv = v; b = +id; } });
    return b ? { on: b, off: +o.id, gain: M.eff(S.p[b], o.pos) - M.manNow(o) } : null;
  };

  // ---------- the questions ----------
  M.ASKMAX = 6;
  M.benchAsk = function (m, s, mem) {
    var S = M.S, T = m.t[s], O = m.t[1 - s], min = m.min, lim = m.et ? 120 : 90, left = lim - min, d = tie(m, s), L = [];
    if (m.done || m.pend || T.needSub || m.phase === "pens" || min < 12 || left < 4 || min === 45 || min === 105 || min === 90) return null;
    if (mem.n >= M.ASKMAX || min - mem.last < 8) return null;
    if (T.dirty) M.rate(T); if (O.dirty) M.rate(O);
    var men = outfield(T), foes = outfield(O), subs = T.maxSubs - T.subs, t = T.tac, tired = men.filter(function (o) { return o.st < 58; }).sort(function (a, b) { return a.st - b.st; }), used = {};
    var add = function (v, k, q) { if (mem.prev && mem.prev[k]) v -= 14; if (mem.used[k] == null && v >= 45) { q.k = k; q.v = v; L.push(q); } };
    var plan = function (label, text, ch) { var e = M.tryPlan(m, s, ch); return { l: label, t: text, fx: ch, e: e }; }, leave = function (l, t) { return { l: l, t: t, fx: {} }; };
    var swap = function (x, label) { return { l: label || nm(x.on) + " for " + nm(x.off), t: nm(x.on) + " is fresh, " + nm(x.off) + " has " + Math.round(T.on[x.off].st) + "% energy left.", fx: { subs: [[x.off, x.on]] }, on: x.on }; };
    var tac = function (o) { var r = {}, lm = { ment: 4, press: 2, width: 2, tempo: 2, line: 2 }; Object.keys(o).forEach(function (k) { r[k] = M.clamp((t[k] == null ? 1 : t[k]) + o[k], 0, lm[k]); }); return { tac: r }; };
    var can = function (k, by) { var v = (t[k] == null ? 1 : t[k]) + by; return v >= 0 && v <= (k === "ment" ? 4 : 2); };

    // a man fewer, a man more
    if (T.red && min - (mem.redAt == null ? (mem.redAt = min) : mem.redAt) <= 6) {
      var fw = men.filter(function (o) { return o.w >= 0.8; }).sort(function (a, b) { return M.manNow(a) - M.manNow(b); })[0], o1 = [];
      if (can("ment", -1)) o1.push(plan("Drop deep and hit them on the break", "Everybody behind the ball, and quick when you win it.", tac({ ment: -1, line: -1, tempo: 1 })));
      if (fw && subs && T.gap) { var gp = M.slotPos(T, T.gap.slot), db = T.bench.map(function (id) { return S.p[id]; }).filter(function (p) { return p && p.pos !== "GK" && M.penFor(p, gp) <= 5; }).sort(function (a, b) { return M.eff(b, gp) - M.eff(a, gp); })[0]; if (db) o1.push({ l: nm(db.id) + " for " + nm(fw.id), t: "A defender for a forward. " + nm(T.gap.man) + " can go back to midfield.", fx: { gap: [+fw.id, db.id] }, on: db.id }); }
      o1.push(leave("Carry on as we are", "They may not expect it."));
      if (o1.length > 1) add(100, "red", { h: "We are down to " + M.onPitch(T).length + " men", t: (T.gap ? nm(T.gap.man) + " has dropped back to fill the gap. " : "") + left + " minutes to go: how do you want to play them?", o: o1 });
    }
    if (O.red && !T.red && min - (mem.oredAt == null ? (mem.oredAt = min) : mem.oredAt) <= 6 && d <= 1) {
      var o2 = []; if (can("width", 1)) o2.push(plan("Stretch them", "Use the full width and make " + M.onPitch(O).length + " men run.", tac({ width: 1 }))); if (can("ment", 1)) o2.push(plan("More men forward", "There is space now. Use it.", tac({ ment: 1 }))); o2.push(leave("Stay patient", "The chances will come by themselves."));
      if (o2.length > 1) add(90, "ored", { h: "They have a man fewer", t: "They play on with " + M.onPitch(O).length + ". What do we do with it?", o: o2 });
    }
    // they keep coming through one side
    var lx = m.lx[1 - s], tot = lx[0] + lx[1] + lx[2]; if (min >= 18 && tot > 0.55) for (var k = 0; k < 3; k++) if (lx[k] > tot * (k === 1 ? 0.6 : 0.48)) {
      var g = LN[2 - k], who = men.filter(function (o) { return o.d >= 0.8; }).sort(function (a, b) { return b.x[2 - k] - a.x[2 - k]; })[0], him = foes.filter(function (o) { return o.w >= 0.5; }).sort(function (a, b) { return b.x[k] * b.w - a.x[k] * a.w; })[0];
      if (T.guard !== g) { var o3 = [plan("Double up on that side", "A midfielder helps out there. A little more room elsewhere.", { guard: g })]; if (can("line", -1)) o3.push(plan("Pull the defence back", "Less space behind us, but we give up ground.", tac({ line: -1 }))); o3.push(leave("Leave it", (who ? nm(who.id) : "He") + " has to win his duel."));
        add(62 + 20 * lx[k], "flank" + g, { h: "They keep coming " + (k === 1 ? "through the middle" : "down our " + SIDE[g]), t: (him && who ? nm(him.id) + " is up against " + nm(who.id) + " there. " : "") + "Most of what they create starts on that side.", who: him ? +him.id : null, o: o3 }); }
    }
    // chasing the game
    if (d < 0 && min >= 55) {
      var last = left <= 14, o4 = [], at = men.filter(function (o) { return o.w >= 0.5 || o.m >= 0.6; }).map(function (o) { return M.bestOn(m, s, o, used, 1); }).filter(function (x) { return x && T.on[x.off].in === 0; }).sort(function (a, b) { return b.gain - a.gain; })[0];
      if (last && can("ment", 1)) o4.push(plan("Everybody forward", "All or nothing. We leave the back door open.", { tac: { ment: 4, tempo: 2 } })); else if (can("ment", 1)) o4.push(plan("Send more men forward", "More chances for us, more space for them.", tac({ ment: 1 })));
      if (at && subs && at.gain > -4) o4.push(swap(at)); if (!last && can("press", 1)) o4.push(plan("Press them higher", "Win it closer to their goal. It costs legs.", tac({ press: 1 }))); o4.push(leave("Keep playing our game", "The goal can still come this way."));
      if (o4.length > 1) add(last ? 88 : 70, last ? "chase2" : "chase1", { h: d === -1 ? (last ? "Time is running out" : "We need a goal") : "We are " + -d + " behind", t: left + " minutes left. " + (m.st.xg[s] >= m.st.xg[1 - s] ? "We are creating enough, it just does not go in." : "We are not creating enough."), o: o4.slice(0, 4) });
    }
    // level late
    if (d === 0 && min >= 68 && !m.et) {
      var o5 = [], f5 = men.filter(function (o) { return o.w >= 0.5; }).map(function (o) { return M.bestOn(m, s, o, used, 0.6); }).filter(function (x) { return x && T.on[x.off].in === 0; }).sort(function (a, b) { return b.gain - a.gain; })[0];
      if (can("ment", 1)) o5.push(plan("Go for the win", "Take the risk now.", tac({ ment: 1 }))); if (f5 && subs && f5.gain > -3) o5.push(swap(f5)); if (can("ment", -1)) o5.push(plan("Take the point", "Nothing silly in the last minutes.", tac({ ment: -1 }))); o5.push(leave("Change nothing", "The balance is fine."));
      add(66, "level", { h: "One goal decides this", t: "Level with " + left + " minutes to go. Do we want more?", o: o5.slice(0, 4) });
    }
    // protecting a lead
    if (d === 1 && min >= 66) {
      var o6 = [], f6 = men.filter(function (o) { return o.m >= 0.4 || o.w >= 0.5; }).map(function (o) { return M.bestOn(m, s, o, used, -0.6); }).filter(function (x) { return x && T.on[x.off].in === 0 && T.on[x.off].st < 74; }).sort(function (a, b) { return b.gain - a.gain; })[0];
      if (can("ment", -1)) o6.push(plan("Protect the lead", "Fewer chances at both ends.", tac({ ment: -1 }))); if (f6 && subs) o6.push(swap(f6)); if (can("tempo", -1)) o6.push(plan("Keep the ball", "Patient football takes the minutes away from them.", tac({ tempo: -1 }))); o6.push(leave("Go and get another one", "Keep playing the way we do."));
      add(68, "hold", { h: "One goal ahead, " + left + " minutes left", t: m.st.xg[1 - s] > m.st.xg[s] ? "They have had the better chances. This is not safe." : "We are in control, but one mistake is enough.", o: o6.slice(0, 4) });
    }
    // booked and in trouble
    var bk = men.filter(function (o) { return o.yc && !o.care && o.d >= 0.65 && (o.st < 72 || m.edge && m.edge[1 - s][2 - (o.x[0] > 0.5 ? 0 : o.x[2] > 0.5 ? 2 : 1)] > 0.04); }).sort(function (a, b) { return b.d - a.d; })[0];
    if (bk && min < 78 && min > 25) {
      var b7 = subs ? M.bestOn(m, s, bk, used, -0.4) : null, o7 = [{ l: "Tell him to stay on his feet", t: "Fewer tackles, so he is a little easier to pass.", fx: { care: +bk.id } }]; if (b7 && b7.gain > -7) o7.push({ l: nm(b7.on) + " for " + nm(b7.off), t: "No risk of a red card.", fx: { subs: [[b7.off, b7.on]] }, on: b7.on }); o7.push(leave("Trust him", "He knows what he can do."));
      add(52, "booked", { h: nm(bk.id) + " is on a yellow card", t: "One more late tackle and we play on with ten.", who: +bk.id, o: o7 });
    }
    // their best man
    var star = foes.filter(function (o) { return o.g > 0 || o.a > 0 && o.sot > 0 || o.sot >= 3; }).sort(function (a, b) { return b.g * 3 + b.a * 2 + b.sot - a.g * 3 - a.a * 2 - a.sot; })[0];
    if (star && !T.mark && min >= 20 && left > 15) add(56 + 5 * star.g, "star", { h: nm(star.id) + " is hurting us", t: (star.g ? (star.g > 1 ? star.g + " goals" : "A goal") : star.a ? "An assist" : star.sot + " shots on target") + " already.", who: +star.id, o: [{ l: "Put a man on him", t: "He gets less of the ball. We lose a man going forward.", fx: { mark: +star.id }, e: [-0.015, -0.05] }, leave("Leave him", "We look at our own game.")] });
    // tired legs
    if (tired.length >= 2 && subs >= 1 && min >= 58) {
      var a = null, b = null; tired.slice(0, 5).forEach(function (o) { var x = M.bestOn(m, s, o, used, 0); if (x && x.gain > -5 && (!a || !b)) { used[x.on] = 1; if (!a) a = x; else b = x; } });
      if (a) { var o8 = []; if (b && subs >= 2) o8.push({ l: "Change them both", t: nm(a.on) + " for " + nm(a.off) + ", " + nm(b.on) + " for " + nm(b.off) + ".", fx: { subs: [[a.off, a.on], [b.off, b.on]] }, on: a.on }); o8.push(swap(a)); o8.push(leave("Not yet", "They can go a little longer."));
        add(58, "tired", { h: "The legs are going", t: nm(tired[0].id) + " (" + Math.round(tired[0].st) + "%) and " + nm(tired[1].id) + " (" + Math.round(tired[1].st) + "%) have little left.", who: +tired[0].id, o: o8 }); }
    }
    // it is won: think about the next match
    if (d >= 3 && min >= 58 && subs) {
      var nx = M.nextFxOf(T.tid, m.f.d), key = men.filter(function (o) { return o.in === 0 && o.st < 80; }).sort(function (x, y) { return y.p.ovr - x.p.ovr; }).map(function (o) { return M.bestOn(m, s, o, used, 0); }).filter(Boolean)[0], yg = null;
      men.forEach(function (o) { if (yg || o.in) return; T.bench.forEach(function (id) { var p = S.p[id]; if (!yg && p && p.pos !== "GK" && M.age(p) <= 20 && M.penFor(p, o.pos) <= 4 && (!key || +id !== key.on)) yg = { on: +id, off: +o.id }; }); });
      var o9 = []; if (key) o9.push({ l: "Rest " + nm(key.off), t: nm(key.on) + " plays the rest" + (nx ? ". The next match is in " + (nx.d - m.f.d) + " days." : "."), fx: { subs: [[key.off, key.on]] }, on: key.on }); if (yg) o9.push({ l: "Give " + nm(yg.on) + " his minutes", t: "He is " + M.age(S.p[yg.on]) + ". This is the match for it.", fx: { subs: [[yg.off, yg.on]] }, on: yg.on }); o9.push(leave("Keep them on", "They are enjoying it."));
      if (o9.length > 1) add(54, "won", { h: "This one is won", t: d + " goals ahead. We can think about the next match.", o: o9 });
    }
    // we are not in it yet
    if (min >= 24 && min <= 40 && d <= 0 && m.st.xg[1 - s] - m.st.xg[s] > 0.45) {
      var oa = []; if (can("tempo", -1)) oa.push(plan("Calm it down", "Keep the ball for a while and get back into the match.", tac({ tempo: -1 }))); if (can("press", 1)) oa.push(plan("Press them higher", "Do not let them play out so easily.", tac({ press: 1 }))); if (can("ment", -1)) oa.push(plan("Be careful until half-time", "First stop the bleeding.", tac({ ment: -1 }))); oa.push(leave("Give it time", "The start was theirs, the rest can be ours."));
      add(60, "slow", { h: "We are not in this match yet", t: "They have " + m.st.sh[1 - s] + " shots, we have " + m.st.sh[s] + ".", o: oa.slice(0, 4) });
    }
    // they are running on empty
    if (min >= 60 && d <= 1 && O.legs < T.legs - 5 && O.legs < 66 && can("tempo", 1)) add(50, "empty", { h: "They are running on empty", t: "Their energy is down to " + Math.round(O.legs) + "%, ours is " + Math.round(T.legs) + "%.", o: [plan("Play faster", "More chances for both, and they have less left to deal with it.", tac({ tempo: 1 })), leave("Keep the rhythm", "Do not open the match up.")] });
    // an answer that only makes things worse is no answer: the assistant does not bring it
    L.forEach(function (q) { q.o = q.o.filter(function (o) { return !o.e || o.e[0] > 0.012 || o.e[1] < -0.012; }); });
    L = L.filter(function (q) { return q.o.length > 1; }); if (!L.length) return null; L.sort(function (x, y) { return y.v - x.v; }); var q = L[0]; q.m = min; mem.used[q.k] = 1; mem.n++; mem.last = min; return q;
  };
  M.benchDo = function (m, s, o) {  // carries out an answer; returns the substitutions that were made
    var T = m.t[s], fx = o.fx || {}, ev = [];
    if (fx.tac) { Object.assign(T.tac, fx.tac); if (T.base) T.base = Object.assign({}, T.tac); } if (fx.guard != null) T.guard = fx.guard; if (fx.care && T.on[fx.care]) T.on[fx.care].care = 1;
    if (fx.mark) { T.mark = fx.mark; var z = m.t[1 - s].on[fx.mark]; if (z) z.mk = 1; }
    if (fx.gap && M.fillGap(m, s, fx.gap[0], fx.gap[1])) ev.push(m._subEv);
    (fx.subs || []).forEach(function (x) { if (M.sub(m, s, x[0], x[1])) ev.push(m._subEv); }); T.dirty = true; return ev;
  };
})(MG);
if (typeof module !== "undefined") module.exports = MG;

/* Overplay Manager engine, part 4: the living world. Days, months and seasons; development, contracts,
   AI transfers, finances, board, coaches, news, awards, records and the season rollover. */
"use strict";
var MG = (typeof MG !== "undefined" && MG) || {};
(function (M) {
  // ---------- news and inbox ----------
  M.news = function (title, body, tag, tids, extra) {
    var S = M.S, n = { d: S.d, t: title, b: body || "", g: tag || "", c: tids || [] };
    if (extra) for (var k in extra) n[k] = extra[k];
    n.k = n.g; n.tids = n.c; if (n.p) n.pid = n.p;
    if (!n.img) n.img = { transfers: n.p ? "agreed" : "crest", result: "result", title: "trophy", injury: "injury", awards: "player", retire: "player", league: n.lg ? "table" : "crest" }[n.g] || "crest"; if (n.img === "result" && n.f == null) n.img = n.p ? "player" : "crest";
    if (n.r == null) n.r = { title: 62, result: 40, awards: 50, coach: 42, injury: 38, europe: 45, transfers: 34, league: 32, retire: 36 }[n.g] || 30;
    if (n.big) n.r = Math.max(n.r, 70); if (S.user && n.c.indexOf(S.user.tid) >= 0) n.r = Math.min(100, n.r + 15);
    S.news.unshift(n); if (S.news.length > 400) S.news.length = 400;
    return n;
  };
  M.topNews = function (n) {  // the front page: importance, fading by the day
    var S = M.S; return S.news.filter(function (x) { return x.d > S.d - 21 && (M.relevant ? M.relevant(x) : true); }).map(function (x, i) { return [x, (x.r == null ? 30 : x.r) - (S.d - x.d) * 7 - i * 0.001]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n || 5).map(function (x) { return x[0]; });
  };
  M.mail = function (from, subj, body, act) {  // act: {k: kind, ...data} for messages that need a decision
    var S = M.S, m = { i: S.inSeq++, d: S.d, f: from, s: subj, b: body, r: 0 };
    if (act) m.act = act;
    S.inbox.unshift(m); if (S.inbox.length > 250) S.inbox.length = 250;
    if (act) S._stop = (S._stop || 0) + 1;
    return m;
  };
  M.the = function (n) { return (/^(LaLiga|Serie |Ligue )/.test(n) ? "" : "the ") + n; };  // "win LaLiga", "win the Premier League"
  M.isUser = function (tid) { return M.S.user && M.S.user.tid === tid; };

  // ---------- windows ----------
  M.windowOpen = function (d) {
    d = d == null ? M.S.d : d;
    var t = M.date(d), mo = t.getUTCMonth(), day = t.getUTCDate();
    return mo === 6 || mo === 7 || (mo === 8 && day === 1) || mo === 0 || (mo === 1 && day === 1);
  };
  M.market = function () {  // is the market open, until when, and what can still be done
    var S = M.S, t = M.date(S.d), y = t.getUTCFullYear(), mo = t.getUTCMonth(), open = M.windowOpen(), sm = mo >= 6 && mo <= 8, end = sm ? M.dayOf(y, 8, 1) : M.dayOf(y, 1, 1), next = mo === 1 || mo > 1 && mo < 6 ? M.dayOf(y, 6, 1) : M.dayOf(y + 1, 0, 1), half = mo <= 5;
    return { open: open, kind: open ? (sm ? "summer" : "winter") : null, until: open ? end : null, next: open ? null : next, days: open ? end - S.d : next - S.d,
      text: open ? (end === S.d ? "Deadline day. The market closes tonight." : "The " + (sm ? "summer" : "winter") + " market is open until " + (sm ? "1 September" : "1 February") + ".") : "The market is closed until " + (next === M.dayOf(M.date(next).getUTCFullYear(), 6, 1) ? "1 July" : "1 January") + ". Free agents, new contracts" + (half ? " and pre-contracts with players in their last six months" : "") + " are still possible." };
  };
  M.canDeal = function (p, type) {  // type: buy | loan | ltb | pre | free | sell; says why not
    var S = M.S, no = function (w) { return { ok: false, why: w }; }, half = M.date(S.d).getUTCMonth() <= 5; if (!S.user) return no("You have no club.");
    var mine = p.tid === S.user.tid; if (type === "sell") return !mine ? no("He is not your player.") : M.windowOpen() ? { ok: true, why: "" } : no(M.market().text);
    if (mine) return no("He already plays for you."); if (!p.tid) return { ok: true, why: "" };
    if (type === "free") return no("He has a contract with " + M.clubName(p.tid) + ".");
    if (type === "pre") return p.pre ? no("He has already agreed to join " + M.clubName(p.pre.to) + ".") : p.own ? no("He is on loan at " + M.clubName(p.tid) + ".") : p.ce !== S.y ? no("His contract runs until June " + (p.ce + 1) + ". Pre-contracts are for the last six months.") : !half ? no("Players can sign a pre-contract from 1 January.") : { ok: true, why: "" };
    if (!M.windowOpen()) return no(M.market().text); if (p.own) return no("He is on loan at " + M.clubName(p.tid) + "."); if (p.pre) return no("He has agreed to join " + M.clubName(p.pre.to) + " in the summer.");
    return { ok: true, why: "" };
  };
  M.deadlineDay = function (d) { var t = M.date(d == null ? M.S.d : d); return (t.getUTCMonth() === 8 && t.getUTCDate() === 1) || (t.getUTCMonth() === 1 && t.getUTCDate() === 1); };
  M.windowLabel = function () {
    var S = M.S, t = M.date(S.d), mo = t.getUTCMonth();
    if (!M.windowOpen()) return "Transfer window closed";
    return M.deadlineDay() ? "Deadline day" : (mo === 0 || mo === 1 ? "Winter window, closes 1 Feb" : "Summer window, closes 1 Sep");
  };

  // ---------- the day loop ----------
  M.todayFx = function () { var S = M.S; if (!S._fxDay) M.indexFx(); return (S._fxDay[S.d] || []).filter(function (f) { return f.hg == null; }); };
  M.userFxToday = function () { var S = M.S; if (!S.user) return null; return M.todayFx().filter(function (f) { return f.h === S.user.tid || f.a === S.user.tid; })[0] || null; };
  M.nextUserFx = function () {
    var S = M.S; if (!S.user) return null; var best = null;
    S.fx.forEach(function (f) { if (f.hg == null && (f.h === S.user.tid || f.a === S.user.tid) && (!best || f.d < best.d)) best = f; });
    return best;
  };
  // plays every match of the current day except the user's (unless autoUser), then moves to the next day
  M.simDay = function (autoUser) {
    var S = M.S;
    M.todayFx().forEach(function (f) {
      if (!autoUser && M.isUser(f.h) || !autoUser && M.isUser(f.a)) return;
      M.quickSim(f);
    });
    if (M.userFxToday()) return false;
    M.endOfDay();
    S.d++;
    M.startOfDay();
    return true;
  };
  // Advance: runs days until something needs the manager (match day, a decision, the target day)
  M.MAX_SEASONS = 15;  // a career lasts fifteen seasons (2026/27 to 2040/41), then the career summary
  M.endCareer = function () {
    var S = M.S; if (S.ended) return;
    S.ended = S.d;
    if (S.mgr.stint) { S.mgr.stint.to = S.d; S.mgr.hist.push(S.mgr.stint); S.mgr.stint = null; }
    M.news("End of a career", S.mgr.n + "'s career is over after " + M.MAX_SEASONS + " seasons in charge.", "coach");
  };
  M.advance = function (o) {
    var S = M.S; o = o || {};
    S._stop = 0; var guard = 0;
    while (guard++ < 400) {
      if (S.ended) return "ended";
      if (!S.user) return "unemployed";
      var uf = M.userFxToday();
      if (uf) { if (o.until != null && o.autoUser) { M.quickSim(uf); continue; } return "match"; }
      M.simDay(false);
      if (S._stop && !o.ignoreMail) return "mail";
      if (o.until != null) { if (S.d >= o.until) return "date"; continue; }
      if (o.days && guard >= o.days) return "date";
      if (M.userFxToday()) return "match";
      if (!o.toEvent) return "date";
    }
    return "date";
  };

  M.startOfDay = function () {
    var S = M.S, t = M.date(S.d), mo = t.getUTCMonth(), day = t.getUTCDate();
    if (mo === 6 && day === 1 && S.y !== M.seasonOf(S.d)) {
      if (M.seasonOf(S.d) >= 2026 + M.MAX_SEASONS) { M.endCareer(); return; }
      M.newSeason();
    }
    if (day === 1) M.monthly();
    if (mo === 6 && day === 1) M.news("The summer transfer window is open", "Clubs can sign players until 1 September.", "transfers");
    if (mo === 0 && day === 1) { M.news("The winter transfer window is open", "Clubs can register new players until 1 February.", "transfers"); M.contractReminder(); }
    if (M.deadlineDay()) M.news("Deadline day", "The window closes tonight. Clubs are working to finish their last deals.", "transfers");
    if (mo === 8 && day === 2 || mo === 1 && day === 2) M.windowSummary();
    if (mo === 8 && day === 5) M.bdoNominees();
    if (mo === 9 && day === 27) M.bdoCeremony();
    if (mo === 5 && day === 25) M.seasonReview();
    if (mo === 5 && day === 27) M.announceRetirements();
  };
  M.endOfDay = function () {
    var S = M.S;
    // recovery takes days: a match costs 25 to 35 points of fitness, so two matches a week leave a mark
    if (!S._sore) { S._sore = {}; Object.keys(S.p).forEach(function (id) { var p = S.p[id]; if (p.inj > 0 || p.fit < 100) S._sore[id] = 1; }); }
    Object.keys(S._sore).forEach(function (id) {
      var p = S.p[id]; if (!p) { delete S._sore[id]; return; }
      if (p.inj > 0) { p.inj--; if (p.inj === 0) { p.injn = ""; p.fit = Math.min(p.fit, 88); } }
      if (p.fit < 100) { var a = M.age(p); p.fit = Math.min(100, p.fit + (a < 24 ? 7 : a < 29 ? 6 : a < 33 ? 5 : 4)); }
      if (p.inj <= 0 && p.fit >= 100) delete S._sore[id];
    });
    M.comeBack();
    M.checkCompetitions();
    if (M.windowOpen()) M.aiTransferDay();
    else if (M.chance(0.25)) M.aiFreeAgents();
    if (S.d % 7 === 3) M.topUpSquads();
    M.aiRenewals(); M.aiPre();
    M.processOffers();
    M.processScouts();
    if (S.d % 7 === 0) M.weeklyNews();
  };

  // ---------- competitions finishing ----------
  M.checkCompetitions = function () {
    var S = M.S, open = {}; if (S._played === 0) return; S._played = 0;  // nothing can finish on a day without matches
    S.fx.forEach(function (f) { if (f.hg == null) open[f.c] = 1; });
    Object.keys(S.leagues).forEach(function (code) {
      var c = S.comps[code]; if (!c || c.done) return;
      if (open[code]) return;
      c.done = 1;
      var t = M.leagueTable(code); c.final = t.slice();
      M.compWon(code, t[0], t[1]);
      M.onLeagueDone(code, t);
    });
    ["ucl", "uel", "uecl"].forEach(function (k) {
      var c = S.comps[k]; if (!c || c.stage !== "lp") return;
      if (open[k]) return;
      M.euroAfterLP(k);
      var t = c.lpRank;
      M.news(c.name + ": league phase complete", M.clubName(t[0]) + " finish top. The top eight go straight to the round of 16; clubs ranked 9 to 24 play the knockout play-offs.", "europe", [t[0]]);
      t.forEach(function (tid, i) { if (i < 24) M.pay(tid, M.EURO_MONEY[k][2] * (24 - i) / 8, "prize", c.name + ": place in the league phase"); });
      if (S.user && c.teams.indexOf(S.user.tid) >= 0) {
        var r = t.indexOf(S.user.tid) + 1;
        M.mail("Competitions office", c.name + ": you finished " + M.ord(r), r <= 8 ? "A top-eight finish: you go straight to the round of 16." : r <= 24 ? "You go into the knockout play-offs." : "You finished outside the top 24 and are out of the competition.");
      }
    });
    Object.keys(S.comps).forEach(function (k) {  // knockout stage money
      var c = S.comps[k]; if (c.kind !== "euro" || !c.round) return;
      var key = c.stage; if (c.paid === key) return; c.paid = key;
      var P = M.EURO_MONEY[k], amt = { r16: P[3], qf: P[4], sf: P[5], f: P[6] }[key];
      if (amt) M.rt(c).forEach(function (t) { var nm = c.name + ": reaching the " + { r16: "round of 16", qf: "quarter-finals", sf: "semi-finals", f: "final" }[key]; M.pay(t.a, amt, "prize", nm); M.pay(t.b, amt, "prize", nm); });
    });
  };
  M.ord = function (n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  M.pts = function (n) { return n + (n === 1 ? " point" : " points"); };
  M.onLeagueDone = function (code, t) {
    var S = M.S, L = S.leagues[code];
    M.news(M.clubName(t[0]) + " are " + L.name + " champions", M.clubName(t[0]) + (L.tbl[t[0]][6] > L.tbl[t[1]][6] ? " finish " + M.pts(L.tbl[t[0]][6] - L.tbl[t[1]][6]) + " clear of " + M.clubName(t[1]) : " finish level on points with " + M.clubName(t[1]) + " and win it on goal difference") + ".", "title", [t[0]]);
    if (L.tier === 2) M.startPlayoffs(code);
    // league prize money by position
    t.forEach(function (tid, i) { M.pay(tid, M.placeMoney(code, i + 1, t.length), "prize", L.name + ": " + M.ord(i + 1) + " place"); });
  };
  // How every league shares its money: [equal for all, by final place, for the clubs with the biggest following, how steep that last part is, curve].
  // England 2024/25: only the merit payment (53.1 down to 2.6 million pounds) depends on the place. Spain: half equal, a quarter by place, a quarter
  // by following. Italy: about 11% by place. Germany: half equal, 43% for results. Türkiye: 37% equal, most of the rest for results. The Netherlands: results
  // over years. Championship: hardly any difference between places. Portugal, Belgium, Czechia, France and the other second leagues are estimates.
  M.SHARES = {
    "eng.1": [0.78, 0.22, 0], "esp.1": [0.5, 0.25, 0.25, 3, "es"], "ita.1": [0.5, 0.11, 0.39, 2.5, "it"], "ger.1": [0.5, 0.36, 0.14, 2.5], "fra.1": [0.5, 0.35, 0.15, 2.5],
    "por.1": [0.35, 0.2, 0.45, 3], "ned.1": [0.2, 0.55, 0.25, 2], "bel.1": [0.4, 0.4, 0.2, 2], "tur.1": [0.37, 0.4, 0.23, 2, "tr"], "cze.1": [0.6, 0.4, 0],
    "eng.2": [0.94, 0.06, 0], "esp.2": [0.7, 0.2, 0.1, 2], "ger.2": [0.5, 0.36, 0.14, 2] };
  M.CURVES = {  // what first to last place get of the money for the places, next to each other (published per place for Spain and Italy)
    es: [17, 15, 13, 11, 9, 7, 5, 3.5, 3, 2.75, 2.5, 2.25, 2, 1.75, 1.5, 1.25, 1, 0.75, 0.5, 0.25],
    it: [15.7, 13.2, 11.3, 9.4, 8.1, 6.9, 5.6, 5, 4.4, 3.8, 3.1, 2.8, 2.5, 2.2, 1.9, 1.6, 1.3, 0.9, 0.6, 0.3],
    tr: [51, 43, 35, 29, 23.5, 20, 17.5, 16.5, 15.5, 14.5, 13.5, 12.5, 11.5, 10.5, 9.5, 8.5, 8, 7.5] };
  M.shares = function (code) { return M.SHARES[code] || [0.62, 0.38, 0]; };
  M.placeMoney = function (code, pos, n) {
    var P = M.shares(code), C = M.CURVES[P[4]], at = function (i) { if (!C) return n - i; var x = i / Math.max(1, n - 1) * (C.length - 1), a = Math.floor(x), b = Math.min(C.length - 1, a + 1); return C[a] + (C[b] - C[a]) * (x - a); }, sum = 0;
    for (var i = 0; i < n; i++) sum += at(i);
    return Math.round((M.LEAGUE_MONEY[code] || 5) * 1e6 * P[1] * n * at(pos - 1) / sum);
  };
  M.flatMoney = function (code) { return Math.round((M.LEAGUE_MONEY[code] || 5) * 1e6 * M.shares(code)[0]); };
  M.tvMoney = function (id) {  // what a club gets from television in a season whatever its place: the equal share and its share for being a big club
    var S = M.S, c = S.c[id], L = S.leagues[c.lg], P = M.shares(c.lg), base = (M.LEAGUE_MONEY[c.lg] || 5) * 1e6, w = function (x) { return Math.pow(Math.max(5, x.rep), P[3]); }, sum = 0;
    if (!P[2] || !L) return base * (P[0] + P[2]);
    L.teams.forEach(function (t) { if (S.c[t]) sum += w(S.c[t]); });
    return base * (P[0] + P[2] * w(c) * L.teams.length / (sum || 1));
  };
  M.prizeTable = function (code) {  // what every place in a league is worth to the club that holds it now: television plus the money for the place
    var S = M.S, L = S.leagues[code]; if (!L) return []; var n = L.teams.length;
    return M.leagueTable(code).map(function (t, i) { var pl = M.placeMoney(code, i + 1, n), tv = Math.round(M.tvMoney(t)); return { pos: i + 1, tid: t, amount: tv + pl, place: pl, tv: tv }; });
  };
  M.CUP_MONEY = { 1: 0.02, 2: 0.01, 4: 0.005 };  // share of the league's money for winning the final, a semi-final, a quarter-final
  M.moneyNow = function () {
    var S = M.S, c = S.c[S.user.tid], f = c.fin, pz = S.mgr.pz || {}, l = [["Television", f.tv]], sum = 0;
    Object.keys(pz).sort(function (a, b) { return pz[b] - pz[a]; }).forEach(function (k) { l.push([k, pz[k]]); sum += pz[k]; });
    if (f.prize - sum > 1e4) l.push(["Other prize money", f.prize - sum]);
    l.push(["Tickets", f.gate], ["Sponsors", f.spon], ["Players sold", f.tin], ["Wages", -f.wages], ["Players bought", -f.tout], ["Staff, stadium and academy", -(f.run || 0)]);
    l = l.filter(function (x) { return Math.abs(x[1]) >= 1000; }).map(function (x) { return { t: x[0], amount: Math.round(x[1]) }; });
    return { y: S.y, tid: c.id, lg: c.lg, pos: S.leagues[c.lg] ? M.leagueTable(c.lg).indexOf(c.id) + 1 : 0, lines: l, total: l.reduce(function (s, x) { return s + x.amount; }, 0), income: Math.round(f.tv + f.gate + f.prize + f.spon) };
  };
  // the season's money line by line, compared with last season, and what it means for the next budget
  M.moneyReview = function () {
    var S = M.S, h = S.mgr.money || []; if (!S.user) return h[h.length - 1] || null;
    var t = M.date(S.d), end = t.getUTCMonth() === 5 && t.getUTCDate() >= 25, R = end || !h.length ? M.moneyNow() : h[h.length - 1], i = h.indexOf(R), p = i > 0 ? h[i - 1] : i < 0 ? h[h.length - 1] : null; if (p && p.tid !== R.tid) p = null;
    R = Object.assign({}, R, { live: i < 0 ? 1 : 0, prev: p ? { y: p.y, total: p.total, income: p.income, pos: p.pos, lines: p.lines } : null });
    if (!R.next) R.next = M.moneyNext(R); return R;
  };
  M.moneyNext = function (R) {
    var S = M.S, c = S.c[R.tid], out = [], n = S.leagues[R.lg] ? S.leagues[R.lg].teams.length : 0, eu = "";
    if (n && R.pos > 1) out.push("One place higher in the league would have been worth " + M.money(M.placeMoney(R.lg, R.pos - 1, n) - M.placeMoney(R.lg, R.pos, n)) + " more.");
    ["ucl", "uel", "uecl"].forEach(function (k) { if (!eu && S.qual && S.qual[k] && S.qual[k].indexOf(R.tid) >= 0) eu = k; });
    if (eu) out.push("The " + M.EURO[eu] + " next season: every win in the league phase pays " + M.money(M.EURO_MONEY[eu][0]) + " and reaching the round of 16 " + M.money(M.EURO_MONEY[eu][3]) + ".");
    (S.moves || []).forEach(function (mv) { var d = mv.down.indexOf(R.tid) >= 0, u = mv.up.indexOf(R.tid) >= 0; if (d || u) out.push((d ? "Relegation" : "Promotion") + ": the equal television share " + (d ? "falls" : "rises") + " from " + M.money(M.flatMoney(d ? mv.top : mv.sec)) + " to " + M.money(M.flatMoney(d ? mv.sec : mv.top)) + "."); });
    out.push("Next season's wage budget follows this income of " + M.money(R.income) + ", the transfer budget follows the " + M.money(c.bal) + " in the bank.");
    return out;
  };

  // ---------- monthly: wages, income, development, morale, board ----------
  M.monthly = function () {
    var S = M.S, mo = M.date(S.d).getUTCMonth(), football = mo >= 7 || mo <= 4;
    Object.keys(S.c).forEach(function (id) {
      var c = S.c[id], wages = 0;
      c.sq.forEach(function (pid) { var p = S.p[pid]; if (p) wages += p.own ? p.w * (100 - (p.lw || 0)) / 100 : p.w; });
      (c.lo || []).forEach(function (pid) { var p = S.p[pid]; if (p && p.own === id) wages += p.w * (p.lw || 0) / 100; });
      var wm = wages * 52 / 12; c.bal -= wm; c.fin.wages += wm;
      if (football) M.pay(id, M.tvMoney(id) / 10, "tv");
      M.pay(id, (6e7 * Math.pow(c.rep / 90, 5) + 150000) / 12 * (c.lg && c.lg.slice(-1) === "2" ? 0.6 : 1), "spon");
      // staff, stadium, travel and academy: a third of what the club earns from football, paid through the year
      var inc = c.fin.tv + c.fin.gate + c.fin.prize + c.fin.spon, run = Math.max(0, inc * 0.33 - (c.fin.run || 0)); c.bal -= run; c.fin.run = (c.fin.run || 0) + run;
    });
    if (M.REVIEW[mo]) M.review(M.REVIEW[mo]);
    M.moraleMonth();
    if (S.user) M.boardMonth();
    M.coachesMonth();
    Object.keys(S.c).forEach(function (id) { var c = S.c[id]; if (!M.isUser(id) && (mo === 7 || mo === 0 || mo === 10)) M.styleFor(id); });  // coaches look at their squad again
    Object.keys(S.p).forEach(function (id) { S.p[id].mm = 0; });
  };

  // ---------- ratings follow the football: reviews in October, December, February and April, and a bigger one in the summer ----------
  // yearly points an average player of this age gains or loses with normal minutes; keepers age three years later
  var AGE_RATE = { 16: 2.8, 17: 2.8, 18: 2.7, 19: 2.5, 20: 2.3, 21: 2, 22: 1.6, 23: 1.25, 24: 0.9, 25: 0.6, 26: 0.35, 27: 0.15, 28: 0, 29: 0, 30: -0.3, 31: -0.75, 32: -1.2, 33: -1.7, 34: -2.2, 35: -2.7, 36: -3.2 };
  M.ageRate = function (a, pos) { if (pos === "GK" && a > 27) a = Math.max(27, a - 3); return a < 16 ? 2.8 : a > 36 ? -3.6 : AGE_RATE[a]; };
  M.gamesFor = function (p) {  // matches his club played since he joined, without those he missed injured
    var c = M.S.c[p.tid], l = c && c._gd; if (!l || !l.length) return 0;
    var n = l.length; if (p.since > l[0]) { n = 0; for (var i = l.length - 1; i >= 0 && l[i] >= p.since; i--) n++; }
    return Math.max(0, n - Math.max(0, Math.min(p.mi || 0, n - Math.ceil(p.st.mn / 90))));
  };
  M.share = function (p) {  // share of the possible minutes this season (all competitions)
    var S = M.S, c = S.c[p.tid]; if (!c) return 0;
    var games = M.gamesFor(p); return games ? M.clamp(p.st.mn / (games * 90), 0, 1) : 0;
  };
  // the same as a player feels it: coming on counts for more than the minutes on the clock (a quarter of what he missed)
  M.playShare = function (p) {
    var games = M.gamesFor(p); if (!games) return 0;
    return M.clamp((p.st.mn + 0.25 * Math.max(0, p.st.ap * 90 - p.st.mn)) / (games * 90), 0, 1);
  };
  var POSR = { GK: 0.08, CB: -0.2, RB: -0.15, LB: -0.15, CDM: -0.1, CM: 0.02, CAM: 0.14, RW: 0.1, LW: 0.1, ST: 0.32 };
  M.leagueTop = function () { var S = M.S; if (S._ltD === S.d) return S._lt; S._ltD = S.d; return S._lt = Math.max.apply(null, Object.keys(S.leagues).map(function (k) { return M.leagueLevel(S.leagues[k].teams[0]); })); };
  M.leagueLevel = function (tid) { var S = M.S, c = S.c[tid]; if (!c || !S.leagues[c.lg]) return 71; M.leagueZ(tid); return S._lz[c.lg][0]; };
  // the match rating a player of this level normally gets in this league: a star in a weak league has to do more
  M.expRating = function (p) { var L = p.tid ? M.leagueLevel(p.tid) : 71; return 6.735 + (p.ovr - L) * 0.055 + (L - 73) * 0.014 + (POSR[p.pos] || 0); };
  M.teamOver = function (tid) {  // how far a club is above (+) or below (-) the place it was expected to take, -1 to 1
    var S = M.S, c = S.c[tid], L = c && S.leagues[c.lg]; if (!L || !L.tbl[tid] || L.tbl[tid][0] < 8) return 0;
    var K = S._to && S._to.d === S.d ? S._to : (S._to = { d: S.d }); if (K[tid] == null) { var n = L.teams.length; K[tid] = M.clamp(((c.exp || M.expectedRank(tid)) - M.leagueTable(c.lg).indexOf(tid) - 1) / (n / 2), -1, 1); }
    return K[tid];
  };
  // match ratings carry the team's results (a win, a clean sheet), so a player is judged against his own team-mates: what is left is his own football
  M.teamForm = function (tid) {
    var S = M.S, K = S._tf && S._tf.d === S.d && S._tf.n === S.stats.matches ? S._tf : (S._tf = { d: S.d, n: S.stats.matches });
    if (K[tid] == null) { var a = 0, b = 0; S.c[tid].sq.forEach(function (id) { var p = S.p[id]; if (p && p.st.ap >= 5) { var w = p.st.mn; a += w * (p.st.rt / p.st.ap - M.expRating(p)); b += w; } }); K[tid] = b > 2500 ? a / b : 0; }
    return K[tid];
  };
  M.ownForm = function (p) {  // his match ratings against what his level asks for, without what the team gave him; 0.15 is a clear difference
    var st = p.st, n = p.lr.length, last = n ? p.lr.reduce(function (s, x) { return s + x; }, 0) / n : 0; if (!st.ap && !n) return 0;
    return last * 0.3 + (st.ap ? st.rt / st.ap : last) * 0.7 - M.expRating(p) - (p.tid && M.S.c[p.tid] ? 0.75 * M.teamForm(p.tid) : 0);
  };
  // everything that moves a rating, as yearly points: [[points, reason]]
  var FORM = [0.35, 3];
  M.devParts = function (p) {
    var S = M.S, a = M.age(p), base = M.ageRate(a, p.pos), c = S.c[p.tid], out = [], sh = c ? M.share(p) : 0, st = p.st, gap = p.pot - p.ovr;
    if (p.ya) return [[Math.min(Math.max(0, base) * 0.75, Math.max(0, gap)), "he is learning in the academy"]];
    var q = c ? (M.isUser(c.id) ? 0.35 + (S.mgr.rep || 40) / 200 : c.coach && c.coach.q != null ? c.coach.q : 0.5) : 0.3, n = p.lr.length, last = n ? p.lr.reduce(function (s, x) { return s + x; }, 0) / n : 0;
    var form = n >= 8 && st.ap >= 6 ? M.clamp(M.ownForm(p) / 0.15, -3, 3) : 0, reg = Math.min(1, sh / 0.5), mins = Math.round(sh * 100);
    // age and learning
    if (base > 0) {
      var env = M.clamp(1 + ((c ? M.clubLevel(c.id) : p.ovr) - p.ovr) / 45, 0.88, 1.12), play = c && M.gamesFor(p) >= 5 ? 0.35 + 0.95 * Math.min(1, sh / 0.55) : 0.7, room = gap <= 0 ? 0 : Math.min(1.25, 0.45 + gap * 0.1);
      var g = base * room * play * env * (0.88 + 0.24 * q); if (gap > 0) g = Math.min(g, gap * 0.8 + 0.3); g *= M.clamp(1 + form * (form < 0 ? 0.4 : 0.12), 0.1, 1.3);  // who plays badly learns little
      out.push([g, sh >= 0.45 ? "regular football at " + a + " (" + mins + "% of the minutes)" : sh >= 0.15 ? "he is learning at " + a : "training with the first team at " + a]);
      if (sh < 0.1 && a >= 21 && c && M.gamesFor(p) >= 12 && !p.inj) out.push([-0.7, "he hardly plays (" + mins + "% of the minutes)"]);
    } else if (base < 0) out.push([base * (form > 1 ? 0.55 : form < -1 ? 1.2 : 1) * (1.1 - 0.2 * Math.min(1, sh / 0.6)), "at " + a + " he is slowly losing his legs"]);
    // his own form is what counts most: sustained, over at least eight matches, against what his level asks for
    var top = p.ovr >= 93 ? 0.2 : p.ovr >= 91 ? 0.33 : p.ovr >= 90 ? 0.45 : p.ovr >= 88 ? 0.65 : p.ovr >= 86 ? 0.8 : p.ovr >= 84 ? 0.9 : 1;
    if (Math.abs(form) > FORM[0]) out.push([(form - (form > 0 ? FORM[0] : -FORM[0])) * FORM[1] * (form > 0 && a >= 30 ? 0.8 : 1) * reg * top, M.formWhy(p, form > 0, last), 1]);
    // the team only pushes a little, up or down, for the men who play
    var to = c && sh >= 0.4 ? M.teamOver(c.id) : 0; if (Math.abs(to) >= 0.2) out.push([to * 0.45, to > 0 ? c.n + " are doing better than expected" : c.n + " are doing worse than expected"]);
    if (p.inj > 60) out.push([a >= 28 ? -0.6 : -0.3, "a long injury"]);
    // the higher, the harder: the last steps to the top are small, and there is only so much room there
    var hard = p.ovr >= 90 ? 0.12 : p.ovr >= 88 ? 0.3 : p.ovr >= 86 ? 0.5 : p.ovr >= 84 ? 0.65 : p.ovr >= 81 ? 0.85 : 1;
    if (S.top) hard *= p.ovr >= 87 && S.top[2] ? S.top[2] : p.ovr >= 84 ? S.top[1] : p.ovr >= 78 ? S.top[0] : 1;
    out.forEach(function (x) { if (x[0] > 0 && !x[2]) x[0] *= hard; });
    if (p.dr && !M.isUser(p.tid)) out.push([p.dr, ""]);   // see M.rerate
    return out;
  };
  M.formWhy = function (p, good, last) {
    var st = p.st, g = M.GROUP[p.pos], lr = p.lr.length;
    if (good && (g === "ATT" || p.pos === "CAM") && st.lg >= 6 && st.lgg / st.lg >= 0.35) return st.lgg + " goals in " + st.lg + " league matches";
    if (good && (g === "ATT" || g === "MID") && st.ap >= 6 && (st.g + st.a) / st.ap >= 0.45) return st.g + " goals and " + st.a + " assists in " + st.ap + " matches";
    if (good && (g === "GK" || g === "DEF") && st.ap >= 6 && st.cs / st.ap >= 0.38) return st.cs + " clean sheets in " + st.ap + " matches";
    if (!good && g === "ATT" && st.lg >= 10 && st.lgg / st.lg < 0.16) return (st.lgg ? "only " + st.lgg + (st.lgg === 1 ? " goal" : " goals") : "no goals") + " in " + st.lg + " league matches";
    var avg = st.ap ? st.rt / st.ap : last, ex = M.expRating(p);
    if (avg.toFixed(1) !== ex.toFixed(1) && (good ? avg > ex : avg < ex)) return "an average rating of " + avg.toFixed(1) + " this season, " + (good ? "better than the " : "below the ") + ex.toFixed(1) + " his level asks for";
    return good ? "he stands out in a team that struggles" : "he does less than his team-mates (" + avg.toFixed(1) + " on average)";
  };
  M.REVIEW = { 9: 0.2, 11: 0.2, 1: 0.2, 3: 0.2 };  // month: share of the year judged; the summer review takes the rest
  M.review = function (w, summer) {
    var S = M.S, mine = []; M.countGames(); if (summer || !S.top) M.rerate();
    Object.keys(S.p).forEach(function (id) {
      var p = S.p[id]; if (p.ret) return;
      var parts = M.devParts(p), sum = 0; parts.forEach(function (x) { sum += x[0]; }); if (M.age(p) >= 24) sum = M.clamp(sum, -3.4, 3.4);  // nobody turns into another player within a season
      // progress that is not enough for a full point is kept, but fades: a good month does not stick unless it lasts
      p.dv = Math.round(((p.dv || 0) * (M.age(p) >= 24 ? 0.85 : 0.95) + sum * w) * 1000) / 1000;
      var k = p.dv >= 1 ? 1 : p.dv <= -1 ? -1 : 0; if (summer && Math.abs(p.dv) >= 2 && (M.age(p) <= 21 || M.age(p) >= 34)) k *= 2;
      if (!k) return;
      p.dv -= k; var o0 = p.ovr; M.changeOvr(p, k); if (p.ovr === o0) return;
      var why = parts.filter(function (x) { return x[1] && x[0] * k > 0.12; }).sort(function (a, b) { return (b[0] - a[0]) * k; }).slice(0, 2).map(function (x) { return x[1]; }).join(", ") || (k > 0 ? "steady progress over the season" : "others have moved past him");
      var user = M.isUser(p.tid) || p.yac === (S.user && S.user.tid) && p.yac;
      if (user || p.ovr >= 76) { p.hist = (p.hist || []).concat([{ d: S.d, from: o0, to: p.ovr, why: why }]).slice(user ? -16 : -2); }
      if (user) mine.push([p, o0, why]);
    });
    if (S.user && mine.length) { mine.sort(function (a, b) { return (b[0].ovr - b[1]) - (a[0].ovr - a[1]) || b[0].ovr - a[0].ovr; }); M.mail("Coaching staff", summer ? "Summer review of your squad" : "Review of your squad", mine.slice(0, 12).map(function (x) { return x[0].n + ": " + x[1] + " to " + x[0].ovr + " (" + x[2] + ")"; }).join(". ") + "."); }
  };
  M.devNote = function (p) {  // where a player's rating is heading, in one sentence
    M.countGames(); var l = M.devParts(p).filter(function (x) { return x[1]; }), sum = l.reduce(function (s, x) { return s + x[0]; }, 0), k = sum >= 0 ? 1 : -1;
    var w = l.filter(function (x) { return x[0] * k > 0.1; }).sort(function (a, b) { return (b[0] - a[0]) * k; }).slice(0, 2).map(function (x) { return x[1]; });
    return (sum > 0.6 ? "Improving" : sum < -0.5 ? "Declining" : "Steady") + (w.length ? ": " + w.join(", ") : "") + ".";
  };
  M.countGames = function () {
    var S = M.S, s0 = M.seasonStart(S.y);
    Object.keys(S.c).forEach(function (id) { S.c[id]._games = 0; S.c[id]._gd = []; });
    S.fx.forEach(function (f) { if (f.hg != null && f.d >= s0) [f.h, f.a].forEach(function (t) { var c = S.c[t]; if (c) { c._games++; c._gd.push(f.d); } }); });
    Object.keys(S.c).forEach(function (id) { S.c[id]._gd.sort(function (a, b) { return a - b; }); });
  };
  M.changeOvr = function (p, k) {
    var a = M.age(p);
    p.ovr = M.clamp(p.ovr + k, 35, 97);
    if (p.ovr > p.pot) p.pot = p.ovr;
    p.peak = Math.max(p.peak || 0, p.ovr);
    for (var i = 0; i < 6; i++) {
      var d = k;
      if (p.pos !== "GK" && i === 0) d = k > 0 ? (a <= 24 ? k : 0) : k - (a >= 29 ? 1 : 0);
      if (p.pos !== "GK" && i === 5 && k < 0 && a >= 31) d = k - (M.chance(0.4) ? 1 : 0);
      if (M.chance(0.25)) d += M.chance(0.5) ? 1 : -1;
      p.at[i] = M.clamp(p.at[i] + d, 15, 99);
    }
    if (p.tid && M.S.c[p.tid]) M.S.c[p.tid]._lvlD = -1;
  };
  M.potentialReview = function () {  // end of season: potential follows real performances
    var S = M.S;
    Object.keys(S.p).forEach(function (id) {
      var p = S.p[id], a = M.age(p); if (p.ret) return;
      var sh = M.share(p), avg = p.st.ap ? p.st.rt / p.st.ap : 0;
      if (a >= 28) { p.pot = Math.max(p.ovr, Math.min(p.pot, p.ovr + (a <= 29 ? 1 : 0))); return; }
      if (p.ya) return;
      // a season's minutes and performances move the ceiling by at most two points, always for a reason
      var expR = M.expRating(p), g = p.st.ap ? M.ownForm(p) : 0;
      if (sh >= 0.45 && g >= 0.25) p.pot += g >= 0.5 && a <= 23 ? 2 : 1;
      else if (sh < 0.12 && a >= 20 && avg < expR + 0.3) p.pot -= a >= 23 ? 2 : 1;
      else if (sh >= 0.3 && g < -0.25) p.pot -= 1;
      if (p.pot > 88) p.pot = Math.min(p.pot, 88 + Math.round((p.pot - 88) * 0.7));
      p.pot = M.clamp(p.pot, p.ovr, 95);
    });
  };

  // ---------- morale ----------
  M.moraleMonth = function () {
    var S = M.S, mo = M.date(S.d).getUTCMonth(); if (mo === 6 || mo === 7) return;
    M.countGames();
    Object.keys(S.c).forEach(function (cid) {
      var c = S.c[cid], tbl = c.lg && S.leagues[c.lg] ? S.leagues[c.lg].tbl[cid] : null, user = M.isUser(cid);
      var ppg = tbl && tbl[0] ? tbl[6] / (tbl[0] * 3) - 0.45 : 0, res = ppg * (ppg < 0 ? 5 : 8), unrest = 0;
      var keeper = c.sq.map(function (id) { return S.p[id]; }).filter(function (p) { return p && p.pos === "GK"; }).sort(function (a, b) { return b.st.mn - a.st.mn || b.ovr - a.ovr; })[0];
      c.sq.forEach(function (pid) {
        var p = S.p[pid]; if (!p || p.tid !== cid) return;
        var want = M.ROLE_MIN[p.role == null ? 2 : p.role], sh = M.playShare(p), hurt = p.inj > 0 || M.gamesFor(p) < 4, games = c._games || 0;
        if (p.pos === "GK" && p !== keeper) want = Math.min(want, 0.1);  // a second keeper knows he is the second keeper
        // a little less than he hoped for is part of football; only a clear shortage makes him unhappy, and the bigger it is the faster
        var gap = sh - want, w = [[hurt ? 0 : gap >= 0 ? Math.min(5, gap * 30) : -Math.min(8, Math.max(0, -gap - 0.07) * 24), gap >= -0.07 ? "he plays as much as he hoped" : "he expected to play more"], [res, res >= 0 ? "results are good" : "results are poor"]];
        if (p.ce <= S.y && mo <= 4) w.push([-2, "his contract is running out"]);
        if (p.role === 4 && sh > 0.05) w.push([2, "he is getting his first chances"]);
        // a role promised in contract talks is checked after ten matches: a broken promise costs his trust and unsettles the others
        if (user && p.prom && games - p.prom.g >= 10 && !hurt) {
          var since = (p.st.mn - p.prom.mn) / ((games - p.prom.g) * 90);
          if (since < 0.6 * M.ROLE_MIN[p.prom.r]) {
            w.push([-14, "you promised him a bigger role"]); unrest++;
            M.mail(p.n, "You promised me more", p.n + " was signed as " + M.ROLES[p.prom.r].toLowerCase() + " but has played only " + Math.round(since * 100) + "% of the minutes since then. He no longer trusts you, and the other players have noticed.");
          } else w.push([4, "you kept your promise about his role"]);
          delete p.prom;
        }
        var dm = 0, top = w[0]; w.forEach(function (x) { dm += x[0]; if (Math.abs(x[0]) > Math.abs(top[0])) top = x; });
        if (dm > 0) dm *= M.clamp((80 - p.mor) / 25, 0, 1);  // a content player does not get happier every month just by playing: without this every club drifts up to 95 by the spring
        p.mor = Math.round(M.clamp(p.mor + dm + (62 - p.mor) * 0.08, 5, 99)); if (user) p.mw = Math.abs(top[0]) >= 1.5 ? top[1] : "";
        if (p.mor < 26 && !p.req && M.age(p) >= 19 && p.role !== 4 && !p.own) {
          p.req = 1; p.tl = 1;
          if (user) { unrest++; M.mail(p.n, "Transfer request", p.n + " has asked to leave: " + (p.mw || "he is unhappy") + ". He has been added to the transfer list; clubs will now make offers."); }
        }
      });
      if (user && unrest) c.sq.forEach(function (pid) { var p = S.p[pid]; if (p) p.mor = Math.max(5, p.mor - 2 * Math.min(2, unrest)); });
    });
  };

  // ---------- contracts ----------
  M.contractReminder = function () {
    var S = M.S; if (!S.user) return;
    var c = S.c[S.user.tid], exp = c.sq.concat(c.lo || []).map(function (id) { return S.p[id]; }).filter(function (p) { return p && !p.pre && p.ce <= S.y && (p.tid === c.id ? !p.own : p.own === c.id); });
    if (exp.length) M.mail("Director of football", exp.length + " contract" + (exp.length > 1 ? "s" : "") + " end this summer", exp.map(function (p) { return p.n; }).join(", ") + ". Renew them in Office › Contracts, or they leave on a free transfer on 1 July. Other clubs can now agree pre-contracts with them.");
  };
  M.renewDemand = function (p, tid) {  // what a player asks for a new contract at club tid
    var S = M.S, c = S.c[tid], a = M.age(p), role = M.roleFor(p, c);
    var base = M.baseWage(p, tid), home = p.tid === tid || p.own === tid;
    // he does not want to earn less than now, unless his level no longer justifies it; a move costs a little extra
    var w = Math.max(base, Math.min(p.w * (home ? 1.03 : 1.1), base * 1.4)) * (p.mor < 40 ? 1.15 : 1) * (a <= 23 && p.pot - p.ovr > 6 ? 1.05 : 1);
    if (home && p.rn > S.d - 120) w = Math.min(w, p.w);  // he has just signed
    if (p.tid && !home) w *= 1 + M.clamp(0.3 - M.joinView(p, tid).score * 0.2, 0, 0.5);  // the less he likes the move, the more it takes
    var yrs = a >= 33 ? 1 : a >= 30 ? 2 : a <= 23 ? 4 : 3;
    return { w: M.roundWage(w), y: yrs, role: role };
  };
  // offer: {w, y, role}; returns {ok, msg, counter}
  M.contractAnswer = function (p, tid, o, tries) {
    var S = M.S, dem = M.renewDemand(p, tid), c = S.c[tid];
    if (p.tid === tid && p.mor < 18 && p.req) return { ok: false, end: true, msg: p.n + " has decided to leave and will not sign a new contract." };
    var need = dem.w, roleGap = (o.role == null ? dem.role : o.role) - dem.role;  // promising a bigger role (lower number) is worth money
    need *= 1 + roleGap * 0.06;
    if (Math.abs(o.y - dem.y) >= 2) need *= 1.06;
    if (o.y < 1 || o.y > 5) return { ok: false, msg: "Contracts run from one to five seasons." };
    if (o.w >= need * 0.97) return { ok: true, msg: p.n + " accepts the offer." };
    if (o.w >= need * 0.85 && M.chance(0.35)) return { ok: true, msg: p.n + " accepts the offer." };
    if (tries >= 2) return { ok: false, end: true, msg: p.n + "'s agent has ended the talks." };
    return { ok: false, counter: M.roundWage(need * (1 + 0.02 * tries)), msg: p.n + " wants " + M.money(M.roundWage(need)) + " a week." };
  };
  M.signContract = function (p, tid, o) {
    var S = M.S; if (p.tid === tid || p.own === tid) p.rn = S.d; p.w = o.w;
    // a contract signed in season y for n years ends at the end of season y+n-1 (signed before 1 July: counts from next season)
    var y = M.seasonOf(S.d); if (M.date(S.d).getUTCMonth() <= 5 && (p.tid === tid || p.own === tid)) y = y + 1;
    p.ce = y + o.y - 1;
    if (o.role != null) p.role = o.role;
    M.promise(p, tid, o.role);
    if (M.isUser(tid) && p.tid === tid && p.ovr >= M.clubLevel(tid) - 1) M.news(p.n + " signs a new contract at " + S.c[tid].n, p.n + " (" + M.age(p) + ", " + p.pos + ") stays until June " + (p.ce + 1) + ".", "transfers", [tid], { p: p.id, img: "contract", r: 48 });
    p.mor = Math.min(99, p.mor + 12); p.req = 0; p.tl = 0;
  };
  M.promise = function (p, tid, role) { var c = M.S.c[tid]; delete p.prom; if (M.isUser(tid) && role != null && role <= 2) p.prom = { r: role, g: (M.countGames(), c._games || 0), mn: p.st.mn }; };
  // AI clubs keep the players they need: stars early, squad players in the new year; players judge the club as well
  M.aiRenewals = function () {
    var S = M.S, t = M.date(S.d), mo = t.getUTCMonth(); if (mo === 5 || mo === 6 || mo === 7) return;
    Object.keys(S.c).forEach(function (cid, i) {
      if ((S.d + i) % 14 || M.isUser(cid)) return;  // every club looks at its contracts once in two weeks
      var c = S.c[cid], N = null, lvl = M.clubLevel(cid);
      M.squadOf(cid).filter(function (p) { return !p.own; }).concat((c.lo || []).map(function (id) { return S.p[id]; }).filter(function (p) { return p && p.own === cid; })).forEach(function (p) {
        var left = p.ce - S.y, a = M.age(p); if (p.pre || p.renewTried >= 2 || left > 1) return;
        N = N || M.needs(c); var g = N[M.PG[p.pos]], first = g.first.indexOf(p.id) >= 0;
        if (left === 1 && !(first && p.ovr >= lvl && a <= 30 || a <= 22 && p.pot >= lvl + 3)) return;           // two years left: only the best are renewed early
        if (left === 0 && mo >= 8 && !first && !(a <= 22 && p.pot >= lvl)) return;                             // the others wait until January
        var rank = 0; c.sq.forEach(function (id) { var o = S.p[id]; if (o && o.id !== p.id && M.PG[o.pos] === M.PG[p.pos] && o.ovr > p.ovr) rank++; });
        var want = first ? a <= 34 : a <= 22 ? p.pot >= lvl - 2 : rank < g.want && p.ovr >= lvl - 9 && a <= 33;
        if (!want) { p.renewTried = 2; return; }
        // ambition: a player who has outgrown his club would rather move on
        var out = p.ovr - lvl - (c.rep - 60) * 0.06 - (M.inEurope(cid) ? 1.5 : 0) + (p.mor < 45 ? 3 : 0) - (a >= 30 ? 2 : 0);
        if (out > 4 && M.hash(p.id + "r" + S.y) < 0.6) { p.renewTried = (p.renewTried || 0) + 1; if (left === 0 || a <= 28) p.tl = left === 1 ? 1 : p.tl; return; }
        var o = M.renewDemand(p, cid); if (M.wageBill(cid) - p.w + o.w > c.wb * 1.15 && !first) { p.renewTried = 2; return; }
        M.signContract(p, cid, o);
      });
    });
  };

  // ---------- transfers: execution ----------
  M.archiveStint = function (p) {  // closes the current season stint at p.tid
    var S = M.S, st = p.st;
    if (st.ap > 0 && p.tid) {
      p.car.push([S.y, p.tid, st.ap, st.g, st.a, Math.round(st.rt / st.ap * 100) / 100, st.mn, st.cs || 0]);
      M.clubRecord(p.tid, p, st.ap, st.g);
    }
    p.st = M.emptyStats(); p.mi = 0;
  };
  M.clubRecord = function (tid, p, ap, g) {
    var c = M.S.c[tid]; if (!c) return;
    var r = c.rec = c.rec || {};
    var x = r[p.id] || [p.n, 0, 0]; x[1] += ap; x[2] += g; r[p.id] = x;
    var ks = Object.keys(r); if (ks.length > 120) {
      ks.sort(function (a, b) { return (r[b][2] * 3 + r[b][1]) - (r[a][2] * 3 + r[a][1]); }).slice(100).forEach(function (k) { delete r[k]; });
    }
  };
  M.removeFromClub = function (p) {
    var S = M.S; var c = S.c[p.tid]; if (c) { var i = c.sq.indexOf(p.id); if (i >= 0) c.sq.splice(i, 1); c._lvlD = -1; c._nd = null; }
    if (M.S.user && S.user.tid === p.tid) M.dropFromLineup(p.id);
  };
  M.dropFromLineup = function (pid) {
    var U = M.S.user; if (!U) return;
    U.xi = (U.xi || []).map(function (id) { return id === pid ? null : id; });
    U.bench = (U.bench || []).filter(function (id) { return id !== pid; });
    ["pen", "fk", "ck", "cap"].forEach(function (k) { if (U.setp && U.setp[k] === pid) U.setp[k] = null; });
  };
  M.transfer = function (p, to, fee, o) {  // o: {w, y, loan: {until, pct, buy}, free}
    var S = M.S, from = p.tid, fc = S.c[from], tc = S.c[to];
    o = o || {};
    M.archiveStint(p);
    M.removeFromClub(p);
    if (fc && fee) { fc.bal += fee; fc.fin.tin += fee; fc.tb += fee * (M.isUser(from) ? 1 : 0.7); }
    if (p.so && fee && fc && p.so.to !== from) { var part = Math.round(fee * p.so.pct / 100), so = S.c[p.so.to]; if (so) { fc.bal -= part; fc.fin.tin -= part; so.bal += part; so.fin.tin += part; if (M.isUser(so.id)) M.mail("Director of football", "Our share of " + p.n, "We receive " + M.money(part) + ", " + p.so.pct + "% of his move to " + tc.n + "."); } delete p.so; }
    if (tc && fee) { tc.bal -= fee; tc.fin.tout += fee; tc.tb = Math.max(0, tc.tb - fee); }
    if (o.loan) {
      p.own = from; p.lu = o.loan.until; p.lw = o.loan.pct; if (o.loan.buy) p.lbf = o.loan.buy;
      fc.lo = fc.lo || []; fc.lo.push(p.id); tc.bor = (tc.bor || 0) + 1;
    } else { delete p.own; delete p.lu; delete p.lw; delete p.lbf; if (o.w) p.w = o.w; if (o.y) p.ce = M.seasonOf(S.d) + o.y - (M.date(S.d).getUTCMonth() <= 5 ? 0 : 1); }
    p.tid = to; tc.sq.push(p.id); tc._lvlD = -1; tc._nd = null; p.since = S.d; p.tl = 0; p.ll = 0; p.req = 0; p.renewTried = 0;
    p.role = o.role != null ? o.role : M.roleFor(p, tc); p.mor = Math.min(95, p.mor + 10); M.promise(p, to, o.role);
    var rec = { d: S.d, p: p.id, n: p.n, f: from || "", t: to, fee: fee || 0, k: o.loan ? (o.loan.buy ? "ltb" : "loan") : (o.free || !from ? "free" : "buy"), o: p.ovr, a: M.age(p), pos: p.pos };
    S.tr.log.unshift(rec); if (S.tr.log.length > 1500) S.tr.log.length = 1500;
    M.onTransfer && M.onTransfer(rec, p);
    return rec;
  };
  M.endLoan = function (p) {
    var S = M.S, own = S.c[p.own]; if (!own) { delete p.own; return; }
    if (S.c[p.tid]) S.c[p.tid].bor = Math.max(0, (S.c[p.tid].bor || 0) - 1);
    M.archiveStint(p); M.removeFromClub(p);
    own.lo = (own.lo || []).filter(function (id) { return id !== p.id; });
    p.tid = own.id; own.sq.push(p.id); own._lvlD = -1;
    delete p.own; delete p.lu; delete p.lw; delete p.lbf;
  };
  M.release = function (p, pay) {  // the club pays off part of the contract and the player becomes a free agent
    var S = M.S, c = S.c[p.tid];
    if (c && pay) { var left = Math.max(0, p.ce - S.y + 1) * p.w * 52 * 0.5; c.bal -= left; c.fin.wages += left; }
    M.archiveStint(p); M.removeFromClub(p);
    p.tid = ""; p.fa = S.d; p.role = 3; delete p.own;
  };

  // ---------- what a club needs: starting places, cover, age, contracts that end ----------
  M.PG = { GK: "GK", RB: "RB", LB: "LB", CB: "CB", CDM: "MID", CM: "MID", CAM: "MID", RW: "W", LW: "W", ST: "ST", RWB: "RB", LWB: "LB", RM: "W", LM: "W", CF: "ST" };
  M.PGN = { GK: "goalkeeper", RB: "right-back", LB: "left-back", CB: "centre-back", MID: "midfielder", W: "winger", ST: "striker" };
  M.PGP = { GK: ["GK"], RB: ["RB"], LB: ["LB"], CB: ["CB"], MID: ["CDM", "CM", "CAM"], W: ["RW", "LW"], ST: ["ST"] };
  M.needs = function (c) {  // per position group: {g, n starters, top: [ovr], first: ids of the starters, count, v: how badly it needs work, why}
    var S = M.S; if (c._nd && c._ndD > S.d - 7 && c._ndN === c.sq.length) return c._nd;
    var F = M.shape11(c.form || (c.style && c.style.form) || "4-3-3"), n = { GK: 0, RB: 0, LB: 0, CB: 0, MID: 0, W: 0, ST: 0 }, lvl = M.clubLevel(c.id), by = {}, out = {};
    F.forEach(function (s) { n[M.PG[s[0]]]++; }); ["W", "RB", "LB"].forEach(function (g) { if (!n[g]) n[g] = 1; });
    Object.keys(n).forEach(function (g) { by[g] = []; });
    c.sq.forEach(function (id) { var p = S.p[id]; if (p && p.tid === c.id) by[M.PG[p.pos]].push(p); });
    Object.keys(n).forEach(function (g) {
      var l = by[g].sort(function (a, b) { return b.ovr - a.ovr; }), k = n[g], top = l.slice(0, k), sum = 0, old = 0, leave = 0, want = g === "GK" ? 3 : g === "MID" ? k * 2 + 1 : k * 2;
      top.forEach(function (p) { sum += p.ovr; if (M.age(p) >= 32) old++; if (p.ce <= S.y || p.own) leave++; });
      var avg = (sum + (k - top.length) * (lvl - 10)) / k, gap = lvl - avg, cover = l.filter(function (p) { return p.ovr >= lvl - 8; }).length, dep = Math.max(0, want - cover) - (g === "GK" ? 0.8 : 0);
      out[g] = { g: g, n: k, avg: avg, first: top.map(function (p) { return p.id; }), last: top.length >= k ? top[k - 1].ovr : lvl - 10, second: l[k] ? l[k].ovr : 0, count: l.length, want: want,
        v: Math.max(0, gap) * 0.9 + dep * 1.5 + old * 1.3 / k + leave * 1.2 / k + (top.length < k ? 5 : 0), kind: gap >= 1.5 || top.length < k ? "starter" : dep >= 1 ? "cover" : old || leave ? "future" : gap > -1 ? "starter" : "none" };
    });
    c._nd = out; c._ndD = S.d; c._ndN = c.sq.length; return out;
  };
  M.styleFit = function (p, c) {  // how well a player suits the way a club plays (about -3 to +3)
    var st = c.style; if (!st || p.pos === "GK") return 0;
    var a = function (i) { return M.lvlAttr(p, i) - p.ovr; }, v = 0, att = M.GROUP[p.pos] === "ATT", def = M.GROUP[p.pos] === "DEF";
    if (st.press === 2) v += (a(5) + a(0)) * 0.2;
    if (st.tempo === 2) v += a(0) * (att ? 0.35 : 0.1) + (p.pos === "ST" ? a(5) * 0.15 : 0);
    if (st.tempo === 0) v += a(2) * 0.35;
    if (st.line === 2 && def) v += a(0) * 0.25;
    if (st.line === 0 && def) v += a(4) * 0.25;
    if (st.width === 2) v += (p.pos === "RB" || p.pos === "LB") ? a(2) * 0.3 : att ? a(3) * 0.2 : 0;
    return M.clamp(v, -3, 3);
  };
  M.inEurope = function (tid) { var S = M.S; return ["ucl", "uel", "uecl"].filter(function (k) { return S.comps[k] && S.comps[k].teams && S.comps[k].teams.indexOf(tid) >= 0; })[0] || ""; };
  M.rivals = function (a, b) {  // same league and close to each other in strength
    var S = M.S, x = S.c[a], y = S.c[b]; return !!(x && y && x.lg && x.lg === y.lg && Math.abs(x.rep - y.rep) <= 14 && Math.max(x.rep, y.rep) >= 60);
  };

  // ---------- the selling club's view ----------
  // asking price with its reasons; buyer is optional. `no` is set when the club will not sell at a normal price.
  M.priceView = function (p, buyer) {
    var S = M.S, c = S.c[p.tid], v = M.value(p), f = 1, why = [], no = "";
    if (!c) return { ask: 0, why: why, no: "" };
    var N = M.needs(c)[M.PG[p.pos]], lvl = M.clubLevel(c.id), i = N.first.indexOf(p.id), a = M.age(p), yrs = p.ce - S.y, other = i >= 0 ? N.second : 99, rep = other >= p.ovr - 4 && N.count > N.n, left = M.windowOpen() ? M.windowDaysLeft() : 60;
    if (i >= 0) { var k = M.clamp(0.16 + (p.ovr - lvl) * 0.035, 0.08, 0.45); f += k; why.push(p.ovr >= lvl + 3 ? "he is one of their best players" : "he starts for them"); }
    if (i >= 0 && !rep) { f += 0.14; why.push("they have nobody ready to replace him"); if (left <= 3) { f += 0.18; why.push("the window is about to close"); } }
    var up = 0; if (i >= 0) c.sq.forEach(function (id) { var o = S.p[id]; if (o && o !== p && o.tid === c.id && o.ovr > p.ovr) up++; });
    var star = i >= 0 && up < 4 && p.ovr >= lvl - 1, rich = c.rep >= 74 || c.bal > 3e7 + 3 * v, want = !p.tl && !p.req && p.mor >= 28;
    if (star && want && yrs >= 1) { f += 0.3 + (yrs >= 2 ? 0.2 : 0) + (rich ? 0.2 : 0); why.unshift(rich ? "they do not need to sell one of their best players" : "he is one of the players they build on"); if (why[1] === "he is one of their best players") why.splice(1, 1); }
    else if (i >= 0 && want && yrs >= 1) { f += 0.12 + (yrs >= 2 ? 0.1 : 0) + (rich ? 0.2 : 0); if (rich) why.push("they do not need the money"); }
    else if (i < 0 && want && rich && yrs >= 1 && p.ovr >= 82) { f += 0.32; why.push("they are in no hurry to sell a player this good"); }
    if (yrs >= 3) { f += 0.12; why.push("his contract runs until " + (p.ce + 1)); } else if (yrs <= 0) { f -= 0.22; why.push("his contract ends this season"); } else if (yrs === 1) f -= 0.05;
    if (p.tl) { f -= 0.15; why.push("he is on the transfer list"); } else if (p.req || p.mor < 28) { f -= 0.1; why.push("he wants to leave"); }
    if (a >= 29 && rep) { f -= 0.08; why.push("they would like to sell while he still has value"); }
    if (c.bal < 0) { f -= 0.12; why.push("they need the money"); }
    if (p.since > S.d - 200 && p.since > 0 && !p.gen && !M.isUser(p.tid)) { f += 0.25; why.push("he has only just joined them"); }
    if (buyer && M.rivals(p.tid, buyer)) { f += 0.2; why.push("they do not want to strengthen a rival"); }
    if (buyer && S.c[buyer] && S.c[buyer].bal > 25 * v && i >= 0) f += 0.06;
    if (i >= 0 && !p.tl && !p.req) {
      if (star && yrs >= 1 && buyer && M.rivals(p.tid, buyer)) no = "they will not sell one of their best players to a rival";
      else if (star && yrs >= 2 && rich && c.bal >= 0 && M.hash(p.id + "nfs" + S.y) < 0.65) no = "he is not for sale this season";
      else if (!rep && left <= 2) no = "it is too late in the window to find a replacement";
      else if ((c.out3 || 0) >= 3) no = "they have already sold three first-team players in this window";
      else if (c.sq.length <= 18) no = "their squad is too small to lose him";
    }
    // a starter never costs less than most of what a slightly weaker replacement in his best years would cost them
    var ask = v * Math.min(f, left <= 3 ? 1.95 : 1.75); if (i >= 0 && want && a >= 29) ask = Math.max(ask, 19500 * Math.exp(0.2 * (p.ovr - 4 - 45)) * (yrs <= 0 ? 0.25 : a >= 33 ? 0.45 : 0.6));
    return { ask: M.roundFee(ask), v: v, f: f, why: why, no: no, first: i >= 0, rep: rep };
  };
  M.askPrice = function (p, buyer) { return M.priceView(p, buyer).ask; };
  M.windowDaysLeft = function () { var S = M.S, t = M.date(S.d), mo = t.getUTCMonth(), y = t.getUTCFullYear(); return (mo >= 6 ? M.dayOf(y, 8, 1) : M.dayOf(y, 1, 1)) - S.d; };

  // ---------- the player's view of a move: playing time, level, Europe, wages, how he feels now ----------
  M.joinView = function (p, to, offer) {
    var S = M.S, fc = S.c[p.tid], tc = S.c[to], a = M.age(p), why = [], bad = [];
    if (!tc) return { ok: false, score: -9, why: [], bad: ["the club does not exist"] };
    var N = M.needs(tc)[M.PG[p.pos]], plays = p.ovr >= N.last, s = 0;
    if (!fc) {
      var wait = Math.max(0, S.d - (p.fa || S.d)), lim = p.ovr <= 72 ? 10 + (p.ovr - 60) * 0.9 : 20.8 + (p.ovr - 72) * 3.4;
      lim -= wait * (p.ovr > 76 ? 0.22 : 0.12) + (a >= 34 ? 20 : a >= 31 ? 12 : 0);
      s = (tc.rep - lim) * 0.1; if (s < 0) bad.push(tc.n + " are not at his level" + (p.ovr > 76 && wait < 60 ? ", and he waits for a bigger club" : "")); else why.push("he is without a club");
      return { ok: s >= 0, score: s, why: why, bad: bad };
    }
    var gap = tc.rep - fc.rep, was = M.needs(fc)[M.PG[p.pos]].first.indexOf(p.id) >= 0, eu = M.inEurope(to), eu0 = M.inEurope(p.tid);
    var top = fc.rep >= 76 && was; s += gap * (a >= 31 ? 0.07 : 0.1) * (top && gap > 0 ? 0.45 : 1); if (gap >= (top ? 12 : 6)) why.push(tc.n + " are a bigger club"); else if (gap <= -8) bad.push(tc.n + " are a step down from " + fc.n);
    if (plays && !was) { s += 1.1; why.push("he would play every week"); } else if (!plays && was) { s -= 1; bad.push("he would lose his place in the team"); }
    if (eu && !eu0) { s += 0.6; why.push("he can play in the " + M.EURO[eu]); } else if (!eu && eu0) { s -= 0.6; bad.push(tc.n + " are not in Europe"); }
    var self = M.hash(p.id + "loyal"), rival = M.rivals(p.tid, to); s -= (self - 0.5) * 1.4;  // some are loyal, some always look for the next step
    if (was && !p.req && p.mor >= 45) {
      if (gap < (top ? 14 : 6)) { s -= 0.7; bad.push("he sees no reason to leave " + fc.n); }
      if (self > 0.75) { s -= 0.3; bad.push("he feels at home at " + fc.n); }
      if (a >= 32) { s -= 0.6; bad.push("at " + a + " he does not want to start again somewhere else"); }
      if (rival) { s -= 1.1; bad.push(tc.n + " are a rival of " + fc.n); }
    }
    if (p.req || p.mor < 30) { s += 1.6; why.push("he wants to leave " + fc.n); } else if (p.mor > 80 && was) { s -= 0.3; bad.push("he is happy at " + fc.n); }
    if (offer && offer.w) { var x = offer.w / Math.max(500, p.w) - 1; s += M.clamp(x * 1.2, -1.5, 1.2); if (x > 0.3) why.push("the wages are much better"); else if (x < -0.05) bad.push("he would earn less"); }
    else if (!offer) {  // before any talks he looks at what the other club would normally pay him
      var y = M.baseWage(p, to) / Math.max(500, p.w) - 1, lg = S.leagues[tc.lg]; s += M.clamp(y * 0.4, -0.5, 0.45) * (top ? 0.4 : 1);  // money alone does not move a star who plays every week at a top club
      if (y > 0.3) why.push(lg && tc.lg !== fc.lg && M.leaguePay(tc) > M.leaguePay(fc) ? M.the(lg.name) + " pays better" : "the wages are better"); else if (y < -0.3) bad.push("he would earn less");
    }
    return { ok: s >= -0.75, score: s, why: why, bad: bad };
  };
  M.willingToJoin = function (p, to) { return M.joinView(p, to).ok; };

  // ---------- AI transfer market ----------
  M.NEED = { GK: 3, DEF: 8, MID: 7, ATT: 6 };
  M.buildIndex = function (now) {  // every player by position, best first; refreshed weekly (checked again when used)
    var S = M.S; if (!now && S._idxD != null && S._idxD > S.d - 7 && S._idxD <= S.d) return; S._idxD = S.d;
    var I = S._byPos = {}; M.POS.forEach(function (k) { I[k] = []; }); S._fa = [];
    Object.keys(S.p).forEach(function (id) { var p = S.p[id]; if (p.ret || p.ya) return; if (!p.tid) S._fa.push(p.id); else I[p.pos].push(p); });
    M.POS.forEach(function (k) { I[k].sort(function (a, b) { return b.ovr - a.ovr; }); });
  };
  function from(l, o) { var a = 0, b = l.length; while (a < b) { var m = (a + b) >> 1; if (l[m].ovr > o) a = m + 1; else b = m; } return a; }  // first index with ovr <= o
  M.aiTransferDay = function () {
    var S = M.S, ids = Object.keys(S.c), summer = M.date(S.d).getUTCMonth() >= 6, left = M.windowDaysLeft();
    M.buildIndex();
    var day = M.date(S.d); if (day.getUTCDate() === 1 && (day.getUTCMonth() === 6 || day.getUTCMonth() === 0)) ids.forEach(function (id) { S.c[id].out3 = 0; S.c[id].in3 = 0; });
    var pr = (summer ? 0.055 : 0.03) * (left <= 2 ? 2.5 : left <= 7 ? 1.5 : 1);
    ids.forEach(function (cid, i) {
      if (M.isUser(cid)) return;
      var c = S.c[cid];
      if ((S.d + i) % 7 === 0) M.aiReview(c);
      if (c.lose && c.lose.length) { if (M.chance(0.3)) { var g = c.lose[0]; if (M.aiTryBuy(c, g) || M.chance(0.15)) c.lose.shift(); } }  // someone was sold: find his replacement first
      else if (M.chance(pr * (c.sq.length < 20 ? 4 : c.sq.length < 23 ? 2 : 1))) M.aiTryBuy(c);
    });
    M.aiFreeStars(0.3); M.aiFreeAgents(); M.aiStars();
  };
  // good players without a club: the best clubs that would really use them choose first
  M.aiFreeStars = function (chance) {
    var S = M.S, L = Object.keys(S.p).map(function (id) { return S.p[id]; }).filter(function (p) { return !p.tid && !p.ya && !p.ret && !p.pre && p.ovr >= 74 && p.fa != null; }).sort(function (a, b) { return b.ovr - a.ovr; }); if (!L.length) return;
    var clubs = Object.keys(S.c).filter(function (id) { return !M.isUser(id); });
    L.slice(0, 60).forEach(function (p) {
      if (!M.chance(chance)) return; var g = M.PG[p.pos], best = null, bv = -1e9;
      clubs.forEach(function (id) {
        var c = S.c[id]; if (c.sq.length >= 28 || Math.abs(M.clubLevel(id) - p.ovr) > 9) return; var N = M.needs(c)[g]; if (p.ovr < N.last - 1 && !(N.count < N.want && p.ovr >= N.second)) return;
        if (!M.joinView(p, id).ok) return; var v = c.rep + N.v * 2 + (p.ovr >= N.last ? 5 : 0) + M.rnd() * 14; if (v > bv) { var w = M.renewDemand(p, id).w; if (M.wageBill(id) + w <= c.wb * 1.12) { bv = v; best = [id, w]; } }
      });
      if (!best) return; var dem = M.renewDemand(p, best[0]); M.transfer(p, best[0], 0, { w: dem.w, y: Math.min(dem.y, M.age(p) <= 26 ? 4 : 2), free: true }); delete p.fa; if (S._fa && S._fa.indexOf(p.id) >= 0) S._fa.splice(S._fa.indexOf(p.id), 1);
    });
  };
  // once a week the big clubs look at who has outgrown his club: a world-class player does not stay where he is far too good
  M.aiStars = function () {
    var S = M.S; if (S.d % 7 !== 2 && M.windowDaysLeft() > 6) return; var L = [], big = Object.keys(S.c).filter(function (id) { return !M.isUser(id) && !S.c[id].guest && S.c[id].rep >= 66; });
    M.POS.forEach(function (k) { var l = S._byPos[k]; for (var i = 0; i < l.length && l[i].ovr >= 82; i++) { var p = l[i]; if (S.p[p.id] === p && p.tid && !M.isUser(p.tid) && !p.own && !p.pre && !(p.since > S.d - 300 && p.since > 0) && M.age(p) <= 31 && p.ovr >= M.clubLevel(p.tid) + 4) L.push(p); } });
    L.sort(function (a, b) { return b.ovr - a.ovr; }).slice(0, 40).forEach(function (p) {
      if (!M.chance(0.3 + (p.ovr - 82) * 0.03)) return; var old = S.c[p.tid], g = M.PG[p.pos], best = null, bv = -1e9; if ((old.out3 || 0) >= 3) return;
      big.forEach(function (id) {
        var c = S.c[id]; if (id === p.tid || c.rep < old.rep + 4 || M.clubLevel(id) < M.clubLevel(p.tid) + 2 || c.sq.length >= 29 || (c.in3 || 0) >= 7 || p.ex === id) return; var N = M.needs(c)[g]; if (p.ovr < N.last) return;
        var pv = M.priceView(p, id), ask = M.roundFee(pv.ask * (pv.no ? 1.12 : 1)); if (/rival/.test(pv.no) || ask > Math.min(c.tb * 1.1, c.bal)) return; if (!M.joinView(p, id).ok) return;
        var v = c.rep * 0.8 + (p.ovr - N.last) * 3 + N.v * 1.5 + M.rnd() * 16; if (v > bv) { var w = M.renewDemand(p, id).w; if (M.wageBill(id) + w <= c.wb * 1.15) { bv = v; best = [id, ask, w]; } }
      });
      if (!best) return; var dem = M.renewDemand(p, best[0]); if (M.needs(old)[g].first.indexOf(p.id) >= 0) { old.out3 = (old.out3 || 0) + 1; old.lose = (old.lose || []).filter(function (x) { return x !== g; }).concat([g]).slice(-3); }
      p.ex = old.id; S.c[best[0]].in3 = (S.c[best[0]].in3 || 0) + 1; M.transfer(p, best[0], best[1], { w: dem.w, y: dem.y });
    });
  };
  // from January clubs talk to players whose contract ends in the summer, yours as well
  M.aiPre = function () {
    var S = M.S, t = M.date(S.d), mo = t.getUTCMonth(); if (mo > 4 || S.d % 7 !== 5) return; var clubs = Object.keys(S.c).filter(function (id) { return !M.isUser(id) && !S.c[id].guest; });
    Object.keys(S.p).forEach(function (id) {
      var p = S.p[id]; if (!p.tid || p.ce !== S.y || p.own || p.pre || p.ya || p.retNext || p.ovr < 70 || M.age(p) > 33) return; var mine = M.isUser(p.tid), old = S.c[p.tid];
      if (mine ? mo < 1 || p.role === 4 && p.pot < 80 : (p.renewTried || 0) < 1) return; if (!M.chance(mine ? 0.045 + (p.mor < 45 ? 0.05 : 0) : 0.09)) return;
      var g = M.PG[p.pos], best = null, bv = -1e9;
      for (var i = 0; i < 60; i++) { var c = S.c[clubs[Math.floor(M.rnd() * clubs.length)]]; if (c.id === p.tid || c.sq.length >= 29 || Math.abs(M.clubLevel(c.id) - p.ovr) > 7) continue; var N = M.needs(c)[g]; if (p.ovr < N.last - 1 || !M.joinView(p, c.id).ok) continue; var v = c.rep + N.v * 2 + M.rnd() * 12; if (v > bv && M.wageBill(c.id) + M.renewDemand(p, c.id).w <= c.wb * 1.1) { bv = v; best = c; } }
      if (!best) return; var dem = M.renewDemand(p, best.id); p.pre = { to: best.id, w: dem.w, y: dem.y };
      if (mine) M.mail("Director of football", p.n + " leaves in the summer", p.n + " has agreed to join " + best.n + " when his contract ends on 30 June. He keeps playing for us until then.", { k: "sq" });
      if (mine || p.ovr >= 82) M.news(p.n + " agrees to join " + best.n, p.n + " will move from " + old.n + " on a free transfer when his contract ends on 30 June.", "transfers", [best.id, old.id], { p: p.id, img: "contract", r: mine ? 60 : 46 });
    });
  };
  // once a week: who is surplus, who should go on loan, who is worth more as a sale now than next year
  M.aiReview = function (c) {
    var S = M.S, N = M.needs(c), lvl = M.clubLevel(c.id), ps = M.squadOf(c.id).sort(function (a, b) { return a.ovr - b.ovr; }), loans = 0, over = M.wageBill(c.id) > c.wb * 1.25;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i], g = N[M.PG[p.pos]], a = M.age(p), first = g.first.indexOf(p.id) >= 0;
      if (p.own || first) { if (first && !p.own && a >= 29 && a <= 31 && g.second >= p.ovr - 2 && M.value(p) > 4e6 && g.count > g.n && !p.tl) p.tl = 1; continue; }  // sell while he still has value, the successor is here
      var rank = 0; for (var j = 0; j < ps.length; j++) if (M.PG[ps[j].pos] === M.PG[p.pos] && ps[j].ovr > p.ovr) rank++;
      if (a <= 22 && a >= 18 && p.pot >= lvl - 3 && rank >= g.n && p.pot > p.ovr + 1 && loans < 3 && c.sq.length > 22 && (c.lo || []).length < 7 && !(p.since > S.d - 60)) {
        var d = M.pickLoanClub(p, c); if (d) { loans++; M.transfer(p, d, 0, { loan: { until: M.seasonStart(S.y + 1) - 1, pct: 50 } }); continue; }
      }
      p.tl = (rank >= g.want || p.ovr < lvl - 9 && a >= 23 || over && rank >= g.n && a >= 24) && c.sq.length > 21 ? 1 : p.req ? 1 : 0;
      if (c.sq.length > 27 && g.count > g.want && (a >= 32 || p.ovr < lvl - 8 && p.pot < lvl - 2)) { M.release(p, true); g.count--; }
    }
    if (N.GK.count > 4) { var k = ps.filter(function (p) { return p.pos === "GK" && !p.own && p.tid === c.id; }); if (k.length > 4) M.release(k[0], true); }  // no club keeps five goalkeepers
    if (c.sq.length > 30) M.aiTrim(c);
  };
  M.aiTrim = function (c) {
    var S = M.S, N = M.needs(c), ps = M.squadOf(c.id).filter(function (p) { return !p.own; }).sort(function (a, b) { return Math.max(a.ovr, M.age(a) <= 22 ? a.pot - 3 : 0) - Math.max(b.ovr, M.age(b) <= 22 ? b.pot - 3 : 0); });
    for (var i = 0; i < ps.length && c.sq.length > 28; i++) { var g = N[M.PG[ps[i].pos]]; if (g.first.indexOf(ps[i].id) >= 0 || g.count <= g.n + 1) continue; g.count--; M.release(ps[i], true); }
  };
  M.pickLoanClub = function (p, from) {  // a smaller club where he would really play
    var S = M.S, best = null, bv = 0, ids = S._loanIds && S._loanIds.y === S.y ? S._loanIds.l : (S._loanIds = { y: S.y, l: Object.keys(S.c).filter(function (id) { return !S.c[id].guest; }) }).l;
    for (var t = 0; t < 70; t++) {
      var id = ids[Math.floor(M.rnd() * ids.length)], c = S.c[id];
      if (id === from.id || M.isUser(id) || c.rep > from.rep - 3 || c.sq.length >= 27 || (c.bor || 0) >= 4) continue;
      var g = M.needs(c)[M.PG[p.pos]]; if (p.ovr < g.last - 1 || p.ovr > M.clubLevel(id) + 7 || g.count > g.want + 1) continue;
      var v = 5 + c.rep * 0.05 + (p.ovr >= g.last ? 2 : 0) + g.v * 0.3 + (c.cc === from.cc ? 1.5 : 0); if (v > bv) { bv = v; best = id; }
    }
    return best;
  };
  M.aiTryBuy = function (c, group) {
    var S = M.S, lvl = M.clubLevel(c.id), N = M.needs(c), need = null, bv = 0;
    if (c.sq.length >= 29) return false;
    if (group && N[group]) need = N[group];
    else Object.keys(N).forEach(function (g) { var v = N[g].v * (0.75 + M.rnd() * 0.5); if (N[g].count < N[g].want + 2 && v > bv) { bv = v; need = N[g]; } });
    if (!need || (!group && (bv < 1.6 || (c.in3 || 0) >= 7))) return false;
    var kind = need.kind, budget = Math.max(0, c.tb) * (group ? 1 : kind === "cover" ? 0.35 : kind === "future" ? 0.5 : 0.85), lo, hi, bill = c._bill && c._billD > S.d - 30 ? c._bill : (c._billD = S.d, c._bill = M.wageBill(c.id));
    if (group || kind === "starter") { lo = Math.max(need.last + 1, lvl - 4); hi = lvl + 8; } else if (kind === "cover") { lo = lvl - 7; hi = lvl + 1; } else { lo = lvl - 8; hi = lvl + 4; }
    var pool = [], ks = M.PGP[need.g], cand = null, cv = -1e9, ask = 0;
    for (var t = 0; t < 45; t++) {
      var l = S._byPos[ks[t % ks.length]], i0 = from(l, hi), i1 = from(l, lo - 1); if (i1 <= i0) continue;
      var p = l[i0 + Math.floor(M.rnd() * (i1 - i0))]; if (!p || S.p[p.id] !== p || p.tid === c.id || !p.tid || p.own || p.pre || pool.indexOf(p) >= 0) continue;
      pool.push(p);
      var a = M.age(p), sc = S.c[p.tid], v0 = M.value(p); if (!sc || v0 * 0.75 > budget || p.since > S.d - 150 && p.since > 0) continue;
      if (kind === "future" && (a > 25 || p.pot < lvl)) continue;
      if (a > 32 || a > 30 && p.ovr < need.last + 2 || p.inj > 45) continue;
      if (p.ex === c.id) continue;                                                              // no buying back a player just sold
      if (!M.joinView(p, c.id).ok) continue;
      var pv = M.priceView(p, c.id); if (pv.no || pv.ask > budget) continue;
      var w = M.renewDemand(p, c.id).w; if (bill + w > c.wb * 1.08) continue;
      var v = (Math.max(p.ovr, a <= 22 ? p.ovr + (p.pot - p.ovr) * 0.25 : 0) - need.last) * 1.6 + (a <= 23 ? (p.pot - p.ovr) * 0.45 : 0) - (a >= 29 ? (a - 28) * 0.9 : 0) + M.styleFit(p, c) - pv.ask / Math.max(1, c.tb) * 6 + (pv.f < 1 ? 1.5 : 0) + (p.tl ? 1.2 : 0);
      if (kind === "cover") v -= Math.max(0, p.ovr - lvl) * 1.5;
      if (v > cv) { cv = v; cand = p; ask = pv.ask; }
    }
    if (!cand || cv < -1) return false;
    if (M.isUser(cand.tid)) { M.aiOfferToUser(c, cand, need, ask, budget); return true; }
    var dem = M.renewDemand(cand, c.id), old = S.c[cand.tid], first = M.needs(old)[M.PG[cand.pos]].first.indexOf(cand.id) >= 0;
    if (first) { old.out3 = (old.out3 || 0) + 1; old.lose = (old.lose || []).filter(function (g) { return g !== M.PG[cand.pos]; }).concat([M.PG[cand.pos]]).slice(-3); }
    cand.ex = old.id; c.in3 = (c.in3 || 0) + 1; c._bill += dem.w;
    M.transfer(cand, c.id, ask, { w: dem.w, y: dem.y });
    return true;
  };
  M.aiFreeAgents = function () {
    var S = M.S; M.buildIndex();
    if (!S._fa.length) return;
    Object.keys(S.c).forEach(function (cid) {
      if (M.isUser(cid)) return;
      var c = S.c[cid]; if (c.sq.length >= 24) return;
      if (!M.chance(c.sq.length < 19 ? 0.6 : 0.08)) return;
      var lvl = M.clubLevel(cid), N = M.needs(c), need = null, bv = 0.8;
      Object.keys(N).forEach(function (g) { if (N[g].count < N[g].want && N[g].v > bv) { bv = N[g].v; need = N[g]; } });
      if (!need) return;
      var pick = null, pv = -1e9, room = c.wb * 1.1 - M.wageBill(cid);
      S._fa.forEach(function (id) { var p = S.p[id]; if (!p || p.tid || p.pre || M.PG[p.pos] !== need.g || p.ovr < lvl - 9) return; var v = Math.min(p.ovr, lvl + 3) - lvl - (M.age(p) > 31 ? 2 : 0) + (M.age(p) <= 22 ? (p.pot - p.ovr) * 0.3 : 0); if (v > pv && M.willingToJoin(p, cid) && M.renewDemand(p, cid).w <= Math.max(room, c.wb * 0.03)) { pv = v; pick = p; } });
      if (!pick) return;
      var dem = M.renewDemand(pick, cid);
      M.transfer(pick, cid, 0, { w: dem.w, y: Math.min(dem.y, M.age(pick) <= 24 ? 3 : 2), free: true });
      S._fa.splice(S._fa.indexOf(pick.id), 1); delete pick.fa;
    });
  };

  // a club left with too few players, or nobody in a position, promotes youth players (the user gets a message)
  M.topUpSquads = function () {
    var S = M.S;
    Object.keys(S.c).forEach(function (cid) {
      var c = S.c[cid], n = M.squadOf(cid).length;
      if (M.isUser(cid)) {
        if (n >= 16) return;
        var got = [];
        while (c.sq.length < 16) { var q = M.genSquadPlayer(c, { pos: M.thinPos(c), age: M.ri(17, 19), youth: 1 }); q.role = 4; got.push(q.n); }
        M.mail("Academy director", "Youth players called up", "With so few senior players left, " + got.join(" and ") + " have been promoted from the academy.");
        return;
      }
      if (S.d % 28 === 3 || n < 20) M.fillGaps(c, true);
      while (c.sq.length < 20) { var p = M.genSquadPlayer(c, { pos: M.thinPos(c), age: M.ri(17, 19), youth: 1 }); p.role = 4; }
    });
  };
  // the world keeps its shape: once a year the ratings are compared with the spread the game started with. When there are
  // more very good players than then, growth near the top slows down (S.top); everyone outside the user's club also drifts
  // a little towards the rating his place in the world ranking had (p.dr, points a year).
  M.rerate = function () {
    var S = M.S, R0 = S.ref; if (!R0 || !R0.q) return;
    var ps = Object.keys(S.p).map(function (id) { return S.p[id]; }).filter(function (p) { return p.tid && !p.ya && !p.ret; });
    ps.sort(function (a, b) { return b.ovr - a.ovr || b.dv - a.dv; });
    var n = ps.length, q = R0.q, cnt = function (o) { var k = 0; while (k < n && ps[k].ovr >= o) k++; return k / (R0.n || n); }, ref = function (o) { var k = 0; while (k < q.length && q[k] >= o) k++; return k / q.length; };
    S.top = [M.clamp(Math.pow(ref(80) / Math.max(0.0001, cnt(80)), 5), 0.2, 1.2), M.clamp(Math.pow(ref(85) / Math.max(0.0001, cnt(85)), 3), 0.3, 1.2), M.clamp(Math.pow(ref(88) / Math.max(0.0001, cnt(88)), 2), 0.4, 4)].map(function (x) { return Math.round(x * 100) / 100; });
    ps.forEach(function (p, i) {
      var f = Math.min(1, i / Math.max(n, R0.n || n)) * (q.length - 1), lo = Math.floor(f), t = q[lo] + (q[Math.min(q.length - 1, lo + 1)] - q[lo]) * (f - lo);
      p.dr = Math.round(M.clamp((t - p.ovr) * 0.3, -0.7, 0.7) * 100) / 100;
    });
  };

  // ---------- offers involving the user ----------
  // every club knows what you paid last month: for 200 days nobody pays much more than that for a new signing
  M.freshCap = function (p) {
    var S = M.S; if (!M.isUser(p.tid) || !(p.since > S.d - 200) || p.since <= 0) return 1e12;
    for (var i = 0, l = S.tr.log; i < l.length && l[i].d >= p.since; i++) if (l[i].p === p.id && l[i].t === p.tid) return l[i].k === "loan" ? 1e12 : l[i].fee > 0 ? l[i].fee * 1.12 : M.value(p) * 0.4;
    return 1e12;
  };
  M.aiOfferToUser = function (c, p, need, ask, budget) {  // a bid with a reason: what they need, what they think he is worth
    var S = M.S;
    if (S.tr.offers.some(function (o) { return o.pid === p.id && o.dir === "in" && (o.st === "open" || o.st === "waiting" || o.st === "agreed" || o.d > S.d - 25); })) return;
    if (p.nb) return;  // the user blocked offers for him
    if (!M.windowOpen()) return;
    if (!p.tl && S.tr.lastBid != null && S.d - S.tr.lastBid < 4) return;  // at most one unsolicited bid every few days
    var v = M.value(p), urgent = need && need.v >= 5 || M.windowDaysLeft() <= 3, max = M.roundFee(Math.min(budget, ask * (urgent ? 1.12 : 1.02))), fee = M.roundFee(Math.max(v * (p.tl ? 0.78 : 0.95), max * (urgent ? 0.9 : 0.82)));
    var cap = M.freshCap(p); if (max > cap) { max = M.roundFee(cap); fee = Math.min(fee, M.roundFee(cap * (urgent ? 0.95 : 0.88))); }
    if (p.tl) max = Math.max(max, Math.min(M.roundFee(v * 0.85), M.roundFee(budget), M.roundFee(cap))); fee = Math.min(fee, M.roundFee(max * 0.9));  // always a little room to negotiate
    if (fee > max) fee = max; if (fee < Math.min(v * 0.6, cap * 0.8) || fee <= 0) return;
    S.tr.lastBid = S.d;
    var why = !need ? "" : need.kind === "starter" ? "They need a " + M.PGN[need.g] + " who can start." : need.kind === "cover" ? "They need another " + M.PGN[need.g] + "." : "They are looking for a " + M.PGN[need.g] + " for the coming years.";
    var o = { id: S.tr.seq++, dir: "in", pid: p.id, buyer: c.id, fee: fee, max: Math.max(fee, max), st: "open", d: S.d, exp: S.d + 5, why: why };
    S.tr.offers.push(o);
    M.mail(c.n, "Offer for " + p.n, c.n + " offer " + M.money(fee) + " for " + p.n + ". " + why + (why ? " " : "") + "Your scouts value him at " + M.money(v) + ". The offer stays open for five days.", { k: "bid", o: o.id });
  };
  M.answerBid = function (oid, ans, counter) {  // user's answer to an AI bid: accept | reject | counter
    var S = M.S, o = S.tr.offers.filter(function (x) { return x.id === oid; })[0];
    if (!o || o.st !== "open") return { msg: "This offer is no longer open." };
    var p = S.p[o.pid], c = S.c[o.buyer];
    if (!p || p.tid !== S.user.tid) { o.st = "void"; return { msg: "This offer is no longer open." }; }
    if (!M.windowOpen()) { o.st = "void"; return { msg: "The transfer window has closed." }; }
    if (ans === "reject") { o.st = "rejected"; return { msg: "You rejected the offer." }; }
    if (ans === "counter") {
      if (counter <= o.max) { o.fee = M.roundFee(counter); ans = "accept"; }
      else if (counter <= o.max * 1.06 && M.windowDaysLeft() <= 5) { o.fee = M.roundFee(counter); ans = "accept"; }
      else { o.st = "rejected"; return { msg: c.n + " will not pay " + M.money(counter) + " and have withdrawn." }; }
    }
    var jv = M.joinView(p, c.id); if (!jv.ok && !p.req) { o.st = "void"; o.no = p.n + " does not want to join " + c.n + (jv.bad.length ? ": " + jv.bad.join(", ") : "") + "."; return { msg: o.no }; }
    o.st = "done";
    var dem = M.renewDemand(p, c.id);
    var N = M.needs(S.c[S.user.tid])[M.PG[p.pos]], key = N.first.indexOf(p.id) >= 0 && p.ovr >= M.clubLevel(S.user.tid) + 1;
    p.ex = S.user.tid; M.transfer(p, c.id, o.fee, { w: dem.w, y: dem.y });
    if (key) M.mood(-2, "you sold " + p.n);  // the dressing room feels the loss of a key player
    return { ok: 1, msg: p.n + " joins " + c.n + " for " + M.money(o.fee) + "." };
  };
  // offers for the user's players, with the talks so far. The most a club would pay is never shown.
  M.offers = function () {
    var S = M.S; if (!S.user) return [];
    return S.tr.offers.filter(function (o) { return (o.dir === "in" || o.dir === "loanin") && (o.st === "open" || o.st === "waiting" || o.st === "agreed") && S.p[o.pid] && S.p[o.pid].tid === S.user.tid; }).map(function (o) {
      return { id: o.id, pid: o.pid, from: o.buyer, kind: o.dir === "in" ? "buy" : "loan", fee: o.dir === "in" ? o.fee : 0, pct: o.pct || 0, sell: o.sell || 0, asked: o.ask || 0, until: o.exp, state: o.st, why: o.why || "", value: M.value(S.p[o.pid]), log: (o.log || [{ d: o.d, who: "them", t: M.offerText(o) }]).slice() };
    });
  };
  M.offerText = function (o) { return o.dir === "loanin" ? "They want him on loan and pay " + o.pct + "% of his wages." : M.money(o.fee) + (o.sell ? " and " + o.sell + "% of a later sale" : "") + "."; };
  function findOffer(id) { return M.S.tr.offers.filter(function (x) { return x.id === id; })[0]; }
  function say(o, who, t) { o.log = o.log || [{ d: o.d, who: "them", t: M.offerText(o) }]; o.log.push({ d: M.S.d, who: who, t: t }); }
  M.counterOffer = function (id, fee, x) {  // ask for another fee (or, for a loan, another share of the wages); they answer in a day or two
    var S = M.S, o = findOffer(id); if (!o || o.st !== "open" && o.st !== "agreed") return { msg: "This offer is no longer open." };
    if (!M.windowOpen()) return { msg: M.market().text }; if (!S.p[o.pid] || S.p[o.pid].tid !== S.user.tid) { o.st = "void"; return { msg: "This offer is no longer open." }; }
    fee = o.dir === "loanin" ? M.clamp(Math.round(fee), 0, 100) : M.roundFee(Math.max(0, fee || 0)); var sell = o.dir === "in" && x && x.sell ? M.clamp(Math.round(x.sell), 0, 30) : 0;
    if (o.dir === "in" && fee < o.fee && !sell) return { msg: "That is less than they already offer." };
    o.st = "waiting"; o.ask = fee; o.sellAsk = sell; o.due = S.d + M.ri(1, 2); o.exp = Math.max(o.exp, o.due + 3); o.tries = (o.tries || 0) + 1;
    say(o, "you", o.dir === "loanin" ? "You ask them to pay " + fee + "% of his wages." : "You ask " + M.money(fee) + (sell ? " and " + sell + "% of a later sale" : "") + ".");
    return { ok: 1, msg: S.c[o.buyer].n + " will answer within two days." };
  };
  M.answerCounter = function (o) {
    var S = M.S, c = S.c[o.buyer], p = S.p[o.pid]; o.st = "open";
    var tell = function (t, st) { say(o, "them", t); if (st) o.st = st; M.mail(c.n, (st === "withdrawn" ? "Talks ended for " : st === "agreed" ? "Agreement on " : "New offer for ") + p.n, c.n + ": " + t, { k: "bid", o: o.id }); };
    if (o.dir === "loanin") { var mx = c.bal > 0 ? 100 : 75; if (o.ask <= mx) { o.pct = o.ask; tell("They agree to pay " + o.pct + "% of his wages.", "agreed"); } else tell("They cannot pay more than " + mx + "% of his wages.", o.tries >= 3 ? "withdrawn" : ""); return; }
    var max = Math.min(c.bal, o.max * (M.windowDaysLeft() <= 5 ? 1.06 : 1)) * (1 - (o.sellAsk || 0) * 0.006);
    if (o.ask <= max) { o.fee = o.ask; o.sell = o.sellAsk; tell("They agree: " + M.offerText(o) + " You can finish the deal.", "agreed"); return; }
    if (o.tries >= 3 || o.ask > max * 1.6) { tell(o.ask > max * 1.6 ? "That is far from what they think he is worth. They look for someone else." : "They will not go any further and end the talks.", "withdrawn"); return; }
    var up = M.roundFee(Math.max(o.fee, o.fee + (max - o.fee) * (o.tries === 1 ? 0.55 : 0.9))); if (up <= o.fee * 1.01) { tell("They stay at " + M.money(o.fee) + ". It is their last word."); return; }
    o.fee = up; tell("They improve their offer to " + M.money(o.fee) + ".");
  };
  M.acceptOffer = function (id) {
    var o = findOffer(id); if (!o || o.st !== "open" && o.st !== "agreed") return { msg: o && o.st === "waiting" ? "Wait for their answer first." : "This offer is no longer open." };
    var p = M.S.p[o.pid]; if (o.st === "agreed") o.st = "open"; var r = o.dir === "loanin" ? M.answerLoanBid(id, true) : M.answerBid(id, "accept"); if (r.ok && o.sell && p) p.so = { to: M.S.user.tid, pct: o.sell }; return r;
  };
  M.refuseOffer = function (id) { var o = findOffer(id); if (!o || o.st !== "open" && o.st !== "agreed" && o.st !== "waiting") return { msg: "This offer is no longer open." }; o.st = "rejected"; return { ok: 1, msg: "You refused the offer of " + M.clubName(o.buyer) + "." }; };
  M.listedOffers = function () {  // AI clubs bid for players on the user's transfer or loan list
    var S = M.S; if (!S.user || !M.windowOpen()) return;
    var c = S.c[S.user.tid];
    c.sq.forEach(function (id) {
      var p = S.p[id]; if (!p || p.tid !== c.id) return;
      if (p.tl && M.chance(0.14)) {  // clubs that need his position, can pay and would play him
        var g = M.PG[p.pos], best = null, bv = 0; M.buildIndex();
        for (var t = 0, ids = Object.keys(S.c); t < 60; t++) {
          var bc = S.c[M.pick(ids)]; if (M.isUser(bc.id) || bc.tb < M.value(p) * 0.7 || bc.sq.length >= 29) continue;
          var N = M.needs(bc)[g]; if (p.ovr < N.second || p.ovr > M.clubLevel(bc.id) + 7 || !M.joinView(p, bc.id).ok) continue;
          var v = N.v + (p.ovr >= N.last ? 2 : 0) + bc.rep * 0.03 + 1; if (v > bv) { bv = v; best = [bc, N]; }
        }
        if (best) M.aiOfferToUser(best[0], p, best[1], M.askPrice(p, best[0].id), best[0].tb);
      }
      if (p.ll && !p.nb && M.chance(0.1) && !p.own) {
        var dest = M.pickLoanClub(p, c);
        if (dest && !S.tr.offers.some(function (o) { return o.pid === p.id && o.st === "open"; })) {
          var o = { id: S.tr.seq++, dir: "loanin", pid: p.id, buyer: dest, pct: M.pick([50, 75, 100]), st: "open", d: S.d, exp: S.d + 5 };
          S.tr.offers.push(o);
          M.mail(S.c[dest].n, "Loan offer for " + p.n, S.c[dest].n + " want to take " + p.n + " on loan until the end of the season and pay " + o.pct + "% of his wages.", { k: "loanbid", o: o.id });
        }
      }
    });
  };
  M.answerLoanBid = function (oid, yes) {
    var S = M.S, o = S.tr.offers.filter(function (x) { return x.id === oid; })[0];
    if (!o || o.st !== "open") return { msg: "This offer is no longer open." };
    var p = S.p[o.pid];
    if (!p || p.tid !== S.user.tid || !M.windowOpen()) { o.st = "void"; return { msg: "This offer is no longer open." }; }
    if (!yes) { o.st = "rejected"; return { msg: "You turned down the loan." }; }
    o.st = "done";
    M.transfer(p, o.buyer, 0, { loan: { until: M.seasonStart(S.y + 1) - 1, pct: 100 - o.pct } });
    return { ok: 1, msg: p.n + " joins " + S.c[o.buyer].n + " on loan." };
  };

  // user bids: type buy | loan | ltb | pre (pre-contract) ; fee, pct (loan wage share the user pays), buy (option fee)
  M.userBid = function (pid, type, fee, pct, buy) {
    var S = M.S, p = S.p[pid], U = S.user;
    if (!p) return { msg: "Player not found." };
    if (p.tid === U.tid) return { msg: "He already plays for you." };
    var can = M.canDeal(p, p.tid ? type : "free"); if (!can.ok) return { msg: can.why };
    if (S.tr.offers.some(function (o) { return o.pid === pid && o.dir === "out" && (o.st === "open" || o.st === "talks"); })) return { msg: "You are already negotiating for " + p.n + "." };
    if (p.own && type !== "pre") return { msg: p.n + " is on loan at " + M.clubName(p.tid) + " and cannot move until the loan ends." };
    var c = S.c[U.tid];
    if ((type === "loan" || type === "ltb") && M.loansIn() >= M.MAX_LOANS) return { msg: "You already have " + M.MAX_LOANS + " players on loan. That is the limit." };
    if ((type === "buy") && fee > c.tb) return { msg: "That is more than your transfer budget (" + M.money(c.tb) + ")." };
    var o = { id: S.tr.seq++, dir: "out", pid: pid, from: p.tid, type: type, fee: fee || 0, pct: pct == null ? 100 : pct, buy: buy || 0, st: "open", d: S.d, due: S.d + (p.tid ? M.ri(1, 2) : 0), tries: 0 };
    if (!p.tid || type === "pre") { o.st = "talks"; o.due = S.d; S.tr.offers.push(o); return { ok: 1, talks: o.id, msg: "Contract talks open with " + p.n + "." }; }
    S.tr.offers.push(o);
    return { ok: 1, msg: "Offer sent to " + M.clubName(p.tid) + ". They will reply within two days." };
  };
  M.MAX_LOANS = 5; M.loansIn = function () { var S = M.S, t = S.user.tid; return S.c[t].sq.filter(function (id) { var p = S.p[id]; return p && p.own && p.own !== t; }).length; };
  M.sentence = function (l) { var t = l.length > 1 ? l.slice(0, -1).join(", ") + " and " + l[l.length - 1] : l[0] || ""; return t ? t.charAt(0).toUpperCase() + t.slice(1) + "." : ""; };
  M.processOffers = function () {
    var S = M.S;
    S.tr.offers.forEach(function (o) {
      if (o.st === "open" && (o.dir === "in" || o.dir === "loanin") && S.d >= o.exp) { o.st = "expired"; }
      if (o.st === "agreed" && (S.d >= o.exp || !M.windowOpen())) o.st = "expired";
      if (o.dir === "out" && (o.st === "counter" || o.st === "talks")) {
        var q = S.p[o.pid], t0 = o.t0 || (o.t0 = S.d), gone = !q || (o.from ? q.tid !== o.from : q.tid), late = S.d - t0 >= (o.st === "counter" ? 10 : 14) || o.from && o.type !== "pre" && !M.windowOpen();
        if (gone || late) { o.st = gone ? "void" : "expired"; M.mail("Director of football", "Talks for " + (q ? q.n : "the player") + " ended", gone ? "The player has moved elsewhere." : o.from && !M.windowOpen() ? "The transfer window closed before the deal was done." : "We did not answer in time, so the talks are over."); } return;
      }
      if (o.st === "waiting") { if (!M.windowOpen() || !S.p[o.pid] || !S.user || S.p[o.pid].tid !== S.user.tid) o.st = "expired"; else if (S.d >= o.due) M.answerCounter(o); return; }
      if (o.dir !== "out" || o.st !== "open" || S.d < o.due) return;
      var p = S.p[o.pid];
      if (!p || p.tid !== o.from) { o.st = "void"; M.mail("Director of football", "Talks for " + (p ? p.n : "player") + " ended", "The player has moved elsewhere."); return; }
      var sel = S.c[p.tid], pv = M.priceView(p, S.user.tid), ask = pv.ask, lvl = M.clubLevel(p.tid), because = pv.why.length ? " " + M.sentence(pv.why.slice(0, 2)) : "";
      if (o.type === "buy") {
        if (pv.no && o.fee < ask * 1.5) { o.st = "rejected"; M.mail(sel.n, "Bid for " + p.n + " rejected", sel.n + " will not sell " + p.n + " now: " + pv.no + "."); return; }
        if (pv.first && p.ovr >= lvl + 2 && sel.rep > S.c[S.user.tid].rep + 8 && !p.tl && !p.req && o.fee < ask * 1.4) { o.st = "rejected"; M.mail(sel.n, "Bid for " + p.n + " rejected", sel.n + " say " + p.n + " is not for sale: he is a key player and they do not need the money."); return; }
        if (o.fee >= ask) { o.st = "talks"; M.mail(sel.n, "Bid for " + p.n + " accepted", sel.n + " accept " + M.money(o.fee) + ". You can now open contract talks with " + p.n + ".", { k: "talks", o: o.id }); return; }
        if (o.fee >= ask * 0.8) { o.st = "counter"; o.counter = ask; M.mail(sel.n, "Counter-offer for " + p.n, sel.n + " want " + M.money(ask) + " for " + p.n + "." + because, { k: "counter", o: o.id }); return; }
        o.st = "rejected"; M.mail(sel.n, "Bid for " + p.n + " rejected", sel.n + " reject " + M.money(o.fee) + ". It is well below their valuation." + because); return;
      }
      // loans: the club lends players who are not first choice
      var first = pv.first || p.ovr >= lvl - 1 && M.age(p) > 21;
      if (first) { o.st = "rejected"; M.mail(sel.n, "Loan request for " + p.n + " rejected", sel.n + " see " + p.n + " as a first-team player and will not loan him out."); return; }
      var needPct = p.ovr >= lvl - 5 ? 100 : 60;
      if (o.pct < needPct) { o.st = "rejected"; M.mail(sel.n, "Loan request for " + p.n + " rejected", sel.n + " want you to pay at least " + needPct + "% of his wages."); return; }
      if (o.type === "ltb" && o.buy < M.value(p) * 0.95) { o.st = "rejected"; M.mail(sel.n, "Loan request for " + p.n + " rejected", sel.n + " want an option fee of at least " + M.money(M.roundFee(M.value(p) * 0.95)) + "."); return; }
      o.st = "talks"; M.mail(sel.n, "Loan for " + p.n + " agreed", sel.n + " agree the loan. " + p.n + " must now accept the move.", { k: "talks", o: o.id });
    });
    if (S.tr.offers.length > 200) S.tr.offers = S.tr.offers.filter(function (o) { return o.st === "open" || o.st === "talks" || o.st === "counter" || o.st === "waiting" || o.st === "agreed" || o.d > S.d - 60; });
    if (S.user) M.listedOffers();
  };
  M.acceptCounter = function (oid) {
    var S = M.S, o = S.tr.offers.filter(function (x) { return x.id === oid; })[0];
    if (!o || o.st !== "counter") return { msg: "This offer is no longer open." };
    if (!S.p[o.pid] || S.p[o.pid].tid !== o.from) { o.st = "void"; return { msg: "The player has moved elsewhere." }; } if (!M.windowOpen()) { o.st = "expired"; return { msg: "The transfer window has closed." }; }
    if (o.counter > S.c[S.user.tid].tb) return { msg: "That is more than your transfer budget." };
    o.fee = o.counter; o.st = "talks"; o.t0 = S.d; return { ok: 1, talks: o.id, msg: "Fee agreed. Contract talks are open." };
  };
  // contract talks with the player (FIFA 17 style): offer wage, length, role; up to three rounds
  M.talkDemand = function (oid) {
    var S = M.S, o = S.tr.offers.filter(function (x) { return x.id === oid; })[0]; if (!o) return null;
    var p = S.p[o.pid];
    if (o.type === "loan" || o.type === "ltb") return { loan: true };
    return M.renewDemand(p, S.user.tid);
  };
  M.talkOffer = function (oid, offer) {
    var S = M.S, o = S.tr.offers.filter(function (x) { return x.id === oid; })[0];
    if (!o || o.st !== "talks") return { msg: "These talks are closed." };
    var p = S.p[o.pid], U = S.user, c = S.c[U.tid];
    if (o.type !== "pre" && p.tid && p.tid !== o.from) { o.st = "void"; return { end: 1, msg: p.n + " has joined another club." }; }
    if (o.type !== "pre" && p.tid && !M.windowOpen()) { o.st = "void"; return { end: 1, msg: "The transfer window has closed." }; }
    var jv = M.joinView(p, U.tid, o.type === "loan" || o.type === "ltb" ? null : offer);
    if (!jv.ok) { if (jv.score > -1.6 && o.tries < 2 && offer && offer.w) { o.tries++; return { msg: p.n + " hesitates: " + (jv.bad.join(", ") || "he is not convinced yet") + ". Better wages could change his mind.", counter: M.roundWage(offer.w * 1.2) }; } o.st = "void"; return { end: 1, msg: p.n + " is not interested in joining " + c.n + (jv.bad.length ? ": " + jv.bad.join(", ") : "") + "." }; }
    if (o.type === "loan" || o.type === "ltb") {
      var lw = Math.round(p.w * o.pct / 100); if (M.loansIn() >= M.MAX_LOANS) return { msg: "You already have " + M.MAX_LOANS + " players on loan. That is the limit." };
      if (M.wageBill(U.tid) + lw > c.wb) return { msg: "His wages (" + M.money(lw) + " a week for us) would take you over the wage budget (" + M.money(c.wb) + " a week)." };
      o.st = "done";
      M.transfer(p, U.tid, 0, { loan: { until: M.seasonStart(S.y + 1) - 1, pct: 100 - o.pct, buy: o.type === "ltb" ? o.buy : 0 } });
      return { ok: 1, end: 1, msg: p.n + " joins on loan until the end of the season." };
    }
    var bill = (o.type === "pre" ? M.nextBill(U.tid) : M.wageBill(U.tid)) + offer.w;
    if (bill > c.wb && o.type === "pre") return { msg: "With the players who stay and those who have already agreed to come, next season's wages would be over the budget (" + M.money(c.wb) + " a week)." };
    if (bill > c.wb) return { msg: "That would take you over the wage budget (" + M.money(c.wb) + " a week)." };
    var r = M.contractAnswer(p, U.tid, offer, o.tries++);
    if (!r.ok) { if (r.end) o.st = "void"; return r; }
    o.st = "done";
    if (o.type === "pre") {
      p.pre = { to: U.tid, w: offer.w, y: offer.y, role: offer.role };
      M.news(p.n + " agrees to join " + c.n, p.n + " will join on a free transfer when his contract ends on 30 June.", "transfers", [U.tid], { p: p.id, img: "contract", r: 60 });
      return { ok: 1, end: 1, msg: p.n + " has signed a pre-contract and joins on 1 July." };
    }
    if (o.fee > c.tb) { o.st = "void"; return { end: 1, msg: "The fee is now more than your transfer budget." }; }
    M.transfer(p, U.tid, o.fee, { w: offer.w, y: offer.y, role: offer.role, free: !o.from });
    return { ok: 1, end: 1, msg: p.n + " signs for " + c.n + (o.fee ? " for " + M.money(o.fee) : " on a free transfer") + "." };
  };
  // Moving money between the transfer and the wage budget. One euro a week costs a full year of it (52 weeks) both ways, so
  // going back and forth never makes money. Wages cannot go below what is already paid, the transfer budget never above the bank,
  // and the board lets a manager raise its wage budget by at most 30% a season.
  M.WAGE_YEAR = 52;
  M.budgetRange = function () {
    var S = M.S, c = S.c[S.user.tid], b = S.user.bm, st = c.wb >= 1e5 ? 5e3 : c.wb >= 1e4 ? 500 : 100, base = b && b.y === S.y && b.t === c.id ? b.wb : c.wb;
    var down = Math.min(c.wb - M.wageBill(c.id), (c.bal - c.tb) / M.WAGE_YEAR), up = Math.min(c.tb / M.WAGE_YEAR, base * 1.3 - c.wb), n = function (x) { return Math.max(0, Math.floor(x / st + 1e-9)) * st; };
    return { lo: -n(down), hi: n(up), st: st, down: down === c.wb - M.wageBill(c.id) ? "bill" : "bank", up: up === c.tb / M.WAGE_YEAR ? "tb" : "board" };
  };
  M.moveBudget = function (dw) {  // dw: euros a week added to the wage budget (negative: back to transfers)
    var S = M.S, c = S.c[S.user.tid], r = M.budgetRange(), b = S.user.bm; dw = Math.round(+dw || 0);
    if (!dw || dw < r.lo || dw > r.hi) return { msg: "The board does not allow that move." };
    if (!(b && b.y === S.y && b.t === c.id)) S.user.bm = { y: S.y, t: c.id, wb: c.wb };
    c.wb += dw; c.tb = Math.max(0, c.tb - dw * M.WAGE_YEAR);
    return { ok: 1 };
  };
  M.nextBill = function (tid) {  // the wages of next season: who stays, who comes back from loan and who has signed already
    var S = M.S, w = 0; Object.keys(S.p).forEach(function (id) { var p = S.p[id]; if (p.ya) return; if (p.pre) { if (p.pre.to === tid) w += p.pre.w; return; } if ((p.own || p.tid) === tid && p.ce > S.y && !p.retNext) w += p.w; }); return Math.round(w);
  };
  M.wageBill = function (tid) {
    var S = M.S, c = S.c[tid], w = 0;
    c.sq.forEach(function (id) { var p = S.p[id]; if (p) w += p.own === tid ? 0 : p.own ? p.w * (100 - (p.lw || 0)) / 100 : p.w; });
    (c.lo || []).forEach(function (id) { var p = S.p[id]; if (p && p.own === tid) w += p.w * (p.lw || 0) / 100; });
    return Math.round(w);
  };

  // ---------- scouting ----------
  M.scoutPlayer = function (pid) {
    var S = M.S, act = S.tr.scout.filter(function (x) { return x.st === "on"; });
    if (act.length >= 3) return { msg: "All three scouts are busy." };
    if (S.tr.scout.some(function (x) { return x.pid === pid && x.st === "on"; })) return { msg: "A scout is already watching him." };
    S.tr.scout.push({ pid: pid, st: "on", due: S.d + M.ri(4, 8) });
    return { ok: 1, msg: "A scout is on his way. The report arrives within a week." };
  };
  M.known = function (pid) { var S = M.S; return (S.tr.known && S.tr.known[pid]) || (S.user && S.p[pid] && S.p[pid].tid === S.user.tid); };
  M.potRange = function (p) {  // what the manager sees without a scout report
    if (M.known(p.id)) return [p.pot, p.pot];
    var h = (p.id * 2654435761 >>> 0) % 5, lo = Math.max(p.ovr, p.pot - 2 - h), hi = Math.max(lo + 2, p.pot + 2 + (4 - h));
    return [lo, Math.min(95, hi)];
  };
  M.processScouts = function () {
    var S = M.S; S.tr.known = S.tr.known || {};
    S.tr.scout.forEach(function (x) {
      if (x.st !== "on" || S.d < x.due) return;
      x.st = "done"; var p = S.p[x.pid]; if (!p) return;
      S.tr.known[p.id] = 1;
      var lvl = S.user ? M.clubLevel(S.user.tid) : 70, v = p.pot >= lvl + 4 ? "A clear upgrade on your squad." : p.pot >= lvl ? "Good enough for your first team." : p.ovr >= lvl - 5 ? "A squad player at your level." : "Not good enough for your first team.";
      M.mail("Chief scout", "Scout report: " + p.n, p.n + " (" + M.age(p) + ", " + p.pos + ", " + M.clubName(p.tid) + "): overall " + p.ovr + ", potential " + p.pot + ". Form: " + M.formLabel(p.frm) + ". Value about " + M.money(M.value(p)) + ". " + v, { k: "player", p: p.id });
      S._stop = Math.max(0, S._stop - 1);
    });
    if (S.tr.scout.length > 60) S.tr.scout = S.tr.scout.filter(function (x) { return x.st === "on"; });
    // youth network: one report a month per region the manager covers
    if (S.youth && M.date(S.d).getUTCDate() === 15) M.youthReports();
  };
  M.youthReports = function () {
    var S = M.S, Y = S.youth; if (!Y.regions.length) return;
    Y.regions.forEach(function (r) {
      var lvl = M.clubLevel(S.user.tid), age = M.ri(15, 16), pot = Math.round(M.clamp(lvl - 6 + M.gauss() * 6 + (r.q || 0) * 2, 55, 94));
      var ovr = Math.round(M.clamp(pot - M.ri(17, 27), 42, 62));
      var p = { id: M.newPlayerId(), n: M.genName(r.flag), tid: "", flag: r.flag, bd: S.d - Math.round((age + M.rnd()) * 365.25), pos: r.pos || M.pick(M.POS), ovr: ovr, pot: pot, h: 0, ph: 0, gen: 1, ya: 1 }; p.alt = M.altGen(p); if (!p.alt.length) delete p.alt;
      p.at = M.genAttrs(p.pos, ovr, age); p.w = 0; p.ce = S.y + 3; M.initPlayerState(p); p.since = S.d;
      Y.pros.unshift(p.id); S.p[p.id] = p; S.names[p.n] = 1;
      while (Y.pros.length > 8) { var old = Y.pros.pop(); if (S.p[old] && !S.p[old].tid) delete S.p[old]; }
    });
    M.mail("Youth scouts", "New youth reports", "Your scouts have found " + Y.regions.length + " new prospect" + (Y.regions.length > 1 ? "s" : "") + ". See Office › Youth academy.");
  };
  M.signYouth = function (pid) {
    var S = M.S, Y = S.youth, p = S.p[pid]; if (!p || Y.pros.indexOf(pid) < 0) return { msg: "Prospect not found." };
    if (Y.acad.length >= 10) return { msg: "The academy is full (10 players)." };
    Y.pros.splice(Y.pros.indexOf(pid), 1); Y.acad.push(pid); p.tid = ""; p.yac = S.user.tid;
    return { ok: 1, msg: p.n + " joins your academy." };
  };
  M.promoteYouth = function (pid) {
    var S = M.S, Y = S.youth, p = S.p[pid]; if (!p || Y.acad.indexOf(pid) < 0) return { msg: "Not in the academy." };
    Y.acad.splice(Y.acad.indexOf(pid), 1); delete p.ya; delete p.yac;
    p.tid = S.user.tid; S.c[p.tid].sq.push(p.id); S.c[p.tid]._lvlD = -1; p.w = M.baseWage(p, p.tid); p.ce = S.y + 3; p.role = 4; p.since = S.d;
    return { ok: 1, msg: p.n + " joins the first-team squad." };
  };
  M.releaseYouth = function (pid) {
    var S = M.S, Y = S.youth; [Y.acad, Y.pros].forEach(function (l) { var i = l.indexOf(pid); if (i >= 0) l.splice(i, 1); });
    delete S.p[pid]; return { ok: 1 };
  };

  // ---------- coaches, board, jobs ----------
  M.expectedRank = function (tid) {
    var S = M.S, c = S.c[tid], L = S.leagues[c.lg]; if (!L) return 1;
    var order = L.teams.slice().sort(function (a, b) { return (S.c[b].rep * 0.05 + M.clubLevel(b) * 1.2) - (S.c[a].rep * 0.05 + M.clubLevel(a) * 1.2); });  // the players decide what may be asked, a name only between two equal squads
    return order.indexOf(tid) + 1;
  };
  M.setExpected = function (code) { var S = M.S; S.leagues[code].teams.slice().map(function (t) { return [t, M.expectedRank(t)]; }).forEach(function (x) { S.c[x[0]].exp = x[1]; }); };  // the place every club is expected to take, set in the summer
  M.coachesMonth = function () {
    var S = M.S, mo = M.date(S.d).getUTCMonth(); if (!(mo >= 9 || mo <= 3)) return;
    Object.keys(S.c).forEach(function (id) {
      var c = S.c[id]; if (M.isUser(id) || c.guest || !S.leagues[c.lg]) return;
      var t = M.leagueTable(c.lg), r = t.indexOf(id) + 1, e = M.expectedRank(id), n = t.length;
      if (S.d - c.coach.since < 100) return;
      var bad = r - e >= Math.max(5, n / 3.5) || (r > n - 3 && e <= n - 6);
      if (bad && M.chance(0.28)) {
        var old = c.coach.n, was = c.style ? c.style.name : ""; c.coach = M.newCoach(c); M.styleFor(id);
        M.news(c.n + " sack " + old, c.n + " are " + M.ord(r) + " in " + M.the(S.leagues[c.lg].name) + ", expected to be " + M.ord(e) + ". " + c.coach.n + " takes over" + (c.style.name !== was ? " and will change the way they play: " + M.STYLES[c.style.name].d + "." : "."), "coach", [id]);
        M.squadOf(id).forEach(function (p) { p.mor = Math.min(90, p.mor + 6); });  // a fresh start for the squad
        if (S.user && S.mgr.rep >= c.rep - 18 && c.rep > S.c[S.user.tid].rep - 25 && M.chance(0.5)) M.jobOffer(id);
      }
    });
  };
  M.jobOffer = function (tid) {
    var S = M.S, c = S.c[tid];
    M.mail(c.n, "Job offer from " + c.n, c.n + " (" + M.leagueName(c.lg) + ", " + M.stars(c.rep) + " stars) would like you to become their head coach. The offer is open for a week.", { k: "job", t: tid, exp: S.d + 7 });
  };
  M.takeJob = function (tid, first) {
    var S = M.S, c = S.c[tid], left0 = S.mgr.tid || S.mgr.was;
    S.mgr.rep = Math.max(S.mgr.rep, Math.round(c.rep * 0.62));  // a big club gives you a name
    if (S.mgr.tid && S.mgr.stint) { S.mgr.stint.to = S.d; S.mgr.hist.push(S.mgr.stint); }
    var left = S.user && S.user.tid !== tid && S.c[S.user.tid]; if (left && left.coach && left.coach.user) { left.coach = M.newCoach(left); S.user = null; M.styleFor(left.id); }  // the old club finds a new coach
    S.mgr.run = null; S.mgr.log = []; if (!first) { S.mgr.conf = 60; S.mgr.last = []; S.mgr.pz = {}; S.mgr.why = null; S.mgr.sackedWhy = null; S.mgr.back = null; S.inbox = []; S.tr.offers.forEach(function (o) { if (/^(open|talks|counter|waiting|agreed)$/.test(o.st)) o.st = "void"; });
      Object.keys(S.p).forEach(function (id) { var p = S.p[id]; if (p.ya || p.yac) delete S.p[id]; else if (p.pre && left0 && p.pre.to === left0) delete p.pre; }); }
    S.mgr.tid = tid; S.mgr.stint = { tid: tid, from: S.d, to: null, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, tr: [] };
    c.coach = { n: S.mgr.n, since: S.d, user: 1, q: 0.6 };
    if (!c.style) M.styleFor(tid);
    var form = M.bestFormation(tid), lu = M.pickLineup(tid, form);
    S.user = { tid: tid, form: form, xi: lu.slots, bench: lu.bench.slice(0, 9), tac: { ment: 2, press: 1, width: 1, tempo: 1, line: 1, lane: "" }, inst: {}, setp: {}, hab: [], cov: [] };
    S.youth = S.youth && !first ? { regions: S.youth.regions, pros: [], acad: [] } : { regions: [{ flag: M.flagOfCountry(c.cty) || "", pos: null, q: 0 }], pros: [], acad: [] };
    M.setObjectives(); if (!first) M.fitObjectives();
    if (!first) M.news(c.n + " appoint " + S.mgr.n, S.mgr.n + " is the new head coach of " + c.n + ".", "coach", [tid]);
    M.mail("The board", "Welcome to " + c.n, "The board has set out its expectations for the season. You can see them in Office › Board & money.");
  };
  M.setObjectives = function () {
    var S = M.S, tid = S.user.tid, c = S.c[tid], L = S.leagues[c.lg], obj = [];
    var n = L.teams.length, e = M.expectedRank(tid), slots = M.EURO_SLOTS[L.cc] || [0, 0, 0];
    var lg;
    if (L.tier === 1) {
      if (e === 1) lg = { k: "lg", t: "Win the league", r: 1 };
      else if (e <= slots[0]) lg = { k: "lg", t: "Qualify for the Champions League", r: slots[0] };
      else if (e <= slots[0] + slots[1] + slots[2]) lg = { k: "lg", t: "Qualify for Europe", r: slots[0] + slots[1] + slots[2] };
      else if (e <= n / 2) lg = { k: "lg", t: "Finish in the top half", r: Math.floor(n / 2) };
      else if (e <= n * 0.65 && M.PROMO.some(function (x) { return x.top === c.lg; })) lg = { k: "lg", t: "Finish " + M.ord(e + 3) + " or higher", r: e + 3 };  // a mid-table squad is asked for more than staying up, with some room
      else lg = { k: "lg", t: M.PROMO.some(function (x) { return x.top === c.lg; }) ? "Avoid relegation" : "Finish in the top two thirds", r: M.PROMO.some(function (x) { return x.top === c.lg; }) ? n - 3 : Math.floor(n * 2 / 3) };
    } else {
      if (e <= 3) lg = { k: "lg", t: "Win promotion", r: 2 };
      else if (e <= 8) lg = { k: "lg", t: "Reach the play-offs", r: 6 };
      else lg = { k: "lg", t: "Finish in the top half", r: Math.floor(n / 2) };
    }
    lg.w = 50; obj.push(lg);
    var cup = S.comps[c.cc + ".cup"];
    if (cup) obj.push({ k: "cup", t: e <= 2 ? "Reach the cup semi-finals" : e <= 6 ? "Reach the cup quarter-finals" : "Win a cup tie", r: e <= 2 ? 4 : e <= 6 ? 8 : 1, w: 15 });
    ["ucl", "uel", "uecl"].forEach(function (k) {
      var E = S.comps[k]; if (!E || E.teams.indexOf(tid) < 0) return;
      var rk = Object.keys(S.c).filter(function (x) { return E.teams.indexOf(x) >= 0; }).sort(function (a, b) { return M.clubLevel(b) * 1.2 + S.c[b].rep * 0.05 - M.clubLevel(a) * 1.2 - S.c[a].rep * 0.05; }).indexOf(tid) + 1;
      obj.push({ k: "eu", c: k, t: rk <= 4 ? "Reach the " + M.EURO[k] + " semi-finals" : rk <= 12 ? "Reach the " + M.EURO[k] + " round of 16" : "Reach the " + M.EURO[k] + " knockout stage", r: rk <= 4 ? "sf" : rk <= 12 ? "r16" : "po", w: 20 });
    });
    obj.push({ k: "fin", t: "Stay within the wage budget", w: 15 });
    if (c.rep < 80) obj.push({ k: "youth", t: "Give 1,500 minutes to players aged 21 or under", r: 1500, w: 10 });
    S.obj = { y: S.y, list: obj };
  };
  M.fitObjectives = function () {  // nobody is asked to repair in March what others lost in autumn
    var S = M.S, tid = S.user.tid, L = S.leagues[S.c[tid].lg], row = L.tbl[tid], n = L.teams.length, g = S.obj.list[0], rk = M.leagueTable(S.c[tid].lg).indexOf(tid) + 1; if (row[0] < 8) return;
    S.obj.list = S.obj.list.filter(function (o) { return o.k !== "cup" && o.k !== "eu" && o.k !== "youth" || M.objStatus(o)[1] !== "Knocked out" && o.k !== "youth"; });
    if (rk <= g.r + 2) return;
    g.r = rk >= n - 4 ? n - 3 : Math.min(n - 3, Math.round((rk + g.r) / 2) + (row[0] > (n - 1) * 1.4 ? 1 : 0)); g.t = g.r >= n - 3 ? (L.tier === 1 ? "Avoid relegation" : "Stay out of the bottom three") : "Finish " + M.ord(g.r) + " or higher";
  };
  M.fate = function (tid) {  // once the season is over: "up", "down" or ""
    var S = M.S, lg = S.c[tid].lg, f = ""; if (!(S.comps[lg] && S.comps[lg].done)) return "";
    M.PROMO.forEach(function (pr) {
      var top = M.leagueTable(pr.top), sec = M.leagueTable(pr.sec).filter(function (t) { return !M.reserveTeam(S.c[t].n); }), cc = pr.sec.split(".")[0], po = S.comps[cc + ".po"], rpo = S.comps[cc + ".rpo"];
      if (top.indexOf(tid) >= top.length - pr.down) f = "down"; if (sec.indexOf(tid) >= 0 && sec.indexOf(tid) < pr.up || po && po.winner === tid && lg === pr.sec) f = "up";
      if (rpo && rpo.winner && rpo.teams.indexOf(tid) >= 0 && (rpo.winner === tid) === (lg === pr.sec)) f = rpo.winner === tid ? "up" : "down";
    }); return f;
  };
  M.objStatus = function (o) {  // returns [score 0..1, label]
    var S = M.S, tid = S.user.tid, c = S.c[tid];
    if (o.k === "lg") {
      var t = M.leagueTable(c.lg), r = t.indexOf(tid) + 1, done = S.comps[c.lg] && S.comps[c.lg].done;
      var L0 = S.leagues[c.lg], played = L0.tbl[tid][0];
      var ft = done ? M.fate(tid) : ""; if (ft === "up") return [1, "Promoted"]; if (ft === "down") return [M.expectedRank(tid) > L0.teams.length - 3 ? 0.15 : 0, "Relegated"];
      if (o.t === "Win promotion" && done) return [r <= 2 ? 1 : r <= 6 ? 0.4 : 0, r <= 2 ? "Achieved" : "Missed"];
      // how far short matters: second place in a title race is not the same as tenth
      var short = r - o.r, near = short <= 0 ? 1 : Math.max(0, 0.62 - (short - 1) * (o.r <= 4 ? 0.16 : 0.11));
      if (done) return [near, short <= 0 ? "Achieved" : short === 1 ? "Just missed" : "Missed"];
      if (played < 4) return [0.6, "Too early to judge"];
      return [r <= o.r ? 0.85 : Math.max(0.2, near), r <= o.r ? "On track" : r <= o.r + 2 ? "At risk" : "Failing"];
    }
    if (o.k === "cup") {
      var cup = S.comps[c.cc + ".cup"]; if (!cup) return [0.6, "—"];
      var alive = cup.stage !== "done" && cup.round && M.rt(cup).some(function (t) { return (t.a === tid || t.b === tid) && (!t.w || t.w === tid); }) || (cup.byes || []).indexOf(tid) >= 0;
      var reached = M.cupReached(cup, tid);
      var ok = o.r === 1 ? M.cupWins(cup, tid) >= 1 : reached <= o.r;
      if (ok) return [1, "Achieved"];
      return alive ? [0.6, "Still in the cup"] : [o.r > 1 && reached <= o.r * 2 ? 0.4 : 0.1, "Knocked out"];
    }
    if (o.k === "eu") {
      var E = S.comps[o.c]; if (!E) return [0.5, "—"];
      var order = ["lp", "po", "r16", "qf", "sf", "f", "done"], need = order.indexOf(o.r);
      var stage = M.euroStageOf(E, tid);
      if (order.indexOf(stage) >= need) return [1, "Achieved"];
      return M.euroAlive(E, tid) ? [0.6, "Still in"] : [Math.max(0.1, 0.55 - 0.15 * (need - order.indexOf(stage))), "Knocked out"];  // one round short is no disaster
    }
    if (o.k === "fin") { var b = M.wageBill(tid); return b <= c.wb ? [1, "Within budget"] : [0.1, "Over budget"]; }
    if (o.k === "youth") {
      var m = 0; c.sq.forEach(function (id) { var p = S.p[id]; if (p && M.age(p) <= 21) m += p.st.mn; });
      return m >= o.r ? [1, "Achieved (" + m.toLocaleString("en") + " min)"] : [0.5, m.toLocaleString("en") + " of " + o.r.toLocaleString("en") + " minutes"];
    }
    return [0.5, ""];
  };
  M.cupReached = function (cup, tid) {  // smallest round size the club reached (2 = final)
    var best = 999;
    Object.keys(cup.ties).forEach(function (k) { var t = cup.ties[k]; if (t.a === tid || t.b === tid) { var n = t.rd === "Final" ? 2 : t.rd === "Semi-finals" ? 4 : t.rd === "Quarter-finals" ? 8 : +t.rd.replace(/\D/g, "") || 999; if (n < best) best = n; } });
    if (cup.winner === tid) best = 1;
    return best;
  };
  M.cupWins = function (cup, tid) { var n = 0; Object.keys(cup.ties).forEach(function (k) { if (cup.ties[k].w === tid) n++; }); return n; };
  M.euroStageOf = function (E, tid) {
    var st = "lp", map = { "Knockout play-offs": "po", "Round of 16": "r16", "Quarter-finals": "qf", "Semi-finals": "sf", Final: "f" }, order = ["lp", "po", "r16", "qf", "sf", "f", "done"];
    Object.keys(E.ties).forEach(function (k) { var t = E.ties[k]; if (t.a === tid || t.b === tid) { var s = map[t.rd]; if (order.indexOf(s) > order.indexOf(st)) st = s; } });
    if (E.winner === tid) st = "done";
    return st;
  };
  M.euroAlive = function (E, tid) {
    if (E.stage === "lp") return true;
    if (E.stage === "done") return false;
    if (E.stage === "po" && E.seeds && E.seeds.indexOf(tid) >= 0) return true;
    return M.rt(E).some(function (t) { return (t.a === tid || t.b === tid) && !t.w; }) || M.rt(E).some(function (t) { return t.w === tid; });
  };
  M.SACK_AT = 20;
  M.boardMonth = function () {
    var S = M.S; if (!S.user || !S.obj) return;
    var mo = M.date(S.d).getUTCMonth(); if (mo === 6 || mo === 7) return;
    var sc = 0, wt = 0, good = [], bad = [];
    S.obj.list.forEach(function (o) { var r = M.objStatus(o); sc += r[0] * o.w; wt += o.w; if (r[0] >= 0.8 && r[1] !== "Too early to judge") good.push([o.w * r[0], o.t, r[1]]); else if (r[0] <= 0.5 && o.k !== "youth") bad.push([o.w * (1 - r[0]), o.t, r[1]]); });
    var target = sc / wt * 100, last = (S.mgr.last || []).filter(function (x) { return x[0] > S.d - 32; }), form = last.reduce(function (a, x) { return a + x[1]; }, 0);
    target = M.clamp(target + M.clamp(form * 4, -14, 14), 0, 100);  // results against what was expected this month
    // a crisis is measured against the place this squad should take, as at every other club, and only after ten matches of your own
    var c0 = S.c[S.user.tid], L = S.leagues[c0.lg], row = L.tbl[c0.id], rk = M.leagueTable(c0.lg).indexOf(c0.id) + 1, goal = S.obj.list[0], crisis = "", st0 = S.mgr.stint, own = st0.p ? (st0.w * 3 + st0.d) / st0.p : 1, n = L.teams.length, e = Math.max(c0.exp || 1, M.expectedRank(c0.id));
    if (row[0] >= 10 && st0.p >= 10 && rk > goal.r) {
      var ppg = row[6] / row[0], poor = e > n - 4 ? 0.35 : 0.6;
      if (ppg < poor && own < poor + 0.1) { target = Math.min(target, 4); crisis = "only " + M.pts(row[6]) + " from " + row[0] + " matches"; } else if (rk - Math.max(e, goal.r) >= Math.max(5, n / 4)) { target = Math.min(target, 14); crisis = M.ord(rk) + " place is far below what this squad should reach"; } else if (rk >= n - 1 && e <= n - 5) { target = Math.min(target, 16); crisis = M.ord(rk) + " place means relegation"; }
    }
    var old = S.mgr.conf; S.mgr.conf = Math.round(M.clamp(old + (target - old) * (crisis ? 0.5 : 0.35), 0, 100));
    var by = function (a, b) { return b[0] - a[0]; }, why = [];
    good.sort(by); bad.sort(by);
    if (crisis) why.push(crisis); if (last.length) why.push(form >= 1 ? "results this month were better than expected" : form <= -1 ? "results this month were worse than expected" : "results this month were as expected");
    if (S.mgr.conf >= old) good.slice(0, 2).forEach(function (x) { why.push(x[1].charAt(0).toLowerCase() + x[1].slice(1) + ": " + x[2].toLowerCase()); });
    else bad.slice(0, 2).forEach(function (x) { why.push(x[1].charAt(0).toLowerCase() + x[1].slice(1) + ": " + x[2].toLowerCase()); });
    S.mgr.why = why; S.mgr.log = (S.mgr.log || []).concat([[S.d, S.mgr.conf, why.join("; ")]]).slice(-24);
    if (S.mgr.conf < 35 && old >= 35) M.mail("The board", "The board is worried", "Confidence in you has dropped to " + S.mgr.conf + "%. " + M.sentence(why) + " Results have to improve.");
    else if (S.mgr.conf - old >= 9) M.mail("The board", "The board is pleased", "Confidence in you has risen from " + old + "% to " + S.mgr.conf + "%. " + M.sentence(why));
    // sacked: only after two months of warnings, below the mark, and never in a month in which results were better than expected
    var was = S.mgr.log.slice(-3, -1); if (S.mgr.conf < M.SACK_AT && was.length === 2 && was.every(function (x) { return x[1] < 35; }) && form < 0.5 && st0.p >= 12 && (mo >= 10 || mo <= 4)) M.sack("The board has lost confidence: " + why.join(", ") + ".");
  };
  // the mood in the dressing room changes with a reason
  M.moodOf = function (tid, v) {  // the happier they are the less another win adds, the lower they are the less another defeat takes away
    M.S.c[tid].sq.forEach(function (id) { var p = M.S.p[id]; if (p) p.mor = Math.round(M.clamp(p.mor + v * (v > 0 ? M.clamp((88 - p.mor) / 20, 0.2, 1) : M.clamp((p.mor - 35) / 20, 0.2, 1)), 5, 99)); });
  };
  M.surprise = function (tid, opp, home, got) {  // a result against what the two squads made likely, -1 to 1
    return got - 1 / (1 + Math.exp(-(M.clubLevel(tid) - M.clubLevel(opp) + (home == null ? 0 : home ? 1.5 : -1.5)) / 4.2));
  };
  M.mood = function (v, why) {
    var S = M.S; if (!S.user) return; M.moodOf(S.user.tid, v);
    S.mgr.mood = (S.mgr.mood || []).concat([[S.d, v, why]]).slice(-12);
  };
  // after every match of the user: results against expectation, runs, and what the press and the players make of it
  M.DERBY = [["Real Madrid", "Barcelona"], ["Real Madrid", "Atletico Madrid"], ["Barcelona", "Espanyol"], ["Sevilla", "Real Betis"], ["Athletic Club", "Real Sociedad"], ["Manchester United", "Manchester City"], ["Manchester United", "Liverpool"], ["Liverpool", "Everton"], ["Arsenal", "Tottenham"], ["Chelsea", "Fulham"], ["Newcastle", "Sunderland"], ["Aston Villa", "Birmingham"], ["Inter", "AC Milan"], ["AS Roma", "Lazio"], ["Juventus", "Torino"], ["Juventus", "Inter"], ["Genoa", "Sampdoria"], ["Borussia Dortmund", "FC Schalke 04"], ["Bayern München", "Borussia Dortmund"], ["Paris Saint Germain", "Marseille"], ["Lyon", "Saint Etienne"], ["Benfica", "FC Porto"], ["Benfica", "Sporting CP"], ["Ajax", "Feyenoord"], ["Ajax", "PSV Eindhoven"], ["Club Brugge KV", "Anderlecht"], ["Galatasaray", "Fenerbahçe"], ["Galatasaray", "Beşiktaş"], ["Fenerbahçe", "Beşiktaş"], ["Sparta Praha", "Slavia Praha"]];
  M.isDerby = function (a, b) { var x = M.clubName(a), y = M.clubName(b); return M.DERBY.some(function (d) { return d[0] === x && d[1] === y || d[0] === y && d[1] === x; }); };
  // one lead story for every match of the user, and more when something special happened. Every fact comes from the match record.
  M.matchStory = function (f, us, gf, ga, sur, why) {
    var S = M.S, me = S.c[S.user.tid], o = S.c[us ? f.h : f.a], sc = gf + "–" + ga, comp = M.compName(f.c), v = function (l) { return l[Math.floor(M.hash("n" + f.i + l.length) * l.length)]; }, d = gf - ga, won = d > 0 || d === 0 && f.pens && f.pens[us] > f.pens[1 - us], lost = d < 0 || d === 0 && f.pens && !won;
    var nm = function (id) { return S.p[id] ? S.p[id].n : ""; }, goals = (f.ev || []).filter(function (e) { return e[1] === "goal"; }), run = [0, 0], low = 0, high = 0, last = null, by = {};
    goals.forEach(function (e) { run[e[2]]++; var x = run[us] - run[1 - us]; low = Math.min(low, x); high = Math.max(high, x); if (e[2] === (d > 0 ? us : 1 - us) && Math.abs(run[0] - run[1]) === 1 && (d > 0 ? x === 1 : x === -1)) last = e; if (e[2] === us) by[e[3]] = (by[e[3]] || 0) + 1; });
    var hero = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; })[0], t, b = "", r = 48 + Math.round(Math.abs(sur) * 12), derby = M.isDerby(me.id, o.id), late = last && last[0] >= 85 && Math.abs(d) === 1;
    var list = Object.keys(by).map(function (id) { return nm(id) + (by[id] > 1 ? " (" + by[id] + ")" : ""); }).join(", ");
    if (d >= 4) { r = 96 + Math.min(4, d - 4); t = v([me.n + " hit " + o.n + " for " + (gf === 4 ? "four" : gf === 5 ? "five" : gf === 6 ? "six" : gf === 7 ? "seven" : gf === 8 ? "eight" : gf), me.n + " run riot against " + o.n, sc + ": " + me.n + " overwhelm " + o.n]); }
    else if (d <= -4) { r = 94; t = v([me.n + " are taken apart by " + o.n, sc.split("–").reverse().join("–") + ": a day to forget for " + me.n, "Heavy defeat for " + me.n + " against " + o.n]); }
    else if (won && f.pens) { r = 82; t = v([me.n + " win the shoot-out against " + o.n, me.n + " hold their nerve from the spot"]); b = "It finished " + sc + (f.et ? " after extra time" : "") + " and " + f.pens[us] + "–" + f.pens[1 - us] + " on penalties. "; }
    else if (lost && f.pens) { r = 80; t = v(["Penalties end " + me.n + "'s run in the " + comp, me.n + " lose the shoot-out against " + o.n]); b = "It finished " + sc + (f.et ? " after extra time" : "") + " and " + f.pens[us] + "–" + f.pens[1 - us] + " on penalties. "; }
    else if (won && low <= -1) { r = low <= -2 ? 88 : 74; t = v([me.n + " come from behind to beat " + o.n, "Comeback: " + me.n + " turn it round against " + o.n]); b = me.n + " were " + (low <= -2 ? -low + " goals" : "a goal") + " down. "; }
    else if (won && late) { r = 80; t = v([nm(last[3]) + " wins it late for " + me.n, "Late winner: " + nm(last[3]) + " in the " + M.ord(last[0]) + " minute"]); }
    else if (lost && late) { r = 72; t = v([o.n + " break " + me.n + " late", "A late goal costs " + me.n + " against " + o.n]); }
    else if (d < 0 && high >= 1) { r = 70; t = v([me.n + " let a lead slip against " + o.n, "Ahead, then beaten: " + me.n + " lose to " + o.n]); }
    else if (sur >= 0.72) { r = 84; t = v(["Upset: " + me.n + " beat " + o.n, me.n + " shock " + o.n]); }
    else if (sur <= -0.72) { r = 78; t = v(["Bad day for " + me.n + " against " + o.n, o.n + " surprise " + me.n]); }
    else if (won) t = v([me.n + " beat " + o.n, me.n + " take the win against " + o.n, hero && by[hero] > 1 ? nm(hero) + " leads " + me.n + " past " + o.n : me.n + " get the better of " + o.n]);
    else if (lost) t = v([me.n + " lose to " + o.n, o.n + " are too strong for " + me.n, "Defeat for " + me.n + " against " + o.n]);
    else t = v([me.n + " and " + o.n + " share the points", "No winner between " + me.n + " and " + o.n, gf ? sc + ": " + me.n + " are held by " + o.n : "No goals between " + me.n + " and " + o.n]);
    if (f.final && won) { r = 100; t = me.n + " win " + M.the(comp); S.news = S.news.filter(function (n) { return !(n.d >= S.d - 1 && n.g === "title" && n.t === t); }); }  // this story replaces the plain trophy item
    else if (derby) { r = Math.min(97, r + 12); b = "This is one of the big rivalries. " + b; }
    M.news(t, comp + ", " + (us ? o.n + " " + f.hg + "–" + f.ag + " " + me.n : me.n + " " + f.hg + "–" + f.ag + " " + o.n) + ". " + b + (list ? "Goals: " + list + ". " : "") + (f.mw ? "Player of the match: " + nm(f.mw.id) + ", " + f.mw.why + ". " : "") + why, "result", [me.id, o.id], { r: r, mi: f.i, f: f.i, img: f.final && won ? "trophy" : "result", p: d >= 0 && hero ? +hero : undefined });
    Object.keys(by).forEach(function (id) { var p = S.p[id]; if (!p) return;
      if (by[id] >= 3) M.news(by[id] === 3 ? "Hat-trick for " + p.n : p.n + " scores " + by[id] + " in one match", p.n + " now has " + p.st.g + " goals in " + p.st.ap + " matches this season.", "result", [me.id], { p: p.id, img: "player", r: 66, mi: f.i });
      else if (p.st.ap === 1 && p.since > 0 && p.since > S.d - 120 && !p.car.some(function (x) { return x[1] === me.id; }) && !p.gen) M.news(p.n + " scores on his debut", "His first match for " + me.n + " and his first goal, against " + o.n + ".", "result", [me.id], { p: p.id, img: "player", r: 58, mi: f.i }); });
    var R = S.hist.records; if (d > 0 && R.win && d > R.win.gd && d >= 5) M.news("A new record win for " + S.mgr.n, sc + " against " + o.n + " is the biggest win of your career. The old one was " + R.win.gf + "–" + R.win.ga + ".", "result", [me.id], { r: 60, mi: f.i, img: "crest" });
    var n = S.mgr.gm = (S.mgr.gm || 0) + 1; if (n === 50 || n % 100 === 0) M.news(S.mgr.n + " reaches " + n + " matches", "The " + sc + " against " + o.n + " was match number " + n + " of " + S.mgr.n + "'s career.", "coach", [me.id], { r: 55, img: "crest" });
  };
  M.onDraw = function (k, tie) {
    var S = M.S, me = S.user.tid, o = tie.a === me ? tie.b : tie.a, c = S.comps[k], one = tie.fx.length === 1, f = M.fxById(tie.fx[0]); if (!f) return;
    M.news(M.clubName(me) + (tie.rd === "Final" ? " face " : " draw ") + M.clubName(o) + " in the " + c.name, tie.rd + (one ? ". One match, " + (f.neutral ? "on neutral ground" : tie.a === me ? "at home" : "away") : ". Two matches, the first " + (tie.a === me ? "at home" : "away")) + ", on " + M.fmtDate(f.d, 1) + ".", c.kind === "euro" ? "europe" : "league", [me, o], { r: tie.rd === "Final" ? 75 : 52, img: "crest" });
  };
  M.afterUserMatch = function (f, us, gf, ga) {
    var S = M.S, opp = us ? f.h : f.a, o = S.c[opp], me = S.c[S.user.tid];
    var got = gf > ga ? 1 : gf < ga ? 0 : f.pens ? (f.pens[us] > f.pens[1 - us] ? 0.75 : 0.35) : 0.5, sur = M.surprise(me.id, opp, f.neutral ? null : !us, got);
    S.mgr.last = (S.mgr.last || []).concat([[S.d, Math.round(sur * 100) / 100, got]]).slice(-10);
    var run = S.mgr.run = S.mgr.run || { w: 0, l: 0, u: 0 }; if (gf > ga) { run.w++; run.u++; run.l = 0; } else if (gf < ga) { run.l++; run.w = 0; run.u = 0; } else { run.w = 0; run.l = 0; run.u++; }
    var sc = gf + "–" + ga, ws = M.why(f), key = function (x) { return x.slice(0, 14); }, why = ws.slice(1).filter(function (x) { return key(x) !== S.mgr.lw; })[0] || ws[0] || ""; S.mgr.lw = key(why);  // not the same reason twice running
    M.mood(M.clamp(Math.round(sur * 4), -3, 3), (gf > ga ? "win against " : gf < ga ? "defeat against " : "draw with ") + o.n);
    M.matchStory(f, us, gf, ga, sur, why);
    if (run.l === 4) { M.news("Pressure grows on " + S.mgr.n, "Four defeats in a row for " + me.n + ". " + why, "coach", [me.id]); M.mood(-3, "four defeats in a row"); }
    if (run.w === 5) { M.news(me.n + " cannot stop winning", "Five wins in a row for " + S.mgr.n + "'s team.", "result", [me.id]); M.mood(3, "five wins in a row"); }
    if (run.u === 10) M.news(me.n + " ten matches unbeaten", S.mgr.n + "'s team have not lost in ten matches.", "result", [me.id]);
  };
  M.sack = function (why) {
    var S = M.S, c = S.c[S.user.tid];
    M.news(c.n + " sack " + S.mgr.n, why, "coach", [c.id]);
    S.mgr.stint.to = S.d; S.mgr.stint.sacked = 1; S.mgr.hist.push(S.mgr.stint); S.mgr.stint = null;
    c.coach = M.newCoach(c); M.styleFor(c.id);
    S.mgr.rep = Math.max(5, S.mgr.rep - 8); S.mgr.was = S.mgr.tid; S.mgr.tid = null; S.user = null; S.mgr.sacked = (S.mgr.sacked || 0) + 1;
    S.mgr.offers = M.jobsFor(S.mgr.rep); S.mgr.sackedWhy = why;
    M.mail("The board", "You have been sacked", why + " Choose a new club from the offers.", { k: "sacked" });
  };
  M.jobsFor = function (rep) {
    var S = M.S, ids = Object.keys(S.c).filter(function (id) { var c = S.c[id]; return !c.guest && id !== S.mgr.was && c.rep <= rep + 8 && c.rep >= rep - 30; });
    M.shuffle(ids);  // two clubs that fit your name, two that are a step down
    var fit = ids.filter(function (id) { return S.c[id].rep >= rep - 7; }), low = ids.filter(function (id) { return S.c[id].rep < rep - 7 && S.c[id].rep >= rep - 20; });
    var out = fit.slice(0, 2).concat(low.slice(0, 2)); ids.forEach(function (id) { if (out.length < 4 && out.indexOf(id) < 0) out.push(id); });
    out.sort(function (a, b) { return S.c[b].rep - S.c[a].rep; });
    if (!out.length) out = Object.keys(S.c).filter(function (id) { return !S.c[id].guest; }).sort(function (a, b) { return S.c[a].rep - S.c[b].rep; }).slice(0, 3);
    return out;
  };

  // ---------- AI transfer news, weekly news ----------
  M.onTransfer = function (r, p) {
    var S = M.S, big = r.fee >= 25e6 || (r.fee >= 12e6 && (S.c[r.t].rep >= 80 || (S.c[r.f] && S.c[r.f].rep >= 80))) || p.ovr >= 84;
    if (S.user && (r.t === S.user.tid || r.f === S.user.tid)) {
      if (r.t === S.user.tid) { M.userLineupAdd(p); S.mgr.stint && (S.mgr.stint.buys = (S.mgr.stint.buys || 0) + 1); }
      M.recordSigning(r);
    }
    if (big || (S.user && (r.t === S.user.tid || r.f === S.user.tid))) {
      var how = r.k === "loan" ? " on loan" : r.k === "ltb" ? " on loan with an option to buy" : r.k === "free" ? " on a free transfer" : " for " + M.money(r.fee);
      M.news(p.n + " joins " + M.clubName(r.t) + how, (r.f ? M.clubName(r.f) : "Free agent") + " → " + M.clubName(r.t) + ". " + p.n + ", " + r.a + ", " + p.pos + ", overall " + p.ovr + ".", "transfers", [r.t, r.f].filter(Boolean), { p: p.id, img: S.user && r.t === S.user.tid ? "signing" : "agreed", r: Math.min(82, 30 + Math.round(r.fee / 2.5e6) + (p.ovr >= 86 ? 10 : 0)) });
    }
  };
  M.userLineupAdd = function (p) { var U = M.S.user; if (U && U.bench.length < 9 && U.bench.indexOf(p.id) < 0) U.bench.push(p.id); };
  M.recordSigning = function (r) {
    var S = M.S, R = S.hist.records;
    if (r.t === S.user.tid && r.fee > ((R.buy && R.buy.fee) || 0)) R.buy = r;
    if (r.f === S.user.tid && r.fee > ((R.sell && R.sell.fee) || 0)) R.sell = r;
  };
  // the clubs a manager cares about: his league, his country's cup, and every club in the competitions he plays in
  M.myWorld = function () {
    var S = M.S; if (!S.user) return {};
    if (S._myW && S._myW.d === S.d && S._myW.t === S.user.tid) return S._myW.set;
    var tid = S.user.tid, c = S.c[tid], set = {};
    (S.leagues[c.lg] ? S.leagues[c.lg].teams : []).forEach(function (t) { set[t] = 1; });
    Object.keys(S.comps).forEach(function (k) {
      var C = S.comps[k], teams = C.teams || [];
      if (teams.indexOf(tid) >= 0 && C.kind !== "league") teams.forEach(function (t) { set[t] = 1; });
    });
    set[tid] = 2;
    S._myW = { d: S.d, t: tid, set: set };
    return set;
  };
  M.relevant = function (n) {
    var w = M.myWorld();
    if (n.big) return true;
    if (!n.c || !n.c.length) return n.g === "league" || n.g === "awards" || n.g === "transfers";
    return n.c.some(function (t) { return w[t]; });
  };
  M.windowSummary = function () {
    var S = M.S, s0 = S.d - 70, w = M.myWorld(), deals = S.tr.log.filter(function (r) { return r.d >= s0 && r.fee > 0 && (!S.user || w[r.t] || w[r.f]); }).sort(function (a, b) { return b.fee - a.fee; });
    if (!deals.length) return;
    var top = deals.slice(0, 3).map(function (r) { return r.n + " (" + M.money(r.fee) + ", " + M.clubName(r.t) + ")"; }).join("; ");
    var tot = deals.reduce(function (s, r) { return s + r.fee; }, 0);
    M.news("The window has closed", deals.length + " transfers involving clubs you face, worth " + M.money(tot) + ". The biggest: " + top + ".", "transfers", deals.slice(0, 3).map(function (r) { return r.t; }));
  };
  M.weeklyNews = function () {
    var S = M.S;
    Object.keys(S.leagues).forEach(function (code) {
      var L = S.leagues[code], t = M.leagueTable(code), a = L.tbl[t[0]], b = L.tbl[t[1]];
      if (!a || a[0] < 8 || L.tier !== 1 || S.comps[code].done) return;
      var me = S.user && S.user.tid, up = me ? t.indexOf(me) : -1, left = (t.length - 1) * 2 - a[0];
      if (up >= 0 && up < 3 && left <= 10 && left > 0 && a[6] - L.tbl[me][6] <= 9) { var lead = up === 0; M.news(lead ? M.clubName(me) + " lead the title race with " + left + " to play" : M.clubName(me) + " are " + (a[6] - L.tbl[me][6] ? M.pts(a[6] - L.tbl[me][6]) + " behind" : "level on points") + " in the title race", M.clubName(t[0]) + " " + a[6] + " points, " + M.clubName(t[1]) + " " + b[6] + ", " + M.clubName(t[2]) + " " + L.tbl[t[2]][6] + ".", "league", [t[0], t[1], t[2]], { r: 58, img: "table", lg: code }); }
      else if (M.chance(0.18)) {
        var gap = a[6] - b[6];
        M.news(gap >= 6 ? M.clubName(t[0]) + " pull clear in " + M.the(L.name) : "Tight at the top of " + M.the(L.name),
          M.clubName(t[0]) + " lead with " + a[6] + " points from " + a[0] + " games, " + (gap ? M.pts(gap) + " ahead of " + M.clubName(t[1]) : "ahead of " + M.clubName(t[1]) + " on goal difference") + ".", "league", [t[0], t[1]], { img: "table", lg: code });
      }
    });
  };
  M.onInjury = function (p, inj) {
    var S = M.S;
    if (M.isUser(p.tid) && inj[1] >= 21 && p.ovr >= M.clubLevel(p.tid)) M.news(p.n + " out for " + M.duration(inj[1]), M.clubName(p.tid) + " lose one of their best players to a " + inj[0].toLowerCase() + ".", "injury", [p.tid], { p: p.id, r: 56 });
    if (M.isUser(p.tid)) M.mail("Medical team", p.n + " is injured", p.n + " has a " + inj[0].toLowerCase() + " and is expected to be out for " + M.duration(inj[1]) + ".");
    else if (p.ovr >= 84 && inj[1] >= 21) M.news(p.n + " out for " + M.duration(inj[1]), M.clubName(p.tid) + " confirm a " + inj[0].toLowerCase() + ".", "injury", [p.tid], { p: p.id });
  };
  M.noteSusp = function (p, why, n) {
    if (!M.isUser(p.tid)) return; var l = M.S.inbox[0], one = p.n + " is banned for " + (n || 1) + " match" + ((n || 1) > 1 ? "es" : "") + " after " + why + ".";
    if (l && l.f === "Competitions office" && l.d === M.S.d) { l.b += " " + one; l.s = "Players suspended"; l.r = 0; return; }
    M.mail("Competitions office", p.n + " is suspended", one); };
  M.duration = function (d) { return d < 14 ? d + " days" : d < 60 ? Math.round(d / 7) + " weeks" : Math.round(d / 30) + " months"; };

  // results: the user's records, upsets
  M.onResult = function (f, m) {
    var S = M.S;
    [0, 1].forEach(function (s) {  // the other clubs feel their results exactly as yours does
      var t = s ? f.a : f.h, o = s ? f.h : f.a, g = s ? f.ag - f.hg : f.hg - f.ag; if (M.isUser(t) || !S.c[t] || !S.c[o]) return;
      var v = M.clamp(Math.round(M.surprise(t, o, f.neutral ? null : !s, g > 0 ? 1 : g < 0 ? 0 : f.pens ? (f.pens[s] > f.pens[1 - s] ? 0.75 : 0.35) : 0.5) * 4), -3, 3); if (v) M.moodOf(t, v);
    });
    if (S.user && (f.h === S.user.tid || f.a === S.user.tid)) {
      var us = f.h === S.user.tid ? 0 : 1, st = S.mgr.stint, gf = us ? f.ag : f.hg, ga = us ? f.hg : f.ag;
      st.p++; st.gf += gf; st.ga += ga; if (gf > ga) st.w++; else if (gf < ga) st.l++; else st.d++;
      M.afterUserMatch(f, us, gf, ga);
      var ps = S.mgr.ps = S.mgr.ps || {};
      (f.lu ? f.lu[us] : []).forEach(function (r) { var x = ps[r[0]] || [S.p[r[0]] ? S.p[r[0]].n : "", 0, 0, 0, S.user.tid]; x[1]++; x[2] += r[3]; x[3] += r[4]; ps[r[0]] = x; M.psMore(x, S.p[r[0]], r[1], r[2] >= 60 && !ga); });
      var R = S.hist.records;
      if (gf - ga > 0 && (!R.win || gf - ga > R.win.gd || (gf - ga === R.win.gd && gf > R.win.gf))) R.win = { i: f.i, d: f.d, gd: gf - ga, gf: gf, ga: ga, o: us ? f.h : f.a, c: f.c };
      if (ga - gf > 0 && (!R.loss || ga - gf > R.loss.gd)) R.loss = { i: f.i, d: f.d, gd: ga - gf, gf: gf, ga: ga, o: us ? f.h : f.a, c: f.c };
      return;
    }
    var h = S.c[f.h], a = S.c[f.a];
    if ((f.hg > f.ag && a.rep - h.rep >= 25) || (f.ag > f.hg && h.rep - a.rep >= 25 && h.rep >= 70)) {
      var w = f.hg > f.ag ? h : a, l = f.hg > f.ag ? a : h;
      if (M.chance(0.5)) M.news("Shock for " + l.n, w.n + " beat " + l.n + " " + Math.max(f.hg, f.ag) + "–" + Math.min(f.hg, f.ag) + " (" + M.compName(f.c) + ").", "result", [w.id, l.id], { f: f.i });
    }
    if (f.ev) {
      var gl = {}; f.ev.forEach(function (e) { if (e[1] === "goal") gl[e[3]] = (gl[e[3]] || 0) + 1; });
      Object.keys(gl).forEach(function (pid) { var p = S.p[pid]; if (gl[pid] >= 3 && p && p.ovr >= 80) M.news("Hat-trick for " + p.n, p.n + " scores " + gl[pid] + " for " + M.clubName(p.tid) + " (" + M.compName(f.c) + ").", "result", [p.tid], { p: p.id }); });
    }
  };
  M.onTrophy = function (cid, w, r) {
    var S = M.S, c = S.comps[cid];
    if (c.kind !== "league" && !(S.user && w === S.user.tid && S.news.some(function (n) { return n.r === 100 && n.d >= S.d - 1 && n.t === M.clubName(w) + " win " + M.the(c.name); }))) M.news(M.clubName(w) + " win " + M.the(c.name), M.clubName(w) + " beat " + M.clubName(r) + " in the final.", "title", [w, r]);
    if (S.user && w === S.user.tid) {
      S.mgr.trophies.push([S.y, cid, w]); if (S.mgr.stint) S.mgr.stint.tr.push([S.y, cid]);
      S.mgr.rep = Math.min(100, S.mgr.rep + (c.kind === "league" ? 8 : cid === "ucl" ? 12 : 4));
      M.mail("The board", "Congratulations", "The board congratulates you on winning " + M.the(c.name) + ".");
    }
  };

  // ---------- awards ----------
  M.seasonScore = function (p) {  // a season's standing (for awards): performances, goals, team success
    var st = p.st; if (st.ap < 10) return 0;
    var avg = st.rt / st.ap, trophies = 0, S = M.S;
    Object.keys(S.comps).forEach(function (k) { var c = S.comps[k]; if (c.winner === p.tid && c.kind !== "po") trophies += c.kind === "league" ? (S.leagues[k].tier === 1 ? 4 : 0.5) : k === "ucl" ? 7 : c.kind === "euro" ? 2.5 : c.kind === "cup" ? 1 : 0.5; });
    var k = p.tid && S.c[p.tid] ? M.clamp(1 + (M.leagueLevel(p.tid) - M.leagueTop()) * 0.045, 0.35, 1) : 1; trophies *= k;  // twenty goals in a small league are not twenty goals in a big one
    return (avg - 6.4) * 14 * k + (st.g * 0.45 + st.a * 0.28) * k + p.ovr * 0.35 + trophies * (S.c[p.tid] ? 0.7 + S.c[p.tid].rep / 200 : 0) + (p.pos === "GK" ? 4 : 0) + Math.min(st.ap, 45) * 0.06;
  };
  M.seasonReview = function () {
    var S = M.S, y = S.y, H = { y: y, lg: {}, cup: {}, eu: {}, aw: {} };
    Object.keys(S.leagues).forEach(function (code) {
      var t = M.leagueTable(code), L = S.leagues[code];
      var ps = Object.keys(S.p).map(function (id) { return S.p[id]; }).filter(function (p) { return p.tid && S.c[p.tid] && S.c[p.tid].lg === code && p.st.lg > 0; });
      var ts = ps.slice().sort(function (a, b) { return b.st.lgg - a.st.lgg || a.st.lg - b.st.lg; })[0];
      var poty = ps.slice().sort(function (a, b) { return M.seasonScore(b) - M.seasonScore(a); })[0];
      var yng = ps.filter(function (p) { return M.age(p) <= 21; }).sort(function (a, b) { return M.seasonScore(b) - M.seasonScore(a); })[0];
      H.lg[code] = { ch: t[0], ru: t[1], tab: t.map(function (tid) { return [tid].concat(L.tbl[tid].slice(0, 7)); }),
        ts: ts ? [ts.id, ts.n, ts.tid, ts.st.lgg] : null, po: poty ? [poty.id, poty.n, poty.tid] : null, yp: yng ? [yng.id, yng.n, yng.tid] : null };
      if (L.tier === 1 && poty) M.news(poty.n + " is " + (/^the /.test(M.the(L.name)) ? "the " : "") + L.name + " Player of the Season", (ts ? ts.n + " wins the golden boot with " + ts.st.lgg + " goals. " : "") + (yng ? yng.n + " is Young Player of the Season." : ""), "awards", [poty.tid], { p: poty.id, r: S.user && S.c[S.user.tid].lg === code ? 46 : 14 });
    });
    Object.keys(S.comps).forEach(function (k) { var c = S.comps[k]; if (c.winner && c.kind !== "league" && c.kind !== "po") (c.kind === "euro" || k === "usc" ? H.eu : H.cup)[k] = [c.winner, c.runner || null]; });
    // European golden shoe (league goals)
    var all = Object.keys(S.p).map(function (id) { return S.p[id]; }).filter(function (p) { return p.tid && p.st.ap > 0; });
    var sw = function (p) { var c = S.c[p.tid]; return !c || !S.leagues[c.lg] || S.leagues[c.lg].tier !== 1 ? 0 : /^(eng|esp|ger|ita|fra)\./.test(c.lg) ? 2 : 1.5; }, gs = all.slice().sort(function (a, b) { return b.st.lgg * sw(b) - a.st.lgg * sw(a) || a.st.lg - b.st.lg; })[0];  // as in the real award: goals in the five big leagues count double
    if (gs) H.aw.shoe = [gs.id, gs.n, gs.tid, gs.st.lgg];
    S.bdoCand = all.map(function (p) { return [p.id, M.seasonScore(p)]; }).filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 30)
      .map(function (x) { var p = S.p[x[0]]; return [p.id, p.n, p.tid, Math.round(x[1] * 10) / 10, p.st.g, p.st.a, Math.round(p.st.rt / p.st.ap * 100) / 100, M.age(p) <= 21 ? 1 : 0, p.pos === "GK" ? 1 : 0]; });
    S.hist.seasons.push(H);
    // board's end-of-season verdict and the user's season line
    if (S.user) {
      var c = S.c[S.user.tid], tab = M.leagueTable(c.lg);
      H.user = { tid: S.user.tid, lg: c.lg, pos: tab.indexOf(S.user.tid) + 1 };
      var men = c.sq.concat(c.lo || []).map(function (id) { return S.p[id]; }).filter(function (p) { return p && p.st.ap >= 10; }), T1 = function (f) { var p = men.slice().sort(function (a, b) { return f(b) - f(a); })[0]; return p ? [p.id, p.n, f(p)] : null; };
      H.user.best = T1(function (p) { return Math.round(p.st.rt / p.st.ap * 100) / 100; }); H.user.top = T1(function (p) { return p.st.g; }); H.user.men = M.seasonMen(y, S.user.tid); H.user.aims = S.obj.list.map(function (o) { var r = M.objStatus(o); return [o.t, r[1], Math.round(r[0] * 100) / 100]; });
      var rw = S.leagues[c.lg].tbl[c.id];
      M.news(H.user.pos === 1 ? c.n + " are champions: the season in numbers" : c.n + " end the season in " + M.ord(H.user.pos) + " place", rw[1] + " wins, " + rw[2] + " draws and " + rw[3] + " defeats, " + M.pts(rw[6]) + "." + (H.user.top ? " " + H.user.top[1] + " scored most, with " + H.user.top[2] + " goals in all competitions." : "") + (H.user.best ? " " + H.user.best[1] + " had the best average rating: " + H.user.best[2].toFixed(2) + "." : ""), "title", [c.id], H.user.best ? { p: H.user.best[0], r: 72, big: 1 } : { r: 72, big: 1 });
      var sc = 0, wt = 0; S.obj.list.forEach(function (o) { var r = M.objStatus(o); sc += r[0] * o.w; wt += o.w; });
      var grade = sc / wt, conf0 = S.mgr.conf, eR = c.exp || M.expectedRank(c.id);
      S.mgr.rep = Math.round(M.clamp(S.mgr.rep + (grade - 0.55) * 14, 1, 100));
      S.mgr.conf = Math.round(M.clamp(S.mgr.conf * 0.5 + grade * 100 * 0.5, 0, 100));
      if (grade < 0.3 && S.mgr.stint.p >= 20 && (conf0 < 38 || M.fate(S.user.tid) === "down" && eR <= tab.length - 6)) { M.sack("The board judged the season a failure: " + (M.fate(S.user.tid) === "down" ? "relegated with a squad that was expected to finish " + M.ord(eR) : M.ord(H.user.pos) + " place, with a squad that was expected to finish " + M.ord(eR)) + "."); }
      else if (M.fate(S.user.tid) === "down") M.mail("The board", "End-of-season review", "We are relegated, and that hurts. The board keeps faith in you, and expects us to come straight back up.");
      else if (M.fate(S.user.tid) === "up") M.mail("The board", "End-of-season review", "Promotion! The board is delighted and thanks you for a season nobody here will forget.");
      else M.mail("The board", "End-of-season review", grade >= 0.8 ? "An excellent season. The board is delighted." : grade >= 0.55 ? "A solid season. The board expects progress next year." : "A disappointing season. The board expects a clear improvement.");
      if (S.user && grade >= 0.8) {  // interest from bigger clubs
        var big = Object.keys(S.c).filter(function (id) { var x = S.c[id]; return !x.guest && x.rep > c.rep + 4 && x.rep <= S.mgr.rep + 12; });
        if (big.length && M.chance(0.6)) M.jobOffer(M.pick(big));
      }
    }
    M.qualify();
  };

  // European places for next season and the clubs moving between divisions
  M.qualify = function () {
    var S = M.S, q = { ucl: [], uel: [], uecl: [] }, used = {};
    Object.keys(M.EURO_SLOTS).forEach(function (cc) {
      var code = cc + ".1"; if (!S.leagues[code]) return;
      var t = M.leagueTable(code), sl = M.EURO_SLOTS[cc], i = 0, cupW = S.comps[cc + ".cup"] && S.comps[cc + ".cup"].winner;
      for (var a = 0; a < sl[0]; a++) { q.ucl.push(t[i]); used[t[i++]] = 1; }
      var uelN = sl[1];
      if (cupW && !used[cupW] && S.c[cupW].lg === code) { q.uel.push(cupW); used[cupW] = 1; uelN--; }
      else if (cupW && !used[cupW] && S.c[cupW].lg !== code && uelN > 0) { q.uel.push(cupW); used[cupW] = 1; uelN--; }
      while (uelN > 0 && i < t.length) { if (!used[t[i]]) { q.uel.push(t[i]); used[t[i]] = 1; uelN--; } i++; }
      var cN = sl[2];
      while (cN > 0 && i < t.length) { if (!used[t[i]]) { q.uecl.push(t[i]); used[t[i]] = 1; cN--; } i++; }
    });
    // title holders: Champions League / Europa League winners get a Champions League place
    ["ucl", "uel"].forEach(function (k) { var w = S.comps[k] && S.comps[k].winner; if (w && !used[w]) { q.ucl.push(w); used[w] = 1; } else if (w && q.ucl.indexOf(w) < 0) { ["uel", "uecl"].forEach(function (z) { var i = q[z].indexOf(w); if (i >= 0) q[z].splice(i, 1); }); q.ucl.push(w); } });
    // guest clubs fill the rest, ranked by squad strength and a little luck (their leagues are not simulated)
    var guests = Object.keys(S.c).filter(function (id) { return S.c[id].guest && !used[id] && q.ucl.indexOf(id) < 0; }).sort(function (a, b) { return (M.clubLevel(b) + M.gauss() * 1.5) - (M.clubLevel(a) + M.gauss() * 1.5); });
    ["ucl", "uel", "uecl"].forEach(function (k) {
      while (q[k].length > 36) { var x = q[k].pop(); if (k === "ucl") q.uel.unshift(x); else if (k === "uel") q.uecl.unshift(x); }
      while (q[k].length < 36 && guests.length) q[k].push(guests.shift());
    });
    S.qual = q;
    S.usc = [S.comps.ucl && S.comps.ucl.winner, S.comps.uel && S.comps.uel.winner].filter(Boolean);
    if (S.usc.length === 2 && S.usc[0] === S.usc[1]) S.usc = [];
    var lw = S.lastWinners = {};
    Object.keys(S.leagues).forEach(function (code) { var t = M.leagueTable(code); lw[code] = t[0]; lw[code + ":2"] = t[1]; });
    Object.keys(S.comps).forEach(function (k) { if (S.comps[k].kind === "cup") lw[k] = S.comps[k].winner; });
    // promotion and relegation
    var moves = [];
    M.PROMO.forEach(function (pr) {
      var top = M.leagueTable(pr.top), sec = M.leagueTable(pr.sec).filter(function (t) { return !M.reserveTeam(S.c[t].n); });
      var down = top.slice(top.length - pr.down), up = sec.slice(0, pr.up);
      var po = S.comps[pr.sec.split(".")[0] + ".po"], rpo = S.comps[pr.sec.split(".")[0] + ".rpo"];
      if (po && po.winner) up.push(po.winner);
      if (rpo && rpo.winner) { var loser = rpo.teams[0] === rpo.winner ? rpo.teams[1] : rpo.teams[0]; if (top.indexOf(rpo.winner) < 0) { up.push(rpo.winner); down.push(loser); } }
      moves.push({ top: pr.top, sec: pr.sec, up: up, down: down });
    });
    S.moves = moves;
    S.promoted = []; moves.forEach(function (m) { S.promoted = S.promoted.concat(m.up); });
  };

  M.bdoNominees = function () {
    var S = M.S; if (!S.bdoCand || !S.bdoCand.length) return;
    var names = S.bdoCand.slice(0, 30).map(function (x) { return x[1]; });
    M.news("Ballon d'Or: the 30 nominees", "The nominees for the " + M.slabel(S.y - 1) + " season: " + names.join(", ") + ".", "awards", []);
    S.bdoCand.forEach(function (x) { if (S.user && S.p[x[0]] && S.p[x[0]].tid === S.user.tid) { M.mail("Press office", S.p[x[0]].n + " nominated for the Ballon d'Or", S.p[x[0]].n + " is one of the 30 nominees for the Ballon d'Or."); S.p[x[0]].mor = Math.min(99, S.p[x[0]].mor + 6); } });
  };
  M.bdoCeremony = function () {
    var S = M.S, C = S.bdoCand; if (!C || !C.length) return;
    var ranked = C.map(function (x) { return [x, x[3] + M.gauss() * 1.2]; }).sort(function (a, b) { return b[1] - a[1]; }).map(function (x) { return x[0]; });
    var w = ranked[0], kopa = ranked.filter(function (x) { return x[7]; })[0], yashin = C.filter(function (x) { return x[8]; })[0];
    var rec = { y: S.y - 1, top: ranked.slice(0, 10).map(function (x) { return [x[0], x[1], x[2]]; }), kopa: kopa ? [kopa[0], kopa[1], kopa[2]] : null, yashin: yashin ? [yashin[0], yashin[1], yashin[2]] : null };
    S.hist.bdo.push(rec);
    var p = S.p[w[0]];
    if (p) { p.bdo = (p.bdo || 0) + 1; p.mor = 99; }
    M.news(w[1] + " wins the Ballon d'Or", w[1] + " (" + M.clubName(w[2]) + ") is the best player of " + M.slabel(S.y - 1) + ". " + ranked[1][1] + " is second and " + ranked[2][1] + " third." + (kopa ? " The Kopa Trophy for the best young player goes to " + kopa[1] + "." : "") + (yashin ? " The Yashin Trophy goes to " + yashin[1] + "." : ""), "awards", [w[2]], { p: w[0], big: 1 });
    if (S.user && w[2] === S.user.tid) M.mail("Press office", "Ballon d'Or for " + w[1], "Your player " + w[1] + " has won the Ballon d'Or.");
    S.bdoCand = null;
  };

  // ---------- retirements and regens ----------
  M.retireChance = function (p) {
    var a = M.age(p);
    if (a < 33) return p.tid ? 0 : (a >= 31 && p.fa && M.S.d - p.fa > 300 ? 0.6 : 0);
    var base = { 33: 0.1, 34: 0.22, 35: 0.38, 36: 0.55, 37: 0.72, 38: 0.85 }[a] || 0.95;
    if (p.ovr >= 82) base *= 0.6; else if (p.ovr < 65) base *= 1.3;
    if (!p.tid) base = Math.min(0.97, base * 1.6);
    return Math.min(0.97, base);
  };
  M.announceRetirements = function () {
    var S = M.S; S.retiring = [];
    Object.keys(S.p).forEach(function (id) {
      var p = S.p[id]; if (p.ya || p.ret) return;
      if (!p.pre && M.chance(M.retireChance(p))) { S.retiring.push(p.id); p.retNext = 1; }
    });
    var stars = S.retiring.map(function (id) { return S.p[id]; }).filter(function (p) { return p.peak >= 84; }).sort(function (a, b) { return b.peak - a.peak; });
    stars.slice(0, 5).forEach(function (p) { M.news(p.n + " announces his retirement", p.n + ", " + M.age(p) + ", will retire at the end of the season" + (p.tid ? " after his time at " + M.clubName(p.tid) : "") + ".", "retire", p.tid ? [p.tid] : [], { p: p.id }); });
    if (S.user) {
      var mine = S.retiring.map(function (id) { return S.p[id]; }).filter(function (p) { return p.tid === S.user.tid; });
      if (mine.length) M.mail("Director of football", "Retirements", mine.map(function (p) { return p.n; }).join(", ") + (mine.length > 1 ? " are" : " is") + " retiring this summer.");
    }
  };
  // every summer a new generation comes through: as many as have left the game, with the spread of talent the real world
  // had among 18 to 21 year olds when the career began
  M.intake = function () {
    var S = M.S, R = S.ref || (S.ref = {}), all = Object.keys(S.p).map(function (id) { return S.p[id]; });
    if (!R.pot) { R.pot = all.filter(function (p) { var a = M.age(p); return a >= 18 && a <= 21; }).map(function (p) { return p.pot; }).sort(function (a, b) { return b - a; }); R.n = R.n || all.length; }
    var full = { 16: 40, 17: 150, 18: 350, 19: 490, 20: 510 }, ages = [];  // how many there should be of every age; years with too few get more
    all.forEach(function (p) { var a = M.age(p); if (!p.ya && full[a]) full[a]--; });
    Object.keys(full).forEach(function (a) { for (var i = 0; i < Math.min(250, full[a]); i++) ages.push(+a); });
    M.shuffle(ages); ages.length = Math.min(ages.length, 720);
    var k0 = ages.length, short = R.n - all.filter(function (p) { return !p.ya; }).length - k0; for (var x = 0; x < Math.min(420, short); x++) ages.push(M.ri(18, 20));  // the rest of the gap: ordinary players, no extra stars
    var k = ages.length, clubs = Object.keys(S.c).filter(function (id) { return !M.isUser(id); }), got = {}, lv = {}; clubs.forEach(function (id) { lv[id] = M.clubLevel(id); });
    if (!clubs.length || !R.pot.length) return;
    for (var i = 0; i < k; i++) {
      var q = i < k0 ? (i + M.rnd()) / k0 : 0.3 + 0.7 * M.rnd(), pot = R.pot[Math.min(R.pot.length - 1, Math.floor(q * R.pot.length))] + M.ri(-1, 1), pos = M.wpick(["GK", "CB", "RB", "LB", "CDM", "CM", "CAM", "RW", "LW", "ST"], [10, 18, 9, 9, 9, 13, 6, 8, 8, 13]);
      if (pot >= 82) pot--; var age = ages[i], best = null, bv = -1e9;
      for (var t = 0; t < 14; t++) {  // academies bring through what their club is short of; the best talents grow up at better clubs
        var id = clubs[Math.floor(M.rnd() * clubs.length)], c = S.c[id]; if (c.sq.length >= 29) continue;
        var g = M.needs(c)[M.PG[pos]], v = -Math.abs(lv[id] - (pot - 3)) * 0.5 + (g.want - g.count) * 1.2 - (got[id] || 0) * 1.5 + (23 - c.sq.length) * 0.9; if (v > bv) { bv = v; best = id; }
      }
      if (!best) continue;
      got[best] = (got[best] || 0) + 1;
      var o = Math.round(M.clamp(pot - [14, 12.6, 10.9, 9.2, 7.6][age - 16] + M.gauss() * 2, 46, 80));
      var p = M.genSquadPlayer(S.c[best], { ovr: o, pot: Math.max(o, pot), age: age, pos: pos, youth: 1 }); p.w = M.roundWage(M.baseWage(p, best) * 0.8); p.role = 4;
    }
  };

  // ---------- new season (1 July) ----------
  M.ownIds = function () { var S = M.S, c = S.c[S.user.tid]; return c.sq.concat(c.lo || []).filter(function (id) { var p = S.p[id]; return p && (p.tid === c.id && !p.own || p.own === c.id); }); };
  M.newSeason = function () {
    var S = M.S, y = M.seasonOf(S.d), prev = S.y, money = S.user ? M.moneyNow() : null; if (money) { money.y = prev; money.next = M.moneyNext(money); }
    var ns0 = S.user ? M.ownIds() : null, back0 = S.user ? (S.c[S.user.tid].lo || []).slice() : [], lo0 = S.user ? S.c[S.user.tid].sq.filter(function (id) { return S.p[id] && S.p[id].own; }) : [], u0 = S.user ? S.user.tid : null, ov0 = {}; if (ns0) ns0.forEach(function (id) { ov0[id] = [S.p[id].n, S.p[id].ovr, S.p[id].pos]; }); lo0.forEach(function (id) { ov0[id] = [S.p[id].n, S.p[id].ovr, S.p[id].pos]; });
    M.review(0.2, true);
    M.potentialReview();
    // close every player's season
    Object.keys(S.p).forEach(function (id) { var p = S.p[id]; if (!p.ya) M.archiveStint(p); p.ycs = 0; p.renewTried = 0; p.sus = 0; });
    // loans end (options to buy first)
    Object.keys(S.p).forEach(function (id) {
      var p = S.p[id]; if (!p.own) return;
      if (p.lbf && S.c[p.tid]) {
        var buyer = S.c[p.tid];
        var want = M.isUser(p.tid) ? (S.user.ltb && S.user.ltb[p.id]) : (p.ovr >= M.clubLevel(p.tid) - 2 && buyer.tb >= p.lbf);
        if (want && buyer.bal > -5e7) { var own = p.own, fee = p.lbf; M.endLoan(p); var dem = M.renewDemand(p, buyer.id); M.transfer(p, buyer.id, fee, { w: dem.w, y: dem.y }); void own; return; }
      }
      M.endLoan(p);
    });
    // retirements
    (S.retiring || []).forEach(function (pid) {
      var p = S.p[pid]; if (!p) return;
      if (p.tid) M.removeFromClub(p);
      S.hist.ret = S.hist.ret || [];
      if (p.peak >= 80) S.hist.ret.push([p.id, p.n, p.peak, prev, p.flag]);
      M.keepGone(p); delete S.p[pid];
    });
    S.retiring = [];
    // free agents who were never signed and are old leave the game quietly
    Object.keys(S.p).forEach(function (id) { var p = S.p[id]; if (!p.tid && !p.ya && p.fa != null && S.d - p.fa > 300) { M.keepGone(p); delete S.p[id]; } }); M.trimGone();  // they carry on below the leagues in this game
    // contracts that ended: pre-contracts first, then everyone else leaves as a free agent
    Object.keys(S.p).forEach(function (id) {
      var p = S.p[id]; if (p.ya || p.tid && p.ce >= y || !p.tid && !p.pre) return;
      if (p.pre && S.c[p.pre.to]) { if (M.isUser(p.tid)) M.mail("Director of football", p.n + " has left", p.n + " joins " + M.clubName(p.pre.to) + " on a free transfer."); var pr = p.pre; delete p.pre; M.transfer(p, pr.to, 0, { w: pr.w, y: pr.y, role: pr.role, free: true }); return; }
      if (M.isUser(p.tid)) M.mail("Director of football", p.n + " has left", p.n + "'s contract ended and he has left the club.");
      M.release(p, false);
    });
    Object.keys(S.c).forEach(function (id) { S.c[id]._nd = null; S.c[id].in3 = 0; }); M.aiFreeStars(0.55);  // the biggest clubs are on the phone the same morning
    var lg0 = {}; Object.keys(S.c).forEach(function (id) { lg0[id] = S.c[id].lg; });
    // promotion and relegation
    (S.moves || []).forEach(function (mv) {
      var T = S.leagues[mv.top], Q = S.leagues[mv.sec];
      mv.down.forEach(function (t) { T.teams.splice(T.teams.indexOf(t), 1); Q.teams.push(t); S.c[t].lg = mv.sec; });
      mv.up.forEach(function (t) { Q.teams.splice(Q.teams.indexOf(t), 1); T.teams.push(t); S.c[t].lg = mv.top; });
      if (mv.up.length) M.news("Promoted to " + M.the(T.name), mv.up.map(M.clubName).join(", ") + " go up. " + mv.down.map(M.clubName).join(", ") + " go down.", "league", mv.up.concat(mv.down));
    });
    (S.moves || []).forEach(function (mv) {  // relegation costs a club its best players and some of its name; promotion brings both
      mv.up.forEach(function (t) { S.c[t].rep = Math.min(99, S.c[t].rep + 3); });
      mv.down.forEach(function (t) {
        S.c[t].rep = Math.max(10, S.c[t].rep - 4); if (M.isUser(t)) return;
        var lv = S.leagues[mv.sec].teams.reduce(function (s, id) { return s + M.clubLevel(id); }, 0) / S.leagues[mv.sec].teams.length;
        M.squadOf(t).forEach(function (p) { if (!p.own && p.ovr > lv + 5 && M.chance(0.75)) { p.req = 1; p.tl = 1; } });
      });
    });
    S.moves = null;
    if (S.user) { S.mgr.money = (S.mgr.money || []).concat([money]).slice(-16); S.mgr.pz = {}; }
    // reputation drifts towards how good each club is now
    Object.keys(S.c).forEach(function (id) {
      var c = S.c[id], lvl = M.clubLevel(id), target = 55 + (lvl - 78) * 3.2 + (c.lg === "eng.1" ? 4 : 0);
      var won = Object.keys(c.titles).reduce(function (s, k) { return s + (c.titles[k].indexOf(prev) >= 0 ? (k === "ucl" ? 4 : S.leagues[k] ? 2 : 1) : 0); }, 0);
      c.rep = Math.round(M.clamp(c.rep + (target - c.rep) * 0.08 + won, 10, 99));
      var inc = c.fin.tv + c.fin.gate + c.fin.prize + c.fin.spon, div = (M.LEAGUE_MONEY[c.lg] || 5) * 1e6 / ((M.LEAGUE_MONEY[lg0[id]] || 5) * 1e6);
      c.inc = Math.round(inc * (0.4 + 0.6 * M.clamp(div, 0.1, 6)));  // what the club can expect to earn next season (promotion and relegation change it)
      if (!M.isUser(id) && c.bal > c.inc * 0.8) c.bal = M.roundFee(c.bal - (c.bal - c.inc * 0.8) * 0.5);  // owners put spare money into the stadium, the academy and debts
      c.fin = { tv: 0, gate: 0, prize: 0, spon: 0, tin: 0, tout: 0, wages: 0, run: 0 };
      c.tb = M.roundFee(Math.max(2e5, c.bal * (0.3 + c.rep / 400)));
      var wt = c.inc * (0.42 + c.rep / 1000) / 52 + Math.max(0, c.bal) * 0.04 / 52;  // the wage budget follows income, step by step
      c.wb = M.roundWage(M.clamp(wt, c.wb * (div < 0.6 ? 0.55 : 0.88), c.wb * (div > 1.6 ? 2 : 1.12)));
      c.exp = 0; c.lose = []; c.bor = 0; c.out3 = 0; c.in3 = 0; c._nd = null;
      c.sq.forEach(function (pid) { var p = S.p[pid]; if (p && p.tid === id) p.role = M.roleFor(p, c); });
    });
    M.intake();
    Object.keys(S.c).forEach(function (id) {
      var c = S.c[id];
      if (!M.isUser(id)) M.fillGaps(c, true);
      while (c.sq.length < (M.isUser(id) ? 18 : 22)) M.genSquadPlayer(c, { pos: M.thinPos(c), age: M.ri(18, 20), youth: 1 });
    });
    Object.keys(S.p).forEach(function (id) { var p = S.p[id]; p.lr = []; p.st = M.emptyStats(); if (p.prom) { p.prom.g = 0; p.prom.mn = 0; } if (p.tid) { p.frm = 6.7; p.fit = 100; } });
    // fixtures of the new season
    S.fx = S.fx.filter(function (f) { return S.user && (f.h === S.user.tid || f.a === S.user.tid) || f.final; }).map(function (f) { return M.slimFx(f); });
    S.oldFx = (S.oldFx || []).concat(S.fx).slice(-700);
    S.fx = [];
    M.startSeason(y);
    S._played = 1; S._sore = null; S._idxD = null;
    Object.keys(S.c).forEach(function (id) { if (!M.isUser(id)) M.styleFor(id); });
    Object.keys(S.leagues).forEach(function (k) { M.setExpected(k); });
    if (S.user) {
      M.setObjectives();
      var c = S.c[S.user.tid];
      M.mail("The board", "Objectives for " + M.slabel(y), S.obj.list.map(function (o) { return o.t; }).join(". ") + ". Transfer budget: " + M.money(c.tb) + ". Wage budget: " + M.money(c.wb) + " a week.");
      if (S.user.ltb) S.user.ltb = {};
      S.user.hab = [];  // a summer later nobody still knows your plan by heart
      if (ns0 && u0 === S.user.tid) {
        var now = {}, out = [], inn = [], up = []; M.ownIds().forEach(function (id) { now[id] = 1; if (!ov0[id]) inn.push([id, S.p[id].gen && M.age(S.p[id]) < 21 ? "from the academy" : "on a free transfer"]); });
        ns0.forEach(function (id) { var p = S.p[id]; if (now[id]) { if (p.ovr !== ov0[id][1]) up.push([id, ov0[id][1], p.ovr]); if (back0.indexOf(id) >= 0 && p.tid === c.id) inn.push([id, "back from loan"]); return; } out.push([id, ov0[id][0], ov0[id][1], ov0[id][2], !p || p.ret ? "retired" : p.tid ? "to " + M.clubName(p.tid) : "contract ended"]); });
        lo0.forEach(function (id) { var p = S.p[id]; if (p && !now[id]) out.push([id, ov0[id][0], ov0[id][1], ov0[id][2], "loan ended"]); });
        var by = function (a, b) { return b[2] - a[2]; }; up.sort(function (a, b) { return Math.abs(b[2] - b[1]) - Math.abs(a[2] - a[1]); });
        S.user.ns = { y: y, out: out.sort(by).slice(0, 14), inn: inn.slice(0, 14), up: up.slice(0, 6) };
      }
    }
    M.news("The " + M.slabel(y) + " season begins", "Fixtures for every league, cup and European competition are out.", "league");
  };
  // ---------- numbers that stay: every player's season, and the best of the whole career ----------
  // S.mgr.ps row: [name, matches, goals, assists, club, rated matches, sum of ratings, clean sheets, position, best overall, country]
  M.psMore = function (x, p, rt, clean) {
    while (x.length < 11) x.push(x.length < 8 ? 0 : null);
    x[5]++; x[6] = Math.round((x[6] + rt) * 10) / 10; if (p) { if (clean && M.lineOf(p.pos) <= 1) x[7]++; x[8] = p.pos; x[9] = Math.max(x[9] || 0, p.ovr); x[10] = p.flag || null; }
  };
  M.lineOf = function (pos) { return pos === "GK" ? 0 : /B$/.test(pos) ? 1 : /M$/.test(pos) ? 2 : 3; };  // goalkeeper, defender, midfielder, striker (wingers are up front)
  M.BIG5 = ["eng.1", "esp.1", "ger.1", "ita.1", "fra.1"];
  function leagueThen() {  // club -> division, season by season
    var S = M.S, by = {}; S.hist.seasons.forEach(function (H) { var m = by[H.y] = {}; Object.keys(H.lg).forEach(function (k) { H.lg[k].tab.forEach(function (r) { m[r[0]] = k; }); }); });
    if (!by[S.y]) { var n = by[S.y] = {}; Object.keys(S.leagues).forEach(function (k) { S.leagues[k].teams.forEach(function (t) { n[t] = k; }); }); }
    return by;
  }
  // a player's numbers in this career; rn, rs: matches and ratings for clubs of the five big leagues
  M.sumOf = function (p, then) {
    var o = { ap: 0, g: 0, a: 0, cs: 0, rn: 0, rs: 0 }, add = function (y, t, ap, g, a, rs, cs) { o.ap += ap; o.g += g; o.a += a; o.cs += cs || 0; if (then && M.BIG5.indexOf((then[y] || {})[t]) >= 0) { o.rn += ap; o.rs += rs; } };
    (p.car || []).forEach(function (r) { add(r[0], r[1], r[2], r[3], r[4], r[5] * r[2], r[7]); }); if (p.st && p.st.ap) add(M.S.y, p.tid, p.st.ap, p.st.g, p.st.a, p.st.rt, p.st.cs); return o;
  };
  // S.hist.gone row: players who left the game, [id, name, country, position, last club, best overall, matches, goals, assists, clean sheets, rated matches, sum of ratings]
  M.keepGone = function (p) {
    var S = M.S; S._then = S._then || leagueThen(); var o = M.sumOf(p, S._then), l = p.car[p.car.length - 1]; if (o.ap < 30) return;
    (S.hist.gone = S.hist.gone || []).push([p.id, p.n, p.flag || null, p.pos, p.tid || (l && l[1]) || null, Math.max(p.peak || 0, p.ovr), o.ap, o.g, o.a, o.cs, o.rn, Math.round(o.rs)]);
  };
  M.trimGone = function () {  // only those who can still be in a list
    var S = M.S, L = S.hist.gone; S._then = null; if (!L || L.length < 160) return; var keep = {}, top = function (l, f) { l.slice().sort(function (a, b) { return f(b) - f(a); }).slice(0, 20).forEach(function (r) { keep[r[0]] = 1; }); };
    [6, 7, 8, 5].forEach(function (i) { top(L, function (r) { return r[i]; }); }); top(L.filter(function (r) { return r[3] === "GK"; }), function (r) { return r[9]; });
    [0, 1, 2, 3].forEach(function (g) { top(L.filter(function (r) { return M.lineOf(r[3]) === g && r[10] >= 30; }), function (r) { return r[11] / r[10]; }); });
    S.hist.gone = L.filter(function (r) { return keep[r[0]]; });
  };
  // the ten best: g, a, ap, gk, df, md, fw, avg, ovr; mine = players under this manager, otherwise the whole game
  M.allTime = function (mine) {
    var S = M.S, L = [];
    if (mine) { var ps = S.mgr.ps || {}; Object.keys(ps).forEach(function (id) { var x = ps[id], p = S.p[id]; if (x[1]) L.push({ id: +id, n: p ? p.n : x[0], flag: p ? p.flag : x[10], pos: p ? p.pos : x[8], tid: x[4], ap: x[1], g: x[2], a: x[3], rn: x[5] || 0, rs: x[6] || 0, cs: x[7] || 0, ovr: x[9] || 0, now: !!p }); }); }
    else {
      var then = leagueThen(); Object.keys(S.p).forEach(function (id) { var p = S.p[id]; if (p.ya) return; var o = M.sumOf(p, then); if (!o.ap) return; o.id = p.id; o.n = p.n; o.flag = p.flag; o.pos = p.pos; o.tid = p.tid || (p.car.length ? p.car[p.car.length - 1][1] : null); o.ovr = Math.max(p.peak || 0, p.ovr); o.now = true; L.push(o); });
      (S.hist.gone || []).forEach(function (r) { L.push({ id: r[0], n: r[1], flag: r[2], pos: r[3], tid: r[4], ovr: r[5], ap: r[6], g: r[7], a: r[8], cs: r[9], rn: r[10], rs: r[11], now: false }); });
    }
    var most = L.reduce(function (m, x) { return Math.max(m, x.rn); }, 0), need = Math.max(3, Math.min(mine ? 40 : 100, Math.round(most * 0.3)));
    L.forEach(function (x) { x.avg = x.rn >= need ? Math.round(x.rs / x.rn * 100) / 100 : 0; });
    var pick = function (n, l) { return L.filter(function (x) { return x[n] > 0 && (l == null || x.pos && M.lineOf(x.pos) === l); }).sort(function (a, b) { return b[n] - a[n] || b.avg - a.avg || a.ap - b.ap; }).slice(0, 10); };
    return { need: need, n: L.length, g: pick("g"), a: pick("a"), ap: pick("ap"), gk: pick("avg", 0), df: pick("avg", 1), md: pick("avg", 2), fw: pick("avg", 3), avg: pick("avg"), ovr: pick("ovr") };
  };
  // every man of one season at one club: [id, name, position, matches, goals, assists, clean sheets or null, average or null, yellow cards or null, matches/goals/assists in this career until then, club he was lent to or 0, gone 1]
  M.seasonMen = function (y, tid) {
    var S = M.S, now = y === S.y, out = [], sq = now && S.c[tid] ? S.c[tid].sq : [];
    Object.keys(S.p).forEach(function (id) {
      var p = S.p[id], here = [0, 0, 0, 0, 0], away = [0, 0, 0, 0, 0], tot = [0, 0, 0], known = 1, lent = null, yc = null; if (p.ya) return; var mine = now && p.own === tid;
      (p.car || []).forEach(function (r) {
        if (r[0] > y) return; tot[0] += r[2]; tot[1] += r[3]; tot[2] += r[4]; if (r[0] !== y) return; var b = r[1] === tid ? here : mine ? away : null; if (!b) return; if (b === away) lent = r[1];
        b[0] += r[2]; b[1] += r[3]; b[2] += r[4]; b[4] += r[5] * r[2]; if (r[7] == null) known = 0; else b[3] += r[7];
      });
      var st = p.st; if (now && st && st.ap) { tot[0] += st.ap; tot[1] += st.g; tot[2] += st.a; var c = p.tid === tid ? here : mine ? away : null; if (c) { if (c === away) lent = p.tid; else yc = st.yc; c[0] += st.ap; c[1] += st.g; c[2] += st.a; c[3] += st.cs; c[4] += st.rt; } }
      if (mine && !lent) lent = p.tid; var row = function (b, l, gone) { out.push([p.id, p.n, p.pos, b[0], b[1], b[2], known ? b[3] : null, b[0] ? Math.round(b[4] / b[0] * 100) / 100 : null, yc, tot[0], tot[1], tot[2], l || 0, gone ? 1 : 0]); };
      if (here[0] || sq.indexOf(p.id) >= 0) row(here, 0, now && p.tid !== tid); if (mine) row(away, lent, 0);
    });
    return out.sort(function (a, b) { return M.POS.indexOf(a[2]) - M.POS.indexOf(b[2]) || b[3] - a[3]; });
  };
  M.slimFx = function (f) { return { i: f.i, d: f.d, c: f.c, rd: f.rd, h: f.h, a: f.a, hg: f.hg, ag: f.ag, pens: f.pens, et: f.et, ev: f.ev, y: M.S.y }; };
})(MG);

/* Overplay Manager engine, part 5: saving and loading. Caches (keys starting with "_") are never saved. */
"use strict";
var MG = (typeof MG !== "undefined" && MG) || {};
(function (M) {
  M.serialize = function (S) {
    return JSON.stringify(S || M.S, function (k, v) { return k.charAt(0) === "_" ? undefined : v; });
  };
  M.load = function (W, json) {
    var S = typeof json === "string" ? JSON.parse(json) : json;
    if (!S || !S.c || !S.p || !S.fx) throw new Error("This save is damaged and cannot be opened.");
    if (!(S.v >= 1 && S.v <= M.VERSION)) throw new Error("This save was made with a newer version of the game. Reload the page and try again.");
    M.W = W; M.S = S; M.indexFx();
    if (S.v < M.VERSION) M.migrate(S);
    M.newRatings(W, S); M.newPlayers(W, S); M.newPositions(W, S); M.newWages(S); M.newFair(S); M.newCover(S); M.newNumbers(W, S);
    Object.keys(S.comps || {}).forEach(function (k) { var c = S.comps[k]; if (c.kind === "euro" && c.paid == null && c.round) c.paid = c.stage; });  // stage money is paid once
    M.check(true);
    return S;
  };
  // corrected overalls reach careers that already started: whatever a player gained or lost in this career stays on top
  M.newRatings = function (W, S) {
    if (!W.rt || (S.rt || 0) >= W.rt) return 0;
    var L = W.olds || [], now = {}, ci = W.pcols.indexOf("id"), co = W.pcols.indexOf("ovr"), cp = W.pcols.indexOf("pot"), best = null, bv = -1, n = 0;
    W.players.forEach(function (r) { now[r[ci]] = r; });
    if (S.rt) best = L[S.rt - 1];
    else L.forEach(function (o) {  // the list most of his players still agree with
      var v = 0; Object.keys(now).forEach(function (id) { var p = S.p[id], w = o[id] || [now[id][co]]; if (p && p.ovr === w[0]) v++; });
      if (v > bv) { bv = v; best = o; }
    });
    Object.keys(best || {}).forEach(function (id) {
      var p = S.p[id], r = now[id]; if (!p || !r || p.ret) return;
      var d = r[co] - best[id][0], e = r[cp] - best[id][1], o0 = p.ovr;
      p.ovr = M.clamp(p.ovr + d, 35, 97); p.pot = Math.max(p.ovr, M.clamp(p.pot + e, 35, 97)); p.at = p.at.map(function (x) { return M.clamp(x + d, 10, 99); });
      if (p.peak === o0) p.peak = p.ovr; else p.peak = Math.max(p.peak || 0, p.ovr);
      if (d) n++;
    });
    S.rt = W.rt; return n;
  };
  // real players who were missing when this career began join their clubs, as long as its first season is still on
  M.newPlayers = function (W, S) {
    var A = W.added || [], n = 0, col = {}, is = {}; if ((S.ad || 0) >= A.length) return 0;
    if (S.y === 2026) {
      A.forEach(function (id) { is[id] = 1; }); W.pcols.forEach(function (k, i) { col[k] = i; });
      W.players.forEach(function (r) {
        if (!is[r[col.id]] || S.p[r[col.id]]) return;
        var p = M.addReal(r, col); if (!p) return;
        M.firstTerms(p); p.ce = Math.max(p.ce, S.y); p.role = M.roleFor(p, S.c[p.tid]); S.c[p.tid]._lvlD = -1; n++;
      });
    }
    S.ad = A.length; return n;
  };
  // careers from before players had second positions: real players get theirs, generated players get what they would have had
  M.newPositions = function (W, S) {
    var ia = W.pcols.indexOf("alt"), ii = W.pcols.indexOf("id"), n = 0; if (S.al === 2 || ia < 0) return 0;
    W.players.forEach(function (r) { var p = S.p[r[ii]]; if (p && !p.gen && r[ia]) { M.setAlt(p, r[ia]); n++; } });
    Object.keys(S.p).forEach(function (id) { var p = S.p[id]; if (p.gen && !p.alt) { var a = M.altGen(p); if (a.length) { p.alt = a; n++; } } });
    S.al = 2; return n;
  };
  // careers from before every league had its own pay level: contracts and wage budgets rise with their league, nobody's pay is cut
  M.newWages = function (S) {
    if (S.wg === 2) return 0; var up = {}, n = 0;
    Object.keys(S.c).forEach(function (id) { var c = S.c[id], old = M.WAGE_OLD[c.lg]; up[id] = old ? Math.max(1, M.leaguePay(c) / old) : 1; if (up[id] > 1 && c.wb) c.wb = M.roundWage(c.wb * up[id]); });
    Object.keys(S.p).forEach(function (id) { var p = S.p[id], r = up[p.own || p.tid] || 1; if (r > 1 && p.w) { p.w = M.roundWage(p.w * r); n++; } });
    S.wg = 2; return n;
  };
  // careers from before 26 December 2026: a stand-in kept the place for good. Whoever is out now and was a regular gets a claim to his place
  M.newCover = function (S) {
    var U = S.user; if (!U || U.cov || !U.xi) return 0; U.cov = []; var F = M.shape11(U.form), took = {};
    M.squadOf(U.tid).filter(function (p) { return !M.available(p) && U.xi.indexOf(p.id) < 0 && p.st.ap >= 4 && p.st.ap >= (S.c[U.tid]._games || 0) * 0.4; }).sort(function (a, b) { return b.ovr - a.ovr; }).forEach(function (p) {
      var bi = -1, bv = 0; U.xi.forEach(function (id, i) { var q = S.p[id], pen = M.penFor(p, F[i][0]); if (!q || took[id] || pen > 2) return; var g = p.ovr - pen - (q.ovr - M.penFor(q, F[i][0])); if (g > bv) { bv = g; bi = i; } });
      if (bi >= 0) { took[U.xi[bi]] = 1; U.cov.push({ p: p.id, by: U.xi[bi], u: 0, f: 0 }); }
    });
    return U.cov.length;
  };
  // careers from before 31 December 2026: ratings and clean sheets of your players, and the season papers, are put together from what was kept
  M.newNumbers = function (W, S) {
    if (S.nm) return 0; S.nm = 1; var ps = S.mgr && S.mgr.ps || {}, mine = {}, ii = W.pcols.indexOf("id"), ip = W.pcols.indexOf("pos"), ig = W.pcols.indexOf("flag"), real = {}, cs = {}, y0 = 9999, n = 0;
    W.players.forEach(function (r) { real[r[ii]] = r; });
    (S.mgr && S.mgr.hist || []).concat(S.mgr && S.mgr.stint ? [S.mgr.stint] : []).forEach(function (x) { for (var y = M.seasonOf(x.from); y <= (x.to == null ? S.y : M.seasonOf(x.to)); y++) mine[y + "|" + x.tid] = 1; });
    S.fx.forEach(function (f) {  // this season's team sheets are complete
      if (!f.lu || f.hg == null) return; [0, 1].forEach(function (s) { if (!mine[S.y + "|" + (s ? f.a : f.h)]) return; f.lu[s].forEach(function (r) { var p = S.p[r[0]]; if (p && M.lineOf(p.pos) <= 1 && r[2] >= 60 && !(s ? f.hg : f.ag)) cs[r[0]] = (cs[r[0]] || 0) + 1; }); });
    });
    Object.keys(ps).forEach(function (id) {
      var x = ps[id], p = S.p[id], r = real[id], m = 0, t = 0; if (x.length > 5) return;
      if (p) { (p.car || []).forEach(function (c) { if (mine[c[0] + "|" + c[1]]) { m += c[2]; t += c[5] * c[2]; } }); if (p.st && mine[S.y + "|" + p.tid]) { m += p.st.ap; t += p.st.rt; } }
      var k = Math.min(m, x[1]); x[5] = k; x[6] = m ? Math.round(t / m * k * 10) / 10 : 0; x[7] = cs[id] || 0; x[8] = p ? p.pos : r ? r[ip] : null; x[9] = p ? Math.max(p.peak || 0, p.ovr) : 0; x[10] = p ? p.flag || null : r ? r[ig] : null; n++;
    });
    (S.hist.seasons || []).forEach(function (H) { y0 = Math.min(y0, H.y); if (H.user && !H.user.men) { H.user.men = M.seasonMen(H.y, H.user.tid); if (H.y < S.y) H.user.part = 1; } });
    if (y0 < S.y) S.hist.csy = S.y; return n;  // clean sheets before this season were not kept
  };
  // careers from before the board and the moods were put right (25 December 2026): other clubs were far too happy from the winter on, and boards asked for more than their squad could do
  M.newFair = function (S) {
    if (S.fair) return 0; S.fair = 1; var U = S.user, u = U && U.tid, low = 0;
    Object.keys(S.p).forEach(function (id) { var p = S.p[id]; if (!isFinite(p.mor)) return; if (p.mor > 72 && p.tid !== u) p.mor = Math.round(72 + (p.mor - 72) * 0.2); else if (u && p.tid === u && p.mor < 60) { p.mor = Math.round(60 - (60 - p.mor) * 0.4); low++; } });
    Object.keys(S.leagues).forEach(function (k) { M.setExpected(k); });
    if (u) {
      var old = S.obj && S.obj.y === S.y ? S.obj.list[0] : null, was = S.mgr.conf, L = S.leagues[S.c[u].lg], done = S.comps[S.c[u].lg] && S.comps[S.c[u].lg].done;
      if (old && !done) { var list = S.obj.list; M.setObjectives(); var now = S.obj.list[0]; S.obj.list = list; if (now.r > old.r) list[0] = now; }
      if (was < 55) { S.mgr.conf = 55; S.mgr.log = []; }
      if (was < 55 || S.obj.list[0] !== old) M.mail("The board", "The board looks at your work again", "Two things in the game were not fair and are corrected. Players at the other clubs were far too happy from the winter on, which made your opponents better than they should be, and the board asked for more than this squad can do." + (S.obj.list[0] !== old ? " The new goal in the league: " + S.obj.list[0].t.charAt(0).toLowerCase() + S.obj.list[0].t.slice(1) + "." : "") + (was < 55 ? " Confidence in you goes from " + was + "% back to 55%." : ""));
      void L;
    }
    // sacked this season because of it: the old club would like him back
    var h = (S.mgr.hist || []).filter(function (x) { return x.sacked && x.to != null && M.seasonOf(x.to) === S.y; }).slice(-1)[0], c = h && S.c[h.tid];
    if (c && !c.guest && c.id !== u) {
      if (!u) { S.mgr.rep = Math.min(100, S.mgr.rep + 8); S.mgr.offers = [c.id].concat(((S.mgr.offers && S.mgr.offers.length ? S.mgr.offers : M.jobsFor(S.mgr.rep))).filter(function (t) { return t !== c.id; })).slice(0, 5); S.mgr.back = c.id; }
      else M.mail(c.n, c.n + " want you back", c.n + " let you go this season, and that was not fair: the game made your opponents too strong and the board too strict. Both are corrected. They would like you back as their head coach. The offer is open for three weeks.", { k: "job", t: c.id, exp: S.d + 21 });
    }
    return 1;
  };
  // version 1 -> 2: clubs get a style and their coaches a quality, plans get a defensive line and a side to attack
  M.migrate = function (S) {
    Object.keys(S.c).forEach(function (id) { var c = S.c[id]; if (!c.coach) c.coach = M.newCoach(c, S.d); if (c.coach.q == null) c.coach.q = Math.round(100 * M.clamp(0.2 + c.rep / 170, 0.1, 0.95)) / 100; });
    Object.keys(S.c).forEach(function (id) { M.styleFor(id); });
    if (S.user) { var t = S.user.tac = S.user.tac || {}; if (t.ment == null) t.ment = 2; ["press", "width", "tempo", "line"].forEach(function (k) { if (t[k] == null) t[k] = 1; }); if (t.lane == null) t.lane = ""; S.user.hab = S.user.hab || []; }
    S.v = 2;
  };
  // integrity check: every player in exactly one squad, squads point back, fixtures valid. repair=true fixes what it can.
  M.check = function (repair) {
    var S = M.S, errs = [], seen = {};
    Object.keys(S.c).forEach(function (cid) {
      var c = S.c[cid], keep = [];
      c.sq.forEach(function (pid) {
        var p = S.p[pid];
        if (!p) { errs.push("missing player " + pid + " in " + c.n); return; }
        if (p.tid !== cid) { errs.push(p.n + " listed at " + c.n + " but plays for " + p.tid); return; }
        if (seen[pid]) { errs.push(p.n + " in two squads"); return; }
        seen[pid] = cid; keep.push(pid);
      });
      if (repair) c.sq = keep;
    });
    Object.keys(S.p).forEach(function (pid) {
      var p = S.p[pid];
      if (p.tid && !seen[pid]) { errs.push(p.n + " (" + pid + ") not in his club's squad"); if (repair && S.c[p.tid]) { S.c[p.tid].sq.push(+pid); seen[pid] = p.tid; } }
      if (p.ovr > p.pot) { errs.push(p.n + " OVR above potential"); if (repair) p.pot = p.ovr; }
      if (!(p.ovr >= 30 && p.ovr <= 99)) errs.push(p.n + " OVR out of range " + p.ovr);
    });
    var byDay = {};
    S.fx.forEach(function (f) {
      [f.h, f.a].forEach(function (t) { var k = t + "@" + f.d; if (byDay[k]) errs.push("two fixtures on one day for " + (S.c[t] ? S.c[t].n : t) + " (" + f.c + ", " + byDay[k] + ") day " + f.d); byDay[k] = f.c; });
      if (f.h === f.a) errs.push("club plays itself in " + f.c);
      if (!S.c[f.h] || !S.c[f.a]) errs.push("fixture with unknown club in " + f.c);
    });
    return errs;
  };
})(MG);
if (typeof module !== "undefined") module.exports = MG;

/* Overplay Manager: the 2D match view.
   A 105 x 68 m pitch, landscape on computers and upright on phones. Between chances both teams keep their shape and
   pass the ball around. When the match engine reports a chance (lane, how it came about, xG), the move grows out of the
   play that is going on and ends with that shot; the score changes only when the ball arrives.
   test/motion.js plays whole matches and checks that nobody jumps, that every chance is shown and how long it takes. */
var P2D = (function () {
  "use strict";
  var L = 105, H = 68, M = MG, V = null, NIGHT = "#07051a";

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---------- colour: kits that never clash, text that is always readable ----------
  function hex(c) { c = String(c || "#888888").replace("#", ""); if (c.length === 3) c = c.split("").map(function (x) { return x + x; }).join(""); var n = parseInt(c, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function lum(c) { var p = hex(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function cdist(a, b) { var p = hex(a), q = hex(b); return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); }
  function ink(bg, pref) { if (pref && contrast(bg, pref) >= 4.5) return pref; return contrast(bg, "#ffffff") >= contrast(bg, "#120a2b") ? "#ffffff" : "#120a2b"; }
  function mix(a, b, k) { var p = hex(a), q = hex(b); return "#" + p.map(function (v, i) { return ("0" + Math.round(v + (q[i] - v) * k).toString(16)).slice(-2); }).join(""); }
  function onNight(c) { var k = 0, o = c; while (contrast(o, NIGHT) < 3.6 && k < 1) { k += 0.1; o = mix(c, "#ffffff", k); } return o; }
  function kitPair(ha, aw) {  // home kit first; the away side changes when the shirts are too close
    var h = { f: ha.k1, s: ha.k2 }, w = { f: aw.k1, s: aw.k2 };
    if (cdist(h.f, w.f) < 150) { w = { f: aw.k2, s: aw.k1 }; if (cdist(h.f, w.f) < 150) w = lum(h.f) > 0.35 ? { f: "#1c1c33", s: "#ffffff" } : { f: "#f5f5f7", s: "#1c1c33" }; }
    [h, w].forEach(function (k) { if (cdist(k.f, k.s) < 90) k.s = lum(k.f) > 0.35 ? "#1c1c33" : "#ffffff"; k.t = ink(k.f, k.s); k.n = onNight(k.f); });
    if (cdist(h.n, w.n) < 110) w.n = onNight(w.s);
    if (cdist(h.n, w.n) < 110) w.n = "#ffffff";
    return [h, w, { f: "#f2c94c", s: "#1c1c33", t: "#1c1c33" }, { f: "#4fd1c5", s: "#1c1c33", t: "#1c1c33" }];
  }
  function kits(m) { var S = M.S; return kitPair(S.c[m.t[0].tid], S.c[m.t[1].tid]); }

  // the traditional number of each position, for the discs on the pitch
  var NUM = { GK: [1], RB: [2, 12], RWB: [2, 12], LB: [3, 13], LWB: [3, 13], CB: [5, 4, 6], CDM: [6, 14, 8], CM: [8, 14, 6], CAM: [10, 14], RM: [7, 17], RW: [7, 17], LM: [11, 18], LW: [11, 18], ST: [9, 10, 19], CF: [9, 10] };
  function numbers(form) { var used = {}; return M.shape11(form).map(function (s) { var n = (NUM[s[0]] || []).filter(function (x) { return !used[x]; })[0]; for (var i = 15; !n; i++) if (!used[i]) n = i; used[n] = 1; return n; }); }

  // ---------- set-up ----------
  // How players move: everybody has a top speed (his pace) and needs time to get going, turn and stop. Nobody is ever put
  // somewhere else in view: when the picture has to jump (kick-off, corner, the next key moment) it fades out and in, as on TV.
  // Modes: "full" plays the whole match, "key" and "goals" show a clock between the moments and only play those out.
  function init(canvas, m, o) {  // o: {onLand, onStep, side, calm, shape, mode, log}
    V = { cv: canvas, ctx: canvas.getContext("2d"), m: m, onLand: o.onLand, onStep: o.onStep, log: o.log, shape: o.shape !== false, clock: 0, pan: PAN.slice(), side: o.side || 0, calm: !!o.calm, k: kits(m), t: [[], []], ball: { x: L / 2, y: H / 2, z: 0, fly: null }, trail: [],
      mode: o.mode || "full", board: 0, bd: 0, cut: null, veil: 0, free: null, ghosts: [], th: 0, first: null, second: null, tr: 9,
      has: 0, car: null, hold: 0.6, queue: [], script: null, pause: 0, banner: null, share: 0.5, edges: [], shake: 0, slow: 0 };
    syncPlayers(true); kickoff(0); if (V.mode !== "full") V.board = V.bd = 1; resize();
    return V;
  }
  function setMode(v) {
    if (!V || V.mode === v) return; var was = V.mode; V.mode = v;
    if (v === "full" && was !== "full") { if (!V.script && !V.shot && V.pause <= 0) cutTo(function () { V.board = 0; lineUp(V.has, { x: L / 2, y: H / 2 }); V.car = nearest(men(V.has), V.ball); V.hold = 0.6; }); }
    else if (v !== "full" && !V.script && !V.shot && V.pause <= 0 && !V.queue.length) V.board = 1;
  }
  function dirOf(s) { return s === 0 ? 1 : -1; }
  function ownGoal(s) { return s === 0 ? 0 : L; }
  function at(s, ax, ay) { return { x: s === 0 ? ax : L - ax, y: s === 0 ? ay : H - ay }; }  // attacking view (left is small y) to pitch
  function men(s) { return V.t[s].filter(function (p) { return !p.gk; }); }
  function keeper(s) { return V.t[s].filter(function (p) { return p.gk; })[0] || V.t[s][0]; }
  function syncPlayers(reset) {
    [0, 1].forEach(function (s) {
      var T = V.m.t[s], F = M.shape11(T.form), old = {}, nums = numbers(T.form), hid = reset || V.board || V.mode !== "full", stay = {};
      V.t[s].forEach(function (p) { old[p.id] = p; });
      V.t[s] = [];
      T.slots.forEach(function (id, i) {
        if (!id || !T.on[id] || T.on[id].out != null) return;
        var sp = F[i], p = old[id] && !reset ? old[id] : null, isNew = !p, at0 = T.on[id].p && T.on[id].p.at || M.S.p[id] && M.S.p[id].at, pace = at0 ? (sp[0] === "GK" ? at0[4] : at0[0]) : 70;
        if (!p) p = { x: 0, y: 0, vx: 0, vy: 0, ux: dirOf(s), uy: 0, ox: 0, oy: 0, tk: Math.random(), gx: null, gy: null };
        stay[id] = 1; p.id = id; p.slot = i; p.pos = sp[0]; p.fx = sp[1]; p.fy = sp[2]; p.s = s; p.gk = sp[0] === "GK"; p.vm = 6.5 + clamp((pace - 45) / 45, 0, 1) * 2.1;
        p.n = M.S.p[id] ? M.S.p[id].n : ""; p.num = nums[i];
        if (isNew) { var b = base(p, true); if (hid) { p.x = b.x; p.y = b.y; } else { p.x = L / 2 - dirOf(s) * 3; p.y = -1.6; p.in = 1; } }  // a substitute comes on from the touchline
        V.t[s].push(p);
      });
      if (!hid) Object.keys(old).forEach(function (id) { if (!stay[id]) { var g = old[id]; g.go = null; g.a = 1; V.ghosts.push(g); } });  // and the man he replaces walks off
    });
  }
  // ---------- how a team plays, seen from above ----------
  function tacOf(s) { var t = V.m.t[s].tac || {}; return { ment: t.ment == null ? 2 : t.ment, press: t.press == null ? 1 : t.press, line: t.line == null ? 1 : t.line, width: t.width == null ? 1 : t.width, tempo: t.tempo == null ? 1 : t.tempo, lane: t.lane || "" }; }
  function base(p, start) {  // the formation as a block that follows the ball; the plan decides how high, how tight and how wide it is
    var s = p.s, d = dirOf(s), og = ownGoal(s), b = V.ball, bp = Math.abs(b.x - og), T = tacOf(s);
    var mine = V.has === s, depth = clamp((p.fy - 20) / 64, 0, 1), ln = T.line - 1, pr = T.press - 1;
    var def = mine ? clamp(bp - 30 + ln * 5 + (T.ment - 2) * 2.5, 13, 56 + ln * 3) : clamp(bp - 17 + ln * 6 + pr * 5, 8, 34 + ln * 8 + pr * 7);
    var len = mine ? 37 + (T.ment - 2) * 1.5 : 25 + pr * 4 + (ln < 0 && pr <= 0 ? -5 : 0);
    var far = def + depth * len, wide = p.fx <= 20 || p.fx >= 80, wd = (T.width - 1) * 0.11, y = (s === 0 ? p.fx : 100 - p.fx) / 100 * H;
    if (mine && bp > 62 && depth > 0.6) far += p.pos === "ST" || p.pos === "CF" ? 6 : 3;
    if (mine && wide && depth < 0.35 && Math.abs(y - b.y) < 26 && bp > 40) far += 11;  // the full-back on the side of the ball joins in
    far = p.gk ? 3 : clamp(far, 6, 93);
    if (start) far = p.gk ? 3 : clamp(8 + depth * 40, 6, 49);
    var k = mine ? (wide ? 1.14 : 1.02) + wd : 0.79 + wd * 0.3 + (ln < 0 && pr <= 0 ? -0.1 : 0);
    y = H / 2 + (y - H / 2) * k + (b.y - H / 2) * (mine ? 0.18 : 0.34);
    return { x: og + d * far, y: clamp(y, 2.5, H - 2.5) };
  }
  // everybody straight to his place: only while the picture is dark
  function lineUp(s, b) {
    V.has = s; V.ball = { x: b.x, y: b.y, z: 0, fly: null }; V.trail = []; V.free = null; V.car = null; V.ghosts = []; V.first = V.second = null; V.th = 0;
    [0, 1].forEach(function (k) { V.t[k].forEach(function (p) { var g = p.gk ? gkSpot(p) : base(p); p.go = null; p.in = 0; p.ox = p.oy = 0; p.gx = p.gy = null; p.mk = null; p.vx = p.vy = 0; p.x = clamp(g.x + rnd(-1.2, 1.2), 1, L - 1); p.y = clamp(g.y + rnd(-1.2, 1.2), 1, H - 1); }); });
    var lim = offLine(s) - 0.8; men(s).forEach(function (p) { if (prog(s, p) > lim) p.x = ownGoal(s) + dirOf(s) * lim; }); for (var i = 0; i < 14; i++) apart(1, 99);
  }
  function kickoff(s) {
    V.has = s; V.script = null; V.shot = null; V.free = null; V.ball = { x: L / 2, y: H / 2, z: 0, fly: null }; V.trail = []; V.ghosts = []; V.first = V.second = null; V.th = 0;
    [0, 1].forEach(function (k) { V.t[k].forEach(function (p) { p.go = null; p.in = 0; p.ox = p.oy = 0; p.gx = p.gy = null; p.mk = null; var b = base(p, true); p.x = clamp(b.x, k === 0 ? 1 : L / 2 + 1, k === 0 ? L / 2 - 1 : L - 1); p.y = b.y; p.vx = p.vy = 0; if (k !== s && dist(p, V.ball) < 10) p.x = L / 2 - dirOf(k) * 10; }); });
    var st = V.t[s].filter(function (p) { return p.fy >= 60; }).sort(function (a, b) { return b.fy - a.fy; })[0] || V.t[s][V.t[s].length - 1];
    if (st) { st.x = L / 2 - dirOf(s) * 1.4; st.y = H / 2; V.car = st; }
    V.hold = 0.9; V.kick = 1;
  }
  function cutTo(fn) { V.cut = { t: 0, d: V.calm ? 0.02 : 0.24, fn: fn }; }

  // ---------- the ball ----------
  function nearest(list, pt, skip) { var best = null, bd = 1e9; list.forEach(function (q) { if (q === skip) return; var d = dist(q, pt); if (d < bd) { bd = d; best = q; } }); return best; }
  function fly(to, x, y, o) {
    o = o || {}; var b = V.ball, d = Math.hypot(x - b.x, y - b.y) || 1;
    b.fly = { fx: b.x, fy: b.y, tx: x, ty: y, t: 0, dur: o.dur || clamp(d / (o.lob ? 17 : 17.5) + 0.12, 0.2, 2.6), to: to, lob: o.lob || d > 34, shot: o.shot, by: o.by, steal: o.steal, top: o.top, loose: o.loose, d: d };
    V.car = null; V.free = null; if (to) to.go = null;
  }
  // a pass to where he can be when the ball gets there
  function passTo(r, o) {
    o = o || {}; var b = V.ball, d = dirOf(r.s), d0 = dist(b, r), lob = o.lob || d0 > 32, t = d0 / (lob ? 17 : 17.5) + 0.12, x = r.x + r.vx * t * 0.7 + d * Math.min(3, d0 * 0.09), y = r.y + r.vy * t * 0.7, far = r.vm * t * 0.75 + 0.6, dx = x - r.x, dy = y - r.y, dd = Math.hypot(dx, dy); if (dd > far) { x = r.x + dx / dd * far; y = r.y + dy / dd * far; }
    fly(r, clamp(x, 1.5, L - 1.5), clamp(y, 1.5, H - 1.5), { lob: lob });
  }
  function laneGap(a, b, opp) {  // how far the nearest opponent is from the line of a pass
    var vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1, g = 99;
    opp.forEach(function (o) { var t = ((o.x - a.x) * vx + (o.y - a.y) * vy) / l2; if (t < 0.06 || t > 1) return; var d = Math.hypot(o.x - a.x - vx * t, o.y - a.y - vy * t); if (d < g) g = d; });
    return g;
  }
  // offside: how far up the pitch (seen from side s) a man may be when the ball is played: level with the second-last defender, the ball or the halfway line
  function prog(s, p) { return Math.abs(p.x - ownGoal(s)); }
  function offLine(s) { var l = V.t[1 - s].map(function (p) { return prog(s, p); }).sort(function (a, b) { return b - a; }); return Math.max(L / 2, prog(s, V.ball), l.length > 1 ? l[1] : 0); }
  function own(p) { V.free = null; V.ball.fly = null; if (V.has !== p.s) { V.has = p.s; V.tr = 0; V.th = 0; } V.car = p; p.go = null; p.ct = 0; p.hd = null; }
  function looseBall(s, vx, vy) { V.car = null; V.ball.fly = null; V.ball.z = 0; V.free = { s: s, vx: vx || 0, vy: vy || 0, p: null, t: 0 }; }

  // ---------- play between the chances ----------
  function lose(p) {  // the ball goes to the other side: a tackle when he is close, else a pass that is read
    var opp = men(1 - p.s), o = nearest(opp, p), b = V.ball; if (!o) return false;
    if (dist(o, p) < 2.9) { fly(o, o.x + o.vx * 0.1, o.y + o.vy * 0.1, { dur: 0.22, steal: 1 }); return true; }
    var best = null, bv = 1e9; men(p.s).forEach(function (q) {
      if (q === p) return; var d = dist(p, q); if (d < 9 || d > 36) return; var vx = q.x - b.x, vy = q.y - b.y, l2 = vx * vx + vy * vy || 1;
      opp.forEach(function (r) { var t = clamp(((r.x - b.x) * vx + (r.y - b.y) * vy) / l2, 0.3, 0.97), x = b.x + vx * t, y = b.y + vy * t, need = Math.hypot(r.x - x, r.y - y), tb = d * t / 17.5 + 0.12; if (need > r.vm * tb * 0.8 + 0.7) return; var v = need + rnd(0, 3); if (v < bv) { bv = v; best = { r: r, x: x, y: y }; } });
    });
    if (!best) return false; fly(best.r, best.x, best.y, { steal: 1 }); return true;
  }
  function decide() {
    var p = V.car; if (!p) return;
    var s = p.s, d = dirOf(s), share = s === 0 ? V.share : 1 - V.share, T = tacOf(s), opp = men(1 - s), near0 = nearest(opp, p), room = near0 ? dist(p, near0) : 20, pr = prog(s, p), cen = Math.abs(p.y - H / 2) < 21, tight = room < 2.8;
    if (V.kick) { V.kick = 0; var bk = men(s).filter(function (q) { return q !== p && prog(s, q) < 48 && dist(p, q) < 26; }).sort(function (a, c) { return dist(p, a) - dist(p, c); })[0]; if (bk) { V.last = p; passTo(bk); return; } }
    if (Math.random() < (p.gk ? 0 : 0.19) * Math.pow((1 - share) / 0.5, 1.7) * (tight ? 1.7 : room < 5 ? 1 : 0.4) * (pr > 76 ? 2.6 : pr > 62 ? 1.35 : 1) && lose(p)) return;
    if (pr > 82 && !cen && Math.random() < 0.6) {  // to the byline: the ball comes in and a defender gets there first
      var spot = at(s, L - 8, H / 2 + rnd(-5, 5)), df = nearest(opp, spot); if (df && dist(df, spot) < 9) { var sx = df.x + clamp(spot.x - df.x, -4, 4), sy = df.y + clamp(spot.y - df.y, -4, 4); fly(df, sx, sy, { lob: 1, steal: 1 }); return; }
    }
    if (!p.gk && pr < 20 && tight || p.gk && Math.random() < 0.3) {  // under pressure near his own goal: get it away
      var up = men(s).filter(function (q) { return q !== p && prog(s, q) > pr + 28 && prog(s, q) <= offLine(s); }).sort(function () { return Math.random() - 0.5; })[0]; if (up) { V.last = p; passTo(up, { lob: 1 }); return; }
    }
    var ol = offLine(s), best = null, bv = -1e9, want = T.tempo === 2 ? 0.55 : T.tempo === 0 ? 0.22 : 0.38, py = s === 0 ? p.y : H - p.y;
    V.t[s].forEach(function (q) {
      if (q === p || q.in || prog(s, q) > ol + 0.1) return; var dd = dist(p, q); if (dd < 6 || dd > (T.tempo === 2 ? 44 : 36)) return;
      var nr = nearest(opp, q), free = nr ? Math.min(9, dist(q, nr)) : 9, gap = Math.min(5, laneGap(p, q, opp)), ay = s === 0 ? q.y : H - q.y, on = (q.x - p.x) * d, qp = prog(s, q);
      var v = on * (pr > 70 ? -0.12 : want) + free * 1.15 + gap * 1.7 - Math.abs(dd - 15) * 0.13 + rnd(0, 5) - (q.gk ? (tight && pr < 40 ? 4 : 13) : 0) - (q === V.last ? 5 : 0);
      if (gap < 1.4 && dd < 30) v -= 10; if (free < 2.2) v -= 5; if (qp > 80 && Math.abs(q.y - H / 2) < 18) v -= 14;  // in the box is a chance, and chances are the engine's
      if ((T.lane === "L" && ay < 24) || (T.lane === "R" && ay > 44) || (T.lane === "C" && ay >= 24 && ay <= 44)) v += 4.5;
      if (T.width === 2 && (ay < 14 || ay > 54)) v += 3; if (T.width === 0 && ay > 18 && ay < 50) v += 2.5;
      if (Math.abs(ay - py) > 26 && free > 7) v += 3;  // switch play to the free side
      if (v > bv) { bv = v; best = q; }
    });
    if (!best || (!tight && bv < 9 && !p.gk && Math.random() < 0.7)) { V.hold = 0.35; p.kept = (p.kept || 0) + 1; if (p.kept < 5 || !best) return; }  // nothing on: he keeps it and waits for a run
    p.kept = 0; V.last = p; passTo(best);
  }
  function carry(p, dt) {  // with the ball at his feet: into the space, away from the man
    if (p.gk) { var w = at(p.s, 11, clamp(p.s === 0 ? p.y : H - p.y, 26, 42)); return { x: w.x, y: w.y, v: 1.8 }; }
    var s = p.s, d = dirOf(s), opp = V.t[1 - s], nr = nearest(opp, p), room = nr ? dist(p, nr) : 20, pr = prog(s, p); p.ct = (p.ct || 0) - dt;
    if (p.ct <= 0 || p.hd == null) {
      p.ct = 0.3; var fw = pr > 78 && Math.abs(p.y - H / 2) < 25 && !V.script ? -1.6 : pr > 92 ? -3 : 2.4, bv = -1e9, bh = 0;
      [0, 0.5, -0.5, 1.05, -1.05, 1.7, -1.7, 2.5, -2.5].forEach(function (a) {
        var ux = Math.cos(a) * d, uy = Math.sin(a), cl = 6; opp.forEach(function (o) { var rx = o.x - p.x, ry = o.y - p.y, al = rx * ux + ry * uy; if (al < -0.6 || al > 10) return; cl = Math.min(cl, Math.abs(rx * uy - ry * ux) + Math.max(0, al - 1.5) * 0.45); });
        var x = p.x + ux * 5, y = p.y + uy * 5, v = cl * 0.9 + Math.cos(a) * fw + (p.hd == null ? 0 : Math.cos(a - p.hd) * 1.3) - (x < 2 || x > L - 2 ? 9 : 0) - (y < 2.5 || y > H - 2.5 ? 7 : 0); if (v > bv) { bv = v; bh = a; }
      }); p.hd = bh;
    }
    return { x: p.x + Math.cos(p.hd) * d * 5, y: clamp(p.y + Math.sin(p.hd) * 5, 1.5, H - 1.5), v: V.kick ? 0.3 : room > 9 ? 5 : room > 4 ? 4 : 2.9, run: 1 };
  }

  // ---------- one chance, from the first pass to where the ball ends ----------
  // Every chance is planned once, before a word is written or a player moves: the players, the passes and the end of the
  // shot are on the event itself, so the commentary and the picture tell the same story. A sequence that the engine
  // wrote (e.seq) is used as it is. Axes of seq: x along the pitch (100 = their goal), y across (0 = the attackers' left).
  function pt(s, q) { return at(s, clamp(q.x / 100 * L, 0.6, L - 0.6), clamp(q.y / 100 * H, 0.6, H - 0.6)); }
  function plan(m, e) {
    if (e.planned) return e; e.planned = 1;
    var T = m.t[e.s], F = M.shape11(T.form), how = e.how = e.how || (e.pen || e.t === "penmiss" ? "pen" : "open"), mk = e.a || e.c, mates = [], seq = e.seq || [];
    T.slots.forEach(function (id, i) { var o = id && T.on[id]; if (o && (o.out == null || o.out >= m.min) && F[i][0] !== "GK") mates.push({ id: id, w: F[i][1], l: F[i][2] }); });
    if (e.head == null) e.head = (how === "cross" && Math.random() < 0.65) || (how === "set" && Math.random() < 0.7) ? 1 : 0;
    var blk = seq.filter(function (q) { return q.a === "block"; })[0], shot = seq.filter(function (q) { return q.a === "shot"; }).slice(-1)[0], to = shot && shot.to;
    var side = to ? (to[1] < 50 ? "L" : "R") : Math.random() < 0.5 ? "L" : "R";
    var END = { block: "blocked", wide: "wide" + side, over: "over", post: "post", held: "held", parried: "parried", blocked: "blocked", wideL: "wideL", wideR: "wideR" };
    e.end = e.t === "goal" ? "in" + side : e.t === "miss" ? END[e.end] || END[e.res] || (blk || (e.bl && !e.big && !e.head && Math.random() < 0.34) ? "blocked" : Math.random() < 0.5 ? "over" : "wide" + side) : END[e.end] || (e.t === "save" && Math.random() < 0.5 ? "parried" : "held");
    if (e.end === "blocked") e.blk = blk ? blk.p : e.bl;
    if (to) e.to = to;
    if (seq.length) return e;
    var lx = { L: 17, C: 50, R: 83 }[e.lane || "C"], mid = 50 + (lx - 50) * 0.42, R = function (a) { return rnd(-a, a); }, used = {}, q = [];
    used[e.p] = 1; if (mk) used[mk] = 1;
    var pick = function (w, l) { var b = mates.filter(function (o) { return !used[o.id]; }).sort(function (a, c) { return Math.hypot(a.w - w, a.l - l) - Math.hypot(c.w - w, c.l - l); })[0]; if (b) used[b.id] = 1; return b ? b.id : e.p; };
    var add = function (p, w, l, a) { if (p) q.push({ p: p, x: clamp(l, 1, 99), y: clamp(w, 1, 99), a: a }); };  // w across, l along
    if (how === "pen") add(e.p, 50, 89.5, "shot");
    else if (how === "set") { var c = lx < 50 || (lx === 50 && Math.random() < 0.5) ? 1 : 99; add(mk || pick(c, 90), c, 99, "cross"); add(e.p, 50 + R(9), 91.5 + R(1.5), "shot"); }
    else if (how === "counter") { if (mk) { add(pick(50, 30), mid, 34, "pass"); add(mk, lx + (50 - lx) * 0.3, 57, "carry"); add(mk, lx + (50 - lx) * 0.35, 76, "pass"); } else add(e.p, lx + (50 - lx) * 0.3, 52, "carry"); add(e.p, mid + R(3), 87 + R(2), "shot"); }
    else if (how === "cross") { add(pick(mid, 55), mid, 60, "pass"); var wg = mk || pick(lx, 80), wx = lx === 50 ? (Math.random() < 0.5 ? 10 : 90) : lx < 50 ? 8 : 92; add(wg, wx, 78, "carry"); add(wg, wx + (wx < 50 ? 2 : -2), 92, "cross"); add(e.p, 50 + R(8), 91 + R(1.5), "shot"); }
    else if (how === "through") { if (!mk) add(pick(mid, 50), 50, 55, "pass"); add(mk || pick(50, 62), 50 + (lx - 50) * 0.3, 68, "pass"); add(e.p, mid, 82, "carry"); add(e.p, 50 + (mid - 50) * 0.8, 88.5, "shot"); }
    else if (how === "long") { add(mk || pick(mid, 60), lx + (50 - lx) * 0.4, 66, "pass"); add(e.p, mid + R(4), 74.5 + R(2), "shot"); }
    else if (how === "press") { if (mk) add(mk, mid + R(6), 75, "pass"); else add(e.p, mid, 78, "carry"); add(e.p, mid + R(3), 86 + R(2), "shot"); }
    else { add(pick(100 - lx, 50), 50 + (lx - 50) * 0.3, 58, "pass"); if (mk) { add(mk, lx + (50 - lx) * 0.25, 72, "carry"); add(mk, lx + (50 - lx) * 0.45, 78, "pass"); } else add(e.p, mid, 74, "carry"); add(e.p, mid + R(4), 86 + R(2.5), "shot"); }
    e.seq = q; return e;
  }
  // ---------- playing one chance ----------
  function begin(e) {
    if (e.t === "yc" || e.t === "rc" || e.t === "inj") { stop(e); return; }
    if (e.t === "off") { early(e); return; }
    plan(V.m, e); var s = e.s, by = {}, St = [];
    V.t[0].concat(V.t[1]).forEach(function (p) { by[p.id] = p; });
    var act = e.seq.filter(function (q) { return by[q.p] && (q.a === "clear" ? by[q.p].s !== s : by[q.p].s === s && !q.o); }), sh = by[e.p];  // the save and the block play themselves around the shot
    if (!sh) { land(e); if (V.mode !== "full") V.board = 1; return; }
    if (!act.length || act[act.length - 1].p !== e.p) act.push({ p: e.p, x: 88, y: 50, a: "shot" });
    if (V.calm && V.mode !== "full" && e.t !== "goal") { land(e); V.board = 1; return; }
    var dead = e.how === "pen" || e.how === "set", a0 = act[0], w0 = pt(s, a0), p0 = by[a0.p];
    if (dead) St.push({ k: "wait", d: e.how === "pen" ? 1.5 : 1 });
    else { St.push({ k: "gain", p: p0, tackle: a0.a === "tackle" }); St.push(a0.a === "clear" ? { k: "bring", w: at(s, clamp(a0.x / 100 * L - 24, 30, 80), clamp((a0.y < 50 ? 16 : 84) / 100 * H, 6, 62)), any: 1 } : { k: "bring", p: p0, w: w0, a: a0.a }); }
    if (a0.a === "clear") St.push({ k: "pass", p: p0, w: w0, lob: 1, clear: 1 });
    act.forEach(function (q, i) {
      if (i === 0 || e.how === "pen") return; var p = by[q.p], w = pt(s, q), o = act[i - 1];
      if (o.p === q.p) { if (dist(pt(s, o), w) > 1.5) St.push({ k: "run", p: p, w: w, from: by[o.p] }); }
      else St.push({ k: "pass", p: p, w: w, from: by[o.p], lob: o.a === "cross", cross: o.a === "cross", loose: o.a === "clear", clear: q.a === "clear", fast: e.how === "through" || e.how === "counter" });
    });
    St.push({ k: "shot", p: sh });
    var Q = { e: e, steps: St, i: 0, t: 0, how: e.how, s: s, by: by, act: act };
    if (dead || V.mode !== "full") { cutTo(function () { V.board = 0; V.script = Q; scene(Q); }); V.cut.busy = 1; V.cut.e = e; } else V.script = Q;
  }
  // the picture a clip starts with: both teams where they would be at that moment, the ball a pass away from the first man
  function scene(Q) {
    var s = Q.s, e = Q.e, d = dirOf(s), a0 = Q.act[0], p0 = Q.by[a0.p], w = pt(s, a0), pen = e.how === "pen", i = 0, j = 0;
    if (pen || e.how === "set") {
      var corner = !pen && a0.a === "clear" ? at(s, L - 0.5, a0.y < 50 ? 0.5 : H - 0.5) : pen ? at(s, L - 11, 34) : w, tk = pen ? Q.by[e.p] : p0, open = !pen && Math.abs(corner.y - 34) < 30;  // a corner, or a free kick from further out
      lineUp(s, corner); if (a0.a === "clear") tk = men(s).filter(function (p) { return p.id !== e.p; }).sort(function (a, b) { return (Math.abs(b.fx - 50) + b.fy * 0.3) - (Math.abs(a.fx - 50) + a.fy * 0.3); })[0] || tk;
      var put = function (p, a) { p.x = clamp(a.x, 1, L - 1); p.y = clamp(a.y, 1, H - 1); p.go = { x: p.x, y: p.y, v: 1.5 }; };
      men(s).sort(function (a, b) { return b.fy - a.fy; }).forEach(function (p) { if (p === tk) return; if (!pen && (p.fy < 24 && i > 5 || i > 6)) return; put(p, pen ? at(s, L - 19 - (i % 3) * 1.5, 14 + i * 4.6) : at(s, L - (open ? 14 : 8) - (i % 4) * 3.1, 20 + (i * 7.3) % 28)); i++; });
      men(1 - s).forEach(function (p) { put(p, pen ? at(s, L - 18 - (j % 3) * 1.6, 16.5 + j * 4) : at(s, L - (open ? 11 : 5) - (j % 3) * 3.3, 18.5 + (j * 5.7) % 31)); j++; });
      var gk = keeper(1 - s), g = at(s, L - (pen ? 0.6 : 2), 34); gk.x = g.x; gk.y = g.y; gk.go = pen ? { x: g.x, y: g.y, v: 1 } : null;
      if (tk) { tk.x = corner.x - d * (pen ? 3.6 : open ? 2.4 : 0.6); tk.y = pen ? 34.8 : clamp(corner.y + (corner.y < 34 ? -1 : 1) * (open ? 0.6 : 0), 0.8, H - 0.8); tk.go = { x: tk.x, y: tk.y, v: 1 }; V.taker = tk; }
      var sh = Q.by[e.p], ls = pt(s, Q.act[Q.act.length - 1]); if (!pen && sh && sh !== tk) { sh.x = ls.x - d * 5; sh.y = clamp(ls.y + (ls.y < 34 ? 4 : -4), 3, H - 3); sh.go = { x: sh.x, y: sh.y, v: 1.5 }; }
      for (i = 0; i < 12; i++) apart(1, 99, tk); V.dead = 1; tell("start", { p: tk || p0, a: a0.a }); return;
    }
    if (a0.a === "tackle") {  // the other side has it, and is about to lose it
      lineUp(1 - s, w); var c = nearest(men(1 - s), w); c.x = w.x; c.y = w.y; p0.x = clamp(w.x - d * 5.5, 2, L - 2); p0.y = clamp(w.y + rnd(-4, 4), 3, H - 3); for (i = 0; i < 6; i++) apart(1, 99, c); own(c); return;
    }
    var from = a0.a === "clear" ? w : at(s, clamp(a0.x / 100 * L - 9, 8, L - 30), clamp(a0.y / 100 * H + (a0.y > 50 ? -15 : 15), 5, H - 5)); if (a0.a === "clear") from = at(s, clamp(a0.x / 100 * L - 26, 30, 78), a0.y < 50 ? 14 : H - 14);
    lineUp(s, from); var q = nearest(men(s).filter(function (p) { return p !== p0 && p.id !== e.p; }), from) || p0; q.x = from.x; q.y = from.y;
    if (p0.s === s && p0 !== q) { var dd = dist(p0, w); if (dd > 7) { p0.x = w.x + (p0.x - w.x) / dd * 7; p0.y = w.y + (p0.y - w.y) / dd * 7; } }
    for (i = 0; i < 8; i++) apart(1, 99, q); own(q);
  }
  function early(e) {  // offside: the pass is on, but the runner has gone too soon
    var s = e.s, by = {}; V.t[s].forEach(function (p) { by[p.id] = p; }); var r = by[e.p], a = by[e.a]; if (!r || !a || V.calm || V.mode !== "full") { land(e); return; }
    V.script = { e: e, s: s, how: "off", by: by, i: 0, t: 0, steps: [{ k: "gain", p: a }, { k: "bring", p: a, w: { x: a.x + dirOf(s) * 3, y: a.y }, a: "pass" }, { k: "early", p: r }, { k: "pass", p: r, from: a, off: 1, fast: 1 }, { k: "flag", p: r }] };
  }
  function stop(e) {  // a card or an injury: the man goes in on the ball, play stops and everybody can see who it is
    var p = V.t[e.s].filter(function (q) { return q.id === e.p; })[0]; if (!p || V.calm || V.mode !== "full") { land(e); if (V.mode !== "full") V.board = 1; return; }
    V.script = { e: e, s: e.s, how: "foul", by: {}, i: 0, t: 0, steps: [{ k: "foul", p: p }] };
  }
  function tell(a, st) { if (a && V.onStep && V.script) V.onStep(a, V.script.e, st.p, st.from, st.a); }
  function hop(Q, st) {  // one pass closer to the man who starts the move
    var C = V.car, s = Q.s, ol = offLine(s), opp = men(1 - s), best = null, bv = -1e9; men(s).forEach(function (q) { if (q === C || q.in || prog(s, q) > ol) return; var dd = dist(C, q); if (dd < 7 || dd > 38) return; var v = (dist(C, st.w) - dist(q, st.w)) + Math.min(4, laneGap(C, q, opp)) * 2 + rnd(0, 3); if (v > bv) { bv = v; best = q; } });
    if (best && bv > 6) { passTo(best); return true; } return false;
  }
  function step(dt) {  // runs the current step; returns when it is finished
    var Q = V.script, st = Q.steps[Q.i], b = V.ball, s = Q.s, d = dirOf(s), C = V.car; if (!st) { V.script = null; land(Q.e); rest(0.6); return; }
    var next = function () { Q.i++; Q.t = 0; }, first = !st.on; if (first) { st.on = 1; Q.t = 0; } Q.t += dt; Q.all = (Q.all || 0) + dt;
    if (Q.all > 24) { if (V.onStuck) V.onStuck(Q, st, b); V.script = null; land(Q.e); rest(0.2); return; }
    if (st.k === "wait") { if (Q.t >= st.d) { if (Q.how === "pen") { if (V.taker) V.taker.go = { x: b.x - d * 1.6, y: b.y, v: 5 }; V.taker = null; next(); return; } V.dead = 0; if (V.taker) own(V.taker); men(0).concat(men(1)).forEach(function (p) { p.go = null; }); V.taker = null; next(); lead(Q, 0); } return; }
    if (st.k === "foul") {
      if (st.go !== V.car) { st.go = V.car; } var tg = V.car || b; if (V.car === st.p || dist(st.p, tg) < 2.7 || Q.t > 1.7) { V.script = null; st.p.go = null; V.mark = { p: st.p, t: Q.e.t }; V.pause = 1.7; V.crawl = 0.25; land(Q.e); V.after = function () { V.mark = null; if (Q.e.t === "rc") syncPlayers(); if (Q.e.t !== "inj" && V.has === Q.e.s) looseBall(1 - Q.e.s); else if (!V.car && !b.fly && !V.free) looseBall(null); V.hold = 0.6; }; if (b.fly) { b.fly = null; looseBall(null); } return; }
      st.p.go = { x: tg.x, y: tg.y, v: st.p.vm }; return;
    }
    if (st.k === "gain") {
      if (V.has === s && C) { if (st.p) st.p.go = null; next(); return; } if (b.fly || V.free) { lead(Q, 1); return; } if (!C) { looseBall(s); return; }
      if (!st.w0) { st.w0 = st.tackle && dist(st.p, C) < 24 ? st.p : nearest(men(s), C); } var t = st.w0; t.go = { x: C.x + C.vx * 0.25, y: C.y + C.vy * 0.25, v: t.vm };
      if (dist(t, C) < 2.7) { t.go = null; fly(t, t.x + t.vx * 0.12, t.y + t.vy * 0.12, { dur: 0.22, steal: 1 }); }
      else if (Q.t > 1.5) { var near = nearest(men(s), C), dq = dist(near, C); near.go = null; fly(near, near.x + (C.x - near.x) / dq * Math.min(3, dq * 0.3), near.y + (C.y - near.y) / dq * Math.min(3, dq * 0.3), { steal: 1 }); }
      return;
    }
    if (st.k === "bring") {
      if (first) { lead(Q, 1); } if (b.fly || V.free || !C) { if (!b.fly && !V.free) looseBall(s); if (st.p && C !== st.p && !(b.fly && b.fly.to === st.p)) goTo(st.p, st.w); return; }
      if (st.any) { if (dist(C, st.w) < 15 || Q.t > 3 || (st.n || 0) > 2) { next(); return; } C.go = { x: st.w.x, y: st.w.y, v: 5.4 }; if (Q.t > 0.7 && dist(C, st.w) > 22 && hop(Q, st)) { st.n = (st.n || 0) + 1; C.go = null; Q.t = 0; } return; }
      if (C === st.p) { if (st.a0 == null) { st.a0 = 1; tell("start", st); var far = dist(C, st.w); if (far > 13) st.w = { x: C.x + (st.w.x - C.x) / far * 13, y: C.y + (st.w.y - C.y) / far * 13 }; } if (dist(C, st.w) < 1.8 || Q.t > 2.6) { C.go = null; next(); } else C.go = { x: st.w.x, y: st.w.y, v: Math.min(C.vm, 6.2) }; return; }
      goTo(st.p, st.w); var gap = dist(C, st.p);
      if ((dist(st.p, st.w) < 9 && gap < 34 && Q.t > 0.35) || Q.t > 1.9 || (st.n || 0) > 1 && Q.t > 0.5) { passTo(st.p); Q.t = 0; return; }
      if (Q.t > 0.5 && (st.n || 0) < 2 && gap > 24 && hop(Q, st)) { st.n = (st.n || 0) + 1; Q.t = 0; }
      return;
    }
    if (st.k === "early") {
      if (!C) { if (!b.fly && !V.free) looseBall(s); return; } var ol = offLine(s); st.p.go = { x: ownGoal(s) + d * Math.min(L - 5, ol + 4), y: clamp(st.p.y + (H / 2 - st.p.y) * 0.2, 6, H - 6), v: st.p.vm, past: 1 };
      if (prog(s, st.p) > ol + 1.1) { Q.line = ownGoal(s) + d * ol; Q.at = { x: st.p.x, y: st.p.y }; next(); } else if (Q.t > 2.8) { st.p.go = null; V.script = null; land(Q.e); } return;
    }
    if (st.k === "flag") {
      if (b.fly && Q.t < 0.5) return; V.mark = { p: st.p, t: "off", line: Q.line, at: Q.at }; V.t[s].forEach(function (p) { p.go = null; }); V.script = null; V.pause = 1.9; V.crawl = 0.2; land(Q.e);
      V.after = function () { V.mark = null; V.car = null; V.has = 1 - s; V.tr = 0; looseBall(1 - s); }; return;
    }
    if (st.k === "run") {
      if (first) { tell("carry", st); lead(Q, 1); var fr = dist(st.p, st.w); if (fr > 20) st.w = { x: st.p.x + (st.w.x - st.p.x) / fr * 20, y: st.p.y + (st.w.y - st.p.y) / fr * 20 }; }
      if (C !== st.p) { if (!b.fly && !V.free) own(st.p); return; } C.go = { x: st.w.x, y: st.w.y, v: C.vm * 0.93, hard: 1 }; if (dist(C, st.w) < 1 || Q.t > 3.4) { C.go = null; next(); } return;
    }
    if (st.k === "pass") {
      if (st.sent) { if (!b.fly && !V.free) { if (V.car !== st.p) own(st.p); if (st.clear) tell("clear", st); V.has = s; next(); } return; }
      if (first) lead(Q, 0); if (b.fly || V.free) return; if (!C) { looseBall(s); return; }
      if (C === st.p) { next(); return; } if (st.off) st.w = { x: clamp(st.p.x + d * 5, 4, L - 4), y: st.p.y };
      var sp = st.lob ? 17 : st.fast ? 20 : 17.5, bd = dist(b, st.w), tb = bd / sp + 0.12, tr = dist(st.p, st.w) / (st.p.vm * 0.9); if (!st.loose) goTo(st.p, st.w);
      if (st.loose || tr < tb + 0.15 || Q.t > 1.7) {
        if (tr > tb + 0.7) { var rc = st.p.vm * 0.85 * (tb + 0.35), rr = dist(st.p, st.w) || 1; st.w = { x: st.p.x + (st.w.x - st.p.x) / rr * rc, y: st.p.y + (st.w.y - st.p.y) / rr * rc }; }
        tell(st.loose ? "loose" : st.clear ? "" : st.cross ? "cross" : "pass", st); var bb = dist(b, st.w), tt = Math.max(clamp(bb / sp + 0.12, 0.25, 2.4), Math.min(dist(st.p, st.w) / (st.p.vm * 0.95), bb / sp + 0.8)); fly(st.p, st.w.x, st.w.y, { lob: st.lob, dur: tt }); st.sent = 1; lead(Q, 1); if (Q.steps[Q.i + 1] && Q.steps[Q.i + 1].k === "shot") guard(Q, st.w);
      } else if (!C.gk) C.go = null;
      return;
    }
    if (st.k === "shot") { if (Q.how !== "pen" && !C) { if (!b.fly && !V.free) looseBall(s); return; } if (Q.how !== "pen" && C !== st.p) { own(st.p); C = st.p; }
      if (Q.how !== "pen" && !st.near) { var ws = pt(s, Q.act[Q.act.length - 1]), ds = dist(C, ws); if (ds > 2.5 && prog(s, C) < prog(s, ws) + 3 && Q.t < 4.5) { if (first && ds > 7) tell("carry", { p: C }); C.go = { x: ws.x, y: ws.y, v: C.vm * 0.95, hard: 1 }; if (ds < 9) guard(Q, ws); return; } st.near = 1; Q.t = 0; C.go = null; }  // he only shoots from where the chance was
      if (Q.t < (Q.how === "pen" ? 0.5 : Q.e.head ? 0 : 0.12)) return; shoot(Q, st); }
  }
  function goTo(p, w) { if (!p || p === V.car) return; p.go = { x: w.x, y: w.y, v: p.vm }; }
  function lead(Q, n0) {  // whoever gets the ball after this one is already on his way
    for (var i = Q.i + 1, n = 0; i < Q.steps.length && n < 2; i++) { var q = Q.steps[i]; if (q.k !== "pass" || !q.w || q.p === V.car || q.p === Q.steps[Q.i].p || q.p.gk) continue; n++; var back = n + n0 === 1 ? 5 : 12; q.p.go = { x: q.w.x - dirOf(Q.s) * back, y: q.w.y + (q.p.y - q.w.y) * (n === 1 ? 0.25 : 0.5), v: Math.min(q.p.vm, n === 1 ? 7 : 5.5) }; }
  }
  function guard(Q, w) {  // a shot that is going to be blocked: the man who blocks it gets across in time
    if (Q.e.end !== "blocked") return; var bl = Q.by[Q.e.blk], g = { x: L - ownGoal(Q.s), y: H / 2 }, dd = dist(w, g) || 1, x = w.x + (g.x - w.x) / dd * 3.6, y = w.y + (g.y - w.y) / dd * 3.6; if (!bl || bl.gk || bl.s === Q.s || dist(bl, { x: x, y: y }) > 13) bl = nearest(men(1 - Q.s), { x: x, y: y }); if (bl) { bl.go = { x: x, y: y, v: bl.vm }; Q.bl = bl; }
  }
  var ENDY = { inL: 31.8, inR: 36.2, held: 34, parried: 32.2, wideL: 28.4, wideR: 39.6, over: 34, post: 30.3 };
  function shoot(Q, st) {
    var e = Q.e, s = Q.s, d = dirOf(s), gx = L - ownGoal(s), b = V.ball, end = e.end, gk = keeper(1 - s);
    tell(e.head ? "head" : "shot", st); V.dead = 0;
    if (!V.calm && ((e.xg || 0) >= 0.2 || e.t === "goal" || e.big)) V.slow = 0.6;
    if (end === "blocked") {
      var vx = gx - b.x, vy = H / 2 - b.y, l = Math.hypot(vx, vy) || 1, off = function (p) { var t = ((p.x - b.x) * vx + (p.y - b.y) * vy) / l; return { t: t, o: Math.abs((p.x - b.x) * vy - (p.y - b.y) * vx) / l }; }, bl = Q.bl, q = bl && off(bl);
      if (!bl || q.t < 0.8 || q.t > 9 || q.o > 2.5) bl = men(1 - s).filter(function (p) { var z = off(p); return z.t > 0.8 && z.t < 12; }).sort(function (a, c) { return off(a).o - off(c).o; })[0] || nearest(men(1 - s), b);
      if (bl) { q = off(bl); var tq = clamp(q.t, 1.6, 9), hx = b.x + vx / l * tq, hy = b.y + vy / l * tq; bl.go = { x: hx, y: hy, v: 10, hard: 1, a: 60 }; fly(null, hx, hy, { dur: clamp(tq / 26, 0.14, 0.34), shot: "blocked", by: s }); }
      else fly(null, b.x + vx / l * 4, b.y + vy / l * 4, { dur: 0.2, shot: "blocked", by: s });
    } else {
      var goal = e.t === "goal", ay = e.to ? e.to[1] / 100 * H : ENDY[end] + rnd(-0.5, 0.5);  // the words decide which side of the post it is
      if (goal) ay = clamp(ay, 31, 37); else if (end === "wideL") ay = Math.min(ay, 29); else if (end === "wideR") ay = Math.max(ay, 39); else if (end === "post") ay = ay < 34 ? 30.3 : 37.7; else ay = clamp(ay, 31, 37);
      var ty = at(s, 0, ay).y, saved = end === "held" || end === "parried", tx = saved ? gx - d * 1.4 : end === "post" ? gx : gx + d * (goal ? 1.4 : 2.8);
      fly(null, tx, ty, { dur: clamp(Math.hypot(tx - b.x, ty - b.y) / (e.head ? 19 : 28), 0.3, 1.2), shot: end, by: s, top: end === "over" ? 5 : e.head ? 1.2 : 0.7 });
      if (gk) gk.go = { x: gx - d * 1.4, y: saved ? ty : e.how === "pen" ? H - ty : ty + (gk.y - ty) * 0.45, v: 8.5, hard: 1, a: 45 };
    }
    V.script = null; V.shot = e;
  }
  function rest(p, fn) { V.pause = p; V.crawl = 1; V.after = function () { if (V.mode !== "full") { V.board = 1; return; } if (fn) fn(); }; }  // what comes after the ball is dead
  function afterShot(F) {
    var s = F.by, e = V.shot, b = V.ball, d = dirOf(s), gk = keeper(1 - s), key = V.mode !== "full"; V.shot = null; V.slow = 0;
    V.t[0].concat(V.t[1]).forEach(function (p) { p.go = null; });
    if (F.shot === "inL" || F.shot === "inR") {
      V.net = 1; V.shake = V.calm ? 0 : 1; V.banner = { t: "GOAL", k: V.k[s], d: 1.3 }; if (e) land(e);
      var sc = e && V.t[s].filter(function (p) { return p.id === e.p; })[0], cy = sc && sc.y < H / 2 ? 5 : H - 5, cx = L - ownGoal(s) - d * 6; if (sc) { sc.go = { x: cx, y: cy, v: 6.4 }; men(s).filter(function (p) { return p !== sc; }).sort(function (a, c) { return dist(a, sc) - dist(c, sc); }).slice(0, 5).forEach(function (p, i) { p.go = { f: sc, dx: -d * (3 + i % 2 * 2.6), dy: (i - 2) * 2.6 * (cy < 34 ? 1 : -1) + (cy < 34 ? 4 : -4), v: 6 }; }); }
      V.dead = 1; rest(3, function () { V.dead = 0; V.net = 0; cutTo(function () { kickoff(1 - s); }); }); var a0 = V.after; V.after = function () { V.dead = 0; V.net = 0; a0(); }; return;
    }
    if (e) land(e);
    if (F.shot === "held") { own(gk); V.hold = 1.6; if (key) rest(1); }
    else if (F.shot === "parried") { bounce(s, b.x - d * rnd(3, 7), b.y + (b.y > 34 ? 1 : -1) * rnd(11, 17), 0.7); if (key) rest(1.1); }
    else if (F.shot === "blocked") { bounce(s, b.x - d * rnd(5, 10), b.y + (Math.random() < 0.5 ? 1 : -1) * rnd(7, 13), 0.75, 1); if (key) rest(1.1); }
    else if (F.shot === "post") { bounce(s, b.x - d * 13, b.y - rnd(4, 10), 0.6); if (key) rest(1.1); }
    else { V.dead = 1; rest(0.9, function () { goalKick(1 - s); }); var a1 = V.after; V.after = function () { V.dead = 0; a1(); }; }
  }
  function goalKick(s) { var gk = keeper(s), w = at(s, 5.5, V.ball.y < H / 2 === (s === 0) ? 29 : 39); V.has = s; V.tr = 0; fly(gk, w.x, w.y, { lob: 1, dur: Math.max(1, dist(gk, w) / 3.4) }); V.hold = 1; }
  function bounce(s, x, y, dur, lob) { V.ball.z = 0; fly(null, clamp(x, 2, L - 2), clamp(y, 2, H - 2), { dur: dur, lob: lob, loose: 1 - s + 1 }); }
  function land(e, quick) { if (V.onLand) V.onLand(e, quick); }

  // ---------- update ----------
  function update(dt, speed, share) {
    if (!V) return; if (V.pk) { kickFrame(dt * Math.min(1.4, speed || 1)); return; } if (V.over || !speed) return;
    var left = Math.min(0.6, dt * speed); try { while (left > 1e-4) { var q = Math.min(left, 0.025); frame(q, share); left -= q; } } catch (e) { if (window.console) console.error(e); recover(); }
  }
  function recover() { if (!V) return; if (V.shot) { land(V.shot); V.shot = null; } if (V.script) { land(V.script.e); V.script = null; } if (V.cut) { V.queue = []; V.cut = null; V.veil = 0; } V.pause = 0; V.after = null; V.mark = null; V.dead = 0; looseBall(null); if (V.mode !== "full") V.board = 1; }
  function frame(dt, share) {
    if (share != null) V.share = share; V.clock += dt; V.tr += dt;
    if (V.banner) { V.banner.d -= dt; if (V.banner.d <= 0) V.banner = null; }
    if (V.shake > 0) V.shake = Math.max(0, V.shake - dt * 2);
    V.bd = clamp(V.bd + (V.board && !V.cut ? dt : -dt) * 5, 0, 1);
    if (V.cut) {
      var C = V.cut; C.t += dt; if (!C.done && C.t >= C.d) { C.done = 1; C.fn(); V.trail = []; }
      V.veil = C.done ? clamp(1 - (C.t - C.d) / C.d, 0, 1) : clamp(C.t / C.d, 0, 1); if (C.t >= 2 * C.d) { V.cut = null; V.veil = 0; } else if (!C.done && !V.board) move(dt * 0.4); return;
    }
    if (V.pause > 0) { V.pause -= dt; if (V.ball.fly) travel(dt); chase(dt); feet(dt); if (V.pause <= 0 && V.after) { var f = V.after; V.after = null; V.crawl = 0; f(); return; } move(dt * (V.crawl || 0.4)); trail(); return; }
    if (!V.script && !V.shot && V.queue.length && !(V.ball.fly && (V.ball.fly.shot || V.ball.fly.loose))) { begin(V.queue.shift()); if (V.cut) return; }
    if (V.board && !V.script && !V.shot) return;  // between the moments the clock runs and nobody needs to
    if (V.slow) dt *= V.slow;
    if (V.ball.fly) travel(dt); else if (V.free) chase(dt); else if (V.car) { feet(dt); if (!V.script) { V.hold -= dt * (V.car.gk ? 1 : near(V.car) < 2.6 ? 1.8 : 1); if (V.hold <= 0) decide(); } } else if (!V.dead) looseBall(null);
    if (V.script) step(dt);
    move(dt); trail();
  }
  function near(p) { var n = nearest(men(1 - p.s), p); return n ? dist(n, p) : 20; }
  function trail() { var b = V.ball, l = V.trail[V.trail.length - 1]; if (l) roll(b.x - l[0], b.y - l[1]); V.trail.push([b.x, b.y, b.z]); if (V.trail.length > 12) V.trail.shift(); }
  function travel(dt) {
    var b = V.ball, F = b.fly; F.t += dt / F.dur; var k = Math.min(1, F.t), q = F.lob ? k + 0.1 * k * (1 - k) : F.shot ? k : k + 0.3 * k * (1 - k); b.x = F.fx + (F.tx - F.fx) * q; b.y = F.fy + (F.ty - F.fy) * q;
    b.z = F.shot ? (F.top || 0) * k : F.lob ? Math.sin(k * Math.PI) * clamp(F.d * 0.14, 1.6, 5) : 0; if (k < 1) return;
    b.fly = null; if (F.shot) { afterShot(F); return; } b.z = 0;
    if (F.loose) { looseBall(F.loose - 1, (F.tx - F.fx) / F.dur * 0.22, (F.ty - F.fy) / F.dur * 0.22); return; }
    if (!F.to) { looseBall(null); return; }
    if (dist(F.to, b) < 2) { own(F.to); V.hold = rnd(0.45, 1.15) * [1.35, 1, 0.65][tacOf(V.has).tempo]; } else { looseBall(F.to.s, (F.tx - F.fx) / F.dur * 0.18, (F.ty - F.fy) / F.dur * 0.18); V.free.p = F.to; }
  }
  function chase(dt) {  // a ball nobody has: the first man there takes it
    var f = V.free, b = V.ball; if (!f) return; f.t += dt; b.x += f.vx * dt; b.y += f.vy * dt; var fr = Math.max(0, 1 - 2.2 * dt); f.vx *= fr; f.vy *= fr; if (b.x < 1 || b.x > L - 1) { b.x = clamp(b.x, 1, L - 1); f.vx = 0; } if (b.y < 1 || b.y > H - 1) { b.y = clamp(b.y, 1, H - 1); f.vy = 0; }
    var all = f.s == null ? men(0).concat(men(1)) : men(f.s); if (!f.p || V.t[f.p.s].indexOf(f.p) < 0 || f.t > 2.5) { f.p = all.sort(function (a, c) { return dist(a, b) / a.vm - dist(c, b) / c.vm; })[0]; f.t = 0; } if (f.p && dist(f.p, b) < 1.7) { var p = f.p; own(p); V.hold = rnd(0.4, 0.9); }
  }
  function feet(dt) {  // the ball stays a step in front of him
    var p = V.car, b = V.ball; if (!p || b.fly) return; if (V.dead && V.taker === p) return; var sp = Math.hypot(p.vx, p.vy), rb = V.port ? 2.6 : 2.15, cx = p.x + p.ux * (rb + sp * 0.05), cy = p.y + p.uy * (rb + sp * 0.05), dx = clamp(cx, 0.4, L - 0.4) - b.x, dy = clamp(cy, 0.4, H - 0.4) - b.y, dd = Math.hypot(dx, dy), mv = Math.min(dd, Math.max(dd * 9, 1.5) * dt, 15 * dt); if (dd > 0.01) { b.x += dx / dd * mv; b.y += dy / dd * mv; } b.z = 0;
  }
  function gkSpot(p) { var s = p.s, g = { x: ownGoal(s), y: H / 2 }, b = V.ball, dd = dist(b, g) || 1, off = clamp(dd * 0.13, 1.2, 13), y = H / 2 + (b.y - H / 2) / dd * off * 1.15; return { x: g.x + (b.x - g.x) / dd * off, y: clamp(y, H / 2 - 5.5, H / 2 + 5.5) }; }
  function assign() {  // the side without the ball: who goes to it, who covers, who picks up whom
    var s = 1 - V.has, b = V.ball.fly && !V.ball.fly.shot ? { x: V.ball.fly.tx, y: V.ball.fly.ty } : V.ball, me = men(s), l = me.map(function (p) { return [dist(p, b) + (prog(s, p) > prog(s, b) + 1 ? 3 : 0) - (V.first === p ? 2.5 : V.second === p ? 1 : 0), p]; }).sort(function (a, c) { return a[0] - c[0]; });
    me.forEach(function (p) { p.mk = null; }); V.first = l[0] && l[0][1]; V.second = l[1] && l[1][1]; var T = tacOf(s), hm = prog(s, b), third = l[2] && l[2][1], press3 = T.press === 2 && hm > 35;
    var free = me.filter(function (p) { return p !== V.first && p !== V.second; }), og = { x: ownGoal(s), y: H / 2 };
    men(1 - s).filter(function (q) { return q !== V.car; }).sort(function (a, c) { return dist(a, og) - dist(c, og); }).forEach(function (q) { var bp = null, bv = 12; free.forEach(function (p) { var g = base(p), v = dist(g, q) * 0.6 + dist(p, q) * 0.4 - (p.mk0 === q ? 2.5 : 0); if (v < bv) { bv = v; bp = p; } }); if (bp) { bp.mk = q; free.splice(free.indexOf(bp), 1); } });
    me.forEach(function (p) { p.mk0 = p.mk; }); V.third = press3 ? third : null;
  }
  var OFS = [[0, 0], [6, 0], [-5, 0], [0, 6], [0, -6], [5, 5], [5, -5], [-4, 5], [-4, -5]];
  function support(p) {  // without the ball in the side that has it: find the spot where he can be reached
    var g = base(p), c = V.car || V.ball, s = p.s, d = dirOf(s), opp = men(1 - s), mates = V.t[s], bv = -1e9, bo = OFS[0], lim = offLine(s) - 0.6;
    OFS.forEach(function (o) { var q = { x: g.x + d * o[0], y: g.y + o[1] }; if (q.y < 2 || q.y > H - 2 || prog(s, q) > lim + 1) return; var n = nearest(opp, q), dc = dist(q, c), v = Math.min(9, n ? dist(n, q) : 9) + Math.min(5, laneGap(c, q, opp)) * 1.1 - Math.hypot(o[0], o[1]) * 0.22 - (dc < 9 ? (9 - dc) * 1.3 : 0) - Math.hypot(o[0] - p.ox, o[1] - p.oy) * 0.25; mates.forEach(function (m) { if (m === p) return; var x = dist(m, q); if (x < 7) v -= (7 - x) * 0.8; }); if (v > bv) { bv = v; bo = o; } });
    p.ox = bo[0]; p.oy = bo[1]; if (p.fy > 60 && Math.random() < 0.22 && prog(s, V.ball) > 38) p.rn = 1.5;  // a run in behind
  }
  function aim(p, dt, line) {
    var s = p.s, b = V.ball, F = b.fly, d = dirOf(s), og = ownGoal(s), on = V.has === s, tg;
    if (F && F.to === p) return { x: F.tx, y: F.ty, v: p.vm, hard: 1 };
    if (V.free && V.free.p === p) return { x: b.x + V.free.vx * 0.3, y: b.y + V.free.vy * 0.3, v: p.vm, hard: 1 };
    if (p.go) { tg = p.go.f ? { x: p.go.f.x + p.go.dx, y: p.go.f.y + p.go.dy, v: p.go.v } : p.go; if (on && !p.go.past && !p.go.hard && p !== V.car && !V.dead && line < 900) { var l0 = og + d * (line - 0.5); if ((tg.x - l0) * d > 0) tg = { x: l0, y: tg.y, v: tg.v }; } return tg; }
    if (p === V.car) return carry(p, dt);
    if (p.gk) { tg = gkSpot(p); return { x: tg.x, y: tg.y, v: 4.6 }; }
    var g = base(p), quick = V.tr < 3 ? 1.2 : 0, v;
    if (on) {
      p.tk -= dt; if (p.tk <= 0) { p.tk = rnd(0.6, 1.3); support(p); } if (p.rn > 0) p.rn -= dt; tg = { x: g.x + d * (p.ox + (p.rn > 0 ? 9 : 0)), y: g.y + p.oy }; var lim = og + d * (line - 0.8); if ((tg.x - lim) * d > 0) tg.x = lim;
    } else if (p === V.first && !V.dead) {
      var hm = prog(s, b), T = tacOf(s), st = (T.press === 0 && hm > 40) || (T.press === 1 && hm > 66) ? 5.5 : 1.9, bx = F && !F.shot ? F.tx : b.x, by = F && !F.shot ? F.ty : b.y, gd = Math.hypot(og - bx, H / 2 - by) || 1; return { x: bx + (og - bx) / gd * st, y: by + (H / 2 - by) / gd * st, v: Math.min(p.vm, st > 3 ? 5 : 6.8) };
    } else if (p === V.second && !V.dead) { var g2 = Math.hypot(og - b.x, H / 2 - b.y) || 1; tg = { x: (b.x + (og - b.x) / g2 * 8) * 0.65 + g.x * 0.35, y: (b.y + (H / 2 - b.y) / g2 * 8) * 0.65 + g.y * 0.35 }; }
    else if (p === V.third && V.car) { var n3 = nearest(men(1 - s), V.car, V.car); tg = n3 ? { x: n3.x + (b.x - n3.x) * 0.25, y: n3.y + (b.y - n3.y) * 0.25 } : g; }
    else if (p.mk) { var m = p.mk, deep = prog(s, b) < 40, gg = Math.hypot(og - m.x, H / 2 - m.y) || 1, mx = m.x + (og - m.x) / gg * 1.9, my = m.y + (H / 2 - m.y) / gg * 1.9, wx = deep ? 0.55 : 0.2, wy = deep ? 0.75 : 0.5; tg = { x: g.x + (mx - g.x) * wx, y: g.y + (my - g.y) * wy }; }
    else tg = g;
    if (p.gx == null) { p.gx = tg.x; p.gy = tg.y; } var ks = Math.min(1, dt * 2.6); p.gx += (tg.x - p.gx) * ks; p.gy += (tg.y - p.gy) * ks;
    var dd = Math.hypot(p.gx - p.x, p.gy - p.y); v = V.dead ? 1.8 : (dd < 1.5 ? 1.8 : dd < 5 ? 3.4 : dd < 11 ? 5 : 6.4) + quick + (p.rn > 0 ? 1.6 : 0);
    return { x: p.gx, y: p.gy, v: Math.min(p.vm, v) };
  }
  function steer(p, g, dt) {  // speed up, turn and stop like a person
    var dx = g.x - p.x, dy = g.y - p.y, dd = Math.hypot(dx, dy), want = dd < 0.15 ? 0 : g.hard ? Math.min(g.v, dd * 6 + 0.5) : Math.min(g.v, Math.sqrt(8 * dd), dd * 2.6 + 0.2), ax = (dd ? dx / dd * want : 0) - p.vx, ay = (dd ? dy / dd * want : 0) - p.vy, al = Math.hypot(ax, ay), mx = (g.a || (g.hard ? 14 : 9)) * dt, k = al > mx ? mx / al : 1;
    p.vx += ax * k; p.vy += ay * k; p.x += p.vx * dt; p.y += p.vy * dt; if (p.in && p.y > 1) p.in = 0; if (!p.in) { p.x = clamp(p.x, 0.6, L - 0.6); p.y = clamp(p.y, 0.6, H - 0.6); }
    var sp = Math.hypot(p.vx, p.vy), t = Math.min(1, dt * 7), wx = sp > 0.8 ? p.vx / sp : dirOf(p.s), wy = sp > 0.8 ? p.vy / sp : 0; p.ux += (wx - p.ux) * t; p.uy += (wy - p.uy) * t; var ul = Math.hypot(p.ux, p.uy) || 1; p.ux /= ul; p.uy /= ul;
  }
  function move(dt) {
    var b = V.ball, free = V.dead || V.shot || b.fly && b.fly.shot || V.script && (V.script.how === "set" || V.script.how === "pen"), line = [0, 1].map(function (s) { return free ? 999 : offLine(s); });
    V.th -= dt; if (V.th <= 0) { V.th = 0.3; assign(); }
    V.t[0].concat(V.t[1]).forEach(function (p) { steer(p, aim(p, dt, line[p.s]), dt); });
    V.ghosts = V.ghosts.filter(function (g) { var x = g.go || (g.go = { x: L / 2 - dirOf(g.s) * 6, y: -3, v: 5 }); g.in = 1; steer(g, x, dt); if (g.y < 3) g.a -= dt * 1.5; return g.a > 0; });
    apart(dt, 3.2);
  }
  function apart(dt, v, still) {  // nobody stands on anybody else: they step aside, never jump
    var all = V.t[0].concat(V.t[1]), room = V.port ? 5.2 : 3.4, mx = v * dt;
    all.forEach(function (p) { p.a0 = p.x; p.a1 = p.y; });
    for (var i = 0; i < all.length; i++) for (var j = i + 1; j < all.length; j++) {
      var p = all[i], q = all[j], dx = p.x - q.x, dy = p.y - q.y, d2 = Math.hypot(dx, dy), hot = p === V.car || q === V.car, min = hot ? room * (V.port ? 0.78 : 0.72) : room; if (d2 >= min) continue; if (d2 < 0.01) { dx = 0.1; dy = 0.1; d2 = 0.14; }
      var u = Math.min((min - d2) / 2, mx), ux = dx / d2, uy = dy / d2, fp = p === V.car || p === still || (V.ball.fly && V.ball.fly.to === p) || p.go && p.go.hard, fq = q === V.car || q === still || (V.ball.fly && V.ball.fly.to === q) || q.go && q.go.hard;
      if (!fp) { p.x += ux * u; p.y += uy * u; } if (!fq) { q.x -= ux * u; q.y -= uy * u; }
    }
    all.forEach(function (p) { var dx = p.x - p.a0, dy = p.y - p.a1, d = Math.hypot(dx, dy), k = mx * 1.15; if (d > k) { p.x = p.a0 + dx / d * k; p.y = p.a1 + dy / d * k; } });  // in a crowd the pushes do not add up
  }
  function flush() { if (!V) return; var l = []; if (V.shot) l.push(V.shot); if (V.script) l.push(V.script.e); if (V.cut && V.cut.busy && !V.cut.done && V.cut.e) l.push(V.cut.e); l = l.concat(V.queue); V.shot = V.script = V.after = V.mark = V.taker = null; V.cut = null; V.veil = 0; V.queue = []; V.pause = V.slow = V.net = V.dead = 0; V.t[0].concat(V.t[1]).forEach(function (p) { p.go = null; }); if (V.ball.fly && V.ball.fly.shot || !V.ball.fly && !V.car) looseBall(null); if (V.mode !== "full") V.board = 1; l.forEach(function (e) { land(e, true); }); }
  function halftime(s) { flush(); kickoff(s == null ? 1 : s); draw(); }
  function fulltime() { if (!V) return; flush(); V.over = true; V.ball.fly = null; V.board = 0; V.bd = 0; V.banner = { t: "Full-time", d: 1e9 }; draw(); }

  // ---------- the ball: a white sphere with twelve dark panels that really rolls ----------
  var PAN = (function () { var g = (1 + Math.sqrt(5)) / 2, n = Math.hypot(1, g), o = []; [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { o.push([0, a / n, b * g / n], [a / n, b * g / n, 0], [b * g / n, 0, a / n]); }); }); return o; })();
  function roll(dx, dy, flat) {  // turn the sphere by the distance the ball covered on screen
    if (V.port && !flat) { var t = dx; if (V.side === 0) { dx = dy; dy = -t; } else { dx = -dy; dy = t; } }
    var d = Math.hypot(dx, dy); if (d < 0.001) return; var a = Math.min(1.1, d / 1.3), ux = -dy / d, uy = dx / d, c = Math.cos(a), s = Math.sin(a);
    V.pan = V.pan.map(function (v) { var k = (ux * v[0] + uy * v[1]) * (1 - c), q = [v[0] * c + uy * v[2] * s + ux * k, v[1] * c - ux * v[2] * s + uy * k, v[2] * c + (ux * v[1] - uy * v[0]) * s], l = Math.hypot(q[0], q[1], q[2]) || 1; return [q[0] / l, q[1] / l, q[2] / l]; });
  }
  function drawBall(c, x, y, r) {
    c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = "#ffffff"; c.fill(); c.clip();
    V.pan.forEach(function (v) {
      if (v[2] < -0.25) return; var sz = r * 0.4;
      c.save(); c.translate(x + v[0] * r, y + v[1] * r); c.rotate(Math.atan2(v[1], v[0])); c.scale(Math.max(0.25, v[2]), 1); c.beginPath(); for (var i = 0; i < 5; i++) { var t = i * 1.2566; c[i ? "lineTo" : "moveTo"](Math.cos(t) * sz, Math.sin(t) * sz); } c.closePath(); c.fillStyle = "#17122b"; c.fill(); c.restore();
    });
    c.beginPath(); c.arc(x - r * 0.3, y - r * 0.35, r * 1.25, 0, 7); c.lineWidth = r * 0.5; c.strokeStyle = "rgba(23,18,43,.16)"; c.stroke(); c.restore();
    c.beginPath(); c.arc(x, y, r, 0, 7); c.lineWidth = Math.max(1, r * 0.1); c.strokeStyle = "#17122b"; c.stroke();
  }

  // ---------- a penalty in the shoot-out, seen from behind the taker ----------
  // k: {s, p, gk, res: "goal" | "saved" | "off", dir: "L" | "C" | "R"}
  function kick(k, done) { if (!V) return; V.pk = { k: k, t: 0, done: done, hi: Math.random() < 0.45 ? 0.68 : 0.22, gd: k.res === "saved" ? k.dir : k.dir === "C" ? (Math.random() < 0.5 ? "L" : "R") : Math.random() < 0.45 ? k.dir : k.dir === "L" ? "R" : "L" }; }
  function kickFrame(dt) { var K = V.pk; if (!K.k) return; K.t += dt; if (K.t > 1 && K.t < 1.5) roll(0, -dt * 30, 1); if (K.t > 1.55 && !K.told) { K.told = 1; if (K.done) K.done(K.k); } }
  function penScene() { if (V) { flush(); V.over = false; V.banner = null; V.pk = { k: null, t: 0 }; draw(); } }
  function disc(c, x, y, r, k, p, num) {  // a player as his round photo (or initials), with number and name
    c.save(); c.translate(x, y); c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = k.f; c.fill();
    if (p && p.img) { c.save(); c.clip(); c.drawImage(p.img, -r, -r, r * 2, r * 2); c.restore(); }
    else { c.fillStyle = k.t; c.font = "800 " + Math.round(r * 0.8) + "px Inter, system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(p ? p.i : "", 0, r * 0.04); }
    c.beginPath(); c.arc(0, 0, r, 0, 7); c.strokeStyle = k.f; c.lineWidth = r * 0.14; c.stroke(); c.beginPath(); c.arc(0, 0, r * 1.09, 0, 7); c.strokeStyle = "#ffffff"; c.lineWidth = r * 0.05; c.stroke();
    if (num !== "" && num != null) { c.beginPath(); c.arc(r * 0.8, -r * 0.7, r * 0.33, 0, 7); c.fillStyle = k.f; c.fill(); c.strokeStyle = "#ffffff"; c.lineWidth = r * 0.05; c.stroke(); c.fillStyle = k.t; c.font = "800 " + Math.round(r * 0.36) + "px Inter, system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(num), r * 0.8, -r * 0.68); }
    if (p && p.n) { var fs = Math.max(11 * Math.min(2, window.devicePixelRatio || 1), r * 0.36), w; c.font = "700 " + Math.round(fs) + "px Inter, system-ui, sans-serif"; w = c.measureText(p.n).width + fs * 0.8; c.fillStyle = "rgba(7,5,26,.86)"; c.fillRect(-w / 2, r * 1.0, w, fs * 1.45); c.fillStyle = "#ffffff"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(p.n, 0, r * 1.0 + fs * 0.76); }
    c.restore();
  }
  function glove(c, x, y, r, a, side) {  // a keeper's glove: palm, four fingers, thumb
    c.save(); c.translate(x, y); c.rotate(a); c.scale(side, 1); c.fillStyle = "#ffffff"; c.strokeStyle = "#17122b"; c.lineWidth = r * 0.12; c.lineJoin = c.lineCap = "round";
    [[-0.62, -1.15], [-0.22, -1.42], [0.2, -1.4], [0.6, -1.1]].forEach(function (f) { c.beginPath(); c.moveTo(f[0] * r * 0.8, 0); c.lineTo(f[0] * r, f[1] * r); c.lineWidth = r * 0.46; c.strokeStyle = "#17122b"; c.stroke(); c.lineWidth = r * 0.3; c.strokeStyle = "#ffffff"; c.stroke(); });
    c.beginPath(); c.moveTo(-r * 0.5, r * 0.1); c.lineTo(-r * 1.15, -r * 0.35); c.lineWidth = r * 0.46; c.strokeStyle = "#17122b"; c.stroke(); c.lineWidth = r * 0.3; c.strokeStyle = "#ffffff"; c.stroke();
    c.beginPath(); c.ellipse(0, 0, r * 0.78, r * 0.72, 0, 0, 7); c.fillStyle = "#ffffff"; c.fill(); c.lineWidth = r * 0.1; c.strokeStyle = "#17122b"; c.stroke(); c.fillStyle = "#c3b2ff"; c.fillRect(-r * 0.55, r * 0.5, r * 1.1, r * 0.42); c.strokeRect(-r * 0.55, r * 0.5, r * 1.1, r * 0.42); c.restore();
  }
  function paintKick() {
    var c = V.ctx, W = V.cv.width, Hh = V.cv.height, K = V.pk, k = K.k, gw = Math.min(W * 0.8, Hh * 1.25), gh = gw / 2.75, gx = (W - gw) / 2, gy = Hh * 0.46 - gh * 0.55, base0 = gy + gh, i;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = "#0d0826"; c.fillRect(0, 0, W, Hh);
    for (i = 0; i < 320; i++) { c.fillStyle = ["#2a2150", "#3a2f6b", "#1d1540", "#51458a"][i % 4]; c.beginPath(); c.arc((i * 97.3 * W / 640) % W, (i * 53.7) % Math.max(1, base0 - gh * 0.1), gw * 0.011, 0, 7); c.fill(); }
    c.fillStyle = "#237650"; c.fillRect(0, base0 - 1, W, Hh); c.fillStyle = "#1f6b45"; c.fillRect(0, base0 + (Hh - base0) * 0.22, W, (Hh - base0) * 0.3);
    c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = Math.max(2, gw * 0.006); c.beginPath(); c.moveTo(0, base0); c.lineTo(W, base0); c.stroke();
    c.strokeStyle = "rgba(255,255,255,.22)"; c.lineWidth = Math.max(1, gw * 0.002); c.beginPath(); for (i = 1; i < 22; i++) { c.moveTo(gx + gw * i / 22, gy); c.lineTo(gx + gw * i / 22, base0); } for (i = 1; i < 9; i++) { c.moveTo(gx, gy + gh * i / 9); c.lineTo(gx + gw, gy + gh * i / 9); } c.stroke();
    c.strokeStyle = "#ffffff"; c.lineWidth = gw * 0.018; c.lineCap = "round"; c.beginPath(); c.moveTo(gx, base0); c.lineTo(gx, gy); c.lineTo(gx + gw, gy); c.lineTo(gx + gw, base0); c.stroke();
    var fl = k ? clamp((K.t - 1) / 0.42, 0, 1) : 0, e = fl * (2 - fl), dx = { L: -0.36, C: 0, R: 0.36 }, sx = W / 2, sy = base0 + (Hh - base0) * 0.5;
    var gdx = k ? dx[K.gd] : 0, kx, ky;
    if (k) {  // the keeper: his face, and both gloves going for the ball
      var kr = gh * 0.21, reach = 1 + 0.35 * e; kx = W / 2 + gdx * gw * e * 0.72; ky = base0 - kr * 1.75 - (gdx ? e * gh * (K.hi > 0.5 ? 0.24 : -0.02) : e * gh * 0.06); var lean = gdx ? (gdx > 0 ? 1 : -1) * e : 0;
      disc(c, kx, ky, kr, V.k[3 - k.s], k.gpic, 1);
      [-1, 1].forEach(function (sd) { var a = sd * (1.05 - 0.35 * e) + lean * 0.95; glove(c, kx + Math.sin(a) * kr * 1.42 * reach, ky - Math.cos(a) * kr * 1.42 * reach, kr * 0.4, a, sd); });
    }
    var off = k && k.res === "off", tx = W / 2 + (k ? dx[k.dir] * gw * (off && k.dir !== "C" ? 1.55 : 1) : 0), ty = off && k.dir === "C" ? gy - gh * 0.3 : base0 - gh * (k ? K.hi : 0.2), hit = fl >= 1, after = k ? clamp((K.t - 1.42) / 0.5, 0, 1) : 0;
    if (hit && k.res === "saved") { tx += (k.dir === "L" ? -1 : 1) * gw * 0.12 * after; ty = Math.min(base0 + gh * 0.05, ty + gh * 0.5 * after); } if (hit && k.res === "goal") ty = Math.min(base0 - gw * 0.02, ty + gh * K.hi * after);
    var bx = sx + (tx - sx) * (hit ? 1 : e), by = sy + (ty - sy) * (hit ? 1 : e) - Math.sin(fl * Math.PI) * gh * 0.08, r = gw * (0.036 - 0.012 * e);
    c.fillStyle = "rgba(4,20,12,.4)"; c.beginPath(); c.ellipse(bx, Math.max(base0 + 2, sy + r * 0.8 + (base0 - sy) * e), r, r * 0.32, 0, 0, 7); c.fill(); drawBall(c, bx, by, r);
    if (k) { var ru = clamp(K.t, 0, 1), pr = Math.min(gh * 0.27, (Hh - base0) * 0.24); disc(c, sx - gw * 0.036 - pr * (2.3 - 0.95 * ru), sy + (Hh - sy) * (0.42 - 0.3 * ru), pr, V.k[k.s], k.pic, k.num || ""); }
    if (k && K.t > 1.5) { var g = k.res === "goal", fs = Math.min(gw * 0.2, Hh * 0.17); c.globalAlpha = clamp((K.t - 1.5) * 5, 0, 1); c.fillStyle = g ? V.k[k.s].f : "#07051a"; c.fillRect(0, Hh * 0.03, W, fs * 1.25); c.fillStyle = g ? V.k[k.s].t : "#ffffff"; c.font = "400 " + Math.round(fs) + "px Anton, Impact, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(g ? "GOAL" : k.res === "saved" ? "SAVED" : "MISSED", W / 2, Hh * 0.03 + fs * 0.66); c.globalAlpha = 1; }
  }

  // ---------- drawing ----------
  function resize() {
    if (!V || !V.cv) return;
    var cv = V.cv, box = cv.parentElement, dpr = Math.min(2, window.devicePixelRatio || 1), w = (box && box.clientWidth) || 640, h = (box && box.clientHeight) || 400;
    V.port = w < 560 && h > w * 0.95;
    var pw = V.port ? H + 5 : L + 7, ph = V.port ? L + 7 : H + 5, k = Math.min(w / pw, h / ph), yk = V.port ? 1 : clamp(h / (ph * k), 1, 1.24);
    cv.style.width = Math.floor(pw * k) + "px"; cv.style.height = Math.floor(ph * k * yk) + "px"; cv.width = Math.floor(pw * k * dpr); cv.height = Math.floor(ph * k * yk * dpr);
    V.sc = cv.width / pw; V.yk = yk; draw();
  }
  function P(x, y) {  // pitch metres to canvas; upright view always has your side attacking up the screen
    var sc = V.sc; if (!V.port) return [(x + 3.5) * sc, (y + 2.5) * sc * (V.yk || 1)];
    return V.side === 0 ? [(y + 2.5) * sc, (L - x + 3.5) * sc] : [(H - y + 2.5) * sc, (x + 3.5) * sc];
  }
  function box(x, y, w, h) { var a = P(x, y), b = P(x + w, y + h); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]; }
  function draw() { if (!V) return; try { paint(); } catch (e) { if (window.console) console.error(e); } }
  function paint() {
    if (V.pk) { paintKick(); return; }
    var c = V.ctx, sc = V.sc, W = V.cv.width, Ht = V.cv.height, dp = Math.min(2, window.devicePixelRatio || 1), B, i; if (!sc) return;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = "#1f6b45"; c.fillRect(0, 0, W, Ht);
    if (V.shake > 0) c.translate(Math.sin(V.shake * 40) * V.shake * sc * 0.5, 0);
    c.fillStyle = "#237650"; for (i = 0; i < 12; i += 2) { B = box(i * L / 12, 0, L / 12, H); c.fillRect(B[0], B[1], B[2], B[3]); }
    if (V.shape) V.edges.forEach(function (e) {  // with "Team lines" on: the third of the pitch where a side has the upper hand
      var yy = { L: 0, C: H / 3, R: H * 2 / 3 }[e.lane]; if (yy == null) return; var a = at(e.side, 62, yy), z = at(e.side, L, yy + H / 3), q = box(Math.min(a.x, z.x), Math.min(a.y, z.y), Math.abs(a.x - z.x), H / 3);
      c.globalAlpha = 0.2; c.fillStyle = V.k[e.side].n; c.fillRect(q[0], q[1], q[2], q[3]); c.globalAlpha = 1;
    });
    c.strokeStyle = "rgba(255,255,255,.62)"; c.lineWidth = Math.max(1, sc * 0.14);
    var rect = function (x, y, w, h) { var r = box(x, y, w, h); c.strokeRect(r[0], r[1], r[2], r[3]); }, line = function (x, y, x2, y2) { var a = P(x, y), b = P(x2, y2); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); };
    rect(0, 0, L, H); line(L / 2, 0, L / 2, H);
    var mid = P(L / 2, H / 2); c.beginPath(); c.ellipse(mid[0], mid[1], 9.15 * sc, 9.15 * sc * (V.yk || 1), 0, 0, 7); c.stroke();
    var dot = function (x, y, r) { var q = P(x, y); c.fillStyle = "rgba(255,255,255,.62)"; c.beginPath(); c.arc(q[0], q[1], Math.max(1.5, r * sc), 0, 7); c.fill(); }; dot(L / 2, H / 2, 0.32);
    [0, L].forEach(function (gx) {
      var l = gx === 0; dot(l ? 11 : L - 11, H / 2, 0.28);
      [0, H].forEach(function (gy) { c.beginPath(); for (var a = 0; a <= 1.58; a += 0.196) { var q = P(gx + (l ? 1 : -1) * 1.3 * Math.cos(a), gy + (gy ? -1 : 1) * 1.3 * Math.sin(a)); c[a ? "lineTo" : "moveTo"](q[0], q[1]); } c.stroke(); });
      rect(l ? 0 : L - 16.5, H / 2 - 20.16, 16.5, 40.32); rect(l ? 0 : L - 5.5, H / 2 - 9.16, 5.5, 18.32);
      c.beginPath(); for (var a = -0.92; a <= 0.93; a += 0.115) { var q = P(gx + (l ? 1 : -1) * (11 + 9.15 * Math.cos(a)), H / 2 + 9.15 * Math.sin(a)); if (a < -0.9) c.moveTo(q[0], q[1]); else c.lineTo(q[0], q[1]); } c.stroke();
      var g = box(l ? -2 : L, H / 2 - 3.66, 2, 7.32), hit = V.net && ((l && V.ball.x < 5) || (!l && V.ball.x > L - 5)); c.fillStyle = hit ? "rgba(255,255,255,.75)" : "rgba(255,255,255,.28)"; c.fillRect(g[0], g[1], g[2], g[3]); c.strokeStyle = "#ffffff"; c.strokeRect(g[0], g[1], g[2], g[3]); c.strokeStyle = "rgba(255,255,255,.62)";
    });
    c.lineCap = "round"; for (i = 1; i < V.trail.length; i++) { var t0 = P(V.trail[i - 1][0], V.trail[i - 1][1]), t1 = P(V.trail[i][0], V.trail[i][1]); c.globalAlpha = i / V.trail.length * 0.35; c.strokeStyle = "#ffffff"; c.lineWidth = sc * 0.55; c.beginPath(); c.moveTo(t0[0], t0[1] - V.trail[i - 1][2] * 0.5 * sc); c.lineTo(t1[0], t1[1] - V.trail[i][2] * 0.5 * sc); c.stroke(); } c.globalAlpha = 1;
    var R = Math.max(V.port ? 2.2 * sc : 1.95 * sc, (V.port ? 10.8 : 6) * Math.min(2, window.devicePixelRatio || 1));
    var hot = V.car || (V.ball.fly && V.ball.fly.to), sh = V.script ? V.t[V.script.s].filter(function (p) { return p.id === V.script.e.p; })[0] : null;
    if (V.shape) [0, 1].forEach(function (s) {  // the lines each team keeps: back, middle and front
      ["DEF", "MID", "ATT"].forEach(function (g) { var l = V.t[s].filter(function (p) { return M.GROUP[p.pos] === g; }).sort(function (a, b) { return a.fx - b.fx; }); if (l.length < 2) return; c.globalAlpha = 0.42; c.strokeStyle = V.k[s].n; c.lineWidth = Math.max(1.5 * dp, sc * 0.3); c.beginPath(); l.forEach(function (p, i) { var q = P(p.x, p.y); c[i ? "lineTo" : "moveTo"](q[0], q[1]); }); c.stroke(); c.globalAlpha = 1; });
    });
    c.textAlign = "center"; c.textBaseline = "middle";
    [0, 1, 2].forEach(function (s) { (s === 2 ? V.ghosts : V.t[s]).forEach(function (p) {
      var k = p.gk ? V.k[2 + p.s] : V.k[p.s], q = P(p.x, p.y); c.globalAlpha = s === 2 ? clamp(p.a, 0, 1) : 1;
      c.beginPath(); c.ellipse(q[0], q[1] + R * 0.55, R * 1.02, R * 0.72, 0, 0, 7); c.fillStyle = "rgba(4,20,12,.35)"; c.fill();
      if (p === hot) { c.beginPath(); c.arc(q[0], q[1], R * 1.45, 0, 7); c.strokeStyle = "#ffffff"; c.lineWidth = Math.max(1.5, sc * 0.2); c.stroke(); }
      c.beginPath(); c.arc(q[0], q[1], R, 0, 7); c.fillStyle = k.f; c.fill(); c.lineWidth = Math.max(1.5, sc * 0.28); c.strokeStyle = k.s; c.stroke();
      c.fillStyle = k.t; c.font = "800 " + Math.round(R * 1.05) + "px Inter, system-ui, sans-serif"; c.fillText(String(p.num), q[0], q[1] + 0.5); c.globalAlpha = 1;
    }); });
    [V.mark ? V.mark.p : hot, sh !== hot && !V.mark ? sh : null].forEach(function (p) {
      if (!p) return; var q = P(p.x, p.y), nm = p.n.split(" ").slice(p.n.split(" ").length > 1 ? 1 : 0).join(" ") + (V.mark && V.mark.t === "off" ? ", offside" : ""), fs = Math.max(11 * Math.min(2, window.devicePixelRatio || 1), 1.7 * sc);
      c.font = "600 " + Math.round(fs) + "px Inter, system-ui, sans-serif"; var tw = c.measureText(nm).width + fs, x = clamp(q[0], tw / 2 + 2, W - tw / 2 - 2), up = V.car !== p || P(V.ball.x, V.ball.y)[1] >= q[1] - R * 0.3, y = up ? Math.max(fs, q[1] - R - fs * 1.15) : Math.min(Ht - fs, q[1] + R + fs * 1.2);
      c.fillStyle = "rgba(7,5,26,.86)"; round(c, x - tw / 2, y - fs * 0.75, tw, fs * 1.5, fs * 0.3); c.fill(); c.fillStyle = "#ffffff"; c.fillText(nm, x, y + 0.5);
    });
    if (V.mark && V.mark.t === "off") {  // the line he had to stay behind, and where he was when the ball was played
      var l0 = P(V.mark.line, 0), l1 = P(V.mark.line, H); c.save(); c.strokeStyle = "#ffd21f"; c.lineWidth = Math.max(2 * dp, R * 0.16); c.beginPath(); c.moveTo(l0[0], l0[1]); c.lineTo(l1[0], l1[1]); c.stroke(); c.restore();
    }
    if (V.mark) {  // the card, or the medic's cross, next to the player
      var mp = P(V.mark.p.x, V.mark.p.y), cw = R * 1.1; c.save(); c.translate(mp[0] + R * 1.5, mp[1] - R * 0.6);
      if (V.mark.t === "off") { c.fillStyle = "#ffffff"; c.fillRect(-cw * 0.5, -cw, dp * 2, cw * 1.9); c.fillStyle = "#ffd21f"; c.fillRect(-cw * 0.5 + dp * 2, -cw, cw * 1.15, cw * 0.85); c.fillStyle = "#e2231a"; c.fillRect(-cw * 0.5 + dp * 2, -cw, cw * 0.575, cw * 0.425); c.fillRect(-cw * 0.5 + dp * 2 + cw * 0.575, -cw * 0.575, cw * 0.575, cw * 0.425); }
      else if (V.mark.t === "inj") { c.fillStyle = "#ffffff"; c.beginPath(); c.arc(0, 0, cw * 0.8, 0, 7); c.fill(); c.fillStyle = "#d2263b"; c.fillRect(-cw * 0.16, -cw * 0.52, cw * 0.32, cw * 1.04); c.fillRect(-cw * 0.52, -cw * 0.16, cw * 1.04, cw * 0.32); }
      else { c.rotate(0.12); c.fillStyle = V.mark.t === "yc" ? "#f2c230" : "#d2263b"; c.fillRect(-cw / 2, -cw * 0.7, cw, cw * 1.4); c.strokeStyle = "#07051a"; c.lineWidth = dp; c.strokeRect(-cw / 2, -cw * 0.7, cw, cw * 1.4); }
      c.restore();
    }
    var b = V.ball, bp = P(b.x, b.y), r = Math.max(1.02 * sc, 5 * dp) * (1 + b.z * 0.11);
    c.beginPath(); c.ellipse(bp[0] + b.z * 0.3 * sc + r * 0.15, bp[1] + b.z * 0.4 * sc + r * 0.45, r * 0.95, r * 0.7, 0, 0, 7); c.fillStyle = "rgba(4,20,12," + (0.45 - Math.min(0.2, b.z * 0.04)) + ")"; c.fill();
    drawBall(c, bp[0], bp[1] - b.z * 0.6 * sc, r);
    if (V.banner) {
      var g2 = V.banner.t === "GOAL", k2 = g2 ? V.banner.k : { f: "#07051a", t: "#ffffff" }, bh = Math.min(W, Ht) * (g2 ? 0.3 : 0.17), by = Ht / 2 - bh / 2;
      c.globalAlpha = Math.min(1, V.banner.d * 4); c.fillStyle = k2.f; c.fillRect(0, by, W, bh); c.font = "400 " + Math.round(bh * 0.66) + "px Anton, Impact, sans-serif"; c.fillStyle = k2.t; c.fillText(V.banner.t, W / 2, Ht / 2 + bh * 0.03); c.globalAlpha = 1;
    }
    if (V.bd > 0) paintBoard(c, W, Ht, dp);
    if (V.veil > 0) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = V.veil; c.fillStyle = NIGHT; c.fillRect(0, 0, W, Ht); c.globalAlpha = 1; }
  }
  // between two moments: the clock, and the match so far on one line (home above, away below; a ball is a goal)
  function paintBoard(c, W, Ht, dp) {
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = V.bd; c.fillStyle = "rgba(9,6,30,.97)"; c.fillRect(0, 0, W, Ht);
    var m = V.m, end = Math.max(90, m.min), u = Math.min(W / 100, Ht / 64), fs = 19 * u, x0 = W * 0.09, x1 = W * 0.91, y = Ht * 0.585, X = function (t) { return x0 + (x1 - x0) * clamp(t / end, 0, 1); }, l = (V.log ? V.log() : []).filter(function (e) { return !e.hid; });
    c.textAlign = "center"; c.textBaseline = "alphabetic"; c.fillStyle = "#ffffff"; c.font = "400 " + Math.round(fs) + "px Anton, Impact, sans-serif"; c.fillText(m.min + "'", W / 2, Ht * 0.355);
    c.lineCap = "round"; c.lineWidth = Math.max(3 * dp, u * 0.9); c.strokeStyle = "rgba(255,255,255,.2)"; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); c.strokeStyle = "#c3b2ff"; c.beginPath(); c.moveTo(x0, y); c.lineTo(X(m.min), y); c.stroke();
    c.fillStyle = "rgba(255,255,255,.5)"; c.fillRect(X(45) - dp / 2, y - 3 * u, dp, 6 * u);
    l.forEach(function (e) { var up = e.s === 0 ? -1 : 1, h = (2.2 + Math.min(0.6, e.xg || 0.05) * 12) * u, x = X(e.m); if (e.g) return; c.strokeStyle = V.k[e.s].n; c.lineWidth = Math.max(2 * dp, u * 0.7); c.globalAlpha = V.bd * 0.8; c.beginPath(); c.moveTo(x, y + up * 2 * u); c.lineTo(x, y + up * (2 * u + h)); c.stroke(); c.globalAlpha = V.bd; });
    l.forEach(function (e) { if (!e.g) return; var up = e.s === 0 ? -1 : 1, x = X(e.m), r = Math.max(2.5 * u, 7 * dp), yy = y + up * 7.5 * u; c.strokeStyle = V.k[e.s].n; c.lineWidth = Math.max(2 * dp, u * 0.7); c.beginPath(); c.moveTo(x, y); c.lineTo(x, yy); c.stroke(); c.beginPath(); c.arc(x, yy, r * 1.25, 0, 7); c.fillStyle = V.k[e.s].n; c.fill(); drawBall(c, x, yy, r); });
    c.restore();
  }
  function round(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  window.addEventListener("resize", function () { if (V && V.cv && document.body.contains(V.cv)) resize(); });

  return { plan: plan, kick: kick, penScene: penScene, kicking: function () { return !!(V && V.pk && V.pk.k && V.pk.t < 2.6); }, endPens: function () { if (V) V.pk = null; }, shapes: function (on) { if (V) { V.shape = on; draw(); } }, init: init, update: update, draw: draw, resize: resize, flush: flush, halftime: halftime, fulltime: fulltime, kitsFor: kits, kitPair: kitPair, ink: ink, contrast: contrast, onNight: onNight, mix: mix, numbers: numbers,
    queue: function (e) { if (V) V.queue.push(e); }, busy: function () { return !!V && !V.over && (V.queue.length > 0 || !!V.script || !!V.shot || V.pause > 0 || !!(V.cut && V.cut.busy)); }, sync: function () {  // after a change: the new man runs on, the ball goes to somebody who is still there
      if (!V) return; if (V.script || V.shot || V.cut && V.cut.busy) flush(); syncPlayers(false); var gone = function (p) { return p && V.t[p.s].indexOf(p) < 0; };
      if (gone(V.car)) looseBall(V.car.s); if (V.ball.fly && gone(V.ball.fly.to)) V.ball.fly.to = null; if (V.free && gone(V.free.p)) V.free.p = null; V.first = V.second = V.third = null; V.th = 0; V.t[0].concat(V.t[1]).forEach(function (p) { p.mk = p.mk0 = null; }); },
    mode: setMode, state: function () { return V; }, edges: function (l) { if (V) V.edges = l || []; }, stop: function () { V = null; } };
})();

/* Overplay Manager: careers in the player's account. The device always keeps its own copy first; this file copies it to
   the account (table manager_careers + private bucket manager-saves, SQL file 027) and brings it back on another device. */
"use strict";
const MCL = (() => {
  const B = "manager-saves", T = "manager_careers", st = { sb: null, uid: null, off: false, noTable: false };
  let dv = null; try { dv = localStorage.getItem("opmgr-dev"); if (!dv) { dv = Math.random().toString(36).slice(2, 10); localStorage.setItem("opmgr-dev", dv); } } catch (e) { dv = "x" + Math.random().toString(36).slice(2, 8); }
  const wait = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(what || "slow")), ms))]);
  function kept() {  // signed in on this device, read without the internet
    try { const k = Object.keys(localStorage).find(x => /^sb-.*-auth-token$/.test(x)), s = k && JSON.parse(localStorage.getItem(k)); return (s && s.user && s.user.id) || null; } catch (e) { return null; }
  }
  const test = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), tested = v => { try { if (v) localStorage.setItem("opmgr-local", "1"); return localStorage.getItem("opmgr-local") === "1"; } catch (e) { return false; } };
  async function init() {
    let a = null; try { a = window.ACCT ? await wait(ACCT.ready, 9000) : null; } catch (e) { }
    st.sb = (a && a.sb) || null; st.uid = (a && a.user && a.user.id) || null; st.off = !st.sb;
    if (!st.uid && st.off) st.uid = kept();
    if (!st.uid && test && tested()) { st.uid = "local"; st.sb = null; }  // our own test copy only: never on the website
    return st;
  }
  const bad = e => { if (e && /^(42P01|PGRST205)$/.test(e.code || "")) st.noTable = true; const x = new Error((e && e.message) || "error"); x.code = e && e.code; return x; };
  const can = () => !!(st.sb && st.uid);
  async function list() {  // null when the account cannot be reached
    if (!can()) return null;
    try {
      const { data, error } = await wait(st.sb.from(T).select("id,meta,rev,path").eq("user_id", st.uid), 10000); if (error) throw bad(error);
      st.noTable = false; sweep(data); return data;
    } catch (e) { return null; }
  }
  async function sweep(rows) {  // files left behind by an upload that was cut off
    try {
      const { data } = await st.sb.storage.from(B).list(st.uid, { limit: 100 }), used = {}; if (!data) return; rows.forEach(r => { used[r.path] = 1; });
      const old = data.filter(f => !used[st.uid + "/" + f.name] && Date.now() - Date.parse(f.created_at) > 9e5).map(f => st.uid + "/" + f.name); if (old.length) await st.sb.storage.from(B).remove(old);
    } catch (e) { }
  }
  const pack = async json => window.CompressionStream ? new Blob([await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()], { type: "application/gzip" }) : new Blob([json], { type: "application/json" });
  async function unpack(blob) {
    const h = new Uint8Array(await blob.slice(0, 2).arrayBuffer()); if (h[0] !== 31 || h[1] !== 139) return blob.text();
    if (!window.DecompressionStream) throw new Error("This browser is too old to open a career from your account. Update it first.");
    return new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }
  // base = the version this device started from (0 = not in the account yet). Returns { rev } or { clash: row }
  async function push(id, meta, json, base) {
    if (!can()) throw new Error("offline");
    const f = st.sb.storage.from(B), blob = await pack(json), rev = (base || 0) + 1, path = `${st.uid}/${id}.${rev}-${Math.random().toString(36).slice(2, 8)}`;
    const up = await wait(f.upload(path, blob, { contentType: blob.type, upsert: false }), 60000); if (up.error) throw bad(up.error);
    try {
      let old = null;
      if (base) { const q = await st.sb.from(T).select("path").eq("user_id", st.uid).eq("id", id).maybeSingle(); if (q.error) throw bad(q.error); old = q.data && q.data.path; }
      const r = base ? await st.sb.from(T).update({ meta, rev, path }).eq("user_id", st.uid).eq("id", id).eq("rev", base).select("rev") : await st.sb.from(T).insert({ user_id: st.uid, id, meta, rev, path }).select("rev");
      if (r.error && r.error.code !== "23505") throw bad(r.error);
      if (r.error || !r.data || !r.data.length) {
        f.remove([path]).catch(() => 0); const q = await st.sb.from(T).select("id,meta,rev,path").eq("user_id", st.uid).eq("id", id).maybeSingle(); if (q.error) throw bad(q.error);
        return q.data ? { clash: q.data } : { gone: 1 };
      }
      if (old && old !== path) f.remove([old]).catch(() => 0);
      return { rev };
    } catch (e) { if (e.code) f.remove([path]).catch(() => 0); throw e; }
  }
  async function pull(row) { const { data, error } = await wait(st.sb.storage.from(B).download(row.path), 60000); if (error) throw bad(error); return unpack(data); }
  async function drop(id) {
    if (!can()) throw new Error("offline");
    const { data, error } = await st.sb.from(T).delete().eq("user_id", st.uid).eq("id", id).select("path"); if (error) throw bad(error);
    if (data && data.length) st.sb.storage.from(B).remove(data.map(x => x.path)).catch(() => 0);
  }
  return { st, dv, test, tested, init, list, push, pull, drop };
})();

/* Overplay Manager: the interface.
   Five places: Today (the next match and what needs a decision), Team, Market, Fixtures, Club. Match day has its own
   screens: the preparation, the live match and the report. Everything reads and changes the engine state (MG.S). */
(function () {
  "use strict";
  const M = MG, NIGHT = "#07051a", PURPLE = "#2f1857", INK = "#1d0f38";
  let W = null, root = null;
  const U = { screen: "load", tab: "today", sub: {}, sheet: null, live: null, post: null, sel: null, mk: { show: "fit", q: "", pos: "", lg: "", amax: 0, sort: "", dir: 1, n: 25 }, saved: 0 };
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const calm = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const phone = () => window.innerWidth <= 760;
  const track = (n, o) => { try { window.opTrack && window.opTrack(n, Object.assign({ game: "manager" }, o || {})); } catch (e) { } };
  const has = k => typeof M[k] === "function";
  const safe = (fn, d) => { try { const r = fn(); return r == null ? d : r; } catch (e) { return d; } };
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
  const plural = (n, a, b) => n + " " + (n === 1 ? a : b || a + "s");
  const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  const btn = (act, label, o) => { o = o || {}; return `<button type="button" class="${o.c == null ? "b" : o.c}" data-a="${act}"${Object.keys(o.d || {}).map(k => ` data-${k}="${esc(o.d[k])}"`).join("")}${o.off ? " disabled" : ""}${o.on != null ? ` aria-pressed="${!!o.on}"` : ""}${o.l ? ` aria-label="${esc(o.l)}"` : ""}>${label}</button>`; };
  const seg = (act, items, cur, d, lab) => `<div class="sgc" role="group"${lab ? ` aria-label="${esc(lab)}"` : ""}>${items.map(x => btn(act, x[1], { c: "", d: Object.assign({ v: x[0] }, d || {}), on: String(x[0]) === String(cur) })).join("")}</div>`;

  // ---------------- saving (IndexedDB, one record per career) ----------------
  // One store name can stop answering for the whole browser session when a first visit is cut off, so there is a spare one.
  const STORES = ["opmgr", "opmgr-b"], idb = {}, slow = {}, where = {};
  const db = n => idb[n] || (idb[n] = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error("no storage"));
    const r = indexedDB.open(n, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("saves");
    const late = setTimeout(() => { idb[n] = null; slow[n] = 300; rej(new Error("storage is slow")); }, slow[n] || 2500);
    r.onsuccess = () => { clearTimeout(late); if (!idb[n]) { idb[n] = Promise.resolve(r.result); if (U.screen === "start" && !noAcct()) careers().then(x => { U.saves = x; if (x.length) U.err = ""; if (U.screen === "start" && !U.sheet) render(); }); } res(r.result); };
    r.onerror = () => { clearTimeout(late); idb[n] = null; rej(r.error); };
  }));
  const store = (n, mode, fn) => db(n).then(d => new Promise((res, rej) => { const t = d.transaction("saves", mode), q = fn(t.objectStore("saves")); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error); }));
  const spare = v => { try { if (v) localStorage.setItem("opmgr-spare", "1"); return !!localStorage.getItem("opmgr-spare"); } catch (e) { return false; } };
  const readAll = n => store(n, "readonly", s => s.getAll()).then(a => (a || []).map(x => x.meta).filter(Boolean).map(m => [n, m]));
  const listSaves = () => readAll(STORES[0]).then(a => spare() ? readAll(STORES[1]).then(b => a.concat(b), () => a) : a, () => spare() ? readAll(STORES[1]).catch(() => []) : []).then(all => {  // a career in both stores: the newest copy counts
    const best = {}; all.forEach(x => { const m = x[1]; if (!best[m.id] || m.t > best[m.id].t) { best[m.id] = m; where[m.id] = x[0]; } });
    return Object.keys(best).map(k => best[k]).sort((a, b) => b.t - a.t);
  });
  const putSave = (id, rec) => { const first = where[id] || STORES[0], other = STORES.find(n => n !== first), put = n => store(n, "readwrite", s => s.put(rec, id)).then(() => { where[id] = n; if (n !== STORES[0]) spare(1); }); return put(first).catch(() => put(other)); };
  const dropSave = id => Promise.all(STORES.slice(0, spare() ? 2 : 1).map(n => store(n, "readwrite", s => s.delete(id)).catch(() => 0)));
  // The account: every career belongs to a signed-in player. It is written here first and then copied to the account.
  // meta: u = owner, r = version in the account this copy started from (0 = none yet), dirty = not copied yet, dv = device that made it
  const CL = { r: {}, rows: null, next: null, busy: false, last: 0, bad: false, clash: null };
  const goneList = v => { try { if (v) localStorage.setItem("opmgr-gone", JSON.stringify(v)); return JSON.parse(localStorage.getItem("opmgr-gone") || "[]"); } catch (e) { return []; } };
  const noAcct = () => !MCL.st.uid;
  async function careers() {  // what this player has: on this device, in the account, or both
    if (noAcct()) return [];
    let here = await listSaves(); const u = MCL.st.uid;
    for (const m of here.filter(x => !x.u || (x.u === "local" && u !== "local"))) {  // careers from before accounts go to whoever signs in first on this device
      try { const rec = await store(where[m.id] || STORES[0], "readonly", s => s.get(m.id)); Object.assign(rec.meta, { u, r: 0, dirty: 1, dv: MCL.dv }); await putSave(m.id, rec); Object.assign(m, rec.meta); } catch (e) { }
    }
    here = here.filter(x => x.u === u);
    for (const g of goneList().filter(x => x.u === u)) { try { await MCL.drop(g.id); goneList(goneList().filter(x => x.id !== g.id)); } catch (e) { } }
    const gone = goneList().map(x => x.id), rows = CL.rows = await MCL.list(), out = {}; CL.bad = !rows;
    here.forEach(m => { out[m.id] = Object.assign({}, m); CL.r[m.id] = m.r || 0; });
    if (rows) {
      const inA = {}; rows.filter(r => !gone.includes(r.id)).forEach(r => {
        inA[r.id] = 1; const m = out[r.id]; if (!m) { out[r.id] = Object.assign({}, r.meta, { id: r.id, get: r }); return; }
        if (r.rev === (m.r || 0)) return;
        if (r.meta.dv === MCL.dv && r.meta.t <= m.t) { CL.r[r.id] = r.rev; m.dirty = r.meta.t < m.t ? 1 : 0; return; }  // our own copy arrived, the answer did not
        if (m.dirty) m.clash = r; else out[r.id] = Object.assign({}, r.meta, { id: r.id, get: r });
      });
      for (const m of here) if (!inA[m.id] && m.r) { if (m.dirty) CL.r[m.id] = 0; else { delete out[m.id]; dropSave(m.id); } }  // deleted on another device
      copyUp(Object.values(out).filter(m => m.dirty && !m.clash && !m.get));
    }
    return Object.values(out).sort((a, b) => b.t - a.t);
  }
  async function copyUp(l) {  // careers that were still waiting to be copied
    for (const m of l) { if (M.S && M.S.id === m.id) continue; try { const rec = await store(where[m.id] || STORES[0], "readonly", s => s.get(m.id)); if (rec) await send({ id: m.id, meta: rec.meta, json: rec.json }); } catch (e) { } }
  }
  const pub = m => { const o = Object.assign({}, m); ["u", "r", "dirty", "clash", "get"].forEach(k => delete o[k]); return o; };
  async function send(x) {
    let r = await MCL.push(x.id, pub(x.meta), x.json, CL.r[x.id] || 0); if (r.gone) { CL.r[x.id] = 0; r = await MCL.push(x.id, pub(x.meta), x.json, 0); }
    if (r.clash) return r; CL.r[x.id] = r.rev;
    const newer = CL.next && CL.next.id === x.id ? CL.next : null, y = newer || x; y.meta = Object.assign({}, y.meta, { r: r.rev, dirty: newer ? 1 : 0 }); await putSave(y.id, { meta: y.meta, json: y.json }); return r;
  }
  function cloudSoon(now) {  // at most one copy every minute and a half while playing; at once when leaving or pressing save
    clearTimeout(CL.t); if (!CL.next || CL.busy) { CL.hurry = CL.hurry || now; return Promise.resolve(); }
    if (now) return cloudNow(); CL.t = setTimeout(cloudNow, Math.max(1500, CL.last + 90000 - Date.now())); return Promise.resolve();
  }
  async function cloudNow() {
    const x = CL.next; if (!x || CL.busy || (CL.clash && CL.clash.id === x.id)) return; CL.next = null; CL.busy = true; CL.last = Date.now();
    try { const r = await send(x); if (r.clash) { CL.clash = { id: x.id, row: r.clash }; CL.bad = true; if (U.screen === "game" && !U.live && M.S && M.S.id === x.id) clashSheet(); } else CL.bad = false; } catch (e) { CL.bad = true; if (!CL.next) CL.next = x; }
    CL.busy = false; mark(); if (CL.next && !(CL.clash && CL.clash.id === CL.next.id)) { const h = CL.hurry; CL.hurry = false; cloudSoon(h && !CL.bad); }
  }
  const whenTxt = m => `${M.fmtDate(m.d)}, ${m.club}`;
  function clashSheet() {
    const id = CL.clash.id, row = CL.clash.row; sheet("Two versions of this career", () => { const mine = (U.saves || []).filter(x => x.id === id)[0], here = M.S && M.S.id === id ? whenTxt({ d: M.S.d, club: M.S.user ? club(M.S.user.tid).n : "Between clubs" }) : mine ? whenTxt(mine) : "";
      return `<h2 class="an">Which one do you want?</h2><p>You also played this career on another device.</p><div class="twov"><p>This device<b>${esc(here)}</b></p><p>Other device<b>${esc(whenTxt(row.meta))}</b></p></div><div class="btns">${btn("clmine", "Keep this device", { c: "b" })} ${btn("cltheirs", "Use the other one", { c: "b2" })}</div>`; });
  }
  function saveNow() {
    const S = M.S; if (!S || !S.mgr || noAcct()) return Promise.resolve();
    clearTimeout(saveSoon.t);
    const meta = { id: S.id, t: Date.now(), n: S.mgr.n, club: S.user ? S.c[S.user.tid].n : "Between clubs", tid: S.user ? S.user.tid : "", d: S.d, y: S.y, ended: !!S.ended, v: S.v, u: MCL.st.uid, r: CL.r[S.id] || 0, dirty: 1, dv: MCL.dv };
    let json; try { json = M.serialize(); } catch (e) { return Promise.resolve(); }
    try { localStorage.setItem("opmgr-active", S.id); } catch (e) { }
    CL.next = { id: S.id, meta, json }; cloudSoon();
    return putSave(S.id, { meta, json }).then(() => { U.saved = Date.now(); U.noSave = false; mark(); }).catch(() => { U.noSave = true; mark(); });
  }
  function saveSoon() { clearTimeout(saveSoon.t); saveSoon.t = setTimeout(saveNow, 900); }
  const savedTxt = () => U.noSave && CL.bad ? (phone() ? "Not saving" : "Not saving. Keep this page open") : CL.bad ? (phone() ? "On this device only" : "Saved on this device only") : U.saved ? "Saved " + new Date(U.saved).toTimeString().slice(0, 5) : "Saves by itself";
  function mark() { document.querySelectorAll("#mg .savemark").forEach(e => { e.textContent = savedTxt(); e.classList.toggle("bad", !!(U.noSave || CL.bad)); }); }

  // ---------------- people, clubs, shirts ----------------
  const POSN = { GK: "goalkeeper", RB: "right-back", CB: "centre-back", LB: "left-back", RWB: "right wing-back", LWB: "left wing-back", CDM: "holding midfielder", CM: "midfielder", CAM: "attacking midfielder", RM: "right midfielder", LM: "left midfielder", RW: "right winger", LW: "left winger", ST: "striker", CF: "forward" };
  const ROLE = ["Key player", "Regular starter", "Rotation", "Backup", "Prospect"];
  const club = tid => M.S.c[tid], cname = tid => M.clubName(tid), pl = id => M.S.p[id];

  function crest(tid, s) {
    const c = (M.S && M.S.c[tid]) || null, w = W && W.clubs[tid]; s = s || 28;
    const has = c ? c.crest : w && w[3], k1 = c ? c.k1 : w ? w[4] : "#8a7fa8", k2 = c ? c.k2 : w ? w[5] : "#ffffff";
    return has ? `<img class="cr" src="crests/${esc(tid)}.png" alt="" width="${s}" height="${s}" decoding="async">` : `<svg class="cr" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4l9-2 9 2v8c0 5-4 8-9 10-5-2-9-5-9-10z" fill="${esc(k1)}" stroke="${esc(k2)}" stroke-width="1.5"/></svg>`;
  }
  const hasFace = p => !!(window.OPFace && p.ph && (!OPFace.has || OPFace.has(p.id)));
  const initials = p => { const w = String(p.n).replace(/[^\p{L}\s'-]/gu, "").split(/[\s-]+/).filter(Boolean); return w.length > 1 ? (w[0][0] + w[w.length - 1][0]).toUpperCase() : String(w[0] || "?").slice(0, 2); };
  let kits = {}, kitS = null;
  const kitFor = p => { if (kitS !== M.S) { kits = {}; kitS = M.S; } const t = p.tid || (M.S.user && p.ya ? M.S.user.tid : ""); if (p.pos === "GK") return gkKit; if (!t || !club(t)) return { f: "#8a7fa8", s: "#ffffff", t: "#07051a" }; return kits[t] || (kits[t] = kitOf(t)); };
  const face = (p, s, disc) => {  // his photo, or his club shirt with his initials
    if (hasFace(p)) return OPFace.html(p.id, p.n, s); const k = kitFor(p); s = s || 32;
    return `<span class="opf-fc noph" style="--s:${s}px;background:${esc(k.f)};color:${esc(k.t)}" role="img" aria-label="${esc(p.n)}">${esc(initials(p))}</span>`;
  };
  const mface = s => M.S.mgr.face ? `<img class="mface" src="faces/${esc(M.S.mgr.face)}.jpg" alt="" width="${s}" height="${s}">` : "";
  const flag = f => f ? `<img class="flag" src="flags/${esc(f)}.png" alt="${esc((W.nats && W.nats[f]) || "")}" width="18" height="12" loading="lazy" onerror="this.remove()">` : "";
  const kitOf = tid => P2D.kitPair(club(tid), { k1: "#7a7a7a", k2: "#7a7a7a" })[0];
  const gkKit = { f: "#f2c94c", s: "#1c1c33", t: "#1c1c33" };
  const SH = "M36 5L20 11 3 39l16 10 8-12v55h46V37l8 12 16-10L80 11 64 5c-2 7-7 11-14 11S38 12 36 5z";
  const shirt = (k, w, txt) => `<svg class="sh" viewBox="0 0 100 94" width="${w}" height="${Math.round(w * 0.94)}" aria-hidden="true"><path d="${SH}" fill="${esc(k.f)}"/><path d="M3 39l16 10 3-4.600L6 34zM97 39L81 49l-3-4.600L94 34z" fill="${esc(k.s)}"/><path d="M36 5c2 7 7 11 14 11s12-4 14-11" fill="none" stroke="${esc(k.s)}" stroke-width="4"/><path d="M27 60c6 8 7 20 5 32h-5zM73 56c-7 9-8 22-5 36h5z" fill="#07051a" opacity=".1"/><path d="${SH}" fill="none" stroke="#07051a" stroke-opacity=".28" stroke-width="1.6"/>${txt != null ? `<text x="50" y="63" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="31" font-weight="800" fill="${esc(k.t)}">${txt}</text>` : ""}</svg>`;
  // the half-and-half shirt: your half and theirs, stitched down the middle
  function halfShirt(a, b, ka, kb) {
    const half = "M158 20C166 50 180 64 200 66V400H88V176L52 214 6 172 78 54z", cr = (tid, x) => club(tid) && club(tid).crest ? `<image href="crests/${esc(tid)}.png" x="${x}" y="122" width="46" height="46"/>` : "";
    const one = k => `<path d="${half}" fill="${esc(k.f)}"/><path d="M6 172l46 42 12-13L19 158z" fill="${esc(k.s)}"/><path d="M158 20C166 50 180 64 200 66V80C172 77 154 60 145 26z" fill="${esc(k.s)}"/><path d="M88 176c22-18 30-46 26-78 14 42 6 92-26 130zM100 400c18-58 20-104 6-140 32 30 40 84 26 140z" fill="#07051a" opacity=".1"/><path d="M176 400c-8-46-6-88 10-124-2 44 2 84 12 124z" fill="#ffffff" opacity=".1"/>`;
    return `<svg class="half" viewBox="0 0 400 400" preserveAspectRatio="xMidYMin slice" role="img" aria-label="${esc(cname(a) + " and " + cname(b) + " half-and-half shirt")}"><g>${one(ka)}</g><g transform="matrix(-1 0 0 1 400 0)">${one(kb)}</g><path d="M200 82V400" stroke="#07051a" stroke-opacity=".45" stroke-width="2"/><path d="M194 92V400M206 92V400" stroke="#ffffff" stroke-opacity=".75" stroke-width="1.600" stroke-dasharray="7 6"/>${cr(a, 134)}${cr(b, 220)}</svg>`;
  }
  const rcls = o => o >= 88 ? "r5" : o >= 84 ? "r4" : o >= 79 ? "r3" : o >= 72 ? "r2" : "r1";
  const rate = o => `<b class="rate ${rcls(o)}">${o}</b>`;
  const moved = (p, since) => (Array.isArray(p.hist) ? p.hist : []).filter(h => h && h.d >= since && h.to !== h.from);  // rating changes the engine recorded
  const ratep = p => { const h = M.S && M.S.d != null ? moved(p, M.S.d - 45) : [], k = h.reduce((s, x) => s + x.to - x.from, 0); return `<span class="rp">${k ? `<i class="${k > 0 ? "up" : "dn"}" role="img" aria-label="${k > 0 ? "Up" : "Down"} ${Math.abs(k)} recently" title="${k > 0 ? "Up" : "Down"} ${Math.abs(k)} recently"></i>` : ""}${rate(p.ovr)}</span>`; };
  const mrate = r => `<b class="mrt ${r >= 7.5 ? "g" : r >= 6.5 ? "" : r >= 6 ? "y" : "r"}">${r.toFixed(1)}</b>`;
  const potR = p => M.age(p) >= 29 ? [p.ovr, p.ovr] : p.ovr >= 86 ? [p.pot, p.pot] : M.potRange(p);  // nobody grows much after 29
  const pot = p => { const r = potR(p); return r[0] === r[1] ? String(r[0]) : r[0] + "–" + r[1]; };
  const plink = (p, t) => p ? btn("player", esc(t || p.n), { c: "ln", d: { id: p.id } }) : "";
  const clink = tid => club(tid) ? btn("club", esc(cname(tid)), { c: "ln", d: { id: tid } }) : "Free agent";
  const contract = p => p.own ? "On loan to " + dm(p.lu) : p.ce == null || !p.tid ? "No club" : "June " + (p.ce + 1);
  const formDots = f => f ? `<span class="fm" aria-label="Last results: ${f.split("").map(x => ({ W: "won", D: "drew", L: "lost" })[x]).join(", ")}">${f.split("").map(x => `<i class="${x}">${x}</i>`).join("")}</span>` : "";
  const energy = v => !isFinite(v) ? energy(100) : `<span class="en" title="Fitness ${Math.round(v)}%" role="img" aria-label="Fitness ${Math.round(v)}%"><i style="width:${Math.max(6, v)}%" class="${v >= 82 ? "g" : v >= 65 ? "y" : "r"}"></i></span>`;
  const formWord = f => f >= 7.3 ? "excellent" : f >= 6.95 ? "good" : f >= 6.6 ? "steady" : f >= 6.3 ? "poor" : "very poor";
  const moodWord = m => m >= 80 ? "very happy" : m >= 62 ? "happy" : m >= 45 ? "content" : m >= 28 ? "unhappy" : "wants to leave";
  const tone = (v, g, y) => v >= g ? "g" : v >= y ? "y" : "r";
  const lastPlayed = p => p.inj > 0 ? "Injured, " + M.duration(p.inj) : p.sus > 0 ? "Suspended, " + plural(p.sus, "match", "matches") : "";

  // ---------------- dates, competitions, money ----------------
  const WDL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const wd = d => M.WD[M.date(d).getUTCDay()], dm = d => { const t = M.date(d); return t.getUTCDate() + " " + M.MONTHS[t.getUTCMonth()]; };
  const dlong = d => { const t = M.date(d); return WDL[t.getUTCDay()] + " " + t.getUTCDate() + " " + M.MONTHS_L[t.getUTCMonth()]; };
  const comp = c => safe(() => M.compName(c), c) || c;
  const money = v => M.money(v);
  function stage(f) { return /^\d+$/.test(String(f.rd)) ? comp(f.c) + ", matchday " + f.rd : f.final ? comp(f.c) + " final" : comp(f.c) + ", " + String(f.rd).toLowerCase() + (f.leg ? f.leg === 2 ? ", second leg" : ", first leg" : ""); }
  const oppOf = (f, tid) => f.h === tid ? f.a : f.h;
  const inDays = n => n <= 0 ? "Today" : n === 1 ? "Tomorrow" : "In " + n + " days";
  const score = f => f.hg == null ? "" : f.hg + "–" + f.ag + (f.pens ? ` (${f.pens[0]}–${f.pens[1]} on penalties)` : f.et ? " after extra time" : "");
  function resOf(f, tid) { if (f.hg == null) return ""; const h = f.h === tid, d = h ? f.hg - f.ag : f.ag - f.hg, p = f.pens ? (h ? f.pens[0] - f.pens[1] : f.pens[1] - f.pens[0]) : 0; return d > 0 || p > 0 ? "W" : d < 0 || p < 0 ? "L" : "D"; }
  const posOf = tid => { const c = club(tid); return c && M.S.leagues[c.lg] ? M.leagueTable(c.lg).indexOf(tid) + 1 : 0; };
  const played = tid => { const c = club(tid), L = c && M.S.leagues[c.lg]; return L && L.tbl[tid] ? L.tbl[tid][0] : 0; };

  // ---------------- the reports the engine writes, with fallbacks ----------------
  const GR = { GK: "goalkeeper", DEF: "defence", MID: "midfield", ATT: "attack" };
  function lineLevels(tid, slots, form) { const g = {}, n = {}; slots.forEach((id, i) => { const p = pl(id); if (!p) return; const k = M.GROUP[M.FORMATIONS[form][i][0]]; g[k] = (g[k] || 0) + M.eff(p, M.FORMATIONS[form][i][0]); n[k] = (n[k] || 0) + 1; }); Object.keys(g).forEach(k => g[k] = Math.round(g[k] / n[k])); return g; }
  const styleName = tid => { const s = club(tid) && club(tid).style; return s ? (typeof s === "string" ? s : s.name || "") : ""; };
  const dot = s => { s = String(s || "").trim(); return s && !/[.!?]$/.test(s) ? s + "." : s; };
  const txt = x => typeof x === "string" ? x : x && x.t ? x.t : "";
  function scout(tid) {
    const c = club(tid); if (!c.form) c.form = safe(() => M.bestFormation(tid), "4-3-3");
    const r = has("scout") ? safe(() => M.scout(tid), null) : null, form = r && r.style && M.FORMATIONS[r.style.form] ? r.style.form : M.FORMATIONS[c.form] ? c.form : "4-3-3";
    const lu = safe(() => M.pickLineup(tid, form, true), { slots: [] }), xi = r && r.xi && r.xi.length >= 11 && pl(r.xi[0]) ? r.xi.slice(0, 11) : lu.slots;
    const out = { form, xi, style: r ? (typeof r.style === "string" ? r.style : r.style && r.style.name) || styleName(tid) : styleName(tid), res: r && typeof r.form === "string" && /^[WDL]+$/.test(r.form) ? r.form : ((M.S.leagues[c.lg] || { tbl: {} }).tbl[tid] || [])[7] || "", strong: ((r && r.strong) || []).map(x => dot(txt(x))).filter(Boolean), weak: ((r && r.weak) || []).map(x => dot(txt(x))).filter(Boolean), plan: (r && r.plan) || null, danger: ((r && r.danger) || []).filter(id => pl(id)), tip: (r && r.tip) || "" };
    if (!r) {
      const U0 = M.plan(), me = lineLevels(U0.tid, M.userLineup(false).slots, U0.form), th = lineLevels(tid, lu.slots, form);
      [["ATT", "DEF", "Their attack", "your defence"], ["MID", "MID", "Their midfield", "yours"], ["DEF", "ATT", "Their defence", "your attack"]].forEach(x => { const d = (th[x[0]] || 0) - (me[x[1]] || 0); if (d >= 2) out.strong.push(`${x[2]} rates ${th[x[0]]}, ${x[3]} ${me[x[1]]}.`); else if (d <= -2) out.weak.push(`${x[2]} rates ${th[x[0]]}, ${x[3]} ${me[x[1]]}.`); });
    }
    if (!out.danger.length) out.danger = lu.slots.filter((id, i) => id && M.W_ATT[M.FORMATIONS[form][i][0]] >= 0.8).sort((a, b) => pl(b).ovr + pl(b).frm * 2 - pl(a).ovr - pl(a).frm * 2).slice(0, 2);
    return out;
  }
  function why(f) {
    const r = has("why") ? safe(() => M.why(f), []) : []; if (r && r.length) return r.map(txt).filter(Boolean);
    const s = f.st, o = []; if (!s) return o; const h = cname(f.h), a = cname(f.a), x = s.xg[0] - s.xg[1];
    o.push(Math.abs(x) < 0.4 ? `Little between the sides: ${s.xg[0]} expected goals to ${s.xg[1]}.` : `${x > 0 ? h : a} made the better chances, ${Math.max(...s.xg)} expected goals to ${Math.min(...s.xg)}.`);
    if (Math.abs(s.poss - 50) >= 6) o.push(`${s.poss > 50 ? h : a} had ${Math.max(s.poss, 100 - s.poss)}% of the ball.`);
    if (s.rc[0] || s.rc[1]) o.push(`${s.rc[0] ? h : a} finished with ten men.`);
    return o;
  }
  const edges = m => (has("matchup") ? safe(() => M.matchup(m), []) : []).filter(x => x && x.t).slice(0, 4);
  function edgeLane(x) { if (x.lane) return x.lane; const t = x.t.toLowerCase(); return /\bleft\b/.test(t) ? "L" : /\bright\b/.test(t) ? "R" : /centre|middle|through/.test(t) ? "C" : ""; }

  // ---------------- what needs you ----------------
  const offer = id => M.S.tr.offers.filter(o => o.id === id)[0];
  function mailLive(m) {
    const a = m.act, S = M.S; if (!a || m.done) return false;
    if (a.k === "bid" || a.k === "loanbid") { const o = offer(a.o); return !!o && (o.st === "open" || o.st === "agreed"); }
    if (a.k === "talks") { const o = offer(a.o); return !!o && o.st === "talks"; }
    if (a.k === "counter") { const o = offer(a.o); return !!o && o.st === "counter"; }
    if (a.k === "job") return S.d <= a.exp && !!S.user && a.t !== S.user.tid;
    return false;
  }
  function todo() {
    const S = M.S, out = [], seen = {};
    S.inbox.forEach(m => { if (mailLive(m)) { const k = m.act.k + (m.act.o || m.act.t); if (seen[k]) return; seen[k] = 1; out.push({ t: m.s, b: m.b, l: { bid: "Answer them", loanbid: "Answer them", talks: "Open talks", counter: "Answer them", job: "Read it" }[m.act.k], a: "mail", d: { id: m.i } }); } });
    let as = has("assistant") ? safe(() => M.assistant(), []) : null;
    const used = {}, F = M.shape11(S.user.form), xi0 = S.user.xi || [], nf = M.nextUserFx(), dd = nf ? nf.d - S.d : 9, fitAt = p => Math.min(100, p.fit + dd * (M.age(p) < 24 ? 7 : M.age(p) < 29 ? 6 : M.age(p) < 33 ? 5 : 4));
    if (as) {  // changes to the eleven: only men who can really play there, and nobody twice
      const swaps = [], cov = (p, i, gap) => { const pos = F[i][0], on = xi0.slice(0, 11); const l = squad().filter(q => !on.includes(q.id) && !used[q.id] && M.available(q) && fitAt(q) >= 86 && M.penFor(q, pos) <= 4 && inPos(q, pos) >= inPos(p, pos) - gap).sort((a, b) => M.eff(b, pos) - M.eff(a, pos)); return l[0]; };
      const eleven = xi0.slice(0, 11).map((id, i) => [pl(id), i]).filter(x => x[0] && F[x[1]]);
      eleven.filter(x => !M.available(x[0])).forEach(([p, i]) => { const q = cov(p, i, 20), why = p.inj > 0 ? "injured" : "suspended"; if (q) { used[q.id] = 1; out.push({ t: `${p.n} is ${why}. ${q.n} can play there.`, l: `Play ${short(q.n)}`, a: "doswap", d: { i, id: q.id } }); } else out.push({ t: `${p.n} is ${why}. Nobody else fits there.`, l: "Change the team", a: "go", d: { t: "team", s: "lineup" } }); });
      const tired = eleven.filter(x => M.available(x[0]) && fitAt(x[0]) < 80).sort((a, b) => a[0].fit - b[0].fit);
      tired.forEach(([p, i]) => { const q = cov(p, i, 8); if (q) { used[q.id] = 1; swaps.push(i + ":" + q.id); } });
      if (tired.length) { const one = tired.length === 1, who = one ? `${tired[0][0].n} will not be fresh for the next match.` : `${tired.length} starters will not be fresh for the next match.`, q = swaps.length === 1 ? pl(swaps[0].split(":")[1]) : null; out.push(swaps.length ? { t: `${who} ${q ? q.n + " can come in" : list(swaps.slice(0, swaps.length > 3 ? 2 : 3).map(s => short(pl(s.split(":")[1]).n)).concat(swaps.length > 3 ? [swaps.length - 2 + " others"] : [])) + " can come in"}${swaps.length < tired.length ? `. For ${tired.length - swaps.length === 1 ? "one" : "the others"} nobody else fits` : ""}.`, l: one ? "Rest him" : "Rest them", a: "rest", d: { v: swaps.join(",") } } : { t: `${who} Nobody else fits there.`, l: "See the team", a: "go", d: { t: "team", s: "lineup" } }); }
    }
    if (as) as.forEach(x => {
      if (x.k === "tired" || x.k === "out") return; if (x.k === "better") { const o = x.act || {}, q = pl(o.in), f = F[o.slot]; if (!q || !f || used[q.id] || M.penFor(q, f[0]) > 4) return; used[q.id] = 1; }
      const o = x.act && typeof x.act === "object" ? x.act : {}, k = o.k || ""; if (x.k === "cards" || k === "scout" || k === "contract") return;
      const go = k === "swap" && pl(o.out) && pl(o.in) ? ["doswap", `Play ${short(pl(o.in).n)}`, { i: o.slot, id: o.in }] : k === "contract" ? ["renew", "Talk terms", { id: o.p }] : k === "search" ? ["seek", "Look for one", { v: o.pos }] : k === "player" && pl(o.p) ? ["player", "See him", { id: o.p }] : k === "tactics" ? ["go", "Change the plan", { t: "team", s: "lineup", v: "plan" }] : k === "finance" ? ["go", "See the money", { t: "club", s: "board" }] : ["go", "Change the team", { t: "team", s: "lineup" }];
      out.push({ t: dot(txt(x)), l: go[1], a: go[0], d: go[2] });
    });
    else {
      const xi = (S.user.xi || []).map(pl).filter(Boolean), bad = xi.filter(p => !M.available(p)), tired = xi.filter(p => M.available(p) && fitAt(p) < 78);
      if (bad.length) out.push({ t: list(bad.map(p => p.n)) + (bad.length > 1 ? " cannot play." : " cannot play."), l: "Change the team", a: "go", d: { t: "team", s: "lineup" } });
      if (tired.length) out.push({ t: list(tired.slice(0, 3).map(p => p.n)) + (tired.length > 1 ? " are" : " is") + " short of energy for the next match.", l: "Change the team", a: "go", d: { t: "team", s: "lineup" } });
    }
    return out;
  }
  const unread = () => M.S.inbox.filter(m => !m.r).length;
  const squad = () => club(M.S.user.tid).sq.map(pl).filter(p => p && p.tid === M.S.user.tid);
  const news = () => oneRace(M.S.news.filter(M.relevant));
  const race = x => /title race/.test(x.t) ? "r" + (x.lg || "") : "";  // only the newest word on each title race
  const oneRace = l => { const top = {}; l.forEach(x => { const k = race(x); if (k && !(top[k] >= x.d)) top[k] = x.d; }); return l.filter(x => { const k = race(x); return !k || x.d === top[k]; }); };
  const mailN = () => todo().filter(x => x.a === "mail").length;

  // ---------------- messages at the bottom of the screen ----------------
  function toast(msg) { let t = $("#mg-toast"); if (!t) { t = document.createElement("div"); t.id = "mg-toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite"); document.body.appendChild(t); } t.textContent = msg; t.className = "show"; toast.at = Date.now(); clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = ""; }, 3800); }

  // ---------------- boot ----------------
  function boot() {
    root = $("#mg");
    root.addEventListener("click", onClick); root.addEventListener("change", onChange); root.addEventListener("input", onInput);
    root.addEventListener("pointerdown", dragDown); document.addEventListener("keydown", onKey);
    const s = document.createElement("script"); s.src = "pro.js"; document.body.appendChild(s);
    fetch("data/mgr/world.json").then(r => { if (!r.ok) throw new Error("error " + r.status); return r.text(); }).then(t => JSON.parse(t.replace(/&apos;/g, "'"))).then(w => {
      W = M.W = w;
      return Promise.race([window.OPFace ? OPFace.ready : null, new Promise(r => setTimeout(r, 2500))]).then(() => { let seen = null; try { seen = localStorage.getItem("opmgr-active"); } catch (e) { } void seen; return MCL.init().then(careers); });
    }).then(saves => {
      U.saves = saves; let last = null; try { last = localStorage.getItem("opmgr-active"); } catch (e) { }
      // the front page always comes first; the career opens from its Continue button
      if (last && !saves.length && !noAcct() && CL.bad) U.err = "Your last career could not be read just now. Close the browser completely and open it again."; U.screen = "start"; render(true);
    }).catch(e => { root.innerHTML = `<div class="wait"><h1>The game did not load</h1><p>${navigator.onLine === false ? "You are offline." : "The football data could not be read (" + esc(e.message) + ")."} Your careers are safe.</p><button type="button" class="b" onclick="location.reload()">Try again</button></div>`; });
  }
  async function fetchCareer(row) {  // from the account to this device
    const json = await MCL.pull(row); CL.r[row.id] = row.rev; await putSave(row.id, { meta: Object.assign({}, row.meta, { id: row.id, u: MCL.st.uid, r: row.rev, dirty: 0 }), json }).catch(() => 0); return json;
  }
  function openCareer(id) {
    const s0 = (U.saves || []).filter(x => x.id === id)[0]; if (s0 && s0.clash) { CL.clash = { id, row: s0.clash }; clashSheet(); return Promise.resolve(); }
    if (s0 && s0.get) {
      toast("Getting your career from your account");
      return fetchCareer(s0.get).then(json => { delete s0.get; return { meta: s0, json }; }).then(rec => opened(rec), () => { U.screen = "start"; U.err = "Your career could not be fetched from your account. Check your connection and press Continue again."; render(true); });
    }
    return store(where[id] || STORES[0], "readonly", s => s.get(id)).then(opened).catch(() => { U.screen = "start"; U.err = "Your browser's storage could not be read."; render(true); });
  }
  function opened(rec) {
      if (!rec) { U.screen = "start"; render(true); return; }
      try { M.load(W, rec.json); } catch (e) { M.S = null; U.screen = "start"; U.err = `This career could not be opened. ${e.message} It is still stored here, and you can start a new one.`; render(true); return; }
      U.saved = rec.meta.t; U.screen = "game"; U.tab = "today"; U.live = U.post = U.review = U.sheet = null; U.pre = false; if (pickUpLive()) return; render(true); newDay();
  }

  // ---------------- drawing the page ----------------
  const TABS = [["today", "Central"], ["team", "Squad"], ["market", "Transfers"], ["club", "Office"], ["fixtures", "Season"]];
  const SUBS = { team: [["lineup", "Line-up"], ["squad", "Players"]], market: [["find", "Search<u> players</u>"], ["short", "Shortlist"], ["talks", "Deals"], ["offers", "Offers<u> received</u>"], ["done", "<u>Transfer news</u><s>News</s>"]], fixtures: [["yours", "Fixtures"], ["tables", "Tables"], ["cups", "Cups"], ["leaders", "Leaders"], ["history", "History"], ["news", "News"]], club: [["board", "Board"], ["messages", "Inbox"], ["academy", "Academy"], ["career", "Your career"]] };
  function theme() {  // the club's colours, always readable
    const c = M.S && M.S.user && U.screen === "game" ? club(M.S.user.tid) : null, st = root.style, white = "#ffffff";
    let bg = PURPLE; if (c) { const ok = x => P2D.contrast(x, white) >= 1.7; bg = ok(c.k1) ? c.k1 : ok(c.k2) ? c.k2 : PURPLE; }
    const t = P2D.ink(bg), on = P2D.contrast(bg, white) >= 4.5 ? bg : PURPLE;
    st.setProperty("--club", bg); st.setProperty("--clubt", t); st.setProperty("--clubi", on); st.setProperty("--clubn", P2D.onNight(bg));
  }
  function render(top) {
    const ae = document.activeElement, foc = ae && root.contains(ae) && ae.dataset && (ae.dataset.a || ae.dataset.k) ? Object.assign({}, ae.dataset) : null, sc = $(".sheet-in") ? $(".sheet-in").scrollTop : 0;
    const S = M.S; let h, night = false; theme(); const app = U.screen === "game" && !!S, keep = {}, mom = app && !U.live && !U.post ? safe(momNow, null) : null; root.querySelectorAll("[data-sc]").forEach(e => { keep[e.dataset.sc] = e.scrollTop; }); document.documentElement.classList.toggle("mg-app", app);
    if (U.screen === "start") h = startView();
    else if (!app) return;
    else if (U.live) { root.className = "app night live"; root.innerHTML = liveView(); liveBind(); return; }
    else if (U.post) { h = postView(); night = true; }
    else if (mom) { root.className = "app"; document.documentElement.classList.remove("mg-lock"); root.innerHTML = momView(mom); momBind(mom); return; }
    else if (S.ended && !U.review) h = U.hall ? `<main class="scr s-fixtures">${bestView(btn("hall", "Back", { c: "b2", d: { v: "" } }))}</main>` : `<div class="scr flow">${endView()}</div>`;
    else if (U.review) h = reviewView();
    else if (!S.user) h = `<div class="scr flow">${jobsView()}</div>`;
    else if (U.pre && M.userFxToday()) { h = U.mday ? mdayView() : preView(); night = !U.mday; }
    else { U.pre = false; U.mday = 0; h = strip() + `<main class="scr s-${U.tab}" id="pg">${({ today: todayView, team: teamView, market: marketView, fixtures: fixturesView, club: clubView })[U.tab]()}</main>`; }
    if (U.sheet) h += `<div class="veil" data-a="close"></div><section class="sheet${U.sheet.wide ? " wide" : ""}" role="dialog" aria-modal="true" aria-label="${esc(U.sheet.l || "Details")}"><button type="button" class="x" data-a="close" aria-label="Close"><svg viewBox="0 0 12 12" width="14" height="14" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/></svg></button><div class="sheet-in">${U.sheet.f()}</div></section>`;
    root.className = (app ? "app" : "stt") + (night ? " night" : ""); root.innerHTML = h;
    document.documentElement.classList.toggle("mg-lock", !!U.sheet);
    root.querySelectorAll("[data-sc]").forEach(e => { if (!top && keep[e.dataset.sc]) e.scrollTop = keep[e.dataset.sc]; else { const m = e.dataset.me && e.querySelector(".me,.nxr"); if (m) e.scrollTop = m.offsetTop - e.clientHeight / 2 + m.offsetHeight / 2; } });
    if (top) { window.scrollTo(0, 0); if (toast.at && Date.now() - toast.at > 500) { const t = $("#mg-toast"); if (t) t.className = ""; } }
    const si = $(".sheet-in"); if (si && U.sheet && U.sheet.kept) si.scrollTop = sc; if (U.sheet) U.sheet.kept = true;
    if (foc) { const m = [...root.querySelectorAll("[data-a],[data-k]")].filter(e => Object.keys(foc).every(k => e.dataset[k] === foc[k]))[0]; if (m && !m.disabled) m.focus({ preventScroll: true }); }
    if (U.sheet && U.sheet.fresh) { U.sheet.fresh = false; const x = $(".sheet .x"); if (x) x.focus({ preventScroll: true }); }
    const on = $(".subs [aria-pressed=true]"); if (on && on.parentElement.scrollWidth > on.parentElement.clientWidth) on.parentElement.scrollLeft = on.offsetLeft - 40;
    if (app && !U.live && !U.post && !U.review && !U.pre && S.user) endWarn();
  }
  function sheet(l, f, o) { U.back = document.activeElement && document.activeElement.dataset ? Object.assign({}, document.activeElement.dataset) : null; U.sheet = Object.assign({ l, f, fresh: true }, o || {}); render(); }
  // money between transfers and wages: one slider, the new budgets shown while it moves; opened from an offer it returns to that offer
  function openMove() { const from = U.sheet, talk = U.talk, back = U.back; U.mv = { d: 0, from, talk, back }; U.talk = null; sheet("Move money", moveSheet); }
  const mvNow = () => { const c = club(M.S.user.tid), d = U.mv.d; return [money(c.tb - d * M.WAGE_YEAR), money(c.wb + d) + " a week", d ? (d > 0 ? `${money(d * M.WAGE_YEAR)} from transfers pays for ${money(d)} a week.` : `${money(-d)} a week less in wages gives ${money(-d * M.WAGE_YEAR)} for transfers.`) : "Slide to choose how much to move."]; };
  function moveSheet() {
    const c = club(M.S.user.tid), g = M.budgetRange(), v = mvNow(), stuck = !g.lo && !g.hi;
    return `<div class="wh1"><h2 class="an">Move money</h2></div><div class="mvb"><div><span>For transfers</span><b data-mv="0" aria-live="polite">${v[0]}</b><small>now ${money(c.tb)}</small></div><div><span>Wage budget</span><b data-mv="1" aria-live="polite">${v[1]}</b><small>now ${money(c.wb)}, ${money(M.wageBill(c.id))} in use</small></div></div>`
      + (stuck ? `<p class="mu">There is nothing to move now: your wages use the whole wage budget and there is no transfer money left.</p>` : `<input class="mvr" type="range" data-k="mv" min="${g.lo}" max="${g.hi}" step="${g.st}" value="${U.mv.d}" aria-label="Money to move from transfers to wages"><div class="mve"><span>More for transfers</span><span>More for wages</span></div><p class="cons" data-mv="2">${v[2]}</p><p class="mu">Wages are counted for a full year. ${!g.lo ? (g.down === "bill" ? "Your players already earn the whole wage budget, so none of it can go to transfers." : "The bank has no more for transfers.") : !g.hi ? (g.up === "board" ? "The board does not allow higher wages this season." : "There is no transfer money left for wages.") : "The board allows up to 30% more for wages in a season."}</p>`)
      + `<p class="acts">${btn("mvdo", "Move it", { off: !U.mv.d })}${btn("close", "Cancel", { c: "b2" })}</p>`;
  }
  function closeSheet() { if (U.mv) { const m = U.mv; U.mv = null; if (m.from && m.talk) { U.sheet = m.from; U.talk = m.talk; U.back = m.back; render(); return; } }
    const b = U.back; U.sheet = null; U.talk = null; U.arm = null; render(); if (b && b.a) { const m = [...root.querySelectorAll("[data-a]")].filter(e => Object.keys(b).every(k => e.dataset[k] === b[k]))[0]; if (m) m.focus({ preventScroll: true }); } }
  const subs = (tab, cur) => `<div class="subs" role="group" aria-label="${cap(tab)}">${SUBS[tab].map(x => btn("sub", x[1] + (x[0] === "messages" && mailN() ? `<i class="n">${mailN()}</i>` : x[0] === "offers" && offers().length ? `<i class="n">${offers().length}</i>` : x[0] === "talks" && openTalks() ? `<i class="n">${openTalks()}</i>` : ""), { c: "", d: { t: tab, s: x[0] }, on: x[0] === cur })).join("")}</div>`;
  const openTalks = () => M.S.tr.offers.filter(o => o.dir === "out" && (o.st === "talks" || o.st === "counter")).length;
  const offers = () => safe(() => { const l = M.offers(), no = l.filter(o => pl(o.pid) && pl(o.pid).nb); no.forEach(o => M.refuseOffer(o.id)); return no.length ? l.filter(o => !no.includes(o)) : l; }, []);

  // ---------------- the front page: pick a club ----------------
  const FACES = Array.from({ length: 50 }, (_, i) => "p" + ("0" + (i + 1)).slice(-2));
  const NC = { tid: null, lg: "", q: "", name: "", face: FACES[Math.floor(Math.random() * 50)], seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, more: false };
  let PV = null;
  function preview() {  // the same world the career will start in, so aims and budgets on this page are the real ones
    if (PV) return PV;
    const keep = M.S, first = W.leagues[0].teams[0];
    M.newGame(W, { seed: NC.seed, tid: first, name: "x", id: "preview" });
    const S = M.S; PV = {};
    W.leagues.forEach(l => l.teams.forEach(t => {
      const u = S.user; S.user = { tid: t }; safe(() => M.setObjectives(), 0);
      const ps = S.c[t].sq.map(pl).filter(Boolean).sort((a, b) => b.ovr - a.ovr);
      PV[t] = { aim: S.obj.list.map(o => o.t), e: M.expectedRank(t), n: l.teams.length, tb: S.c[t].tb, lv: Math.round(M.clubLevel(t)), rep: S.c[t].rep, stars: ps.slice(0, 3), young: ps.filter(p => M.age(p) <= 20).sort((a, b) => b.pot - a.pot)[0], age: ps.slice(0, 16).reduce((s, p) => s + M.age(p), 0) / Math.min(16, ps.length), lg: l.code, tier: l.tier, titles: (S.c[t].realTitles || {}).league || 0, k: kitOf(t), style: styleName(t), n0: ps.length };
      S.user = u;
    }));
    M.S = keep; return PV;
  }
  function pitchFor(t) {  // two sentences about the job, from the data
    const v = PV[t], c = W.clubs[t], a = [];
    a.push(v.e === 1 ? "The strongest squad in the league, so second place counts as failure." : v.e <= 4 ? `Ranked ${M.ord(v.e)} of ${v.n} on squad strength: close enough to win it, close enough to be blamed.` : v.e <= v.n / 2 ? `Ranked ${M.ord(v.e)} of ${v.n} on squad strength. One good window could change the season.` : v.e >= v.n - 3 ? `Ranked ${M.ord(v.e)} of ${v.n} on squad strength. Everyone expects you to struggle.` : `Ranked ${M.ord(v.e)} of ${v.n} on squad strength, with little margin for a bad run.`);
    if (v.young && v.young.pot >= v.lv + 4) a.push(`${v.young.n}, ${ageOf(v.young)}, could become the best player here.`); else if (v.age >= 28.2) a.push(`The core averages ${v.age.toFixed(0)} years old and will need replacing.`); else if (v.titles >= 15) a.push(`${v.titles} league titles hang over every result.`);
    void c; return a.join(" ");
  }
  const ageOf = p => Math.floor((0 - p.bd) / 365.25);
  function suggested() {
    if (NC.sug) return NC.sug;
    const ids = Object.keys(PV), big = ids.filter(t => PV[t].tier === 1), rnd = (a, s) => a.length ? a[(NC.seed >>> s) % a.length] : null, r = [];
    const add = (t, h) => { if (t && !r.some(x => x[0] === t)) r.push([t, h]); };
    add(rnd(big.filter(t => PV[t].e === 1 && PV[t].rep >= 80), 3), "Win everything");
    add(rnd(big.filter(t => PV[t].titles >= 5 && PV[t].e >= 4 && PV[t].e <= 9), 5), "Bring back the titles");
    add(rnd(big.filter(t => PV[t].e >= PV[t].n - 2 && PV[t].rep >= 45), 7), "Survive");
    add(rnd(ids.filter(t => PV[t].tier === 2 && PV[t].titles >= 0 && PV[t].e <= 4), 9), "Go up");
    return (NC.sug = r);
  }
  const wcname = t => W.clubs[t][0];
  function startView() {
    const pv = preview(), S = U.saves || [], sug = suggested(), a = sug[0][0], b = (sug[1] || sug[0])[0], keep = M.S;
    if (!M.S) M.S = { c: {} };  // the cover shirt only needs two kits
    const duelS = (() => { const c0 = M.S, mk = x => ({ k1: W.clubs[x][4], k2: W.clubs[x][5], n: W.clubs[x][0], crest: W.clubs[x][3] }); M.S = { c: { [a]: mk(a), [b]: mk(b) }, p: {} }; const kk = P2D.kitPair(M.S.c[a], M.S.c[b]), s = duel(a, b, kk, [wcname(a), wcname(b)]); M.S = c0; return s; })();
    M.S = keep;
    const row = (t, h) => `<button type="button" class="pickrow" data-a="nclub" data-id="${t}"><span class="ps">${crest(t, 48)}</span><span class="pt">${h ? `<strong>${h}</strong>` : ""}<b>${esc(wcname(t))}</b><span>${esc(pv[t].aim[0])}, with ${money(pv[t].tb)} to spend. ${esc(W.leagues.filter(l => l.code === pv[t].lg)[0].name)}.</span></span></button>`;
    const lg = NC.lg || "eng.1", q = norm(NC.q), all = q ? Object.keys(pv).filter(t => norm(wcname(t)).includes(q)) : W.leagues.filter(l => l.code === lg)[0].teams.slice(); all.sort((x, y) => pv[y].lv - pv[x].lv);
    return `<main class="start"><section class="cover"><div class="in"><div class="ct"><h1 style="--fd:112px;--fp:64px">Career<br>Mode</h1><p class="lead">Take over a real club in the summer of 2026. Fifteen seasons, real squads, the real fixture list. After that it is your story.</p>${U.err ? `<p class="note bad" role="alert">${esc(U.err)}</p>` : ""}
      ${S.length ? `<div class="saves">${S.map(x => `<div class="save">${x.tid ? crest(x.tid, 40) : ""}<div><b>${esc(x.club)}</b><span>${esc(x.n)}, ${M.fmtDate(x.d)}${x.ended ? ", finished" : ""}${x.get ? ". In your account" : ""}</span></div>${btn("open", x.ended ? "Look back" : "Continue", { c: "b", d: { id: x.id } })}${U.arm === "del" + x.id ? btn("del", "Delete for good", { c: "tx bad", d: { id: x.id } }) : btn("arm", "Delete", { c: "tx", d: { v: "del" + x.id } })}</div>`).join("")}</div>` : noAcct() ? `<div class="btns">${btn("signin", "Sign in to play", { c: "b" })} ${btn("signin", "Create a free account", { c: "b2", d: { v: "new" } })}</div><p class="acn">Your career is saved in your account, so you can go on from any phone or computer.</p>${MCL.test ? btn("tlocal", "Play this test copy without signing in", { c: "tx" }) : ""}` : btn("tojobs", "Pick a club", { c: "b" })}</div>${duelS}</div></section>${noAcct() ? "</main>" : ""}` + (noAcct() ? "" : `
      <section class="pg jobs" id="jobs"><h2>${S.length ? "Start again somewhere else" : "Four jobs going"}</h2><div class="picks">${sug.map(x => row(x[0], x[1])).join("")}</div>
      <h2>Or take any club</h2><div class="filters"><label class="f"><span>Find a club</span><input type="search" data-k="nq" value="${esc(NC.q)}" placeholder="Type a name" autocomplete="off"></label><label class="f"><span>League</span><select data-k="nlg">${W.leagues.map(l => `<option value="${l.code}"${l.code === lg ? " selected" : ""}>${esc(l.name)}</option>`).join("")}</select></label></div>
      <div class="clubs">${all.length ? all.slice(0, 40).map(t => `<button type="button" data-a="nclub" data-id="${t}">${crest(t, 30)}<b>${esc(wcname(t))}</b><span>${esc(pv[t].aim[0])}</span>${rate(pv[t].lv)}</button>`).join("") : `<p class="none">No club called "${esc(NC.q)}" in the 13 leagues. Check the spelling or pick a league.</p>`}</div>
      <p class="foot">Careers save to your Overplay account by themselves, so you can go on from another phone or computer. Ratings, values and wages are numbers for this game, not Overplay Ratings or Overplay Value. Players marked as generated do not exist.</p></section></main>`);
  }
  const norm = s => String(s || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function jobSheet() {
    const t = NC.tid, v = preview()[t], c = W.clubs[t], lg = W.leagues.filter(l => l.code === v.lg)[0].name;
    return `<div class="jobhead">${crest(t, 84)}<div><h2 class="an">${esc(c[0])}</h2><p>${esc(lg)}</p></div></div><p class="lead">${esc(pitchFor(t))}</p>
      <dl class="facts"><div><dt>The board wants</dt><dd>${v.aim.slice(0, 3).map(esc).join("<br>")}</dd></div><div><dt>To spend on players</dt><dd>${money(v.tb)}</dd></div><div><dt>Best players</dt><dd>${v.stars.map(p => esc(p.n) + " " + rate(p.ovr)).join("<br>")}</dd></div></dl>
      <form data-form="new"><label class="f"><span>Your name</span><input id="nm" maxlength="28" value="${esc(NC.name)}" placeholder="How the press will call you" autocomplete="off"></label>
      <div class="facerow"><img src="faces/${NC.face}.jpg" alt="Your picture" width="72" height="72">${btn("nface", "Another face", { c: "b2" })}</div>
      <p class="note bad" id="nerr" hidden></p>${btn("create", "Take the job", { c: "b wide" })}</form>`;
  }

  // ---------------- Today: the programme for the next match ----------------
  function cover(f, o) {
    const S = M.S, me = S.user.tid, kits = P2D.kitPair(club(f.h), club(f.a)), len = Math.max(cname(f.h).length, cname(f.a).length + 1.4);
    return `<section class="cover${o.c ? " " + o.c : ""}"><div class="in"><div class="ct">${o.top || ""}<h1 style="--fd:${Math.round(Math.min(108, 650 / (len * 0.45)))}px;--fp:calc((100vw - 40px) / ${(len * 0.47).toFixed(2)})">${esc(cname(f.h))}<br><small>v</small> ${esc(cname(f.a))}</h1>${o.body}</div>${halfShirt(f.h, f.a, kits[0], kits[1])}</div></section>`;
    void me;
  }
  function stakes(f, opp) {  // one honest line about why this match matters
    const S = M.S, tid = S.user.tid, L = S.leagues[f.c]; if (f.final) return "Win it and there is a trophy to take home."; if (!L) return f.leg === 2 || f.ko ? "Lose and you are out." : "";
    const t = M.leagueTable(f.c), a = t.indexOf(tid), b = t.indexOf(opp), pa = L.tbl[tid][6], pb = L.tbl[opp][6], n = L.tbl[tid][0]; if (n < 4) return n === 0 ? "The first league match of the season." : "";
    if (Math.abs(pa - pb) <= 3) return b < a ? `They are ${pb === pa ? "level with you" : plural(pb - pa, "point") + " ahead of you"}: win and you go above them.` : `They are ${pa === pb ? "level with you" : plural(pa - pb, "point") + " behind you"}: lose and they go above you.`;
    return a > 0 && pa + 3 >= L.tbl[t[a - 1]][6] ? `Win and you could move up to ${M.ord(a)}.` : "";
  }
  function oppLine(opp, R, pos) { const c = club(opp), lv = Math.round(M.clubLevel(opp)), my = Math.round(M.clubLevel(M.S.user.tid)); return `${R.style ? cap(R.style.toLowerCase()) + ", lined up " + R.form : "They line up " + R.form}. ${pos ? cap(M.ord(pos)) + " in the table. " : c.lg !== club(M.S.user.tid).lg ? (c.lg ? M.leagueName(c.lg) + " side. " : c.cty + ". ") : ""}Their best eleven rates ${lv}, yours ${my}.`; }
  const dangerRow = R => R.danger.length ? `<div class="danger">${R.danger.slice(0, 2).map(pl).filter(Boolean).map(p => `<button type="button" data-a="player" data-id="${p.id}">${face(p, 56)}<span><b>${esc(p.n)}</b><span>${cap(POSN[p.pos])}, form ${formWord(p.frm)}${p.st.g ? ", " + plural(p.st.g, "goal") : ""}</span></span>${ratep(p)}</button>`).join("")}</div>` : "";
  function scoutSheet(opp) { const R = scout(opp); return `<div class="two"><div class="brdp">${board({ form: R.form, slots: R.xi, tid: opp, quiet: 1 })}</div><div><div class="wh1">${crest(opp, 48)}<h2 class="an">${esc(cname(opp))}</h2></div><p>${esc(oppLine(opp, R, 0))}</p>${report(R)}</div></div>`; }
  const report = R => `${R.strong.length ? `<h3>Where they hurt you</h3><ul class="pts">${R.strong.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${R.weak.length ? `<h3>Where you can hurt them</h3><ul class="pts">${R.weak.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${!R.strong.length && !R.weak.length ? "<p>Two evenly matched sides. No clear strength or weakness against your team.</p>" : ""}<h3>Watch out for</h3>${dangerRow(R)}${R.tip ? `<p class="tip">${esc(R.tip)}</p>` : ""}`;
  function miniTable() {
    const S = M.S, c = club(S.user.tid), L = S.leagues[c.lg], t = M.leagueTable(c.lg), i = t.indexOf(c.id), a = Math.max(0, Math.min(t.length - 5, i - 2));
    return `<section><div class="hd"><h2>${esc(L.name)}</h2>${btn("go", "Full table", { c: "ln", d: { t: "fixtures", s: "tables" } })}</div><table class="tb"><tbody>${t.slice(a, a + 5).map((x, j) => `<tr${x === c.id ? ' class="me"' : ""}><td>${a + j + 1}</td><td class="l">${crest(x, 20)}${esc(cname(x))}</td><td><b>${L.tbl[x][6]}</b></td></tr>`).join("")}</tbody></table></section>`;
  }
  function comingUp() {
    const S = M.S, tid = S.user.tid, fx = S.fx.filter(f => f.hg == null && (f.h === tid || f.a === tid)).sort((a, b) => a.d - b.d).slice(1, 6);
    return `<section><h2>After that</h2>${fx.length ? `<table class="tb"><tbody>${fx.map(f => { const o = oppOf(f, tid); return `<tr><td class="l dt">${wd(f.d)} ${dm(f.d)}</td><td class="l">${crest(o, 20)}${esc(cname(o))}</td><td class="mu">${f.neutral ? "Neutral" : f.h === tid ? "Home" : "Away"}</td></tr>`; }).join("")}</tbody></table>` : `<p class="mu">Nothing else is scheduled yet.</p>`}</section>`;
  }
  // ---------------- news: a picture, real crests and the headline ----------------
  const PIC = { "clubs-agree": [498, 280], "deal-handshake": [700, 394], "player-signs": [536, 302], "contract-pen": [430, 184], "trophy-lift": [600, 338], injury: [320, 180] };
  const photo2 = p => `<span class="np1">${BIG.has(p.id) ? `<span class="opf-fc"><img src="pfb/${p.id}.webp" alt="${esc(p.n)}" decoding="async"></span>` : OPFace.html(p.id, p.n, 208)}</span>`;
  function newsPic(n, big) {  // no picture ever shows somebody else as the player of the story: his own photo, or hands, a pen and a cup
    const S = M.S, t = (n.tids || n.c || []).filter(club), p = n.p && pl(n.p), ph = p && hasFace(p), k = t[0] ? kitOf(t[0]) : { f: PURPLE, s: "#c3b2ff", t: "#ffffff" }, cs = big ? 72 : 44, f = n.f != null ? M.fxById(n.f) : null, L = n.lg && S.leagues[n.lg];
    const photo = (x, over) => `<img class="ph" src="mgr-img/${x}.webp" width="${PIC[x][0]}" height="${PIC[x][1]}" style="max-width:${Math.round(PIC[x][0] * 1.3)}px" alt="" loading="lazy" decoding="async">${over ? `<span class="over">${over}</span>` : ""}`, two = t.slice(0, 2).reverse().map(x => crest(x, cs));
    let kind = n.img || "crest", h;
    if (kind === "result" && f && f.hg != null) { const kk = P2D.kitPair(club(f.h), club(f.a)); return `<span class="np res" style="--c:${esc(kk[0].f)};--d:${esc(kk[1].f)}"><span class="hs2">${crest(f.h, cs)}</span><strong>${f.hg}–${f.ag}</strong><span class="hs2">${crest(f.a, cs)}</span>${f.pens ? `<em>${f.pens[0]}–${f.pens[1]} on penalties</em>` : ""}</span>`; }
    if (kind === "table" && L) { const a = M.leagueTable(n.lg), me = t.map(x => a.indexOf(x)).filter(i => i >= 0)[0] || 0, i = Math.max(0, Math.min(a.length - 5, me - 2)); return `<span class="np tab"><b>${esc(L.name)}</b>${a.slice(i, i + (big ? 5 : 4)).map((x, j) => `<span class="${t.includes(x) ? "on" : ""}"><i>${i + j + 1}</i>${crest(x, 18)}<u>${esc(cname(x))}</u><b>${L.tbl[x][6]}</b></span>`).join("")}</span>`; }
    if (ph && (kind === "contract" || kind === "signing" || kind === "injury")) kind = "player";
    if (kind === "agreed") h = photo("clubs-agree", two.join(""));
    else if (kind === "contract") h = photo("contract-pen", t[0] ? crest(t[0], cs) : "");
    else if (kind === "signing" && !ph) h = photo("contract-pen", t[0] ? crest(t[0], cs) : "");
    else if (kind === "trophy") h = photo("trophy-lift", t[0] ? crest(t[0], cs) : "");
    else if (kind === "injury" && !ph) h = photo("injury", t[0] ? crest(t[0], cs) : "");
    if (h) return `<span class="np pho" style="--c:${esc(k.f)}">${h}</span>`;
    if (ph) return `<span class="np ply" style="--c:${esc(k.f)}">${photo2(p)}${t[0] ? crest(t[0], big ? 120 : 76) : ""}</span>`;
    if (t[0]) return `<span class="np crs" style="--c:${esc(k.f)}">${t.slice(0, 2).map(x => crest(x, big ? 120 : 76)).join("")}</span>`;
    return n.g === "transfers" ? `<span class="np pho" style="--c:${PURPLE}">${photo("deal-handshake")}</span>` : "";
  }
  const newsGo = n => n.f != null && M.fxById(n.f) && M.fxById(n.f).hg != null ? ["rep", n.f] : n.p && pl(n.p) ? ["player", n.p] : null;
  function story(n, big) { const p = newsPic(n, big), k = (n.tids || n.c || []).filter(club)[0], c = k ? kitOf(k) : { f: PURPLE, t: "#ffffff" }, g = newsGo(n); return `<article class="ns${big ? " big" : ""}${p ? "" : " nop"}" style="--c:${esc(c.f)};--ct:${esc(c.t)}">${p}<div class="nt"><h3>${g ? btn(g[0], esc(n.t), { c: "nh", d: { id: g[1] } }) : esc(n.t)}</h3><p>${esc(n.b)}</p><time>${M.fmtDate(n.d)}</time></div></article>`; }
  function newsBlock() { const n = safe(() => tops(4), null) || news().slice(0, 4); return `<section class="front"><div class="hd"><h2>News</h2>${btn("go", "All news", { c: "ln", d: { t: "fixtures", s: "news" } })}</div>${n.length ? story(n[0], 1) + (n.length > 1 ? `<div class="n3">${n.slice(1).map(x => story(x)).join("")}</div>` : "") : `<p class="mu">Quiet so far.</p>`}</section>`; }

  // ---------------- the tactics board ----------------
  const BL = land => land ? `<svg class="bl" viewBox="0 0 105 68" preserveAspectRatio="none" aria-hidden="true"><path d="M1 1h103v66H1zM52.500 1v66M1 14h15v40H1M104 14H89v40h15M1 25h5v18H1M104 25h-5v18h5"/><circle cx="52.500" cy="34" r="9"/></svg>` : `<svg class="bl" viewBox="0 0 68 88" preserveAspectRatio="none" aria-hidden="true"><path d="M1 1h66v86H1zM1 36h66M14 87V72h40v15M25 87v-5h18v5M14 1v6h40V1"/><circle cx="34" cy="36" r="8.500"/></svg>`;
  // ---------------- Team ----------------
  const INST = { CB: ["stay", "join"], RB: ["join", "stay"], LB: ["join", "stay"], RWB: ["join", "stay"], LWB: ["join", "stay"], CDM: ["cover", "forward"], CM: ["forward", "cover"], CAM: ["forward", "deep"], RM: ["inside", "wide"], LM: ["inside", "wide"], RW: ["inside", "wide"], LW: ["inside", "wide"], ST: ["behind", "deep"], CF: ["behind", "deep"] };
  const INS = { "": ["Play it straight", "No special job."], join: ["Go forward", "More in attack, less at the back, and he tires sooner."], stay: ["Stay back", "Safer behind him, less going forward."], forward: ["Get in the box", "He scores more. The space behind him is open."], cover: ["Hold position", "Protects the defence, joins fewer attacks."], behind: ["Run in behind", "More shots, more running, tires sooner."], deep: ["Drop deep", "Creates more for others, shoots less."], inside: ["Cut inside", "Shoots more, crosses less."], wide: ["Hug the line", "Sets up more goals, shoots less."] };
  const PLAN = [
    { k: "ment", l: "Attitude", o: ["Protect", "Careful", "Balanced", "Attack", "All out"], x: ["Everyone behind the ball. Few chances at either end, and hard to come back from behind.", "You give away less and create less. Good for holding a lead.", "Nobody forces it.", "More chances for you, and more space for them to counter.", "You throw everyone forward. Expect goals, possibly at both ends."] },
    { k: "press", l: "Without the ball", o: ["Sit off", "Normal", "Press"], x: ["Legs last longer and the shape stays tight, but they get time on the ball.", "You press when the moment is right.", "You win it closer to their goal. Players tire faster and collect more cards."] },
    { k: "line", l: "Defensive line", o: ["Deep", "Normal", "High"], x: ["No room behind you for quick forwards, but they can camp in your half.", "A step behind the middle.", "Squeezes the pitch and helps the press. One good ball over the top hurts."] },
    { k: "tempo", l: "With the ball", o: ["Patient", "Normal", "Fast"], x: ["You keep the ball and give up a little threat.", "You mix it.", "The game opens up: more chances for both teams."] },
    { k: "width", l: "Width", o: ["Narrow", "Normal", "Wide"], x: ["Numbers in the middle, space for their full-backs.", "Normal spacing.", "Stretches them and brings crosses. Gaps open in the middle when you lose it."] },
    { k: "lane", l: "Where to attack", o: ["Anywhere", "Left", "Centre", "Right"], v: ["", "L", "C", "R"], x: ["You take what is open.", "Most attacks go down your left. Best against a weak right-back.", "Most attacks go through the middle. Best against a thin midfield.", "Most attacks go down your right. Best against a weak left-back."] }
  ];
  const planOn = r => (r.k !== "line" && r.k !== "lane") || has("scout") || M.S.user.tac[r.k] != null;
  let planK = "";  // the setting he touched last: only that one is explained
  const planRow = (T, act, r) => {
    const v = r.v || r.o.map((_, i) => i), cur = T[r.k] == null ? (r.v ? "" : 1) : T[r.k], ix = Math.max(0, v.indexOf(cur)), step = (n, w, ch) => `<button type="button" class="ar" data-a="${act}" data-k="${r.k}" data-v="${n < 0 || n >= v.length ? "" : v[n]}"${n < 0 || n >= v.length ? " disabled" : ""} aria-label="${esc(r.l)}: ${w}">${ch}</button>`;
    const bar = r.v ? [1, 2, 3].map(n => `<i${!ix || ix === n ? ' class="on"' : ""}></i>`).join("") : v.map((_, n) => `<i${n === ix ? ' class="on"' : ""}></i>`).join("");
    return `<div class="pl2${planK === r.k ? " now" : ""}"><h3>${r.l}</h3>${step(ix - 1, "back", "<svg viewBox='0 0 10 14' aria-hidden='true'><path d='M8 1 2 7l6 6'/></svg>")}<div class="vl" aria-live="polite"><b>${r.o[ix]}</b><span>${bar}</span></div>${step(ix + 1, "forward", "<svg viewBox='0 0 10 14' aria-hidden='true'><path d='m2 1 6 6-6 6'/></svg>")}</div>`;
  };
  const planList = (T, act, keys) => { const l = PLAN.filter(r => planOn(r) && (!keys || keys.includes(r.k))), n = l.find(r => r.k === planK), v = n && (n.v || n.o.map((_, i) => i)), ix = n ? Math.max(0, v.indexOf(T[n.k] == null ? (n.v ? "" : 1) : T[n.k])) : 0; return `<div class="pls">${l.map(r => planRow(T, act, r)).join("")}${n && n.o[ix] !== "Normal" && n.o[ix] !== "Balanced" && n.o[ix] !== "Anywhere" ? `<p>${n.x[ix]}</p>` : ""}</div>`; };
  // the team on screen: before a match it is the team for that match, everywhere else the usual one
  const TM = () => U.live && U.live.dr ? U.live.dr : U.pre ? M.plan() : M.S.user;
  function change(f, rest) { const S = M.S; if (!U.pre) delete S.user.day; const A = U.pre ? M.dayPlan() : S.user, was = (A.xi || []).slice(0, 11), r = f(A); if (A === S.user) M.cover(was, A.xi, rest); saveSoon(); return r; }
  function fixUser() {
    const S = M.S, A = TM(), F = M.shape11(A.form), on = {}; A.xi = (A.xi || []).slice(0, F.length); while (A.xi.length < F.length) A.xi.push(null);
    A.xi = A.xi.map(id => { const p = pl(id); if (!p || p.tid !== A.tid || on[id]) return null; on[id] = 1; return id; });
    A.bench = (A.bench || []).filter(id => { const p = pl(id); if (!p || p.tid !== A.tid || on[id]) return false; on[id] = 2; return true; }).slice(0, 9);
  }
  const reserves = () => { const A = TM(), on = {}; A.xi.concat(A.bench).forEach(id => { if (id) on[id] = 1; }); return squad().filter(p => !on[p.id]).sort((a, b) => M.POS.indexOf(a.pos) - M.POS.indexOf(b.pos) || b.ovr - a.ovr); };
  const getSlot = (k, i) => { const A = TM(); if (k === "xi") return A.xi[i]; if (k === "bench") return A.bench[i]; const r = reserves()[i]; return r ? r.id : null; };
  const swap = (a, b) => U.live && U.live.dr ? liveSwap(a, b) : b.k === "to" ? a.k === "xi" ? change(A => moveIn(A, a.i, b.i)) : toast("Put him in the place of somebody in the team first.") : change(A => swapIn(A, a, b));
  // a man of the eleven goes to another position: the shape changes with him, everybody else stays where he is
  function moveIn(A, i, pos) {
    const id = A.xi[i], r = M.moveTo(A.form, A.xi, i, pos), had = {}; if (r.err) { toast(r.err); return false; } A.xi.forEach((x, j) => { if (x && (A.inst || {})[j]) had[x] = A.inst[j]; });
    A.form = r.form; A.xi = r.slots; A.inst = {}; const F = M.shape11(r.form); r.slots.forEach((x, j) => { if (x && had[x] && (INST[F[j][0]] || []).includes(had[x])) A.inst[j] = had[x]; });
    toast(`${id && pl(id) ? pl(id).n + " plays " + POSN[pos] : "Changed"}. Your shape is ${M.shapeName(r.form)}.`); return true;
  }
  const shapeOpts = f => Object.keys(M.FORMATIONS).sort().map(x => `<option value="${x}"${x === f ? " selected" : ""}>${x}</option>`).join("") + (M.isOwn(f) ? `<option value="${f}" selected>${M.shapeName(f)}, your own</option>` : "");
  function swapIn(A, a, b) {
    const ia = getSlot(a.k, a.i), ib = getSlot(b.k, b.i); if (a.k === "res" && b.k === "res") return;
    const set = (k, i, id) => { if (k === "xi") A.xi[i] = id || null; else if (k === "bench") { if (id == null) A.bench.splice(i, 1); else A.bench[i] = id; } };
    if (a.k === "res") set(b.k, b.i, ia); else if (b.k === "res") set(a.k, a.i, ib); else { set(a.k, a.i, ib); set(b.k, b.i, ia); }
    A.bench = A.bench.filter(x => x != null);
    if (a.k !== "res" || b.k !== "res") { const n = pl(ia) && pl(ib) ? `${pl(ia).n} and ${pl(ib).n} swapped.` : ""; if (n) toast(n); }
  }
  function teamView() { const s = U.sub.team || "lineup"; return s === "squad" ? squadView() : teamCore(); }
  function fitLine(p, pos) { const pen = M.penFor(p, pos), o = lastPlayed(p); return (o ? o + ". " : "") + (p.pos === pos ? "In his natural position" : pen === 0 ? "He plays here just as well" : pen <= 4 ? "Comfortable here" : pen <= 8 ? `A ${POSN[p.pos]} by trade, and it shows` : `A ${POSN[p.pos]}, badly out of position`) + `. Fitness ${Math.round(isFinite(p.fit) ? p.fit : 100)}%, form ${formWord(p.frm)}, ${moodWord(p.mor)}.`; }

  // ---------------- lists of players ----------------
  function table(cols, ps, st, act, row) {  // cols: [key, label, cell(p), class, numeric value(p)]
    return `<div class="twr"><table class="tb pl">${thead(cols, st, act)}<tbody>${ps.map(p => `<tr data-a="${row || "player"}" data-id="${p.id}">${cols.map(c => `<td class="${c[3] || ""}">${c[2](p)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  const who = (p, sub) => `<span class="wh">${face(p, 38)}<span class="nm">${btn("player", esc(p.n), { c: "ln", d: { id: p.id } })}<span>${sub}</span></span></span>`;
  const cmpBy = (f, dir) => (a, b) => { const x = f(a), y = f(b); return (typeof x === "string" ? x.localeCompare(y, "en", { sensitivity: "base" }) : y - x) * dir; };  // first click: highest, newest or A to Z
  function sorter(cols, st, ps) { const c = cols.filter(x => x[0] === st.sort)[0]; return c && c[4] ? ps.sort(cmpBy(c[4], st.dir)) : ps; }
  // any other table: columns as above, plus 1 as sixth value when the first click sorts upwards (names, places)
  const thead = (cols, st, act, tid) => `<thead><tr>${cols.map(c => `<th class="${c[3] || ""}"${st.sort === c[0] ? ` aria-sort="${(st.dir > 0) === !c[5] ? "descending" : "ascending"}"` : ""}>${c[4] ? btn(act, c[1], { c: "th", d: tid ? { t: tid, k: c[0] } : { k: c[0] } }) : c[1]}</th>`).join("")}</tr></thead>`;
  function gtable(id, cols, rs, o) { o = o || {}; const st = (U.srt || {})[id] || { sort: o.sort || "", dir: 1 }, a = sorter(cols, st, rs.slice()); return `<div class="twr"><table class="tb ${o.c || "pl"}">${thead(cols, st, "srt", id)}<tbody>${a.map(r => `<tr${o.row ? o.row(r) : ""}>${cols.map(c => `<td class="${c[3] || ""}">${c[2](r)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`; }
  // ---------------- Market ----------------
  function versusSlot(pos) {  // who would make way for a player of this position in your current shape: {p, val, pen, slot} or null
    const A = M.S.user, F = M.shape11(A.form), c = A.xi.map((id, i) => ({ p: pl(id), slot: F[i][0], pen: M.posPen(pos, F[i][0]) })).filter(x => x.p && x.pen <= 6).map(x => Object.assign(x, { val: x.p.ovr - M.penFor(x.p, x.slot) }));
    if (!c.length) return null; const m = Math.min(...c.map(x => x.pen)); return c.filter(x => x.pen <= m + 1).sort((a, b) => a.val + a.pen - b.val - b.pen)[0];
  }
  const ALLP = M.POS.concat(["RWB", "LWB", "RM", "LM"]), also = p => p.alt || [], posn = p => [p.pos].concat(also(p)).join(", ");  // every position he plays, his main one first
  const vsAll = () => { const b = {}; ALLP.forEach(x => { b[x] = versusSlot(x); }); return b; };
  function bestOf(p, b) { let v = b[p.pos] || null, d = gain(p, v); also(p).forEach(x => { const e = gain(p, b[x]); if (e != null && (d == null || e > d)) { v = b[x]; d = e; } }); return { v, d }; }  // where he would help most, second positions included
  const starter = pos => { const v = versusSlot(pos); return v ? v.p : null; };
  const gain = (p, v) => v ? p.ovr - v.pen - v.val : null;  // how much better he would be in that place
  const askOf = p => p.tid ? M.askPrice(p, M.S.user.tid) : 0;
  const view = p => safe(() => M.joinView(p, M.S.user.tid), null) || { score: 0, why: [], bad: [] };
  const interest = p => { const v = view(p).score; return v >= 0 ? 2 : v >= -0.75 ? 1 : 0; };  // 0 no, 1 perhaps, 2 yes
  const priceOf = p => (M.priceView ? safe(() => M.priceView(p, M.S.user.tid), null) : null) || { ask: askOf(p), why: [], no: "", first: p.ovr >= M.clubLevel(p.tid) };
  const canPre = p => p.tid && p.ce <= M.S.y && M.date(M.S.d).getUTCMonth() <= 5 && !p.own;
  const room = () => { const c = club(M.S.user.tid); return Math.max(0, c.wb - M.wageBill(c.id)); };
  const priceTxt = p => p.own ? "On loan" : p.tid ? money(askOf(p)) : "Free";
  const OST = { open: "Waiting for an answer", talks: "Fee agreed, talk to the player", counter: "They named a price", rejected: "Turned down", done: "Done", void: "Fell through", expired: "Ran out" };
  function talksView() {
    const S = M.S, act = o => ["open", "talks", "counter"].includes(o.st), all = S.tr.offers.filter(o => o.dir === "out").reverse(), live = all.filter(act), past = all.filter(o => !act(o)).slice(0, 12), sc = S.tr.scout.filter(x => x.st === "on");
    const row = o => { const p = pl(o.pid); if (!p) return ""; const out = o.dir === "out", what = out ? { buy: "Your offer: " + money(o.fee), loan: "Your loan request", ltb: "Loan, then " + money(o.buy), pre: "Free on 1 July", free: "Free agent" }[o.type] || "" : cname(o.buyer) + (o.dir === "in" ? " offer " + money(o.fee) : " want him on loan, paying " + o.pct + "% of his wage"); return `<li>${face(p, 44)}<div><b>${plink(p)}</b><span>${esc(what)}</span></div><span class="${o.st === "done" ? "gt" : act(o) ? "" : "mu"}">${o.st === "counter" ? "They want " + money(o.counter) : o.st === "open" && !out ? "Until " + dm(o.exp) : OST[o.st]}</span>${act(o) && !(out && o.st === "open") ? btn("deal", out ? "Open talks" : "Answer them", { c: "b2", d: { o: o.id } }) : ""}</li>`; };
    return panes("talks", [["live", "In progress", live.length ? `<ul class="deals">${live.map(row).join("")}</ul>` : `<p class="none">No talks going on. Open a player and make an offer.</p>`], ["sc", `Scouts<small>${sc.length} of 3 travelling</small>`, sc.length ? `<ul class="deals">${sc.map(x => { const p = pl(x.pid); return p ? `<li>${face(p, 40)}<div><b>${plink(p)}</b><span>${esc(cname(p.tid))}</span></div><span>Report by ${dm(x.due)}</span></li>` : ""; }).join("")}</ul>` : `<p class="mu">Send one from a player's page to find out how good he can become.</p>`], ["past", "Finished", past.length ? `<ul class="deals past">${past.map(row).join("")}</ul>` : `<p class="mu">Nothing yet.</p>`]], "a1");
  }
  function offersView() {
    const S = M.S, l = offers(), past = S.tr.offers.filter(o => o.dir !== "out" && !["open", "waiting", "agreed"].includes(o.st) && pl(o.pid)).slice(-8).reverse(), k = M.market(), sale = squad().filter(p => p.tl || p.ll);
    const A = l.length ? `<ul class="offs">${l.map(o => { const p = pl(o.pid); return `<li>${face(p, 56)}<div class="who"><b>${plink(p)}</b><span>${cap(POSN[p.pos])}, ${M.age(p)}, worth ${money(o.value)}</span></div><div class="from">${crest(o.from, 34)}<div><b>${o.kind === "loan" ? `Loan, they pay ${o.pct}% of his wage` : money(o.fee) + (o.sell ? ` and ${o.sell}% of a later sale` : "")}</b><span>${esc(cname(o.from))}. ${o.state === "waiting" ? "They are thinking about your answer" : o.state === "agreed" ? "They agree to your terms" : `Open until ${dm(o.until)}`}</span></div></div><div class="ab">${o.state === "waiting" ? btn("deal", "See the talks", { c: "b2", d: { o: o.id } }) : btn("deal", o.state === "agreed" ? "Finish the deal" : "Negotiate", { c: "b", d: { o: o.id } }) + btn("ono", "Refuse", { c: "b2", d: { o: o.id } })}</div></li>`; }).join("")}</ul>` : `<p class="none">${k.open ? "Nobody has made an offer. Put a player up for sale and clubs that need him will call." : `No offers. Clubs can bid again when the market opens on ${dm(k.next)}.`}</p>`,
      B = sale.length ? `<ul class="deals">${sale.map(p => `<li>${face(p, 40)}<div><b>${plink(p)}</b><span>${p.tl ? "For sale" : "Can go on loan"}, worth ${money(M.value(p))}</span></div>${btn(p.tl ? "list" : "loanlist", "Take him off", { c: "b2", d: { id: p.id } })}</li>`).join("")}</ul>` : `<p class="mu">Nobody. Open a player in Squad to put him up for sale.</p>`, C = past.length ? `<ul class="deals past">${past.map(o => `<li>${face(pl(o.pid), 40)}<div><b>${plink(pl(o.pid))}</b><span>${esc(cname(o.buyer))}, ${o.dir === "in" ? money(o.fee) : "loan"}</span></div><span class="${o.st === "done" ? "gt" : "mu"}">${{ done: "Sold", rejected: "Refused", withdrawn: "They walked away", expired: "Ran out", void: "Fell through" }[o.st] || "Over"}</span></li>`).join("")}</ul>` : `<p class="mu">Nothing yet.</p>`;
    return panes("offers", [["now", "Offers received", A], ["sale", "Up for sale or loan", B], ["past", "Answered", C]], "a1");
  }
  function doneView() {
    const S = M.S, f = U.logf || "big", me = S.user.tid, r = S.tr.log.filter(x => f === "mine" ? x.t === me || x.f === me : f === "big" ? x.fee >= 1e7 : club(x.t) && club(x.t).lg === club(me).lg || x.f && club(x.f) && club(x.f).lg === club(me).lg).slice(0, 100), cl = t => t ? `<span class="cl">${crest(t, 20)}${esc(cname(t))}</span>` : "No club";
    return `<div class="chs">${[["big", "Biggest moves"], ["mine", "Your club"], ["lg", M.leagueName(club(me).lg)]].map(x => btn("logf", esc(x[1]), { c: "", d: { v: x[0] }, on: f === x[0] })).join("")}</div>${fill("log", r.length ? gtable("log", [["n", "Player", x => `${pl(x.p) ? plink(pl(x.p), x.n) : esc(x.n)}<span class="sm mu"><br>${dm(x.d)}</span>`, "l", x => x.n, 1], ["f", "From", x => cl(x.f), "l w1", x => x.f ? cname(x.f) : "", 1], ["t", "To", x => cl(x.t), "l", x => cname(x.t), 1], ["fee", "Fee", x => x.k === "loan" || x.k === "ltb" ? "Loan" : x.k === "free" || !x.fee ? "Free" : money(x.fee), "", x => x.fee || 0], ["d", "Date", x => dm(x.d), "w1 mu", x => x.d]], r, { c: "log" }) : `<p class="none">No transfers here yet.</p>`)}`;
  }

  // ---------------- a player ----------------
  const ATN = { PAC: "Pace", SHO: "Shooting", PAS: "Passing", DRI: "Dribbling", DEF: "Defending", PHY: "Strength", DIV: "Diving", HAN: "Handling", KIC: "Kicking", REF: "Reflexes", SPD: "Speed", POS: "Positioning" };
  const pc = v => Math.max(0, Math.min(100, (v - 45) / 52 * 100));
  function versus(p, c, names) { const d = names.map((n, i) => [ATN[n].toLowerCase(), p.at[i] - c.at[i]]), up = d.filter(x => x[1] >= 4).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]), dn = d.filter(x => x[1] <= -4).sort((a, b) => a[1] - b[1]).slice(0, 2).map(x => x[0]), o = p.ovr - c.ovr; return `${o > 0 ? `${o} better than ${c.n} overall` : o < 0 ? `${-o} below ${c.n} overall` : `Level with ${c.n} overall`}${up.length ? `, stronger in ${list(up)}` : ""}${dn.length ? `${up.length ? " but" : ","} weaker in ${list(dn)}` : ""}.`; }

  // ---------------- negotiations: a conversation ----------------
  const feeStep = (v, d) => { const s = v >= 5e7 ? 2.5e6 : v >= 1e7 ? 1e6 : v >= 2e6 ? 2.5e5 : v >= 5e5 ? 5e4 : 1e4; return Math.max(0, v + d * s); };
  const wageStep = (v, d) => { const s = v >= 1e5 ? 5000 : v >= 2e4 ? 1000 : v >= 5000 ? 250 : 100; return Math.max(500, v + d * s); };
  const step = (k, l, v) => `<div class="stp"><span>${l}</span><div>${btn("step", "−", { c: "", d: { k, d: -1 }, l: "Less: " + l })}<b aria-live="polite">${v}</b>${btn("step", "+", { c: "", d: { k, d: 1 }, l: "More: " + l })}</div></div>`;
  const say = (me, who, t) => `<div class="say${me ? " me" : ""}">${me ? "" : who}<p>${esc(t)}</p></div>`;
  function openBid(id) { const p = pl(id); if (!p) return; if (!p.tid) return openTerms({ free: id }); const v = askOf(p); U.talk = { kind: "bid", id, type: M.windowOpen() ? "buy" : canPre(p) ? "pre" : "buy", fee: M.roundFee(Math.min(v, Math.max(club(M.S.user.tid).tb, 0)) || v), pct: 100, buy: M.roundFee(M.value(p)), log: [] }; sheet("Offer for " + p.n, bidSheet); }
  function openTerms(o) {  // o: {oid} transfer talks, {renew: id}, {free: id}
    const of = o.oid ? offer(o.oid) : null, p = pl(of ? of.pid : o.renew || o.free); if (!p) return; const d = M.renewDemand(p, M.S.user.tid);
    const base = M.seasonOf(M.S.d) + (M.date(M.S.d).getUTCMonth() <= 5 && p.tid === M.S.user.tid ? 1 : 0), lo = o.renew ? Math.max(1, Math.min(5, p.ce - base + 2)) : 1;  // a new contract always runs longer than the one he has
    U.talk = Object.assign({ kind: "terms", id: p.id, w: d.w, lo, base, y: Math.max(lo, d.y), role: d.role, tries: of ? of.tries || 0 : 0, log: [] }, o); sheet("Talks with " + p.n, termsSheet);
  }
  function doTerms() {
    const T = U.talk, S = M.S, p = pl(T.id); let r; const of = T.oid ? offer(T.oid) : null, o = { w: T.w, y: T.y, role: T.role };
    if (T.free && !T.oid) { const b = M.userBid(T.free, "free"); if (!b.talks) { T.log.push([0, b.msg]); T.done = 1; render(); return; } T.oid = b.talks; }
    if (!(of && (of.type === "loan" || of.type === "ltb"))) T.log.push([1, `${money(T.w)} a week until June ${T.base + T.y}, ${ROLE[T.role].toLowerCase()}.`]);
    if (T.oid) { r = M.talkOffer(T.oid, o); T.tries++; } else { r = M.contractAnswer(p, S.user.tid, o, T.tries++); if (r.ok) M.signContract(p, S.user.tid, o); }
    if (r.counter) T.log.push([0, `Not enough. I'd sign for ${money(r.counter)} a week.`]); else T.log.push([0, r.ok ? (T.renew ? "Done. Happy to stay." : "Deal. See you at training.") : r.msg]);
    if (r.counter) T.w = r.counter; if (r.ok || r.end) { T.done = 1; T.ok = !!r.ok; }
    if (r.ok && !T.renew) U.mom = safe(() => bigSign(p, T.oid ? offer(T.oid) : null), null); if (U.mom) { U.sheet = null; U.talk = null; } else if (r.ok) toast(r.msg);
    saveNow(); render(!!U.mom);
  }
  function openDeal(oid) {
    const o = offer(oid); if (!o) return toast("That offer is gone.");
    if (o.dir === "out") { if (o.st === "talks") return openTerms({ oid }); if (o.st === "counter") { U.talk = { kind: "counter", oid }; return sheet("Counter-offer", counterSheet); } return toast("They have not answered yet."); }
    U.talk = { kind: "in", oid, ask: M.roundFee(Math.max((o.fee || 0) * 1.15, M.value(pl(o.pid)) * 1.05)), sell: 0, lp: Math.min(100, (o.pct || 50) + 25), log: [] }; sheet("Offer", inSheet);
  }
  // ---------------- Fixtures ----------------
  function fixturesView() { const s = U.sub.fixtures || "yours"; return ({ yours: yoursView, tables: tablesView, cups: cupsView, leaders: leadersView, history: historyView, news: newsView })[s](); }
  function yoursView() {
    const S = M.S, tid = S.user.tid, fx = S.fx.filter(f => f.h === tid || f.a === tid).sort((a, b) => a.d - b.d), nx = M.nextUserFx(); let mo = -1;
    return fill("fix", `<div class="fxs">${fx.map(f => { const o = oppOf(f, tid), m = M.date(f.d).getUTCMonth(), r = resOf(f, tid), h = m !== mo ? `<h2>${M.MONTHS_L[m]}</h2>` : ""; mo = m; const own = f.hg == null ? "" : f.h === tid ? f.hg + "–" + f.ag : f.ag + "–" + f.hg; return `${h}<button type="button" class="fx${f === nx ? " nxr" : ""}" data-a="${f.hg == null ? "scout" : "rep"}" data-id="${f.hg == null ? o : f.i}"><time>${wd(f.d)} ${M.date(f.d).getUTCDate()}</time>${crest(o, 28)}<b>${esc(cname(o))}<span>${esc(stage(f))}</span></b><span class="ha">${f.neutral ? "Neutral" : f.h === tid ? "Home" : "Away"}</span><span class="rs">${r ? `${own}${f.pens ? " p" : ""} <i class="${r}">${r}</i>` : ""}</span></button>`; }).join("")}</div>`, "", "fixp");
  }
  function zone(code, pos, n) {
    const S = M.S, L = S.leagues[code]; if (L && !L.teams.some(t => L.tbl[t][0])) return ""; if (!L) return pos <= 8 ? "z1" : pos <= 24 ? "z2" : "";
    const sl = M.EURO_SLOTS[L.cc], pr = M.PROMO.filter(x => x.top === code)[0], ps = M.PROMO.filter(x => x.sec === code)[0];
    if (L.tier === 1 && sl) { if (pos <= sl[0]) return "z1"; if (pos <= sl[0] + sl[1] + sl[2]) return "z2"; } if (pr && pos > n - pr.down) return "z4"; if (ps && pos <= ps.up) return "z1"; return ps && pos <= ps.up + 4 ? "z2" : "";
  }
  function tablesView() {
    const S = M.S, cur = U.tbl || club(S.user.tid).lg, L = S.leagues[cur], rows = L ? M.leagueTable(cur) : S.comps[cur] ? M.euroTable(cur) : [], T = (L || S.comps[cur] || {}).tbl || {}, eu = ["ucl", "uel", "uecl"].filter(k => S.comps[k]);
    const mode = L && U.tmode === "money" ? "money" : "pts", prize = L ? M.prizeTable(cur) : [], mine = prize.filter(x => M.isUser(x.tid))[0], up = mine && mine.pos > 1 ? prize[mine.pos - 2] : null, sh = L ? M.shares(cur).map(x => Math.round(x * 100)) : [], cl = x => `<span class="cl">${crest(x.t, 22)}${clink(x.t)}</span>`, gd = x => x.r[4] - x.r[5];
    const cols = [["pos", "#", x => x.i + 1, "", x => -x.i, 1], ["n", "Club", cl, "l", x => cname(x.t), 1], ["p", "P", x => x.r[0], "", x => x.r[0]], ["w", "W", x => x.r[1], "w1", x => x.r[1]], ["d", "D", x => x.r[2], "w1", x => x.r[2]], ["l", "L", x => x.r[3], "w1", x => x.r[3]], ["g", "Goals", x => `${x.r[4]}–${x.r[5]}`, "w2", x => x.r[4]], ["gd", "+/−", x => gd(x) > 0 ? "+" + gd(x) : gd(x), "", gd], ["pts", "Points", x => `<b>${x.r[6]}</b>`, "", x => x.r[6]], ["f", "Form", x => formDots(x.r[7]), "w2 l"]];
    const mcols = [cols[0], cols[1], ["pts", "Points", x => x.r[6], "w1", x => x.r[6]], ["tv", "Television", x => money(prize[x.i].tv), "w1"], ["pl", "For the place", x => money(prize[x.i].place), "", x => prize[x.i].place], ["am", "Together", x => `<b>${money(prize[x.i].amount)}</b>`, "", x => prize[x.i].amount]];
    const key = !L ? [["z1", "Round of 16"], ["z2", "Play-offs"]] : L.tier === 1 ? [["z1", "Champions League"], ["z2", "Other European places"]].concat(M.PROMO.some(x => x.top === cur) ? [["z4", "Relegation"]] : []) : [["z1", "Promoted"], ["z2", "Play-offs"]];
    return `<div class="hd2"><label class="f row"><span>Competition</span><select data-k="tbl">${Object.keys(S.leagues).concat(eu).map(k => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(comp(k))}</option>`).join("")}</select></label><p class="keys">${key.map(k => `<span class="${k[0]}">${k[1]}</span>`).join("")}</p></div>${L ? seg("tmode", [["pts", "Results"], ["money", "What each place is worth"]], mode, {}, "Show") : ""}${fill("tbl-" + cur, gtable(mode === "money" ? "prize" : "tbl", mode === "money" ? mcols : cols, rows.map((t, i) => ({ t, i, r: T[t] })), { c: "full", sort: "pos", row: x => ` class="${M.isUser(x.t) ? "me " : ""}${zone(cur, x.i + 1, rows.length)}"` }) + (mode === "money" ? `<p class="mu">In this league ${sh[0]}% of the money is shared equally${sh[2] ? `, ${sh[1]}% goes by final place and ${sh[2]}% to the clubs with the biggest following` : ` and ${sh[1]}% goes by final place`}.${up ? ` One place higher would be worth ${money(up.place - mine.place)} more to you.` : ""}</p>` : ""))}`;
  }
  function cupsView() {
    const S = M.S, keys = Object.keys(S.comps).filter(k => S.comps[k].kind !== "league"), me = S.user.tid, mine = keys.filter(k => (S.comps[k].teams || []).includes(me)), cur = U.cup && S.comps[U.cup] ? U.cup : mine[0] || keys[0], c = S.comps[cur]; if (!c) return `<p class="none">No cups this season yet.</p>`;
    const by = {}, ord = ["First round", "Round of 64", "Round of 32", "Knockout play-offs", "Round of 16", "Quarter-finals", "Semi-finals", "Final"]; Object.keys(c.ties || {}).forEach(k => { const t = c.ties[k]; (by[t.rd] = by[t.rd] || []).push(t); });
    const sc = t => t.fx.map(M.fxById).filter(Boolean).map(f => f.hg == null ? dm(f.d) : (f.h === t.a ? f.hg + "–" + f.ag : f.ag + "–" + f.hg) + (f.pens ? " p" : "")).join(", ");
    return `<div class="hd2"><label class="f row"><span>Cup</span><select data-k="cup">${mine.concat(keys.filter(k => !mine.includes(k))).map(k => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(comp(k))}${mine.includes(k) ? " (you)" : ""}</option>`).join("")}</select></label></div>${fill("cup", `${c.winner ? `<p class="lead">${crest(c.winner, 32)} <b>${esc(cname(c.winner))}</b> won it.</p>` : c.kind === "euro" && c.stage === "lp" ? `<p class="none">The league phase is still being played. ${btn("eut", "See the table", { c: "ln", d: { v: cur } })}</p>` : ""}${Object.keys(by).sort((a, b) => ord.indexOf(b) - ord.indexOf(a)).map(rd => `<section><h2>${esc(rd)}</h2><div class="ties">${by[rd].sort((a, b) => (b.a === me || b.b === me) - (a.a === me || a.b === me)).map(t => `<div class="tie${t.a === me || t.b === me ? " me" : ""}"><span class="${t.w === t.a ? "w" : ""}">${crest(t.a, 22)}${esc(cname(t.a))}</span><em>${sc(t)}</em><span class="${t.w === t.b ? "w" : ""}">${crest(t.b, 22)}${esc(cname(t.b))}</span></div>`).join("")}</div></section>`).join("")}`)}`;
  }
  function leadersView() {
    const S = M.S, lg = U.stlg || club(S.user.tid).lg, ps = Object.keys(S.p).map(pl).filter(p => p.tid && club(p.tid) && club(p.tid).lg === lg && p.st.ap > 0), need = Math.max(1, ...ps.map(p => p.st.ap)) * 0.4;
    const top = (k, l, f, a) => [k, l, `<ol class="lead10">${a.sort((x, y) => f(y) - f(x) || x.st.ap - y.st.ap).slice(0, 20).map((p, i) => `<li${M.isUser(p.tid) ? ' class="me"' : ""}><em>${i + 1}</em>${face(p, 34)}<span class="nm">${plink(p, short(p.n))}<span>${esc(cname(p.tid))}</span></span><b>${k === "avg" ? f(p).toFixed(2) : f(p)}</b></li>`).join("")}</ol>`];
    return `<div class="hd2"><label class="f row"><span>League</span><select data-k="stlg">${Object.keys(S.leagues).map(k => `<option value="${k}"${k === lg ? " selected" : ""}>${esc(S.leagues[k].name)}</option>`).join("")}</select></label><p class="mu">All competitions. Average counts players with at least 40% of the matches.</p></div>${ps.length ? panes("lead", [top("g", "Goals", p => p.st.g, ps.slice()), top("a", "Assists", p => p.st.a, ps.slice()), top("avg", "Average rating", p => p.st.rt / p.st.ap, ps.filter(p => p.st.ap >= need)), top("cs", "Clean sheets", p => p.st.cs, ps.filter(p => p.pos === "GK"))]) : fill("lead0", `<p class="none">No matches have been played in ${esc(M.the(M.leagueName(lg)))} yet. The leagues start in August.</p>`)}`;
  }
  // ---------------- History: who won every competition, the real past first and then this career ----------------
  let HI = null, hiOn = 0;
  function loadHistory() {  // fetched when somebody opens the screen or a club; no half list is ever shown
    if (HI || hiOn) return; hiOn = 1;
    fetch("data/mgr/history.json").then(r => { if (!r.ok) throw 0; return r.json(); }).then(h => { HI = h; hiOn = 0; if (U.sheet || (U.tab === "fixtures" && U.sub.fixtures === "history")) render(); }).catch(() => { hiOn = 2; setTimeout(() => { hiOn = 0; }, 20000); if (U.tab === "fixtures" && U.sub.fixtures === "history") render(); });
  }
  const slab = x => x[8] || M.slabel(x[0]);
  function histOf(key) {  // {rows: [season, champion, points, runner-up, points, final score, scorers, old name, season as written or "", career index or null], titles: [[club, all, in this career]..], since}
    const S = M.S, H = HI && HI.comps[key], n = {}, me = {}, rows = [];
    S.hist.seasons.forEach((x, i) => {
      const L = x.lg[key], c = L ? [L.ch, L.ru] : (x.cup || {})[key] || (x.eu || {})[key]; if (!c || !c[0]) return;
      const pt = t => { const q = L && L.tab.filter(y => y[0] === t)[0]; return q ? q[7] : null; };
      rows.unshift([x.y, c[0], pt(c[0]), c[1] || "", pt(c[1]), "", L && L.ts ? [[L.ts[1], L.ts[2], L.ts[3], L.ts[0]]] : [], "", "", i]); me[c[0]] = (me[c[0]] || 0) + 1;
    });
    if (H) H.rows.forEach(x => { if (x[0] < 2026) rows.push(x.concat([null])); });
    ((H || {}).titles || []).forEach(x => { n[x[0]] = x[1]; }); Object.keys(me).forEach(t => { n[t] = (n[t] || 0) + me[t]; });
    const last = {}, ll = {}; rows.forEach(x => { if (last[x[1]] == null) { last[x[1]] = x[0]; ll[x[1]] = slab(x); } });
    return { rows, last, ll, since: rows.length ? slab(rows[rows.length - 1]) : null, titles: Object.keys(n).map(t => [t, n[t], me[t] || 0]).sort((a, b) => b[1] - a[1] || (last[b[0]] || 0) - (last[a[0]] || 0)) };
  }
  const hname = t => club(t) ? cname(t) : HI && HI.clubs[t] ? HI.clubs[t][0] : W.clubs[t] ? W.clubs[t][0] : "";
  const hcrest = (t, s) => { if (club(t) || W.clubs[t]) return crest(t, s); const c = HI && HI.clubs[t]; return c && c[1] ? `<img class="cr" src="crests/${esc(t)}.png" alt="" width="${s}" height="${s}" decoding="async">` : `<svg class="cr" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4l9-2 9 2v8c0 5-4 8-9 10-5-2-9-5-9-10z" fill="#d9d1e8"/><text x="12" y="15" text-anchor="middle" font-size="9" font-weight="700" fill="#4b3f68">${esc((c ? c[0] : "?").replace(/^(K\.|FC|CO|SC|UE|CP|AFC|Royal)\s*/i, "")[0] || "?")}</text></svg>`; };
  const hclub = (t, sub, w) => t ? `<span class="cl">${hcrest(t, 22)}<span class="nm">${club(t) ? btn("club", esc(hname(t)), { c: "ln", d: { id: t } }) : `<b class="${w ? "" : "no"}">${esc(hname(t))}</b>`}${sub ? `<span>${sub}</span>` : ""}</span></span>` : "";
  function historyView() {
    const v = ["best", "won", "papers"].includes(U.hv) ? U.hv : "best", tabs = seg("hv", [["best", "Top 10"], ["won", "Winners"], ["papers", "Season papers"]], v, {}, "Show");
    return v === "won" ? winnersView(tabs) : v === "papers" ? papersView(tabs) : bestView(tabs);
  }
  // ---------------- Top 10: nine lists, one at a time, the best man first ----------------
  const TEN = [["g", "Goals", "Goals", "goal"], ["a", "Assists", "Assists", "assist"], ["ap", "Most games", "Games", "match", "matches"], ["avg", "Best rating", "Rating"], ["ovr", "Best overall", "Overall"], ["gk", "Goalkeepers", "Keepers"], ["df", "Defenders", "Defence"], ["md", "Midfielders", "Midfield"], ["fw", "Strikers", "Strikers"]];
  const tenV = (k, x) => k === "g" ? x.g : k === "a" ? x.a : k === "ap" ? x.ap : k === "ovr" ? x.ovr : x.avg.toFixed(2);
  const tman = x => pl(x.id) || { id: x.id, n: x.n, pos: x.pos || "ST", tid: x.tid, ph: 1, flag: x.flag };  // somebody who has left the game keeps his face and his name
  const tname = (x, t) => pl(x.id) ? plink(pl(x.id), t || x.n) : `<b class="pl0">${esc(t || x.n)}</b>`;
  function bestView(tabs) {
    const S = M.S, all = U.t10s === "all", T = M.allTime(!all), k = TEN.some(x => x[0] === U.t10) ? U.t10 : "g", D = TEN.filter(x => x[0] === k)[0], L = T[k], one = L[0], rated = ["avg", "gk", "df", "md", "fw"].includes(k);
    const line = x => { const a = [plural(x.ap, "match", "matches")]; if (k !== "g" && k !== "gk" && x.g) a.push(plural(x.g, "goal")); if (k !== "a" && k !== "gk" && x.a) a.push(plural(x.a, "assist")); if (k === "gk" && !S.hist.csy) a.push(plural(x.cs, "clean sheet")); return a.join(", "); };
    const head = `<div class="hd2 h3x">${tabs}${seg("t10s", [["me", "Your players"], ["all", "Everybody"]], all ? "all" : "me", {}, "Whose numbers")}</div>`;
    const menu = `<nav class="t10n" aria-label="Lists">${TEN.map(x => { const a = T[x[0]][0]; return `<button type="button" data-a="t10" data-v="${x[0]}" aria-pressed="${x[0] === k}"><span>${phone() ? x[2] : x[1]}</span>${a && !phone() ? `<em>${esc(short(a.n))}</em><b>${tenV(x[0], a)}</b>` : ""}</button>`; }).join("")}</nav>`;
    const foot = [rated ? `Average match rating, from ${T.need} matches${all ? " in the five big leagues' clubs" : ""}.` : "", k === "ovr" ? `The highest overall ${all ? "in this career" : "they reached under you"}.` : ""].filter(Boolean).join(" ");
    const none = `<p class="none">${T.n ? (rated ? `Ratings count from ${T.need} matches. Nobody is there yet.` : "Nobody yet. Play a few matches.") : "This fills up from the first match."}</p>`;
    const body = !one ? none : `<div class="t10b"><div class="t10a" style="${kv(club(one.tid) ? kitOf(one.tid) : { f: PURPLE, s: "#c3b2ff", t: "#fff" })}">${one.tid ? `<span class="mbg" aria-hidden="true">${hcrest(one.tid, 200)}</span>` : ""}${portrait(tman(one))}<div><h3>${tname(one)}</h3><p>${one.tid ? hcrest(one.tid, 20) + esc(hname(one.tid)) : ""}</p><p>${line(one)}</p></div><strong>${tenV(k, one)}<small>${D[3] ? (tenV(k, one) === 1 ? D[3] : D[4] || D[3] + "s") : k === "ovr" ? "overall" : "average"}</small></strong></div><ol class="t10l" start="2">${L.slice(1).map((x, i) => `<li${!all && pl(x.id) && M.isUser(pl(x.id).tid) || all && M.isUser(x.tid) ? ' class="me"' : ""}><em>${i + 2}</em>${face(tman(x), 34)}<span class="nm">${tname(x)}<span>${x.tid ? hcrest(x.tid, 15) + esc(hname(x.tid)) + ", " : ""}${line(x)}</span></span><b>${tenV(k, x)}</b></li>`).join("")}</ol></div>`;
    return head + `<div class="t10">${menu}<section class="pn on t10p"><div class="pb" data-sc="t10-${k}">${body}${foot || one ? `<p class="mu t10f">${foot} ${all ? "Everything since July 2026, in every competition." : "Everything your players did in your matches."}</p>` : ""}</div></section></div>`;
  }
  // ---------------- Winners: choose a competition, read down the years ----------------
  function winnersView(tabs) {
    loadHistory(); const S = M.S, me = S.user.tid, mylg = club(me).lg, cc = (S.leagues[mylg] || {}).cc, lgs = Object.keys(S.leagues), eu = ["ucl", "uel", "uecl"], cups = Object.keys(M.CUP_NAMES).map(c => c + ".cup"), all = lgs.concat(eu, cups), cur = all.includes(U.hcomp) ? U.hcomp : mylg;
    const h = histOf(cur), lg = !!S.leagues[cur], opt = l => l.map(k => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(comp(k))}</option>`).join("");
    const groups = [["Yours", [mylg, cups.includes(cc + ".cup") ? cc + ".cup" : ""].filter(Boolean)], ["Europe", eu], ["Leagues", lgs.filter(k => k !== mylg)], ["Cups", cups.filter(k => k !== cc + ".cup")]];
    const head = `<div class="hd2 h3x">${tabs}<label class="f row wsel"><span>Competition</span><select data-k="hcomp">${groups.map(g => `<optgroup label="${g[0]}">${opt(g[1])}</optgroup>`).join("")}</select></label></div>`;
    if (!HI) return head + fill("hist0", `<p class="none">${hiOn === 2 ? "The list of winners could not be loaded. Check your connection and open this page again." : "Getting the winners…"}</p>`);
    const side = `<nav class="wcs" data-sc="wcs" aria-label="Competitions">${groups.map(g => `<h4>${g[0]}</h4>${g[1].map(k => { const t = histOf(k).rows[0]; return `<button type="button" data-a="hcset" data-v="${k}" aria-pressed="${k === cur}">${t ? hcrest(t[1], 26) : "<i></i>"}<span>${esc(comp(k))}<em>${t ? esc(hname(t[1])) : "No winner yet"}</em></span></button>`; }).join("")}`).join("")}</nav>`;
    const how = x => { if (!x[3]) return ""; const d = lg && x[2] != null && x[4] != null ? x[2] - x[4] : null; return `${lg ? (d > 0 ? `${plural(d, "point")} ahead of` : "Ahead of") : `Beat`} ${hcrest(x[3], 18)}<span>${esc(hname(x[3]))}</span>${!lg && x[5] ? ` <b>${x[5]}</b>` : ""}`; }, cnt = {}, nth = {};
    h.rows.slice().reverse().forEach((x, i) => { cnt[x[1]] = (cnt[x[1]] || 0) + 1; nth[h.rows.length - 1 - i] = cnt[x[1]]; });
    const tot = {}; h.titles.forEach(t => { tot[t[0]] = t[1]; });
    const row = (x, i) => { const n = (tot[x[1]] || 0) - (cnt[x[1]] || 0) + nth[i], open = x[9] != null && lg; return `<li class="${x[1] === me ? "me" : ""}"><time>${slab(x)}</time>${hcrest(x[1], 40)}<div><b>${club(x[1]) ? btn("club", esc(hname(x[1])), { c: "ln", d: { id: x[1] } }) : esc(hname(x[1]))}</b><p>${how(x)}</p></div><span>${n > 0 ? `${M.ord(n)} title` : ""}${open ? btn("hseason", "Final table", { c: "ln", d: { i: x[9], v: cur } }) : ""}</span></li>`; };
    const mine = h.rows.map((x, i) => [x, i]).filter(x => x[0][9] != null), past = h.rows.map((x, i) => [x, i]).filter(x => x[0][9] == null), ol = l => `<ol class="wins">${l.map(x => row(x[0], x[1])).join("")}</ol>`;
    const list = `${mine.length ? `<h3 class="wh3">In your career</h3>${ol(mine)}` : ""}${past.length ? `${mine.length ? '<h3 class="wh3">Before your career</h3>' : ""}${ol(past)}` : mine.length ? "" : `<p class="none">The first winner of the ${esc(comp(cur))} is added here at the end of this season.</p>`}`;
    const roll = `<ol class="roll">${h.titles.map(x => `<li${x[0] === me ? ' class="me"' : ""}>${hcrest(x[0], 28)}<span class="nm">${club(x[0]) ? btn("club", esc(hname(x[0])), { c: "ln", d: { id: x[0] } }) : `<b>${esc(hname(x[0]))}</b>`}${h.last[x[0]] != null || x[2] ? `<span>${h.last[x[0]] != null ? "Last in " + h.ll[x[0]] : ""}</span>` : ""}</span><b class="ct">${x[1]}</b></li>`).join("")}</ol>`;
    return head + `<div class="wgrid">${side}${panes("hist", [["rows", esc(comp(cur)), list, "", "Winners"], h.titles.length ? ["roll", "Most titles", roll] : null], "pw")}</div>`;
  }
  // ---------------- the season on paper: every player, this season and his whole career ----------------
  let BF = null, bfOn = 0;
  function loadBefore() {  // what they did before this career began; fetched once, never saved
    if (BF || bfOn) return; bfOn = 1; const again = () => { if (U.sheet || U.review || U.screen === "game" && ["team", "fixtures"].includes(U.tab) && !U.live) render(); };
    fetch("data/mgr/before.json").then(r => { if (!r.ok) throw 0; return r.json(); }).then(b => { BF = b; bfOn = 0; again(); }).catch(() => { bfOn = 2; setTimeout(() => { bfOn = 0; }, 20000); });
  }
  const before = id => ((BF && BF.p[id]) || []).reduce((s, x) => [s[0] + x[2], s[1] + x[3], s[2] + x[4]], [0, 0, 0]);
  const bname = t => club(t) || W.clubs[t] ? hname(t) : BF && BF.clubs[t] ? BF.clubs[t][0] : hname(t), bcrest = (t, s) => club(t) || W.clubs[t] ? crest(t, s) : BF && BF.clubs[t] && BF.clubs[t][1] ? `<img class="cr" src="crests/${esc(t)}.png" alt="" width="${s}" height="${s}" decoding="async">` : hcrest(t, s);
  function paperBody(y, tid, men, part) {
    loadBefore(); const S = M.S, ph = phone(), in_ = men.filter(r => !r[12] && r[3]), out = men.filter(r => r[12]), sat = men.filter(r => !r[12] && !r[3] && !r[13]), T = r => { const b = before(r[0]); return [r[9] + b[0], r[10] + b[1], r[11] + b[2]]; }, mx = i => in_.reduce((m, r) => Math.max(m, r[i] == null ? 0 : r[i]), 0), m = [0, 0, 0, mx(3), mx(4), mx(5), mx(6)], need = Math.max(3, m[3] * 0.4), ma = in_.filter(r => r[3] >= need).reduce((a, r) => Math.max(a, r[7]), 0);
    const v = (r, i) => r[i] == null ? "–" : r[i] ? (r[i] === m[i] ? `<b class="top">${r[i]}</b>` : r[i]) : '<i class="z">0</i>', csOk = r => M.lineOf(r[2]) <= 1, man = r => pl(r[0]) || { id: r[0], n: r[1], pos: r[2], tid, ph: 1 };
    const C = [["pos", "Pos", r => r[2], "ps", r => -M.POS.indexOf(r[2])], ["n", "Player", r => `<span class="wh">${face(man(r), ph ? 28 : 30)}<span class="nm">${pl(r[0]) ? btn("player", esc(ph ? short(r[1]) : r[1]), { c: "ln", d: { id: r[0] } }) : esc(ph ? short(r[1]) : r[1])}${r[12] ? `<span>${esc(cname(r[12]))}</span>` : r[13] ? "<span>Left during the season</span>" : ""}</span></span>`, "l", r => r[1], 1], ["ap", ph ? "P" : "Games", r => v(r, 3), "", r => r[3]], ["g", ph ? "G" : "Goals", r => v(r, 4), "", r => r[4]], ["a", ph ? "A" : "Assists", r => v(r, 5), "", r => r[5]], ph ? null : ["cs", "Clean sheets", r => csOk(r) ? v(r, 6) : "", "", r => csOk(r) ? r[6] || 0 : -1], ["avg", ph ? "Avg" : "Rating", r => r[7] == null ? "–" : r[3] >= need && r[7] === ma ? `<b class="top">${r[7].toFixed(2)}</b>` : r[7].toFixed(2), "", r => r[7] || 0],
      ["tp", ph ? "P" : "Career games", r => T(r)[0], "c0", r => T(r)[0]], ["tg", ph ? "G" : "Career goals", r => T(r)[1], "c1", r => T(r)[1]], ["ta", ph ? "A" : "Career assists", r => T(r)[2], "c1", r => T(r)[2]]].filter(Boolean);
    const grp = `<div class="sph" aria-hidden="true"><span></span><b>This season</b><b>Whole career</b></div>`, tb = (id, l) => gtable(id, C, l, { c: "pl spt" });
    return `${grp}${tb("sp" + y, in_)}${out.length ? `<h3>Out on loan</h3>${tb("so" + y, out)}` : ""}${sat.length ? `<p class="spn"><b>Did not play:</b> ${list(sat.map(r => esc(r[1])))}.</p>` : ""}<p class="spn">${BF ? "Whole career counts league, cup and European matches since 2010, as far as our data goes, plus everything in this career. National teams are not included." : bfOn === 2 ? "The matches from before this career could not be loaded, so whole career only counts this one." : "Getting the matches from before this career…"}${part ? " This season was played before the game kept papers, so anybody who has retired since is missing." : ""}</p>`;
  }
  const paperMen = i => { const S = M.S; if (i === "now") return { y: S.y, tid: S.user.tid, men: M.seasonMen(S.y, S.user.tid) }; const H = S.hist.seasons[i], u = H && H.user; return u && u.men ? { y: H.y, tid: u.tid, men: u.men, part: u.part, u, H } : null; };
  function paperPage(i, foot) {
    const P = paperMen(i); if (!P) return ""; const u = P.u, w = u && P.H.lg[u.lg] ? P.H.lg[u.lg].tab.filter(r => r[0] === u.tid)[0] : null, tr = u ? M.S.mgr.trophies.filter(t => t[0] === P.y && t[2] === P.tid) : [];
    return `<div class="fold spf" style="--n:1"><div class="pg2 sp"><header>${crest(P.tid, 46)}<div><h2>${esc(cname(P.tid))} ${M.slabel(P.y)}</h2><p>${u ? `${cap(M.ord(u.pos))} in ${esc(M.the(M.leagueName(u.lg)))}${w ? `, ${plural(w[7], "point")}` : ""}${tr.length ? `. Won: ${esc(list(tr.map(t => compAny(t[1]))))}` : ""}` : "The season so far"}</p></div></header><div class="spb" data-sc="sp${i}">${paperBody(P.y, P.tid, P.men, P.part)}</div>${foot || ""}</div></div>`;
  }
  function papersView(tabs) {
    const S = M.S, L = S.hist.seasons.map((h, i) => i).filter(i => S.hist.seasons[i].user && S.hist.seasons[i].user.men).reverse(), now = !S.hist.seasons.some(h => h.y === S.y), ks = (now ? ["now"] : []).concat(L), cur = ks.some(k => String(k) === String(U.spi)) ? (U.spi === "now" ? "now" : +U.spi) : ks[0];
    const lab = k => k === "now" ? M.slabel(S.y) + ", so far" : `${M.slabel(S.hist.seasons[k].y)}, ${cname(S.hist.seasons[k].user.tid)}`;
    return `<div class="hd2 h3x">${tabs}<label class="f row"><span>Season</span><select data-k="spi">${ks.map(k => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(lab(k))}</option>`).join("")}</select></label></div>${paperPage(cur)}`;
  }
  function hseasonSheet(i, k) {  // the final table of a season from this career
    const x = M.S.hist.seasons[i], L = x && x.lg[k]; if (!L) return "<p>Not found.</p>"; const P = (l, a, n) => a ? `<div class="ar"><span>${l}</span><b>${esc(a[1])}${n ? ", " + n : ""}</b></div>` : "";
    return `<h2>${esc(comp(k))} ${M.slabel(x.y)}</h2>${P("Top scorer", L.ts, L.ts && plural(L.ts[3], "goal"))}${P("Player of the season", L.po)}${P("Best young player", L.yp)}<div class="twr"><table class="tb full"><thead><tr><th>#</th><th class="l">Club</th><th>P</th><th class="w1">W</th><th class="w1">D</th><th class="w1">L</th><th>Goals</th><th>Points</th></tr></thead><tbody>${L.tab.map((q, j) => `<tr${M.isUser(q[0]) ? ' class="me"' : ""}><td>${j + 1}</td><td class="l"><span class="cl">${crest(q[0], 22)}${esc(cname(q[0]))}</span></td><td>${q[1]}</td><td class="w1">${q[2]}</td><td class="w1">${q[3]}</td><td class="w1">${q[4]}</td><td>${q[5]}–${q[6]}</td><td><b>${q[7]}</b></td></tr>`).join("")}</tbody></table></div>`;
  }
  function honours(tid) {  // a club's titles, real ones and those won in this career
    loadHistory(); if (!HI) return ""; const l = [];
    Object.keys(HI.comps).concat(Object.keys(M.CUP_NAMES).map(c => c + ".cup")).filter((k, i, a) => a.indexOf(k) === i).forEach(k => { const h = histOf(k), t = h.titles.filter(x => x[0] === tid)[0]; if (t) l.push([k, t[1], h.ll[tid]]); });
    const rank = k => k === "ucl" ? 0 : M.S.leagues[k] ? M.S.leagues[k].tier : k === "uel" ? 3 : k === "uecl" ? 5 : 4; l.sort((a, b) => rank(a[0]) - rank(b[0]));
    return l.length ? `<ul class="hon">${l.map(x => `<li><b>${x[1]}</b><span>${esc(comp(x[0]))}<small>last in ${x[2]}</small></span></li>`).join("")}</ul>` : "";
  }
  // ---------------- Club ----------------
  function clubView() { const s = U.sub.club || "board"; return ({ board: boardView, messages: mailView, academy: acadView, career: careerView })[s](); }
  const confWord = v => v >= 75 ? "The board is delighted with you." : v >= 55 ? "The board is happy with you." : v >= 38 ? "The board is watching you closely." : v >= 20 ? "The board is losing patience." : "Your job is in danger.";
  function boardView() {
    const S = M.S, c = club(S.user.tid), f = c.fin, bill = M.wageBill(c.id), v = S.mgr.conf, r = (l, x, n) => `<tr><td class="l">${l}</td><td class="${n || !x ? "" : "gt"}">${x ? (n ? "−" : "+") : ""}${money(x || 0)}</td></tr>`;
    return panes("board", [["conf", "Board", `<p class="lead">${confWord(v)}</p><div class="meter" role="img" aria-label="Board confidence ${v} of 100"><i class="${tone(v, 55, 30)}" style="width:${v}%"></i><u style="left:${M.SACK_AT}%"></u></div><p class="mu">Confidence ${v} of 100. You are only sacked when it stays below 35 for two months and then falls under the mark.</p>${S.mgr.why && S.mgr.why.length ? `<h3>Why</h3><ul class="pts">${S.mgr.why.map(x => `<li>${esc(cap(x))}</li>`).join("")}</ul>` : ""}${moodBox()}<h3>What they asked for in ${M.slabel(S.y)}</h3><ul class="aims">${S.obj.list.slice().sort((a, b) => b.w - a.w).map(o => { const x = M.objStatus(o); return `<li><b>${esc(o.t)}</b><span class="${x[0] >= 0.8 ? "gt" : x[0] >= 0.45 ? "yt" : "rt"}">${esc(x[1])}</span></li>`; }).join("")}</ul>`], ["money", "Money", `<dl class="facts"><div><dt>In the bank</dt><dd>${money(c.bal)}</dd></div><div><dt>For transfers</dt><dd>${money(c.tb)}</dd></div><div><dt>Wages a week</dt><dd>${money(bill)} of ${money(c.wb)}</dd></div></dl><p class="acts">${btn("mvopen", "Move money", { c: "b2" })}${btn("pays", "Money by league", { c: "b2" })}${btn("savenow", "Save now", { c: "b2" })}${btn("tostart", "All careers", { c: "tx" })}</p>`], ["now", "This season so far", `<table class="tb"><tbody>${r("Television and league", f.tv)}${r("Tickets", f.gate)}${r("Prize money", f.prize)}${r("Sponsors", f.spon)}${r("Players sold", f.tin)}${r("Wages", f.wages, 1)}${r("Staff, stadium and academy", f.run, 1)}${r("Players bought", f.tout, 1)}</tbody></table>`]]);
  }
  function openPays() {  // money by league: what clubs win for their final place, and what they pay their players
    sheet("Money by league", () => {
      const S = M.S, my = club(S.user.tid).lg, md = U.pmode === "wage" ? "wage" : "prize", eur = x => x >= 1e6 ? `€${(x / 1e6).toFixed(1).replace(".0", "")}M` : `€${Math.round(x / 1e4) * 10}K`, ks = Object.keys(S.leagues), head = `<div class="wh1"><h2 class="an">Money by league</h2></div>${seg("pmode", [["prize", "Prize money"], ["wage", "Wages"]], md, {}, "Show")}`;
      if (md === "prize") {
        const L = ks.map(k => { const n = S.leagues[k].teams.length, v = i => M.placeMoney(k, i, n); return { k, n: S.leagues[k].name, a: v(1), b: v(5), c: v(Math.round(n / 2)), d: v(n) }; }).sort((a, b) => b.a - a.a);
        return `${head}<p class="pnt">What a club wins for its final place, on top of television. Tap a league to see every place.</p><table class="tb przs"><thead><tr><th class="l">League</th><th>1st</th><th>5th</th><th class="w1">Halfway</th><th>Last</th></tr></thead><tbody>${L.map(x => `<tr class="${x.k === my ? "me" : ""}"><td class="l">${btn("prizeof", esc(x.n), { c: "tx", d: { k: x.k } })}</td><td><b>${eur(x.a)}</b></td><td>${eur(x.b)}</td><td class="w1">${eur(x.c)}</td><td>${eur(x.d)}</td></tr>`).join("")}</tbody></table>`;
      }
      const L = ks.map(k => {
        const T = S.leagues[k].teams.map(club).filter(Boolean), P = [].concat(...T.map(c => c.sq)).map(pl).filter(Boolean), top = P.reduce((a, p) => !a || p.w > a.w ? p : a, null), sum = P.reduce((a, p) => a + p.w, 0);
        return { k, n: S.leagues[k].name, av: P.length ? sum / P.length : 0, top };
      }).sort((a, b) => b.av - a.av), mx = L[0].av || 1;
      return `${head}<p class="pnt">Average pay a week. A league that pays more attracts players more easily.</p><ul class="pays">${L.map(x => `<li class="${x.k === my ? "me" : ""}"><b>${esc(x.n)}</b><i><u style="width:${Math.max(2, x.av / mx * 100).toFixed(1)}%"></u></i><span>${x.av < 1e4 ? `€${(x.av / 1e3).toFixed(1)}K` : money(M.roundWage(x.av))}</span><small>${x.top ? `Best paid: ${plink(x.top, short(x.top.n))}, ${money(x.top.w)}` : ""}</small></li>`).join("")}</ul>`;
    });
  }
  function mailView() { const l = M.S.inbox.slice(0, 80); return fill("mails", l.length ? `<ul class="mails">${l.map(m => `<li><button type="button" class="${m.r ? "" : "new"}" data-a="mail" data-id="${m.i}"><span>${esc(m.f)}</span><b>${esc(m.s)}</b><time>${dm(m.d)}</time>${mailLive(m) ? "<i>Needs an answer</i>" : ""}</button></li>`).join("")}</ul>` : `<p class="none">No messages.</p>`); }
  function openMail(i) {
    const m = M.S.inbox.filter(x => x.i === i)[0]; if (!m) return; m.r = 1; const a = m.act;
    if (mailLive(m) && a.k !== "job") return openDeal(a.o);
    sheet(m.s, () => `<h2>${esc(m.s)}</h2><p class="mu">${esc(m.f)}, ${M.fmtDate(m.d, true)}</p><p class="lead">${esc(m.b)}</p>${a && a.k === "job" && mailLive(m) ? jobFacts(a.t) + (U.arm === "job" + a.t ? btn("takejob", `Leave ${esc(cname(M.S.user.tid))} for ${esc(cname(a.t))}`, { d: { id: a.t } }) : btn("arm", "Take the job", { d: { v: "job" + a.t } })) : a && a.k === "player" && pl(a.p) ? btn("player", "See the player", { d: { id: a.p } }) : a && (a.o || a.k === "job") ? `<p class="mu">This has been settled or has run out.</p>` : ""}`);
  }
  const jobFacts = t => { const c = club(t), L = M.S.leagues[c.lg]; return `<div class="jobhead">${crest(t, 76)}<div><p>${esc(L ? L.name : c.cty)}${L && played(t) ? ", " + M.ord(posOf(t)) + " now" : ""}. Best eleven ${Math.round(M.clubLevel(t))}. ${money(c.tb)} for transfers.</p></div></div>`; };
  const REG = [["gb-eng", "England"], ["es", "Spain"], ["de", "Germany"], ["it", "Italy"], ["fr", "France"], ["pt", "Portugal"], ["nl", "Netherlands"], ["be", "Belgium"], ["tr", "Turkey"], ["cz", "Czechia"], ["br", "Brazil"], ["ar", "Argentina"]];
  function acadView() {
    const Y = M.S.youth, rows = (ids, act, l) => `<ul class="deals">${ids.map(pl).filter(Boolean).map(p => `<li>${face(p, 40)}<div><b>${plink(p)}</b><span>${cap(POSN[p.pos])}, ${M.age(p)} ${flag(p.flag)}</span></div><span>${ratep(p)} could be ${Math.max(p.ovr, p.pot - 3)}–${Math.min(95, p.pot + 3)}</span>${btn(act, l, { c: "b2", d: { id: p.id } })}${act === "ypromote" ? (U.arm === "y" + p.id ? btn("yrelease", "Let him go", { c: "tx bad", d: { id: p.id } }) : btn("arm", "Release", { c: "tx", d: { v: "y" + p.id } })) : ""}</li>`).join("")}</ul>`;
    return panes("acad", [["in", `Academy<small>${Y.acad.length} of 10</small>`, `${Y.acad.length ? rows(Y.acad, "ypromote", "Promote") : `<p class="none">Empty. Your scouts report on the 15th of every month.</p>`}`], ["new", "Found by your scouts", `${Y.pros.length ? rows(Y.pros, "ysign", "Bring him in") : `<p class="none">No reports yet. The next one arrives on the 15th.</p>`}`], ["look", "Where your scouts look", `<p>Each place sends one player aged 15 or 16 a month. Academy players are generated for this game.</p>${Y.regions.map((r, i) => `<div class="filters"><label class="f"><span>Country</span><select data-k="yreg" data-i="${i}">${REG.filter(x => W.names[x[0]] || x[0] === r.flag).map(x => `<option value="${x[0]}"${r.flag === x[0] ? " selected" : ""}>${x[1]}</option>`).join("")}</select></label><label class="f"><span>Position</span><select data-k="ypos" data-i="${i}"><option value="">Any</option>${M.POS.map(x => `<option value="${x}"${r.pos === x ? " selected" : ""}>${cap(POSN[x])}</option>`).join("")}</select></label>${Y.regions.length > 1 ? btn("yrm", "Remove", { c: "tx", d: { i } }) : ""}</div>`).join("")}${Y.regions.length < 3 ? btn("yadd", "Look in another country", { c: "b2" }) : ""}`]]);
  }

  // ---------------- the career as a timeline ----------------
  const CUP = (w, c) => `<svg class="cup" viewBox="0 0 40 48" width="${w}" height="${Math.round(w * 1.2)}" aria-hidden="true"><path d="M10 4h20v12c0 8-4 13-10 14-6-1-10-6-10-14z" fill="${c || "#c9992b"}"/><path d="M10 8H4c0 8 3 12 8 13M30 8h6c0 8-3 12-8 13" fill="none" stroke="${c || "#c9992b"}" stroke-width="2.600"/><path d="M18 29h4v7h-4zM12 36h16v3H12zM9 40h22v5H9z" fill="${c || "#c9992b"}"/><path d="M14 7v9c0 4 1 7 3 9" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/></svg>`;
  const compAny = c => safe(() => M.compName(c), c) || c;
  const stints = () => M.S.mgr.hist.concat(M.S.mgr.stint ? [M.S.mgr.stint] : []);
  function totals() { const a = stints(), t = k => a.reduce((s, x) => s + x[k], 0); return { p: t("p"), w: t("w"), d: t("d"), l: t("l"), gf: t("gf"), ga: t("ga"), clubs: a.length, tr: M.S.mgr.trophies.length }; }
  const troRank = k => k === "ucl" ? 0 : M.S.leagues[k] || /^[a-z]{3}\.\d$/.test(k) ? 1 : k === "uel" ? 2 : k === "uecl" ? 3 : /cup/.test(k) ? 4 : k === "usc" ? 5 : 6;
  function seasonFacts(i) {  // everything about one season under you
    const S = M.S, H = S.hist.seasons[i], u = H.user, y = H.y, row = u && H.lg[u.lg] ? H.lg[u.lg].tab.filter(r => r[0] === u.tid)[0] : null, s0 = M.seasonStart(y), s1 = M.seasonStart(y + 1);
    const sign = S.tr.log.filter(r => u && r.t === u.tid && r.d >= s0 && r.d < s1).sort((a, b) => b.fee - a.fee)[0], sold = S.tr.log.filter(r => u && r.f === u.tid && r.d >= s0 && r.d < s1 && r.fee).sort((a, b) => b.fee - a.fee)[0];
    return { H, u, y, row, sign, sold, tro: S.mgr.trophies.filter(t => t[0] === y).sort((a, b) => troRank(a[1]) - troRank(b[1])) };
  }
  function careerView() {
    const S = M.S, t = totals(), R = S.hist.records, ps = S.mgr.ps || {}, ids = Object.keys(ps), top = (k) => ids.slice().sort((a, b) => ps[b][k] - ps[a][k]).filter(i => ps[i][k] > 0).slice(0, 5);
    const rec = (l, v) => v ? `<li><b>${l}</b><span>${v}</span></li>` : "";
    return panes("car", [["me", "Your career", `<div class="who2">${mface(84)}<div><h2 class="an">${esc(S.mgr.n)}</h2><p>${t.p ? `${plural(t.p, "match", "matches")}: ${t.w} won, ${t.d} drawn, ${t.l} lost. ` : "Your first match is still to come. "}${t.tr ? plural(t.tr, "trophy", "trophies") + "." : ""}</p></div>${S.hist.seasons.some(x => x.user) || t.p >= 5 ? btn("share", "Make a share card", { c: "b2", d: { v: "career" } }) : ""}</div>${timeline()}`], ["rec", "Records", `<ul class="aims">${rec("Biggest win", R.win && `${R.win.gf}–${R.win.ga} against ${esc(cname(R.win.o))}, ${M.fmtDate(R.win.d)}`)}${rec("Heaviest defeat", R.loss && `${R.loss.gf}–${R.loss.ga} against ${esc(cname(R.loss.o))}, ${M.fmtDate(R.loss.d)}`)}${rec("Most expensive signing", R.buy && `${esc(R.buy.n)}, ${money(R.buy.fee)}`)}${rec("Biggest sale", R.sell && `${esc(R.sell.n)}, ${money(R.sell.fee)}`) || ""}</ul>${R.win || R.loss || R.buy ? "" : `<p class="mu">They fill up as you play.</p>`}<h3>Your players</h3>${ids.length ? `<ul class="aims">${[[2, "Most goals", "goal"], [3, "Most assists", "assist"], [1, "Most games", "match", "matches"]].map(q => { const i = top(q[0])[0]; return i ? `<li><b>${q[1]}</b><span>${esc(ps[i][0])}, ${plural(ps[i][q[0]], q[2], q[3])}</span></li>` : ""; }).join("")}</ul><p class="acts">${btn("tens", "See every top 10", { c: "b2" })}</p>` : `<p class="mu">The best of your players will be listed here.</p>`}`]], "a2");
  }
  function timeline() {
    const S = M.S, a = S.hist.seasons.map((h, i) => i).filter(i => S.hist.seasons[i].user).reverse();
    const past = S.hist.seasons.slice(-1)[0], done = past && past.y === S.y, out = S.mgr.hist.filter(x => x.sacked && x.to != null && M.seasonOf(x.to) === S.y && !done).map(x => `<li><h3>${M.slabel(S.y)}</h3><div><p><span class="cl">${crest(x.tid, 26)}<b>${esc(cname(x.tid))}</b></span>, let go on ${dm(x.to)} after ${plural(x.p, "match", "matches")}.</p></div></li>`).join(""), now = S.user && !S.ended && !done ? `<li class="now"><h3>${M.slabel(S.y)}</h3><div><p><span class="cl">${crest(S.user.tid, 26)}<b>${esc(cname(S.user.tid))}</b></span>${played(S.user.tid) ? `, ${M.ord(posOf(S.user.tid))} after ${plural(played(S.user.tid), "league match", "league matches")}.` : ", about to start."}</p></div></li>` : "";
    return `<ol class="time">${now}${out}${a.map(i => { const f = seasonFacts(i); return `<li><h3>${M.slabel(f.y)}</h3><div><p><span class="cl">${crest(f.u.tid, 26)}<b>${esc(cname(f.u.tid))}</b></span>, ${M.ord(f.u.pos)} in ${esc(M.leagueName(f.u.lg))}${f.row ? ` with ${f.row[7]} points` : ""}.</p>${f.tro.length ? `<p class="won">${f.tro.map(t => CUP(22) + esc(compAny(t[1]))).join(" ")}</p>` : ""}${f.sign ? `<p class="mu">Signing of the year: ${esc(f.sign.n)}${f.sign.fee ? " for " + money(f.sign.fee) : ", free"}.</p>` : ""}${btn("review", "Look back", { c: "ln", d: { i } })}</div></li>`; }).join("")}</ol>`;
  }
  function movers(tid) {  // who went up and down this season
    const s0 = M.seasonStart(M.S.hist.seasons[U.review.i].y) + 1, l = club(tid).sq.map(pl).filter(Boolean).map(p => { const h = moved(p, s0); return h.length ? [p, h[0].from, p.ovr, h[h.length - 1].why] : null; }).filter(x => x && x[1] !== x[2]).sort((a, b) => (b[2] - b[1]) - (a[2] - a[1])), up = l.filter(x => x[2] > x[1]).slice(0, 3), dn = l.filter(x => x[2] < x[1]).slice(-2).reverse(); if (!l.length) return "";
    return `<h3>Who moved most</h3><ul class="deals">${up.concat(dn).map(x => `<li>${face(x[0], 44)}<div><b>${plink(x[0])}</b><span>${esc(cap(String(x[3] || "")))}</span></div><span class="${x[2] > x[1] ? "gt" : "rt"}">${x[1]} to ${x[2]}</span></li>`).join("")}</ul>`;
  }
  function moneyBlock(y) {  // the season's money line by line, next to last season
    const R = safe(() => { const h = (M.S.mgr.money || []).filter(x => x.y === y)[0], r = M.moneyReview(); return r && r.y === y ? r : h; }, null); if (!R) return "";
    const pv = {}; ((R.prev && R.prev.lines) || []).forEach(x => { pv[x.t] = x.amount; }); const v = x => x == null ? "–" : `<span class="${x < 0 ? "" : "gt"}">${x < 0 ? "−" : "+"}${money(Math.abs(x))}</span>`;
    return `<table class="tb"><thead><tr><th class="l">${R.pos ? cap(M.ord(R.pos)) + " in the league" : ""}</th><th>This season</th>${R.prev ? `<th>${M.slabel(R.prev.y)}</th>` : ""}</tr></thead><tbody>${R.lines.map(x => `<tr><td class="l">${esc(x.t)}</td><td>${v(x.amount)}</td>${R.prev ? `<td>${v(pv[x.t])}</td>` : ""}</tr>`).join("")}<tr class="tot"><td class="l"><b>Together</b></td><td><b>${v(R.total)}</b></td>${R.prev ? `<td><b>${v(R.prev.total)}</b></td>` : ""}</tr></tbody></table><h3>What it means for next season</h3><ul class="pts">${(R.next || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
  }
  function reviewView() {  // the end of a season
    const S = M.S, f = seasonFacts(U.review.i), u = f.u, tid = u ? u.tid : null; if (!u) return `<main class="start"><section class="pg"><h1>${M.slabel(f.y)}</h1><p class="lead">You had no club at the end of this season.</p>${btn("endreview", "Continue", {})}</section></main>`;
    if (U.review.pp && u.men) return `<div class="revw rpp">${paperPage(U.review.i, `<div class="pft">${btn("rvp", "Back to the season", { c: "b2", d: { v: "" } })}${btn("endreview", U.review.fresh ? (S.user ? "On to the summer" : "Find a new club") : "Close", {})}</div>`)}</div>`;
    const lg = f.H.lg[u.lg], n = lg.tab.length, champ = u.pos === 1, cur = U.review.fresh, ps = S.mgr.ps || {}, sq = cur ? club(tid).sq.concat(club(tid).lo || []).map(pl).filter(Boolean).filter(p => p.st.ap >= 10) : [], best = sq.slice().sort((a, b) => b.st.rt / b.st.ap - a.st.rt / a.st.ap)[0], sc = sq.slice().sort((a, b) => b.st.g - a.st.g)[0], grow = sq.filter(p => M.age(p) <= 22).sort((a, b) => b.st.mn - a.st.mn)[0]; void ps;
    const gone = cur && !S.user; const line = champ ? "Champions" : f.tro.length ? compAny(f.tro[0][1]) + " winners" : cap(M.ord(u.pos)) + " place", next = cur && S.qual ? { ucl: "Champions League", uel: "Europa League", uecl: "Conference League" }[["ucl", "uel", "uecl"].filter(k => S.qual[k] && S.qual[k].includes(tid))[0]] : "", mv = cur && S.moves ? S.moves.filter(m => m.up.includes(tid)).length ? "You go up next season." : S.moves.filter(m => m.down.includes(tid)).length ? "You go down next season." : "" : "";
    return `<div class="revw"><header class="rvh" style="${kv(kitOf(tid))}">${crest(tid, 92)}<div><p>${esc(cname(tid))} ${M.slabel(f.y)}</p><h1>${esc(line)}</h1><p>${f.row ? `${M.ord(u.pos)} of ${n} in ${esc(M.leagueName(u.lg))}: ${f.row[2]} wins, ${f.row[3]} draws, ${f.row[4]} defeats, ${f.row[7]} points.` : ""} ${champ ? `${esc(cname(lg.ru))} finished second.` : `${esc(cname(lg.ch))} won the league.`} ${mv || (next ? `Next season you play in the ${next}.` : "")}</p>${gone ? `<p><b>The board has let you go. Other clubs are interested.</b></p>` : ""}</div>${f.tro.length ? `<ul class="cups">${f.tro.slice(0, 4).map(t => `<li>${CUP(40)}<b>${esc(compAny(t[1]))}</b></li>`).join("")}</ul>` : ""}</header>
      ${panes("rev", [moneyBlock(f.y) ? ["money", "Prize money and income", moneyBlock(f.y)] : null, ["people", "The people", `<ul class="deals">${[[best, "Player of the season", p => (p.st.rt / p.st.ap).toFixed(2) + " average"], [sc, "Top scorer", p => plural(p.st.g, "goal")], [grow, "Young player", p => plural(p.st.ap, "match", "matches")]].filter(x => x[0]).map(x => `<li>${face(x[0], 56)}<div><b>${plink(x[0])}</b><span>${x[1]}</span></div><span>${x[2](x[0])}</span></li>`).join("")}${cur ? "" : [[u.best, "Player of the season", v => v.toFixed(2) + " average"], [u.top, "Top scorer", v => plural(v, "goal")]].filter(x => x[0]).map(x => `<li>${pl(x[0][0]) ? face(pl(x[0][0]), 56) : crest(tid, 44)}<div><b>${esc(x[0][1])}</b><span>${x[1]}</span></div><span>${x[2](x[0][2])}</span></li>`).join("")}${f.sign ? `<li>${pl(f.sign.p) ? face(pl(f.sign.p), 56) : crest(tid, 44)}<div><b>${esc(f.sign.n)}</b><span>Biggest signing</span></div><span>${f.sign.fee ? money(f.sign.fee) : "Free"}</span></li>` : ""}${f.sold ? `<li>${pl(f.sold.p) ? face(pl(f.sold.p), 56) : crest(tid, 44)}<div><b>${esc(f.sold.n)}</b><span>Biggest sale</span></div><span>${money(f.sold.fee)}</span></li>` : ""}</ul>${cur ? movers(tid) : ""}`], ["else", "Around you", `${u.aims ? `<h3>What the board wanted</h3><ul class="aims">${u.aims.map(o => { const x = [o[2], o[1]]; return `<li><b>${esc(o[0])}</b><span class="${x[0] >= 0.8 ? "gt" : x[0] >= 0.45 ? "yt" : "rt"}">${esc(x[1])}</span></li>`; }).join("")}</ul><p>${confWord(S.mgr.conf)}</p>` : ""}<h3>Elsewhere</h3><ul class="aims">${Object.keys(f.H.eu).map(k => `<li><b>${esc(compAny(k))}</b><span>${esc(cname(f.H.eu[k][0]))}</span></li>`).join("")}${["eng.1", "esp.1", "ger.1", "ita.1", "fra.1"].filter(k => f.H.lg[k] && k !== u.lg).map(k => `<li><b>${esc(M.leagueName(k))}</b><span>${esc(cname(f.H.lg[k].ch))}</span></li>`).join("")}${lg.ts ? `<li><b>Top scorer in your league</b><span>${esc(lg.ts[1])}, ${lg.ts[3]}</span></li>` : ""}</ul>`]], "rv")}
      <div class="bgo">${btn("share", "Make a share card", { c: "b2", d: { v: U.review.i } })}${u.men ? (cur ? "" : btn("endreview", "Back", { c: "b2" })) + btn("rvp", "Every player's season", { d: { v: 1 } }) : btn("endreview", gone ? "Find a new club" : cur ? "On to the summer" : "Back", {})}</div></div>`;
  }
  function endView() { const S = M.S, t = totals(), last = stints().slice(-1)[0], tid = last ? last.tid : Object.keys(S.c)[0], by = {}; S.mgr.trophies.forEach(x => { by[compAny(x[1])] = (by[compAny(x[1])] || 0) + 1; });
    return `<main class="review"><section class="cover"><div class="in"><div class="ct"><p class="yr">${M.slabel(2026)} to ${M.slabel(2025 + M.MAX_SEASONS)}</p><h1 style="--fd:96px;--fp:calc((100vw - 40px) / ${(Math.max(8, S.mgr.n.length) * 0.5).toFixed(2)})">${esc(S.mgr.n)}</h1><p class="lead">Fifteen seasons, ${plural(t.clubs, "club")}, ${plural(t.p, "match", "matches")}, ${t.p ? Math.round(t.w / t.p * 100) : 0}% won and ${plural(t.tr, "trophy", "trophies")}.</p><p class="acts">${btn("share", "Make a share card", { d: { v: "career" } })}${btn("hall", "Your top 10s", { c: "b2", d: { v: 1 } })}${btn("tostart", "Start a new career", { c: "b2" })}</p></div><div class="lone">${crest(tid, 240)}</div></div></section><div class="pg">${Object.keys(by).length ? `<section class="cups">${Object.keys(by).map(k => `<div>${CUP(64)}<b>${by[k] > 1 ? by[k] + " × " : ""}${esc(k)}</b></div>`).join("")}</section>` : ""}${timeline()}</div></main>`; }
  function jobsView() { const S = M.S, o = S.mgr.offers = (S.mgr.offers && S.mgr.offers.length ? S.mgr.offers : M.jobsFor(S.mgr.rep)).filter(t => club(t)), l = stints().slice(-1)[0];
    return `<main class="start"><section class="cover off"><div class="in"><div class="ct"><h1 style="--fd:96px;--fp:60px">Out of<br>a job</h1><p class="lead">${l ? esc(cname(l.tid)) + " let you go" + (l.p ? ` after ${plural(l.p, "match", "matches")} and ${plural(l.w, "win")}` : "") + ". " : ""}${plural(o.length, "club")} would take you on now.</p>${S.mgr.sackedWhy ? `<p class="why0">${S.mgr.back && club(S.mgr.back) ? `${esc(cname(S.mgr.back))} were too hard on you: a mistake in the game made your opponents too strong. It is corrected, and you can have your old job back.` : esc(S.mgr.sackedWhy)}</p>` : ""}</div>${l ? `<div class="lone">${crest(l.tid, 220)}</div>` : ""}</div></section><section class="pg jobs"><h2>Who still believes in you</h2><div class="picks">${o.map(t => { const c = club(t); return `<button type="button" class="pickrow" data-a="takejob" data-id="${t}"><span class="ps">${crest(t, 48)}</span><span class="pt"><b>${esc(c.n)}</b><span>${esc(M.leagueName(c.lg))}${played(t) ? ", " + M.ord(posOf(t)) + " now" : ""}. ${money(c.tb)} for transfers, best eleven ${Math.round(M.clubLevel(t))}.</span></span><i class="goa">${S.mgr.back === t ? "Go back" : "Take over"}</i></button>`; }).join("")}</div></section></main>`; }

  // ---------------- share card ----------------
  function shareCard(v) {
    const S = M.S, car = v === "career", f = car ? null : seasonFacts(+v), t = totals(), last = stints().slice(-1)[0], tid = car ? (S.user ? S.user.tid : last.tid) : f.u.tid, k = kitOf(tid), cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1350;
    const line = car ? (t.tr ? plural(t.tr, "trophy", "trophies") : plural(t.w, "win")) : f.u.pos === 1 ? "Champions" : f.tro.length ? compAny(f.tro[0][1]) : cap(M.ord(f.u.pos)) + " place";
    const sub = car ? `${plural(t.p, "match", "matches")}, ${t.w} won, ${t.d} drawn, ${t.l} lost` : `${cname(tid)}, ${M.slabel(f.y)}${f.row ? `, ${f.row[7]} points` : ""}`, sub2 = car ? cname(tid) : f.tro.length > (f.u.pos === 1 || f.tro.length ? 1 : 0) ? "Also won: " + list(f.tro.slice(1).map(x => compAny(x[1]))) : f.sign ? `Signing of the year: ${f.sign.n}` : "";
    const img = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
    return Promise.all([img("crests/" + tid + ".png"), img("overplay-wordmark.png"), document.fonts ? document.fonts.load("80px Anton") : 0]).then(([cr, wm]) => {
      const c = cv.getContext("2d"); c.fillStyle = "#c3b2ff"; c.fillRect(0, 0, 1080, 1350);
      c.fillStyle = k.f; c.beginPath(); c.arc(540, 730, 270, 0, 7); c.fill(); c.fillStyle = "#ffffff"; c.beginPath(); c.arc(540, 730, 246, 0, 7); c.fill(); if (cr) { const q = Math.min(330 / cr.width, 330 / cr.height); c.drawImage(cr, 540 - cr.width * q / 2, 730 - cr.height * q / 2, cr.width * q, cr.height * q); }
      c.fillStyle = INK; c.textBaseline = "alphabetic"; let fs = 190; do { c.font = `${fs}px Anton, Impact, sans-serif`; fs -= 6; } while (c.measureText(line).width > 940 && fs > 60); c.fillText(line, 70, 370);
      c.fillStyle = "#c3b2ff"; c.fillRect(0, 1060, 1080, 290); c.fillStyle = INK; const fit = (s, y, w0, sz) => { do { c.font = `${w0} ${sz}px Inter, system-ui, sans-serif`; sz -= 2; } while (c.measureText(s).width > 940 && sz > 20); c.fillText(s, 70, y); };
      fit(S.mgr.n, 1140, 800, 54); fit(sub, 1200, 500, 38); if (sub2) fit(sub2, 1250, 500, 34); fit("Career Mode, overplay.info", 1310, 600, 28);
      if (wm) { const o = document.createElement("canvas"); o.width = 330; o.height = 51; const x = o.getContext("2d"); x.drawImage(wm, 0, 0, 330, 51); x.globalCompositeOperation = "source-in"; x.fillStyle = PURPLE; x.fillRect(0, 0, 330, 51); c.drawImage(o, 70, 70); }
      return new Promise(r => cv.toBlob(b => r({ b, url: URL.createObjectURL(b) }), "image/png"));
    });
  }
  function openShare(v) { U.card = null; sheet("Share card", () => U.card ? `<h2>Your card</h2><img class="card" src="${U.card.url}" alt="Share card" width="1080" height="1350"><div class="acts">${navigator.canShare && safe(() => navigator.canShare({ files: [new File([U.card.b], "a.png", { type: "image/png" })] }), false) ? btn("sharego", "Share it", {}) : ""}<a class="b2" href="${U.card.url}" download="overplay-career-mode.png">Save the picture</a></div>` : `<h2>Your card</h2><div class="card load" aria-busy="true"></div>`); shareCard(v).then(r => { U.card = r; if (U.sheet) render(); }).catch(() => { closeSheet(); toast("The card could not be made in this browser."); }); }

  // ================ COMMENTARY ================
  // {n} player, {s} his surname, {a} who made it, {g} goalkeeper, {c} his club, {o} the other club, {l} which side, {sc} the score.
  // A line is only used when everything it mentions is known. Lines that were used recently wait their turn. #h: only for a header, #f: only with the foot.
  const SAY = {
    goal: {  // how the move went
      open: ["{c} keep the ball until the gap opens, and {s} finds the net.", "Patient, then suddenly quick. {s} finishes it.", "{a} slips it to {s}, who does the rest.", "One pass too many for {o} to follow. {s} is there at the end of it.", "{s} takes a touch, looks up and places it past {g}.", "{a} sees the run early and {s} makes it count.", "{o} back off, {s} does not need asking twice.", "A neat move, and a calm finish to go with it."],
      counter: ["{o} had men forward and paid for it.", "From one end to the other in seconds, and {s} finishes the break.", "{a} carries it half the pitch before finding {s}.", "{s} outruns everyone and beats {g}.", "{c} win it, look up and go. {o} never get back.", "Nobody near {s} by the time the ball arrives.", "{o} lose it in a bad place and {s} punishes them.", "The break is on, {a} picks the right pass, {s} the right corner."],
      cross: ["{a} puts it on a plate, and {s} meets it.", "The ball drops between two defenders. {s} gets there first.", "{s} attacks the ball and {g} has no chance.", "Too much room out wide, and {a} has time to pick out {s}.", "#h {s} loses his marker and heads it in.", "#f A cross with pace on it, and {s} only has to guide it in.", "{o} do not stop the cross and do not follow {s}.", "{a} whips it in early, {s} is quicker than the defence."],
      through: ["{a} threads it through and {s} is away.", "The defence steps up a moment late, and {s} is in behind.", "{s} times the run perfectly and slides it past {g}.", "One pass in behind and {o} are chasing.", "Straight through the middle of them. {s} stays cool.", "{s} is alone with {g} and picks his spot.", "{a} waits, waits, then releases {s}.", "All {s} needed was a yard, and he got it."],
      long: ["{s} hits it from distance and {g} barely moves.", "Nobody closes {s} down, so he shoots. What a strike.", "From well outside the area, low and hard into the corner.", "{g} sees it late, and by then it is in.", "{s} tries his luck from far out and it pays off.", "{o} give {s} time to line it up. A mistake.", "A clean hit from {s}, still rising as it goes in.", "{a} lays it back and {s} strikes it first time."],
      set: ["The delivery is good and {s} wants it more than anyone.", "#h {a} swings it in, {s} rises above the rest.", "{o} fail to clear the set piece and {s} is waiting.", "Worked on the training ground, finished by {s}.", "{s} gets free in the crowd and turns it in.", "A set piece {o} will not enjoy watching again.", "{g} stays on his line and {s} makes him regret it.", "The ball drops in the crowd, and {s} reacts first."],
      press: ["{c} hunt the ball down near the goal, and {s} finishes.", "A loose pass at the back, and {s} is on to it.", "{o} try to play out and give it straight to {c}.", "The press works, and {s} finishes the job.", "{s} reads the pass and only {g} is left to beat.", "No time on the ball for {o}, and {s} takes full advantage.", "Won thirty metres from goal, in the net seconds later.", "{o} dither for a second. {s} does not."],
      pen: ["{s} sends {g} the wrong way.", "Hard and low into the corner from the spot.", "{g} moves early, and {s} sees it.", "No nerves. {s} rolls it in.", "One side for {g}, the other for the ball.", "{s} waits for {g} to move, then goes the other way.", "Cool from {s}, into the corner from the spot.", "{s} places it, and {g} can only watch."]
    },
    open: ["{n} breaks the deadlock", "{n} puts {c} in front", "{c} lead, and it is {n}", "First blood to {c}: {n} scores", "{n} opens the scoring", "Goal for {c}, scored by {n}", "It is {n} who gets {c} going", "{c} have the lead through {n}"],
    level: ["{n} equalises", "{n} brings {c} level", "All square again, thanks to {n}", "{c} are back in it: {n} makes it {sc}", "{n} wipes out the lead", "Level at {sc}. {n} with the goal", "{o} are pegged back by {n}", "{n} has the answer for {c}"],
    ahead: ["{n} puts {c} back in front", "{c} go ahead, {n} with the goal", "{n} makes it {sc}", "Advantage {c}: {n} scores", "{n} tips it {c}'s way", "The lead changes hands through {n}", "{c} hit the front, and it is {n}", "{n} gives {c} the lead"],
    more: ["{n} makes it {sc}", "{n} stretches the lead", "Another for {c}, this time {n}", "{c} are pulling away: {n} scores", "{n} adds to it", "Daylight for {c} now, thanks to {n}", "{n} gives {c} breathing space", "{c} again, and it is {n}"],
    back: ["{n} pulls one back", "{n} gives {c} a way back", "{c} are not finished: {n} scores", "Hope for {c} from {n}", "{n} cuts the gap to {sc}", "{n} makes {o} think again", "One back for {c} through {n}", "{sc} now, and {n} runs to fetch the ball"],
    late: ["{n} scores with the clock running down", "Late, late goal from {n}", "{n} strikes at the death", "They have left it late: {n} scores for {c}", "{n} settles nerves in the closing minutes", "With minutes left, {n} finds the net"],
    hat: ["Hat-trick for {n}", "{n} has his third", "Three for {n} now"], brace: ["{n} again, his second", "Two for {n}", "{n} doubles his tally"],
    // a chance that does not go in is told in two halves: how it came about, and where the ball went
    how: {
      open: ["#f {a} works it to {s} {l}.", "#f {s} finds a yard {l} and shoots.", "#f {c} pass their way through and {s} shoots.", "#f {a} lays it off for {s}.", "#f {s} takes it on himself.", "#f {s} drives at the defence and pulls the trigger.", "#f {a} spots {s} {l}, who shoots.", "#f {n} has a go."],
      counter: ["#f {c} break, and {s} gets the shot away.", "#f {a} leads the break and slips in {s}.", "#f {o} are caught upfield and {s} runs at goal.", "#f {s} has grass in front of him and shoots.", "#f From one box to the other, and {s} lets fly.", "#f {a} releases {s} on the break.", "#f {c} win it and go. {s} takes the shot on.", "#f A fast break ends with {s}."],
      cross: ["#h {a} crosses and {s} gets his head to it.", "#h {s} meets the cross.", "#h {a} picks out {s} in the middle.", "#h {s} climbs above his marker.", "#f {a} fires it across and {s} gets a foot to it.", "#f The cross reaches {s}, who hits it first time.", "#f {a} finds {s} in the box from out wide.", "#h {n} heads it at goal from the cross.", "#f The ball in from the side falls for {s}."],
      through: ["#f {a} splits them open for {s}.", "#f {s} gets in behind.", "#f {a} slides it through and {s} is away.", "#f {s} beats the offside trap.", "#f {a} times the pass, {s} times the run.", "#f The gap opens and {s} runs through it.", "#f {s} is goal side of everybody.", "#f One pass takes out the defence, and {s} is on to it."],
      long: ["{n} lets fly from distance.", "{s} tries his luck from far out.", "Nobody closes {s} down, so he shoots.", "{a} rolls it back and {s} hits it from range.", "{s} looks up from well outside the box and goes for it.", "{s} hits it early from long range.", "A shot from way out by {n}.", "{s} sees space and thinks why not."],
      set: ["#h {s} rises highest from the set piece.", "#h {a} delivers and {s} wins the header.", "#h {n} gets up at the set piece.", "#f The set piece drops for {s}.", "#f {s} swings at the loose ball from the set piece.", "#h {o} lose {s} at the set piece.", "#f A scramble from the dead ball, and {s} pokes at it.", "#h {a} bends it in and {s} attacks it."],
      press: ["#f {c} win it high, and {s} shoots straight away.", "#f A loose pass at the back, and {s} pounces.", "#f {o} give it away in front of their own box. {s} shoots.", "#f The press forces the mistake and {s} is on to it.", "#f {s} does not wait after {c} steal it.", "#f {o} are caught in possession, and {s} has a sight of goal.", "#f {c} hunt it down and {s} takes the shot.", "#f Trouble at the back for {o}, and {s} is there."],
      pen: ["{n} takes the penalty."]
    },
    end: {
      held: ["{g} holds it.", "{g} gathers it safely.", "Straight at {g}.", "{g} is behind it all the way.", "{g} reads it and catches it.", "No trouble for {g}.", "{g} gets down and keeps hold of it.", "It has not enough on it to beat {g}.", "{g} is well placed."],
      heldBig: ["{g} somehow keeps hold of it.", "{g} stands tall and smothers it.", "{g} is there. What a stop.", "It should be a goal, but {g} grabs it.", "{g} makes himself big and wins the duel.", "{g} does not blink and holds on.", "A big save by {g}, and he keeps the ball too.", "{g} denies him from close in."],
      parried: ["{g} pushes it away.", "{g} beats it out.", "{g} gets a hand to it.", "{g} turns it aside.", "{g} can only parry, but it is enough.", "{g} palms it out to the side.", "{g} dives and knocks it clear.", "{g} stretches and sends it wide of the goal."],
      parriedBig: ["Fingertips from {g}. {s} cannot believe it.", "{g} flings himself across and keeps it out.", "A superb save by {g}.", "{g} gets there when nobody thought he would.", "{g} claws it away.", "The ground is already celebrating when {g} turns it aside.", "{g} rescues {o} with an outstretched hand.", "What a save. {g} at full stretch."],
      over: ["It clears the bar.", "Over the top.", "Too high.", "He gets under it and it sails over.", "The ball ends up in the crowd behind the goal.", "Up and over.", "It rises and keeps rising.", "He cannot keep it down.", "Over the bar."],
      overBig: ["How has he put that over?", "Over, from there. He holds his head in his hands.", "He only has to hit the target, and he lifts it over the bar.", "It flies over, and {o} breathe again.", "Over the bar. {c} may regret that one.", "He leans back and the chance is gone.", "That has to go in. It goes over.", "He gets it all wrong and sends it over."],
      wide: ["Wide.", "It drifts past the post.", "It goes past the {e} post.", "Well wide of the target.", "Not far off, but wide.", "He pulls it wide.", "It rolls past the post.", "Off target.", "Past the {e} post, and {g} watches it go."],
      wideBig: ["He has to score there. Wide.", "Wide, and he cannot believe it.", "He beats {g} but not the post, it goes past the outside.", "Wide of the {e} post. A huge chance gone.", "The goal is waiting, and he puts it past the {e} post.", "Past the post. {o} got away with that.", "The best chance in a while, and it rolls wide.", "He drags it wide with only {g} to beat."],
      blocked: ["{b} throws himself in front of it.", "{b} blocks it.", "It hits {b} and bounces clear.", "{b} gets in the way.", "{b} reads it and closes the gap.", "A brave block by {b}.", "{b} takes the sting out of it.", "It never gets past {b}."],
      post: ["It hits the post.", "The post saves {g}.", "Off the woodwork.", "It cracks against the post and stays out.", "The post. So close.", "{g} is beaten, the post is not.", "It smacks the post and bounces away.", "A coat of paint away from a goal: the post."]
    },
    off: ["{s} goes too early. Offside.", "The flag is up against {s}.", "{a} looks for {s}, who is a step offside.", "Offside. {o} hold their line and catch {s}.", "{s} is through, but the flag stops him.", "{o} step up together and {s} is caught offside.", "Good run from {s}, bad timing. Offside.", "{a} waits too long with the pass and {s} is offside."],
    penmiss: ["{g} saves the penalty from {n}.", "{n} steps up, and {g} guesses right.", "Penalty wasted. {s} hits it too close to {g}.", "{g} dives the right way and keeps {s} out.", "{s} hesitates in his run-up, and {g} reads him.", "A weak penalty from {n}. {g} pushes it aside.", "{g} is the hero: {s} is denied from the spot.", "{s} aims for the corner, but {g} is there first."],
    yc: ["{n} goes into the book.", "Yellow card for {n}. No complaints.", "{s} is late, and the referee reaches for his pocket.", "A tactical foul from {n}, and a booking to go with it.", "{n} pulls his man back. Yellow.", "The referee has had enough of {s}. Booked.", "{n} mistimes the tackle and is cautioned.", "{s} argues, but the yellow card stays out."],
    ycLate: ["{n} stops the break the only way he can. Yellow card.", "Tired legs, late tackle. {s} is booked.", "{n} takes a yellow card with the end in sight."],
    ycEarly: ["An early booking for {n}. He has a long match ahead of him.", "{s} is on a yellow card already.", "Not long gone, and {n} is in the book."],
    rc: ["Red card. {n} is off, and {c} are down to {x}.", "{n} is sent off. {c} have {x} men left.", "Straight red for {n}. {x} against {y} from here.", "The referee does not hesitate: {s} has to go.", "A reckless challenge ends {n}'s match.", "{c} lose {n}, and maybe the match with him.", "{s} walks. {c} must do this with {x}.", "{o} have an extra man after {n} is sent off."],
    rc2: ["A second yellow for {n}, and {c} are down to {x}.", "{s} was already booked. Now he is off.", "{n} cannot help himself: second yellow, then red.", "Two bookings, one early shower for {n}.", "{c} should have taken {s} off. The referee does it for them.", "Second yellow card for {n}. {x} men left for {c}.", "{n} is off after another late one.", "The card everyone saw coming: {s} is sent off."],
    inj: ["{n} goes down and stays down.", "{n} signals to the bench. He cannot go on.", "Bad news for {c}: {n} is hurt.", "The physio is on for {n}, and it does not look good.", "{s} pulls up with nobody near him.", "{n} limps away from the challenge.", "Play stops. {s} needs help to get up.", "{c} will have to change it: {n} is injured."],
    sub: ["{n} replaces {x}.", "{x} makes way for {n}.", "Fresh legs for {c}: {n} is on for {x}.", "{n} comes on, {x} sits down.", "{c} change it, with {n} in for {x}.", "{x}'s work is done. {n} takes over.", "Here comes {n}, in place of {x}.", "A change for {c}: {x} off, {n} on."],
    subBehind: ["{c} need a goal and turn to {n}. {x} goes off.", "{n} is sent on to change the match. {x} makes way."], subAhead: ["{c} bring on {n} for {x} with a lead to look after.", "{n} comes on for {x} to help see it out."],
    tac: ["The other bench reacts", "A change of plan from their coach", "Their coach has seen enough", "New instructions from the other side", "They are trying something else", "A tactical switch across the way", "Their bench is on its feet", "Something changes for them"],
    ht: ["Half-time, {sc}.", "The whistle goes for half-time at {sc}.", "{sc} at the break.", "Time to regroup. It is {sc} at half-time.", "The players head in at {sc}.", "Halfway, and the score is {sc}.", "That is the first half done: {sc}.", "{sc} after forty-five minutes."],
    ht0: ["No goals before the break.", "Goalless at half-time. One moment could decide this.", "Half-time, and both keepers are unbeaten.", "Nothing between them after a first half without goals."],
    ft: ["It is over: {sc}.", "Full-time, {sc}.", "The referee blows for the last time. {sc}.", "That is it. It ends {sc}.", "The final whistle goes at {sc}.", "All done, {sc}.", "No more time. {sc} it finishes.", "It finishes {sc}."],
    et: ["Nothing separates them after ninety minutes. Extra time.", "Thirty more minutes to find a winner.", "Still level, so we play on.", "Extra time it is. Who has the legs?", "Ninety minutes were not enough.", "Neither side could settle it. On to extra time.", "All level at the end of normal time.", "Tired legs, half an hour more."]
  };
  let said = [], saidN = 0;
  function speak(groups, v) {  // groups: lists of lines that fit the moment; the first ones are the most specific
    const use = l => l.replace(/\{(\w+)\}/g, (_, k) => v[k]), pool = [];
    groups.filter(Boolean).forEach((g, i) => g.forEach(l => {
      if (l[0] === "#") { if ((l[1] === "h") !== !!v.head) return; l = l.slice(3); } if ((l.match(/\{(\w+)\}/g) || []).every(k => v[k.slice(1, -1)] != null && v[k.slice(1, -1)] !== "")) pool.push([l, i ? 1 : groups.length > 1 ? 2 : 1]); }));
    let free = pool.filter(x => !said.includes(x[0])); if (!free.length) free = pool.slice().sort((a, b) => said.lastIndexOf(a[0]) - said.lastIndexOf(b[0])).slice(0, 2); if (!free.length) return "";
    let r = Math.random() * free.reduce((s, x) => s + x[1], 0), l = free[0][0]; for (const x of free) { r -= x[1]; if (r <= 0) { l = x[0]; break; } }
    said.push(l); if (said.length > 90) said.shift(); saidN++; return cap(use(l));
  }
  function line(m, e) {  // one event in words; the plan of the move decides what can be said
    if (SHOTT[e.t]) P2D.plan(m, e);
    const T = m.t[e.s], O = T ? m.t[1 - e.s] : null, sc = e.sc || m.sc, mine = T ? sc[e.s] : 0, his = T ? sc[1 - e.s] : 0, how = e.how || "open", late = e.m >= 84, by = (e.a || e.c) && (e.a || e.c) !== e.p ? e.a || e.c : 0;
    const v = { n: pn(e.p), s: surname(e.p), a: surname(by), g: surname(e.gk || (O ? M.keeper(O) : 0)), b: surname(e.blk), c: T ? cname(T.tid) : "", o: O ? cname(O.tid) : "", l: { L: "on the left", R: "on the right", C: "in the middle" }[e.lane], e: { wideL: "left", wideR: "right" }[e.end], head: e.head, sc: sc[0] + "–" + sc[1], x: e.t === "sub" ? pn(e.o) : T ? M.onPitch(T).length : "", y: O ? M.onPitch(O).length : "" };
    const big = e.big || e.xg >= 0.2, end = String(e.end || "wide").replace(/[LR]$/, ""), told = () => { const x = speak([SAY.how[how] || SAY.how.open], v); const y = speak([SAY.end[big && SAY.end[end + "Big"] ? end + "Big" : end] || SAY.end.wide], v); return { t: x + " " + y, call: y }; };
    switch (e.t) {
      case "goal": {
        const n = T.on[e.p] ? T.on[e.p].g : 1, was = mine - 1 - his, k = was < -1 ? "back" : was === -1 ? "level" : was > 0 ? "more" : his === 0 ? "open" : "ahead";
        return { c: "goal", h: speak([n === 3 ? SAY.hat : n === 2 && Math.random() < 0.6 ? SAY.brace : null, late && Math.abs(mine - his) <= 1 ? SAY.late : null].filter(Boolean).concat(n === 3 ? [] : [SAY[k]]), v), t: speak([SAY.goal[how] || SAY.goal.open], v) };
      }
      case "save": case "miss": return Object.assign(told(), { c: big || end === "post" ? "big" : "" });
      case "penmiss": return { c: "big", t: speak([SAY.penmiss], v) };
      case "yc": return { c: "bk", t: speak([late ? SAY.ycLate : e.m <= 20 ? SAY.ycEarly : null, SAY.yc].filter(Boolean), v) };
      case "rc": return { c: "big bk", t: speak([e.k === "2y" ? SAY.rc2 : SAY.rc], v) };
      case "off": return { t: speak([SAY.off], v) };
      case "inj": return { c: "big", t: speak([SAY.inj], v) + (e.n ? ` ${cap(e.n.toLowerCase())}.` : "") };
      case "sub": return { t: speak([e.m >= 55 && mine < his ? SAY.subBehind : e.m >= 65 && mine > his ? SAY.subAhead : null, SAY.sub].filter(Boolean), v) };
      case "tac": return { c: "tac", h: speak([SAY.tac], v), t: dot(e.txt || v.c + " change their plan"), hide: T && T.user };
      case "ht": return { c: "mark", t: speak([sc[0] + sc[1] ? SAY.ht : SAY.ht0], v) };
      case "et": return { c: "mark", t: speak([SAY.et], v) };
      case "pens": return { c: "mark", t: `${cname(m.t[e.sc[0] > e.sc[1] ? 0 : 1].tid)} win the shoot-out ${Math.max(...e.sc)}–${Math.min(...e.sc)}.` };
      case "etht": return { c: "mark", t: "Half-time in extra time." };
      case "shoot": return { c: "mark", t: "Nothing can separate them. Penalties." };
      case "kick": return { c: e.res === "goal" ? "bk" : "big", t: kickLine(e) };
      case "ft": return { c: "mark", t: speak([SAY.ft], v) };
    }
    return null;
  }
  function kickLine(k) { const v = { s: surname(k.p), g: surname(k.gk) || "The keeper" }; return `${k.sc[0]}–${k.sc[1]}. ` + speak([{ goal: ["{s} scores.", "{s} sends {g} the wrong way.", "{s} makes no mistake.", "No nerves from {s}.", "{s} puts it away.", "{s} buries it.", "Clinical from {s}.", "{s} keeps his cool."], saved: ["{g} saves from {s}!", "{g} guesses right and keeps out {s}.", "{s} is denied by {g}.", "Saved! {g} stops {s}."], off: ["{s} misses the target.", "{s} puts it wide of everything.", "{s} cannot find the goal.", "Off target from {s}."] }[k.res]], v); }
  // what happens right now, while the move is on: every line follows a pass, a run or a shot on the pitch
  function stepLine(a, e, p, from, how0) {
    const s = surname(p && p.id), f = surname(from && from.id), c = cname(U.live.m.t[e.s].tid), o = cname(U.live.m.t[1 - e.s].tid), one = l => l[(e.m + (p ? p.slot : 0)) % l.length];
    if (a === "start") return e.how === "pen" ? `Penalty for ${c}. ${s} puts the ball down` : e.how === "set" && how0 !== "clear" ? `${s} stands over the set piece` : how0 === "tackle" ? (e.how === "counter" ? `${s} wins it, and ${c} break` : `${s} wins it high up`) : how0 === "clear" ? `${s} gets it away for ${o}` : one([`${s} has it for ${c}`, `${c} come forward through ${s}`, `${s} looks up`]);
    if (a === "pass" && e.t === "off") return `${f} plays it behind the defence for ${s}`;
    if (a === "pass") return e.how === "through" && p.id === e.p ? `${f} sends ${s} through` : one([`${f} finds ${s}`, `${f} to ${s}`, `${f} picks out ${s}`]);
    return { carry: one([`${s} drives forward`, `${s} runs with it`, `${s} takes it on`]), cross: `${f} puts it into the box`, clear: `${s} heads it clear`, loose: `The loose ball falls to ${s}`, shot: `${s} shoots`, head: `${s} heads it at goal` }[a] || "";
  }
  // ================ ONE SCREEN: the frame, the hub and the sections ================
  // Nothing in a career scrolls the page. A screen is a bar, a row of sections and panels; only lists scroll, inside their panel.
  const PART = /^(van|von|de|der|den|di|da|do|dos|das|del|el|al|ter|ten|le|la|mac|bin|ben|st\.?|saint)$/i, TWO = /^(es|ar|mx|co|uy|cl|ec|pe|ve|py|bo|cr|hn|pa|gt|sv|ni|cu|do)$/, MID = /^(carlos|luis|josé|jose|manuel|antonio|ángel|angel|miguel|jesús|jesus|maría|maria|pablo|david|andrés|andres|ignacio|javier|alberto|alejandro|enrique|fernando|francisco|martín|ramón)$/i;
  let nmS = null, nmF = {};
  function fam(n) {  // the name on the back of the shirt: one surname for Spanish double surnames, the whole of "van Dijk" and "Smith Rowe"
    if (M.S && nmS !== M.S) { nmS = M.S; nmF = {}; Object.keys(M.S.p).forEach(id => { nmF[M.S.p[id].n] = M.S.p[id].flag; }); }
    const w = String(n).split(" "); if (w.length < 2) return n; let r = w.slice(1); if (r.length === 1 && /^(jr\.?|júnior|junior)$/i.test(r[0])) return w[0]; if (r.length > 1 && /^(jr\.?|júnior|junior|neto|filho)$/i.test(r[r.length - 1])) r.pop();
    if (r.length < 2 || PART.test(r[0])) return r.join(" "); const i = r.findIndex(x => PART.test(x)); if (i > 0 && i < r.length - 1 && !TWO.test(nmF[n] || "")) return r.slice(i).join(" ");
    if (TWO.test(nmF[n] || "")) return MID.test(r[0]) && r.length > 1 ? r[1] : r[0]; return r.join(" ").length <= 12 ? r.join(" ") : r[r.length - 1];
  }
  function short(n) { return String(n).length > 11 ? fam(n) : n; }
  function surname(id) {  // two of the same name in one squad: "J. García" and "E. García"
    const p = id ? pl(id) : null; if (!p) return ""; const f = fam(p.n); if (f === p.n) return f;
    const c = p.tid && M.S.c[p.tid], two = c && c.sq.some(i => { const q = i !== p.id && pl(i); return q && q.n.endsWith(f) && fam(q.n) === f; }); return two ? p.n[0] + ". " + f : f;
  }
  const boardNames = ids => { const l = ids.map(id => pl(id) ? (pl(id).n.length > (phone() ? 8 : 11) ? fam(pl(id).n) : pl(id).n) : ""); return l.map((x, i) => x && l.indexOf(x) !== l.lastIndexOf(x) ? pl(ids[i]).n.charAt(0) + ". " + fam(pl(ids[i]).n) : x); };
  const formArrow = p => p.frm >= 6.95 ? '<i class="fa up" role="img" aria-label="In good form" title="In good form"></i>' : p.frm > 0 && p.frm < 6.4 ? '<i class="fa dn" role="img" aria-label="Out of form" title="Out of form"></i>' : "";
  const inPos = (p, pos) => p.ovr - Math.round(M.penFor(p, pos));  // his rating in a place, before tiredness

  const bar0 = () => `<a class="lg" href="/" aria-label="Overplay"><img src="overplay-wordmark.png" alt="Overplay" height="16"></a><a class="bk" href="games">All games</a>`;
  function strip() {
    const S = M.S, c = club(S.user.tid), today = M.userFxToday(), cnt = { team: late() ? ending().length : 0, market: offers().length, club: mailN() };
    return `<header class="bar${U.tab === "today" ? " onhub" : ""}"><div class="brand">${bar0()}</div>${btn("tab", crest(c.id, 30) + `<span><b>${esc(c.n)}</b></span>`, { c: "clb", d: { t: "today" }, l: c.n + ", Central" })}<nav class="gtabs" aria-label="Game">${TABS.map(t => `<button type="button" data-a="tab" data-t="${t[0]}"${U.tab === t[0] ? ' aria-current="page"' : ""}>${t[1]}${cnt[t[0]] ? `<i class="n">${cnt[t[0]]}</i>` : ""}</button>`).join("")}</nav><p class="when"><b><i class="wdy">${wd(S.d)} </i>${dm(S.d)}<i class="yr1"> ${M.date(S.d).getUTCFullYear()}</i></b><span class="savemark${U.noSave || CL.bad ? " bad" : ""}">${savedTxt()}</span></p>${btn("advance", today ? "Match day" : "Continue", { c: "go" })}</header>${SUBS[U.tab] ? `<div class="mtabs">${subs(U.tab, U.sub[U.tab] || SUBS[U.tab][0][0])}${U.tab === "market" && !phone() ? mktLine() : ""}</div>` : ""}`;
  }
  // panels next to each other; on a phone one at a time, chosen with tabs
  function panes(id, items, c) {
    items = items.filter(Boolean); const on = (U.pt || {})[id], cur = items.some(x => x[0] === on) ? on : items[0][0];
    return `<div class="panes ${c || ""}" data-id="${id}" style="--n:${items.length}"><div class="ptabs" role="group">${items.map(x => btn("ptab", x[4] || x[1], { c: "", d: { p: id, v: x[0] }, on: x[0] === cur })).join("")}</div>${items.map(x => `<section class="pn${x[0] === cur ? " on" : ""}${x[3] ? " " + x[3] : ""}" data-p="${x[0]}"><h2>${x[1]}</h2><div class="pb" data-sc="${id}-${x[0]}">${x[2]}</div></section>`).join("")}</div>`;
  }
  const fill = (id, h, head, c) => `<section class="pn one ${c || ""}">${head || ""}<div class="pb" data-sc="${id}"${id === "fix" ? ' data-me="1"' : ""}>${h}</div></section>`;

  // contracts that run out at the end of this season: a manager who misses this loses half a team
  function ending() { const S = M.S; return S && S.user ? squad().filter(p => !p.own).concat((S.c[S.user.tid].lo || []).map(pl).filter(p => p && p.own === S.user.tid)).filter(p => !p.pre && p.ce != null && p.ce <= S.y).sort((a, b) => b.ovr - a.ovr) : []; }
  const late = () => M.date(M.S.d).getUTCMonth() <= 5;  // January to June: now it is urgent
  function openEnding() {
    U.talk = null; sheet("Contracts that end", () => { const l = ending(), S = M.S, c = club(S.user.tid); return `<div class="wh1"><h2 class="an">${l.length ? `${plural(l.length, "contract")} ${l.length > 1 ? "end" : "ends"} in June ${S.y + 1}` : "Nobody is running out"}</h2></div><p>${l.length ? `Without a new contract they leave for nothing. You can still pay ${money(Math.max(0, c.wb - M.wageBill(c.id)))} more a week.` : "Every player is under contract after this season."}</p><div class="pb endl" data-sc="ending"><ul class="deals">${l.map(p => { const w = M.renewDemand(p, c.id); return `<li>${face(p, 44)}<div><b>${plink(p, short(p.n))}</b><span>${p.pos}, ${M.age(p)}. Earns ${money(p.w)}, wants ${money(w.w)} a week for ${plural(w.y, "season")}</span></div>${ratep(p)}${btn("renew", "Renew", { c: "b", d: { id: p.id, l: 1 } })}</li>`; }).join("")}</ul></div>`; });
  }
  function endWarn() {  // the window opens by itself in January and again in April
    const S = M.S, mo = M.date(S.d).getUTCMonth(), k = S.y + (mo < 3 ? "a" : "b"); if (mo > 5 || U.sheet || U.tab !== "today" || S.user.cw === k || !ending().length) return; S.user.cw = k; openEnding();
  }

  function tops(n) { const seen = {}; return oneRace(M.topNews(n + 14)).filter(x => { const k = x.t + x.d; if (seen[k]) return false; return seen[k] = true; }).slice(0, n); }

  // ---------------- Central ----------------
  const MORE = {};
  const kv = k => `--c:${esc(k.f)};--ct:${esc(k.t)};--cs:${esc(k.s)}`;
  const five = tid => { const l = M.S.fx.concat(M.S.oldFx || []).filter(f => f.hg != null && (f.h === tid || f.a === tid)).sort((a, b) => a.d - b.d).slice(-5).map(f => resOf(f, tid)).join(""); return l ? formDots(l) : '<span class="nof">No matches yet</span>'; };
  function duel(h, a, kk, nm, x) { return `<div class="duel">${[h, a].map((t, i) => `<div class="hf" style="${kv(kk[i])}"><span class="cd">${crest(t, 200)}</span><b style="--len:${Math.max(6, ...nm[i].split(" ").map(w => w.length))}">${esc(nm[i])}</b>${x ? x(t) : ""}</div>`).join("")}</div>`; }
  function moodBox() {  // the dressing room, and what changed it lately
    const l = squad(), v = l.reduce((a, p) => a + (isFinite(p.mor) ? p.mor : 60), 0) / (l.length || 1), low = l.filter(p => p.mor < 35).sort((a, b) => a.mor - b.mor), m = (M.S.mgr.mood || []).filter(x => x[0] > M.S.d - 45).slice(-3).reverse();
    return `<h3>The dressing room</h3><p>${v >= 72 ? "The players are very happy." : v >= 58 ? "The mood is good." : v >= 45 ? "The mood is mixed." : "The mood is bad, and it shows on the pitch."}${low.length ? ` Unhappy: ${low.slice(0, 3).map(x => plink(x)).join(", ")}${low.length > 3 ? ` and ${low.length - 3} more` : ""}.` : ""}</p>${m.length ? `<ul class="pts moods">${m.map(x => `<li class="${x[1] > 0 ? "up" : x[1] < 0 ? "dn" : ""}">${esc(cap(x[2]))}<time>${dm(x[0])}</time></li>`).join("")}</ul>` : ""}`;
  }
  const dby = f => M.isDerby(f.h, f.a) ? '<i class="dby">Derby</i>' : "";
  function mainTile() {
    const S = M.S, tid = S.user.tid, f = M.nextUserFx(), n = f ? f.d - S.d : 0, f1 = f && f.first ? M.fxById(f.first) : null, D = M.date(S.d), L = f && S.leagues[f.c];
    const row = t => { const q = L ? posOf(t) : 0, p = L && L.tbl[t] && L.tbl[t][0]; return `<li>${crest(t, 64)}<b style="--len:${cname(t).length}">${esc(cname(t))}</b><span>${p ? M.ord(q) : ""}${five0(t)}</span></li>`; };
    return `<section class="hm"><span class="mbg" aria-hidden="true">${crest(tid, 200)}</span><h1>${wdl(S.d)} <span>${D.getUTCDate()} ${MONTHS[D.getUTCMonth()]}</span></h1>${f ? `<p class="hs">${n === 0 ? "Match day" : n === 1 ? "Next match tomorrow" : `Next match in ${n} days`}</p><p class="hc"><b>${esc(cap(stage(f)))}</b>${dby(f)}<span>${n > 0 ? dlong(f.d) + ", " : ""}${f.neutral ? "neutral ground" : f.h === tid ? "at home" : "away"}${f1 && f1.hg != null ? `. First leg ${f1.hg}–${f1.ag}` : ""}</span></p><ul class="ht">${row(f.h)}${row(f.a)}</ul>` : `<p class="hs">The season is over. ${M.slabel(S.y + 1)} starts on 1 July.</p>`}<div class="hg">${btn("advance", f && n === 0 ? "Go to the match" : "Continue", { c: "b hgo" })}${n > 0 || !f ? btn("skip", "Skip ahead", { c: "b2" }) : ""}${f ? btn("scout", f && "Opponent", { c: "b2 rp", d: { id: oppOf(f, tid) } }) : ""}</div>${waits()}</section>`;
  }
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], wdl = d => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][M.date(d).getUTCDay()];
  const five0 = tid => { const h = five(tid); return h.includes("nof") ? "" : h; };
  function waits() {  // what needs an answer, with the face it is about; the inbox is the last line
    const j = todo(), e = ending(), n = unread(), l = [], o = id => { const m = M.S.inbox.filter(x => x.i === +id)[0], a = m && m.act; return a && a.o && offer(a.o) ? pl(offer(a.o).pid) : null; }; if (e.length && late()) l.push([e[0], `${plural(e.length, "contract")} ${e.length > 1 ? "end" : "ends"} in June ${M.S.y + 1}.`, btn("ending", "Renew", { c: "b2" })]);
    j.slice(0, 3 - l.length).forEach(x => l.push([x.a === "doswap" ? pl(x.d.id) : x.a === "mail" ? o(x.d.id) : null, x.t, btn(x.a, x.l, { c: "b2", d: x.d })]));
    return `<ul class="hw">${l.map(x => `<li>${x[0] ? face(x[0], 36) : `<i class="dot"></i>`}<p>${esc(x[1])}</p>${x[2]}</li>`).join("")}<li class="ibl"><i class="dot${n ? " on" : ""}"></i>${btn("go", n ? `${plural(n, "new message")}` : "Inbox", { c: "ln", d: { t: "club", s: "messages" } })}</li></ul>`;
  }
  function tableTile() { const S = M.S, c = club(S.user.tid), L = S.leagues[c.lg], t = M.leagueTable(c.lg), at = Math.max(0, Math.min(t.length - 5, t.indexOf(c.id) - 2)); return `<section class="tile stand"><header><h2>${btn("go", esc(L.name), { c: "tl", d: { t: "fixtures", s: "tables" } })}</h2></header><div class="pb"><table class="tb"><thead><tr><th></th><th class="l">Club</th><th>P</th><th>+/−</th><th>Pts</th></tr></thead><tbody>${t.slice(at, at + 5).map((x, i) => { const j = at + i, r = L.tbl[x], g = r[4] - r[5]; return `<tr${x === c.id ? ' class="me"' : ""}><td>${j + 1}</td><td class="l"><span class="cl">${crest(x, 20)}${esc(cname(x))}</span></td><td>${r[0]}</td><td>${g > 0 ? "+" + g : g}</td><td><b>${r[6]}</b></td></tr>`; }).join("")}</tbody></table></div></section>`; }
  function newsTile() { const l = tops(4); U.nw = l.length ? (U.nw || 0) % l.length : 0; return `<section class="tile nws" id="nws">${newsInner(l)}</section>`; }
  function newsInner(l) { const n = l[U.nw || 0]; if (!n) return `<div class="nt"><h3>News</h3><p>Quiet so far.</p></div>`; return `${newsPic(n, 1) || '<span class="np crs"></span>'}<div class="nt"><h3>${btn("news", esc(n.t), { c: "nh", d: { v: U.nw } })}</h3><p>${esc(n.b)}</p><div class="dotr">${l.map((x, i) => btn("nw", "", { c: "", d: { v: i }, on: i === U.nw, l: "Story " + (i + 1) })).join("")}<time>${dm(n.d)}</time></div></div>`; }
  function boardTile() {
    const S = M.S, v = S.mgr.conf; return `<section class="tile brd"><header><h2>${btn("go", "Board", { c: "tl", d: { t: "club", s: "board" } })}</h2></header><div class="meter" role="img" aria-label="Board confidence ${v} of 100"><i class="${tone(v, 55, 30)}" style="width:${v}%"></i></div><p class="why1">${esc(confWord(v))}${v < 55 && S.mgr.why && S.mgr.why.length ? " " + esc(cap(S.mgr.why[0])) + "." : ""}</p><ul class="goals">${S.obj ? S.obj.list.slice().sort((a, b) => b.w - a.w).slice(0, 2).map(o => { const x = M.objStatus(o); return `<li class="${x[0] >= 0.8 ? "g" : x[0] >= 0.45 ? "y" : "r"}"><b>${esc(o.t)}</b><span>${esc(x[1])}</span></li>`; }).join("") : ""}</ul></section>`;
  }
  function todayView() { return `<div class="hub">${mainTile()}${newsTile()}${tableTile()}${boardTile()}</div>`; }
  setInterval(() => { if (U.screen !== "game" || U.tab !== "today" || U.sheet || U.pre || U.live || U.post || U.review || calm() || !M.S || !M.S.user) return; const e = $("#nws"); if (!e || e.matches(":hover") || e.contains(document.activeElement)) return; const l = tops(4); if (l.length < 2) return; U.nw = ((U.nw || 0) + 1) % l.length; e.innerHTML = newsInner(l); }, 8000);

  // ---------------- the line-up: pitch and players in one screen ----------------
  const PK = y => (phone() ? 0.86 : 0.74) + (phone() ? 0.14 : 0.26) * y / 100, PX = (x, y) => 50 + (x - 50) * PK(y);
  const pitchLines = () => { const P = l => "M" + l.map(q => PX(q[0], q[1]).toFixed(2) + " " + q[1]).join("L"), C = Array.from({ length: 41 }, (_, i) => [50 + 13 * Math.cos(i * Math.PI / 20), 41 + 9 * Math.sin(i * Math.PI / 20)]); return `<svg class="bl pv" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="gr" d="${P([[1, 1], [99, 1], [99, 99], [1, 99]])}Z"/><path d="${P([[1, 1], [99, 1], [99, 99], [1, 99]])}Z${P([[1, 41], [99, 41]])}${P([[21, 99], [21, 82], [79, 82], [79, 99]])}${P([[36, 99], [36, 93], [64, 93], [64, 99]])}${P([[21, 1], [21, 8], [79, 8], [79, 1]])}${P(C)}"/></svg>`; };
  const SP = {};
  function spots(f, F) {  // the shape on the pitch, pushed apart until no two shirts touch
    if (SP[f]) return SP[f]; const wide = x => { const d = Math.abs(x - 50), g = x < 50 ? -1 : 1; return 50 + g * (d === 0 ? 0 : d < 11 ? 17 : d < 15 ? 15 : d < 23 ? Math.max(d, 21) : d > 29 ? 39 : d); }, P = F.map(s => [4 + wide(s[1]) * 0.92, s[0] === "GK" ? 90.5 : 80 - s[2] * 0.8]);
    for (let n = 0; n < 400; n++) P.forEach((a, i) => P.forEach((b, j) => { if (j <= i) return; const dx = Math.abs(a[0] - b[0]), dy = b[1] - a[1]; if (dx > 18.1 || Math.abs(dy) >= 17.9) return; const up = F[j][2] >= F[i][2] ? -1 : 1, m = (17.9 - Math.abs(dy)) / 2; [[i, -up], [j, up]].forEach(q => { if (F[q[0]][0] !== "GK") P[q[0]][1] = M.clamp(P[q[0]][1] + q[1] * m, 9, 72.6); }); }));
    return SP[f] = P;
  }
  // where a man can go: one dashed place for every position that is still open, as far from the others as it gets
  const TOP = { RB: [[84, 26]], RWB: [[88, 40]], CB: [[50, 18], [50, 13], [72, 20], [28, 20], [62, 20], [38, 20]], LB: [[16, 26]], LWB: [[12, 40]], CDM: [[50, 38], [64, 37], [36, 37], [57, 32], [43, 32], [50, 31], [72, 36], [28, 36]], RM: [[86, 54], [82, 60]], CM: [[50, 51], [66, 50], [34, 50], [76, 45], [24, 45], [50, 57], [62, 57], [38, 57]], CAM: [[50, 65], [68, 65], [32, 65], [62, 60], [38, 60], [50, 60]], LM: [[14, 54], [18, 60]], RW: [[82, 76], [86, 68]], ST: [[50, 86], [66, 84], [34, 84], [64, 88], [36, 88]], LW: [[18, 76], [14, 68]] };
  function holes(form, F, pos, i) {
    const l = F.map(s => s[0]), put = [], out = []; Object.keys(TOP).forEach(p => {
      const ok = i >= 0 ? l[i] !== p && l[i] !== "GK" && !M.shapeFault(l.map((q, j) => j === i ? p : q)) : true; if (i >= 0 && !ok) return;
      let best = null, bv = 0; TOP[p].forEach(q => { const x = 4 + q[0] * 0.92, y = 80 - q[1] * 0.8, v = Math.min(14, ...pos.map(a => Math.max(Math.abs(a[0] - x) - 2, Math.abs(a[1] - y) + 1)), ...put.map(a => Math.hypot(a[0] - x, a[1] - y) + 1)); if (v > bv + 0.5) { bv = v; best = [x, y]; } });
      if (best && bv >= 8.5) { put.push(best); out.push({ p, x: best[0], y: best[1] }); }
    }); return out;
  }
  function board(o) {  // o: {form, slots, tid, quiet}. The number on a shirt is the overall; what lowers it is shown next to it
    const F = M.shape11(o.form), k = kitOf(o.tid), sel = U.sel, lv = o.live || null, cand = !o.quiet && sel && sel.k !== "xi" ? pl(getSlot(sel.k, sel.i)) : null, nm = boardNames(o.slots);
    const pos = spots(o.form, F), free = o.quiet ? [] : holes(o.form, F, pos, sel && sel.k === "xi" ? sel.i : -1);
    const gains = cand ? F.map((s, i) => { const p = pl(o.slots[i]); return inPos(cand, s[0]) - (p ? inPos(p, s[0]) : 40); }) : null, fits = cand ? F.map(s => M.penFor(cand, s[0]) <= 4) : null;
    return `<div class="board${o.quiet ? " quiet" : ""}${cand ? " picking" : ""}${sel && sel.k === "xi" && !o.quiet ? " moving" : ""}">${pitchLines()}${free.map(x => `<button type="button" class="spot${x.off ? " off" : ""}" style="left:${PX(x.x, x.y).toFixed(1)}%;top:${x.y.toFixed(1)}%" data-a="pick" data-k="to" data-i="${x.p}" data-drop="to:${x.p}" aria-label="Move him to ${POSN[x.p]}">${x.p}</button>`).join("")}${F.map((s, i) => {
      const p = pl(o.slots[i]), st = `left:${PX(pos[i][0], pos[i][1]).toFixed(1)}%;top:${pos[i][1].toFixed(1)}%`;
      const at = o.quiet ? (p ? `data-a="player" data-id="${p.id}"` : "disabled") : `data-a="pick" data-k="xi" data-i="${i}" data-drop="xi:${i}"${p ? ` data-drag="xi:${i}"` : ""}`;
      if (!p) return `<button type="button" class="tk empty${fits && fits[i] ? " fit" : ""}" style="${st}" ${at}><span class="hole">${s[0]}</span><b>Empty</b></button>`; const w = lv && lv(p);
      const out = w ? "" : lastPlayed(p), pen = Math.round(M.penFor(p, s[0])), on = !o.quiet && sel && sel.k === "xi" && sel.i === i, d = gains ? gains[i] : 0;
      const mark = out ? `<i class="w">${p.inj > 0 ? "Injured" : "Banned"}</i>` : w && w.hurt ? `<i class="w">Hurt</i>` : cand ? `<i class="df ${d > 0 ? "up" : d < 0 ? "dn" : ""}">${d > 0 ? "+" + d : d === 0 ? "=" : "−" + -d}</i>` : pen > 0 ? `<i class="w" title="${esc(cap(POSN[p.pos]))} playing as ${esc(POSN[s[0]])}"><u>${s[0]} </u>−${pen}</i>` : "";
      return `<button type="button" class="tk${on ? " on" : ""}${out ? " out" : ""}${fits && fits[i] ? " fit" : ""}" style="${st}" ${at} aria-label="${esc(`${p.n}, ${POSN[s[0]]}, overall ${p.ovr}${pen ? ", " + pen + " points less here" : ""}${out ? ", " + out : ""}`)}"><span class="fb2">${face(p, 44)}${w && w.rt ? mrate(w.rt) : nbox(p.ovr)}${w && w.yc ? '<i class="yc" role="img" aria-label="Booked"></i>' : ""}${w && w.on ? '<i class="cmg">On</i>' : ""}</span><b${nm[i].length > 10 ? ' class="lgn"' : ""}>${esc(nm[i])}${w ? "" : formArrow(p)}</b>${o.quiet ? "" : energy(w ? w.st : p.fit)}${mark}</button>`;
    }).join("")}</div>`;
  }
  function prow(p, k, i, diff) {
    const sel = U.sel && U.sel.k === k && U.sel.i === i, out = lastPlayed(p);
    return `<button type="button" class="pr${sel ? " on" : ""}${out ? " out" : ""}${diff && diff.fit ? " fit" : ""}" data-a="pick" data-k="${k}" data-i="${i}" data-drag="${k}:${i}" data-drop="${k}:${i}">${face(p, 32)}<span class="nm"><b>${esc(short(p.n))}${formArrow(p)}</b><span>${out || `${posn(p)}, ${M.age(p)}`}</span></span>${diff ? `<i class="dl ${diff.d > 0 ? "up" : diff.d < 0 ? "dn" : ""}">${diff.d > 0 ? "+" + diff.d : diff.d === 0 ? "=" : "−" + -diff.d}</i>` : ""}${energy(p.fit)}${ratep(p)}</button>`;
  }
  const avgXI = (ids) => { const l = ids.map(pl).filter(Boolean); return l.length ? Math.round(l.reduce((t, p) => t + p.ovr, 0) / l.length) : 0; };
  function teamCore() {
    fixUser(); const S = M.S, A = TM(), F = M.shape11(A.form), f = M.nextUserFx(), sel = U.sel, side = U.side || "men", G = U.tpos || "", inG = p => !G || [p.pos].concat(also(p)).some(x => M.GROUP[x] === G);
    const best = safe(() => M.pickLineup(A.tid, A.form).slots.some((id, i) => id !== A.xi[i]), false), sp = sel && sel.k === "xi" ? pl(A.xi[sel.i]) : null, pos = sel && sel.k === "xi" ? F[sel.i][0] : "", other = sel && sel.k !== "xi" ? pl(getSlot(sel.k, sel.i)) : null;
    let panel, bar = "";
    if (sel) bar = `<div class="pickbar">${sel.k === "xi" ? `<p>${sp ? `<b>${esc(short(sp.n))}</b>: tap who replaces him, or a dashed place.` : `Who plays <b>${POSN[pos]}</b>?`}</p>${sp ? btn("player", "Profile", { c: "b2", d: { id: sp.id } }) : ""}` : `<p>Where does <b>${esc(other ? short(other.n) : "he")}</b> play?</p>${other ? btn("player", "Profile", { c: "b2", d: { id: other.id } }) : ""}`}${btn("unpick", "Cancel", { c: "tx" })}</div>`;
    if (side === "plan") { const t = f ? scout(oppOf(f, A.tid)) : null; panel = (t && t.tip ? `<p class="tip"><b>${esc(cname(oppOf(f, A.tid)))} next.</b> ${esc(t.tip)}</p>` : "") + planList(A.tac, "tac"); }
    else if (side === "set") {
      const s0 = A.setp || {}, sl = sel && sel.k === "xi" ? sel.i : -1;
      panel = `<h3>Captain and set pieces</h3><div class="setg">${[["cap", "Captain"], ["pen", "Penalties"], ["fk", "Free kicks"], ["ck", "Corners"]].map(x => `<label class="f"><span>${x[1]}</span><select data-k="setp" data-s="${x[0]}"><option value="">Coach decides</option>${A.xi.filter(Boolean).map(id => `<option value="${id}"${s0[x[0]] === id ? " selected" : ""}>${esc(pl(id).n)}</option>`).join("")}</select></label>`).join("")}</div><h3>Every player's job</h3><div class="jobs2">${A.xi.map((id, i) => { const p = pl(id), ops = INST[F[i][0]]; if (!p || !ops) return ""; const v = (A.inst || {})[i] || ""; return `<label class="f row${i === sl ? " on" : ""}"><span>${F[i][0]} <b>${esc(short(p.n))}</b></span><select data-k="inst" data-i="${i}">${[""].concat(ops).map(x => `<option value="${x}"${x === v ? " selected" : ""}>${INS[x][0]}</option>`).join("")}</select></label>`; }).join("")}</div>`;
    } else {
      const df = p => pos ? { d: inPos(p, pos) - (sp ? inPos(sp, pos) : 40), fit: M.penFor(p, pos) <= 4 && M.available(p) } : null, B = A.bench.map((id, i) => [pl(id), "bench", i]), R = reserves().map((p, i) => [p, "res", i]), ord = l => pos ? l.slice().sort((a, b) => (df(b[0]).fit - df(a[0]).fit) || df(b[0]).d - df(a[0]).d) : l, row = x => prow(x[0], x[1], x[2], df(x[0]));
      panel = bar || `<div class="posf">${[["", "All"], ["GK", "Keepers"], ["DEF", "Defence"], ["MID", "Midfield"], ["ATT", "Attack"]].map(x => btn("tpos", x[1], { c: "", d: { v: x[0] }, on: G === x[0] })).join("")}</div>`;
      const b = ord(B).filter(x => pos || inG(x[0])), r = ord(R).filter(x => pos || inG(x[0]));
      panel += `<h3>Bench<small>${A.bench.length} of 9</small></h3><div class="rows">${b.map(row).join("")}${A.bench.length < 9 ? `<button type="button" class="pr add" data-a="pick" data-k="bench" data-i="${A.bench.length}" data-drop="bench:${A.bench.length}">Free place</button>` : ""}</div>${r.length ? `<h3>Not in the squad for the match</h3><div class="rows">${r.map(row).join("")}</div>` : ""}`;
    }
    return `<div class="team"><section class="pn pit"><div class="tbar"><label class="f row"><span>Shape</span><select data-k="form">${shapeOpts(A.form)}</select></label><p class="avg">Team <b>${avgXI(A.xi)}</b></p>${btn("best", best ? "Best eleven" : "Best eleven picked", { c: "b2", off: !best })}</div>${board({ form: A.form, slots: A.xi, tid: A.tid })}</section><section class="pn sidep">${`<div class="stabs">${seg("side", [["men", "Players"], ["plan", "Tactics"], ["set", "Roles"]], side, {}, "Show")}</div>`}<div class="pb" data-sc="team-${side}">${panel}</div></section></div>`;
  }

  // ---------------- before the match: both teams, the report and the plan ----------------
  function preView() {
    const S = M.S, f = M.userFxToday(), tid = S.user.tid, opp = oppOf(f, tid), R = scout(opp), A = TM(), same = samePlan(A.tac, R.plan), stake = safe(() => stakes(f, opp), ""), f1 = f.first ? M.fxById(f.first) : null, kk = P2D.kitPair(club(f.h), club(f.a)); let way = "kick"; try { way = localStorage.getItem("opmgr-way") || "kick"; } catch (e) { } fixUser(); const lu = M.userLineup(false);
    const s0 = R.strong[0] || "", star = R.xi.filter(id => pl(id) && s0.includes(pl(id).n))[0] || R.danger[0];  // the man in the picture is the man in the sentence
    const outs = lu.notes.filter(x => / comes (in|up) /.test(x)), bk = (S.user.back || []).map(pl).filter(p => p && lu.slots.includes(p.id));
    const side = `${bk.length || outs.length ? `<p class="bck">${bk.length ? `<b>${esc(list(bk.map(p => short(p.n))))}</b> can play again and ${bk.length > 1 ? "are" : "is"} back in your team. ` : ""}${outs.length ? esc(outs.join(". ")) + "." : ""}</p>` : ""}<p class="opl">${esc(oppLine(opp, R, 0))}</p>${stake ? `<p>${esc(stake)}</p>` : ""}${star || s0 ? `<h3>Watch out for</h3>${star ? dangerRow({ danger: [star] }) : ""}${s0 ? `<p>${esc(s0)}</p>` : ""}` : ""}${R.weak.length ? `<h3>Your chance</h3><p>${esc(R.weak[0])}</p>` : ""}<p class="acts">${R.plan && !same ? btn("useplan", "Use the coach's plan", { c: "b2" }) : ""}${btn("scout", "Full report", { c: "b2", d: { id: opp } })}</p>`;
    const chg = btn("pregoto", "Change", { c: "b2 chg", l: "Change the line-up or the tactics" });
    return `<div class="pre"><header class="vsb"><div style="${kv(kk[0])}">${crest(f.h, 56)}<b>${esc(cname(f.h))}</b></div><p><strong>${esc(cap(stage(f)))}${dby(f)}</strong><span>${dlong(f.d)}, ${f.neutral ? "neutral ground" : f.h === tid ? "at home" : "away"}${f1 && f1.hg != null ? `. First leg ${f1.hg}–${f1.ag}` : ""}</span></p><div style="${kv(kk[1])}"><b>${esc(cname(f.a))}</b>${crest(f.a, 56)}</div></header>
      ${panes("pre", [["you", `Your line-up<small>${esc(M.shapeName(A.form))}, ${avgXI(lu.slots)}</small>${chg}`, board({ form: A.form, slots: lu.slots, tid, quiet: 1 }), "brdp", "Your line-up"], ["side", esc(cname(opp)), side, "sidep"]], "p2")}
      <div class="acts4 fv3">${btn("kick", "<b>Play match</b><span>Watch it from above</span>", { c: way === "slow" ? "" : "big" })}${btn("slow", "<b>Slow simulation</b><span>Minute by minute, you decide</span>", { c: way === "slow" ? "big" : "" })}${btn("instant", "<b>Just the result</b><span>No watching</span>", { c: "" })}</div><p class="bkl">${btn("preback", "Back to Central", { c: "tx" })}</p></div>`;
  }
  function mdayView() { const S = M.S, f = M.userFxToday(), opp = oppOf(f, S.user.tid); return `<header class="bar md">${btn("mdback", "Back to the match", { c: "b2" })}<p class="mdt">${crest(S.user.tid, 26)}<b>For this match only</b>${crest(opp, 26)}</p>${btn("kick", "Play match", { c: "go" })}</header><div class="scr">${teamCore()}</div>`; }

  // ---------------- papers: offers and contracts, signed by both ----------------
  const pick = (k, label, v, o) => { o = o || {}; const h = d => `<button type="button" data-a="${o.act || "step"}" data-k="${k}" data-d="${d}" aria-label="${d < 0 ? "Less" : "More"}: ${esc(label)}"><svg viewBox="0 0 10 12" width="13" height="15" aria-hidden="true"><path d="${d < 0 ? "M10 0L0 6l10 6z" : "M0 0l10 6L0 12z"}" fill="currentColor"/></svg></button>`; return `<div class="slr${o.on ? " on" : ""}" data-slr><span>${label}</span><div>${h(-1)}${o.type ? `<input data-k="t${k}" value="${esc(v)}" inputmode="decimal" autocomplete="off" aria-label="${esc(label)}">` : `<b aria-live="polite">${v}</b>`}${h(1)}</div></div>`; };
  const line2 = (l, v) => `<div class="ln2"><span>${l}</span><b>${v}</b></div>`;
  const talkLog = l => l.length ? `<ul class="tlg">${l.slice(-3).map(x => `<li class="${x[0] ? "me" : ""}"><b>${x[0] ? "You" : esc(x[2])}</b> ${esc(x[1])}</li>`).join("")}</ul>` : "";
  function bidTypes(p) { return (M.windowOpen() ? [["buy", "Buy"], ["loan", "Loan"], ["ltb", "Loan, then buy"]] : []).concat(M.canDeal(p, "pre").ok ? [["pre", "Free in July"]] : []); }
  const parseSum = s => { const m = String(s).toLowerCase().replace(/[€\s]/g, "").replace(",", ".").match(/^(\d+(?:\.\d+)?)(m|k|b)?/); if (!m) return null; const n = +m[1]; return Math.round(n * (m[2] === "m" ? 1e6 : m[2] === "k" ? 1e3 : m[2] === "b" ? 1e9 : 1)); };

  // ---------------- Transfers ----------------
  function mktLine() { const S = M.S, k = M.market(), c = club(S.user.tid), n = k.days; return `<div class="mkt ${k.open ? "open" : "shut"}"><p title="${esc(k.text)}"><b>${k.open ? (k.until === S.d ? "Deadline day" : cap(k.kind) + " market open") : "Market closed"}</b> <span>${k.open ? (k.until === S.d ? "Closes tonight" : `Closes ${dm(k.until)}, ${n === 1 ? "tomorrow" : n + " days left"}`) : `Opens ${dm(k.next)}. Players without a club can still sign`}</span></p><dl><div><dt>Transfers</dt><dd>${money(c.tb)}</dd></div><div><dt>Wages a week</dt><dd>${money(room())}</dd></div></dl></div>`; }
  // ---------------- Season ----------------
  function newsView() {
    const f = U.newsf || "all", T = { all: "Top stories", mine: "Your club", transfers: "Transfers", result: "Results", title: "Trophies", awards: "Awards", coach: "Coaches", injury: "Injuries" }, me = M.S.user.tid, n = f === "all" ? tops(30) : news().filter(x => f === "mine" ? (x.tids || x.c || []).includes(me) : x.g === f).slice(0, 50), i = Math.min(U.nsel || 0, n.length - 1);
    return `<div class="chs">${Object.keys(T).map(k => btn("newsf", T[k], { c: "", d: { v: k }, on: f === k })).join("")}</div>${n.length ? `<div class="nwv">${story(n[i], 1)}<section class="pn"><div class="pb" data-sc="news-${f}"><ul class="nls">${n.map((x, j) => `<li>${btn("nsel", `${newsPic(x) || '<span class="np crs"></span>'}<span><b>${esc(x.t)}</b><time>${dm(x.d)}</time></span>`, { c: "", d: { v: j }, on: j === i })}</li>`).join("")}</ul></div></section></div>` : fill("news0", `<p class="none">Nothing of this kind yet.</p>`)}`;
  }

  // ---------------- keyboard: arrows move, Enter opens, Esc goes back ----------------
  function arrows(e) {
    const D = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!D || e.altKey || e.metaKey || e.ctrlKey) return false; const t = e.target, tg = t.tagName; if (tg === "SELECT" || (tg === "INPUT" && (D[0] || t.type === "search"))) return false;
    const box = $("#mg .sheet") || root, row = t.closest && t.closest("[data-slr]"); if (row && D[0]) { const b = row.querySelectorAll("button")[D[0] < 0 ? 0 : 1]; if (b) b.click(); return true; }
    const all = [...box.querySelectorAll("button:not([disabled]),input,select,a[href]")].filter(x => x.offsetParent && x !== t && !(row && row.contains(x))); if (!box.contains(t) || t === document.body) { const f = box.querySelector(".tile .b,.go,.b,button"); if (f) f.focus(); return true; }
    const r = t.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let best = null, bv = 1e9; all.forEach(x => { const q = x.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy, a = dx * D[0] + dy * D[1], c = Math.abs(dx * D[1]) + Math.abs(dy * D[0]); if (a < 4) return; const v = a + c * 2.4; if (v < bv) { bv = v; best = x; } });
    if (best) { best.focus(); best.scrollIntoView({ block: "nearest", inline: "nearest" }); } return true;
  }

  // ================ PLAYER CARD, SQUAD REPORT, SEARCH, SHORTLIST, OFFER FOLDERS ================
  const nbox = (v, c) => `<b class="nb ${v >= 85 ? "q5" : v >= 75 ? "q4" : v >= 65 ? "q3" : v >= 50 ? "q2" : "q1"} ${c || ""}">${v}</b>`;
  const bandOf = p => p.tid && club(p.tid) ? kitOf(p.tid) : { f: "#4a4163", s: "#c3b2ff", t: "#ffffff" };
  function photo(p) { const k = bandOf(p); return hasFace(p) ? `<span class="pho2">${OPFace.html(p.id, p.n, 160)}</span>` : `<span class="pho2 noph2" style="background:${esc(k.f)};color:${esc(k.t)}">${esc(initials(p))}</span>`; }
  function pcard(p) {
    const k = bandOf(p), f = p.frm, mt = tone(p.mor, 45, 28);
    return `<div class="pcard" style="${kv(k)}"><header>${p.tid ? crest(p.tid, 40) : ""}<div><b>${esc(p.n)}</b><span>${p.tid ? esc(cname(p.tid)) : "No club"}</span></div></header><div class="pcb">${photo(p)}<dl><div class="t"><dt>OVR</dt><dd>${p.ovr}</dd></div><div class="t"><dt>POS</dt><dd${also(p).length ? ` class="two" title="${esc(cap(POSN[p.pos]) + ", also " + also(p).map(x => POSN[x]).join(", "))}"` : ""}>${p.pos}${also(p).length ? `<small>${also(p).slice(0, 3).join(" ")}</small>` : ""}</dd></div><div class="t"><dt>AGE</dt><dd>${M.age(p)}</dd></div><div class="w"><dt>Value</dt><dd>${money(M.value(p))}</dd></div><div class="w"><dt>Form</dt><dd class="${f >= 6.95 ? "g" : f >= 6.4 || !f ? "y" : "r"}">${cap(formWord(f || 6.7))}</dd></div><div class="w"><dt>Morale</dt><dd class="${mt}">${p.tid && !p.ya ? cap(moodWord(p.mor)) : "Not known"}</dd></div></dl></div></div>`;
  }
  const BIG = new Set([5,6,9,17,23,29,33,44,69,78,86,95,98,109,126,133,134,153,166,168,169,184,194,198,207,217,219,231,233,240,241,247,249,257,264,269,272,278,280,281,283,284,289,290,293,306,312,328,369,372,399,415,454,483,497,502,509,511,519,524,526,532,533,538,542,544,545,549,556,557,563,567,573,617,619,622,626,629,631,636,637,643,644,653,656,702,714,715,723,726,730,744,745,753,754,756,757,762,778,782,792,794,807,833,842,851,855,862,863,875,876,882,886,889,895,897,903,907,909,925,927,931,963,971,972,978,984,1095,1096,1100,1119,1125,1135,1138,1139,1140,1145,1146,1148,1149,1150,1153,1157,1159,1161,1165,1231,1243,1257,1271,1323,1337,1358,1361,1417,1422,1445,1454,1455,1457,1460,1462,1464,1465,1468,1485,1496,1561,1578,1600,1622,1627,1640,1697,1800,1807,1844,1864,1904,1924,1934,1942,1946,2032,2068,2165,2194,2204,2218,2252,2278,2279,2285,2286,2287,2291,2298,2413,2449,2467,2489,2598,2669,2724,2725,2729,2735,2762,2780,2799,2802,2806,2810,2864,2869,2887,2897,2915,2920,2926,2932,2937,3246,3406,3638,5996,6002,6009,6231,6503,6610,6716,7318,7327,7328,7332,7334,7562,8489,8492,8543,8574,9363,9971,10077,10097,10135,10238,11379,12724,13736,14701,15622,15870,15908,15911,16367,17597,18592,18744,18766,18778,18784,18846,18872,18883,18906,18929,18959,18963,18967,18970,18979,19030,19088,19163,19170,19187,19191,19192,19201,19221,19235,19245,19263,19281,19298,19337,19354,19428,19465,19495,19524,19545,19549,19586,19599,19617,19720,19760,19959,20093,20589,20638,20649,20689,20696,20995,21004,21138,21393,21509,21694,21997,22090,22136,22147,22160,22221,22222,22224,22236,22254,24760,24807,24845,24903,24953,25004,25073,25108,25126,25158,25282,25287,25297,25342,25368,25391,25458,25916,25917,25918,25927,26232,26243,26300,26301,26315,26475,26644,30399,30407,30415,30417,30425,30432,30435,30441,30497,30504,30544,30558,30765,30776,30784,30937,31009,31010,31042,31056,31146,31156,31173,32862,32893,35544,36776,36798,36922,37127,37143,37155,37604,37749,38695,38734,38735,38746,38749,38750,39043,39064,39071,39145,41103,41104,41144,41150,41585,41621,44814,45826,46672,46731,46746,46815,47181,47237,47254,47270,47294,47296,47301,47311,47315,47323,47348,47380,47400,47438,47439,47516,47519,47522,47582,47969,48119,48389,48392,48648,49866,50739,50856,51016,53535,61431,61837,63274,64003,66019,66275,66407,66817,67943,67971,70100,70747,72155,73868,80296,80552,80752,81573,85041,90590,94562,106725,115589,116117,118307,122734,125171,125743,126640,126949,127609,127817,128398,128533,128768,128772,129033,129681,129711,129718,129791,130423,133185,133609,133729,134590,135068,135505,136723,137210,137303,137721,138780,138787,138816,138835,138908,141901,142959,143648,147831,147859,149551,152654,152849,152856,152953,152967,152982,153430,156477,157052,157997,158054,158644,158694,158698,161585,161661,161671,161747,161800,161897,161904,161907,161922,161928,161933,161939,161945,161948,162007,162012,162033,162037,162123,162141,162188,162267,162453,162489,162498,162511,162590,163004,163189,174918,177665,178077,179685,180496,181421,181812,182219,182718,183799,183849,184226,194536,195100,195103,195106,196855,198654,199089,199578,200139,202501,202696,202736,203224,203474,203762,204039,204043,206254,226803,237129,262845,263482,263538,265595,265820,266657,268341,270139,270509,270510,271444,274300,275651,277003,277306,278370,278392,280074,282126,283058,284230,284300,284322,284428,284457,284492,284797,286711,288006,288699,290549,291649,291964,294184,294684,295026,295793,296667,301528,304228,304853,305834,307123,307835,308689,309792,311067,312840,312964,313245,313353,314511,315237,319572,322560,322984,323935,323936,326102,326757,327631,327659,328033,328089,328105,329578,329715,329728,331832,335051,335056,335094,336585,336657,336671,338735,338751,340077,340151,340153,340573,340626,342022,342063,342918,343027,343202,343320,345388,345808,347211,347316,348205,348568,350037,350856,354753,356041,360114,361385,361497,365331,368030,368737,374058,377122,383685,383780,386828,387521,387643,391822,396623,400948,401073,407806,409303,414359,425714,433396,446249,452685,505295,513776]);
  function portrait(p) { const k = bandOf(p); return hasFace(p) ? `<span class="por"><img src="${BIG.has(p.id) ? "pfb/" + p.id + ".webp" : "pf/" + p.id + ".jpg"}" alt="${esc(p.n)}" decoding="async"></span>` : `<span class="por ini" style="background:${esc(k.f)};color:${esc(k.t)}">${esc(initials(p))}</span>`; }
  function hero(p) {  // the man himself: photo, name, overall, and what you want to know first
    const k = bandOf(p), f = p.frm, mt = tone(p.mor, 45, 28);
    return `<div class="hero" style="${kv(k)};--gl:${esc(P2D.onNight(k.f))}">${p.tid ? `<span class="mbg" aria-hidden="true">${crest(p.tid, 200)}</span>` : ""}${portrait(p)}<div class="hx"><h2>${esc(p.n)}</h2><p>${p.tid ? crest(p.tid, 22) + esc(cname(p.tid)) : "No club"}</p><p>${cap(POSN[p.pos])}${also(p).length ? " (" + also(p).slice(0, 3).join(", ") + ")" : ""}, ${M.age(p)}${p.gen ? ", generated" : ""}</p><p class="hv"><b>${money(M.value(p))}</b>${p.tid && !p.ya ? `<span class="${mt === "g" ? "gt" : mt === "y" ? "yt" : "rt"}">${cap(moodWord(p.mor))}</span>` : ""}<span class="${f >= 6.95 ? "gt" : f >= 6.4 || !f ? "" : "rt"}">Form ${formWord(f || 6.7)}</span></p></div><strong class="ho">${p.ovr}</strong></div>`;
  }
  const six = p => { const gk = p.pos === "GK", n = gk ? M.ATTR.gk : M.ATTR.out; return `<div class="six">${n.map((x, i) => `<div><span>${ATN[x]}</span><b class="${p.at[i] >= 75 ? "hi" : p.at[i] < 55 ? "lo" : ""}">${p.at[i]}</b></div>`).join("")}</div>`; };
  function mcard(p) {  // beside the list in Transfers
    if (!p) return ""; const b = bestOf(p, vsAll()), d = b.d, on = M.S.tr.short.includes(p.id), x = M.canDeal(p, p.tid ? "buy" : "free"), pr = p.tid ? M.canDeal(p, "pre") : { ok: false }, no = x.ok || pr.ok ? "" : x.why;
    return `${hero(p)}<div class="mcb">${six(p)}${pside(p)}${d == null ? "" : `<div class="pside agn"><div class="ar"><span>Against ${esc(short(b.v.p.n))}, your ${POSN[b.v.slot] || "man there"}</span><b class="${d > 0 ? "gt" : d < 0 ? "rt" : ""}">${d > 0 ? "+" + d : d === 0 ? "Just as good" : "−" + -d}</b></div></div>`}</div><div class="acts2">${btn("bid", !p.tid ? "Offer a contract" : x.ok || !pr.ok ? "Make an offer" : "Offer a pre-contract", { d: { id: p.id }, off: !!no })}${btn("player", "Full profile", { c: "b2", d: { id: p.id } })}</div>${no ? `<p class="note">${esc(no)}</p>` : ""}`;
  }
  function mktSel(id, scroll) { const p = pl(id), c = $("#mcard"); if (!p || !c) return ACT.player({ id }); U.msel = p.id; c.innerHTML = mcard(p); root.querySelectorAll(".mlist tr[data-id]").forEach(r => { const on = +r.dataset.id === p.id; r.setAttribute("aria-selected", on); if (on && scroll) r.scrollIntoView({ block: "nearest" }); }); }
  const AG = [["Attack", [1, 3, 2]], ["Defence", [4]], ["Physical", [0, 5]]], AGK = [["Goalkeeping", [0, 1, 3, 5]], ["On the ball", [2]], ["Physical", [4]]];
  function skills(p) {
    const gk = p.pos === "GK", names = gk ? M.ATTR.gk : M.ATTR.out, mine = M.S.user && p.tid === M.S.user.tid, cmp = !mine && M.S.user ? starter(p.pos) : null;
    const g = (gk ? AGK : AG).map(x => `<div class="ag"><h4>${x[0]}</h4>${x[1].map(i => `<div class="ar"><span>${ATN[names[i]]}</span>${cmp ? `<em class="${p.at[i] > cmp.at[i] ? "gt" : p.at[i] < cmp.at[i] ? "rt" : ""}">${p.at[i] > cmp.at[i] ? "+" : p.at[i] < cmp.at[i] ? "−" : ""}${Math.abs(p.at[i] - cmp.at[i]) || "="}</em>` : ""}${nbox(p.at[i])}</div>`).join("")}</div>`).join("");
    const ps = gk ? [] : ["LB", "LWB", "CB", "RB", "RWB", "CDM", "CM", "LM", "RM", "CAM", "LW", "RW", "ST"].map(x => [x, inPos(p, x)]), lp = Object.keys(p.lp || {}).filter(x => p.lp[x] >= 3 && !M.plays(p, x));
    return `<div class="ags">${g}<div class="ag"><h4>Overall</h4><div class="ar"><span>Now</span>${nbox(p.ovr)}</div><div class="ar"><span>Could reach</span><b class="nb nx">${pot(p)}</b></div></div></div>${cmp ? `<p class="vs2">Against ${esc(cmp.n)}, your ${POSN[cmp.pos]}</p>` : ""}${gk ? "" : `<h4 class="h4">Overall in every position</h4><p class="vs2">${cap(POSN[p.pos])}${also(p).length ? ", and just as good as " + also(p).map(x => POSN[x]).join(" or ") : " only"}.${lp.length && mine ? " He is learning to play as " + lp.map(x => POSN[x]).join(" and ") + "." : ""}</p><div class="posg">${ps.map(x => `<div class="${M.plays(p, x[0]) ? "nat" : ""}"><span>${x[0]}</span>${nbox(x[1])}</div>`).join("")}</div>`}`;
  }
  function careerTable(p) {  // every season he has played: this career on top, his real past below
    loadBefore(); const S = M.S, st = p.st, gk = p.pos === "GK", now = st.ap && p.tid ? [[S.y, p.tid, st.ap, st.g, st.a, st.rt / st.ap]] : [], car = p.car.slice().reverse(), old = ((BF && BF.p[p.id]) || []).slice().reverse(), all = now.concat(car, old.map(x => [x[0], x[1], x[2], x[3], x[4], null])), t = all.reduce((s, x) => [s[0] + x[2], s[1] + x[3], s[2] + x[4]], [0, 0, 0]); void gk;
    if (!all.length) return bfOn === 1 ? `<p class="mu">Getting his career…</p>` : `<h4 class="h4">Career</h4><p class="mu">No matches yet.</p>`;
    return `<h4 class="h4">Career, season by season</h4><table class="tb dk1 cst"><thead><tr><th class="l">Season</th><th class="l">Club</th>${(phone() ? ["P", "G", "A", "Avg"] : ["Games", "Goals", "Assists", "Rating"]).map(x => `<th>${x}</th>`).join("")}</tr></thead><tbody><tr class="tot"><td class="l" colspan="2">Whole career</td><td>${t[0]}</td><td>${t[1]}</td><td>${t[2]}</td><td></td></tr>${all.map((x, i) => `<tr${i === now.length + car.length && i ? ' class="cut"' : ""}><td class="l">${M.slabel(x[0])}</td><td class="l"><span class="cl">${bcrest(x[1], 18)}<span>${esc(bname(x[1]))}</span></span></td><td>${x[2]}</td><td>${x[3]}</td><td>${x[4]}</td><td>${x[5] == null ? "" : x[5].toFixed(2)}</td></tr>`).join("")}</tbody></table>${old.length ? `<p class="foot">Before July 2026: league, cup and European matches since 2010, as far as our data goes.</p>` : ""}`;
  }
  function record2(p) {
    const mine = M.S.user && p.tid === M.S.user.tid && !p.ya, h = moved(p, -1e9).slice(-5).reverse(), note = mine && M.devNote ? safe(() => M.devNote(p), "") : "", R = (l, v) => `<div class="ar"><span>${l}</span><b>${v}</b></div>`;
    return `<div class="ags"><div class="ag"><h4>Contract</h4>${R(p.own ? "Loan" : "Until", contract(p).replace("On loan to ", "until "))}${p.tid ? R("Wage a week", money(p.w)) : ""}${mine ? R("Role", ROLE[p.role == null ? 2 : p.role]) + R("Fitness", Math.round(isFinite(p.fit) ? p.fit : 100) + "%") : ""}</div><div class="ag"><h4>Player</h4>${p.flag && W.nats[p.flag] ? R("Country", flag(p.flag) + " " + esc(W.nats[p.flag])) : ""}${p.h ? R("Height", p.h + " cm") : ""}${p.gen ? R("Origin", "Generated") : ""}</div></div>
      ${careerTable(p)}
      ${h.length || note ? `<h4 class="h4">Overall, and why it changed</h4>${note ? `<p>${esc(note)}</p>` : ""}${h.length ? `<ul class="hist">${h.map(x => `<li><i class="${x.to > x.from ? "up" : "dn"}"></i><b>${x.from} to ${x.to}</b><span>${esc(cap(String(x.why || "")))}</span><time>${M.fmtDate(x.d)}</time></li>`).join("")}</ul>` : ""}` : ""}
${hasFace(p) && OPFace.credit(p.id) ? `<p class="foot">${esc(OPFace.credit(p.id))}</p>` : ""}`;
  }
  const star2 = p => { const on = M.S.tr.short.includes(p.id); return `<button type="button" class="stb${on ? " on" : ""}" data-a="short" data-id="${p.id}" aria-pressed="${on}" aria-label="${on ? "Remove from" : "Add to"} the shortlist: ${esc(p.n)}"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10 1.800l2.500 5.300 5.700.7-4.200 4 1.100 5.700L10 14.700l-5.100 2.800L6 11.800l-4.200-4 5.700-.7z" fill="${on ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.600" stroke-linejoin="round"/></svg></button>`; };
  function acts2(p) {
    const S = M.S, id = p.id, a = [], mine = S.user && p.tid === S.user.tid && !p.ya, Y = S.youth || { pros: [], acad: [] }; let no = "";
    if (p.ya) { if (Y.pros.includes(id)) a.push(btn("ysign", "Bring him to the academy", { d: { id } })); if (Y.acad.includes(id)) a.push(btn("ypromote", "Promote to the first team", { d: { id } })); }
    else if (mine) {
      if (!p.own) a.push(btn("renew", "New contract", { d: { id } }), btn("list", p.tl ? "Take off the market" : "Put up for sale", { c: "b2", d: { id } }), btn("loanlist", p.ll ? "Stop looking for a loan" : "Loan him out", { c: "b2", d: { id } }));
      if (p.own && p.lbf) a.push(btn("ltb", S.user.ltb && S.user.ltb[id] ? "Cancel the option" : `Buy him in June for ${money(p.lbf)}`, { d: { id } }));
      if (p.nb) a.push(btn("unblock", "Allow offers again", { c: "b2", d: { id } }));
      const pay = Math.max(0, p.ce - S.y + 1) * p.w * 26; if (!p.own) a.push(U.arm === "rel" + id ? btn("release", `Pay ${money(pay)} and release`, { c: "b2 bad", d: { id } }) : btn("arm", "Release", { c: "b2", d: { v: "rel" + id } }));
    } else if (S.user) {
      const b = M.canDeal(p, p.tid ? "buy" : "free"), pr = p.tid ? M.canDeal(p, "pre") : { ok: false }, on = S.tr.scout.some(x => x.pid === id && x.st === "on"); no = b.ok || pr.ok ? "" : b.why;
      a.push(btn("bid", !p.tid ? "Offer a contract" : b.ok || !pr.ok ? "Make an offer" : "Offer a pre-contract", { d: { id }, off: !!no })); if (!M.known(id) && potR(p)[0] !== potR(p)[1]) a.push(btn("scoutp", on ? "Scout is on his way" : "Send a scout", { c: "b2", d: { id }, off: on })); a.push(btn("short", S.tr.short.includes(id) ? "Remove from shortlist" : "Add to shortlist", { c: "b2", d: { id } }));
    }
    return `<div class="acts2">${a.join("")}</div>${no ? `<p class="note">${esc(no)}</p>` : ""}`;
  }
  function pbody(p, key) {
    const pg = U.ppg || "at", out = lastPlayed(p);
    return `<div class="ptop"><div class="pgs" role="group" aria-label="Page">${[["at", "Attributes"], ["st", "Career and contract"]].map(x => btn("ppg", x[1], { c: "", d: { v: x[0] }, on: pg === x[0] })).join("")}</div></div><div class="pw2" data-sc="${key}-${pg}">${out ? `<p class="note bad">${esc(p.inj > 0 ? cap(p.injn.toLowerCase()) + ", out for " + M.duration(p.inj) : out)}.</p>` : ""}${strip2(p)}${pg === "at" ? skills(p) : record2(p)}</div>${acts2(p)}`;
  }
  function pside(p) {
    const S = M.S, L = [], me = S.user && p.tid === S.user.tid; if (p.ya || !S.user) return "";
    if (!me) { const i = p.tid ? interest(p) : 2, v = view(p), w = (i === 2 ? v.why : v.bad)[0]; if (p.tid && !p.own) L.push(["Price", `<b>${money(askOf(p))}</b>`]); L.push(["Would he come?", `<b class="${["rt", "yt", "gt"][i]}">${["No", "Perhaps", "Yes"][i]}</b>`]); if (w) L.push(["", esc(cap(w))]); }
    if (p.tid) L.push(["Wage a week", `<b>${money(p.w)}</b>`]); L.push([p.own ? "Loan" : "Contract", `<b>${contract(p).replace("On loan to ", "until ")}</b>`]); if (me) L.push(["Role", `<b>${ROLE[p.role == null ? 2 : p.role]}</b>`]); if (me && p.prom) { const g = (M.countGames(), club(p.tid)._games || 0) - p.prom.g, x = g > 0 ? Math.round((p.st.mn - p.prom.mn) / (g * 90) * 100) : null, need = Math.round(M.ROLE_MIN[p.prom.r] * 100); L.push(["You promised", `<b>${need}% of the minutes</b>`]); if (x != null && isFinite(x)) L.push(["So far", `<b class="${x >= need * 0.9 ? "gt" : x >= need * 0.6 ? "yt" : "rt"}">${Math.max(0, Math.min(100, x))}%</b>`]); } if (me) L.push(["Fitness", `<b>${Math.round(isFinite(p.fit) ? p.fit : 100)}%</b>`]);
    return `<div class="pside">${L.map(x => x[0] ? `<div class="ar"><span>${x[0]}</span>${x[1]}</div>` : `<p>${x[1]}</p>`).join("")}</div>`;
  }
  const strip2 = p => {  // the season in one line, always the first thing under his name
    const st = p.st, L = [["Games", st.ap], ["Goals", st.g], ["Assists", st.a]]; if (p.ya) return ""; if (M.lineOf(p.pos) === 0) L.splice(1, 2, ["Clean sheets", st.cs]); else if (M.lineOf(p.pos) === 1) L.push(["Clean sheets", st.cs]); L.push(["Rating", st.ap ? (st.rt / st.ap).toFixed(2) : "–"]); if (st.mom && !phone()) L.push(["Best on pitch", st.mom]);
    return `<div class="sst" role="group" aria-label="${M.slabel(M.S.y)}"><p>Season<b>${M.slabel(M.S.y)}</b></p>${L.map(x => `<div><b>${x[1]}</b><span>${x[0]}</span></div>`).join("")}</div>`;
  };
  function playerSheet(id) { const p = pl(id); return p ? `<div class="win2">${hero(p)}<div class="rep2 win"><div class="rl">${pside(p)}</div><div class="rr">${pbody(p, "pw")}</div></div></div>` : "<p>This player has left the game.</p>"; }

  // ---------------- Squad report ----------------
  function repList() {
    const S = M.S, c = club(S.user.tid), all = squad(), f = U.repf || "all", away = (c.lo || []).map(pl).filter(Boolean), st = U.sq = U.sq || { sort: "", dir: 1 };
    const L = { all, ending: all.filter(p => !p.own && p.ce <= S.y), young: all.filter(p => M.age(p) <= 21), sale: all.filter(p => p.tl || p.ll), loan: away.concat(all.filter(p => p.own)) };
    const cols = [["pos", "Pos", p => p.pos, "", p => -M.POS.indexOf(p.pos)], ["n", "Name", p => p.n, "l", p => p.n, 1], ["age", "Age", p => M.age(p), "", p => M.age(p)], ["ovr", "Ovr", p => nbox(p.ovr), "", p => p.ovr], ["val", "Value", p => money(M.value(p)), "wv", p => M.value(p)]];
    return { L, f, cols, st, ps: sorter(cols, st, L[f].slice().sort((a, b) => M.POS.indexOf(a.pos) - M.POS.indexOf(b.pos) || b.ovr - a.ovr)) };
  }
  function squadView() {
    const R = repList(), sel = R.ps.filter(p => p.id === U.rsel)[0] || R.ps[0]; if (sel) U.rsel = sel.id;
    const ls = [["all", "Whole squad"], ["ending", "Contract ending"], ["young", "21 and under"], ["sale", "Up for sale or loan"], ["loan", "On loan"]], mark = p => p.inj > 0 ? '<i class="mk bad">Injured</i>' : p.sus > 0 ? '<i class="mk bad">Banned</i>' : p.tl ? '<i class="mk">For sale</i>' : p.ll ? '<i class="mk">Loan</i>' : p.pre ? '<i class="mk bad">Leaving</i>' : p.ce <= M.S.y && !p.own ? `<i class="mk bad">Ends ${M.S.y + 1}</i>` : "";
    return `<div class="rep2"><section class="pn rl"><div class="rh"><h2>Players</h2><label class="f"><select data-k="repf" aria-label="Show">${ls.map(x => `<option value="${x[0]}"${x[0] === R.f ? " selected" : ""}>${x[1]} (${R.L[x[0]].length})</option>`).join("")}</select></label></div><div class="rlist" data-sc="rlist" tabindex="0" role="listbox" aria-label="Players"><table class="tb dt2">${thead(R.cols, R.st, "sqs")}<tbody>${R.ps.map(p => `<tr data-a="rsel" data-id="${p.id}" role="option" aria-selected="${p.id === U.rsel}">${R.cols.map(c => `<td class="${c[3] || ""}">${c[0] === "n" ? `${esc(p.n)}${mark(p)}` : c[2](p)}</td>`).join("")}</tr>`).join("")}</tbody></table>${R.ps.length ? "" : '<p class="none">No players here.</p>'}</div></section><section class="pn rr"><div id="rcard">${sel ? hero(sel) : ""}</div><div id="rbody">${sel ? pbody(sel, "rep") : ""}</div></section></div>`;
  }
  function repSel(id, scroll) {
    const p = pl(id); if (!p || U.rsel === p.id) return; U.rsel = p.id; U.arm = null; const c = $("#rcard"), b = $("#rbody"); if (!c || !b) return; c.innerHTML = hero(p); b.innerHTML = pbody(p, "rep");
    root.querySelectorAll(".rlist [data-id]").forEach(r => { const on = +r.dataset.id === p.id; r.setAttribute("aria-selected", on); if (on && scroll) r.scrollIntoView({ block: "nearest" }); });
  }
  let hov = 0; document.addEventListener("mouseover", e => { const r = e.target.closest && e.target.closest(".rlist tr[data-id]"); clearTimeout(hov); if (r && !phone()) hov = setTimeout(() => repSel(r.dataset.id), 70); });
  document.addEventListener("mouseout", e => { if (e.target.closest && e.target.closest(".rlist")) clearTimeout(hov); });
  function repKey(e) { const ml = $(".mlist"); if (ml && !U.sheet && (e.key === "ArrowDown" || e.key === "ArrowUp") && (ml.contains(document.activeElement) || document.activeElement === document.body)) { const r = [...ml.querySelectorAll("tr[data-id]")], i = r.findIndex(x => +x.dataset.id === U.msel) + (e.key === "ArrowDown" ? 1 : -1); if (r[i]) mktSel(r[i].dataset.id, 1); return true; } const l = $(".rlist"); if (!l || U.sheet || !(e.key === "ArrowDown" || e.key === "ArrowUp") || !(l.contains(document.activeElement) || document.activeElement === document.body)) return false; const r = [...l.querySelectorAll("tr[data-id]")], i = r.findIndex(x => +x.dataset.id === U.rsel) + (e.key === "ArrowDown" ? 1 : -1); if (r[i]) repSel(r[i].dataset.id, 1); return true; }

  // ---------------- Search players, Shortlist ----------------
  const SHOW = [["fit", "Realistic targets"], ["any", "Every player"], ["start", "Better than yours"], ["young", "Prospects"]], TST = [["", "Any status"], ["listed", "For sale"], ["loan", "On the loan list"], ["free", "Free agents"], ["ending", "Contract ending"]];
  function found() {
    const S = M.S, K = U.mk, me = S.user.tid, q = norm(K.q), tb = club(me).tb, lv = M.clubLevel(me), rm = room(), best = {}, out = [], rest = []; Object.assign(best, vsAll());
    const flt = K.pos || K.lg || K.amax || K.omin || K.st;
    Object.keys(S.p).forEach(id => {
      const p = S.p[id]; if (p.ya || p.ret || p.tid === me) return; if (q && !norm(p.n).includes(q) && !(p.tid && norm(cname(p.tid)).includes(q))) return;
      if (K.pos && !M.plays(p, K.pos)) return; if (K.lg && (!p.tid || club(p.tid).lg !== K.lg)) return; const a = M.age(p); if (K.amax && a > K.amax) return; if (K.omin && p.ovr < K.omin) return;
      if (K.st === "listed" && !p.tl || K.st === "loan" && !p.ll || K.st === "free" && p.tid || K.st === "ending" && (!p.tid || p.own || p.ce > S.y)) return;
      if (q || K.show === "any" || K.st === "free") { out.push(p); return; } if (p.own || !p.tid) return;
      if (K.show === "young") { if (a <= 21 && potR(p)[1] >= lv - 2) out.push(p); return; } if (K.show === "start") { if (bestOf(p, best).d >= 1) out.push(p); return; }
      if (p.ovr < lv - 10 && !flt) return; const v = M.value(p); if (v * 0.7 <= tb && p.w <= Math.max(rm, 1) * 1.6 && askOf(p) <= tb && interest(p) >= 1 && !priceOf(p).no) out.push(p); else if (p.ovr >= lv - 6 && v <= Math.max(tb * 2.5, 2e7) || flt) rest.push(p);
    });
    const by = K.show === "young" ? (a, b) => potR(b)[1] - potR(a)[1] || b.ovr - a.ovr : (a, b) => b.ovr - a.ovr || M.age(a) - M.age(b); out.sort(by); if (K.show === "fit" && !q && out.length < 40) out.push(...rest.sort(by).slice(0, 40 - out.length));  // never an empty page: the next best to save up for
    return { best, ps: out };
  }
  function ptable(ps, st, act, best) {
    const w = p => p.tid ? interest(p) : 2, yg = st === U.mk && U.mk.show === "young", big = !phone(), rowA = big ? "msel" : "player", cols = [["s", "", star2, "sx"], ["n", "Player", p => `<span class="wh">${face(p, 40)}<span class="nm">${btn(rowA, esc(p.n), { c: "pnb", d: { id: p.id } })}${p.gen ? "<i class=\"mk\">Generated</i>" : ""}<span class="sm">${cap(POSN[p.pos])}, ${M.age(p)}, ${p.tid ? esc(cname(p.tid)) : "no club"}</span></span></span>`, "l", p => p.n, 1], ["ovr", phone() ? "Ovr" : "Overall", p => nbox(p.ovr), "", p => p.ovr]].concat(yg ? [["pot", "Could reach", pot, "w2", p => potR(p)[1]]] : [], [
      ["price", "Price", p => p.own ? "On loan" : p.tid ? money(askOf(p)) : "Free", "", p => askOf(p)], ["in", "Would he come?", p => `<b class="${["rt", "yt", "gt"][w(p)]}">${["No", "Perhaps", "Yes"][w(p)]}</b>`, "l w1", p => w(p)]]);
    const l = sorter(cols, st, ps).slice(0, U.mk.n), sel = big ? l.filter(p => p.id === U.msel)[0] || l[0] : null; if (sel) U.msel = sel.id;
    return `<section class="pn one flush"><div class="pb mlist" data-sc="mlist" tabindex="-1"><table class="tb dt2 mk2">${thead(cols, st, act)}<tbody>${l.map(p => `<tr data-a="${rowA}" data-id="${p.id}"${big ? ` aria-selected="${p === sel}"` : ""}>${cols.map(c => `<td class="${c[3] || ""}">${c[2](p)}</td>`).join("")}</tr>`).join("")}</tbody></table>${ps.length > U.mk.n ? `<p class="acts">${btn("more", "Show more", { c: "b2" })}</p>` : ""}</div></section>${big ? `<aside class="pn mcard" id="mcard" aria-live="polite">${mcard(sel)}</aside>` : ""}`;
  }
  function foundView() { const r = found(); return r.ps.length ? ptable(r.ps, U.mk, "msort", r.best) : fill("nob", `<p class="none">Nobody matches. ${btn("clear", "Clear the filters", { c: "ln" })}</p>`); }
  function findView() {
    const K = U.mk, n = [K.lg, K.amax, K.omin, K.st].filter(Boolean).length, sl = (k, l, o) => `<label class="f"><span>${l}</span><select data-k="${k}">${o}</select></label>`, op = (l, v) => l.map(x => `<option value="${x[0]}"${String(x[0]) === String(v || "") ? " selected" : ""}>${esc(x[1])}</option>`).join("");
    return `<div class="fnd${U.flt ? " more" : ""}"><label class="f grow"><span>Name or club</span><input type="search" data-k="q" value="${esc(K.q)}" autocomplete="off"></label>${sl("mshow", "Show", op(SHOW, K.show))}${sl("mpos", "Position", op([["", "Any"]].concat(M.POS.map(x => [x, cap(POSN[x])])), K.pos))}${btn("flt", (phone() ? "Filters" : U.flt ? "Fewer filters" : "More filters") + (n && !U.flt ? " " + n : ""), { c: "b2 fb", on: !!U.flt })}${sl("mlg", "League", op([["", "Any"]].concat(Object.keys(M.S.leagues).map(x => [x, M.S.leagues[x].name])), K.lg))}${sl("mst", "Status", op(TST, K.st))}${sl("mage", "Age", op([["", "Any"]].concat([19, 21, 23, 26, 29, 32].map(x => [x, "Up to " + x])), K.amax))}${sl("mmin", "Overall", op([["", "Any"]].concat([65, 70, 75, 78, 80, 82, 84, 86, 88].map(x => [x, x + " or more"])), K.omin))}</div><div class="lp" id="found">${foundView()}</div>`;
  }
  function shortView() { const b = vsAll(), l = M.S.tr.short.map(pl).filter(p => p && !p.ret); U.ss = U.ss || { sort: "", dir: 1 }; return l.length ? `<div class="lp">${ptable(l, U.ss, "ssort", b)}</div>` : fill("short", `<p class="none">Your shortlist is empty. Press the star next to a player in Search players or in his window. ${btn("sub", "Search players", { c: "b2", d: { t: "market", s: "find" } })}</p>`); }
  function marketView() { const s = U.sub.market || "find"; return (phone() ? mktLine() : "") + ({ find: findView, short: shortView, offers: offersView, talks: talksView, done: doneView })[s](); }

  // ---------------- offers: an open folder, the player on the left, the paper to sign on the right ----------------
  function paper(o) {
    const S = M.S, c = club(S.user.tid), p = o.p, box = o.info || [];
    return `<div class="fold"><div class="pg1"><header>${crest(c.id, 42)}<h2>Player info</h2></header><h3>${o.sect || o.t}</h3><div class="inf">${o.crest ? crest(o.crest, 58) : ""}<dl>${box.map(x => `<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join("")}</dl></div>${p ? pcard(p) : ""}</div><div class="pg2"><header><h2>${o.t}</h2></header>${o.com ? `<h3>${o.by || "Chief executive's comment"}</h3><p class="com">${o.com}</p>` : ""}<div class="pbd">${o.body}</div><div class="pft">${o.foot || ""}</div><div class="sigs"><div><i>${esc(c.n)}</i><span>Chief Executive</span></div><div><i>${o.signed ? esc(S.mgr.n) : "&nbsp;"}</i><span>Manager</span></div></div></div></div>`;
  }
  const buds = () => { const c = club(M.S.user.tid); return `<div class="bx2">${line2("Remaining transfer budget", money(c.tb))}${line2("Remaining wage budget", money(room()) + " a week")}</div>`; };
  function bidSheet() {
    const T = U.talk, p = pl(T.id), S = M.S, c = club(S.user.tid), sel = club(p.tid), ask = askOf(p), key = p.ovr >= M.clubLevel(p.tid), types = bidTypes(p), pv = priceOf(p), i = interest(p), jv = view(p), left = c.tb - T.fee, need = p.ovr >= M.clubLevel(p.tid) - 5 ? 100 : 60, any = M.canDeal(p, "buy"), noK = pv.first && p.ovr >= M.clubLevel(p.tid) + 2 && sel.rep > c.rep + 8 && !p.tl && !p.req, lo = M.roundFee(ask * 0.93), hi = M.roundFee(ask * 1.07), w1 = (i === 2 ? jv.why : jv.bad)[0];
    const com = pv.no ? `${esc(cname(p.tid))} will not sell him now: ${esc(pv.no)}.` : `${esc(p.n)} is ${key ? "one of their top players" : "not one of their top players"}. ${noK ? "They do not need the money, so it would take far more than he is worth." : `He is probably worth between ${money(lo)} and ${money(hi)}.`} ${["He does not want to come", "He would have to think about it", "He would come"][i]}${w1 ? ": " + esc(w1) : ""}.`;
    let why, hint, off = !any.ok && T.type !== "pre"; if (T.type === "buy") { why = (pv.no && T.fee < ask * 1.5) || (noK && T.fee < ask * 1.4) ? "They will refuse this." : T.fee >= ask ? "They should accept this." : T.fee >= ask * 0.8 ? "Close. Expect them to name a price." : "Too low. They will refuse."; hint = left < 0 ? `You are ${money(-left)} short.${M.budgetRange().lo ? " " + btn("mvopen", "Move money from wages", { c: "tx" }) : ""}` : `Leaves ${money(left)}.`; if (left < 0) off = true; } else if (T.type === "pre") { why = "No fee: he is out of contract."; hint = "He joins on 1 July."; } else { why = pv.first || (p.ovr >= M.clubLevel(p.tid) - 1 && M.age(p) > 21) ? "He plays every week there, so they will say no." : T.pct < need ? `They want at least ${need}% of his wage.` : "They should agree to this."; hint = `${money(p.w * T.pct / 100)} a week until June.`; }
    const tn = (types.filter(x => x[0] === T.type)[0] || ["", "Not possible"])[1];
    const body = buds() + `<h3>Your offer</h3>` + (T.sent ? talkLog(T.log.concat([[0, T.sent, cname(p.tid)]])) : pick("type", "Offer type", tn, { act: "cyc" }) + (T.type === "buy" ? pick("fee", "Transfer sum", money(T.fee), { on: 1, type: 1 }) : T.type === "pre" ? "" : pick("pct", "His wage you pay", T.pct + "%", { on: 1 }) + (T.type === "ltb" ? pick("buy", "Price in June", money(T.buy), { type: 1 }) : "")) + `<p class="cons"><b>${why}</b> ${hint}</p>`) + (T.err ? `<p class="note bad" role="alert">${esc(T.err)}</p>` : "") + (off && !any.ok ? `<p class="note">${esc(any.why)}</p>` : "");
    return paper({ t: T.type === "loan" || T.type === "ltb" ? "Loan offer" : "Transfer offer", com, p, body, crest: p.tid, signed: T.sent, info: [["Team", esc(cname(p.tid))], ["Type", tn], [T.type === "buy" ? "Offered sum" : "You pay", T.type === "buy" ? money(T.fee) : T.type === "pre" ? "Nothing" : T.pct + "% of his wage"], ["Contract", contract(p)]], foot: T.sent ? (M.userFxToday() ? "" : btn("waitfor", "Wait for the answer", {})) + btn("close", "Back", { c: "b2" }) : btn("sendbid", T.type === "pre" ? "Talk to him" : "Submit offer", { off }) });
  }
  function termsSheet() {
    const T = U.talk, p = pl(T.id), S = M.S, c = club(S.user.tid), of = T.oid ? offer(T.oid) : null; if (!p) return "<p>These talks are over.</p>"; const L = T.log.map(x => x.concat([p.n])), own = p.tid === c.id, info = [["Team", p.tid ? esc(cname(p.tid)) : "No club"], ["Earns", p.tid ? money(p.w) + " a week" : "–"], ["Contract", contract(p)]].concat(of && of.fee ? [["Agreed sum", money(of.fee)]] : []);
    if (of && (of.type === "loan" || of.type === "ltb")) return paper({ t: "Loan agreement", com: `${esc(cname(of.from))} agree. ${esc(p.n)} is yours until the end of the season.`, p, info, crest: p.tid, signed: T.done, body: buds() + line2("You pay of his wage", `${of.pct}%, ${money(p.w * of.pct / 100)} a week`) + (of.type === "ltb" ? line2("Price in June", money(of.buy)) : "") + talkLog(L), foot: T.done ? btn("close", "Back", { c: "b2" }) : btn("terms", "Sign the loan", {}) });
    const d = M.renewDemand(p, c.id), bill = M.wageBill(c.id) + T.w - (own ? p.w : 0), need = d.w * (1 + (T.role - d.role) * 0.06) * (Math.abs(T.y - d.y) >= 2 ? 1.06 : 1), left = 3 - T.tries, why = bill > c.wb ? `That breaks the wage budget by ${money(bill - c.wb)} a week.${M.budgetRange().hi ? " " + btn("mvopen", "Move money from transfers", { c: "tx" }) : ""}` : T.w >= need * 0.97 ? "He should sign this." : T.w >= need * 0.85 ? "He might sign, or ask for more." : "He will turn this down.";
    return paper({ t: own ? "New contract" : "Contract offer", sect: "Contract now", by: "His agent", com: own && T.done && T.ok ? `${esc(p.n)} has signed until June ${p.ce + 1}.` : own && p.rn > S.d - 120 ? `He signed a new contract on ${dm(p.rn)} and is happy with it. There is no hurry.` : `He wants about ${money(d.w)} a week for ${plural(Math.max(d.y, T.lo || 1), "season")}, as ${["a key player", "a regular starter", "a rotation player", "a backup", "a prospect"][d.role] || "a squad player"}.`, p, info, crest: p.tid, signed: T.done && T.ok, body: buds() + `<h3>Your terms</h3>` + talkLog(L) + (T.done ? "" : pick("w", "Wage a week", money(T.w), { on: 1, type: 1 }) + pick("y", "Until", "June " + (T.base + T.y)) + pick("role", "Role", ROLE[T.role], { act: "cyc" }) + `<p class="cons"><b>${why}</b> ${left < 3 ? `${plural(Math.max(1, left), "offer")} left before he walks away.` : ""}</p>`), foot: T.done ? btn("close", T.ok ? "Done" : "Back", {}) : btn("terms", "Submit offer", { off: bill > c.wb }) });
  }
  function counterSheet() { const o = offer(U.talk.oid), p = pl(o.pid), c = club(M.S.user.tid); return paper({ t: "Their price", com: `You offered ${money(o.fee)}. ${esc(cname(o.from))} want ${money(o.counter)}.`, by: "Their answer", p, crest: o.from, info: [["Team", esc(cname(o.from))], ["Type", "Buy"], ["You offered", money(o.fee)], ["They want", money(o.counter)]], body: buds() + `<p class="cons"><b>${o.counter > c.tb ? `You are ${money(o.counter - c.tb)} short.` : `Leaves ${money(c.tb - o.counter)}.`}</b> Next you agree terms with the player.</p>`, foot: btn("okcounter", `Pay ${money(o.counter)}`, { off: o.counter > c.tb }) + btn("drop", "Walk away", { c: "b2" }) }); }
  function inSheet() {
    const T = U.talk, raw = offer(T.oid), o = offers().filter(x => x.id === T.oid)[0], p = raw && pl(raw.pid), S = M.S; if (!p) return "<p>This player has left.</p>"; const loan = T.loan = raw.dir === "loanin", from = raw.buyer;
    const info = [["Team", esc(cname(from))], ["Type", loan ? "Loan" : "Buy"], loan ? ["They pay", (raw.pct || 0) + "% of his wage"] : ["Offered sum", money(raw.fee)]].concat(raw.sell ? [["Later sale", raw.sell + "%"]] : [], o ? [["Open until", dm(o.until)]] : []);
    if (!o) return paper({ t: "Offer received", com: esc(raw.no || "This offer is over."), p, crest: from, info, body: buds(), foot: btn("close", "Back", { c: "b2" }) });
    const A = S.user, F = M.shape11(A.form), ix = A.xi.indexOf(p.id), pos = ix >= 0 ? F[ix][0] : p.pos, next = squad().filter(q => q !== p && !A.xi.includes(q.id)).sort((a, b) => inPos(b, pos) - inPos(a, pos))[0], v = o.value, wait = o.state === "waiting", ag = o.state === "agreed", op = T.opt || (T.opt = "ok"), lv = M.clubLevel(S.user.tid);
    const com = `${esc(p.n)} is ${p.ovr >= lv ? "one of our top players" : ix >= 0 ? "in our first eleven" : "not in our first eleven"}. ${loan ? "" : `He is probably worth between ${money(M.roundFee(v * 0.95))} and ${money(M.roundFee(v * 1.15))} if you want to counter.`}${ix >= 0 && next ? ` ${esc(next.n)} (${next.ovr}) would step in.` : ""}`;
    const row = (k, l, x) => `<div class="an1${op === k ? " on" : ""}"><button type="button" role="radio" aria-checked="${op === k}" data-a="opt" data-v="${k}"><i></i>${l}</button>${x || ""}</div>`;
    const body = buds() + `<h3>${wait ? "The talks" : "Your answer"}</h3>` + (o.log.length > 1 ? talkLog(o.log.slice(1).map(x => [x.who === "you", x.t.replace(/^You ask/, "We ask"), cname(o.from)])) : "") + (wait ? `<p class="cons"><b>${esc(cname(o.from))} will answer within two days.</b></p>` : `<div class="anw" role="radiogroup" aria-label="Your answer">${row("ok", ag ? "Accept the new offer" : "Accept offer")}${ag ? "" : row("ct", "Counter offer", op === "ct" ? "" : `<span>${loan ? T.lp + "%" : money(T.ask)}</span>`)}${ag || op !== "ct" ? "" : loan ? pick("lp", "Ask them to pay", T.lp + "%", { on: 1 }) : pick("ask", "Sum", money(T.ask), { on: 1, type: 1 }) + pick("sell", "Share of a later sale", (T.sell || 0) + "%")}${ag || raw.stall ? "" : row("st", "Stall: ask for three more days")}${row("no", "Reject offer")}${row("nb", "Reject all and block future offers")}</div>`) + (T.err ? `<p class="note bad" role="alert">${esc(T.err)}</p>` : "");
    return paper({ t: loan ? "Loan offer" : "Transfer offer", com, p, crest: from, info, signed: wait, body, foot: wait ? (M.userFxToday() ? "" : btn("waitfor", "Wait for the answer", {})) + btn("close", "Back", { c: "b2" }) : btn("answer", "Submit answer", {}) });
  }
  Object.assign(MORE, {
    msel: d => mktSel(d.id), opt: d => { U.talk.opt = d.v; U.talk.err = ""; render(); }, ppg: d => { U.ppg = d.v; const r = $("#rbody"); if (r && !U.sheet && pl(U.rsel)) r.innerHTML = pbody(pl(U.rsel), "rep"); else render(); }, rsel: d => { if (phone() && U.rsel === +d.id) return ACT.player({ id: d.id }); repSel(d.id); }, ssort: d => { const s = U.ss; if (s.sort === d.k) s.dir *= -1; else { s.sort = d.k; s.dir = 1; } render(); },
    unblock: d => { pl(d.id).nb = 0; toast("Clubs can make offers again."); saveSoon(); render(); },
    answer: () => {
      const T = U.talk, o = offer(T.oid), p = pl(o.pid); if (T.opt === "ct") return ACT.ocount(); if (T.opt === "ok") return ACT.oyes({}); if (T.opt === "no") return ACT.ono({});
      if (T.opt === "st") { o.stall = 1; o.exp = Math.max(o.exp, M.S.d) + 3; toast(`${cname(o.buyer)} wait until ${dm(o.exp)}.`); closeSheet(); saveNow(); return; }
      p.nb = 1; p.tl = 0; p.ll = 0; offers().filter(x => x.pid === p.id).forEach(x => { M.refuseOffer(x.id); offSeen(x.id); }); toast(`${p.n} is not for sale. New offers are refused by themselves.`); closeSheet(); saveNow();
    }
  });

  // ================ MATCH DAY ================
  // ---------------- before: their report next to your plan ----------------
  function samePlan(a, b) { return !b || ["ment", "press", "width", "tempo", "line"].every(k => (a[k] == null ? 1 : a[k]) === (b[k] == null ? 1 : b[k])) && (a.lane || "") === (b.lane || ""); }
  // ---------------- during ----------------
  const newLog = (f, side) => { const S = M.S, L = S.leagues[f.c]; return { f, side, mom: [], shots: [], feed: [], before: { pos: L ? posOf(S.user.tid) : 0, frm: (S.user.xi || []).reduce((o, id) => { if (pl(id)) o[id] = pl(id).frm; return o; }, {}), conf: S.mgr.conf } }; };
  const HOW = { open: "after a patient move", counter: "on the break", cross: "from a cross", through: "from a ball in behind", long: "from distance", set: "from a set piece", press: "after winning it high up", pen: "from the penalty spot" };
  const LANE = { L: "left", C: "middle", R: "right" };
  const pn = id => pl(id) ? pl(id).n : "";
  function record(Q, m, e) {  // keeps the shots and the story of the match
    if (e.t === "goal" || e.t === "save" || e.t === "miss" || e.t === "penmiss") Q.shots.push({ m: e.m, s: e.s, p: e.p, a: e.a || e.c, lane: e.lane || "C", how: e.how || (e.pen ? "pen" : "open"), xg: e.xg == null ? (e.pen || e.t === "penmiss" ? 0.76 : e.big ? 0.3 : 0.08) : e.xg, g: e.t === "goal", sc: e.sc });
  }
  // who is on top in this minute: who has the ball right now, plus what just happened in front of goal. Plus = home, minus = away.
  function momentum(Q, m, evs) {
    let v = Math.max(-0.7, Math.min(0.7, 0.75 * ((m.pH == null ? 0.5 : m.pH) - 0.5) + 0.36 * (m.sw || 0))), hit = 0;
    evs.forEach(e => { const d = e.s ? -1 : 1; if (["goal", "save", "miss", "penmiss"].includes(e.t)) hit += d * (0.2 + Math.min(0.5, (e.xg || 0.1) * 0.9)); else if (e.t === "corner") hit += d * 0.1; });
    const l = Q.mom[Q.mom.length - 1] || 0; Q.mom.push(Math.round(Math.max(-1, Math.min(1, l * 0.4 + v * 0.8 + hit)) * 100) / 100);
  }
  // the graph with both names: your own side is not always on the left, so each half says whose it is
  const onTop = (Q, m, k, W0, f, t) => W0 ? `<h3 class="momh">Who is on top${[f.h, f.a].map((c, i) => `<span style="--c:${esc(k[i].n)}">${esc(cname(c))}</span>`).join("")}</h3>${momSVG(Q, m, k, W0)}` : `<h3>${t || "Who is on top"}</h3><div class="momw"><p style="--c:${esc(k[0].n)}">${esc(cname(f.h))}</p>${momSVG(Q, m, k, W0)}<p class="dn" style="--c:${esc(k[1].n)}">${esc(cname(f.a))}</p></div>`;
  const LK = "opmgr-live", dropLive = () => { try { localStorage.removeItem(LK); } catch (e) { } };
  function keepLive() {
    const L = U.live, S = M.S; if (!L || !S) return; const add = (Q, e) => { const x = line(L.m, e); if (x && !x.hide) { x.m = e.m; x.s = e.s; x.k = MARK[e.t] || ""; Q.feed.push(x); } }, Q = Object.assign({}, L.Q, { f: 0, feed: L.Q.feed.slice(), shots: L.Q.shots.map(x => Object.assign({}, x, { hid: 0 })) });
    if (L.slow) L.slow.todo.forEach(e => { if (!e.told) add(Q, e); }); L.hold.forEach(e => add(Q, e)); const kk = k => Object.assign({}, k, { pic: 0, gpic: 0 });
    safe(() => localStorage.setItem(LK, JSON.stringify({ id: S.id, i: L.m.f.i, d: S.d, m: M.packMatch(L.m), o: L.others.map(o => M.packMatch(o.m)), Q, sl: L.slow ? 1 : 0, mem: L.slow ? L.slow.mem : 0, brk: L.brk || L.next || L.slow && L.slow.brk || "", so: L.so ? { st: L.so.st, order: L.so.order, log: L.so.log.map(kk), over: L.so.over || 0 } : 0 })), 0);
  }
  function pickUpLive() {
    let k = null; try { k = JSON.parse(localStorage.getItem(LK) || "null"); } catch (e) { } const S = M.S, f = S.user && M.userFxToday(); if (!k || k.id !== S.id) return false; if (!f || f.i !== k.i || S.d !== k.d) { dropLive(); return false; }
    const others = (k.o || []).map(j => safe(() => M.unpackMatch(j), null)).filter(Boolean).map(m => ({ m, fin: false })), m = safe(() => M.unpackMatch(k.m), null); if (!m) { dropLive(); return false; }
    const side = f.h === S.user.tid ? 0 : 1, Q = Object.assign(k.Q, { f }), L = liveState(m, Q, side, others, !!k.sl); L.pause = true; if (L.slow && k.mem) L.slow.mem = k.mem; others.forEach(o => { if (o.m.done) { o.fin = true; M.finishMatch(o.m); } });
    if (m.phase === "pens") L.so = k.so ? Object.assign({ wait: 900 }, k.so) : { st: "order", order: M.takers(m, side).slice(), log: [], wait: 900 }; else L.brk = k.brk && k.brk !== "pens" ? k.brk : m.min === 45 && !m.et ? "ht" : m.min === 90 && m.et ? "et" : m.min === 105 ? "etht" : "";
    if (m.done) { finishLive(); return true; } render(true); toast(L.brk || L.so && L.so.st === "order" ? "Your match goes on where you left it." : `You left at ${m.min}'. Press Play to go on.`); return true;
  }
  function startLive(slow) {
    const S = M.S, f = M.userFxToday(); if (!f || pickUpLive()) return; saveNow();
    const side = f.h === S.user.tid ? 0 : 1, Q = newLog(f, side), m = M.startMatch(f);
    const others = M.todayFx().filter(x => x !== f && x.c === f.c).slice(0, 12).map(x => ({ m: M.startMatch(x), fin: false }));
    liveState(m, Q, side, others, slow); try { localStorage.setItem("opmgr-way", slow ? "slow" : "kick"); } catch (e) { }
    track("game_start", { val: slow ? "slow" : "2d" }); SND.whistle(1); keepLive(); render(true);
  }
  function liveState(m, Q, side, others, slow) {
    let mode = "key", sp = 1; try { mode = localStorage.getItem("opmgr-speed") || "key"; sp = +localStorage.getItem("opmgr-x") === 2 ? 2 : 1; } catch (e) { } if (mode === "fast") mode = "goals"; if (!PER[mode]) mode = "key";
    U.live = { m, Q, side, mode, sp, pause: false, acc: 0, last: 0, others, k: P2D.kitsFor(m), shown: m.sc.slice(), panel: phone() ? slow ? "men" : "pitch" : "story", call: "", wait: 0, lines: 0, hold: [] }; if (slow) { m.askPen = true; U.live.slow = newSlow(U.live); } said = said.slice(-20); U.pre = false; U.mday = 0; U.sel = null; U.sheet = null; return U.live;
  }
  const lk = s => U.live.k[s];
  const clock = m => m.phase === "pens" ? "Penalties" : m.done ? (m.pens ? "Penalties " + m.pens[0] + "–" + m.pens[1] : m.et ? "After extra time" : "Full-time") : U.live && U.live.brk ? BRK[U.live.brk][0] : m.min + "'" + (m.et ? ", extra time" : "");
  // what you watch: every minute on the pitch; a clock that stops for the chances; or a clock that stops for goals. Speed is separate.
  const MODES = [["full", "Full match"], ["key", "Key moments"], ["goals", "Goals only"]], PER = { full: 1200, key: 125, goals: 65 }, SHOWN = { full: 0.04, key: 0.1, goals: 9 };
  function liveView() {
    const L = U.live, m = L.m, f = m.f, full = L.brk || L.so;
    return `<section class="lv${L.slow && !full ? " slow" : ""}${full ? " still" : ""}${L.so && L.so.st === "kick" ? " pens" : ""}" aria-label="Match" data-panel="${L.panel}">${liveHead(L)}
      ${L.so ? shootView() : L.brk ? breakView() : L.slow ? slowView() : `<div class="mid"><div class="stage"><p id="lcall" role="status"></p><div class="cv"><canvas id="pitch2d" role="img" aria-label="The match from above"></canvas><div id="lgoal" hidden></div></div></div>
      <aside><div id="lmom"></div><div class="ltabs" role="group" aria-label="Match information">${(phone() ? [["pitch", "Pitch"]] : []).concat([["story", "Story"], ["stats", "Stats"], ["duels", "Tactics"], ["men", "Players"]], L.others.length ? [["other", "Other games"]] : []).map(x => btn("lpanel", x[1], { c: "", d: { v: x[0] }, on: L.panel === x[0] })).join("")}</div><div id="lpan" class="lpan"></div></aside></div>
      <div class="lc"><div class="quick" id="lquick"></div><div class="ctl"><div id="lplay"></div>${seg("lmode", MODES, L.mode, {}, "What you watch")}${btn("lx2", `<span>Speed&nbsp;</span>${L.sp}×`, { c: "b2 lx2", on: L.sp === 2, l: "Speed, now " + L.sp + "×" })}<label class="spd"><select data-k="lmode" aria-label="What you watch">${MODES.map(x => `<option value="${x[0]}"${x[0] === L.mode ? " selected" : ""}>${x[1]}</option>`).join("")}</select></label>${btn("lchange", "Subs<span>&nbsp;and tactics</span>", { c: "b2", l: "Subs and tactics" })}${sndBtn()}${btn("lend", "Skip<span> to the end</span>", { c: "tx", l: "Skip to the end" })}</div></div>`}
      ${L.menu ? `<div class="veil" data-a="lresume"></div><section class="sheet lw" tabindex="-1" role="dialog" aria-modal="true" aria-label="Your line-up during the match"><div class="sheet-in">${benchView()}</div></section>` : ""}</section>`;
  }
  function momSVG(Q, m, k, W0) {
    const n = Math.max(90, m.min), w = 360, h = W0 ? 38 : 74, bw = w / n;
    return `<svg class="mom" viewBox="0 0 ${w} ${h + (W0 ? 0 : 14)}" role="img" aria-label="Who is on top, minute by minute"><path d="M0 ${h / 2}H${w}" stroke="#ffffff" stroke-opacity=".25"/><path d="M${45 * bw} 4V${h - 4}" stroke="#ffffff" stroke-opacity=".18"/>${Q.mom.map((v, i) => { const a = Math.max(0.8, Math.abs(v) * (h / 2 - 8)); return `<rect x="${(i * bw + 0.4).toFixed(1)}" y="${(v >= 0 ? h / 2 - a : h / 2).toFixed(1)}" width="${(bw - 0.8).toFixed(1)}" height="${a.toFixed(1)}" fill="${k[v >= 0 ? 0 : 1].n}"/>`; }).join("")}${Q.shots.filter(s => s.g && !s.hid).map(s => { const x = Math.min(w - 5, (s.m - 0.5) * bw), y = s.s ? h - 5 : 5; return `<circle cx="${x.toFixed(1)}" cy="${y}" r="4.500" fill="#ffffff" stroke="${NIGHT}" stroke-width="1.500"/><circle cx="${x.toFixed(1)}" cy="${y}" r="1.600" fill="${NIGHT}"/>`; }).join("")}${W0 ? "" : `<text x="0" y="${h + 11}" class="ax">Kick-off</text><text x="${45 * bw}" y="${h + 11}" class="ax" text-anchor="middle">Half-time</text><text x="${w}" y="${h + 11}" class="ax" text-anchor="end">${n}'</text>`}</svg>`;
  }
  function onPaper(k) {  // the two club colours for white paper: both can be seen (a white shirt gets its second colour) and nobody mixes them up
    const x = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...x(a).map((v, i) => v - x(b)[i])), t = [];
    const ok = s => [k[s].f, k[s].s, "#1d0f38", "#8a7fa8"].map((c, i) => [c, i]).filter(([c]) => /^#[0-9a-f]{6}$/i.test(c) && P2D.contrast(c, "#ffffff") >= 1.9), b = ok(1);
    ok(0).forEach(([p, i]) => b.forEach(([q, j]) => { if (far(p, q) >= 120) t.push([i + j, p, q]); })); t.sort((p, q) => p[0] - q[0]);
    const c = t.length ? t[0].slice(1) : ["#1d0f38", "#8a7fa8"]; return k.map((z, i) => Object.assign({}, z, { n: c[i] }));
  }
  function lanes(Q, k, names) {  // shots by lane; each side seen from its own direction of attack
    const c = [0, 1].map(s => ["L", "C", "R"].map(l => Q.shots.filter(x => x.s === s && x.lane === l && !x.hid).length)), mx = Math.max(1, ...c[0], ...c[1]);
    return `<div class="lanes"><h3>Shots by side of the pitch</h3>${[0, 1].map(s => `<div class="ln3"><b>${esc(names[s])}</b>${["Left", "Middle", "Right"].map((l, i) => `<span><i style="height:${Math.round(c[s][i] / mx * 38) + 3}px;background:${k[s].n}"></i><em>${c[s][i]}</em>${l}</span>`).join("")}</div>`).join("")}</div>`;
  }
  const feedHTML = (l, k) => l.slice().reverse().slice(0, 40).map(e => `<li class="${e.c || ""}"${e.c === "goal" ? ` style="--g:${k[e.s].n}"` : ""}><time>${e.tm || e.m + "'"}</time><p>${e.h ? `<b>${esc(e.h)}</b> ` : ""}${esc(e.t)}</p></li>`).join("");
  const stats = (st, names, k) => rows(oldRows(st), k);
  const liveStats = m => ({ poss: Math.round(m.st.poss[0] / (m.st.poss[0] + m.st.poss[1] || 1) * 100), sh: m.st.sh, sot: m.st.sot, xg: m.st.xg, cor: m.st.cor, fou: m.st.fou, off: m.st.off, yc: m.st.yc, rc: m.st.rc });
  function panel() {
    const L = U.live, m = L.m, Q = L.Q, nm = [cname(m.f.h), cname(m.f.a)];
    if (L.panel === "stats") return stats(liveStats(m), nm, L.k) + lanes(Q, L.k, nm);
    if (L.panel === "duels") { const E = edges(m); return `<p class="lnb">${btn("lshape", "Show the team lines on the pitch", { c: "b2 lsh", on: L.lines })}</p>${tactics()}<h3 class="sp">Where it is decided</h3>${E.length ? `<ul class="edges">${E.map(x => `<li style="--g:${lk(x.side).n}"><p>${esc(dot(x.t))}</p><span class="${x.side === L.side ? "gt" : "rt"}">${x.side === L.side ? "Good for you" : "Good for them"}</span></li>`).join("")}</ul>` : `<p class="mu">Nothing between the sides yet.</p>`}`; }
    if (L.panel === "men") return `<div class="men">${[L.side, 1 - L.side].map(s => `<div><h3>${esc(nm[s])}</h3><ul>${M.onPitch(m.t[s]).map(id => { const o = m.t[s].on[id]; return `<li><b>${esc(surname(id))}</b>${o.g ? `<em>${plural(o.g, "goal")}</em>` : ""}${o.yc ? '<i class="yc" aria-label="Booked"></i>' : ""}${energy(o.st)}${mrate(M.playerRating(m, s, id))}</li>`; }).join("")}</ul></div>`).join("")}</div>`;
    if (L.panel === "other") return `<ul class="oth">${L.others.map(o => `<li><span>${esc(cname(o.m.f.h))}</span><b>${o.m.sc[0]}–${o.m.sc[1]}</b><span>${esc(cname(o.m.f.a))}</span></li>`).join("")}</ul>`;
    return Q.feed.length ? `<ol class="feed">${feedHTML(Q.feed, L.k)}</ol>` : `<p class="mu">The story of the match will build up here.</p>`;
  }
  // ---------------- the breaks: half-time and extra time ----------------
  const BRK = { ht: ["Half-time", "Start the second half"], et: ["Extra time", "Start extra time"], etht: ["Half-time in extra time", "Start the last fifteen minutes"] };
  const goalsOf = (Q, s) => { const g = Q.shots.filter(x => x.g && x.s === s && !x.hid); return g.length ? g.map(x => `<li>${esc(surname(x.p))} ${x.m}'${x.how === "pen" ? " pen" : ""}${x.a && pn(x.a) ? `<em>${esc(surname(x.a))}</em>` : ""}</li>`).join("") : ""; };
  function rows(st, k) {  // [{k, t, h, a}]: every number of the match, home left, away right
    return `<div class="sts">${st.map(r => { const a = parseFloat(r.h) || 0, b = parseFloat(r.a) || 0; return `<div class="st"><b>${r.h}</b><span>${esc(r.t)}</span><b>${r.a}</b><i style="background:${a + b ? k[1].n : "#8a7fa8"}"><u style="width:${a + b ? a / (a + b) * 100 : 50}%;background:${a + b ? k[0].n : "#8a7fa8"}"></u></i></div>`; }).join("")}</div>`;
  }
  const oldRows = st => [["Possession", st.poss + "%", 100 - st.poss + "%"], ["Shots", ...st.sh], ["On target", ...st.sot], ["Expected goals", ...st.xg.map(x => (+x).toFixed(1))], ["Corners", ...st.cor]].concat(st.fou ? [["Fouls", ...st.fou]] : [], st.off ? [["Offsides", ...st.off]] : [], st.yc ? [["Yellow cards", ...st.yc]] : [], st.rc ? [["Red cards", ...st.rc]] : []).map(x => ({ t: x[0], h: x[1], a: x[2] }));
  const manRow = (x, m, s) => { const p = pl(x.id), o = m.t[s].on[x.id]; return p ? `<li><span class="nm"><b>${esc(short(p.n))}</b>${x.g ? `<em>${plural(x.g, "goal")}</em>` : ""}${x.a ? `<em>${plural(x.a, "assist")}</em>` : ""}${o && o.yc ? '<i class="yc" role="img" aria-label="Booked"></i>' : ""}${o && o.out != null ? `<em class="off">off ${o.out}'</em>` : ""}</span>${energy(x.st)}${mrate(x.r)}</li>` : ""; };
  function breakView() {
    const L = U.live, m = L.m, R = M.report(m), nm = [cname(m.f.h), cname(m.f.a)], b = BRK[L.brk], bp = R.best && pl(R.best.id), mp = R.mvp && pl(R.mvp.id), star = (p, x, t) => p ? `<li>${face(p, 48)}<div><b>${esc(p.n)}</b><span>${t}: ${esc(x.why)}</span></div></li>` : "";
    return `<div class="ovl"><div class="wn"><header><h1>${b[0]}</h1><div class="gl"><ul>${goalsOf(L.Q, 0)}</ul><ul>${goalsOf(L.Q, 1)}</ul></div></header>${panes("brk", [["num", "The numbers", rows(R.stats, L.k) + onTop(L.Q, m, L.k, 0, m.f)], ["say", "What works", `${R.good.length ? `<ul class="pts ok">${R.good.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="mu">Nothing stands out yet.</p>`}<h3>What does not</h3>${R.bad.length ? `<ul class="pts no">${R.bad.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="mu">No clear problem.</p>`}<ul class="deals">${star(bp, R.best, "Your best")}${mp && mp !== bp ? star(mp, R.mvp, "Best on the pitch") : ""}</ul>`], ["men", "Players", [L.side, 1 - L.side].map(s => `<div class="men1"><h3>${esc(nm[s])}</h3><ul>${R.players[s].map(x => manRow(x, m, s)).join("")}</ul></div>`).join("")]])}${halfTalk()}<div class="bgo">${btn("lgo", b[1], { c: "b" })}${btn("lchange", "Subs and tactics", { c: "b2" })}</div></div></div>`;
  }

  // ---------------- the shoot-out ----------------
  function shootView() {
    const L = U.live, m = L.m, X = L.so, nm = [cname(m.f.h), cname(m.f.a)];
    if (X.st === "order") return `<div class="ovl"><div class="wn so"><header><h1>Penalties</h1><p>Five each, then sudden death. Choose who goes when: the first five are the ones that count most.</p></header><div class="pb" data-sc="tko"><ol class="tko">${X.order.map((id, i) => { const p = pl(id); return p ? `<li class="${i < 5 ? "first" : ""}"><i>${i + 1}</i>${face(p, 40)}<span class="nm"><b>${esc(p.n)}</b><span>${cap(POSN[p.pos])}, ${p.pos === "GK" ? "goalkeeper" : "finishing " + p.at[1]}</span></span>${btn("soup", "Up", { c: "b2", d: { i }, off: i === 0, l: `Move ${p.n} up` })}${btn("sodn", "Down", { c: "b2", d: { i }, off: i === X.order.length - 1, l: `Move ${p.n} down` })}</li>` : ""; }).join("")}</ol></div><div class="bgo">${btn("sogo", "Start the shoot-out", { c: "b" })}</div></div></div>`;
    return `<div class="shoot"><div class="cv"><canvas id="pitch2d" role="img" aria-label="The penalty, seen from behind the taker"></canvas></div><div class="side"><p id="lcall" role="status" aria-live="polite"></p><div id="sodots"></div><div class="acts">${btn("lpause", L.pause ? "Play" : "Pause", { c: "b" })}${btn("lend", "Skip to the end", { c: "tx" })}</div></div></div>`; void nm;
  }
  function dots() {  // two rows of kicks: scored, missed, still to come
    const L = U.live, m = L.m, X = L.so, n = Math.max(5, ...[0, 1].map(s => X.log.filter(k => k.s === s).length));
    return [0, 1].map(s => { const l = X.log.filter(k => k.s === s), h = s ? m.f.a : m.f.h, sc = l.filter(k => k.res === "goal").length; return `<div class="dts">${crest(h, 30)}<b>${esc(cname(h))}</b><ol>${Array.from({ length: n }, (_, i) => { const k = l[i], now = X.now && X.now.s === s && i === l.length; return `<li class="${k ? (k.res === "goal" ? "in" : "out") : now ? "now" : ""}"><span>${k ? `${esc(surname(k.p))}, ${k.res === "goal" ? "scored" : k.res === "saved" ? "saved" : "missed"}` : now ? esc(surname(X.now.p)) + " to take" : "To come"}</span></li>`; }).join("")}</ol><strong>${sc}</strong></div>`; }).join("") + (X.log.length || X.now ? `<ul class="klog">${X.log.slice(-6).reverse().map(k => `<li>${esc(kickText(k))}</li>`).join("")}</ul>` : "");
  }
  const discs = {};
  function disc(id) {  // what the penalty scene draws for a player: photo or initials, and his name
    const p = pl(id); if (!p) return null; if (discs[id]) return discs[id]; const o = discs[id] = { n: surname(id), i: initials(p), img: null };
    if (hasFace(p)) { const src = (OPFace.html(p.id, p.n, 160).match(/src="([^"]+)"/) || [])[1]; if (src) { const im = new Image(); im.onload = () => { o.img = im; }; im.src = src; } } return o;
  }
  const kickText = k => k.txt || (k.txt = kickLine(k));
  function nextKick() {
    const L = U.live, X = L.so, m = L.m, K = X.over ? null : M.shootKick(m); if (!K) return;
    const T = m.t[K.s], o = T.on[K.p]; K.num = o ? P2D.numbers(T.form)[o.slot] : ""; K.pic = disc(K.p); K.gpic = disc(K.gk); X.now = K; X.wait = 1500;
    const c = $("#lcall"); if (c) { c.textContent = `${K.sudden ? "Sudden death. " : ""}${pn(K.p)} against ${surname(K.gk) || "the goal"}`; c.className = "on"; c.style.setProperty("--g", lk(K.s).n); } paintShoot();
    P2D.kick(K, () => { if (U.live !== L) return; X.log.push(K); X.now = null; const t = kickText(K); L.Q.feed.push({ m: 120, tm: "Pen", s: K.s, c: K.res === "goal" ? "bk" : "big", t }); const e = $("#lcall"); if (e) e.textContent = t; if (K.over) { X.over = 1; const w = K.sc[0] > K.sc[1] ? 0 : 1; L.Q.feed.push({ m: 120, tm: "Pen", c: "mark", t: `${cname(w ? m.f.a : m.f.h)} win the shoot-out ${Math.max(...K.sc)}–${Math.min(...K.sc)}.` }); setTimeout(() => { if (U.live === L) { if (e) e.textContent = `${cname(w ? m.f.a : m.f.h)} win the shoot-out`; } }, 1300); setTimeout(() => { if (U.live === L) finishLive(); }, 3600); } paintShoot(); });
  }
  function paintShoot() { const L = U.live, d = $("#sodots"), s = $("#lsc"), n = $("#lmin"); if (d) d.innerHTML = dots(); if (s) s.innerHTML = `${L.shown[0]}<i>–</i>${L.shown[1]}`; if (n) n.textContent = L.so.log.length ? `Penalties ${L.so.log.slice(-1)[0].sc.join("–")}` : "Penalties"; }

  // ---------------- the shape of both teams, with and without the ball ----------------
  function shapeSVG(m, s, k) {  // side s has the ball and attacks to the right
    const a = M.shape(m, s).with, b = M.shape(m, 1 - s).without, d = (l, f, kit) => l.map(q => { const x = f ? 100 - q.x : q.x, y = f ? 100 - q.y : q.y; return `<circle cx="${(x * 1.05).toFixed(1)}" cy="${(y * 0.68).toFixed(1)}" r="2.900" fill="${kit.f}" stroke="${kit.s}" stroke-width=".9"/>`; }).join("");
    return `<svg class="shp" viewBox="-1 -1 107 70" role="img" aria-label="${esc(cname(m.t[s].tid))} with the ball"><path d="M0 0h105v68H0z" fill="#1f6b45"/><path d="M0 0h105v68H0zM52.500 0v68M0 14h16v40H0M105 14H89v40h16" fill="none" stroke="#ffffff" stroke-opacity=".4" stroke-width=".7"/>${d(b, 1, k[1 - s])}${d(a, 0, k[s])}</svg>`;
  }
  function tactics() { const L = U.live, m = L.m; return [L.side, 1 - L.side].map(s => `<div class="tcs"><h3>${esc(cname(m.t[s].tid))} with the ball</h3>${shapeSVG(m, s, L.k)}<p><b>${esc(M.shapeName(m.t[s].form))}.</b> ${esc(safe(() => M.shape(m, s).note, ""))}</p></div>`).join(""); }

  // ---------------- the match-day team: from the preparation, and back to it ----------------
  let raf = 0, ival = 0;
  function liveBind() {
    const L = U.live; clearInterval(ival); cancelAnimationFrame(raf);
    document.documentElement.classList.toggle("mg-lock", !!L.menu); const cv = $("#pitch2d"); if (L.slow && !L.so && !L.brk) { P2D.stop(); slBind(); L.last = performance.now(); ival = setInterval(() => tick(performance.now(), false), 60); return; } fitLive();
    if (!cv) { paintLive(); return; }
    if (seePitch && cv) { seePitch.disconnect(); seePitch.observe(cv.parentElement); }
    P2D.init(cv, L.m, { side: L.side, calm: calm(), shape: !!L.lines, mode: L.mode, log: () => L.Q.shots, onLand: landed, onStep: (a, e, p, from, how0) => { const t = stepLine(a, e, p, from, how0); if (t) call(t, e.s); } });
    if (L.so) { P2D.penScene(); paintShoot(); } else paintLive(); fitLive(); P2D.resize(); L.last = performance.now();
    ival = setInterval(() => tick(performance.now(), false), 60);
    const fr = t => { if (U.live !== L || !document.body.contains(cv)) return; tick(t, true); raf = requestAnimationFrame(fr); }; raf = requestAnimationFrame(fr);
  }
  function call(t, s) { const c = $("#lcall"); if (!c) return; c.textContent = t; c.className = t ? "on" : ""; if (U.live) U.live.callM = U.live.m.min; c.style.setProperty("--g", s != null && s >= 0 ? lk(s).n : "#c3b2ff"); }
  function goalCard(e) {
    const g = $("#lgoal"), p = pl(e.p); if (!g || !p) return; const k = lk(e.s), tid = U.live.m.t[e.s].tid;
    g.style.cssText = `--c:${k.f};--ct:${k.t}`; g.innerHTML = `${face(p, 64)}<div><b>${esc(p.n)}</b><span>${e.m}'${e.how === "pen" ? ", penalty" : ""}${e.a && pn(e.a) ? `. Assist: ${esc(pn(e.a))}` : ""}</span></div>${crest(tid, 44)}`; g.hidden = false; clearTimeout(goalCard.t); goalCard.t = setTimeout(() => { g.hidden = true; }, U.live.sp === 2 ? 1700 : 2900);
  }
  function fitLive() { const lv = $(".lv"); if (!lv || !phone()) return; const cv = $(".lv .stage .cv"); if (cv) root.style.setProperty("--ph", cv.clientHeight + "px"); }
  window.addEventListener("resize", () => { if (U.live) { fitLive(); P2D.resize(); } });
  // the pitch always fits its space, also when the buttons below it get taller later
  const seePitch = window.ResizeObserver ? new ResizeObserver(() => { if (U.live && !phone()) P2D.resize(); }) : null;
  function push(e, m) { const L = U.live, x = line(m, e); if (!x || x.hide) return; x.m = e.m; x.s = e.s; x.k = MARK[e.t] || ""; L.Q.feed.push(x); if (x.call || ["goal", "tac", "big", "big bk", "mark"].includes(x.c)) call(x.call || (x.c === "goal" && x.h ? x.h : (x.h ? x.h + ": " : "") + x.t), e.s); }
  function landed(e, quick) { const L = U.live; if (!L) return; if (e.t === "goal") { L.shown[e.s]++; if (!quick) { goalCard(e); SND.goal(e.s === L.side); } } else if (!quick && (e.xg || 0) >= 0.2) SND.near(); const sh = L.Q.shots.filter(x => x.hid && x.m === e.m && x.s === e.s && x.p === e.p)[0]; if (sh) sh.hid = 0; push(e, L.m); paintLive(); }
  function stepOthers(end) { U.live.others.forEach(o => { if (o.fin) return; o.m.auto = true; if (end) M.runToEnd(o.m); else if (!o.m.done) M.step(o.m); if (o.m.done) { o.fin = true; M.finishMatch(o.m); } }); }
  // ================ MINUTE BY MINUTE: the slow simulation ================
  // The same match engine as the 2D match, told on two team sheets: both line-ups face each other, every goal, card and change
  // lands next to the name, a chance travels from name to name, and the other matches of the day run beside it.
  // Everything that is shown comes from the engine; nothing is shown before it is told.
  const SND = {  // made in the browser, off until somebody turns it on
    on: (() => { try { return localStorage.getItem("opmgr-snd") === "1"; } catch (e) { return false; } })(), ctx: null,
    ac() { if (!this.ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; this.ctx = new A(); } if (this.ctx.state === "suspended") this.ctx.resume(); return this.ctx; },
    tone(f, d, o) { o = o || {}; if (!this.on) return; const c = this.ac(); if (!c) return; const t = c.currentTime + (o.at || 0), g = c.createGain(), s = c.createOscillator(); s.type = o.type || "sine"; s.frequency.setValueAtTime(f, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v || .1, t + .015); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.connect(g).connect(c.destination); s.start(t); s.stop(t + d + .05); },
    crowd(d, o) { o = o || {}; if (!this.on) return; const c = this.ac(); if (!c) return; const t = c.currentTime, n = Math.floor(c.sampleRate * d), b = c.createBuffer(1, n, c.sampleRate), ch = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = l * .96 + (Math.random() * 2 - 1) * .3; ch[i] = l; } const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = "bandpass"; f.frequency.setValueAtTime(o.f || 500, t); f.frequency.linearRampToValueAtTime(o.to || o.f || 500, t + d); f.Q.value = .6; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v || .2, t + (o.att || d * .3)); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.connect(f).connect(g).connect(c.destination); s.start(t); s.stop(t + d); },
    whistle(n) { for (let i = 0; i < (n || 1); i++) { this.tone(2850, .3, { type: "triangle", v: .05, at: i * .42 }); this.tone(2930, .3, { type: "triangle", v: .035, at: i * .42 }); } },
    goal(us) { this.crowd(us ? 3 : 1.6, { f: 420, to: us ? 900 : 380, v: us ? .8 : .3, att: .18 }); }, build() { this.crowd(1.2, { f: 320, to: 620, v: .22, att: .9 }); }, near() { this.crowd(1.1, { f: 700, to: 350, v: .4, att: .1 }); }, kick() { this.tone(150, .09, { v: .12, to: 60 }); }, card() { this.whistle(1); }
  };
  const sndBtn = () => btn("snd", `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke-linejoin="round"/>${SND.on ? '<path d="M16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>' : '<path d="M17 9.500l5 5M22 9.500l-5 5"/>'}</svg>`, { c: "b2 sndb", on: SND.on, l: SND.on ? "Sound is on" : "Sound is off" });
  const SPD = [1, 2, 4], PERM = 640, BEAT = 900;
  let askedBefore = {};  // what the assistant asked in the last match: he does not start with the same question again
  function newSlow(L) {
    let sx = 1; try { sx = +localStorage.getItem("opmgr-sx") || 1; } catch (e) { } if (!SPD.includes(sx)) sx = 1;
    const mem = { n: 0, last: 0, used: {}, prev: askedBefore }; askedBefore = mem.used;
    return { sx, q: [], w: 1100, mem, ask: null, todo: [], win: M.chanceNow(L.m), spell: 0, pos: livePos(L), html: {}, lit: {}, want: "" };
  }
  const nmz = t => String(t).replace(/\{(-?\d+)\}/g, (_, id) => surname(+id) || "him");
  const slMs = v => v / L_().slow.sx, L_ = () => U.live;

  // ---------------- the frame ----------------
  function liveHead(L) {  // both clubs in their own colours, the score in the middle, the scorers under the name
    const m = L.m, f = m.f, one = (s, t) => `<div class="tm ${s ? "a" : "h"}" style="--c:${esc(lk(s).f)};--ct:${esc(lk(s).t)};--cs:${esc(lk(s).s)}">${crest(t, 52)}<div><b>${esc(cname(t))}</b><ul id="lg${s}"></ul></div></div>`;
    return `<header class="lhd">${one(0, f.h)}<p><strong id="lsc" aria-live="polite"></strong><span id="${sheets(L) ? "lcmp" : "lmin"}"></span></p>${one(1, f.a)}</header>`;
  }
  const sheets = L => L.slow && !L.brk && !L.so;  // the team sheets are on the screen
  function paintHead(L) {
    const m = L.m, set = (id, h) => { const e = $(id); if (e && e._h !== h) { e._h = h; e.innerHTML = h; } }, agg = m.agg ? `${L.shown[0] + m.agg[0]}–${L.shown[1] + m.agg[1]} on aggregate` : "";
    set("#lsc", `${L.shown[0]}<i>–</i>${L.shown[1]}`); set("#lmin", clock(m) + (agg && !sheets(L) ? ", " + agg : "")); set("#lcmp", esc(agg || stage(m.f)));
    [0, 1].forEach(s => { const g = {}; L.Q.shots.forEach(x => { if (x.g && x.s === s && !x.hid) (g[x.p] = g[x.p] || []).push(x.m + "'" + (x.how === "pen" ? " pen" : "")); }); set("#lg" + s, Object.keys(g).map(id => `<li>${esc(surname(+id))} ${g[id].join(", ")}</li>`).join("")); });
  }
  const slTabs = L => (phone() ? [["men", "Teams"]] : []).concat([["story", "Events"], ["stats", "Stats"], ["duels", "Tactics"]], phone() ? (L.others.length || leagueOf(L) ? [["other", "Scores"]] : []) : leagueOf(L) ? [["tbl", "Table"]] : []);
  function slowView() {
    const L = U.live, S = L.slow, tabs = slTabs(L); if (!tabs.some(x => x[0] === L.panel)) L.panel = tabs[0][0];
    const pale = s => P2D.contrast(lk(s).f, "#ffffff") < 1.5, lc = s => pale(s) ? [lk(s).t, lk(s).s, "#1d0f38"].filter(c => P2D.contrast(c, "#ffffff") >= 2.5)[0] : lk(s).f;  // a white shirt does not show on paper: the man with the ball then gets the other colour
    const side = s => `<section class="fs-t ${s ? "a" : "h"}" style="--c:${esc(lk(s).f)};--ct:${esc(lk(s).t)};--l:${esc(lc(s))};--lt:${esc(pale(s) ? "#ffffff" : lk(s).t)}" aria-label="${esc(cname(L.m.t[s].tid))}"><h3 id="fsh${s}"></h3><ul id="fsx${s}"></ul><h3 id="fsk${s}"></h3><ul id="fsb${s}"></ul></section>`;
    return `<div class="slw" id="slw" role="img"></div>
      <div class="fsm"><div class="fsp" id="stg">${side(0)}<section class="fs-m"><h3>Who is on top</h3><div id="slt"></div><h3>The numbers</h3><div id="fsnum"></div></section>${side(1)}<i class="fs-ball" id="fsball" aria-hidden="true">${MK.goal}</i></div>
      <aside class="fsr"><div class="fsn"><p class="fs-k"><b id="lmin"></b><span id="sth" hidden></span></p><ol id="fsl" aria-hidden="true"></ol><p id="lcall" role="status"></p><p id="stx" hidden></p><p id="fsq"></p></div>
      <div class="ltabs" role="group" aria-label="Match information">${tabs.map(x => btn("lpanel", x[1], { c: "", d: { v: x[0] }, on: L.panel === x[0] })).join("")}</div><div id="lpan" class="lpan"></div>${L.others.length ? `<section class="fs-o"><h3>Latest scores<span id="fspos"></span></h3><div id="fsoth"></div></section>` : ""}</aside>
      <div class="tbg" id="stgl" hidden></div><div class="tba" id="sta" hidden></div></div>
      <div class="lc sll"><div class="ctl"><div id="lplay"></div>${seg("slx", SPD.map(x => [x, x + "×"]), S.sx, {}, "Speed")}</div><div class="quick" id="lquick"></div><div class="ctl">${btn("lshout", "Shout", { c: "b2" })}${btn("lchange", "Subs<span>&nbsp;and tactics</span>", { c: "b2", l: "Subs and tactics" })}${sndBtn()}${btn("lend", "Skip<span> to the end</span>", { c: "tx", l: "Skip to the end" })}</div></div>`;
  }
  // ---------------- the two team sheets ----------------
  let ROW = {};  // every man of both squads has one row for the whole match
  function slBind() { if (!$("#stg")) return; ROW = {}; slPaint(); if (U.live.slow.ask) slAskPaint(); }
  function slSquads(m) {  // the eleven that started and the bench, in the order they began; also right for a match that is picked up again
    return [0, 1].map(s => { const T = m.t[s], x = T.slots.slice(), b = T.bench.slice(); m.ev.filter(e => e.t === "sub" && e.s === s).reverse().forEach(e => { const i = x.indexOf(e.p); if (i >= 0) x[i] = e.o; b.unshift(e.p); }); const l = x.filter(Boolean); Object.keys(T.on).forEach(id => { if (!l.includes(+id) && !b.includes(+id)) l.push(+id); }); return { x: l, b }; });
  }
  function slMarks(L) {  // what everybody has done, as far as it has been told
    const hid = L.slow.todo.filter(e => !e.told), o = {}, g = id => o[id] = o[id] || { g: 0, a: 0 };
    L.m.ev.forEach(e => { if (hid.includes(e)) return; if (e.t === "goal") { g(e.p).g++; if (e.a) g(e.a).a++; } else if (e.t === "yc") g(e.p).yc = 1; else if (e.t === "rc") g(e.p).rc = e.m; else if (e.t === "inj") g(e.p).inj = 1; else if (e.t === "penmiss") g(e.p).pm = 1; else if (e.t === "sub") { g(e.p).on = e.m; g(e.o).off = e.m; } }); return o;
  }
  const AR = (up, t) => `<i class="ar2 ${up ? "u" : "d"}" title="${up ? "On" : "Off"} in the ${M.ord(t)} minute"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="${up ? "M6 11V2M2 6l4-4 4 4" : "M6 1v9M2 6l4 4 4-4"}"/></svg>${t}'</i>`;
  function slRows() {
    const L = U.live, S = L.slow, m = L.m; if (!$("#fsx0")) return; if (!S.mem.sq) S.mem.sq = slSquads(m); const K = slMarks(L);
    if (!S.busy || !S.snap) { S.snap = {}; [0, 1].forEach(s => { const T = m.t[s]; Object.keys(T.on).forEach(id => { S.snap[id] = [T.on[id].st, M.playerRating(m, s, +id)]; }); }); }
    [0, 1].forEach(s => {
      const T = m.t[s], F = M.shape11(T.form), mine = s === L.side, left = T.maxSubs - T.subs, set = (id, h) => { const e = $(id); if (e && e._h !== h) { e._h = h; e.innerHTML = h; } };
      set("#fsh" + s, `<b>${esc(M.shapeName(T.form))}</b>`); set("#fsk" + s, `<b>Bench</b><span>${left ? plural(left, "change") + " left" : "No changes left"}</span>`);
      [["x", S.mem.sq[s].x], ["b", S.mem.sq[s].b]].forEach(([k, l]) => { const box = $("#fs" + k + s); if (k === "b") { const n = Math.max(S.mem.sq[0].b.length, S.mem.sq[1].b.length, 5), g = $("#stg").style; g.setProperty("--nb", n); g.setProperty("--nr", n + "fr"); } l.forEach(id => {
        const p = pl(id); if (!p) return; const o = T.on[id], x = K[id] || {}, was = k === "x" || x.on != null, out = was && (x.off != null || x.rc || o && o.out != null && !S.busy), on = was && !out, v = S.snap[id], act = mine && !m.done && (on ? left : !was && left);
        const h = `<i class="fs-p">${esc(o ? F[o.slot] ? F[o.slot][0] : p.pos : p.pos)}</i>${face(p, 26)}<b class="fs-n">${esc(surname(id))}</b><span class="fs-i">${x.on != null ? AR(1, x.on) : ""}${x.g ? `<i class="fs-g" title="${plural(x.g, "goal")}">${MK.goal.repeat(Math.min(3, x.g))}${x.g > 3 ? x.g : ""}</i>` : ""}${x.a ? `<i class="fs-a" title="${plural(x.a, "assist")}">A${x.a > 1 ? x.a : ""}</i>` : ""}${x.pm ? `<i class="fs-c" title="Missed a penalty">${MK.pm}</i>` : ""}${x.yc && !x.rc ? '<i class="yc" role="img" aria-label="Booked"></i>' : ""}${x.rc ? '<i class="yc rc" role="img" aria-label="Sent off"></i>' : ""}${x.inj ? `<i class="fs-c fs-h" title="Hurt">${MK.inj}</i>` : ""}${x.off != null ? AR(0, x.off) : ""}</span>${on && v ? energy(v[0]) : ""}${was && v ? mrate(v[1]) : ""}`;
        let r = ROW[id]; if (!r) { const li = document.createElement("li"); box.appendChild(li); r = ROW[id] = { el: li, s, id: +id }; } const wrap = act ? `<button type="button" data-a="${on ? "slman" : "lchange"}" data-id="${id}" aria-label="${on ? "Take off " : "Bring on "}${esc(p.n)}">${h}</button>` : `<div>${h}</div>`;
        if (r.h !== wrap) { r.h = wrap; r.el.innerHTML = wrap; } const c = (on ? "" : out ? "out" : "res") + (S.lit[id] ? " l" + S.lit[id] : ""); if (r.c !== c) { r.c = c; r.el.className = c; }
      }); });
    });
  }
  function lit(id, v) { const S = U.live.slow, r = ROW[id]; if (v) S.lit[id] = v; else delete S.lit[id]; if (r) { r.c = r.el.className = r.el.className.replace(/ ?l[123]\b/g, "") + (v ? " l" + v : ""); } }
  function litOff() { Object.keys(U.live.slow.lit).forEach(id => lit(id, 0)); }
  function ballTo(id, ms, off) {  // the ball lies next to the name of the man who has it
    const b = $("#fsball"), g = $("#stg"), r = ROW[id]; if (!b) return; if (!r || !g.offsetParent) { b.classList.remove("on"); return; }
    const G = g.getBoundingClientRect(), q = r.el.getBoundingClientRect(), w = b.offsetWidth, x = (r.s ? q.left - w - 3 : q.right + 3) - G.left, y = q.top + q.height / 2 - G.top - w / 2 + (off || 0) * q.height, fresh = !b.classList.contains("on");
    b.style.transition = fresh || calm() ? "none" : `transform ${Math.round(slMs(ms))}ms cubic-bezier(.35,.05,.3,1)`; b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; b.classList.add("on");
  }
  // ---------------- a move, step by step ----------------
  function sayNow(t, s) { const c = $("#lcall"), l = $("#fsl"); if (!t) return; if (c && l && c.textContent) { const li = document.createElement("li"); li.textContent = c.textContent; l.appendChild(li); while (l.children.length > 2) l.firstChild.remove(); } call(t, s); }
  function calmDown() { litOff(); const b = $("#fsball"); if (b) b.classList.remove("on"); ["#sth", "#stx", "#stgl"].forEach(x => { const e = $(x); if (e) e.hidden = true; }); const l = $("#fsl"); if (l) l.innerHTML = ""; }
  function title(t, s) { const h = $("#sth"); if (!h) return; h.textContent = t; h.style.cssText = `--c:${lk(s).f};--ct:${lk(s).t}`; h.hidden = false; }
  const MOVE = { counter: "{c} break", set: "Set piece for {c}", pen: "Penalty for {c}", press: "{c} win it high up", cross: "{c} attack down the {l}", through: "{c} look for the gap", long: "{c} have room to shoot", open: "{c} build an attack" };
  function slMove(e) {  // the queue of everything that happens in one chance
    const L = U.live, m = L.m, s = e.s, T = m.t[s]; P2D.plan(m, e); const act = (e.seq || []).filter(q => q.a !== "save" && q.a !== "block" && ROW[q.p]), big = e.t === "goal" || e.t === "penmiss" || (e.xg || 0) >= 0.12 || e.end === "post", mid = !big && (e.xg || 0) >= 0.055, last = act[act.length - 1], out = [];
    if (!last || (!big && !mid) || calm() && e.t !== "goal") return [{ f: () => told(e, 0), w: 420 }];
    const use = big ? act : act.slice(-2), info = q => { const o = m.t[ROW[q.p].s].on[q.p]; return { id: q.p, slot: o ? o.slot : 0 }; };
    use.forEach((q, i) => {
      const prev = use[i - 1], p = info(q), from = prev && info(prev);
      out.push({ w: i ? BEAT : BEAT * 1.15, f: () => {
        if (!i) { calmDown(); call(""); title((big ? MOVE[e.how] || MOVE.open : "{c} come forward").replace("{c}", cname(T.tid)).replace("{l}", { L: "left", R: "right", C: "flank" }[e.lane]), s); if (big) SND.build(); }
        if (prev && prev.p !== q.p) { lit(prev.p, 2); SND.kick(); } lit(q.p, 1); ballTo(q.p, BEAT * 0.62);
        sayNow(!i ? stepLine("start", e, p, null, q.a) : q.a === "clear" ? stepLine("clear", e, p, from) : prev.p === q.p ? stepLine("carry", e, p, from) : stepLine(prev.a === "clear" ? "loose" : prev.a === "cross" ? "cross" : "pass", e, p, from), s);
      } });
    });
    out.push({ w: big ? 780 : 420, f: () => { lit(last.p, 3); sayNow(stepLine(e.head ? "head" : "shot", e, info(last)), s); const x = $("#stx"); if (x && big && e.xg) { x.innerHTML = `Goes in <b>${Math.max(1, Math.round(e.xg * 100))}</b> times out of 100`; x.hidden = false; } } });
    out.push({ w: 360, f: () => { SND.kick(); const b = e.end === "blocked" && ROW[e.blk] ? e.blk : ROW[e.gk] ? e.gk : 0; if (b) { lit(b, e.t === "goal" ? 2 : 1); ballTo(b, 300, e.t === "goal" || e.t === "save" || b === e.blk ? 0 : -1.1); } } });
    out.push({ w: e.t === "goal" ? 3000 : big ? 1500 : 950, f: () => { told(e, 1); if (e.t === "goal") slGoal(e); else if (big) SND.near(); } });
    out.push({ w: 120, f: () => { calmDown(); call(""); } });
    return out;
  }
  function slGoal(e) {
    const g = $("#stgl"), p = pl(e.p), L = U.live; if (!g || !p) return; const k = lk(e.s); SND.goal(e.s === L.side || !e.s);
    g.style.cssText = `--c:${k.f};--ct:${k.t};--cs:${k.s}`; g.innerHTML = `<span class="gp">${face(p, 116)}</span><div><b>${esc(p.n)}</b><p>${e.m}'${e.how === "pen" ? ", penalty" : ""}${e.a && pn(e.a) ? `. Assist: ${esc(pn(e.a))}` : ""}</p></div><strong>${L.shown[0]}<i>–</i>${L.shown[1]}</strong>`; g.hidden = false;
  }
  const MARK = { goal: "goal", penmiss: "pm", yc: "yc", rc: "rc", sub: "sub", inj: "inj" };
  function told(e, shown) {  // now it is known: the score, the names, the match line, the story
    const L = U.live, m = L.m; e.told = 1; if (e.t === "goal") L.shown[e.s]++;
    const sh = L.Q.shots.filter(x => x.hid && x.m === e.m && x.s === e.s && x.p === e.p)[0]; if (sh) sh.hid = 0;
    const x = line(m, e); if (x && !x.hide) { x.m = e.m; x.s = e.s; x.k = MARK[e.t] || ((e.xg || 0) >= 0.25 ? "big" : ""); L.Q.feed.push(x); if (shown || e.t !== "save" && e.t !== "miss") sayNow(x.call || (x.h ? x.h + (x.c === "goal" ? "" : ": " + x.t) : x.t), e.s); }
    paintHead(L); slRows(); slLine(); slStory();
  }
  // ---------------- the clock ----------------
  function slTick(dt) {
    const L = U.live, S = L.slow; if (L.pause || L.menu || S.ask) return; S.w -= dt * S.sx; let n = 0;
    while (S.w <= 0 && n++ < 12) { const a = S.q.shift(); if (a) { S.w = Math.max(S.w, -60) + a.w; a.f(); } else if (L.m.done) { if (!L.fin) { L.fin = true; SND.whistle(3); call("Full-time", -1); setTimeout(() => { if (U.live === L) finishLive(); }, calm() ? 300 : 1500 / Math.min(2, S.sx)); } return; } else { slMinute(); } if (U.live !== L || S.ask || L.brk || L.so || L.menu) return; }
  }
  function slMinute() {
    const L = U.live, m = L.m, S = L.slow, T = m.t[L.side], sc0 = L.others.map(o => o.m.sc[0] + o.m.sc[1]).join(), ev = M.step(m); stepOthers(false); if (m.min % 5 === 2) setTimeout(keepLive, 0); momentum(L.Q, m, ev); S.w += PERM * (m.min >= 80 && Math.abs(m.sc[0] - m.sc[1]) <= 1 ? 1.35 : 1);
    const c = $("#lmin"); if (c) { c.textContent = clock(m); c._h = null; } if (m.min - (L.callM || 0) > 3) call("");
    slQueue(ev); if (S.q.length) S.busy = 1;  // what has just happened is not on the sheet before it is told
    S.q.push({ w: 0, f: () => { S.busy = 0; S.win = M.chanceNow(m, L.shown); (L.Q.win = L.Q.win || []).push([m.min, S.win.map(x => Math.round(x * 100))]); slElse(sc0); slSpell(); slPaint(); if (T.needSub) { if (m.done) { T.on[T.needSub].out = m.min; T.needSub = null; } else { S.want = ""; L.menu = "subs"; L.off = T.needSub; reLive(); return; } } if (S.brk) { const b = S.brk; S.brk = 0; S.want = ""; if (b === "pens") L.so = { st: "order", order: M.takers(m, L.side).slice(), log: [], wait: 900 }; else L.brk = b; render(true); return; } if (S.want && !m.done) { const w = S.want; S.want = ""; L.menu = w; L.off = S.whom || null; S.whom = 0; reLive(); return; } if (!m.done) slQuestion(); } });
  }
  function slQueue(ev, front) {
    const L = U.live, m = L.m, S = L.slow, q = [];
    ev.forEach(e => {
      record(L.Q, m, e); if (!e.kept || e.t !== "pen") S.todo.push(e);
      if (SHOTT[e.t]) { L.Q.shots[L.Q.shots.length - 1].hid = 1; q.push({ w: 0, f: () => { S.q.unshift(...slMove(e)); } }); return; }
      if (e.t === "pen") { q.push({ w: 0, f: () => slPen(e) }); return; }
      if (e.t === "corner") { e.told = 1; return; }
      if (e.t === "ht" || e.t === "et" || e.t === "etht" || e.t === "shoot") { q.push({ w: 1200, f: () => { told(e, 1); SND.whistle(2); S.brk = e.t === "shoot" ? "pens" : e.t; } }); return; }
      if (e.t === "ft") { q.push({ w: 200, f: () => told(e, 1) }); return; }
      q.push({ w: { yc: 1100, rc: 2000, inj: 1500, sub: 1000, tac: 1300, off: 650 }[e.t] || 500, f: () => { told(e, 1); if (e.t !== "off" && e.t !== "tac") { lit(e.p, 1); if (e.o) lit(e.o, 2); } if (e.t === "yc" || e.t === "rc") SND.card(); } });
      if (e.t !== "off" && e.t !== "tac") q.push({ w: 0, f: () => litOff() });
    });
    if (front) S.q.unshift(...q); else S.q.push(...q);
  }
  function slElse(before) {  // a goal somewhere else that moves you in the table
    const L = U.live, S = L.slow; if (!leagueOf(L)) return; const p = livePos(L), now = L.others.map(o => o.m.sc[0] + o.m.sc[1]); if (S.pos && p !== S.pos && now.join() !== before) { const b = before.split(","), i = now.findIndex((v, j) => v !== +b[j]), o = L.others[i]; if (o) L.Q.feed.push({ m: L.m.min, s: -1, c: "else", t: `Elsewhere: ${cname(o.m.f.h)} ${o.m.sc[0]}–${o.m.sc[1]} ${cname(o.m.f.a)}. As it stands you are ${M.ord(p)}.` }); } S.pos = p;
  }
  const PIN = ["{c} are camped in {o}'s half.", "It is one-way traffic now. {o} cannot get out.", "{c} have the ball and will not give it back.", "{o} are holding on for the moment.", "Wave after wave from {c}."];
  function slSpell() { const L = U.live, m = L.m, S = L.slow, v = m.sw || 0; if (Math.abs(v) < 1.35 || m.min - S.spell < 14 || m.min < 5) return; S.spell = m.min; const s = v > 0 ? 0 : 1, t = PIN[(m.min + s) % PIN.length].replace("{c}", cname(m.t[s].tid)).replace("{o}", cname(m.t[1 - s].tid)); L.Q.feed.push({ m: m.min, s, c: "", t }); call(t, s); }
  // ---------------- questions from the bench ----------------
  function slQuestion() { const L = U.live, S = L.slow; if (S.quiet) return; const q = M.benchAsk(L.m, L.side, S.mem); if (!q) return; S.ask = q; slAskPaint(); }
  function slPen(e) { const L = U.live, S = L.slow; if (e.s !== L.side || !L.m.pend) return; const l = M.penMen(L.m); call("Penalty for " + cname(L.m.t[e.s].tid), e.s); SND.whistle(1); S.ask = { k: "pen", pen: 1, m: L.m.min, h: "Penalty. Who takes it?", t: "", o: l.map(x => ({ l: pn(x.id), t: `Finishing ${x.fin}${x.g ? `, ${plural(x.g, "goal")} today` : ""}${x.reg ? ". Your regular taker" : ""}`, on: x.id })) }; slAskPaint(); }
  const fxTxt = e => { const p = v => Math.abs(v) < 0.015 ? "the same" : (v > 0 ? "+" : "−") + Math.round(Math.abs(v) * 100) + "%"; return e ? `<span class="efx"><i>Your chances <b class="${e[0] > 0.015 ? "g" : e[0] < -0.015 ? "r" : ""}">${p(e[0])}</b></i><i>Their chances <b class="${e[1] < -0.015 ? "g" : e[1] > 0.015 ? "r" : ""}">${p(e[1])}</b></i></span>` : ""; };
  function slAskPaint() {
    const L = U.live, S = L.slow, a = $("#sta"), q = S.ask; if (!a) return; if (!q) { a.hidden = true; a.innerHTML = ""; $(".fsm").classList.remove("asking"); return; } const w = q.who && pl(q.who);
    a.innerHTML = `<section class="ask" tabindex="-1" role="dialog" aria-label="${esc(nmz(q.h))}"><header>${w ? face(w, 58) : ""}<div><h2>${esc(nmz(q.h))}</h2>${q.t ? `<p>${esc(nmz(q.t))}</p>` : ""}</div></header><ul>${q.o.map((o, i) => `<li><button type="button" data-a="slans" data-i="${i}">${o.on && pl(o.on) ? face(pl(o.on), 40) : ""}<span><b>${esc(nmz(o.l))}</b><em>${esc(nmz(o.t || ""))}</em></span>${fxTxt(o.e)}</button></li>`).join("")}</ul>${q.pen ? "" : `<p class="mut">${btn("slquiet", "No more questions in this match", { c: "tx" })}</p>`}</section>`;
    a.hidden = false; $(".fsm").classList.add("asking"); a.firstChild.focus({ preventScroll: true });
  }
  function slAnswer(i) {
    const L = U.live, S = L.slow, m = L.m, q = S.ask, o = q && q.o[i]; if (!o) return; S.ask = null; slAskPaint(); L.last = performance.now(); S.w = 500;
    if (q.pen) { slQueue(M.penTake(m, o.on), 1); return; }
    const kept = !Object.keys(o.fx).length, ev = M.benchDo(m, L.side, o);
    (L.Q.dec = L.Q.dec || []).push({ m: m.min, h: nmz(q.h), l: nmz(o.l), kept, sc: L.shown.slice() }); L.Q.feed.push({ m: m.min, s: L.side, c: "you", h: "Your call:", t: dot(nmz(o.l)) }); call(nmz(o.l), L.side); ev.forEach(e => { S.todo.push(e); told(e, 1); }); slPaint();
  }
  // ---------------- the panels ----------------
  const leagueOf = L => M.S.leagues[L.m.f.c] || null;
  function liveTbl(L) {  // the table as it stands with every score of this moment
    const g = leagueOf(L); if (!g) return null; const T = {}; g.teams.forEach(t => { T[t] = g.tbl[t].slice(); });
    [{ f: L.m.f, sc: L.shown }].concat(L.others.filter(o => !o.fin).map(o => ({ f: o.m.f, sc: o.m.sc }))).forEach(x => { [[x.f.h, 0], [x.f.a, 1]].forEach(([t, i]) => { const r = T[t]; if (!r) return; const a = x.sc[i], b = x.sc[1 - i]; r[0]++; r[a > b ? 1 : a === b ? 2 : 3]++; r[4] += a; r[5] += b; r[6] += a > b ? 3 : a === b ? 1 : 0; }); });
    return { t: T, o: M.sortTable(T, g.teams) };
  }
  function livePos(L) { const x = safe(() => liveTbl(L), null); return x ? x.o.indexOf(M.S.user.tid) + 1 : 0; }
  function tblHTML(L) {
    const x = liveTbl(L), me = M.S.user.tid, now = {}; if (!x) return ""; L.others.concat([{ m: { f: L.m.f, sc: L.shown } }]).forEach(o => { now[o.m.f.h] = [o.m.sc[0], o.m.sc[1]]; now[o.m.f.a] = [o.m.sc[1], o.m.sc[0]]; }); const old = M.leagueTable(L.m.f.c);
    return `<table class="ltb"><thead><tr><th></th><th>Club</th><th>Now</th><th>+/−</th><th>Pts</th></tr></thead><tbody>${x.o.map((t, i) => { const r = x.t[t], d = old.indexOf(t) - i, g = r[4] - r[5], s = now[t]; return `<tr class="${t === me ? "me" : ""}"><td>${i + 1}</td><td>${crest(t, 20)}${esc(cname(t))}${d && r[0] > 1 ? `<i class="mv ${d > 0 ? "up" : "dn"}" role="img" aria-label="${d > 0 ? "Up" : "Down"} ${Math.abs(d)}"></i>` : ""}</td><td>${s ? `<span class="${s[0] > s[1] ? "gt" : s[0] < s[1] ? "rt" : ""}">${s[0]}–${s[1]}</span>` : ""}</td><td>${g > 0 ? "+" + g : g}</td><td>${r[6]}</td></tr>`; }).join("")}</tbody></table>`;
  }
  function scoresHTML(L) {  // the other matches of this competition: the last goal on top
    const l = L.others.map((o, i) => { const g = o.m.ev.filter(e => e.t === "goal"), x = g[g.length - 1]; return { m: o.m, i, x, t: x ? x.m : -1 }; }).sort((a, b) => b.t - a.t || a.i - b.i);
    return `<ul class="fs-ls">${l.map(({ m, x }) => `<li class="${x && L.m.min - x.m < 3 && !L.m.done ? "nw" : ""}"><span>${crest(m.f.h, 20)}<b>${esc(cname(m.f.h))}</b></span><strong>${m.sc[0]}–${m.sc[1]}</strong><span class="r"><b>${esc(cname(m.f.a))}</b>${crest(m.f.a, 20)}</span>${x ? `<em class="${x.s ? "r" : ""}">${esc(surname(x.p) || "Goal")} ${x.m}'</em>` : ""}</li>`).join("")}</ul>`;
  }
  const FI = k => MK[k] ? `<i class="fi">${MK[k]}</i>` : "<i></i>";
  function slFeed(L) {  // newest on top, with the same signs as on the sheets
    return `<ol class="feed fs-f">${L.Q.feed.slice().reverse().slice(0, 60).map(e => `<li class="${e.c || ""}"${e.c === "goal" ? ` style="--g:${esc(lk(e.s).n)}"` : ""}><time>${e.tm || e.m + "'"}</time>${FI(e.k || (e.c === "goal" ? "goal" : ""))}<p>${e.h ? `<b>${esc(e.h)}</b> ` : ""}${esc(e.t)}</p></li>`).join("")}</ol>`;
  }
  function slHTML(k) {  // what a tab shows; while a chance is being played it keeps showing the moment before, so nothing is given away
    const L = U.live, S = L.slow; if (k === "men") k = "story"; if (k === "story") { const e = L.Q.feed.length ? [] : edges(L.m); return e.length ? `<h3>What to watch</h3><ul class="wtw">${e.map(x => `<li>${esc(x.t)}</li>`).join("")}</ul>` : L.Q.feed.length ? slFeed(L) : panelOf("story"); } if (S.busy && S.html[k]) return S.html[k];
    return S.html[k] = k === "tbl" ? tblHTML(L) : k === "other" ? `${L.others.length ? scoresHTML(L) : ""}${leagueOf(L) ? `<h3 class="sp">The table right now</h3>${tblHTML(L)}` : ""}` : panelOf(k);
  }
  const panelOf = k => { const L = U.live, was = L.panel; L.panel = k; const h = panel(); L.panel = was; return h; };
  const slSet = (id, h) => { const e = $(id); if (e && e._h !== h) { e._h = h; e.innerHTML = h; } };
  function slStory() { if (["story", "men"].includes(U.live.panel)) slSet("#lpan", slHTML("story")); }
  const MK = { goal: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#fff" stroke="#07051a" stroke-width="1.200"/><path d="M8 4.700l3 2.200-1.200 3.500H6.200L5 6.900z" fill="#07051a"/><path d="M8 4.700V1.600M11 6.900l3-.9M9.800 10.400l1.900 2.500M6.200 10.400l-1.900 2.500M5 6.900l-3-.9" stroke="#07051a" stroke-width="1"/></svg>', pm: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#fff" stroke="#07051a"/><path d="M5 5l6 6M11 5l-6 6" stroke="#c22f3d" stroke-width="2"/></svg>', yc: '<svg viewBox="0 0 16 16"><path d="M4 2h8v12H4z" fill="#f2c230"/></svg>', rc: '<svg viewBox="0 0 16 16"><path d="M4 2h8v12H4z" fill="#e5484d"/></svg>', sub: '<svg viewBox="0 0 16 16"><path d="M5 14V4M2 7l3-3 3 3" stroke="#6fdca6" stroke-width="2" fill="none"/><path d="M11 2v10M8 9l3 3 3-3" stroke="#ff9aa0" stroke-width="2" fill="none"/></svg>', inj: '<svg viewBox="0 0 16 16"><path d="M6 2h4v4h4v4h-4v4H6v-4H2V6h4z" fill="#ff9aa0"/></svg>', big: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="4.500" fill="none" stroke="#fff" stroke-width="2"/></svg>' };
  const slInks = () => onPaper([lk(0), lk(1)]).map(x => x.n);
  function slLine() {  // the match line: who is on top minute by minute, from kick-off at the top to the last minute at the bottom
    const L = U.live, Q = L.Q, m = L.m, n = m.et || m.min > 90 ? 120 : 90, near = {},  hid = L.slow.todo.filter(e => !e.told), c = slInks(); if (!$("#slt")) return;
    const mk = m.ev.filter(e => MARK[e.t] && e.t !== "sub" && !hid.includes(e)).map(e => { const i = e.s + "." + Math.round(e.m / (n / 22)), q = near[i] = (near[i] || 0) + 1; return `<i class="${e.s ? "a" : "h"}${e.t === "inj" ? " hu" : ""}" style="top:${((e.m - 0.5) / n * 100).toFixed(2)}%;--n:${q - 1}" title="${e.m}' ${esc(surname(e.p))}">${MK[MARK[e.t]]}</i>`; }).join(""), mom = L.slow.busy ? Q.mom.slice(0, -1) : Q.mom;
    slSet("#slt", `<svg viewBox="0 0 60 ${n}" preserveAspectRatio="none" role="img" aria-label="Who is on top, minute by minute">${mom.map((v, i) => { const a = Math.max(0.6, Math.abs(v) * 23); return `<rect x="${(v >= 0 ? 30 - a : 30).toFixed(1)}" y="${i + 0.14}" width="${a.toFixed(1)}" height=".72" fill="${c[v >= 0 ? 0 : 1]}"/>`; }).join("")}</svg>${[15, 30, 45, 60, 75, 90, 105].filter(t => t < n).map(t => `<u class="${t === 45 || t === 90 ? "ht" : ""}" style="top:${(t / n * 100).toFixed(2)}%"><s>${t === 45 ? "HT" : t}</s></u>`).join("")}${mk}<b style="top:${Math.min(100, m.min / n * 100).toFixed(2)}%"></b>`);
  }
  function quiet(L) {  // a line for the minutes in which nothing happens
    const l = L.Q.mom.slice(-6), v = l.reduce((a, b) => a + b, 0) / (l.length || 1); if (L.m.done || L.m.phase === "pens") return ""; if (L.pause) return "Paused. Press Play to go on."; if (L.m.min < 4) return "They are under way."; return Math.abs(v) < 0.16 ? "Neither side is on top at the moment." : `${cname(L.m.t[v > 0 ? 0 : 1].tid)} ${Math.abs(v) > 0.42 ? "are all over them at the moment" : "have the better of it at the moment"}.`;
  }
  function slPaint() {
    const L = U.live, S = L.slow, m = L.m, T = m.t[L.side]; paintHead(L); slRows(); slLine();
    const w = S.win, ko = m.ko || m.agg, W = w.map(x => Math.round(x * 100)), nm = [cname(m.f.h), cname(m.f.a)], e = $("#slw"); W[1] = 100 - W[0] - W[2];
    if (e) { e.setAttribute("aria-label", `Chance to win: ${nm[0]} ${W[0]}%, ${ko ? "extra time" : "draw"} ${W[1]}%, ${nm[1]} ${W[2]}%`); if (!e.firstChild) e.innerHTML = "<div><b></b><span></span></div><div><b></b><span></span></div><div><b></b><span></span></div>"; [nm[0], ko ? (m.et ? "Penalties" : "Extra time") : "Draw", nm[1]].forEach((t, i) => { const d = e.children[i]; d.style.cssText = `flex:${Math.max(0.5, W[i])} 1 0;--c:${i === 1 ? "#33295c" : lk(i ? 1 : 0).f};--ct:${i === 1 ? "#ffffff" : lk(i ? 1 : 0).t}`; d.children[0].textContent = W[i] + "%"; d.children[1].textContent = t; d.className = W[i] < 5 ? "xs" : W[i] < (phone() ? 34 : 15) ? "sm" : ""; }); }
    if (!S.busy || !S.num) { const x = liveStats(m); S.num = [["Possession", x.poss + "%", 100 - x.poss + "%"], ["Shots", ...x.sh], ["On target", ...x.sot], ["Expected goals", x.xg[0].toFixed(1), x.xg[1].toFixed(1)], ["Corners", ...x.cor], ["Fouls", ...x.fou]].map(r => `<p><b class="${parseFloat(r[1]) > parseFloat(r[2]) ? "m" : ""}">${r[1]}</b><span>${r[0]}</span><b class="${parseFloat(r[2]) > parseFloat(r[1]) ? "m" : ""}">${r[2]}</b></p>`).join(""); if (!S.busy) ["stats", "tbl", "other"].forEach(k => { delete S.html[k]; if (k !== L.panel) slHTML(k); }); }
    slSet("#fsnum", S.num); slSet("#lpan", slHTML(L.panel)); if ($("#fsoth")) { slSet("#fsoth", scoresHTML(L)); slSet("#fspos", S.pos ? `You are ${M.ord(S.pos)} right now` : ""); } slSet("#fsq", esc(quiet(L))); slSet("#lplay", btn("lpause", L.pause ? "Play" : "Pause", { c: "b" }));
    slSet("#lquick", [[PLAN[0], "ment", "Attitude"], [PLAN[1], "press", "Pressing"]].map(([p, k, l]) => { const v = T.tac[k], n = p.o.length, ar = (d, x) => btn("ltac", `<svg viewBox="0 0 10 14" aria-hidden="true"><path d="${d < 0 ? "M8 1L2 7l6 6" : "M2 1l6 6-6 6"}"/></svg>`, { c: "ar", d: { k, v: Math.max(0, Math.min(n - 1, v + d)) }, off: v + d < 0 || v + d >= n, l: `${l}: ${x}` }); return `<div class="qk">${ar(-1, "less")}<div><span>${l}</span><b>${p.o[v]}</b></div>${ar(1, "more")}</div>`; }).join(""));
  }
  function slOpen(menu, off) {  // subs, tactics and shouts: at once, or right after the attack that is on
    const L = U.live, S = L.slow; if (L.m.done || S.ask) return; if (S.busy && !L.pause) { S.want = menu; S.whom = off || 0; toast("Right after this attack."); return; } L.menu = menu; L.off = off || null; reLive(); const x = $(".sheet.lw"); if (x) x.focus({ preventScroll: true });
  }
  // ---------------- what you say to them: at half-time, and from the line ----------------
  function talkRows(act, off) { return `<ul class="tlk">${Object.keys(M.TALK).map(k => `<li>${btn(act, `<b>${M.TALK[k][0]}</b><span>${M.TALK[k][1]}</span>`, { c: "", d: { k }, off })}</li>`).join("")}</ul>`; }
  function shoutView() { const L = U.live, T = L.m.t[L.side], ok = M.canShout(L.m, L.side); return `<h2>What do you shout?</h2><p class="mu">${ok ? "It works for about ten minutes, and less every time you do it." : `They have just heard you. You can shout again in the ${M.ord(T.said + 12)} minute.`}</p>${talkRows("ltalk", !ok)}`; }
  function halfTalk() { const L = U.live, r = L.talk && L.talk.b === L.brk ? L.talk : null; return `<section class="htk"><h2>${r ? `You: “${M.TALK[r.k][0].toLowerCase()}”` : "What do you tell them?"}</h2>${r ? `<p class="${r.ok > 0 ? "gt" : r.ok < 0 ? "rt" : ""}">${esc(r.t)}</p>` : talkRows("lhalf")}</section>`; }
  // ---------------- afterwards: what your decisions led to ----------------
  function decView(Q, f) {
    if (!Q.dec || !Q.dec.length) return ""; const me = Q.side;
    return `<h3>Your decisions</h3><ul class="dcs">${Q.dec.map((d, i) => { const to = Math.min(d.m + 20, i + 1 < Q.dec.length ? Math.max(Q.dec[i + 1].m, d.m + 8) : 130), l = Q.shots.filter(x => x.m > d.m && x.m <= to), a = l.filter(x => x.s === me), b = l.filter(x => x.s !== me), ga = a.filter(x => x.g), gb = b.filter(x => x.g), end = Math.min(to, f.et ? 120 : 90) - d.m; return `<li><time>${d.m}'</time><p><b>${esc(dot(d.l))}</b> ${end < 3 ? "" : `${plural(a.length, "shot")} for you and ${b.length} for them in the ${end} minutes after it.`}${ga.length ? ` ${esc(ga.map(x => surname(x.p)).join(" and "))} scored.` : ""}${gb.length ? ` They scored${gb.length > 1 ? " " + gb.length + " times" : ""}.` : ""}</p></li>`; }).join("")}</ul>`;
  }
  Object.assign(MORE, {
    slow: () => startLive(1), slx: d => { const S = U.live.slow; S.sx = +d.v; try { localStorage.setItem("opmgr-sx", d.v); } catch (e) { } press("slx", d.v); }, slans: d => slAnswer(+d.i), slquiet: () => { const L = U.live, S = L.slow; S.quiet = 1; S.ask = null; slAskPaint(); L.last = performance.now(); },
    slman: d => slOpen("subs", +d.id), lshout: () => { const L = U.live; if (L.m.done) return; if (sheets(L)) { slOpen("talk"); return; } L.menu = "talk"; reLive(); const x = $(".sheet.lw"); if (x) x.focus({ preventScroll: true }); },
    ltalk: d => { applyPlan(); const L = U.live, r = M.talk(L.m, L.side, d.k, 1); L.menu = null; L.last = performance.now(); L.Q.feed.push({ m: L.m.min, s: L.side, c: "you", h: `You: “${M.TALK[d.k][0].toLowerCase()}”`, t: r.t }); call(r.t, L.side); reLive(); }, lhalf: d => { const L = U.live; L.talk = Object.assign(M.talk(L.m, L.side, d.k), { b: L.brk }); const e = $(".htk"); if (e) e.outerHTML = halfTalk(); },
    snd: () => { SND.on = !SND.on; try { localStorage.setItem("opmgr-snd", SND.on ? "1" : "0"); } catch (e) { } root.querySelectorAll(".sndb").forEach(b => { b.outerHTML = sndBtn(); }); if (SND.on) SND.whistle(1); }
  });

  // ---------------- the big moments: a full screen each, then back to the game ----------------
  // first day at a club, a signing that lifts the team, a trophy, going up, going down. Everything else stays a line of text.
  function momNow() {
    if (U.mom) return U.mom; const S = M.S, G = S.mgr; if (!S.user) return null;
    if (!G.mom) G.mom = { t: G.trophies.length, m: 0 };  // careers from before: what has been won already is not shown again
    if (G.trophies.length > G.mom.t) { const x = G.trophies[G.mom.t]; if (club(x[2])) return { k: "cup", y: x[0], c: x[1], tid: x[2] }; G.mom.t++; }
    const tid = S.user.tid, mv = G.mom.m !== S.y + 1 && (S.moves || []).filter(m => m.up.includes(tid) || m.down.includes(tid))[0]; if (!mv) return null;
    const lg = club(tid).lg, up = mv.up.includes(tid); return up && G.trophies.some(x => x[0] === S.y && x[1] === lg) ? null : { k: up ? "up" : "down", tid, lg };
  }
  function momDone() { const x = momNow(), G = M.S.mgr; if (U.mom) U.mom = null; else if (x && x.k === "cup") G.mom.t++; else if (x) G.mom.m = M.S.y + 1; saveSoon(); render(true); }
  // a signing gets the full screen when he walks into the team, or when the club has never paid more
  function bigSign(p, of) {
    const S = M.S, tid = S.user.tid, over = squad().filter(q => q.id !== p.id && q.ovr > p.ovr).length, fee = of ? of.fee || 0 : 0, loan = of && (of.type === "loan" || of.type === "ltb"), top = Math.max(0, ...S.tr.log.filter(x => x.t === tid && x.p !== p.id && x.fee).map(x => x.fee));
    if (over > 3 && !(fee > top && top > 0 && over < 11)) return null;
    return { k: "sign", p: p.id, from: of && of.from, fee, loan, pre: of && of.type === "pre", over, rec: fee > top && top > 0, tid };
  }
  const sibling = (lg, d) => { const S = M.S, t = S.leagues[lg]; return Object.keys(S.leagues).map(k => S.leagues[k]).filter(l => l.code !== lg && l.code.slice(0, 3) === lg.slice(0, 3) && l.tier === t.tier + d)[0]; };
  function momView(x) {
    const S = M.S, c = club(x.tid || S.user.tid), k = kitOf(c.id); let big, line, facts = [], pic = "", go = "Continue";
    if (x.k === "sign") {
      const p = pl(x.p); big = p.n; pic = `<span class="mfc">${photo2(p)}</span>`; if (!hasFace(p)) pic = `<span class="mfc ini">${esc(initials(p))}</span>`;
      line = x.pre ? `joins ${c.n} on 1 July` : x.loan ? `joins ${c.n} until the end of the season` : `signs for ${c.n} until June ${p.ce + 1}`;
      facts = [[x.over === 0 ? "The best player in your team" : x.rec ? "Your most expensive signing so far" : `One of your ${["", "two", "three", "four"][x.over] || "eleven"} best players`], [`${cap(POSN[p.pos])}, ${M.age(p)}, overall ${p.ovr}`], [x.loan ? `On loan from ${cname(x.from)}` : x.pre || !x.fee ? "Free transfer" : `${money(x.fee)} from ${cname(x.from)}`]];
      go = "Welcome him";
    } else if (x.k === "job") {
      big = S.mgr.n; pic = `<span class="mfc">${mface(208)}</span>`; line = `is the new manager of ${c.n}`; go = "Start";
      const o = S.obj && S.obj.list.slice().sort((a, b) => b.w - a.w)[0]; facts = [o && [`The board wants: ${o.t.charAt(0).toLowerCase() + o.t.slice(1)}`], [`${money(c.tb)} for new players`]].filter(Boolean);
    } else if (x.k === "cup") {
      const L = S.leagues[x.c], n = S.mgr.trophies.slice(0, S.mgr.mom.t + 1).length; big = L ? "Champions" : "Winners"; line = `${c.n} win ${M.the(comp(x.c))}`;
      if (L && x.y === S.y) { const t = M.leagueTable(x.c), a = L.tbl[t[0]], b = L.tbl[t[1]]; if (t[0] === c.id) facts.push([a[6] > b[6] ? `${plural(a[6] - b[6], "point")} clear of ${cname(t[1])}` : `Level with ${cname(t[1])}, ahead on goal difference`]); if (L.tier === 2) { const T = sibling(x.c, -1); if (T) facts.push([`${T.name} next season`]); } }
      if (!L) { const f = S.fx.concat(S.oldFx || []).filter(f => f.c === x.c && f.final && f.hg != null && (f.h === c.id || f.a === c.id)).sort((a, b) => b.d - a.d)[0]; if (f) facts.push([`${Math.max(f.hg, f.ag)}–${Math.min(f.hg, f.ag)} against ${cname(oppOf(f, c.id))} in the final${f.pens ? ", won on penalties" : ""}`]); }
      facts.push([n === 1 ? "The first trophy of your career" : `Trophy number ${n} of your career`]);
    } else {
      const T = sibling(x.lg, x.k === "up" ? -1 : 1), p = posOf(c.id); big = x.k === "up" ? "Promoted" : "Relegated"; line = `${c.n} go ${x.k} ${T ? `to ${M.the(T.name)}` : "a division"}`; facts = [[`${cap(M.ord(p))} in ${M.the(S.leagues[x.lg].name)}`]];
    }
    const len = Math.max(6, ...String(big).split(" ").map(w => w.length)), sad = x.k === "down";
    return `<section class="mom1 m-${x.k}${sad ? " sad" : ""}" style="${sad ? "--c:#14102b;--ct:#fff;--cs:#6d5f9c" : kv(k)}" aria-label="${esc(big + " " + line)}"><span class="mbg" aria-hidden="true">${crest(c.id, 700)}</span><canvas aria-hidden="true"></canvas>
      <div class="min"><div class="mtx"><h1 style="--len:${len}">${esc(big)}</h1><p class="mln">${esc(line)}</p><ul>${facts.map(f => `<li>${esc(f[0])}</li>`).join("")}</ul>${btn("momok", go, { c: "mgo" })}</div>${x.k === "cup" || x.k === "up" || sad ? `<span class="mcr">${crest(c.id, 260)}</span>` : `<div class="mph">${pic}<span class="mcr">${crest(c.id, 92)}</span></div>`}</div></section>`;
  }
  let cfT = 0;
  function momBind(x) {  // paper in the club's colours for a few seconds; nothing moves for people who asked for less motion
    const g = $(".mgo"); if (g) g.focus({ preventScroll: true }); const cv = $(".mom1 canvas"); cancelAnimationFrame(cfT); if (!cv || x.k === "down" || x.k === "job" || calm()) return;
    const W1 = cv.width = cv.clientWidth, H1 = cv.height = cv.clientHeight, q = cv.getContext("2d"), k = kitOf(x.tid || M.S.user.tid), col = ["#ffffff", k.s, k.t, "#c3b2ff"].filter(z => z && z.toLowerCase() !== String(k.f).toLowerCase()), n = x.k === "sign" ? 70 : 170, t0 = performance.now();
    const l = Array.from({ length: n }, () => ({ x: Math.random() * W1, y: -20 - Math.random() * H1 * 0.9, v: 0.12 + Math.random() * 0.16, w: 5 + Math.random() * 7, r: Math.random() * 6.3, s: 0.002 + Math.random() * 0.005, d: (Math.random() - 0.5) * 0.06, c: col[Math.floor(Math.random() * col.length)] })); let a = t0;
    (function fr(t) { if (!cv.isConnected) return; const dt = Math.min(40, t - a), e = t - t0; a = t; q.clearRect(0, 0, W1, H1); if (e > 6500) return; q.globalAlpha = Math.min(1, (6500 - e) / 1200); l.forEach(p => { p.y += p.v * dt; p.x += p.d * dt; p.r += p.s * dt; if (p.y > H1 + 20 && e < 3600) { p.y = -20; p.x = Math.random() * W1; } q.save(); q.translate(p.x, p.y); q.rotate(p.r); q.fillStyle = p.c; q.fillRect(-p.w / 2, -p.w * 0.3 * Math.cos(p.r * 2), p.w, p.w * 0.6 * Math.cos(p.r * 2)); q.restore(); }); cfT = requestAnimationFrame(fr); })(t0);
  }

  const SHOTT = { goal: 1, save: 1, miss: 1, penmiss: 1 };
  function tick(t, frame) {
    const L = U.live; if (!L) return; const dt = Math.min(400, t - L.last); if (dt <= 0) return; L.last = t;
    if (L.so) { if (L.so.st !== "kick") return; if (!L.pause) { L.so.wait -= dt; if (L.so.wait <= 0 && !P2D.kicking() && !L.so.over) nextKick(); P2D.update(dt / 1000, L.sp === 2 ? 1.4 : 1); } if (frame) P2D.draw(); return; }
    if (L.brk) return; if (L.slow) { slTick(dt); return; }
    const m = L.m, run = !L.pause && !L.menu, busy = P2D.busy();
    if (run && !busy) {  // what waited for the picture: subs after an injury, the whistle, the shoot-out
      if (L.hold.length) { const h = L.hold; L.hold = []; h.forEach(e => { if (e.t === "sub") P2D.sync(); push(e, m); }); paintLive(); }
      const T = m.t[L.side]; if (T.needSub && m.done) { T.on[T.needSub].out = m.min; T.needSub = null; }  // hurt with the last kick: nobody to bring on any more
      if (T.needSub) { L.menu = "subs"; L.off = T.needSub; reLive(); return; }
      if (L.next) { L.nw = (L.nw || 0) + dt; if (L.nw > (calm() ? 200 : 1100)) { const n = L.next; L.next = L.nw = 0; P2D.flush(); if (n === "pens") L.so = { st: "order", order: M.takers(m, L.side).slice(), log: [], wait: 900 }; else L.brk = n; render(true); } else { P2D.update(dt / 1000, 0.6, m.lastPoss); if (frame) P2D.draw(); } return; }
    }
    if (run && !m.done && !L.next) {
      if (L.wait > 0) L.wait -= dt; else if (!busy) L.acc += dt;
      const per = PER[L.mode] / L.sp;
      while (L.acc >= per && !m.done && !L.next && !P2D.busy() && L.wait <= 0) { L.acc -= per; minute(); if (U.live !== L) return; }
    }
    if (run || m.done) { const sp = m.done && !busy ? 0 : L.sp === 2 ? 2.5 : 1.35; P2D.update(dt / 1000, sp, m.lastPoss); }
    if (frame) P2D.draw();
    if (m.done && !L.fin && !L.menu && !P2D.busy()) { L.fin = true; P2D.fulltime(); setTimeout(() => { if (U.live === L) finishLive(); }, calm() ? 300 : 1300); }
  }
  // What is told is shown: a chance gets its words when the ball lands. Chances that are not played out only count in the numbers.
  function minute() {
    const L = U.live, m = L.m, ev = M.step(m); stepOthers(false); if (m.min % 5 === 2) setTimeout(keepLive, 0); momentum(L.Q, m, ev);
    if (L.mode !== "full" && m.min - (L.callM || 0) > 4) call("");  // old news leaves the line above the pitch
    ev.forEach(e => {
      record(L.Q, m, e);
      if (SHOTT[e.t]) { P2D.plan(m, e); if (e.t === "goal" || e.t === "penmiss" || (e.xg || 0) >= SHOWN[L.mode] || e.end === "post" && L.mode !== "goals") { L.Q.shots[L.Q.shots.length - 1].hid = 1; if (L.mode !== "full") call(""); P2D.queue(e); } else { const x = line(m, e); if (x && !x.hide) { x.m = e.m; x.s = e.s; x.c = ""; L.Q.feed.push(x); } } return; }
      if ((e.t === "yc" || e.t === "rc" || e.t === "inj") && L.mode === "full") { P2D.queue(e); return; }
      if (e.t === "off" && L.mode === "full") { P2D.queue(e); return; }
      if (e.t === "ht" || e.t === "et" || e.t === "etht") L.next = e.t; if (e.t === "shoot") L.next = "pens";
      if (P2D.busy()) { L.hold.push(e); return; }
      if (e.t === "sub" || e.t === "rc" || e.t === "inj") P2D.sync();
      if (e.t === "tac" && !m.t[e.s].user && L.mode === "full") L.wait = 900;
      push(e, m);
    });
    if (P2D.busy()) { const c = $("#lmin"); if (c) { c.textContent = clock(m); c._h = null; } } else paintLive();
  }
  function reLive() { const L = U.live, y = $(".sheet-in") ? $(".sheet-in").scrollTop : 0, keep = {}, ae = document.activeElement, foc = ae && ae.closest && ae.closest(".sheet") && ae.dataset.a ? Object.assign({}, ae.dataset) : null; root.querySelectorAll(".lw [data-sc]").forEach(e => { keep[e.dataset.sc] = e.scrollTop; }); const h = document.createElement("div"); h.innerHTML = liveView(); [...root.querySelectorAll(".lv>.veil,.lv>.sheet")].forEach(x => x.remove()); [...h.querySelectorAll(".lv>.veil,.lv>.sheet")].forEach(x => $(".lv").appendChild(x)); document.documentElement.classList.toggle("mg-lock", !!L.menu); const s = $(".sheet-in"); if (s) s.scrollTop = y; root.querySelectorAll(".lw [data-sc]").forEach(e => { if (keep[e.dataset.sc]) e.scrollTop = keep[e.dataset.sc]; }); if (foc) { const b = [...root.querySelectorAll(".sheet [data-a]")].filter(e => Object.keys(foc).every(k => e.dataset[k] === foc[k]))[0]; if (b && !b.disabled) b.focus({ preventScroll: true }); } paintLive(); }
  const redo = () => U.live ? reLive() : render();
  function paintLive() {
    const L = U.live; if (!L) return; const m = L.m, set = (id, h) => { const e = $(id); if (e && e._h !== h) { e._h = h; e.innerHTML = h; } }, T = m.t[L.side];
    paintHead(L); if (L.slow && !L.brk && !L.so) { slPaint(); return; }
    set("#lmom", onTop(L.Q, m, L.k, phone(), m.f)); if ($("#lpan")) set("#lpan", panel());
    set("#lplay", btn("lpause", L.pause ? "Play" : "Pause", { c: "b" }));
    if (L.brk || L.so) return; set("#lquick", [[PLAN[0], "ment", "Attitude"]].map(([p, k, l]) => { const v = T.tac[k], n = p.o.length, ar = (d, x) => btn("ltac", `<svg viewBox="0 0 10 14" aria-hidden="true"><path d="${d < 0 ? "M8 1L2 7l6 6" : "M2 1l6 6-6 6"}"/></svg>`, { c: "ar", d: { k, v: Math.max(0, Math.min(n - 1, v + d)) }, off: v + d < 0 || v + d >= n, l: `${l}: ${x}` }); return `<div class="qk">${ar(-1, "less")}<div><span>${l}</span><b>${p.o[v]}</b></div>${ar(1, "more")}</div>`; }).join(""));
    P2D.edges(edges(m).filter(x => edgeLane(x) && Math.abs(x.v || 0) > 0).slice(0, 2).map(x => ({ side: x.side, lane: edgeLane(x) })));
  }
  // ---------------- during the match: your line-up, the bench and the plan in one window ----------------
  // What you do here is a plan (L.dr). It goes to the pitch when you go back to the match, so a wrong tap costs nothing.
  const onNow = T => M.onPitch(T);
  function newPlan() {
    const L = U.live, T = L.m.t[L.side], on = onNow(T), i = L.off ? T.slots.indexOf(L.off) : -1, j = L.off ? T.bench.indexOf(L.off) : -1;
    L.dr = { tid: T.tid, form: T.form, xi: T.slots.map(id => id && on.includes(id) ? id : null), bench: T.bench.slice(), inst: Object.assign({}, T.inst), setp: T.setp, tac: T.tac, by: {} }; L.d0 = JSON.stringify([L.dr.form, L.dr.xi, L.dr.inst]);
    U.sel = i >= 0 && on.includes(L.off) ? { k: "xi", i } : j >= 0 ? { k: "bench", i: j } : null; L.off = null; return L.dr;
  }
  const planChanged = () => { const L = U.live, D = L && L.dr; return !!D && JSON.stringify([D.form, D.xi, D.inst]) !== L.d0; };
  const coming = (D, T) => { const on = onNow(T); return D.xi.filter(id => id && !on.includes(id)); };
  function liveSwap(a, b) {
    const L = U.live, T = L.m.t[L.side], D = L.dr, on = onNow(T), F = M.shape11(D.form), nm = id => pn(id), stay = "Your goalkeeper stays in goal.";
    if (b.k === "to") { if (a.k === "xi") moveIn(D, a.i, b.i); else toast("Put him in the place of somebody on the pitch first."); return; }
    if (a.k === "bench" && b.k === "bench") return;
    if (a.k === "xi" && b.k === "xi") {
      const g = [a.i, b.i].filter(i => F[i][0] === "GK")[0]; if (g != null && D.xi[g] && pl(D.xi[g]).pos === "GK") { toast(stay); return; }
      const x = D.xi[a.i], y = D.xi[b.i], r = D.inst[a.i], q = D.inst[b.i], keep = (i, v) => { if (v && (INST[F[i][0]] || []).includes(v)) D.inst[i] = v; else delete D.inst[i]; }; if (!x && !y) return;
      D.xi[a.i] = y; D.xi[b.i] = x; keep(a.i, q); keep(b.i, r); toast(x && y ? `${nm(x)} and ${nm(y)} swap places.` : `${nm(x || y)} plays ${POSN[F[x ? b.i : a.i][0]]}.`); return;
    }
    const i = a.k === "xi" ? a.i : b.i, k = a.k === "bench" ? a.i : b.i, off = D.xi[i], id = D.bench[k]; if (!id) return;
    if (!off) { toast("That place stays open: you are a man short. Take somebody off first."); return; }
    const gk = F[i][0] === "GK", isG = pl(id).pos === "GK"; if (isG && !gk) { toast(`${nm(id)} is a goalkeeper.`); return; } if (gk && !isG && D.bench.some(x => pl(x).pos === "GK")) { toast("Only a goalkeeper can take that place."); return; }
    const nx = D.xi.slice(); nx[i] = id; const n = nx.filter(x => x && !on.includes(x)).length, left = T.maxSubs - T.subs; if (n > left) { toast(left ? `You have ${plural(left, "substitution")} left, and they are all in this plan.` : "You have used all your substitutions."); return; }
    D.xi = nx; D.bench[k] = off; D.by[id] = on.includes(off) ? off : D.by[off]; toast(on.includes(id) ? `${nm(id)} stays on.` : `${nm(id)} for ${nm(D.by[id] || off)}.`);
  }
  function liveShape(v) {  // another shape with the men who are on
    const L = U.live, D = L.dr, F0 = M.shape11(D.form), F = M.shape11(v), ids = D.xi.filter(Boolean), had = {}; D.xi.forEach((id, i) => { if (id && D.inst[i]) had[id] = D.inst[i]; }); void F0;
    const xi = ids.length < 11 ? M.ten(ids, v) : M.reseat(ids, v); D.form = v; D.xi = xi.map(x => x || null); D.inst = {}; D.xi.forEach((id, i) => { if (id && had[id] && (INST[F[i][0]] || []).includes(had[id])) D.inst[i] = had[id]; });
    const odd = D.xi.filter((id, i) => id && M.penFor(pl(id), F[i][0]) >= 6).length; toast(odd ? `${M.shapeName(v)}. ${plural(odd, "man", "men")} out of position.` : `${M.shapeName(v)}.`);
  }
  function applyPlan(ten) {  // back to the match: everything you changed happens now, and counts for this match only
    const L = U.live, m = L.m, T = m.t[L.side], D = L.dr; if (!D) return; const ch = planChanged(); L.dr = null; U.sel = null; if (m.done || !ch && !ten) return;
    let keep = -1; if (ten && T.needSub) { const id = T.needSub; keep = T.on[id].slot; T.on[id].out = m.min; T.needSub = null; T.dirty = true; D.xi = D.xi.map(x => x === id ? null : x); if (M.slotPos(T, keep) !== "GK") keep = -1; }
    const on = onNow(T), ins = coming(D, T), outs = on.filter(id => !D.xi.includes(id)), subs = []; ins.forEach(id => { const k = outs.indexOf(D.by[id]); if (k >= 0) subs.push([outs.splice(k, 1)[0], id]); }); ins.forEach(id => { if (!subs.some(x => x[1] === id) && outs.length) subs.push([outs.shift(), id]); });
    const r = M.rearrange(m, L.side, { form: D.form, slots: D.xi, inst: D.inst, subs }); if (keep >= 0) M.newKeeper(m, L.side, D.xi.indexOf(null) >= 0 ? T.slots.indexOf(null) : keep); r.subs.forEach(e => push(e, m));
    if (r.form) { L.Q.feed.push({ m: m.min, s: L.side, c: "you", h: "Your call:", t: `${cname(T.tid)} now play ${M.shapeName(T.form)}.` }); call(`${cname(T.tid)} switch to ${M.shapeName(T.form)}`, L.side); }
    P2D.sync(); L.wait = Math.max(L.wait || 0, 700); L.last = performance.now(); setTimeout(keepLive, 0);
  }
  function benchRow(p, i, o) {  // a man beside the pitch: how fit he is, and what he would add in the place you picked
    const s = U.sel && U.sel.k === "bench" && U.sel.i === i; return `<button type="button" class="pr${s ? " on" : ""}${o.off ? " leaving" : ""}${o.fit ? " fit" : ""}" data-a="pick" data-k="bench" data-i="${i}" data-drag="bench:${i}" data-drop="bench:${i}">${face(p, 34)}<span class="nm"><b>${esc(short(p.n))}</b><span>${o.off ? "Coming off" : posn(p)}</span></span>${o.d != null ? `<i class="dl ${o.d > 0 ? "up" : o.d < 0 ? "dn" : ""}">${o.d > 0 ? "+" + o.d : o.d === 0 ? "=" : "−" + -o.d}</i>` : ""}${energy(o.st)}${ratep(p)}</button>`;
  }
  function benchView() {
    const L = U.live, m = L.m, T = m.t[L.side], D = L.dr || newPlan(), F = M.shape11(D.form), on = onNow(T), tab = L.menu === "tac" || L.menu === "talk" ? L.menu : "subs", left = T.maxSubs - T.subs - coming(D, T).length, sel = U.sel, st = p => T.on[p.id] && T.on[p.id].out == null ? T.on[p.id].st : p.fit;
    const worth = (p, pos) => M.eff(p, pos) - Math.max(0, 72 - st(p)) * 0.22, lv = p => { const o = T.on[p.id]; return o && o.out == null ? { st: o.st, rt: M.playerRating(m, L.side, p.id), yc: o.yc, hurt: T.needSub === p.id } : { st: p.fit, on: 1 }; };
    const sp = sel && sel.k === "xi" ? pl(D.xi[sel.i]) : null, pos = sel && sel.k === "xi" ? F[sel.i][0] : "", other = sel && sel.k === "bench" ? pl(D.bench[sel.i]) : null, ch = planChanged(), hurt = T.needSub && D.xi.includes(T.needSub) ? T.needSub : 0;
    let panel = "";
    if (tab === "tac") panel = `<p class="mu">Changes count from the next minute.</p>${planList(T.tac, "ltac")}`; else if (tab === "talk") panel = shoutView();
    else {
      const cur = sp ? worth(sp, pos) : 40, B = D.bench.map((id, i) => { const p = pl(id); return p && { p, i, off: on.includes(id), st: st(p), d: pos && (pos === "GK") === (p.pos === "GK") ? Math.round(worth(p, pos) - cur) : null, fit: pos && M.penFor(p, pos) <= 4 }; }).filter(Boolean); if (pos) B.sort((a, b) => a.off - b.off || (b.d == null ? -99 : b.d) - (a.d == null ? -99 : a.d));
      panel = (sel ? `<div class="pickbar"><p>${sp ? `<b>${esc(short(sp.n))}</b>: tap who comes on, a teammate, or a dashed place.` : other ? `Who makes way for <b>${esc(short(other.n))}</b>?` : `Tap who has to play ${POSN[pos]}.`}</p>${btn("unpick", "Cancel", { c: "tx" })}</div>` : hurt ? "" : `<p class="mu lwt">Tap or drag a player to swap him, move him or take him off.</p>`)
        + (hurt ? `<p class="note bad">${esc(pn(hurt))} is hurt and has to come off. ${btn("lten", "Play on with ten", { c: "tx" })}</p>` : "")
        + `<h3>Bench<small>${left ? plural(left, "substitution") + " left" : "No substitutions left"}</small></h3><div class="rows">${B.map(x => benchRow(x.p, x.i, x)).join("")}</div>${T.used.length ? `<p class="mu gone">Already off: ${esc(list(T.used.map(id => surname(id))))}.</p>` : ""}`;
    }
    return `<header class="lwh"><p><b>${esc(clock(m))}</b><span>${esc(cname(m.f.h))} <strong>${L.shown[0]}–${L.shown[1]}</strong> ${esc(cname(m.f.a))}</span></p>${ch ? btn("lundo", "Undo", { c: "b2" }) : ""}${btn("lresume", ch ? "Confirm" : "Back to the match", { c: "b lwx" })}</header>
      <div class="team"><section class="pn pit"><div class="tbar"><label class="f row"><span>Shape</span><select data-k="form">${shapeOpts(D.form)}</select></label><p class="avg">Team <b>${avgXI(D.xi)}</b></p></div>${board({ form: D.form, slots: D.xi, tid: D.tid, live: lv })}</section><section class="pn sidep"><div class="stabs">${seg("lmenu", [["subs", "Bench"], ["tac", "Tactics"]].concat(L.brk ? [] : [["talk", "Shout"]]), tab, {}, "Show")}</div><div class="pb" data-sc="lw-${tab}">${panel}</div></section></div>`;
  }
  function settle(m, Q) {  // the final whistle: result, tables, form
    const S = M.S; M.finishMatch(m); const f = m.f;
    M.todayFx().filter(x => x.c === f.c && x !== f).forEach(x => M.quickSim(x));
    U.post = { f, Q, k: P2D.kitPair(club(f.h), club(f.a)), et: m.et }; track("game_end", { val: U.live ? "2d" : "quick" }); void S;
  }
  function finishLive() {
    const L = U.live; if (!L) return; clearInterval(ival); cancelAnimationFrame(raf);
    const m = L.m, T = m.t[L.side]; P2D.stop();
    if (L.slow) { L.slow.todo.forEach(e => { if (!e.told) { const x = line(m, e); if (x && !x.hide) { x.m = e.m; x.s = e.s; L.Q.feed.push(x); } } }); (L.Q.dec || []).length || (L.Q.dec = null); }
    if (!m.done) { if (T.needSub) { if (!M.aiSub(m, L.side, T.needSub, true)) { T.on[T.needSub].out = m.min; T.dirty = true; } T.needSub = null; } m.auto = true; while (!m.done) { const ev = M.step(m); momentum(L.Q, m, ev); ev.forEach(e => { record(L.Q, m, e); const x = line(m, e); if (x && !x.hide) { x.m = e.m; x.s = e.s; L.Q.feed.push(x); } }); } }
    if (L.hold.length) L.hold = []; L.Q.shots.forEach(s => { s.hid = 0; }); L.others.forEach(o => { if (!o.fin) { o.m.auto = true; M.runToEnd(o.m); o.fin = true; M.finishMatch(o.m); } });
    settle(m, L.Q); U.live = null; dropLive(); saveNow(); render(true);
  }
  function instant() {
    if (pickUpLive()) { if (U.live) finishLive(); return; } const f = M.userFxToday(); if (!f) return; const S = M.S, Q = newLog(f, f.h === S.user.tid ? 0 : 1), m = M.startMatch(f); m.auto = true; track("game_start", { val: "quick" });
    while (!m.done) { const ev = M.step(m); momentum(Q, m, ev); ev.forEach(e => { record(Q, m, e); const x = line(m, e); if (x && !x.hide) { x.m = e.m; x.s = e.s; Q.feed.push(x); } }); }
    U.pre = false; settle(m, Q); saveNow(); render(true);
  }

  // ---------------- after: what happened, why, and what it changed ----------------
  function scorers(f, s) { const g = {}, k = id => "p" + id; (f.ev || []).forEach(e => { if (e[1] === "goal" && e[2] === s) (g[k(e[3])] = g[k(e[3])] || []).push(e[0] + "'" + (e[5] ? " pen" : "") + (e[4] && pn(e[4]) ? ` (${surname(e[4])})` : "")); else if (e[1] === "rc" && e[2] === s) (g[k(e[3])] = g[k(e[3])] || []).push("sent off " + e[0] + "'"); }); return Object.keys(g).map(q => `<li>${esc(short(pn(q.slice(1)) || "Player"))} ${g[q].join(", ")}</li>`).join(""); }
  const ratings = f => f.lu ? `<div class="rat">${[0, 1].map(s => `<div><h3>${esc(cname(s ? f.a : f.h))}</h3><ul>${f.lu[s].map(r => { const p = pl(r[0]); return `<li><span>${p ? plink(p) : "Player"}${r[3] ? `<em>${plural(r[3], "goal")}</em>` : ""}${r[4] ? `<em>${plural(r[4], "assist")}</em>` : ""}</span><i>${r[2]}'</i>${mrate(r[1])}</li>`; }).join("")}</ul></div>`).join("")}</div>` : "";
  function changes(P) {
    const S = M.S, f = P.f, me = S.user ? S.user.tid : null, o = [], L = S.leagues[f.c]; if (!me) return "";
    if (L) { const p = posOf(me), b = P.Q.before.pos, r = L.tbl[me]; o.push([crest(me, 28), played(me) <= 1 || b === p ? `${cap(M.ord(p))} in ${L.name}` : `${cap(M.ord(p))} in ${L.name}, ${p < b ? "up" : "down"} from ${M.ord(b)}`, `${plural(r[6], "point")} from ${plural(r[0], "match", "matches")}`]); }
    else if (f.ko || f.leg === 2) o.push([crest(me, 28), f.final ? (resOf(f, me) === "W" ? `You have won the ${comp(f.c)}` : `You lose the ${comp(f.c)} final`) : M.S.comps[f.c] && M.S.comps[f.c].ties && M.S.comps[f.c].ties[f.tie] ? (M.S.comps[f.c].ties[f.tie].w === me ? "You go through to the next round" : "You are out of the " + comp(f.c)) : comp(f.c), ""]);
    squad().filter(p => p.played === S.d && (p.inj > 0 || p.sus > 0)).slice(0, 3).forEach(p => o.push([face(p, 32), p.inj > 0 ? `${p.n} is injured` : `${p.n} is suspended`, p.inj > 0 ? "Out for " + M.duration(p.inj) : "Misses " + plural(p.sus, "match", "matches")]));
    return o.length ? `<ul class="deals">${o.map(x => `<li>${x[0]}<div><b>${esc(x[1])}</b></div><span>${esc(x[2])}</span></li>`).join("")}</ul>` : "";
  }
  function stars(f, me) {  // the player of the match and the best of your team, with what they really did
    const a = f.mw && pl(f.mw.id) ? f.mw : f.mom && pl(f.mom) ? { id: f.mom, why: "" } : null, b = f.mu && pl(f.mu.id) ? f.mu : null, one = (x, t) => { const p = pl(x.id), k = kitFor(p); return `<button type="button" class="star" data-a="player" data-id="${p.id}" style="--c:${esc(k.f)};--ct:${esc(k.t)}"><span class="pic">${face(p, 96)}</span><span><i>${t}</i><b>${esc(p.n)}</b>${x.why ? `<em>${esc(cap(x.why))}</em>` : ""}</span></button>`; };
    if (!a) return ""; const same = b && String(b.id) === String(a.id); void me; return `<section class="stars">${one(a, same ? "Player of the match, and your best" : "Player of the match")}${b && !same ? one(b, "Best of your team") : ""}</section>`;
  }
  function postView() {
    const P = U.post, f = P.f, Q = P.Q, S = M.S, me = Q.side === 0 ? f.h : f.a, r = resOf(f, me), nm = [cname(f.h), cname(f.a)], nx = S.user ? M.nextUserFx() : null, kt = onPaper(P.k);
    return `<div class="postw"><header class="lhd pst">${[0, 1].map(i => `<div class="tm ${i ? "a" : "h"}" style="--c:${esc(kt[i].f)};--ct:${esc(kt[i].t)};--cs:${esc(kt[i].s)}">${crest(i ? f.a : f.h, 72)}<div><b>${esc(nm[i])}</b><ul>${scorers(f, i)}</ul></div></div>`).join(`<p><span>${esc(cap(stage(f)))}</span><strong>${f.hg}<i>–</i>${f.ag}</strong><span>${f.pens ? `${esc(nm[f.pens[0] > f.pens[1] ? 0 : 1])} win ${Math.max(...f.pens)}–${Math.min(...f.pens)} on penalties` : f.et ? "After extra time" : "Full time"}</span></p>`)}</header>
      ${panes("post", [["sum", "The match", `${stars(f, me)}<h3>Why it ended ${f.hg}–${f.ag}</h3><ul class="pts">${why(f).slice(0, 2).map(x => `<li>${esc(dot(x))}</li>`).join("")}</ul>${changes(P)}${decView(Q, f)}`], ["num", "Numbers", rows(oldRows(f.st).slice(0, 5), kt) + onTop(Q, { min: Math.max(90, Q.mom.length) }, kt, 0, f, "Who was on top")], ["rat", "Ratings", ratings(f)]], "p3b")}
      <div class="bgo"><p>${{ W: "You win.", D: "A draw.", L: "You lose." }[r]}${nx ? ` Next: ${esc(cname(oppOf(nx, me)))}, ${dlong(nx.d)}.` : ""}</p>${btn("postdone", "Continue", {})}</div></div>`;
  }
  function repSheet(id) { const f = M.fxById(id) || (M.S.oldFx || []).filter(x => x.i === id)[0]; if (!f || f.hg == null) return "<p>This match has not been played.</p>"; const k = onPaper(P2D.kitPair(club(f.h), club(f.a))); return `<p class="mu">${esc(cap(stage(f)))}, ${M.fmtDate(f.d, true)}</p><div class="fs sm"><div>${crest(f.h, 48)}<b>${esc(cname(f.h))}</b><ul>${scorers(f, 0)}</ul></div><strong>${f.hg}<i>–</i>${f.ag}</strong><div>${crest(f.a, 48)}<b>${esc(cname(f.a))}</b><ul>${scorers(f, 1)}</ul></div></div>${f.pens ? `<p class="mu">${f.pens[0]}–${f.pens[1]} on penalties</p>` : ""}<ul class="pts">${why(f).map(x => `<li>${esc(dot(x))}</li>`).join("")}</ul>${f.st ? stats(f.st, [cname(f.h), cname(f.a)], k) : ""}${ratings(f)}`; }
  function clubSheet(tid) { const S = M.S, c = club(tid); if (!c) return "<p>Club not found.</p>"; const ps = c.sq.map(pl).filter(p => p && p.tid === tid).sort((a, b) => b.ovr - a.ovr), sn = styleName(tid); return `<div class="jobhead">${crest(tid, 84)}<div><h2 class="an">${esc(c.n)}</h2><p>${esc(c.lg ? M.leagueName(c.lg) : c.cty)}${c.lg && played(tid) ? ", " + M.ord(posOf(tid)) : ""}. ${sn ? esc(sn) + " under " : "Coached by "}${esc(M.isUser(tid) ? "you" : c.coach.n)}. Best eleven ${Math.round(M.clubLevel(tid))}.</p></div></div>${honours(tid)}${gtable("cl", [["n", "Player", p => who(p, `${posn(p)}, ${M.age(p)}`), "l", p => p.n, 1], ["o", "Now", p => ratep(p), "", p => p.ovr], ["p", "Could be", pot, "", p => potR(p)[1]], ["v", "Value", p => money(M.value(p)), "w1", p => M.value(p)]], ps, { row: p => ` data-a="player" data-id="${p.id}"` })}`; void S; }

  // ================ TIME ================
  function advance() {
    const S = M.S; if (!S.user || U.adv) return; if (M.userFxToday()) { U.pre = true; U.sheet = null; render(true); return; }
    run(null);
  }
  // days pass on screen until a match, a decision, the end of a season or the chosen day
  function run(until, silent) {
    const S0 = M.S, d0 = S0.d, seas = S0.hist.seasons.length, nx = M.nextUserFx(), goal = until || (nx ? nx.d : d0 + 30); S0._stop = 0; U.adv = true; U.sheet = null; U.sel = null; const had = {}, y0 = S0.y, was = until ? snap() : null; S0.inbox.forEach(m => { if (mailLive(m)) had[m.i] = 1; });
    root.className = "app"; document.documentElement.classList.remove("mg-lock");
    root.innerHTML = strip().replace('class="go"', 'class="go" disabled') + `<main class="scr tick" aria-live="off"><div class="in"><h1 id="tkd"></h1><div class="meter"><i id="tkb" style="width:0%"></i></div><p id="tkn"></p>${btn("stopadv", "Stop here", { c: "b2" })}</div></main>`; window.scrollTo(0, 0);
    let shown = null; const paint = () => { const S = M.S, e = $("#tkd"); if (!e) return; e.textContent = `${wd(S.d)} ${dm(S.d)}`; $("#tkb").style.width = Math.min(100, (S.d - d0) / Math.max(1, goal - d0) * 100) + "%"; const n = news()[0]; if (n && n !== shown && n.d >= d0) { shown = n; $("#tkn").textContent = n.t; } };
    const end = why => { U.adv = false; const S = M.S; saveNow(); if (S.hist.seasons.length > seas && S.hist.seasons[S.hist.seasons.length - 1].user) { U.review = { i: S.hist.seasons.length - 1, fresh: 1 }; render(true); return; }
      U.tab = "today"; const m = S.user && S.inbox.filter(x => mailLive(x) && !had[x.i])[0]; if (S.user && M.userFxToday() && !until && !silent) U.pre = !m; render(true); if (m && why === "mail") openMail(m.i); else if (newDay()) return; else if (was) away(was); };
    (function go() {
      if (!U.adv) return end("stop"); let stop = "";
      try {
        const t0 = Date.now(); do {
          const S = M.S; if (!S.user || S.ended) { stop = "job"; break; }
          const uf = M.userFxToday(); if (uf) { if (!until || S.d >= until) { stop = "match"; break; } M.quickSim(uf); continue; }
          if (until && S.d >= until) { stop = "date"; break; }
          M.simDay(false); if (M.S.hist.seasons.length > seas) { stop = "review"; break; } if (!until && M.S.y !== y0) { stop = "season"; break; }
          if (!until && M.S._stop && M.S.inbox.some(x => mailLive(x) && !had[x.i])) { stop = "mail"; break; } M.S._stop = 0;
          if (!until && M.S.d - d0 > 80) { stop = "date"; break; }
        } while (until && Date.now() - t0 < 60);
      } catch (e) { console.error(e); U.adv = false; toast("Something went wrong while the days passed. Your last save is safe."); render(true); return; }
      paint(); if (stop) return setTimeout(() => end(stop), 120); setTimeout(go, until ? 0 : calm() ? 20 : 45);
    })(); paint();
  }
  // the first of July: what the board wants, who left, who came, who changed
  function newDay() {
    const S = M.S, n = S && S.user && S.user.ns; if (!n || n.seen || n.y !== S.y || U.live || U.post || U.review || U.sheet) return false; n.seen = 1; saveSoon(); sheet("New season", seasonSheet, { wide: 1 }); return true;
  }
  function seasonSheet() {
    const S = M.S, c = club(S.user.tid), n = S.user.ns || { out: [], inn: [], up: [] }, eu = ["ucl", "uel", "uecl"].filter(k => S.comps[k] && (S.comps[k].teams || []).includes(c.id))[0], nx = M.nextUserFx();
    const who1 = (id, nm, a, b) => `<li>${pl(id) ? face(pl(id), 40) : crest(c.id, 32)}<div><b>${pl(id) ? plink(pl(id)) : esc(nm)}</b><span>${a}</span></div>${b}</li>`;
    return `<div class="nsh"><header>${crest(c.id, 64)}<div><h2 class="an">Season ${M.slabel(S.y)}</h2><p>${esc(M.leagueName(c.lg))}${eu ? " and " + esc(comp(eu)) : ""}${nx ? `. First match on ${dm(nx.d)}` : ""}. The transfer window is open until 1 September.</p></div></header>${panes("ns", [
      ["aims", phone() ? "The board" : "What the board wants", `<ul class="aims">${S.obj.list.slice().sort((a, b) => b.w - a.w).map(o => `<li><b>${esc(o.t)}</b></li>`).join("")}</ul><dl class="facts"><div><dt>For transfers</dt><dd>${money(c.tb)}</dd></div><div><dt>Free in wages, a week</dt><dd>${money(room())}</dd></div></dl>`],
      ["out", "Who left", n.out.length ? `<ul class="deals">${n.out.map(x => who1(x[0], x[1], esc(x[3] + ", " + x[4]), `<span>${x[2]}</span>`)).join("")}</ul>` : `<p class="mu">Nobody left the squad.</p>`],
      ["inn", phone() ? "Who came" : "Who came and who changed", `${n.inn.length ? `<ul class="deals">${n.inn.filter(x => pl(x[0])).map(x => who1(x[0], "", esc(pl(x[0]).pos + ", " + x[1]), `<span>${pl(x[0]).ovr}</span>`)).join("")}</ul>` : `<p class="mu">Nobody new yet. The market is yours.</p>`}${n.up.length ? `<h3>Overall this summer</h3><ul class="deals">${n.up.filter(x => pl(x[0])).map(x => who1(x[0], "", esc(pl(x[0]).pos + ", " + M.age(pl(x[0]))), `<span class="${x[2] > x[1] ? "gt" : "rt"}">${x[1]} to ${x[2]}</span>`)).join("")}</ul>` : ""}`]], "p3")}<div class="acts">${btn("close", "Start the season", { c: "b" })}${btn("go", "Look for players", { c: "b2", d: { t: "market", s: "find" } })}</div></div>`;
  }
  // after skipping: what happened while you were away
  const snap = () => { const S = M.S, t = S.user && S.user.tid; return t ? { d: S.d, t, y: S.y, pos: played(t) ? posOf(t) : 0, conf: S.mgr.conf, hurt: squad().filter(p => p.inj > 0).map(p => p.id) } : null; };
  function away(w) {
    const S = M.S; if (!S.user || S.user.tid !== w.t || S.y !== w.y || U.sheet || U.review) return; const t = w.t, l = S.fx.filter(f => f.hg != null && f.d >= w.d && (f.h === t || f.a === t)).sort((a, b) => a.d - b.d); if (!l.length) return;
    sheet("While you were away", () => { const now = posOf(t), W0 = l.filter(f => resOf(f, t) === "W").length, D0 = l.filter(f => resOf(f, t) === "D").length, hurt = squad().filter(p => p.inj > 0 && !w.hurt.includes(p.id)), lost = S.tr.offers.filter(o => /in$/.test(o.dir) && o.st === "expired" && o.d >= w.d && pl(o.pid)), dc = S.mgr.conf - w.conf;
      return `<h2 class="an">While you were away</h2><p class="mu">${dm(w.d)} to ${dm(S.d)}: ${plural(W0, "win")}, ${plural(D0, "draw")}, ${plural(l.length - W0 - D0, "defeat")}.</p><ul class="aims awy">${played(t) ? `<li><b>${esc(M.leagueName(club(t).lg))}</b><span>${cap(M.ord(now))}${w.pos && w.pos !== now ? `, ${now < w.pos ? "up" : "down"} from ${M.ord(w.pos)}` : ""}</span></li>` : ""}<li><b>Board confidence</b><span class="${dc > 0 ? "gt" : dc < 0 ? "rt" : ""}">${dc ? `${w.conf} to ${S.mgr.conf}` : S.mgr.conf}</span></li>${hurt.length ? `<li><b>Injured now</b><span>${esc(list(hurt.slice(0, 3).map(p => short(p.n)).concat(hurt.length > 3 ? [hurt.length - 3 + " more"] : [])))}</span></li>` : ""}${lost.length ? `<li><b>Offers that ran out</b><span>${esc(list(lost.slice(0, 3).map(o => short(pn(o.pid)))))}</span></li>` : ""}</ul><div class="pb awl" data-sc="away"><div class="fxs">${l.slice().reverse().map(f => { const o = oppOf(f, t), r = resOf(f, t); return `<button type="button" class="fx" data-a="rep" data-id="${f.i}"><time>${dm(f.d)}</time>${crest(o, 28)}<b>${esc(cname(o))}<span>${esc(stage(f))}</span></b><span class="ha">${f.neutral ? "Neutral" : f.h === t ? "Home" : "Away"}</span><span class="rs">${f.h === t ? f.hg + "–" + f.ag : f.ag + "–" + f.hg} <i class="${r}">${r}</i></span></button>`; }).join("")}</div></div><div class="acts">${btn("close", "Carry on", { c: "b" })}</div>`; });
  }
  function skipSheet() {
    const S = M.S, t = M.date(S.d), nx = M.nextUserFx(), o = []; const mo = t.getUTCMonth();
    if (nx && nx.d > S.d) o.push(["Your next match", nx.d]); o.push(["The end of the month", M.dayOf(t.getUTCFullYear(), mo + 1, 1)]); if (M.windowOpen()) o.push(["Transfer deadline day", mo <= 1 ? M.dayOf(S.y + 1, 1, 1) : M.dayOf(S.y, 8, 1)]); else if (mo >= 8) o.push(["The winter window", M.dayOf(S.y + 1, 0, 1)]); o.push(["The end of the season", M.dayOf(S.y + 1, 5, 25)]); if (S.d >= M.dayOf(S.y + 1, 5, 25)) o.push(["The new season", M.seasonStart(S.y + 1)]);
    return `<h2>Skip ahead to</h2><p>Your matches on the way are played with your current team and plan. Offers that arrive may run out.</p><div class="opts">${o.filter(x => x[1] > S.d).sort((a, b) => a[1] - b[1]).map(x => btn("skipto", `<b>${x[0]}</b><span>${M.fmtDate(x[1])}</span>`, { c: "", d: { v: x[1] } })).join("")}</div>`;
  }

  // ================ EVENTS ================
  const setTac = (T, k, v) => { T[k] = k === "lane" ? v : +v; };
  const ACT = {
    close: () => { if (U.talk && U.talk.back) { openEnding(); return; } closeSheet(); }, tab: d => { U.tab = d.t; U.sel = null; U.sheet = null; render(true); }, sub: d => { U.sheet = null; U.tab = d.t; U.sub[d.t] = d.s; U.sel = null; render(); },
    go: d => { U.sheet = null; U.tab = d.t; U.sub[d.t] = d.s; U.sel = null; if (d.v === "plan") U.side = "plan"; else if (d.t === "team") U.side = "men"; if (d.v === "ending") { U.sq = { sort: "ce", dir: 1, f: "ending" }; } render(true); },
    seek: d => { U.sheet = null; U.tab = "market"; U.sub.market = "find"; Object.assign(U.mk, { pos: d.v === "CM" ? "CM" : d.v, show: "fit", q: "", lg: "", amax: 0, omin: 0, st: "", n: 40 }); render(true); },
    advance: () => advance(), stopadv: () => { U.adv = false; }, skip: () => sheet("Skip ahead", skipSheet), skipto: d => run(+d.v), savenow: () => saveNow().then(() => cloudSoon(1)).then(() => toast(U.noSave || CL.bad ? savedTxt() + "." : "Saved to your account.")),
    arm: d => { U.arm = d.v; render(); }, tostart: () => { saveNow().then(() => cloudSoon(1)).then(careers).then(s => { U.saves = s; U.screen = "start"; U.sheet = null; U.live = U.post = U.review = null; U.pre = false; M.S = null; PV = null; NC.seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0; NC.sug = null; track("game_again"); render(true); }); },
    // front page
    tojobs: () => { const e = $("#jobs"); if (e) e.scrollIntoView({ behavior: calm() ? "auto" : "smooth" }); }, open: d => openCareer(d.id), tlocal: () => { MCL.tested(1); location.reload(); }, signin: d => { try { localStorage.setItem("op.next", JSON.stringify({ p: "manager", t: Date.now() })); } catch (e) { } location.href = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "account.html" : "account") + (d.v === "new" ? "#signup" : "#signin"); },
    clmine: () => { const x = CL.clash; CL.clash = null; closeSheet(); if (!x) return; CL.r[x.id] = x.row.rev; if (M.S && M.S.id === x.id) { saveNow().then(() => cloudSoon(1)); return; }
      const s0 = U.saves.filter(z => z.id === x.id)[0]; if (s0) delete s0.clash; openCareer(x.id).then(() => saveNow()); },
    cltheirs: () => { const x = CL.clash; CL.clash = null; CL.next = null; closeSheet(); if (!x) return; toast("Getting your career from your account"); fetchCareer(x.row).then(json => { U.saves = (U.saves || []).map(z => z.id === x.id ? Object.assign({}, x.row.meta, { id: x.id }) : z); opened({ meta: x.row.meta, json }); }, () => { CL.clash = x; toast("It could not be fetched. Try again."); clashSheet(); }); },
    del: d => { U.arm = null; if (CL.next && CL.next.id === d.id) CL.next = null; goneList(goneList().concat({ id: d.id, u: MCL.st.uid })); dropSave(d.id).then(careers).then(s => { U.saves = s; render(); }); },
    nclub: d => { keepName(); NC.tid = d.id; sheet(wcname(d.id), jobSheet); }, nface: () => { keepName(); NC.face = FACES[(FACES.indexOf(NC.face) + 1) % 50]; render(); }, create: () => create(),
    // people
    player: d => { U.arm = null; sheet(pn(d.id), () => playerSheet(+d.id), { wide: 1 }); }, club: d => sheet(cname(d.id), () => clubSheet(d.id)), hseason: d => sheet(comp(d.v), () => hseasonSheet(+d.i, d.v)), scout: d => sheet("Report on " + cname(d.id), () => scoutSheet(d.id), { wide: 1 }), rep: d => sheet("Match report", () => repSheet(+d.id), { wide: 1 }), mail: d => openMail(+d.id), review: d => { U.review = { i: +d.i }; U.sheet = null; render(true); }, endreview: () => { U.review = null; U.tab = "today"; render(true); },
    share: d => openShare(d.v), sharego: () => { navigator.share({ files: [new File([U.card.b], "overplay-career-mode.png", { type: "image/png" })] }).catch(() => { }); },
    // team
    pick: d => pickTok(d.k, d.k === "to" ? d.i : +d.i), unpick: () => { U.sel = null; redo(); }, side: d => { U.side = d.v; render(); }, best: () => { change(A => { const l = M.pickLineup(A.tid, A.form); A.xi = l.slots; A.bench = l.bench.slice(0, 9); }); U.sel = null; toast("Strongest side picked."); render(); },
    tac: d => { planK = d.k; change(A => setTac(A.tac, d.k, d.v)); render(); }, useplan: () => { const f = M.userFxToday() || M.nextUserFx(), R = scout(oppOf(f, M.S.user.tid)); if (R.plan) { change(A => ["ment", "press", "width", "tempo", "line", "lane"].forEach(k => { if (R.plan[k] != null) A.tac[k] = R.plan[k]; })); toast(U.pre ? "Plan changed for this match." : "Plan changed."); } render(); },
    inst: d => { change(A => { A.inst = A.inst || {}; if (d.v) A.inst[+d.i] = d.v; else delete A.inst[+d.i]; }); render(); }, rest: d => { const inn = [], nf = M.nextUserFx(); fixUser(); change(A => { String(d.v).split(",").forEach(x => { const [i, id] = x.split(":").map(Number), o = A.xi[i], bi = A.bench.indexOf(id); if (A.xi.includes(id) || !pl(id)) return; if (bi >= 0) A.bench[bi] = o; A.xi[i] = id; inn.push(short(pn(id))); }); A.bench = A.bench.filter(Boolean); }, nf ? nf.d : 0); toast(`${list(inn)} ${inn.length > 1 ? "start" : "starts"} the next match only.`); render(); }, doswap: d => { fixUser(); const id = +d.id; let o; change(A => { o = A.xi[+d.i]; const bi = A.bench.indexOf(id), xi = A.xi.indexOf(id); if (xi >= 0) A.xi[xi] = o; else if (bi >= 0) A.bench[bi] = o; A.xi[+d.i] = id; A.bench = A.bench.filter(Boolean); }); toast(`${pn(id)} starts${o ? (M.available(pl(o)) ? " instead of " : " until he can play again, for ") + pn(o) : ""}.`); render(); },
    sqf: d => { U.sq.f = d.v; render(); }, sqs: d => { const s = U.sq; if (s.sort === d.k) s.dir *= -1; else { s.sort = d.k; s.dir = 1; } render(); },
    // market
    msort: d => { const s = U.mk; if (s.sort === d.k) s.dir *= -1; else { s.sort = d.k; s.dir = 1; } render(); }, more: () => { U.mk.n += 40; render(); }, clear: () => { Object.assign(U.mk, { q: "", pos: "", lg: "", amax: 0, omin: 0, st: "", show: "fit", n: 40 }); render(); }, logf: d => { U.logf = d.v; render(); },
    pays: () => openPays(), pmode: d => { U.pmode = d.v; render(); }, prizeof: d => { closeSheet(); U.tab = "fixtures"; U.sub.fixtures = "tables"; U.tbl = d.k; U.tmode = "money"; render(true); }, mvopen: () => openMove(), mvdo: () => { const x = M.moveBudget(U.mv.d); closeSheet(); toast(x.ok ? "Budgets changed." : x.msg); if (x.ok) saveNow(); },
    bid: d => openBid(+d.id), ending: () => openEnding(), renew: d => { if (pl(d.id)) { openTerms({ renew: +d.id }); if (d.l && U.talk) U.talk.back = 1; } }, deal: d => openDeal(+d.o), btype: d => { U.talk.type = d.v; U.talk.err = ""; render(); }, setfee: d => { U.talk.fee = +d.v; render(); }, role: d => { U.talk.role = +d.v; render(); }, terms: () => doTerms(),
    step: d => { const T = U.talk, n = +d.d; if (d.k === "fee" || d.k === "buy" || d.k === "ask") T[d.k] = feeStep(T[d.k], n); else if (d.k === "w") T.w = wageStep(T.w, n); else if (d.k === "y") T.y = M.clamp(T.y + n, T.lo || 1, 5); else if (d.k === "sell") T.sell = M.clamp((T.sell || 0) + n * 5, 0, 30); else if (d.k === "lp") T.lp = M.clamp(T.lp + n * 5, 0, 100); else if (d.k === "pct") T.pct = M.clamp(T.pct + n * 20, 0, 100); render(); },
    sendbid: () => { const T = U.talk, r = M.userBid(T.id, T.type, T.type === "buy" ? T.fee : 0, T.pct, T.type === "ltb" ? T.buy : 0); if (r.talks) return openTerms({ oid: r.talks }); if (r.ok) { T.log.push([1, T.type === "buy" ? `${money(T.fee)} for ${pn(T.id)}.` : `We would like ${pn(T.id)} on loan and will pay ${T.pct}% of his wage.`]); T.sent = "They will answer within two days."; saveNow(); } else T.err = r.msg; render(); },
    waitfor: () => run(null, 1), okcounter: () => { const o = offer(U.talk.oid), r = M.acceptCounter(U.talk.oid); if (r.talks) openTerms({ oid: r.talks }); else { closeSheet(); toast(r.msg); } void o; saveNow(); }, drop: () => { const o = offer(U.talk.oid); if (o) o.st = "void"; closeSheet(); toast("You walked away."); saveNow(); },
    inans: d => { const T = U.talk, o = offer(T.oid), r = o.dir === "loanin" ? M.answerLoanBid(T.oid, d.v === "accept") : M.answerBid(T.oid, d.v, T.ask); M.S.inbox.forEach(m => { if (m.act && m.act.o === T.oid) m.done = 1; }); T.log.push([1, d.v === "accept" ? "Deal." : d.v === "reject" ? "He is staying." : `We want ${money(T.ask)}.`], [0, r.ok ? "Agreed." : r.msg]); toast(r.msg); saveNow(); render(); },
    list: d => { const p = pl(d.id); p.tl = p.tl ? 0 : 1; toast(p.tl ? `${p.n} is for sale. Offers come while the window is open.` : `${p.n} is no longer for sale.`); saveSoon(); render(); }, loanlist: d => { const p = pl(d.id); p.ll = p.ll ? 0 : 1; toast(p.ll ? `Clubs can now ask for ${p.n} on loan.` : `${p.n} stays.`); saveSoon(); render(); }, ltb: d => { const A = M.S.user; A.ltb = A.ltb || {}; if (A.ltb[d.id]) delete A.ltb[d.id]; else A.ltb[d.id] = 1; saveSoon(); render(); },
    release: d => { const p = pl(d.id); U.arm = null; if (squad().length <= 18) { toast("You need at least 18 players."); render(); return; } M.release(p, true); closeSheet(); toast(`${p.n} has left the club.`); saveNow(); }, scoutp: d => { toast(M.scoutPlayer(+d.id).msg); saveSoon(); render(); }, short: d => { const l = M.S.tr.short, i = l.indexOf(+d.id); if (i >= 0) l.splice(i, 1); else l.push(+d.id); saveSoon(); render(); },
    // club and fixtures
    newsf: d => { U.newsf = d.v; U.nsel = 0; render(); }, eut: d => { U.tbl = d.v; U.sub.fixtures = "tables"; render(); }, ysign: d => { toast(M.signYouth(+d.id).msg); saveNow(); render(); }, ypromote: d => { toast(M.promoteYouth(+d.id).msg); saveNow(); render(); }, yrelease: d => { U.arm = null; M.releaseYouth(+d.id); saveNow(); render(); }, yadd: () => { const y = M.S.youth.regions, f = REG.map(x => x[0]).filter(x => W.names[x] && !y.some(r => r.flag === x))[0]; y.push({ flag: f || "es", pos: null, q: 0 }); saveSoon(); render(); }, yrm: d => { M.S.youth.regions.splice(+d.i, 1); saveSoon(); render(); },
    takejob: d => { U.arm = null; U.sheet = null; M.takeJob(d.id); M.S.mgr.offers = null; U.tab = "today"; U.mom = { k: "job", tid: d.id }; saveNow(); render(true); }, momok: () => momDone(),
    // match day
    kick: () => startLive(), instant: () => instant(), preback: () => { U.pre = false; U.mday = 0; U.tab = "today"; render(true); }, pregoto: () => { U.mday = 1; U.sel = null; U.side = "men"; render(true); }, mdback: () => { U.mday = 0; U.sel = null; render(true); },
    postdone: () => { U.post = null; U.tab = "today"; render(true); },
    lx2: () => { const L = U.live; L.sp = L.sp === 2 ? 1 : 2; try { localStorage.setItem("opmgr-x", L.sp); } catch (e) { } const b = $(".lx2"); if (b) { b.innerHTML = "<span>Speed&nbsp;</span>" + L.sp + "×"; b.setAttribute("aria-pressed", L.sp === 2); b.setAttribute("aria-label", "Speed, now " + L.sp + "×"); } },
    lmode: d => { const L = U.live; L.mode = d.v; try { localStorage.setItem("opmgr-speed", d.v); } catch (e) { } press("lmode", d.v); P2D.mode(d.v); L.acc = 0; const sl = $(".spd select"); if (sl) sl.value = d.v; }, lpanel: d => { U.live.panel = d.v; $(".lv").dataset.panel = d.v; press("lpanel", d.v); paintLive(); }, lpause: () => { U.live.pause = !U.live.pause; paintLive(); },
    lchange: d => { const L = U.live; if (L.m.done) return; if (sheets(L)) { slOpen("subs", d && d.id ? +d.id : 0); return; } L.menu = "subs"; L.off = null; P2D.flush(); reLive(); const x = $(".sheet.lw"); if (x) x.focus({ preventScroll: true }); }, lmenu: d => { U.live.menu = d.v; reLive(); },
    lten: () => { const L = U.live; applyPlan(1); L.menu = null; if (L.brk) render(); else reLive(); }, lundo: () => { U.live.dr = null; newPlan(); U.sel = null; const T = U.live.m.t[U.live.side]; if (T.needSub) U.sel = { k: "xi", i: T.slots.indexOf(T.needSub) }; reLive(); },
    lresume: () => { const L = U.live, T = L.m.t[L.side]; if (T.needSub && (!L.dr || L.dr.xi.includes(T.needSub))) { toast("Choose who comes on first."); return; } applyPlan(); L.menu = null; L.last = performance.now(); if (L.brk) { render(); return; } reLive(); const b = $('[data-a="lchange"]'); if (b) b.focus(); },
    ltac: d => { const L = U.live, T = L.m.t[L.side], r = PLAN.filter(x => x.k === d.k)[0]; if (L.m.done) return; planK = d.k; setTac(T.tac, d.k, d.v); T.dirty = true; if (T.base) T.base = Object.assign({}, T.tac); T.lastC = r.x[(r.v || r.o.map((_, i) => i)).findIndex(v => String(v) === d.v)]; if (L.menu) reLive(); else paintLive(); },
    lend: () => finishLive(), lshape: () => { const L = U.live; L.lines = L.lines ? 0 : 1; P2D.shapes(!!L.lines); const b = $(".lsh"); if (b) b.setAttribute("aria-pressed", !!L.lines); },
    ptab: d => { U.pt = U.pt || {}; U.pt[d.p] = d.v; root.querySelectorAll(`.panes[data-id="${d.p}"]>.pn`).forEach(e => e.classList.toggle("on", e.dataset.p === d.v)); root.querySelectorAll(`[data-a=ptab][data-p="${d.p}"]`).forEach(b => b.setAttribute("aria-pressed", b.dataset.v === d.v)); }, nw: d => { U.nw = +d.v; const e = $("#nws"); if (e) e.innerHTML = newsInner(tops(4)); }, news: d => { U.newsf = "all"; U.nsel = +d.v; U.tab = "fixtures"; U.sub.fixtures = "news"; render(true); }, nsel: d => { U.nsel = +d.v; render(); }, tpos: d => { U.tpos = d.v; render(); }, prs: d => { U.prs = d.v; render(); }, flt: () => { U.flt = !U.flt; render(); }, ptb: d => { U.ptb = d.v; render(); },
    cyc: d => { const T = U.talk, n = +d.d; T.err = ""; if (d.k === "type") { const l = bidTypes(pl(T.id)).map(x => x[0]); if (l.length) T.type = l[(Math.max(0, l.indexOf(T.type)) + n + l.length) % l.length]; } else if (d.k === "role") T.role = M.clamp(T.role + n, 0, ROLE.length - 1); render(); },
    lgo: () => { const L = U.live; L.brk = null; L.acc = 0; L.wait = 400; render(true); }, soup: d => soMove(+d.i, -1), sodn: d => soMove(+d.i, 1), sogo: () => { const L = U.live; M.shootStart(L.m, L.so.order); [0, 1].forEach(s => M.onPitch(L.m.t[s]).forEach(disc)); L.so.st = "kick"; L.pause = false; render(true); },
    hv: d => { U.hv = d.v; render(true); }, t10: d => { U.t10 = d.v; render(); }, t10s: d => { U.t10s = d.v; render(); }, hcset: d => { U.hcomp = d.v; render(); }, rvp: d => { U.review.pp = d.v ? 1 : 0; render(true); }, hall: d => { U.hall = d.v ? 1 : 0; render(true); }, tens: () => { U.sheet = null; U.tab = "fixtures"; U.sub.fixtures = "history"; U.hv = "best"; U.t10s = "me"; render(true); },
    srt: d => { const t = U.srt = U.srt || {}, s = t[d.t] = t[d.t] || {}; if (s.sort === d.k) s.dir *= -1; else { s.sort = d.k; s.dir = 1; } render(); }, tmode: d => { U.tmode = d.v; render(); },
    ocount: () => { const T = U.talk, r = M.counterOffer(T.oid, T.loan ? T.lp : T.ask, { sell: T.loan ? 0 : T.sell }); if (r.ok) offSeen(T.oid); else T.err = r.msg; toast(r.msg); saveNow(); render(); }, oyes: d => { const id = +(d.o || U.talk.oid), r = M.acceptOffer(id); offSeen(id); toast(r.msg); if (r.ok) closeSheet(); else { if (U.talk) U.talk.err = r.msg; render(); } saveNow(); }, ono: d => { const id = +(d.o || U.talk.oid), r = M.refuseOffer(id); offSeen(id); toast(r.msg); closeSheet(); saveNow(); }
  };
  const offSeen = id => M.S.inbox.forEach(m => { if (m.act && m.act.o === id) m.done = 1; });
  function soMove(i, n) { const o = U.live.so.order, j = i + n; if (j < 0 || j >= o.length) return; const x = o[i]; o[i] = o[j]; o[j] = x; const y = window.scrollY; render(); window.scrollTo(0, y); const b = root.querySelector(`[data-a="${n < 0 ? "soup" : "sodn"}"][data-i="${j}"]`); if (b && !b.disabled) b.focus({ preventScroll: true }); }
  const press = (a, v) => root.querySelectorAll(`[data-a="${a}"]`).forEach(b => b.setAttribute("aria-pressed", b.dataset.v === v));
  const keepName = () => { const e = $("#nm"); if (e) NC.name = e.value; };
  Object.assign(ACT, MORE);
  function onClick(e) { if (drag.moved) { drag.moved = false; e.preventDefault(); return; } const a = e.target.closest("[data-a]"); if (!a || !root.contains(a) || a.disabled) return; const f = ACT[a.dataset.a]; if (f) f(a.dataset); }
  function create() {
    keepName(); NC.name = NC.name.trim(); const err = t => { const n = $("#nerr"); n.textContent = t; n.hidden = false; };
    if (!NC.name) { err("Fill in your name first."); $("#nm").focus(); return; }
    if (noAcct()) { ACT.signin({}); return; }
    careers().then(s => {
      if (s.length) { err("You already have a career, and everyone has one at a time. Delete it on the front page to start a new one."); return; }
      M.newGame(W, { seed: NC.seed, tid: NC.tid, name: NC.name, face: NC.face, id: "c" + Date.now().toString(36) }); track("team_pick", { team: NC.tid, val: preview()[NC.tid].lg });
      U.screen = "game"; U.tab = "today"; U.sub = {}; U.sheet = null; U.err = ""; U.mom = { k: "job", tid: NC.tid }; saveNow(); render(true);
    });
  }
  const newShape = v => change(A => shapeIn(A, v));
  function shapeIn(A, v) {  // the same eleven in another shape; a role stays with the man if his new place knows it
    const F = M.shape11(v), had = {}; (A.xi || []).slice(0, 11).forEach((id, i) => { if (id && A.inst && A.inst[i]) had[id] = A.inst[i]; });
    const xi = M.reseat((A.xi || []).slice(0, 11), v), inst = {}; xi.forEach((id, i) => { if (id && had[id] && (INST[F[i][0]] || []).includes(had[id])) inst[i] = had[id]; });
    A.form = v; A.xi = xi; A.inst = inst; const odd = xi.filter((id, i) => id && M.penFor(pl(id), F[i][0]) >= 6).length; toast(odd ? `Same players in a ${M.shapeName(v)}. ${plural(odd, "man", "men")} out of position.` : `Same players in a ${M.shapeName(v)}.`);
  }
  function pickTok(k, i) { if (k === "to") { if (U.sel) swap(U.sel, { k, i }); U.sel = null; redo(); return; } if (U.sel && U.sel.k === k && U.sel.i === i) { U.sel = null; redo(); return; } if (!U.sel || (U.sel.k === "res" && k === "res") || U.live && U.sel.k === "bench" && k === "bench") { if (getSlot(k, i) || k === "xi") { U.sel = { k, i }; if (k === "xi" && U.side === "plan") U.side = "men"; if (U.live) U.live.menu = "subs"; } redo(); if (k === "xi") { const e = $(".sidep .pb"); if (e) e.scrollTop = 0; } return; } swap(U.sel, { k, i }); U.sel = null; redo(); }
  function onChange(e) {
    const t = e.target, k = t.dataset.k, S = M.S; if (!k) return; const v = t.value; if (k === "lmode") return ACT.lmode({ v });
    if (k === "nlg") { NC.lg = v; NC.q = ""; render(); } else if (k === "form") { if (U.live) { if (U.live.dr) liveShape(v); } else newShape(v); U.sel = null; redo(); }
    else if (k === "setp") change(A => { A.setp = A.setp || {}; A.setp[t.dataset.s] = v ? +v : null; });
    else if (/^t(fee|buy|ask|w)$/.test(k)) { const x = parseSum(v), T = U.talk, q = k.slice(1); if (x != null) T[q] = q !== "w" && x < 1000 ? x * 1e6 : x; render(); } else if (k === "inst") change(A => { A.inst = A.inst || {}; if (v) A.inst[+t.dataset.i] = v; else delete A.inst[+t.dataset.i]; });
    else if (k === "mshow" || k === "mst") { U.mk[k.slice(1)] = v; U.mk.sort = ""; U.mk.n = 25; render(); } else if (k === "mmin") { U.mk.omin = +v; U.mk.n = 25; render(); } else if (k === "repf") { U.repf = v; render(); }
    else if (k === "mpos") { U.mk.pos = v; U.mk.n = 25; render(); } else if (k === "mlg") { U.mk.lg = v; U.mk.n = 25; render(); } else if (k === "mage") { U.mk.amax = +v; U.mk.n = 25; render(); }
    else if (k === "tbl") { U.tbl = v; render(); } else if (k === "cup") { U.cup = v; render(); } else if (k === "stlg") { U.stlg = v; render(); } else if (k === "hcomp") { U.hcomp = v; render(); } else if (k === "spi") { U.spi = v; render(); }
    else if (k === "yreg") { S.youth.regions[+t.dataset.i].flag = v; saveSoon(); } else if (k === "ypos") { S.youth.regions[+t.dataset.i].pos = v || null; saveSoon(); }
  }
  let typing = 0;
  function onInput(e) { const k = e.target.dataset.k; if (k === "mv" && U.mv) { U.mv.d = +e.target.value; mvNow().forEach((x, i) => { const n = $(`[data-mv="${i}"]`); if (n) n.textContent = x; }); const b = $('[data-a="mvdo"]'); if (b) b.disabled = !U.mv.d; return; } if (k !== "q" && k !== "nq") return; const v = e.target.value; clearTimeout(typing); typing = setTimeout(() => { if (k === "q") { U.mk.q = v; U.mk.n = 25; const f = $("#found"); if (f) { f.innerHTML = foundView(); press("preset", v ? "" : U.mk.preset); } } else { NC.q = v; const el = document.activeElement, p = el && el.selectionStart; render(); const i = $('[data-k="nq"]'); if (i) { i.focus({ preventScroll: true }); i.setSelectionRange(p, p); } } }, 160); }
  function onKey(e) {
    if (e.key === "Escape") { if (U.live && U.live.menu) { if (U.sel) ACT.unpick(); else ACT.lresume(); } else if (U.live) return; else if (U.sheet) closeSheet(); else if (U.sel) ACT.unpick(); else if (U.pre && U.mday) ACT.mdback(); else if (U.pre) ACT.preback(); else if (U.screen === "game" && !U.live && !U.post && !U.review && M.S.user && U.tab !== "today" && !/^(INPUT|SELECT)$/.test(e.target.tagName)) ACT.tab({ t: "today" }); return; }
    if (repKey(e)) { e.preventDefault(); return; }
    if (/^Arrow/.test(e.key) && U.screen === "game" && arrows(e)) { e.preventDefault(); return; }
    if (e.key === "Enter" && e.target.id === "nm") { e.preventDefault(); create(); return; }
    if (U.live && U.live.slow && U.live.slow.ask && /^[1-4]$/.test(e.key)) { slAnswer(+e.key - 1); return; }
    if (e.key === " " && U.live && !U.live.menu && !/^(BUTTON|INPUT|SELECT|A)$/.test(e.target.tagName)) { e.preventDefault(); ACT.lpause(); return; }
    if (e.key === "Tab") { const s = $("#mg .sheet"); if (!s) return; const f = [...s.querySelectorAll("button:not([disabled]),input,select,a[href]")].filter(x => x.offsetParent); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (!s.contains(document.activeElement)) { e.preventDefault(); a.focus(); } else if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
  }
  // drag a player onto another: mouse at once, finger after a short hold so the page still scrolls
  const drag = { moved: false };
  function dragDown(e) {
    const s = e.target.closest("[data-drag]"); drag.moved = false; if (!s || e.button > 0 || U.live && !U.live.dr) return; const x0 = e.clientX, y0 = e.clientY, touch = e.pointerType !== "mouse"; let on = !touch, g = null, over = null, hold = touch ? setTimeout(() => { on = true; begin(x0, y0); }, 220) : 0;
    const begin = (x, y) => { drag.moved = true; g = s.cloneNode(true); g.removeAttribute("data-a"); g.className += " ghost"; const r = s.getBoundingClientRect(); g.style.cssText = `position:fixed;left:0;top:0;width:${Math.min(r.width, 260)}px;margin:0;pointer-events:none;z-index:90`; g._w = Math.min(r.width, 260); g._h = r.height; root.appendChild(g); s.classList.add("lift"); const q = s.dataset.drag.split(":"), B = $(".board:not(.quiet)"); if (B && q[0] === "xi") { const A = TM(), F = M.shape11(A.form), l = F.map(z => z[0]); if (l[+q[1]] !== "GK") { B.querySelectorAll(".spot").forEach(z => { const p = z.dataset.i; z.classList.toggle("off", l[+q[1]] === p || !!M.shapeFault(l.map((a, j) => j === +q[1] ? p : a))); }); B.classList.add("moving"); } } at(x, y); };
    const at = (x, y) => { g.style.transform = `translate(${x - g._w / 2}px,${y - g._h / 2}px)`; const o = document.elementFromPoint(x, y), t = o && o.closest("[data-drop]"); if (over && over !== t) over.classList.remove("over"); over = t && t !== s ? t : null; if (over) over.classList.add("over"); };
    const mv = ev => { if (!on) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) up(ev); return; } if (!g) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; begin(ev.clientX, ev.clientY); } at(ev.clientX, ev.clientY); }, tm = ev => { if (g) ev.preventDefault(); };
    const up = ev => { clearTimeout(hold); document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", up); document.removeEventListener("touchmove", tm); if (g) { g.remove(); s.classList.remove("lift"); if (over && ev.type === "pointerup") { const a = s.dataset.drag.split(":"), b = over.dataset.drop.split(":"); swap({ k: a[0], i: +a[1] }, { k: b[0], i: b[0] === "to" ? b[1] : +b[1] }); U.sel = null; } redo(); setTimeout(() => { drag.moved = false; }, 60); } };
    document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", up); document.addEventListener("touchmove", tm, { passive: false });
  }

  document.addEventListener("dragstart", e => { if (e.target.closest && e.target.closest("#mg [data-drag]")) e.preventDefault(); });  // the man moves, not his photo
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && M.S && U.screen === "game") { if (U.live) { keepLive(); cloudSoon(1); } else saveNow().then(() => cloudSoon(1)); } });
  window.addEventListener("online", () => { if (CL.next) cloudSoon(1); });
  window.addEventListener("pagehide", () => { if (!M.S || U.screen !== "game") return; if (U.live) keepLive(); else saveNow(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
