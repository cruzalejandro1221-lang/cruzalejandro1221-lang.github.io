"""Radar de trabajo — busca avisos en 5 fuentes y escribe papa/data/avisos.json (lo lee la app /papa).

Fuentes: EmpleosMinería, Bumeran, Computrabajo, LinkedIn (consulta pública) y convocatorias del Estado.
Corre en GitHub Actions (.github/workflows/radar-papa.yml).

Un aviso solo queda en la lista si en esta corrida:
  1. apareció en los resultados vigentes de su bolsa, o se abrió su página y sigue activa;
  2. su enlace es https y de una bolsa conocida (SITIOS);
  3. no venció su plazo ni su página dice "finalizado", "ya no disponible", etc.;
  4. no pide pagos (inscripción, examen, uniforme...).
Si una bolsa no respondió, sus avisos se conservan 3 días como mucho, marcados como "sin revisar hoy".
"""
from __future__ import annotations

import json
import random
import re
import sys
import time
import traceback
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote_plus, urlencode, urljoin, urlsplit

import requests
from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).parent))
import reglas as R  # noqa: E402

DATA = Path(__file__).resolve().parent.parent / "data"
SALIDA, CACHE = DATA / "avisos.json", DATA / "cache.json"
NOW = datetime.now(timezone.utc)
LIMA = timezone(timedelta(hours=-5))
ISO = "%Y-%m-%dT%H:%M:%SZ"
MAX_DIAS, GRACIA_DIAS = 45, 3
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/131.0.0.0 Safari/537.36")

# únicos sitios a los que la app puede enviar (la app repite esta lista)
SITIOS = ("bumeran.com.pe", "computrabajo.com", "linkedin.com", "empleosmineria.pe",
          "convocatoriasdetrabajo.com", "laborum.pe", "indeed.com")
VENCIDO = re.compile(
    r"(aviso|oferta|vacante|convocatoria|empleo|proceso|puesto)( de \w+)?( ya)? (ha |fue |esta |se encuentra )?"
    r"(finaliz|expir|concluid|cerrad|vencid|caducad|despublicad)|ya no (esta|se encuentra) (disponible|vigente|activ)|"
    r"no longer accepting|ya no se aceptan|ya no acepta|ya no puede postular|pagina no encontrada")


def log(*a):
    print(*a, flush=True)


def sesion() -> requests.Session:
    s = requests.Session()
    s.headers.update({"User-Agent": UA, "Accept-Language": "es-PE,es;q=0.9,en;q=0.7",
                      "Accept": "text/html,application/xhtml+xml,*/*;q=0.8"})
    return s


def pausa(a=0.5, b=1.2):
    time.sleep(random.uniform(a, b))


def pedir(s, url, intentos=2, **kw):
    for i in range(intentos):
        try:
            r = s.get(url, timeout=25, **kw)
        except requests.RequestException as e:
            log("  red:", type(e).__name__, url[:90])
            pausa(2, 3)
            continue
        if r.status_code == 429 or r.status_code >= 500:
            time.sleep(4 + 4 * i)
            continue
        return r
    return None


def bien(r) -> bool:
    if r is None or r.status_code != 200:
        return False
    t = r.text[:3000].lower()
    return not ("just a moment" in t or "cf-chl" in t or "attention required" in t)


def sopa(r) -> BeautifulSoup:
    sp = BeautifulSoup(r.text, "lxml")
    return sp


def texto(el) -> str:
    return el.get_text(" ", strip=True) if el else ""


def seguro(url: str) -> bool:
    u = urlsplit(url or "")
    h = (u.hostname or "").lower()
    return u.scheme == "https" and any(h == d or h.endswith("." + d) for d in SITIOS)


def estado_nuevo():
    return {"ok": False, "n": 0, "error": None}


def cerrar(st, out):
    st["n"], st["ok"] = len(out), bool(out)
    if not out and not st["error"]:
        st["error"] = "No respondió"
    return list(out.values()), st


def fecha_rel(t: str) -> str:
    t = R.norm(t)
    m = re.search(r"(\d+)\s*(minuto|hora|dia|semana|mes)", t)
    d = NOW
    if "ayer" in t:
        d -= timedelta(days=1)
    elif m:
        n = int(m.group(1))
        d -= {"minuto": timedelta(minutes=n), "hora": timedelta(hours=n), "dia": timedelta(days=n),
              "semana": timedelta(weeks=n), "mes": timedelta(days=30 * n)}[m.group(2)]
    return d.strftime(ISO)


