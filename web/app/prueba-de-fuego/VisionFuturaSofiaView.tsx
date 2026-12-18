"use client";

// Vista de la escalera de "Prueba 2" con el diseño de SofIA (Carlos, 2-dic-2026: "así quiero que se vea
// Prueba 2", viendo su pantalla compartida en Zoom a las 10:54). Columnas, de izquierda a derecha:
//  GEX (◀ − / + ▶, ★ en el mayor + y el mayor −) · /ES / SPX · precio del día (velas 1 min, 9:30–16:00)
//  con la historia de Imán + / Imán − y, encima, el posicionamiento (◀ bajista morado / alcista verde ▶) ·
//  qué se hizo más en el strike en la sesión (Compra call / Compra put / Venta call / Venta put) ·
//  ◀ Ventas · ▲▼ vs 1 min · Compras ▶ · Contratos.
// Datos de SofIA leídos de su pantalla (10:54–11:01): Ventas/Compras = contratos NETOS DE LA SESIÓN por strike
// (al ask − al bid, calls + puts; gana un lado, el otro 0) y ▲▼ = contra hace 1 min; Imán + = strike con más
// compras netas a ±50 pts, Imán − = más ventas netas; Contratos = contratos del día de la acción que domina.

import { useMemo } from "react";
import type { StrikeMinute } from "@/lib/visionFuturaVolumeDelta";
import type { FlowMagnets, FlowMagnetSegment } from "@/lib/visionFuturaFlowMagnets";
import type { CandleBar } from "./VisionFuturaChart";

// Paleta OSCURA de Visionary Trades (Carlos, 2-dic: eligió "Oscuro" tras ver claro vs oscuro).
const C = {
  panel: "#0f1522",
  grid: "#1c2538",
  text: "#e5e9f2",
  muted: "#9aa5c0",
  short: "rgba(167,139,250,0.72)",
  long: "rgba(18,183,106,0.72)",
  gexPos: "#12b76a",
  gexNeg: "#f97066",
  compra: "#2f6bff",
  venta: "#f97066",
  imanNeg: "#f97066",
  imanPos: "#7aa2ff",
  piso: "#a78bfa",
  techo: "#fdb022",
  up: "#22c55e",
  down: "#ef4444",
  callTxt: "#12b76a",
  putTxt: "#a78bfa",
};
/** Fondos de etiquetas y texto sobre celdas pintadas (Magneto/Techo/Piso). */
const CHIP_BG = "#131a2b";
const CHIP_BG_GEX = "#1a1530";
const ON_FILL = "#0b0f19";

export type Accion = "Compra call" | "Compra put" | "Venta call" | "Venta put";

/** Datos ya calculados por strike (vista Prueba: sus barras, su agresor y sus buckets). */
export interface SofiaStrikeData {
  /** Barra de posicionamiento (>0 largo verde, <0 corto morado). */
  bar: number;
  accion: Accion | null;
  /** Tamaño de la acción dominante (columna Contratos). */
  accionN: number;
  /** Agresor: >0 compras, <0 ventas (columnas Compras / Ventas). */
  neto: number;
  /** El mismo agresor en la referencia anterior (flechas ▲▼). */
  netoPrev: number;
  /** Visión Pro: contratos nuevos del último minuto por dirección (>0 empujan arriba: compra call / venta put). */
  empuje?: number;
}
/** Mínimo de contratos nuevos en 1 min para marcar ▲ / ▼ en el strike (última hora). */
const ENTRADA_MIN = 50;
/** Veredicto de la última hora: mínimo de contratos y cuántas veces un lado debe superar al otro. */
const VEREDICTO_MIN = 100;
const VEREDICTO_RATIO = 1.5;
/** Color del Imán GEX × lado en esta vista (distinto a los imanes por defecto). */
const GEXL = "#c4b5fd";
const ACCION_COLOR: Record<Accion, string> = {
  "Compra call": C.callTxt, "Venta put": C.callTxt, "Compra put": C.putTxt, "Venta call": C.putTxt,
};

export interface SofiaRow { strike: number; es: number | null; gex: number }

