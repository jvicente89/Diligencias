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

// Primera letra de TODAS las palabras siempre en mayúscula (nombres compuestos, apellidos y direcciones)
function capitalizarTodasLasPalabras(texto) {
  const s = String(texto || "");
  if (!s) return "";
  return s.replace(/(^|[\s.,;:/\-–—()«»"'¿¡ºª]+)(\p{L})/gu, (_, sep, letra) => sep + letra.toUpperCase());
}

[personaNombreEl, personaPadreEl, personaMadreEl, personaDomicilioEl].forEach((el) => {
  if (!el) return;
  el.addEventListener("input", () => {
    const pos = el.selectionStart;
    const nuevo = capitalizarTodasLasPalabras(el.value);
    if (el.value !== nuevo) {
      el.value = nuevo;
      if (typeof pos === "number") el.setSelectionRange(pos, pos);
    }
  });
  el.addEventListener("blur", () => {
    el.value = capitalizarTodasLasPalabras(el.value.trim());
  });
});

// Catálogo amplio de marcas y modelos de coches y motos (España / Europa)
const VEHICULOS_CATALOGO = {
  // Coches
  "Abarth": ["500", "595", "695", "124 Spider", "500e", "600e"],
  "Alfa Romeo": ["Giulia", "Stelvio", "Tonale", "Junior", "Giulietta", "MiTo", "147", "159"],
  "Audi": ["A1", "A3", "A4", "A5", "A6", "A7", "A8", "Q2", "Q3", "Q4 e-tron", "Q5", "Q7", "Q8", "TT", "e-tron GT"],
  "BMW": ["Serie 1", "Serie 2", "Serie 3", "Serie 4", "Serie 5", "Serie 6", "Serie 7", "X1", "X2", "X3", "X4", "X5", "X6", "X7", "iX1", "iX3", "i4", "Z4"],
  "BYD": ["Atto 3", "Dolphin", "Seal", "Seal U", "Han", "Tang"],
  "Chevrolet": ["Aveo", "Captiva", "Cruze", "Kalos", "Matiz", "Orlando", "Spark", "Trax"],
  "Chrysler": ["300C", "Grand Voyager", "PT Cruiser", "Sebring"],
  "Citroën": ["C1", "C2", "C3", "C3 Aircross", "C4", "C4 Cactus", "C4 Picasso", "C4 SpaceTourer", "C5", "C5 Aircross", "C5 X", "Berlingo", "Jumpy", "Jumper", "Saxo", "Xsara", "Xsara Picasso"],
  "Cupra": ["Formentor", "León", "Ateca", "Born", "Tavascan", "Terramar"],
  "Dacia": ["Sandero", "Sandero Stepway", "Duster", "Jogger", "Spring", "Logan", "Lodgy", "Dokker"],
  "DS": ["DS 3", "DS 4", "DS 5", "DS 7", "DS 9"],
  "Fiat": ["500", "500X", "500L", "500e", "Panda", "Tipo", "Punto", "Bravo", "600", "Doblò", "Ducato", "Fiorino", "Scudo"],
  "Ford": ["Fiesta", "Focus", "Puma", "Kuga", "Mondeo", "Mustang", "Mustang Mach-E", "EcoSport", "Edge", "Explorer", "C-MAX", "S-MAX", "Galaxy", "Transit", "Transit Connect", "Transit Courier", "Tourneo Custom", "Ranger"],
  "Honda": ["Civic", "Jazz", "HR-V", "ZR-V", "CR-V", "e:Ny1", "Accord"],
  "Hyundai": ["i10", "i20", "i30", "i40", "Bayon", "Kona", "Tucson", "Santa Fe", "Ioniq", "Ioniq 5", "Ioniq 6", "ix20", "ix35", "Getz"],
  "Infiniti": ["Q30", "QX30", "Q50", "Q60", "QX50", "QX70"],
  "Jaguar": ["XE", "XF", "XJ", "E-Pace", "F-Pace", "I-Pace", "F-Type"],
  "Jeep": ["Avenger", "Renegade", "Compass", "Cherokee", "Grand Cherokee", "Wrangler"],
  "Kia": ["Picanto", "Rio", "Stonic", "Ceed", "XCeed", "Proceed", "Niro", "Sportage", "Sorento", "EV3", "EV6", "EV9", "Carens", "Soul"],
  "Lancia": ["Ypsilon", "Delta", "Musa"],
  "Land Rover": ["Range Rover", "Range Rover Sport", "Range Rover Velar", "Range Rover Evoque", "Discovery", "Discovery Sport", "Defender", "Freelander"],
  "Lexus": ["LBX", "UX", "NX", "RX", "RZ", "CT", "IS", "ES"],
  "Mazda": ["Mazda2", "Mazda3", "Mazda6", "CX-3", "CX-30", "CX-5", "CX-60", "CX-80", "MX-5", "MX-30"],
  "Mercedes-Benz": ["Clase A", "Clase B", "Clase C", "Clase E", "Clase S", "CLA", "CLS", "GLA", "GLB", "GLC", "GLE", "GLS", "Clase G", "EQA", "EQB", "EQC", "EQE", "EQS", "Vito", "Clase V", "Sprinter", "Citan"],
  "MG": ["MG3", "MG4", "MG5", "ZS", "HS", "Marvel R", "Cyberster"],
  "Mini": ["Cooper", "One", "Countryman", "Clubman", "Paceman", "Aceman"],
  "Mitsubishi": ["Space Star", "Colt", "ASX", "Eclipse Cross", "Outlander", "Montero", "L200"],
  "Nissan": ["Micra", "Juke", "Qashqai", "X-Trail", "Ariya", "Leaf", "Note", "Pulsar", "Navara", "NV200", "Primastar"],
  "Omoda": ["Omoda 5", "Omoda 9", "Jaecoo 7"],
  "Opel": ["Corsa", "Astra", "Mokka", "Crossland", "Grandland", "Insignia", "Zafira", "Meriva", "Adam", "Combo", "Vivaro", "Movano"],
  "Peugeot": ["108", "206", "207", "208", "307", "308", "407", "408", "508", "2008", "3008", "5008", "Rifter", "Partner", "Expert", "Boxer"],
  "Porsche": ["911", "718 Boxster", "718 Cayman", "Cayenne", "Macan", "Panamera", "Taycan"],
  "Renault": ["Twingo", "Clio", "Captur", "Mégane", "Mégane E-Tech", "Austral", "Arkana", "Symbioz", "Rafale", "Kadjar", "Scénic", "Grand Scénic", "Espace", "Koleos", "Laguna", "Zoe", "Kangoo", "Trafic", "Master"],
  "Seat": ["Ibiza", "León", "Arona", "Ateca", "Tarraco", "Alhambra", "Altea", "Toledo", "Mii", "Córdoba"],
  "Škoda": ["Fabia", "Scala", "Octavia", "Superb", "Kamiq", "Karoq", "Kodiaq", "Enyaq", "Citigo", "Rapid", "Yeti"],
  "Smart": ["Fortwo", "Forfour", "#1", "#3"],
  "SsangYong / KGM": ["Tivoli", "Korando", "Torres", "Rexton", "Musso", "Rodius"],
  "Subaru": ["Impreza", "XV", "Crosstrek", "Forester", "Outback", "Solterra", "BRZ"],
  "Suzuki": ["Ignis", "Swift", "Baleno", "Vitara", "S-Cross", "Jimny", "Across", "Swace"],
  "Tesla": ["Model 3", "Model Y", "Model S", "Model X"],
  "Toyota": ["Aygo", "Aygo X", "Yaris", "Yaris Cross", "Corolla", "C-HR", "Prius", "Camry", "RAV4", "Highlander", "Land Cruiser", "bZ4X", "Hilux", "Proace", "Proace City", "Auris", "Avensis", "Verso"],
  "Volkswagen": ["up!", "Polo", "Golf", "ID.3", "ID.4", "ID.5", "ID.7", "T-Cross", "Taigo", "T-Roc", "Tiguan", "Touareg", "Passat", "Arteon", "Touran", "Sharan", "Caddy", "Transporter", "Multivan", "California", "Crafter", "Scirocco", "Beetle"],
  "Volvo": ["EX30", "XC40", "EX40", "XC60", "XC90", "V40", "V60", "V90", "S60", "S90"],
  // Motos y scooters
  "Aprilia": ["RS 125", "RS 457", "RS 660", "Tuono 125", "Tuono 660", "Tuareg 660", "SR GT 125", "SR GT 200", "Shiver 900", "Dorsoduro"],
  "Benelli": ["TRK 502", "TRK 502 X", "TRK 702", "Leoncino 500", "BN 125", "502C", "752S"],
  "BMW Motorrad": ["G 310 R", "G 310 GS", "F 750 GS", "F 800 GS", "F 850 GS", "F 900 R", "F 900 XR", "F 900 GS", "R 1250 GS", "R 1300 GS", "R 1250 RT", "R nineT", "S 1000 RR", "S 1000 XR", "C 400 X", "C 400 GT", "CE 04"],
  "CFMoto": ["300NK", "450NK", "450SR", "450MT", "650MT", "700CL-X", "800MT"],
  "Derbi": ["Senda", "GPR 125", "Variant", "Boulevard"],
  "Ducati": ["Monster", "Scrambler", "Multistrada V2", "Multistrada V4", "Panigale V2", "Panigale V4", "Streetfighter V2", "Streetfighter V4", "Hypermotard", "Diavel", "DesertX"],
  "GasGas": ["EC 250", "EC 300", "ES 700", "SM 700"],
  "Harley-Davidson": ["Sportster", "Iron 883", "Forty-Eight", "Nightster", "Street Bob", "Fat Boy", "Breakout", "Pan America", "Road King", "Street Glide"],
  "Honda Moto": ["SH125i (Scoopy)", "SH150i", "SH350i", "PCX125", "Forza 125", "Forza 350", "Forza 750", "X-ADV", "ADV350", "Vision 110", "CB125F", "CB125R", "CB500F", "CB500X", "NX500", "CB650R", "CBR650R", "CB750 Hornet", "XL750 Transalp", "Africa Twin", "NC750X", "NT1100", "CMX500 Rebel", "CBR1000RR-R"],
  "Husqvarna": ["Svartpilen 125", "Svartpilen 401", "Vitpilen 401", "701 Supermoto", "701 Enduro", "Norden 901", "TE 300"],
  "Indian": ["Scout", "FTR", "Chief", "Springfield", "Chieftain"],
  "Kawasaki": ["Z125", "Z400", "Z500", "Z650", "Z650RS", "Z900", "Z900RS", "Ninja 125", "Ninja 400", "Ninja 500", "Ninja 650", "Ninja ZX-6R", "Ninja ZX-10R", "Versys 650", "Versys 1000", "Vulcan S", "Eliminator 500", "J125", "J300"],
  "Keeway": ["Superlight 125", "RKF 125", "Vieste 125", "Vieste 300", "Fact Evo"],
  "KTM": ["125 Duke", "390 Duke", "790 Duke", "890 Duke", "990 Duke", "1290 Super Duke", "390 Adventure", "790 Adventure", "890 Adventure", "1290 Super Adventure", "EXC 250", "EXC 300", "690 SMC R"],
  "Kymco": ["Agility City 125", "Agility S 125", "Super Dink 125", "Super Dink 350", "Downtown 350", "AK 550", "Like 125", "People S 125", "Xciting S 400", "DTX 125", "DTX 350"],
  "Macbor": ["Montana XR1", "Montana XR5", "Rockster 125", "Eight Mile 125", "Eight Mile 500"],
  "Mitt": ["125 MB", "125 PK", "125 RT", "330 GTS", "530 TT Adventure"],
  "Moto Guzzi": ["V7", "V85 TT", "V9", "V100 Mandello", "Stelvio"],
  "NIU": ["MQi GT", "NQi GTS", "RQi"],
  "Peugeot Motocycles": ["Tweet 125", "Django 125", "Pulsion 125", "Metropolis 400", "Kisbee 50", "Speedfight"],
  "Piaggio": ["Liberty 125", "Medley 125", "Beverly 300", "Beverly 400", "MP3 300", "MP3 400", "MP3 530", "Zip 50", "Typhoon"],
  "Rieju": ["MRT 50", "MRT 125", "Century 125", "Aventura 500", "Tango 125"],
  "Royal Enfield": ["Hunter 350", "Meteor 350", "Classic 350", "Himalayan 411", "Himalayan 450", "Interceptor 650", "Continental GT 650", "Super Meteor 650"],
  "Silence": ["S01", "S01+", "S02"],
  "Suzuki Moto": ["Address 125", "Burgman Street 125", "Burgman 400", "GSX-S125", "GSX-8S", "GSX-8R", "SV650", "V-Strom 650", "V-Strom 800", "V-Strom 1050", "GSX-R1000", "Hayabusa"],
  "SYM": ["Symphony 125", "Symphony SR 125", "Jet 14 125", "Jet X 125", "Cruisym Alpha 125", "Cruisym Alpha 300", "Joymax Z+ 125", "Joymax Z+ 300", "Maxsym TL 508", "Fiddle 125"],
  "Triumph": ["Trident 660", "Tiger Sport 660", "Tiger 850", "Tiger 900", "Tiger 1200", "Street Triple 765", "Speed Triple 1200", "Bonneville T100", "Bonneville T120", "Scrambler 400 X", "Speed 400"],
  "Vespa": ["Primavera 50", "Primavera 125", "Sprint 125", "GTS 125", "GTS 300", "GTV 300", "LX 125"],
  "Voge": ["125R", "300R", "300 Rally", "500DS", "525DSX", "650DSX", "900DSX", "SR1 125", "SR4 Max"],
  "Yamaha": ["NMAX 125", "NMAX 155", "XMAX 125", "XMAX 300", "TMAX 560", "RayZR 125", "D'elight 125", "Tricity 125", "Tricity 300", "MT-125", "MT-03", "MT-07", "MT-09", "MT-10", "Tracer 7", "Tracer 9", "Ténéré 700", "XSR125", "XSR700", "XSR900", "YZF-R125", "YZF-R3", "YZF-R7", "YZF-R1", "Aerox 50", "Jog R"],
  "Zontes": ["125 U", "125 G1", "M125", "M310", "M350", "E350", "350 T", "350 GK"]
};

const MARCAS_VEHICULOS = Object.keys(VEHICULOS_CATALOGO).sort((a, b) => a.localeCompare(b, "es"));
const TODOS_MODELOS_VEHICULOS = Array.from(
  new Set(Object.values(VEHICULOS_CATALOGO).flat())
).sort((a, b) => a.localeCompare(b, "es"));

const vehMarcasListEl = document.getElementById("vehMarcasList");
const vehMarcasDropdownEl = document.getElementById("vehMarcasDropdown");
const vehModelosListEl = document.getElementById("vehModelosList");
const vehModelosDropdownEl = document.getElementById("vehModelosDropdown");

function obtenerModelosParaMarca(marcaTxt) {
  const q = sinTildes((marcaTxt || "").trim());
  if (!q) return TODOS_MODELOS_VEHICULOS;
  const exacta = MARCAS_VEHICULOS.find((m) => sinTildes(m) === q);
  if (exacta) return VEHICULOS_CATALOGO[exacta];
  const parciales = MARCAS_VEHICULOS.filter((m) => sinTildes(m).includes(q));
  if (parciales.length) {
    return Array.from(new Set(parciales.flatMap((m) => VEHICULOS_CATALOGO[m])));
  }
  return TODOS_MODELOS_VEHICULOS;
}

function poblarDatalistsVehiculos() {
  if (vehMarcasListEl) {
    vehMarcasListEl.innerHTML = "";
    MARCAS_VEHICULOS.forEach((marca) => {
      const opt = document.createElement("option");
      opt.value = marca;
      vehMarcasListEl.appendChild(opt);
    });
  }
  actualizarDatalistModelos();
}

function actualizarDatalistModelos() {
  if (!vehModelosListEl) return;
  const modelos = obtenerModelosParaMarca(vehMarcaEl?.value || "");
  vehModelosListEl.innerHTML = "";
  modelos.forEach((mod) => {
    const opt = document.createElement("option");
    opt.value = mod;
    vehModelosListEl.appendChild(opt);
  });
}

function renderDropdownAutocompletado(inputEl, dropdownEl, opciones, alSeleccionar) {
  if (!inputEl || !dropdownEl) return;
  const q = sinTildes(inputEl.value.trim());
  const filtradas = q
    ? opciones.filter((op) => sinTildes(op).includes(q))
    : opciones;

  dropdownEl.innerHTML = "";
  if (!filtradas.length) {
    dropdownEl.classList.add("hidden");
    return;
  }

  filtradas.slice(0, 40).forEach((valor) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "autocomplete-item";
    btn.setAttribute("role", "option");
    btn.textContent = valor;
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      inputEl.value = valor;
      dropdownEl.classList.add("hidden");
      if (alSeleccionar) alSeleccionar(valor);
    });
    dropdownEl.appendChild(btn);
  });

  dropdownEl.classList.remove("hidden");
}

