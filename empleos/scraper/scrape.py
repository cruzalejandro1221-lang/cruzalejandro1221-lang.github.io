"""Radar de Empleos — recolector multi-bolsa (corre en GitHub Actions).

Fuentes: LinkedIn (API pública de invitados), Computrabajo, Bumeran e Indeed (mejor esfuerzo).
Filtra con rules.py, puntúa, aprende de feedback.json (likes/dislikes de la app) y escribe
empleos/data/jobs.json conservando el historial (first_seen) de corridas anteriores.

Uso: python empleos/scraper/scrape.py [--quick]
"""
from __future__ import annotations

import json
import os
import random
import re
import sys
import time
import traceback
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urljoin

import requests
from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).parent))
import rules as R  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
JOBS_FILE = DATA / "jobs.json"
FEEDBACK_FILE = DATA / "feedback.json"
CACHE_FILE = DATA / "cache.json"      # descripciones completas (no las carga la app)

NOW = datetime.now(timezone.utc)
QUICK = "--quick" in sys.argv
MAX_AGE_DAYS = 45          # avisos más antiguos se descartan (60 si es empresa objetivo)
KEEP_UNSEEN_DAYS = 6       # si una corrida no lo vuelve a ver, se mantiene unos días

LINKEDIN_PERU_GEO = "102927786"   # "location=Perú" no funciona: LinkedIn devuelve avisos de EE. UU.
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

# ------------------------------------------------------------------ búsquedas
CORE_QUERIES = [
    "analista comercial", "analista de planeamiento", "analista de planeamiento comercial",
    "analista de planeación", "analista de planeamiento de demanda", "analista de demanda",
    "demand planner", "analista de ventas", "analista de inteligencia comercial",
    "analista de categoría", "analista de trade marketing", "analista revenue management",
    "analista de pricing", "commercial analyst", "sales analyst", "analista S&OP",
    "analista de gestión comercial", "analista canal moderno", "analista de planeamiento financiero",
]
COMPANY_QUERIES = [
    "Gloria", "Laive", "Alicorp", "Nestlé", "Backus", "Molitalia", "Bimbo", "San Fernando",
    "La Calera", "Antamina", "Cerro Verde", "Arca Continental Lindley", "AJE", "PepsiCo",
    "Kimberly-Clark", "Procter & Gamble", "Unilever", "Mondelez", "Colgate", "Belcorp",
    "Southern Peru", "Las Bambas", "Ajinomoto", "Softys", "Redondos", "Yanbal", "Natura",
    "Coca-Cola", "Diageo", "Buenaventura", "Nexa", "Minsur", "Quellaveco",
]
CT_SLUGS = [
    "analista-comercial", "analista-de-planeamiento", "analista-de-planeamiento-comercial",
    "analista-de-planeamiento-de-la-demanda", "analista-de-demanda", "demand-planner",
    "analista-de-ventas", "analista-de-inteligencia-comercial", "analista-de-categoria",
    "analista-de-trade-marketing", "analista-de-revenue-management", "analista-de-pricing",
    "analista-de-gestion-comercial", "analista-de-planeamiento-financiero",
    "analista-de-planificacion", "analista-comercial-consumo-masivo",
]
BM_QUERIES = [
    "analista comercial", "analista de planeamiento", "analista de planeación",
    "planeamiento comercial", "analista de demanda", "demand planner", "analista de ventas",
    "inteligencia comercial", "analista de categoría", "trade marketing", "revenue management",
    "analista de pricing", "gestión comercial", "planeamiento financiero",
    "Gloria", "Laive", "Alicorp", "Nestlé", "Backus", "Molitalia", "Bimbo", "San Fernando",
    "Antamina", "Cerro Verde", "Lindley", "AJE", "Kimberly", "Unilever", "Belcorp", "Yanbal",
]
if QUICK:
    CORE_QUERIES, COMPANY_QUERIES = CORE_QUERIES[:8], COMPANY_QUERIES[:10]
    CT_SLUGS, BM_QUERIES = CT_SLUGS[:6], BM_QUERIES[:14]