interface Props {
  rows: SofiaRow[];
  candles: CandleBar[];
  spot: number;
  /** Etiqueta del spot en lugar del índice (Carlos, 15-dic: en NDX el valor de /NQH7). Ej. "/NQH7 26,455.25". */
  spotExtra?: string | null;
  /** NDX: base /NQH7 − NDX; si viene, las etiquetas de imanes (Imán ±, GEX × lado, Magneto) van en valores de /NQH7 (Carlos, 15-dic). */
  futBasis?: number | null;
  /** Segundos: fin del último minuto cerrado (en vivo = asOf del volumen; repetición = cursor). */
  toT: number;
  /** Segundos: apertura de la sesión (9:30 NY). */
  sessionOpen: number;
  minutes: Map<number, StrikeMinute[]> | null;
  /** Ventas/Compras: volumen pesado por delta (perfil=delta de SofIA); null = contratos sin pesar. */
  aggMinutes?: Map<number, StrikeMinute[]> | null;
  magnets: { now: FlowMagnets; history: FlowMagnetSegment[] } | null;
  piso: { strike: number; score: number } | null;
  techo: { strike: number; score: number } | null;
  /** Barras de respaldo (Prueba 2, contratos netos) si no hay volumen por minuto. */
  fallbackBars: { strike: number; net: number }[];
  esLabel: string;
  mainLabel: string;
  /** Vista Prueba: datos ya calculados por strike (si viene, no se usan `minutes`/`aggMinutes`). */
  override?: Map<number, SofiaStrikeData> | null;
  /** Formato de Ventas/Compras y de Contratos (Prueba: $ o contratos). */
  fmtAgg?: (v: number) => string;
  fmtCont?: (v: number) => string;
  /** Encabezado de la columna de flechas ("▲▼ vs 1 min"). */
  vsLabel?: string;
  footnote?: string;
  ariaLabel?: string;
  /** Strike del Magneto: su celda de strike va pintada de amarillo relleno (vista Prueba). */
  magneto?: number | null;
  /** Nivel real del Magneto (Carlos, 9-dic: "no veo el Magneto"): etiqueta "Magneto X" en la escalera; si queda fuera, en la orilla con flecha. */
  magnetoNivel?: number | null;
  /** Gamma total (GEX neto) en un recuadro arriba de la columna de GEX (vista Prueba). */
  gammaTotal?: number | null;
  /** Interruptores de capas (Carlos, 2-dic: "cuando active los switches como POC, volumen… deben ponerse en la gráfica"). */
  capas?: { precio?: boolean; agresor?: boolean; imanes?: boolean; poc?: boolean; inusuales?: boolean; volDelta?: boolean };
  /** POC (precio con más volumen de las velas a la vista). */
  poc?: number | null;
  /** Operaciones inusuales de MarketSnack: bola sobre el precio de su minuto. */
  dots?: { id: number; time: number; premium: number; dir: "arriba" | "abajo" | null; strike: number; type: string; size: number }[];
  /** Strikes con volumen delta inusual (franja naranja). */
  spikes?: { strike: number; side: "arriba" | "abajo"; contracts: number }[];
  /**
   * Imán GEX × lado (Prueba 2, Carlos 2-dic: "ya tienen los imanes por defecto y quiero que me agregues el
   * GEX × lado"): strike de más |GEX| con el lado del agresor. Va APARTE de los imanes por defecto: chip
   * morado con borde punteado y marca ◆ en la columna de GEX.
   */
  gexLado?: FlowMagnets | null;
  /**
   * Barras de posicionamiento ya calculadas (Prueba 2: flujo estricto de los PDF, contratos netos del día).
   * Si viene, manda sobre el volumen por minuto (que queda de respaldo).
   */
  barras?: Map<number, number> | null;
  /**
   * Contratos del día por caso con el flujo estricto (Prueba 2): largoCall / largoPut / cortoCall / cortoPut.
   * Comparado con SofIA 13:57 (15 strikes): mismo tamaño que los suyos (corr 0.64; p. ej. 7,440 3,308 vs
   * 2,943); el volumen completo daba 10–40× más. Si no viene, Contratos sale del volumen por minuto.
   */
  contratosCaso?: Map<number, Record<string, number>> | null;
  /**
   * Techo y Piso pintados en la celda del strike (techo verde, piso morado), igual que el Magneto, en vez de
   * etiqueta (Prueba 2; Carlos, 2-dic: "en vez de una etiqueta de piso y techo, márcalo en el strike").
   */
  nivelesEnCelda?: boolean;
  /**
   * Zonas de interés con probabilidad de toque (solo Prueba 2; lib/visionFuturaZonas.ts): el % va pegado al
   * strike, al inicio de la gráfica, y una línea de puntos desde que se marcó. Solo los strikes de mayor interés.
   */
  zonas?: ZonaVista[] | null;
  /**
   * Última hora (Visión Pro; Carlos, 18-dic: "cuando sea las 3 de la tarde… un circulito donde está el piso y el
   * techo… y al lado del strike una flecha y yo ya sé que entraron muchos contratos"). Sin alertas: desde las
   * 15:00 NY marca Piso / Techo con línea y círculo en "ahora", y ▲ / ▼ en el strike donde entraron muchos contratos.
   */
  ultimaHora?: boolean;
  /** Empuje acumulado desde las 15:00 por strike (>0 arriba, <0 abajo) para el veredicto de la última hora. */
  empujeHora?: Map<number, number> | null;
}

export interface ZonaVista {
  strike: number;
  lado: "arriba" | "abajo";
  /** Probabilidad ajustada 0..1 (null = sin σ: zona sin %). */
  prob: number | null;
  /** Ya se tocó hoy; `prob` sigue siendo la de ahora (volver a tocarlo). */
  tocado: boolean;
  /** 1 = débil, 2 = media, 3 = fuerte (grosor de los puntos). */
  nivel: 1 | 2 | 3;
  /** Segundos: desde cuándo está marcada (inicio de la línea de puntos). */
  desde: number;
  /** Texto de la tarjeta (fuentes, puntaje, distancia, σ, base y ajustada). */
  detalle: string;
}

