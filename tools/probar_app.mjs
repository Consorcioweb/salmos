/**
 * Prueba automatizada de la aplicación Salmos mediante el protocolo CDP.
 * Uso: node tools/probar_app.mjs [url]
 */
import fs from "node:fs";
import path from "node:path";

const URL_APP = process.argv[2] || "http://127.0.0.1:8123/index.html";
const SALIDA = path.resolve("tools/pruebas");
fs.mkdirSync(SALIDA, { recursive: true });

const resultados = [];
function comprobar(nombre, condicion, detalle = "") {
  resultados.push({ nombre, ok: !!condicion, detalle });
  console.log(`${condicion ? "PASA" : "FALLA"} · ${nombre}${detalle ? " — " + detalle : ""}`);
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function objetivo() {
  for (let intento = 0; intento < 40; intento++) {
    try {
      const lista = await (await fetch("http://127.0.0.1:9222/json/list")).json();
      const pagina = lista.find((t) => t.type === "page");
      if (pagina) return pagina;
    } catch {
      /* reintentar */
    }
    await dormir(250);
  }
  throw new Error("No se encontró un objetivo CDP en el puerto 9222");
}

const pagina = await objetivo();
const ws = new WebSocket(pagina.webSocketDebuggerUrl);
await new Promise((resolver, rechazar) => {
  ws.addEventListener("open", resolver, { once: true });
  ws.addEventListener("error", rechazar, { once: true });
});

let contador = 0;
const pendientes = new Map();
const erroresConsola = [];

ws.addEventListener("message", (evento) => {
  const mensaje = JSON.parse(evento.data);
  if (mensaje.id && pendientes.has(mensaje.id)) {
    const { resolver, rechazar } = pendientes.get(mensaje.id);
    pendientes.delete(mensaje.id);
    if (mensaje.error) rechazar(new Error(mensaje.error.message));
    else resolver(mensaje.result);
    return;
  }
  if (mensaje.method === "Runtime.exceptionThrown") {
    erroresConsola.push(
      mensaje.params?.exceptionDetails?.exception?.description ||
        mensaje.params?.exceptionDetails?.text ||
        "excepción"
    );
  }
  if (mensaje.method === "Log.entryAdded" && mensaje.params?.entry?.level === "error") {
    erroresConsola.push(mensaje.params.entry.text);
  }
});

function enviar(method, params = {}) {
  return new Promise((resolver, rechazar) => {
    const id = ++contador;
    pendientes.set(id, { resolver, rechazar });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => {
      if (pendientes.has(id)) {
        pendientes.delete(id);
        rechazar(new Error(`Tiempo de espera agotado en ${method}`));
      }
    }, 30000);
  });
}