# ------------------------------------------------------------------ EmpleosMinería
def empleosmineria(previos):
    s, base = sesion(), "https://www.empleosmineria.pe/"
    out, st = {}, estado_nuevo()
    for ruta in R.EM_RUTAS:
        r = pedir(s, base + ruta)
        if not bien(r):
            log("  empleosmineria", ruta, r.status_code if r is not None else "-")
            continue
        for a in sopa(r).select("article"):
            link = a.select_one("h2 a[href]")
            m = re.search(r"/oferta-[^\"'?#]*-(\d+)$", link["href"]) if link else None
            if not m or m.group(1) in out:
                continue
            titulo = R.clean(texto(link))
            if not R.clasificar(titulo, "unidad minera"):
                continue
            lugar = a.select_one('a[href*="/trabajos-en-"]')
            emp = link.find_parent("h2").find_next("p")
            out[m.group(1)] = {
                "id": "em-" + m.group(1), "src": "empleosmineria", "title": titulo,
                "company": R.clean(texto(emp)) or "Empresa minera", "loc": R.clean(texto(lugar)),
                "date": "", "url": urljoin(base, link["href"]), "desc": re.sub(r"\s*(Ver trabajo|Publicado:.*)", "", R.clean(texto(a))), "minero": True}
        pausa()
    for k, j in list(out.items())[:60]:
        r = pedir(s, j["url"])
        if r is not None and r.status_code in (404, 410):
            del out[k]
            continue
        if not bien(r):
            continue
        sp = sopa(r)
        main = sp.select_one("main") or sp
        for x in main.select("script,style,ins,article"):
            x.decompose()
        cuerpo = texto(main)
        if VENCIDO.search(R.norm(cuerpo[:600])):
            del out[k]
            continue
        # el aviso original (Bumeran, Computrabajo, etc.) está bajo "Más información"
        for h in main.select("h2,h3,h4"):
            if "mas informacion" in R.norm(texto(h)):
                for lk in h.find_all_next("a", href=True, limit=3):
                    u = lk["href"].split("?utm")[0]
                    if seguro(u) and "empleosmineria.pe" not in u:
                        j["original"] = u
                        break
                break
        i = R.norm(cuerpo).find("formacion academica")
        fin = R.norm(cuerpo).find("mas informacion:")
        j["desc"] = cuerpo[max(i, 0): fin if fin > 0 else None][:5000]
        pausa(0.4, 0.9)
    return cerrar(st, out)


# ------------------------------------------------------------------ Bumeran
def bm_sesion():
    s, base = sesion(), "https://www.bumeran.com.pe"
    pedir(s, base + "/empleos-busqueda-relaciones-comunitarias.html", 1)
    s.headers.update({"x-site-id": "BMPE", "Content-Type": "application/json", "Accept": "application/json",
                      "Origin": base, "Referer": base + "/empleos-busqueda-relaciones-comunitarias.html"})
    return s


def bm_buscar(s, q, pag=0):
    try:
        r = s.post(f"https://www.bumeran.com.pe/api/avisos/searchV2?pageSize=20&page={pag}&sort=RECIENTES",
                   json={"filtros": [], "busquedaExtendida": False, "tipoDetalle": "full", "withHome": False,
                         "internacional": False, "query": q}, timeout=25)
        return r.json().get("content") or [] if r.status_code == 200 else None
    except (requests.RequestException, ValueError):
        return None


def bumeran(previos):
    s = bm_sesion()
    out, st, fallas = {}, estado_nuevo(), 0
    for q in R.BUSQUEDAS:
        for p in (0, 1):
            c = bm_buscar(s, q, p)
            if c is None:
                fallas += 1
                break
            for o in c:
                oid = str(o.get("id"))
                titulo = R.clean(o.get("titulo"))
                desc = texto(BeautifulSoup(o.get("detalle") or "", "lxml"))
                emp = "Empresa confidencial" if o.get("confidencial") else R.clean(o.get("empresa"))
                if oid in out or not R.clasificar(titulo, desc, emp):
                    continue
                f = ""
                for fmt in ("%d-%m-%Y %H:%M:%S", "%d-%m-%Y"):
                    try:
                        f = datetime.strptime(o.get("fechaHoraPublicacion") or o.get("fechaPublicacion") or "", fmt)
                        f = f.replace(tzinfo=LIMA).astimezone(timezone.utc).strftime(ISO)
                        break
                    except ValueError:
                        f = ""
                slug = re.sub(r"[^a-z0-9]+", "-", R.norm(titulo)).strip("-")[:90] or "empleo"
                out[oid] = {"id": "bm-" + oid, "src": "bumeran", "title": titulo, "company": emp,
                            "loc": R.clean(o.get("localizacion")), "date": f, "desc": desc,
                            "url": f"https://www.bumeran.com.pe/empleos/{slug}-{oid}.html"}
            if len(c) < 20:
                break
            pausa(0.4, 0.9)
        if fallas >= 5:
            st["error"] = "Bumeran no respondió"
            break
    return cerrar(st, out)


