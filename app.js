const API_KEY_STORAGE = "plv_diligencias_ai_key";
const API_PROVIDER_STORAGE = "plv_diligencias_ai_provider";
const API_MODEL_STORAGE = "plv_diligencias_ai_model";
const THEME_STORAGE = "plv_diligencias_theme";

function detectarProveedorPorClave(key) {
  const k = (key || "").trim();
  return k ? "gemini" : null;
}

function resolverProveedorActivo() {
  return "gemini";
}

function nombreProveedor() {
  return "Gemini (Google · Gratis)";
}

function modeloPorDefecto() {
  return "gemini-3.5-flash-lite";
}

// Tema claro / oscuro
const btnTheme = document.getElementById("btnTheme");

function aplicarTema(tema) {
  document.documentElement.setAttribute("data-theme", tema);
  localStorage.setItem(THEME_STORAGE, tema);
  if (tema === "dark") {
    btnTheme.innerHTML = '☀️ <span class="hide-mobile">Claro</span>';
  } else {
    btnTheme.innerHTML = '🌙 <span class="hide-mobile">Oscuro</span>';
  }
}

const temaGuardado =
  localStorage.getItem(THEME_STORAGE) ||
  (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
aplicarTema(temaGuardado);

btnTheme.addEventListener("click", () => {
  const actual = document.documentElement.getAttribute("data-theme");
  aplicarTema(actual === "dark" ? "light" : "dark");
});

// Estado en memoria (sin base de datos)
let indicativos = [];
let nips = [];
let personas = [];
let vehiculos = [];

// Formateo automático por barras (como fecha de nacimiento)
function formatearBarrasNumericas(valor, grupos) {
  const digitos = String(valor || "").replace(/\D+/g, "");
  if (!digitos) return "";
  const partes = [];
  let idx = 0;
  for (const tam of grupos) {
    if (idx >= digitos.length) break;
    partes.push(digitos.slice(idx, idx + tam));
    idx += tam;
  }
  if (idx < digitos.length) {
    partes[partes.length - 1] += digitos.slice(idx);
  }
  return partes.join("/");
}

function formatearTelefonoConEspacios(valor) {
  const digitos = String(valor || "").replace(/\D+/g, "");
  if (!digitos) return "";
  const grupos = [];
  for (let i = 0; i < digitos.length; i += 3) {
    grupos.push(digitos.slice(i, i + 3));
  }
  return grupos.join(" ");
}

function formatearFechaNacimientoConBarras(valor) {
  return formatearBarrasNumericas(valor, [2, 2, 4]);
}

const MESES_LETRAS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
];

function formatearFechaEnLetras(fechaObj) {
  if (!fechaObj || Number.isNaN(fechaObj.getTime())) return "";
  const dia = fechaObj.getDate();
  const mes = MESES_LETRAS[fechaObj.getMonth()] || "";
  const anio = fechaObj.getFullYear();
  return `${dia} de ${mes} de ${anio}`;
}

function formatearHoraALas(fechaObj) {
  if (!fechaObj || Number.isNaN(fechaObj.getTime())) return "";
  const hora = fechaObj.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  return `a las ${hora} horas`;
}

function parsearFechaCreacionTexto(texto) {
  const m = String(texto || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?$/);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]) - 1;
  const anio = Number(m[3]);
  const hora = m[4] ? Number(m[4]) : 0;
  const min = m[5] ? Number(m[5]) : 0;
  const d = new Date(anio, mes, dia, hora, min);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatearNacimientoEnLetras(nacRaw) {
  const txt = String(nacRaw || "").trim();
  if (!txt) return "";
  const m = txt.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (!m) return txt;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (Number.isNaN(d.getTime())) return txt;
  return formatearFechaEnLetras(d);
}

// Elementos DOM
const numSireEl = document.getElementById("numSire");
if (numSireEl) {
  numSireEl.addEventListener("input", () => {
    const limpio = numSireEl.value.replace(/\D+/g, "");
    if (numSireEl.value !== limpio) numSireEl.value = limpio;
  });
}

const fechaCreacionEl = document.getElementById("fechaCreacion");
const fechaActuacionEl = document.getElementById("fechaActuacion");
const lugarHechosEl = document.getElementById("lugarHechos");
const tipoActuacionEl = document.getElementById("tipoActuacion");
const dependenciaTxtEl = document.getElementById("dependenciaTxt");

// Catálogo de delitos (Código Penal / diligencias policiales) para autocompletado
const DELITOS_CATALOGO = [
  
  "Lesiones",
  "Maltrato en el ámbito familiar / Violencia de género",
  "Amenazas",
  "Coacciones",
  "Intento de Suicidio",
  "Omisión del deber de socorro",
  "Allanamiento de morada",
  "Usurpación de inmueble",
  "Hurto",
  "Hurto multirreincidente / Delito leve de hurto",
  "Estafa",
  "Apropiación indebida",
  "Daños",
  "Defraudación de fluido eléctrico o análogas",
  "Contra la salud pública / Tráfico de drogas",
  "Falsedad documental",
  "Usurpación de estado civil",
  "Contra la Administración de Justicia / Quebrantamiento de condena",
  "Resistencia o desobediencia grave a agente de la autoridad",
  "Desórdenes públicos",
  "Tenencia, tráfico o depósito de armas o explosivos",
  "Incendio / Riesgo de incendio",
  "Contra los recursos naturales y el medio ambiente",
  "Maltrato o abandono animal",
];

// Actuaciones para informes, agrupadas por categoría
const TAREAS_POR_CATEGORIA = {
  
  "Tráfico y vehículos": [
    "Vehículo abandonado (expediente de retirada)",
    "Estacionamiento indebido (vados, plazas PMR, carga y descarga)",
    "Comprobación e inspección de vados",
    "Control de tarjeta de estacionamiento PMR",
    "Señalización vial (colocación, reposición, retirada o daños)",
    "Control de VMP (patinetes) y bicicletas",
    "Inspección de transportes (taxi, VTC, escolar o mercancías)",
    "Vehículo con ruidos o escape modificado",
    "Regulación del tráfico (colegios, obras o eventos)"
  ],
  "Vía pública, limpieza y urbanismo": [
    "Ocupación de la vía por obras o mudanzas sin autorización o señalización",
    "Obras sin licencia o no ajustadas al proyecto (inspección urbanística)",
    "Deficiencias en la vía (baches, alcantarillas, farolas, ramas o cables)",
    "Desperfectos en mobiliario urbano o pintadas/grafitis",
    "Limpieza y residuos (basura, enseres, escombros o deyecciones)",
    "Vertidos ilegales de aguas residuales, aceites o contaminantes",
    "Poda o tala no autorizada de arbolado público o protegido",
    "Solar en mal estado (vallado, basura o riesgo de incendio)",
    "Acampada o pernocta no autorizada"
  ],
  "Convivencia y animales": [
    "Ruidos y molestias (vía pública, locales, domicilios o botellón)",
    "Consumo de alcohol en vía pública fuera de zonas autorizadas",
    "Mendicidad o venta ambulante no autorizada",
    "Tenencia de animales (sueltos, bozal PPP, microchip o cartilla)",
    "Animal abandonado, extraviado o herido"
  ],
  "Establecimientos y hostelería": [
    "Control de terrazas de hostelería",
    "Inspección de licencias, aforo y medidas de seguridad",
    "Incumplimiento de horarios de cierre",
    "Venta de alcohol o tabaco a menores",
    "Derecho de admisión y seguridad privada (habilitación TIP)"
  ],
  "Asistencia y servicios": [
    "Menor en riesgo, absentismo o desamparo (Servicios Sociales / Fiscalía de Menores)",
    "Persona mayor o vulnerable desorientada o en necesidad (Servicios Sociales)",
    "Comprobación de residencia o convivencia",
    "Notificación o citación administrativa"
  ]
};
const TAREAS_CATALOGO = Object.values(TAREAS_POR_CATEGORIA).flat();
const categoriaDe = (t) => Object.keys(TAREAS_POR_CATEGORIA).find((c) => TAREAS_POR_CATEGORIA[c].includes(t)) || "";
const sinTildes = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

