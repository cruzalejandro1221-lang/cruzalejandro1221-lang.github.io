"""Reglas del radar de trabajo: qué puestos entran, cómo se clasifican y cómo se ordenan.

Perfil: 20 años en minería (exploración): relaciones comunitarias, convenios, licencia social,
campamentos, logística y presupuestos de campo. Para cambiar qué busca, se edita solo este archivo.
"""
from __future__ import annotations

import html
import re
import unicodedata
from datetime import datetime, timezone


def norm(s: str | None) -> str:
    s = unicodedata.normalize("NFKD", html.unescape(s or ""))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", s).strip().lower()


def clean(s: str | None) -> str:
    return re.sub(r"\s+", " ", html.unescape(s or "")).strip()


# ---------------------------------------------------------------- qué se busca
BUSQUEDAS = [
    "relaciones comunitarias", "relacionista comunitario", "gestor social", "gestion social",
    "supervisor social", "especialista social", "asuntos sociales", "monitor social",
    "responsabilidad social", "community relations", "conflictos sociales",
    "saneamiento predial", "gestor predial", "administrador de campamento", "campamento minero",
    "logistica mina", "coordinador logistico proyecto", "administrador de obra",
    "administrador de proyecto", "acopio de mineral", "consultor social", "supervisor social obra",
    "locacion de servicios social",
]
CT_SLUGS = [
    "relaciones-comunitarias", "relacionista-comunitario", "gestor-social", "gestion-social",
    "especialista-social", "supervisor-social", "asuntos-sociales", "responsabilidad-social",
    "saneamiento-predial", "gestor-predial", "administrador-de-campamento", "campamento-minero",
    "administrador-de-obra", "logistica-mineria", "coordinador-logistico",
]
# secciones y búsquedas de empleosmineria.pe
EM_RUTAS = [
    "trabajos-para-SOCIOLOGIA-63", "trabajos-para-COMUNICACIONES-21", "trabajos-para-TRABAJO-SOCIAL-81",
    "trabajos-para-ANTROPOLOGIA-56", "trabajos?q=comunitarias", "trabajos?q=relacionista",
    "trabajos?q=social", "trabajos?q=campamento", "trabajos?q=administrador", "trabajos?q=logistica",
    "trabajos?q=predial",
]
# empleos del Estado (convocatoriasdetrabajo.com)
CDT_BUSQUEDAS = ["sociologia", "comunicacion", "gestor social", "conflictos sociales", "relaciones comunitarias",
                 "participacion ciudadana", "desarrollo social", "promotor social", "predial", "antropologia"]

# ---------------------------------------------------------------- categorías por título
CATS: list[tuple[str, re.Pattern]] = [
    ("comunidad", re.compile(
        r"(relacion\w* comunitari|relacionista|rr\.? ?cc|rrcc|comunitari|gestor(a|\(a\)|/a)? social|"
        r"gestion social|asuntos sociales|(especialista|supervisor|coordinador|monitor|analista|jefe|promotor|"
        r"facilitador|asistente|asesor|consultor|profesional|gerente|responsable|superintendente)\S* (de |en |del |de la )?"
        r"(\w+ )?(social|desarrollo social|desarrollo sostenible|responsabilidad social)\b|responsabilidad social|"
        r"community relations|social (performance|specialist|manager)|conflicto|dialogo|consulta previa|"
        r"participacion ciudadana|licencia social|empleo local|desarrollo comunal|articulacion territorial)")),
    ("predios", re.compile(r"(predial|predios|saneamiento fisico|servidumbre|gestion de tierras|adquisicion de tierras|"
                           r"liberacion de (areas|predios|terrenos)|land (access|acquisition))")),
    ("campamento", re.compile(r"(campamento|\bcamp (manager|boss)|hoteleria minera|servicios generales.{0,20}(mina|miner|proyecto)|"
                              r"administrador\S* (de |del )?(obra|proyecto|mina|unidad|sede|operaciones|contrato|campo))")),
    ("mineral", re.compile(r"(acopi\w+ (de )?mineral|(compra|comercializacion|comercial|comprador) de mineral|"
                           r"mineria artesanal|pequena mineria|formalizacion minera)")),
    ("logistica", re.compile(r"(logistic|abastecimiento.{0,15}(mina|obra|proyecto))")),
]
CAT_NOMBRE = {"comunidad": "Relaciones comunitarias", "predios": "Predios y tierras",
              "campamento": "Campamento y obra", "mineral": "Compra de mineral", "logistica": "Logística"}

