# -*- coding: utf-8 -*-
"""Comprueba que el texto extraído coincide exactamente con el de la fuente.

Reconstruye el texto plano de cada página (sin títulos, números ni etiquetas
acrósticas) y lo compara con subtítulo + versículos de salmos.json.
"""
import html
import json
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ACROSTICOS = {
    "ALEPH", "BETH", "GIMEL", "DALETH", "HE", "VAV", "ZAYIN", "JET", "TETH",
    "YOD", "KAF", "LAMED", "MEM", "NUN", "SAMECH", "AIN", "PE", "TZADDI",
    "COPH", "RESH", "SIN", "TAU",
}
datos = json.loads((RAIZ / "salmos.json").read_text(encoding="utf-8"))


def normalizar(texto: str) -> str:
    texto = html.unescape(texto).replace("\u00a0", " ")
    texto = re.sub(r"\s+", " ", texto)
    return texto.strip()


def texto_fuente(cuerpo: str) -> str:
    cuerpo = re.sub(r"<!--.*?-->", " ", cuerpo, flags=re.S)
    cuerpo = re.sub(r"<h[1-6][^>]*>.*?</h[1-6]>", " ", cuerpo, flags=re.S)
    # El contenido de dimver es el subtítulo: se conserva.
    cuerpo = re.sub(r'<span class="dimver"[^>]*>', " ", cuerpo, flags=re.S)
    cuerpo = re.sub(r'<span class="verse"[^>]*>.*?</span>', " ", cuerpo, flags=re.S)
    cuerpo = re.sub(r"<br\s*/?>|</?p\b[^>]*>", "\n", cuerpo, flags=re.I)
    cuerpo = re.sub(r"<[^>]+>", " ", cuerpo)
    lineas = []
    for linea in cuerpo.splitlines():
        limpia = normalizar(linea)
        if limpia.upper() in ACROSTICOS:
            continue
        if limpia:
            lineas.append(limpia)
    return normalizar(" ".join(lineas))


def texto_extraido(salmo: dict) -> str:
    partes = []
    if salmo["subtitulo"]:
        partes.append(salmo["subtitulo"])
    partes.extend(v["texto"] for v in salmo["versiculos"])
    return normalizar(" ".join(partes))


fallos = []
for n in range(1, 151):
    crudo = (RAIZ / "raw" / f"{n:03d}.htm").read_text(encoding="utf-8", errors="replace")
    m = re.search(r'<div class="textBody" id="textBody">(.*?)</div>\s*<!--', crudo, flags=re.S)
    fuente = texto_fuente(m.group(1))
    extraido = texto_extraido(datos["salmos"][n - 1])
    if fuente != extraido:
        pos = next(
            (i for i, (a, b) in enumerate(zip(fuente, extraido)) if a != b),
            min(len(fuente), len(extraido)),
        )
        fallos.append((n, pos, fuente[max(0, pos - 40):pos + 60], extraido[max(0, pos - 40):pos + 60]))

print(f"comparados: 150; con diferencias: {len(fallos)}")
for n, pos, f, e in fallos[:6]:
    print(f"\nSalmo {n} (posición {pos}):\n  fuente  : {f!r}\n  extraído: {e!r}")