poblarDatalistsVehiculos();

if (vehMarcaEl && vehMarcasDropdownEl) {
  vehMarcaEl.addEventListener("focus", () => {
    renderDropdownAutocompletado(vehMarcaEl, vehMarcasDropdownEl, MARCAS_VEHICULOS, () => {
      actualizarDatalistModelos();
    });
  });
  vehMarcaEl.addEventListener("input", () => {
    actualizarDatalistModelos();
    renderDropdownAutocompletado(vehMarcaEl, vehMarcasDropdownEl, MARCAS_VEHICULOS, () => {
      actualizarDatalistModelos();
    });
  });
  vehMarcaEl.addEventListener("blur", () => {
    setTimeout(() => vehMarcasDropdownEl.classList.add("hidden"), 150);
  });
}

if (vehModeloEl && vehModelosDropdownEl) {
  vehModeloEl.addEventListener("focus", () => {
    const modelos = obtenerModelosParaMarca(vehMarcaEl?.value || "");
    renderDropdownAutocompletado(vehModeloEl, vehModelosDropdownEl, modelos, (modeloElegido) => {
      // Si el usuario eligió el modelo antes que la marca y es único, autocompleta la marca
      if (vehMarcaEl && !vehMarcaEl.value.trim()) {
        const marcasCoincidentes = MARCAS_VEHICULOS.filter((m) =>
          VEHICULOS_CATALOGO[m].includes(modeloElegido)
        );
        if (marcasCoincidentes.length === 1) {
          vehMarcaEl.value = marcasCoincidentes[0];
          actualizarDatalistModelos();
        }
      }
    });
  });
  vehModeloEl.addEventListener("input", () => {
    const modelos = obtenerModelosParaMarca(vehMarcaEl?.value || "");
    renderDropdownAutocompletado(vehModeloEl, vehModelosDropdownEl, modelos, (modeloElegido) => {
      if (vehMarcaEl && !vehMarcaEl.value.trim()) {
        const marcasCoincidentes = MARCAS_VEHICULOS.filter((m) =>
          VEHICULOS_CATALOGO[m].includes(modeloElegido)
        );
        if (marcasCoincidentes.length === 1) {
          vehMarcaEl.value = marcasCoincidentes[0];
          actualizarDatalistModelos();
        }
      }
    });
  });
  vehModeloEl.addEventListener("blur", () => {
    setTimeout(() => vehModelosDropdownEl.classList.add("hidden"), 150);
  });
}