# ------------------------------------------------------------------ Computrabajo
def computrabajo(previos):
    s, base = sesion(), "https://pe.computrabajo.com"
    out, st, fallas = {}, estado_nuevo(), 0
    for slug in R.CT_SLUGS:
        r = pedir(s, f"{base}/trabajo-de-{slug}?pubdate=30")
        if not bien(r):
            fallas += 1
            if fallas >= 4:
                st["error"] = "Computrabajo no respondió"
                break
            continue
        for a in sopa(r).select("article.box_offer"):
            oid, link = a.get("data-id") or a.get("id"), a.select_one("h2 a[href]")
            if not oid or not link or oid in out:
                continue
            titulo = R.clean(texto(link))
            comp = a.select_one("[offer-grid-article-company-url]") or a.select_one("p.fs16 a")
            if not R.clasificar(titulo, "mina obra " if "miner" in slug or "obra" in slug else texto(a), texto(comp)):
                continue
            ps = a.select("p.fs16")
            loc = (ps[1] if len(ps) > 1 else ps[0]).select_one("span.mr10") if ps else None
            out[oid] = {"id": "ct-" + oid, "src": "computrabajo", "title": titulo,
                        "company": R.clean(texto(comp)) or "Empresa confidencial", "loc": R.clean(texto(loc)),
                        "date": fecha_rel(texto(a.select_one("p.fc_aux"))), "desc": "",
                        "extra": texto(a.select_one("div.fs13")),
                        "url": urljoin(base, link["href"].split("#")[0])}
        pausa()
    for k, j in list(out.items())[:90]:
        if (previos.get(j["id"]) or {}).get("d"):
            j["desc"], j["date"] = previos[j["id"]]["d"], previos[j["id"]].get("f") or j["date"]
            continue
        r = pedir(s, j["url"])
        if r is not None and r.status_code in (404, 410):
            del out[k]
            continue
        if not bien(r):
            continue
        sp = sopa(r)
        for sc in sp.select('script[type="application/ld+json"]'):
            try:
                o = json.loads(sc.string or "{}")
            except ValueError:
                continue
            for g in (o.get("@graph") or [o]) if isinstance(o, dict) else []:
                if isinstance(g, dict) and g.get("@type") == "JobPosting":
                    j["desc"] = texto(BeautifulSoup(g.get("description") or "", "lxml"))
                    j["date"] = g.get("datePosted") or j["date"]
                    tipo = g.get("employmentType")
                    j["extra"] = f"{j.get('extra', '')} {tipo if isinstance(tipo, str) else ''}"
        j["desc"] = j["desc"] or texto(sp.select_one('[div-link="oferta"]'))
        pausa(0.4, 1.0)
    return cerrar(st, out)


