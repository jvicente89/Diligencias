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
const personaPadreEl = document.getElementById("personaPadre");
const personaMadreEl = document.getElementById("personaMadre");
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
function detectarTipoDocumento(docRaw, esEmpresa = false) {
  const limpio = (docRaw || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!limpio) return null;
  if (/^(CIF|NIF)[:\s-]?/i.test(docRaw || "")) {
    const val = docRaw.replace(/^(CIF|NIF)[:\s-]*/i, "").trim().toUpperCase();
    return { tipo: esEmpresa ? "CIF" : "NIF", valor: val };
  }
  if (/^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$/.test(limpio)) {
    return { tipo: "CIF", valor: limpio };
  }
  if (/^[XYZ][0-9]{7}[A-Z]$/.test(limpio)) return { tipo: "NIE", valor: limpio };
  if (/^[0-9]{8}[A-Z]$/.test(limpio)) return { tipo: "DNI", valor: limpio };
  if (/^(PAS|PASAPORTE)[:\s-]?/i.test(docRaw || "")) {
    return { tipo: "Pasaporte", valor: docRaw.replace(/^(PAS|PASAPORTE)[:\s-]*/i, "").trim().toUpperCase() };
  }
  if (/^[A-Z]{2,3}[0-9]{5,7}$/.test(limpio)) return { tipo: "Pasaporte", valor: limpio };
  return { tipo: esEmpresa ? "CIF" : "Documento", valor: docRaw.trim().toUpperCase() };
}

