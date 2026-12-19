/* Overplay trophies: hand-built SVG trophy art shared by the games.
   Every design is Overplay's own stylised piece. None of them copies an official trophy, and there are no competition logos.
   TROPHY(id, {size, title}) returns an SVG string. TROPHY.id(name, kind) maps a Career trophy name to an id.
   TROPHY.group(id) returns its shelf: league, cup, europe, intl or award. */
(function () {
  var N = 0;
  var GOLD = [[0, "#5a3d09"], [.16, "#a8761a"], [.36, "#f0c95a"], [.5, "#fff2c2"], [.62, "#e8b931"], [.84, "#94650f"], [1, "#4e3507"]];
  var SILV = [[0, "#3d3950"], [.18, "#8e8aa8"], [.4, "#e4e1f2"], [.52, "#ffffff"], [.64, "#c6c2da"], [.86, "#726e8c"], [1, "#363247"]];
  function lin(id, stops, vertical) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (vertical ? 0 : 1) + '" y2="' + (vertical ? 1 : 0) + '">' +
      stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join("") + "</linearGradient>";
  }
  // hard-stop ribbon gradient in national colours
  function stripes(id, cols) {
    var out = "", n = cols.length;
    cols.forEach(function (c, i) { out += '<stop offset="' + (i / n) + '" stop-color="' + c + '"/><stop offset="' + ((i + 1) / n) + '" stop-color="' + c + '"/>'; });
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="0">' + out + "</linearGradient>";
  }
  function defs(p) {
    return "<defs>" + lin(p + "g", GOLD) + lin(p + "s", SILV) +
      lin(p + "p", [[0, "#4a2b8a"], [.35, "#2F1857"], [1, "#1D0F38"]], true) +
      '<radialGradient id="' + p + "gb" + '" cx=".36" cy=".32" r=".75"><stop offset="0" stop-color="#fff6d2"/><stop offset=".28" stop-color="#f0c95a"/><stop offset=".7" stop-color="#a8761a"/><stop offset="1" stop-color="#4e3507"/></radialGradient>' +
      '<radialGradient id="' + p + "sb" + '" cx=".36" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".3" stop-color="#d9d6ea"/><stop offset=".72" stop-color="#7c7895"/><stop offset="1" stop-color="#2f2b40"/></radialGradient>' + "</defs>";
  }
  // plinth: deep purple block with a lavender band (the Overplay ring colour)
  function plinth(p, w) {
    w = w || 44;
    var x = 60 - w / 2;
    return '<path d="M' + (x - 6) + ' 141h' + (w + 12) + 'l4 13H' + (x - 10) + 'z" fill="url(#' + p + 'p)"/>' +
      '<rect x="' + x + '" y="125" width="' + w + '" height="17" rx="1.5" fill="url(#' + p + 'p)"/>' +
      '<rect x="' + x + '" y="128.5" width="' + w + '" height="1.6" fill="#C3B2FF"/>' +
      '<rect x="' + (x + 6) + '" y="134" width="' + (w - 12) + '" height="4" rx="1" fill="#C3B2FF" opacity=".16"/>' +
      '<rect x="' + (x - 10) + '" y="153" width="' + (w + 20) + '" height="1.4" fill="#000" opacity=".35"/>';
  }
  function foot(m, y, w) { // a turned foot that sits on the plinth: y = top of the foot
    w = w || 30;
    return '<path d="M' + (60 - w / 2) + ' 125c0-7 ' + (w * .22) + '-10 ' + (w * .36) + '-12V' + y + 'h' + (w * .28) + 'v' + (113 - y) + 'c' + (w * .14) + ' 2 ' + (w * .36) + ' 5 ' + (w * .36) + ' 12z" fill="' + m + '"/>';
  }
  function knop(m, y, rx) { return '<ellipse cx="60" cy="' + y + '" rx="' + (rx || 7) + '" ry="3.6" fill="' + m + '"/>'; }
  function shine(d, o) { return '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="' + (o || .45) + '"/>'; }
  function mirror(s) { return s + '<g transform="matrix(-1 0 0 1 120 0)">' + s + "</g>"; }
  function star(cx, cy, R, r, fill) {
    var pts = [];
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R; pts.push((cx + rr * Math.cos(a)).toFixed(1) + "," + (cy + rr * Math.sin(a)).toFixed(1)); }
    return '<polygon points="' + pts.join(" ") + '" fill="' + fill + '"/>';
  }
  function ribbons(p, cols, x, y) { // two ribbon tails hanging from a handle at (x,y)
    var id = p + "r" + Math.round(x);
    return stripes(id, cols) +
      '<path d="M' + x + ' ' + y + 'l-7 34 4-3 3 4 4-34z" fill="url(#' + id + ')" stroke="#00000040" stroke-width=".6"/>' +
      '<path d="M' + (x + 2) + ' ' + y + 'l3 30 3-3 4 3-6-31z" fill="url(#' + id + ')" stroke="#00000040" stroke-width=".6"/>' +
      '<circle cx="' + (x + 1) + '" cy="' + y + '" r="3" fill="url(#' + id + ')" stroke="#00000055" stroke-width=".6"/>';
  }

  var FLAGS = { eng: ["#ffffff", "#c8102e", "#ffffff"], esp: ["#c60b1e", "#ffc400", "#c60b1e"], ita: ["#008c45", "#f4f5f0", "#cd212a"], ger: ["#1a1a1a", "#dd0000", "#ffce00"],
    fra: ["#0055a4", "#ffffff", "#ef4135"], ned: ["#ae1c28", "#ffffff", "#21468b"], por: ["#006600", "#ff0000", "#ff0000"] };

  /* ---------- the designs (viewBox 0 0 120 160) ---------- */
  var D = {};
  // League titles: one silhouette per league
  D["league-eng"] = function (p, G, S) { // crowned cup
    return plinth(p, 46) + foot(G, 90) + knop(G, 100, 8) +
      mirror('<path d="M36 50c-12-1-13 22 5 27" fill="none" stroke="' + G + '" stroke-width="3.4" stroke-linecap="round"/>') +
      '<path d="M34 42h52c0 26-10 44-22 50h-8C44 86 34 68 34 42z" fill="' + G + '"/>' +
      '<path d="M40 56h40" stroke="#5a3d09" stroke-width="1.2" opacity=".45"/>' +
      '<rect x="32" y="37" width="56" height="7" rx="3.5" fill="' + S + '"/>' +
      '<path d="M40 37l-3-17 10 8 13-15 13 15 10-8-3 17z" fill="' + G + '"/>' +
      '<circle cx="37" cy="19" r="2.6" fill="#C3B2FF"/><circle cx="60" cy="11.5" r="3" fill="#C3B2FF"/><circle cx="83" cy="19" r="2.6" fill="#C3B2FF"/>' +
      '<path d="M44 32h32" stroke="#5a3d09" stroke-width="1.4" opacity=".5"/>' + shine("M41 50c1 16 5 28 13 36");
  };
  D["league-esp"] = function (p, G, S) { // tall ribbed column vase
    return plinth(p, 40) + foot(G, 95, 28) + knop(S, 104, 9) +
      '<path d="M44 14h32l-4 9c8 12 8 46-2 74H50c-10-28-10-62-2-74z" fill="' + G + '"/>' +
      '<ellipse cx="60" cy="14" rx="16" ry="3.4" fill="' + S + '"/>' +
      '<path d="M54 26c-3 20-3 44 1 68M60 26v68M66 26c3 20 3 44-1 68" stroke="#5a3d09" stroke-width="1.1" opacity=".4" fill="none"/>' +
      '<path d="M46 52h28v7H46z" fill="' + S + '"/><path d="M48 80h24v5H48z" fill="' + S + '"/>' +
      shine("M50 30c-3 16-3 40 2 60");
  };
  D["league-ita"] = function (p, G, S) { // wide shallow tazza
    return plinth(p, 42) + foot(G, 92, 34) + knop(G, 92, 7) + knop(G, 80, 5) +
      '<path d="M57 72h6v24h-6z" fill="' + G + '"/>' +
      '<path d="M20 44h80c-2 20-18 32-40 32S22 64 20 44z" fill="' + S + '"/>' +
      '<ellipse cx="60" cy="44" rx="40" ry="7" fill="' + G + '"/><ellipse cx="60" cy="44" rx="33" ry="4.2" fill="#2F1857" opacity=".55"/>' +
      '<path d="M30 56c8 8 18 12 30 12s22-4 30-12" fill="none" stroke="' + G + '" stroke-width="2"/>' +
      shine("M28 52c6 10 14 15 22 17");
  };
  D["league-ger"] = function (p, G, S) { // round salver on a stand
    var dots = "";
    for (var i = 0; i < 12; i++) { var a = i * Math.PI / 6; dots += '<circle cx="' + (60 + 31 * Math.cos(a)).toFixed(1) + '" cy="' + (62 + 31 * Math.sin(a)).toFixed(1) + '" r="2.4" fill="#C3B2FF"/>'; }
    return plinth(p, 50) + '<path d="M46 96l-9 30h7l9-26zM74 96l9 30h-7l-9-26z" fill="' + G + '"/>' +
      '<circle cx="60" cy="62" r="42" fill="' + S + '"/><circle cx="60" cy="62" r="36" fill="none" stroke="' + G + '" stroke-width="3"/>' +
      '<circle cx="60" cy="62" r="26" fill="' + G + '"/><circle cx="60" cy="62" r="20" fill="' + S + '"/>' +
      '<circle cx="60" cy="62" r="9" fill="' + G + '"/>' + dots + shine("M28 44a36 36 0 0 1 22-18", .6);
  };
  D["league-fra"] = function (p, G, S) { // cut-crystal kite
    return plinth(p, 40) + foot(G, 106, 26) +
      '<path d="M60 10l28 32-28 70-28-70z" fill="' + S + '"/>' +
      '<path d="M60 10L32 42h28z" fill="#fff" opacity=".55"/><path d="M60 10l28 32H60z" fill="#3d3950" opacity=".35"/>' +
      '<path d="M32 42l28 70V42z" fill="#fff" opacity=".18"/><path d="M88 42l-28 70V42z" fill="#2F1857" opacity=".35"/>' +
      '<path d="M46 42l14-32 14 32-14 70z" fill="none" stroke="#fff" stroke-width=".8" opacity=".6"/>' +
      '<path d="M32 42h56" stroke="' + G + '" stroke-width="2.4"/>' + '<circle cx="60" cy="42" r="4" fill="#C3B2FF"/>';
  };
  D["league-ned"] = function (p, G, S) { // gold bowl on a silver globe
    return plinth(p, 42) + foot(G, 104, 30) +
      '<circle cx="60" cy="90" r="13" fill="url(#' + p + 'sb)"/><path d="M47 90h26M60 77c-6 8-6 18 0 26M60 77c6 8 6 18 0 26" stroke="#3d3950" stroke-width=".9" fill="none" opacity=".6"/>' +
      '<path d="M28 30h64c0 24-14 40-32 44-18-4-32-20-32-44z" fill="' + G + '"/>' +
      '<ellipse cx="60" cy="30" rx="32" ry="5.5" fill="' + S + '"/><ellipse cx="60" cy="30" rx="26" ry="3.2" fill="#2F1857" opacity=".5"/>' +
      '<path d="M32 44h56M37 56h46" stroke="#5a3d09" stroke-width="1.3" opacity=".45"/>' + shine("M35 40c2 14 9 24 18 29");
  };
  D["league-por"] = function (p, G, S) { // two-handled amphora
    return plinth(p, 40) + foot(S, 96, 28) + knop(G, 104, 8) +
      mirror('<path d="M50 30c-15-6-20 14-11 24" fill="none" stroke="' + G + '" stroke-width="3.4" stroke-linecap="round"/>') +
      '<path d="M50 20h20v8c14 6 19 22 15 40-3 14-10 22-13 30H48c-3-8-10-16-13-30-4-18 1-34 15-40z" fill="' + S + '"/>' +
      '<ellipse cx="60" cy="20" rx="12" ry="3" fill="' + G + '"/><circle cx="60" cy="13" r="4.2" fill="' + G + '"/>' +
      '<path d="M38 52h44" stroke="' + G + '" stroke-width="3"/><path d="M40 74h40" stroke="' + G + '" stroke-width="1.6"/>' +
      shine("M43 44c-3 14 0 28 7 40");
  };
  D["league-esp2"] = function (p, G, S) { // promotion cup with rising chevrons
    return plinth(p, 38) + foot(G, 74, 28) + knop(G, 92, 7) + knop(G, 80, 6) +
      mirror('<path d="M40 44c-12 0-12 20 3 22" fill="none" stroke="' + G + '" stroke-width="3.4" stroke-linecap="round"/>') +
      '<path d="M38 36h44v20a22 22 0 0 1-44 0z" fill="' + G + '"/>' +
      '<ellipse cx="60" cy="36" rx="22" ry="3.6" fill="' + S + '"/>' +
      '<path d="M50 64l10-9 10 9M50 72l10-9 10 9" fill="none" stroke="#2F1857" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      shine("M43 44c0 12 3 20 9 26");
  };

  // Domestic cups: one family (handled cups), told apart by shape, metal and national-colour ribbons
  function cupA(p, G, S, cols, metal) { // lidded loving cup
    var M = metal === "g" ? G : S, T = metal === "g" ? S : G;
    return plinth(p, 42) + foot(M, 90, 30) + knop(T, 100, 8) +
      mirror('<path d="M38 52c-14-3-16 22 2 27" fill="none" stroke="' + M + '" stroke-width="4" stroke-linecap="round"/>') +
      '<path d="M37 46h46c0 26-9 40-23 46-14-6-23-20-23-46z" fill="' + M + '"/>' +
      '<path d="M37 46c0-11 10-17 23-17s23 6 23 17z" fill="' + M + '"/><rect x="35" y="44" width="50" height="5" rx="2.5" fill="' + T + '"/>' +
      '<circle cx="60" cy="25" r="4.4" fill="' + T + '"/>' + shine("M43 54c1 14 5 24 12 32") +
      ribbons(p, cols, 30, 56) + '<g transform="matrix(-1 0 0 1 120 0)">' + ribbons(p + "m", cols, 30, 56) + "</g>";
  }
  function cupB(p, G, S, cols, metal) { // open goblet with ear handles
    var M = metal === "g" ? G : S, T = metal === "g" ? S : G;
    return plinth(p, 40) + foot(M, 78, 30) + knop(T, 96, 8) + knop(T, 86, 5.5) +
      mirror('<path d="M36 30c-17-4-21 28 5 36" fill="none" stroke="' + M + '" stroke-width="4.4" stroke-linecap="round"/>') +
      '<path d="M34 24h52c0 34-12 52-26 56-14-4-26-22-26-56z" fill="' + M + '"/>' +
      '<ellipse cx="60" cy="24" rx="26" ry="4.4" fill="' + T + '"/><ellipse cx="60" cy="24" rx="21" ry="2.6" fill="#2F1857" opacity=".5"/>' +
      '<path d="M38 40h44" stroke="' + T + '" stroke-width="2.4"/>' + shine("M40 32c1 18 6 32 14 40") +
      ribbons(p, cols, 30, 48) + '<g transform="matrix(-1 0 0 1 120 0)">' + ribbons(p + "m", cols, 30, 48) + "</g>";
  }
  function cupC(p, G, S, cols, metal) { // round urn with loop handles
    var M = metal === "g" ? G : S, T = metal === "g" ? S : G;
    return plinth(p, 40) + foot(M, 89, 28) + knop(T, 100, 8) +
      mirror('<circle cx="35" cy="48" r="8" fill="none" stroke="' + M + '" stroke-width="3.6"/>') +
      '<path d="M48 22h24l-2 9c13 4 19 16 17 32-2 15-12 25-27 28-15-3-25-13-27-28-2-16 4-28 17-32z" fill="' + M + '"/>' +
      '<ellipse cx="60" cy="22" rx="13" ry="3" fill="' + T + '"/>' +
      '<path d="M36 58h48" stroke="' + T + '" stroke-width="3.2"/><circle cx="60" cy="58" r="4" fill="#C3B2FF"/>' + shine("M42 44c-2 14 2 28 10 38") +
      ribbons(p, cols, 28, 54) + '<g transform="matrix(-1 0 0 1 120 0)">' + ribbons(p + "m", cols, 28, 54) + "</g>";
  }
  D["cup-eng"] = function (p, G, S) { return cupA(p, G, S, FLAGS.eng, "s"); };
  D["cup-esp"] = function (p, G, S) { return cupB(p, G, S, FLAGS.esp, "g"); };
  D["cup-ita"] = function (p, G, S) { return cupC(p, G, S, FLAGS.ita, "s"); };
  D["cup-ger"] = function (p, G, S) { return cupB(p, G, S, FLAGS.ger, "s"); };
  D["cup-fra"] = function (p, G, S) { return cupC(p, G, S, FLAGS.fra, "g"); };
  D["cup-ned"] = function (p, G, S) { return cupA(p, G, S, FLAGS.ned, "g"); };
  D["cup-por"] = function (p, G, S) { return cupB(p, G, S, FLAGS.por, "s"); };
  D["cup"] = function (p, G, S) { return cupA(p, G, S, ["#C3B2FF", "#2F1857", "#C3B2FF"], "g"); };

  // Europe
  D["eu1"] = function (p, G, S) { // the big-eared European cup (stylised)
    return plinth(p, 50) + foot(S, 88, 34) + knop(S, 100, 9) +
      mirror('<path d="M44 20C11 13 5 72 53 88l2-7C20 66 22 30 44 31z" fill="' + S + '"/>') +
      '<path d="M41 16h38c0 42-6 66-19 74-13-8-19-32-19-74z" fill="' + S + '"/>' +
      '<ellipse cx="60" cy="16" rx="19" ry="3.6" fill="#e4e1f2"/><ellipse cx="60" cy="16" rx="15" ry="2.2" fill="#2F1857" opacity=".55"/>' +
      '<path d="M43 34h34" stroke="#726e8c" stroke-width="1.2"/>' + shine("M46 24c0 26 3 46 10 60", .6);
  };
  D["eu2"] = function (p, G, S) { // tall handleless vase
    return plinth(p, 40) + foot(S, 104, 28) +
      '<path d="M45 12h30c-2 9-7 15-7 25 0 10 12 20 12 40 0 15-9 24-20 27-11-3-20-12-20-27 0-20 12-30 12-40 0-10-5-16-7-25z" fill="' + S + '"/>' +
      '<ellipse cx="60" cy="12" rx="15" ry="3" fill="' + S + '"/>' +
      '<path d="M50 34h20" stroke="' + G + '" stroke-width="3"/><path d="M42 70h36" stroke="' + G + '" stroke-width="2.2"/>' +
      '<path d="M46 80c6 6 22 6 28 0" fill="none" stroke="#726e8c" stroke-width="1.2"/>' + shine("M48 64c-2 14 1 26 8 34", .6);
  };
  D["eu3"] = function (p, G, S) { // compact cup with spiral ribs
    return plinth(p, 38) + foot(S, 82, 28) + knop(G, 100, 7) + knop(G, 91, 5) +
      mirror('<path d="M40 40h-6v18h8" fill="none" stroke="' + S + '" stroke-width="3.6" stroke-linejoin="round"/>') +
      '<path d="M40 34h40c0 30-8 44-20 50-12-6-20-20-20-50z" fill="' + S + '"/>' +
      '<ellipse cx="60" cy="34" rx="20" ry="3.4" fill="' + G + '"/>' +
      '<path d="M44 40c6 10 10 26 10 40M52 38c6 12 10 26 10 42M62 38c5 12 8 24 7 38M71 38c3 10 4 20 2 30" fill="none" stroke="' + G + '" stroke-width="1.6" opacity=".9"/>' +
      shine("M43 44c1 12 4 22 9 30", .5);
  };
  D["eusuper"] = function (p, G, S) { // wide cup with a single star
    return plinth(p, 44) + foot(S, 80, 32) + knop(G, 98, 8) + knop(G, 89, 5.5) +
      mirror('<path d="M32 40c-12 2-10 22 6 24" fill="none" stroke="' + S + '" stroke-width="3.6" stroke-linecap="round"/>') +
      '<path d="M30 34h60c-2 30-14 44-30 48-16-4-28-18-30-48z" fill="' + S + '"/>' +
      '<ellipse cx="60" cy="34" rx="30" ry="4.6" fill="' + G + '"/>' + star(60, 56, 11, 4.6, G) +
      shine("M36 42c2 14 7 24 14 31", .55);
  };

  // International
  D["wc"] = function (p, G, S) { // golden globe on a twisting column
    return plinth(p, 44) + '<rect x="38" y="137" width="44" height="2" fill="#C3B2FF" opacity=".5"/>' +
      '<path d="M49 125c0-22 4-38 11-52 7 14 11 30 11 52z" fill="' + G + '"/>' +
      '<path d="M52 118c6-6 10-6 16-14M51 106c7-6 11-8 17-16M54 94c4-4 7-6 10-12" stroke="#5a3d09" stroke-width="1.4" fill="none" opacity=".55"/>' +
      mirror('<path d="M52 112C34 96 32 64 46 48" fill="none" stroke="' + G + '" stroke-width="4" stroke-linecap="round"/>') +
      '<circle cx="60" cy="46" r="24" fill="url(#' + p + 'gb)"/>' +
      '<path d="M36 46h48M40 34h40M40 58h40M60 22c-10 12-10 36 0 48M60 22c10 12 10 36 0 48" fill="none" stroke="#5a3d09" stroke-width="1.1" opacity=".55"/>' +
      '<ellipse cx="51" cy="36" rx="6" ry="4" fill="#fff" opacity=".5"/>';
  };
  D["cont"] = function (p, G, S) { // continental cup: silver body, gold sweeping handles
    return plinth(p, 42) + foot(G, 78, 30) + knop(G, 99, 8) + knop(G, 88, 5.5) +
      mirror('<path d="M37 32c-16 6-14 44 17 56" fill="none" stroke="' + G + '" stroke-width="3.8" stroke-linecap="round"/>') +
      '<path d="M36 28h48c0 30-10 48-24 52-14-4-24-22-24-52z" fill="' + S + '"/>' +
      '<ellipse cx="60" cy="28" rx="24" ry="4" fill="' + G + '"/>' +
      '<path d="M60 40l8 10-8 10-8-10z" fill="#C3B2FF"/><path d="M60 40l8 10h-16z" fill="#fff" opacity=".45"/>' +
      shine("M42 36c1 16 5 28 12 36", .55);
  };

  // Individual awards
  D["ball"] = function (p, G, S) { // golden ball
    var pent = function (cx, cy, r, rot) { var pts = []; for (var i = 0; i < 5; i++) { var a = rot + i * 2 * Math.PI / 5; pts.push((cx + r * Math.cos(a)).toFixed(1) + "," + (cy + r * Math.sin(a)).toFixed(1)); } return pts.join(" "); };
    var edge = "";
    for (var i = 0; i < 5; i++) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / 5, x = 60 + 27 * Math.cos(a), y = 60 + 27 * Math.sin(a);
      edge += '<polygon points="' + pent(x, y, 7.5, a + Math.PI) + '" fill="#6e4b0c" opacity=".75"/>' +
        '<path d="M' + (60 + 11 * Math.cos(a + Math.PI / 5)).toFixed(1) + " " + (60 + 11 * Math.sin(a + Math.PI / 5)).toFixed(1) + "L" + (60 + 31 * Math.cos(a + Math.PI / 5)).toFixed(1) + " " + (60 + 31 * Math.sin(a + Math.PI / 5)).toFixed(1) + '" stroke="#6e4b0c" stroke-width="1.3" opacity=".6"/>';
    }
    return plinth(p, 40) + '<path d="M44 125l4-18h24l4 18z" fill="' + G + '"/><ellipse cx="60" cy="107" rx="13" ry="3" fill="' + S + '"/>' +
      '<circle cx="60" cy="60" r="36" fill="url(#' + p + 'gb)"/>' +
      '<polygon points="' + pent(60, 60, 11, -Math.PI / 2) + '" fill="#6e4b0c" opacity=".8"/>' + edge +
      '<circle cx="60" cy="60" r="36" fill="none" stroke="#4e3507" stroke-width="1"/>' +
      '<ellipse cx="46" cy="42" rx="10" ry="6" fill="#fff" opacity=".45" transform="rotate(-30 46 42)"/>';
  };
  D["boot"] = function (p, G, S) { // golden boot
    return plinth(p, 50) + '<path d="M40 125v-10h40v10z" fill="' + S + '"/>' +
      '<path d="M24 98V62c0-6 4-10 10-10h18l3 12c8 3 20 6 30 10 10 4 15 10 15 18v6z" fill="' + G + '"/>' +
      '<path d="M24 98h76v6c0 3-2 5-5 5H29c-3 0-5-2-5-5z" fill="#4e3507"/>' +
      '<rect x="32" y="109" width="5" height="5" fill="' + G + '"/><rect x="46" y="109" width="5" height="5" fill="' + G + '"/><rect x="74" y="109" width="5" height="5" fill="' + G + '"/><rect x="88" y="109" width="5" height="5" fill="' + G + '"/>' +
      '<path d="M56 66l4-4M62 68l4-4M68 70l4-4M74 72l4-4" stroke="#fff3c4" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M24 80c14 0 22 4 30 12h46" fill="none" stroke="#5a3d09" stroke-width="1.6" opacity=".6"/>' +
      '<path d="M32 52v44" stroke="#C3B2FF" stroke-width="3"/>' + shine("M28 64v26", .5);
  };
  D["young"] = function (p, G, S) { // rising star in a ring
    return plinth(p, 36) + foot(S, 92, 24) +
      '<path d="M57 70h6v24h-6z" fill="' + S + '"/>' +
      '<ellipse cx="60" cy="46" rx="44" ry="14" fill="none" stroke="#C3B2FF" stroke-width="2.2" transform="rotate(-14 60 46)"/>' +
      star(60, 46, 32, 13, G) +
      '<path d="M60 14l7.6 21.5L60 46z" fill="#fff" opacity=".4"/><path d="M60 46l30.4-9.9-22.8 0z" fill="#4e3507" opacity=".3"/><path d="M60 46l18.8 25.9-7-21.2z" fill="#4e3507" opacity=".35"/>';
  };
  D["pots"] = function (p, G, S) { // player of the season medal
    return '<path d="M38 4h18l16 70H54z" fill="#2F1857"/><path d="M44 4h6l15 70h-6z" fill="#C3B2FF"/>' +
      '<path d="M82 4H64L48 74h18z" fill="#3b2178"/><path d="M76 4h-6L55 74h6z" fill="#C3B2FF"/>' +
      '<rect x="48" y="70" width="24" height="10" rx="2" fill="' + G + '"/>' +
      '<circle cx="60" cy="112" r="36" fill="url(#' + p + 'gb)"/><circle cx="60" cy="112" r="28" fill="none" stroke="#5a3d09" stroke-width="1.6" opacity=".7"/>' +
      '<circle cx="60" cy="112" r="31.5" fill="none" stroke="#fff3c4" stroke-width="1" opacity=".6"/>' +
      star(60, 112, 17, 7, "#5a3d09") + star(60, 111, 15, 6, G) +
      '<ellipse cx="47" cy="96" rx="9" ry="5" fill="#fff" opacity=".4" transform="rotate(-30 47 96)"/>';
  };
  D["tots"] = function (p, G, S) { // team of the season badge
    return '<path d="M60 10l42 13v42c0 33-20 55-42 66-22-11-42-33-42-66V23z" fill="' + G + '"/>' +
      '<path d="M60 17l36 11v37c0 29-17 48-36 58-19-10-36-29-36-58V28z" fill="url(#' + p + 'p)"/>' +
      '<path d="M60 23l30 9v33c0 25-14 41-30 50-16-9-30-25-30-50V32z" fill="none" stroke="#C3B2FF" stroke-width="1.4"/>' +
      star(44, 44, 6, 2.6, G) + star(60, 39, 7.5, 3.2, G) + star(76, 44, 6, 2.6, G) +
      '<text x="60" y="98" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="42" fill="#C3B2FF" letter-spacing="1">XI</text>';
  };
  D["award"] = D["ball"];

  var NAME = { "Premier League": "league-eng", "LaLiga": "league-esp", "Serie A": "league-ita", "Bundesliga": "league-ger", "Ligue 1": "league-fra",
    "Eredivisie": "league-ned", "Liga Portugal": "league-por", "LaLiga Hypermotion": "league-esp2", "LaLiga 2": "league-esp2",
    "FA Cup": "cup-eng", "Copa del Rey": "cup-esp", "Coppa Italia": "cup-ita", "DFB-Pokal": "cup-ger", "Coupe de France": "cup-fra", "KNVB Cup": "cup-ned", "KNVB Beker": "cup-ned", "Taça de Portugal": "cup-por",
    "Champions League": "eu1", "Europa League": "eu2", "Conference League": "eu3", "Super Cup": "eusuper",
    "World Cup": "wc", "European Championship": "cont", "Copa América": "cont", "Africa Cup of Nations": "cont", "Asian Cup": "cont", "Gold Cup": "cont",
    "Player of the Year": "ball", "Golden Boot": "boot", "Best Young Player": "young", "Player of the Season": "pots", "Team of the Season": "tots" };
  var KIND = { league: "league-eng", cup: "cup", ucl: "eu1", uel: "eu2", uecl: "eu3", usc: "eusuper", intl: "cont", boot: "boot", award: "ball", young: "young", pots: "pots", tots: "tots" };
  var GROUP = { league: "League titles", cup: "Domestic cups", europe: "Europe", intl: "International", award: "Individual awards" };

  function TROPHY(id, opts) {
    opts = opts || {};
    var f = D[id] || D[KIND[id]] || D.cup;
    var p = "op" + (++N) + "-";
    var sz = opts.size ? ' width="' + Math.round(opts.size * .75) + '" height="' + opts.size + '"' : "";
    return '<svg class="trophy" viewBox="0 0 120 160"' + sz + ' role="img" aria-label="' + (opts.title || "Trophy").replace(/"/g, "&quot;") + '" xmlns="http://www.w3.org/2000/svg">' +
      defs(p) + f(p, "url(#" + p + "g)", "url(#" + p + "s)") + "</svg>";
  }
  TROPHY.id = function (name, kind) { return NAME[name] || KIND[kind] || "cup"; };
  TROPHY.group = function (id) {
    if (id.indexOf("league") === 0) return "league";
    if (id.indexOf("cup") === 0) return "cup";
    if (id.indexOf("eu") === 0) return "europe";
    if (id === "wc" || id === "cont") return "intl";
    return "award";
  };
  TROPHY.groupName = function (g) { return GROUP[g] || g; };
  TROPHY.ids = function () { return Object.keys(D).filter(function (k) { return k !== "award" && k !== "cup"; }); };
  window.TROPHY = TROPHY;
})();
