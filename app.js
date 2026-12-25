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
  return "gemini-2.5-flash";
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
  "Homicidio / Asesinato (tentativa o consumado)",
  "Lesiones",
  "Maltrato en el ámbito familiar / Violencia de género",
  "Amenazas",
  "Coacciones",
  "Detención ilegal / Secuestro",
  "Agresión sexual",
  "Omisión del deber de socorro",
  "Allanamiento de morada",
  "Usurpación de inmueble",
  "Hurto",
  "Hurto multirreincidente / Delito leve de hurto",
  "Robo con fuerza en las cosas",
  "Robo con violencia o intimidación",
  "Robo y hurto de uso de vehículo",
  "Estafa",
  "Apropiación indebida",
  "Daños",
  "Defraudación de fluido eléctrico o análogas",
  "Contra la salud pública / Tráfico de drogas",
  "Contra la seguridad vial - Exceso de velocidad",
  "Contra la seguridad vial - Conducción bajo influencia de alcohol o drogas",
  "Contra la seguridad vial - Negativa a pruebas de alcoholemia/tóxicos",
  "Contra la seguridad vial - Conducción temeraria",
  "Contra la seguridad vial - Conducción sin permiso / pérdida de vigencia",
  "Falsedad documental",
  "Usurpación de estado civil",
  "Contra la Administración de Justicia / Quebrantamiento de condena",
  "Atentado a agente de la autoridad",
  "Resistencia o desobediencia grave a agente de la autoridad",
  "Desórdenes públicos",
  "Tenencia, tráfico o depósito de armas o explosivos",
  "Incendio / Riesgo de incendio",
  "Contra los recursos naturales y el medio ambiente",
  "Maltrato o abandono animal",
  "Prevención de seguridad ciudadana (LO 4/2015)"
];

const delitosListEl = document.getElementById("delitosList");
const delitosDropdownEl = document.getElementById("delitosDropdown");

function poblarDatalistDelitos() {
  if (!delitosListEl) return;
  delitosListEl.innerHTML = "";
  DELITOS_CATALOGO.forEach((delito) => {
    const opt = document.createElement("option");
    opt.value = delito;
    delitosListEl.appendChild(opt);
  });
}

