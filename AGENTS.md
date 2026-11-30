# AGENTS.md — Instrucciones para agentes AI

> Visualizador de resultados electorales municipales de Marbella (2015/2019/2023). Pipeline Python + frontend
> estático Leaflet. Datos del Ministerio del Interior + INE.

## 🚀 Comandos clave

```bash
# Pipeline completo (orden estricto)
python run_all.py

# Paso a paso
python scripts/01_download.py        # descarga ZIPs infoelectoral
python scripts/02_parse_dat.py        # parsea .dat fixed-width, filtra Marbella
python scripts/03_load_ine.py         # carga shapefile de secciones censales
python scripts/04_join.py             # une geometría INE + resultados por sección
python scripts/05_normalize.py        # normaliza siglas, asigna colores, copia a web/
python scripts/06_download_nacional.py # descarga resultados del Congreso (EL PAÍS / Público)
python scripts/07_parse_nacional.py    # parsea el Congreso -> web/data/nacional/*.json

# Validación del motor de extrapolación (usa Node; salta si no está)
python scripts/test_proyeccion.py

# Servir la web
cd web && python -m http.server 8000
```

No hay tests automatizados del pipeline de datos municipales; la validación es ejecutar el pipeline de extremo
a extremo y abrir la web. El motor de la vista de extrapolación sí tiene comprobaciones automáticas
(`scripts/test_proyeccion.py`), porque sus números de referencia importan.

## 🗂️ Estructura

```
data/raw/{year}/            ZIPs descargados de infoelectoral (input)
data/raw/nacional/{tag}/    HTML crudo del Congreso por convocatoria (input, cache)
data/ine/                   Shapefile INE (input, no regenerar)
data/processed/{year}*.csv  Tablas intermedias del pipeline
data/processed/{year}.geojson  GeoJSON final (generado por 04_join)
data/processed/nacional/{tag}.json  Congreso parseado (generado por 07)
web/data/{year}.geojson     Copia para el frontend (generada por 05_normalize)
web/data/nacional/{tag}.json     Copia del Congreso para el frontend (generada por 07)
scripts/01-07_*.py          Pipeline en orden; cada script lee de processed y escribe el siguiente
web/proyeccion.js           Motor y vista de extrapolación (frontend, sin bundler)
```

## ⚠️ Reglas del proyecto

- **Encoding**: `.dat` se leen en **cp1252** (ver `read_line` en `02_parse_dat.py`); los CSVs/GeoJSON se
  escriben en **UTF-8**. No cambies esto.
- **Fixed-width**: el ancho de cada campo en los `.dat` está definido como tuplas `(inicio, fin)` en
  `02_parse_dat.py` (FIELDS_03, FIELDS_09, FIELDS_10). Las posiciones oficiales pueden variar entre
  convocatorias — si un parse falla en un año nuevo, revisa las posiciones reales del `.dat` antes de tocar
  las constantes.
- **Filtro Marbella**: `CPRO="29"` (Málaga) + `CMUN="069"`. Está hardcodeado en `02_parse_dat.py`. Cualquier
  ampliación a otro municipio requiere parametrizar.
- **Clave de join sección**: `CDIS` (2 dígitos, distrito) + `CSEC` (3 dígitos, sección). Coincide entre
  shapefile INE y `.dat`. En el GeoJSON final se concatena como `${cdis}-${csec}`.
- **`CSEC="000"`** = total del municipio (no es una sección real). Se excluye en el join; los totales se
  reconstruyen agregando mesas en el parser.
- **Partido "OTROS"**: cualquier candidatura que no case con `canonicalize()` en `05_normalize.py` cae aquí
  con color gris `#6b7280`. Si añades un partido nuevo, extiende `canonicalize()` Y la `PALETTE` en el mismo
  script.
- **Paleta de colores**: está centralizada en `05_normalize.py` (`PALETTE`). El frontend lee los colores del
  GeoJSON (`geojson.palette` + `feature.properties.winner_color`), no de una constante propia. Para añadir un
  color nuevo, edita solo ese script.
- **GeoJSON final**: el esquema está documentado en el README raíz. Cada feature incluye `results[]` con
  `cod`, `siglas`, `denominacion`, `votos`, `pct`, `siglas_canon`, `color`. No eliminar campos: el panel
  lateral del frontend los consume.
- **Modos de UI (mutuamente exclusivos)**: estándar (ganador → coropleta por `winner_color`), comparativa
  (panel multi-año con `partyGroupKey`) y oportunidad (panel de ranking + coropleta de rampa por
  `dificultad = gap_votos / (censo − votantes)`). Los tres se calculan en frontend sobre
  `web/data/{year}.geojson`; el pipeline Python no aporta datos extra para el modo oportunidad.
