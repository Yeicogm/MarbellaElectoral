"""
07_parse_nacional.py -- Parsea los resultados del Congreso descargados por
`06_download_nacional.py` y los deja listos para la web.

Dos fuentes posibles, ambas con los datos oficiales del Ministerio:
  - EL PAIS  -> JSON-LD (`variableMeasured`) + el resumen de totales de la pagina.
  - Publico  -> tabla HTML renderizada en servidor + "Resumen del escrutinio".

Cuando estan las dos, se comparan voto a voto y se avisa si discrepan.

Salida: `data/processed/nacional/<tag>.json` y copia en `web/data/nacional/<tag>.json`.

Convenciones (identicas a las de los datos municipales):
  - emitidos    = votos totales emitidos en el municipio ("Total votantes").
  - nulos       = votos nulos.
  - blancos     = votos en blanco.
  - validos     = emitidos - nulos.
  - censo       = emitidos + abstenciones (todo el electorado).
  - Un partido nunca puede sumar mas que `validos`:
      suma de votos de candidaturas + blancos == validos   (invariante verificada).
  - `pct` usa el mismo denominador que EL PAIS / Publico: los votos validos
    (emitidos - nulos, blancos incluidos). Ojo: el GeoJSON municipal usa como
    denominador los votos a candidaturas (sin blancos). Son denominadores
    distintos y no deben mezclarse.
"""

import importlib.util
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw" / "nacional"
PROC_DIR = ROOT / "data" / "processed" / "nacional"
WEB_DIR = ROOT / "web" / "data" / "nacional"