function renderDelitosDropdown(filtro = "") {
  if (!delitosDropdownEl) return;
  const q = filtro.trim().toLowerCase();
  const coincidencias = q
    ? DELITOS_CATALOGO.filter((d) => d.toLowerCase().includes(q))
    : DELITOS_CATALOGO;

  delitosDropdownEl.innerHTML = "";
  if (!coincidencias.length) {
    delitosDropdownEl.classList.add("hidden");
    return;
  }

  coincidencias.slice(0, 12).forEach((delito) => {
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
  apiModelInput.value = localStorage.getItem(API_MODEL_STORAGE) || "";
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

function construirParrafosCabeceraDiligencia() {
  const fechaInicioObj = parsearFechaCreacionTexto(fechaCreacionEl.value);
  const fechaInicioStr = fechaInicioObj
    ? `${formatearFechaEnLetras(fechaInicioObj)} ${formatearHoraALas(fechaInicioObj)}`
    : (fechaCreacionEl.value || "[FECHA INICIO AUTO]");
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

  const p1 = `En Valencia, el ${fechaInicioStr}, en dependencias de la ${dependencia}, ${agentesTexto} por medio de la presente, HACEN CONSTAR:`;
  const p2 = `Que siendo ${horaServicioStr} del servicio del día ${fechaServicioStr} y mientras los agentes anteriormente nombrados realizaban servicio de patrulla con indicativo ${indicativosStr} desde la sala CISE comisionan a esta dotación policial en ${lugarStr}, informando de los hechos que a continuación se detallan.`;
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

  const filiacionesDetalle = personas.length
    ? personas
        .map((per, idx) => {
          const fil = formatearFiliacionTextoPlano(per);
          return `${idx + 1}. Condición: ${per.rol} | Filiación completa: ${fil}`;
        })
        .join("\n")
    : "Ninguna persona identificada.";

  const contexto = [
    `SIRE: ${numSireEl.value.trim() || "—"}`,
    `Tipo de delito / diligencia: ${tipoDelitoTexto}`,
    `Fecha actuación: ${formatearFechaActuacion(fechaActuacionEl.value)}`,
    `Lugar: ${lugarHechosEl.value.trim() || "—"}`,
    `Indicativos: ${obtenerIndicativosTexto()}`,
    `Agentes (NIP/NIF): ${obtenerNipsTexto()}`,
    `Nº personas identificadas: ${personas.length}`,
    `Personas identificadas (integrar OBLIGATORIAMENTE en el relato cuando se mencionen o identifiquen):\n${filiacionesDetalle}`,
    `Nº vehículos: ${vehiculos.length}`,
    vehiculos.length
      ? "Vehículos:\n" +
        vehiculos
          .map((v) => `- Matrícula: ${v.matricula || "—"} | ${v.marca || ""} ${v.modelo || ""} | Color: ${v.color || "—"} | Obs: ${v.obs || "—"}`)
          .join("\n")
      : "Vehículos: ninguno",
    `Efectos: ${efectosIntervenidosEl.value.trim() || "—"}`,
    `Normativa: ${normativaRefEl.value.trim() || "—"}`,
  ].join("\n");

  const { p1, p2 } = construirParrafosCabeceraDiligencia();
  const prompt =
    "Redacta una diligencia a prevención de Policía Local de Valencia. " +
    "OBLIGATORIO: Comienza EXACTAMENTE con estos dos párrafos literales:\n" +
    p1 + "\n\n" + p2 + "\n\n" +
    "A continuación, desarrolla el relato objetivo a partir del dictado de la intervención y los datos estructurados. " +
    "Reglas OBLIGATORIAS:\n" +
    "1) Respeta estrictamente los hechos dictados y no inventes datos; usa '[NO CONSTA]' si falta información.\n" +
    "2) Cada vez que el dictado mencione a una persona, quién dice ser, requirente, testigo, identificado o implicado, INCORPORA DENTRO DE LA MINUTA su condición y su filiación completa tal como figura en 'Personas identificadas' (nombre, documento, fecha de nacimiento en letras, domicilio, teléfono y observaciones si constan, omitiendo solo los datos vacíos). No dejes la filiación fuera del relato.\n" +
    "3) Tercera persona impersonal y orden sintáctico claro.\n" +
    "4) No añadas firmas al final (se añaden automáticamente con los NIP). Sin saludos ni comentarios.\n\n" +
    "Datos estructurados:\n" + contexto +
    "\n\nDictado de la intervención:\n" + dictado;

  try {
    const proveedorActivo = resolverProveedorActivo(apiKey);
    const txt = await llamarProveedorTexto(prompt);
    if (!txt) throw new Error("Respuesta vacía de la IA.");
    minutaFinalEl.value = txt.trim();
    setStatus(`Minuta redactada con ${nombreProveedor(proveedorActivo)}. Revísala antes de exportar.`, "ok");
  } catch (err) {
    setStatus(`Error: ${err.message}`, "error");
  } finally {
    btnGenerarIA.disabled = false;
  }
});

// Exportar Word (.docx) en Times New Roman 12

async function cargarLogoComisariaBytes() {
  try {
    const res = await fetch("logo_comisaria.png");
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch (_) {
    return null;
  }
}

btnExportWord.addEventListener("click", async () => {
  const { Document, Packer, Paragraph, TextRun, AlignmentType, Footer, Header, ImageRun, Table, TableRow, TableCell, WidthType, BorderStyle, TableLayout } = window.docx;
  const font = "Times New Roman";
  const size = 24;

  const p = (texto, opts = {}) =>
    new Paragraph({
      alignment: opts.alignment || AlignmentType.JUSTIFIED,
      spacing: { after: 150, line: 276 },
      children: [new TextRun({ text: texto, font, size, bold: !!opts.bold })],
    });

  const sireTexto = `SIRE: ${numSireEl.value.trim() || "—"}`;
  const logoBytes = await cargarLogoComisariaBytes();

  // Ancho util A4 con margenes de 1134 twips (~2 cm): 11906 - 2268 = 9638 twips
  const usableWidthDxa = 9638;
  const leftWidthDxa = 4600;
  const rightWidthDxa = usableWidthDxa - leftWidthDxa;
  const noBorder = { style: BorderStyle.NONE, size: 0, color: "auto" };
  const cellBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

  const leftCellChildren = logoBytes
    ? [
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 0, after: 0, line: 240 },
          children: [
            new ImageRun({
              data: logoBytes,
              transformation: { width: 185, height: 54 },
            }),
          ],
        }),
      ]
    : [new Paragraph({ spacing: { before: 0, after: 0 }, text: "" })];

  const headerDoc = new Header({
    children: [
      new Table({
        width: { size: usableWidthDxa, type: WidthType.DXA },
        layout: TableLayout.FIXED,
        columnWidths: [leftWidthDxa, rightWidthDxa],
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        borders: {
          top: noBorder,
          bottom: noBorder,
          left: noBorder,
          right: noBorder,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
        },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: leftWidthDxa, type: WidthType.DXA },
                borders: cellBorders,
                verticalAlign: "center",
                margins: { top: 0, bottom: 0, left: 0, right: 0 },
                children: leftCellChildren,
              }),
              new TableCell({
                width: { size: rightWidthDxa, type: WidthType.DXA },
                borders: cellBorders,
                verticalAlign: "center",
                margins: { top: 0, bottom: 0, left: 0, right: 0 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    keepLines: true,
                    spacing: { before: 0, after: 0, line: 240 },
                    children: [new TextRun({ text: sireTexto, font, size, bold: true })],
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
  const prompt =
    "Redacta una diligencia a prevención de Policía Local de Valencia. " +
    "OBLIGATORIO: Comienza EXACTAMENTE con estos dos párrafos literales:\n" +
    p1 + "\n\n" + p2 + "\n\n" +
    "A continuación, desarrolla el relato objetivo a partir del dictado de la intervención y los datos estructurados. " +
    "Reglas OBLIGATORIAS:\n" +
    "1) Respeta estrictamente los hechos dictados y no inventes datos; usa '[NO CONSTA]' si falta información.\n" +
    "2) Cada vez que el dictado mencione a una persona, quién dice ser, requirente, testigo, identificado o implicado, INCORPORA DENTRO DE LA MINUTA su condición y su filiación completa tal como figura en 'Personas identificadas' (nombre, documento, fecha de nacimiento en letras, domicilio, teléfono y observaciones si constan, omitiendo solo los datos vacíos). No dejes la filiación fuera del relato.\n" +
    "3) Tercera persona impersonal y orden sintáctico claro.\n" +
    "4) No añadas firmas al final (se añaden automáticamente con los NIP). Sin saludos ni comentarios.\n\n" +
    "Datos estructurados:\n" + contexto +
    "\n\nDictado de la intervención:\n" + dictado;

  try {
    const proveedorActivo = resolverProveedorActivo(apiKey);
    const txt = await llamarProveedorTexto(prompt);
    if (!txt) throw new Error("Respuesta vacía de la IA.");
    minutaFinalEl.value = txt.trim();
    setStatus(`Minuta redactada con ${nombreProveedor(proveedorActivo)}. Revísala antes de exportar.`, "ok");
  } catch (err) {
    setStatus(`Error: ${err.message}`, "error");
  } finally {
    btnGenerarIA.disabled = false;
  }
});

// Exportar Word (.docx) en Times New Roman 12

async function cargarLogoComisariaBytes() {
  try {
    const res = await fetch("logo_comisaria.png");
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch (_) {
    return null;
  }
}

btnExportWord.addEventListener("click", async () => {
  const { Document, Packer, Paragraph, TextRun, AlignmentType, Footer, Header, ImageRun, Table, TableRow, TableCell, WidthType, BorderStyle, TableLayout } = window.docx;
  const font = "Times New Roman";
  const size = 24;

  const p = (texto, opts = {}) =>
    new Paragraph({
      alignment: opts.alignment || AlignmentType.JUSTIFIED,
      spacing: { after: 150, line: 276 },
      children: [new TextRun({ text: texto, font, size, bold: !!opts.bold })],
    });

  const sireTexto = `SIRE: ${numSireEl.value.trim() || "—"}`;
  const logoBytes = await cargarLogoComisariaBytes();

  // Ancho util A4 con margenes de 1134 twips (~2 cm): 11906 - 2268 = 9638 twips
  const usableWidthDxa = 9638;
  const leftWidthDxa = 5200;
  const rightWidthDxa = usableWidthDxa - leftWidthDxa;
  const noBorder = { style: BorderStyle.NONE, size: 0, color: "auto" };
  const cellBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

  const leftCellChildren = logoBytes
    ? [
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 0, after: 0, line: 240 },
          children: [
            new ImageRun({
              data: logoBytes,
              transformation: { width: 195, height: 57 },
            }),
          ],
        }),
      ]
    : [new Paragraph({ spacing: { before: 0, after: 0 }, text: "" })];

  const headerDoc = new Header({
    children: [
      new Table({
        width: { size: usableWidthDxa, type: WidthType.DXA },
        layout: TableLayout.FIXED,
        columnWidths: [leftWidthDxa, rightWidthDxa],
        borders: {
          top: noBorder,
          bottom: noBorder,
          left: noBorder,
          right: noBorder,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
        },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: leftWidthDxa, type: WidthType.DXA },
                borders: cellBorders,
                verticalAlign: "center",
                margins: { top: 0, bottom: 0, left: 0, right: 120 },
                children: leftCellChildren,
              }),
              new TableCell({
                width: { size: rightWidthDxa, type: WidthType.DXA },
                borders: cellBorders,
                verticalAlign: "center",
                margins: { top: 0, bottom: 0, left: 120, right: 0 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    keepLines: true,
                    spacing: { before: 0, after: 0, line: 240 },
                    children: [new TextRun({ text: sireTexto, font, size, bold: true })],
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
  const prompt =
    "Redacta una diligencia a prevención de Policía Local de Valencia. " +
    "OBLIGATORIO: Comienza EXACTAMENTE con estos dos párrafos literales:\n" +
    p1 + "\n\n" + p2 + "\n\n" +
    "A continuación, desarrolla el relato objetivo a partir del dictado de la intervención y los datos estructurados. " +
    "Reglas OBLIGATORIAS:\n" +
    "1) Respeta estrictamente los hechos dictados y no inventes datos; usa '[NO CONSTA]' si falta información.\n" +
    "2) Cada vez que el dictado mencione a una persona, quién dice ser, requirente, testigo, identificado o implicado, INCORPORA DENTRO DE LA MINUTA su condición y su filiación completa tal como figura en 'Personas identificadas' (nombre, documento, fecha de nacimiento en letras, domicilio, teléfono y observaciones si constan, omitiendo solo los datos vacíos). No dejes la filiación fuera del relato.\n" +
    "3) Tercera persona impersonal y orden sintáctico claro.\n" +
    "4) No añadas firmas al final (se añaden automáticamente con los NIP). Sin saludos ni comentarios.\n\n" +
    "Datos estructurados:\n" + contexto +
    "\n\nDictado de la intervención:\n" + dictado;

  try {
    const proveedorActivo = resolverProveedorActivo(apiKey);
    const txt = await llamarProveedorTexto(prompt);
    if (!txt) throw new Error("Respuesta vacía de la IA.");
    minutaFinalEl.value = txt.trim();
    setStatus(`Minuta redactada con ${nombreProveedor(proveedorActivo)}. Revísala antes de exportar.`, "ok");
  } catch (err) {
    setStatus(`Error: ${err.message}`, "error");
  } finally {
    btnGenerarIA.disabled = false;
  }
});

// Exportar Word (.docx) en Times New Roman 12

async function cargarLogoComisariaBytes() {
  try {
    const res = await fetch("logo_comisaria.png");
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch (_) {
    return null;
  }
}

btnExportWord.addEventListener("click", async () => {
  const { Document, Packer, Paragraph, TextRun, AlignmentType, Footer, Header, ImageRun, Table, TableRow, TableCell, WidthType, BorderStyle, TableLayout } = window.docx;
  const font = "Times New Roman";
  const size = 24;

  const p = (texto, opts = {}) =>
    new Paragraph({
      alignment: opts.alignment || AlignmentType.JUSTIFIED,
      spacing: { after: 150, line: 276 },
      children: [new TextRun({ text: texto, font, size, bold: !!opts.bold })],
    });

  const sireTexto = `SIRE: ${numSireEl.value.trim() || "—"}`;
  const logoBytes = await cargarLogoComisariaBytes();

  // Ancho util de pagina con margenes de 1440 twips (1 pulgada): 11906 - 2880 = 9026 twips
  const usableWidthDxa = 9026;
  const leftWidthDxa = 5400;
  const rightWidthDxa = usableWidthDxa - leftWidthDxa;
  const noBorder = { style: BorderStyle.NONE, size: 0, color: "auto" };
  const cellBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

  const leftCellChildren = logoBytes
    ? [
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 0, after: 0, line: 240 },
          children: [
            new ImageRun({
              data: logoBytes,
              transformation: { width: 205, height: 60 },
            }),
          ],
        }),
      ]
    : [new Paragraph({ spacing: { before: 0, after: 0 }, text: "" })];

  const headerDoc = new Header({
    children: [
      new Table({
        width: { size: usableWidthDxa, type: WidthType.DXA },
        columnWidths: [leftWidthDxa, rightWidthDxa],
        borders: {
          top: noBorder,
          bottom: noBorder,
          left: noBorder,
          right: noBorder,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
        },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: leftWidthDxa, type: WidthType.DXA },
                borders: cellBorders,
                verticalAlign: "center",
                margins: { top: 0, bottom: 0, left: 0, right: 80 },
                children: leftCellChildren,
              }),
              new TableCell({
                width: { size: rightWidthDxa, type: WidthType.DXA },
                borders: cellBorders,
                verticalAlign: "center",
                margins: { top: 0, bottom: 0, left: 80, right: 0 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { before: 0, after: 0, line: 240 },
                    children: [new TextRun({ text: sireTexto, font, size, bold: true })],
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
    p(
      `DILIGENCIAS A PREVENCIÓN POR ${delitoMayus}.`,
      { bold: true, alignment: AlignmentType.LEFT }
    ),
    p(p1),
    p(p2),
  ];

  if (personas.length) {
    children.push(p("PERSONAS IDENTIFICADAS / IMPLICADAS:", { bold: true, alignment: AlignmentType.LEFT }));
    personas.forEach((per) => {
      children.push(p(formatearFiliacionTextoPlano(per)));
    });
  }

  if (vehiculos.length) {
    children.push(p("VEHÍCULOS IMPLICADOS:", { bold: true, alignment: AlignmentType.LEFT }));
    vehiculos.forEach((veh) => {
      children.push(
        p(`- Matrícula: ${veh.matricula || "—"} | ${veh.marca || ""} ${veh.modelo || ""} | Color: ${veh.color || "—"} | Obs: ${veh.obs || "—"}`, {
          alignment: AlignmentType.LEFT,
        })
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

  (minutaFinalEl.value || "").split("\n").forEach((linea) => {
    const t = linea.trim();
    if (t && t !== p1.trim() && t !== p2.trim()) children.push(p(t));
  });

  if (nips.length) {
    children.push(p("", { alignment: AlignmentType.LEFT }));
    const firmasLinea = nips.map((nip) => `AGENTE ${nip.replace(/^NIP\s*/i, "").trim()}`).join("          ");
    children.push(p(firmasLinea, { bold: true, alignment: AlignmentType.CENTER }));
  }

  const textoPie = (piePaginaDestinoEl?.value || "").trim() || "A/A COMISARIA POLICIA NACIONAL MARITIMO (Valencia)";

  const footerDoc = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0, line: 240 },
        children: [new TextRun({ text: textoPie, font, size: 20, bold: true })],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1134,
              right: 1134,
              bottom: 1134,
              left: 1134,
              header: 360,
              footer: 280,
            },
          },
        },
        headers: {
          default: headerDoc,
          first: headerDoc,
        },
        children,
        footers: {
          default: footerDoc,
          first: footerDoc,
        },
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `diligencia_prevencion_${new Date().toISOString().slice(0, 10)}.docx`;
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
  const lines = [p1, "", p2, ""];

  const dictado = (dictadoIntervencionEl.value || "").trim();
  if (dictado) {
    lines.push(dictado, "");
  }

  if (personas.length) {
    lines.push("Personas identificadas:");
    personas.forEach((per) => {
      lines.push(`- ${per.rol}: ${formatearFiliacionTextoPlano(per)}`);
    });
    lines.push("");
  }

  if (vehiculos.length) {
    lines.push("Vehículos implicados:");
    vehiculos.forEach((veh) => {
      lines.push(`- ${veh.matricula || "SIN PLACA"}: ${veh.marca || ""} ${veh.modelo || ""} (${veh.color || "—"}) ${veh.obs || ""}`.trim());
    });
    lines.push("");
  }

  if ((efectosIntervenidosEl.value || "").trim()) {
    lines.push(`Efectos intervenidos: ${efectosIntervenidosEl.value.trim()}`);
  }
  if ((normativaRefEl.value || "").trim()) {
    lines.push(`Normativa de referencia: ${normativaRefEl.value.trim()}`);
  }

  return lines.join("\n").trim();
}

if (btnGenerarLocalEl) {
  btnGenerarLocalEl.addEventListener("click", () => {
    const draft = construirBorradorLocalMinuta();
    minutaFinalEl.value = draft;
    setStatus("Borrador local generado (0 € · sin API Key). Revísalo y exporta a Word.", "ok");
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