EXCLUIR = re.compile(
    r"(practicante|practicas|trainee|\bintern\b|becari|vendedor|ventas|televent|call ?center|community manager|"
    r"redes sociales|social media|trabajador\S* social|trabajo social|asistent\S* social|bienestar|"
    r"recursos humanos|rr\.? ?hh|psicolog|enfermer|medic|docente|profesor|chofer|conductor|operari|"
    r"auxiliar|ayudante|almacenero|contador|contab|abogad|programador|desarrollador|marketing|disenad|"
    r"mercaderista|promotor de|cobranza|\bbanca\b|credito|seguros? social|prevencionista|ssoma|"
    r"residente de obra|ingeniero residente|topograf|geolog|mecanic|electric|perforista|soldador|"
    r"comercio exterior|aduan|last mile|ultima milla|ecommerce|e-commerce|farmac|restaurante|cocin|"
    r"\bchef\b|vajiller|nutricion|\bhse\b|\bsst\b|limpieza|pedagog|educativ|salud mental|adulto mayor|demuna|omaped|convivencia escolar)")

# solo para campamento, obra y logística (un "especialista social" de obra sí interesa)
EXCLUIR_OBRA = re.compile(
    r"calidad|equipos|costos|mantenimiento|hoteleria|infraestructura|gestion humana|gestion de personas|"
    r"multifamiliar|inmobiliari|edificacion|vivienda")

MINERIA = re.compile(
    r"(miner[ao]|mining|\bmina\b|unidad minera|antamina|cerro verde|freeport|southern|las bambas|\bmmg\b|"
    r"buenaventura|volcan|nexa|minsur|quellaveco|anglo american|yanacocha|newmont|hudbay|chinalco|glencore|"
    r"antapaccay|poderosa|barrick|shougang|marcobre|hochschild|gold fields|aruntani|boroo|horizonte|"
    r"lumina|explomin|drill|stracon|\bjrc\b|geotec|norcobre|veta dorada|procesadora|first quantum|antares|santa luisa|summa gold|la arena|raura|brocal|exploracion|perforacion diamantina)")
PROYECTOS = re.compile(
    r"(hidrocarbur|petrole|\bgas\b|energia|electric|transmision|construc|infraestructura|carretera|vial|"
    r"saneamiento|hidroelectric|concesion|consultora ambiental|ambiental|obra)")

DEPARTAMENTOS = {
    "Amazonas": "amazonas|chachapoyas|bagua", "Áncash": "ancash|huaraz|chimbote|sihuas|pallasca|bolognesi|huari",
    "Apurímac": "apurimac|abancay|andahuaylas|cotabambas|antabamba|aymaraes|challhuahuacho",
    "Arequipa": "arequipa|caraveli|camana|caylloma|chala", "Ayacucho": "ayacucho|huamanga|lucanas|parinacochas",
    "Cajamarca": "cajamarca|hualgayoc|bambamarca|celendin", "Cusco": "cusco|cuzco|espinar|chumbivilcas|quillabamba",
    "Huancavelica": "huancavelica|angaraes|castrovirreyna", "Huánuco": "huanuco|tingo maria",
    "Ica": r"\bica\b|chincha|pisco|nazca|nasca|marcona", "Junín": "junin|huancayo|la oroya|yauli|tarma|chanchamayo|satipo",
    "La Libertad": "la libertad|trujillo|pataz|santiago de chuco|huamachuco|otuzco",
    "Lambayeque": "lambayeque|chiclayo", "Loreto": "loreto|iquitos",
    "Madre de Dios": "madre de dios|puerto maldonado", "Moquegua": "moquegua|\\bilo\\b|mariscal nieto",
    "Pasco": "pasco|oxapampa", "Piura": "piura|talara|sullana|ayabaca", "Puno": "puno|juliaca|carabaya|melgar",
    "San Martín": "tarapoto|moyobamba|region san martin|departamento de san martin|^san martin$", "Tacna": "tacna|jorge basadre",
    "Tumbes": "tumbes", "Ucayali": "ucayali|pucallpa",
    "Lima y Callao": r"\blima\b|callao|miraflores|san isidro|surco|surquillo|la molina|san borja|lurin|huaral|huaura|"
                     r"yauyos|canete|oyon|cajatambo|huarochiri|barranca|magdalena",
}
# departamentos con experiencia previa
CONOCIDAS = {"Áncash", "Apurímac", "Huancavelica", "Moquegua", "Tacna", "Pasco", "Huánuco", "Loreto",
             "La Libertad", "Lima y Callao"}


def region(loc: str, texto: str = "") -> str:
    l = norm(loc)
    hits = [(m.start(), dep) for dep, rx in DEPARTAMENTOS.items() if (m := re.search(rx, l))]
    if hits:
        # "Pataz, La Libertad" / "Huaral, Lima": el departamento suele ir al final
        partes = [p.strip() for p in re.split(r"[,\-–/]", l) if p.strip()]
        for p in reversed(partes):
            for dep, rx in DEPARTAMENTOS.items():
                if re.search(rx, p):
                    return dep
        return sorted(hits)[0][1]
    m = re.search(r"(?:lugar de trabajo|ubicacion|sede|lugar)\s*:?\s*(.{3,60})", norm(texto))
    if m:
        for dep, rx in DEPARTAMENTOS.items():
            if re.search(rx, m.group(1)):
                return dep
    return ""


