/* Radar de empleos — app móvil (PWA) sin dependencias. */
(() => {
'use strict';

// ------------------------------------------------------------------ config
const repoMeta = (document.querySelector('meta[name="radar-repo"]')?.content || '').split('/');
const CFG = {
  owner: repoMeta[0], repo: repoMeta[1], branch: repoMeta[2] || 'main',
  path: repoMeta.slice(3).join('/') || 'empleos', workflow: 'radar-empleos.yml',
};
const RAW = (f) => `https://raw.githubusercontent.com/${CFG.owner}/${CFG.repo}/${CFG.branch}/${CFG.path}/data/${f}`;
const API_FILE = (f) => `/repos/${CFG.owner}/${CFG.repo}/contents/${CFG.path}/data/${f}`;

const CAT = { comercial: 'Comercial', planeamiento: 'Planeamiento', demanda: 'Demanda y S&OP', categoria: 'Categoría y Trade',
  pricing: 'Pricing y Revenue', ventas: 'Ventas', bi: 'BI y Datos', finanzas: 'Finanzas y Control', otro: 'Otros afines' };
const RUBRO = { consumo: 'Consumo masivo', mineria: 'Minería', retail: 'Retail', otro: 'Otros rubros' };
const SRC = { linkedin: 'LinkedIn', computrabajo: 'Computrabajo', bumeran: 'Bumeran', indeed: 'Indeed' };
const DAYS = [[1, 'Hoy'], [3, '3 días'], [7, '1 semana'], [15, '15 días'], [0, 'Todo']];
const EXPS = [[2, 'Hasta 2 años'], [3, 'Hasta 3 años'], [5, 'Hasta 5 años'], [99, 'Cualquiera']];
const MODS = ['Presencial', 'Híbrido', 'Remoto'];
const SORTS = [['match', 'Para ti'], ['recent', 'Más recientes'], ['company', 'Empresa A-Z']];
const PAGE = 40;

// ------------------------------------------------------------------ utilidades
const $ = (s, el = document) => el.querySelector(s);
const LS = {
  get(k, d) { try { const v = localStorage.getItem('radar:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('radar:' + k, JSON.stringify(v)); } catch { /* lleno o privado */ } },
  del(k) { try { localStorage.removeItem('radar:' + k); } catch { /* */ } },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const b64e = (s) => btoa(unescape(encodeURIComponent(s)));
const b64d = (s) => decodeURIComponent(escape(atob((s || '').replace(/\s/g, ''))));

function when(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const s = (Date.now() - d) / 1000;
  const dayOnly = /T12:00:00Z$/.test(iso);
  if (!dayOnly && s < 3600) return `hace ${Math.max(1, Math.round(s / 60))} min`;
  if (!dayOnly && s < 86400) return `hace ${Math.round(s / 3600)} h`;
  const days = Math.floor(s / 86400);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  if (days < 31) return `hace ${days} días`;
  return d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
}
const ageDays = (j) => { const d = new Date(j.date || j.first_seen); return isNaN(d) ? 99 : (Date.now() - d) / 86400000; };
const expLabel = (y) => y == null ? '' : (y % 1 ? `más de ${Math.floor(y)} años` : `${y} año${y === 1 ? '' : 's'}`);

const I = {
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  house: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/></svg>',
  brief: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11v9H4v-9zM7 11l4-8a2.5 2.5 0 0 1 2.5 2.5V9h5.2a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.5 20H7"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 13V4h3v9zM17 13l-4 8a2.5 2.5 0 0 1-2.5-2.5V15H5.3a2 2 0 0 1-2-2.3l1.2-7A2 2 0 0 1 6.5 4H17"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  star: '<svg class="star" viewBox="0 0 24 24" fill="currentColor" aria-label="Empresa objetivo"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.3L12 17.1l-5.7 3.1 1.2-6.3L2.8 9.5l6.4-.8z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
};

// ------------------------------------------------------------------ estado
const defaultFilters = () => ({ core: false, top: false, lima: false, rubros: [], cats: [], srcs: [], days: 0, exp: 99, mods: [], salary: false, hideNo: true, sort: 'match' });
const state = {
  doc: null, jobs: [], byId: new Map(), coNames: new Map(),
  tab: 'parati', q: '', shown: PAGE,
  f: Object.assign(defaultFilters(), LS.get('filters', {})),
  fb: LS.get('fb', { items: {} }),
  token: LS.get('gh', ''),
  prevVisit: LS.get('lastVisit', null),
  weights: {}, refreshing: false, sheet: null, installEvt: null,
};

// ------------------------------------------------------------------ aprendizaje
// Mismas reglas que scraper/rules.py (features / learned_weights / pref_points)
const STOP = new Set('de del la el los las y en para con a o por al e un una analista analyst jr sr junior senior ssr peru lima the and of for to s.a s.a.c sac saa'.split(' '));
const tokens = (t) => norm(t).replace(/[^a-z0-9&\s]/g, ' ').split(' ').filter((w) => w.length > 2 && !STOP.has(w)).slice(0, 8);
function features(j) {
  const f = [`cat:${j.cat}`, `rubro:${j.rubro}`, `src:${j.src}`];
  const co = norm(j.top_name || j.company);
  if (co) f.push('co:' + co);
  if (j.top) f.push('top:1');
  const e = j.exp;
  f.push('exp:' + (e == null ? 'na' : e <= 2 ? '0-2' : e <= 4 ? '3-4' : '5'));
  tokens(j.title).forEach((w) => f.push('w:' + w));
  return f;
}
function computeWeights() {
  const w = {};
  for (const it of Object.values(state.fb.items)) {
    if (!it || (it.v !== 1 && it.v !== -1) || !it.snap) continue;
    for (const f of features(it.snap)) w[f] = (w[f] || 0) + it.v * (f.startsWith('co:') ? 2 : 1);
  }
  state.weights = w;
}
const prefRaw = (j) => features(j).reduce((s, f) => s + (state.weights[f] || 0), 0);
const prefPts = (j) => Math.round(22 * Math.tanh(prefRaw(j) / 6));
const scoreOf = (j) => clamp((j.base ?? j.score ?? 50) + prefPts(j), 0, 100);
function featLabel(f) {
  const i = f.indexOf(':'); const k = f.slice(0, i); const v = f.slice(i + 1);
  if (k === 'cat') return CAT[v] || v;
  if (k === 'rubro') return RUBRO[v] || v;
  if (k === 'src') return 'Avisos de ' + (SRC[v] || v);
  if (k === 'co') return state.coNames.get(v) || v.replace(/\b\w/g, (c) => c.toUpperCase());
  if (k === 'top') return 'Empresas objetivo';
  if (k === 'exp') return { na: 'Sin años indicados', '0-2': 'Piden hasta 2 años', '3-4': 'Piden 3 a 4 años', 5: 'Piden 5 años' }[v] || v;
  if (k === 'w') return '“' + v + '”';
  return v;
}
function patternTop(n = 5) {
  const arr = Object.entries(state.weights).filter(([f, w]) => Math.abs(w) >= 1 && !f.startsWith('src:'));
  const pos = arr.filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, n);
  const neg = arr.filter(([, w]) => w < 0).sort((a, b) => a[1] - b[1]).slice(0, n);
  return { pos, neg };
}
const votesCount = () => Object.values(state.fb.items).filter((x) => x && (x.v === 1 || x.v === -1)).length;
const voteOf = (id) => state.fb.items[id]?.v || 0;

// ------------------------------------------------------------------ datos
function setDoc(doc, { save = true } = {}) {
  if (!doc || !Array.isArray(doc.jobs)) return;
  state.doc = doc;
  state.jobs = doc.jobs;
  state.byId = new Map(doc.jobs.map((j) => [j.id, j]));
  state.coNames = new Map();
  for (const j of doc.jobs) state.coNames.set(norm(j.top_name || j.company), j.top_name || j.company);
  if (save) { try { localStorage.setItem('radar:doc', JSON.stringify(doc)); } catch { /* demasiado grande */ } }
}

async function gh(path, { method = 'GET', body, raw = false } = {}) {
  const r = await fetch('https://api.github.com' + path, {
    method, cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + state.token,
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const e = new Error('GitHub ' + r.status); e.status = r.status;
    try { e.info = await r.json(); } catch { /* */ }
    throw e;
  }
  if (r.status === 204) return null;
  return raw ? r.text() : r.json();
}

async function fetchJson(url) {
  try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; }
}

async function loadJobs() {
  const t = Date.now();
  const tries = [fetchJson(`${RAW('jobs.json')}?t=${t}`), fetchJson(`data/jobs.json?t=${t}`)];
  if (state.token) tries.push(gh(`${API_FILE('jobs.json')}?ref=${CFG.branch}`, { raw: true }).then(JSON.parse).catch(() => null));
  const docs = (await Promise.all(tries)).filter((d) => d && Array.isArray(d.jobs));
  if (!docs.length) throw new Error('sin-datos');
  docs.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  const before = state.doc?.updated;
  setDoc(docs[0]);
  return docs[0].updated !== before;
}

// ------------------------------------------------------------------ likes / dislikes
function snapOf(j) {
  return { title: j.title, company: j.company, top_name: j.top_name || '', top: !!j.top, cat: j.cat, rubro: j.rubro,
    src: j.src, exp: j.exp ?? null, url: j.url, loc: j.loc || '', date: j.date || j.first_seen || '' };
}
function mergeFb(a, b) {
  const out = { ...(a?.items || {}) };
  for (const [id, it] of Object.entries(b?.items || {})) if (!out[id] || (it.t || 0) > (out[id].t || 0)) out[id] = it;
  return { items: out };
}
function vote(id, v) {
  const j = state.byId.get(id) || state.fb.items[id]?.snap && { ...state.fb.items[id].snap, id };
  if (!j) return;
  const cur = voteOf(id);
  const nv = cur === v ? 0 : v;
  state.fb.items[id] = { v: nv, t: Date.now(), snap: snapOf(j) };
  LS.set('fb', state.fb);
  computeWeights();
  scheduleSync();
  if (navigator.vibrate) navigator.vibrate(nv ? 12 : 6);
  return nv;
}
let syncTimer = null;
function scheduleSync() {
  if (!state.token) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncFeedback().catch(() => {}), 3500);
}
async function syncFeedback() {
  if (!state.token) return;
  const path = API_FILE('feedback.json');
  let sha, remote = { items: {} };
  try {
    const meta = await gh(`${path}?ref=${CFG.branch}`);
    sha = meta.sha; remote = JSON.parse(b64d(meta.content));
  } catch (e) { if (e.status !== 404) throw e; }
  state.fb = mergeFb(remote, state.fb);
  LS.set('fb', state.fb);
  const content = b64e(JSON.stringify({ updated: new Date().toISOString(), items: state.fb.items }, null, 1));
  await gh(path, { method: 'PUT', body: { message: 'Radar: likes desde la app', content, sha, branch: CFG.branch } });
}
async function pullRemoteFeedback() {
  const remote = await fetchJson(`${RAW('feedback.json')}?t=${Date.now()}`);
  if (remote?.items) { state.fb = mergeFb(remote, state.fb); LS.set('fb', state.fb); computeWeights(); }
}

// ------------------------------------------------------------------ filtros
const LIMA = /lima|callao|miraflores|san isidro|surco|surquillo|la molina|\bate\b|san borja|lince|jesus maria|magdalena|san miguel|lurin|chorrillos|los olivos|independencia|santa anita|san juan de|barranco|pueblo libre|brena|rimac|ventanilla|chilca|la victoria|lurigancho|carabayllo|puente piedra|villa el salvador|villa maria|comas|san martin de porres|el agustino|san luis|cercado|huachipa|pachacamac|bellavista|la perla|ancon/;
function passFilters(j) {
  const f = state.f;
  if (f.core && !j.core) return false;
  if (f.top && !j.top) return false;
  if (f.lima && !LIMA.test(norm(j.loc))) return false;
  if (f.rubros.length && !f.rubros.includes(j.rubro)) return false;
  if (f.cats.length && !f.cats.includes(j.cat)) return false;
  if (f.srcs.length && !f.srcs.includes(j.src) && !(j.alts || []).some((a) => f.srcs.includes(a.src))) return false;
  if (f.days && ageDays(j) > f.days) return false;
  if (f.exp < 99 && j.exp != null && j.exp > f.exp) return false;
  if (f.mods.length && !f.mods.includes(j.mod)) return false;
  if (f.salary && !j.salary) return false;
  return true;
}
function passSearch(j, words) {
  if (!words.length) return true;
  const hay = norm(`${j.title} ${j.company} ${j.top_name || ''} ${j.loc || ''} ${CAT[j.cat] || ''} ${RUBRO[j.rubro] || ''} ${j.summary || ''}`);
  return words.every((w) => hay.includes(w));
}
function currentList() {
  const words = norm(state.q).split(' ').filter(Boolean);
  if (state.tab === 'megusta') {
    return Object.entries(state.fb.items).filter(([, it]) => it.v === 1)
      .sort((a, b) => b[1].t - a[1].t)
      .map(([id, it]) => state.byId.get(id) || { ...it.snap, id, gone: true, base: 50 })
      .filter((j) => passSearch(j, words));
  }
  let list = state.jobs.filter((j) => !(state.f.hideNo && voteOf(j.id) === -1) && passFilters(j) && passSearch(j, words));
  const sort = state.tab === 'recientes' ? 'recent' : state.f.sort;
  const ts = (j) => new Date(j.date || j.first_seen).getTime() || 0;
  if (sort === 'recent') list.sort((a, b) => ts(b) - ts(a) || scoreOf(b) - scoreOf(a));
  else if (sort === 'company') list.sort((a, b) => (a.top_name || a.company).localeCompare(b.top_name || b.company, 'es'));
  else list.sort((a, b) => scoreOf(b) - scoreOf(a) || ts(b) - ts(a));
  return list;
}
const isNew = (j) => state.prevVisit && new Date(j.first_seen) > new Date(state.prevVisit);
function advancedCount() {
  const f = state.f;
  return f.cats.length + f.srcs.length + f.mods.length + (f.exp < 99) + f.salary + (f.days && f.days !== 1 ? 1 : 0)
    + f.rubros.filter((r) => r !== 'consumo' && r !== 'mineria').length + (f.sort !== 'match') + (!f.hideNo);
}
function saveFilters() { LS.set('filters', state.f); }

// ------------------------------------------------------------------ render
function render() {
  renderStatus();
  renderChips();
  $('#top').hidden = state.tab === 'ajustes';
  $('#bar').hidden = state.tab === 'ajustes';
  if (state.tab === 'ajustes') return renderSettings();
  const list = currentList();
  const v = $('#view');
  if (!state.doc) {
    v.innerHTML = `<div class="empty"><h2>Cargando puestos</h2><p>Un momento…</p></div>`;
    return;
  }
  let head = '';
  const n = list.length;
  const sortName = state.tab === 'recientes' ? 'Más recientes' : state.tab === 'megusta' ? 'Último like' : SORTS.find((s) => s[0] === state.f.sort)[1];
  head += `<div class="listhead"><span><b>${n}</b> ${n === 1 ? 'puesto' : 'puestos'}</span><span>Orden: ${sortName}</span></div>`;
  if (state.tab === 'parati') head += patternCard();
  if (!n) { v.innerHTML = head + emptyState(); return; }
  const items = list.slice(0, state.shown).map(cardHtml).join('');
  v.innerHTML = head + `<div class="list" id="list">${items}</div>` +
    (n > state.shown ? `<button class="btn more" id="more">Ver ${Math.min(PAGE, n - state.shown)} más</button>` : '');
  observeMore();
}

function renderStatus() {
  const d = state.doc;
  const src = d?.sources || {};
  $('#dots').innerHTML = Object.keys(SRC).map((k) => `<i class="${src[k] ? (src[k].ok ? 'ok' : 'err') : ''}"></i>`).join('');
  $('#statusText').textContent = d ? `${d.count ?? d.jobs.length} puestos, ${when(d.updated)}` : 'Cargando…';
  const newN = state.jobs.filter((j) => isNew(j) && voteOf(j.id) !== -1).length;
  const b = $('#newBadge'); b.hidden = !newN; b.textContent = newN > 99 ? '99+' : newN;
}

function renderChips() {
  const f = state.f;
  const c = (key, label, on) => `<button class="chip" data-chip="${key}" aria-pressed="${on}">${label}</button>`;
  const adv = advancedCount();
  $('#chips').innerHTML =
    `<button class="chip filters" id="openFilters" aria-pressed="${adv > 0}">${I.sliders}Filtros${adv ? `<span class="n">${adv}</span>` : ''}</button>` +
    c('core', 'Lo que buscas', f.core) + c('top', 'Empresas objetivo', f.top) +
    c('consumo', 'Consumo masivo', f.rubros.includes('consumo')) + c('mineria', 'Minería', f.rubros.includes('mineria')) +
    c('today', 'Hoy', f.days === 1) + c('lima', 'Lima', f.lima);
}

function scoreClass(s) { return (s >= 75 ? '' : s >= 55 ? 'mid' : 'low') + (s >= 100 ? ' c3' : ''); }
function cardHtml(j) {
  const s = scoreOf(j);
  const v = voteOf(j.id);
  const pills = [];
  if (isNew(j)) pills.push('<span class="pill new">Nuevo</span>');
  if (j.core) pills.push('<span class="pill core">Puesto que buscas</span>');
  else if (j.cat) pills.push(`<span class="pill">${esc(CAT[j.cat] || 'Similar')}</span>`);
  if (j.exp != null) pills.push(`<span class="pill">Pide ${esc(expLabel(j.exp))}</span>`);
  if (j.salary) pills.push(`<span class="pill money">${esc(j.salary)}</span>`);
  if (j.gone) pills.push('<span class="pill">Ya no figura en las bolsas</span>');
  const meta = [];
  if (j.loc) meta.push(`<span>${I.pin}${esc(j.loc.replace(/, Perú$/, ''))}</span>`);
  if (j.mod) meta.push(`<span>${I.house}${esc(j.mod)}</span>`);
  const w = when(j.date || j.first_seen);
  if (w) meta.push(`<span>${I.clock}${esc(w)}</span>`);
  return `<div class="swipe" data-id="${esc(j.id)}"><span class="lbl y">Me gusta</span><span class="lbl n">No</span>
  <article class="card ${v === -1 ? 'voted-no' : ''}" data-id="${esc(j.id)}">
    <h3 data-open>${esc(j.title)}</h3>
    <div class="score ${scoreClass(s)}" aria-label="Coincidencia ${s} de 100"><b>${s}</b><small>match</small></div>
    <p class="co"><span class="rub ${esc(j.rubro)}" title="${esc(RUBRO[j.rubro] || '')}"></span><span class="name">${esc(j.top_name && !norm(j.company).includes(norm(j.top_name)) ? j.top_name + ' (' + j.company + ')' : j.company)}</span>${j.top ? I.star : ''}</p>
    <p class="meta">${meta.join('')}</p>
    <div class="why">${pills.slice(0, 4).join('')}</div>
    <div class="actions">
      <button class="vote no" data-vote="-1" aria-pressed="${v === -1}" aria-label="No me interesa">${I.down}</button>
      <button class="vote yes" data-vote="1" aria-pressed="${v === 1}" aria-label="Me gusta">${I.up}</button>
      <span class="src">${esc(SRC[j.src] || j.src)}${j.alts?.length ? ' +' + j.alts.length : ''}</span>
      <a class="go" href="${esc(j.url)}" target="_blank" rel="noopener">Ver aviso${I.ext}</a>
    </div>
  </article></div>`;
}

function patternCard() {
  const n = votesCount();
  if (n < 3) {
    return `<div class="pattern">Marca <strong>Me gusta</strong> o <strong>No me interesa</strong> en cada puesto (o desliza la tarjeta a la derecha o a la izquierda). Con unos cuantos votos, esta lista se ordena según lo que eliges.</div>`;
  }
  const { pos, neg } = patternTop(3);
  const list = (a) => a.map(([f]) => featLabel(f)).join(', ');
  return `<div class="pattern">Ordenado con tus ${n} votos. ${pos.length ? `Sube: <strong>${esc(list(pos))}</strong>.` : ''} ${neg.length ? `Baja: <strong>${esc(list(neg))}</strong>.` : ''}</div>`;
}

function emptyState() {
  if (state.tab === 'megusta') return `<div class="empty"><h2>Aún no hay likes</h2><p>Toca el pulgar arriba en los puestos que te interesen y quedan guardados aquí.</p></div>`;
  if (!state.jobs.length) return `<div class="empty"><h2>Todavía no hay puestos</h2><p>La primera búsqueda en las bolsas tarda unos minutos. Vuelve a intentar en un rato.</p><button class="btn solid" data-act="refresh">Actualizar</button></div>`;
  return `<div class="empty"><h2>Nada con estos filtros</h2><p>Prueba con menos filtros o una búsqueda más corta.</p><button class="btn solid" data-act="reset">Quitar filtros</button></div>`;
}

let io;
function observeMore() {
  io?.disconnect();
  const btn = $('#more');
  if (!btn || !('IntersectionObserver' in window)) return;
  io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) showMore(); }, { rootMargin: '600px' });
  io.observe(btn);
}
function showMore() {
  const list = currentList();
  const from = state.shown;
  state.shown += PAGE;
  const el = $('#list');
  if (!el) return render();
  el.insertAdjacentHTML('beforeend', list.slice(from, state.shown).map(cardHtml).join(''));
  const btn = $('#more');
  if (list.length <= state.shown) btn?.remove(); else btn.textContent = `Ver ${Math.min(PAGE, list.length - state.shown)} más`;
}

function refreshCard(id) {
  const old = document.querySelector(`.swipe[data-id="${CSS.escape(id)}"]`);
  const j = state.byId.get(id);
  if (!old || !j) return;
  const tmp = document.createElement('div'); tmp.innerHTML = cardHtml(j);
  old.replaceWith(tmp.firstElementChild);
}

// ------------------------------------------------------------------ ajustes
function renderSettings() {
  const n = votesCount();
  const { pos, neg } = patternTop(8);
  const d = state.doc;
  const tag = (arr, cls) => arr.map(([f]) => `<span class="pill ${cls}">${esc(featLabel(f))}</span>`).join('');
  const srcRows = Object.keys(SRC).map((k) => {
    const s = d?.sources?.[k];
    const st = !s ? '<span class="st">Sin datos</span>' : s.ok ? `<span class="st ok">${s.count} avisos revisados</span>` : `<span class="st err">${esc(s.error || 'No respondió')}</span>`;
    return `<div class="srcrow"><span>${SRC[k]}</span>${st}</div>`;
  }).join('');
  const q = encodeURIComponent('analista comercial');
  const more = [
    ['LinkedIn (con tu sesión)', `https://www.linkedin.com/jobs/search/?keywords=${q}&geoId=102927786&f_TPR=r604800`],
    ['Indeed', `https://pe.indeed.com/jobs?q=${q}&l=Lima&fromage=7`],
    ['Computrabajo', 'https://pe.computrabajo.com/trabajo-de-analista-comercial?pubdate=7'],
    ['Bumeran', 'https://www.bumeran.com.pe/empleos-busqueda-analista-comercial.html'],
    ['Glassdoor', 'https://www.glassdoor.com/Job/peru-analista-comercial-jobs-SRCH_IL.0,4_IN189_KO5,23.htm'],
    ['Trabajando.pe', 'https://www.trabajando.pe/trabajo-empleo/analista%20comercial'],
  ].map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t}${I.ext}</a>`).join('');
  const tokenUrl = 'https://github.com/settings/personal-access-tokens/new';
  $('#view').innerHTML = `<div class="settings">
  <h2>Ajustes</h2>
  <section class="panel">
    <h3>Lo que la app aprendió de ti</h3>
    ${n ? `<p>${n} ${n === 1 ? 'voto' : 'votos'}. Esto sube o baja el puntaje de cada puesto en “Para ti”.</p>
      ${pos.length ? `<div class="tagcloud">${tag(pos, 'pos')}</div>` : ''}${neg.length ? `<div class="tagcloud">${tag(neg, 'neg')}</div>` : ''}
      <div class="row" style="margin-top:10px"><button class="btn solid" data-act="copyfb">Copiar mis votos para Claude</button><button class="btn danger" data-act="resetfb">Borrar votos</button></div>
      <p class="note">${state.token ? 'Tus votos también se guardan en tu repositorio (data/feedback.json), así Claude los puede leer.' : 'Pega lo copiado en tu chat con Claude para que ajuste las búsquedas, o conecta GitHub abajo para que se guarden solos.'}</p>`
      : '<p>Aún no hay votos. Marca Me gusta o No me interesa en los puestos y aquí verás tu patrón.</p>'}
  </section>
  <section class="panel">
    <h3>Búsqueda al instante</h3>
    <p>Sin conectar nada, la búsqueda en las bolsas corre sola cada 3 horas (de 7 a. m. a 10 p. m.) y el botón Actualizar trae lo último. Si conectas tu GitHub, el botón lanza una búsqueda nueva en ese momento (tarda unos 3 minutos) y tus votos quedan guardados en tu repositorio.</p>
    ${state.token ? `<p><strong>Conectado.</strong> El botón Actualizar ya busca al instante.</p>
      <div class="row"><button class="btn" data-act="testtoken">Probar conexión</button><button class="btn danger" data-act="deltoken">Desconectar</button></div>`
    : `<ol class="steps"><li>Abre <a href="${tokenUrl}" target="_blank" rel="noopener">Crear token en GitHub</a>.</li>
        <li>Nombre: Radar. En “Repository access” elige solo <strong>${esc(CFG.repo)}</strong>.</li>
        <li>En “Permissions” da <strong>Actions: Read and write</strong> y <strong>Contents: Read and write</strong>.</li>
        <li>Crea el token, cópialo y pégalo aquí.</li></ol>
      <div class="row"><label class="sr" for="tok">Token de GitHub</label><input id="tok" type="password" placeholder="github_pat_…" autocomplete="off"><button class="btn solid" data-act="savetoken">Conectar</button></div>
      <p class="note">El token se guarda solo en este celular. Tu repositorio es público: cualquiera con el enlace puede ver esta página y tus votos.</p>`}
  </section>
  <section class="panel">
    <h3>Bolsas revisadas</h3>
    ${srcRows}
    <p class="note" style="margin-top:8px">Última búsqueda: ${d ? esc(new Date(d.updated).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })) : '—'}.</p>
  </section>
  <section class="panel links">
    <h3>Buscar en más bolsas</h3>
    ${more}
  </section>
  <section class="panel">
    <h3>Tenerla como app</h3>
    ${state.installEvt ? '<div class="row"><button class="btn yellow" data-act="install">Instalar en este celular</button></div>'
    : '<p>En iPhone: botón Compartir y luego “Agregar a inicio”. En Android: menú ⋮ y luego “Instalar app” o “Agregar a la pantalla principal”.</p>'}
  </section>
  </div>`;
}

// ------------------------------------------------------------------ hojas
function openSheet(html, kind) {
  const sh = $('#sheet');
  sh.innerHTML = `<div class="grab" aria-hidden="true"></div>` + html;
  sh.classList.add('on'); $('#scrim').classList.add('on');
  document.body.style.overflow = 'hidden';
  document.body.classList.add('sheet-open');
  if (!state.sheet) history.pushState({ sheet: kind }, '');
  state.sheet = kind;
  setTimeout(() => sh.querySelector('.x')?.focus({ preventScroll: true }), 50);
}
function closeSheet(fromPop = false) {
  if (!state.sheet) return;
  $('#sheet').classList.remove('on'); $('#scrim').classList.remove('on');
  document.body.style.overflow = '';
  document.body.classList.remove('sheet-open');
  state.sheet = null;
  if (!fromPop) history.back();
}

function openDetail(id) {
  const j = state.byId.get(id) || (state.fb.items[id]?.snap && { ...state.fb.items[id].snap, id, gone: true, base: 50 });
  if (!j) return;
  const s = scoreOf(j); const v = voteOf(id);
  const reasons = (j.why || []).map((r) => `<li>${esc(r)}</li>`);
  const contrib = features(j).map((f) => [f, state.weights[f] || 0]).filter(([, w]) => Math.abs(w) >= 1);
  const up = contrib.filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f]) => featLabel(f));
  const dn = contrib.filter(([, w]) => w < 0).sort((a, b) => a[1] - b[1]).slice(0, 3).map(([f]) => featLabel(f));
  if (up.length) reasons.push(`<li>Se parece a lo que te gustó: ${esc(up.join(', '))}</li>`);
  if (dn.length) reasons.push(`<li class="neg">Se parece a lo que descartaste: ${esc(dn.join(', '))}</li>`);
  if (j.exp == null) reasons.push('<li>El aviso no indica años de experiencia</li>');
  const fact = (k, val) => val ? `<div><dt>${k}</dt><dd>${esc(val)}</dd></div>` : '';
  const alts = (j.alts || []).map((a) => `<a class="btn" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(SRC[a.src] || a.src)}</a>`).join('');
  const text = j.detail || j.summary || '';
  openSheet(`
    <header><h2 id="sheetTitle" class="sr">Detalle del puesto</h2><span></span><button class="x" data-act="close" aria-label="Cerrar">${I.x}</button></header>
    <div class="body">
      <div class="d-head"><div><h2>${esc(j.title)}</h2><p class="d-co"><span class="rub ${esc(j.rubro)}"></span>${esc(j.company)} ${j.top ? I.star : ''}</p></div>
        <div class="score big ${scoreClass(s)}"><b>${s}</b><small>match</small></div></div>
      <dl class="facts">
        ${fact('Experiencia que piden', j.exp != null ? expLabel(j.exp) : 'No indica')}
        ${fact('Modalidad', j.mod || 'No indica')}
        ${fact('Ubicación', (j.loc || '').replace(/, Perú$/, '') || 'No indica')}
        ${fact('Publicado', when(j.date || j.first_seen) || '—')}
        ${fact('Rol', CAT[j.cat] || 'Similar')}
        ${fact('Rubro', RUBRO[j.rubro] || '—')}
        ${j.salary ? fact('Sueldo publicado', j.salary) : ''}
        ${fact('Bolsa', SRC[j.src] || j.src)}
      </dl>
      <div class="d-votes">
        <button class="btn no" data-dvote="-1" data-id="${esc(id)}" aria-pressed="${v === -1}">${I.down}No me interesa</button>
        <button class="btn yes" data-dvote="1" data-id="${esc(id)}" aria-pressed="${v === 1}">${I.up}Me gusta</button>
      </div>
      ${reasons.length ? `<section class="d-sec"><h3>Por qué aparece</h3><ul class="reasons">${reasons.join('')}</ul></section>` : ''}
      ${text ? `<section class="d-sec"><h3>Del aviso</h3><p>${esc(text)}</p></section>` : ''}
      ${alts ? `<section class="d-sec alts"><h3>También publicado en</h3>${alts}</section>` : ''}
    </div>
    <footer><a class="btn solid" style="text-align:center;text-decoration:none" href="${esc(j.url)}" target="_blank" rel="noopener">Abrir aviso en ${esc(SRC[j.src] || 'la bolsa')}</a></footer>`, 'detail');
}

function openFilters() {
  const f = state.f;
  const opt = (group, val, label, on) => `<button class="chip" data-fopt="${group}" data-val="${esc(val)}" aria-pressed="${on}">${esc(label)}</button>`;
  const multi = (group, obj) => Object.entries(obj).map(([k, l]) => opt(group, k, l, f[group].includes(k))).join('');
  const counts = (key) => { const m = {}; state.jobs.forEach((j) => { m[j[key]] = (m[j[key]] || 0) + 1; }); return m; };
  const cc = counts('cat');
  const catsObj = Object.fromEntries(Object.entries(CAT).filter(([k]) => cc[k]).map(([k, l]) => [k, `${l} (${cc[k]})`]));
  openSheet(`
    <header><h2 id="sheetTitle">Filtros</h2><button class="x" data-act="close" aria-label="Cerrar">${I.x}</button></header>
    <div class="body" id="fbody">
      <div class="group"><h3>Ordenar</h3><div class="opts">${SORTS.map(([k, l]) => opt('sort', k, l, f.sort === k)).join('')}</div></div>
      <div class="group"><h3>Rol</h3><div class="opts">${multi('cats', catsObj)}</div></div>
      <div class="group"><h3>Rubro</h3><div class="opts">${multi('rubros', RUBRO)}</div></div>
      <div class="group"><h3>Publicado</h3><div class="opts">${DAYS.map(([k, l]) => opt('days', k, l, f.days === k)).join('')}</div></div>
      <div class="group"><h3>Experiencia que piden</h3><div class="opts">${EXPS.map(([k, l]) => opt('exp', k, l, f.exp === k)).join('')}</div></div>
      <div class="group"><h3>Modalidad</h3><div class="opts">${MODS.map((m) => opt('mods', m, m, f.mods.includes(m))).join('')}</div></div>
      <div class="group"><h3>Bolsa</h3><div class="opts">${multi('srcs', SRC)}</div></div>
      <div class="group">
        <label class="toggle">Solo empresas objetivo<input class="switch" type="checkbox" data-ftog="top" ${f.top ? 'checked' : ''}></label>
        <label class="toggle">Solo puestos que pediste (comercial / planeamiento)<input class="switch" type="checkbox" data-ftog="core" ${f.core ? 'checked' : ''}></label>
        <label class="toggle">Solo Lima y Callao<input class="switch" type="checkbox" data-ftog="lima" ${f.lima ? 'checked' : ''}></label>
        <label class="toggle">Solo con sueldo publicado<input class="switch" type="checkbox" data-ftog="salary" ${f.salary ? 'checked' : ''}></label>
        <label class="toggle">Ocultar los que no me interesan<input class="switch" type="checkbox" data-ftog="hideNo" ${f.hideNo ? 'checked' : ''}></label>
      </div>
    </div>
    <footer><button class="btn" data-act="reset">Limpiar</button><button class="btn solid" data-act="close" id="applyBtn">Ver puestos</button></footer>`, 'filters');
  updateApplyBtn();
}
function updateApplyBtn() {
  const b = $('#applyBtn'); if (!b) return;
  const n = state.jobs.filter((j) => !(state.f.hideNo && voteOf(j.id) === -1) && passFilters(j)).length;
  b.textContent = `Ver ${n} ${n === 1 ? 'puesto' : 'puestos'}`;
}

function openSources() {
  const d = state.doc;
  const rows = Object.keys(SRC).map((k) => {
    const s = d?.sources?.[k];
    const st = !s ? '<span class="st">Sin datos</span>' : s.ok ? `<span class="st ok">${s.count} avisos revisados</span>` : `<span class="st err">${esc(s.error || 'No respondió')}</span>`;
    return `<div class="srcrow"><span>${SRC[k]}</span>${st}</div>`;
  }).join('');
  openSheet(`
    <header><h2 id="sheetTitle">Bolsas revisadas</h2><button class="x" data-act="close" aria-label="Cerrar">${I.x}</button></header>
    <div class="body">${rows}
      <p class="note" style="margin-top:10px">Se busca sola cada 3 horas, de 7 a. m. a 10 p. m. Última búsqueda: ${d ? esc(new Date(d.updated).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })) : '—'}.
      ${d?.learned_from ? ` Ese orden ya usó tus ${d.learned_from} votos guardados.` : ''}</p></div>`, 'sources');
}

// ------------------------------------------------------------------ actualizar
function busy(on, label) {
  const b = $('#refresh');
  b.setAttribute('aria-busy', on); $('#refreshLabel').textContent = label || (on ? 'Buscando…' : 'Actualizar');
  $('#progress').classList.toggle('on', on);
}
async function refresh() {
  if (state.refreshing) return;
  state.refreshing = true;
  const before = new Set(state.jobs.map((j) => j.id));
  try {
    if (state.token) {
      busy(true, 'Buscando…');
      toast('Buscando en LinkedIn, Computrabajo, Bumeran e Indeed. Tarda unos 3 minutos; puedes seguir usando la app.');
      const t0 = Date.now();
      await gh(`/repos/${CFG.owner}/${CFG.repo}/actions/workflows/${CFG.workflow}/dispatches`, { method: 'POST', body: { ref: CFG.branch, inputs: { quick: 'true' } } });
      let run = null;
      for (let i = 0; i < 110; i++) {
        await sleep(i < 4 ? 4000 : 6000);
        const sec = Math.round((Date.now() - t0) / 1000);
        busy(true, `Buscando ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
        const data = await gh(`/repos/${CFG.owner}/${CFG.repo}/actions/workflows/${CFG.workflow}/runs?event=workflow_dispatch&per_page=5`);
        run = (data.workflow_runs || []).find((x) => new Date(x.created_at).getTime() >= t0 - 90000) || null;
        if (run?.status === 'completed') break;
      }
      if (!run || run.status !== 'completed') throw new Error('demora');
      if (run.conclusion !== 'success') throw new Error('fallo');
      await sleep(2500);
      await loadJobs();
    } else {
      busy(true);
      const changed = await loadJobs();
      if (!changed) {
        render();
        toast(`Ya tienes lo último (búsqueda de ${when(state.doc.updated)}). Para buscar en este momento, conecta GitHub en Ajustes.`, 'Ajustes', () => setTab('ajustes'));
        return;
      }
    }
    state.shown = PAGE;
    render();
    const nuevos = state.jobs.filter((j) => !before.has(j.id)).length;
    toast(nuevos ? `${nuevos} ${nuevos === 1 ? 'puesto nuevo' : 'puestos nuevos'}` : 'Actualizado. No hay puestos nuevos por ahora.', nuevos ? 'Ver' : null, () => setTab('recientes'));
  } catch (e) {
    const m = e.status === 401 ? 'GitHub rechazó el token. Revísalo en Ajustes.'
      : e.status === 403 || e.status === 404 ? 'Al token le falta permiso de Actions en este repositorio. Revísalo en Ajustes.'
      : e.message === 'demora' ? 'La búsqueda sigue corriendo. Vuelve en unos minutos y toca Actualizar.'
      : e.message === 'fallo' ? 'La búsqueda terminó con un error. Se reintenta sola en la próxima corrida.'
      : e.message === 'sin-datos' ? 'No se pudo descargar la lista. Revisa tu conexión.'
      : 'No se pudo actualizar. Revisa tu conexión.';
    toast(m, e.status ? 'Ajustes' : null, () => setTab('ajustes'));
  } finally {
    state.refreshing = false; busy(false);
  }
}