# ------------------------------------------------------------------ LinkedIn (consulta pública)
def linkedin(previos):
    s = sesion()
    out, st, fallas, tope = {}, estado_nuevo(), 0, time.time() + 300
    api = "https://www.linkedin.com/jobs-guest/jobs/api/"
    for q in R.BUSQUEDAS[:16]:
        if time.time() > tope or fallas >= 5:
            break
        r = pedir(s, api + "seeMoreJobPostings/search?" + urlencode(
            {"keywords": q, "geoId": "102927786", "f_TPR": "r2592000", "start": 0}))
        if not bien(r):
            fallas += 1
            continue
        for c in sopa(r).select("[data-entity-urn]"):
            jid = c["data-entity-urn"].split(":")[-1]
            titulo = R.clean(texto(c.select_one(".base-search-card__title")))
            emp = R.clean(texto(c.select_one(".base-search-card__subtitle")))
            loc = R.clean(texto(c.select_one(".job-search-card__location")))
            if jid in out or not re.search(r"per[uú]", loc, re.I) or not R.clasificar(titulo, "", emp):
                continue
            t = c.select_one("time")
            out[jid] = {"id": "li-" + jid, "src": "linkedin", "title": titulo, "company": emp, "loc": loc,
                        "date": t.get("datetime", "") if t else "", "desc": "",
                        "url": f"https://www.linkedin.com/jobs/view/{jid}/"}
        pausa(0.8, 1.6)
    for k, j in list(out.items()):
        if (previos.get(j["id"]) or {}).get("d"):
            j["desc"] = previos[j["id"]]["d"]
            continue
        if time.time() > tope:
            break
        r = pedir(s, api + "jobPosting/" + k, 1)
        if r is not None and r.status_code == 404:
            del out[k]
            continue
        if not bien(r):
            continue
        sp = sopa(r)
        if VENCIDO.search(R.norm(texto(sp.select_one(".top-card-layout") or sp)[:1500])):
            del out[k]
            continue
        j["desc"] = texto(sp.select_one(".show-more-less-html__markup") or sp.select_one(".description__text"))
        pausa(0.8, 1.6)
    if fallas >= 5 and not out:
        st["error"] = "LinkedIn está limitando las consultas"
    return cerrar(st, out)


# ------------------------------------------------------------------ Estado (convocatoriasdetrabajo.com)
MES = {m: i for i, m in enumerate("ene feb mar abr may jun jul ago sep oct nov dic".split(), 1)} | {"set": 9}


def plazo(t: str) -> str:
    m = re.search(r"vigente hasta:?\s*(\d{1,2}) (?:de )?([a-z]{3})\w*\.? (?:de )?(\d{4})", R.norm(t))
    if not m or m.group(2) not in MES:
        return ""
    return f"{m.group(3)}-{MES[m.group(2)]:02d}-{int(m.group(1)):02d}"


def estado(previos):
    s, base = sesion(), "https://www.convocatoriasdetrabajo.com/"
    out, st = {}, estado_nuevo()
    respondio = False
    for q in R.CDT_BUSQUEDAS:
        r = pedir(s, f"{base}buscar-empleo.php?q={quote_plus(q)}&dep=0")
        if not bien(r):
            log("  estado", q, r.status_code if r is not None else "-")
            continue
        respondio = True
        for a in sopa(r).select("article"):
            link = a.select_one("h2 a[href]")
            m = re.search(r"-(\d{4,})\.html$", link["href"]) if link else None
            if not m or m.group(1) in out:
                continue
            crudo, todo = R.clean(texto(link)), texto(a)
            titulo = re.sub(r"^[A-Z0-9 .\-/]*N[°º]\s*[\w\-/]+\s*:\s*", "", crudo)
            if not R.clasificar(titulo, todo):
                continue
            hasta = plazo(todo)
            if not hasta or hasta < NOW.astimezone(LIMA).strftime("%Y-%m-%d"):
                continue
            dep = re.search(r"Departamento\s+(.+?)\s+Vacantes", todo)
            out[m.group(1)] = {
                "id": "es-" + m.group(1), "src": "estado",
                "title": titulo.capitalize() if titulo.isupper() else titulo,
                "company": R.clean(texto(a.select_one("h3"))) or "Entidad del Estado",
                "loc": R.clean(dep.group(1)).title() if dep else "", "date": "", "until": hasta,
                "desc": todo, "ref": crudo, "url": urljoin(base, link["href"]),
                "locacion": bool(re.search(r"locacion|consultoria", R.norm(todo)))}
        pausa()
    for j in list(out.values())[:40]:
        r = pedir(s, j["url"])
        if not bien(r):
            continue
        sp = sopa(r)
        for x in sp.select("script,style,ins,nav,footer,article"):
            x.decompose()
        t = R.clean(texto(sp))
        i, f = t.find("Requisitos para el puesto"), t.find("Recomendaciones para postular")
        if i > 0:
            j["desc"] = (t[i: f if f > i else i + 4000])[:4500]
        pausa(0.4, 0.9)
    lista, st = cerrar(st, out)
    if respondio:  # puede haber cero convocatorias para el perfil: eso no es un error
        st["ok"], st["error"] = True, None
    return lista, st


