# -*- coding: utf-8 -*-
"""
Descarga los 150 Salmos desde wordproject.org (biblia en español, libro 19)
y genera salmos.json con el texto íntegro, sin modificar el contenido bíblico.

Uso:  python tools/descargar_salmos.py
"""
from __future__ import annotations

import concurrent.futures
import html
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

BASE = "https://www.wordproject.org/bibles/sp/19/{n}.htm"
RAIZ = Path(__file__).resolve().parent.parent
DIR_RAW = RAIZ / "raw"
SALIDA = RAIZ / "salmos.json"
TOTAL = 150
CABECERAS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
    ),
    "Accept-Language": "es-ES,es;q=0.9",
}


def descargar(n: int) -> tuple[int, str]:
    destino = DIR_RAW / f"{n:03d}.htm"
    if destino.exists() and destino.stat().st_size > 8000:
        return n, destino.read_text(encoding="utf-8", errors="replace")

    url = BASE.format(n=n)
    ultimo_error: Exception | None = None
    for intento in range(1, 4):
        try:
            peticion = urllib.request.Request(url, headers=CABECERAS)
            with urllib.request.urlopen(peticion, timeout=90) as respuesta:
                crudo = respuesta.read()
            if respuesta.status != 200:
                raise RuntimeError(f"HTTP {respuesta.status}")
            texto = crudo.decode("utf-8", errors="replace")
            if "textBody" not in texto:
                raise RuntimeError("la página no contiene el cuerpo del capítulo")
            destino.write_text(texto, encoding="utf-8")
            return n, texto
        except Exception as exc:  # noqa: BLE001
            ultimo_error = exc
            time.sleep(1.5 * intento)
    raise RuntimeError(f"Salmo {n}: no se pudo descargar ({ultimo_error})")


def limpiar(fragmento: str) -> str:
    """Quita etiquetas y normaliza espacios sin alterar el texto bíblico."""
    fragmento = re.sub(r"<sup\b[^>]*>.*?</sup>", "", fragmento, flags=re.S | re.I)
    fragmento = re.sub(r"<script\b[^>]*>.*?</script>", "", fragmento, flags=re.S | re.I)
    fragmento = re.sub(r"<br\s*/?>", " ", fragmento, flags=re.I)
    fragmento = re.sub(r"<[^>]+>", "", fragmento)
    fragmento = html.unescape(fragmento)
    fragmento = fragmento.replace("\u00a0", " ").replace("\u200b", "")
    fragmento = re.sub(r"[ \t\r\f\v]+", " ", fragmento)
    fragmento = re.sub(r"\s*\n\s*", " ", fragmento)
    return fragmento.strip()


def extraer_cuerpo(texto: str) -> str:
    coincidencia = re.search(
        r'<div class="textBody" id="textBody">(.*?)</div>\s*<!--',
        texto,
        flags=re.S | re.I,
    )
    if not coincidencia:
        coincidencia = re.search(
            r'<div class="textBody" id="textBody">(.*?)</div>',
            texto,
            flags=re.S | re.I,
        )
    if not coincidencia:
        raise RuntimeError("no se encontró el cuerpo del capítulo (textBody)")
    return coincidencia.group(1)


# Etiquetas acrósticas del Salmo 119 tal como las publica la fuente.
ACROSTICOS = {
    "ALEPH", "BETH", "GIMEL", "DALETH", "HE", "VAV", "ZAYIN", "JET", "TETH",
    "YOD", "KAF", "LAMED", "MEM", "NUN", "SAMECH", "AIN", "PE", "TZADDI",
    "COPH", "RESH", "SIN", "TAU",
}


def _es_acrostico(linea: str) -> bool:
    return linea.strip().upper() in ACROSTICOS


def _lineas(fragmento: str) -> list[str]:
    """Convierte un fragmento HTML en líneas de texto limpias."""
    partes = re.split(r"<br\s*/?>|</?p\b[^>]*>", fragmento, flags=re.I)
    return [t for t in (limpiar(p) for p in partes) if t]