- **Vista de extrapolación**: NO es un modo del mapa. Es una hoja superpuesta a pantalla completa y trabaja
  sobre el **municipio entero**, no por sección censal. Su lógica vive en `web/proyeccion.js` (archivo propio,
  sin bundler); `web/app.js` solo engancha el botón `#extrapolationToggle`. Los datos que consume son
  `web/data/nacional/{2026,2023,2019-28A}.json` más los GeoJSON 2019 y 2023.
- **Equivalencias nacional ↔ local**: viven en `EQUIV` (`web/proyeccion.js`), indexadas por convocatoria
  nacional. Las coaliciones de la izquierda (SUMAR / UNIDAS PODEMOS / ADELANTE ANDALUCÍA) equivalen al partido
  local PODEMOS; PSOE nacional equivale a PSOE-A. Si se añaden datos de una convocatoria nueva, hay que
  revisar esa tabla.
- **Motor de extrapolación**: el modelo es el de `plan.md` (base local + colchón repartido por el usuario +
  swing nacional amortiguado por arraigo, renormalizado a 100 %). Sus números de referencia están fijados en
  `scripts/test_proyeccion.py`; si cambias el modelo, actualiza ese script y el README en el mismo cambio.
- **Reparto por defecto del colchón**: es la tabla `AFFINITY_ALLOC` (`web/proyeccion.js`), una hipótesis
  política que decide dónde acaba el voto de los partidos que no se presentan en local. **El backtest NO la
  usa** (allí se aplica la hipótesis neutra proporcional, porque el mapa es una decisión sobre 2027). Si
  cambias esa tabla, actualiza a la vez la tabla del README y las comprobaciones de `test_proyeccion.py`.

## 🧭 Convenciones de código

- Scripts numerados `01_…07_` se ejecutan en orden. El sufijo numérico es parte del contrato — no renombrar.
- Cada script es ejecutable directamente (`if __name__ == "__main__"`) y `run_all.py` los invoca en orden.
- **`06_` y `07_` nunca deben romper el pipeline**: si no hay red se avisa con ⚠️ y se conserva lo ya
  descargado (`web/data/nacional/*.json` está commiteado y es la fuente de verdad para la web). `01_download.py`
  tampoco debe abortar si el portal está bloqueado y el ZIP ya está en cache.
- Mensajes de progreso en stdout con emojis (`✓`, `⚠️`, `❌`) — mantener el estilo para logs consistentes.
- Paths siempre con `Path(__file__).resolve().parent.parent / "data" / ...` (relativo al script, no al cwd).
- Sin framework frontend: HTML/CSS/JS plano. Leaflet vía CDN con SRI hash en `index.html` — no cambiar a npm
  sin discutirlo.
- JS en modo estricto (`"use strict"`) y IIFE; sin módulos ES ni bundler.

## 🚫 Lo que NO hacer

- No borrar ni sobrescribir `data/ine/` ni `data/raw/` (son inputs).
- No hardcodear años fuera de las constantes `YEARS` / `YEARS_DICT` — son la fuente de verdad.
- No introducir dependencias nuevas en `requirements.txt` sin justificación (pandas, geopandas, shapely,
  pyproj, requests, tqdm es todo lo que se necesita).
- No commitear credenciales; las del Ministerio (`apiInfoelectoral:apiInfoelectoralPro`) son públicas y van en
  `01_download.py`, no en `.env`.
- No poner constantes de color en el frontend: la paleta sigue viviendo **solo** en `05_normalize.py`
  (`PALETTE`), y el frontend la lee del propio dato (`geojson.palette` y `partidos[].color`).
- No presentar la extrapolación como un pronóstico: el swing nacional se transfiere mal a las locales y el
  backtest lo demuestra. La honestidad del aviso es parte del producto.

## 📚 Contexto adicional

- Formato de los `.dat`: [docs/format_doc.txt](docs/format_doc.txt) (anotaciones propias + doc oficial del
  Ministerio).
- Estructura del GeoJSON, paleta y API: [README.md](README.md).
- Roadmap: estados S0–S6, S8 y S9 completados, S7 (geocodificación) pendiente — ver `README.md`.

## ✅ Checklist al terminar cambios

1. `python run_all.py` ejecuta sin errores y regenera los GeoJSON (y pasa `scripts/test_proyeccion.py`).
2. `cd web && python -m http.server 8000` carga `2015/2019/2023` sin 404 en consola.
3. Click en una sección abre el panel con candidaturas, votos y %.
4. Si tocaste partidos/siglas/colores, la leyenda se actualiza automáticamente (se renderiza desde
   `geojson.palette`).
5. Si tocaste el motor de extrapolación, `python scripts/test_proyeccion.py` sigue en verde y el README
   (tabla del backtest y números de referencia) está al día.