let modoDocumento = "diligencia";
const catalogoActual = () => (modoDocumento === "informe" ? TAREAS_CATALOGO : DELITOS_CATALOGO);

const delitosListEl = document.getElementById("delitosList");
const delitosDropdownEl = document.getElementById("delitosDropdown");

function poblarDatalistDelitos() {
  if (!delitosListEl) return;
  delitosListEl.innerHTML = "";
  catalogoActual().forEach((delito) => {
    const opt = document.createElement("option");
    opt.value = delito;
    delitosListEl.appendChild(opt);
  });
}

function renderDelitosDropdown(filtro = "") {
  if (!delitosDropdownEl) return;
  const q = sinTildes(filtro.trim());
  const coincidencias = q
    ? catalogoActual().filter((d) => sinTildes(`${d} ${modoDocumento === "informe" ? categoriaDe(d) : ""}`).includes(q))
    : catalogoActual();

  delitosDropdownEl.innerHTML = "";
  if (!coincidencias.length) {
    delitosDropdownEl.classList.add("hidden");
    return;
  }

  const limite = modoDocumento === "informe" ? coincidencias.length : 12;
  let categoriaPrevia = "";
  coincidencias.slice(0, limite).forEach((delito) => {
    const categoria = modoDocumento === "informe" ? categoriaDe(delito) : "";
    if (categoria !== categoriaPrevia) {
      const rotulo = document.createElement("div");
      rotulo.textContent = categoria;
      rotulo.style.cssText = "padding:8px 12px;font-weight:700;font-size:0.8rem;text-transform:uppercase;opacity:0.65";
      delitosDropdownEl.appendChild(rotulo);
      categoriaPrevia = categoria;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "autocomplete-item";
    btn.setAttribute("role", "option");
    btn.textContent = delito;
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      tipoActuacionEl.value = delito;
      delitosDropdownEl.classList.add("hidden");
    });
    delitosDropdownEl.appendChild(btn);
  });

  delitosDropdownEl.classList.remove("hidden");
}

poblarDatalistDelitos();

tipoActuacionEl.addEventListener("focus", () => renderDelitosDropdown(tipoActuacionEl.value));
tipoActuacionEl.addEventListener("input", () => renderDelitosDropdown(tipoActuacionEl.value));
tipoActuacionEl.addEventListener("blur", () => {
  setTimeout(() => delitosDropdownEl.classList.add("hidden"), 150);
});

// Cambio entre Diligencias e Informes (cada uno recuerda su selección)
const seleccionPorModo = { diligencia: "", informe: "" };
function cambiarModo(modo) {
  const esInforme = modo === "informe";
  seleccionPorModo[modoDocumento] = tipoActuacionEl.value;
  modoDocumento = esInforme ? "informe" : "diligencia";
  tipoActuacionEl.value = seleccionPorModo[modoDocumento];
  tipoActuacionEl.placeholder = esInforme ? "Ej. Ocupación de vía pública..." : "Ej. Hurto, Robo con fuerza, Seguridad vial...";
  const etiqueta = document.querySelector('label[for="tipoActuacion"]');
  if (etiqueta) etiqueta.textContent = esInforme ? "Tarea administrativa (escribe para filtrar)" : "Tipo de delito / diligencia (escribe para filtrar)";
  const titulo = document.querySelector("h1");
  if (titulo) titulo.textContent = esInforme ? "Informes" : "Diligencias de Prevención";
  [["btnModoDiligencia", !esInforme], ["btnModoInforme", esInforme]].forEach(([id, activo]) => {
    const boton = document.getElementById(id);
    boton.className = activo ? "btn add-btn" : "btn secondary";
    boton.setAttribute("aria-pressed", String(activo));
  });
  poblarDatalistDelitos();
  delitosDropdownEl.classList.add("hidden");
}
document.getElementById("btnModoDiligencia").addEventListener("click", () => cambiarModo("diligencia"));
document.getElementById("btnModoInforme").addEventListener("click", () => cambiarModo("informe"));

const indicativoInputEl = document.getElementById("indicativoInput");
const btnAddIndicativo = document.getElementById("btnAddIndicativo");
const indicativosListEl = document.getElementById("indicativosList");

const nipInputEl = document.getElementById("nipInput");
const btnAddNip = document.getElementById("btnAddNip");
const nipsListEl = document.getElementById("nipsList");

const camDniInputEl = document.getElementById("camDniInput");
const personaRolEl = document.getElementById("personaRol");
const personaDniEl = document.getElementById("personaDni");
const personaNombreEl = document.getElementById("personaNombre");
const personaDomicilioEl = document.getElementById("personaDomicilio");
const personaObsEl = document.getElementById("personaObs");
const personaNacimientoEl = document.getElementById("personaNacimiento");
const personaTelefonoEl = document.getElementById("personaTelefono");
const btnAddPersona = document.getElementById("btnAddPersona");
const personasListEl = document.getElementById("personasList");

const camVehiculoInputEl = document.getElementById("camVehiculoInput");
const vehMatriculaEl = document.getElementById("vehMatricula");
const vehMarcaEl = document.getElementById("vehMarca");
const vehModeloEl = document.getElementById("vehModelo");
const vehColorEl = document.getElementById("vehColor");
const vehObsEl = document.getElementById("vehObs");
const btnAddVehiculo = document.getElementById("btnAddVehiculo");
const vehiculosListEl = document.getElementById("vehiculosList");

const efectosIntervenidosEl = document.getElementById("efectosIntervenidos");
const normativaRefEl = document.getElementById("normativaRef");
const piePaginaDestinoEl = document.getElementById("piePaginaDestino");

const dictadoIntervencionEl = document.getElementById("dictadoIntervencion");
const minutaFinalEl = document.getElementById("minutaFinal");
const iaStatusEl = document.getElementById("iaStatus");

const btnGenerarIA = document.getElementById("btnGenerarIA");
const btnExportWord = document.getElementById("btnExportWord");
const btnLimpiar = document.getElementById("btnLimpiar");

// Modal API Key
const settingsModal = document.getElementById("settingsModal");
const btnSettings = document.getElementById("btnSettings");
const btnCloseModal = document.getElementById("btnCloseModal");
const btnSaveKey = document.getElementById("btnSaveKey");
const apiProviderSelect = document.getElementById("apiProviderSelect");
const detectedProviderBadge = document.getElementById("detectedProviderBadge");
const apiKeyInput = document.getElementById("apiKeyInput");
const apiModelInput = document.getElementById("apiModelInput");

