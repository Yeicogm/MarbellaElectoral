# MarbellaElectoral 🗳️🗺️

Visualizador web de resultados electorales de las elecciones municipales de Marbella, con comparativa entre
convocatorias (2015, 2019, 2023).

![Mapa coroplético de Marbella](docs/screenshot.png)

## ✨ Qué hace

- **Mapa coroplético** de Marbella: cada sección censal se colorea según el partido ganador.
- **Selector de año** (2015 / 2019 / 2023) en la cabecera.
- **Modo comparativa** (panel lateral): para una sección, muestra la evolución 2015→2019→2023 con deltas en
  puntos porcentuales.
- **Modo oportunidad** (panel lateral + coropleta de rampa): eligiendo un partido, calcula y rankea las
  secciones donde el esfuerzo es más efectivo para pasar al siguiente partido — combinando **votos mínimos
  para adelantar** y **ratio de dificultad** (gap ÷ abstención potencial). Las secciones se colorean con la
  rampa de intensidad del color del partido (muy fácil → muy difícil), con secciones ganadas en tono neutro y
  secciones sin candidatura en gris.
- **Click en una sección** → panel con resultados completos (candidaturas, votos, %, participación).
- **Vista de extrapolación** (hoja superpuesta): proyecta el resultado del **Congreso del 29-N-2026** en Marbella
  sobre la base municipal de 2023 y deja **repartir a mano el voto de los partidos que no se presentan en local**
  (SALF, FA, PACMA, 29, FO, PCTE), con reparto de escaños por D'Hondt y validación histórica.
- Datos oficiales del **Ministerio del Interior** + geometría de **INE**.

### 🎯 Modo oportunidad en detalle

Pensado para responder a la pregunta: _"¿en qué secciones vale más la pena invertir esfuerzo para que mi
partido escale posiciones?"_. Elige un partido y el modo calcula dos métricas por sección, ordenando el
ranking por la más fácil de "ganar".

#### Activación

1. Click en el botón **🎯 Oportunidad** de la cabecera (junto a "Comparar años"). Los modos son **mutuamente
   exclusivos**: activar Oportunidad desactiva Comparativa y viceversa.
2. Aparece el selector **Partido** con todos los partidos del año activo que obtuvieron algún voto, ordenados
   por total de votos descendente (con su total entre paréntesis).
3. La leyenda cambia de la paleta de ganadores a la **rampa de dificultad**:
   - `muy fácil (≤20%)` · `fácil (≤40%)` · `medio (≤70%)` · `difícil (>70%)` · `ya ganada` ·
     `sin candidatura`.

#### Métricas por sección (panel lateral)

| Columna     | Significado                                                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sección** | Distrito + sección censal (`D01-001`, etc.)                                                                                                           |
| **Líder**   | Partido que actualmente gana esa sección (color e insignia del partido)                                                                               |
| **Pos.**    | Posición del partido elegido en esa sección (`2º`, `3º`, …)                                                                                           |
| **↑ Sig.**  | **Votos para pasar al siguiente partido** (el inmediatamente superior). `0` si hay empate.                                                            |
| **↑ 1º**    | Votos para ganar la sección (diferencia con el líder). `—` si el partido ya es 1º.                                                                    |
| **Reserva** | `censo − votantes` = ciudadanos del censo que **no fueron a votar** (abstención). Es la "bolsa" de votos movilizables.                                |
| **Dif.**    | `↑ Sig. ÷ Reserva` = **dificultad**, expresada en %. Cuanto menor, más fácil movilizar los votos que faltan de la abstención. `—` si la reserva es 0. |
| **Part.**   | Participación de la sección (`votantes / censo`)                                                                                                      |

#### Criterios de orden (botones en la cabecera del panel)

- **Dificultad (vs abstención)** — _defecto_. Ordena por `Dif.` ascendente: las secciones más asequibles (más
  fácil "comprar" los votos que faltan de la bolsa de no-votantes) aparecen arriba. Es la vista
  **estratégica** para movilización.
- **Votos para adelantar** — Ordena por `↑ Sig.` ascendente: las secciones donde necesitas menos votos
  absolutos para pasar al siguiente partido, independientemente de la abstención. Es la vista **táctica** para
  un esfuerzo limitado en papeletas/voluntarios.

#### Casos del ranking

- **Secciones "asequibles"** (ranking principal, top 15 con botón "Ver todas"): el partido **no es 1º** y la
  sección tiene censo y candidatos reales (se descartan las secciones sin electores).
- **"A defender"** (panel inferior): secciones donde el partido **ya es 1º**, ordenadas por margen en votos
  sobre el 2º. Indica dónde hay que proteger la ventaja.