function formatearFiliacionPersona(per) {
  const esEmpresa = /empresa/i.test(per.rol || "") || per.tipoEntidad === "empresa";
  const partes = [];
  const nombre = (per.nombre || "").trim();
  if (nombre) partes.push(`**${nombre}**`);

  const docInfo = detectarTipoDocumento(per.dni, esEmpresa);
  if (docInfo && docInfo.valor) {
    partes.push(`con ${docInfo.tipo} **${docInfo.valor}**`);
  }

  if (!esEmpresa) {
    const nac = formatearNacimientoEnLetras(per.nacimiento);
    if (nac) partes.push(`nacido el ${nac}`);
  }

  const dom = (per.domicilio || "").trim();
  if (dom) partes.push(`con domicilio en ${dom}`);

  if (!esEmpresa) {
    const padre = (per.padre || "").trim();
    const madre = (per.madre || "").trim();
    if (padre && madre) {
      partes.push(`hijo de ${padre} y de ${madre}`);
    } else if (padre) {
      partes.push(`hijo de ${padre}`);
    } else if (madre) {
      partes.push(`hijo de ${madre}`);
    }
  }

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

if (personaRolEl && ![...personaRolEl.options].some((o) => /empresa/i.test(o.value) || /empresa/i.test(o.textContent))) {
  const optEmp = document.createElement("option");
  optEmp.value = "Empresa";
  optEmp.textContent = "Empresa";
  personaRolEl.appendChild(optEmp);
}

function actualizarCamposEntidadFiliacion() {
  const esEmpresa = /empresa/i.test(personaRolEl?.value || "");
  if (personaDniEl) {
    personaDniEl.placeholder = esEmpresa ? "CIF de la empresa (ej. B12345678)" : "DNI / NIE / Pasaporte";
  }
  if (personaNombreEl) {
    personaNombreEl.placeholder = esEmpresa ? "Razón social / Nombre de la empresa" : "Nombre y apellidos";
  }
  [personaPadreEl, personaMadreEl, personaNacimientoEl].forEach((el) => {
    if (!el) return;
    const wrap = el.closest(".field, .form-group, label") || el.parentElement;
    if (wrap) wrap.style.display = esEmpresa ? "none" : "";
  });
}

if (personaRolEl) {
  personaRolEl.addEventListener("change", actualizarCamposEntidadFiliacion);
  actualizarCamposEntidadFiliacion();
}

btnAddPersona.addEventListener("click", () => {
  const esEmpresa = /empresa/i.test(personaRolEl.value || "");
  const p = {
    rol: personaRolEl.value,
    tipoEntidad: esEmpresa ? "empresa" : "persona",
    dni: personaDniEl.value.trim(),
    nombre: personaNombreEl.value.trim(),
    padre: esEmpresa ? "" : (personaPadreEl ? personaPadreEl.value.trim() : ""),
    madre: esEmpresa ? "" : (personaMadreEl ? personaMadreEl.value.trim() : ""),
    nacimiento: esEmpresa ? "" : (personaNacimientoEl ? personaNacimientoEl.value.trim() : ""),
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
  if (personaPadreEl) personaPadreEl.value = "";
  if (personaMadreEl) personaMadreEl.value = "";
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
  const sustituciones = [];
  const personasIA = personas.map((per, idx) => {
    const token = `[PERSONA_${idx + 1}]`;
    const tokenCorto = `[NOMBRE_${idx + 1}]`;
    [per.nombre, per.padre, per.madre, per.dni, per.domicilio, per.telefono].forEach((valor) => {
      if (String(valor || "").trim()) sustituciones.push({ valor: String(valor).trim(), token });
    });
    return `${token} (y ${tokenCorto} para menciones posteriores): rol «${per.rol || "implicado"}».`;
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
    `Personas implicadas:\n${personasIA.join("\n") || "Ninguna."}`,
    `Vehículos:\n${vehiculosIA.join("\n") || "Ninguno."}`,
  ].join("\n");

  const { p1, p2 } = construirParrafosCabeceraDiligencia();
  const prompt =
    `Redacta ${modoDocumento === "informe" ? "un informe" : "una diligencia a prevención"} de Policía Local de Valencia, en español formal, natural y jurídico-administrativo. ` +
    "Redacta únicamente el cuerpo narrativo (sin cabecera ni listado aparte de filiaciones). " +
    "Reglas obligatorias:\n" +
    "1) Limítate estrictamente a los hechos relatados; no inventes actuaciones, indicios, declaraciones, horas ni normas.\n" +
    "2) IMPORTANTE SOBRE FILIACIONES: Cada marcador [PERSONA_1], [PERSONA_2], etc. se sustituirá automáticamente por una filiación extensa (nombre, padres, DNI, nacimiento, domicilio y teléfono). Por tanto, usa [PERSONA_X] UNA ÚNICA VEZ en toda la minuta, en la primera ocasión en que intervenga esa persona, integrado de forma natural (ej.: «identificando como víctima a [PERSONA_1], y como presunto agresor a [PERSONA_2]»).\n" +
    "3) En TODAS las menciones posteriores de esa misma persona dentro del relato, NO vuelvas a escribir [PERSONA_X]; usa [NOMBRE_1], [NOMBRE_2], etc., o bien su rol («la víctima», «el agresor», «el requirente») para que la lectura sea fluida y jurídica.\n" +
    "4) Los marcadores [MATRICULA_1], etc. deben ir en el lugar del relato donde se mencione el vehículo.\n" +
    "5) La cabecera ya indica fecha, dependencia, agentes, indicativo y lugar. Empieza directamente por lo observado o actuado al llegar al lugar, sin repetir la comisión de sala.\n" +
    "6) Ordena cronológicamente los hechos en párrafos claros, diferenciando lo observado por los agentes de lo manifestado por las partes. No pongas etiquetas como '[NO CONSTA]' salvo que sea imprescindible; si no hay testigos, simplemente no los menciones.\n" +
    "7) Devuelve únicamente los párrafos del relato, sin títulos, listados ni firmas.\n\n" +
    "Contexto:\n" + contexto +
    "\n\nDictado de la intervención:\n" + dictadoAnonimizado;

  try {
    const proveedorActivo = resolverProveedorActivo(apiKey);
    const txt = await llamarProveedorTexto(prompt);
    if (!txt) throw new Error("Respuesta vacía de la IA.");
    let cuerpo = txt.trim();

    // Reemplaza cada persona: 1ª vez -> filiación completa; siguientes veces -> solo nombre
    personas.forEach((persona, idx) => {
      const tokenCompleto = `[PERSONA_${idx + 1}]`;
      const tokenNombre = `[NOMBRE_${idx + 1}]`;
      const filiacionCompleta = formatearFiliacionTextoPlano(persona);
      const soloNombre = (persona.nombre || "").trim() || filiacionCompleta;

      let primeraVez = true;
      cuerpo = cuerpo.split(tokenCompleto).reduce((acc, parte, i) => {
        if (i === 0) return parte;
        if (primeraVez) {
          primeraVez = false;
          return acc + filiacionCompleta + parte;
        }
        return acc + soloNombre + parte;
      }, "");

      cuerpo = cuerpo.split(tokenNombre).join(soloNombre);
    });

    // Reemplaza matrículas
    vehiculos.forEach((veh, idx) => {
      const tokenMat = `[MATRICULA_${idx + 1}]`;
      const mat = (veh.matricula || "").trim();
      if (mat) cuerpo = cuerpo.split(tokenMat).join(mat);
    });

    minutaFinalEl.value = `${p1}\n\n${p2}\n\n${cuerpo}`.trim();
    setStatus(`Minuta redactada con ${nombreProveedor(proveedorActivo)}. Filiaciones integradas en el texto.`, "ok");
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

const LOGO_BASE64 = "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";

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

  // Logo limpio a la izquierda y SIRE a la derecha sin bordes ni franjas
  const { Table, TableRow, TableCell, WidthType, BorderStyle, VerticalAlign } = window.docx;
  const emptyBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const headerDoc = new Header({
    children: [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: emptyBorder,
          bottom: emptyBorder,
          left: emptyBorder,
          right: emptyBorder,
          insideHorizontal: emptyBorder,
          insideVertical: emptyBorder,
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 65, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: emptyBorder, bottom: emptyBorder, left: emptyBorder, right: emptyBorder },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    spacing: { before: 0, after: 0, line: 240 },
                    children: [
                      new ImageRun({
                        data: logoBytes,
                        transformation: { width: 185, height: 63 },
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 35, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: emptyBorder, bottom: emptyBorder, left: emptyBorder, right: emptyBorder },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { before: 0, after: 0, line: 240 },
                    children: [
                      new TextRun({ text: sireTexto, font, size, bold: true }),
                    ],
                  }),
                ],
              }),
            ],
          }),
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

  if (personas.length) {
    children.push(p("", { alignment: AlignmentType.LEFT }));
    children.push(p("FILIACIONES (BORRADOR PARA REVISAR / BORRAR):", { bold: true, alignment: AlignmentType.LEFT, size: 20 }));
    personas.forEach((per) => {
      children.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { after: 80, line: 240 },
          children: [
            new TextRun({ text: `${per.rol || "Implicado"}: `, font, size: 20, bold: true }),
            ...tramosConNegrita(formatearFiliacionTextoPlano(per)).map(
              (t) => new TextRun({ text: t.text, font, size: 20, bold: t.bold })
            ),
          ],
        })
      );
    });
  }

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
  [numSireEl, fechaActuacionEl, lugarHechosEl, tipoActuacionEl, personaNacimientoEl, personaTelefonoEl, dictadoIntervencionEl, minutaFinalEl, personaPadreEl, personaMadreEl].forEach(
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