function actualizarBadgeDeteccion() {
  if (!detectedProviderBadge) return;
  const detectado = detectarProveedorPorClave(apiKeyInput.value);
  const pref = apiProviderSelect ? apiProviderSelect.value : "auto";
  if (pref !== "auto") {
    detectedProviderBadge.textContent = `Modo manual: ${nombreProveedor(pref)}`;
  } else if (detectado) {
    detectedProviderBadge.textContent = `Proveedor detectado: ${nombreProveedor(detectado)}`;
  } else {
    detectedProviderBadge.textContent = "Proveedor detectado: pendiente (por defecto Gemini si no coincide prefijo)";
  }
}

function setStatus(mensaje, tipo = "info") {
  if (!mensaje) {
    iaStatusEl.classList.add("hidden");
    iaStatusEl.textContent = "";
    return;
  }
  iaStatusEl.textContent = mensaje;
  iaStatusEl.className = `status-box ${tipo}`;
}

function setFechaInicio() {
  const ahora = new Date();
  fechaCreacionEl.value = ahora.toLocaleString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
setFechaInicio();

// Modal ajustes
btnSettings.addEventListener("click", () => {
  apiKeyInput.value = localStorage.getItem(API_KEY_STORAGE) || "";
  apiModelInput.value = localStorage.getItem(API_MODEL_STORAGE) || modeloPorDefecto();
  actualizarBadgeDeteccion();
  settingsModal.classList.remove("hidden");
});
apiKeyInput.addEventListener("input", actualizarBadgeDeteccion);
btnCloseModal.addEventListener("click", () => settingsModal.classList.add("hidden"));
btnSaveKey.addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  const model = apiModelInput.value.trim();
  localStorage.setItem(API_PROVIDER_STORAGE, "gemini");
  if (model) localStorage.setItem(API_MODEL_STORAGE, model);
  else localStorage.removeItem(API_MODEL_STORAGE);

  if (key) {
    localStorage.setItem(API_KEY_STORAGE, key);
    setStatus(`Configuración guardada (${nombreProveedor()}).`, "ok");
  } else {
    localStorage.removeItem(API_KEY_STORAGE);
    setStatus("API Key de Gemini eliminada. Puedes usar el borrador local gratis.", "warn");
  }
  settingsModal.classList.add("hidden");
});

// Chips dinámicos (Indicativos y NIP)
function renderChips(lista, contenedor) {
  contenedor.innerHTML = "";
  lista.forEach((item, index) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = item;
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "×";
    del.addEventListener("click", () => {
      lista.splice(index, 1);
      renderChips(lista, contenedor);
    });
    chip.appendChild(del);
    contenedor.appendChild(chip);
  });
}

function addChipItem(inputEl, lista, contenedorEl) {
  const val = inputEl.value.trim();
  if (!val) return;
  lista.push(val);
  inputEl.value = "";
  inputEl.focus();
  renderChips(lista, contenedorEl);
}

const indicativoSelectEl = document.getElementById("indicativoSelect");
const nipSelectEl = document.getElementById("nipSelect");

if (indicativoSelectEl) {
  indicativoSelectEl.addEventListener("change", () => {
    const val = indicativoSelectEl.value.trim();
    if (!val) return;
    if (!indicativos.includes(val)) {
      indicativos.push(val);
      renderChips(indicativos, indicativosListEl);
    }
    indicativoSelectEl.value = "";
  });
}

if (nipSelectEl) {
  nipSelectEl.addEventListener("change", () => {
    const val = nipSelectEl.value.trim();
    if (!val) return;
    if (!nips.includes(val)) {
      nips.push(val);
      renderChips(nips, nipsListEl);
    }
    nipSelectEl.value = "";
  });
}

btnAddIndicativo.addEventListener("click", () => addChipItem(indicativoInputEl, indicativos, indicativosListEl));
indicativoInputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addChipItem(indicativoInputEl, indicativos, indicativosListEl);
  }
});

btnAddNip.addEventListener("click", () => addChipItem(nipInputEl, nips, nipsListEl));
nipInputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addChipItem(nipInputEl, nips, nipsListEl);
  }
});

// Listas de personas y vehículos

function detectarTipoDocumento(docRaw) {
  const limpio = (docRaw || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!limpio) return null;
  if (/^[XYZ][0-9]{7}[A-Z]$/.test(limpio)) return { tipo: "NIE", valor: limpio };
  if (/^[0-9]{8}[A-Z]$/.test(limpio)) return { tipo: "DNI", valor: limpio };
  if (/^(PAS|PASAPORTE)[:\s-]?/i.test(docRaw || "")) {
    return { tipo: "Pasaporte", valor: docRaw.replace(/^(PAS|PASAPORTE)[:\s-]*/i, "").trim().toUpperCase() };
  }
  if (/^[A-Z]{2,3}[0-9]{5,7}$/.test(limpio)) return { tipo: "Pasaporte", valor: limpio };
  return { tipo: "Documento", valor: docRaw.trim().toUpperCase() };
}

function formatearFiliacionPersona(per) {
  const partes = [];
  const nombre = (per.nombre || "").trim();
  if (nombre) partes.push(`**${nombre}**`);

  const docInfo = detectarTipoDocumento(per.dni);
  if (docInfo && docInfo.valor) {
    partes.push(`con ${docInfo.tipo} **${docInfo.valor}**`);
  }

  const nac = formatearNacimientoEnLetras(per.nacimiento);
  if (nac) partes.push(`nacido el ${nac}`);

  const dom = (per.domicilio || "").trim();
  if (dom) partes.push(`con domicilio en ${dom}`);

  const tel = formatearTelefonoConEspacios(per.telefono);
  const obs = (per.obs || "").trim();

  if (tel && obs) {
    partes.push(`y número de teléfono ${tel}`);
    partes.push(`(${obs})`);
  } else if (tel) {
    partes.push(`y número de teléfono ${tel}`);
  } else if (obs) {
    if (/tel[eé]fono|tfno|m[oó]vil/i.test(obs)) {
      partes.push(`y ${obs}`);
    } else if (/^[0-9+\s]{7,}$/.test(obs)) {
      partes.push(`y número de teléfono ${obs}`);
    } else {
      partes.push(`(${obs})`);
    }
  }

  return partes.join(", ").replace(", con ", " con ").replace(", nacido ", ", nacido ");
}

function formatearFiliacionTextoPlano(per) {
  return formatearFiliacionPersona(per).replace(/\*\*/g, "");
}

function renderPersonas() {
  personasListEl.innerHTML = "";
  personas.forEach((p, i) => {
    const div = document.createElement("div");
    div.className = "record-card";
    div.innerHTML = `<span><strong>${p.rol}:</strong> ${formatearFiliacionTextoPlano(p)}</span>`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Quitar";
    btn.addEventListener("click", () => {
      personas.splice(i, 1);
      renderPersonas();
    });
    div.appendChild(btn);
    personasListEl.appendChild(div);
  });
}

if (personaNacimientoEl) {
  personaNacimientoEl.addEventListener("input", () => {
    personaNacimientoEl.value = formatearFechaNacimientoConBarras(personaNacimientoEl.value);
  });
}
if (personaTelefonoEl) {
  personaTelefonoEl.addEventListener("input", () => {
    personaTelefonoEl.value = formatearTelefonoConEspacios(personaTelefonoEl.value);
  });
}