- **"Sin candidatura"** (gris tenue en el mapa): el partido no se presentó en esa sección. Excluidas del
  ranking.

#### Mapa en este modo

- **Rampa de color del partido**: la opacidad del color del partido elegido va de `0.85` (muy fácil) a `0.40`
  (difícil) según la dificultad calculada.
- **Tono neutro** del color del partido: secciones ya ganadas.
- **Gris muy tenue**: secciones donde el partido no se presenta.
- El **tooltip** del hover muestra los votos y la pp que faltan para adelantar, en vez del ganador.

#### Navegación

- **Click en una fila** del ranking → centra el mapa en esa sección y abre el panel de detalle estándar.
- El panel de detalle muestra un botón **← Volver al ranking de oportunidad** arriba (solo en este modo) para
  regresar al ranking con el mismo partido, año y criterio seleccionados.
- El modo es por sesión: al cambiar de año se recalculan las filas y se refresca el selector; al recargar la
  página se desactiva.

## 🔮 Extrapolación 29N-2026 → Locales 2027

Vista **municipal** (municipio entero, **no** por sección censal) que extrapola el resultado del **Congreso
del 29-N-2026** en Marbella a las próximas elecciones municipales. Se abre con el botón **🔮 Extrapolación**
de la cabecera y se superpone a pantalla completa (no es un modo más del mapa).

### De dónde salen los datos nacionales

El portal `infoelectoral.interior.gob.es` **no publica los resultados del Congreso por municipio** (su
desplegable de "Congreso" solo llega a julio de 2023) y además bloquea el acceso automatizado con Cloudflare
(HTTP 403). Los datos se obtienen de dos medios que reproducen las cifras oficiales del Ministerio y sí
permiten acceso máquina:

| Fuente         | Convocatorias                    | Formato             |
| -------------- | -------------------------------- | ------------------- |
| **EL PAÍS**    | 23-J-2023, 29-N-2026             | JSON-LD (`variableMeasured`) |
| **Público**    | 2016, 28-A-2019, 10-N-2019, 2023, 2026 | Tabla HTML renderizada en servidor |

Ambos coinciden **voto a voto** en las convocatorias donde están los dos (2023 y 2026), lo que valida el
parser. Los ficheros crudos se cachean en `data/raw/nacional/<convocatoria>/` y se parsean a
`web/data/nacional/<convocatoria>.json`.

**29-N-2026 en Marbella (Congreso)**, 100 % escrutado: PP 25.079 (37,04 %) · PSOE 16.236 (23,98 %) ·
VOX 15.435 (22,79 %) · ADELANTE ANDALUCÍA 6.060 (8,95 %) · SALF 2.174 (3,21 %) · FA 1.334 (1,97 %) ·
PACMA 354 (0,52 %) · PODEMOS 138 (0,20 %) · 29 113 (0,17 %) · FO 97 (0,14 %) · PCTE 50 (0,07 %).
Emitidos 68.507 · nulos 791 · blancos 646 · participación 73,74 %.

### El modelo

Todo se trabaja en **cuotas porcentuales de votos válidos**, sobre el municipio entero:

1. **Base local** `b(q)` — cuota de cada partido en las municipales de 2023, agregada desde
   `web/data/2023.geojson`:
   PP 41,33 · PSOE-A 26,24 · OSP 9,74 · VOX 8,52 · IMPULSA CIUDAD 4,45 · Cs 3,56 · PODEMOS 3,32 ·
   POR MI PUEBLO 2,83.
2. **Ancla de arraigo** `k(q) = b(q) / Nref(q)` — cuánto rinde ese partido aquí frente a su peso nacional en
   la convocatoria de referencia (23J-2023): PP 1,02 · PSOE-A 0,87 · VOX 0,48 · PODEMOS 0,36.
3. **Swing nacional amortiguado** `Δ(q) = λ · k(q) · (Nnow(q) − Nref(q))`, con **λ ∈ [0, 1]** controlable por
   el usuario (defecto **0,25**).
4. **Colchón** — los partidos que **no** existen en local aportan su cuota nacional:
   SALF 3,21 + FA 1,97 + PACMA 0,52 + 29 0,17 + FO 0,14 + PCTE 0,07 = **6,08 pp**. Esa masa se **resta** de la
   base en proporción a `b(q)` y se **vuelve a repartir** según la matriz del usuario. Semántica
   **conservadora de masa**: nunca se crean votos nuevos. Con el reparto proporcional a la base local
   (preset *persistencia*) y λ = 0 el resultado es **idéntico** a la persistencia (invariante verificada por
   `scripts/test_proyeccion.py`).
