'use strict';
/* Trabajos para ti: lee data/avisos.json (lo escribe papa/buscador/buscar.py desde GitHub Actions). */
const REPO = 'cruzalejandro1221-lang/cruzalejandro1221-lang.github.io', FLUJO = 'radar-papa.yml';
const TURNOS = [[6, 40], [9, 40], [12, 40], [15, 40], [18, 40], [21, 40]]; // hora de Lima
const SITIOS = ['bumeran.com.pe', 'computrabajo.com', 'linkedin.com', 'empleosmineria.pe', 'convocatoriasdetrabajo.com', 'laborum.pe', 'indeed.com'];
const CATS = { comunidad: ['Rc', 'Relaciones comunitarias'], predios: ['Pt', 'Predios y tierras'], campamento: ['Cp', 'Campamento y obra'], logistica: ['Lg', 'Logística'], mineral: ['Mi', 'Compra de mineral'] };
const BOLSA = { empleosmineria: 'EmpleosMinería', bumeran: 'Bumeran', computrabajo: 'Computrabajo', linkedin: 'LinkedIn', estado: 'Convocatorias del Estado' };
const TIPO = { honorarios: 'Honorarios o locación', proyecto: 'Por proyecto o temporal', estado: 'Contrato CAS (Estado)', planilla: 'Planilla' };
const EST = { flexible: 'Acepta técnico o egresado', titulo: 'Pide título o bachiller' };

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio o modo privado */ } },
};
const VACIO = { cat: '', q: '', reg: '', tipo: '', est: '', dias: '', src: '', orden: 'fit', min: false, noq: false };
const S = { doc: null, tab: 'avisos', f: { ...VACIO, ...LS.get('papa:filtros', {}) }, mios: LS.get('papa:mios', {}), abierto: innerWidth >= 980, n: 20 };
const visita = LS.get('papa:visita', null);
LS.set('papa:visita', new Date().toISOString());

const I = {
  lupa: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
  sale: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  candado: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
};