btnAddPersona.addEventListener("click", () => {
  const p = {
    rol: personaRolEl.value,
    dni: personaDniEl.value.trim(),
    nombre: personaNombreEl.value.trim(),
    nacimiento: personaNacimientoEl ? personaNacimientoEl.value.trim() : "",
    domicilio: personaDomicilioEl.value.trim(),
    telefono: personaTelefonoEl ? personaTelefonoEl.value.trim() : "",
    obs: personaObsEl.value.trim(),
  };
  if (!p.nombre && !p.dni) {
    setStatus("Introduce al menos nombre o DNI/NIE para añadir la persona.", "warn");
    return;
  }
  personas.push(p);
  personaDniEl.value = "";
  personaNombreEl.value = "";
  if (personaNacimientoEl) personaNacimientoEl.value = "";
  personaDomicilioEl.value = "";
  if (personaTelefonoEl) personaTelefonoEl.value = "";
  personaObsEl.value = "";
  renderPersonas();
});

function renderVehiculos() {
  vehiculosListEl.innerHTML = "";
  vehiculos.forEach((v, i) => {
    const div = document.createElement("div");
    div.className = "record-card";
    div.innerHTML = `<span><strong>${v.matricula || "SIN PLACA"}:</strong> ${v.marca || ""} ${v.modelo || ""} (${v.color || "—"})</span>`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Quitar";
    btn.addEventListener("click", () => {
      vehiculos.splice(i, 1);
      renderVehiculos();
    });
    div.appendChild(btn);
    vehiculosListEl.appendChild(div);
  });
}

btnAddVehiculo.addEventListener("click", () => {
  const v = {
    matricula: vehMatriculaEl.value.trim().toUpperCase(),
    marca: vehMarcaEl.value.trim(),
    modelo: vehModeloEl.value.trim(),
    color: vehColorEl.value.trim(),
    obs: vehObsEl.value.trim(),
  };
  if (!v.matricula && !v.marca && !v.modelo) {
    setStatus("Introduce al menos matrícula, marca o modelo para añadir el vehículo.", "warn");
    return;
  }
  vehiculos.push(v);
  vehMatriculaEl.value = "";
  vehMarcaEl.value = "";
  vehModeloEl.value = "";
  vehColorEl.value = "";
  vehObsEl.value = "";
  renderVehiculos();
});

// 1) OCR 100% local para DNI (sin enviar foto a terceros)
camDniInputEl.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file || !window.Tesseract) return;
  setStatus("Procesando DNI con OCR local (sin subir la foto)...", "info");
  try {
    const { data } = await window.Tesseract.recognize(file, "spa");
    const texto = data.text || "";
    const matchDni = texto.match(/\b[0-9XYZ][0-9]{7}[A-Z]\b/i);
    if (matchDni) personaDniEl.value = matchDni[0].toUpperCase();
    const lineas = texto.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!personaNombreEl.value && lineas.length > 1) {
      personaNombreEl.value = lineas.slice(0, 2).join(" ");
    }
    setStatus("OCR local completado. Verifica y completa los campos antes de añadir.", "ok");
  } catch (err) {
    setStatus(`Error en OCR local: ${err.message}`, "error");
  } finally {
    camDniInputEl.value = "";
  }
});

// 2) Cámara + Gemini Vision para vehículo (matrícula, marca, modelo, color)
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      resolve(res.split(",")[1] || "");
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}


async function llamarProveedorTexto(promptText) {
  const apiKey = (localStorage.getItem(API_KEY_STORAGE) || "").trim();
  if (!apiKey) throw new Error("Falta la API Key gratuita de Gemini.");
  const modelo = (localStorage.getItem(API_MODEL_STORAGE) || "").trim() || modeloPorDefecto();

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] }),
    }
  );
  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Gemini HTTP ${response.status}`);
  }
  const data = await response.json();
  return (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
}

async function llamarProveedorVision(promptText, base64, mimeType) {
  const apiKey = (localStorage.getItem(API_KEY_STORAGE) || "").trim();
  if (!apiKey) throw new Error("Falta la API Key gratuita de Gemini.");
  const modelo = (localStorage.getItem(API_MODEL_STORAGE) || "").trim() || modeloPorDefecto();

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: promptText },
              { inlineData: { mimeType, data: base64 } },
            ],
          },
        ],
      }),
    }
  );
  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Gemini HTTP ${response.status}`);
  }
  const data = await response.json();
  return (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
}

camVehiculoInputEl.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const apiKey = localStorage.getItem(API_KEY_STORAGE);
  if (!apiKey) {
    setStatus("Configura tu Gemini API Key en «Ajustes IA» para leer vehículos por foto.", "warn");
    settingsModal.classList.remove("hidden");
    camVehiculoInputEl.value = "";
    return;
  }
  setStatus("Analizando vehículo con IA...", "info");
  try {
    const base64 = await fileToBase64(file);
    const promptVision =
      "Extrae de esta fotografía de vehículo un JSON estricto con claves: matricula, marca, modelo, color. Si algún dato no es legible, usa ''. Sin markdown.";
    const rawText = await llamarProveedorVision(promptVision, base64, file.type || "image/jpeg");
    const raw = rawText.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(raw);
    if (parsed.matricula) vehMatriculaEl.value = String(parsed.matricula).toUpperCase();
    if (parsed.marca) vehMarcaEl.value = parsed.marca;
    if (parsed.modelo) vehModeloEl.value = parsed.modelo;
    if (parsed.color) vehColorEl.value = parsed.color;
    setStatus("Datos del vehículo cargados. Revísalos y pulsa «+ Añadir vehículo».", "ok");
  } catch (err) {
    setStatus(`Error leyendo vehículo: ${err.message}`, "error");
  } finally {
    camVehiculoInputEl.value = "";
  }
});

// Redactar minuta jurídica con IA (sin filiaciones sensibles)

function formatearFechaActuacion(valorDatetimeLocal) {
  if (!valorDatetimeLocal) return "[FECHA Y HORA DEL SERVICIO]";
  const d = new Date(valorDatetimeLocal);
  if (Number.isNaN(d.getTime())) return valorDatetimeLocal;
  return `${formatearFechaEnLetras(d)} ${formatearHoraALas(d)}`;
}

function obtenerIndicativosTexto() {
  return indicativos.length ? indicativos.join(", ") : "[INDICATIVO]";
}

function obtenerNipsTexto() {
  return nips.length ? nips.join(", ") : "[NIP]";
}

function formatearAgentesConNip() {
  if (!nips.length) return "los agentes con NIP [NIP]";
  const partes = nips.map((nip) => {
    const limpio = nip.replace(/^NIP\s*/i, "").trim();
    return `el Agente con NIP ${limpio}`;
  });
  if (partes.length === 1) return partes[0];
  return partes.slice(0, -1).join(", ") + " y " + partes[partes.length - 1];
}

function formatearFechaConDiaDosDigitos(fechaObj) {
  if (!fechaObj || Number.isNaN(fechaObj.getTime())) return "";
  const dia = String(fechaObj.getDate()).padStart(2, "0");
  const mes = MESES_LETRAS[fechaObj.getMonth()] || "";
  const anio = fechaObj.getFullYear();
  return `${dia} de ${mes} de ${anio}`;
}

