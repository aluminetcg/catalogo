"""Valor del stock de toda la tienda (stock x precio), con un historial de un punto por día.

Lee data/cards.json (lo que publica la tienda) y escribe data/inventario.json, que muestra la carga rápida.
"""
import json
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).parent
CARDS = HERE / "data" / "cards.json"
OUT = HERE / "data" / "inventario.json"
AR = timezone(timedelta(hours=-3))


def main():
    cards = json.loads(CARDS.read_text(encoding="utf-8"))["cards"]
    tot = {"u": 0, "v": 0, "vt": 0, "prod": 0}
    grupos = {"game": defaultdict(lambda: [0, 0, 0]), "kind": defaultdict(lambda: [0, 0, 0]), "set": defaultdict(lambda: [0, 0, 0])}
    for c in cards:
        st = c.get("stock") or 0
        if not isinstance(st, (int, float)) or st <= 0:
            continue
        p, pt = c.get("price") or 0, c.get("transfer") or c.get("price") or 0
        tot["u"] += st
        tot["v"] += st * p
        tot["vt"] += st * pt
        tot["prod"] += 1
        for k in grupos:
            nombre = (c.get(k) or "Sin dato").strip() or "Sin dato"
            g = grupos[k][nombre]
            g[0] += st; g[1] += st * p; g[2] += 1
    hoy = datetime.now(AR).strftime("%Y-%m-%d")
    hist = []
    if OUT.exists():
        try:
            hist = json.loads(OUT.read_text(encoding="utf-8")).get("hist", [])
        except Exception:
            hist = []
    hist = [h for h in hist if h[0] != hoy] + [[hoy, tot["u"], round(tot["v"]), round(tot["vt"])]]
    out = {
        "fecha": datetime.now(AR).strftime("%Y-%m-%d %H:%M"),
        "total": {k: round(v) for k, v in tot.items()},
        **{k: sorted([[n, g[0], round(g[1]), g[2]] for n, g in d.items()], key=lambda x: -x[2]) for k, d in grupos.items()},
        "hist": hist[-400:],
    }
    out["set"] = out["set"][:40]
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Stock: {tot['u']} unidades en {tot['prod']} productos, ${tot['v']:,.0f} a precio de lista")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:      # nunca frenar la actualización por esto
        print(f"AVISO: sin valor del stock ({e})")
