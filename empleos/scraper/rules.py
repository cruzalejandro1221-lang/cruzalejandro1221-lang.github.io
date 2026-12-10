"""Reglas del Radar de Empleos de Daniel: qué puestos entran, cuáles no y cómo se puntúan.

Todo lo que define "lo que me gusta" vive aquí, para ajustarlo en un solo lugar.
"""
from __future__ import annotations

import html
import math
import re
import unicodedata
from datetime import datetime, timezone


def norm(s: str | None) -> str:
    """Minúsculas, sin tildes, sin entidades HTML, espacios simples."""
    s = html.unescape(s or "")
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", s).strip().lower()


# ---------------------------------------------------------------- empresas
# Empresas que Daniel pidió "sí o sí" (más San Fernando y La Calera de su lista previa)
TOP_COMPANIES = {
    "gloria": "Gloria", "laive": "Laive", "alicorp": "Alicorp", "nestle": "Nestlé",
    "d'onofrio": "Nestlé", "antamina": "Antamina", "cerro verde": "Cerro Verde",
    "backus": "Backus", "ab inbev": "Backus", "abinbev": "Backus", "molitalia": "Molitalia",
    "bimbo": "Bimbo", "san fernando": "San Fernando", "la calera": "La Calera",
}

CONSUMO = [
    "lindley", "arca continental", "coca-cola", "coca cola", "aje ", "ajegroup", "aje group",
    "pepsico", "kimberly", "procter", "p&g", "unilever", "colgate", "mondelez", "ajinomoto",
    "softys", "redondos", "costeno", "intradevco", "belcorp", "yanbal", "natura", "cbc ",
    "diageo", "danone", "kraft", "vitapro", "santa natura", "ambev", "pura vida", "nutresa",
    "carozzi", "watts", "grupo vega", "productos paraiso", "paraiso del peru", "sancela",
    "reckitt", "beiersdorf", "nivea", "l'oreal", "loreal", "haleon", "bayer consumer",
    "mead johnson", "abbott", "herbalife", "azzorti", "unique", "ebel", "esika", "cyzone",
    "montana", "anypsa", "qroma", "tondero", "gloria foods", "leche gloria", "pil andina",
    "ransa", "dinet", "aje", "florida", "cielo", "san jorge", "field", "victoria", "winter",
    "molinera", "molinos", "cogorno", "anitalia", "costeño", "nicolini", "industrias del shanusi",
    "ecosac", "camposol", "danper", "virú", "viru s.a", "huevos la calera", "chimu agropecuaria",
    "avinka", "redondos", "rico pollo", "sociedad suizo peruana", "embotelladora", "cerveceria",
    "cervecería", "bebidas", "alimentos", "foods", "snacks", "lacteos", "lácteos", "consumo masivo",
]

MINERIA = [
    "antamina", "cerro verde", "freeport", "southern peru", "southern copper", "las bambas",
    "mmg", "buenaventura", "volcan", "nexa", "minsur", "quellaveco", "anglo american",
    "yanacocha", "newmont", "hudbay", "chinalco", "glencore", "antapaccay", "poderosa",
    "barrick", "shougang", "marcobre", "hochschild", "gold fields", "minera", "mining",
    "mineria", "minería", "orica", "exsa", "famesa", "ferreyros", "komatsu", "sandvik",
    "epiroc", "unimaq", "codelco", "teck", "boroo", "aruntani", "summa gold", "la arena",
    "inmaculada", "milpo", "raura", "atacocha", "santa luisa", "brocal", "doe run",
]

RETAIL = ["tottus", "plaza vea", "supermercados peruanos", "cencosud", "wong", "metro ",
          "sodimac", "promart", "ripley", "saga falabella", "falabella", "oechsle", "mass ",
          "tambo", "oxxo", "inkafarma", "mifarma", "intercorp", "real plaza", "makro"]


def company_info(company: str, text: str = "") -> tuple[str, bool, str, bool]:
    """Devuelve (rubro, es_top, nombre_top, rubro_por_empresa)."""
    c = norm(company) + " "
    for k, v in TOP_COMPANIES.items():
        if k in c:
            rub = "mineria" if v in ("Antamina", "Cerro Verde") else "consumo"
            return rub, True, v, True
    if any(k in c for k in MINERIA):
        return "mineria", False, "", True
    if any(k in c for k in CONSUMO):
        return "consumo", False, "", True
    if any(k in c for k in RETAIL):
        return "retail", False, "", True
    t = norm(text)
    if "consumo masivo" in t or "consumo-masivo" in t:
        return "consumo", False, "", False
    if re.search(r"\b(empresa|compania|sector) miner", t) or "unidad minera" in t:
        return "mineria", False, "", False
    return "otro", False, "", False