function construirParrafosCabeceraDiligencia(origen = document.getElementById("origenAviso").value) {
  const fechaInicioObj = parsearFechaCreacionTexto(fechaCreacionEl.value);
  let fechaInicioStr = "[FECHA INICIO AUTO]";
  if (fechaInicioObj) {
    const horaInicio = fechaInicioObj.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    const fechaInicio = formatearFechaConDiaDosDigitos(fechaInicioObj);
    fechaInicioStr = `siendo las ${horaInicio} horas del día ${fechaInicio}`;
  }

  const dependencia = (dependenciaTxtEl?.value || "").trim() || "7ª Comisaría de Proximidad de Policía Local de Valencia sita en Plaza Semana Santa Marinera nº 10";
  const agentesTexto = formatearAgentesConNip();

  const fechaActObj = fechaActuacionEl.value ? new Date(fechaActuacionEl.value) : null;
  const horaServicioStr = fechaActObj && !Number.isNaN(fechaActObj.getTime())
    ? formatearHoraALas(fechaActObj)
    : "a las [HORA SERVICIO] horas";
  const fechaServicioStr = fechaActObj && !Number.isNaN(fechaActObj.getTime())
    ? formatearFechaEnLetras(fechaActObj)
    : "[FECHA DEL SERVICIO]";

  const indicativosStr = obtenerIndicativosTexto();
  const lugarStr = (lugarHechosEl.value || "").trim() || "[LUGAR DE LOS HECHOS]";

  const p1 = `En Valencia, ${fechaInicioStr}, en dependencias de la ${dependencia}, ${agentesTexto} por medio de la presente, HACEN CONSTAR:`;
  const p2 = origen === "patrulla"
    ? `Que siendo ${horaServicioStr.replace(/^a /, "")} del servicio del día ${fechaServicioStr} y mientras los agentes anteriormente nombrados realizaban servicio de patrulla con indicativo ${indicativosStr}, se observan en ${lugarStr} los hechos que a continuación se detallan.`
    : `Que siendo ${horaServicioStr.replace(/^a /, "")} del servicio del día ${fechaServicioStr} y mientras los agentes anteriormente nombrados realizaban servicio de patrulla con indicativo ${indicativosStr} desde la sala CISE comisionan a esta dotación policial en ${lugarStr}, informando de los hechos que a continuación se detallan.`;
  return { p1, p2 };
}

btnGenerarIA.addEventListener("click", async () => {
  const apiKey = localStorage.getItem(API_KEY_STORAGE);
  if (!apiKey) {
    setStatus("Guarda primero tu API Key en «Ajustes IA».", "warn");
    settingsModal.classList.remove("hidden");
    return;
  }
  btnGenerarIA.disabled = true;
  setStatus("Redactando minuta jurídico-policial...", "info");

  const tipoDelitoTexto = tipoActuacionEl.value.trim() || "No especificado";

  const dictado = dictadoIntervencionEl.value.trim();
  if (!dictado) {
    setStatus("Dicta o escribe primero el relato de la intervención.", "warn");
    btnGenerarIA.disabled = false;
    return;
  }

  // Seudonimiza los datos identificativos antes de enviar el relato a Gemini.
  // Las filiaciones y matrículas se reinsertan en este dispositivo tras recibir la redacción.
  const sustituciones = [];
  const personasIA = personas.map((per, idx) => {
    const token = `[PERSONA_${idx + 1}]`;
    [per.nombre, per.dni, per.domicilio, per.telefono].forEach((valor) => {
      if (String(valor || "").trim()) sustituciones.push({ valor: String(valor).trim(), token });
    });
    return `${token}: persona con condición «${per.rol || "no especificada"}». Cuando aparezca en el relato, inserta este marcador en el punto exacto en que se la menciona por primera vez.`;
  });
  const vehiculosIA = vehiculos.map((veh, idx) => {
    const token = `[MATRICULA_${idx + 1}]`;
    if (String(veh.matricula || "").trim()) {
      sustituciones.push({ valor: String(veh.matricula).trim(), token });
    }
    return `- ${token}: ${veh.marca || "marca no indicada"} ${veh.modelo || ""}, color ${veh.color || "no indicado"}.`;
  });

  // Sustituye primero las cadenas más largas para evitar coincidencias parciales.
  let dictadoAnonimizado = dictado;
  sustituciones.sort((a, b) => b.valor.length - a.valor.length).forEach(({ valor, token }) => {
    const escaped = valor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    dictadoAnonimizado = dictadoAnonimizado.replace(new RegExp(escaped, "gi"), token);
  });

  const contexto = [
    `${modoDocumento === "informe" ? "Tarea del informe" : "Tipo de diligencia"}: ${tipoDelitoTexto}`,
    `Personas que pueden aparecer en el relato (conservar literalmente sus marcadores):\n${personasIA.join("\n") || "No se han facilitado personas identificadas."}`,
    `Vehículos (conservar literalmente los marcadores de matrícula):\n${vehiculosIA.join("\n") || "Ninguno."}`,
    `Efectos: ${efectosIntervenidosEl.value.trim() || "No constan."}`,
    `Normativa indicada por el usuario: ${normativaRefEl.value.trim() || "No indicada."}`,
  ].join("\n");

  const { p1, p2 } = construirParrafosCabeceraDiligencia();
  const prompt =
    `Redacta ${modoDocumento === "informe" ? "un informe" : "una diligencia a prevención"} de Policía Local de Valencia, en español formal y jurídico-administrativo. ` +
    "Redacta únicamente el cuerpo narrativo, porque la cabecera oficial se incorporará localmente después. " +
    "Reglas obligatorias:\n" +
    "1) Limítate estrictamente a los hechos relatados; no inventes actuaciones, indicios, declaraciones, horas, normas ni conclusiones. Si falta un dato relevante, indica '[NO CONSTA]'.\n" +
    "2) Los marcadores [PERSONA_1], [PERSONA_2], etc. representan a personas reales cuyos datos completos se incorporarán después en este dispositivo. NO los dejes como etiquetas ni crees un apartado de filiaciones: coloca cada marcador dentro del párrafo y en el momento narrativo en que esa persona interviene por primera vez, integrado gramaticalmente en la frase. La condición de cada persona figura en el contexto.\n" +
    "3) Para cada persona, menciona su condición y coloca su marcador una sola vez, en su primera aparición, de forma natural (por ejemplo: «la persona requirente [PERSONA_1] manifestó…» (el marcador se sustituye por nombre y datos de filiación)). Después utiliza referencias breves como «la requirente», «la víctima», «el testigo» o el apellido si consta; no repitas la filiación.\n" +
    "4) Los marcadores [MATRICULA_1], etc. deben permanecer exactamente en el lugar del relato donde se mencione ese vehículo. No los agrupes en una lista aparte.\n" +
    "5) La cabecera ya contiene la fecha, dependencia, agentes, indicativos y, si procede, que la dotación fue comisionada por Sala CISE. NO repitas esos datos ni vuelvas a escribir fórmulas como «se recibe llamada de Sala CISE», «se comisiona a esta dotación» o equivalentes. Empieza directamente por los hechos concretos posteriores al aviso: motivo, llegada, comprobaciones, manifestaciones y actuaciones. No dupliques el inicio de la minuta.\n" +
    "6) Ordena cronológicamente los hechos, usa párrafos claros y diferencia lo observado directamente de lo manifestado por terceros. Emplea tercera persona y estilo objetivo, preciso e impersonal.\n" +
    "7) No califiques jurídicamente los hechos más allá de la categoría indicada ni afirmes culpabilidad. No inventes artículos legales, hechos, actuaciones ni datos.\n" +
    "8) Devuelve únicamente el cuerpo narrativo, sin título, cabecera, apartado de personas, listado de filiaciones, firmas ni comentarios.\n\n" +
    "Datos no identificativos de contexto:\n" + contexto +
    "\n\nDictado de la intervención (algunos datos identificativos conocidos han sido sustituidos por marcadores):\n" + dictadoAnonimizado;

  try {
    const proveedorActivo = resolverProveedorActivo(apiKey);
    const txt = await llamarProveedorTexto(prompt);
    if (!txt) throw new Error("Respuesta vacía de la IA.");
    let cuerpo = txt.trim();
    sustituciones.forEach(({ valor, token }) => {
      // Los marcadores de persona se sustituyen por la filiación completa solo en el dispositivo.
      const idx = Number(token.match(/PERSONA_(\d+)/)?.[1]) - 1;
      const persona = token.startsWith("[PERSONA_") ? personas[idx] : null;
      let reemplazo = valor;
      if (persona) {
        // La IA redacta la condición y la sintaxis; aquí solo se inserta la filiación real.
        reemplazo = formatearFiliacionTextoPlano(persona);
      }
      cuerpo = cuerpo.split(token).join(reemplazo);
    });
    minutaFinalEl.value = `${p1}\n\n${p2}\n\n${cuerpo}`.trim();
    setStatus(`Minuta redactada con ${nombreProveedor(proveedorActivo)}. Se han protegido localmente los datos de las fichas; revisa el resultado antes de exportar.`, "ok");
  } catch (err) {
    setStatus(`Error: ${err.message}`, "error");
  } finally {
    btnGenerarIA.disabled = false;
  }
});

