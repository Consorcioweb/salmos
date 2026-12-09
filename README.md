# Salmos

Aplicación web de una sola página con **los 150 Salmos completos** de la
Biblia, en español. Incluye una ruleta aleatoria, un buscador por número y
acciones para copiar, imprimir y escuchar cada Salmo en audio.

**Aplicación en línea:** <https://consorcioweb.github.io/salmos/>

> **Realizado por Consorcioweb**

---

## Cómo abrir la aplicación

- **En línea:** <https://consorcioweb.github.io/salmos/> (GitHub Pages).
- **Doble clic en `index.html`**: funciona directamente desde el disco
  (`file://`), sin servidor ni conexión a Internet. Los 150 Salmos viajan
  dentro de `js/datos-salmos.js`.
- **Opcional, con servidor local** (por ejemplo para probar en el móvil):

  ```bash
  python -m http.server 8000
  ```

  y abrir `http://localhost:8000/`.

No se realizan peticiones en tiempo real: todo el texto bíblico está guardado
localmente.

---

## Funciones

| Función | Descripción |
| --- | --- |
| **Ruleta de los Salmos** | Ruleta dibujada en `<canvas>` con 150 porciones. Al girar, elige un Salmo al azar, lo alinea bajo la aguja y muestra su número y su texto completo. Se puede girar tantas veces como se quiera. |
| **Sonido de la ruleta** | Clics sintetizados mientras gira y un carillón al detenerse. El botón junto a «Girar» silencia o reactiva el sonido, y la preferencia se recuerda. |
| **Buscador** | Localiza un Salmo por su número (1–150). Valida entradas vacías, no numéricas y fuera de rango con mensajes claros. |
| **Copiar** | Copia el título, el subtítulo, los versículos numerados y la referencia de la versión al portapapeles. |
| **Imprimir** | Imprime únicamente el Salmo seleccionado, con una cabecera propia y sin los controles de la interfaz. |
| **Escuchar** | Lectura en voz alta con la *Web Speech API*, voz **Predeterminado Español Neutro** (`es-419`) o cualquier voz española instalada en el dispositivo. |
| **Navegación** | Flechas para ir al Salmo anterior o siguiente e índice completo con los 150 Salmos. |
| **Responsive** | Diseño adaptado a escritorio, tableta y móvil. |

La voz de audio depende de las voces instaladas en el sistema operativo. Si no
hay ninguna voz en español, el navegador usará la voz más próxima disponible.

El sonido de la ruleta se genera en tiempo real con la **Web Audio API**
(tonos y campanas sintetizados), sin archivos de audio externos. Se activa
con el primer gesto del usuario, respeta el botón de silencio y guarda la
preferencia en el navegador.

---

## Estructura

```
Salmos/
├── index.html              Interfaz completa (en español)
├── css/
│   └── estilos.css         Diseño pergamino/oro, responsive e impresión
├── js/
│   ├── datos-salmos.js     Los 150 Salmos (generado desde salmos.json)
│   └── app.js              Ruleta, buscador, copiar, imprimir y audio
├── salmos.json             Datos bíblicos en JSON (formato de consulta)
├── SalmosLogo.jpg          Imagen del encabezado
├── capturas/               Capturas de referencia (escritorio y móvil)
├── README.md
└── tools/
    ├── descargar_salmos.py Extrae los Salmos de wordproject.org
    ├── generar_datos_js.py Genera js/datos-salmos.js desde salmos.json
    ├── verificar_salmos.py Comprueba estructura, numeración y conteos
    ├── comparar_texto.py   Compara el texto extraído con la fuente original
    └── probar_app.mjs      Pruebas automatizadas de la interfaz (CDP)
```

### Formato de `salmos.json`

```json
{
  "titulo": "Salmos",
  "version": "Reina-Valera 1909 (Antigua)",
  "total": 150,
  "salmos": [
    {
      "numero": 23,
      "titulo": "Salmo 23",
      "subtitulo": "Salmo de David.",
      "versiculos": [{ "n": 1, "texto": "JEHOVÁ es mi pastor; nada me faltará." }],
      "texto": "…",
      "total_versiculos": 6
    }
  ]
}
```

El Salmo 119 incluye además la clave `seccion` en sus versículos (`ALEPH`,
`BETH`, …) para mostrar las 22 secciones acrósticas.

---

## Origen del texto

- Fuente: <https://www.wordproject.org/bibles/sp/19/150.htm>
- Edición: **La Santa Biblia — Reina-Valera 1909 («Antigua»)**, tal como la
  publica wordproject.org.
- Se descargaron los 150 capítulos del libro 19 (Salmos) y se extrajo el
  texto del contenedor `textBody`, conservando la ortografía original
  (por ejemplo, «JEHOVÁ», «á», «más»), los subtítulos y las secciones
  acrósticas, **sin modificar el contenido bíblico**.
- Total: **150 Salmos** y **2.461 versículos**.

Para regenerar los datos:

```bash
python tools/descargar_salmos.py
python tools/generar_datos_js.py
```

---

## Verificación realizada

- `verificar_salmos.py`: numeración 1–150 exacta, ningún Salmo vacío, conteos
  de versículos coherentes (Salmo 119 con 176). **0 errores**.
- `comparar_texto.py`: compara, para cada Salmo, el texto plano de la fuente
  con el texto guardado (subtítulo + versículos). **150/150 idénticos, 0
  diferencias**.
- `probar_app.mjs`: 47 pruebas automatizadas en navegador (Edge vía CDP):
  datos, logo, introducción exacta, búsqueda válida e inválida, giros de
  ruleta, alineación de la aguja, redimensionado de la ruleta, sonido y
  silencio, copia real al portapapeles, impresión, inicio y detención del
  audio, pie de página de 8 cm × 1 cm y recorrido de los 150 Salmos.
  **47/47 correctas, sin errores de consola**.
- Comprobado también el funcionamiento abriendo `index.html` con `file://`
  (sin servidor).

---

## Detalles de la interfaz

- **Encabezado**: `SalmosLogo.jpg` en un marco cálido con sombra suave.
- **Introducción**: el texto solicitado, literal, bajo el logo.
- **Pie de página**: la frase «Realizado por Consorcioweb» como marca de agua
  en un bloque de exactamente **8 cm × 1 cm**.
- **Idioma**: interfaz íntegramente en español (`<html lang="es">`).
- Sin dependencias externas, sin fuentes web y sin peticiones de red: la
  aplicación es completamente autónoma.
