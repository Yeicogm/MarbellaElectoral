"""
run_all.py — Ejecuta el pipeline completo en orden.

Uso: python run_all.py
"""

import os
import subprocess
import sys
from pathlib import Path

SCRIPTS = [
    "01_download.py",
    "02_parse_dat.py",
    "03_load_ine.py",
    "04_join.py",
    "05_normalize.py",
    "06_download_nacional.py",
    "07_parse_nacional.py",
]

# Comprobaciones del motor de extrapolación (no regeneran datos; solo validan
# que web/proyeccion.js sigue dando los números de referencia).
CHECKS = [
    "test_proyeccion.py",
]

ROOT = Path(__file__).resolve().parent


def main():
    # Los scripts imprimen emojis; en Windows la consola cp1252 no los soporta.
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    for script in SCRIPTS:
        path = ROOT / "scripts" / script
        if not path.exists():
            print(f"❌ No existe {path}")
            sys.exit(1)
        print(f"\n{'=' * 60}")
        print(f"▶ {script}")
        print("=" * 60)
        r = subprocess.run([sys.executable, str(path)], cwd=ROOT, env=env)
        if r.returncode != 0:
            print(f"\n❌ Error en {script} (código {r.returncode})")
            sys.exit(r.returncode)

    fallos = 0
    for script in CHECKS:
        path = ROOT / "scripts" / script
        if not path.exists():
            continue
        print(f"\n{'=' * 60}")
        print(f"🧪 {script}")
        print("=" * 60)
        r = subprocess.run([sys.executable, str(path)], cwd=ROOT, env=env)
        if r.returncode != 0:
            fallos += 1

    print("\n✅ Pipeline completo. Datos en web/data/")
    if fallos:
        print(f"⚠️  {fallos} comprobación(es) fallaron.")
        sys.exit(1)


if __name__ == "__main__":
    main()