def parsear(n: int, texto: str) -> dict:
    cuerpo = extraer_cuerpo(texto)

    # Encabezado "Salmo N" que publica la fuente.
    encabezado = re.search(r"<h[1-6][^>]*>(.*?)</h[1-6]>", cuerpo, flags=re.S | re.I)
    titulo = limpiar(encabezado.group(1)) if encabezado else f"Salmo {n}"
    if encabezado:
        cuerpo = cuerpo[encabezado.end():]

    # Sobrescritura / título poético (p. ej. "Salmo de David.").
    subtitulo = ""
    for sub in re.finditer(r'<span class="dimver"[^>]*>(.*?)</span>', cuerpo, flags=re.S | re.I):
        candidato = limpiar(sub.group(1))
        if candidato and not subtitulo:
            subtitulo = candidato
    cuerpo = re.sub(r'<span class="dimver"[^>]*>.*?</span>', "", cuerpo, flags=re.S | re.I)

    # El versículo 1 suele venir dentro de un comentario HTML:
    # <!--span class="verse" id="1">1 </span-->
    cuerpo = re.sub(
        r'<!--\s*span class="verse" id="(\d+)"\s*>(.*?)</span\s*-->',
        lambda m: f'<span class="verse" id="{m.group(1)}">{m.group(1)} </span>',
        cuerpo,
        flags=re.S | re.I,
    )
    cuerpo = re.sub(r"<!--.*?-->", "", cuerpo, flags=re.S)

    marcas = list(
        re.finditer(r'<span class="verse" id="(\d+)"[^>]*>.*?</span>', cuerpo, flags=re.S | re.I)
    )
    if not marcas:
        raise RuntimeError("no se encontraron versículos")

    versiculos: list[dict] = []
    seccion_pendiente = ""

    # Texto anterior al primer versículo (en el Salmo 119: la letra ALEPH).
    for linea in _lineas(cuerpo[: marcas[0].start()]):
        if _es_acrostico(linea):
            seccion_pendiente = linea.strip().upper()
        elif linea.strip():
            raise RuntimeError(f"texto inesperado antes del v. 1: {linea[:60]!r}")

    for indice, marca in enumerate(marcas):
        numero = int(marca.group(1))
        fin = marcas[indice + 1].start() if indice + 1 < len(marcas) else len(cuerpo)
        lineas = _lineas(cuerpo[marca.end():fin])

        # Una etiqueta acróstica al final del tramo encabeza el versículo siguiente.
        seccion_siguiente = ""
        while lineas and _es_acrostico(lineas[-1]):
            seccion_siguiente = lineas.pop().strip().upper()

        contenido = " ".join(lineas).strip()
        if contenido:
            versiculo = {"n": numero, "texto": contenido}
            if seccion_pendiente:
                versiculo["seccion"] = seccion_pendiente
                seccion_pendiente = ""
            versiculos.append(versiculo)
        if seccion_siguiente:
            seccion_pendiente = seccion_siguiente

    if not versiculos:
        raise RuntimeError("no se extrajo ningún versículo")

    # Numeración consecutiva desde 1 (la fuente omite a veces el número del v. 1).
    for posicion, versiculo in enumerate(versiculos, start=1):
        versiculo["n"] = posicion

    texto_plano = "\n".join(v["texto"] for v in versiculos)
    return {
        "numero": n,
        "titulo": f"Salmo {n}",
        "subtitulo": subtitulo,
        "versiculos": versiculos,
        "texto": texto_plano,
        "total_versiculos": len(versiculos),
        "fuente": BASE.format(n=n),
    }


def main() -> int:
    DIR_RAW.mkdir(parents=True, exist_ok=True)
    paginas: dict[int, str] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futuros = {pool.submit(descargar, n): n for n in range(1, TOTAL + 1)}
        for futuro in concurrent.futures.as_completed(futuros):
            n, texto = futuro.result()
            paginas[n] = texto
            print(f"  descargado Salmo {n:>3}")

    salmos = []
    for n in range(1, TOTAL + 1):
        salmos.append(parsear(n, paginas[n]))

    datos = {
        "titulo": "Salmos",
        "version": "Reina-Valera 1909 (Antigua)",
        "idioma": "es",
        "fuente": "https://www.wordproject.org/bibles/sp/19/150.htm",
        "total": len(salmos),
        "salmos": salmos,
    }
    SALIDA.write_text(
        json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"\nGuardado {SALIDA} con {len(salmos)} salmos.")

    problemas = [
        s for s in salmos if not s["versiculos"] or not s["texto"].strip()
    ]
    if problemas:
        print("ERROR: salmos sin texto:", [s["numero"] for s in problemas])
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