def log(*a):
    print(*a, flush=True)


def session(extra: dict | None = None) -> requests.Session:
    s = requests.Session()
    s.headers.update({
        "User-Agent": UA,
        "Accept-Language": "es-PE,es;q=0.9,en;q=0.8",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    })
    if extra:
        s.headers.update(extra)
    return s


def pause(a=0.6, b=1.4):
    time.sleep(random.uniform(a, b))


def get(s: requests.Session, url: str, tries: int = 3, **kw) -> requests.Response | None:
    for i in range(tries):
        try:
            r = s.get(url, timeout=25, **kw)
        except requests.RequestException as e:
            log("  red:", type(e).__name__, url[:90])
            pause(2, 4)
            continue
        if r.status_code == 429 or r.status_code >= 500:
            wait = 5 + 4 * i
            log(f"  HTTP {r.status_code}, espero {wait}s")
            time.sleep(wait)
            continue
        return r
    return None


def blocked(r: requests.Response | None) -> bool:
    if r is None:
        return True
    if r.status_code in (401, 403, 999):
        return True
    t = r.text[:3000].lower()
    return "just a moment" in t or "cf-chl" in t or "captcha" in t or "attention required" in t


# ------------------------------------------------------------------ LinkedIn
def scrape_linkedin(known: dict) -> tuple[list[dict], dict]:
    s = session()
    deadline = time.time() + (150 if QUICK else 420)   # LinkedIn limita: no esperar de más
    out: dict[str, dict] = {}
    st = {"ok": False, "count": 0, "error": None, "requests": 0}
    queries = [(q, 2) for q in CORE_QUERIES] + [(f"analista {c}", 1) for c in COMPANY_QUERIES]
    fails = 0
    for q, pages in queries:
        if time.time() > deadline:
            log("  LinkedIn: se acabó el tiempo, sigo con lo encontrado")
            break
        for p in range(pages):
            url = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?" + urlencode(
                {"keywords": q, "geoId": LINKEDIN_PERU_GEO, "f_TPR": "r604800", "start": p * 10})
            r = get(s, url)
            st["requests"] += 1
            if blocked(r) or r.status_code != 200:
                fails += 1
                log(f"  LinkedIn '{q}' p{p}: {'sin respuesta' if r is None else r.status_code}")
                if fails >= 6:
                    st["error"] = "LinkedIn está limitando las consultas"
                    break
                continue
            soup = BeautifulSoup(r.text, "lxml")
            cards = soup.select("[data-entity-urn]")
            for c in cards:
                jid = c["data-entity-urn"].split(":")[-1]
                t_title = c.select_one(".base-search-card__title")
                title = t_title.get_text(strip=True) if t_title else ""
                comp_el = c.select_one(".base-search-card__subtitle")
                loc_el = c.select_one(".job-search-card__location")
                t_el = c.select_one("time")
                out.setdefault(jid, {
                    "id": f"li-{jid}", "src": "linkedin", "title": title,
                    "company": comp_el.get_text(strip=True) if comp_el else "",
                    "loc": loc_el.get_text(strip=True) if loc_el else "",
                    "date": t_el.get("datetime", "") if t_el else "",
                    "url": f"https://www.linkedin.com/jobs/view/{jid}/",
                    "desc": "", "mod": "",
                })
            if len(cards) < 10:
                break
            pause()
        if st["error"]:
            break
    # detalle solo de los nuevos que pasan el filtro de título
    details = 0
    for jid, j in out.items():
        ok, _ = R.title_ok(j["title"])
        if not ok:
            continue
        prev = known.get(j["id"])
        if prev and prev.get("desc_full"):
            j["desc"] = prev["desc_full"]
            j["mod"] = prev.get("mod", "")
            j["seniority"] = prev.get("seniority", "")
            continue
        if details >= (25 if QUICK else 140) or time.time() > deadline:
            continue
        r = get(s, f"https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{jid}", tries=2)
        details += 1
        if r is None or r.status_code != 200:
            continue
        sp = BeautifulSoup(r.text, "lxml")
        d = sp.select_one(".show-more-less-html__markup") or sp.select_one(".description__text")
        j["desc"] = d.get_text(" ", strip=True) if d else ""
        crit = {}
        for li in sp.select(".description__job-criteria-item"):
            h = li.select_one(".description__job-criteria-subheader")
            v = li.select_one(".description__job-criteria-text")
            if h and v:
                crit[R.norm(h.get_text())] = v.get_text(strip=True)
        j["seniority"] = crit.get("nivel de antiguedad") or crit.get("seniority level") or ""
        pause(0.8, 1.6)
    st["count"] = len(out)
    st["ok"] = len(out) > 0
    if not st["ok"] and not st["error"]:
        st["error"] = "No respondió"
    return list(out.values()), st


