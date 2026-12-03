// Puente entre la carga rápida (panel.empretienda.com) y la API de Metron (metron.cloud).
// Metron no acepta pedidos que vengan directo de otra página, así que este Worker de Cloudflare
// hace la consulta con tu cuenta de Metron y le devuelve el resultado a la carga rápida.
//
// Variables (Settings → Variables and Secrets, tipo "Secret"):
//   METRON_USER  tu usuario de Metron
//   METRON_PASS  tu contraseña de Metron
//   CLAVE        una clave que inventás vos; la carga rápida la manda en cada pedido
//                para que nadie más pueda usar tu cupo de Metron
//
// Solo deja leer (GET) fichas de números, series y variantes. Guarda las respuestas 1 día
// para no gastar el cupo de Metron (20 por minuto, 5.000 por día).

const ORIGEN = "https://panel.empretienda.com";
const RUTAS = /^\/api\/(issue|series|variant)\/(\d+\/)?$/;

export default {
  async fetch(req, env, ctx) {
    const cors = {
      "Access-Control-Allow-Origin": ORIGEN,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "X-Clave",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };
    const json = (obj, status) => new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "GET") return json({ error: "Solo lectura" }, 405);
    if (!env.CLAVE || req.headers.get("X-Clave") !== env.CLAVE) return json({ error: "Clave incorrecta" }, 401);

    const u = new URL(req.url);
    if (!RUTAS.test(u.pathname)) return json({ error: "Ruta no permitida" }, 404);
    const destino = "https://metron.cloud" + u.pathname + u.search;

    const cache = caches.default, llave = new Request(destino);
    let r = await cache.match(llave);
    if (!r) {
      r = await fetch(destino, {
        headers: {
          Authorization: "Basic " + btoa(env.METRON_USER + ":" + env.METRON_PASS),
          Accept: "application/json",
          "User-Agent": "ALUMINETCG-carga-rapida/1.0",
        },
      });
      if (r.ok) {
        r = new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json", "Cache-Control": "max-age=86400" } });
        ctx.waitUntil(cache.put(llave, r.clone()));
      }
    }
    const h = new Headers(cors);
    h.set("Content-Type", r.headers.get("Content-Type") || "application/json");
    const ra = r.headers.get("Retry-After");
    if (ra) h.set("Retry-After", ra);
    return new Response(r.body, { status: r.status, headers: h });
  },
};
