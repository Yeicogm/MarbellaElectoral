/* MarbellaElectoral — vista de extrapolación 29N-2026 → Locales 2027
 *
 * Vista MUNICIPAL (no por sección censal): proyecta el resultado del
 * Congreso del 29-N-2026 en Marbella sobre la base de las últimas
 * municipales, dejando que el usuario decida cómo se reparte el voto de los
 * partidos que no se presentan en local (SALF, FA, PACMA, 29, FO, PCTE).
 *
 * Motor (todo en cuotas porcentuales de votos válidos):
 *
 *   base        b(q)  = cuota local 2023 del partido q (municipio entero)
 *   pool             = partidos nacionales sin equivalente local; su masa
 *                      (n(p)) se resta de la base en proporción a b(q) y se
 *                      vuelve a repartir según la matriz del usuario
 *                      (semántica conservadora de masa: nunca se crean votos)
 *   arraigo    k(q)  = b(q) / Nref(q)   (cuánto rinde ese partido aquí
 *                      frente a su peso nacional de referencia)
 *   swing      Δ(q)  = λ · k(q) · (Nnow(q) − Nref(q))
 *   total            = se renormaliza a 100 %
 *   escaños          = D'Hondt, 27 informative, umbral 5 %
 *
 * Con reparto proporcional y λ = 0 el resultado es IDÉNTICO a la base 2023
 * (invariante del modelo).
 */