# ------------------------------------------------------------------ Computrabajo
def scrape_computrabajo(known: dict) -> tuple[list[dict], dict]:
    s = session()
    base = "https://pe.computrabajo.com"
    out: dict[str, dict] = {}
    st = {"ok": False, "count": 0, "error": None, "requests": 0}
    fails = 0
    for slug in CT_SLUGS:
        for p in (1, 2):
            url = f"{base}/trabajo-de-{slug}?pubdate=7" + (f"&p={p}" if p > 1 else "")
            r = get(s, url)
            st["requests"] += 1
            if blocked(r) or r.status_code != 200:
                fails += 1
                log(f"  Computrabajo {slug} p{p}: {'sin respuesta' if r is None else r.status_code}")
                if fails >= 4:
                    st["error"] = "Computrabajo bloqueó la consulta"
                break
            soup = BeautifulSoup(r.text, "lxml")
            arts = soup.select("article.box_offer")
            for a in arts:
                oid = a.get("data-id") or a.get("id")
                link = a.select_one("h2 a")
                if not oid or not link:
                    continue
                comp = a.select_one("[offer-grid-article-company-url]") or a.select_one("p.fs16 a")
                ps = a.select("p.fs16")
                loc_el = (ps[1] if len(ps) > 1 else ps[0]).select_one("span.mr10") if ps else None
                mod_el = a.select_one("div.fs13")
                ago_el = a.select_one("p.fc_aux")
                out.setdefault(oid, {
                    "id": f"ct-{oid}", "src": "computrabajo", "title": link.get_text(strip=True),
                    "company": comp.get_text(strip=True) if comp else "",
                    "loc": loc_el.get_text(strip=True) if loc_el else "",
                    "mod": R.modality(mod_el.get_text(" ", strip=True)) if mod_el else "",
                    "salary_txt": mod_el.get_text(" ", strip=True) if mod_el else "",
                    "date": ago_to_date(ago_el.get_text(" ", strip=True) if ago_el else ""),
                    "url": urljoin(base, link["href"].split("#")[0]), "desc": "",
                })
            if len(arts) < 20:
                break
            pause()
        if st["error"]:
            break
    details = 0
    for oid, j in out.items():
        ok, _ = R.title_ok(j["title"])
        if not ok:
            continue
        prev = known.get(j["id"])
        if prev and prev.get("desc_full"):
            j["desc"], j["date"] = prev["desc_full"], prev.get("date") or j["date"]
            continue
        if details >= (25 if QUICK else 90):
            continue
        r = get(s, j["url"], tries=2)
        details += 1
        if r is None or r.status_code != 200:
            continue
        sp = BeautifulSoup(r.text, "lxml")
        for sc in sp.select('script[type="application/ld+json"]'):
            try:
                o = json.loads(sc.string or "{}")
            except json.JSONDecodeError:
                continue
            for g in (o.get("@graph") or [o]):
                if isinstance(g, dict) and g.get("@type") == "JobPosting":
                    j["desc"] = BeautifulSoup(g.get("description") or "", "lxml").get_text(" ", strip=True)
                    if g.get("datePosted"):
                        j["date"] = g["datePosted"]
                    org = g.get("hiringOrganization") or {}
                    if isinstance(org, dict) and org.get("name") and not j["company"]:
                        j["company"] = org["name"]
        if not j["desc"]:
            box = sp.select_one('[div-link="oferta"]')
            j["desc"] = box.get_text(" ", strip=True) if box else ""
        pause(0.5, 1.2)
    st["count"] = len(out)
    st["ok"] = len(out) > 0
    if not st["ok"] and not st["error"]:
        st["error"] = "No respondió"
    return list(out.values()), st