# ------------------------------------------------------------------ revisión y armado
def sigue_activo(s, url: str) -> bool | None:
    """True/False si se pudo comprobar abriendo la página; None si no se pudo."""
    m = re.search(r"linkedin\.com/jobs/view/(\d+)", url)
    if m:
        url = "https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/" + m.group(1)
    r = pedir(s, url, 1)
    if r is not None and r.status_code in (404, 410):
        return False
    if not bien(r):
        return None
    sp = sopa(r)
    for x in sp.select("script,style,noscript"):
        x.decompose()
    t = R.norm(texto(sp))
    if VENCIDO.search(t[:2500]):
        return False
    return True if len(t) > 900 and "bumeran.com.pe" not in url else None


def revisar_originales(crudos):
    """Los avisos de EmpleosMinería enlazan al original: se comprueba y se manda directo allí."""
    s, bm = sesion(), None
    vivos = {j["url"].rsplit("-", 1)[-1] for j in crudos if j["src"] == "bumeran"}
    fuera = set()
    for j in crudos:
        u = j.get("original")
        if not u:
            continue
        m = re.search(r"bumeran\.com\.pe/.*-(\d{6,})\.html", u)
        if m:
            if f"{m.group(1)}.html" in vivos:
                activo = True
            else:
                bm = bm or bm_sesion()
                c = bm_buscar(bm, j["title"])
                activo = None if c is None else any(str(o.get("id")) == m.group(1) for o in c) or None
        else:
            activo = sigue_activo(s, u)
        if activo is False:
            fuera.add(j["id"])
        elif activo:
            j["url"], j["via"] = u, "empleosmineria"
        pausa(0.3, 0.7)
    return [j for j in crudos if j["id"] not in fuera], len(fuera)


def armar(c: dict, antes: dict | None, dudosos=frozenset()) -> dict | None:
    desc = c.get("desc") or ""
    todo = " ".join([c["title"], c["company"], desc, c.get("extra", "")])
    cat = R.clasificar(c["title"], ("unidad minera " if c.get("minero") else "") + desc, c["company"])
    if not cat or not seguro(c["url"]):
        return None
    ojo = R.avisos_cuidado(desc)
    if "dinero" in ojo:  # ningún trabajo serio cobra por postular
        return None
    if c["id"] in dudosos:
        ojo.append("confirmar")
    fecha = c.get("date") or ""
    if len(fecha) == 10:
        fecha += "T12:00:00Z"
    d = R.dias(fecha, NOW)
    if d is not None and d > MAX_DIAS:
        return None
    if c.get("until") and c["until"] < NOW.astimezone(LIMA).strftime("%Y-%m-%d"):
        return None
    tipos = R.tipos_contrato(desc + " " + c.get("extra", ""), c["src"] == "estado" and not c.get("locacion"))
    if c.get("locacion") and "honorarios" not in tipos:
        tipos.insert(0, "honorarios")
    j = {"id": c["id"], "src": c["src"], "title": c["title"], "company": c["company"], "loc": c.get("loc", ""),
         "reg": R.region(c.get("loc", ""), desc), "cat": cat, "date": fecha, "until": c.get("until", ""),
         "url": c["url"], "min": bool(c.get("minero") or R.MINERIA.search(R.norm(c["company"] + " " + c["title"]))
                                      or re.search(r"unidad minera|sector minero|(empresa|compania) minera", R.norm(desc))),
         "tipos": tipos, "est": R.estudios(desc), "exp": R.experiencia(desc), "pay": R.sueldo(todo),
         "ojo": ojo, "sum": R.resumen(desc),
         "first": (antes or {}).get("first") or NOW.strftime(ISO), "check": NOW.strftime(ISO)}
    if c.get("ref"):
        j["ref"] = c["ref"]
    j["fit"], j["why"] = R.puntaje(j, desc)
    return j


def genericos(crudos) -> set:
    """Avisos escritos con una plantilla genérica que se repite con empresas distintas: conviene confirmarlos."""
    return {c["id"] for c in crudos if re.search(r"resumen del puesto:? (buscamos|estamos en busca)", R.norm(c.get("desc")))}


PRIO = {"bumeran": 0, "computrabajo": 1, "linkedin": 2, "estado": 0, "empleosmineria": 3}


def mismo(a, b) -> bool:
    """El mismo puesto publicado en dos bolsas con el nombre de la empresa escrito distinto."""
    if a["src"] == b["src"] or a["reg"] != b["reg"]:
        return False
    ta, tb = (re.sub(r"[^a-z0-9]", "", R.norm(x["title"])) for x in (a, b))
    if ta != tb:
        return False
    genericas = {"minera", "compania", "sociedad", "empresa", "grupo", "consorcio", "contratistas", "generales", "confidencial"}
    pa, pb = ({w for w in re.findall(r"[a-z]{4,}", R.norm(x["company"])) if w not in genericas and w != "peru"} for x in (a, b))
    return bool(pa & pb)