const nf = (v: number) => Math.round(v).toLocaleString("en-US");
function fmtGex(v: number): string {
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  if (a >= 1e9) return `${s}${(a / 1e9).toFixed(2)} B`;
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(2)} M`;
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(2)} K`;
  return `${s}${a.toFixed(0)}`;
}
const hhmm = (sec: number) => new Date(sec * 1000).toLocaleTimeString("es-MX", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false });
const hhmmss = (sec: number) => new Date(sec * 1000).toLocaleTimeString("es-MX", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

export default function VisionFuturaSofiaView(p: Props) {
  const calc = useMemo(() => {
    const strikes = new Set(p.rows.map((r) => r.strike));
    const dia = new Map<number, { cA: number; pA: number; cB: number; pB: number }>();
    const neto1 = new Map<number, number>();
    const neto0 = new Map<number, number>();
    if (p.minutes) {
      for (const [k, mins] of p.minutes) {
        if (!strikes.has(k)) continue;
        const d = { cA: 0, pA: 0, cB: 0, pB: 0 };
        let a = 0, b = 0;
        for (const m of mins) {
          if (m.t >= p.toT || m.t < p.sessionOpen) continue;
          d.cA += m.cA; d.pA += m.pA; d.cB += m.cB; d.pB += m.pB;
          if (p.aggMinutes) continue;
          // Neto de la SESIÓN hasta ahora (a) y hasta hace 1 min (b), como SofIA.
          const n = m.cA + m.pA - (m.cB + m.pB);
          a += n;
          if (m.t < p.toT - 60) b += n;
        }
        // Con peso por delta: mismo neto de la sesión, con los contratos × |delta|.
        for (const m of p.aggMinutes?.get(k) ?? []) {
          if (m.t >= p.toT || m.t < p.sessionOpen) continue;
          const n = m.cA + m.pA - (m.cB + m.pB);
          a += n;
          if (m.t < p.toT - 60) b += n;
        }
        dia.set(k, d);
        neto1.set(k, a);
        neto0.set(k, b);
      }
    }
    const bars = new Map<number, number>();
    const accionBy = new Map<number, { accion: Accion | null; n: number }>();
    if (p.override) {
      dia.clear(); neto1.clear(); neto0.clear();
      for (const [k, d] of p.override) {
        if (!strikes.has(k)) continue;
        bars.set(k, d.bar); neto1.set(k, d.neto); neto0.set(k, d.netoPrev);
        accionBy.set(k, { accion: d.accion, n: d.accionN });
      }
    } else if (p.barras && p.barras.size) {
      for (const [k, v] of p.barras) if (strikes.has(k)) bars.set(k, v);
    } else if (p.minutes) for (const [k, d] of dia) bars.set(k, d.cA + d.pB - d.cB - d.pA);
    else for (const b of p.fallbackBars) if (strikes.has(b.strike)) bars.set(b.strike, b.net);
    // Etiqueta = COLOR DE LA BARRA + LADO DEL AGRESOR (Carlos, 2-dic: "7,395 debería ser Compra call pero dice
    // Venta put… verde + azul = Compra call, morada + azul = Compra put, verde + rojo = Venta put, morada +
    // rojo = Venta call"). Así nunca contradice a la barra ni a Ventas/Compras. Contratos = los del día de esa
    // misma acción. Sin agresor (0): la acción del día que va con el color de la barra.
    for (const [k, d] of dia) {
      const bar = bars.get(k) ?? 0;
      const ag = neto1.get(k) ?? 0;
      let accion: Accion | null = null;
      if (bar > 0) accion = ag > 0 ? "Compra call" : ag < 0 ? "Venta put" : d.cA >= d.pB ? "Compra call" : "Venta put";
      else if (bar < 0) accion = ag > 0 ? "Compra put" : ag < 0 ? "Venta call" : d.pA >= d.cB ? "Compra put" : "Venta call";
      const caso = p.contratosCaso?.get(k);
      const key = accion === "Compra call" ? "largoCall" : accion === "Compra put" ? "largoPut" : accion === "Venta call" ? "cortoCall" : "cortoPut";
      const n = caso && accion
        ? Math.abs(caso[key] ?? 0)
        : accion === "Compra call" ? d.cA : accion === "Compra put" ? d.pA : accion === "Venta call" ? d.cB : accion === "Venta put" ? d.pB : 0;
      accionBy.set(k, { accion, n });
    }
    const maxBar = Math.max(1, ...[...bars.values()].map(Math.abs));
    const maxAgg = Math.max(1, ...[...neto1.values()].map(Math.abs));
    const maxGex = Math.max(1, ...p.rows.map((r) => Math.abs(r.gex)));
    let starPos: number | null = null, starNeg: number | null = null;
    for (const r of p.rows) {
      if (r.gex > 0 && (starPos == null || r.gex > (p.rows.find((x) => x.strike === starPos)?.gex ?? 0))) starPos = r.strike;
      if (r.gex < 0 && (starNeg == null || r.gex < (p.rows.find((x) => x.strike === starNeg)?.gex ?? 0))) starNeg = r.strike;
    }
    // Top 3 por lado (Carlos 8-dic: "marca los gammas de mayor valor"): 1.º = ★ (dorado +, rojo −),
    // 2.º y 3.º = recuadro verde (+) / rojo (−) alrededor del número.
    const topPos = p.rows.filter((r) => r.gex > 0).sort((a, b) => b.gex - a.gex).slice(0, 3).map((r) => r.strike);
    const topNeg = p.rows.filter((r) => r.gex < 0).sort((a, b) => a.gex - b.gex).slice(0, 3).map((r) => r.strike);
    return { neto1, neto0, bars, accionBy, maxBar, maxAgg, maxGex, starPos, starNeg, topPos, topNeg };
  }, [p.rows, p.minutes, p.aggMinutes, p.toT, p.sessionOpen, p.fallbackBars, p.override, p.barras, p.contratosCaso]);
  const fA = p.fmtAgg ?? nf;
  const cp = { precio: true, agresor: true, imanes: true, poc: false, inusuales: false, volDelta: false, ...(p.capas ?? {}) };
  const fC = p.fmtCont ?? nf;

  // ── Geometría ──
  const ROW = 21;
  // Con gamma total: franja de 22 px arriba para su recuadro (Carlos, 2-dic: "el gamma total encima de la
  // escalera de los gamma por strike").
  const TOP = p.gammaTotal != null ? 22 : 0;
  const HEAD = 26 + TOP;
  const FOOT = 22;
  // 1256: 16 px más a la derecha para el círculo ▲ / ▼ junto a Contratos (como Sofía; Carlos, 18-dic).
  const W = 1256;
  const X = {
    gexL: 4, gexW: 118, gexAxis: 64,
    strikeR: 228,
    midL: 236, midR: 760,
    lab: 770,
    ventasR: 900,
    vsC: 935,
    comprasR: 1040,
    arrow: 1058,
    contR: 1232,
  };
  const n = p.rows.length;
  const H = HEAD + n * ROW + FOOT;
  const yOf = (strike: number) => {
    // filas de mayor a menor; interpola entre filas para precios.
    const rs = p.rows;
    if (!rs.length) return HEAD;
    const top = rs[0].strike, bot = rs[rs.length - 1].strike;
    const t = top === bot ? 0 : (top - strike) / (top - bot);
    return HEAD + ROW / 2 + t * (n - 1) * ROW;
  };
  const open = p.sessionOpen, close = p.sessionOpen + 390 * 60;
  const xT = (sec: number) => X.midL + ((sec - open) / (close - open)) * (X.midR - X.midL);
  const nowX = xT(Math.min(close, Math.max(open, p.toT)));
  const barAxis = X.midL + (X.midR - X.midL) * 0.62;
  const barMax = (X.midR - X.midL) * 0.36;

  const candles = cp.precio ? p.candles.filter((c) => c.time >= open && c.time <= close && c.time < p.toT + 60) : [];
  // Precio al minuto de cada inusual (cierre de su vela, o la anterior a ≤2 min).
  const allC = p.candles;
  const pxAt = (t: number): number | null => {
    let r: CandleBar | null = null;
    for (const b of allC) { if (b.time <= t) r = b; else break; }
    return r && t - r.time < 120 ? r.close : null;
  };
  type Dot = NonNullable<Props["dots"]>[number] & { px: number };
  const dots: Dot[] = cp.inusuales
    ? (p.dots ?? []).filter((d) => d.time >= open && d.time <= Math.min(close, p.toT + 60))
        .map((d) => ({ ...d, px: pxAt(d.time) }))
        .filter((d): d is Dot => d.px != null)
    : [];
  const maxPrem = Math.max(1, ...dots.map((d) => d.premium));
  const spikeBy = new Map((cp.volDelta ? p.spikes ?? [] : []).map((x) => [x.strike, x]));
  const cw = Math.max(1, ((X.midR - X.midL) / 390) * 0.7);
  const inRange = (k: number) => n > 0 && k <= p.rows[0].strike + 1e-9 && k >= p.rows[n - 1].strike - 1e-9;

  // Entradas fuertes (última hora): cambio del neto Ventas/Compras contra hace 1 min. Se marcan los 3 más
  // grandes que sean ≥ 50 contratos y ≥ 2× el cambio promedio de los strikes que se movieron.
  // Flecha = DIRECCIÓN (Carlos, 18-dic: "me salen de los dos lados, no sé si elegir arriba o abajo"):
  // ▲ verde = lo que entró empuja arriba (compra call / venta put), ▼ roja = abajo. Solo entre piso y techo.
  const entradas = new Map<number, number>();
  const entrePisoTecho = (k: number) => !p.piso || !p.techo || (k >= Math.min(p.piso.strike, p.techo.strike) - 1e-9 && k <= Math.max(p.piso.strike, p.techo.strike) + 1e-9);
  if (p.ultimaHora && cp.agresor) {
    const cambios = p.rows.filter((r) => entrePisoTecho(r.strike))
      .map((r) => ({ k: r.strike, d: p.override?.get(r.strike)?.empuje ?? ((calc.neto1.get(r.strike) ?? 0) - (calc.neto0.get(r.strike) ?? 0)) }))
      .filter((x) => x.d !== 0);
    const prom = cambios.length ? cambios.reduce((a, x) => a + Math.abs(x.d), 0) / cambios.length : 0;
    const umbral = Math.max(ENTRADA_MIN, 2 * prom);
    cambios.filter((x) => Math.abs(x.d) >= umbral).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3)
      .forEach((x) => entradas.set(x.k, x.d));
  }
  // Veredicto de la última hora: suma del empuje desde las 15:00 entre piso y techo.
  const veredicto = (() => {
    if (!p.ultimaHora || !p.empujeHora || !p.empujeHora.size) return null;
    let arriba = 0, abajo = 0;
    for (const [k, v] of p.empujeHora) { if (!entrePisoTecho(k)) continue; if (v > 0) arriba += v; else abajo -= v; }
    const tot = arriba + abajo;
    const dir = tot < VEREDICTO_MIN ? null : arriba >= VEREDICTO_RATIO * abajo ? "arriba" : abajo >= VEREDICTO_RATIO * arriba ? "abajo" : null;
    return { arriba: Math.round(arriba), abajo: Math.round(abajo), dir };
  })();
  const segs = (cp.imanes ? p.magnets?.history ?? [] : []).filter((s) => inRange(s.strike) && s.start < p.toT);
  const stepPath = (kind: "pos" | "neg") => {
    let d = "";
    let prevEnd: number | null = null;
    for (const s of segs.filter((x) => x.kind === kind).sort((a, b) => a.start - b.start)) {
      const x0 = xT(Math.max(open, s.start)), x1 = xT(Math.min(p.toT, s.end + 60)), y = yOf(s.strike);
      d += prevEnd != null && Math.abs(prevEnd - s.start) <= 60 ? `V${y.toFixed(1)}H${x1.toFixed(1)}` : `M${x0.toFixed(1)},${y.toFixed(1)}H${x1.toFixed(1)}`;
      prevEnd = s.end + 60;
    }
    return d;
  };
  const gexPos = p.gexLado?.pos ?? null;
  const gexNeg = p.gexLado?.neg ?? null;
  const imanPos = cp.imanes ? p.magnets?.now.pos ?? null : null;
  const imanNeg = cp.imanes ? p.magnets?.now.neg ?? null : null;
  const ticks = [0, 60, 120, 180, 240, 300, 360].map((m) => open + m * 60 + 30 * 60).filter((t) => t <= close);

  // Etiquetas de niveles con acomodo sin choques: por prioridad (spot, imanes, GEX × lado, techo, piso, POC),
  // cada una prueba su renglón y luego ±17, ±34… px hasta no tocar a ninguna ya puesta.
  // El % siempre es el de ahora; ✓ = ya se tocó hoy (el % es el de volver a tocarlo); "aquí" = el precio está en el nivel.
  // Zonas de interés: texto y ancho de su chip (pegado al strike) para que las otras etiquetas no lo tapen.
  const zonaTxt = (z: ZonaVista) => (z.prob == null ? "—" : z.prob >= 1 ? "aquí" : `${Math.round(z.prob * 100)}%`) + (z.tocado && !(z.prob != null && z.prob >= 1) ? " ✓" : "");
  const zonaChips = (p.zonas ?? []).filter((z) => inRange(z.strike)).map((z) => ({ y: yOf(z.strike), w: zonaTxt(z).length * 6 + 10 }));
  const chipsLayout = () => {
    type Ch = { key: string; x: number; w: number; y0: number; y: number; txt: string; color: string; dashed?: boolean };
    const want: Omit<Ch, "y" | "w">[] = [];
    const add = (key: string, x: number, lvl: number, txt: string, color: string, dashed?: boolean) => { if (inRange(lvl)) want.push({ key, x, y0: yOf(lvl), txt, color, dashed }); };
    if (cp.precio) add("spot", X.midR - 120, p.spot, p.spotExtra ? `spot ${p.spotExtra}` : `spot ${p.spot.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, "#2dd4bf");
    // Mismo valor que la columna /NQH7 de la fila si el strike tiene fila; si no, strike + base.
    const fk = (k: number) => nf(p.futBasis != null ? p.rows.find((r) => r.strike === k)?.es ?? k + p.futBasis : k);
    if (imanPos) add("imp", X.midR - 150, imanPos.strike, `Imán + ${fk(imanPos.strike)} · fuerza ${nf(imanPos.fuerza)}`, C.imanPos);
    if (imanNeg) add("imn", nowX + 6, imanNeg.strike, `Imán − ${fk(imanNeg.strike)} · fuerza ${nf(imanNeg.fuerza)}`, C.venta);
    if (gexPos) add("gxp", X.midR - 200, gexPos.strike, `GEX × lado + ${fk(gexPos.strike)} · ${nf(gexPos.fuerza)}M · compras ${nf(gexPos.lado ?? 0)}`, GEXL, true);
    if (gexNeg) add("gxn", X.midR - 200, gexNeg.strike, `GEX × lado − ${fk(gexNeg.strike)} · ${nf(gexNeg.fuerza)}M · ventas ${nf(Math.abs(gexNeg.lado ?? 0))}`, GEXL, true);
    if (p.techo && !p.nivelesEnCelda) add("tch", nowX + 6, p.techo.strike, `Techo ${nf(p.techo.strike)} · ${nf(p.techo.score)}`, C.techo);
    if (p.piso && !p.nivelesEnCelda) add("pis", nowX + 6, p.piso.strike, `Piso ${nf(p.piso.strike)} · ${nf(p.piso.score)}`, C.piso);
    if (cp.poc && p.poc != null) add("poc", X.midL + 4, p.poc, `POC ${nf(p.poc)}`, "#f97316");
    if (p.magnetoNivel != null && n > 0) {
      const m = p.magnetoNivel;
      const above = m > p.rows[0].strike + 1e-9, below = m < p.rows[n - 1].strike - 1e-9;
      const y0 = above ? HEAD + 8 : below ? HEAD + n * ROW - 8 : yOf(m);
      want.unshift({ key: "mag", x: X.midL + 4, y0, txt: `${above ? "↑ " : below ? "↓ " : ""}Magneto ${fk(m)}`, color: "#fde047" });
    }
    const placed: Ch[] = [];
    const top = HEAD + 8, bot = HEAD + n * ROW - 8;
    const hits = (a: { x: number; w: number; y: number }) => placed.some((b) => a.x < b.x + b.w + 3 && b.x < a.x + a.w + 3 && Math.abs(a.y - b.y) < 17);
    for (const c of want) {
      const w = c.txt.length * (c.dashed ? 5.4 : 5.6) + 14;
      // Zonas % (Prueba 2): su % va pegado al strike al inicio de la gráfica; las etiquetas que empiezan ahí
      // (Magneto, POC) se recorren a la derecha del % en ese renglón en vez de taparlo.
      const z = c.x <= X.midL + 4 ? zonaChips.find((q) => Math.abs(q.y - c.y0) < ROW) : undefined;
      const x = Math.min(z ? X.midL + 1 + z.w + 4 : c.x, X.midR + 2 - w);
      let y = c.y0;
      for (let step = 0; step < 40; step++) {
        const off = step === 0 ? 0 : (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 17;
        const cand = Math.min(bot, Math.max(top, c.y0 + off));
        if (!hits({ x, w, y: cand })) { y = cand; break; }
      }
      placed.push({ ...c, x, w, y });
    }
    return placed;
  };
  const ChipD = ({ x, y, txt }: { x: number; y: number; txt: string }) => {
    const w = txt.length * 5.4 + 14;
    return (
      <g>
        <rect x={x} y={y - 8} width={w} height={16} rx={8} fill={CHIP_BG_GEX} stroke={GEXL} strokeWidth={1.2} strokeDasharray="3 2" />
        <text x={x + w / 2} y={y + 3.5} textAnchor="middle" fontSize={10} fontWeight={700} fill={GEXL}>{txt}</text>
      </g>
    );
  };
  const Chip = ({ x, y, txt, color }: { x: number; y: number; txt: string; color: string }) => {
    const w = txt.length * 5.6 + 14;
    return (
      <g>
        <rect x={x} y={y - 8} width={w} height={16} rx={8} fill={CHIP_BG} stroke={color} strokeWidth={1.2} />
        <text x={x + w / 2} y={y + 3.5} textAnchor="middle" fontSize={10} fontWeight={600} fill={color}>{txt}</text>
      </g>
    );
  };

  return (
    <div style={{ background: "#0b1020", border: "1px solid #1c2538", borderRadius: 12, padding: 8, overflowX: "hidden" }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 0, height: "auto", display: "block", fontFamily: "Inter, system-ui, sans-serif" }} role="img" aria-label={p.ariaLabel ?? "Escalera Prueba 2 estilo SofIA"}>
        <rect x={0} y={HEAD - 2} width={W} height={n * ROW + 4} rx={10} fill={C.panel} />
        {p.gammaTotal != null && (
          <g>
            <rect x={X.gexL} y={2} width={X.gexW} height={18} rx={4} fill={CHIP_BG} stroke={p.gammaTotal < 0 ? C.gexNeg : C.gexPos} strokeWidth={1.2} />
            <text x={X.gexL + X.gexW / 2} y={15} textAnchor="middle" fontSize={11} fontWeight={700} fill={p.gammaTotal < 0 ? C.gexNeg : C.gexPos}>Γ total {fmtGex(p.gammaTotal)}</text>
          </g>
        )}
        {veredicto && (() => {
          const col = veredicto.dir === "arriba" ? "#12b76a" : veredicto.dir === "abajo" ? "#f04438" : "#98a2b3";
          const txt = veredicto.dir === "arriba" ? "▲ Última hora: presión ARRIBA" : veredicto.dir === "abajo" ? "▼ Última hora: presión ABAJO" : "Última hora: sin dirección clara";
          const full = `${txt} · ${nf(veredicto.arriba)} ▲ vs ${nf(veredicto.abajo)} ▼ (entre piso y techo, desde 15:00)`;
          const w = full.length * 6.3 + 16;
          return (
            <g>
              <rect x={X.midL + 8} y={2} width={w} height={18} rx={9} fill={CHIP_BG} stroke={col} strokeWidth={1.6} />
              <text x={X.midL + 8 + w / 2} y={15} textAnchor="middle" fontSize={11} fontWeight={700} fill={col}>{full}</text>
            </g>
          );
        })()}
        {/* Encabezados */}
        <g fontSize={10} fontWeight={600} transform={`translate(0 ${TOP})`}>
          <text x={X.gexL + 6} y={16} fill={C.text}><tspan fill={C.gexNeg}>◀ GEX −</tspan> · <tspan fill={C.gexPos}>GEX + ▶</tspan></text>
          <text x={X.strikeR} y={16} textAnchor="end" fill={C.muted}>{p.esLabel} / {p.mainLabel}</text>
          <text x={barAxis - 6} y={16} textAnchor="end" fill={C.putTxt}>◀ Posicionamiento bajista (short)</text>
          <text x={barAxis + 6} y={16} fill={C.callTxt}>Posicionamiento alcista (long) ▶</text>
          <text x={X.ventasR} y={16} textAnchor="end" fill={C.venta}>◀ Ventas</text>
          <text x={X.vsC} y={16} textAnchor="middle" fill={C.text}>{p.vsLabel ?? "▲▼ vs 1 min"}</text>
          <text x={X.comprasR} y={16} textAnchor="end" fill={C.compra}>Compras ▶</text>
          <text x={X.contR} y={16} textAnchor="end" fill={C.text}>≡ Contratos</text>
        </g>

        {/* Filas */}
        {p.rows.map((r, i) => {
          const y = HEAD + i * ROW;
          const cy = y + ROW / 2 + 3.5;
          const gw = (Math.abs(r.gex) / calc.maxGex) * (X.gexW - X.gexAxis - 4);
          const star = r.strike === calc.starPos || r.strike === calc.starNeg;
          const ac = calc.accionBy.get(r.strike);
          const accion = ac?.accion ?? null, accionN = ac?.n ?? 0;
          const n1 = cp.agresor ? calc.neto1.get(r.strike) ?? 0 : 0;
          const n0 = cp.agresor ? calc.neto0.get(r.strike) ?? 0 : 0;
          const ventas = n1 < 0 ? -n1 : 0, compras = n1 > 0 ? n1 : 0;
          const vPrev = n0 < 0 ? -n0 : 0, cPrev = n0 > 0 ? n0 : 0;
          const arrow = (cur: number, prev: number) => (cur > prev ? "▲" : cur < prev ? "▼" : "=");
          const arrowColor = (cur: number, prev: number, up: string) => (cur > prev ? up : cur < prev ? "#6b7591" : C.muted);
          const bar = calc.bars.get(r.strike) ?? 0;
          const bw = (Math.abs(bar) / calc.maxBar) * barMax;
          const aggW = (Math.abs(n1) / calc.maxAgg) * 30;
          const isImanNeg = imanNeg?.strike === r.strike, isImanPos = imanPos?.strike === r.strike;
          return (
            <g key={r.strike}>
              {spikeBy.has(r.strike) && (
                <rect x={0} y={y} width={W} height={ROW} fill="#f97316" opacity={0.16}><title>{`Volumen delta inusual ${nf(r.strike)}: ${nf(spikeBy.get(r.strike)!.contracts)} contratos (${spikeBy.get(r.strike)!.side})`}</title></rect>
              )}
              <line x1={4} x2={W - 4} y1={y + ROW} y2={y + ROW} stroke={C.grid} />
              {/* GEX */}
              <line x1={X.gexAxis} x2={X.gexAxis} y1={y + 2} y2={y + ROW - 2} stroke="#2a3550" />
              {r.gex !== 0 && (
                <rect x={r.gex < 0 ? X.gexAxis - Math.min(gw, X.gexAxis - 8) : X.gexAxis} y={y + 5} width={r.gex < 0 ? Math.min(gw, X.gexAxis - 8) : gw} height={ROW - 10} rx={1.5} fill={r.gex < 0 ? C.gexNeg : C.gexPos} opacity={0.85} />
              )}
              {(() => {
                if (!r.gex) return null;
                const txt = `${star ? "★" : ""}${fmtGex(r.gex)}`;
                const tx = r.gex < 0 ? X.gexAxis + 4 : X.gexL + 4;
                const top = r.gex > 0 ? calc.topPos.includes(r.strike) : calc.topNeg.includes(r.strike);
                if (!top) return <text x={tx} y={cy} fontSize={10} fill={C.text}>{txt}</text>;
                const tw = txt.length * 6.2 + 8;
                const bx = Math.max(X.gexL, Math.min(tx - 4, X.gexW - tw));
                const col = star ? (r.gex > 0 ? "#facc15" : "#f97066") : r.gex > 0 ? "#22c55e" : "#f97066";
                const bg = star ? (r.gex > 0 ? "#3a3108" : "#3a1414") : r.gex > 0 ? "#0f3a24" : "#3a1414";
                return (
                  <g>
                    <rect x={bx} y={y + 2} width={tw} height={ROW - 4} rx={4} fill={bg} stroke={col} strokeWidth={star ? 1.8 : 1.4} />
                    <text x={bx + tw / 2} y={cy} textAnchor="middle" fontSize={10.5} fontWeight={700} fill={star ? col : "#e5e9f2"}>{txt}</text>
                  </g>
                );
              })()}
              {(gexPos?.strike === r.strike || gexNeg?.strike === r.strike) && (
                <text x={X.gexW + 2} y={cy} fontSize={11} fontWeight={700} fill={GEXL}>◆<title>{`Imán GEX × lado ${gexPos?.strike === r.strike ? "+" : "−"} ${nf(r.strike)}`}</title></text>
              )}
              {/* Strike: Magneto = celda amarilla; con nivelesEnCelda, Techo = verde y Piso = morado. Si caen dos en
                  el mismo strike, la celda se parte en partes iguales. */}
              {(() => {
                const fills: { c: string; t: string }[] = [];
                const eq = (v: number | null | undefined) => v != null && Math.abs(v - r.strike) < 1e-6;
                if (eq(p.magneto)) fills.push({ c: "#fde047", t: `Magneto ${nf(p.futBasis != null && r.es != null ? r.es : r.strike)}` });
                if (p.nivelesEnCelda && eq(p.techo?.strike)) fills.push({ c: "#12b76a", t: `Techo ${nf(r.strike)} · ${nf(p.techo!.score)}` });
                if (p.nivelesEnCelda && eq(p.piso?.strike)) fills.push({ c: "#a78bfa", t: `Piso ${nf(r.strike)} · ${nf(p.piso!.score)}` });
                const x0 = X.gexW + 10, w = X.strikeR - X.gexW - 6;
                return fills.map((f, fi) => (
                  <rect key={f.t} x={x0 + (w / fills.length) * fi} y={y + 2} width={w / fills.length} height={ROW - 4} rx={3} fill={f.c}><title>{f.t}</title></rect>
                ));
              })()}
              {entradas.has(r.strike) && (() => {
                const d = entradas.get(r.strike)!;
                const col = d > 0 ? "#12b76a" : "#f04438";
                return (
                  <g>
                    <circle cx={X.contR + 13} cy={y + ROW / 2} r={7.5} fill={col} />
                    <text x={X.contR + 13} y={y + ROW / 2 + 3.5} textAnchor="middle" fontSize={10} fontWeight={800} fill="#fff">{d > 0 ? "▲" : "▼"}</text>
                    <title>{`${nf(r.strike)}: entraron ${nf(Math.abs(d))} contratos que empujan ${d > 0 ? "ARRIBA (compra call / venta put)" : "ABAJO (compra put / venta call)"} en el último minuto`}</title>
                  </g>
                );
              })()}
              <text x={X.strikeR} y={cy} textAnchor="end" fontSize={11} fill={
                (p.magneto != null && Math.abs(p.magneto - r.strike) < 1e-6) || (p.nivelesEnCelda && (p.techo?.strike === r.strike || p.piso?.strike === r.strike)) ? ON_FILL : C.text
              }>
                {r.es != null ? nf(r.es) : "–"} / <tspan fontWeight={600}>{nf(r.strike)}</tspan>
              </text>
              {/* Posicionamiento */}
              {bar !== 0 && <rect x={bar < 0 ? barAxis - bw : barAxis} y={y + 4} width={bw} height={ROW - 8} rx={2} fill={bar < 0 ? C.short : C.long} />}
              {/* Acción dominante */}
              <text x={X.lab} y={cy} fontSize={10.5} fontWeight={600} fill={accion ? ACCION_COLOR[accion] : C.muted}>{accion ?? "–"}</text>
              {/* Ventas */}
              <text x={X.ventasR - 46} y={cy} fontSize={10} fill={arrowColor(ventas, vPrev, C.down)}>{arrow(ventas, vPrev)}</text>
              {isImanNeg && <rect x={X.ventasR - 34} y={y + 3} width={36} height={ROW - 6} rx={4} fill={C.venta} />}
              <text x={X.ventasR} y={cy} textAnchor="end" fontSize={10.5} fontWeight={600} fill={isImanNeg ? "#fff" : C.text}>{fA(ventas)}</text>
              {/* vs 1 min */}
              <line x1={X.vsC} x2={X.vsC} y1={y + 2} y2={y + ROW - 2} stroke="#2a3550" />
              {n1 !== 0 && <rect x={n1 < 0 ? X.vsC - aggW : X.vsC} y={y + 5} width={Math.max(2, aggW)} height={ROW - 10} rx={2} fill={n1 < 0 ? C.venta : C.compra} opacity={0.85} />}
              {/* Compras */}
              {isImanPos && <rect x={X.comprasR - 34} y={y + 3} width={36} height={ROW - 6} rx={4} fill={C.compra} />}
              <text x={X.comprasR} y={cy} textAnchor="end" fontSize={10.5} fontWeight={600} fill={isImanPos ? "#fff" : C.text}>{fA(compras)}</text>
              <text x={X.arrow} y={cy} fontSize={10} fill={arrowColor(compras, cPrev, C.compra)}>{arrow(compras, cPrev)}</text>
              {/* Contratos */}
              <text x={X.contR} y={cy} textAnchor="end" fontSize={10.5} fontWeight={600} fill={!accion ? C.muted : accion.startsWith("Compra") ? C.compra : C.venta}>{accion ? fC(accionN) : "–"}</text>
            </g>
          );
        })}

        {/* Precio: velas de 1 min */}
        {candles.map((c) => {
          const x = xT(c.time + 30);
          const up = c.close >= c.open;
          const y1 = yOf(Math.max(c.open, c.close)), y2 = yOf(Math.min(c.open, c.close));
          return (
            <g key={c.time}>
              <line x1={x} x2={x} y1={yOf(c.high)} y2={yOf(c.low)} stroke={up ? C.up : C.down} strokeWidth={0.8} />
              <rect x={x - cw / 2} y={y1} width={cw} height={Math.max(0.8, y2 - y1)} fill={up ? C.up : C.down} />
            </g>
          );
        })}
        {/* Historia de imanes */}
        <path d={stepPath("neg")} fill="none" stroke={C.imanNeg} strokeWidth={1} opacity={0.75} />
        <path d={stepPath("pos")} fill="none" stroke={C.imanPos} strokeWidth={1} opacity={0.6} />
        {/* POC (la etiqueta va con las demás, sin encimarse) */}
        {cp.poc && p.poc != null && inRange(p.poc) && (
          <line x1={X.midL} x2={nowX} y1={yOf(p.poc)} y2={yOf(p.poc)} stroke="#f97316" strokeWidth={1.4} strokeDasharray="5 3" />
        )}
        {/* Inusuales MarketSnack: verde = apuesta arriba, rojo = abajo; tamaño por prima */}
        {dots.filter((d) => inRange(d.px)).map((d) => {
          const rr = 3 + 5 * Math.sqrt(d.premium / maxPrem);
          const col = d.dir === "arriba" ? C.up : d.dir === "abajo" ? C.down : "#9aa5c0";
          return (
            <circle key={d.id} cx={xT(d.time)} cy={yOf(d.px)} r={rr} fill={col} fillOpacity={0.75} stroke="#facc15" strokeWidth={1.2}>
              <title>{`Inusual ${hhmm(d.time)} · ${d.type === "call" ? "CALL" : "PUT"} ${nf(d.strike)} · ${nf(d.size)} contratos · $${nf(d.premium)} · ${d.dir ?? "sin lado"}`}</title>
            </circle>
          );
        })}
        {/* Zonas de interés (Prueba 2): % pegado al strike + línea de puntos desde que se marcó. */}
        {(() => {
          const zs = p.zonas ?? [];
          if (!zs.length || n === 0) return null;
          let fueraArriba = 0, fueraAbajo = 0;
          return zs.map((z) => {
            const col = z.lado === "arriba" ? "#f97066" : "#12b76a";
            const op = Math.max(0.35, z.prob ?? 0.35);
            const enNivel = z.prob != null && z.prob >= 1;
            const txt = zonaTxt(z);
            const w = txt.length * 6 + 10;
            if (!inRange(z.strike)) {
              const up = z.strike > p.rows[0].strike;
              const i = up ? fueraArriba++ : fueraAbajo++;
              const x = X.midL + 2 + i * 96, y = up ? HEAD + 9 : HEAD + n * ROW - 9;
              const t2 = `${up ? "▲" : "▼"} ${nf(z.strike)} · ${txt}`;
              const w2 = t2.length * 5.8 + 10;
              return (
                <g key={`z${z.strike}`} opacity={op}>
                  <rect x={x} y={y - 7} width={w2} height={14} rx={7} fill={CHIP_BG} stroke={col} strokeWidth={1} strokeDasharray="2 2" />
                  <text x={x + w2 / 2} y={y + 3.5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={col}>{t2}</text>
                  <title>{z.detalle}</title>
                </g>
              );
            }
            const y = yOf(z.strike);
            const x0 = Math.max(X.midL + w + 4, xT(Math.max(open, Math.min(close, z.desde))));
            const r = z.nivel === 3 ? 2.6 : z.nivel === 2 ? 2 : 1.4;
            return (
              <g key={`z${z.strike}`} opacity={op}>
                {X.midR - x0 > 4 && (
                  <line x1={x0} x2={X.midR} y1={y} y2={y} stroke={col} strokeWidth={r * 2} strokeLinecap="round" strokeDasharray={`0 ${enNivel ? r * 2.6 : r * 4.5}`} />
                )}
                <rect x={X.midL + 1} y={y - 7} width={w} height={14} rx={4} fill={enNivel ? col : CHIP_BG} stroke={col} strokeWidth={1.1} />
                <text x={X.midL + 1 + w / 2} y={y + 3.5} textAnchor="middle" fontSize={10} fontWeight={700} fill={enNivel ? ON_FILL : col}>{txt}</text>
                <title>{z.detalle}</title>
              </g>
            );
          });
        })()}
        {/* Ahora */}
        <line x1={nowX} x2={nowX} y1={HEAD} y2={HEAD + n * ROW} stroke="#4a5574" strokeDasharray="2 3" />
        {/* Líneas de spot, Imán + y GEX × lado */}
        {cp.precio && inRange(p.spot) && <line x1={nowX} x2={X.midR + 2} y1={yOf(p.spot)} y2={yOf(p.spot)} stroke="#2dd4bf" strokeWidth={1.2} />}
        {imanPos && inRange(imanPos.strike) && <line x1={nowX} x2={X.midR} y1={yOf(imanPos.strike)} y2={yOf(imanPos.strike)} stroke={C.imanPos} strokeWidth={1.2} />}
        {gexPos && inRange(gexPos.strike) && <line x1={nowX} x2={X.midR} y1={yOf(gexPos.strike)} y2={yOf(gexPos.strike)} stroke={GEXL} strokeWidth={1.2} strokeDasharray="4 3" />}
        {gexNeg && inRange(gexNeg.strike) && <line x1={nowX} x2={X.midR} y1={yOf(gexNeg.strike)} y2={yOf(gexNeg.strike)} stroke={GEXL} strokeWidth={1.2} strokeDasharray="4 3" />}
        {/* Última hora: Piso / Techo con línea y círculo en "ahora", como el spot. */}
        {p.ultimaHora && ([[p.techo, C.techo], [p.piso, C.piso]] as const).map(([lv, col], i) => lv && inRange(lv.strike) ? (
          <g key={`niv${i}`}>
            <line x1={nowX} x2={X.midR} y1={yOf(lv.strike)} y2={yOf(lv.strike)} stroke={col} strokeWidth={1.6} />
            <circle cx={nowX} cy={yOf(lv.strike)} r={6} fill="none" stroke={col} strokeWidth={2.2} />
            <circle cx={nowX} cy={yOf(lv.strike)} r={2.2} fill={col} />
          </g>
        ) : null)}
        {/* Etiquetas: se acomodan para no encimarse (Carlos, 2-dic: "no quiero que se sobrepongan… ahora no veo
            el imán positivo ni el spot"). Si una se mueve de su nivel, una rayita la une a su strike. */}
        {chipsLayout().map((c) => (
          <g key={c.key}>
            {Math.abs(c.y - c.y0) > 1 && <line x1={c.x + 4} x2={c.x + 4} y1={c.y0} y2={c.y} stroke={c.color} strokeWidth={1} opacity={0.7} />}
            <rect x={c.x} y={c.y - 8} width={c.w} height={16} rx={8} fill={c.dashed ? CHIP_BG_GEX : CHIP_BG} stroke={c.color} strokeWidth={1.2} strokeDasharray={c.dashed ? "3 2" : undefined} />
            <text x={c.x + c.w / 2} y={c.y + 3.5} textAnchor="middle" fontSize={10} fontWeight={c.dashed ? 700 : 600} fill={c.color}>{c.txt}</text>
          </g>
        ))}
        {/* Eje de tiempo */}
        {ticks.map((t) => <text key={t} x={xT(t)} y={H - 6} textAnchor="middle" fontSize={10} fill={C.muted}>{hhmm(t)}</text>)}
        <text x={nowX} y={H - 6} textAnchor="middle" fontSize={10} fontWeight={700} fill={C.text}>ahora {hhmmss(p.toT)}</text>
      </svg>
      <div style={{ fontSize: 11, color: C.muted, padding: "4px 6px 0" }}>
        {p.footnote ?? <>Ventas / Compras = contratos netos de la sesión por strike × |delta| (al ask − al bid, calls + puts; gana un lado); ▲▼ = contra hace 1 min.
        Imán + = más compras netas a ±50 pts del precio, Imán − = más ventas netas. Etiqueta y Contratos = lo que más se hizo en el strike en la sesión (azul compra, rojo venta).
        Barras = calls compradas + puts vendidas (verde) contra puts compradas + calls vendidas (morado), del día{p.barras && p.barras.size ? ", solo trades ≥ $10K llenados en el ask o en el bid (flujo estricto)" : ""}.</>}
      </div>
    </div>
  );
}