/* ---------- fechas (siempre hora de Lima) ---------- */
const enLima = (d, o) => new Date(d).toLocaleString('es-PE', { timeZone: 'America/Lima', ...o });
const dia = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
const difDias = (a, b) => Math.round((Date.parse(dia(a)) - Date.parse(dia(b))) / 864e5);
const hora = (d) => enLima(d, { hour: 'numeric', minute: '2-digit', hour12: true });
function cuando(d) {
  const n = difDias(Date.now(), d);
  return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`;
}
function proxima() {
  const [h, m] = enLima(Date.now(), { hour: '2-digit', minute: '2-digit', hour12: false }).split(':').map(Number);
  const t = TURNOS.find(([a, b]) => a * 60 + b > (h % 24) * 60 + m) || TURNOS[0];
  return `${t[0] % 12 || 12}:${t[1]} ${t[0] < 12 ? 'a. m.' : 'p. m.'}`;
}
const faltan = (j) => (j.until ? Math.round((Date.parse(j.until) - Date.parse(dia(Date.now()))) / 864e5) : null);

/* ---------- textos ---------- */
const CHICAS = new Set('de del la las el los y e o en para con a por al'.split(' '));
function bonito(t, nombre) {
  t = String(t || '').trim();
  const letras = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '');
  if (!letras || letras !== letras.toUpperCase() || letras.length < 5) return t;
  const b = t.toLowerCase();
  if (!nombre) return b.charAt(0).toUpperCase() + b.slice(1).replace(/\bu\.m\./g, 'U.M.');
  return b.split(' ').map((w, i) => (/^(sa|sac|saa|srl|eirl|jrc|s\.a\.?c?\.?|s\.r\.l\.?)$/.test(w) ? w.toUpperCase() : i && CHICAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}
function enlace(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && SITIOS.some((d) => x.hostname === d || x.hostname.endsWith('.' + d)) ? x : null;
  } catch { return null; }
}
let tToast;
function toast(t, ms = 5000) {
  const el = $('#toast'); el.textContent = t; el.classList.add('on');
  clearTimeout(tToast); tToast = setTimeout(() => el.classList.remove('on'), ms);
}

/* ---------- datos ---------- */
const vigente = (j) => enlace(j.url) && (faltan(j) === null || faltan(j) >= 0);
const lista = () => (S.doc ? S.doc.jobs.filter(vigente) : []);
async function traer() {
  const r = await fetch('data/avisos.json?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
function poner(doc) { S.doc = doc; LS.set('papa:doc', doc); estado(); }
function estado(txt) {
  if (txt) { $('#estado').textContent = txt; return; }
  if (!S.doc) return;
  const n = lista().length;
  $('#estado').textContent = `${n} ${n === 1 ? 'aviso activo' : 'avisos activos'}. Última búsqueda: ${cuando(S.doc.updated)}, ${hora(S.doc.updated)}`;
}

/* ---------- botón Actualizar ---------- */
const llave = () => LS.get('radar:gh', '');
async function api(ruta, op = {}) {
  const r = await fetch('https://api.github.com/repos/' + REPO + ruta, {
    cache: 'no-store', method: op.method || 'GET', body: op.body ? JSON.stringify(op.body) : undefined,
    headers: { Authorization: 'Bearer ' + llave(), Accept: op.crudo ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
  });
  if (!r.ok) throw Object.assign(new Error('GitHub ' + r.status), { status: r.status });
  return r.status === 204 ? null : r.json();
}
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function actualizar() {
  const b = $('#actualizar');
  if (b.getAttribute('aria-busy') === 'true') return;
  b.setAttribute('aria-busy', 'true'); $('span', b).textContent = 'Buscando…';
  const antes = new Set(lista().map((j) => j.id)), fecha = S.doc && S.doc.updated;
  try {
    let doc = await traer();
    if (llave()) {
      try {
        await api(`/actions/workflows/${FLUJO}/dispatches`, { method: 'POST', body: { ref: 'main' } });
        estado('Buscando en todas las bolsas. Tarda unos 5 a 10 minutos; puedes seguir usando la app.');
        for (let i = 0; i < 60; i++) {
          await espera(15000);
          const nuevo = await api('/contents/papa/data/avisos.json?ref=main', { crudo: true }).catch(() => null);
          if (nuevo && nuevo.updated > doc.updated) { doc = nuevo; break; }
        }
      } catch (e) { toast(e.status === 401 ? 'La llave de GitHub venció. Te muestro la última lista guardada.' : 'No se pudo pedir una búsqueda nueva. Te muestro la última lista guardada.'); await espera(2500); }
    }
    poner(doc); pintar();
    const nuevos = lista().filter((j) => !antes.has(j.id)).length;
    toast(nuevos && fecha ? `${nuevos} ${nuevos === 1 ? 'aviso nuevo' : 'avisos nuevos'}.` : `Ya tienes lo último. La próxima búsqueda automática es a las ${proxima()}`);
  } catch {
    toast('No hay conexión. Revisa el internet y vuelve a tocar Actualizar.'); estado();
  } finally { b.removeAttribute('aria-busy'); $('span', b).textContent = 'Actualizar'; }
}

/* ---------- filtros ---------- */
function pasa(j, salvo) {
  const f = S.f;
  if ((S.mios[j.id] || {}).s === 'no') return false;
  if (salvo !== 'cat' && f.cat && j.cat !== f.cat) return false;
  if (salvo !== 'reg' && f.reg && (f.reg === '?' ? j.reg : j.reg !== f.reg)) return false;
  if (f.tipo && (f.tipo === '?' ? j.tipos.length : !j.tipos.includes(f.tipo))) return false;
  if (f.est === 'flexible' && j.est !== 'flexible') return false;
  if (f.est === 'sin' && j.est === 'titulo') return false;
  if (f.src && j.src !== f.src) return false;
  if (f.dias && difDias(Date.now(), j.date || j.first) > +f.dias) return false;
  if (f.min && !j.min) return false;
  if (f.noq && j.ojo.includes('quechua')) return false;
  if (f.q) {
    const t = norm([j.title, j.company, j.loc, j.reg, CATS[j.cat][1], j.sum].join(' '));
    if (!norm(f.q).split(/\s+/).filter(Boolean).every((w) => t.includes(w))) return false;
  }
  return true;
}
function filtrados() {
  const r = lista().filter((j) => pasa(j));
  if (S.f.orden === 'fecha') r.sort((a, b) => (b.date || b.first).localeCompare(a.date || a.first));
  else if (S.f.orden === 'cierre') r.sort((a, b) => (a.until || '9').localeCompare(b.until || '9'));
  else r.sort((a, b) => b.fit - a.fit);
  return r;
}
const cuantos = () => ['reg', 'tipo', 'est', 'dias', 'src', 'min', 'noq'].filter((k) => S.f[k]).length;
const opts = (xs, v) => xs.map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('');

function lado() {
  const todos = lista(), porCat = {}, porReg = {};
  todos.filter((j) => pasa(j, 'cat')).forEach((j) => { porCat[j.cat] = (porCat[j.cat] || 0) + 1; });
  todos.filter((j) => pasa(j, 'reg')).forEach((j) => { porReg[j.reg || '?'] = (porReg[j.reg || '?'] || 0) + 1; });
  if (S.f.reg && !porReg[S.f.reg]) porReg[S.f.reg] = 0;
  const regs = Object.keys(porReg).filter((r) => r !== '?').sort((a, b) => a.localeCompare(b, 'es')).map((r) => [r, `${r} (${porReg[r]})`]);
  if (porReg['?']) regs.push(['?', `No dice el lugar (${porReg['?']})`]);
  const total = Object.values(porCat).reduce((a, b) => a + b, 0);
  const boton = (k, sig, nom, n) => `<button type="button" data-cat="${k}" aria-pressed="${S.f.cat === k}"><span class="sigla ${k}" aria-hidden="true">${sig}</span><span>${nom}</span><span class="n">${n}</span></button>`;
  const f = S.f, c = cuantos();
  return `<div class="leyenda" role="group" aria-label="Tipo de puesto">${boton('', 'Td', 'Todos', total)}${Object.entries(CATS).map(([k, [s, n]]) => boton(k, s, n, porCat[k] || 0)).join('')}</div>
  <div class="busca">${I.lupa}<label class="solo-lector" for="q">Buscar en los avisos</label><input id="q" type="search" placeholder="Busca empresa, puesto o lugar" autocomplete="off" value="${esc(f.q)}"></div>
  <details class="filtros"${S.abierto ? ' open' : ''}><summary>${c ? `Filtros (${c} activo${c > 1 ? 's' : ''})` : 'Filtros'}</summary><div class="campos">
    <label>Región<select data-f="reg">${opts([['', 'Todo el Perú'], ...regs], f.reg)}</select></label>
    <label>Forma de contrato<select data-f="tipo">${opts([['', 'Cualquiera'], ...Object.entries(TIPO), ['?', 'El aviso no lo dice']], f.tipo)}</select></label>
    <label>Estudios<select data-f="est">${opts([['', 'Todos'], ['sin', 'Sin exigir título'], ['flexible', 'Acepta técnico o egresado']], f.est)}</select></label>
    <label>Desde cuándo<select data-f="dias">${opts([['', 'Cualquier fecha'], ['1', 'Desde ayer'], ['3', 'Últimos 3 días'], ['7', 'Última semana'], ['15', 'Últimos 15 días']], f.dias)}</select></label>
    <label>Bolsa de trabajo<select data-f="src">${opts([['', 'Todas'], ...Object.entries(BOLSA)], f.src)}</select></label>
    <label>Ordenar por<select data-f="orden">${opts([['fit', 'Más convenientes'], ['fecha', 'Más recientes'], ['cierre', 'Cierran primero']], f.orden)}</select></label>
    <label class="chk"><input type="checkbox" data-f="min"${f.min ? ' checked' : ''}>Solo minería</label>
    <label class="chk"><input type="checkbox" data-f="noq"${f.noq ? ' checked' : ''}>Ocultar si exige quechua</label>
  </div></details>`;
}

/* ---------- tarjeta de un aviso ---------- */
function tarjeta(j, guardado) {
  const x = enlace(j.url), m = S.mios[j.id] || {}, f = faltan(j), activo = !guardado || lista().some((k) => k.id === j.id);
  const [sig, cat] = CATS[j.cat] || ['', ''];
  const marcas = [];
  if (!guardado && visita && j.first > visita) marcas.push(['top', 'Nuevo']);
  if (j.fit >= 58 && !j.ojo.includes('confirmar')) marcas.push(['top', j.est === 'titulo' ? 'Calza con tu experiencia' : j.fit >= 74 ? 'Muy bueno para ti' : 'Bueno para ti']);
  if (j.pay) marcas.push(['plata', j.pay]);
  j.tipos.forEach((t) => marcas.push(['', TIPO[t]]));
  if (j.est) marcas.push([j.est === 'titulo' ? 'ojo' : 'top', EST[j.est]]);
  if (j.ojo.includes('confirmar')) marcas.push(['ojo', 'Confirma con la empresa']);
  if (j.ojo.includes('ingeniero')) marcas.push(['ojo', 'Pide ingeniero']);
  if (j.ojo.includes('quechua')) marcas.push(['ojo', 'Exige quechua']);
  if (j.ojo.includes('quechua_plus')) marcas.push(['', 'Valora el quechua']);
  if (j.ojo.includes('brevete')) marcas.push(['', 'Menciona brevete']);
  const cierre = f === null ? '' : f < 0 ? 'El plazo ya cerró' : f === 0 ? 'Cierra hoy' : f === 1 ? 'Cierra mañana' : `Postula hasta el ${new Date(j.until + 'T12:00:00Z').toLocaleDateString('es-PE', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`;
  const host = x ? x.hostname.replace(/^www\./, '') : '';
  const revisado = difDias(Date.now(), j.check) <= 0 ? `Visto activo hoy a las ${hora(j.check)}` : `Sin revisar hoy; estaba activo ${cuando(j.check)}`;
  const b = (s, t) => `<button type="button" data-marca="${s}" data-id="${esc(j.id)}" aria-pressed="${m.s === s}">${t}</button>`;
  return `<article class="hoja"><div class="sigla ${j.cat}" title="${esc(cat)}" aria-hidden="true">${sig}</div><div class="cuerpo">
    <h3>${esc(bonito(j.title))}</h3>
    <p class="emp">${esc(bonito(j.company, true))}</p>
    <p class="datos"><span>${esc(bonito(j.loc, true) || 'Lugar no indicado')}</span><span>${j.date ? 'Publicado ' + cuando(j.date) : 'Encontrado ' + cuando(j.first)}</span>${cierre ? `<span${f <= 3 ? ' class="urge"' : ''}>${cierre}</span>` : ''}</p>
    ${marcas.length ? `<ul class="marcas">${marcas.map(([c, t]) => `<li${c ? ` class="${c}"` : ''}>${esc(t)}</li>`).join('')}</ul>` : ''}
    ${j.ojo.includes('confirmar') ? '<p class="duda">Este aviso usa un texto genérico que se repite con varias empresas. Antes de mandar tus datos, confirma el puesto en la web de la empresa o por teléfono.</p>' : ''}
    <details class="mas"><summary>Leer resumen</summary>${j.why.length ? `<h4>Por qué te conviene</h4><ul>${j.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}${j.sum ? `<h4>Qué dice el aviso</h4><p>${esc(j.sum)}</p>` : ''}</details>
    ${m.s === 'postulado' ? `<p class="seg">Marcaste que postulaste ${cuando(m.t)}.</p>` : ''}
    ${activo && x ? `<a class="ir" href="${esc(x.href)}" target="_blank" rel="noopener noreferrer">Ver aviso y postular ${I.sale}</a>
    <p class="seg">${I.candado}<span>Se abre en ${esc(host)}, página segura. ${revisado}</span></p>` : '<p class="seg">Este aviso ya no aparece activo en su bolsa.</p>'}
    <div class="acc">${b('guardado', m.s === 'guardado' ? 'Guardado' : 'Guardar')}${b('postulado', 'Ya postulé')}${guardado ? `<button type="button" data-marca="" data-id="${esc(j.id)}">Quitar</button>` : b('no', 'No me sirve')}</div>
  </div></article>`;
}

/* ---------- pantallas ---------- */
function pAvisos() {
  return `<div class="dos"><section class="lado" id="lado">${lado()}</section><section id="lista">${pLista()}</section></div>`;
}
function pLista() {
  if (!S.doc) return '<div class="vacio"><h2>Cargando avisos</h2><p>Si demora, toca Actualizar.</p></div>';
  const r = filtrados(), hay = cuantos() || S.f.q || S.f.cat, ocultos = Object.values(S.mios).filter((m) => m.s === 'no').length;
  const cab = `<div class="cuenta"><strong>${r.length} ${r.length === 1 ? 'aviso' : 'avisos'}</strong>${hay ? '<button type="button" class="enlace" data-limpiar>Quitar filtros</button>' : ''}</div>`;
  if (!r.length) return cab + `<div class="vacio"><h2>No hay avisos con esos filtros</h2><p>Quita algún filtro, o busca directamente en las otras bolsas.</p><button type="button" class="sec" data-limpiar>Quitar filtros</button> <button type="button" class="sec" data-tab="mas">Ver más sitios</button></div>`;
  return cab + r.slice(0, S.n).map((j) => tarjeta(j)).join('') + (r.length > S.n ? `<button type="button" class="sec" style="width:100%" data-vermas>Ver ${Math.min(20, r.length - S.n)} avisos más</button>` : '') + (ocultos ? `<p style="margin-top:16px"><button type="button" class="enlace" data-mostrar>Volver a mostrar los ${ocultos} que ocultaste</button></p>` : '');
}
function pMios() {
  const de = (s) => Object.values(S.mios).filter((m) => m.s === s).sort((a, b) => b.t.localeCompare(a.t)).map((m) => tarjeta(lista().find((j) => j.id === m.j.id) || m.j, true)).join('');
  const g = de('guardado'), p = de('postulado');
  if (!g && !p) return '<div class="vacio"><h2>Todavía no guardas ningún aviso</h2><p>En cada aviso toca Guardar para verlo después, o Ya postulé para llevar la cuenta. Se guardan solo en este equipo.</p><button type="button" class="sec" data-tab="avisos">Ver avisos</button></div>';
  return `${g ? `<h2 class="tit">Guardados</h2><p>Avisos que quieres revisar o a los que te falta postular.</p>${g}` : ''}${p ? `<h2 class="tit">Ya postulé</h2><p>Si en 7 a 10 días no responden, vale la pena escribir o llamar.</p>${p}` : ''}`;
}
/* [categoría, puesto, por qué calza con el CV, ojo, palabras para buscar en la app, para otras bolsas] */
const PUESTOS = [
  ['comunidad', 'Supervisor o coordinador de relaciones comunitarias', 'Es lo que has hecho desde 2008: convenios, asambleas, trato con dirigentes y programas sociales.', 'Muchas mineras grandes piden bachiller o título. Las contratistas y las exploradoras suelen ser más flexibles.', '', 'relaciones comunitarias'],
  ['comunidad', 'Relacionista comunitario de campo', 'Conoces el trabajo de campo en exploración y ya trataste con comunidades de 10 regiones.', 'Suele ser por turnos, como 14 días de trabajo y 7 de descanso.', 'relacionista', 'relacionista comunitario'],
  ['comunidad', 'Negociador de convenios y permisos, por honorarios', 'Una exploradora puede necesitarte solo 3 o 6 meses para conseguir el permiso. Llevaste ese proceso completo varias veces.', 'Pide contrato de locación escrito, con pagos por avance y viáticos aparte.', '', 'negociador permisos comunidades', 'honorarios'],
  ['comunidad', 'Gestor o monitor social en obras', 'Carreteras, líneas eléctricas y gasoductos también necesitan acuerdos con comunidades.', 'Los contratos duran lo que dura la obra.', 'social', 'gestor social'],
  ['comunidad', 'Facilitador de talleres y consulta previa', 'Coordinaste talleres participativos y acompañaste procesos de consulta previa.', 'Lo contratan consultoras ambientales, casi siempre por honorarios y por proyecto.', 'taller', 'especialista social estudio de impacto ambiental'],
  ['predios', 'Gestor de predios y servidumbres', 'Se parece mucho a lo tuyo: conversar con dueños y comunidades para lograr el acceso al terreno.', 'Algunos avisos piden saber de registros públicos.', '', 'gestor predial'],
  ['campamento', 'Administrador de campamento', 'Ya administraste un campamento: personal, compras, transporte, agua y alimentación.', 'También lo buscan empresas de alimentación y hotelería minera.', 'campamento', 'administrador de campamento'],
  ['logistica', 'Coordinador logístico de exploración', 'Armas y desarmas campamentos, contratas transporte y compras a proveedores locales.', 'En empresas grandes pueden pedir manejo de SAP o Excel.', '', 'coordinador logistico mineria'],
  ['mineral', 'Acopio o compra de mineral', 'Cerraste acuerdos con mineros artesanales de Pataz para abastecer una planta.', 'Trabaja solo con empresas formales, que compren a mineros con papeles en regla.', '', 'acopio de mineral'],
  ['comunidad', 'Especialista en diálogo y conflictos en el Estado', 'Ministerios, gobiernos regionales y programas sociales contratan gente con tu experiencia de campo.', 'Las bases casi siempre exigen título o bachiller. Revisa los requisitos antes de armar los documentos.', 'conflicto', 'conflictos sociales'],
];
function fuera(q) {
  const s = norm(q).replace(/[^a-z0-9]+/g, '-');
  return [['Computrabajo', `https://pe.computrabajo.com/trabajo-de-${s}`], ['Bumeran', `https://www.bumeran.com.pe/empleos-busqueda-${s}.html`],
    ['LinkedIn', `https://www.linkedin.com/jobs/search/?geoId=102927786&f_TPR=r2592000&keywords=${encodeURIComponent(q)}`], ['Indeed', `https://pe.indeed.com/jobs?q=${encodeURIComponent(q)}`]];
}
function pPuestos() {
  return `<h2 class="tit">Puestos que puedes hacer según tu CV</h2><p>Ordenados de más a menos cercanos a tu experiencia. Toca el botón verde para ver los avisos de esta app, o los otros para buscar directo en cada bolsa.</p>` + PUESTOS.map(([c, t, por, ojo, q, ext, tipo], i) => {
    const n = lista().filter((j) => j.cat === c && (!tipo || j.tipos.includes(tipo)) && (!q || norm(j.title + ' ' + j.sum).includes(q))).length;
    return `<article class="hoja puesto"><div class="sigla ${c}" aria-hidden="true">${CATS[c][0]}</div><div class="cuerpo"><h3>${t}</h3><p>${por}</p><p><b>Ten en cuenta:</b> ${ojo}</p><div class="donde">${n ? `<button type="button" data-puesto="${i}">Ver ${n} ${n === 1 ? 'aviso' : 'avisos'}</button>` : ''}${fuera(ext).map(([a, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${a}</a>`).join('')}</div></div></article>`;
  }).join('');
}
const OTROS = [
  ['Talento Perú, de SERVIR', 'https://talentoperu.servir.gob.pe/', 'Portal oficial del Estado con todas las convocatorias CAS.'],
  ['EmpleosMinería', 'https://www.empleosmineria.pe/trabajos', 'Solo avisos de minas y contratistas mineras.'],
  ['Convocatorias de Trabajo', 'https://www.convocatoriasdetrabajo.com/buscar-empleo.php?q=sociologia&dep=0', 'Empleos del Estado con fecha de cierre y bases.'],
  ['Indeed', 'https://pe.indeed.com/Empleos-de-Relaciones-Comunitarias', 'Junta avisos de muchas empresas. No deja que esta app los lea, así que conviene entrar aparte.'],
  ['Jooble', 'https://pe.jooble.org/trabajo-relaciones-comunitarias', 'Buscador que reúne avisos de varias bolsas.'],
  ['LinkedIn', 'https://www.linkedin.com/jobs/search/?geoId=102927786&f_TPR=r2592000&keywords=relaciones%20comunitarias', 'Aquí también conviene escribir a jefes de relaciones comunitarias que ya conoces.'],
];
function pMas() {
  const fs = (S.doc && S.doc.sources) || {};
  return `<section class="bloque"><h2>Busca también aquí</h2>${OTROS.map(([n, u, d]) => `<a class="sitio" href="${esc(u)}" target="_blank" rel="noopener noreferrer"><b>${n}</b><span>${d}</span></a>`).join('')}</section>
  <section class="bloque"><h2>Para que no te estafen</h2><ul><li>Nunca pagues por postular, por un examen médico, un curso o un uniforme.</li><li>No mandes foto de tu DNI ni datos de tu banco antes de tener una oferta escrita.</li><li>Si te escriben solo por WhatsApp, busca el teléfono de la empresa y llama para confirmar.</li><li>Un correo de empresa termina en el nombre de la empresa, no en gmail.com.</li></ul></section>
  <section class="bloque"><h2>Dónde busca esta app</h2><p style="margin-bottom:10px">Busca sola seis veces al día, de 6:40 a. m. a 9:40 p. m. En cada búsqueda quita los avisos vencidos, los que piden dinero y los que no son de una bolsa conocida.</p>${Object.entries(BOLSA).map(([k, n]) => `<div class="fila"><span>${n}</span><span>${!fs[k] ? 'En la próxima búsqueda' : fs[k].ok ? `Respondió, ${lista().filter((j) => j.src === k).length} en tu lista` : 'No respondió la última vez'}</span></div>`).join('')}</section>
  <section class="bloque"><h2>Búsqueda al instante</h2>${llave() ? '<p>Activada en este equipo: el botón Actualizar lanza una búsqueda nueva en todas las bolsas.</p><button type="button" class="sec" data-quitarllave style="margin-top:12px">Desactivar</button>' : `<details><summary class="enlace">Activar (lo hace Daniel, una sola vez)</summary><p>Sin esto, Actualizar trae la última búsqueda automática. Con una llave de GitHub, lanza una nueva en ese momento.</p><ol><li>Abre <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">crear llave en GitHub</a>.</li><li>Elige solo el repositorio ${REPO.split('/')[1]}.</li><li>Da los permisos Actions: lectura y escritura, y Contents: lectura.</li><li>Copia la llave y pégala aquí. Se guarda solo en este equipo.</li></ol><label for="llave">Llave de GitHub</label><input id="llave" type="password" autocomplete="off"><button type="button" class="sec" data-ponerllave>Activar</button></details>`}</section>`;
}
function pintar() {
  const v = $('#vista');
  v.innerHTML = { avisos: pAvisos, mios: pMios, puestos: pPuestos, mas: pMas }[S.tab]();
  document.querySelectorAll('.tabs button').forEach((b) => (b.dataset.tab === S.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  const n = Object.values(S.mios).filter((m) => m.s !== 'no').length, e = $('#nMios');
  e.textContent = n; e.hidden = !n;
}
function filtrar(todo) {
  LS.set('papa:filtros', { ...S.f, q: '' }); S.n = 20;
  $('#lista').innerHTML = pLista();
  if (todo) $('#lado').innerHTML = lado();
}
function ir(tab) { S.tab = tab; pintar(); scrollTo(0, 0); }

/* ---------- eventos ---------- */
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (b.id === 'actualizar') return void actualizar();
  if (d.tab) return ir(d.tab);
  if ('cat' in d) { S.f.cat = d.cat; filtrar(true); return $(`[data-cat="${d.cat}"]`).focus(); }
  if ('limpiar' in d) { S.f = { ...VACIO }; return filtrar(true); }
  if ('vermas' in d) { S.n += 20; $('#lista').innerHTML = pLista(); return; }
  if ('mostrar' in d) { for (const k in S.mios) if (S.mios[k].s === 'no') delete S.mios[k]; LS.set('papa:mios', S.mios); return pintar(); }
  if ('puesto' in d) { const p = PUESTOS[d.puesto]; S.f = { ...VACIO, cat: p[0], q: p[4], tipo: p[6] || '' }; return ir('avisos'); }
  if ('marca' in d) {
    const id = d.id, m = S.mios[id], j = lista().find((x) => x.id === id) || (m && m.j);
    if (!d.marca || (m && m.s === d.marca)) delete S.mios[id]; else S.mios[id] = { s: d.marca, t: new Date().toISOString(), j };
    LS.set('papa:mios', S.mios);
    const y = scrollY; pintar(); scrollTo(0, y);
    return toast({ guardado: 'Guardado en Mis avisos.', postulado: 'Anotado en Mis avisos. Suerte con la postulación.', no: 'Listo, ya no lo verás en la lista.' }[S.mios[id] && S.mios[id].s] || 'Quitado de Mis avisos.', 3000);
  }
  if ('ponerllave' in d) { const v = $('#llave').value.trim(); if (!v) return toast('Pega la llave primero.'); LS.set('radar:gh', v); pintar(); return toast('Activada. Toca Actualizar para probarla.'); }
  if ('quitarllave' in d) { try { localStorage.removeItem('radar:gh'); } catch { /* nada */ } return pintar(); }
});
document.addEventListener('change', (ev) => {
  const k = ev.target.dataset.f; if (!k) return;
  S.f[k] = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value;
  S.abierto = true; filtrar(true);
  const el = $(`[data-f="${k}"]`); if (el) el.focus();
});
let tq;
document.addEventListener('input', (ev) => {
  if (ev.target.id !== 'q') return;
  S.f.q = ev.target.value; clearTimeout(tq); tq = setTimeout(() => filtrar(false), 180);
});
document.addEventListener('toggle', (ev) => { if (ev.target.classList && ev.target.classList.contains('filtros')) S.abierto = ev.target.open; }, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.doc && Date.now() - Date.parse(S.doc.updated) > 3 * 36e5) traer().then((d) => { if (d.updated !== S.doc.updated) { poner(d); if (S.tab === 'avisos') pintar(); } }).catch(() => {}); });

const guardada = LS.get('papa:doc', null);
if (guardada && Array.isArray(guardada.jobs)) { S.doc = guardada; estado(); }
pintar();
traer().then((d) => { poner(d); pintar(); }).catch(() => { if (!S.doc) { estado('No se pudieron cargar los avisos. Toca Actualizar.'); } });
