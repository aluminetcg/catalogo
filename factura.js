/* Facturador ARCA para el panel de Empretienda (ALUMINETCG).
   Se abre con el marcador "Facturar" estando en el detalle de una orden (panel.empretienda.com).
   Lee los datos de la orden de la pantalla, deja revisarlos y dispara el workflow "Facturar" del repo
   privado aluminetcg/facturador (que tiene el certificado). Después trae el PDF con el CAE. */
(function () {
  "use strict";
  var old = document.getElementById("alumine-factura");
  if (old) old.remove();

  var REPO = "https://api.github.com/repos/aluminetcg/facturador";
  var PROD_LISTO = true;       // pasa a true cuando esté el certificado de producción
  var host = document.createElement("div");
  host.id = "alumine-factura";
  host.style.cssText = "position:fixed;inset:0;z-index:2147483000";
  document.body.appendChild(host);
  var root = host.attachShadow({ mode: "open" });

  var ls = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem("alumine-factura-" + k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { if (v == null) localStorage.removeItem("alumine-factura-" + k); else localStorage.setItem("alumine-factura-" + k, JSON.stringify(v)); } catch (e) {} }
  };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function num(s) { s = String(s || "").replace(/[^\d,.-]/g, ""); return parseFloat(s.replace(/\./g, "").replace(",", ".")) || 0; }
  function plata(v) { return "$" + v.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  var CSS = '<style>*{box-sizing:border-box}.bg{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:30px 12px;font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#222}' +
    '.box{background:#fff;border-radius:14px;width:min(760px,100%);padding:20px 22px;box-shadow:0 20px 60px rgba(0,0,0,.35)}h2{margin:0 0 4px;font-size:20px}.sub{color:#666;margin-bottom:14px}' +
    'label{display:block;font-size:12px;color:#555;margin:10px 0 3px}input,select{width:100%;padding:7px 9px;border:1px solid #ccc;border-radius:8px;font:inherit}.row{display:flex;gap:10px}.row>*{flex:1;min-width:0}' +
    'table{width:100%;border-collapse:collapse;margin-top:6px}td,th{padding:4px;border-bottom:1px solid #eee;text-align:left;font-size:13px}th{font-size:12px;color:#555}td input{padding:5px 7px}' +
    '.tot{text-align:right;font-size:18px;font-weight:700;margin:12px 0}.btns{display:flex;gap:10px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap}' +
    'button{padding:9px 16px;border-radius:8px;border:1px solid #bbb;background:#fff;font:inherit;cursor:pointer}button.ok{background:#4caf50;border-color:#4caf50;color:#fff;font-weight:600}button:disabled{opacity:.5;cursor:default}' +
    '.x{border:0;font-size:18px;padding:2px 8px}.msg{padding:10px 12px;border-radius:8px;margin-top:12px}.err{background:#fdecea;color:#a12}.info{background:#eef5ff}.bien{background:#e8f6ea}' +
    '.prueba{background:#fff4d6;border:1px solid #f0c040;padding:6px 10px;border-radius:8px;margin-bottom:8px;font-size:13px}a{color:#1a6fc4}</style>';

  function pantalla(html) {
    root.innerHTML = CSS + '<div class="bg"><div class="box">' + html + "</div></div>";
    var c = root.querySelector("[data-cerrar]");
    if (c) c.onclick = function () { host.remove(); };
  }

  if (location.hostname !== "panel.empretienda.com") {
    pantalla('<h2>Facturar</h2><p>Abrí una orden en <b>panel.empretienda.com</b> (Ventas → la orden) y tocá de nuevo el marcador.</p><div class="btns"><button data-cerrar>Cerrar</button></div>');
    return;
  }

  // ------------------------------------------------------------------ token de GitHub (lo pega el usuario)
  var TOKEN = ls.get("token", "");
  function pedirToken(error) {
    pantalla('<h2>Conectar el facturador</h2><div class="sub">Se hace una sola vez en esta compu.</div>' +
      (error ? '<div class="msg err">' + esc(error) + "</div>" : "") +
      '<ol style="padding-left:18px"><li>Entrá a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → Fine-grained token nuevo</a>.</li>' +
      '<li>Nombre: <b>Facturador Empretienda</b>. Vencimiento: el que quieras (por ej. 1 año).</li>' +
      '<li>Resource owner: <b>aluminetcg</b>. Repository access: <b>Only select repositories</b> → <b>facturador</b>.</li>' +
      '<li>Permissions → Repository permissions: <b>Actions: Read and write</b> y <b>Contents: Read-only</b>.</li>' +
      '<li>Generate token, copialo y pegalo acá abajo.</li></ol>' +
      '<label>Token</label><input type="password" id="tk" autocomplete="off" placeholder="github_pat_...">' +
      '<div class="btns"><button data-cerrar>Cancelar</button><button class="ok" id="g">Guardar</button></div>');
    root.getElementById("g").onclick = function () {
      var t = root.getElementById("tk").value.trim();
      if (!t) return;
      TOKEN = t;
      gh("").then(function () { ls.set("token", t); iniciar(); })["catch"](function (e) { TOKEN = ""; pedirToken("Ese token no funcionó: " + e.message); });
    };
  }
  function gh(path, opt) {
    opt = opt || {};
    var h = { Authorization: "Bearer " + TOKEN, Accept: opt.raw ? "application/vnd.github.raw" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
    return fetch(REPO + path + (opt.method ? "" : (path.indexOf("?") < 0 ? "?" : "&") + "t=" + Date.now()),
      { method: opt.method || "GET", headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined, cache: "no-store" })
      .then(function (r) {
        if (r.status === 404 && opt.ok404) return null;
        if (r.status === 401 || r.status === 403) { ls.set("token", null); throw new Error("GitHub rechazó el token (" + r.status + "). Volvé a conectarlo."); }
        if (!r.ok) return r.text().then(function (t) { throw new Error("GitHub " + r.status + ": " + t.slice(0, 200)); });
        return opt.raw ? r.blob() : r.status === 204 ? {} : r.json();
      });
  }

  // ------------------------------------------------------------------ leer la orden de la pantalla
  function leerOrden() {
    var txt = document.body.innerText, L = txt.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
    var o = { venta: "", nombre: "", doc: "", domicilio: "", cond_venta: "", items: [] };
    var m = txt.match(/Orden\s*#\s*(\d+)/);
    if (m) o.venta = m[1];
    m = txt.match(/\b(\d{2})\/(\d{2})\/(\d{2}|\d{4})\s+\d{1,2}:\d{2}/);      // fecha de la orden: 25/11/26 22:40
    if (m) o.fecha = (m[3].length === 2 ? "20" + m[3] : m[3]) + "-" + m[2] + "-" + m[1];
    function despues(titulo, campo) {      // "campo: valor" dentro de la sección que empieza en "titulo"
      var i = L.findIndex(function (l) { return l.indexOf(titulo) === 0; });
      if (i < 0) return "";
      for (var j = i + 1; j < Math.min(L.length, i + 40); j++) {
        var mm = L[j].match(new RegExp("^" + campo + "\\s*:\\s*(.*)$", "i"));
        if (mm) return mm[1].trim();
      }
      return "";
    }
    o.nombre = despues("Información de facturación", "Nombre completo") || despues("Enviar a", "Nombre completo");
    o.doc = (despues("Información de facturación", "(?:DNI|CUIT|CUIL|Documento)") || despues("Enviar a", "(?:DNI|CUIT|CUIL)")).replace(/\D/g, "");
    var calle = despues("Dirección de envío", "Calle"), nro = despues("Dirección de envío", "Número"),
      ciudad = despues("Dirección de envío", "Ciudad"), prov = despues("Dirección de envío", "Provincia");
    o.domicilio = [[calle, nro].filter(function (s) { return s && s !== "-"; }).join(" "), ciudad, prov].filter(Boolean).join(", ");
    m = txt.match(/Pago\s*:\s*([^\n]+)/);
    var pago = m ? m[1] : "";
    o.cond_venta = /transf/i.test(pago) ? "Transferencia Bancaria" : /efectivo|contado|local/i.test(pago) ? "Contado"
      : /d[eé]bito/i.test(pago) ? "Tarjeta de Débito" : /cr[eé]dito/i.test(pago) ? "Tarjeta de Crédito" : "Otros medios de pago electrónico";

    // productos: "3 x Nombre" ... "$29.067,00" entre "Detalle de la orden" y "Subtotal"
    var i0 = L.findIndex(function (l) { return /^Detalle de la orden/i.test(l); });
    var i1 = L.findIndex(function (l, k) { return k > i0 && /^Subtotal/i.test(l); });
    var cur = null;
    if (i0 >= 0) for (var k = i0 + 1; k < (i1 > 0 ? i1 : L.length); k++) {
      var l = L[k], q = l.match(/^(\d+)\s*x\s+(.+?)(?:\s+\$\s*([\d.]+,\d{2}))?$/);
      if (q) {
        cur = { d: q[2].trim(), c: +q[1], tot: q[3] ? num(q[3]) : 0 };
        o.items.push(cur);
        continue;
      }
      var pr = l.match(/^-?\$\s*-?[\d.]+,\d{2}$/);
      if (pr && cur && !cur.tot) cur.tot = num(l);
    }
    o.items.forEach(function (it) { it.p = it.c ? Math.round(it.tot / it.c * 100) / 100 : it.tot; delete it.tot; });
    // envío y descuentos (después de "Subtotal", antes de "Total")
    var it2 = L.findIndex(function (l, k) { return k > i1 && /^Total\b/i.test(l); });
    for (k = i1 + 1; i1 > 0 && k < (it2 > 0 ? it2 : i1 + 12); k++) {
      var et = L[k], val = null, mm2 = et.match(/^(.*?)\s+(-?\$\s*-?[\d.]+,\d{2})$/);
      if (mm2) { et = mm2[1]; val = mm2[2]; } else if (L[k + 1] && /^-?\$\s*-?[\d.]+,\d{2}$/.test(L[k + 1])) { val = L[k + 1]; k++; }
      if (val == null) continue;
      var v = num(val);
      if (/env[ií]o/i.test(et) && v > 0) o.items.push({ d: "Envío", c: 1, p: v });
      else if (/transf/i.test(et) && v) o.dtoTransf = (o.dtoTransf || 0) + Math.abs(v);
      else if (/descuento|cup[oó]n|bonif/i.test(et) && v) o.items.push({ d: et, c: 1, p: -Math.abs(v) });
    }
    if (o.dtoTransf) repartir(o.items, o.dtoTransf);
    m = txt.match(/\bTotal\s*\n?\s*\$\s*([\d.]+,\d{2})/);
    o.total_pantalla = m ? num(m[1]) : 0;
    return o;
  }

  // El descuento por pagar con transferencia no va como l\u00ednea aparte: se reparte en el precio de los productos
  // (no en el env\u00edo), as\u00ed la factura muestra el precio final de cada uno y el total queda igual a lo que se cobr\u00f3.
  function repartir(items, dto) {
    var prods = items.filter(function (it) { return it.p > 0 && it.d !== "Env\u00edo"; });
    var base = prods.reduce(function (a, it) { return a + it.c * it.p; }, 0);
    if (!base || dto >= base) return;
    var meta = Math.round((base - dto) * 100), f = (base - dto) / base;
    prods.forEach(function (it) { it.p = Math.round(it.p * f * 100) / 100; });
    var dif = meta - Math.round(prods.reduce(function (a, it) { return a + it.c * it.p; }, 0) * 100);    // centavos que faltan o sobran por redondeo
    if (!dif) return;
    var uno = prods.filter(function (it) { return it.c === 1; })[0];
    if (uno) { uno.p = Math.round(uno.p * 100 + dif) / 100; return; }
    var it = prods[0];                       // todos con cantidad > 1: se separa una unidad para ajustar los centavos
    it.c -= 1;
    items.splice(items.indexOf(it) + 1, 0, { d: it.d, c: 1, p: Math.round(it.p * 100 + dif) / 100 });
  }

  // ------------------------------------------------------------------ pantalla principal
  var ENT = PROD_LISTO ? ls.get("entorno", "prod") : "homo";
  function carpeta() { return "/contents/facturas/" + ENT; }

  function iniciar() {
    if (!TOKEN) return pedirToken();
    var o = leerOrden();
    if (!o.venta) return ultimas();       // fuera de una orden: muestra las últimas facturadas
    pantalla('<h2>Orden #' + esc(o.venta) + '</h2><div class="msg info">Revisando si ya tiene factura…</div>');
    gh(carpeta() + "/venta-" + o.venta + ".json", { raw: true, ok404: true }).then(function (b) {
      if (!b) return opciones(o);
      return b.text().then(function (t) { yaFacturada(o, JSON.parse(t)); });
    })["catch"](function (e) { /token/i.test(e.message) ? pedirToken(e.message) : opciones(o, e.message); });
  }

  // últimas facturas emitidas, ordenadas por número de orden (al facturar varias a la vez, el número de factura puede quedar cruzado)
  function ultimasDatos(n) {
    return gh(carpeta()).then(function (fs) {
      var vs = (fs || []).map(function (f) { var m = f.name.match(/^venta-(\d+)\.json$/); return m ? +m[1] : 0; }).filter(Boolean).sort(function (a, b) { return b - a; }).slice(0, n || 6);
      return Promise.all(vs.map(function (v) { return gh(carpeta() + "/venta-" + v + ".json", { raw: true, ok404: true }).then(function (b) { return b ? b.text().then(function (t) { var f = JSON.parse(t); f.venta = v; return f; }) : null; }); }));
    }).then(function (l) { return l.filter(Boolean).sort(function (a, b) { return b.venta - a.venta; }); });     // por número de orden, la m\u00e1s alta primero
  }
  function nroF(f) { return String(f.pto_vta).padStart(5, "0") + "-" + String(f.nro).padStart(8, "0"); }
  function fechaF(f) { var x = String(f.fecha || ""); return x.length === 8 ? x.slice(6) + "/" + x.slice(4, 6) + "/" + x.slice(0, 4) : x; }
  function ultimas() {
    pantalla('<h2>Últimas facturas</h2><div class="msg info">Buscando…</div>');
    ultimasDatos(8).then(function (l) {
      pantalla('<div style="display:flex;justify-content:space-between;align-items:center"><h2>Últimas facturas</h2><button class="x" data-cerrar>×</button></div>' +
        (ENT === "homo" ? '<div class="prueba">Modo PRUEBA (homologación)</div>' : "") +
        (l.length ? '<div class="msg bien">La orden más alta facturada es la <b>#' + l[0].venta + "</b> (Factura C " + nroF(l[0]) + ", " + fechaF(l[0]) + ")</div>" +
          '<table style="width:100%;border-collapse:collapse;font-size:13px">' + l.map(function (f) {
            return '<tr style="border-top:1px solid #eee"><td style="padding:6px 4px"><b>#' + f.venta + '</b></td><td>' + nroF(f) + "</td><td>" + fechaF(f) + "</td><td>" + esc(f.nombre || "") + '</td><td style="text-align:right">' + plata(f.total) + '</td><td><button data-pdf="' + f.venta + '" style="padding:3px 8px;font-size:12px">PDF</button></td></tr>';
          }).join("") + "</table>" : '<div class="msg info">Todavía no hay facturas.</div>') +
        '<p class="sub" style="margin-top:12px">Para facturar, abrí el detalle de una venta (donde dice <b>Orden #…</b>) y tocá el marcador.</p><div class="btns"><button data-cerrar>Cerrar</button></div>');
      root.querySelectorAll("[data-pdf]").forEach(function (b) { b.onclick = function () { bajarPdf("facturas/" + ENT + "/venta-" + b.dataset.pdf + ".pdf", b.dataset.pdf); }; });
    })["catch"](function (e) { /token/i.test(e.message) ? pedirToken(e.message) : pantalla('<h2>Últimas facturas</h2><div class="msg err">' + esc(e.message) + '</div><div class="btns"><button data-cerrar>Cerrar</button></div>'); });
  }

  // primero: ¿con los datos del cliente o anónima?
  function opciones(o, aviso) {
    var t = o.items.reduce(function (s, it) { return s + it.c * it.p; }, 0);
    var big = 'style="display:block;width:100%;text-align:left;padding:14px 16px;margin-top:10px;border-radius:10px"';
    pantalla('<div style="display:flex;justify-content:space-between;align-items:center"><h2>Facturar orden #' + esc(o.venta) + '</h2><button class="x" data-cerrar>×</button></div>' +
      '<div class="sub">' + esc(o.nombre || "Cliente sin nombre") + " · " + plata(Math.round(t * 100) / 100) + "</div>" +
      (aviso ? '<div class="msg err">' + esc(aviso) + "</div>" : "") +
      '<div class="sub" id="ultf" style="margin-top:4px">Orden más alta facturada: …</div>' +
      (ENT === "homo" ? '<div class="prueba">Modo PRUEBA (homologación): las facturas no tienen validez. Lo cambiás en el paso siguiente.</div>' : "") +
      '<button ' + big + ' id="cli"><b>👤 Con los datos del cliente</b><br><small>Nombre, ' + (o.doc ? (o.doc.length === 11 ? "CUIT " : "DNI ") + esc(o.doc) : "documento") + " y domicilio de la orden</small></button>" +
      '<button ' + big + ' id="anon"><b>🧾 Anónima (consumidor final)</b><br><small>Sin nombre ni documento — válido para ventas de menos de $10.000.000</small></button>' +
      '<button ' + big + ' id="sinenv"' + (o.items.some(function (it) { return it.d === "Envío"; }) ? "" : " hidden") + '><b>📦 Con datos del cliente, sin el envío</b><br><small>Si el envío lo cobra / factura el correo aparte</small></button>' +
      '<div class="btns"><button data-cerrar>Cancelar</button></div>');
    ultimasDatos(3).then(function (l) { var e = root.getElementById("ultf"); if (e) e.innerHTML = l.length ? "Orden más alta facturada: <b>#" + l[0].venta + "</b> (" + fechaF(l[0]) + ")" : "Todavía no hay facturas"; })["catch"](function () { var e = root.getElementById("ultf"); if (e) e.remove(); });
    root.getElementById("cli").onclick = function () { formulario(o, aviso); };
    root.getElementById("anon").onclick = function () { o.nombre = "Consumidor final"; o.doc = ""; o.domicilio = ""; o.anon = true; formulario(o, aviso); };
    root.getElementById("sinenv").onclick = function () { o.items = o.items.filter(function (it) { return it.d !== "Envío"; }); o.total_pantalla = 0; formulario(o, aviso); };
  }

  function yaFacturada(o, f) {
    pantalla('<h2>Orden #' + esc(o.venta) + " ya facturada</h2>" + (ENT === "homo" ? '<div class="prueba">Modo PRUEBA (homologación)</div>' : "") +
      '<div class="msg bien">Factura C <b>' + String(f.pto_vta).padStart(5, "0") + "-" + String(f.nro).padStart(8, "0") + "</b> · " + plata(f.total) +
      "<br>CAE " + esc(f.cae) + " · " + esc(f.nombre) + "</div>" +
      '<div class="btns"><button data-cerrar>Cerrar</button><button class="ok" id="pdf">Descargar PDF</button></div>');
    root.getElementById("pdf").onclick = function () { bajarPdf("facturas/" + ENT + "/venta-" + o.venta + ".pdf", o.venta); };
  }

  function hoyStr(d) { d = d || new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function fechaLim() { return hoyStr(new Date(Date.now() - 5 * 864e5)); }      // ARCA acepta hasta 5 días para atrás
  function fechaDefault(o) {      // la de la orden; si es más vieja que lo que acepta ARCA, la más vieja posible
    if (o.fechaElegida) return o.fechaElegida;
    var lim = fechaLim();
    if (!o.fecha || o.fecha > hoyStr()) return hoyStr();
    return o.fecha < lim ? lim : o.fecha;
  }
  function formulario(o, aviso) {
    var docTipo = o.anon ? 99 : o.doc.length === 11 ? 80 : o.doc ? 96 : 99;
    var filas = o.items.map(function (it, i) {
      return '<tr><td><input data-i="' + i + '" data-k="d" value="' + esc(it.d) + '"></td><td style="width:70px"><input data-i="' + i + '" data-k="c" type="number" step="1" value="' + it.c + '"></td>' +
        '<td style="width:120px"><input data-i="' + i + '" data-k="p" type="number" step="0.01" value="' + it.p + '"></td><td style="width:100px;text-align:right" data-sub="' + i + '"></td><td style="width:30px"><button class="x" data-del="' + i + '">×</button></td></tr>';
    }).join("");
    pantalla('<div style="display:flex;justify-content:space-between;align-items:center"><h2>Facturar orden #' + esc(o.venta) + '</h2><button class="x" data-cerrar>×</button></div>' +
      '<div class="sub">Factura C · ' + (o.anon ? "anónima (consumidor final)" : "con datos del cliente") + ' · revisá antes de emitir · <a href="#" id="volver">← cambiar opción</a></div>' +
      (aviso ? '<div class="msg err">' + esc(aviso) + "</div>" : "") +
      '<label>Entorno</label><select id="ent"><option value="homo">Prueba (homologación, sin validez)</option><option value="prod"' + (PROD_LISTO ? "" : " disabled") + '>REAL (producción)' + (PROD_LISTO ? "" : " — falta el certificado real") + '</option></select>' +
      '<div class="row"><div><label>Cliente</label><input id="nombre" value="' + esc(o.nombre) + '"></div>' +
      '<div style="flex:.5"><label>Documento</label><select id="dt"><option value="96">DNI</option><option value="80">CUIT</option><option value="86">CUIL</option><option value="99">Sin identificar</option></select></div>' +
      '<div style="flex:.6"><label>Número</label><input id="dn" value="' + esc(o.doc) + '"></div></div>' +
      '<div class="row"><div><label>Domicilio</label><input id="dom" value="' + esc(o.domicilio) + '"></div><div style="flex:.35"><label>Fecha</label><input id="fe" type="date" min="' + fechaLim() + '" max="' + hoyStr() + '" value="' + esc(fechaDefault(o)) + '">' + (o.fecha && o.fecha < fechaLim() ? '<div class="sub" style="font-size:11px">La orden es del ' + esc(o.fecha.split("-").reverse().join("/")) + ': ARCA acepta hasta 5 días atrás.</div>' : "") + '</div><div style="flex:.5"><label>Condición de venta</label><select id="cv">' + ["Otros medios de pago electrónico", "Transferencia Bancaria", "Contado", "Tarjeta de Débito", "Tarjeta de Crédito", "Cuenta Corriente", "Otra"].map(function (v) {
        return "<option" + (v === o.cond_venta ? " selected" : "") + ">" + v + "</option>"; }).join("") + '</select></div></div>' +
      '<table><thead><tr><th>Producto / Servicio</th><th>Cant.</th><th>Precio unit.</th><th style="text-align:right">Subtotal</th><th></th></tr></thead><tbody>' + filas + "</tbody></table>" +
      '<button id="add" style="margin-top:6px;font-size:13px">+ Agregar línea</button>' +
      '<div class="tot" id="tot"></div><div id="dif"></div><div id="msg"></div>' +
      '<div class="btns"><button data-cerrar>Cancelar</button><button class="ok" id="go">Emitir factura</button></div>');
    var $ = function (id) { return root.getElementById(id); };
    $("ent").value = ENT;
    $("volver").onclick = function (e) { e.preventDefault(); o.anon = false; iniciar(); };
    $("dt").value = String(docTipo);
    function total() {
      var t = 0;
      o.items.forEach(function (it, i) { var s = it.c * it.p; t += s; var td = root.querySelector('[data-sub="' + i + '"]'); if (td) td.textContent = plata(s); });
      t = Math.round(t * 100) / 100;
      $("tot").textContent = "Total " + plata(t);
      $("dif").innerHTML = o.total_pantalla && Math.abs(o.total_pantalla - t) > 0.01
        ? '<div class="msg err">Ojo: el total de la orden en Empretienda es ' + plata(o.total_pantalla) + ". Revisá las líneas.</div>" : "";
      $("go").textContent = ($("ent").value === "prod" ? "Emitir factura REAL por " : "Emitir factura de PRUEBA por ") + plata(t);
      return t;
    }
    root.querySelectorAll("tbody input").forEach(function (inp) {
      inp.oninput = function () { var it = o.items[+inp.dataset.i]; it[inp.dataset.k] = inp.dataset.k === "d" ? inp.value : parseFloat(inp.value) || 0; total(); };
    });
    root.querySelectorAll("[data-del]").forEach(function (b) { b.onclick = function () { o.items.splice(+b.dataset.del, 1); guardarCampos(); formulario(o); }; });
    $("add").onclick = function () { guardarCampos(); o.items.push({ d: "", c: 1, p: 0 }); formulario(o); };
    function guardarCampos() { o.fechaElegida = $("fe").value; o.nombre = $("nombre").value; o.doc = $("dn").value; o.domicilio = $("dom").value; o.cond_venta = $("cv").value; }
    $("ent").onchange = function () {
      ENT = $("ent").value; ls.set("entorno", ENT); guardarCampos(); iniciar();
    };
    total();
    $("go").onclick = function () {
      guardarCampos();
      var t = total(), items = o.items.filter(function (it) { return it.d.trim() && it.c && it.p; });
      if (t <= 0 || !items.length) { $("msg").innerHTML = '<div class="msg err">El total tiene que ser mayor a 0.</div>'; return; }
      var dt = +$("dt").value, dn = o.doc.replace(/\D/g, "");
      if (dt !== 99 && !dn) { $("msg").innerHTML = '<div class="msg err">Falta el número de documento (o elegí "Sin identificar").</div>'; return; }
      if (dt === 80 && dn.length !== 11) { $("msg").innerHTML = '<div class="msg err">El CUIT tiene que tener 11 números.</div>'; return; }
      emitir(o, { venta: o.venta, nombre: o.nombre || "Consumidor final", doc_tipo: dn ? dt : 99, doc_nro: dn || "0", domicilio: o.domicilio, cond_venta: o.cond_venta || "Otra", fecha: $("fe").value, items: items }, t);
    };
  }

  function emitir(o, datos, t) {
    datos.req = o.venta + "-" + Date.now().toString(36);
    pantalla('<h2>Facturando orden #' + esc(o.venta) + "</h2>" + (ENT === "homo" ? '<div class="prueba">Modo PRUEBA (homologación)</div>' : "") +
      '<div class="msg info" id="st">Enviando a ARCA… (tarda alrededor de 30 segundos)</div><div class="btns"><button data-cerrar>Cerrar</button></div>');
    var st = root.getElementById("st");
    function disparar() {
      return gh("/actions/workflows/facturar.yml/dispatches", { method: "POST", body: { ref: "main", inputs: { datos: JSON.stringify(datos), entorno: ENT } } });
    }
    disparar()
      .then(function () {
        // se pueden facturar varias órdenes a la vez: GitHub las hace de a una (cola). Si cancela una en espera, se reenvía.
        var inicio = Date.now(), vuelta = 0, reenvios = 0, fallo = 0;
        return new Promise(function (ok, mal) {
          (function poll() {
            vuelta++;
            gh(carpeta() + "/pedidos/" + datos.req + ".json", { raw: true, ok404: true }).then(function (b) {
              if (b) return b.text().then(function (x) { ok(JSON.parse(x)); });
              var s = Math.round((Date.now() - inicio) / 1000);
              if (s > 600) return mal(new Error("Tardó demasiado. Fijate en github.com/aluminetcg/facturador/actions si terminó."));
              if (fallo && ++fallo > 3) return mal(new Error("El proceso falló sin respuesta de ARCA. Mirá github.com/aluminetcg/facturador/actions"));
              var sigue = function () { setTimeout(poll, 5000); };
              if (vuelta % 3) { st.textContent = "Esperando a ARCA… " + s + " s"; return sigue(); }
              return gh("/actions/runs?event=workflow_dispatch&per_page=30").then(function (r) {
                var run = (r.workflow_runs || []).filter(function (w) { return (w.display_title || "").indexOf(datos.req) >= 0; })[0];
                if (run && run.status !== "completed" && run.status !== "in_progress") st.textContent = "En cola: hay otra factura procesándose… " + s + " s";
                else st.textContent = "Esperando a ARCA… " + s + " s";
                if (run && run.status === "completed" && run.conclusion === "cancelled" && reenvios < 3) {
                  reenvios++;
                  st.textContent = "Había varias facturas en cola, reenviando esta…";
                  return disparar().then(sigue);
                }
                if (run && run.status === "completed" && run.conclusion === "failure" && !fallo) fallo = 1;
                sigue();
              });
            })["catch"](mal);
          })();
        });
      })
      .then(function (r) {
        if (!r.ok) throw new Error(r.error || "ARCA rechazó la factura");
        pantalla('<h2>¡Factura emitida!</h2>' + (ENT === "homo" ? '<div class="prueba">Modo PRUEBA: esta factura no tiene validez</div>' : "") +
          '<div class="msg bien">Factura C <b>' + String(r.pto_vta).padStart(5, "0") + "-" + String(r.nro).padStart(8, "0") + "</b> · " + plata(r.total) +
          "<br>CAE <b>" + esc(r.cae) + "</b> (vence " + esc(r.cae_vto.replace(/(\d{4})(\d\d)(\d\d)/, "$3/$2/$1")) + ")" +
          (r.fecha ? "<br>Fecha de la factura: " + esc(r.fecha.replace(/(\d{4})(\d\d)(\d\d)/, "$3/$2/$1")) : "") + "</div>" +
          (r.nota ? '<div class="msg info">' + esc(r.nota) + "</div>" : "") +
          '<div class="btns"><button data-cerrar>Cerrar</button><button class="ok" id="pdf">Descargar PDF</button></div>');
        root.getElementById("pdf").onclick = function () { bajarPdf(r.pdf, o.venta); };
        bajarPdf(r.pdf, o.venta);
      })["catch"](function (e) {
        st.className = "msg err";
        st.textContent = "No se pudo facturar: " + e.message;
      });
  }

  function bajarPdf(ruta, venta, intento) {
    gh("/contents/" + ruta, { raw: true, ok404: true }).then(function (b) {
      if (!b) { if ((intento || 0) < 6) setTimeout(function () { bajarPdf(ruta, venta, (intento || 0) + 1); }, 4000); return; }
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([b], { type: "application/pdf" }));
      a.download = "Factura-ALUMINETCG-orden-" + venta + (ENT === "homo" ? "-PRUEBA" : "") + ".pdf";
      document.body.appendChild(a); a.click(); a.remove();
    })["catch"](function (e) { alert("No se pudo bajar el PDF: " + e.message); });
  }

  iniciar();
})();
