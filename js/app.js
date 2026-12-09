/* ==========================================================================
   Salmos — Lógica de la aplicación
   Ruleta de 150 Salmos, buscador, copiar, imprimir, audio y sonido de ruleta.
   ========================================================================== */
(function () {
  "use strict";

  var TOTAL = 150;
  var TAU = Math.PI * 2;
  var TITULO_ORIGINAL = document.title;
  var movimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)");

  var estado = {
    datos: null,
    actual: 1,
    girando: false,
    rotacion: 0,
    animacion: 0,
    hablando: false,
    avisoTimer: null,
    lienzoListo: false,
    sonido: {
      activo: true,
      ctx: null,
      maestro: null
    }
  };

  // Contadores de diagnóstico (también usados por las pruebas automatizadas).
  window.SALMOS_SONIDO = window.SALMOS_SONIDO || { ticks: 0, chimes: 0 };

  var el = {};

  function $(sel) { return document.querySelector(sel); }

  function alCargarDOM() {
    el.canvas = $("#ruleta");
    el.ruletaNumero = $("#ruleta-numero");
    el.btnGirar = $("#btn-girar");
    el.textoGirar = $("#texto-girar");
    el.btnSonido = $("#btn-sonido");
    el.estadoRuleta = $("#estado-ruleta");
    el.formBuscar = $("#form-buscar");
    el.inputNumero = $("#numero-salmo");
    el.errorBusqueda = $("#error-busqueda");
    el.lector = $("#lector");
    el.titulo = $("#lector-titulo");
    el.subtitulo = $("#lector-subtitulo");
    el.texto = $("#lector-texto");
    el.numeroDecorativo = $("#numero-decorativo");
    el.btnCopiar = $("#btn-copiar");
    el.btnImprimir = $("#btn-imprimir");
    el.btnEscuchar = $("#btn-escuchar");
    el.textoEscuchar = $("#texto-escuchar");
    el.selectorVoz = $("#selector-voz");
    el.btnAnterior = $("#btn-anterior");
    el.btnSiguiente = $("#btn-siguiente");
    el.indice = $("#indice");
    el.indiceGrid = $("#indice-grid");
    el.aviso = $("#aviso");
    el.anuncio = $("#anuncio");

    if (el.canvas) el.ctx = el.canvas.getContext("2d");

    cargarDatos()
      .then(iniciar)
      .catch(function (error) {
        console.error(error);
        mostrarFalloDeDatos();
      });
  }

  /* ------------------------------------------------------------------ */
  /* Datos                                                               */
  /* ------------------------------------------------------------------ */

  function cargarDatos() {
    if (window.SALMOS_DATOS && Array.isArray(window.SALMOS_DATOS.salmos) &&
        window.SALMOS_DATOS.salmos.length === TOTAL) {
      return Promise.resolve(window.SALMOS_DATOS);
    }
    return fetch("salmos.json")
      .then(function (respuesta) {
        if (!respuesta.ok) throw new Error("No se pudo leer salmos.json");
        return respuesta.json();
      })
      .then(function (datos) {
        if (!datos || !Array.isArray(datos.salmos) || datos.salmos.length !== TOTAL) {
          throw new Error("El archivo de datos no contiene los 150 Salmos");
        }
        return datos;
      });
  }

  function mostrarFalloDeDatos() {
    if (el.texto) {
      el.texto.innerHTML = "<p class=\"versiculo\"><span class=\"texto\">No fue posible " +
        "cargar el texto de los Salmos. Abre la página de nuevo o consulta los archivos " +
        "de la carpeta «Salmos».</span></p>";
    }
    if (el.btnGirar) el.btnGirar.disabled = true;
    if (el.formBuscar) {
      el.formBuscar.querySelector("button[type=submit]").disabled = true;
    }
  }

  function iniciar(datos) {
    estado.datos = datos;

    construirIndice();
    prepararRuleta();
    prepararVoces();
    configurarSonido();
    conectarEventos();

    mostrarSalmo(1, { desplazar: false, anunciar: false, animarRuleta: false });
    document.documentElement.classList.add("app-lista");
  }

  /* ------------------------------------------------------------------ */
  /* Ruleta                                                              */
  /* ------------------------------------------------------------------ */

  function prepararRuleta() {
    ajustarLienzo();

    if ("ResizeObserver" in window && el.canvas) {
      var observador = new ResizeObserver(function () {
        ajustarLienzo();
      });
      observador.observe(el.canvas.parentElement);
    } else {
      window.addEventListener("resize", ajustarLienzo);
    }
  }

  function ajustarLienzo() {
    if (!el.canvas || !el.ctx) return;
    // clientWidth ignora la rotación aplicada al lienzo; getBoundingClientRect
    // devolvería la caja girada y agrandaría el lienzo tras un giro.
    var lado = Math.max(120, Math.round(el.canvas.clientWidth || el.canvas.parentElement.clientWidth));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var pixeles = Math.round(lado * dpr);

    if (el.canvas.width !== pixeles || el.canvas.height !== pixeles) {
      el.canvas.width = pixeles;
      el.canvas.height = pixeles;
    }
    el.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dibujarRuleta(lado);
    el.lienzoListo = true;
  }

  function dibujarRuleta(lado) {
    var ctx = el.ctx;
    var centro = lado / 2;
    var radio = centro - 3;
    var paso = TAU / TOTAL;

    ctx.clearRect(0, 0, lado, lado);

    // Cuña por cuña (150), en quince bandas alternas de diez Salmos.
    for (var i = 0; i < TOTAL; i++) {
      var desde = -Math.PI / 2 + i * paso;
      var hasta = desde + paso;
      var banda = Math.floor(i / 10) % 2;
      ctx.beginPath();
      ctx.moveTo(centro, centro);
      ctx.arc(centro, centro, radio, desde, hasta, false);
      ctx.closePath();
      ctx.fillStyle = (banda === 0) ? "#6d7952" : "#efe1c4";
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = "rgba(52,42,24,0.10)";
      ctx.stroke();

      // Separadores dorados cada diez Salmos.
      if (i % 10 === 0) {
        ctx.beginPath();
        ctx.moveTo(centro, centro);
        ctx.lineTo(
          centro + Math.cos(desde) * radio,
          centro + Math.sin(desde) * radio
        );
        ctx.lineWidth = Math.max(1, lado * 0.0035);
        ctx.strokeStyle = "rgba(201,168,106,0.9)";
        ctx.stroke();
      }
    }

    // Profundidad radial.
    var degradado = ctx.createRadialGradient(
      centro, centro * 0.78, radio * 0.12,
      centro, centro, radio
    );
    degradado.addColorStop(0, "rgba(255,255,255,0.18)");
    degradado.addColorStop(0.62, "rgba(255,255,255,0)");
    degradado.addColorStop(1, "rgba(58,42,18,0.16)");
    ctx.beginPath();
    ctx.arc(centro, centro, radio, 0, TAU);
    ctx.fillStyle = degradado;
    ctx.fill();

    // Aro exterior dorado.
    ctx.beginPath();
    ctx.arc(centro, centro, radio - lado * 0.006, 0, TAU);
    ctx.lineWidth = Math.max(2, lado * 0.007);
    ctx.strokeStyle = "#c9a86a";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(centro, centro, radio * 0.93, 0, TAU);
    ctx.lineWidth = Math.max(1, lado * 0.002);
    ctx.strokeStyle = "rgba(255,253,247,0.45)";
    ctx.stroke();

    // Números cada diez Salmos, orientados hacia fuera.
    var fuente = Math.max(12, Math.round(lado * 0.033));
    ctx.font = "700 " + fuente + "px Georgia, 'Times New Roman', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(38,28,12,0.28)";
    ctx.shadowBlur = Math.max(1, lado * 0.004);

    for (var n = 10; n <= TOTAL; n += 10) {
      var indice = n - 1;
      var angulo = -Math.PI / 2 + (indice + 0.5) * paso;
      var distancia = radio * 0.80;
      var x = centro + Math.cos(angulo) * distancia;
      var y = centro + Math.sin(angulo) * distancia;
      var enOliva = (Math.floor(indice / 10) % 2) === 0;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angulo + Math.PI / 2);
      ctx.fillStyle = enOliva ? "#fbf5e6" : "#4a3a24";
      ctx.fillText(String(n), 0, 0);
      ctx.restore();
    }
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";

    // Puntos dorados en cada frontera de diez.
    for (var m = 0; m <= TOTAL; m += 10) {
      var a = -Math.PI / 2 + m * paso;
      var px = centro + Math.cos(a) * (radio * 0.955);
      var py = centro + Math.sin(a) * (radio * 0.955);
      var rp = Math.max(1.6, lado * 0.0045);
      ctx.beginPath();
      ctx.arc(px, py, rp, 0, TAU);
      ctx.fillStyle = "#d9bd8b";
      ctx.fill();
    }
  }

  function girarRuleta() {
    if (estado.girando || !estado.datos) return;

    estado.girando = true;
    activarAudio();
    var token = ++estado.animacion;
    el.btnGirar.disabled = true;
    el.textoGirar.textContent = "Girando…";
    el.estadoRuleta.textContent = "La ruleta gira entre los 150 Salmos…";

    var elegido = 1 + Math.floor(Math.random() * TOTAL);
    var paso = TAU / TOTAL;
    var destino = -(elegido - 0.5) * paso;
    var actual = estado.rotacion;
    var delta = ((destino - actual) % TAU + TAU) % TAU;
    var vueltas = 6 + Math.floor(Math.random() * 3);
    var giroTotal = vueltas * TAU + delta;
    var duracion = movimientoReducido.matches ? 450 : 5200;
    var inicio = null;
    var pasoGrupo = paso * 10;
    var ultimoCruce = Math.floor((estado.rotacion + Math.PI / 2) / pasoGrupo);
    var ultimoTic = 0;

    function pasoDeAnimacion(ahora) {
      if (token !== estado.animacion) return;
      if (inicio === null) inicio = ahora;
      var avance = Math.min(1, (ahora - inicio) / duracion);
      var suavizado = 1 - Math.pow(1 - avance, 5);
      var rotacion = actual + giroTotal * suavizado;

      estado.rotacion = rotacion;
      el.canvas.style.transform = "rotate(" + rotacion + "rad)";

      // Un clic por cada diez Salmos que pasan bajo la aguja, con límite de
      // frecuencia para que el repiqueteo sea nítido y no sature.
      var cruce = Math.floor((rotacion + Math.PI / 2) / pasoGrupo);
      if (cruce !== ultimoCruce) {
        ultimoCruce = cruce;
        if (ahora - ultimoTic >= 26) {
          ultimoTic = ahora;
          // Más suave al principio y más nítido al frenar.
          sonarTic(0.04 + avance * 0.03);
        }
      }

      if (avance < 1) {
        window.requestAnimationFrame(pasoDeAnimacion);
      } else {
        estado.girando = false;
        el.btnGirar.disabled = false;
        el.textoGirar.textContent = "Girar de nuevo";

        el.estadoRuleta.textContent = "La ruleta eligió el Salmo " + elegido + ".";
        mostrarSalmo(elegido, { origen: "ruleta" });

        el.ruletaNumero.classList.remove("pulso");
        void el.ruletaNumero.offsetWidth;
        el.ruletaNumero.classList.add("pulso");

        window.setTimeout(sonarFinal, 60);
      }
    }

    window.requestAnimationFrame(pasoDeAnimacion);
  }

  /**
   * Coloca la ruleta con el Salmo indicado bajo la aguja, sin sortearlo.
   * Sirve para que el eje y la aguja sigan siendo coherentes al buscar.
   */
  function alinearRuleta(numero, animar) {
    if (estado.girando || !el.canvas) return;

    var paso = TAU / TOTAL;
    var destino = -(numero - 0.5) * paso;
    var actual = estado.rotacion;
    var delta = ((destino - actual) % TAU + TAU) % TAU;
    if (delta > Math.PI) delta -= TAU;

    if (Math.abs(delta) < 0.0004) return;

    var token = ++estado.animacion;

    if (!animar || movimientoReducido.matches) {
      estado.rotacion = actual + delta;
      el.canvas.style.transform = "rotate(" + estado.rotacion + "rad)";
      return;
    }

    var inicio = null;
    var duracion = 720;

    function pasoDeAlineacion(ahora) {
      if (token !== estado.animacion) return;
      if (inicio === null) inicio = ahora;
      var avance = Math.min(1, (ahora - inicio) / duracion);
      var suavizado = 1 - Math.pow(1 - avance, 3);
      estado.rotacion = actual + delta * suavizado;
      el.canvas.style.transform = "rotate(" + estado.rotacion + "rad)";

      if (avance < 1) window.requestAnimationFrame(pasoDeAlineacion);
    }

    window.requestAnimationFrame(pasoDeAlineacion);
  }

  /* ------------------------------------------------------------------ */
  /* Sonido de la ruleta (Web Audio API, sin archivos externos)          */
  /* ------------------------------------------------------------------ */

  var CLAVE_SONIDO = "salmos-sonido";

  function leerPreferenciaSonido() {
    try {
      return window.localStorage.getItem(CLAVE_SONIDO) !== "off";
    } catch (error) {
      return true;
    }
  }

  function guardarPreferenciaSonido(activo) {
    try {
      window.localStorage.setItem(CLAVE_SONIDO, activo ? "on" : "off");
    } catch (error) {
      /* Sin almacenamiento: la preferencia dura solo esta visita. */
    }
  }

  function configurarSonido() {
    estado.sonido.activo = leerPreferenciaSonido();

    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      estado.sonido.activo = false;
      if (el.btnSonido) {
        el.btnSonido.disabled = true;
        el.btnSonido.title = "Este navegador no admite audio.";
        el.btnSonido.setAttribute("aria-label", "Audio no disponible");
      }
    }

    aplicarEstadoSonido(false);
  }

  function aplicarEstadoSonido(conAviso) {
    if (!el.btnSonido) return;

    var activo = estado.sonido.activo;
    el.btnSonido.setAttribute("aria-pressed", activo ? "true" : "false");
    el.btnSonido.setAttribute(
      "aria-label",
      activo ? "Desactivar sonido de la ruleta" : "Activar sonido de la ruleta"
    );
    el.btnSonido.title = activo
      ? "Sonido de la ruleta: activado"
      : "Sonido de la ruleta: desactivado";

    if (conAviso) {
      avisar(activo ? "Sonido de la ruleta activado." : "Sonido de la ruleta desactivado.");
    }
  }

  function alternarSonido() {
    if (!el.btnSonido || el.btnSonido.disabled) return;

    estado.sonido.activo = !estado.sonido.activo;
    guardarPreferenciaSonido(estado.sonido.activo);
    aplicarEstadoSonido(true);

    if (estado.sonido.activo) {
      var ctx = activarAudio();
      if (ctx) {
        reanudarAudio(ctx).then(function () {
          sonarTic(0.06);
        });
      }
    }
  }

  function activarAudio() {
    if (!estado.sonido.activo) return null;

    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;

    if (!estado.sonido.ctx) {
      try {
        estado.sonido.ctx = new AC();
      } catch (error) {
        estado.sonido.activo = false;
        aplicarEstadoSonido(false);
        return null;
      }

      estado.sonido.maestro = estado.sonido.ctx.createGain();
      estado.sonido.maestro.gain.value = 0.6;
      estado.sonido.maestro.connect(estado.sonido.ctx.destination);
    }

    reanudarAudio(estado.sonido.ctx);
    return estado.sonido.ctx;
  }

  function reanudarAudio(ctx) {
    if (!ctx || ctx.state === "running" || typeof ctx.resume !== "function") {
      return Promise.resolve();
    }
    try {
      var resultado = ctx.resume();
      return resultado && typeof resultado.then === "function"
        ? resultado
        : Promise.resolve();
    } catch (error) {
      return Promise.resolve();
    }
  }

  function sonarTic(intensidad) {
    if (!estado.sonido.activo) return;
    window.SALMOS_SONIDO.ticks += 1;

    var ctx = estado.sonido.ctx;
    if (!ctx || ctx.state !== "running") return;

    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var ganancia = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(1350 + Math.random() * 450, t);

    var volumen = intensidad || 0.045;
    ganancia.gain.setValueAtTime(0.0001, t);
    ganancia.gain.exponentialRampToValueAtTime(volumen, t + 0.004);
    ganancia.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);

    osc.connect(ganancia);
    ganancia.connect(estado.sonido.maestro);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  function sonarFinal() {
    if (!estado.sonido.activo) return;
    window.SALMOS_SONIDO.chimes += 1;

    var ctx = estado.sonido.ctx;
    if (!ctx || ctx.state !== "running") return;

    // Arpegio de campanas: do5, mi5, sol5, do6.
    var base = 523.25;
    var notas = [0, 4, 7, 12];

    notas.forEach(function (semitonos, indice) {
      var frecuencia = base * Math.pow(2, semitonos / 12);
      var cuando = ctx.currentTime + indice * 0.085;

      [1, 2].forEach(function (armonico, capa) {
        var osc = ctx.createOscillator();
        var ganancia = ctx.createGain();

        osc.type = capa === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(frecuencia * armonico, cuando);

        var volumen = capa === 0 ? 0.12 : 0.025;
        var caida = capa === 0 ? 1.5 : 0.55;

        ganancia.gain.setValueAtTime(0.0001, cuando);
        ganancia.gain.exponentialRampToValueAtTime(volumen, cuando + 0.015);
        ganancia.gain.exponentialRampToValueAtTime(0.0001, cuando + caida);

        osc.connect(ganancia);
        ganancia.connect(estado.sonido.maestro);
        osc.start(cuando);
        osc.stop(cuando + caida + 0.05);
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Mostrar un Salmo                                                    */
  /* ------------------------------------------------------------------ */

  function mostrarSalmo(numero, opciones) {
    opciones = opciones || {};
    if (!estado.datos) return;

    numero = Math.min(TOTAL, Math.max(1, Math.round(Number(numero) || 1)));
    var salmo = estado.datos.salmos[numero - 1];
    if (!salmo) return;

    estado.actual = numero;
    detenerAudio();

    el.titulo.textContent = "Salmo " + salmo.numero;
    el.numeroDecorativo.textContent = String(salmo.numero);
    el.ruletaNumero.textContent = String(salmo.numero);
    alinearRuleta(salmo.numero, opciones.animarRuleta !== false);

    if (salmo.subtitulo) {
      el.subtitulo.textContent = salmo.subtitulo;
      el.subtitulo.hidden = false;
    } else {
      el.subtitulo.textContent = "";
      el.subtitulo.hidden = true;
    }

    var fragmento = document.createDocumentFragment();
    var seccionVista = null;

    salmo.versiculos.forEach(function (versiculo) {
      if (versiculo.seccion && versiculo.seccion !== seccionVista) {
        seccionVista = versiculo.seccion;
        var tituloSeccion = document.createElement("h3");
        tituloSeccion.className = "seccion-acrostica";
        tituloSeccion.textContent = seccionVista;
        fragmento.appendChild(tituloSeccion);
      }

      var parrafo = document.createElement("p");
      parrafo.className = "versiculo";

      var num = document.createElement("span");
      num.className = "num";
      num.textContent = String(versiculo.n);
      num.setAttribute("aria-hidden", "true");

      var texto = document.createElement("span");
      texto.className = "texto";
      texto.textContent = versiculo.texto;

      parrafo.appendChild(num);
      parrafo.appendChild(texto);
      fragmento.appendChild(parrafo);
    });

    el.texto.replaceChildren(fragmento);
    marcarIndiceActual();

    if (opciones.desplazar !== false) {
      el.lector.scrollIntoView({
        behavior: movimientoReducido.matches ? "auto" : "smooth",
        block: "start"
      });
      el.lector.classList.remove("destello");
      void el.lector.offsetWidth;
      el.lector.classList.add("destello");
    }

    if (opciones.anunciar !== false) {
      el.anuncio.textContent = "Salmo " + salmo.numero + " seleccionado, " +
        salmo.total_versiculos + " versículos.";
    }

    if (opciones.origen === "busqueda" || opciones.origen === "indice") {
      el.estadoRuleta.textContent = "Leyendo el Salmo " + salmo.numero + ".";
    }
  }

  function irARelativo(delta) {
    var destino = estado.actual + delta;
    if (destino < 1) destino = TOTAL;
    if (destino > TOTAL) destino = 1;
    mostrarSalmo(destino, { origen: "navegacion" });
  }

  /* ------------------------------------------------------------------ */
  /* Buscador                                                            */
  /* ------------------------------------------------------------------ */

  function limpiarError() {
    el.errorBusqueda.textContent = "";
    el.inputNumero.removeAttribute("aria-invalid");
  }

  function mostrarError(mensaje) {
    el.errorBusqueda.textContent = mensaje;
    el.inputNumero.setAttribute("aria-invalid", "true");
  }

  function buscar(evento) {
    if (evento) evento.preventDefault();
    if (!estado.datos) return;

    var valor = el.inputNumero.value.trim();
    limpiarError();

    if (!valor) {
      mostrarError("Escribe un número de Salmo entre 1 y 150.");
      el.inputNumero.focus();
      return;
    }

    if (!/^\d{1,3}$/.test(valor)) {
      mostrarError("Ingresa solo números, del 1 al 150.");
      el.inputNumero.focus();
      return;
    }

    var numero = parseInt(valor, 10);

    if (numero < 1 || numero > TOTAL) {
      mostrarError(
        numero > TOTAL
          ? "El Salmo " + numero + " no existe. Los Salmos van del 1 al 150."
          : "El Salmo " + numero + " no existe. Los Salmos van del 1 al 150."
      );
      el.inputNumero.focus();
      return;
    }

    el.inputNumero.value = String(numero);
    mostrarSalmo(numero, { origen: "busqueda" });
    el.inputNumero.blur();
  }

  /* ------------------------------------------------------------------ */
  /* Índice                                                              */
  /* ------------------------------------------------------------------ */

  function construirIndice() {
    var fragmento = document.createDocumentFragment();

    for (var n = 1; n <= TOTAL; n++) {
      var boton = document.createElement("button");
      boton.type = "button";
      boton.dataset.salmo = String(n);
      boton.textContent = String(n);
      boton.setAttribute("aria-label", "Leer el Salmo " + n);
      fragmento.appendChild(boton);
    }

    el.indiceGrid.replaceChildren(fragmento);

    el.indiceGrid.addEventListener("click", function (evento) {
      var boton = evento.target.closest("button[data-salmo]");
      if (!boton) return;
      mostrarSalmo(Number(boton.dataset.salmo), { origen: "indice" });
      el.indice.open = false;
    });
  }

  function marcarIndiceActual() {
    var botones = el.indiceGrid.querySelectorAll("button[data-salmo]");
    for (var i = 0; i < botones.length; i++) {
      var activo = Number(botones[i].dataset.salmo) === estado.actual;
      if (activo) {
        botones[i].setAttribute("aria-current", "true");
      } else {
        botones[i].removeAttribute("aria-current");
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Copiar e imprimir                                                   */
  /* ------------------------------------------------------------------ */

  function salmoActual() {
    return estado.datos.salmos[estado.actual - 1];
  }

  function textoParaCopiar(salmo) {
    var lineas = ["Salmo " + salmo.numero];

    if (salmo.subtitulo) {
      lineas.push("");
      lineas.push(salmo.subtitulo);
    }

    lineas.push("");

    salmo.versiculos.forEach(function (versiculo) {
      lineas.push(versiculo.n + " " + versiculo.texto);
    });

    lineas.push("");
    lineas.push("La Santa Biblia · Reina-Valera 1909 (Antigua) · wordproject.org");
    return lineas.join("\n");
  }

  function copiarConRespaldo(texto) {
    var area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();

    var copiado = false;
    try {
      copiado = document.execCommand("copy");
    } catch (error) {
      copiado = false;
    }
    document.body.removeChild(area);
    return copiado;
  }

  function copiarSalmo() {
    if (!estado.datos) return;
    var salmo = salmoActual();
    var texto = textoParaCopiar(salmo);

    function confirmar() {
      avisar("Salmo " + salmo.numero + " copiado al portapapeles.");
      el.anuncio.textContent = "Salmo " + salmo.numero + " copiado.";
    }

    if (navigator.clipboard && navigator.clipboard.writeText &&
        window.isSecureContext) {
      navigator.clipboard.writeText(texto).then(confirmar).catch(function () {
        if (copiarConRespaldo(texto)) {
          confirmar();
        } else {
          avisar("No se pudo copiar automáticamente. Selecciona el texto y cópialo.");
        }
      });
      return;
    }

    if (copiarConRespaldo(texto)) {
      confirmar();
    } else {
      avisar("No se pudo copiar automáticamente. Selecciona el texto y cópialo.");
    }
  }

  function imprimirSalmo() {
    if (!estado.datos) return;
    window.print();
  }

  /* ------------------------------------------------------------------ */
  /* Lectura en audio                                                    */
  /* ------------------------------------------------------------------ */

  function prepararVoces() {
    if (!("speechSynthesis" in window)) {
      el.btnEscuchar.disabled = true;
      el.selectorVoz.disabled = true;
      el.selectorVoz.title = "Este navegador no admite lectura en audio.";
      return;
    }

    cargarVoces();
    window.speechSynthesis.addEventListener("voiceschanged", cargarVoces);
  }

  function cargarVoces() {
    if (!("speechSynthesis" in window)) return;

    var todas = window.speechSynthesis.getVoices() || [];
    var espanolas = todas.filter(function (voz) {
      return voz.lang && voz.lang.toLowerCase().indexOf("es") === 0;
    });

    espanolas.sort(function (a, b) {
      var prioridad = function (voz) {
        var idioma = voz.lang.toLowerCase();
        if (idioma.indexOf("es-419") === 0) return 0; // español neutro latinoamericano
        if (idioma.indexOf("es-mx") === 0) return 1;
        if (idioma.indexOf("es-us") === 0) return 2;
        if (idioma.indexOf("es-es") === 0) return 3;
        return 4;
      };
      return prioridad(a) - prioridad(b) || a.name.localeCompare(b.name);
    });

    var seleccion = el.selectorVoz.value;
    var opciones = document.createDocumentFragment();

    var predeterminada = document.createElement("option");
    predeterminada.value = "";
    predeterminada.textContent = "Predeterminado Español Neutro";
    opciones.appendChild(predeterminada);

    espanolas.forEach(function (voz, indice) {
      var opcion = document.createElement("option");
      opcion.value = String(indice);
      opcion.textContent = voz.name + " (" + voz.lang + ")";
      opciones.appendChild(opcion);
    });

    el.selectorVoz.replaceChildren(opciones);

    if (seleccion && el.selectorVoz.querySelector('option[value="' + seleccion + '"]')) {
      el.selectorVoz.value = seleccion;
    }

    el.vocesEspanolas = espanolas;
  }

  function vozElegida() {
    var voces = el.vocesEspanolas || [];
    var valor = el.selectorVoz.value;
    if (valor === "") return null;
    return voces[Number(valor)] || null;
  }

  function dividirTexto(texto, maximo) {
    var limpio = String(texto).replace(/\s+/g, " ").trim();
    var partes = [];
    var actual = "";

    limpio.split(" ").forEach(function (palabra) {
      if (actual && (actual + " " + palabra).length > maximo) {
        partes.push(actual);
        actual = palabra;
      } else {
        actual = actual ? actual + " " + palabra : palabra;
      }
    });

    if (actual) partes.push(actual);
    return partes;
  }

  function alternarAudio() {
    if (!("speechSynthesis" in window)) {
      avisar("Este navegador no admite la lectura en audio.");
      return;
    }

    if (estado.hablando) {
      detenerAudio();
      return;
    }

    var salmo = salmoActual();
    var partes = ["Salmo " + salmo.numero + "."];

    if (salmo.subtitulo) partes.push(salmo.subtitulo + ".");
    salmo.versiculos.forEach(function (versiculo) {
      partes.push(versiculo.texto);
    });

    var texto = partes.join(" ");
    var trozos = dividirTexto(texto, 220);
    var voz = vozElegida();

    window.speechSynthesis.cancel();

    estado.hablando = true;
    el.btnEscuchar.setAttribute("aria-pressed", "true");
    el.textoEscuchar.textContent = "Detener";
    el.anuncio.textContent = "Reproduciendo el Salmo " + salmo.numero + " en audio.";

    var pendientes = trozos.length;
    var finalizado = false;

    function terminar() {
      if (finalizado) return;
      finalizado = true;
      estado.hablando = false;
      el.btnEscuchar.setAttribute("aria-pressed", "false");
      el.textoEscuchar.textContent = "Escuchar";
    }

    trozos.forEach(function (trozo, indice) {
      var locucion = new SpeechSynthesisUtterance(trozo);
      locucion.lang = voz ? voz.lang : "es-419";
      if (voz) locucion.voice = voz;
      locucion.rate = 0.96;
      locucion.pitch = 1;
      locucion.volume = 1;

      locucion.onend = function () {
        pendientes -= 1;
        if (pendientes <= 0) terminar();
      };

      locucion.onerror = function (evento) {
        if (evento && (evento.error === "interrupted" || evento.error === "canceled")) {
          return;
        }
        terminar();
        avisar("La lectura en audio se interrumpió.");
      };

      if (indice === 0) {
        locucion.onstart = function () {
          el.anuncio.textContent = "Lectura en audio del Salmo " + salmo.numero + " iniciada.";
        };
      }

      window.speechSynthesis.speak(locucion);
    });
  }

  function detenerAudio() {
    if (!("speechSynthesis" in window)) return;
    if (!estado.hablando) return;

    estado.hablando = false;
    window.speechSynthesis.cancel();
    el.btnEscuchar.setAttribute("aria-pressed", "false");
    el.textoEscuchar.textContent = "Escuchar";
  }

  /* ------------------------------------------------------------------ */
  /* Avisos                                                              */
  /* ------------------------------------------------------------------ */

  function avisar(mensaje) {
    el.aviso.textContent = mensaje;
    el.aviso.classList.add("visible");

    window.clearTimeout(estado.avisoTimer);
    estado.avisoTimer = window.setTimeout(function () {
      el.aviso.classList.remove("visible");
    }, 3200);
  }

  /* ------------------------------------------------------------------ */
  /* Eventos                                                             */
  /* ------------------------------------------------------------------ */

  function conectarEventos() {
    el.btnGirar.addEventListener("click", girarRuleta);
    el.btnSonido.addEventListener("click", alternarSonido);
    el.formBuscar.addEventListener("submit", buscar);

    el.inputNumero.addEventListener("input", function () {
      limpiarError();
      this.value = this.value.replace(/[^\d]/g, "").slice(0, 3);
    });

    el.btnAnterior.addEventListener("click", function () { irARelativo(-1); });
    el.btnSiguiente.addEventListener("click", function () { irARelativo(1); });

    el.btnCopiar.addEventListener("click", copiarSalmo);
    el.btnImprimir.addEventListener("click", imprimirSalmo);
    el.btnEscuchar.addEventListener("click", alternarAudio);

    el.selectorVoz.addEventListener("change", function () {
      if (estado.hablando) {
        detenerAudio();
        alternarAudio();
      }
    });

    var sugerencias = document.querySelectorAll(".sugerencias .chip");
    for (var i = 0; i < sugerencias.length; i++) {
      sugerencias[i].addEventListener("click", function () {
        mostrarSalmo(Number(this.dataset.salmo), { origen: "indice" });
      });
    }

    document.addEventListener("keydown", function (evento) {
      if (evento.target !== document.body) return;
      if (evento.key === "ArrowLeft") { irARelativo(-1); }
      if (evento.key === "ArrowRight") { irARelativo(1); }
    });

    window.addEventListener("beforeprint", function () {
      document.title = "Salmo " + estado.actual + " · Salmos";
    });

    window.addEventListener("afterprint", function () {
      document.title = TITULO_ORIGINAL;
    });

    window.addEventListener("pagehide", detenerAudio);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", alCargarDOM);
  } else {
    alCargarDOM();
  }
})();