# ---------------------------------------------------------------- títulos
ROLE_TITLE = re.compile(
    r"(analista|analyst|planner|especialista|specialist)", re.I)
ROLE_AREA = re.compile(
    r"(comercial|commercial|planeamiento|planeacion|planificacion|planning|planner|demanda|demand|"
    r"ventas|sales|categor|trade marketing|revenue|pricing|precios|s&op|s ?& ?op|inteligencia comercial|"
    r"business intelligence|inteligencia de negocio|\bbi\b|forecast|canal|control de gestion|sales operations|"
    r"fp&a|data analyst|analista de datos|gestion comercial|supply planning|supply planner|"
    r"sell ?in|sell ?out|planogram|business analytics|cpfr)", re.I)

# Exclusiones duras por título (pedido de Daniel: nada de almacén, contabilidad,
# demasiado marketing; más lo que no calza con un analista con ~2 años de experiencia)
EXCLUDE_TITLE = re.compile(
    r"(almac|bodega|contab|contador|accountant|accounting|tribut|tax\b|auditor|tesorer|cuentas por|"
    r"cobranza|facturaci|marketing digital|digital marketing|performance marketing|community|"
    r"disen|redactor|contenido|content|seo\b|sem\b|growth|social media|vendedor|asesor|promotor|"
    r"mercaderista|impulsador|televent|call center|operari|chofer|conductor|tecnico|"
    r"practicante|practicas|trainee|intern\b|internship|becari|jefe|gerente|manager|director|"
    r"head\b|subgerente|supervisor|lider de|team lead|rrhh|recursos humanos|people|talento|"
    r"compensacion|remuneracion|planilla|nomina|payroll|beneficios sociales|"
    r"reclutamiento|seleccion de personal|legal|abogado|desarrollador|developer|programador|"
    r"ingeniero de software|soporte|help ?desk|mantenimiento|produccion|logistic|transporte|"
    r"despacho|inventario|distribucion fisica|mina\b|geolog|metalurg|perforaci|voladura|"
    r"seguridad|sst\b|ssoma|calidad|quality|credito|riesgo|brand|marca\b|comunicaci|"
    r"e-?commerce|compras|procurement|purchasing|importacion|comercio exterior|aduan|picking|"
    r"medico|enfermer|farmaceutic|qu[ií]mico|laboratorio|docente|profesor|workforce|wfm|contact center|"
    r"remote work|ref#)", re.I)

MARKETING = re.compile(r"marketing|mercadeo", re.I)
TRADE_MKT = re.compile(r"trade ?marketing|shopper", re.I)

# Categorías (para los filtros de la app)
CATS = [
    ("comercial", "Comercial", re.compile(
        r"(analista comercial|commercial analyst|analista de gestion comercial|gestion comercial|"
        r"inteligencia comercial|control comercial|analista de negocio comercial|"
        r"comercial|commercial)", re.I)),
    ("planeamiento", "Planeamiento", re.compile(
        r"(planeamiento|planeacion|planificacion|planning|planner)", re.I)),
    ("demanda", "Demanda y S&OP", re.compile(r"(demanda|demand|s ?& ?op|forecast|abastecimiento|supply)", re.I)),
    ("categoria", "Categoría y Trade", re.compile(r"(categor|category|trade|shopper|planogram)", re.I)),
    ("pricing", "Pricing y Revenue", re.compile(r"(pricing|precios|revenue|rgm)", re.I)),
    ("ventas", "Ventas", re.compile(r"(ventas|sales|canal|key account|sell ?in|sell ?out|cpfr)", re.I)),
    ("bi", "BI y Datos", re.compile(r"(business intelligence|inteligencia de negocio|\bbi\b|datos|data|analytics)", re.I)),
    ("finanzas", "Finanzas y Control", re.compile(r"(control de gestion|fp&a|financ|presupuest|costos)", re.I)),
]
CAT_LABEL = {k: lbl for k, lbl, _ in CATS}


def classify(title: str) -> str:
    t = norm(title)
    # planeamiento/demanda tienen prioridad sobre "comercial" (p.ej. "planeamiento comercial")
    for key in ("demanda", "pricing", "categoria", "planeamiento"):
        rx = next(r for k, _, r in CATS if k == key)
        if rx.search(t):
            return key
    for k, _, rx in CATS:
        if rx.search(t):
            return k
    return "otro"


def is_core(title: str) -> bool:
    """Lo que Daniel pidió explícitamente: Analista Comercial / Analista de Planeación o Planeamiento."""
    t = norm(title)
    return bool(re.search(
        r"(analista|analyst)\b.{0,25}(comercial|commercial|planeamiento|planeacion|planificacion|planning)"
        r"|(commercial|planning|demand) (analyst|planner)|demand planner|sales planner", t))