// Exportar Word (.docx) en Times New Roman 12

// Divide un texto en tramos para poner en negrita NIP, nombres y documentos
function tramosConNegrita(texto) {
  const limpio = String(texto || "").replace(/\*\*/g, "");
  const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patrones = [];

  nips.forEach((nip) => {
    const v = nip.replace(/^(NIP|NIF)\s*/i, "").trim();
    const compacto = v.replace(/[.\s]/g, "");
    // Admite el NIP escrito con o sin puntos
    if (compacto) patrones.push(compacto.split("").map(escapar).join("\\.?"));
  });

  personas.forEach((per) => {
    const nombre = (per.nombre || "").trim();
    if (nombre) patrones.push(nombre.split(/\s+/).map(escapar).join("\\s+"));
    const doc = detectarTipoDocumento(per.dni);
    if (doc && doc.valor) patrones.push(escapar(doc.valor));
  });

  if (!patrones.length) return [{ text: limpio, bold: false }];
  patrones.sort((a, b) => b.length - a.length);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${patrones.join("|")})(?![\\p{L}\\p{N}])`, "giu");

  const tramos = [];
  let fin = 0;
  for (const m of limpio.matchAll(re)) {
    if (m.index > fin) tramos.push({ text: limpio.slice(fin, m.index), bold: false });
    tramos.push({ text: m[0], bold: true });
    fin = m.index + m[0].length;
  }
  if (fin < limpio.length) tramos.push({ text: limpio.slice(fin), bold: false });
  return tramos;
}

const LOGO_BASE64 = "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V2pTM6Wx4SFNbvWaZbsf2hLlsJAP5krVkZHR69du79j+0BNPPjc9M/fWW2+/8847Tz154KmnHy4UPZa6sbVcVKjH7gNqAO+jUf5uNmYWcUQaCQKkVav7Vq/qbysWENEk9szpC9euDSF4nkJr6/39nY8/sc85qxBB8Pq14YFL16yRlny+ntYDX4JAPf74XnFJSy48e+7i0NCU56upqTukKQppxfLuteuXRQGJiK89ETE28T1Cokqlcnt4/M7tuYmpWQ98EBd6etXq5cGaFQMXBm5cH25pa9m2Y2treyspG8f1XBBmRTODIEjTFMkT558/P3Dnzp3de/YWci0zM7NnzpwpV8p9vcu2bNusyWMAX0XnL14auHRNIQmIE+ksFnbv2VcsFkREHI2Mjl84PzBXrvt+EEVRLbYfuVfb37ncy4Pi0Rc2Y4zS6JwTqBSLHevWt7S2tnR29GzdunVkZKRarjgHly4Ort+wDBFzuaC7p+2Jp/beuDFTLs/V67WRkdG+5Utu3544dPj07l2bJifLxZZORd7wnemxsfqpU5fyxeWKohs3rrfk0Jryvv37129Y5gcYx3VCb2J8ama6UsibsdGJJd1da9asvHDh/PIVvd097YFXU0riumUx3Cg8eu+0Rfw7by5LqFEjIhqbpEml2Bo99/xTv/6VT4UBEEB5Fr72tb8YHxsplWuFQnG2NPvIvsf/h//+twt58DwghP/4R69fvnRFnLWGbBrni9HGjSv/l//5n7a3AQH82V/88H/7337X86JCZ84LgnJpYtXK7v/1//kviq3AFrKImiAATVBPwaRw/MTl11879OKLr0/PzQLahx/e+X/5P/+mqcLX/v1/HBv5ztbNG/7xb//Whi2dng9JAoEGTeAciAARIIGz8Edf/+FLL730j//xP9i2pePo0dv/+l9fT5LpHds3/A//4z/vbAMHYOrwre+887v/5qtzpRqR8hRu3bLuv/+X/2T5ijAMIa3DCz84PTY2VqnXiDBJkr9Nz7a/S31/b/2chRCF7L++r8NAA5jZuXLgR8YEpVIlFyXf+MY3JicnlvX3Prz3kfPnj4/cmURV6Ohaair19etWPvfsY3/9168laVqv18ZHx9ra81OTlRdfemt2eiqfz9er9XyuJfBbcvl2ABodvRP4jjyzfeuqRw5szxd8RATwZufKZ05f9MOC9r233nnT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";

function base64ABytes(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

btnExportWord.addEventListener("click", async () => {
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    AlignmentType,
    Header,
    ImageRun,
  } = window.docx;

  const font = "Times New Roman";
  const size = 24;

  const esInforme = modoDocumento === "informe";
  const p = (texto, opts = {}) =>
    new Paragraph({
      alignment: opts.alignment || AlignmentType.JUSTIFIED,
      spacing: { after: 150, line: 276 },
      children: tramosConNegrita(texto).map(
        (t) => new TextRun({ text: t.text, font, size: opts.size || size, bold: !!opts.bold || t.bold })
      ),
    });

  const sireTexto = `SIRE: ${numSireEl.value.trim() || "—"}`;
  const logoBytes = base64ABytes(LOGO_BASE64);

  // Logo a la izquierda y SIRE a la derecha, centrado en altura con el logo
  const headerDoc = new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 334, after: 334, line: 240 },
        children: [
          new ImageRun({
            data: logoBytes,
            transformation: { width: 185, height: 63 },
            floating: {
              horizontalPosition: { relative: "page", offset: 720090 },
              verticalPosition: { relative: "page", offset: 228600 },
            },
          }),
          new TextRun({ text: sireTexto, font, size, bold: true }),
        ],
      }),
    ],
  });

  const { p1, p2 } = construirParrafosCabeceraDiligencia();
  const delitoMayus = ((tipoActuacionEl.value || "").trim() || "[DELITO]").toUpperCase();
  const children = [
    p(modoDocumento === "informe"
      ? `INFORME${tipoActuacionEl.value.trim() ? ": " + delitoMayus : ""}.`
      : `DILIGENCIAS A PREVENCIÓN POR ${delitoMayus}.`, esInforme ? { bold: true, alignment: AlignmentType.CENTER, size: 28 } : { bold: true, alignment: AlignmentType.LEFT }),
    p(p1),
    p(p2),
  ];

  // No repetir listas que ya figuren en la minuta (p. ej. borrador local)
  const minutaTxt = (minutaFinalEl.value || "").replace(/\*\*/g, "");
  if (personas.length && !minutaTxt.includes("Personas identificadas:")) {
    children.push(p("PERSONAS IDENTIFICADAS / IMPLICADAS:", { bold: true, alignment: AlignmentType.LEFT }));
    personas.forEach((per) => {
      children.push(p(`${per.rol}: ${formatearFiliacionTextoPlano(per)}`));
    });
  }

  if (vehiculos.length && !minutaTxt.includes("Vehículos implicados:")) {
    children.push(p("VEHÍCULOS IMPLICADOS:", { bold: true, alignment: AlignmentType.LEFT }));
    vehiculos.forEach((veh) => {
      children.push(
        p(
          `- Matrícula: ${veh.matricula || "—"} | ${veh.marca || ""} ${veh.modelo || ""} | Color: ${veh.color || "—"} | Obs: ${veh.obs || "—"}`,
          { alignment: AlignmentType.LEFT }
        )
      );
    });
  }

  if (efectosIntervenidosEl.value.trim()) {
    children.push(p("EFECTOS INTERVENIDOS:", { bold: true, alignment: AlignmentType.LEFT }));
    children.push(p(efectosIntervenidosEl.value.trim()));
  }

  if (normativaRefEl.value.trim()) {
    children.push(p(`NORMATIVA / REFERENCIA: ${normativaRefEl.value.trim()}`, { alignment: AlignmentType.LEFT }));
  }

  (minutaFinalEl.value || "").replace(/\*\*/g, "").replace(/Que siendo a las /g, "Que siendo las ").split("\n").forEach((linea) => {
    const t = linea.trim();
    const variantes = ["sala", "patrulla"].map((o) => construirParrafosCabeceraDiligencia(o).p2);
    if (t && t !== p1.trim() && !variantes.includes(t)) children.push(p(t));
  });

  const textoPie = (piePaginaDestinoEl?.value || "").trim() || "A/A COMISARIA POLICIA NACIONAL MARITIMO (Valencia)";
  const footerDoc = new window.docx.Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0, line: 240 },
        children: [new TextRun({ text: textoPie, font, size: 20, bold: true })],
      }),
    ],
  });
  const ahoraCierre = new Date();
  const horaCierre = ahoraCierre.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  const fechaCierre = formatearFechaConDiaDosDigitos(ahoraCierre);
  const textoCierre = `Sin nada más que añadir a la presente, es firmada por los Agentes actuantes en prueba de conformidad, siendo las ${horaCierre} horas del día ${fechaCierre}, CONSTE Y CERTIFICO.`;

  children.push(p(textoCierre));

  const firmas = nips.map((nip) => `AGENTE ${nip.replace(/^NIP\s*/i, "").trim()}`).join("          ");
  if (firmas) children.push(p("", { alignment: AlignmentType.LEFT }));
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: firmas, font, size, bold: true })],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 2220,
              right: 1134,
              bottom: 1701,
              left: 1134,
              header: 360,
              footer: 1134,
            },
          },
        },
        headers: {
          default: headerDoc,
          first: headerDoc,
        },
        footers: { default: footerDoc },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${modoDocumento === "informe" ? "informe" : "diligencia_prevencion"}_${new Date().toISOString().slice(0, 10)}.docx`;
  a.click();
  URL.revokeObjectURL(url);
});