def ago_to_date(txt: str) -> str:
    t = R.norm(txt)
    d = NOW
    m = re.search(r"(\d+)\s*(minuto|hora|dia|semana|mes)", t)
    if "ayer" in t:
        d = NOW - timedelta(days=1)
    elif m:
        n, u = int(m.group(1)), m.group(2)
        d = NOW - {"minuto": timedelta(minutes=n), "hora": timedelta(hours=n), "dia": timedelta(days=n),
                   "semana": timedelta(weeks=n), "mes": timedelta(days=30 * n)}[u]
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


# ------------------------------------------------------------------ Bumeran
def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", R.norm(s)).strip("-")[:90] or "empleo"


def scrape_bumeran(known: dict) -> tuple[list[dict], dict]:
    s = session()
    base = "https://www.bumeran.com.pe"
    st = {"ok": False, "count": 0, "error": None, "requests": 0}
    out: dict[str, dict] = {}
    get(s, base + "/empleos-busqueda-analista-comercial.html", tries=1)  # cookies
    hdr = {"x-site-id": "BMPE", "Content-Type": "application/json", "Accept": "application/json",
           "Origin": base, "Referer": base + "/empleos-busqueda-analista-comercial.html"}
    fails = 0
    for q in BM_QUERIES:
        for p in (0, 1):
            body = {"filtros": [], "busquedaExtendida": False, "tipoDetalle": "full", "withHome": False,
                    "internacional": False, "query": q}
            try:
                r = s.post(f"{base}/api/avisos/searchV2?pageSize=20&page={p}&sort=RECIENTES",
                           json=body, headers=hdr, timeout=25)
                st["requests"] += 1
            except requests.RequestException:
                r = None
            if r is None or r.status_code != 200:
                fails += 1
                log(f"  Bumeran '{q}' p{p}: {'sin respuesta' if r is None else r.status_code}")
                if fails >= 4:
                    st["error"] = "Bumeran bloqueó la consulta"
                break
            try:
                content = r.json().get("content") or []
            except ValueError:
                fails += 1
                break
            for o in content:
                oid = str(o.get("id"))
                if oid in out:
                    continue
                desc = BeautifulSoup(o.get("detalle") or "", "lxml").get_text(" ", strip=True)
                fecha = o.get("fechaHoraPublicacion") or o.get("fechaPublicacion") or ""
                out[oid] = {
                    "id": f"bm-{oid}", "src": "bumeran", "title": (o.get("titulo") or "").strip(),
                    "company": "Confidencial" if o.get("confidencial") else (o.get("empresa") or "").strip(),
                    "loc": o.get("localizacion") or "", "mod": R.modality(o.get("modalidadTrabajo") or ""),
                    "date": bm_date(fecha), "desc": desc,
                    "url": f"{base}/empleos/{slugify(o.get('titulo') or '')}-{oid}.html",
                }
            if len(content) < 20:
                break
            pause(0.4, 1.0)
        if st["error"]:
            break
    st["count"] = len(out)
    st["ok"] = len(out) > 0
    if not st["ok"] and not st["error"]:
        st["error"] = "No respondió"
    return list(out.values()), st


def bm_date(s: str) -> str:
    for fmt in ("%d-%m-%Y %H:%M:%S", "%d-%m-%Y"):
        try:
            d = datetime.strptime(s, fmt).replace(tzinfo=timezone(timedelta(hours=-5)))
            return d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        except ValueError:
            pass
    return ""