def title_ok(title: str) -> tuple[bool, str]:
    t = norm(title)
    if not ROLE_TITLE.search(t):
        return False, "no es puesto de analista"
    if TRADE_MKT.search(t):
        pass  # trade marketing sí entra como "similar"
    elif MARKETING.search(t):
        return False, "marketing"
    m = EXCLUDE_TITLE.search(t)
    if m:
        # "category manager"/"key account manager" igual se excluyen (jefaturas)
        return False, f"excluido: {m.group(0)}"
    if not ROLE_AREA.search(t):
        return False, "área no relacionada"
    return True, ""


# ---------------------------------------------------------------- experiencia
_NUM_WORDS = {"un": 1, "uno": 1, "una": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5,
              "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10}
_EXP_RX = re.compile(
    r"(mas de|mayor a|superior a|minimo|minima|min\.|al menos|desde|como minimo|no menor a)?\s*"
    r"\(?(\d{1,2}|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\)?\s*"
    r"(\+|a mas|o mas|a \d{1,2}|- ?\d{1,2}|al? \d{1,2})?\s*(anos|ano|years?|yrs)\b")


def parse_experience(text: str) -> float | None:
    """Años mínimos de experiencia que pide el aviso (None si no se menciona).

    "más de 5 años" -> 5.5 (cuenta como más de 5).
    """
    t = norm(text)
    if not t:
        return None
    found = []
    for m in _EXP_RX.finditer(t):
        ctx = t[max(0, m.start() - 70): m.end() + 45]
        if not re.search(r"experiencia|experience|desempenandote|laborando|trabajando como", ctx):
            continue
        after = t[m.end(): m.end() + 30]
        before = t[max(0, m.start() - 30): m.start()]
        if re.search(r"en el mercado|de trayectoria|de historia|de fundad|de presencia|liderando el mercado", after) \
                or re.search(r"(empresa|compania|marca|corporacion|grupo) (con|de) (mas de )?$", before):
            continue
        raw = m.group(2)
        n = _NUM_WORDS.get(raw, None) if not raw.isdigit() else int(raw)
        if n is None or n > 20:
            continue
        if m.group(1) in ("mas de", "mayor a", "superior a"):
            n += 0.5
        found.append(float(n))
    if not found:
        return None
    return max(found)


def exp_label(y: float | None) -> str:
    if y is None:
        return ""
    if y == int(y):
        return f"{int(y)} año" + ("" if int(y) == 1 else "s")
    return f"+{int(y)} años"


# ---------------------------------------------------------------- texto
def summarize(desc: str, n: int = 260) -> str:
    """Resumen corto: prioriza la parte de funciones/responsabilidades."""
    d = re.sub(r"\s+", " ", html.unescape(desc or "")).strip()
    if not d:
        return ""
    nd = norm(d)
    for key in ("funciones", "responsabilidades", "principales funciones", "que haras", "tu rol",
                "te encargaras", "seras responsable", "responsibilities", "objetivo del puesto",
                "mision del puesto"):
        i = nd.find(key)
        if 0 <= i < len(d) - 40:
            d = d[i:]
            break
    return (d[:n].rsplit(" ", 1)[0] + "…") if len(d) > n else d


_SAL_RX = re.compile(r"(?:s/\.?|soles|sueldo:?|salario:?)\s*(\d{1,2}[.,]?\d{3})(?:[.,]\d{2})?(?:\s*(?:-|–|a)\s*(?:s/\.?\s*)?(\d{1,2}[.,]?\d{3}))?", re.I)


def parse_salary(text: str) -> str:
    """'S/ 2,500' o 'S/ 2,500 – 3,000' si el aviso publica sueldo mensual."""
    for m in _SAL_RX.finditer(norm(text)):
        a = int(re.sub(r"[.,]", "", m.group(1)))
        b = int(re.sub(r"[.,]", "", m.group(2))) if m.group(2) else None
        if not 930 <= a <= 30000:
            continue
        fa = f"{a:,}"
        if b and a < b <= 40000:
            return f"S/ {fa} – {b:,}"
        return f"S/ {fa}"
    return ""


def modality(text: str) -> str:
    t = norm(text)
    if re.search(r"hibrid|presencial y remoto|mixto", t):
        return "Híbrido"
    if re.search(r"\bremot|teletrabajo|home office|100% virtual", t):
        return "Remoto"
    if "presencial" in t:
        return "Presencial"
    return ""


LIMA = re.compile(
    r"lima|callao|miraflores|san isidro|surco|surquillo|la molina|\bate\b|san borja|lince|jesus maria|"
    r"magdalena|san miguel|lurin|chorrillos|los olivos|independencia|santa anita|san juan de|barranco|"
    r"pueblo libre|brena|rimac|ventanilla|chilca|la victoria|lurigancho|carabayllo|puente piedra|"
    r"villa el salvador|villa maria|comas|san martin de porres|el agustino|san luis|cercado|huachipa|"
    r"pachacamac|punta hermosa|bellavista|la perla|la punta|carmen de la legua|ancon|santa rosa", re.I)


# ---------------------------------------------------------------- puntaje base
CAT_POINTS = {"comercial": 40, "planeamiento": 40, "demanda": 36, "categoria": 33, "pricing": 31,
              "ventas": 30, "bi": 20, "finanzas": 14, "otro": 10}


def base_score(job: dict) -> tuple[int, list[str]]:
    why = []
    s = CAT_POINTS.get(job["cat"], 10)
    if job.get("core"):
        s += 10
        why.append("Puesto que buscas")
    else:
        why.append(CAT_LABEL.get(job["cat"], "Similar"))
    if job.get("top"):
        s += 30
        why.append(f"Empresa objetivo ({job.get('top_name')})")
    elif job["rubro"] in ("consumo", "mineria"):
        s += 14 if job.get("rubro_co") else 7
        why.append("Consumo masivo" if job["rubro"] == "consumo" else "Minería")
    elif job["rubro"] == "retail":
        s += 6
    exp = job.get("exp")
    if exp is not None:
        if exp <= 3:
            s += 10
            why.append(f"Pide {exp_label(exp)}")
        elif exp <= 5:
            s += 2
    t = norm(job["title"])
    if re.search(r"\bsenior\b|\bsr\.?\b|\bssr\b", t):
        s -= 4
    if re.search(r"\bjunior\b|\bjr\.?\b", t):
        s += 2
    if re.search(r"coordinador|ejecutivo|key account|kam\b|cuentas clave|atencion al cliente", t):
        s -= 10  # Daniel prefiere análisis de fondo, no lidiar con muchos clientes
    if LIMA.search(norm(job.get("loc", ""))):
        s += 4
    elif job.get("loc") and job["rubro"] != "mineria":
        s -= 6  # fuera de Lima (en minería es lo normal)
    days = job.get("age_days")
    if days is not None:
        if days <= 2:
            s += 6
        elif days <= 7:
            s += 3
        elif days > 20 and not job.get("top"):
            s -= 4
    return max(0, min(100, s)), why[:3]


# ---------------------------------------------------------------- aprendizaje (likes)
STOP = set("de del la el los las y en para con a o por al e un una analista analyst jr sr "
           "junior senior ssr peru lima the and of for to s.a s.a.c sac saa".split())


def title_tokens(title: str) -> list[str]:
    t = re.sub(r"[^a-z0-9&\s]", " ", norm(title))
    return [w for w in t.split() if len(w) > 2 and w not in STOP][:8]


def features(job: dict) -> list[str]:
    f = [f"cat:{job.get('cat')}", f"rubro:{job.get('rubro')}", f"src:{job.get('src')}"]
    co = norm(job.get("top_name") or job.get("company") or "")
    if co:
        f.append(f"co:{co}")
    if job.get("top"):
        f.append("top:1")
    exp = job.get("exp")
    f.append("exp:" + ("na" if exp is None else ("0-2" if exp <= 2 else "3-4" if exp <= 4 else "5")))
    f += [f"w:{w}" for w in title_tokens(job.get("title", ""))]
    return f


def learned_weights(feedback: dict) -> dict[str, float]:
    """feedback = {job_id: {"v": 1|-1, "snap": {...job fields...}}}"""
    w: dict[str, float] = {}
    for item in (feedback or {}).values():
        v = item.get("v")
        snap = item.get("snap") or {}
        if v not in (1, -1) or not snap:
            continue
        for f in features(snap):
            k = 2.0 if f.startswith("co:") else 1.0
            w[f] = w.get(f, 0.0) + v * k
    return w


def pref_points(job: dict, w: dict[str, float]) -> int:
    if not w:
        return 0
    raw = sum(w.get(f, 0.0) for f in features(job))
    return int(round(22 * math.tanh(raw / 6)))


def age_days(date_iso: str | None, now: datetime | None = None) -> int | None:
    if not date_iso:
        return None
    now = now or datetime.now(timezone.utc)
    try:
        d = datetime.fromisoformat(date_iso.replace("Z", "+00:00"))
    except ValueError:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return max(0, (now - d).days)