btnLimpiar.addEventListener("click", () => {
  if (!confirm("¿Seguro que quieres borrar todos los datos del formulario?")) return;
  indicativos = [];
  nips = [];
  personas = [];
  vehiculos = [];
  renderChips(indicativos, indicativosListEl);
  renderChips(nips, nipsListEl);
  renderPersonas();
  renderVehiculos();
  [numSireEl, fechaActuacionEl, lugarHechosEl, tipoActuacionEl, efectosIntervenidosEl, normativaRefEl, personaNacimientoEl, personaTelefonoEl, dictadoIntervencionEl, minutaFinalEl].forEach(
    (el) => (el.value = "")
  );
  document.getElementById("origenAviso").value = "sala";
  setStatus("");
  setFechaInicio();
});


// v25: Redactor local gratuito (sin API Key) + dictado por voz + Wake Lock
const btnGenerarLocalEl = document.getElementById("btnGenerarLocal");
const btnDictarVozEl = document.getElementById("btnDictarVoz");
let wakeLockSentinel = null;
let speechRecognitionInstance = null;
let isRecordingSpeech = false;

async function activarWakeLock() {
  try {
    if ("wakeLock" in navigator && !wakeLockSentinel) {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
    }
  } catch (_) {}
}

async function liberarWakeLock() {
  try {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
  } catch (_) {}
}

function construirBorradorLocalMinuta() {
  const { p1, p2 } = construirParrafosCabeceraDiligencia();
  const lines = [p1, "", p2, "", "RELATO DE LOS HECHOS:"];

  const dictado = (dictadoIntervencionEl.value || "").trim();
  if (dictado) {
    // Solo mejora la presentación: no altera ni completa el contenido del dictado.
    const relato = dictado
      .replace(/\s+/g, " ")
      .replace(/\s*([.!?])\s*/g, "$1\n")
      .trim();
    lines.push(relato, "");
  } else {
    lines.push("[NO CONSTA RELATO DE LA INTERVENCIÓN]", "");
  }

  if (personas.length) {
    lines.push("PERSONAS IDENTIFICADAS:");
    personas.forEach((per) => {
      lines.push(`- ${per.rol}: ${formatearFiliacionTextoPlano(per)}`);
    });
    lines.push("");
  }

  if (vehiculos.length) {
    lines.push("VEHÍCULOS RELACIONADOS:");
    vehiculos.forEach((veh) => {
      lines.push(`- Matrícula: ${veh.matricula || "[NO CONSTA]"}; vehículo: ${[veh.marca, veh.modelo].filter(Boolean).join(" ") || "[NO CONSTA]"}; color: ${veh.color || "[NO CONSTA]"}. ${veh.obs || ""}`.trim());
    });
    lines.push("");
  }

  if ((efectosIntervenidosEl.value || "").trim()) {
    lines.push(`EFECTOS INTERVENIDOS: ${efectosIntervenidosEl.value.trim()}`, "");
  }
  if ((normativaRefEl.value || "").trim()) {
    lines.push(`NORMATIVA / DILIGENCIAS COMPLEMENTARIAS: ${normativaRefEl.value.trim()}`);
  }

  return lines.join("\n").trim();
}