def sin_repetir(js):
    llaves, out = {}, []
    for j in sorted(js, key=lambda x: PRIO.get(x["src"], 9)):
        bmid = re.search(r"bumeran\.com\.pe/.*-(\d{6,})\.html", j["url"])
        ks = [re.sub(r"[^a-z0-9]", "", R.norm(j["title"]))[:50] + "|" +
              re.sub(r"[^a-z0-9]", "", R.norm(j["company"]))[:14] + "|" + j["reg"]]
        if bmid:
            ks.append("bm" + bmid.group(1))
        ya = next((llaves[k] for k in ks if k in llaves), None) or next((k for k in out if mismo(j, k)), None)
        if ya:
            if j["min"] and not ya["min"]:
                ya["min"] = True
            for k in ("loc", "reg", "pay", "est"):
                ya[k] = ya[k] or j[k]
            continue
        for k in ks:
            llaves[k] = j
        out.append(j)
    return out


def leer(p, d):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return d


FUENTES = [("empleosmineria", empleosmineria), ("bumeran", bumeran), ("computrabajo", computrabajo),
           ("linkedin", linkedin), ("estado", estado)]


def main():
    DATA.mkdir(parents=True, exist_ok=True)
    anterior = {j["id"]: j for j in leer(SALIDA, {}).get("jobs", [])}
    cache = leer(CACHE, {})
    crudos, fuentes = [], {}
    for nombre, fn in FUENTES:
        t0 = time.time()
        try:
            xs, st = fn(cache)
        except Exception as e:  # una bolsa caída no tumba a las demás
            traceback.print_exc()
            xs, st = [], {"ok": False, "n": 0, "error": type(e).__name__}
        log(f"== {nombre}: {st} en {time.time() - t0:.0f}s")
        fuentes[nombre] = st
        crudos += xs
    crudos, vencidos = revisar_originales(crudos)
    guardar(crudos, fuentes, anterior, vencidos)


def guardar(crudos, fuentes, anterior, vencidos=0):
    js, vistos, cache = [], set(), {}
    dudosos = genericos(crudos)
    for c in crudos:
        if c["id"] in vistos:
            continue
        vistos.add(c["id"])
        j = armar(c, anterior.get(c["id"]), dudosos)
        if j:
            js.append(j)
            if c.get("desc"):
                cache[c["id"]] = {"d": c["desc"][:5000], "f": j["date"]}
    # los que hoy no aparecieron: se abre su página; si no se puede comprobar, se cae
    s = sesion()
    hoy = NOW.astimezone(LIMA).strftime("%Y-%m-%d")
    for jid, a in anterior.items():
        if jid in vistos or (a.get("until") and a["until"] < hoy) or (R.dias(a.get("date"), NOW) or 0) > MAX_DIAS:
            continue
        if not R.clasificar(a["title"], ("unidad minera " if a.get("min") else "") + a.get("sum", ""), a["company"]):
            continue  # las reglas cambiaron y ya no corresponde
        caida = not fuentes.get(a["src"], {}).get("ok")
        activo = sigue_activo(s, a["url"])
        if activo:
            js.append({**a, "check": NOW.strftime(ISO)})
        elif activo is None and caida and (R.dias(a.get("check"), NOW) or 0) < GRACIA_DIAS:
            js.append(a)
        else:
            vencidos += 1
        pausa(0.2, 0.5)
    js = sin_repetir(js)
    js.sort(key=lambda j: (-j["fit"], R.dias(j["date"] or j["first"], NOW) or 0))
    for j in js:
        j["sum"] = j["sum"][:900]
    if not any(f["ok"] for f in fuentes.values()):
        log("Ninguna bolsa respondió: se deja la lista anterior tal como está")
        return
    doc = {"updated": NOW.strftime(ISO), "sources": fuentes, "removed": vencidos, "count": len(js), "jobs": js}
    SALIDA.write_text(json.dumps(doc, ensure_ascii=False, indent=0), encoding="utf-8")
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log(f"OK: {len(js)} avisos activos · {vencidos} retirados por vencidos o no comprobables")


if __name__ == "__main__":
    main()
