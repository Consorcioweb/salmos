# -*- coding: utf-8 -*-
"""Genera js/datos-salmos.js a partir de salmos.json (para abrir con file://)."""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
datos = json.loads((RAIZ / "salmos.json").read_text(encoding="utf-8"))
destino = RAIZ / "js" / "datos-salmos.js"
destino.parent.mkdir(parents=True, exist_ok=True)

contenido = (
    "/* Datos bíblicos generados desde salmos.json — no editar a mano. */\n"
    "window.SALMOS_DATOS = "
    + json.dumps(datos, ensure_ascii=False, separators=(",", ":"))
    + ";\n"
)
destino.write_text(contenido, encoding="utf-8")
print(f"{destino} -> {destino.stat().st_size} bytes, {datos['total']} salmos")