if (btnGenerarLocalEl) {
  btnGenerarLocalEl.addEventListener("click", () => {
    const draft = construirBorradorLocalMinuta();
    minutaFinalEl.value = draft;
    setStatus("Borrador estructurado local generado (0 € y sin enviar datos a una IA). Revísalo y exporta a Word.", "ok");
  });
}

if (btnDictarVozEl) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  btnDictarVozEl.addEventListener("click", async () => {
    if (!SpeechRec) {
      setStatus("Tu navegador no soporta dictado directo; usa el micrófono del teclado.", "warn");
      return;
    }
    if (isRecordingSpeech && speechRecognitionInstance) {
      speechRecognitionInstance.stop();
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "es-ES";
    rec.interimResults = true;
    rec.continuous = true;
    const baseText = dictadoIntervencionEl.value ? dictadoIntervencionEl.value.trim() + " " : "";
    let finalChunk = "";

    rec.onstart = async () => {
      isRecordingSpeech = true;
      btnDictarVozEl.classList.add("recording");
      btnDictarVozEl.textContent = "⏹ Detener dictado";
      await activarWakeLock();
      setStatus("Escuchando dictado en español (pantalla activa)...", "info");
    };

    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalChunk += transcript + " ";
        else interim += transcript;
      }
      dictadoIntervencionEl.value = (baseText + finalChunk + interim).trimStart();
    };

    rec.onerror = (event) => {
      setStatus(`Dictado detenido: ${event.error || "error de micrófono"}`, "warn");
    };

    rec.onend = async () => {
      isRecordingSpeech = false;
      speechRecognitionInstance = null;
      btnDictarVozEl.classList.remove("recording");
      btnDictarVozEl.textContent = "🎤 Dictar (voz)";
      await liberarWakeLock();
    };

    speechRecognitionInstance = rec;
    rec.start();
  });
}


// v28: Guardado y recuperación de borrador en localStorage
const DRAFT_STORAGE = "plv_diligencias_draft_v1";
const btnGuardarBorradorEl = document.getElementById("btnGuardarBorrador");

function serializarBorrador() {
  return {
    savedAt: new Date().toISOString(),
    numSire: numSireEl ? numSireEl.value : "",
    fechaCreacion: fechaCreacionEl ? fechaCreacionEl.value : "",
    fechaActuacion: fechaActuacionEl ? fechaActuacionEl.value : "",
    lugarHechos: lugarHechosEl ? lugarHechosEl.value : "",
    dependenciaTxt: dependenciaTxtEl ? dependenciaTxtEl.value : "",
    tipoActuacion: tipoActuacionEl ? tipoActuacionEl.value : "",
    modo: modoDocumento,
    origenAviso: document.getElementById("origenAviso").value,
    indicativos: [...indicativos],
    nips: [...nips],
    personas: personas.map((p) => ({ ...p })),
    vehiculos: vehiculos.map((v) => ({ ...v })),
    efectosIntervenidos: efectosIntervenidosEl ? efectosIntervenidosEl.value : "",
    normativaRef: normativaRefEl ? normativaRefEl.value : "",
    piePaginaDestino: piePaginaDestinoEl ? piePaginaDestinoEl.value : "",
    dictadoIntervencion: dictadoIntervencionEl ? dictadoIntervencionEl.value : "",
    minutaFinal: minutaFinalEl ? minutaFinalEl.value : "",
  };
}

function guardarBorradorLocal(silencioso = false) {
  try {
    const payload = serializarBorrador();
    localStorage.setItem(DRAFT_STORAGE, JSON.stringify(payload));
    if (!silencioso) {
      const hora = new Date(payload.savedAt).toLocaleTimeString("es-ES", {
        hour: "2-digit",
        minute: "2-digit",
      });
      setStatus(`Borrador guardado en este dispositivo a las ${hora}.`, "ok");
    }
  } catch (err) {
    if (!silencioso) {
      setStatus(`No se pudo guardar el borrador: ${err.message}`, "error");
    }
  }
}

function restaurarBorradorLocal() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return;

    if (numSireEl && typeof data.numSire === "string") numSireEl.value = data.numSire;
    if (fechaCreacionEl && data.fechaCreacion) fechaCreacionEl.value = data.fechaCreacion;
    if (fechaActuacionEl && typeof data.fechaActuacion === "string") fechaActuacionEl.value = data.fechaActuacion;
    if (lugarHechosEl && typeof data.lugarHechos === "string") lugarHechosEl.value = data.lugarHechos;
    if (dependenciaTxtEl && typeof data.dependenciaTxt === "string") dependenciaTxtEl.value = data.dependenciaTxt;
    cambiarModo(data.modo);
    document.getElementById("origenAviso").value = data.origenAviso || "sala";
    if (tipoActuacionEl && typeof data.tipoActuacion === "string") tipoActuacionEl.value = data.tipoActuacion;
    if (efectosIntervenidosEl && typeof data.efectosIntervenidos === "string") efectosIntervenidosEl.value = data.efectosIntervenidos;
    if (normativaRefEl && typeof data.normativaRef === "string") normativaRefEl.value = data.normativaRef;
    if (piePaginaDestinoEl && typeof data.piePaginaDestino === "string") piePaginaDestinoEl.value = data.piePaginaDestino;
    if (dictadoIntervencionEl && typeof data.dictadoIntervencion === "string") dictadoIntervencionEl.value = data.dictadoIntervencion;
    if (minutaFinalEl && typeof data.minutaFinal === "string") minutaFinalEl.value = data.minutaFinal;

    indicativos = Array.isArray(data.indicativos) ? [...data.indicativos] : [];
    nips = Array.isArray(data.nips) ? [...data.nips] : [];
    personas = Array.isArray(data.personas) ? data.personas.map((p) => ({ ...p })) : [];
    vehiculos = Array.isArray(data.vehiculos) ? data.vehiculos.map((v) => ({ ...v })) : [];

    renderChips(indicativos, indicativosListEl);
    renderChips(nips, nipsListEl);
    renderPersonas();
    renderVehiculos();

    const tieneAlgo =
      data.numSire || data.lugarHechos || data.tipoActuacion || data.dictadoIntervencion ||
      data.minutaFinal || indicativos.length || nips.length || personas.length || vehiculos.length;

    if (tieneAlgo) {
      const hora = data.savedAt
        ? new Date(data.savedAt).toLocaleString("es-ES", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "";
      setStatus(`Borrador recuperado${hora ? ` (guardado el ${hora})` : ""}. Puedes seguir editándolo.`, "info");
    }
  } catch (_) {}
}

if (btnGuardarBorradorEl) {
  btnGuardarBorradorEl.addEventListener("click", () => guardarBorradorLocal(false));
}

btnLimpiar.addEventListener("click", () => {
  localStorage.removeItem(DRAFT_STORAGE);
}, true);

restaurarBorradorLocal();