// Asegurar también capitalización de todas las palabras al guardar/formatear persona
const origFormatearFiliacionPersona = formatearFiliacionPersona;
formatearFiliacionPersona = function(per) {
  const copia = {
    ...per,
    nombre: capitalizarTodasLasPalabras(per.nombre),
    padre: capitalizarTodasLasPalabras(per.padre),
    madre: capitalizarTodasLasPalabras(per.madre),
    domicilio: capitalizarTodasLasPalabras(per.domicilio),
  };
  return origFormatearFiliacionPersona(copia);
};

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

async function llamarProveedorTexto(prompt) {
  const apiKey = (localStorage.getItem(API_KEY_STORAGE) || "").trim();
  if (!apiKey) throw new Error("Falta la API Key de Gemini en Ajustes IA.");

  const modeloGuardado = (localStorage.getItem(API_MODEL_STORAGE) || "").trim();
  const modelosCandidatos = Array.from(
    new Set([
      modeloGuardado,
      modeloPorDefecto(),
      "gemini-2.5-flash",
      "gemini-2.0-flash",
    ].filter(Boolean))
  );

  let ultimoError = null;
  for (const modelo of modelosCandidatos) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.25 },
      }),
    });

    if (!resp.ok) {
      let detalle = `HTTP ${resp.status}`;
      try {
        const errJson = await resp.json();
        detalle = errJson?.error?.message || detalle;
      } catch (_) {}
      ultimoError = new Error(`${modelo}: ${detalle}`);
      if (resp.status === 404 || resp.status === 400) continue;
      throw ultimoError;
    }

    const data = await resp.json();
    const texto = (data?.candidates?.[0]?.content?.parts || [])
      .map((p) => p?.text || "")
      .join("")
      .trim();
    if (texto) return texto;
    ultimoError = new Error(`${modelo}: respuesta vacía.`);
  }

  throw ultimoError || new Error("No se pudo obtener respuesta de Gemini.");
}