// ------------------------------------------------------------------ toast
let toastTimer;
function toast(text, btn, fn) {
  $('#toastText').textContent = text;
  const b = $('#toastBtn');
  b.hidden = !btn; b.textContent = btn || ''; b.onclick = () => { $('#toast').classList.remove('on'); fn?.(); };
  $('#toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('on'), btn ? 6500 : 3800);
}

// ------------------------------------------------------------------ navegación
function setTab(tab) {
  state.tab = tab; state.shown = PAGE;
  document.querySelectorAll('#nav button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  render();
  window.scrollTo({ top: 0 });
}

function doVote(id, v, fromSwipe = false) {
  const nv = vote(id, v);
  const hideNow = nv === -1 && state.f.hideNo && state.tab !== 'megusta';
  const unlikedInLikes = state.tab === 'megusta' && nv !== 1;
  const wrap = document.querySelector(`.swipe[data-id="${CSS.escape(id)}"]`);
  if ((hideNow || unlikedInLikes) && wrap) {
    wrap.style.transition = 'opacity .2s, transform .2s';
    wrap.style.opacity = '0'; wrap.style.transform = `translateX(${fromSwipe ? '-40px' : '0'}) scale(.98)`;
    setTimeout(() => { render(); }, 200);
    toast(hideNow ? 'Ocultado. Lo tendré en cuenta.' : 'Quitado de Me gustan.', 'Deshacer', () => { vote(id, v); render(); });
  } else {
    refreshCard(id);
    const btn = document.querySelector(`.swipe[data-id="${CSS.escape(id)}"] .vote.${v === 1 ? 'yes' : 'no'}`);
    if (nv) btn?.classList.add('pop');
    if (nv === 1) toast('Guardado en Me gustan.');
  }
  renderStatus();
  if (state.sheet === 'detail') {
    document.querySelectorAll('[data-dvote]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.dvote) === nv));
  }
}

// ------------------------------------------------------------------ eventos
document.addEventListener('click', (e) => {
  const t = e.target;
  const chip = t.closest('[data-chip]');
  if (chip) {
    const k = chip.dataset.chip; const f = state.f;
    if (k === 'core' || k === 'top' || k === 'lima') f[k] = !f[k];
    else if (k === 'consumo' || k === 'mineria') f.rubros = f.rubros.includes(k) ? f.rubros.filter((x) => x !== k) : [...f.rubros, k];
    else if (k === 'today') f.days = f.days === 1 ? 0 : 1;
    saveFilters(); state.shown = PAGE;
    if (state.tab === 'megusta' || state.tab === 'ajustes') setTab('parati'); else render();
    return;
  }
  if (t.closest('#openFilters')) return openFilters();
  if (t.closest('#status')) return openSources();
  if (t.closest('#refresh')) return refresh();
  if (t.closest('#more')) return showMore();
  if (t.closest('#clearQ')) { $('#q').value = ''; state.q = ''; $('#searchBox').classList.remove('has'); state.shown = PAGE; render(); return; }
  const nav = t.closest('#nav button');
  if (nav) return setTab(nav.dataset.tab);
  if (t.closest('#scrim')) return closeSheet();

  const fopt = t.closest('[data-fopt]');
  if (fopt) {
    const g = fopt.dataset.fopt; const val = fopt.dataset.val; const f = state.f;
    if (g === 'sort') f.sort = val;
    else if (g === 'days' || g === 'exp') f[g] = Number(val);
    else f[g] = f[g].includes(val) ? f[g].filter((x) => x !== val) : [...f[g], val];
    const single = g === 'sort' || g === 'days' || g === 'exp';
    fopt.parentElement.querySelectorAll('[data-fopt]').forEach((b) => {
      b.setAttribute('aria-pressed', single ? String(f[g]) === b.dataset.val : f[g].includes(b.dataset.val));
    });
    saveFilters(); updateApplyBtn(); state.shown = PAGE; render();
    return;
  }
  const dv = t.closest('[data-dvote]');
  if (dv) return doVote(dv.dataset.id, Number(dv.dataset.dvote));

  const act = t.closest('[data-act]')?.dataset.act;
  if (act) return action(act, t);

  const vb = t.closest('.vote');
  if (vb) { const id = vb.closest('.card').dataset.id; return doVote(id, Number(vb.dataset.vote)); }
  if (t.closest('a')) return;
  const card = t.closest('.card');
  if (card && !swipeState.moved) openDetail(card.dataset.id);
});

document.addEventListener('change', (e) => {
  const tog = e.target.closest('[data-ftog]');
  if (!tog) return;
  state.f[tog.dataset.ftog] = tog.checked;
  saveFilters(); updateApplyBtn(); state.shown = PAGE; render();
});

async function action(act) {
  if (act === 'close') return closeSheet();
  if (act === 'refresh') return refresh();
  if (act === 'reset') {
    const keep = { hideNo: state.f.hideNo };
    state.f = Object.assign(defaultFilters(), keep); saveFilters(); state.shown = PAGE;
    if (state.sheet === 'filters') { closeSheet(); }
    $('#q').value = ''; state.q = ''; $('#searchBox').classList.remove('has');
    return render();
  }
  if (act === 'copyfb') return copyForClaude();
  if (act === 'resetfb') {
    if (!confirm('¿Borrar todos tus votos? La app vuelve a ordenar sin tus preferencias.')) return;
    const now = Date.now();
    for (const id of Object.keys(state.fb.items)) state.fb.items[id] = { ...state.fb.items[id], v: 0, t: now };
    LS.set('fb', state.fb); computeWeights(); scheduleSync(); render(); toast('Votos borrados.');
    return;
  }
  if (act === 'savetoken') {
    const v = ($('#tok')?.value || '').trim();
    if (!v) return toast('Pega el token primero.');
    state.token = v;
    try {
      const repo = await gh(`/repos/${CFG.owner}/${CFG.repo}`);
      if (repo.permissions && !repo.permissions.push) throw Object.assign(new Error('perm'), { status: 403 });
      LS.set('gh', v); render(); toast('GitHub conectado. El botón Actualizar ya busca al instante.');
      syncFeedback().catch(() => {});
    } catch (e) {
      state.token = '';
      toast(e.status === 401 ? 'GitHub rechazó ese token. Cópialo de nuevo.' : 'El token no tiene acceso a este repositorio. Revisa el paso 2.');
    }
    return;
  }
  if (act === 'testtoken') {
    try {
      await gh(`/repos/${CFG.owner}/${CFG.repo}/actions/workflows/${CFG.workflow}`);
      toast('Conexión correcta.');
    } catch (e) { toast(e.status === 401 ? 'El token venció o fue revocado.' : 'Falta el permiso de Actions en el token.'); }
    return;
  }
  if (act === 'deltoken') { state.token = ''; LS.del('gh'); render(); toast('GitHub desconectado de este celular.'); return; }
  if (act === 'install' && state.installEvt) { state.installEvt.prompt(); state.installEvt = null; return; }
}

function copyForClaude() {
  const items = Object.values(state.fb.items).filter((x) => x.v === 1 || x.v === -1).sort((a, b) => b.t - a.t);
  const line = (it) => `- ${it.snap.title}, ${it.snap.company} (${CAT[it.snap.cat] || it.snap.cat}, ${RUBRO[it.snap.rubro] || it.snap.rubro}${it.snap.exp != null ? ', pide ' + expLabel(it.snap.exp) : ''})`;
  const { pos, neg } = patternTop(8);
  const txt = [
    `Mis votos en el Radar de empleos (${items.length}):`, '',
    'Me gustan:', ...items.filter((x) => x.v === 1).map(line), '',
    'No me interesan:', ...items.filter((x) => x.v === -1).map(line), '',
    `Patrón: sube ${pos.map(([f]) => featLabel(f)).join(', ') || '—'}; baja ${neg.map(([f]) => featLabel(f)).join(', ') || '—'}.`,
  ].join('\n');
  navigator.clipboard?.writeText(txt).then(() => toast('Copiado. Pégalo en tu chat con Claude.'), () => {
    openSheet(`<header><h2 id="sheetTitle">Tus votos</h2><button class="x" data-act="close" aria-label="Cerrar">${I.x}</button></header><div class="body"><p class="note">Mantén presionado para copiar.</p><textarea style="width:100%;height:50dvh;border-radius:10px;padding:10px;border:1px solid var(--line-2);background:var(--paper)">${esc(txt)}</textarea></div>`, 'copy');
  });
}

// búsqueda con pausa corta
let qTimer;
$('#q').addEventListener('input', (e) => {
  clearTimeout(qTimer);
  $('#searchBox').classList.toggle('has', !!e.target.value);
  qTimer = setTimeout(() => {
    state.q = e.target.value; state.shown = PAGE;
    if (state.tab === 'ajustes') setTab('parati'); else render();
  }, 180);
});
$('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

window.addEventListener('popstate', () => { if (state.sheet) closeSheet(true); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.sheet) closeSheet(); });
window.addEventListener('scroll', () => { $('#bar').classList.toggle('scrolled', window.scrollY > 40); }, { passive: true });

// ------------------------------------------------------------------ gestos: deslizar tarjeta
const swipeState = { id: null, x0: 0, y0: 0, dx: 0, dir: null, moved: false, el: null, wrap: null };
document.addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.card');
  if (!card || e.target.closest('button,a') || e.pointerType === 'mouse' && e.button !== 0) return;
  Object.assign(swipeState, { id: card.dataset.id, x0: e.clientX, y0: e.clientY, dx: 0, dir: null, moved: false, el: card, wrap: card.parentElement });
});
document.addEventListener('pointermove', (e) => {
  const s = swipeState;
  if (!s.el) return;
  const dx = e.clientX - s.x0; const dy = e.clientY - s.y0;
  if (!s.dir) {
    if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
    s.dir = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'h' : 'v';
    if (s.dir === 'h') { s.el.classList.add('dragging'); try { s.el.setPointerCapture(e.pointerId); } catch { /* */ } }
  }
  if (s.dir !== 'h') return;
  s.moved = true; s.dx = dx;
  s.el.style.transform = `translateX(${dx}px) rotate(${dx / 60}deg)`;
  s.wrap.classList.toggle('hint-yes', dx > 40); s.wrap.classList.toggle('hint-no', dx < -40);
});
function endSwipe() {
  const s = swipeState;
  if (!s.el) return;
  const { el, wrap, dx, id, dir } = s;
  s.el = null;
  if (dir !== 'h') { s.moved = false; return; }
  el.classList.remove('dragging');
  el.style.transform = '';
  wrap.classList.remove('hint-yes', 'hint-no');
  if (dx > 90) doVote(id, 1, true);
  else if (dx < -90) doVote(id, -1, true);
  setTimeout(() => { s.moved = false; }, 60);
}
document.addEventListener('pointerup', endSwipe);
document.addEventListener('pointercancel', endSwipe);

// ------------------------------------------------------------------ gestos: jalar para actualizar
(() => {
  let y0 = null, pull = 0;
  const ptr = $('#ptr');
  document.addEventListener('touchstart', (e) => {
    if (state.sheet || state.tab === 'ajustes' || window.scrollY > 0 || state.refreshing) { y0 = null; return; }
    y0 = e.touches[0].clientY; pull = 0;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (y0 == null || swipeState.dir === 'h') return;
    pull = Math.max(0, e.touches[0].clientY - y0);
    if (pull > 8 && window.scrollY <= 0) {
      const h = Math.min(64, pull * 0.45);
      ptr.style.transition = 'none'; ptr.style.height = h + 'px';
      ptr.textContent = h >= 54 ? 'Suelta para actualizar' : 'Jala para actualizar';
    }
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (y0 == null) return;
    const go = pull * 0.45 >= 54;
    ptr.style.transition = ''; ptr.style.height = '0';
    y0 = null;
    if (go) refresh();
  });
})();

// ------------------------------------------------------------------ inicio
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.installEvt = e; if (state.tab === 'ajustes') render(); });

async function boot() {
  computeWeights();
  try { const cached = JSON.parse(localStorage.getItem('radar:doc') || 'null'); if (cached) setDoc(cached, { save: false }); } catch { /* */ }
  render();
  try { await loadJobs(); } catch { if (!state.doc) toast('No se pudo descargar la lista. Revisa tu conexión.', 'Reintentar', () => location.reload()); }
  render();
  pullRemoteFeedback().then(() => render()).catch(() => {});
  // la próxima visita marca como "Nuevo" lo que llegue después de ahora
  setTimeout(() => LS.set('lastVisit', state.doc?.updated || new Date().toISOString()), 4000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
})();
