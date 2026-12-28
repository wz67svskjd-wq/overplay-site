// Overplay live win chance and match numbers (OverPRO). Pure calculation, no data of its own: the model numbers come from the
// member file reports/live-model.json (website/live_model.py) and each match's own estimate from mx/<id>.json, both read
// with the member's session (pro.js). The same steps are tested in python in website/live_model.py (--check compares both).
//   const M = OPC.match(model, p, xg)      p = [home, draw, away] before kick-off; xg = expected goals before kick-off, only to show them (the chances never need them)
//   M.at({ m, x, g: [h, a], r: [h, a], s }) -> { p, grid, next, left, ... }   m = minutes played, x = added-time minute, s = live statistics
window.OPC = (() => {
  const K = 8, lim = (v, a, b) => Math.max(a, Math.min(b, v));
  // first guess of both sides' goals from the three chances alone (from 326 matches of 28 Dec 2026); the steps in match() make it exact
  const S0 = [[-2.009, .611, -.193, -1.801, .265, .027], [-2.063, -.2, -.195, -1.825, .067, .014]], guess = p => { const l = Math.log(p[0] / p[2]), d = Math.log(p[1]), f = [1, l, l * l, d, l * d, l * l * l]; return S0.map(c => lim(Math.exp(c.reduce((s, v, i) => s + v * f[i], 0)), .1, 7)); };
  function match(L, p0, xg) {
    const B = L.beta, bs = L.bs, g0 = guess(p0);
    // goal rate of one side per unit of base rate, for each goal difference -2..+2, before / after half time (late -1..1), at 0-0 or not
    function table(lo, lp, home, ro, rp) {
      const c = Math.log(lo) + B[8] * Math.min(ro, 2) + B[9] * Math.min(rp, 2) + B[10] * Math.log(lo / lp) + (home ? B[11] : 0), T = new Float64Array(90 * 6);
      for (let m = 0; m < 90; m++) {
        const late = lim((m + 1 - 45) / 45, -1, 1), b = bs[m];
        T[m * 6] = Math.min(.5, b * Math.exp(c + B[1] + late * B[5])); T[m * 6 + 1] = Math.min(.5, b * Math.exp(c + B[0] + late * B[4])); T[m * 6 + 2] = Math.min(.5, b * Math.exp(c));
        T[m * 6 + 3] = Math.min(.5, b * Math.exp(c + B[2] + late * B[6])); T[m * 6 + 4] = Math.min(.5, b * Math.exp(c + B[3] + late * B[7])); T[m * 6 + 5] = Math.min(.5, b * Math.exp(c + (m + 1 > 15 ? B[12] : 0)));
      }
      return T;
    }
    // all possible ways the rest of the match can go, minute by minute; first = share of the current minute still to play
    function run(lh, la, g, r, m0, first, end) {
      const H = table(lh, la, true, r[0], r[1]), A = table(la, lh, false, r[1], r[0]); let P = new Float64Array(K * K), Q = new Float64Array(K * K); P[0] = 1; const nx = [0, 0]; let none = 1;
      for (let m = m0; m < (end || 90); m++) {
        const f = m === m0 ? first : 1; Q.fill(0);
        for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) {
          const v = P[i * K + j]; if (v < 1e-12) continue; const h = g[0] + i, a = g[1] + j, d = lim(h - a, -2, 2) + 2, z = h + a === 0 ? 5 : -1;
          const qh = H[m * 6 + (z < 0 ? d : 5)] * f, qa = A[m * 6 + (z < 0 ? 4 - d : 5)] * f; if (!i && !j) { nx[0] += none * qh; nx[1] += none * qa; none *= 1 - qh - qa; }
          const ph = i < K - 1 ? qh : 0, pa = j < K - 1 ? qa : 0; Q[i * K + j] += v * (1 - ph - pa); if (ph) Q[(i + 1) * K + j] += v * ph; if (pa) Q[i * K + j + 1] += v * pa;
        }
        const t = P; P = Q; Q = t;
      }
      return { P, next: [nx[0], nx[1], none] };
    }
    const three = (P, g) => { const o = [0, 0, 0]; for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) { const d = g[0] + i - g[1] - j; o[d > 0 ? 0 : d ? 2 : 1] += P[i * K + j]; } return o; };
    // at kick-off the live chance is exactly the chance we gave before the match
    let u = 0, w = 0; const at0 = (a, b) => three(run(g0[0] * Math.exp(a), g0[1] * Math.exp(b), [0, 0], [0, 0], 0, 1).P, [0, 0]);
    for (let n = 0; n < 20; n++) {
      const q = at0(u, w), e0 = q[0] - p0[0], e2 = q[2] - p0[2]; if (Math.abs(e0) + Math.abs(e2) < 1e-7) break; const h = 1e-3, qa = at0(u + h, w), qb = at0(u, w + h);
      const a = (qa[0] - q[0]) / h, b = (qb[0] - q[0]) / h, c = (qa[2] - q[2]) / h, d = (qb[2] - q[2]) / h, D = a * d - b * c; if (!D) break;
      u -= lim((d * e0 - b * e2) / D, -.3, .3); w -= lim((a * e2 - c * e0) / D, -.3, .3);
    }
    const LH = g0[0] * Math.exp(u), LA = g0[1] * Math.exp(w), tot = bs.reduce((a, b) => a + b, 0), cum = [0]; for (const b of bs) cum.push(cum[cum.length - 1] + b);
    // where the clock is: first minute still (partly) to play and which share of it is left; added time from when goals in added time fall
    function clock(m, x, half) {
      if (half === "HT") return [45, 1]; const e = (T, k) => k <= 0 ? 1 : T[Math.min(T.length - 1, Math.round(k))];
      if (m >= 90) return [89, L.st90[0] * e(L.st90.slice(1), x || 0)]; if (m === 45 && half !== "2H") return [44, L.st45[0] * e(L.st45.slice(1), x || 0)]; return [m, 1];
    }
    const half = cum[45] / tot, HF = f => (half + .3) / (f + .3);
    const played = c => (cum[c[0]] + bs[c[0]] * (1 - c[1])) / tot;   // share of a match's goals normally scored by now
    // chances created so far against what we expected by now: [home, away] on a log scale, 0 = as expected
    function made(s, c) {
      if (!s) return null; const one = k => { const x = s.xg && s.xg[0] != null && s.xg[1] != null ? s.xg[k] : s.sh && s.sot && s.sh[k] != null && s.sot[k] != null ? L.shot[0] * s.sot[k] + L.shot[1] * Math.max(0, s.sh[k] - s.sot[k]) : null; return x == null ? null : +x; };
      const a = one(0), b = one(1); if (a == null || b == null || (!a && !b && c[0] < 10)) return null; const f = played(c), l = (x, e) => Math.log((L.k + x) / (L.k + e * f));
      const o = [l(a, LH), l(b, LA)]; o.x = [a, b]; o.e = xg ? [xg[0] * f, xg[1] * f] : null; o.real = !!(s.xg && s.xg[0] != null && s.xg[1] != null); return o;
    }
    function boost(s, c) {   // how the statistics move each side's goal rate for the rest of the match (weights learnt at half time; less proof early on)
      const d = made(s, c); if (!d) return [1, 1]; const f = played(c), has = v => v && v[0] != null && v[1] != null, cor = has(s.cor) ? (s.cor[0] - s.cor[1]) / 5 * HF(f) : 0, pos = has(s.poss) ? (s.poss[0] - 50) / 50 * HF(f) * f / half : 0;
      const e = lim(L.w[0] * (d[0] - d[1]) + L.w[1] * cor + L.w[2] * pos, -.45, .45); return [Math.exp(e), Math.exp(-e)];
    }
    function at(st) {
      const c = clock(st.m, st.x, st.half), b = st.s ? boost(st.s, c) : [1, 1], o = run(LH * b[0], LA * b[1], st.g, st.r || [0, 0], c[0], c[1]), p = three(o.P, st.g); return { p, P: o.P, next: o.next, g: st.g, b, c };
    }
    return { at, made: st => made(st.s, clock(st.m, st.x, st.half)), LH, LA, run, three, clock, K, xg, p0 };
  }
  // every number that follows from the final-score grid: chance that f(home, away) is true
  const sum = (o, f) => { let s = 0; for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) if (f(o.g[0] + i, o.g[1] + j)) s += o.P[i * K + j]; return s; };
  // counts (corners, shots, cards): expected number mu, spread th. over(mu, th, n) = chance of n or more; more(a, b, th) = [first side more, equal, second side more]
  const pmf = (mu, th, N) => { const o = [], p = th / (th + mu); let q = Math.pow(p, th); for (let k = 0; k <= N; k++) { o.push(q); q *= (k + th) / (k + 1) * (1 - p); } return o; };
  const over = (mu, th, n) => { let s = 0; pmf(mu, th, Math.max(0, n - 1)).slice(0, Math.max(0, n)).forEach(v => { s += v; }); return lim(1 - s, 0, 1); };
  const more = (a, b, th, a0, b0) => { a0 = a0 || 0; b0 = b0 || 0; const x = pmf(a, th, 60), y = pmf(b, th, 60), o = [0, 0, 0]; for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) { const d = a0 + i - b0 - j; o[d > 0 ? 0 : d ? 2 : 1] += x[i] * y[j]; } return o; };   // a0, b0: already counted
  // corners, shots, cards still to come: mu = [home, away] expected before kick-off, so = so far, lead = home goals minus away goals, q = lc entry of the model
  function rest(q, mu, so, st) {
    const F = st.half === "HT" ? q.s : st.m <= 45 && st.half !== "2H" ? q.s * .96 * Math.min(45, st.m) / 45 : st.m < 90 ? q.s + (1 - q.s) * .92 * (st.m - 45) / 45 : 1 - (1 - q.s) * .08 * Math.max(.1, 1 - (st.x || 0) / 7), d = st.g[0] - st.g[1];
    return [0, 1].map(i => mu[i] * (1 - F) * Math.exp(q.b[0] + q.b[1] * Math.log((so[i] + q.ka) / (mu[i] * F + q.ka)) + q.b[2] * Math.log((so[1 - i] + q.ka) / (mu[1 - i] * F + q.ka)) + q.b[3] * lim(i ? -d : d, -2, 2)));
  }
  // the line over a match: chances after every minute. ev = [{ m (45.02 = 45+2), s, t: "g" | "r" }], upto = last minute, extra = added minutes at the end
  function line(M, ev, upto, extra) {
    const o = [], st = (m, x) => { const g = [0, 0], r = [0, 0]; for (const e of ev) if (e.m <= m + x / 100 + 1e-6 || (m < 90 && Math.floor(e.m) <= m)) (e.t === "g" ? g : r)[e.s]++; return { g, r }; };
    for (let m = 0; m <= Math.min(90, upto); m++) { const q = st(m, 0); o.push({ m, p: M.at({ m, x: 0, half: m > 45 ? "2H" : "", g: q.g, r: q.r }).p, g: q.g }); }
    if (upto >= 90) for (let k = 1; k <= (extra || 0); k++) { const q = st(90, k); o.push({ m: 90 + k, p: M.at({ m: 90, x: k, g: q.g, r: q.r }).p, g: q.g }); }
    return o;
  }
  // before kick-off: half time, half time / full time, who scores first and what that first goal does
  function halves(M) {
    const K2 = K, F = M.run(M.LH, M.LA, [0, 0], [0, 0], 0, 1, 45).P, ht = [0, 0, 0], hf = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let g1 = 0;
    for (let i = 0; i < K2; i++) for (let j = 0; j < K2; j++) { const v = F[i * K + j]; if (v < 1e-7) continue; const k = i > j ? 0 : i === j ? 1 : 2; ht[k] += v; if (i + j) g1 += v; const e = M.three(M.run(M.LH, M.LA, [i, j], [0, 0], 45, 1).P, [i, j]); for (let q = 0; q < 3; q++) hf[k][q] += v * e[q]; }
    const first = [0, 0], after = [[0, 0, 0], [0, 0, 0]]; let none = 1;
    for (let m = 0; m < 90; m++) {   // first goal in this minute, then the rest of the match from 1-0 or 0-1
      const n = M.run(M.LH, M.LA, [0, 0], [0, 0], m, 1, m + 1).next; for (const s of [0, 1]) { const w = none * n[s], g = s ? [0, 1] : [1, 0], e = m < 89 ? M.three(M.run(M.LH, M.LA, g, [0, 0], m + 1, 1).P, g) : s ? [0, 0, 1] : [1, 0, 0]; first[s] += w; for (let q = 0; q < 3; q++) after[s][q] += w * e[q]; } none *= n[2];
    }
    return { ht, hf, g1, first: [first[0], none, first[1]], after: after.map((a, s) => a.map(v => v / (first[s] || 1))) };
  }
  return { match, sum, K, over, more, rest, line, halves };
})();
if (typeof module !== "undefined") module.exports = window.OPC;