(function () {
  "use strict";

  const DATA_PATH = window.__marbellaDataPath || "data";

  const SEATS = 27;
  const THRESHOLD = 5; // % de votos válidos

  // Equivalencias nacional -> partido local, por convocatoria nacional.
  // Las coaliciones de la izquierda (SUMAR / UNIDAS PODEMOS / ADELANTE
  // ANDALUCÍA) se corresponden con el partido local PODEMOS.
  const EQUIV = {
    "2026": { PP: "PP", PSOE: "PSOE-A", VOX: "VOX", ADELANTE: "PODEMOS", PODEMOS: "PODEMOS" },
    "2023": { PP: "PP", PSOE: "PSOE-A", VOX: "VOX", SUMAR: "PODEMOS" },
    "2019-28A": { PP: "PP", PSOE: "PSOE-A", VOX: "VOX", PODEMOS: "PODEMOS", Cs: "Cs" },
    "2019-10N": { PP: "PP", PSOE: "PSOE-A", VOX: "VOX", PODEMOS: "PODEMOS", Cs: "Cs" },
  };

  /* Reparto por defecto de los partidos que NO se presentan en local.
   *
   * Hipótesis de afinidad política: hacia dónde iría el voto de cada
   * partido nacional si no tuviera candidato en las municipales de 2027.
   * Cada fila suma 100 % y está en la rejilla de 0,01 %, de modo que lo que
   * se ve es exactamente lo que se calcula.
   *
   * Los partidos que no aparecen aquí usan el reparto proporcional a la base
   * municipal (hipótesis neutra, equivalente a "persistencia").
   */
  const AFFINITY_ALLOC = {
    SALF:  { PP: 14.46, "PSOE-A": 9.18, OSP: 3.40, VOX: 71.81, PODEMOS: 1.15 },
    FA:    { PP: 2.15, "PSOE-A": 20.53, OSP: 7.62, VOX: 1.00, PODEMOS: 68.70 },
    PACMA: { PP: 3.00, "PSOE-A": 10.65, OSP: 3.95, VOX: 1.14, PODEMOS: 81.26 },
    "29":  { PP: 46.38, "PSOE-A": 29.43, OSP: 10.92, VOX: 9.55, PODEMOS: 3.72 },
    FO:    { PP: 27.45, "PSOE-A": 10.00, OSP: 6.46, VOX: 53.88, PODEMOS: 2.21 },
    PCTE:  { PP: 0.79, "PSOE-A": 42.47, OSP: 16.08, VOX: 0.66, PODEMOS: 40.00 },
  };

  // Etiquetas cortas para la matriz (solo presentación).
  const SHORT = {
    "IMPULSA CIUDAD": "IMPULSA",
    "POR MI PUEBLO": "PMP",
    "ADELANTE ANDALUCÍA": "ADEL. AND.",
    "MÁS PAÍS-ANDALUCÍA": "MÁS PAÍS",
    "RECORTES CERO-GV": "REC. CERO",
    "RECORTES CERO": "REC. CERO",
  };

  const state = {
    lambda: 0.25,
    natNow: null, // 29N-2026
    natRef: null, // 23J-2023 (congreso)
    natBtRef: null, // 28A-2019 (congreso)
    natBtNow: null, // 23J-2023 (congreso)
    localNow: null, // agregado municipal 2023
    localBt: null, // agregado municipal 2019
    rows: [],
    alloc: {},
    opened: false,
  };

  /* ---------- utilidades ---------- */

  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function pct(v, dec) {
    if (v == null || isNaN(v)) return "—";
    return v.toFixed(dec == null ? 2 : dec).replace(".", ",") + " %";
  }

  function num(v) {
    return (v == null || isNaN(v)) ? "—" : Math.round(v).toLocaleString("es-ES");
  }

  /** Formatea un número con decimales y coma decimal (sin sufijo de %). */
  function dec(v, d) {
    return (v == null || isNaN(v)) ? "—" : v.toFixed(d == null ? 2 : d).replace(".", ",");
  }

  function short(name) {
    return SHORT[name] || name;
  }

  /* ---------- carga de datos ---------- */

  async function fetchJSON(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`No se pudo cargar ${url}`);
    return r.json();
  }

  function nationalShares(nac) {
    const out = {};
    (nac.partidos || []).forEach((p) => {
      out[p.canon] = p.pct;
    });
    return out;
  }

  function aggregateLocal(geojson) {
    const votos = {};
    let total = 0;
    (geojson.features || []).forEach((f) => {
      (f.properties.results || []).forEach((r) => {
        const k = r.siglas_canon;
        votos[k] = (votos[k] || 0) + r.votos;
        total += r.votos;
      });
    });
    const shares = {};
    Object.keys(votos).forEach((k) => {
      shares[k] = (100 * votos[k]) / total;
    });
    return { shares, votos, total };
  }

  /* ---------- motor de proyección ---------- */

  function defaultPoolRow(baseShares) {
    const row = {};
    Object.keys(baseShares).forEach((q) => {
      row[q] = baseShares[q] / 100;
    });
    return row;
  }

  /**
   * Reparto por defecto de un partido que no se presenta en local.
   *
   * Si el partido tiene una hipótesis de afinidad en AFFINITY_ALLOC se usa
   * esa (preterminado del usuario); si no, se cae al reparto proporcional a
   * la base municipal (hipótesis neutra).
   *
   * Se redondea a la rejilla de 0,01 % para que lo que se ve en los inputs
   * sea EXACTAMENTE lo que calcula el motor.
   */
  function defaultPoolRowFor(canon, baseShares, useAffinity) {
    const keys = Object.keys(baseShares);
    if (!useAffinity) return defaultPoolRow(baseShares);
    const map = AFFINITY_ALLOC[canon];
    if (!map) return defaultPoolRow(baseShares);
    const row = {};
    keys.forEach((q) => {
      row[q] = (map[q] || 0) / 100;
    });
    return roundRow(row, keys);
  }

  /**
   * Redondea una fila de reparto a centésimas de porcentaje (rejilla de
   * 0,01 %) y reparte el resto entre las celdas mayores, de modo que la fila
   * sume EXACTAMENTE 100 %.
   *
   * Se usa para lo que el usuario EDITA y para lo que se MUESTRA. El reparto
   * por defecto (proporcional a la base local) se conserva sin redondear en
   * el motor, para que la invariante de persistencia sea exacta; la
   * diferencia con lo mostrado es inferior a 0,005 pp y no se aprecia.
   */
  function roundRow(row, localKeys) {
    const UNITS = 10000; // 10000 unidades de 0,01 % = 100 %
    const units = {};
    let sum = 0;
    localKeys.forEach((q) => {
      const u = Math.max(0, Math.round((row[q] || 0) * UNITS));
      units[q] = u;
      sum += u;
    });
    // Reparto del resto: de uno en uno, de la celda mayor a la menor.
    // Puede ser negativo si el redondeo ha excedido la rejilla: en ese
    // caso se quita de las celdas mayores (nunca se crea ni se destruye masa).
    let resto = UNITS - sum;
    const orden = localKeys.slice().sort((a, b) => units[b] - units[a]);
    let i = 0;
    while (resto > 0 && orden.length) {
      units[orden[i % orden.length]] += 1;
      resto -= 1;
      i += 1;
    }
    i = 0;
    let guard = 0;
    while (resto < 0 && orden.length && guard < orden.length * 2) {
      const k = orden[i % orden.length];
      if (units[k] > 0) {
        units[k] -= 1;
        resto += 1;
      }
      i += 1;
      guard += 1;
    }
    const out = {};
    localKeys.forEach((q) => {
      out[q] = units[q] / UNITS;
    });
    return out;
  }

  /** Fila de reparto tal y como se muestra en los inputs. */
  function effectiveRow(key, localKeys) {
    const r = state.rows.find((x) => x.key === key);
    if (!r) return {};
    return roundRow(state.alloc[key] || r.defaultAlloc, localKeys);
  }

  /**
   * Filas de la matriz de reparto para una proyección concreta.
   * Cada fila es un bloque nacional: o bien unaثة de partidos con
   * equivalente local (su masa es el swing nacional), o bien un partido sin
   * equivalente local (su masa es su cuota nacional completa).
   */
  function buildRows(natNow, natRef, equivNow, equivRef, baseShares, natNowDoc, natRefDoc, opts) {
    const useAffinity = !!(opts && opts.useAffinity);
    const localKeys = Object.keys(baseShares);
    // Nombre mostrable de un partido nacional, resuelto en la convocatoria
    // concreta: dos convocatorias pueden compartir canon con siglas
    // distintas (p. ej. PODEMOS en 2026 vs PODEMOS-IU LV CA-EQUO en 2019).
    const siglaIn = (doc, canon) => {
      const hit = ((doc && doc.partidos) || []).find((p) => p.canon === canon);
      return hit && hit.siglas ? hit.siglas : canon;
    };
    const rows = [];

    // 1) Bloques con equivalente local (uno por partido local).
    //    Se incluyen también los que han desaparecido del panorama nacional
    //    (Nnow = 0): su swing es negativo y es una pérdida de votos real.
    localKeys.forEach((q) => {
      const nowParties = Object.keys(natNow).filter((p) => equivNow[p] === q);
      const refParties = Object.keys(natRef).filter((p) => equivRef[p] === q);
      const nNow = nowParties.reduce((s, p) => s + natNow[p], 0);
      const nRef = refParties.reduce((s, p) => s + natRef[p], 0);
      if (nNow === 0 && nRef === 0) return; // nunca estuvo en nacional: solo local
      const k = nRef > 0 ? baseShares[q] / nRef : 0;
      const parties = nowParties.length ? nowParties : refParties;
      const doc = nowParties.length ? natNowDoc : natRefDoc;
      const row = {};
      row[q] = 1;
      rows.push({
        key: "B:" + q,
        kind: "swing",
        local: q,
        parties: parties,
        canon: parties[0],
        label: parties.map((p) => siglaIn(doc, p)).join(" + "),
        nNow: nNow,
        nRef: nRef,
        k: k,
        defaultAlloc: row,
      });
    });

    // 2) Partidos sin equivalente local: el "colchón".
    Object.keys(natNow).forEach((p) => {
      const q = equivNow[p] || null;
      if (q && Object.prototype.hasOwnProperty.call(baseShares, q)) return;
      rows.push({
        key: "P:" + p,
        kind: "pool",
        local: null,
        parties: [p],
        canon: p,
        label: siglaIn(natNowDoc, p),
        nNow: natNow[p],
        nRef: natRef[p] || 0,
        k: 0,
        defaultAlloc: defaultPoolRowFor(p, baseShares, useAffinity),
      });
    });

    rows.sort((a, b) => (a.kind === b.kind ? b.nNow - a.nNow : a.kind === "swing" ? -1 : 1));
    return rows;
  }

  function project(baseShares, lambda, alloc, rows) {
    const localKeys = Object.keys(baseShares);
    const poolRows = rows.filter((r) => r.kind === "pool");
    const swingRows = rows.filter((r) => r.kind === "swing");
    const poolMass = poolRows.reduce((s, r) => s + r.nNow, 0);

    // La masa del colchón se resta de la base (proporcionalmente)…
    const out = {};
    localKeys.forEach((q) => {
      out[q] = baseShares[q] * (1 - poolMass / 100);
    });

    // …y se vuelve a repartir según la matriz del usuario. Una fila que el
    // usuario ha editado ya viene redondeada a la rejilla de 0,01 % (es
    // exactamente lo que ve en los inputs); la fila por defecto se usa sin
    // redondear para conservar la invariante de persistencia.
    poolRows.forEach((r) => {
      const row = alloc[r.key] || r.defaultAlloc;
      localKeys.forEach((q) => {
        out[q] += r.nNow * (row[q] || 0);
      });
    });

    // Swing nacional amortiguado por el arraigo local.
    swingRows.forEach((r) => {
      const mass = lambda * r.k * (r.nNow - r.nRef);
      const row = alloc[r.key] || r.defaultAlloc;
      localKeys.forEach((q) => {
        out[q] += mass * (row[q] || 0);
      });
    });

    const tot = localKeys.reduce((s, q) => s + out[q], 0);
    const res = {};
    localKeys.forEach((q) => {
      res[q] = tot ? (100 * out[q]) / tot : 0;
    });
    return res;
  }

  function dhondt(shares, seats, threshold) {
    const divs = [];
    Object.keys(shares).forEach((q) => {
      const v = shares[q];
      if (v < threshold) return;
      for (let i = 1; i <= seats; i++) divs.push({ q: q, v: v / i });
    });
    divs.sort((a, b) => b.v - a.v);
    const out = {};
    divs.slice(0, seats).forEach((d) => {
      out[d.q] = (out[d.q] || 0) + 1;
    });
    return out;
  }

  /* ---------- datos derivados ---------- */

  function currentRows() {
    return buildRows(
      nationalShares(state.natNow),
      nationalShares(state.natRef),
      EQUIV["2026"],
      EQUIV["2023"],
      state.localNow.shares,
      state.natNow,
      state.natRef,
      { useAffinity: true }
    );
  }

  /**
   * Filas del backtest 2019→2023.
   *
   * Aquí NO se aplica el mapa de afinidad: ese mapa expresa dónde acabarían
   * los votos de SALF/FA/FO… en las municipales de 2027, y no tiene analogue
   * en 2019. El backtest usa la hipótesis neutra (reparto proporcional) para
   * medir el motor de swing sin mezclar una hipótesis política de 2027.
   */
  function backtestRows() {
    return buildRows(
      nationalShares(state.natBtNow),
      nationalShares(state.natBtRef),
      EQUIV["2023"],
      EQUIV["2019-28A"],
      state.localBt.shares,
      state.natBtNow,
      state.natBtRef
    );
  }

  function colorFor(canon) {
    const pal = state.localNow.palette || {};
    return pal[canon] || "#6b7280";
  }

  /* ---------- render: tabla nacional 29N ---------- */

  /** Cuota nacional equivalente de un partido de 2026 en la convocatoria de
   *  2023, para la columna "Δ vs 23J". */
  /**
   * Variación de un partido de 2026 respecto a la convocatoria de 2023.
   *
   * Los partidos con equivalente local se comparan por GRUPO: en 2026
   * "ADELANTE ANDALUCÍA" y "PODEMOS" son el mismo bloque local (PODEMOS), y
   * en 2023 ese bloque era "SUMAR". Comparar partido a partido daría cifras
   * sin sentido, así que la comparación se hace sobre la suma del grupo.
   * Los partidos sin equivalente local se comparan consigo mismos (si
   * existían en 2023) o se marcan como nuevos.
   */
  function deltaVs23J(canon2026) {
    const nowShares = nationalShares(state.natNow);
    const refShares = nationalShares(state.natRef);
    const target = EQUIV["2026"][canon2026];

    if (target) {
      const groupNow = Object.keys(nowShares).filter((c) => EQUIV["2026"][c] === target);
      const groupRef = Object.keys(refShares).filter((c) => EQUIV["2023"][c] === target);
      const nNow = groupNow.reduce((s, c) => s + nowShares[c], 0);
      const nRef = groupRef.reduce((s, c) => s + refShares[c], 0);
      if (!nRef) return { value: null, group: groupNow.length > 1 };
      return { value: nNow - nRef, group: groupNow.length > 1 };
    }

    // Sin equivalente local: se compara consigo mismo en 2023.
    if (refShares[canon2026] != null) {
      return { value: nowShares[canon2026] - refShares[canon2026], group: false };
    }
    return { value: null, group: false };
  }

  function renderNationalTable() {
    const nac = state.natNow;
    const rows = (nac.partidos || []).map((p) => {
      const d = deltaVs23J(p.canon);
      const delta = d.value;
      const suffix = d.group ? ' <span class="muted">(grupo)</span>' : "";
      return `<tr>
        <th scope="row"><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.siglas)}</th>
        <td class="num">${num(p.votos)}</td>
        <td class="num">${pct(p.pct)}</td>
        <td class="num">${delta == null ? "nuevo" : (delta >= 0 ? "+" : "") + dec(delta) + " pp" + suffix}</td>
      </tr>`;
    }).join("");

    $("nationalTotals").innerHTML = `
      <div><span>Emitidos</span><strong>${num(nac.emitidos)}</strong></div>
      <div><span>Nulos</span><strong>${num(nac.nulos)}</strong></div>
      <div><span>En blanco</span><strong>${num(nac.blancos)}</strong></div>
      <div><span>Censo</span><strong>${num(nac.censo)}</strong></div>
      <div><span>Participación</span><strong>${pct(nac.participacion_pct)}</strong></div>`;
    $("nationalBody").innerHTML = rows;
  }

  /* ---------- render: matriz de reparto ---------- */

  function renderMatrix() {
    const localKeys = Object.keys(state.localNow.shares).sort(
      (a, b) => state.localNow.shares[b] - state.localNow.shares[a]
    );
    state.localKeys = localKeys;

    const head = localKeys
      .map((q) => `<th scope="col" title="${esc(q)}"><span class="dot" style="background:${esc(colorFor(q))}"></span>${esc(short(q))}</th>`)
      .join("");

    const body = state.rows.map((r) => {
      const row = effectiveRow(r.key, localKeys);
      const cells = localKeys.map((q) => {
        const frac = row[q] || 0;
        return `<td><input type="number" min="0" max="100" step="0.01" value="${(frac * 100).toFixed(2)}"
            data-row="${esc(r.key)}" data-local="${esc(q)}" aria-label="${esc(r.label)} → ${esc(q)}"></td>`;
      }).join("");
      const kind = r.kind === "pool"
        ? '<span class="tag tag-pool">no se presenta en local</span>'
        : '<span class="tag tag-swing">cambio nacional</span>';
      return `<tr data-rowkey="${esc(r.key)}">
        <th scope="row">
          <span class="row-title">${esc(r.label)}</span>
          ${kind}
          <span class="row-mass" data-mass="${esc(r.key)}"></span>
        </th>
        ${cells}
        <td class="sum-cell"><span class="row-sum">100,0</span></td>
        <td><button type="button" class="row-reset" data-reset="${esc(r.key)}" title="Restablecer esta fila">↺</button></td>
      </tr>`;
    }).join("");

    $("matrixHead").innerHTML = `<tr><th scope="col">Bloque nacional</th>${head}<th scope="col">Σ</th><th scope="col"></th></tr>`;
    $("matrixBody").innerHTML = body;
    updateMatrixSums();
    updateMatrixMasses();
  }

  /** Masa de cada fila: para el colchón es su cuota nacional; para los
   *  bloques con equivalente local es el swing nacional (depende de λ). */
  function updateMatrixMasses() {
    state.rows.forEach((r) => {
      const el = document.querySelector(`#matrixBody [data-mass="${CSS.escape(r.key)}"]`);
      if (!el) return;
      if (r.kind === "pool") {
        el.className = "row-mass";
        el.innerHTML = `cuota nacional ${r.nNow.toFixed(2).replace(".", ",")} pp`;
      } else {
        const mass = state.lambda * r.k * (r.nNow - r.nRef);
        el.className = "row-mass" + (mass < 0 ? " neg" : "");
        el.innerHTML = `swing ${mass >= 0 ? "+" : ""}${mass.toFixed(2).replace(".", ",")} pp ` +
          `<span class="muted">(${r.nNow.toFixed(2).replace(".", ",")} % ahora vs ` +
          `${r.nRef.toFixed(2).replace(".", ",")} % en la referencia)</span>`;
      }
    });
  }

  function updateMatrixSums() {
    const localKeys = state.localKeys || [];
    document.querySelectorAll("#matrixBody tr").forEach((tr) => {
      const key = tr.getAttribute("data-rowkey");
      const row = effectiveRow(key, localKeys);
      const sum = localKeys.reduce((s, q) => s + (row[q] || 0), 0);
      const el = tr.querySelector(".row-sum");
      if (el) {
        el.textContent = (sum * 100).toFixed(2).replace(".", ",");
        el.className = "row-sum" + (Math.abs(sum - 1) < 1e-6 ? " ok" : " bad");
      }
    });
  }

  /**
   * Al editar una celda, ese valor manda y el resto de la fila se
   * reajusta proporcionalmente (o a partes iguales si no hay referencia).
   * Todo se trabaja en centésimas de porcentaje: la fila siempre suma 100.
   */
  function setCell(key, local, value, inputEl) {
    const r = state.rows.find((x) => x.key === key);
    if (!r) return;
    const localKeys = state.localKeys || [];
    const v = Math.max(0, Math.min(100, isNaN(value) ? 0 : value));
    const row = Object.assign({}, effectiveRow(key, localKeys));
    row[local] = v / 100;
    const rest = localKeys.filter((q) => q !== local);
    const restSum = rest.reduce((s, q) => s + (row[q] || 0), 0);
    const remain = Math.max(0, 1 - v / 100);
    if (rest.length) {
      if (restSum > 0) {
        rest.forEach((q) => {
          row[q] = ((row[q] || 0) / restSum) * remain;
        });
      } else {
        rest.forEach((q) => {
          row[q] = remain / rest.length;
        });
      }
    }
    // Se guarda la fila ya redondeada: es exactamente la que se muestra.
    state.alloc[key] = roundRow(row, localKeys);

    // Refresca los inputs de la fila (sin tocar el que se está editando,
    // para no perder el foco ni la posición del cursor).
    document.querySelectorAll(`#matrixBody input[data-row="${CSS.escape(key)}"]`).forEach((inp) => {
      const q = inp.getAttribute("data-local");
      if (inp !== inputEl) inp.value = (state.alloc[key][q] * 100).toFixed(2);
    });

    updateMatrixSums();
    renderResults();
  }

  function resetRow(key) {
    delete state.alloc[key];
    const localKeys = state.localKeys || [];
    const r = state.rows.find((x) => x.key === key);
    if (!r) return;
    const row = effectiveRow(key, localKeys);
    document.querySelectorAll(`#matrixBody input[data-row="${CSS.escape(key)}"]`).forEach((inp) => {
      const q = inp.getAttribute("data-local");
      inp.value = (row[q] * 100).toFixed(2);
    });
    updateMatrixSums();
    renderResults();
  }

  /* ---------- render: proyección ---------- */

  function renderProjection() {
    const base = state.localNow.shares;
    const res = project(base, state.lambda, state.alloc, state.rows);
    const seats = dhondt(res, SEATS, THRESHOLD);
    const seatsBase = dhondt(base, SEATS, THRESHOLD);

    const keys = Object.keys(res).sort((a, b) => res[b] - res[a]);
    const maxPct = Math.max.apply(null, keys.map((k) => Math.max(res[k], base[k])));

    $("projectionBody").innerHTML = keys.map((k) => {
      const d = res[k] - base[k];
      const s = seats[k] || 0;
      const sb = seatsBase[k] || 0;
      const seatTag = s === sb
        ? `<span class="seat same">${s}</span>`
        : `<span class="seat ${s > sb ? "up" : "down"}">${s}</span>`;
      return `<tr>
        <th scope="row"><span class="dot" style="background:${esc(colorFor(k))}"></span>${esc(k)}</th>
        <td class="num">${pct(base[k])}</td>
        <td class="num strong">${pct(res[k])}</td>
        <td class="num ${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : ""}${d.toFixed(2).replace(".", ",")} pp</td>
        <td class="seats-cell">${seatTag}</td>
        <td class="bar-cell">
          <div class="bar"><span class="bar-old" style="width:${(100 * base[k]) / maxPct}%"></span>
          <span class="bar-new" style="width:${(100 * res[k]) / maxPct}%"></span></div>
        </td>
      </tr>`;
    }).join("");

    const totalSeats = keys.reduce((s, k) => s + (seats[k] || 0), 0);
    $("projectionSummary").innerHTML = `
      <span>Reparto 2027 (D'Hondt, ${SEATS} informative, umbral ${THRESHOLD} %):</span>
      <strong>${keys.filter((k) => seats[k]).map((k) => `${esc(short(k))} ${seats[k]}`).join(" · ") || "—"}</strong>
      <span class="muted">(${totalSeats} repartidos)</span>`;
  }

  /* ---------- render: validación (backtest) ---------- */

  function renderBacktest() {
    const base = state.localBt.shares;
    const rows = backtestRows();
    const res = project(base, state.lambda, {}, rows);
    const real = state.localNow.shares; // 2023 real
    const keys = Array.from(new Set(Object.keys(res).concat(Object.keys(real))));

    let l1 = 0, l1c = 0, l1ch = 0;
    const churn = [];
    const body = [];
    keys.forEach((k) => {
      const p = res[k] || 0;
      const r = real[k] || 0;
      l1 += Math.abs(p - r);
      const comparable = k in res && k in real;
      if (comparable) l1c += Math.abs(p - r);
      else {
        l1ch += Math.abs(p - r);
        churn.push({ k: k, proj: p, real: r });
      }
      body.push({ k: k, proj: p, real: r, comparable: comparable });
    });
    l1 /= 2; l1c /= 2; l1ch /= 2;

    const realSeats = dhondt(real, SEATS, THRESHOLD);
    const projSeats = dhondt(res, SEATS, THRESHOLD);
    const seatOk = Object.keys(realSeats).every((k) => (projSeats[k] || 0) === realSeats[k])
      && Object.keys(projSeats).every((k) => (realSeats[k] || 0) === projSeats[k]);

    $("backtestBody").innerHTML = body
      .sort((a, b) => b.real - a.real || b.proj - a.proj)
      .map((b) => `<tr class="${b.comparable ? "" : "churn"}">
        <th scope="row"><span class="dot" style="background:${esc(colorFor(b.k))}"></span>${esc(b.k)}
          ${b.comparable ? "" : '<span class="tag tag-churn">churn</span>'}</th>
        <td class="num">${b.proj ? pct(b.proj) : "—"}</td>
        <td class="num">${b.real ? pct(b.real) : "—"}</td>
        <td class="num ${b.proj - b.real >= 0 ? "up" : "down"}">${b.proj - b.real >= 0 ? "+" : ""}${(b.proj - b.real).toFixed(2).replace(".", ",")} pp</td>
      </tr>`).join("");

    $("backtestMetrics").innerHTML = `
      <div><span>Error L1 total</span><strong>${l1.toFixed(2).replace(".", ",")} pp</strong></div>
      <div><span>L1 partidos comparables</span><strong>${l1c.toFixed(2).replace(".", ",")} pp</strong></div>
      <div><span>L1 churn local</span><strong>${l1ch.toFixed(2).replace(".", ",")} pp</strong></div>
      <div><span>λ usado</span><strong>${state.lambda.toFixed(2).replace(".", ",")}</strong></div>`;

    $("backtestChurn").innerHTML = churn.length
      ? churn.map((c) => `<li><strong>${esc(c.k)}</strong>: proyectado ${pct(c.proj)} · real ${pct(c.real)}</li>`).join("")
      : "<li>Sin churn en esta convocatoria.</li>";

    // El motor D'Hondt se valida por separado (reproduce el reparto real
    // cuando se aplica a los datos reales); lo que se muestra aquí es si la
    // PROYECCIÓN acierta con ese reparto, que es otra cosa.
    const seatList = Object.keys(realSeats).sort((a, b) => realSeats[b] - realSeats[a])
      .map((k) => `${esc(short(k))} ${realSeats[k]}`).join(" · ");
    const projList = Object.keys(projSeats).sort((a, b) => projSeats[b] - projSeats[a])
      .map((k) => `${esc(short(k))} ${projSeats[k]}`).join(" · ");
    $("backtestSeats").innerHTML = `
      <span>Reparto real 2023 (D'Hondt sobre los datos reales):</span>
      <strong>${seatList}</strong>
      <span class="muted">· el motor D'Hondt sí reproduce este reparto cuando se aplica a los datos reales</span>
      <br>
      <span>Reparto proyectado por el motor para 2023:</span>
      <strong>${projList || "—"}</strong>
      <span class="muted">· ${seatOk
        ? "la proyección acierta el reparto real"
        : "la proyección NO acierta el reparto real"}</span>`;
  }

  /* ---------- render global ---------- */

  function renderResults() {
    renderProjection();
    renderBacktest();
    updateMatrixMasses();
    $("lambdaOut").textContent = state.lambda.toFixed(2).replace(".", ",");
    const warn = $("lambdaWarn");
    warn.style.display = state.lambda > 0.5 ? "" : "none";
  }

  /* ---------- presets ---------- */

  function applyPreset(name) {
    state.alloc = {};
    const localKeys = state.localKeys || Object.keys(state.localNow.shares);
    if (name === "afinidad") {
      // Preterminado del modelo: cada fila usa su reparto de afinidad
      // (AFFINITY_ALLOC) o, si no tiene, el proporcional a la base.
    } else if (name === "persistencia") {
      // Hipótesis neutra: el colchón se reparte como la base municipal.
      // Con esto y λ = 0 el modelo reproduce EXACTAMENTE la base 2023.
      state.rows.forEach((r) => {
        if (r.kind !== "pool") return;
        const row = {};
        localKeys.forEach((q) => {
          row[q] = (state.localNow.shares[q] || 0) / 100;
        });
        state.alloc[r.key] = row;
      });
    } else if (name === "pool-pp") {
      state.rows.forEach((r) => {
        if (r.kind !== "pool") return;
        const row = {};
        localKeys.forEach((q) => { row[q] = 0; });
        row.PP = 1;
        state.alloc[r.key] = row;
      });
    } else if (name === "salf") {
      const key = state.rows.find((r) => r.kind === "pool" && r.canon === "SALF");
      if (key) {
        const row = {};
        localKeys.forEach((q) => { row[q] = 0; });
        row.VOX = 0.5; row.PP = 0.3; row["PSOE-A"] = 0.1; row.OSP = 0.1;
        state.alloc[key.key] = roundRow(row, localKeys);
      }
    }
    renderMatrix();
    renderResults();
  }

  /* ---------- eventos ---------- */

  function wire() {
    $("matrixBody").addEventListener("input", (e) => {
      const inp = e.target;
      if (!inp.matches("input[data-row]")) return;
      setCell(
        inp.getAttribute("data-row"),
        inp.getAttribute("data-local"),
        parseFloat(inp.value),
        inp
      );
    });

    $("matrixBody").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-reset]");
      if (btn) resetRow(btn.getAttribute("data-reset"));
    });

    $("lambdaRange").addEventListener("input", (e) => {
      state.lambda = parseFloat(e.target.value);
      renderResults();
    });

    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => applyPreset(btn.getAttribute("data-preset")));
    });

    $("projectionClose").addEventListener("click", close);
    $("projectionBackdrop").addEventListener("click", close);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && state.opened) close();
    });
  }

  function open() {
    state.opened = true;
    $("projectionView").classList.add("open");
    $("extrapolationToggle").setAttribute("aria-pressed", "true");
    document.body.classList.add("projection-open");
  }

  function close() {
    state.opened = false;
    $("projectionView").classList.remove("open");
    $("extrapolationToggle").setAttribute("aria-pressed", "false");
    document.body.classList.remove("projection-open");
  }

  function toggle() {
    if (state.opened) close();
    else open();
  }

  /* ---------- bootstrap ---------- */

  async function init() {
    const [nac2026, nac2023, nac2019, g2023, g2019] = await Promise.all([
      fetchJSON(`${DATA_PATH}/nacional/2026.json`),
      fetchJSON(`${DATA_PATH}/nacional/2023.json`),
      fetchJSON(`${DATA_PATH}/nacional/2019-28A.json`),
      fetchJSON(`${DATA_PATH}/2023.geojson`),
      fetchJSON(`${DATA_PATH}/2019.geojson`),
    ]);
    state.natNow = nac2026;
    state.natRef = nac2023;
    state.natBtRef = nac2019;
    state.natBtNow = nac2023;
    state.localNow = aggregateLocal(g2023);
    state.localNow.palette = g2023.palette || {};
    state.localBt = aggregateLocal(g2019);
    state.rows = currentRows();

    renderNationalTable();
    renderMatrix();
    renderResults();
    wire();

    $("projectionLoading").style.display = "none";
  }

  window.Proyeccion = {
    init: init,
    open: open,
    close: close,
    toggle: toggle,
    // Expuestos para pruebas automatizadas (scripts/test_proyeccion.js).
    __test: {
      EQUIV: EQUIV,
      AFFINITY_ALLOC: AFFINITY_ALLOC,
      buildRows: buildRows,
      project: project,
      dhondt: dhondt,
      nationalShares: nationalShares,
      aggregateLocal: aggregateLocal,
      state: state,
    },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