def clasificar(titulo: str, texto: str = "", empresa: str = "") -> str | None:
    """Categoría del puesto o None si no corresponde al perfil."""
    t = norm(titulo)
    ctx = norm(empresa) + " " + t + " " + norm(texto)[:2500]
    m = EXCLUIR.search(t)
    if m and not re.search(r"relacion\w* comunitari|relacionista comunitari|empleo local", t):
        return None
    if re.search(r"practicante|practicas (pre)?-?profesional", t):
        return None
    for cat, rx in CATS:
        if rx.search(t):
            if cat in ("logistica", "campamento") and EXCLUIR_OBRA.search(t):
                return None
            if cat in ("logistica", "campamento") and "campamento" not in t:
                # logística y administración solo si son de mina, obra o proyecto
                if not (MINERIA.search(ctx) or (cat == "campamento" and PROYECTOS.search(ctx))):
                    return None
            if cat == "campamento" and "campamento" not in t and not MINERIA.search(ctx) \
                    and re.search(r"multifamiliar|inmobiliari|edificacion|vivienda|departamentos en", ctx):
                return None  # edificios en la ciudad: no es su rubro
            if cat == "logistica" and re.search(r"(analista|asistente|junior|\bjr\b)", t):
                return None
            return cat
    return None


# ---------------------------------------------------------------- lectura del aviso
def tipos_contrato(texto: str, estado: bool = False) -> list[str]:
    t = norm(texto)
    out = []
    if re.search(r"recibos? por honorarios|por honorarios|\brxh\b|locacion de servicio|locador|orden de servicio|"
                 r"contrato (de|por) (prestacion de )?servicios|\bfreelance\b", t):
        out.append("honorarios")
    if re.search(r"consultoria individual|consultor(ia)? (externo|independiente|por producto)", t) and "honorarios" not in out:
        out.append("honorarios")
    if re.search(r"por (obra|proyecto|campana|temporada|servicio especifico|actividad|producto|(inicio o )?incremento( de actividad)?|"
                 r"necesidad(es)? del? mercado)\b|"
                 r"plazo fijo|contrato (temporal|por|de) (\w+ )?(\d+|un|dos|tres|cuatro|seis) ?(\(\d+\) )?mes|temporal|eventual|"
                 r"suplencia|reemplazo|duracion del (proyecto|contrato|servicio)|contrato sujeto a", t):
        out.append("proyecto")
    if estado or re.search(r"\bcas\b.{0,12}(n|°|\d)|contratacion administrativa de servicios|1057", t):
        out.append("estado")
    if re.search(r"planilla|beneficios de ley|quinta categoria|5ta categoria", t):
        out.append("planilla")
    return out


def estudios(texto: str) -> str:
    """'titulo' = exige título o bachiller · 'flexible' = acepta técnico, egresado o estudios · '' = no dice."""
    t = norm(texto)
    if re.search(r"(no indispensable|no es indispensable|no se requiere) (contar con )?titulo|secundaria completa|"
                 r"estudios (universitarios )?(truncos|incompletos|en curso)|egresad|tecnic[oa]s? (completo|titulado|superior|o |y/o |/)|"
                 r"tecnico,|carrera tecnica|estudios tecnicos|estudios universitarios en", t):
        return "flexible"
    if re.search(r"titulad|licenciad|colegiad|colegiatura|titulo profesional|titulo universitario|bachiller|"
                 r"grado academico|formacion universitaria|universitari[oa] complet|"
                 r"profesional(es)? (universitari|(en|de) (las carreras|carreras|la carrera|ciencias|sociolog|comunicaci|antropolog|"
                 r"ingenier|administraci|economia|derecho|trabajo social|psicolog))", t):
        return "titulo"
    return ""


_N = {"un": 1, "uno": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6, "siete": 7, "ocho": 8, "diez": 10}


def experiencia(texto: str) -> int | None:
    t = norm(texto)
    v = []
    for m in re.finditer(r"\(?(\d{1,2}|un|uno|dos|tres|cuatro|cinco|seis|siete|ocho|diez)\)?\s*(?:\(\d+\)\s*)?"
                         r"(?:\+|a mas|o mas|a \d+|- ?\d+)?\s*anos?\b", t):
        if "experiencia" not in t[max(0, m.start() - 80): m.end() + 60]:
            continue
        n = int(m.group(1)) if m.group(1).isdigit() else _N[m.group(1)]
        if n <= 20:
            v.append(n)
    return max(v) if v else None