btnGenerarIA.addEventListener("click", async () => {
  const apiKey = (localStorage.getItem(API_KEY_STORAGE) || "").trim();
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
    "3) En TODAS las menciones posteriores de esa misma persona dentro del relato, NO vuelvas a escribir [PERSONA_X]; usa [NOMBRE_1], [NOMBRE_2], etc. (que se sustituirán automáticamente por Sr./Sra. + primer apellido) para que la lectura sea fluida y jurídica.\n" +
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

    function detectarSexoPorNombre(nombreCompleto) {
      const limpio = sinTildes(String(nombreCompleto || "").trim());
      if (!limpio) return null;
      const tokens = limpio.split(/[^a-z]+/).filter(Boolean);
      const compuestosFem = new Set([
        "maria jose", "maria del mar", "maria del carmen", "maria jesus", "maria dolores",
        "maria pilar", "maria teresa", "maria angeles", "maria luisa", "maria rosa",
        "maria belen", "maria isabel", "ana maria", "rosa maria", "carmen maria"
      ]);
      const compuestosMasc = new Set([
        "jose maria", "juan jose", "jose luis", "jose antonio", "jose manuel",
        "jose angel", "jose miguel", "juan carlos", "juan antonio", "juan manuel",
        "miguel angel", "francisco javier", "francisco jose", "antonio jose"
      ]);
      const dosPrimeros = tokens.slice(0, 2).join(" ");
      const tresPrimeros = tokens.slice(0, 3).join(" ");
      if (compuestosFem.has(tresPrimeros) || compuestosFem.has(dosPrimeros)) return "F";
      if (compuestosMasc.has(dosPrimeros)) return "M";

      const nombresFem = new Set([
        "maria", "carmen", "ana", "laura", "marta", "lucia", "paula", "elena", "sara", "alba",
        "cristina", "raquel", "beatriz", "silvia", "patricia", "nur", "nuria", "rocio", "monica",
        "yolanda", "eva", "irene", "andrea", "claudia", "natalia", "veronica", "sonia", "miriam",
        "teresa", "dolores", "pilar", "angeles", "isabel", "julia", "sofia", "valeria", "carla",
        "emma", "noelia", "tamara", "mireia", "laia", "aitana", "gina", "olga", "esther", "eva",
        "merced", "mercedes", "concepcion", "encarna", "encarnacion", "inmaculada", "amparo",
        "remedios", "milagros", "rosario", "soledad", "fatima", "samira", "nadia", "amina", "soraya"
      ]);
      const nombresMasc = new Set([
        "jose", "antonio", "manuel", "francisco", "david", "juan", "javier", "daniel", "carlos",
        "miguel", "rafael", "pedro", "angel", "alejandro", "fernando", "luis", "sergio", "pablo",
        "jorge", "alberto", "enrique", "vicente", "ignacio", "alvaro", "adrian", "ivan", "ruben",
        "oscar", "raul", "andres", "diego", "marcos", "hugo", "mateo", "lucas", "leo", "martin",
        "tomas", "jaume", "joan", "jordi", "oriol", "pol", "marc", "xavier", "xavi", "iker", "unai",
        "mohamed", "mohammed", "omar", "youssef", "rachid", "karim", "tariq", "bilal", "samir", "ali"
      ]);

      const primer = tokens[0] || "";
      if (nombresFem.has(primer)) return "F";
      if (nombresMasc.has(primer)) return "M";

      // Terminaciones habituales en español como apoyo cuando el nombre no está en la lista
      if (primer.endsWith("a") && !["borja", "garcia", "joshua", "nikita", "sasha"].includes(primer)) {
        return "F";
      }
      if (primer.endsWith("o") || primer.endsWith("e") || primer.endsWith("r") || primer.endsWith("n") || primer.endsWith("l")) {
        return "M";
      }
      return null;
    }

    function formatearTratamientoApellido(persona) {
      const nombreCompleto = (persona.nombre || "").trim();
      if (!nombreCompleto) return formatearFiliacionTextoPlano(persona);
      const partes = nombreCompleto.split(/\s+/);
      let apellido = "";
      if (partes.length >= 4) {
        apellido = partes[2];
      } else if (partes.length === 3) {
        apellido = partes[1];
      } else if (partes.length === 2) {
        apellido = partes[1];
      } else {
        apellido = partes[0];
      }
      const sexoNombre = detectarSexoPorNombre(nombreCompleto);
      let esMujer = false;
      if (sexoNombre === "F") {
        esMujer = true;
      } else if (sexoNombre === "M") {
        esMujer = false;
      } else {
        const contextoRol = `${persona.rol || ""} ${persona.obs || ""}`.toLowerCase();
        esMujer = /\b(sra\.?|señora|mujer|femenina|perjudicada|denunciante|víctima|detenida|implicada)\b/i.test(contextoRol) &&
          !/\b(sr\.?|señor|varón|hombre|perjudicado|denunciado|detenido|implicado)\b/i.test(contextoRol);
      }
      const prefijo = esMujer ? "Sra." : "Sr.";
      return `${prefijo} ${apellido}`.trim();
    }

    // Reemplaza cada persona: 1ª vez -> filiación completa; siguientes veces -> Sr./Sra. + primer apellido
    personas.forEach((persona, idx) => {
      const tokenCompleto = `[PERSONA_${idx + 1}]`;
      const tokenNombre = `[NOMBRE_${idx + 1}]`;
      const filiacionCompleta = formatearFiliacionTextoPlano(persona);
      const tratamientoApellido = formatearTratamientoApellido(persona);

      let primeraVez = true;
      cuerpo = cuerpo.split(tokenCompleto).reduce((acc, parte, i) => {
        if (i === 0) return parte;
        if (primeraVez) {
          primeraVez = false;
          return acc + filiacionCompleta + parte;
        }
        return acc + tratamientoApellido + parte;
      }, "");

      cuerpo = cuerpo.split(tokenNombre).join(tratamientoApellido);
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

const LOGO_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAJ8AAAAmCAIAAABVvN4KAAAiz0lEQVR4nM18V5MkR3Lm5x6ZWVp0VXVXazU9Eho4LMDFLnkkjbzj8V/evfKejmY8Mx7VgtzFAgMMxMiemZ7WqrROFe73kFUDgDtQy1m7i4futq7MyMjwcPV97kWj7t+CQgZBCVAhAoRVAQAEMEBKAkChrCRQMKCGoQJRAgtICVBwcgkBSlAoAFZAk5kAVigI5Lnpbcfbhjp37+1/cudxHCsIgAI0+zm7598PfdE/X9Z44RN/0viPLI9mM6iCiQBVYLqzPzg5zT4mAKpqoz/903ccaBsIoMnNRCBAFMm0BiSAkDVKAKkqCASBIhWE7LrKFABWCaQEFVVSMEEVAjAUIKHpbKpQwEALpBFAIPih7Q/8KAJRskAG6R9Wgv9fDwIASnRLCYmeiKr5EXfS87sUkNgPYutMjytZkJIaVgWJAEpEICILiBolBYGVQASx6bNzHJ2O11Zyq/UU8zgiASkriBlqCQSwQJQFACmTQkmVRNUwCDAABACBQYznZ4+m76jfoUb0B5P8dz3xJ87ye+r/86cTRElFiISIiRxJ7Kn+sGWZ7R0IABsFOaQCElJWQJWEhMCAMlhVRF3AAREZSwCJ8UOzd4AnT8Zgp9kaTa7kNjbybiaEKoRUSVUJQrAEUiIFAYYgpAwAqpTYbQjDTI04PV8VUWJG/nBS/M69+X9qMWjqwQQwrikVcilDvd44iKAwgPzE5RGUCHCECKQMVpLk6JESwSoYxjs+QqsF10U6l8rmxJXs4enkycEklzbv/2z5k0+Pv7g3HPi51eW8xHY0CUYjjUJZXfNqFd+QsKokppzs9CVYVPW58aXZgSQlBc1On3zvMf2WiwHwvQ7pB6+h7/309xj0O7O98BEvvExVZHl54e03ttoX7btf7QdBRIZJZLo3P3qpico4yawEVSQelUkBIiKKbPbeo+6gl65WTX9v4qTZ0X4c2xtX53uds3x6slCluFK6aAzPTnzAgGwqnT4/D/0IxVI67Y6gxMIzq0NJ5ESkBJmtVKeaTKCv181IPLxCYSMbkhpFcrqZiNgYAkRiUWUiwwZsIAIiBZGKMquqihWxUDAbZpM8nxMVEbUiQAwQERt2gKkCxbFNzIcxTGwEAFStVVEiGOMoENnIkDHsgKCaPMoSFEyGDJhBUE0EItZGqmrYgTGJSxUVG8eUBFAMKDGImJnZMSaT8rqtztO9Z8NxAHIIoqrWxoCycRiGoEqqRN/tBxQQKJyvpa3T2EwT40ym2YjD0DWu3rxROz9rdEfRQjXT7favX0s/vG+EqVCgWs07OXPD0AyHUXkuU8jlJr69aPjjYT49Z5RiUlXS5wE0g5E48VmU/KKVJRcolDL59JXVujsNGi0RxaGeXfZCi9WlSjbrdNuDy8teYJXAyVEBSBSOweJypZhPq8qgN7psdGNriI0CVuJ02luq13JZo6L93uiy0beWBcweX92up1wTR1Gz0e/2AiXO5LylhWI27URBfHrSFuNcWa5bPzo56YUKNqjPl+dKGYWMR37zohsEsRhXQQL1XLO6VilkvbPTZm8QCRyFzlUK9fm8gQIiBFIO/bjR6vWHvsKZ+JPRUOJYhIhAopQpuCuLJYdk//AyDBM7l8S4eKE31pmiOLPPdao0yWEkEKVOjscrSyUr4/Hg7OrV4uMnzZ3t6hdfjc/OJ92Befo0Gowci9jzvKWFTH8wKJW9s7PLK5uFkwvb6thy0SOjwnZqHX6KDVRWAMQozhV/+Sfv5KYuW6AYdMa//vSBl8+tLVXi0L+1s/rx7Xv7pwPAgQpBQFQu595++8rGajWXTUFlMvKfPT368vNnnWEcES2vzL/5+ubaUiWdcqAYDccnx81PPr7fG1o3nXvnZzfni17oR1989uT2nadqUovLCz9/b6ecd/vt4T90P5NU6r33b40a3cbFZ+S4b719/drWYrGQUoXvh0fPzj6786TZDdhxI6vlWvnd924uVfOf33746RdP/dgApr5Y++DnV1MEY0yy/2FoT08bn3766PC8W6mW/tNbO4hst3tiVWLC6mb9F+9edaH6j7efHHSEHCFlJVb6/gDFSbKqRLQENkIg11e300ydno8WFiav3Jzbf3Y8iSujwPvNR5ftnjk762dz+S++moh67CCT0WK2V6+n2Wgm5SzUshcX/WeHtjJXLZdTzBO2cRJJ4zvO2u8OUgWMAqNRdP/ugUexqsxVCle3V8+HrUajz/0JS7y4UJqvV+cKuUP0LIRJlNhL8c9/fuvq9sKoP3h4d5dT6Y2N5XfevolIf/Xx42qt8v67N3Y2Ks1W59mzFrHZ3l555bWtlMf/8I93iCmTSWVSXsZLLdbLKU8UMj9fqM7lPYJNRy7YMmdyKRk4DFpbq7/52iYmwe69PSFe3Vh69dXtiR9/9NtH1gpYVlaq1XIh5Tkbq4u7jw6DQQRix3WyGa9z2T4+ulQyjmtWlheu7qwOe4PzZsf1TD7vpR2HoTEJHNraXkp5TsZxtzdW9g9awRRRoBc5729Ld5phQQkkmh5PvPPL4Oi0226hOl8xzngwjNzM8se/aZHxYFGpViajweb2fG/YabXIc6mQcwcDtLujQtHevDZ30ezM1/NHJ/GHv27UKrq6lqlVC7lUAPjP3e0PDoYKCakOe6M7n+yK2nTe/eCPXum0+599+XAcxe+8vjNfznV63TAKDamjEIWCBc7CcvXK5vyo3f8/f/9RozOO2Wyc9t56ZXvgR0R0ZXtxe6Nyenj6b7+5e9nxxTiP9s7/8s/f2dpeXnuwfzIISREF8TgIi3OFUimvAZXLWX88geto4luEICpWSCmXzaRcPj3ufPXV4+E4uv9wb3W53m6PiVliLRSz68u1TqvTBhYqxVq50Bl2BFZVrNXTo4vf/PoLS+yk3DfeuLFQu1XIpRzDqioKVagiBhYXKyu10pPHBysri6tr87msE46TAFSU6PsTJSdRFCK2Qs8Og8+/Gjkms7624HC/VJhsrC/efdQ7PQsIvLNdHg3HQRQ6Rg72Dm0sIEqns+ViQa146bQfRl982V1bz22tl8f9Y8xlmdJ3Pu8Z13/lhre97gDRN0z09w1VI2SZwKKBjWGctYWFteX603tP9o87+Wp1cbE67jWjKHQcBuzXCQPr+saSgZ4dN07O+5YzQni6e3ZycBmFobqmPJcxwOPdg4uLYaiOZXt43Dk877yyMb+0tHDaPyCCH/nnzWa9trCwUONhMFcsNlvdSjnnkgtSZSUQ2FhIs90bBnZpbfG//Ldftlr9i4vW4cFpp+vHYmJCbb5cm8s/urs7DO38++Wt7eWji+4oUBAT0fr6sptyLch13aWl+TiWZm8UxEKcRD8KIlHaXFvOOfzs8XEk7us3VrfWl/oPjoXcBFj6fkfnTEMYVWbHH8OGyBXUc/zrb1Z7zdG9+5fH5yYI7PWdSr/XjWw0mkzm571KKbWznZ8EttPzO52OcVLldJVgbbZwfhEEk4ut9WKumH36pJN2OIg08hNQ80cPIsBMYSuifM577dZmOBntPj5SdYa9ye7j4+tXFokzl5fDUaBCJCoMAknKNaQyGI0tjBIRoLH6USCkbsZzXEcA349EiAwMkSgNBiNQLZvLQo0orMTtdm9hYak2X3CzJuVy42xYyGc8B5jCcElMT+enrQ//5Yt33ro6Xy2W54rb2yu3rm99+tmDe7unxnWWFssG2my2L3vjV25tLa8u5HO74xAAmKhaLc9VS0Ig1dFgdOfTB1/dO4zVeR4IKyHtOavLlV63124NInN24/ra5vbyvd39QBwlhv4ABOMAIGJVYTKupxvr7rWd8snl8d7BIO3WTpvdfG5uYbE49v3JoL15pbi+Ou+5okDgB17aGE77k9Te4WR/76BUWpirZBsNaffCekCXTw8ymex77y9/df8oXzBANF30jxJvbNShBCBhrs4XVhbLz3afXXaGxI5K9PDeweMHh6rKpGIRq/M8CrdWiDiV8VhFVYXUS3vlXGYyGk5sHMfCgOc6CSoOGCLNZzOkGgQTEIgY1gx6Ybc3XFtbqPqBPxz1+iNBPcngIIZApMJqjer+3vHp8XmlUlyo17Z3lldqxVs3No9Pe9ZxV+sVaFTIpXyrkzBeqM8t1EqNXhdQVX3y9PDRk+OrN65uby50291Hj/aGQ0vMlCicklhZ3ZqvzOWGl42F+WLs2DCO5uvluVLurB0rmEkA+R5b6LCwkipBEWeyzt5+7/g03tiq+7755OPL+bmFQsFpd7tRPHz33XK9Kt1h8+g8GE2cQS+qVt10Oq5UU2+8mquUCo92+81W5HgmHOr+/ujN19eNI/uH573eOJfNEOJpxkKimKnyv1uYYpb2MkGVBCDjuIvLNaO20eiGMdhwQnfEogAsALCSElSVSOnktPH6zeXlpdpcwRmMw4h4faP65794++jZ4T//21fD/liAjSuLx2ft9iC2BnNzudWlOSs4P2+pAlBR6Xf75xedn729U1V794un7XZfkoybAIZAQTCe+8F7b9ZKqTufPTw4ah6dtvZPL/7yj9/K5dOZvOcVi+W5Qt6l937+lgUZw8bh9bWVJ/vdRH6D7mRv96zRCZ1semt77d1x9KsP77UDq9OURsC0vrGY9UyuXvuzv6gq4LjMwhtri+etfSLnBzXFkWkaCiJkU5zL5kdDOTm47E+8kW9qtRQ7Gkz6775dqtcDlsBx3Gpt2R04UTgozeWzmdDjrtHe1kY+ipxHj8eL88vjXPH4tHF43CUaCioGfi6dUp0wCZTxreD5xetLsA1lwMJ1eWmpFvl+87INMi86qlOiIkmTT44ap5eDtXr1L/7qgwf3nmTy+Vuv7uQyGAz64/Hk4LCxuVm/srOdShUfPTmEY165tVPJp0+PGofHTcoVE+g7DmynN1LAKA/6k4kfWYDArCyJUSaIVT8MFtdWPsi9Vr77dBLFy6uLC5XiyeGFjePVxXKK9aOPvni23xCYYrXwyw/eXN1YnPvyCSMmAjNDqd0Z3/7kce3P3tjaXjk9b92+t0cqRFBosZhbnC+N+6MP/+XT/igC2cW1hT/++VtXtte+uL/nxzZh8L5Hxo6wgBO40ESBG4ZhbTm7tlr/7e1GdS6vGj9+cnL9Wr6+EBKNwORw+u7ji0lQIPWePOmWi8HVbWMcFvS3NoutpjQbbavZKHaD0NvZmWs2fSUdjbnseaIxEUGJKAZs4vW/Y2FTNANErkvZrDuZ+KOxT19fr9+4EolSkRJDJiP/ww+//OCPri/Vyn/+l++rIPCju18+vXvvAJQ6OW7d/uSJvLVZXywvrtZINfSj4/3LD//1zjjkTBbWCkUSBtLpTfrjKBXbbjcMIopjiY0IAEgkYi1E5O7dp4VCZmu99os/fhsEG9tWs3Pv4T4bd3Wp1u8NDo9bl82RcKo5iq/e6F9drSwt1QIgsiKqIKjVs9PWnbt7H/ynazvX1g/OW2IljhGKrK4vzBVSx3vHJ+e9cSAADePWG6+HhVK2Xqvsn/VADr4BUb5AupT4Xbjdbmrv2SSVIsLkYN/v91CZS6VT7LrO+prnuAMBi3AYc6mUHZ47vs/ZlJfOGjgmiIbGI8+TpeXU+CA1Gpgw5PPLSS47INJqLffVg84bbxRK+Vg1mq3m+7OjBFklAtlQdh8e6iQc+/ziV1FOGBAhBoSgF2ftv/u7j69sLs5X8lbk/KJ7eHAehQR2DevTJ8cXpxfb20vlchaijcvO0eHFOADYhEH48N4zhNHAj9Eefvbp4zThstn342j34WHWcwe+hZX7d/eCQRAp/J7/z//0+bP1+tJCnkjHo3B//6zVnlTnFw72L/udXqdvlT1ixDa+f39/1O6NJ9KfjL748snlaVfYYaIwDB8+OOTYpl0n5eZa573PP3962Z6kc+bB/YPDZ2dhTMSsZEaj+PZnj2t5A/IA/h28/XdUZNz5H4ZlMEp9+uWo046vX6tVK+j1cedzv9sT1/M3V70/+SBFPPRDEXWfPB1vrC8eHseXDTtf9dbWnXajMVfibN5m0yaMs3//T8HhkUOaKs/FH7yXM07U6evDB62luvfGa9lMegTKOanXnNQO4N7+/Omvf/0wihIWcMpOKggkpAQQKQlJHMcEMsalGZfy76SrpEoWahikZAGCkGiEJHNkZkMEJkBJFaRC1gpBACECsUdkWK1llShigBxXAU3QXWYQixVVNcZVqLURExtDCialWAQas4oSkXGIPBVR8YmI2QORkiWFtYDAsCiJFRC5DhuFCitEJBYC2DAAkRjGQKEST0FyACBVjjUksQ55xCapqnjBaSeVKPjrv3rfEVAU8t4zfzzGtWsVklG3x90BUhmtesSgfN7ptHngu4PeeHGp0mhoJm1JJtVSbjL0mxfuYOCSOJeNUaHopDOmUNDFRauqcRwNBn1jFBY7O5VWY/z4Uf/V170pafBDCdKMXgCBHMcASApDXnBQSaZ1B6SqDDUEISjYnem6zqZEQi2D4cAlKMEqAJgZbWUch5OwjiEwnkIS3swYE8dRHAfGOI7jAqwkpCCQMQZ4zmErYJlIHRdJ0A8iYU68tiFoxERgo0QqSlBSArHjMKZbo2wcBViMukahEAZREvsa46gxqgwkAfP3baMDEqgqC7NhNWBmdpnCzXVaXmDPy59c2I8+GxonNVfMk+YGg9HRsb+2lopGEqt7cRGFglIxM/GdZ4ewOrx1I/3aLYoi9+GjoeOmCGxUYzEgVlJVMAtgf6CORFhJhABiUmHIlFvSWQ3CNwp0hIRVSRgQoRgghYASDkVntQAEZZ0VMLAqECtRUkZEsCAVEKuSQhgsFsnGK5GwkFrYlbXqykLp8rJ3dt6NJak2MQomWCWLhCChaXAnxJoA99PCF1WySXQApeS9pn8n60xyVyIIAZIsm4RAsXACJwtArCqkgMqUq/0+tIpZNJXSK1u5TMreu38WRU4u7WQ8TXthreIvLISlvG22pdPzrM0NRrECVrwwmpL+rseq1O3reJztdL1ul0t5rc9PFqoTzwtd16Q9Jw7dh4/OvFRw/XrZsJ3l4C9a09flBUoJR6lEYAWTGvo63v7m7To9/dO9SSSaWHUoSDAt9QILeOqoBKSkSaStRIlDIOLEXLCKJlydTm9QQT6ffvdnN3d2VgwlWAZomtQpQCROokakBCSkp0D1OXGdEKHTZ4KnfLxObTs00U5OAkmAWJ+fSk4KrGYoH7HylEudxszfORwoqQa5LF57tXDvgdMfBCkvgobDUTiapNLpoFbN5LI0GKPb01yRqtVMpeRR3CMrWS9eXS4dnTmdvjMcOGEQrKxwJhtAgrFPNraT8QTAYOwsLWZfeyWfSY+hsSCTHO6pkfzuwcAs+ErIkBerO0/5TALYilWJFHDJEDsJz0k2hliFGuMwuVAIkahy7CsxwyFigCESSwS1BAuYaTUBEchRZlG9f//xqNNrNCexGBV/Jr+EVDZElplVkrzbIVbRMBZlkCGX2CgocbAqwqqO44JcSZDghLqf8XVTifGMOZ1Zqd/ZnB/Kd4GknG1SLvHmevrho2EcZ5eXyw8fHY8mXC1LPhNf2XY++yq8bHnpnOZyPFcyxLnB2OayaWPUWo1it9UODI831imXFyG30Qhz2VStWm72gstW6xfvLedzI9UAyqBEqN8prZ8+ZFoVoPTOu7dqc66KXhy17j08Apt0JnXz6ubKYikKo8e7RwfHbWIjMV25sXZlfS4YBZ9+9sgPRcm4KfPeOzeKeYdUSFkI1krjorO3d9obxWzS89W5xXJxMDyor9S3NioOz7I2JWaKgujgsOmkzFK9+uj+cXc4ufHKTq2W11DufbV31hxapVwh89YbN/Npx4bRnS/2Or1oCrDpTGlfasmgA1IQQ8GwKU9dz+10x4yJ55puV+YrSKeD69dq55fjk5O41bBk0gdnQ4cnYtHvG0JmNM6OhrHI4OpVbKyRZ2wYZJrNUSrjnF+c+7ZI7OWyBPVnuHFizXhWH/IfHTQzckpY31zYXC4Y1cO0u/v4WSQolXJvvXWtVvTiyLYuWgeHDSVjXL52beXmlYV4Ej3d3bvsRBEUHm/trCyW00gOPIEU8c7afLnwm0+euMbZ2lrxRB49OK6WCzdurDuGaVbsQaDJOBqNNJXn61fXzg9bY99urC9vrZYB9DrdZmcQxbRQn3vl1kYh5fgj//HuYbsXKJlErDLzEy9RwE4SO0BBxKEv/mSysppeXi2Oh7r7+HCuXFhazFw2ureuL5J2L88GBwfpYsHdXC1FiGD47CxqtsYG0ea6s7XhuE5ENnN47PuhrqzNpTycnIYq4XgymXMxAxejr5Pdl1GrpgDUUVJJ0EiQWClXi/m85w+4VM7m8p6osKpRsHIsVJ3P1yq5TqtbLuU31uut9qEFM8BMo8H4o19/1ptECq4vzr/95rUrO6t7e+etSUBTH43Hu4fnl5ds9Mr2yuu3Np7tHty7/yyK3UmIV97cSGoCn1fBMXRtsfb40ekklpXleZdpimmqAEJJ6eD0PX4K0fIjhjMtgiUIeDSWQr48P1/aPzgwhpaWF4+PBo5xj0+bc1m8cnO5XBodnAyCiXt+brqjQSbrhkGcz8n2er5edy7OTocDqcyVzi51ealycXbqONn6/Fa7EYzGWi45UDsT5k+kjH5gJBZtigSraPOyWyznlpfnu487lXI59P2RP66Wism7imLn2mohk/r4Nw/eePvmzpXNe/dPokBJQQpr44vLVmcUCViNGU0mOcdQUj0OTaCTfnfSG0wsU7FSEdFeb7x/0LacSmUywiwEIhGO1WgQRdHEL5cLhZw3sH59vjjo97WQIzwP/qHTcvCXa5WBmd9NCt/JD3X/aNAfTDbXS6tr+VajF1n7+GCwub4JGz55unv16vLC0txkbE7OhstF4zpcKpccx1o7iGIulQpsvKOjHkQ8Q1vba3sH/Y9uH0SBVOZ5eYlpKlQHamZFni/jhZRBU7aTiFT07PIiU9paX1s6Oe+vrc51270oDKvlORAJxMs5SwulcX90eNhc2hxfWa4uzOdGp0MBBJov5f7qr/9zaEGEVNrLZ9J7j0/anTFS3rRSGMqQmBhwNYnClXTadcEJIUOzvDwO4ovz1tJSvVItazYoFdJH+4fr2+l0Ev7ieQiVmPfvJ+N/8mAABsQK1TCXi9KpaBJgMM589nmjN4xvXFulGCfH7SAypXLeGPWDVm3Oz6cHVzdSEg0RD0iGBGLXMHPjou163rVrGyenkwcPhpMgNYlCLxVkMpFSnFTJA0lN5LQG9qW8BkEIwtOUQwejSX/kVyrFhXq2XEz3uqPYalLaG6vUF8rVcuH05Hw4CQ6OLpR0Z3vNqE2SSganUl4hn5mvlTzCvS8e/fbje63BBCbR7eRQEikxQEkWTvxcWMn5nXXukCpa7e4kDheWa2srVYe02WyLYNZwMDMINJv6pQ5n5voUFG+sZxbmy41GdHJ20WyGIuXQb6yuFgcjOTk5m6vMDUeqsQaTUSplHaOxDcJQKqVSsxd1u3G/191cmw/CyclJv9V1/KBfq5l33yzWKk42PYb6imT7pznkC6o09Pc5wAQrxApOqk8BBKP4+KT15q3NW7d2JIzOz5srG4tCU+Boc2uxVEh1Cpm33tzO5NNKWF6rZ9L3AgWDhv3h//77X5tM/v33X5svZKIgHA39WbI5TWC/CX0pgFnmkmTZOiNdGWBFpzfsDSb1pdoywx+Ne4PJFMCYHQdNWntepmmepVRJNJ4gO0yTfKaztRH+/GflX36wOugPI+vkC1l/0nv15spoNOp2+8Mhj/y0l671fa4tLBuvcN7oD/s9h7GxWo2jyfz8XLPRd0zwiz9aev/d8vpqmM32iPwEoCDFt2T3UgwzeHZUppWykR+fnjUcz9laX5oMx2fnTSsgJRFbLKTrlWIcxqW50s7VjaXF+SCO88VcvV6GCkAiOhwEe88aH99+PBZ67a2b16+tuhQn6BCDaGp7pso2q15LXoVm+kekTCBRGfb9VntcLGUrc7l2q9cfhdYmNSM0U+EZGaAvPvO/9/jd0MYqJoYH89WwXvdcN7v7qJ1NpzwPruEbN7egms6YfrcT+oPR8MJ1olQmvb29mvY4nzfjsX9yGlrJbKzn5oojQ11oQLB/2M6vGeoDUjCYSdT2epNJpADGA9/37bSrjnR1tbq8UHr2dP9//e2//s3f/Opv/ue/fnnvkB2+dWvHM8IMMmQAsrR/0Pj87jOTdm/d2qjPFwAhBhMSsU19MCkzZq1tAlViYk64ZjCBGKLcbPbj2AJoNXuRBRExkyT42NeYG83YvJe2V9+WboLckwpiwF9byZydDQ5Ownxp/tHTYX+cOzicRDHV64VsBtsb5UrRWajm4whnZ8HpOY7O4ky+vvds3B/FlYoxJgIsku6iP6R0Z20KBDWTUdgbjMd+OB6Gp6edTnd00ej6oQ5HQW/gx0Jzlbkots/2L7q9eBzQONCnz86b3VE2k0u5ZjiYDAaBVTAQBfHj3ZNHT86zhfzyyjwzBoPJYORHMkOBIWEQd/v+OLQgJoJC/HHQG/hBHFvEo7Hf6U+iWBqN7mV72GmPLi47YRj3+5P+wI+TbrpvOqKX06n29XC+xZhOnWKC+4S1ajbtjoPQfbDbHfRCx8HB+FJi2dsLBiMoqD9Cfxw2W3EcTgDTHyCbdfqDcGszlcn6yhYKghVl/q4D+XKEzpjCzfzVnad7abS6QRzTJ7+9l8t47fYgsrT78Kh50up0hqYXNJv9y/MB1CEmZmq3+r/68MsU8WQsn/z2PkFGIZQNE/U6w99+9HBvLjccTfxJ/Ontxy50EFkx0+qn08PWrwZ+vz9IQIk4jnd3j8+OG63mwA/jz+88MYRBP4g0/OijRylDjdYosnT7k92U0f7AB6nC0tSzzM7MSxgzFHXU/u/EPk9JDJDO4BJi4fTRgTabsXG4mE+ls2LYPTiaHJzYtMfvv7d2+7Oj0TDa2MysrKRgo9HIjkYaBPHmujtfC8BKU4QfJEl5dYKblNzUqyZ1DXBv33n669+8gN/9ibpOClECKUtsoWIcBrG1IhIbxyUmsSFUiVyBqqpLDtPMqqiKVQKYyYoFwMaZ9i0CIiIiREQMESUFO9OSVxISEVFLDGZDapRUxEKEmUEkIlBlZiKKVKHisoI4tgpVh40mpJ8aJQOKSRQw//HwSkklDv/6v773vNNktrlThiUpxPRX1ry1lQyxAjGzAHGpmE1l7cH+6M4nJ2LtKzfyW1uUTk9IRWFEHLEOU2igkvBnUxrzm10RXwcOL8kSJRSZKll2mdSFipKwcQwzgVWV2Us0w9Uk9BEhTRq5CGTYJBM4zEnmBEFSO8WGiF1WUrLGQMWoysyfKRtiuErynHIy5MJoQjkbNon0SOFwAkmJEhyTfLkBAaJQAifBJuEHOkd+5Jhm2wQHz51W8s0HCTCZdOOCQCFzpCQKWAEDaQ83ruYKuez5cX9lLb+8Qg5NVGJRJWKCJv1502z+G41MSYips+qIaSaWhI1Je3ayP9+gcH/860x791WmKVUS2EKmCUoyZt/5kOCg+px6gSYvSNPPZToBSJJdIp12ISRTPD+TyXKBWd+bPMe8FbP5oJiyjTKdRFWhNDVWNPuhmgRnXzf+/L6DkgIWgpKjxNPXnapU8ubThSednyomASIECgpdIxur3vJCxk3FhEAhCakyS8+nX7KRTJn80mntEyf9gPq8ZkJUVSBIaq+nG6Tfk9j/gPuefanDN/6vL7jshf/59qfxrA/xOQic7LvM1O6FMz2XjU6/oOJbM9tvXP2Cv79Xrj9a6JrIzCbge00pmHX/skK+6fSmajg9aPI1383wMoByUloi9FzhiFi/eftzni8GyCRQRQbIJJ+mU6ZYcOKIiJL6gxlp/x0VQy8fiv09x0sObn/c+LHvTgprXcfF/wUHpsI0UyqUJQAAAABJRU5ErkJggg==";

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
                        transformation: { width: 185, height: 44 },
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
    const esValorVacio = (val) => {
      const limpio = String(val || "").trim();
      return !limpio || limpio === "—" || limpio === "-";
    };

    children.push(p("VEHÍCULOS IMPLICADOS:", { bold: true, alignment: AlignmentType.LEFT }));
    vehiculos.forEach((veh) => {
      const partes = [];
      const matricula = String(veh.matricula || "").trim();
      const marcaModelo = [veh.marca, veh.modelo].map((x) => String(x || "").trim()).filter(Boolean).join(" ");

      if (matricula) partes.push(`Matrícula: ${matricula}`);
      if (marcaModelo) partes.push(marcaModelo);
      if (!esValorVacio(veh.color)) partes.push(`Color: ${String(veh.color).trim()}`);
      if (!esValorVacio(veh.obs)) partes.push(`Obs: ${String(veh.obs).trim()}`);

      if (partes.length) {
        children.push(p(`- ${partes.join(", ")}`, { alignment: AlignmentType.LEFT }));
      }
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
              top: 1580,
              right: 1134,
              bottom: 1701,
              left: 1134,
              header: 400,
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
    const esValorVacio = (val) => {
      const limpio = String(val || "").trim();
      return !limpio || limpio === "—" || limpio === "-" || /^\[no consta\]$/i.test(limpio);
    };

    lines.push("VEHÍCULOS RELACIONADOS:");
    vehiculos.forEach((veh) => {
      const partes = [];
      const matricula = String(veh.matricula || "").trim();
      const marcaModelo = [veh.marca, veh.modelo].map((x) => String(x || "").trim()).filter(Boolean).join(" ");

      if (matricula) partes.push(`Matrícula: ${matricula}`);
      if (marcaModelo) partes.push(marcaModelo);
      if (!esValorVacio(veh.color)) partes.push(`Color: ${String(veh.color).trim()}`);
      if (!esValorVacio(veh.obs)) partes.push(`Obs: ${String(veh.obs).trim()}`);

      if (partes.length) {
        lines.push(`- ${partes.join(", ")}`);
      }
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

// v29: Guardado y recuperación en localStorage + Supabase (misma cuenta que index (1).html) + Historial
const DRAFT_STORAGE = "plv_diligencias_draft_v1";
const HISTORY_STORAGE = "plv_diligencias_history_v1";
const SUPABASE_URL = "https://ngqtslgwdsheylvoavwr.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_6KbSluEorCdma37xYIhNcQ_dzDONYyN";
const DILIGENCIAS_SALA = "diligencias_prevencion";

const sb = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
  : null;

const btnGuardarBorradorEl = document.getElementById("btnGuardarBorrador");
const btnVerGuardadasEl = document.getElementById("btnVerGuardadas");
const savedModalEl = document.getElementById("savedModal");
const btnCloseSavedModalEl = document.getElementById("btnCloseSavedModal");
const savedListEl = document.getElementById("savedList");
const savedSearchEl = document.getElementById("savedSearch");
const btnRefreshSavedEl = document.getElementById("btnRefreshSaved");

const authGateEl = document.getElementById("authGate");
const mainContainerEl = document.querySelector("main.container");
const authEmailEl = document.getElementById("authEmail");
const authPasswordEl = document.getElementById("authPassword");
const btnAuthSignInEl = document.getElementById("btnAuthSignIn");
const btnCloudSignOutEl = document.getElementById("btnCloudSignOut");
const cloudUserLabelEl = document.getElementById("cloudUserLabel");
const authGateStatusEl = document.getElementById("authGateStatus");

let currentCloudUser = null;
let historialCache = [];

function setAuthGateStatus(msg, tipo = "info") {
  if (!authGateStatusEl) return;
  if (!msg) {
    authGateStatusEl.classList.add("hidden");
    authGateStatusEl.textContent = "";
    return;
  }
  authGateStatusEl.textContent = msg;
  authGateStatusEl.className = `status-box ${tipo}`;
}

function aplicarEstadoAuth(user) {
  currentCloudUser = user || null;
  const loggedIn = Boolean(currentCloudUser);
  if (authGateEl) authGateEl.classList.toggle("hidden", loggedIn);
  if (mainContainerEl) mainContainerEl.classList.toggle("hidden", !loggedIn);
  if (btnCloudSignOutEl) btnCloudSignOutEl.style.display = loggedIn ? "" : "none";
  if (cloudUserLabelEl) {
    cloudUserLabelEl.style.display = loggedIn ? "" : "none";
    cloudUserLabelEl.textContent = loggedIn ? currentCloudUser.email : "";
  }
}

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

function leerHistorialLocal() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function guardarHistorialLocal(arr) {
  try {
    localStorage.setItem(HISTORY_STORAGE, JSON.stringify(arr.slice(0, 100)));
  } catch (_) {}
}

function construirClaveRegistro(payload) {
  const sire = (payload.numSire || "").trim();
  const base = sire ? `sire_${sire}` : `fecha_${(payload.fechaCreacion || payload.savedAt || "").slice(0, 16)}`;
  return `${payload.modo || "diligencia"}_${base}`;
}

function upsertHistorialLocal(payload) {
  const clave = construirClaveRegistro(payload);
  const actual = leerHistorialLocal().filter((item) => item.clave !== clave);
  actual.unshift({
    id: clave,
    clave,
    source: "local",
    savedAt: payload.savedAt || new Date().toISOString(),
    modo: payload.modo || "diligencia",
    numSire: payload.numSire || "",
    tipoActuacion: payload.tipoActuacion || "",
    lugarHechos: payload.lugarHechos || "",
    borrador: payload,
  });
  guardarHistorialLocal(actual);
  return actual;
}

async function guardarBorradorEnSupabase(payload) {
  if (!sb || !currentCloudUser) return false;
  const clave = construirClaveRegistro(payload);
  const salaRegistro = `${DILIGENCIAS_SALA}__${clave}`;

  const { error: errBorrador } = await sb
    .from("diligencias_borradores")
    .upsert(
      {
        user_id: currentCloudUser.id,
        sala: DILIGENCIAS_SALA,
        num_sire: payload.numSire || null,
        borrador: payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,sala" }
    );
  if (errBorrador) throw errBorrador;

  const { error: errHist } = await sb
    .from("diligencias_borradores")
    .upsert(
      {
        user_id: currentCloudUser.id,
        sala: salaRegistro,
        num_sire: payload.numSire || null,
        borrador: payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,sala" }
    );
  if (errHist) throw errHist;
  return true;
}

async function cargarBorradorDesdeSupabase() {
  if (!sb || !currentCloudUser) return;
  const { data, error } = await sb
    .from("diligencias_borradores")
    .select("borrador, updated_at")
    .eq("user_id", currentCloudUser.id)
    .eq("sala", DILIGENCIAS_SALA)
    .maybeSingle();
  if (error) throw error;
  if (!data?.borrador) return;

  const localRaw = localStorage.getItem(DRAFT_STORAGE);
  let localData = null;
  try { localData = localRaw ? JSON.parse(localRaw) : null; } catch (_) {}

  const nubeMs = Date.parse(data.updated_at || data.borrador.savedAt || 0) || 0;
  const localMs = Date.parse(localData?.savedAt || 0) || 0;

  if (!localData || nubeMs >= localMs) {
    localStorage.setItem(DRAFT_STORAGE, JSON.stringify(data.borrador));
    restaurarBorradorLocal();
  }
}

async function obtenerHistorialCombinado() {
  const mapa = new Map();
  for (const item of leerHistorialLocal()) {
    mapa.set(item.clave, { ...item, source: "local" });
  }

  if (sb && currentCloudUser) {
    try {
      const { data, error } = await sb
        .from("diligencias_borradores")
        .select("sala, num_sire, borrador, updated_at")
        .eq("user_id", currentCloudUser.id)
        .like("sala", `${DILIGENCIAS_SALA}__%`)
        .order("updated_at", { ascending: false })
        .limit(100);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const payload = row.borrador || {};
          const clave = row.sala.replace(`${DILIGENCIAS_SALA}__`, "") || construirClaveRegistro(payload);
          const prev = mapa.get(clave);
          const rowMs = Date.parse(row.updated_at || payload.savedAt || 0) || 0;
          const prevMs = prev ? (Date.parse(prev.savedAt || 0) || 0) : -1;
          if (!prev || rowMs >= prevMs) {
            mapa.set(clave, {
              id: clave,
              clave,
              sala: row.sala,
              source: "nube",
              savedAt: row.updated_at || payload.savedAt || new Date().toISOString(),
              modo: payload.modo || "diligencia",
              numSire: row.num_sire || payload.numSire || "",
              tipoActuacion: payload.tipoActuacion || "",
              lugarHechos: payload.lugarHechos || "",
              borrador: payload,
            });
          } else {
            prev.source = "nube+local";
          }
        }
      }
    } catch (_) {}
  }

  const lista = Array.from(mapa.values()).sort(
    (a, b) => (Date.parse(b.savedAt || 0) || 0) - (Date.parse(a.savedAt || 0) || 0)
  );
  historialCache = lista;
  return lista;
}

function aplicarBorradorEnFormulario(data) {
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
}

function renderHistorialModal() {
  if (!savedListEl) return;
  const q = sinTildes((savedSearchEl?.value || "").trim());
  const filtrados = q
    ? historialCache.filter((item) =>
        sinTildes(
          `${item.numSire} ${item.tipoActuacion} ${item.lugarHechos} ${item.modo} ${(item.borrador?.indicativos || []).join(" ")}`
        ).includes(q)
      )
    : historialCache;

  savedListEl.innerHTML = "";
  if (!filtrados.length) {
    savedListEl.innerHTML = '<p class="hint-text">No hay diligencias o informes guardados que coincidan.</p>';
    return;
  }

  filtrados.forEach((item) => {
    const card = document.createElement("div");
    card.className = "record-card";
    card.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap";

    const fechaTxt = item.savedAt
      ? new Date(item.savedAt).toLocaleString("es-ES", {
          day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
        })
      : "—";
    const tipoEtiqueta = item.modo === "informe" ? "Informe" : "Diligencia";
    const sireTxt = item.numSire ? `SIRE ${item.numSire}` : "Sin SIRE";
    const origenBadge = item.source && item.source.includes("nube") ? "☁️ Nube" : "📱 Local";

    const info = document.createElement("div");
    info.style.cssText = "flex:1;min-width:220px";
    info.innerHTML = `
      <div><strong>${tipoEtiqueta} · ${sireTxt}</strong> <small class="hint-text">(${origenBadge} · ${fechaTxt})</small></div>
      <div class="hint-text">${item.tipoActuacion || "Sin tipo"} · ${item.lugarHechos || "Sin lugar"}</div>
    `;

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px";

    const btnLoad = document.createElement("button");
    btnLoad.type = "button";
    btnLoad.className = "btn secondary";
    btnLoad.textContent = "Abrir";
    btnLoad.addEventListener("click", () => {
      const payload = { ...item.borrador, savedAt: new Date().toISOString() };
      localStorage.setItem(DRAFT_STORAGE, JSON.stringify(payload));
      aplicarBorradorEnFormulario(payload);
      savedModalEl?.classList.add("hidden");
      setStatus(`Cargada ${tipoEtiqueta.toLowerCase()} (${sireTxt}).`, "ok");
    });

    const btnDel = document.createElement("button");
    btnDel.type = "button";
    btnDel.textContent = "Borrar";
    btnDel.addEventListener("click", async () => {
      const restantes = leerHistorialLocal().filter((x) => x.clave !== item.clave);
      guardarHistorialLocal(restantes);
      if (sb && currentCloudUser && item.sala) {
        try {
          await sb
            .from("diligencias_borradores")
            .delete()
            .eq("user_id", currentCloudUser.id)
            .eq("sala", item.sala);
        } catch (_) {}
      }
      await abrirHistorialModal();
    });

    actions.appendChild(btnLoad);
    actions.appendChild(btnDel);
    card.appendChild(info);
    card.appendChild(actions);
    savedListEl.appendChild(card);
  });
}

async function abrirHistorialModal() {
  if (!savedModalEl) return;
  savedModalEl.classList.remove("hidden");
  if (savedListEl) savedListEl.innerHTML = '<p class="hint-text">Cargando guardadas…</p>';
  await obtenerHistorialCombinado();
  renderHistorialModal();
}

async function guardarBorradorLocal(silencioso = false) {
  let payload = null;
  try {
    payload = serializarBorrador();
    localStorage.setItem(DRAFT_STORAGE, JSON.stringify(payload));
    upsertHistorialLocal(payload);
  } catch (err) {
    if (!silencioso) {
      setStatus(`No se pudo guardar el borrador local: ${err.message}`, "error");
    }
    return;
  }

  if (currentCloudUser && sb) {
    try {
      await guardarBorradorEnSupabase(payload);
      if (!silencioso) {
        const hora = new Date(payload.savedAt).toLocaleTimeString("es-ES", {
          hour: "2-digit",
          minute: "2-digit",
        });
        setStatus(`Guardada en historial local y en Supabase a las ${hora}.`, "ok");
      }
      return;
    } catch (err) {
      if (!silencioso) {
        setStatus(`Guardada en local OK, pero falló Supabase: ${err.message}`, "warn");
      }
      return;
    }
  }

  if (!silencioso) {
    const hora = new Date(payload.savedAt).toLocaleTimeString("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });
    setStatus(`Guardada en este dispositivo a las ${hora}.`, "ok");
  }
}

function restaurarBorradorLocal() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return;
    aplicarBorradorEnFormulario(data);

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
btnVerGuardadasEl?.addEventListener("click", abrirHistorialModal);
btnCloseSavedModalEl?.addEventListener("click", () => savedModalEl?.classList.add("hidden"));
btnRefreshSavedEl?.addEventListener("click", abrirHistorialModal);
savedSearchEl?.addEventListener("input", renderHistorialModal);

btnLimpiar.addEventListener("click", async () => {
  localStorage.removeItem(DRAFT_STORAGE);
  if (sb && currentCloudUser) {
    try {
      await sb
        .from("diligencias_borradores")
        .delete()
        .eq("user_id", currentCloudUser.id)
        .eq("sala", DILIGENCIAS_SALA);
    } catch (_) {}
  }
}, true);

btnAuthSignInEl?.addEventListener("click", async () => {
  if (!sb) {
    setAuthGateStatus("No se cargó el SDK de Supabase.", "error");
    return;
  }
  const email = (authEmailEl?.value || "").trim();
  const password = authPasswordEl?.value || "";
  if (!email || !password) {
    setAuthGateStatus("Introduce correo y contraseña.", "warn");
    return;
  }
  btnAuthSignInEl.disabled = true;
  setAuthGateStatus("Iniciando sesión…", "info");
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    aplicarEstadoAuth(data.user);
    await cargarBorradorDesdeSupabase();
    setAuthGateStatus("");
    setStatus("Sesión iniciada y borrador sincronizado con Supabase.", "ok");
  } catch (err) {
    setAuthGateStatus(err.message || "Error al iniciar sesión.", "error");
  } finally {
    btnAuthSignInEl.disabled = false;
  }
});

btnCloudSignOutEl?.addEventListener("click", async () => {
  await sb?.auth.signOut();
  aplicarEstadoAuth(null);
  if (authPasswordEl) authPasswordEl.value = "";
});

restaurarBorradorLocal();

(async () => {
  if (!sb) {
    aplicarEstadoAuth(null);
    setAuthGateStatus("No se cargó Supabase.", "error");
    return;
  }
  sb.auth.onAuthStateChange((_event, session) => {
    aplicarEstadoAuth(session?.user || null);
  });
  const { data, error } = await sb.auth.getSession();
  if (error) {
    aplicarEstadoAuth(null);
    setAuthGateStatus(error.message, "error");
    return;
  }
  aplicarEstadoAuth(data.session?.user || null);
  if (data.session?.user) {
    try {
      await cargarBorradorDesdeSupabase();
    } catch (_) {}
  }
})();