5. **Renormalización** a 100 %.
6. **Escaños** — D'Hondt con **27 informantes** y **umbral del 5 %** sobre votos válidos.

### El reparto por defecto (afinidad)

El preterminado de la matriz **no** es proporcional: es una hipótesis de afinidad política que decide **hacia
dónde iría el voto de cada partido nacional si no tuviera candidato local** en las municipales de 2027.

| Bloque nacional | PP | PSOE-A | OSP | VOX | IMPULSA | Cs | PODEMOS | PMP |
| --------------- | -- | ------ | --- | --- | ------- | -- | ------- | --- |
| **SALF** | 14,46 | 9,18 | 3,40 | **71,81** | 0 | 0 | 1,15 | 0 |
| **FA** | 2,15 | 20,53 | 7,62 | 1,00 | 0 | 0 | **68,70** | 0 |
| **PACMA** | 3,00 | 10,65 | 3,95 | 1,14 | 0 | 0 | **81,26** | 0 |
| **29** | **46,38** | 29,43 | 10,92 | 9,55 | 0 | 0 | 3,72 | 0 |
| **FO** | 27,45 | 10,00 | 6,46 | **53,88** | 0 | 0 | 2,21 | 0 |
| **PCTE** | 0,79 | **42,47** | 16,08 | 0,66 | 0 | 0 | 40,00 | 0 |

Lógica: SALF y FO se inclinan hacia VOX; FA y PACMA hacia PODEMOS; PCTE hacia el bloque de la izquierda
(PSOE-A / PODEMOS); 29 hacia PP. Los partidos que no aparecen en la tabla (IMPULSA, Cs, PMP) no reciben nada
de este voto.

Con este reparto y λ = 0,25 la proyección da **PP 12 · PSOE-A 8 · VOX 3 · OSP 3 · PODEMOS 1**. El botón
*Reparto por defecto (afinidad)* restaura esta tabla y *Proporcional (persistencia)* devuelve la hipótesis
neutra.

### Herramientas de la vista

- **Tabla nacional**: el resultado del 29N con votos, % y Δ frente al 23J (los partidos que comparten
  equivalente local se comparan **por grupo**: "ADELANTE ANDALUCÍA" y "PODEMOS" son el mismo bloque local).
- **Matriz de reparto**: una fila por bloque nacional. Las filas de partidos que no se presentan en local
  permiten decidir **dónde acaba su voto** (p. ej. SALF → 50 % VOX / 30 % PP / 10 % PSOE-A / 10 % OSP); las
  de partidos con equivalente local reparten su cambio nacional. Al editar una celda, el resto de la fila se
  reajusta automáticamente y la fila **siempre suma 100 %**. Presets: *reparto por defecto (afinidad)*,
  *proporcional (persistencia)*, *ejemplo SALF 50/30/10/10* y *todo el colchón a PP*.
- **Proyección 2027**: cuota proyectada, Δ en pp frente a 2023, **escaños** y barra comparativa.
- **Validación (backtest 2019→2023)**: aplica el **mismo motor** con base local 2019 y swing 28A→23J, y
  muestra el error real medido y el desglose del *churn* local. Aquí se usa la hipótesis **neutra**
  (proporcional): el mapa de afinidad es una decisión sobre 2027 y no tiene analogue en 2019.

### ⚠️ Esto no es un pronóstico

El swing nacional **se transfiere mal** a las locales, y el backtest lo demuestra: el error L1 apenas mejora
respecto a no mover nada.

| λ    | L1 total | L1 comparables | L1 churn local |
| ---- | -------- | -------------- | -------------- |
| 0,00 | 13,59 pp | 8,98 pp        | 4,61 pp        |
| 0,05 | **13,10 pp** | 8,56 pp    | 4,54 pp        |
| 0,25 | 14,39 pp | 10,09 pp       | 4,30 pp        |
| 1,00 | 25,31 pp | 21,66 pp       | 3,65 pp        |

La causa está desglosada en la propia vista: el error se reparte entre los partidos comparables (el swing
nacional no se parece al local: PP +21,9 pp a nivel nacional frente a +0,84 pp en las locales de 2023) y
el **churn local**, que por definición es invisible desde los datos nacionales (IU → CON ANDALUCÍA, UCIN se
separa de Cs, PASUR → POR MI PUEBLO, IMPULSA se parte en dos).

Por eso el valor de la herramienta está en el **reparto que controlas tú**, no en la proyección automática: es
un **explorador de escenarios**, no un pronóstico.

### Verificación

```bash
python scripts/test_proyeccion.py
```