def sueldo(texto: str) -> str:
    for m in re.finditer(r"(?:s/\.?|soles|sueldo:?|salario:?|remuneracion:?)\s*(?:s/\.?\s*)?(\d{1,2}[.,]?\d{3})(?:[.,]\d{2})?"
                         r"(?:\s*(?:-|–|a|y)\s*(?:s/\.?\s*)?(\d{1,2}[.,]?\d{3}))?", norm(texto)):
        a = int(re.sub(r"[.,]", "", m.group(1)))
        b = int(re.sub(r"[.,]", "", m.group(2))) if m.group(2) else None
        if 1100 <= a <= 40000:
            return f"S/ {a:,}" + (f" a {b:,}" if b and a < b <= 50000 else "")
    return ""


def avisos_cuidado(texto: str) -> list[str]:
    t = norm(texto)
    f = []
    if re.search(r"(pag(o|ar|os) (de |por |la |el |un )?(inscripcion|capacitacion|examen|uniforme|certificado|tramite|cupo|derecho)|"
                 r"deposit(o|ar) (de |previo|en )|\byape|\bplin\b|inversion inicial|costo (de|del) (examen|curso|uniforme) "
                 r"(a cargo|por cuenta) del postulante)", t):
        f.append("dinero")
    if "quechua" in t:
        f.append("quechua" if re.search(r"quechua.{0,30}(indispensable|obligatori|excluyente|avanzad)|"
                                        r"(indispensable|dominio|dominar|hablar|manejo).{0,25}quechua", t)
                 and not re.search(r"quechua.{0,20}(deseable|no indispensable)|deseable.{0,40}quechua", t) else "quechua_plus")
    if re.search(r"brevete|licencia de conducir", t):
        f.append("brevete")
    if re.search(r"(titulad|colegiad|bachiller|profesional|egresad|licenciad)\S*.{0,60}ingenier", t) \
            and not re.search(r"administraci|comunicaci|sociolog|antropolog|ciencias sociales|humanidades", t):
        f.append("ingeniero")
    return f


def resumen(texto: str, n: int = 700) -> str:
    d = clean(texto)
    nd = norm(d)
    if len(nd) == len(d):  # mismas posiciones: se puede cortar en el original
        for k in ("funciones", "responsabilidades", "objetivo del puesto", "mision del puesto"):
            i = nd.find(k)
            if 0 <= i < len(d) - 80:
                d = d[i:]
                break
    return d if len(d) <= n else d[:n].rsplit(" ", 1)[0] + "…"


# ---------------------------------------------------------------- qué tan bien calza
BASE = {"comunidad": 62, "predios": 50, "campamento": 48, "mineral": 46, "logistica": 42}
TEMAS = [
    (r"convenio|negociaci|acuerdos con", 6, "Pide negociar acuerdos y convenios"),
    (r"licencia social|permiso\w* social", 5, "Habla de licencia social"),
    (r"conflicto", 4, "Pide manejo de conflictos sociales"),
    (r"exploraci|perforacion diamantina", 5, "Es de exploración minera"),
    (r"consulta previa|taller\w* participativ|participacion ciudadana", 3, "Incluye talleres o consulta previa"),
    (r"campamento", 3, "Incluye manejo de campamento"),
    (r"presupuesto", 2, "Incluye manejo de presupuesto"),
]


def puntaje(j: dict, texto: str) -> tuple[int, list[str]]:
    t = norm(j["title"] + " " + texto)
    s, por = BASE[j["cat"]], []
    if j["cat"] == "comunidad":
        por.append("Es tu especialidad")
    if j["min"]:
        s += 12
        por.append("Es del sector minero")
    for rx, pts, txt in TEMAS:
        if re.search(rx, t):
            s += pts
            por.append(txt)
    if j["reg"] in CONOCIDAS and j["reg"] != "Lima y Callao":
        s += 5
        por.append(f"Ya trabajaste en {j['reg']}")
    if j["est"] == "titulo":
        s -= 8
    elif j["est"] == "flexible":
        s += 5
        por.append("Acepta técnicos o egresados")
    if "quechua" in j["ojo"]:
        s -= 8
    if "ingeniero" in j["ojo"]:
        s -= 14
    if re.search(r"\bjunior\b|\bjr\b|asistente", norm(j["title"])):
        s -= 10
    if "confirmar" in j["ojo"]:
        s -= 14
    if j.get("exp") and j["exp"] >= 5:
        s += 4
        por.append(f"Valora {j['exp']} años de experiencia o más")
    return max(0, min(100, s)), por[:5]


def dias(iso: str | None, now: datetime | None = None) -> int | None:
    if not iso:
        return None
    try:
        d = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    except ValueError:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return ((now or datetime.now(timezone.utc)) - d).days