# ------------------------------------------------------------------ Indeed (mejor esfuerzo)
def scrape_indeed(known: dict) -> tuple[list[dict], dict]:
    s = session()
    st = {"ok": False, "count": 0, "error": None, "requests": 0}
    out: dict[str, dict] = {}
    for q in ["analista comercial", "analista de planeamiento", "analista de demanda", "analista de categoria"]:
        r = get(s, "https://pe.indeed.com/jobs?" + urlencode({"q": q, "l": "Perú", "fromage": 7, "sort": "date"}), tries=1)
        st["requests"] += 1
        if blocked(r) or r.status_code != 200:
            st["error"] = "Indeed bloquea consultas automáticas (ábrelo desde 'Buscar en más bolsas')"
            break
        m = re.search(r'window\.mosaic\.providerData\["mosaic-provider-jobcards"\]\s*=\s*(\{.*?\});', r.text, re.S)
        if not m:
            continue
        try:
            data = json.loads(m.group(1))
            results = data["metaData"]["mosaicProviderJobCardsModel"]["results"]
        except (ValueError, KeyError):
            continue
        for o in results:
            jk = o.get("jobkey")
            if not jk or jk in out:
                continue
            ts = o.get("pubDate")
            out[jk] = {
                "id": f"in-{jk}", "src": "indeed", "title": o.get("displayTitle") or o.get("title") or "",
                "company": o.get("company") or "", "loc": o.get("formattedLocation") or "",
                "date": datetime.fromtimestamp(ts / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if ts else "",
                "desc": BeautifulSoup(o.get("snippet") or "", "lxml").get_text(" ", strip=True),
                "url": f"https://pe.indeed.com/viewjob?jk={jk}", "mod": "",
            }
        pause()
    st["count"] = len(out)
    st["ok"] = len(out) > 0
    return list(out.values()), st


# ------------------------------------------------------------------ armado
def build_job(raw: dict, prev: dict | None) -> dict | None:
    ok, why_not = R.title_ok(raw["title"])
    if not ok:
        return None
    if raw["src"] == "linkedin" and raw.get("loc") and not re.search(r"per[uú]", raw["loc"], re.I):
        return None
    desc = raw.get("desc") or (prev or {}).get("desc_full", "")
    if re.search(r"practicante|practicas|internship", R.norm(raw.get("seniority", ""))):
        return None
    if R.norm(raw.get("seniority", "")) in ("director", "ejecutivo", "executive"):
        return None
    exp = R.parse_experience(desc)
    if exp is not None and exp > 5:
        return None  # Daniel: nada que pida más de 5 años
    rubro, top, top_name, rubro_co = R.company_info(raw.get("company", ""), desc)
    date = raw.get("date") or (prev or {}).get("date") or ""
    if len(date) == 10:
        date += "T12:00:00Z"
    job = {
        "id": raw["id"], "src": raw["src"], "title": raw["title"].strip(),
        "company": raw.get("company", "").strip() or "Empresa confidencial",
        "loc": raw.get("loc", "").strip(), "mod": raw.get("mod") or R.modality(desc),
        "date": date, "url": raw["url"],
        "cat": R.classify(raw["title"]), "core": R.is_core(raw["title"]),
        "rubro": rubro, "rubro_co": rubro_co, "top": top, "top_name": top_name,
        "exp": exp, "salary": R.parse_salary((raw.get("salary_txt") or "") + " " + desc[:3000]),
        "summary": R.summarize(desc), "detail": R.summarize(desc, 900),
        "desc_full": desc[:5000], "seniority": raw.get("seniority", ""),
        "first_seen": (prev or {}).get("first_seen") or NOW.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "last_seen": NOW.strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    job["age_days"] = R.age_days(job["date"] or job["first_seen"], NOW)
    if job["age_days"] is not None and job["age_days"] > (60 if top else MAX_AGE_DAYS):
        return None
    return job


def dedupe(jobs: list[dict]) -> list[dict]:
    """Mismo puesto en varias bolsas -> una sola tarjeta con enlaces alternativos."""
    prio = {"linkedin": 0, "bumeran": 1, "computrabajo": 2, "indeed": 3}
    by_key: dict[str, dict] = {}
    for j in sorted(jobs, key=lambda x: prio.get(x["src"], 9)):
        key = re.sub(r"[^a-z0-9]", "", R.norm(j["title"]))[:60] + "|" + re.sub(r"[^a-z0-9]", "", R.norm(j["company"]))[:20]
        if key in by_key:
            k = by_key[key]
            alts = k.setdefault("alts", [])
            if j["src"] != k["src"] and all(a["src"] != j["src"] for a in alts):
                alts.append({"src": j["src"], "url": j["url"]})
            if not k.get("exp") and j.get("exp") is not None:
                k["exp"] = j["exp"]
            if len(k.get("summary", "")) < 60 and j.get("summary"):
                k["summary"] = j["summary"]
            continue
        by_key[key] = j
    return list(by_key.values())


def load_json(p: Path, default):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def main():
    known, feedback, weights = load_state()
    log(f"Historial: {len(known)} avisos · feedback: {len(feedback)} votos")

    raws, sources = [], {}
    for name, fn in [("linkedin", scrape_linkedin), ("computrabajo", scrape_computrabajo),
                     ("bumeran", scrape_bumeran), ("indeed", scrape_indeed)]:
        log(f"\n== {name}")
        t0 = time.time()
        try:
            items, st = fn(known)
        except Exception as e:  # una fuente caída no tumba las demás
            traceback.print_exc()
            items, st = [], {"ok": False, "count": 0, "error": f"{type(e).__name__}: {e}"[:160]}
        st["secs"] = round(time.time() - t0)
        sources[name] = st
        raws += items
        log(f"   {name}: {st}")
    assemble(raws, sources, known, feedback, weights)


def load_state():
    DATA.mkdir(parents=True, exist_ok=True)
    prev_doc = load_json(JOBS_FILE, {"jobs": []})
    cache = load_json(CACHE_FILE, {})
    known = {}
    for j in prev_doc.get("jobs", []):
        j = dict(j)
        c = cache.get(j["id"]) or {}
        j["desc_full"], j["seniority"] = c.get("d", ""), c.get("s", "")
        known[j["id"]] = j
    feedback = load_json(FEEDBACK_FILE, {}).get("items", {})
    return known, feedback, R.learned_weights(feedback)


def assemble(raws, sources, known, feedback, weights):
    DATA.mkdir(parents=True, exist_ok=True)
    seen_ids, jobs = set(), []
    for raw in raws:
        if raw["id"] in seen_ids:
            continue
        seen_ids.add(raw["id"])
        j = build_job(raw, known.get(raw["id"]))
        if j:
            jobs.append(j)

    # conservar avisos recientes que esta corrida no vio (p.ej. si una bolsa falló)
    for jid, old in known.items():
        if jid in seen_ids or not R.title_ok(old.get("title", ""))[0]:
            continue
        src_ok = sources.get(old.get("src"), {}).get("ok")
        last = R.age_days(old.get("last_seen"), NOW) or 0
        age = R.age_days(old.get("date") or old.get("first_seen"), NOW)
        if (not src_ok or last <= KEEP_UNSEEN_DAYS) and (age is None or age <= MAX_AGE_DAYS):
            old = dict(old)
            old["age_days"] = age
            old["stale"] = bool(src_ok)
            jobs.append(old)

    jobs = dedupe(jobs)
    for j in jobs:
        j["base"], j["why"] = R.base_score(j)
        j["score"] = max(0, min(100, j["base"] + R.pref_points(j, weights)))
        j["new"] = (R.age_days(j["first_seen"], NOW) or 0) < 1 and j["id"] not in known
    jobs.sort(key=lambda j: (-j["score"], j.get("age_days") or 99))

    cache = {j["id"]: {"d": j.get("desc_full", ""), "s": j.get("seniority", "")} for j in jobs if j.get("desc_full")}
    for j in jobs:
        j.pop("desc_full", None)
        j.pop("seniority", None)
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    doc = {
        "updated": NOW.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources": sources,
        "learned_from": len(feedback),
        "count": len(jobs),
        "jobs": jobs,
    }
    JOBS_FILE.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log(f"\nOK: {len(jobs)} avisos guardados. Nuevos: {sum(1 for j in jobs if j['new'])}")


if __name__ == "__main__":
    main()