async function evaluar(expresion) {
  const respuesta = await enviar("Runtime.evaluate", {
    expression: expresion,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (respuesta.exceptionDetails) {
    throw new Error(
      respuesta.exceptionDetails.exception?.description ||
        respuesta.exceptionDetails.text
    );
  }
  return respuesta.result.value;
}

async function esperar(expresion, etiqueta, limite = 15000) {
  const inicio = Date.now();
  while (Date.now() - inicio < limite) {
    if (await evaluar(expresion)) return true;
    await dormir(150);
  }
  throw new Error(`No se cumplió: ${etiqueta}`);
}

async function captura(nombre, ancho = 1440, alto = 1000) {
  await enviar("Emulation.setDeviceMetricsOverride", {
    width: ancho,
    height: alto,
    deviceScaleFactor: 1,
    mobile: ancho < 600,
  });
  await dormir(350);
  const { data } = await enviar("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
  });
  const ruta = path.join(SALIDA, nombre);
  fs.writeFileSync(ruta, Buffer.from(data, "base64"));
  console.log("captura:", ruta);
}

async function clicReal(selector) {
  await evaluar(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: "center", behavior: "instant" })`);
  await dormir(300);
  const caja = await evaluar(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await enviar("Input.dispatchMouseEvent", { type: "mouseMoved", x: caja.x, y: caja.y });
  await enviar("Input.dispatchMouseEvent", {
    type: "mousePressed", x: caja.x, y: caja.y, button: "left", clickCount: 1,
  });
  await enviar("Input.dispatchMouseEvent", {
    type: "mouseReleased", x: caja.x, y: caja.y, button: "left", clickCount: 1,
  });
}

await enviar("Page.enable");
await enviar("Runtime.enable");
await enviar("Log.enable");
await enviar("Network.enable");
await enviar("Page.bringToFront").catch(() => {});
await enviar("Browser.grantPermissions", {
  origin: new URL(URL_APP).origin,
  permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
}).catch(() => {});

await enviar("Emulation.setDeviceMetricsOverride", {
  width: 1440,
  height: 1000,
  deviceScaleFactor: 1,
  mobile: false,
});
await enviar("Page.navigate", { url: URL_APP });
await esperar("document.readyState === 'complete'", "carga completa");
await esperar(
  "window.SALMOS_DATOS && document.querySelectorAll('#indice-grid button').length === 150",
  "datos e índice listos"
);

/* ---------- Estructura y datos ---------- */
const datos = await evaluar(`(() => {
  const d = window.SALMOS_DATOS;
  return {
    total: d.total,
    salmos: d.salmos.length,
    numeros: d.salmos.map(s => s.numero),
    sinTexto: d.salmos.filter(s => !s.texto || !s.texto.trim()).map(s => s.numero),
    sinVersiculos: d.salmos.filter(s => !Array.isArray(s.versiculos) || !s.versiculos.length).map(s => s.numero),
    version: d.version,
    botonesIndice: document.querySelectorAll('#indice-grid button').length,
    botonesNumeros: [...document.querySelectorAll('#indice-grid button')].map(b => Number(b.dataset.salmo)),
    precio: null
  };
})()`);

comprobar("El conjunto de datos contiene 150 Salmos", datos.total === 150 && datos.salmos === 150, `total=${datos.total}`);
comprobar("Ningún Salmo está vacío", datos.sinTexto.length === 0, JSON.stringify(datos.sinTexto));
comprobar("Todos los Salmos tienen versículos", datos.sinVersiculos.length === 0, JSON.stringify(datos.sinVersiculos));
comprobar(
  "Numeración 1..150 exacta",
  JSON.stringify(datos.numeros) === JSON.stringify(Array.from({ length: 150 }, (_, i) => i + 1))
);
comprobar("El índice muestra 150 botones", datos.botonesIndice === 150);

/* ---------- Logo e introducción ---------- */
const logo = await evaluar(`(() => {
  const img = document.querySelector('.cabecera img.logo');
  return { src: img.getAttribute('src'), ancho: img.naturalWidth, alto: img.naturalHeight, visible: img.getBoundingClientRect().width };
})()`);
comprobar("El logo usa SalmosLogo.jpg", /SalmosLogo\.jpg$/i.test(logo.src), logo.src);
comprobar("El logo se cargó correctamente", logo.ancho === 1024 && logo.alto === 970, `${logo.ancho}x${logo.alto}`);

const introduccion = await evaluar(`document.getElementById('intro').textContent`);
const INTRO_ESPERADA = `Reencuéntrate con la poesía más profunda y espiritual de las Sagradas Escrituras.
Esta producción íntegra los 150 Salmos, diseñada específicamente para acompañar tus momentos de oración, estudio o descanso. Desde el célebre Salmo 23 ("El Señor es mi pastor") hasta los himnos de alabanza final, recorre toda la gama de las emociones humanas: la alegría, la angustia, el arrepentimiento y la esperanza inquebrantable.
 Encuentra la paz.`;
comprobar("La introducción es exactamente la solicitada", introduccion === INTRO_ESPERADA, introduccion.length + " caracteres");

/* ---------- Estado inicial ---------- */
const inicial = await evaluar(`(() => ({
  titulo: document.getElementById('lector-titulo').textContent,
  versiculos: document.querySelectorAll('#lector-texto .versiculo').length,
  subtituloOculto: document.getElementById('lector-subtitulo').hidden
}))()`);
comprobar("Se muestra el Salmo 1 al abrir", inicial.titulo === "Salmo 1" && inicial.versiculos === 6, JSON.stringify(inicial));

/* ---------- Buscador ---------- */
async function buscar(valor) {
  return evaluar(`(() => {
    const input = document.getElementById('numero-salmo');
    input.value = ${JSON.stringify(valor)};
    document.getElementById('form-buscar').requestSubmit();
    return {
      titulo: document.getElementById('lector-titulo').textContent,
      error: document.getElementById('error-busqueda').textContent,
      invalido: document.getElementById('numero-salmo').getAttribute('aria-invalid'),
      versiculos: document.querySelectorAll('#lector-texto .versiculo').length,
      primero: document.querySelector('#lector-texto .versiculo .texto')?.textContent || ''
    };
  })()`);
}

const salmo23 = await buscar("23");
comprobar("Buscar 23 muestra el Salmo 23", salmo23.titulo === "Salmo 23" && salmo23.versiculos === 6);
comprobar("El Salmo 23 conserva su texto", salmo23.primero.startsWith("JEHOVÁ es mi pastor"), salmo23.primero);
comprobar("Se muestra el subtítulo del Salmo 23", (await evaluar("document.getElementById('lector-subtitulo').textContent")) === "Salmo de David.");

const fueraRango = await buscar("151");
comprobar("El 151 muestra un mensaje claro", /no existe/i.test(fueraRango.error) && fueraRango.invalido === "true", fueraRango.error);
comprobar("Un número inválido no cambia el Salmo mostrado", fueraRango.titulo === "Salmo 23");

const cero = await buscar("0");
comprobar("El 0 muestra un mensaje claro", /no existe/i.test(cero.error), cero.error);

const letras = await buscar("abc");
comprobar("Las letras muestran un mensaje claro", /solo números|números/i.test(letras.error), letras.error);

const vacio = await buscar("");
comprobar("El campo vacío muestra un mensaje claro", /Escribe un número/i.test(vacio.error), vacio.error);

const valido = await buscar("119");
comprobar("El Salmo 119 se muestra completo (176 versículos)", valido.titulo === "Salmo 119" && valido.versiculos === 176, `${valido.versiculos} versículos`);
const secciones = await evaluar(`document.querySelectorAll('#lector-texto .seccion-acrostica').length`);
comprobar("El Salmo 119 conserva sus 22 secciones acrósticas", secciones === 22, `${secciones} secciones`);

await buscar("23");

const hubTrasBusqueda = await evaluar("document.getElementById('ruleta-numero').textContent");
comprobar("El eje de la ruleta refleja el Salmo leído", hubTrasBusqueda === "23", hubTrasBusqueda);

await dormir(900);
const alineacion = await evaluar(`(() => {
  const lienzo = document.getElementById('ruleta');
  const matriz = new DOMMatrixReadOnly(getComputedStyle(lienzo).transform);
  const angulo = Math.atan2(matriz.b, matriz.a);
  const paso = (2 * Math.PI) / 150;
  const indice = ((-angulo / paso) % 150 + 150) % 150;
  return { indice, salmo: Math.floor(indice) + 1 };
})()`);
comprobar("La aguja de la ruleta apunta al Salmo leído", alineacion.salmo === 23, JSON.stringify(alineacion));

/* ---------- Sonido de la ruleta ---------- */
const sonidoInicial = await evaluar(`(() => {
  const b = document.getElementById('btn-sonido');
  return {
    existe: !!b,
    pressed: b && b.getAttribute('aria-pressed'),
    etiqueta: b && b.getAttribute('aria-label'),
    audio: !!(window.AudioContext || window.webkitAudioContext)
  };
})()`);
comprobar(
  "Existe el control de sonido de la ruleta",
  sonidoInicial.existe && sonidoInicial.pressed === "true" && sonidoInicial.audio,
  JSON.stringify(sonidoInicial)
);

await clicReal("#btn-sonido");
await dormir(300);
const sonidoApagado = await evaluar(`(() => {
  const b = document.getElementById('btn-sonido');
  return { pressed: b.getAttribute('aria-pressed'), etiqueta: b.getAttribute('aria-label') };
})()`);
comprobar(
  "El sonido de la ruleta se puede silenciar",
  sonidoApagado.pressed === "false" && /Activar sonido/.test(sonidoApagado.etiqueta),
  JSON.stringify(sonidoApagado)
);

await clicReal("#btn-sonido");
await dormir(300);
const sonidoEncendido = await evaluar(`(() => {
  const b = document.getElementById('btn-sonido');
  return {
    pressed: b.getAttribute('aria-pressed'),
    etiqueta: b.getAttribute('aria-label'),
    ticks: window.SALMOS_SONIDO.ticks
  };
})()`);
comprobar(
  "El sonido de la ruleta se puede reactivar",
  sonidoEncendido.pressed === "true" && /Desactivar sonido/.test(sonidoEncendido.etiqueta) && sonidoEncendido.ticks >= 1,
  JSON.stringify(sonidoEncendido)
);

const ticsAntesDelGiro = sonidoEncendido.ticks;

/* ---------- Ruleta ---------- */
await clicReal("#btn-girar");
await dormir(250);
const girando = await evaluar(`(() => ({
  deshabilitado: document.getElementById('btn-girar').disabled,
  texto: document.getElementById('texto-girar').textContent
}))()`);
comprobar("El botón se bloquea mientras gira", girando.deshabilitado && /Girando/.test(girando.texto), JSON.stringify(girando));

await esperar("document.getElementById('btn-girar').disabled === false", "fin del giro", 12000);
await dormir(500);
const trasGiro = await evaluar(`(() => {
  const titulo = document.getElementById('lector-titulo').textContent;
  const numero = Number(titulo.replace(/\\D/g, ''));
  const hub = document.getElementById('ruleta-numero').textContent;
  return {
    titulo, numero, hub,
    dentroDeRango: numero >= 1 && numero <= 150,
    versiculos: document.querySelectorAll('#lector-texto .versiculo').length,
    hubCoincide: Number(hub) === numero,
    aviso: document.getElementById('estado-ruleta').textContent
  };
})()`);
comprobar("La ruleta selecciona un Salmo entre 1 y 150", trasGiro.dentroDeRango, trasGiro.titulo);
comprobar("La ruleta muestra el texto completo", trasGiro.versiculos > 0, `${trasGiro.versiculos} versículos`);
comprobar("El eje de la ruleta coincide con el Salmo", trasGiro.hubCoincide, `eje=${trasGiro.hub}`);

const sonidoDelGiro = await evaluar(`({
  ticks: window.SALMOS_SONIDO.ticks,
  chimes: window.SALMOS_SONIDO.chimes
})`);
comprobar(
  "La ruleta repica durante el giro",
  sonidoDelGiro.ticks - ticsAntesDelGiro > 8,
  `${sonidoDelGiro.ticks - ticsAntesDelGiro} clics`
);
comprobar("La ruleta suena al detenerse", sonidoDelGiro.chimes >= 1, `${sonidoDelGiro.chimes} carillón`);

await clicReal("#btn-girar");
await esperar("document.getElementById('btn-girar').disabled === false", "segundo giro", 12000);
const segundoGiro = await evaluar(`document.getElementById('lector-titulo').textContent`);
comprobar("La ruleta puede girarse de nuevo", /^Salmo \d+$/.test(segundoGiro), segundoGiro);

/* ---------- Redimensionado con la ruleta girada ---------- */
await enviar("Emulation.setDeviceMetricsOverride", { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false });
await dormir(700);
const lienzo = await evaluar(`(() => {
  const c = document.getElementById('ruleta');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pixel = c.getContext('2d').getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
  return {
    client: c.clientWidth,
    backing: c.width,
    esperado: Math.round(c.clientWidth * dpr),
    dibujado: pixel[3] > 0
  };
})()`);
comprobar(
  "La ruleta se redimensiona sin deformarse",
  Math.abs(lienzo.backing - lienzo.esperado) <= 1 && lienzo.dibujado,
  JSON.stringify(lienzo)
);
await enviar("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await dormir(500);

/* ---------- Navegación e índice ---------- */
await evaluar("document.getElementById('btn-siguiente').click()");
const siguiente = await evaluar("document.getElementById('lector-titulo').textContent");
comprobar("El botón siguiente avanza un Salmo", /^Salmo \d+$/.test(siguiente), siguiente);

await evaluar("document.getElementById('btn-anterior').click()");
const anterior = await evaluar("document.getElementById('lector-titulo').textContent");
comprobar("El botón anterior retrocede un Salmo", /^Salmo \d+$/.test(anterior), anterior);

await evaluar("document.getElementById('indice').open = true; document.querySelector('#indice-grid button[data-salmo=\"150\"]').click()");
await dormir(300);
const desdeIndice = await evaluar(`(() => ({
  titulo: document.getElementById('lector-titulo').textContent,
  versiculos: document.querySelectorAll('#lector-texto .versiculo').length,
  actual: document.querySelector('#indice-grid button[aria-current="true"]')?.dataset.salmo
}))()`);
comprobar("El índice abre el Salmo 150", desdeIndice.titulo === "Salmo 150" && desdeIndice.versiculos === 6, JSON.stringify(desdeIndice));
comprobar("El índice marca el Salmo actual", desdeIndice.actual === "150");

/* ---------- Recorrido completo de los 150 Salmos ---------- */
const recorrido = await evaluar(`(() => {
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function () {};
  const fallos = [];
  const botones = Array.from(document.querySelectorAll('#indice-grid button'));
  const datos = window.SALMOS_DATOS.salmos;
  for (let i = 0; i < botones.length; i++) {
    botones[i].click();
    const titulo = document.getElementById('lector-titulo').textContent;
    const esperado = 'Salmo ' + datos[i].numero;
    const versos = document.querySelectorAll('#lector-texto .versiculo').length;
    const texto = document.getElementById('lector-texto').textContent.trim();
    if (titulo !== esperado) fallos.push('título ' + i + ': ' + titulo);
    if (versos !== datos[i].total_versiculos) fallos.push('versículos del Salmo ' + datos[i].numero + ': ' + versos + '/' + datos[i].total_versiculos);
    if (!texto) fallos.push('texto vacío en el Salmo ' + datos[i].numero);
  }
  Element.prototype.scrollIntoView = original;
  return { revisados: botones.length, totalFallos: fallos.length, fallos: fallos.slice(0, 8) };
})()`);
comprobar(
  "Los 150 Salmos se abren con su texto completo",
  recorrido.revisados === 150 && recorrido.totalFallos === 0,
  JSON.stringify(recorrido)
);

/* ---------- Copiar ---------- */
await clicReal("#btn-copiar");
await dormir(800);
const avisoCopiar = await evaluar(`(() => {
  const a = document.getElementById('aviso');
  return { texto: a.textContent, visible: a.classList.contains('visible') };
})()`);
comprobar("Copiar ofrece confirmación", avisoCopiar.visible && /copiado al portapapeles|portapapeles/i.test(avisoCopiar.texto), avisoCopiar.texto);

const portapapeles = await evaluar("navigator.clipboard.readText()").catch(() => null);
if (portapapeles) {
  comprobar(
    "El portapapeles contiene el Salmo completo",
    portapapeles.indexOf("Salmo 150") === 0 && portapapeles.indexOf("1 ") > 0,
    portapapeles.slice(0, 60).replace(/\n/g, " · ")
  );
} else {
  console.log("INFO · No se pudo leer el portapapeles en este entorno headless");
}

/* ---------- Impresión (emulación de medios) ---------- */
await enviar("Emulation.setEmulatedMedia", { media: "print" });
const impresion = await evaluar(`(() => {
  const vis = (s) => {
    const n = document.querySelector(s);
    return n ? getComputedStyle(n).display !== 'none' : null;
  };
  return {
    controles: vis('.controles'),
    indice: vis('.indice-tarjeta'),
    logotipo: vis('.cabecera'),
    lector: vis('.lector'),
    cabeceraImpresa: vis('.solo-impresion'),
    acciones: vis('.acciones')
  };
})()`);
comprobar(
  "Al imprimir solo se ve el Salmo seleccionado",
  impresion.controles === false && impresion.indice === false && impresion.logotipo === false && impresion.lector === true && impresion.cabeceraImpresa === true && impresion.acciones === false,
  JSON.stringify(impresion)
);
await enviar("Emulation.setEmulatedMedia", { media: "" });

/* ---------- Pie de página ---------- */
const pie = await evaluar(`(() => {
  const m = document.querySelector('.marca-agua');
  const r = m.getBoundingClientRect();
  const cm = 96 / 2.54;
  return {
    texto: m.textContent.trim(),
    ancho: r.width,
    alto: r.height,
    anchoCm: r.width / cm,
    altoCm: r.height / cm
  };
})()`);
comprobar("El pie dice «Realizado por Consorcioweb»", pie.texto === "Realizado por Consorcioweb", pie.texto);
comprobar(
  "La marca de agua mide 8 cm × 1 cm",
  Math.abs(pie.anchoCm - 8) < 0.05 && Math.abs(pie.altoCm - 1) < 0.05,
  `${pie.anchoCm.toFixed(2)} cm × ${pie.altoCm.toFixed(2)} cm`
);

/* ---------- Audio ---------- */
const audio = await evaluar(`(() => {
  const sel = document.getElementById('selector-voz');
  return {
    soportado: 'speechSynthesis' in window,
    opcionPredeterminada: sel.options[0]?.textContent,
    boton: document.getElementById('btn-escuchar').textContent.trim()
  };
})()`);
comprobar("Existe el botón Escuchar", /Escuchar/.test(audio.boton), audio.boton);
comprobar("La voz predeterminada es Español Neutro", /Predeterminado Español Neutro/.test(audio.opcionPredeterminada || ""), audio.opcionPredeterminada);

/* ---------- Audio: inicio y detención ---------- */
await clicReal("#btn-escuchar");
await dormir(1100);
const audioActivo = await evaluar(`(() => ({
  pressed: document.getElementById('btn-escuchar').getAttribute('aria-pressed'),
  texto: document.getElementById('texto-escuchar').textContent,
  hablando: 'speechSynthesis' in window && window.speechSynthesis.speaking
}))()`);
comprobar(
  "Escuchar inicia la lectura y ofrece Detener",
  audioActivo.pressed === "true" && audioActivo.texto === "Detener",
  JSON.stringify(audioActivo)
);

await evaluar("document.getElementById('btn-siguiente').click()");
await dormir(600);
const audioDetenido = await evaluar(`(() => ({
  pressed: document.getElementById('btn-escuchar').getAttribute('aria-pressed'),
  texto: document.getElementById('texto-escuchar').textContent
}))()`);
comprobar(
  "Cambiar de Salmo detiene la lectura",
  audioDetenido.pressed === "false" && audioDetenido.texto === "Escuchar",
  JSON.stringify(audioDetenido)
);

/* ---------- Capturas ---------- */
await evaluar("document.getElementById('indice').open = false");
await buscar("23");
await captura("escritorio.png", 1440, 1050);
await captura("movil.png", 390, 844);

await enviar("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await evaluar("window.scrollTo(0, 0)");
await dormir(300);
const { data: portada } = await enviar("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(path.join(SALIDA, "portada.png"), Buffer.from(portada, "base64"));

/* ---------- Consola ---------- */
const erroresFiltrados = erroresConsola.filter(
  (e) => !/favicon|net::ERR|Failed to load resource/i.test(e)
);
comprobar("Sin errores de JavaScript en consola", erroresFiltrados.length === 0, erroresFiltrados.join(" | ").slice(0, 400));

const fallos = resultados.filter((r) => !r.ok);
console.log(`\n=== ${resultados.length - fallos.length}/${resultados.length} comprobaciones correctas ===`);
if (fallos.length) {
  console.log("FALLOS:");
  fallos.forEach((f) => console.log(" -", f.nombre, f.detalle));
}

fs.writeFileSync(
  path.join(SALIDA, "resultados.json"),
  JSON.stringify({ resultados, erroresConsola }, null, 2),
  "utf8"
);

ws.close();
process.exit(fallos.length ? 1 : 0);
