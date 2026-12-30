/* Carga r\u00e1pida de singles para el panel de Empretienda (ALUMINETCG).
   Se abre con el marcador "Carga r\u00e1pida" estando en panel.empretienda.com.
   Busca la carta por n\u00famero / nombre en el \u00edndice de TCGplayer, sube la foto y crea el producto
   (o le suma stock si ya existe) usando la sesi\u00f3n del panel. */
(function () {
  "use strict";
  if (window.__alumineCarga) { window.__alumineCarga.open(); return; }

  var PAGES = "https://aluminetcg.github.io/catalogo/";
  var API = "https://api.empretienda.com";
  var AUTH = "https://auth0.empretienda.com", CID = "Kzsbi2SzTmTYF5tZnKOPN63wYpaDACMV";
  var IMG = function (pid, size) { return "https://tcgplayer-cdn.tcgplayer.com/product/" + pid + "_in_" + size + "x" + size + ".jpg"; };
  var BASICAS = { "": 1, "Common": 1, "Uncommon": 1, "Rare": 1, "C": 1, "U": 1, "R": 1 };
  var ROOTS = { en: /ingl/i, jp: /jap/i, cn: /chin/i, mtg: /mtg|magic/i, mv: /marvel|\bdc\b/i, comic: /c[o\u00f3]mic/i, cdd: /carddass|vintage|japo/i };
  var MAN = { cn: 1, mv: 1, comic: 1, cdd: 1 };          // bases armadas a mano: sin foto ni precio de referencia
  var RZ = ["", "AR", "SAR", "SR", "UR", "CHR", "CSR", "HR", "RR", "RRR", "Holo", "Reverse", "Masterball Reverse", "Pokeball Reverse", "Promo"];
  var CDN = "https://d22fxaf9t8d39k.cloudfront.net/";

  var host = document.createElement("div");
  host.id = "alumine-carga";
  host.style.cssText = "position:fixed;inset:0;z-index:2147483000";
  document.body.appendChild(host);
  var root = host.attachShadow({ mode: "open" });

  if (location.hostname !== "panel.empretienda.com") {
    root.innerHTML = '<div style="position:fixed;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font:16px system-ui"><div style="background:#fff;color:#222;padding:24px;border-radius:14px;max-width:420px">La carga r\u00e1pida funciona dentro del panel de Empretienda. Entr\u00e1 a <b>panel.empretienda.com</b>, inici\u00e1 sesi\u00f3n y toc\u00e1 de nuevo el marcador.<br><br><button style="padding:8px 16px">Cerrar</button></div></div>';
    root.querySelector("button").onclick = function () { host.remove(); };
    return;
  }

  // ------------------------------------------------------------------ estado
  var ls = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem("alumine-carga-" + k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("alumine-carga-" + k, JSON.stringify(v)); } catch (e) {} }
  };
  var S = {
    lang: ls.get("lang", "all"), mult: ls.get("mult", 1), usd: 0,
    idx: {}, cats: [], catMap: ls.get("cats", {}), sel: null, log: [], busy: false, oldImgs: {}
  };

  // ------------------------------------------------------------------ sesi\u00f3n del panel
  var tok = null;
  function b64u(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function rnd() { return b64u(crypto.getRandomValues(new Uint8Array(32))); }
  async function token() {
    if (tok && tok.exp > Date.now() + 5 * 60e3) return tok.at;
    var verifier = rnd(), state = rnd(), nonce = rnd();
    var challenge = b64u(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    var q = new URLSearchParams({ client_id: CID, scope: "openid profile email", redirect_uri: location.origin, audience: "https://www.empretienda.com",
      prompt: "none", response_type: "code", response_mode: "web_message", state: state, nonce: nonce, code_challenge: challenge, code_challenge_method: "S256" });
    var code = await new Promise(function (res, rej) {
      var f = document.createElement("iframe"); f.style.display = "none";
      var to = setTimeout(function () { done(); rej(new Error("El panel no respondi\u00f3. Recarg\u00e1 la p\u00e1gina e intent\u00e1 de nuevo.")); }, 20000);
      function done() { clearTimeout(to); removeEventListener("message", h); f.remove(); }
      function h(e) {
        if (e.origin !== AUTH || !e.data || e.data.type !== "authorization_response") return;
        done(); var r = e.data.response;
        if (r.error) rej(new Error("La sesi\u00f3n del panel venci\u00f3. Volv\u00e9 a iniciar sesi\u00f3n en Empretienda.")); else if (r.state !== state) rej(new Error("Sesi\u00f3n inv\u00e1lida")); else res(r.code);
      }
      addEventListener("message", h); f.src = AUTH + "/authorize?" + q; document.body.appendChild(f);
    });
    var r = await fetch(AUTH + "/oauth/token", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: CID, grant_type: "authorization_code", code: code, code_verifier: verifier, redirect_uri: location.origin }) }).then(function (r) { return r.json(); });
    if (!r.access_token) throw new Error("No pude obtener la sesi\u00f3n del panel.");
    tok = { at: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 };
    return tok.at;
  }
  async function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ Authorization: "Bearer " + (await token()) }, opts.json ? { "Content-Type": "application/json" } : {});
    var r = await fetch(API + path, { method: opts.method || "GET", headers: headers, body: opts.json ? JSON.stringify(opts.json) : opts.body });
    var j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok || (j && j.status && (j.status < 200 || j.status > 299))) throw new Error((j && j.message) || ("Empretienda respondi\u00f3 " + r.status));
    return j ? j.data : null;
  }

  // ------------------------------------------------------------------ utilidades
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[\u2019']/g, "").replace(/[^a-z0-9/ ]+/g, " ").replace(/\s+/g, " ").trim(); }
  function nnum(s) { return String(s || "").toLowerCase().split("/").map(function (p) { p = p.trim(); var m = p.match(/^([a-z]*)0*(\d+)([a-z]*)$/); return m ? m[1] + m[2] + m[3] : p; }).join("/"); }
  function words(s) { return norm(s).split(" ").filter(function (w) { return w && ["and", "the", "pattern", "de", "y"].indexOf(w) < 0; }); }
  function setName(n) { return String(n || "").split(": ").slice(-1)[0]; }
  function cardName(n) { return String(n || "").split(" - ")[0].trim(); }
  function money(n) { return "$" + Math.round(n).toLocaleString("es-AR"); }
  // efecto foil simulado: brillo arco\u00edris + reflejo diagonal sobre la foto de stock (las bases solo tienen escaneos sin brillo)
  async function foilize(blob) {
    // holo como el de las cartas foil: arco\u00edris suave de arriba hacia abajo, manchas difusas y textura fina
    var img = await createImageBitmap(blob), w = img.width, h = img.height;
    var cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    var x = cv.getContext("2d"); x.drawImage(img, 0, 0);
    var L = document.createElement("canvas"); L.width = w; L.height = h;
    var y = L.getContext("2d");
    var g = y.createLinearGradient(w * 0.2, 0, w * 0.8, h);
    [[0, 25], [0.18, 345], [0.36, 315], [0.5, 55], [0.62, 140], [0.78, 185], [0.9, 230], [1, 290]].forEach(function (s) { g.addColorStop(s[0], "hsl(" + s[1] + ",100%,62%)"); });
    y.fillStyle = g; y.fillRect(0, 0, w, h);
    [[0.15, 0.2, 330], [0.8, 0.35, 40], [0.25, 0.7, 170], [0.85, 0.85, 270]].forEach(function (b) {
      var r = y.createRadialGradient(w * b[0], h * b[1], 0, w * b[0], h * b[1], w * 0.55);
      r.addColorStop(0, "hsla(" + b[2] + ",100%,65%,.55)"); r.addColorStop(1, "hsla(" + b[2] + ",100%,65%,0)");
      y.fillStyle = r; y.fillRect(0, 0, w, h);
    });
    var n = y.getImageData(0, 0, w, h), d = n.data;               // textura granulada del foil
    for (var i = 0; i < d.length; i += 4) { var k = (Math.random() - 0.5) * 30; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
    y.putImageData(n, 0, 0);
    x.globalCompositeOperation = "overlay"; x.globalAlpha = 0.55; x.drawImage(L, 0, 0);
    x.globalCompositeOperation = "soft-light"; x.globalAlpha = 0.35; x.drawImage(L, 0, 0);
    x.globalCompositeOperation = "screen"; x.globalAlpha = 0.08; x.drawImage(L, 0, 0);
    return await new Promise(function (res) { cv.toBlob(res, "image/jpeg", 0.92); });
  }
  async function stockBlob(c) { return fetch(IMG(c[0], 1000), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("No pude bajar la foto de la carta"); return r.blob(); }); }
  // Magic: misma carta impresa en espa\u00f1ol, desde la API p\u00fablica de Scryfall (sus im\u00e1genes no se pueden alterar: sin efecto foil)
  async function scryfallEs(c) {
    S.esCache = S.esCache || {};
    if (c[0] in S.esCache) return S.esCache[c[0]];
    var name = mtgName(c[1]).split(" // ")[0].replace(/"/g, ""), cn = String(c[2] || "").replace(/^0+(?=\d)/, "");
    var q = '!"' + name + '" lang:es' + (cn ? " cn:" + cn : "");
    var url = null;
    try {
      var r = await fetch("https://api.scryfall.com/cards/search?unique=prints&include_extras=true&q=" + encodeURIComponent(q), { headers: { Accept: "application/json" } });
      if (r.ok) {
        var d = (await r.json()).data || [], want = norm(setName(setOf(c)));
        var best = d.filter(function (x) { return norm(x.set_name) === want; })[0] || d[0];
        if (best) url = (best.image_uris || (best.card_faces && best.card_faces[0].image_uris) || {}).large || null;
      }
    } catch (e) { url = null; }
    S.esCache[c[0]] = url;
    return url;
  }
  async function foilPreview(c) {
    var on = $("#fx") && $("#fx").checked;
    if (S.own || S.sel !== c) return;
    if ($("#es") && $("#es").checked && S.esCache && S.esCache[c[0]]) { $("#big").src = S.esCache[c[0]]; return; }
    if (!on) { $("#big").src = IMG(c[0], 1000); return; }
    try {
      if (!S.foilBlob || S.foilFor !== c) { S.foilBlob = await foilize(await stockBlob(c)); S.foilFor = c; if (S.foilUrl) URL.revokeObjectURL(S.foilUrl); S.foilUrl = URL.createObjectURL(S.foilBlob); }
      if (S.sel === c && $("#fx").checked && !S.own) $("#big").src = S.foilUrl;
    } catch (e) { $("#fx").checked = false; $("#fotoinfo").textContent = "No pude aplicar el efecto foil: " + e.message; }
  }
  // precio m\u00ednimo: $739 Pok\u00e9mon en ingl\u00e9s, $649 normal, $629 chinas (a mano), $739 foil de Magic, $849 rare/mythic de Magic, $1389 holo o reverse holo de Pok\u00e9mon
  function minimo(c, k, foil) {
    if (c.L !== "mtg") return /holo/i.test(k || "") ? 1389 : c.L === "en" ? 739 : 649;
    var rare = /^(rare|mythic)/i.test(c[4] || "") ? 849 : 649;          // Rare y Mythic de Magic: $849
    return Math.max(rare, foil || /foil/i.test(k || "") ? 739 : 649);
  }
  // Pok\u00e9mon con precio de TCGplayer: + 10% (descuento por transferencia) + 15% (ganancia) = \u00d7 1,265
  var RECARGO_PKM = 1.10 * 1.15;
  function sugerido(usd, min, L) { if (!usd || !S.usd) return 0; var v = usd * S.usd * S.mult * (L === "en" || L === "jp" ? RECARGO_PKM : 1); return Math.max(min || 649, Math.ceil(v / 100) * 100 - 21); }

  // ------------------------------------------------------------------ interfaz
  root.innerHTML = '<style>' +
    ':host{all:initial}*{box-sizing:border-box}[hidden]{display:none!important}' +
    '.wrap{position:fixed;inset:0;background:#f4f2ec;color:#1d2330;font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;flex-direction:column}' +
    '#cnt{display:flex;gap:6px;align-items:center;font-size:12px;margin-left:auto}#cnt b{color:#fdba74}#cnt input{width:92px;padding:5px 7px;border-radius:8px;border:0;font:inherit;font-size:12px}#cnt #cmc{width:46px}#cnt button{font:inherit;font-size:12px;padding:5px 9px;border-radius:8px;border:1px solid #475066;background:#2a3142;color:#fff;cursor:pointer}' +
    '#upd{font:inherit;font-size:12px;padding:6px 10px;border-radius:8px;border:1px solid #475066;background:#2a3142;color:#fff;cursor:pointer}#upd.pend{background:#ea580c;border-color:#ea580c;font-weight:600}#upd:disabled{opacity:.6;cursor:default}' +
    '#invb{font:inherit;font-size:12px;padding:6px 10px;border-radius:8px;border:1px solid #475066;background:#2a3142;color:#fff;cursor:pointer}' +
    '.inv{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:14px}.inv div{background:#fff;border-radius:12px;padding:12px 14px;box-shadow:0 1px 3px rgba(0,0,0,.08)}.inv b{display:block;font-size:22px;color:#c2410c}.inv small{color:#6a7080}' +
    '.invt{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden;margin-bottom:14px;font-size:13px}.invt th{text-align:left;background:#fbf7ef;padding:8px 12px}.invt td{padding:6px 12px;border-top:1px solid #f0ece2}.invt td.r,.invt th.r{text-align:right;white-space:nowrap}' +
    '#cobb{font:inherit;font-size:12px;padding:6px 10px;border-radius:8px;border:1px solid #475066;background:#2a3142;color:#fff;cursor:pointer}' +
    '#cob{flex:1;overflow:auto;padding:16px;max-width:1100px;width:100%;margin:0 auto}' +
    '.cbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px}.cbar input[type=search]{flex:1 1 240px;padding:9px 11px;border:1.5px solid #e3dfd3;border-radius:9px;font:inherit}' +
    '.ctot{font-size:15px}.ctot b{font-size:20px;color:#c2410c}' +
    '.cli{background:#fff;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.08);margin-bottom:8px;overflow:hidden}' +
    '.clh{display:flex;gap:12px;align-items:center;padding:11px 14px;cursor:pointer}.clh:hover{background:#fbf7ef}.clh div{flex:1;min-width:0}.clh small{color:#6a7080}.clh b.m{font-size:16px;white-space:nowrap}' +
    '.cli table{width:100%;border-collapse:collapse;font-size:13px}.cli td{padding:6px 14px;border-top:1px solid #f0ece2}.cli td.r{text-align:right;white-space:nowrap}.cli a{color:#c2410c}' +
    '.clf{display:flex;justify-content:space-between;padding:9px 14px;background:#fbf7ef;font-size:14px}' +
    '.stp{display:flex;align-items:stretch;gap:0}.stp button{width:42px;font-size:20px;font-weight:700;border:1.5px solid #e3dfd3;background:#fbf7ef;cursor:pointer;color:#1d2330}.stp button:first-child{border-radius:9px 0 0 9px}.stp button:last-child{border-radius:0 9px 9px 0}.stp input{width:56px;text-align:center;border-left:0!important;border-right:0!important;border-radius:0!important;font-weight:700;cursor:default}' +
    'header{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 16px;background:#1d2330;color:#fff}' +
    'header b{font-size:16px;margin-right:6px}header b span{color:#fb923c}' +
    'header input,header select{padding:9px 11px;border-radius:9px;border:0;font:inherit;font-size:15px}' +
    '#q{flex:1 1 280px;min-width:0}' +
    'header label{display:flex;gap:6px;align-items:center;font-size:13px;color:#cbd2e0}' +
    '#mult{width:70px}' +
    '.x{margin-left:auto;background:none;border:0;color:#fff;font-size:26px;cursor:pointer;line-height:1;padding:0 6px}' +
    'main{flex:1;display:grid;grid-template-columns:1fr 430px;min-height:0}' +
    '#res{overflow:auto;padding:14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;align-content:start}' +
    '.t{background:#fff;border:2px solid transparent;border-radius:12px;padding:8px;cursor:pointer;display:flex;flex-direction:column;gap:4px;box-shadow:0 1px 3px rgba(0,0,0,.08)}' +
    '.t:hover{border-color:#fb923c}.t.on{border-color:#c2410c}' +
    '.t img{width:100%;aspect-ratio:1;object-fit:contain;background:#f4f2ec;border-radius:8px}' +
    '.refw{position:relative}.refw img{opacity:.5;filter:grayscale(.3)}.refw span{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:#1d2330cc;color:#fff;font-size:10px;padding:2px 6px;border-radius:6px;white-space:nowrap}' +
    '.refs{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 8px}.refs img{width:84px;border-radius:6px;cursor:zoom-in;opacity:.85}.refs img.zoom{width:100%;opacity:1;cursor:zoom-out}' +
    '.ph{width:100%;aspect-ratio:1;background:#f4f2ec;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:44px;color:#c9c3b3}' +
    '.nof{border:2px dashed #e3dfd3;border-radius:12px;padding:26px 14px;text-align:center;color:#6a7080;font-size:13px}' +
    '.lg{display:inline-block;font-size:10px;font-weight:800;background:#1d2330;color:#fff;border-radius:5px;padding:1px 5px;vertical-align:1px}' +
    '.esn{display:block;color:#7a5a20;font-style:italic}' +
    '.stk{display:inline-block;margin-top:2px;font-size:11px;font-weight:700;background:#e3f4e6;color:#1d7a36;border-radius:6px;padding:2px 7px}.stk.cero{background:#f0f0f2;color:#8a8f9c}' +
    '.t b{font-size:13px;line-height:1.2}.t small{color:#6a7080;font-size:12px;line-height:1.25}' +
    '.msg{grid-column:1/-1;color:#6a7080;padding:30px;text-align:center}' +
    'aside{background:#fff;border-left:1px solid #e3dfd3;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px}' +
    'aside img.big{width:100%;max-height:340px;object-fit:contain}' +
    '.foto{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12px;color:#6a7080}' +
    '.foto label.sec{display:inline-block;font-size:13px;color:#c2410c;flex-direction:row}' +
    '.drop{outline:3px dashed #c2410c;outline-offset:-6px}' +
    '.xs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}.xs #xs{display:contents}.xi{position:relative;display:inline-block}' +
    '.xi img{width:46px;height:64px;object-fit:cover;border-radius:5px;border:1px solid #ddd;display:block}' +
    '.xi button{position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;border:0;background:#1d2330;color:#fff;font-size:12px;line-height:18px;padding:0;cursor:pointer}' +
    '.xs small{color:#6a7080;font-size:12px}.mas{font-size:13px}' +
    '.xi[draggable=true]{cursor:grab}.xi.arr{opacity:.35}.xi.sob img{outline:2px solid #c2410c;outline-offset:1px}' +
    '.xi .por{position:absolute;left:0;right:0;bottom:0;background:#c2410c;color:#fff;font-size:9px;font-weight:700;text-align:center;border-radius:0 0 5px 5px;line-height:13px}' +
    'aside label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#6a7080;font-weight:600}' +
    'aside input,aside select{padding:9px 10px;border:1.5px solid #e3dfd3;border-radius:9px;font:inherit;font-size:15px;color:#1d2330;width:100%}' +
    '.row{display:flex;gap:10px}.row>*{flex:1;min-width:0}' +
    '.go{background:#c2410c;color:#fff;border:0;border-radius:10px;padding:12px;font:inherit;font-weight:800;font-size:16px;cursor:pointer}' +
    '.go:disabled{opacity:.5;cursor:default}' +
    '.sec{background:#fff;border:1.5px solid #c2410c;color:#c2410c;border-radius:9px;padding:7px 10px;font:inherit;font-weight:700;cursor:pointer}' +
    '.ex{border:1px solid #e3dfd3;border-radius:10px;padding:8px;display:flex;gap:8px;align-items:center}' +
    '.ex div{flex:1;min-width:0;font-size:13px}.ex small{color:#6a7080}' +
    '.hint{font-size:12px;color:#6a7080}' +
    '.ok{background:#dcfce7;color:#14532d;border-radius:10px;padding:10px;font-size:13px}' +
    '.err{background:#fee2e2;color:#7f1d1d;border-radius:10px;padding:10px;font-size:13px}' +
    '.log{font-size:12px;color:#6a7080;border-top:1px solid #e3dfd3;padding-top:10px}.log a{color:#c2410c}' +
    '@media (max-width:900px){main{grid-template-columns:1fr}aside{border-left:0;border-top:1px solid #e3dfd3;max-height:60vh}}' +
    '</style>' +
    '<div class="wrap" id="wrap"><header>' +
    '<b>ALUMINE<span>TCG</span> \u00b7 carga r\u00e1pida</b>' +
    '<select id="lang"><option value="all">Pok\u00e9mon Ingl\u00e9s + Japon\u00e9s + Chino</option><option value="en">Pok\u00e9mon Ingl\u00e9s</option><option value="jp">Pok\u00e9mon Japon\u00e9s</option><option value="cn">Pok\u00e9mon Chino (a mano)</option><option value="mtg">Magic</option><option value="mv">Marvel y DC vintage (a mano)</option><option value="comic">C\u00f3mics en ingl\u00e9s (Metron)</option><option value="cdd">Pok\u00e9mon Carddass / Topsun / Topps (a mano)</option></select>' +
    '<input id="q" type="search" placeholder="N\u00famero y/o nombre: 143/128, kommo-o 143, charizard 151\u2026" autocomplete="off">' +
    '<label>Precio = TCG \u00d7 d\u00f3lar \u00d7 <input id="mult" type="number" step="0.05" min="0.1"></label>' +
    '<label id="dolar"></label>' +
    '<span id="cnt"></span><button id="invb" class="cobb2" title="Cu\u00e1nto vale todo el stock de la tienda">\ud83d\udcca Stock en $</button><button id="cobb" title="Cobros pendientes agrupados por cliente">\ud83d\udcb0 Cobros / Env\u00edos</button><button id="upd" title="Manda las \u00faltimas 100 publicaciones al buscador de la tienda">\u27f3 Actualizar cat\u00e1logo</button><button class="x" title="Cerrar">\u00d7</button></header>' +
    '<div id="cob" hidden></div><main id="main"><section id="res"><div class="msg">Cargando\u2026</div></section>' +
    '<aside id="det"><div class="hint">Busc\u00e1 una carta y tocala para cargarla.</div></aside></main></div>';
  var $ = function (s) { return root.querySelector(s); };
  $("#lang").value = S.lang; $("#mult").value = S.mult;
  $(".x").onclick = function () { host.hidden = true; };

  // ------------------------------------------------------------------ datos
  async function loadIndex(lang, quiet) {
    if (S.idx[lang]) return S.idx[lang];
    if (lang === "comic" || lang === "cdd") return (S.idx[lang] = { sets: [], cards: [] });      // c\u00f3mics: Metron en vivo; Carddass: a mano      // los c\u00f3mics se buscan en vivo en Metron
    if (!quiet) $("#res").innerHTML = '<div class="msg">Cargando la base de cartas\u2026</div>';
    var d = await fetch(PAGES + "data/singles/" + lang + ".json?t=" + Math.floor(Date.now() / 36e5)).then(function (r) { if (!r.ok && MAN[lang]) return { sets: [], cards: [] }; if (!r.ok) throw new Error("No encontr\u00e9 la base de cartas (" + r.status + ")"); return r.json(); });
    // japonesas viejas sin n\u00famero de carta: traen el "No.005" de la Pok\u00e9dex, que se busca como n\u00famero
    d.cards.forEach(function (c) { c.L = lang; c.dex = /^No\.\d+$/.test(c[2] || ""); c.n = nnum(c.dex ? c[2].slice(3) : c[2]); c.w = norm(cardName(c[1])); c.s = norm(d.sets[c[3]][0] + " " + (d.sets[c[3]][2] || "")); });   // incluye la sigla del set (cmm, mh3, sv3pt5...)
    if (lang === "mtg") {      // nombres en español (MTGJSON): "rayo" encuentra Lightning Bolt
      var ES = await fetch(PAGES + "data/singles/mtg_es.json?t=" + Math.floor(Date.now() / 36e5)).then(function (r) { return r.ok ? r.json() : {}; })["catch"](function () { return {}; });
      d.cards.forEach(function (c) {
        var en = mtgName(c[1]), es = ES[en] || (en.indexOf(" // ") > 0 ? en.split(" // ").map(function (x) { return ES[x] || x; }).join(" // ") : "");
        if (es && es !== en) { c.es = es; c.w += " " + norm(es); }
      });
    }
    S.idx[lang] = d; return d;
  }
  function flatCats(list, path, out) {
    (list || []).forEach(function (c) {
      var p = path.concat(c.c_nombre);
      out.push({ id: c.idCategorias, name: c.c_nombre, path: p.join(" \u203a "), root: p[0], leaf: !(c.subcategorias && c.subcategorias.length) });
      flatCats(c.subcategorias, p, out);
    });
    return out;
  }
  function langs() { return S.lang === "all" ? ["en", "jp", "cn"] : S.lang === "cn" ? ["en", "cn"] : [S.lang]; }
  // Magic: "Nombre (Borderless)" de TCGplayer -> nombre y variante por separado
  function lsGet(k, d) { try { var v = localStorage.getItem("alumine-carga-" + k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem("alumine-carga-" + k, v); } catch (e) {} }
  function mtgName(n) { return cardName(n).replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim(); }
  function mtgVar(n) { return (cardName(n).match(/\(([^)]*)\)/g) || []).map(function (v) { return v.slice(1, -1); }).filter(function (v) { return !/^\d+[a-z]?$/i.test(v.trim()); }).join(" "); }   // "(0268)" es el n\u00famero, no una variante
  function searchLangs() { return S.lang === "all" ? ["en", "jp", "cn"] : [S.lang]; }
  async function loadAll() { for (var i = 0, l = langs(); i < l.length; i++) await loadIndex(l[i]); }
  function setOf(c) { return S.idx[c.L].sets[c[3]][0]; }
  // sets con el nombre de la serie adelante ("Scarlet & Violet 151"): la categor\u00eda de la serie sola ("Scarlet and Violet") no les corresponde
  var SERIES = ["scarlet violet", "sword shield", "sun moon", "black white", "diamond pearl", "heartgold soulsilver", "mega evolution", "x y"];
  function soloSerie(setFull, catName) {
    var tw = words(setName(setFull)), cw = words(catName), j = tw.join(" ");
    var ser = SERIES.filter(function (x) { return j.indexOf(x + " ") === 0; })[0]; if (!ser) return false;
    var resto = tw.slice(ser.split(" ").length).filter(function (w) { return ["base", "set", "promo", "promos", "card", "cards"].indexOf(w) < 0; });
    return resto.length > 0 && !resto.some(function (w) { return cw.indexOf(w) >= 0; });
  }
  function guessCat(setFull, L) {
    var rec = S.catMap[L + "|" + setFull] || S.catMap[setFull], adiv = adivinarCat(setFull, L);
    if (rec && adiv && rec !== adiv) {
      // lo recordado se descarta si la categor\u00eda tiene palabras que el set no tiene ("Prismatic Evolutions" para "XY - Evolutions")
      // y la adivinada no: as\u00ed un error de una vez no queda pegado para siempre
      var tw = words(setName(setFull)), sobra = function (id) { var c = S.cats.filter(function (x) { return x.id == id; })[0]; return !c || words(c.name).some(function (w) { return tw.indexOf(w) < 0 && !/\d/.test(w); }); };
      if (sobra(rec) && !sobra(adiv)) return adiv;
      var nom = function (id) { var c = S.cats.filter(function (x) { return x.id == id; })[0]; return c ? c.name : ""; };
      if (/promo/i.test(setFull) && !/promo/i.test(nom(rec)) && /promo/i.test(nom(adiv))) return adiv;     // promo guardada en el set base
      if (soloSerie(setFull, nom(rec)) && !soloSerie(setFull, nom(adiv))) return adiv;                      // "151" guardada como "Scarlet and Violet"
    }
    return rec || adiv;
  }
  function adivinarCat(setFull, L) {
    var raiz = function (ws) { return ws.map(function (w) { return w.length > 3 ? w.replace(/s$/, "") : w; }); };     // "promos" = "promo"
    var target = raiz(words(setName(setFull))), esPromo = /promo/i.test(setFull), code = (String(setFull).match(/^([A-Za-z0-9.]+):/) || [])[1];
    var best = null, bestScore = 0;
    S.cats.forEach(function (c) {
      if (!c.leaf || !ROOTS[L].test(c.root)) return;
      var cw = raiz(words(c.name)), inter = target.filter(function (w) { return cw.indexOf(w) >= 0; }).length;
      var score = inter / Math.max(target.length, cw.length, 1);
      // desempate: "Evolutions" le gana a "Prismatic Evolutions" para "XY - Evolutions" (la categoría no tiene palabras de más)
      if (inter && inter === cw.length) score += 0.25;
      if (code && norm(c.name).split(" ").indexOf(norm(code)) >= 0) score += 0.5;
      // promos: van a la categor\u00eda de promos, nunca al set base ("SWSH: Sword & Shield Promo Cards" no es "Sword & Shield")
      if (esPromo) score += /promo/i.test(c.name) ? 0.6 : -0.6;
      if (soloSerie(setFull, c.name)) score -= 0.6;
      if (score > bestScore) { bestScore = score; best = c.id; }
    });
    return bestScore >= 0.5 ? best : "";
  }

  // ------------------------------------------------------------------ b\u00fasqueda
  // chino: no hay base de cartas; se arma la carta con el nombre (en ingl\u00e9s) y el n\u00famero que escrib\u00eds
  function nameList() {
    if (S.names || !S.idx.en) return S.names || [];
    var cnt = {};
    S.idx.en.cards.forEach(function (c) { var n = cardName(c[1]).replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim(); if (n) cnt[n] = (cnt[n] || 0) + 1; });
    S.names = Object.keys(cnt).map(function (n) { return { n: n, w: norm(n), k: cnt[n] }; });
    return S.names;
  }
  // cartas gradeadas (solo por la categor\u00eda Gradeadas): son \u00fanicas, no se les suma stock, no se republican ni se usan sus fotos
  function esGradeada(p) {
    var ids = {};
    S.cats.forEach(function (c) { if (/gradead/i.test(c.path)) ids[c.id] = 1; });
    var cs = [p.idCategorias].concat(p.categorias_secundarias || [], (p.categorias || []).map(function (x) { return x && (x.idCategorias || x); }));
    return cs.some(function (x) { return ids[x]; }) || (STK && (STK._grad || []).indexOf(p.idProductos) >= 0);
  }
  function cnKey(c) { var t = String(c[2]).split("/")[1]; return "cn|" + (t ? "/" + nnum(t) : "promo"); }
  // chino solo con n\u00famero: busca ese n\u00famero en la tienda y muestra lo que ya ten\u00e9s cargado
  async function storeByNum(num) {
    var q0 = $("#q").value;
    $("#res").innerHTML = '<div class="msg">Buscando ' + esc(num) + ' en tu tienda\u2026</div>';
    var list = [];
    try { list = await api("/producto?search=" + encodeURIComponent(num) + "&limit=60") || []; }
    catch (e) { if ($("#q").value === q0) $("#res").innerHTML = '<div class="msg err">' + esc(e.message) + "</div>"; return; }
    if ($("#q").value !== q0 || S.lang !== "cn") return;
    var nn = nnum(num);
    list = list.filter(function (p) { return !esGradeada(p) && norm(p.p_nombre).split(" ").some(function (w) { return nn.indexOf("/") > 0 ? nnum(w) === nn : nnum(w).split("/")[0] === nn; }); });
    S.cnRes = list.map(function (p, i) {
      var t = String(p.p_nombre), k = norm(t).split(" "), pos = t.split(/\s+/).findIndex(function (w) { return nnum(norm(w)) === nnum(norm(num)) || nnum(norm(w)).split("/")[0] === nn; });
      var before = t.split(/\s+/).slice(0, Math.max(pos, 1)), rz = "";
      for (var j = RZ.length - 1; j > 0; j--) { var rw = RZ[j].split(" "); if (before.slice(-rw.length).join(" ").toLowerCase() === RZ[j].toLowerCase()) { rz = RZ[j]; before = before.slice(0, -rw.length); break; } }
      var name = before.join(" ").replace(/\b(special illustration rare|illustration rare)$/i, "").trim() || before.join(" ");
      var c = ["cn" + i, name, (t.split(/\s+/)[pos] || num), 0, rz, {}]; c.L = "cn"; c.img = ((p.imagenes || [])[0] || {}).i_link; c.full = t; return c;
    });
    $("#res").innerHTML = (S.cnRes.length ? '<div class="msg" style="padding:8px 0 0;text-align:left">Ya en tu tienda con el n\u00famero ' + esc(num) + ":</div>" + S.cnRes.map(function (c, i) {
      return '<div class="t" data-i="' + i + '" data-l="cn">' + (c.img ? '<img loading="lazy" src="' + CDN + c.img + '" alt="">' : '<div class="ph">\u4e2d</div>') + "<b>" + esc(c.full) + "</b></div>";
    }).join("") : '<div class="msg">No ten\u00e9s nada con el n\u00famero <b>' + esc(num) + "</b> en tu tienda.</div>") +
      '<div class="t" data-i="' + S.cnRes.length + '" data-l="cn"><div class="ph">+</div><b>Cargar nueva con el ' + esc(num) + "</b><small>El nombre lo escrib\u00eds despu\u00e9s</small></div>";
    var ab = num.split("/").map(function (p) { return +((p.match(/\d+/) || [0])[0]); });
    var nc = ["cnN", "", num, 0, ab.length === 2 && ab[1] && ab[0] > ab[1] ? "AR" : "", {}]; nc.L = "cn"; S.cnRes.push(nc);
  }
  function searchCn(quiet) {
    var raw = $("#q").value, toks = norm(raw).split(" ").filter(Boolean);
    var names = toks.filter(function (t) { return !/\d/.test(t); });
    var num = (raw.split(/\s+/).filter(function (t) { return /\d/.test(t); })[0] || "").replace(/[^A-Za-z0-9\/]/g, "").toUpperCase();
    S.cnRes = [];
    if (!names.length && num && !quiet) return storeByNum(num);
    if (!names.length || !num) { if (quiet) return ""; $("#res").innerHTML = '<div class="msg">Chino: escrib\u00ed el nombre en ingl\u00e9s y el n\u00famero, por ejemplo <b>zeraora 210/208</b>. No hay foto ni precio de referencia: la foto es opcional y el precio lo pon\u00e9s vos.</div>'; return; }
    var typed = names.join(" ");
    var found = nameList().filter(function (x) { var ws = x.w.split(" "); return names.every(function (t) { return ws.some(function (w) { return w.indexOf(t) === 0; }); }); });
    found.sort(function (a, b) { return (b.w === typed) - (a.w === typed) || (b.w.indexOf(typed) === 0) - (a.w.indexOf(typed) === 0) || b.k - a.k || a.n.length - b.n.length; });
    var opts = found.slice(0, 30).map(function (x) { return x.n; });
    if (!found.some(function (x) { return x.w === typed; })) opts.push(typed.replace(/\b[a-z]/g, function (m) { return m.toUpperCase(); }));
    var ab = num.split("/").map(function (p) { return +((p.match(/\d+/) || [0])[0]); });
    var rz = ab.length === 2 && ab[1] && ab[0] > ab[1] ? "AR" : "";
    S.cnRes = opts.map(function (n, i) { var c = ["cn" + i, n, num, 0, rz, {}]; c.L = "cn"; return c; });
    var html = S.cnRes.map(function (c, i) {
      return '<div class="t" data-i="' + i + '" data-l="cn"><div class="ph">\u4e2d</div><b><span class="lg">CHI</span> ' + esc(c[1]) + "</b><small>" + esc(num) + (i === S.cnRes.length - 1 && !found.some(function (x) { return x.w === typed; }) ? " \u00b7 tal cual lo escribiste" : "") + "</small></div>";
    }).join("");
    if (quiet) return html;
    $("#res").innerHTML = html;
  }
  // ---- stock de la tienda en la vista rápida (índice que arma el catálogo cada 6 h; se corrige en vivo al abrir una carta)
  var STK = null, STKlive = {};
  function cargarStock() {
    if (STK) return;
    STK = {};
    fetch(PAGES + "data/singles/stock.json?t=" + Math.floor(Date.now() / 36e5)).then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (d) { STK = d || {}; pintarStock(); })["catch"](function () {});
  }
  function stockDe(c) {
    if (STKlive[c[0]]) return STKlive[c[0]];
    var idx = STK && STK[c.L]; if (!idx) return null;
    var nm = norm(cardName(c[1]).replace(/\(.*?\)/g, "")); if (!nm) return null;
    var pn = promoNum(c);       // promos: la tienda puede tenerlas como "036" o como "MEP036"
    var hits = (idx[c.dex ? "" : nnum(c[2])] || []).concat(pn !== String(c[2] || "") ? idx[nnum(pn)] || [] : []).filter(function (x) {
      if (c.dex && (" " + x[0] + " ").indexOf(" no " + c[2].slice(3) + " ") < 0 && x[0].indexOf(norm(setName(setOf(c)))) < 0) return false;    // japonesa vieja: mismo No. o mismo set
      return (" " + x[0] + " ").indexOf(" " + nm + " ") >= 0 && (c.L !== "mv" || x[0].indexOf(norm(setName(setOf(c))).split(" ").slice(-2).join(" ")) >= 0);
    });
    if (!hits.length && c.L === "mtg") {      // publicaciones viejas de Magic sin número
      var dig = (String(c[2]).match(/\d+/) || [""])[0].replace(/^0+/, "");
      hits = (idx[""] || []).filter(function (x) {
        if (!(x[0] === nm || x[0].indexOf(nm + " ") === 0)) return false;
        var sig = (x[0].slice(nm.length).trim().split(" ")[0] || "").replace(/^0+(?=\d)/, "");
        return !/^\d+[a-z]?$/.test(sig) || sig === dig;
      });
    }
    return hits.length ? { n: hits.reduce(function (s, x) { return s + x[1]; }, 0), t: hits.map(function (x) { return x[0] + ": " + x[1]; }).join("\n") } : null;
  }
  function badge(c) {
    var s = stockDe(c);
    if (!s || s.none) return "";
    return '<span class="stk' + (s.n > 0 ? "" : " cero") + '" title="' + esc(s.t) + '">' + (s.n > 0 ? "\ud83d\udce6 " + s.n + " en stock" : "Sin stock") + "</span>";
  }
  function pintarStock() {
    (S.tiles || []).forEach(function (c) {
      var el = $("#res").querySelector('[data-pid="' + (window.CSS && CSS.escape ? CSS.escape(c[0]) : c[0]) + '"] .stkbox');
      if (el) el.innerHTML = badge(c);
    });
  }
  function search() {
    if (S.lang === "comic") return searchComic();
    if (S.lang === "cdd") return searchCdd();
    if (searchLangs().indexOf("cn") >= 0 && !S.idx.jp && !S.refCargando) {     // para las fotos de referencia de las chinas
      S.refCargando = 1;
      loadIndex("jp", true).then(function () { return loadIndex("en", true); }).then(function () { S.refIdx = null; search(); })["catch"](function () {});
    }
    var L = searchLangs().filter(function (l) { return S.idx[l]; }); if (!L.length) return;
    // "no.048" (pegado, como viene en la carta): solo las japonesas viejas con ese n\u00famero de Pok\u00e9dex
    var qv = $("#q").value, mDex = qv.match(/(?:^|\s)no\.0*(\d{1,4})(?=\s|$)/i), dexN = mDex ? mDex[1] : "";
    if (dexN) { qv = qv.replace(mDex[0], " "); L = L.filter(function (l) { return l === "jp"; }); if (!L.length) { $("#res").innerHTML = '<div class="msg">El n\u00famero de Pok\u00e9dex (No.048) es de las japonesas viejas: eleg\u00ed Pok\u00e9mon Japon\u00e9s o Ingl\u00e9s + Japon\u00e9s + Chino.</div>'; return; } }
    var toks = norm(qv).split(" ").filter(Boolean);
    // "japanese", "ingles", "chino"… en la b\u00fasqueda: filtran el idioma en vez de buscarse como palabra
    var IDI = { japanese: "jp", japones: "jp", japonesa: "jp", jap: "jp", jp: "jp", japan: "jp", english: "en", ingles: "en", ing: "en", chinese: "cn", chino: "cn", china: "cn", chi: "cn" };
    var soloL = toks.map(function (t) { return IDI[t]; }).filter(Boolean);
    if (soloL.length && L.length > 1) {
      var L2 = L.filter(function (l) { return soloL.indexOf(l) >= 0; });
      if (L2.length) { L = L2; toks = toks.filter(function (t) { return !IDI[t]; }); }
    }
    if (!toks.length && !dexN) { $("#res").innerHTML = '<div class="msg">Escrib\u00ed el n\u00famero de la carta (por ejemplo 143/128) o parte del nombre.</div>'; return; }
    if (toks.some(function (t) { return /\d/.test(t); })) toks = toks.filter(function (t) { return !/^(no|nro|n|num)$/.test(t); });     // "no.048", "nro 48"
    toks = toks.map(function (t) { var m = t.match(/^(?:no|nro)(\d+)$/); return m ? m[1] : t; });                                          // "no048"
    var nums = toks.filter(function (t) { return /\d/.test(t); }), names = toks.filter(function (t) { return !/\d/.test(t); });
    var out = [], parciales = [];
    // si las palabras son el nombre de un set (sin n\u00famero), se muestra el set entero ordenado por n\u00famero
    var setsOk = {}, modoSet = false;
    if (names.length && !nums.length && !dexN) L.forEach(function (l) {
      var d = S.idx[l]; setsOk[l] = {};
      d.sets.forEach(function (st, si) { var sn = norm(st[0] + " " + (st[2] || "")); if (names.every(function (w) { return sn.indexOf(w) >= 0; })) { setsOk[l][si] = 1; modoSet = true; } });
    });
    for (var li = 0; li < L.length; li++) {
    var d = S.idx[L[li]], lim = out.length + 80;
    for (var i = 0; i < d.cards.length && out.length < lim; i++) {
      var c = d.cards[i], ok = !dexN || (c.dex && c.n === dexN), parcial = false;
      for (var a = 0; a < nums.length && ok; a++) {
        var t = nnum(nums[a]);
        if (t.indexOf("/") >= 0) {       // 133/19 también encuentra 133/192, 133/198… (el número completo va primero)
          ok = c.n.indexOf(t) === 0;
          if (ok && c.n !== t) parcial = true;
        } else ok = c.n.split("/")[0] === t || c.s.split(" ").indexOf(nums[a]) >= 0 || c.w.split(" ").indexOf(nums[a]) >= 0;
      }
      for (var b = 0; b < names.length && ok; b++) ok = c.w.indexOf(names[b]) >= 0 || c.s.indexOf(names[b]) >= 0;
      if (ok && !(modoSet && setsOk[c.L][c[3]])) (parcial ? parciales : out).push(c);
    }
    }
    var delSet = [];
    if (modoSet) L.forEach(function (l) { S.idx[l].cards.forEach(function (c) { if (setsOk[l][c[3]] && delSet.length < 2000) delSet.push(c); }); });
    if (modoSet) {     // primero el set entero (por set y n\u00famero), despu\u00e9s las cartas de otros sets que coinciden por nombre
      var nro = function (c) { return parseInt(c.n, 10) || 0; };
      delSet.sort(function (a, b) { return (a.L < b.L ? -1 : a.L > b.L ? 1 : 0) || a[3] - b[3] || nro(a) - nro(b) || (a.n < b.n ? -1 : a.n > b.n ? 1 : 0); });
      out = delSet.concat(out);
    }
    out = out.concat(parciales.slice(0, 120));
    if (S.lang === "cn" && !out.length) return searchCn();
    if (S.lang === "mv" && !out.length) { $("#res").innerHTML = '<div class="msg">No est\u00e1 en la base de Marvel y DC. Si es de un set que todav\u00eda no cargamos, pasame la lista del set.</div>'; return; }
    var cnHtml = !dexN && (S.lang === "all" || S.lang === "cn") ? searchCn(true) || "" : "";
    if (cnHtml) cnHtml = '<div class="msg" style="padding:8px 0 0;text-align:left">Chino a mano (si no est\u00e1 en la base):</div>' + cnHtml;
    cargarStock();
    S.tiles = out;
    $("#res").innerHTML = out.length || cnHtml ? out.map(function (c) {
      var p = bestPrice(c[5]);
      return '<div class="t' + (S.sel === c ? " on" : "") + '" data-pid="' + esc(c[0]) + '" data-l="' + c.L + '">' + (MAN[c.L] ? (c[6] ? '<img loading="lazy" src="' + esc(c[6]) + '" alt="">' : (c.L === "cn" && refThumb(c)) || '<div class="ph">' + (c.L === "cn" ? "\u4e2d" : "\u2605") + '</div>') : '<img loading="lazy" src="' + IMG(c[0], 200) + '" alt="">') +
        '<b>' + (L.length > 1 || MAN[c.L] ? '<span class="lg">' + (c.L === "jp" ? "JAP" : c.L === "cn" ? "CHI" : c.L === "mtg" ? "MTG" : c.L === "mv" ? "M/DC" : "ING") + "</span> " : "") + esc(cardName(c[1])) + '</b><small>' + esc(c[2]) + " \u00b7 " + esc(setName(setOf(c))) + "</small>" +
        (c.es ? '<small class="esn">' + esc(c.es) + "</small>" : "") + "<small>" + esc(c[4] || "") + (p ? " \u00b7 US$" + p[1] : "") + '</small><span class="stkbox">' + badge(c) + "</span></div>";
    }).join("") + cnHtml : '<div class="msg">No encontr\u00e9 cartas con eso. Prob\u00e1 solo con el n\u00famero (143/128) o con otra parte del nombre.</div>';
  }
  // ------------------------------------------------------------------ c\u00f3mics (Metron, a trav\u00e9s de tu puente de Cloudflare)
  // Metron da la ficha (serie, n\u00famero, fecha, editorial, variantes). La tapa es solo de referencia: no se sube a la tienda.
  var comT, comSeq = 0;
  function comCfg() {
    var u = String(lsGet("comic-url", "") || "").trim().replace(/\/+$/, "");
    if (u && !/^https?:\/\//i.test(u)) u = "https://" + u;          // si se peg\u00f3 sin https://, no tiene que ir contra el propio panel
    return { u: u, k: String(lsGet("comic-clave", "") || "").trim() };
  }
  function comicSetup(msg) {
    var c = comCfg();
    $("#res").innerHTML = '<div class="msg" style="text-align:left;max-width:520px;margin:0 auto">' + (msg ? '<div class="err">' + esc(msg) + "</div><br>" : "") +
      "<b>Conectar con Metron</b><br>Peg\u00e1 la direcci\u00f3n de tu puente de Cloudflare y la clave que inventaste. Quedan guardadas en esta compu.<br><br>" +
      '<input id="cwu" placeholder="https://\u2026.workers.dev" style="width:100%;padding:9px;margin-bottom:8px;font:inherit">' +
      '<input id="cwk" type="password" placeholder="Clave" style="width:100%;padding:9px;margin-bottom:8px;font:inherit">' +
      '<button class="go" id="cws" style="width:100%">Guardar</button></div>';
    $("#cwu").value = c.u; $("#cwk").value = c.k;
    $("#cws").onclick = function () { lsSet("comic-url", $("#cwu").value.trim()); lsSet("comic-clave", $("#cwk").value.trim()); search(); };
  }
  function metron(path) {
    var c = comCfg();
    return fetch(c.u + "/api/" + path, { headers: { "X-Clave": c.k } }).then(function (r) {
      if (r.status === 401) { var e = new Error("El puente no acept\u00f3 la clave, o los datos de tu cuenta de Metron en Cloudflare no son correctos."); e.cfg = 1; throw e; }
      if (r.status === 429) throw new Error("Metron pide esperar un poco (acepta 20 b\u00fasquedas por minuto). Prob\u00e1 de nuevo en unos segundos.");
      if (!r.ok) throw new Error("Metron respondi\u00f3 " + r.status);
      return r.text().then(function (t) {
        try { return JSON.parse(t); } catch (e) { var er = new Error("La direcci\u00f3n no responde como el puente (\u00bfest\u00e1 bien copiada?)."); er.cfg = 1; throw er; }
      });
    }, function () { var e = new Error("No pude conectar con el puente. Revis\u00e1 la direcci\u00f3n."); e.cfg = 1; throw e; });
  }
  function searchComic() {
    var cfg = comCfg();
    if (!cfg.u || !cfg.k) return comicSetup();
    var raw = $("#q").value.replace(/#/g, " ").replace(/\s+/g, " ").trim();
    clearTimeout(comT);
    if (!raw) { $("#res").innerHTML = '<div class="msg">Escrib\u00ed la serie y el n\u00famero: amazing spider-man 300, x-men 1 1991, batman 423\u2026<br><small>Datos de <a href="https://metron.cloud" target="_blank" rel="noopener">Metron</a> (CC BY-SA 4.0). <a href="#" id="cwcfg">Cambiar puente o clave</a></small></div>'; $("#cwcfg").onclick = function (e) { e.preventDefault(); comicSetup(); }; return; }
    comT = setTimeout(function () { buscarComic(raw); }, 450);
  }
  async function buscarComic(raw, serieId) {
    if (serieId) {        // eligi\u00f3 una serie de la lista
      var sq = ++comSeq;
      $("#res").innerHTML = '<div class="msg">Buscando en Metron\u2026</div>';
      try { var ds = await metron("issue/?series_id=" + serieId + (S.comNum ? "&number=" + encodeURIComponent(S.comNum) : "")); if (sq === comSeq) pintarComics(ds, ""); }
      catch (e) { if (sq === comSeq) $("#res").innerHTML = '<div class="msg err">' + esc(e.message) + "</div>"; }
      return;
    }
    var seq = ++comSeq, toks = raw.split(" "), year = "", num = "", serie = [];
    var esNum = function (t) { return /^\d+(\.\d+)?[a-z]?$/i.test(t) || /^-?\d+$/.test(t); };
    var nums = toks.filter(esNum);
    toks.forEach(function (t, i) {
      var y = t.replace(/[()]/g, "");
      if (i > 0 && /^(19[3-9]\d|20[0-3]\d)$/.test(y) && (nums.length > 1 || /\(/.test(t))) { year = y; return; }
      serie.push(t);
    });
    for (var i = serie.length - 1; i > 0; i--) if (esNum(serie[i])) { num = serie.splice(i, 1)[0]; break; }
    serie = serie.join(" ");
    S.comQ = { serie: serie.replace(/\b[a-z]/g, function (m) { return m.toUpperCase(); }), num: num, year: year };
    if (!serie) { $("#res").innerHTML = '<div class="msg">Falta el nombre de la serie.</div>'; return; }
    $("#res").innerHTML = '<div class="msg">Buscando en Metron\u2026</div>';
    var q = "series_name=" + encodeURIComponent(serie) + (num ? "&number=" + encodeURIComponent(num) : "");
    try {
      var d = await metron("issue/?" + q + (year ? "&cover_year=" + year : ""));
      if (year && !(d.results || []).length) d = await metron("issue/?" + q + "&series_year_began=" + year);    // o es el a\u00f1o en que empez\u00f3 la serie
      if (!(d.results || []).length) {     // "x-men the manga" no encuentra "X-Men: The Manga": buscar la serie por su palabra m\u00e1s rara y comparar palabra por palabra
        var pal = norm(serie).split(" ").filter(function (w) { return w && ["the", "of", "and", "a", "an", "vol", "volume"].indexOf(w) < 0; });
        var clave = pal.slice().sort(function (a, b) { return b.length - a.length; })[0];
        if (clave) {
          var ss = await metron("series/?name=" + encodeURIComponent(clave));
          var junta = function (t) { return norm(t).replace(/ /g, ""); };
          var snom = function (x) { return x.series || x.display_name || x.name || ""; };
          var cand = (ss.results || []).filter(function (x) { var t = junta(snom(x)); return pal.every(function (w) { return t.indexOf(w.replace(/ /g, "")) >= 0; }); }).slice(0, 4);
          if (!cand.length) {          // ninguna coincide entera: mostrar las series que tienen esa palabra para elegir a mano
            if (seq !== comSeq) return;
            S.comSer = (ss.results || []).slice(0, 40); S.comNum = num;
            $("#res").innerHTML = S.comSer.length ? '<div class="msg" style="padding:8px 0 0;text-align:left">No hay una serie que coincida exacto. Series de Metron con \u201c' + esc(clave) + '\u201d (toc\u00e1 la que es):</div>' +
              S.comSer.map(function (x, i) { return '<div class="t" data-l="cser" data-i="' + i + '"><div class="ph">\u2605</div><b>' + esc(snom(x)) + "</b><small>" + esc([x.year_began, x.issue_count && x.issue_count + " n\u00fameros"].filter(Boolean).join(" \u00b7 ")) + "</small></div>"; }).join("") + manualTile()
              : '<div class="msg">Metron no tiene ninguna serie con \u201c' + esc(clave) + '\u201d en el nombre: puede que esa serie no est\u00e9 cargada en Metron.</div>' + manualTile();
            return;
          }
          var todos = [];
          for (var ci = 0; ci < cand.length; ci++) {
            var di = await metron("issue/?series_id=" + cand[ci].id + (num ? "&number=" + encodeURIComponent(num) : "") + (year ? "&cover_year=" + year : ""));
            todos = todos.concat(di.results || []);
          }
          d = { results: todos, count: todos.length };
        }
      }
      if (seq !== comSeq) return;
      pintarComics(d, serie);
    } catch (e) {
      if (seq !== comSeq) return;
      if (e.cfg) return comicSetup(e.message);
      $("#res").innerHTML = '<div class="msg err">' + esc(e.message) + "</div>";
    }
  }
  // Metron devuelve de a 100 por p\u00e1gina; se muestran de a 60 y "Ver m\u00e1s" trae lo que sigue
  function pintarComics(d, serie, mas) {
    if (!mas) { S.comAll = []; S.comShow = 60; S.comSerie = serie; }
    S.comAll = S.comAll.concat(d.results || []); S.comNext = d.next || ""; S.comCount = d.count || S.comAll.length;
    var rs = S.comAll.slice(0, S.comShow);
    serie = S.comSerie;
    S.comRes = rs.map(function (r) {
      var sr = r.series || {}, c = ["mt" + r.id, sr.name || serie, String(r.number || ""), 0, "", {}];
      c.L = "comic"; c.mid = r.id; c.ref = r.image || ""; c.issue = r.issue || ""; c.fecha = r.cover_date || ""; c.year = String(r.cover_date || "").slice(0, 4); c.began = sr.year_began || "";
      return c;
    });
    $("#res").innerHTML = rs.length ? S.comRes.map(function (c, i) {
      return '<div class="t' + (S.sel && S.sel.mid === c.mid ? " on" : "") + '" data-l="comic" data-i="' + i + '">' +
        (c.ref ? '<div class="refw"><img loading="lazy" src="' + esc(c.ref) + '" alt="" style="opacity:.9;filter:none"></div>' : '<div class="ph">\u2605</div>') +
        "<b>" + esc(c.issue || c[1] + " #" + c[2]) + "</b><small>" + esc(c.fecha ? "Tapa " + c.fecha.slice(0, 7) : "") + (c.began ? " \u00b7 serie de " + c.began : "") + "</small></div>";
    }).join("") + '<div class="msg" style="padding:8px">' + (S.comCount > rs.length ? 'Mostrando ' + rs.length + " de " + S.comCount + '. <button class="sec" id="cmas">Ver m\u00e1s</button> o sum\u00e1 el n\u00famero o el a\u00f1o para achicar. ' : "") +
      '<small>Datos de <a href="https://metron.cloud" target="_blank" rel="noopener">Metron</a> (CC BY-SA 4.0)</small></div>'
      : '<div class="msg">No encontr\u00e9 nada en Metron con eso. Prob\u00e1 con el nombre de la serie tal cual (amazing spider-man) y el n\u00famero, sin el a\u00f1o.</div>' + manualTile();
    if ($("#cmas")) $("#cmas").onclick = comicsMas;
  }
  async function comicsMas() {
    var b = $("#cmas"); if (b) { b.disabled = true; b.textContent = "Cargando\u2026"; }
    S.comShow += 60;
    var sq = comSeq;
    try {
      if (S.comAll.length < S.comShow && S.comNext) {
        var d = await metron(S.comNext.replace(/^.*?\/api\//, ""));
        if (sq !== comSeq) return;
        return pintarComics(d, "", true);
      }
      pintarComics({ results: [], next: S.comNext, count: S.comCount }, "", true);
    } catch (e) { if (b) { b.disabled = false; b.textContent = "Ver m\u00e1s"; } alert0(e.message); }
  }
  function alert0(m) { var r = $("#res"); if (r) r.insertAdjacentHTML("beforeend", '<div class="msg err">' + esc(m) + "</div>"); }
  function manualTile() {      // no est\u00e1 en Metron: cargarlo igual con lo que escribiste
    var q = S.comQ; if (!q || !q.serie) return "";
    return '<div class="t" data-l="cman"><div class="ph">\u270e</div><b>Cargar a mano: ' + esc(q.serie + (q.num ? " #" + q.num : "")) + "</b><small>sin ficha de Metron</small></div>";
  }
  // ---- Carddass de Bandai (1996/1997): no est\u00e1n en TCGplayer. Se cargan a mano y el precio se mira en PriceCharting.
  function searchCdd() {
    var toks = $("#q").value.replace(/[#.]/g, " ").split(/\s+/).filter(Boolean), num = "", year = "", prism = false, nom = [];
    toks.forEach(function (t) {
      if (/^topps$/i.test(t)) year = /movie/i.test(year) ? year : "Topps TV 1999";
      else if (/^movie$/i.test(t)) year = "Topps Movie 1999";
      else if (/^foil$/i.test(t)) prism = true;
      else if (!num && /^tv\d{1,2}$/i.test(t)) { num = t.toUpperCase(); if (!year) year = "Topps TV 1999"; }
      else if (/^topsun$/i.test(t)) year = year || "Topsun Green Back";
      else if (/^(blue|azul)$/i.test(t)) year = "Topsun Blue Back";
      else if (/^(green|verde)$/i.test(t)) year = "Topsun Green Back";
      else if (/^back$/i.test(t)) return;
      else if (/^(199[67])$/.test(t)) year = t;
      else if (/^prism/i.test(t)) prism = true;
      else if (/^(file|no|nro|carddass|tv|1999)$/i.test(t)) return;
      else if (!num && /^\d{1,3}$/.test(t)) num = String(+t);
      else nom.push(t.charAt(0).toUpperCase() + t.slice(1));
    });
    if (!nom.length && !num) { $("#res").innerHTML = '<div class="msg">Escrib\u00ed el nombre en ingl\u00e9s y el n\u00famero de FILE: scyther 123, pikachu 25 prism, charizard 6 1996\u2026</div>'; return; }
    var c = ["cdd", nom.join(" "), num, 0, "", {}]; c.L = "cdd"; c.year = /^\d/.test(year) ? "Carddass " + year : year || "Carddass 1997"; c.prism = prism; S.cddC = c;
    $("#res").innerHTML = '<div class="t" data-l="cdd"><div class="ph">\u270e</div><b>Cargar: ' + esc(titleFor(c, "")) + "</b><small>a mano \u00b7 precio en PriceCharting</small></div>" +
      '<div class="msg" style="padding:8px;text-align:left">Carddass: prism son las de fondo brillante (1997); las de 1996 son las verdes y rojas sin brillo. Topsun (1995): agreg\u00e1 <b>topsun blue</b> o <b>topsun green</b> seg\u00fan el dorso. Topps 1999: <b>professor oak tv7</b>, <b>pikachu 25 topps foil</b>, <b>mewtwo 1 movie</b>. Despu\u00e9s lo pod\u00e9s cambiar en la ficha.</div>';
  }
  function pcLink(c) {
    if (c.L === "cdd") {
      var ts = /topsun/i.test(c.year || "");
      if (/topps/i.test(c.year || "")) return "https://www.pricecharting.com/search-products?type=prices&q=" + encodeURIComponent((c[1] + " " + c[2] + (c.prism ? " foil" : "") + " " + c.year.replace(/^Topps (\w+) 1999$/, "1999 Topps $1")).trim());
      return "https://www.pricecharting.com/search-products?type=prices&q=" + encodeURIComponent((ts ? c[1] + " " + c.year.replace(/^topsun /i, "") + " topsun" + (c.prism ? " holo" : "")
        : c[1] + " " + c[2] + (c.prism ? " prism" : "") + " " + (c.year || "")).trim());
    } return "https://www.pricecharting.com/search-products?type=prices&q=" + encodeURIComponent((c[1] + " " + c[2]).trim()); }
  async function pintarComic(c) {
    var box = $("#refs"); if (!box) return;
    box.innerHTML = (c.ref ? '<div class="hint">Tapa de referencia (Metron): <b>no se sube a la tienda</b>, us\u00e1 tu foto.</div><div class="refs"><img src="' + esc(c.ref) + '" alt=""></div>' : "") + '<div class="hint">Buscando la ficha\u2026</div>';
    try {
      var d = c.det || (c.det = await metron("issue/" + c.mid + "/"));
      if (S.sel !== c || !(box = $("#refs"))) return;
      var vs = (d.variants || []).filter(function (v) { return v.image || v.name; });
      var pub = (d.publisher && d.publisher.name) || "";
      c.desc = "<p>" + [pub && "Editorial: " + esc(pub), c.fecha && "Fecha de tapa: " + esc(c.fecha.slice(0, 7)), d.page && "P\u00e1ginas: " + esc(d.page)].filter(Boolean).join("<br>") +
        '</p><p><small>Datos de la ficha: <a href="https://metron.cloud">Metron</a>, licencia CC BY-SA 4.0.</small></p>';
      box.innerHTML = '<div class="hint">' + [pub, c.fecha && "tapa " + c.fecha.slice(0, 7), d.price && "precio de tapa US$" + d.price].filter(Boolean).map(esc).join(" \u00b7 ") + "</div>" +
        '<div class="hint">Tapas de referencia (Metron): <b>no se suben a la tienda</b>, us\u00e1 tu foto. Toc\u00e1 una para agrandarla.</div><div class="refs">' +
        [{ name: "", image: c.ref || d.image }].concat(vs).filter(function (v) { return v.image; }).map(function (v) { return '<img src="' + esc(v.image) + '" alt="" title="' + esc(v.name || "Portada principal") + '">'; }).join("") + "</div>";
      box.querySelectorAll(".refs img").forEach(function (im) { im.onclick = function () { im.classList.toggle("zoom"); }; });
      var sel = $("#vr");
      if (sel && vs.length) {
        sel.innerHTML = '<option value="">Portada principal</option>' + vs.map(function (v) { return '<option value="' + esc(v.name || "Variante") + '">' + esc(v.name || "Variante") + "</option>"; }).join("");
        sel.value = c.variant || ""; $("#vrl").hidden = false;
      }
    } catch (e) { if (S.sel === c && $("#refs")) $("#refs").insertAdjacentHTML("beforeend", '<div class="hint">No pude traer la ficha: ' + esc(e.message) + "</div>"); }
  }

  function bestPrice(prices, prefer) {
    var ks = Object.keys(prices || {}); if (!ks.length) return null;
    if (prefer && prices[prefer]) return [prefer, prices[prefer]];
    var k = prices["CK Normal"] ? "CK Normal" : prices.Normal ? "Normal" :   // Magic: por defecto Card Kingdom
      ks.filter(function (k) { return !/reverse|foil/i.test(k); })[0] || ks.filter(function (k) { return !/reverse/i.test(k); })[0] || ks[0];   // por defecto la versi\u00f3n normal, no la foil
    return [k, prices[k]];
  }

  // ------------------------------------------------------------------ detalle
  // promos en ingl\u00e9s: el n\u00famero lleva el prefijo del set como en la carta ("036" -> "MEP036")
  var PROMO_PREF = [[/mega evolution/i, "MEP"], [/scarlet|violet|\bsv\b/i, "SVP"], [/sword|shield|swsh/i, "SWSH"], [/sun (&|and) moon|\bsm\b/i, "SM"], [/\bxy\b/i, "XY"], [/black (&|and) white|\bbw\b/i, "BW"], [/heartgold|hgss/i, "HGSS"], [/diamond (&|and) pearl|\bdp\b/i, "DP"]];
  function promoNum(c) {
    var n = String(c[2] || "");
    if (c.L !== "en" || !/^\d+$/.test(n)) return n;
    var sn = setName(setOf(c)) + " " + (setOf(c) || "");
    if (!/promo/i.test(sn + " " + (c[4] || ""))) return n;
    for (var i = 0; i < PROMO_PREF.length; i++) if (PROMO_PREF[i][0].test(sn)) return PROMO_PREF[i][1] + n;
    return n;
  }
  function titleFor(c, catId) {
    var cat = S.cats.filter(function (x) { return x.id == catId; })[0];
    if (c.L === "cdd" && /topps/i.test(c.year || "")) return [c[1], c[2] && "#" + c[2], c.prism && "Foil", "Pokemon", c.year.replace(/^Topps (\w+) 1999$/, "1999 Topps $1")].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 80);   // "Professor Oak #TV7 Foil Pokemon 1999 Topps TV"
    if (c.L === "cdd" && /topsun/i.test(c.year || "")) return [c[1], !/no number/i.test(c.year) && c[2] && "No." + c[2], c.prism && "Holo", c.year, "1995", "JAP"].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 80);   // "Scyther No.123 Topsun Green Back 1995 JAP"
    if (c.L === "cdd") return [c[1], c[2] && "File No." + c[2], c.prism && "Prism", c.year, "JAP"].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 80);   // "Scyther File No.123 Prism Carddass 1997 JAP"
    if (c.L === "comic") return [c[1], c[2] && "#" + c[2], c.variant, c.year && "(" + c.year + ")"].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 80);    // "Amazing Spider-Man #300 (1988)"
    if (c.L === "mv") return [setOf(c) + " #" + c[2], "-", c[1]].join(" ").replace(/\s+/g, " ").slice(0, 80);   // "1990 Impel Marvel Universe #19 - Mister Fantastic"
    var set = cat ? cat.name : c.L === "cn" ? "" : setName(setOf(c));
    if (c.L === "mtg") {     // como ya est\u00e1n en la tienda: "Saruman of Many Colors #35 Borderless Foil The Hobbit"
      var foil = ($("#pk") && /foil/i.test($("#pk").value)) || ($("#fx") && $("#fx").checked) ? "Foil" : "";
      var es = c.es && $("#es") && $("#es").checked ? c.es + " / " : "";     // carta en español: "Rayo / Lightning Bolt #141 ..."
      return [es + mtgName(c[1]), "#" + c[2], mtgVar(c[1]), foil, set].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 80);
    }
    var pk = $("#pk") ? $("#pk").value : "";
    var holo = /^holo ?foil$/i.test(pk) && !/holo/i.test(c[4] || "") ? "HOLO" : /^reverse holo ?foil$/i.test(pk) && !/reverse/i.test(c[4] || "") ? "Reverse Holo" : "";    // "Klinklang 067/086 HOLO SV11W White Flare"
    var jap = c.L === "jp" && (c.dex || !String(c[2] || "").trim()) && !/\bjap/i.test(set) ? "JAP" : "";     // japonesas vintage: "Spearow No.021 JUNGLE JAP"
    // vintage: la edici\u00f3n elegida en el precio va al t\u00edtulo ("Charmander 50/82 1st Edition Team Rocket"), salvo que el set ya la diga
    var ed = /1st edition/i.test(pk) ? "1st Edition" : /unlimited/i.test(pk) ? "Unlimited" : "";
    if (ed && new RegExp(ed, "i").test(set + " " + c[1])) ed = "";
    if (!holo && ed && /holo/i.test(pk) && !/holo/i.test(c[4] || "") && !/holo/i.test(c[1])) ed += " Holo";
    return [cardName(c[1]), BASICAS[c[4]] ? "" : c[4], promoNum(c), holo, ed, set, jap].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 80);
  }
  function catOptions(sel, L) {
    var rootRe = ROOTS[L], f = MAN[L] ? "path" : "root";
    var list = S.cats.filter(function (c) { return c.leaf && rootRe.test(c[f]); });
    var others = S.cats.filter(function (c) { return c.leaf && !rootRe.test(c[f]); });
    var opt = function (c) { return '<option value="' + c.id + '"' + (c.id == sel ? " selected" : "") + ">" + esc(c.path) + "</option>"; };
    return '<option value="">\u2014 Eleg\u00ed la categor\u00eda \u2014</option>' + list.map(opt).join("") + (others.length ? '<optgroup label="Otras categor\u00edas">' + others.map(opt).join("") + "</optgroup>" : "");
  }
  // ---- foto de referencia para las chinas: la misma carta en japonés/inglés (mismo nombre, rareza parecida). Solo para orientarse.
  var RZREF = { SAR: /special (art|illustration) rare/, AR: /^(art|illustration) rare/, RR: /double rare/, RRR: /triple rare/, SR: /super rare|ultra rare/,
    UR: /ultra rare|hyper rare|secret rare/, HR: /hyper rare/, S: /^shiny rare/, SSR: /shiny (super|ultra) rare/, ACE: /ace spec/, CHR: /character( holo)? rare/,
    CSR: /character super rare/, R: /^rare/, U: /^uncommon/, C: /^common/, PR: /promo/ };
  function refsFor(c) {
    if (c.L !== "cn" || !S.idx.jp) return [];
    if (!S.refIdx) {
      S.refIdx = {};
      ["jp", "en"].forEach(function (l) { (S.idx[l] ? S.idx[l].cards : []).forEach(function (x) {
        var k = norm(cardName(x[1]).replace(/\(.*?\)/g, "")); (S.refIdx[k] = S.refIdx[k] || []).push(x);
      }); });
    }
    var nm = norm(String(c[1] || "").replace(/\(.*?\)/g, "")), re = RZREF[c[4]];
    var list = (S.refIdx[nm] || []).filter(function (x) { return !/code card|jumbo|deck|box|bundle|pack/i.test(x[1]); });
    if (re) { var igual = list.filter(function (x) { return re.test(String(x[4] || "").toLowerCase()); }); if (igual.length) list = igual; }
    return list.slice(0, 6);
  }
  function refThumb(c) {
    var r = refsFor(c)[0];
    return r ? '<div class="refw"><img loading="lazy" src="' + IMG(r[0], 200) + '" alt=""><span>referencia</span></div>' : "";
  }
  // ---- chinas: foto de PokeOS (pokeos.com nos dio permiso para usar sus im\u00e1genes). Se elige el set y el n\u00famero.
  var PKOS = null;
  function pkosUrl(id, n) { return "https://s3.pokeos.com/pokeos-uploads/tcg/chn/" + id + "/" + n + ".webp"; }
  async function pintarPokeos(c) {
    var box = $("#pkos"); if (!box) return;
    try { PKOS = PKOS || (await fetch(PAGES + "data/pokeos_cn_sets.json?t=" + Math.floor(Date.now() / 864e5)).then(function (r) { return r.json(); })).sets; } catch (e) { return; }
    if (S.sel !== c || !(box = $("#pkos"))) return;
    // set que m\u00e1s se parece a la categor\u00eda o al nombre de la carta
    var ref = norm(($("#ca") && $("#ca").selectedOptions[0] ? $("#ca").selectedOptions[0].textContent : "") + " " + (c[1] || "")), best = "", bs = 0;
    PKOS.forEach(function (st) { var w = norm(st[2]).split(" ").filter(function (x) { return x.length > 1; }), k = w.filter(function (x) { return ref.indexOf(x) >= 0; }).length / (w.length || 1) + (st[1] && ref.indexOf(norm(st[1])) >= 0 ? 1 : 0); if (k > bs) { bs = k; best = st[0]; } });
    var num = String(c[2] || "").split("/")[0].replace(/^0+(?=\d)/, "");
    box.innerHTML = '<div class="hint" style="margin-top:6px"><b>Foto de PokeOS</b> (con su permiso): eleg\u00ed el set y el n\u00famero.</div>' +
      '<div class="row"><label>Set<select id="pkset">' + PKOS.map(function (st) { return '<option value="' + st[0] + '"' + (st[0] === best && bs >= 0.5 ? " selected" : "") + ">" + esc(st[2] + (st[1] ? " (" + st[1] + ")" : "") + " \u00b7 " + st[6].slice(0, 4)) + "</option>"; }).join("") + '</select></label><label style="flex:0 0 80px">N\u00famero<input id="pknum" value="' + esc(num) + '"></label></div>' +
      '<div style="display:flex;gap:10px;align-items:flex-start;margin-top:6px"><img id="pkimg" alt="" style="width:110px;border-radius:6px;background:#f1eee6;min-height:60px"><div><button class="sec" id="pkuse">Usar esta foto</button><div class="hint" id="pkmsg"></div></div></div>';
    var ver = function () {
      var id = $("#pkset").value, n = $("#pknum").value.replace(/^0+(?=\d)/, "").trim();
      $("#pkmsg").textContent = ""; $("#pkuse").disabled = !n;
      if (!n) { $("#pkimg").removeAttribute("src"); return; }
      $("#pkimg").onerror = function () { $("#pkmsg").textContent = "PokeOS no tiene esa carta en ese set."; $("#pkuse").disabled = true; };
      $("#pkimg").src = pkosUrl(id, n);
    };
    $("#pkset").onchange = ver; $("#pknum").oninput = ver; ver();
    $("#pkuse").onclick = async function () {
      var b = this; b.disabled = true; $("#pkmsg").textContent = "Bajando\u2026";
      try {
        var blob = await fetch(pkosUrl($("#pkset").value, $("#pknum").value.replace(/^0+(?=\d)/, "").trim())).then(function (r) { if (!r.ok) throw new Error("no est\u00e1"); return r.blob(); });
        var bmp = await createImageBitmap(blob), cv = document.createElement("canvas"); cv.width = bmp.width; cv.height = bmp.height;
        cv.getContext("2d").drawImage(bmp, 0, 0);
        var jpg = await new Promise(function (res) { cv.toBlob(res, "image/jpeg", 0.92); });       // la tienda prefiere JPG
        if (S.sel !== c) return;
        setOwn(new File([jpg], "pokeos.jpg", { type: "image/jpeg" }));
        if ($("#uf")) $("#uf").checked = false;
        $("#pkmsg").textContent = "Lista: se va a subir esta foto.";
      } catch (e) { $("#pkmsg").textContent = "No pude bajar la foto: " + e.message; }
      b.disabled = false;
    };
  }
  async function pintarRefs(c) {
    var box = $("#refs"); if (!box) return;
    if (!S.idx.jp) { box.innerHTML = '<div class="hint">Buscando foto de referencia\u2026</div>'; try { await loadIndex("jp", true); await loadIndex("en", true); S.refIdx = null; } catch (e) {} }
    if (S.sel !== c || !(box = $("#refs"))) return;
    var rs = refsFor(c);
    box.innerHTML = rs.length ? '<div class="hint">Referencia: as\u00ed es la carta en japon\u00e9s/ingl\u00e9s (solo para orientarte, <b>no se usa al publicar</b>)</div><div class="refs">' +
      rs.map(function (r) { return '<img src="' + IMG(r[0], 400) + '" alt="" title="' + esc((r.L === "jp" ? "JAP " : "ING ") + setName(setOf(r)) + " #" + r[2] + " \u00b7 " + (r[4] || "")) + '">'; }).join("") + "</div>"
      : '<div class="hint">No encontr\u00e9 una referencia en japon\u00e9s/ingl\u00e9s con ese nombre.</div>';
    box.querySelectorAll(".refs img").forEach(function (im) { im.onclick = function () { im.classList.toggle("zoom"); }; });
  }
  // chinas: precio base seg\u00fan el tipo de carta (VMAX $2789; ex, EX, V y VSTAR $2259; el resto $629)
  function precioCn(nombre) { var n = " " + String(nombre || "").toLowerCase() + " "; return /[\s-]vmax\s/.test(n) ? 2789 : /[\s-](ex|v|vstar)\s/.test(n) ? 2259 : 629; }
  function showDetailCn(c) {
    S.sel = c; S.own = null; S.extras = [];
    root.querySelectorAll(".t").forEach(function (t) { t.classList.toggle("on", (t.dataset.l === "comic" && (S.comRes || [])[+t.dataset.i] === c) || (t.dataset.l === "cn" && S.cnRes[+t.dataset.i] === c) || (t.dataset.pid !== undefined && t.dataset.pid == c[0])); });
    var L = c.L, setFull = typeof c[0] === "string" && c[0].indexOf(L + "|") === 0 ? setOf(c) : "";
    var cat = (setFull && (S.catMap[L + "|" + setFull] || guessCat(setFull, L))) || (L === "cn" && S.catMap[cnKey(c)]) || S.catMap[L + "|last"] || "";
    var rzs = RZ.indexOf(c[4]) >= 0 ? RZ : RZ.concat([c[4]]);
    $("#det").innerHTML = '<img class="big" id="big" alt="" hidden><div class="nof" id="nof">Sin foto (es opcional).<br>Peg\u00e1 (Ctrl+V), arrastr\u00e1 o eleg\u00ed una foto si quer\u00e9s ponerle.</div>' +
      (L === "cn" || L === "comic" ? '<div id="refs"></div>' : "") +
      (L === "cn" ? '<div id="pkos"></div>' : "") +
      '<div class="foto"><label class="sec">Elegir foto<input id="own" type="file" accept="image/*" multiple hidden></label>' +
      '<button class="sec" id="rmown" hidden>Sacar la foto</button><span id="fotoinfo"></span></div>' +
      '<div class="xs"><div id="xs"></div><label class="sec mas">+ M\u00e1s fotos<input id="xf" type="file" accept="image/*" multiple hidden></label></div>' +
      (c[6] ? '<label style="flex-direction:row;align-items:center;gap:6px"><input id="uf" type="checkbox" checked style="width:auto"> Usar la foto de tu publicaci\u00f3n anterior de esta carta</label>' : "") +
      '<div class="row"><label>' + (L === "comic" ? "Serie" : "Nombre") + '<input id="nm"></label>' + (L === "comic" || L === "cdd" ? '<label style="flex:0 0 90px">' + (L === "cdd" ? "File No." : "N\u00famero") + '<input id="nu"></label>' : "") + '<label' + (L === "cn" ? "" : " hidden") + '>Rareza<select id="rz">' + rzs.map(function (r) { return '<option value="' + esc(r) + '"' + (r === c[4] ? " selected" : "") + ">" + esc(r || "(ninguna)") + "</option>"; }).join("") + "</select></label></div>" +
      (setFull ? '<div class="hint">De tu base ' + (L === "cn" ? "china" : "Marvel y DC") + ": " + esc(setFull) + " #" + esc(c[2]) + "</div>" : "") +
      (L === "comic" ? '<label id="vrl" hidden>Variante<select id="vr"></select></label>' : "") +
      (L === "cdd" ? '<div class="row"><label>Serie<select id="an"><option>Carddass 1997</option><option>Carddass 1996</option><option>Topsun Blue Back</option><option>Topsun Green Back</option><option>Topsun No Number</option><option>Topps TV 1999</option><option>Topps Movie 1999</option></select></label><label style="flex-direction:row;align-items:center;gap:6px"><input id="pz" type="checkbox" style="width:auto"> Prism / Holo / Foil (brillante)</label></div>' : "") +
      '<label>T\u00edtulo del producto<input id="ti" maxlength="80"></label>' +
      '<label>Categor\u00eda<select id="ca">' + catOptions(cat, L) + "</select></label>" +
      (L === "comic" || L === "cdd" ? '<div><a class="sec" id="pc" target="_blank" rel="noopener" style="display:inline-block;text-decoration:none">Ver precio en PriceCharting \u2197</a> <span class="hint">se abre en otra pesta\u00f1a</span></div>' : "") +
      '<div class="row"><label>Precio $<input id="pr" type="number" min="1" step="1" placeholder="a mano"' + (L === "cn" ? ' value="' + precioCn(c[1]) + '"' : "") + '></label><label>Stock<div class="stp"><button type="button" data-d="-1" title="Una menos">\u2212</button><input id="st" readonly value="1" tabindex="-1"><button type="button" data-d="1" title="Una m\u00e1s">+</button></div></label></div>' +
      '<button class="go" id="add">Cargar nueva</button>' +
      '<div id="out"></div><div id="ex" class="hint">Buscando si ya la ten\u00e9s cargada\u2026</div>' +
      '<div class="log" id="log"></div>';
    $("#nm").value = c[1];
    $("#ti").value = titleFor(c, cat);
    if (c[6]) { $("#big").src = c[6]; $("#big").hidden = false; $("#nof").hidden = true; $("#fotoinfo").textContent = "Foto de una publicaci\u00f3n tuya de esta carta."; }
    var te;
    if (L === "cdd") {
      $("#an").value = c.year || "Carddass 1997"; $("#pz").checked = !!c.prism;
      var rehacer = function () { $("#ti").value = titleFor(c, $("#ca").value); $("#pc").href = pcLink(c); };
      $("#an").onchange = function () { c.year = this.value; rehacer(); };
      $("#pz").onchange = function () { c.prism = this.checked; rehacer(); };
    }
    if (L === "comic" || L === "cdd") {
      $("#nu").value = c[2]; $("#pc").href = pcLink(c);
      $("#nu").oninput = function () { c[2] = this.value.replace(/#/g, "").trim(); $("#ti").value = titleFor(c, $("#ca").value); $("#pc").href = pcLink(c); };
      if ($("#vr")) $("#vr").onchange = function () { c.variant = this.value; $("#ti").value = titleFor(c, $("#ca").value); };
    }
    $("#pr").oninput = function () { this.dataset.mano = "1"; };       // si lo cambiaste a mano, ya no se pisa con el precio base
    $("#nm").oninput = function () { c[1] = this.value.trim(); if (L === "cn" && !$("#pr").dataset.mano) $("#pr").value = precioCn(c[1]); $("#ti").value = titleFor(c, $("#ca").value); if ($("#pc")) $("#pc").href = pcLink(c); clearTimeout(te); te = setTimeout(function () { $("#ex").innerHTML = "Buscando si ya la ten\u00e9s cargada\u2026"; existentes(c); }, 500); };
    $("#rz").onchange = function () { c[4] = this.value; $("#ti").value = titleFor(c, $("#ca").value); };
    $("#ca").onchange = function () { $("#ti").value = titleFor(c, $("#ca").value); };
    $("#add").onclick = function () { crear(c); };
    $("#own").onchange = function () { if (this.files && this.files.length) agregarFotos(this.files, true); this.value = ""; };
    $("#xf").onchange = function () { if (this.files && this.files.length) agregarFotos(this.files, false); this.value = ""; };
    pintarExtras();
    $("#rmown").onclick = function () { setOwn(null); };
    if (L === "cn") { pintarRefs(c); pintarPokeos(c); }
    if (L === "comic" && c.mid) pintarComic(c);
    else if (L === "comic") $("#refs").innerHTML = '<div class="hint">Cargado a mano: no est\u00e1 en Metron, revis\u00e1 serie, n\u00famero y t\u00edtulo.</div>';
    renderLog();
    existentes(c);
  }
  function showDetail(c) {
    if (MAN[c.L]) return showDetailCn(c);
    S.sel = c; S.own = null; S.extras = [];
    root.querySelectorAll(".t").forEach(function (t) { t.classList.toggle("on", t.dataset.pid == c[0]); });
    var setFull = setOf(c), cat = guessCat(setFull, c.L);
    var keys = Object.keys(c[5] || {}), bp = bestPrice(c[5]);
    $("#det").innerHTML = '<img class="big" id="big" src="' + IMG(c[0], 1000) + '" alt="">' +
      '<div class="foto"><label class="sec">Usar foto propia<input id="own" type="file" accept="image/*" multiple hidden></label>' +
      '<button class="sec" id="rmown" hidden>Volver a la de stock</button><span id="fotoinfo">o peg\u00e1 (Ctrl+V) / arrastr\u00e1 una imagen ac\u00e1</span></div>' +
      '<div class="xs"><div id="xs"></div><label class="sec mas">+ M\u00e1s fotos<input id="xf" type="file" accept="image/*" multiple hidden></label></div>' +
      (c.L === "mtg" ? '<label style="flex-direction:row;align-items:center;gap:6px"><input id="fx" type="checkbox" style="width:auto"> Efecto foil en la foto de stock</label>' +
        '<label id="eslb" style="flex-direction:row;align-items:center;gap:6px" hidden><input id="es" type="checkbox" style="width:auto"> Carta en espa\u00f1ol: foto' + (c.es ? ' y nombre en el t\u00edtulo (' + esc(c.es) + ' / \u2026)' : "") + ' (Scryfall, sin efecto foil)</label>' : "") +
      '<div><b>' + esc(cardName(c[1])) + "</b> \u00b7 " + esc(c[2]) + (c.es ? '<br><span class="hint">ES: ' + esc(c.es) + "</span>" : "") + '<br><small class="hint">' + esc(setFull) + " \u00b7 " + esc(c[4] || "sin rareza") + "</small></div>" +
      '<label>T\u00edtulo del producto<input id="ti" maxlength="80"></label>' +
      '<label>Categor\u00eda<select id="ca">' + catOptions(cat, c.L) + "</select></label>" +
      '<div class="row"><label>' + (c.L === "mtg" ? "Precio de referencia" : "Precio TCGplayer") + '<select id="pk">' + (keys.length ? keys.map(function (k) { return '<option value="' + esc(k) + '"' + (bp && bp[0] === k ? " selected" : "") + ">" + esc(c.L === "mtg" ? (/^CK /.test(k) ? "Card Kingdom " + k.slice(3) : "TCGplayer " + k) : k) + " \u00b7 US$" + c[5][k] + "</option>"; }).join("") : '<option value="">Sin precio</option>') + "</select></label>" +
      '<label>Precio $<input id="pr" type="number" min="1" step="1"></label></div>' +
      '<div class="row"><label>Stock<div class="stp"><button type="button" data-d="-1" title="Una menos">\u2212</button><input id="st" readonly value="1" tabindex="-1"><button type="button" data-d="1" title="Una m\u00e1s">+</button></div></label><label>&nbsp;<button class="go" id="add">Cargar nueva</button></label></div>' +
      '<div id="out"></div><div id="ex" class="hint">Buscando si ya la ten\u00e9s cargada\u2026</div>' +
      '<div class="log" id="log"></div>';
    $("#ti").value = titleFor(c, cat);
    var setPrice = function () { var k = $("#pk").value; $("#pr").value = k ? sugerido(c[5][k], minimo(c, k), c.L) || "" : ""; $("#ti").value = titleFor(c, $("#ca").value); if (c.L === "mtg") { $("#fx").checked = /foil/i.test(k) && !$("#es").checked; foilPreview(c); } };
    setPrice();
    $("#pk").onchange = setPrice;
    if ($("#fx")) $("#fx").onchange = function () {     // tildar foil = pasar a la versi\u00f3n foil (precio y t\u00edtulo); destildar = volver a la normal
      var on = this.checked, ks = Object.keys(c[5] || {});
      var k = on ? (c[5]["CK Foil"] ? "CK Foil" : ks.filter(function (k) { return /foil/i.test(k); })[0]) : (c[5]["CK Normal"] ? "CK Normal" : c[5].Normal ? "Normal" : ks.filter(function (k) { return !/foil/i.test(k); })[0]);
      if (k && k !== $("#pk").value) { $("#pk").value = k; setPrice(); }
      else if ($("#pk").value) $("#pr").value = sugerido(c[5][$("#pk").value], minimo(c, $("#pk").value, on), c.L) || "";     // sin precio foil: igual el m\u00ednimo de foil
      $("#fx").checked = on; $("#ti").value = titleFor(c, $("#ca").value); foilPreview(c);
      if (on && !k) say("hint", "TCGplayer no tiene precio foil de esta carta: le puse Foil al t\u00edtulo, pero revis\u00e1 el precio.");
    };
    if ($("#es")) {
      $("#es").onchange = function () { $("#fx").disabled = this.checked; if (this.checked) $("#fx").checked = false; foilPreview(c); $("#ti").value = titleFor(c, $("#ca").value); };
      scryfallEs(c).then(function (u) { if (u && S.sel === c && $("#eslb")) $("#eslb").hidden = false; });
    }
    $("#ca").onchange = function () { $("#ti").value = titleFor(c, $("#ca").value); };
    $("#add").onclick = function () { crear(c); };
    $("#own").onchange = function () { if (this.files && this.files.length) agregarFotos(this.files, true); this.value = ""; };
    $("#xf").onchange = function () { if (this.files && this.files.length) agregarFotos(this.files, false); this.value = ""; };
    pintarExtras();
    $("#rmown").onclick = function () { setOwn(null); };
    renderLog();
    existentes(c);
  }
  async function existentes(c) {
    var box = $("#ex");
    try {
      var name = cardName(c[1]).replace(/\(.*?\)/g, "").trim();
      if (!name) { box.innerHTML = "Escrib\u00ed el nombre para revisar si ya la ten\u00e9s."; return; }
      var list = ((await api("/producto?search=" + encodeURIComponent(name) + "&limit=60")) || []).filter(function (p) { return !esGradeada(p); });
      if (S.sel !== c) return;
      var num = nnum(c[2]);
      // n\u00famero con total (143/128): tiene que coincidir entero. Promos sin total (MEP099, SVP012, 099): alcanza con el n\u00famero
      var dig = (String(c[2]).split("/")[0].match(/\d+/g) || [""]).pop().replace(/^0+/, "");
      // japonesas viejas sin n\u00famero de carta: el t\u00edtulo tiene que traer el "No.111" o el nombre del set (si no, cuenta todas las Rhyhorn)
      var sinNro = !String(c[2]).trim() || c.dex, setN = sinNro ? norm(setName(setOf(c))) : "";
      var hits = (list || []).filter(function (p) { var tn = " " + norm(p.p_nombre) + " "; return sinNro ? (c.dex && tn.indexOf(" no " + c[2].slice(3) + " ") >= 0) || (setN && tn.indexOf(" " + setN + " ") >= 0) : tn.split(" ").some(function (w) {
        if (num.indexOf("/") > 0) return w.indexOf("/") > 0 && nnum(w) === num;
        var m = w.match(/^[a-z]*0*(\d+)[a-z]*$/); return !!dig && !!m && m[1] === dig;
      }); });
      var viejas = false;
      if (!hits.length && c.L === "mtg") {      // publicaciones de Magic de antes, sin n\u00famero en el t\u00edtulo: alcanza con el nombre exacto
        var nm = norm(name);
        hits = (list || []).filter(function (p) {
          var t = norm(p.p_nombre); if (!(t === nm || t.indexOf(nm + " ") === 0) || /#\s*\d/.test(p.p_nombre)) return false;
          var sig = (t.slice(nm.length).trim().split(" ")[0] || "").replace(/^0+(?=\d)/, "");   // t\u00edtulos viejos "Island 280 Lorwyn Eclipsed": el n\u00famero va pegado al nombre
          return !/^\d+[a-z]?$/.test(sig) || sig === dig;
        });
        viejas = hits.length > 0;
      }
      STKlive[c[0]] = hits.length ? { n: hits.reduce(function (s, p) { var x = (p.stock || [])[0] || {}; return s + (x.s_ilimitado ? 999 : +x.s_cantidad || 0); }, 0),
        t: hits.map(function (p) { var x = (p.stock || [])[0] || {}; return p.p_nombre + ": " + (x.s_ilimitado ? "ilimitado" : x.s_cantidad); }).join("\n") } : { n: 0, t: "", none: 1 };
      pintarStock();
      if (!hits.length) { box.innerHTML = "No hay ning\u00fan producto con ese nombre y n\u00famero en tu tienda."; return; }
      box.innerHTML = (viejas ? "<b>Ten\u00e9s publicaciones con este nombre pero sin n\u00famero</b> (de antes). Fijate en la foto si es la misma versi\u00f3n:" :
        "<b>Ya ten\u00e9s cargada" + (hits.length > 1 ? "s estas" : " esta") + ":</b>") + hits.map(function (p) {
        var s = (p.stock || [])[0] || {};
        S.oldImgs[p.idProductos] = (p.imagenes || []).map(function (i) { return i.i_link; }).filter(Boolean);
        return '<div class="ex">' + (S.oldImgs[p.idProductos][0] ? '<img src="' + CDN + S.oldImgs[p.idProductos][0] + '" alt="" style="width:46px;height:64px;object-fit:contain;flex:none;border-radius:4px">' : "") + '<div>' + esc(p.p_nombre) + "<br><small>Stock " + (s.s_ilimitado ? "ilimitado" : s.s_cantidad) + " \u00b7 " + money(p.p_precio) + (p.p_desactivado ? " \u00b7 desactivado" : "") + "</small></div>" +
          '<div style="display:flex;flex-direction:column;gap:6px;flex:none"><button class="sec" data-id="' + p.idProductos + '">Sumar stock</button>' +
          ((p.stock || []).length === 1 && !s.s_ilimitado ? '<button class="sec" data-re="' + p.idProductos + '" data-lbl="' + (+s.s_cantidad > 0 ? "Subir arriba" : "Borrar y publicar de nuevo") + '" title="Borra esta publicaci\u00f3n y la crea de nuevo (queda primera como reci\u00e9n subida), sum\u00e1ndole el stock de arriba">' + (+s.s_cantidad > 0 ? "Subir arriba" : "Borrar y publicar de nuevo") + "</button>" : "") + "</div></div>";
      }).join("") + '<label style="flex-direction:row;align-items:center;gap:6px;margin-top:6px"><input id="np" type="checkbox" style="width:auto"> y ponerle el precio de arriba</label>' +
        (hits.some(function (p) { var s = (p.stock || [])[0] || {}; return (p.stock || []).length === 1 && !s.s_ilimitado; }) ?
          '<label style="flex-direction:row;align-items:center;gap:6px"><input id="vf" type="checkbox" checked style="width:auto"> al republicar, usar la foto de la publicaci\u00f3n vieja</label>' : "");
      box.querySelectorAll("[data-id]").forEach(function (b) { b.onclick = function () { sumar(c, +b.dataset.id); }; });
      box.querySelectorAll("[data-re]").forEach(function (b) {
        b.onclick = function () {
          if (b.dataset.ok) { crear(c, +b.dataset.re); return; }
          b.dataset.ok = "1"; b.textContent = "\u00bfSeguro? Toc\u00e1 de nuevo";
          b.style.background = "#c2410c"; b.style.color = "#fff";
          setTimeout(function () { if (b.isConnected) { delete b.dataset.ok; b.textContent = b.dataset.lbl; b.style.background = ""; b.style.color = ""; } }, 6000);
        };
      });
    } catch (e) { box.innerHTML = '<span class="err">No pude revisar si ya existe: ' + esc(e.message) + "</span>"; }
  }

  // ------------------------------------------------------------------ acciones
  // ---- fotos extra (Empretienda acepta hasta 20 por producto: la principal + 19)
  var MAXF = 20;
  function fotoOk(f) {
    if (!/^image\/(jpe?g|png|webp)$/i.test(f.type)) { say("err", "Las fotos tienen que ser JPG, PNG o WEBP."); return false; }
    if (f.size > 10 * 1024 * 1024) { say("err", "Una foto pesa m\u00e1s de 10 MB."); return false; }
    return true;
  }
  function agregarFotos(files, principal) {      // principal: la primera reemplaza la foto principal, el resto van como extra
    files = [].slice.call(files).filter(fotoOk);
    if (principal && files.length) setOwn(files.shift());
    S.extras = S.extras || [];
    var lugar = MAXF - 1 - S.extras.length;
    if (files.length > lugar) say("hint", "Empretienda acepta hasta " + MAXF + " fotos por producto: agregu\u00e9 " + Math.max(0, lugar) + " de " + files.length + ".");
    files.slice(0, Math.max(0, lugar)).forEach(function (f) { S.extras.push({ f: f, u: URL.createObjectURL(f) }); });
    pintarExtras();
  }
  // miniaturas: con foto propia, la primera es la portada; se reordenan arrastrando (la que queda primera pasa a ser la portada)
  function pintarExtras() {
    var box = $("#xs"); if (!box) return;
    var xs = S.extras || [], conPor = !!(S.own && xs.length);
    var L = (conPor ? [{ f: S.own, u: S.ownUrl, por: 1 }] : []).concat(xs);
    box.innerHTML = L.map(function (x, i) {
      return '<span class="xi" draggable="true" data-pos="' + i + '" title="Arrastr\u00e1 para cambiar el orden"><img src="' + x.u + '" alt="" draggable="false">' +
        (i === 0 && conPor ? '<span class="por">PORTADA</span>' : '<button data-xi="' + i + '" title="Sacar esta foto">\u00d7</button>') + "</span>";
    }).join("") + (xs.length ? '<small>' + (xs.length + 1) + " fotos en total" + (conPor ? " \u00b7 arrastr\u00e1 para ordenar" : "") + "</small>" : "");
    box.querySelectorAll("[data-xi]").forEach(function (b) {
      b.onclick = function () { var x = S.extras.splice(+b.dataset.xi - (conPor ? 1 : 0), 1)[0]; if (x) URL.revokeObjectURL(x.u); pintarExtras(); };
    });
    var desde = -1;
    box.querySelectorAll(".xi").forEach(function (el) {
      el.addEventListener("dragstart", function (e) { desde = +el.dataset.pos; el.classList.add("arr"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "x"); e.stopPropagation(); });
      el.addEventListener("dragend", function () { el.classList.remove("arr"); desde = -1; });
      el.addEventListener("dragover", function (e) { if (desde < 0) return; e.preventDefault(); e.stopPropagation(); el.classList.add("sob"); });
      el.addEventListener("dragleave", function () { el.classList.remove("sob"); });
      el.addEventListener("drop", function (e) {
        if (desde < 0) return; e.preventDefault(); e.stopPropagation();
        var hasta = +el.dataset.pos; if (hasta === desde) return pintarExtras();
        var m = L.splice(desde, 1)[0]; L.splice(hasta, 0, m);
        if (conPor && L[0] !== null && !L[0].por) {            // cambi\u00f3 la portada
          var nueva = L.shift(); S.ownUrl = null;               // la url vieja de la portada queda en la miniatura
          var vieja = L.filter(function (x) { return x.por; })[0];
          if (vieja) vieja.por = 0;
          setOwn(nueva.f); URL.revokeObjectURL(nueva.u);
          S.extras = L.map(function (x) { return { f: x.f, u: x.u }; });
        } else S.extras = L.filter(function (x) { return !x.por; }).map(function (x) { return { f: x.f, u: x.u }; });
        pintarExtras();
      });
    });
  }
  function setOwn(f) {
    if (f && !/^image\/(jpe?g|png|webp)$/i.test(f.type)) { say("err", "La foto tiene que ser JPG, PNG o WEBP."); return; }
    if (f && f.size > 10 * 1024 * 1024) { say("err", "La foto pesa m\u00e1s de 10 MB."); return; }
    S.own = f || null;
    if (S.ownUrl) URL.revokeObjectURL(S.ownUrl);
    S.ownUrl = f ? URL.createObjectURL(f) : null;
    var cn = S.sel && MAN[S.sel.L];
    if ($("#big")) { $("#big").src = S.ownUrl || (cn ? S.sel[6] || "" : IMG(S.sel[0], 1000)); if (cn) $("#big").hidden = !f && !S.sel[6]; }
    if (!f && !cn && (($("#fx") && $("#fx").checked) || ($("#es") && $("#es").checked))) foilPreview(S.sel);
    if ($("#nof")) $("#nof").hidden = !!f || !!(cn && S.sel[6]);
    if ($("#rmown")) $("#rmown").hidden = !f;
    if ($("#fotoinfo")) $("#fotoinfo").textContent = f ? "Se va a subir tu foto (" + Math.round(f.size / 1024) + " KB)." : cn ? "" : "o peg\u00e1 (Ctrl+V) / arrastr\u00e1 una imagen ac\u00e1";
    pintarExtras();
  }
  root.addEventListener("paste", function (e) {
    if (!S.sel || host.hidden) return;
    var it = [].slice.call((e.clipboardData && e.clipboardData.items) || []).filter(function (i) { return /^image\//.test(i.type); })[0];
    if (it) { e.preventDefault(); agregarFotos([it.getAsFile()], !S.own); }
  });
  document.addEventListener("paste", function (e) {
    if (!S.sel || host.hidden || e.composedPath().indexOf(host) >= 0) return;
    var it = [].slice.call((e.clipboardData && e.clipboardData.items) || []).filter(function (i) { return /^image\//.test(i.type); })[0];
    if (it) { e.preventDefault(); agregarFotos([it.getAsFile()], !S.own); }
  });
  ["dragover", "dragleave", "drop"].forEach(function (ev) {
    root.addEventListener(ev, function (e) {
      var det = e.target.closest && e.target.closest("#det"); if (!det || !S.sel) return;
      e.preventDefault();
      det.classList.toggle("drop", ev === "dragover");
      if (ev === "drop" && e.dataTransfer.files && e.dataTransfer.files.length) agregarFotos(e.dataTransfer.files, !S.own);
    });
  });
  function lock(on) { S.busy = on; root.querySelectorAll("#det button").forEach(function (b) { b.disabled = on; }); }
  function say(cls, html) { $("#out").innerHTML = '<div class="' + cls + '">' + html + "</div>"; }
  async function crear(c, reemplaza) {
    if (S.busy) return;
    // Empretienda no acepta "&" en el t\u00edtulo: "Arceus & Dialga & Palkia" -> "Arceus and Dialga and Palkia"
    var cat = $("#ca").value, title = $("#ti").value.replace(/\s*&\s*/g, " and ").replace(/\s+/g, " ").trim(), price = Math.round(+$("#pr").value), stock = Math.round(+$("#st").value);
    if (!cat) return say("err", "Eleg\u00ed la categor\u00eda.");
    if (!title) return say("err", "Falta el t\u00edtulo.");
    if (MAN[c.L] && !c[1]) return say("err", "Falta el nombre de la carta.");
    if (!(price > 0) && !reemplaza) return say("err", "Pon\u00e9 un precio.");
    if (!(stock > 0) && !(reemplaza && stock === 0)) return say("err", "Pon\u00e9 el stock (1 o m\u00e1s).");
    lock(true);
    var nuevas = stock, ajuste = 0;   // las que agreg\u00e1s ahora (al republicar se le suma el stock que ya ten\u00eda) y la diferencia de precio del stock viejo
    var reemplazada = false, nota = "", vieja = [];
    if (MAN[c.L] && !S.own && c[6] && c[6].indexOf(CDN) === 0 && $("#uf") && $("#uf").checked) vieja = [c[6].slice(CDN.length)];   // foto de tu publicaci\u00f3n anterior
    if (reemplaza) {                   // datos frescos de la publicaci\u00f3n vieja: stock, precio y fotos
      try {
        var vp = await api("/producto/" + reemplaza), vs = (vp.stock || [])[0] || {};
        if ((vp.stock || []).length !== 1 || vs.s_ilimitado) throw new Error("Ese producto tiene variantes o stock ilimitado; republicalo desde el panel.");
        stock += +vs.s_cantidad || 0;
        if (!($("#np") && $("#np").checked)) price = Math.round(+vs.s_precio || +vp.p_precio || price);
        else if (+vs.s_precio > 0 && price > 0) ajuste = (+vs.s_cantidad || 0) * (price - Math.round(+vs.s_precio));   // cambiaste el precio de lo que ya ten\u00edas
        if (!S.own && $("#vf") && $("#vf").checked) vieja = (vp.imagenes || []).map(function (i) { return i.i_link; }).filter(Boolean);
      } catch (e) { lock(false); return say("err", "No se pudo republicar: " + esc(e.message)); }
      if (!(stock > 0)) { lock(false); return say("err", "Pon\u00e9 el stock (1 o m\u00e1s)."); }
      if (!(price > 0)) { lock(false); return say("err", "Pon\u00e9 un precio."); }
    }
    async function subirStock() {
      if (MAN[c.L] && !S.own) return [];             // chino sin foto: el producto va sin imagen
      say("hint", "Subiendo la foto\u2026");
      var es = !S.own && $("#es") && $("#es").checked && S.esCache && S.esCache[c[0]];
      var foil = !S.own && !es && $("#fx") && $("#fx").checked;
      var blob = S.own || (es && await fetch(es).then(function (r) { if (!r.ok) throw new Error("No pude bajar la foto en espa\u00f1ol"); return r.blob(); })) ||
        (foil && S.foilFor === c && S.foilBlob) || await stockBlob(c);
      if (foil && blob !== S.foilBlob) blob = await foilize(blob);
      var fd = new FormData(); fd.append("max_width", "600"); fd.append("max_height", "1200");
      fd.append("images[]", S.own ? S.own : new File([blob], "carta-" + c[0] + ".jpg", { type: blob.type || "image/jpeg" }));
      var up = await api("/upload/products", { method: "POST", body: fd });
      if (!up || !up.length) throw new Error("Empretienda no devolvi\u00f3 la foto subida");
      return up.slice(0, 1);
    }
    try {
      var imgs = vieja.length ? vieja : await subirStock();
      if ((S.extras || []).length) {
        say("hint", "Subiendo " + S.extras.length + " foto" + (S.extras.length > 1 ? "s" : "") + " m\u00e1s\u2026");
        for (var xi = 0; xi < S.extras.length; xi += 5) {        // de a 5 para no mandar un pedido gigante
          var fx = new FormData(); fx.append("max_width", "600"); fx.append("max_height", "1200");
          S.extras.slice(xi, xi + 5).forEach(function (x) { fx.append("images[]", x.f); });
          var upx = await api("/upload/products", { method: "POST", body: fx });
          imgs = imgs.concat(upx || []);
        }
        imgs = imgs.slice(0, MAXF);
      }
      var borrada = "";
      if (reemplaza) {                 // Empretienda no deja dos productos con el mismo nombre: primero se borra la vieja (sin stock)
        say("hint", "Borrando la publicaci\u00f3n vieja\u2026");
        await api("/producto/" + reemplaza, { method: "DELETE" });
        borrada = " La publicaci\u00f3n vieja se borr\u00f3.";
        reemplazada = true;
      }
      say("hint", "Creando el producto\u2026");
      var payload = function (fotos) { return {
        atributos: [], imagenes: fotos, categorias_secundarias: [+cat], idCategorias: +cat,
        p_nombre: title, p_descripcion: "", p_tipo_venta: 0, p_producto_digital: 0, p_cantidad_minima: 1, p_atributos: 0,
        stock: [{ idStock: -1, s_alto: "1", s_ancho: "1", s_peso: "0.01", s_profundidad: "1", s_precio: String(price), s_precio_oferta: "",
          s_sku: "", s_precio_mayorista: "", s_cantidad: String(stock), s_cantidad_minima: "1", s_producto_digital_link: "",
          s_producto_digital_observacion: "", s_producto_digital_plazo: "", s_mostrar_precio: 1, s_imagen: 0 }]
      }; };
      var prod;
      try { prod = await api("/producto", { method: "POST", json: payload(imgs) }); }
      catch (e1) {
        if (!vieja.length || /ya existe/i.test(e1.message)) throw e1;
        prod = await api("/producto", { method: "POST", json: payload(await subirStock()) });   // no acept\u00f3 la foto vieja: va la de stock
        nota = " Empretienda no acept\u00f3 la foto vieja, as\u00ed que puse la de stock.";
      }
      if (vieja.length && !nota) nota = " Con la foto de la publicaci\u00f3n vieja.";
      if (MAN[c.L]) { if (c.L === "cn") S.catMap[cnKey(c)] = +cat; S.catMap[c.L + "|last"] = +cat; if (typeof c[0] === "string" && c[0].indexOf(c.L + "|") === 0) S.catMap[c.L + "|" + setOf(c)] = +cat; } else S.catMap[c.L + "|" + setOf(c)] = +cat;
      ls.set("cats", S.catMap);
      var id = prod && (prod.idProductos || (prod.producto && prod.producto.idProductos));
      S.log.unshift({ t: title, s: stock, p: price, id: id, nuevo: true, re: !!reemplaza });
      contar(nuevas, price * nuevas + ajuste);      // el contador suma solo las unidades que agregaste ahora (lo que vale el lote que est\u00e1s cargando)
      say("ok", "Listo: <b>" + esc(title) + "</b> " + (reemplaza ? "publicada de nuevo" : "cargada") + " con stock " + stock + " a " + money(price) + "." + borrada + nota + (id ? ' <a target="_blank" href="/productos/editar/' + id + '">Ver en el panel</a>' : ""));
      renderLog(); existentes(c);
      $("#q").focus(); $("#q").select();
    } catch (e) {
      var m = esc(e.message);
      if (reemplazada) m += ". <b>La publicaci\u00f3n vieja ya se borr\u00f3</b>: toc\u00e1 <b>Cargar nueva</b> para volver a intentar.";
      else if (MAN[c.L] && !S.own && !vieja.length && /imag|foto/i.test(e.message)) m += ". Parece que Empretienda pide foto: agreg\u00e1 una (pegala o arrastrala) y prob\u00e1 de nuevo.";
      else if (/ya existe/i.test(e.message)) m += ". Ya hay un producto con ese t\u00edtulo: sumale stock, us\u00e1 <b>Borrar y publicar de nuevo</b> o cambi\u00e1 el t\u00edtulo.";
      say("err", "No se pudo cargar: " + m);
      if (reemplazada) existentes(c);
    }
    lock(false);
  }
  async function sumar(c, id) {
    if (S.busy) return;
    var n = Math.round(+$("#st").value), price = Math.round(+$("#pr").value), setPrice = $("#np") && $("#np").checked;
    if (!(n > 0)) return say("err", "Pon\u00e9 cu\u00e1nto stock sumar (1 o m\u00e1s).");
    if (setPrice && !(price > 0)) return say("err", "Pon\u00e9 el precio nuevo.");
    lock(true); say("hint", "Actualizando el stock\u2026");
    try {
      var p = await api("/producto/" + id), s = (p.stock || [])[0];
      if (!p.stock || p.stock.length !== 1) throw new Error("Ese producto tiene variantes; sumale el stock desde el panel.");
      if (s.s_ilimitado) throw new Error("Ese producto tiene stock ilimitado.");
      var total = (+s.s_cantidad || 0) + n, precio = setPrice ? price : s.s_precio;
      await api("/producto/" + id + "/stock", { method: "PUT", json: {
        idStock: s.idStock, idProductos: id, p_atributos: p.p_atributos || 0, atributos: [],
        s_precio: Number(precio) || 0, s_oferta: s.s_oferta || 0, s_precio_oferta: s.s_precio_oferta || 0, s_precio_mayorista: s.s_precio_mayorista || 0,
        s_cantidad_minima: s.s_cantidad_minima || 1, s_cantidad: total, s_sku: s.s_sku || "",
        s_producto_digital_link: s.s_producto_digital_link || "", s_producto_digital_plazo: s.s_producto_digital_plazo || "", s_producto_digital_observacion: s.s_producto_digital_observacion || ""
      } });
      S.log.unshift({ t: p.p_nombre, s: n, p: precio, id: id, nuevo: false, total: total });
      // si le cambiaste el precio, el stock que ya ten\u00edas tambi\u00e9n cambia de valor: se descuenta (o suma) esa diferencia
      contar(n, (Number(precio) || 0) * n + (setPrice ? (+s.s_cantidad || 0) * ((Number(precio) || 0) - (Number(s.s_precio) || 0)) : 0));
      say("ok", "Listo: <b>" + esc(p.p_nombre) + "</b> ahora tiene stock " + total + (setPrice ? " y precio " + money(precio) : "") + ".");
      renderLog(); existentes(c);
      $("#q").focus(); $("#q").select();
    } catch (e) { say("err", "No se pudo actualizar: " + esc(e.message)); }
    lock(false);
  }
  // ---- contador: desde que toc\u00e1s "Empezar a contar", suma solo las cartas nuevas que public\u00e1s (no el stock sumado ni las republicadas).
  // Queda guardado en esta compu y lo comparten todas las ventanas de la carga r\u00e1pida.
  function contar(u, v, correccion) {
    var k = ls.get("contador", null); if (!k) return;
    if (!correccion) k.n += 1; k.u += u; k.v += v; ls.set("contador", k); pintarCnt();
  }
  // costo del lote: cu\u00e1nto llev\u00e1s publicado contra lo que pagaste por el lote
  function cntObjetivo(k) {
    if (!k.costo) return "";
    var pct = Math.round(k.v / k.costo * 100), dif = k.v - k.costo;
    return ' \u00b7 <b style="color:' + (dif >= 0 ? "#4ade80" : "#fdba74") + '">' + pct + "% del costo</b> " +
      (dif >= 0 ? '<span style="color:#4ade80">(+' + money(dif) + " arriba)</span>" : "<span>(faltan " + money(-dif) + ")</span>");
  }
  function pintarCnt() {
    var el = $("#cnt"); if (!el) return;
    var k = ls.get("contador", null);
    if (!k) { el.innerHTML = '<button id="cntgo" title="Desde ahora suma todo lo que publiques">\u25b6 Empezar a contar</button>'; $("#cntgo").onclick = function () { ls.set("contador", { desde: Date.now(), n: 0, u: 0, v: 0 }); pintarCnt(); }; return; }
    var d = new Date(k.desde), p2 = function (x) { return (x < 10 ? "0" : "") + x; };
    el.innerHTML = "<span>Desde " + p2(d.getDate()) + "/" + p2(d.getMonth() + 1) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ": <b>" + k.n + "</b> carga" + (k.n === 1 ? "" : "s") + " (" + k.u + " u.) \u00b7 <b>" + money(k.v) + "</b>" + cntObjetivo(k) + "</span>" +
      '<input id="cco" type="number" min="0" step="1" placeholder="Costo del lote" title="Lo que te cost\u00f3 el lote: el contador te muestra cu\u00e1nto llev\u00e1s cargado contra ese costo"' + (k.costo ? ' value="' + k.costo + '"' : "") + ">" +
      '<input id="cmp" type="number" step="1" placeholder="$ a mano" title="Precio de algo que publicaste por afuera (negativo para corregir)"><input id="cmc" type="number" min="1" step="1" value="1" title="Cantidad"><button id="cms">Sumar</button>' +
      '<button id="cnt0" title="Vuelve a cero y empieza a contar desde ahora">Reiniciar</button><button id="cntx" title="Deja de contar">Parar</button>';
    var manual = function () {      // algo publicado por afuera de la carga r\u00e1pida
      var pr = Math.round(+$("#cmp").value), q = Math.max(1, Math.round(+$("#cmc").value) || 1);
      if (!pr) { $("#cmp").focus(); return; }
      contar(pr > 0 ? q : 0, pr * q, pr < 0);      // negativo: corrige el total sin sumar una carga
    };
    $("#cms").onclick = manual;
    $("#cco").onchange = function () { var kk = ls.get("contador", null); if (!kk) return; kk.costo = Math.max(0, Math.round(+this.value) || 0); ls.set("contador", kk); pintarCnt(); };
    $("#cmp").onkeydown = $("#cmc").onkeydown = function (e) { if (e.key === "Enter") manual(); };
    $("#cnt0").onclick = function () { ls.set("contador", { desde: Date.now(), n: 0, u: 0, v: 0 }); pintarCnt(); };
    $("#cntx").onclick = function () { ls.set("contador", null); pintarCnt(); };
  }
  window.addEventListener("storage", function (e) { if (e.key === "alumine-carga-contador") pintarCnt(); });     // otra ventana public\u00f3 algo
  // ---- bot\u00f3n "Actualizar cat\u00e1logo": corre la actualizaci\u00f3n r\u00e1pida (\u00faltimas 100) en GitHub con el token del facturador
  S.logAct = 0;
  function pintarUpd() { var b = $("#upd"); if (b && !b.disabled) b.classList.toggle("pend", S.log.length > S.logAct); }
  function avisoUpd(html, err) {
    var r = $("#res"); if (!r) return; var v = $("#updmsg"); if (v) v.remove();
    r.insertAdjacentHTML("afterbegin", '<div id="updmsg" class="msg' + (err ? " err" : "") + '" style="text-align:left;grid-column:1/-1">' + html + "</div>");
  }
  $("#upd").onclick = async function () {
    var b = this, tk = "";
    try { tk = JSON.parse(localStorage.getItem("alumine-factura-token")) || ""; } catch (e) {}
    var pasos = 'Entr\u00e1 a <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">tus tokens de GitHub</a>, abr\u00ed el del facturador (<b>Facturador Empretienda</b>), toc\u00e1 <b>Edit</b> y en <b>Repository access</b> agreg\u00e1 tambi\u00e9n <b>catalogo</b>. Guard\u00e1 y prob\u00e1 de nuevo.';
    if (!tk) return avisoUpd("Para este bot\u00f3n uso el mismo token de GitHub que el facturador, y en esta compu todav\u00eda no est\u00e1: abr\u00ed el facturador una vez y conectalo. Despu\u00e9s: " + pasos, true);
    b.disabled = true; b.textContent = "Enviando\u2026";
    try {
      var r = await fetch("https://api.github.com/repos/aluminetcg/catalogo/actions/workflows/actualizar.yml/dispatches", { method: "POST",
        headers: { Authorization: "Bearer " + tk, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
        body: JSON.stringify({ ref: "main", inputs: { modo: "ultimos", cantidad: "100" } }) });
      if (r.status === 404 || r.status === 403) throw new Error("perm");
      if (r.status === 401) throw new Error("El token de GitHub venci\u00f3 o no anda: reconectalo desde el facturador.");
      if (r.status !== 204) throw new Error("GitHub respondi\u00f3 " + r.status);
      S.logAct = S.log.length; b.classList.remove("pend");
      avisoUpd('Listo: la actualizaci\u00f3n con las \u00faltimas 100 ya arranc\u00f3. En unos minutos aparecen en el buscador de la tienda. <a href="https://github.com/aluminetcg/catalogo/actions/workflows/actualizar.yml" target="_blank" rel="noopener">Ver c\u00f3mo va</a>');
      b.textContent = "\u2713 Enviada";
      setTimeout(function () { b.disabled = false; b.textContent = "\u27f3 Actualizar cat\u00e1logo"; pintarUpd(); }, 60000);
      return;
    } catch (e) {
      avisoUpd(e.message === "perm" ? "GitHub no dej\u00f3: el token del facturador no tiene permiso sobre el cat\u00e1logo. " + pasos : esc(e.message), true);
    }
    b.disabled = false; b.textContent = "\u27f3 Actualizar cat\u00e1logo";
  };
  // ---- cobros pendientes por cliente: Empretienda solo lista las \u00f3rdenes; ac\u00e1 se agrupan y se suman por cliente
  var COB = { dias: +ls.get("cob-periodo", 60) || 60, list: null, abierto: {}, fuera: {}, esperando: false, q: "" };
  function cobVal(o, keys) { for (var i = 0; i < keys.length; i++) { var v = o[keys[i]]; if (v != null && v !== "" && typeof v !== "object") return v; } return ""; }
  function cobBusca(o, re) {
    for (var k in o) { var v = o[k]; if (re.test(k) && v != null && v !== "" && typeof v !== "object") return v; }
    for (var k2 in o) { var w = o[k2]; if (w && typeof w === "object" && !Array.isArray(w)) { var x = cobBusca2(w, re); if (x !== "") return x; } }
    return "";
  }
  function cobBusca2(o, re) { for (var k in o) { var v = o[k]; if (re.test(k) && v != null && v !== "" && typeof v !== "object") return v; } return ""; }
  function cobDatos(o) {
    var cl = o.cliente && typeof o.cliente === "object" ? o.cliente : {};
    var nom = [cobVal(cl, ["cl_nombre", "nombre"]) || cobVal(o, ["cl_nombre", "v_facturacion_nombre", "v_envio_nombre", "v_nombre"]),
               cobVal(cl, ["cl_apellido", "apellido"]) || cobVal(o, ["cl_apellido", "v_facturacion_apellido", "v_envio_apellido", "v_apellido"])].filter(Boolean).join(" ")
      || cobBusca(o, /nombre/i) || "(sin nombre)";
    var mail = String(cobVal(cl, ["cl_email", "email"]) || cobVal(o, ["cl_email", "v_email", "v_envio_email", "v_facturacion_email"]) || cobBusca(o, /e?mail/i) || "").trim();
    // productos siempre a precio de transferencia (10% menos): si la orden no lo ten\u00eda aplicado, se le hace el descuento ac\u00e1
    var bruto = +o.v_monto_bruto || 0, cup = 0;
    if (+o.v_cupon > 0) cup = +o.v_cupon_porcentaje > 0 ? bruto * o.v_cupon_porcentaje / 100 : +o.v_cupon_monto || 0;
    var yaDto = +o.v_metodo_pago_descuento_monto > 0;
    var prod = yaDto || !bruto ? +o.v_monto || 0 : Math.round((bruto - cup) * 0.9 * 100) / 100;
    // env\u00edo: cobrado en la orden, a acordar (sumar aparte), retiro en local o gratis
    var met = +o.v_metodo_envio, envC = o.v_envio_gratis ? 0 : +o.v_envio_costo || 0, envio;
    if (met === 2) envio = { t: "Retiro en local", m: 0 };
    else if (met === 7) envio = { t: "Sin env\u00edo", m: 0 };
    else if (met === 3) envio = { t: "Env\u00edo a acordar: sumar aparte", m: 0, aparte: true };
    else if (o.v_envio_gratis) envio = { t: "Env\u00edo gratis", m: 0 };
    else if (envC > 0) envio = { t: "Env\u00edo incluido " + money(envC), m: envC };
    else envio = { t: "Env\u00edo sin costo cargado: revis\u00e1", m: 0, aparte: true };
    var tot = prod + envio.m;
    var dni = String(cobVal(o, ["v_facturacion_numero_identificacion", "v_envio_numero_identificacion"]) || "").replace(/\D/g, "");
    var items = [];
    try { var cj = JSON.parse(o.v_arr_carrito_json || "{}"); Object.keys(cj).forEach(function (k) { items.push({ d: cj[k].nombre, c: +cj[k].cantidad || 1 }); }); } catch (e) {}
    var MET = { 1: "Mercado Env\u00edos", 2: "Retiro en local", 3: "Acordar env\u00edo", 4: "Andreani (Emprepack)", 5: "Env\u00edo personalizado", 6: "OCA", 7: "Email", 8: "Correo Argentino", 9: "E-Pick" };
    var dir = [[o.v_envio_calle, o.v_envio_numero].filter(Boolean).join(" "), o.v_envio_piso && "piso " + o.v_envio_piso, o.v_envio_dpto && "dto " + o.v_envio_dpto, o.v_envio_ciudad, o.v_envio_provincia, o.v_envio_postal && "CP " + o.v_envio_postal].filter(Boolean).join(", ");
    return { envEst: +o.v_estado_envio, metodo: MET[met] || "", dir: dir, items: items, prod: Math.round(prod * 100) / 100, envio: envio, ajustada: !yaDto && !!bruto, dni: dni, n: o.v_numero || o.number || o.id, f: String(cobVal(o, ["v_fecha", "created_at", "fecha"]) || ""), est: o.v_estado_pago, nom: nom.replace(/\s+/g, " ").trim(), mail: mail, tot: Math.round(tot * 100) / 100, raw: o };
  }
  function cobPeriodo() { return COB.dias <= 31 ? "del \u00faltimo mes" : "de los \u00faltimos " + COB.dias + " d\u00edas"; }
  async function cobCargar() {
    var box = $("#cob"); box.innerHTML = '<div class="msg">Trayendo las ventas sin archivar ' + cobPeriodo() + '\u2026</div>';
    var f = function (d) { return d.toISOString().slice(0, 19).replace("T", " "); };
    // las ventas del per\u00edodo elegido: \u00faltimo mes, 90 o 180 d\u00edas (Empretienda no acepta rangos muy largos)
    var todo = [], vistos = {}, vacios = 0, hastaT = Date.now() + 864e5;
    try {
      for (var tramo = 0; tramo < 1; tramo++) {
        var desdeT = hastaT - (COB.dias + 1) * 864e5, enTramo = 0, prim = null;
        for (var pg = 0; pg < 60; pg++) {
          var d;
          try { d = await api("/venta?page=" + pg + "&v_archivada=0&desde=" + encodeURIComponent(f(new Date(desdeT))) + "&hasta=" + encodeURIComponent(f(new Date(hastaT)))); }
          catch (e) { if (tramo === 0) throw e; d = []; vacios = 2; }        // fecha anterior a la tienda: termin\u00f3
          var arr = Array.isArray(d) ? d : (d && (d.ventas || d.data || d.rows || d.items)) || [];
          if (!arr.length) break;
          var k0 = arr[0].v_numero || arr[0].id; if (k0 === prim) break; prim = k0;
          var nuevos = 0;
          arr.forEach(function (o) { var k = o.v_numero || o.id; if (!vistos[k]) { vistos[k] = 1; todo.push(o); nuevos++; enTramo++; } });
          if (!nuevos) break;
          box.innerHTML = '<div class="msg">Trayendo ventas\u2026 ' + todo.length + "</div>";
        }
        vacios = enTramo ? 0 : vacios + 1;
        hastaT = desdeT;
      }
      COB.list = todo.map(cobDatos);
      cobPintar();
    } catch (e) { box.innerHTML = '<div class="msg err">No pude traer las ventas: ' + esc(e.message) + "</div>"; }
  }
  function cobPintar() {
    var box = $("#cob"); if (!COB.list) return;
    var envios = COB.modo === "env";
    var pend = COB.list.filter(function (v) { return envios ? v.est === 1 && v.envEst === 0 : v.est === 0 || (COB.esperando && v.est === -1); });
    var grupos = {}; COB.grupos = {};
    pend.forEach(function (v) { var k = v.dni || (v.mail || norm(v.nom)).toLowerCase(); (grupos[k] = grupos[k] || { k: k, nom: v.nom, mail: v.mail, dni: v.dni, vs: [] }).vs.push(v); });      // mismo DNI = mismo cliente aunque escriba el nombre distinto
    var gs = Object.keys(grupos).map(function (k) { var g = grupos[k]; g.tot = g.vs.reduce(function (a, v) { return a + v.tot; }, 0); return g; })
      .filter(function (g) { var q = norm(COB.q); return !q || norm(g.nom + " " + g.mail + " " + g.dni + " " + g.vs.map(function (v) { return v.n; }).join(" ")).indexOf(q) >= 0; })
      .sort(function (a, b) { return b.tot - a.tot; });
    var totAll = pend.reduce(function (a, v) { return a + v.tot; }, 0);
    var html = '<div class="cbar"><select id="cobmodo" style="padding:8px;border-radius:9px;border:1.5px solid #e3dfd3;font:inherit;font-weight:700"><option value="cob">\ud83d\udcb0 Cobros pendientes</option><option value="env"' + (envios ? " selected" : "") + '>\ud83d\udce6 Abonadas sin enviar</option></select>' +
      '<div class="ctot">' + (envios ? "Para enviar: <b>" + Object.keys(grupos).length + " paquete" + (Object.keys(grupos).length === 1 ? "" : "s") + "</b> \u00b7 " + pend.length + " \u00f3rdenes" : "Pendiente de cobro: <b>" + money(totAll) + "</b> \u00b7 " + pend.length + " \u00f3rdenes \u00b7 " + Object.keys(grupos).length + " clientes") + "</div>" +
      '<input type="search" id="cobq" placeholder="Buscar cliente, DNI o n\u00famero de orden" value="' + esc(COB.q) + '">' +
      (envios ? "" : '<label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="cobesp"' + (COB.esperando ? " checked" : "") + '> Incluir \u201cEsperando pago\u201d</label>') +
      '<select id="cobdias" title="Cu\u00e1nto para atr\u00e1s traer las ventas" style="padding:8px;border-radius:9px;border:1.5px solid #e3dfd3;font:inherit">' + [[30, "\u00daltimo mes"], [60, "\u00daltimos 60 d\u00edas"], [90, "\u00daltimos 90 d\u00edas"], [180, "\u00daltimos 180 d\u00edas"]].map(function (o) { return '<option value="' + o[0] + '"' + (COB.dias === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>" +
      '<button class="sec" id="cobre">Actualizar</button><button class="sec" id="cobx">Volver a la carga</button></div>';
    if (envios) {      // abonadas sin enviar: un paquete por cliente, con direcci\u00f3n y lo que va adentro; primero las que esperan hace m\u00e1s
      gs.forEach(function (g) { g.vs.sort(function (a, b) { return a.f < b.f ? -1 : 1; }); g.desde = g.vs[0].f; });
      gs.sort(function (a, b) { return a.desde < b.desde ? -1 : 1; });
      html += gs.length ? gs.map(function (g) {
        var ab = COB.abierto[g.k], v0 = g.vs[g.vs.length - 1], mets = g.vs.map(function (v) { return v.metodo; }).filter(function (m, i, a) { return m && a.indexOf(m) === i; });
        var dirs = g.vs.map(function (v) { return v.dir; }).filter(function (d, i, a) { return d && a.indexOf(d) === i; });
        var nItems = g.vs.reduce(function (a, v) { return a + v.items.reduce(function (b, it) { return b + it.c; }, 0); }, 0);
        return '<div class="cli"><div class="clh" data-k="' + esc(g.k) + '"><span>' + (ab ? "\u25be" : "\u25b8") + '</span><div><b>' + esc(g.nom) + "</b><br><small>" + esc([g.dni && "DNI " + g.dni, mets.join(" / ")].filter(Boolean).join(" \u00b7 ")) + " \u00b7 " + g.vs.length + " orden" + (g.vs.length === 1 ? "" : "es") + " \u00b7 esperando desde " + esc(g.desde.slice(0, 10)) + '</small></div><b class="m">' + nItems + " producto" + (nItems === 1 ? "" : "s") + "</b></div>" +
          (ab ? '<div class="clf" style="display:block;background:#fff">' + (dirs.length ? "\ud83d\udccd " + dirs.map(esc).join("<br>\ud83d\udccd ") + (dirs.length > 1 ? '<br><b style="color:#c2410c">Ojo: las \u00f3rdenes tienen direcciones distintas.</b>' : "") : "Sin direcci\u00f3n cargada") + (mets.length > 1 ? '<br><b style="color:#c2410c">Ojo: eligi\u00f3 m\u00e9todos de env\u00edo distintos.</b>' : "") + "</div><table>" +
            g.vs.map(function (v) {
              return '<tr><td style="width:70px;vertical-align:top"><a target="_blank" rel="noopener" href="https://panel.empretienda.com/listado-de-ventas/orden/' + encodeURIComponent(v.n) + '">#' + esc(v.n) + '</a><br><small style="color:#6a7080">' + esc(v.f.slice(0, 10)) + "</small></td><td>" +
                (v.items.length ? v.items.map(function (it) { return (it.c > 1 ? "<b>" + it.c + "\u00d7</b> " : "") + esc(it.d); }).join("<br>") : "<small>sin detalle</small>") + "</td></tr>";
            }).join("") + "</table>" : "") + "</div>";
      }).join("") : '<div class="msg">' + (pend.length ? "Ning\u00fan cliente coincide con la b\u00fasqueda." : "No hay \u00f3rdenes abonadas pendientes de env\u00edo. \ud83c\udf89") + "</div>";
      html += '<div class="hint" style="margin-top:10px">\u00d3rdenes abonadas con el env\u00edo pendiente, juntas por DNI (un paquete por cliente). Ventas ' + cobPeriodo() + '. Cuando lo despach\u00e1s, carg\u00e1 el env\u00edo en Empretienda como siempre y toc\u00e1 Actualizar.</div>';
    } else {
    html += gs.length ? gs.map(function (g) {
      var ab = COB.abierto[g.k], selT = g.vs.reduce(function (a, v) { return a + (COB.fuera[v.n] ? 0 : v.tot); }, 0), nSel = g.vs.filter(function (v) { return !COB.fuera[v.n]; }).length;
      COB.grupos[g.k] = g;
      // varias \u00f3rdenes del mismo cliente van juntas en un paquete: si una ya tiene el env\u00edo cobrado, alcanza
      var conEnv = g.vs.filter(function (v) { return !COB.fuera[v.n] && v.envio.m > 0; })[0];
      return '<div class="cli"><div class="clh" data-k="' + esc(g.k) + '"><span>' + (ab ? "\u25be" : "\u25b8") + '</span><div><b>' + esc(g.nom) + "</b><br><small>" + esc([g.dni && "DNI " + g.dni, g.mail].filter(Boolean).join(" \u00b7 ") || "sin DNI") + " \u00b7 " + g.vs.length + " orden" + (g.vs.length === 1 ? "" : "es") + '</small></div><b class="m">' + money(g.tot) + "</b></div>" +
        (ab ? "<table>" + g.vs.sort(function (a, b) { return a.f < b.f ? -1 : 1; }).map(function (v) {
          return '<tr><td style="width:30px"><input type="checkbox" data-n="' + esc(v.n) + '"' + (COB.fuera[v.n] ? "" : " checked") + '></td><td><a target="_blank" rel="noopener" href="https://panel.empretienda.com/listado-de-ventas/orden/' + encodeURIComponent(v.n) + '">#' + esc(v.n) + "</a></td><td>" + esc(v.f.slice(0, 16)) + "</td><td>" + (v.est === -1 ? "Esperando pago" : "Pendiente") + '<br><small style="color:' + (v.envio.aparte && !conEnv ? "#c2410c;font-weight:700" : "#6a7080") + '">' + esc(v.envio.aparte && conEnv && conEnv !== v ? "Va en el mismo paquete (env\u00edo cobrado en #" + conEnv.n + ")" : v.envio.t) + "</small>" + (v.ajustada ? '<br><small style="color:#6a7080">con 10% por transferencia</small>' : "") + '</td><td class="r">' + money(v.tot) + "</td></tr>";
        }).join("") + "</table>" + (!conEnv && g.vs.some(function (v) { return !COB.fuera[v.n] && v.envio.aparte; }) ? '<div class="clf" style="color:#c2410c;font-weight:700;background:#fff7ed">Hay env\u00edo a acordar: sum\u00e1 el costo del env\u00edo aparte.</div>' : "") + '<div class="clf"><span>Seleccionadas: <b>' + money(selT) + "</b></span>" +
          (COB.conf === g.k ? '<span>\u00bfMarcar ' + nSel + " orden" + (nSel === 1 ? "" : "es") + " como abonada" + (nSel === 1 ? "" : "s") + ' en Empretienda? <button class="go" style="padding:5px 12px;font-size:13px" data-si="' + esc(g.k) + '">S\u00ed, marcar</button> <button class="sec" data-no="1">No</button></span>'
            : nSel ? '<button class="sec" data-ab="' + esc(g.k) + '">\u2714 Colocar como abonadas (' + nSel + ")</button>" : "") + "</div>" : "") + "</div>";
    }).join("") : '<div class="msg">' + (pend.length ? "Ning\u00fan cliente coincide con la b\u00fasqueda." : "No hay cobros pendientes. \ud83c\udf89") + "</div>";
    html += '<div class="hint" style="margin-top:10px">El total de cada orden es a precio de transferencia (si la orden no ten\u00eda el 10% aplicado, se lo descuenta ac\u00e1) m\u00e1s el env\u00edo si ya estaba cobrado en la orden; los env\u00edos a acordar se marcan para sumarlos aparte. Se juntan por DNI. Ventas ' + cobPeriodo() + '. Cuando cobres, abr\u00ed el cliente, dej\u00e1 tildadas las que te pag\u00f3 y toc\u00e1 Colocar como abonadas.</div>';
    }
    box.innerHTML = html;
    $("#cobmodo").onchange = function () { COB.modo = this.value; COB.abierto = {}; COB.conf = null; cobPintar(); };
    $("#cobq").oninput = function () { COB.q = this.value; var pos = this.selectionStart; cobPintar(); var i = $("#cobq"); i.focus(); try { i.setSelectionRange(pos, pos); } catch (e) {} };
    if ($("#cobesp")) $("#cobesp").onchange = function () { COB.esperando = this.checked; cobPintar(); };
    $("#cobre").onclick = cobCargar;
    $("#cobdias").onchange = function () { COB.dias = +this.value; ls.set("cob-periodo", COB.dias); cobCargar(); };
    $("#cobx").onclick = cobCerrar;
    box.querySelectorAll(".clh").forEach(function (h) { h.onclick = function () { COB.abierto[h.dataset.k] = !COB.abierto[h.dataset.k]; cobPintar(); }; });
    box.querySelectorAll("input[data-n]").forEach(function (c) { c.onchange = function () { COB.fuera[c.dataset.n] = !c.checked; COB.conf = null; cobPintar(); }; });
    box.querySelectorAll("[data-ab]").forEach(function (b) { b.onclick = function () { COB.conf = b.dataset.ab; cobPintar(); }; });
    box.querySelectorAll("[data-no]").forEach(function (b) { b.onclick = function () { COB.conf = null; cobPintar(); }; });
    box.querySelectorAll("[data-si]").forEach(function (b) { b.onclick = function () { cobAbonar(COB.grupos[b.dataset.si], b); }; });
  }
  // "Colocar como abonada": la misma acci\u00f3n del panel de Empretienda, orden por orden
  async function cobAbonar(g, btn) {
    if (!g) return;
    var vs = g.vs.filter(function (v) { return !COB.fuera[v.n]; }), ok = 0, err = [];
    btn.disabled = true;
    for (var i = 0; i < vs.length; i++) {
      btn.textContent = "Marcando " + (i + 1) + " de " + vs.length + "\u2026";
      try { await api("/venta/" + encodeURIComponent(vs[i].n) + "/marcar-abonada", { method: "PUT" }); vs[i].est = 1; ok++; }
      catch (e) { err.push("#" + vs[i].n + ": " + e.message); }
    }
    COB.conf = null; cobPintar();
    var box = $("#cob");
    box.insertAdjacentHTML("afterbegin", '<div class="' + (err.length ? "err" : "ok") + '" style="margin-bottom:10px">' + (ok ? ok + " orden" + (ok === 1 ? "" : "es") + " de " + esc(g.nom) + " marcada" + (ok === 1 ? "" : "s") + " como abonada" + (ok === 1 ? "" : "s") + ". " : "") + (err.length ? "No se pudieron marcar: " + esc(err.join(" \u00b7 ")) : "") + "</div>");
  }
  // ---- valor del stock de toda la tienda (lo arma la actualizaci\u00f3n del cat\u00e1logo en data/inventario.json)
  async function invAbrir() {
    $("#main").hidden = true; var box = $("#cob"); box.hidden = false; S.invOn = true;
    box.innerHTML = '<div class="msg">Calculando\u2026</div>';
    try {
      var d = await fetch(PAGES + "data/inventario.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("todav\u00eda no est\u00e1: se arma en la pr\u00f3xima actualizaci\u00f3n del cat\u00e1logo"); return r.json(); });
      var t = d.total, h = d.hist || [], prev = h.length > 1 ? h[h.length - 2] : null;
      var tabla = function (tit, rows, max) {
        return '<table class="invt"><tr><th>' + tit + '</th><th class="r">Unidades</th><th class="r">Productos</th><th class="r">Valor</th><th class="r">%</th></tr>' +
          rows.slice(0, max || 99).map(function (r) { return "<tr><td>" + esc(r[0]) + '</td><td class="r">' + r[1].toLocaleString("es-AR") + '</td><td class="r">' + r[3].toLocaleString("es-AR") + '</td><td class="r"><b>' + money(r[2]) + '</b></td><td class="r">' + (t.v ? Math.round(r[2] / t.v * 1000) / 10 : 0) + "%</td></tr>"; }).join("") + "</table>";
      };
      box.innerHTML = '<div class="cbar"><div class="ctot"><b style="font-size:17px;color:inherit">Stock de toda la tienda</b> <small style="color:#6a7080">al ' + esc(d.fecha) + '</small></div><button class="sec" id="invx">Volver a la carga</button></div>' +
        '<div class="inv"><div><small>Valor a precio de lista</small><b>' + money(t.v) + "</b>" + (prev ? "<small>" + (t.v - prev[2] >= 0 ? "+" : "\u2212") + money(Math.abs(t.v - prev[2])) + " desde " + esc(prev[0]) + "</small>" : "") + "</div>" +
        "<div><small>Valor con transferencia</small><b>" + money(t.vt) + "</b></div>" +
        "<div><small>Unidades en stock</small><b>" + t.u.toLocaleString("es-AR") + "</b><small>" + t.prod.toLocaleString("es-AR") + " productos con stock</small></div></div>" +
        tabla("Juego", d.game) + tabla("Tipo de producto", d.kind) + tabla("Categor\u00eda (las 25 que m\u00e1s valen)", d.set, 25) +
        (h.length > 1 ? '<table class="invt"><tr><th>D\u00eda</th><th class="r">Unidades</th><th class="r">Valor</th></tr>' + h.slice(-15).reverse().map(function (x) { return "<tr><td>" + esc(x[0]) + '</td><td class="r">' + x[1].toLocaleString("es-AR") + '</td><td class="r">' + money(x[2]) + "</td></tr>"; }).join("") + "</table>" : "") +
        '<div class="hint">Stock \u00d7 precio de cada publicaci\u00f3n con stock, seg\u00fan la \u00faltima actualizaci\u00f3n del cat\u00e1logo. Guarda un registro por d\u00eda para ver c\u00f3mo cambia.</div>';
    } catch (e) { box.innerHTML = '<div class="msg err">No pude traer el valor del stock: ' + esc(e.message) + '</div><div class="cbar"><button class="sec" id="invx">Volver a la carga</button></div>'; }
    $("#invx").onclick = cobCerrar;
  }
  $("#invb").onclick = function () { S.invOn && !$("#cob").hidden ? cobCerrar() : invAbrir(); };
  function cobAbrir() { S.invOn = false; $("#main").hidden = true; $("#cob").hidden = false; if (!COB.list) cobCargar(); else cobPintar(); }
  function cobCerrar() { $("#cob").hidden = true; $("#main").hidden = false; if (S.invOn) { S.invOn = false; if (COB.list) cobPintar(); else $("#cob").innerHTML = ""; } }
  $("#cobb").onclick = function () { S.invOn || $("#cob").hidden ? cobAbrir() : cobCerrar(); };
  // stock con flechitas (+ / \u2212): as\u00ed no se confunde con el precio
  root.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".stp button"); if (!b) return;
    var i = b.parentNode.querySelector("input"); i.value = Math.max(1, Math.min(99, (parseInt(i.value, 10) || 1) + (+b.dataset.d)));
  });
  function renderLog() {
    pintarUpd();
    var el = $("#log"); if (!el) return;
    el.innerHTML = S.log.length ? "<b>Cargadas en esta sesi\u00f3n (" + S.log.length + ")</b><br>" + S.log.slice(0, 30).map(function (l) {
      return (l.re ? "Republicada: " : l.nuevo ? "Nueva: " : "Stock +" + l.s + " \u2192 " + l.total + ": ") + (l.id ? '<a target="_blank" href="/productos/editar/' + l.id + '">' + esc(l.t) + "</a>" : esc(l.t)) + (l.nuevo ? " (stock " + l.s + ", " + money(l.p) + ")" : "");
    }).join("<br>") + '<br><br>Cuando termines, toc\u00e1 <b>\u27f3 Actualizar cat\u00e1logo</b> (arriba) para que aparezcan en el buscador.' : "";
  }

  // ------------------------------------------------------------------ eventos
  var tq;
  $("#q").addEventListener("input", function () { clearTimeout(tq); tq = setTimeout(search, 150); });
  $("#q").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { var first = root.querySelector(".t"); if (first) first.click(); }
  });
  $("#res").addEventListener("click", function (e) {
    var t = e.target.closest(".t"); if (!t) return;
    if (t.dataset.l === "cdd") { if (S.cddC) showDetail(S.cddC); return; }
    if (t.dataset.l === "cman") { var mq = S.comQ, mc = ["mtman", mq.serie, mq.num, 0, "", {}]; mc.L = "comic"; mc.year = mq.year; showDetail(mc); return; }
    if (t.dataset.l === "cser") { var se = (S.comSer || [])[+t.dataset.i]; if (se) buscarComic("", se.id); return; }
    if (t.dataset.l === "comic") { if ((S.comRes || [])[+t.dataset.i]) showDetail(S.comRes[+t.dataset.i]); return; }
    if (t.dataset.l === "cn" && t.dataset.i !== undefined) { if (S.cnRes[+t.dataset.i]) showDetail(S.cnRes[+t.dataset.i]); return; }
    var c = S.idx[t.dataset.l].cards.filter(function (x) { return x[0] == t.dataset.pid; })[0]; if (c) showDetail(c);
  });
  $("#lang").onchange = async function () { S.lang = this.value; $("#q").placeholder = S.lang === "cdd" ? "Nombre en ingl\u00e9s y n\u00famero: scyther 123 prism, professor oak tv7\u2026" : S.lang === "comic" ? "Serie y n\u00famero: amazing spider-man 300, x-men 1 1991\u2026" : "N\u00famero y/o nombre: 143/128, kommo-o 143, charizard 151\u2026"; ls.set("lang", S.lang); S.sel = null; try { await loadAll(); search(); } catch (e) { $("#res").innerHTML = '<div class="msg err">' + esc(e.message) + "</div>"; } };
  pintarCnt();
  $("#mult").onchange = function () { S.mult = Math.max(0.1, +this.value || 1); ls.set("mult", S.mult); if (S.sel && $("#pk")) $("#pk").onchange(); };

  window.__alumineCarga = { open: function () { host.hidden = false; $("#q").focus(); } };

  (async function init() {
    try {
      var meta = await fetch(PAGES + "data/singles/meta.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
      S.usd = meta.usd || 0;
      $("#dolar").textContent = S.usd ? "D\u00f3lar " + (meta.usd_kind || "oficial") + " " + money(S.usd) : "Sin d\u00f3lar: pon\u00e9 el precio a mano";
      await token();
      S.cats = flatCats(await api("/categoria"), [], []);
      await loadAll();
      if (S.lang === "comic") { $("#q").placeholder = "Serie y n\u00famero: amazing spider-man 300, x-men 1 1991\u2026"; searchComic(); }
      else if (S.lang === "cdd") { $("#q").placeholder = "Nombre en ingl\u00e9s y n\u00famero: scyther 123 prism, professor oak tv7\u2026"; searchCdd(); }
      else $("#res").innerHTML = '<div class="msg">Escrib\u00ed el n\u00famero de la carta (por ejemplo 143/128) o parte del nombre.</div>';
      $("#q").focus();
    } catch (e) { $("#res").innerHTML = '<div class="msg err">' + esc(e.message) + "</div>"; }
  })();
})();