# Reutiliza `canonicalize` y `PALETTE` de 05_normalize.py: los nombres de los
# partidos y los colores deben normalizarse igual que en los datos municipales.
def _cargar_05():
    path = Path(__file__).resolve().parent / "05_normalize.py"
    spec = importlib.util.spec_from_file_location("normalize_05", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_MOD05 = _cargar_05()
canonicalize = _MOD05.canonicalize
PALETTE = _MOD05.PALETTE

# Etiqueta -> (nombre de la convocatoria, fuentes a usar en orden)
ELECCIONES = {
    "2016": ("Generales 26-J-2016", ["publico"]),
    "2019-28A": ("Generales 28-A-2019", ["publico"]),
    "2019-10N": ("Generales 10-N-2019", ["publico"]),
    "2023": ("Generales 23-J-2023", ["elpais", "publico"]),
    "2026": ("Generales 29-N-2026", ["elpais", "publico"]),
}


# --------------------------------------------------------------------------
# Utilidades de parsing
# --------------------------------------------------------------------------

def _num(txt):
    """'25.079' -> 25079 (los datos usan punto como separador de millares)."""
    return int(re.sub(r"[^\d]", "", txt or ""))


def _pct(txt):
    """'37,03' -> 37.03"""
    v = (txt or "").replace(",", ".").replace("%", "").strip()
    return float(v) if v else 0.0


def _a_texto(html):
    """HTML -> texto con '|' como separador (para no pegar numeros contiguos)."""
    txt = re.sub(r"<[^>]+>", "|", html)
    txt = txt.replace("&nbsp;", " ").replace("&amp;", "&")
    return re.sub(r"(\|\s*)+", "|", txt)


# --- EL PAIS ---------------------------------------------------------------

_RE_ELPAIS_VOTOS = re.compile(
    r'"name"\s*:\s*"([^"]+)"\s*,\s*"description"\s*:\s*"[^"]*"\s*,\s*"value"\s*:\s*"([\d.]+)\s*votos"'
)


def parse_elpais(html):
    """Extrae partidos y totales del JSON-LD + el resumen de la pagina."""
    partidos = {}
    for nombre, votos in _RE_ELPAIS_VOTOS.findall(html):
        partidos[nombre.strip()] = _num(votos)
    if not partidos:
        return None

    txt = _a_texto(html)
    totales = {}
    # La primera columna de la tabla de totales es la convocatoria pedida.
    for etiqueta, clave in (
        ("Abstenciones", "abstenciones"),
        ("Votos nulos", "nulos"),
        ("Votos en blanco", "blancos"),
    ):
        m = re.search(r"\|" + re.escape(etiqueta) + r"\|([\d.]+)\|([\d.,]+)\s*%", txt)
        if m:
            totales[clave] = _num(m.group(1))
            totales[clave + "_pct"] = _pct(m.group(2))
    return {"partidos": partidos, "totales": totales, "fuente": "elpais"}


# --- Publico ----------------------------------------------------------------

_RE_PUB_TR = re.compile(r"<tr[^>]*>(.*?)</tr>", re.S)
_RE_PUB_NOMBRE = re.compile(r'name--label">([^<]+)</span>')
_RE_PUB_TITLE = re.compile(r'<td class="name"[^>]*title="([^"]*)"')
_RE_PUB_VOTOS = re.compile(
    r'<div class="votes[^"]*">\s*<div>\s*([^<]+?)\s*</div>\s*<div>\s*([^<]+?)\s*</div>',
    re.S,
)


def parse_publico(html):
    """Extrae la tabla de partidos y el 'Resumen del escrutinio'.

    Cada fila de la tabla tiene DOS celdas de votos: la primera es la
    convocatoria pedida y la segunda la convocatoria anterior. Solo se usa la
    primera.
    """
    partidos = {}
    for tr in _RE_PUB_TR.findall(html):
        m_nombre = _RE_PUB_NOMBRE.search(tr)
        if not m_nombre:
            continue
        m_votos = _RE_PUB_VOTOS.search(tr)
        if not m_votos:
            continue
        nombre = m_nombre.group(1).strip()
        if not nombre:
            continue
        m_title = _RE_PUB_TITLE.search(tr)
        denom = m_title.group(1).strip() if m_title else ""
        partidos[nombre] = {"votos": _num(m_votos.group(1)), "denom": denom}
    if not partidos:
        return None

    txt = _a_texto(html)
    # El resumen arranca en "Resumen del escrutinio"; dentro, el bloque
    # "Votos en <convocatoria>" con los totales de la convocatoria pedida. El
    # bloque siguiente (convocatoria anterior) se descarta.
    ini = txt.find("Resumen del escrutinio")
    if ini < 0:
        return None
    j = txt.find("Votos en ", ini)
    if j < 0:
        return None
    k = txt.find("Votos en ", j + 1)
    seg = txt[j:] if k < 0 else txt[j:k]

    totales = {}
    for etiqueta, clave in (
        ("Total votantes", "emitidos"),
        ("Abstenciones", "abstenciones"),
        ("En blanco", "blancos"),
        ("Nulos", "nulos"),
    ):
        m = re.search(r"\|" + re.escape(etiqueta) + r"\|([\d.]+)", seg)
        if m:
            totales[clave] = _num(m.group(1))
    return {"partidos": partidos, "totales": totales, "fuente": "publico"}


# --------------------------------------------------------------------------
# Normalizacion y escritura
# --------------------------------------------------------------------------

def _partidos_por_canon(partidos):
    """Normaliza los nombres de una fuente a siglas canonicas.

    Devuelve {canon: {"siglas":..., "denom":..., "votos":...}} de forma que
    dos fuentes con nombres distintos ("Vox" / "VOX") se fundan en la misma
    entrada.
    """
    salida = {}
    for nombre, valor in partidos.items():
        v = valor if isinstance(valor, int) else valor["votos"]
        denom = "" if isinstance(valor, int) else valor.get("denom", "")
        canon = canonicalize(nombre, denom)
        if canon in salida:
            salida[canon]["votos"] += v
        else:
            salida[canon] = {"siglas": nombre, "denom": denom, "votos": v}
    return salida


def construir(tag, nombre, fuentes):
    """Combina las fuentes disponibles en un registro normalizado."""
    if not fuentes:
        return None

    por_fuente = []
    for src in fuentes:
        por_fuente.append((src["fuente"], _partidos_por_canon(src["partidos"])))

    # Votos por partido: se prefiere EL PAIS (nombres oficiales en mayusculas)
    # y se completa con Publico.
    votos = {}
    orden_fuente = {}
    for nombre_fuente, partidos in por_fuente:
        for canon, info in partidos.items():
            if canon not in votos:
                votos[canon] = info["votos"]
                orden_fuente[canon] = nombre_fuente
            elif orden_fuente[canon] != nombre_fuente:
                v = info["votos"]
                if votos[canon] != v:
                    print(f"  ! {tag}: {canon} discrepa "
                          f"({orden_fuente[canon]}: {cotos[canon]} vs "
                          f"{nombre_fuente}: {v})")
                else:
                    print(f"  . {tag}: {canon} coincide en las dos fuentes "
                          f"({v} votos)")

    # Totales: se toma el primero disponible (EL PAIS antes que Publico).
    totales = {}
    for src in fuentes:
        for k, v in src["totales"].items():
            if k not in totales:
                totales[k] = v

    sum_partidos = sum(votos.values())
    blancos = totales.get("blancos")
    nulos = totales.get("nulos")
    abstenciones = totales.get("abstenciones")
    emitidos = totales.get("emitidos")

    if emitidos is None and blancos is not None and nulos is not None:
        emitidos = sum_partidos + blancos + nulos

    if emitidos is None or nulos is None:
        print(f"  x {tag}: faltan totales (emitidos/nulos); se descarta")
        return None

    validos = emitidos - nulos
    if blancos is not None and sum_partidos + blancos != validos:
        print(f"  ! {tag}: suma partidos+blancos={sum_partidos + blancos} "
              f"!= validos={validos}")

    # Censo = emitidos + abstenciones (todo el electorado llamado).
    censo = None
    participacion = None
    if abstenciones is not None:
        censo = emitidos + abstenciones
        participacion = round(100.0 * emitidos / censo, 2) if censo else None

    partidos = []
    for canon, v in sorted(votos.items(), key=lambda kv: -kv[1]):
        if v <= 0:
            continue
        info = {"siglas": canon, "denom": ""}
        for _fuente, p in por_fuente:
            if canon in p:
                info = p[canon]
                break
        partidos.append({
            "siglas": info["siglas"],
            "denominacion": info["denom"],
            "votos": v,
            "pct": round(100.0 * v / validos, 2) if validos else 0.0,
            "pct_candidaturas": round(100.0 * v / sum_partidos, 2) if sum_partidos else 0.0,
            "canon": canon,
            "color": PALETTE.get(canon, PALETTE["OTROS"]),
        })

    return {
        "tag": tag,
        "tipo": "congreso",
        "eleccion": nombre,
        "municipio": "Marbella",
        "cpro": "29",
        "cmun": "069",
        "fuentes": [s["fuente"] for s in fuentes],
        "fecha_descarga": date.today().isoformat(),
        "emitidos": emitidos,
        "nulos": nulos,
        "blancos": blancos if blancos is not None else 0,
        "validos": validos,
        "votos_candidaturas": sum_partidos,
        "abstenciones": abstenciones,
        "censo": censo,
        "participacion_pct": participacion,
        "partidos": partidos,
    }


def main():
    print("Parseando resultados del Congreso")
    PROC_DIR.mkdir(parents=True, exist_ok=True)
    WEB_DIR.mkdir(parents=True, exist_ok=True)

    for tag, (nombre, orden) in ELECCIONES.items():
        fuentes = []
        for fuente in orden:
            path = RAW_DIR / tag / f"{fuente}.html"
            if not path.exists():
                print(f"  . {tag}: no hay {fuente}.html")
                continue
            html = path.read_text(encoding="utf-8", errors="replace")
            datos = parse_elpais(html) if fuente == "elpais" else parse_publico(html)
            if not datos:
                print(f"  ! {tag}: no se pudo parsear {fuente}.html")
                continue
            fuentes.append(datos)

        registro = construir(tag, nombre, fuentes)
        if registro is None:
            print(f"  ! {tag}: sin datos utilizables")
            continue

        out = PROC_DIR / f"{tag}.json"
        out.write_text(json.dumps(registro, ensure_ascii=False, indent=2) + "\n",
                       encoding="utf-8")
        (WEB_DIR / f"{tag}.json").write_text(
            json.dumps(registro, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8")
        top = registro["partidos"][0] if registro["partidos"] else {}
        print(f"v {tag}: {len(registro['partidos'])} partidos, emitidos "
              f"{registro['emitidos']}, participacion {registro['participacion_pct']}%")
        print(f"  -> {top.get('siglas', '?')} {top.get('pct', 0)}%")

    print("Parseo nacional completo")
    return 0


if __name__ == "__main__":
    sys.exit(main())