Ejecuta el **mismo motor** que la web (vía Node) y comprueba: la invariante de persistencia (λ = 0 con
reparto proporcional), que el **reparto de afinidad es el preterminado** de cada fila del colchón, que D'Hondt
reproduce los repartos reales de 2019 (PP 14 · PSOE-A 10 · OSP 2 · Cs 1) y de 2023 (PP 14 · PSOE-A 8 · OSP 3 ·
VOX 2), que el ejemplo SALF da PP 13 · PSOE-A 8 · VOX 3 · OSP 3, y que cada fila de la matriz suma 100 %.

## 🌐 Despliegue en GitHub Pages

La web está preparada para servirse en GitHub Pages **sin tocar rutas ni paths**: el `app.js` auto-detecta el
base path del sitio en tiempo de carga (lee su propio `src` para deducir el directorio). Esto hace que la
misma build funcione en local (`http://localhost:8000/`) y en Pages (`https://<user>.github.io/<repo>/`) sin
cambios.

Hay un workflow de GitHub Actions ya configurado en
[`.github/workflows/pages.yml`](.github/workflows/pages.yml) que despliega **solo la carpeta `web/`** a GitHub
Pages en cada push a `main`. El repositorio tiene que tener Pages activado en modo **GitHub Actions**.

### Activación (1 click en GitHub)

1. Sube los cambios a `main` (incluye el workflow).
2. En el repo de GitHub, ve a **Settings → Pages**.
3. En **Source** elige **GitHub Actions** (en lugar de "Deploy from a branch").
4. El workflow `Deploy to GitHub Pages` se ejecuta automáticamente. Cuando termine (≈ 30 s), la web estará en
   `https://<usuario>.github.io/<repo>/`.

> ⚠️ **Por qué se ve el README en lugar de la web:** si al entrar a la URL ves el `README.md` renderizado, es
> que GitHub Pages está sirviendo desde la raíz del repo (modo "Deploy from a branch" apuntando a `main`).
> Solución: cambia el Source a **GitHub Actions** y haz un push — el workflow desplegará solo `web/`.

## 🏗️ Arquitectura

```
data/raw/        ZIPs descargados de infoelectoral.interior.gob.es
data/raw/nacional/  HTML crudo de los resultados del Congreso (cache)
data/ine/        Shapefile del seccionado censal (INE)
data/processed/  CSVs intermedios + GeoJSON finales por año
data/processed/nacional/  Resultados del Congreso parseados (JSON)
scripts/         Pipeline Python (01_download → 07_parse_nacional)
web/             Frontend estático (Leaflet + vista de extrapolación)
web/data/        GeoJSON municipales + JSON del Congreso (comprimidos en la web)
```

## 🚀 Instalación

```bash
# 1. Crear entorno virtual (opcional pero recomendado)
python -m venv venv
.\venv\Scripts\activate

# 2. Instalar dependencias
pip install -r requirements.txt
```

## ▶️ Ejecución

### Pipeline completo (descarga + procesa + genera GeoJSON)

```bash
python run_all.py
```

O paso a paso:

```bash
python scripts/01_download.py        # Descarga ZIPs 2015/2019/2023
python scripts/02_parse_dat.py        # Parsea .dat, filtra Marbella
python scripts/03_load_ine.py         # Carga shapefile INE
python scripts/04_join.py             # Une geometría + resultados
python scripts/05_normalize.py        # Normaliza candidaturas y colores
python scripts/06_download_nacional.py # Descarga resultados del Congreso (EL PAÍS / Público)
python scripts/07_parse_nacional.py    # Parsea el Congreso -> web/data/nacional/*.json
```

Los pasos 06 y 07 **nunca rompen el pipeline**: si no hay red se conserva lo ya descargado.

### Validar el motor de extrapolación

```bash
python scripts/test_proyeccion.py
```

Ejecuta el motor de `web/proyeccion.js` (vía Node) y comprueba los números de referencia. Requiere Node
instalado; si no lo está, lo indica y salta.

### Servir la web localmente

```bash
cd web
python -m http.server 8000
# Abre http://localhost:8000
```

## 📊 Datos

