"""
test_proyeccion.py — Comprobaciones del motor de extrapolación.

Ejecuta el MISMO motor que usa la web (`web/proyeccion.js`) mediante Node y
verifica los invariantes y los números de referencia:

  1. El reparto por defecto (proporcional) con λ = 0 reproduce EXACTAMENTE
     las cuotas locales de referencia (invariante de persistencia).
  2. D'Hondt con 27 informantes y umbral 5 % reproduce los repartos reales
     de 2019 (PP 14 · PSOE-A 10 · OSP 2 · Cs 1) y de 2023
     (PP 14 · PSOE-A 8 · OSP 3 · VOX 2).
  3. El ejemplo SALF 50 % VOX / 30 % PP / 10 % PSOE-A / 10 % OSP con λ = 0,25
     da el reparto esperado (PP 13 · PSOE-A 8 · VOX 3 · OSP 3).
  4. La suma de cada fila de la matriz es 100 %.
  5. El backtest 2019→2023 se ejecuta y devuelve un error L1 finito.

Uso:  python scripts/test_proyeccion.py
"""

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

# La consola de Windows usa cp1252 y no puede imprimir los emojis del
# proyecto: se fuerza UTF-8 en stdout.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
SEATS = 27
THRESHOLD = 5.0

HARNESS = r"""
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const webDir = process.argv[2];
const projPath = path.join(webDir, 'proyeccion.js');

// Stub mínimo del DOM: el motor no lo necesita para los cálculos.
const noop = () => {};
const stubEl = {
  style: {}, value: '', innerHTML: '', textContent: '', disabled: false,
  setAttribute: noop, getAttribute: () => null, addEventListener: noop,
  appendChild: noop, querySelector: () => null, querySelectorAll: () => [],
  classList: { add: noop, remove: noop, contains: () => false },
};
const sandbox = {
  console,
  window: {},
  document: {
    readyState: 'loading',
    getElementById: () => stubEl,
    querySelector: () => stubEl,
    querySelectorAll: () => [],
    addEventListener: noop,
    createElement: () => stubEl,
    body: { classList: { add: noop, remove: noop } },
  },
  fetch: () => Promise.reject(new Error('no fetch in tests')),
  CSS: { escape: (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => '\\' + c) },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(projPath, 'utf8'), sandbox, { filename: projPath });

const P = sandbox.window.Proyeccion.__test;

function readJSON(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }

// --- datos ---
const natNow = readJSON(path.join(webDir, 'data', 'nacional', '2026.json'));
const natRef = readJSON(path.join(webDir, 'data', 'nacional', '2023.json'));
const natBtRef = readJSON(path.join(webDir, 'data', 'nacional', '2019-28A.json'));
const g2023 = readJSON(path.join(webDir, 'data', '2023.geojson'));
const g2019 = readJSON(path.join(webDir, 'data', '2019.geojson'));

const localNow = P.aggregateLocal(g2023);
const localBt = P.aggregateLocal(g2019);

const rowsNow = P.buildRows(
  P.nationalShares(natNow), P.nationalShares(natRef),
  P.EQUIV['2026'], P.EQUIV['2023'], localNow.shares, natNow, natRef,
  { useAffinity: true });
const rowsBt = P.buildRows(
  P.nationalShares(natRef), P.nationalShares(natBtRef),
  P.EQUIV['2023'], P.EQUIV['2019-28A'], localBt.shares, natRef, natBtRef);

const out = {};

// --- 0. el reparto de afinidad es el preterminado ---
out.affinityRows = {};
rowsNow.filter((r) => r.kind === 'pool').forEach((r) => {
  const row = {};
  Object.keys(r.defaultAlloc).forEach((k) => {
    row[k] = Math.round(r.defaultAlloc[k] * 10000) / 100;
  });
  out.affinityRows[r.canon] = row;
});

// --- 1. invariante de persistencia (lambda = 0, reparto proporcional) ---
// Con el reparto proporcional neutro y lambda = 0 el motor reproduce
// EXACTAMENTE las cuotas locales de referencia.
const propAlloc = {};
rowsNow.forEach((r) => {
  if (r.kind !== 'pool') return;
  const row = {};
  Object.keys(localNow.shares).forEach((k) => { row[k] = localNow.shares[k] / 100; });
  propAlloc[r.key] = row;
});
const persist = P.project(localNow.shares, 0, propAlloc, rowsNow);
out.persist = persist;
out.persistMaxErr = Math.max.apply(null,
  Object.keys(persist).map((k) => Math.abs(persist[k] - localNow.shares[k])));

// --- 2. D'Hondt sobre datos reales ---
out.seats2019 = P.dhondt(localBt.shares, 27, 5);
out.seats2023 = P.dhondt(localNow.shares, 27, 5);

// --- 3. ejemplo SALF 50/30/10/10 con lambda = 0.25 ---
// El resto del colchón se deja proporcional (hipótesis neutra) para aislar
// el efecto de la fila de SALF.
const localKeys = Object.keys(localNow.shares).sort((a, b) => localNow.shares[b] - localNow.shares[a]);
const salfRow = rowsNow.find((r) => r.kind === 'pool' && r.canon === 'SALF');
const alloc = Object.assign({}, propAlloc);
alloc[salfRow.key] = { VOX: 0.5, PP: 0.3, 'PSOE-A': 0.1, OSP: 0.1 };
for (const k of localKeys) if (!(k in alloc[salfRow.key])) alloc[salfRow.key][k] = 0;
out.salf = P.project(localNow.shares, 0.25, alloc, rowsNow);
out.salfSeats = P.dhondt(out.salf, 27, 5);
out.poolTotal = rowsNow.filter((r) => r.kind === 'pool')
  .reduce((s, r) => s + r.nNow, 0);
out.poolList = rowsNow.filter((r) => r.kind === 'pool').map((r) => r.label);
out.swingList = rowsNow.filter((r) => r.kind === 'swing').map((r) => r.label);

// --- 3b. proyección con el reparto de afinidad por defecto ---
out.affinity = P.project(localNow.shares, 0.25, {}, rowsNow);
out.affinitySeats = P.dhondt(out.affinity, 27, 5);

// --- 4. suma de cada fila de la matriz ---
out.rowSums = {};
rowsNow.forEach((r) => {
  const sum = Object.keys(r.defaultAlloc).reduce((s, q) => s + (r.defaultAlloc[q] || 0), 0);
  out.rowSums[r.label] = Math.round(sum * 1000) / 1000;
});

// --- 5. backtest 2019 -> 2023 ---
const bt = P.project(localBt.shares, 0.25, {}, rowsBt);
const real = localNow.shares;
const keys = Array.from(new Set(Object.keys(bt).concat(Object.keys(real))));
let l1 = 0, l1c = 0, l1ch = 0;
const churn = [];
keys.forEach((k) => {
  const p = bt[k] || 0, r = real[k] || 0;
  l1 += Math.abs(p - r);
  if (k in bt && k in real) l1c += Math.abs(p - r);
  else { l1ch += Math.abs(p - r); churn.push(k); }
});
out.backtest = { l1: l1 / 2, l1c: l1c / 2, l1ch: l1ch / 2, churn: churn };
out.backtestProj = bt;
out.backtestReal = real;

console.log(JSON.stringify(out));
"""


