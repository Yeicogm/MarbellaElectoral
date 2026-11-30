"""
06_download_nacional.py â€” Descarga los resultados del CONGRESO (elecciones generales)
para el municipio de Marbella.

El portal oficial del Ministerio (infoelectoral.interior.gob.es) publica ya los
datos de mesa de las municipales, pero no los de las generales por municipio, y
ademÃ¡s bloquea el acceso automatizado (Cloudflare, HTTP 403). Por eso los datos
nacionales se obtienen de dos medios que reproducen los resultados oficiales del
Ministerio y que sÃ­ permiten acceso mÃ¡quina:

  - EL PAÃS  â†’ JSON-LD (`variableMeasured`) en la ficha del municipio.
  - PÃºblico â†’ tabla HTML renderizada en servidor.

Ambos se descargan en crudo a `data/raw/nacional/<tag>/` y los parsea
`07_parse_nacional.py`. Si una fuente falla se avisa y se continÃºa con la otra:
este script nunca debe romper el pipeline.
"""

import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw" / "nacional"

# Etiqueta de convocatoria â†’ (nombre legible, [(fuente, url), ...])
ELECCIONES = {
    "2016": (
        "Generales 20-D-2015 / 26-J-2016",
        [("publico", "https://www.publico.es/resultados-elecciones/generales/2016/congreso/andalucia/malaga/marbella")],
    ),
    "2019-28A": (
        "Generales 28-A-2019",
        [("publico", "https://www.publico.es/resultados-elecciones/generales/2019-28A/congreso/andalucia/malaga/marbella")],
    ),
    "2019-10N": (
        "Generales 10-N-2019",
        [("publico", "https://www.publico.es/resultados-elecciones/generales/2019-10N/congreso/andalucia/malaga/marbella")],
    ),
    "2023": (
        "Generales 23-J-2023",
        [
            ("elpais", "https://elpais.com/espana/elecciones/generales/2023/congreso/01/29/69/"),
            ("publico", "https://www.publico.es/resultados-elecciones/generales/2023/congreso/andalucia/malaga/marbella"),
        ],
    ),
    "2026": (
        "Generales 29-N-2026",
        [
            ("elpais", "https://elpais.com/espana/elecciones/generales/2026/congreso/01/29/69/"),
            ("publico", "https://www.publico.es/resultados-elecciones/generales/2026/congreso/andalucia/malaga/marbella"),
        ],
    ),
}

# Cabecera de navegador: las fuentes rechazan clientes sin UA reconocible.
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9",
}


def download(url: str, dest: Path, intentos: int = 3) -> bool:
    """Descarga `url` a `dest`. Devuelve True si se conseguiu."""
    if dest.exists() and dest.stat().st_size > 1000:
        print(f"  â­ï¸  Ya existe: {dest.name}")
        return True

    for intento in range(1, intentos + 1):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = resp.read()
            if len(data) < 1000:
                raise ValueError(f"respuesta demasiado corta ({len(data)} bytes)")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            print(f"  âœ“ {dest.name} ({len(data) / 1024:.0f} KB)")
            return True
        except Exception as e:  # noqa: BLE001 - queremos sobrevivir a cualquier fallo
            print(f"  âš ï¸  {dest.name} intento {intento}/{intentos}: {e}")
            if intento < intentos:
                time.sleep(2 * intento)
    return False


def main() -> int:
    print("ðŸ“¥ Descargando resultados del Congreso (Marbella)")
    fallos = 0

    for tag, (nombre, fuentes) in ELECCIONES.items():
        print(f"\nðŸ“… {tag} â€” {nombre}")
        for fuente, url in fuentes:
            dest = RAW_DIR / tag / f"{fuente}.html"
            if not download(url, dest):
                fallos += 1
                print(f"  Â· Se continÃºa sin {fuente} para {tag}")

    if fallos:
        print(f"\nâš ï¸  {fallos} descarga(s) fallaron; se usarÃ¡ lo ya descargado.")
    print("\nâœ… Descarga nacional completa")
    # Nunca rompe el pipeline: el parseo es quien decide si hay datos suficientes.
    return 0


if __name__ == "__main__":
    sys.exit(main())