- **Resultados electorales**:
  [infoelectoral.interior.gob.es](https://infoelectoral.interior.gob.es/es/elecciones-celebradas/area-de-descargas/)
  — apartado "Elecciones a municipios de más de 250 habitantes".
  - API usada:
    `https://infoelectoral.interior.gob.es/min/archivos/extraccion?tipoConvocatoria=4&idConvocatoria={YYYYMM}`
  - Auth Basic (credenciales públicas del portal): `apiInfoelectoral:apiInfoelectoralPro`
- **Geometría de secciones censales**:
  [INE - Seccionado censal 2023](https://www.ine.es/dyngs/DAB/index.htm?cid=1389).
- **Resultados del Congreso por municipio** (para la vista de extrapolación):
  [EL PAÍS](https://elpais.com/espana/elecciones/generales/2026/congreso/01/29/69/) y
  [Público](https://www.publico.es/resultados-elecciones/generales/2026/congreso/andalucia/malaga/marbella),
  que reproducen las cifras oficiales del Ministerio. El Ministerio no los publica en
  `infoelectoral` (su API de "Congreso" solo llega a julio de 2023) y además bloquea el acceso automatizado.

## 🎨 Paleta de partidos

| Siglas                  | Color    | Hex       | Notas                    |
| ----------------------- | -------- | --------- | ------------------------ |
| PP                      | Azul     | `#1d4ed8` |                          |
| PSOE / PSOE-A           | Rojo     | `#dc2626` | Mismo color en variantes |
| VOX                     | Verde    | `#16a34a` |                          |
| Cs                      | Naranja  | `#f59e0b` |                          |
| UCIN                    | Celeste  | `#0ea5e9` | Locales de 2019 (no es Cs) |
| PODEMOS / IU / ADELANTE | Morado   | `#7c3aed` | Coaliciones de izquierda |
| UPyD                    | Lima     | `#a3e635` | Solo 2015                |
| POR MI PUEBLO           | Turquesa | `#0891b2` | Local Marbella           |
| OSP                     | Marrón   | `#a16207` | Local San Pedro          |
| IMPULSA CIUDAD          | Rosa     | `#db2777` | Local Marbella           |
| PA                      | Teal     | `#0d9488` | Partido Andalucista      |
| OTROS                   | Gris     | `#6b7280` | Resto                    |

Los colores de los partidos que solo compiten en el Congreso (para la vista de extrapolación) también salen
de la paleta centralizada en `scripts/05_normalize.py`: SALF `#eab308` · FA `#ef4444` · PACMA `#14b8a6` ·
FO `#a3a3a3` · PCTE `#94a3b8` · 29 `#d946ef`. El frontend los lee del propio dato, nunca de una constante
propia.

## 📁 Estructura de cada feature GeoJSON

```json
{
  "type": "Feature",
  "geometry": { "type": "Polygon", ... },
  "properties": {
    "year": "2023",
    "cpro": "29", "cmun": "069", "cdis": "01", "csec": "001",
    "n_mesas": 1,
    "censo": 576, "votantes": 336, "blancos": 5, "nulos": 3, "candidatos": 328,
    "participacion_pct": 58.33,
    "winner_canon": "PP",
    "winner_color": "#1d4ed8",
    "winner_pct": 48.78,
    "results": [
      { "cod": "000006", "siglas": "PP", "denominacion": "PARTIDO POPULAR", "votos": 160, "pct": 48.78, "siglas_canon": "PP", "color": "#1d4ed8" },
      ...
    ]
  }
}
```

## 🗺️ Roadmap

- [x] S0 — Setup del proyecto
- [x] S1 — Pipeline 2023 (descarga, parseo, normalización)
- [x] S2 — Join con INE (secciones censales)
- [x] S3 — Frontend MVP (Leaflet, click → panel)
- [x] S4 — Extender a 2015 y 2019
- [x] S5 — Selector de año, leyenda, paleta consistente
- [x] S6 — Modo comparativa multi-año (panel lateral)
- [x] S8 — Modo oportunidad: ranking de secciones por partido
- [x] S9 — Extrapolación 29N-2026 → Locales 2027 (vista municipal con reparto manual del colchón)
- [ ] S7 — Geocodificación de colegios electorales (Junta Electoral)

## 🔧 Detalles técnicos

- **Encoding:** los `.dat` del Ministerio están en cp1252 (Windows ANSI). El parser los lee con `cp1252` y los
  CSVs se escriben en UTF-8.
- **Codificación de candidaturas:** los códigos internos del Ministerio (`cod_candidatura`) son números de 6
  dígitos; varían entre años porque cada partido tiene un código distinto en cada convocatoria.
- **Filtro Marbella:** `CPRO=29` (Málaga) + `CMUN=069` (Marbella).
- **Secciones:** en el shapefile INE están como `CDIS` (2 dígitos) + `CSEC` (3 dígitos); en los `.dat` se
  llaman `cdis` + `csec`. El join se hace por la clave `CDIS+CSEC`.

## 📄 Licencia

MIT para el código. Los datos son propiedad del Ministerio del Interior y del INE.