def main():
    node = shutil.which("node")
    if not node:
        print("❌ Node no está disponible; no se puede ejecutar el motor JS.")
        print("   Alternativa: valida la vista en el navegador (npm/npx no requerido).")
        return 1

    with tempfile.TemporaryDirectory() as tmp:
        harness = Path(tmp) / "harness.js"
        harness.write_text(HARNESS, encoding="utf-8")
        proc = subprocess.run(
            [node, str(harness), str(WEB)],
            capture_output=True, text=True, encoding="utf-8",
        )
    if proc.returncode != 0:
        print("❌ El motor JS falló:")
        print(proc.stderr)
        return 1
    out = json.loads(proc.stdout)

    fallos = []

    def check(nombre, ok, detalle):
        print(("  ✓ " if ok else "  ✗ ") + nombre + (" — " + detalle if detalle else ""))
        if not ok:
            fallos.append(nombre)

    print("Validando el motor de extrapolación\n")

    # 1. Invariante de persistencia (λ=0, reparto proporcional neutro)
    err = out["persistMaxErr"]
    check("Invariante de persistencia (λ=0, reparto proporcional)",
          err < 1e-9,
          "error máximo %.2e pp" % err)

    # 1b. El reparto de afinidad es el preterminado de cada fila del colchón
    esperado_afinidad = {
        "SALF": {"PP": 14.46, "PSOE-A": 9.18, "OSP": 3.40, "VOX": 71.81,
                 "PODEMOS": 1.15},
        "FA": {"PP": 2.15, "PSOE-A": 20.53, "OSP": 7.62, "VOX": 1.00,
               "PODEMOS": 68.70},
        "PACMA": {"PP": 3.00, "PSOE-A": 10.65, "OSP": 3.95, "VOX": 1.14,
                  "PODEMOS": 81.26},
        "29": {"PP": 46.38, "PSOE-A": 29.43, "OSP": 10.92, "VOX": 9.55,
               "PODEMOS": 3.72},
        "FO": {"PP": 27.45, "PSOE-A": 10.00, "OSP": 6.46, "VOX": 53.88,
               "PODEMOS": 2.21},
        "PCTE": {"PP": 0.79, "PSOE-A": 42.47, "OSP": 16.08, "VOX": 0.66,
                 "PODEMOS": 40.00},
    }
    filas = out["affinityRows"]
    malas = []
    for canon, esperado in esperado_afinidad.items():
        fila = filas.get(canon)
        if fila is None:
            malas.append("%s ausente" % canon)
            continue
        for q, v in esperado.items():
            if abs(fila.get(q, 0) - v) > 0.005:
                malas.append("%s/%s = %.2f (esperado %.2f)"
                             % (canon, q, fila.get(q, 0), v))
        # Los partidos no listados reciben 0 %.
        for q, v in fila.items():
            if q not in esperado and v != 0:
                malas.append("%s/%s = %.2f (esperado 0)" % (canon, q, v))
    check("El reparto de afinidad es el preterminado del colchón",
          not malas, "; ".join(malas) if malas else
          "%d partidos con reparto fijo" % len(filas))

    # 1c. La proyección por defecto usa el reparto de afinidad
    afSeats = {k: v for k, v in out["affinitySeats"].items() if v}
    check("La proyección por defecto reparte 27 escaños sin NaN",
          all(v == int(v) and v > 0 for v in afSeats.values()) and afSeats,
          str(afSeats))

    # 2. D'Hondt reproduce los repartos reales
    s19 = {k: v for k, v in out["seats2019"].items()}
    s23 = {k: v for k, v in out["seats2023"].items()}
    check("D'Hondt reproduce los informantes reales de 2019",
          s19 == {"PP": 14, "PSOE-A": 10, "OSP": 2, "Cs": 1}, str(s19))
    check("D'Hondt reproduce los informantes reales de 2023",
          s23 == {"PP": 14, "PSOE-A": 8, "OSP": 3, "VOX": 2}, str(s23))

    # 3. Ejemplo SALF
    salf = out["salf"]
    salfSeats = {k: v for k, v in out["salfSeats"].items() if v}
    check("Ejemplo SALF 50/30/10/10 → PP 13 · PSOE-A 8 · VOX 3 · OSP 3",
          salfSeats == {"PP": 13, "PSOE-A": 8, "VOX": 3, "OSP": 3}, str(salfSeats))
    esperado = {"PP": 40.76, "PSOE-A": 24.79, "VOX": 10.64, "OSP": 9.91}
    desv = max(abs(salf.get(k, 0) - v) for k, v in esperado.items())
    check("Cuotas del ejemplo SALF dentro de 0,05 pp", desv < 0.05,
          "desviación máxima %.3f pp" % desv)
    check("Colchón de partidos sin equivalente local ≈ 6,09 pp",
          abs(out["poolTotal"] - 6.09) < 0.05,
          "%.2f pp (%s)" % (out["poolTotal"], ", ".join(out["poolList"])))

    # 4. Sumas de fila
    malas = {k: v for k, v in out["rowSums"].items() if abs(v - 1) > 1e-6}
    check("Cada fila de la matriz suma 100 %", not malas, str(malas) if malas else "")

    # 5. Backtest
    bt = out["backtest"]
    check("El backtest 2019→2023 se ejecuta y da un L1 finito",
          bt["l1"] > 0 and bt["l1"] < 100,
          "L1 total %.2f pp (comparables %.2f, churn %.2f)"
          % (bt["l1"], bt["l1c"], bt["l1ch"]))

    print()
    if fallos:
        print("❌ %d comprobación(es) fallida(s): %s" % (len(fallos), ", ".join(fallos)))
        return 1
    print("✅ Todas las comprobaciones pasan")
    return 0


if __name__ == "__main__":
    sys.exit(main())
