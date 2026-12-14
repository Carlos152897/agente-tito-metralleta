// Vista "Prueba 4" de VisionFutura (Carlos, 13-dic-2026: "haz lo mismo que Sofía… imanes + y − y todo lo que
// tiene Sofía replícamelo en Prueba 4, ojo solo sesión, no quiero el escáner").
//
// Réplica de las fórmulas de Sof.IA Agent, leídas del código de su página (sesion.html) y de sus datos de la
// repetición del 11-dic-2026 10:00. Sus datos vienen de un proveedor de flujo (todo indica GexBot) que da, por
// strike, el SALDO NETO DE LOS TOMADORES (net taker imbalance) en cuatro "perfiles":
//   · gamma: compras − ventas agresivas × gamma        → muro de compras/ventas e imanes
//   · delta: compras − ventas agresivas × delta        → posicionamiento long/short
//   · charm: compras − ventas agresivas × charm        → pisos/techos de las últimas horas
//   · gex:   GEX por VOLUMEN (calls +, puts −)         → barras de GEX y Net GEX
// Nosotros no tenemos ese proveedor: armamos lo mismo con el volumen al ask / al bid de cada call y put por
// minuto (velas de 1 min de tastytrade, ver visionFuturaVolumeDeltaData.ts) y las griegas de Black-Scholes con
// la IV de cada strike. Puro (sin red); imports relativos para poder correrlo con tsx.
//
// Reglas copiadas de Sofía:
//  · Imán + = strike con el valor de gamma MÁS POSITIVO dentro de la ventana; Imán − = el MÁS NEGATIVO.
//    Ventana: SPX ±50 pts; NDX ±1 % del precio; ETF ±3 %; acciones ±5 %; VIX ±25 %.
//    Empate: gana el más cercano al spot y, si sigue, el strike más bajo (`masFuerte` de Sofía).
//  · "≈ Contratos" del muro = valor de gamma ÷ (gamma de 1 contrato) → aquí son los contratos netos reales.
//  · Charm: ventana ±40 pts, 2 por lado; piso = valor > 0 abajo del precio, techo = valor < 0 arriba.
//  · Net GEX = suma del GEX por volumen de toda la cadena del vencimiento, en miles de millones de $ por 1 %.

import { bsCharm, bsDelta, bsGamma } from "./blackScholes";
import type { StrikeMinute } from "./visionFuturaVolumeDelta";

export const P4_TUNING = {
  /** Ventana del imán en SPX (pts). */
  imanPuntos: 50,
  /** Ventana del imán en % del precio por tipo de activo. */
  imanPct: { indice: 0.01, etf: 0.03, accion: 0.05, vix: 0.25 },
  /** Charm: ventana (pts en SPX; en otros activos, el 0.8 de la ventana del imán) y niveles por lado. */
  charmPuntos: 40,
  charmPorLado: 2,
  /** Tasa libre de riesgo de Sofía. */
  tasa: 0.045,
  /** Tiempo mínimo al vencimiento (Sofía: 60 s) para que la gamma no explote al cierre. */
  minSeg: 60,
  /** IV de respaldo si el strike no tiene la suya ni vecinos. */
  ivRespaldo: 0.15,
};

export type P4Clase = "spx" | "indice" | "etf" | "accion" | "vix";

/** Ventana del imán (pts) como en Sofía (`ventanaIman`). */
export function ventanaImanP4(clase: P4Clase, spot: number): number {
  if (clase === "spx") return P4_TUNING.imanPuntos;
  if (clase === "vix") return P4_TUNING.imanPct.vix * spot;
  return P4_TUNING.imanPct[clase] * spot;
}
export function ventanaCharmP4(clase: P4Clase, spot: number): number {
  return clase === "spx" ? P4_TUNING.charmPuntos : ventanaImanP4(clase, spot) * 0.8;
}

export interface P4Iv { c: number | null; p: number | null }

export interface P4Strike {
  strike: number;
  /** Perfil gamma (net taker): contratos netos × gamma × S² / 1e6. >0 compras (azul), <0 ventas (rojo). */
  gamma: number;
  /** Perfil delta (net taker): $ de delta en millones. >0 long, <0 short. */
  delta: number;
  /** Perfil charm (net taker): millones de $ de delta por día. */
  charm: number;
  /** GEX por volumen ($ por 1 % de movimiento): calls +, puts −. */
  gex: number;
  /** Contratos netos de los tomadores: calls y puts (al ask − al bid). */
  netCalls: number;
  netPuts: number;
  /** Contratos por caso en la sesión (para la columna Contratos). */
  compraCall: number; ventaCall: number; compraPut: number; ventaPut: number;
}

export interface P4Input {
  minutes: Map<number, StrikeMinute[]>;
  iv: Map<number, P4Iv>;
  /** Segundos: apertura (9:30 NY). */
  sessionOpen: number;
  /** Segundos: hora del vencimiento (16:00 NY del día de vencimiento). */
  expiry: number;
}

/** IV del strike: la del lado OTM; si falta, la otra; si falta, la del vecino más cercano. */
export function ivDe(iv: Map<number, P4Iv>, strike: number, spot: number): number {
  const pick = (x: P4Iv | undefined) => {
    if (!x) return null;
    const otm = strike >= spot ? x.c : x.p;
    const other = strike >= spot ? x.p : x.c;
    return otm && otm > 0 ? otm : other && other > 0 ? other : null;
  };
  const own = pick(iv.get(strike));
  if (own) return own;
  let best: number | null = null, dist = Infinity;
  for (const [k, x] of iv) {
    const v = pick(x);
    if (v && Math.abs(k - strike) < dist) { dist = Math.abs(k - strike); best = v; }
  }
  return best ?? P4_TUNING.ivRespaldo;
}

/** Años al vencimiento desde `t` (segundos), con el mínimo de Sofía. */
export const anosAl = (expiry: number, t: number) => Math.max(expiry - t, P4_TUNING.minSeg) / (365 * 86_400);

/**
 * Los cuatro perfiles por strike con el flujo de la sesión hasta `toT` (minutos que EMPIEZAN antes de `toT`),
 * con las griegas al precio `spot` del momento (igual que el snapshot de Sofía).
 */
export function perfilP4(inp: P4Input, spot: number, toT: number): P4Strike[] {
  const T = anosAl(inp.expiry, toT);
  const r = P4_TUNING.tasa;
  const out: P4Strike[] = [];
  for (const [k, mins] of inp.minutes) {
    let cA = 0, cB = 0, cV = 0, pA = 0, pB = 0, pV = 0;
    for (const m of mins) {
      if (m.t >= toT || m.t < inp.sessionOpen) continue;
      cA += m.cA; cB += m.cB; cV += m.cV; pA += m.pA; pB += m.pB; pV += m.pV;
    }
    const iv = ivDe(inp.iv, k, spot);
    const g = bsGamma(spot, k, T, iv);
    const dC = bsDelta(spot, k, T, iv, "call", r);
    const dP = bsDelta(spot, k, T, iv, "put", r);
    const ch = bsCharm(spot, k, T, iv, r);
    const netCalls = cA - cB, netPuts = pA - pB;
    const net = netCalls + netPuts;
    out.push({
      strike: k,
      gamma: (net * g * spot * spot) / 1e6,
      delta: ((netCalls * dC + netPuts * dP) * 100 * spot) / 1e6,
      charm: (net * ch * 100 * spot) / 365 / 1e6,
      gex: (cV - pV) * g * 100 * spot * spot * 0.01,
      netCalls, netPuts,
      compraCall: cA, ventaCall: cB, compraPut: pA, ventaPut: pB,
    });
  }
  return out.sort((a, b) => b.strike - a.strike);
}

/** Desempate de Sofía (`masFuerte`): mayor valor en la dirección; luego más cerca del spot; luego strike menor. */
function masFuerte(e: P4Strike, t: P4Strike | null, spot: number, dir: 1 | -1): boolean {
  if (!t) return true;
  if (e.gamma * dir !== t.gamma * dir) return e.gamma * dir > t.gamma * dir;
  const n = Math.abs(e.strike - spot), s = Math.abs(t.strike - spot);
  return n !== s ? n < s : e.strike < t.strike;
}

export interface P4Imanes { pos: P4Strike | null; neg: P4Strike | null }

/** `calcularImanes` de Sofía sobre el perfil gamma. */
export function imanesP4(perfil: P4Strike[], spot: number, ventana: number): P4Imanes {
  let pos: P4Strike | null = null, neg: P4Strike | null = null;
  for (const o of perfil) {
    if (!Number.isFinite(o.gamma) || Math.abs(o.strike - spot) > ventana) continue;
    if (o.gamma > 0 && masFuerte(o, pos, spot, 1)) pos = o;
    if (o.gamma < 0 && masFuerte(o, neg, spot, -1)) neg = o;
  }
  return { pos, neg };
}

/** `calcularCharm` de Sofía: pisos (valor > 0 abajo) y techos (valor < 0 arriba), 2 por lado. */
export function charmP4(perfil: P4Strike[], spot: number, ventana: number): { pisos: P4Strike[]; techos: P4Strike[] } {
  const near = perfil.filter((o) => Number.isFinite(o.charm) && o.charm !== 0 && Math.abs(o.strike - spot) <= ventana);
  const by = (dir: 1 | -1) => (a: P4Strike, b: P4Strike) => {
    if (a.charm * dir !== b.charm * dir) return b.charm * dir - a.charm * dir;
    return Math.abs(a.strike - spot) - Math.abs(b.strike - spot) || a.strike - b.strike;
  };
  return {
    pisos: near.filter((o) => o.strike < spot && o.charm > 0).sort(by(1)).slice(0, P4_TUNING.charmPorLado),
    techos: near.filter((o) => o.strike > spot && o.charm < 0).sort(by(-1)).slice(0, P4_TUNING.charmPorLado),
  };
}

/** Net GEX en miles de millones de $ por 1 % (como "−0.2162 Bn" de Sofía). */
export const netGexBn = (perfil: P4Strike[]) => perfil.reduce((s, o) => s + o.gex, 0) / 1e9;

export type P4Accion = "Compra call" | "Compra put" | "Venta call" | "Venta put";

/**
 * Etiqueta del strike con la tabla de Sofía (vista Long/Short × muro):
 * long + compras = Compra call · long + ventas = Venta put · short + compras = Compra put · short + ventas = Venta call.
 */
export function accionP4(o: P4Strike): { accion: P4Accion | null; n: number } {
  if (o.delta === 0 || o.gamma === 0) return { accion: null, n: 0 };
  const long = o.delta > 0, compras = o.gamma > 0;
  const accion: P4Accion = long ? (compras ? "Compra call" : "Venta put") : (compras ? "Compra put" : "Venta call");
  const n = accion === "Compra call" ? o.netCalls : accion === "Venta put" ? -o.netPuts : accion === "Compra put" ? o.netPuts : -o.netCalls;
  return { accion, n: Math.max(0, Math.round(n)) };
}

export interface P4Segmento { kind: "pos" | "neg"; strike: number; start: number; end: number; fuerza: number }

/**
 * Historia de los imanes minuto a minuto desde la apertura hasta `toT` (línea azul / naranja sobre el precio).
 * `spotAt(t)` = precio al cierre del minuto (si no hay, el último conocido).
 */
export function historiaImanesP4(inp: P4Input, toT: number, spotAt: (t: number) => number | null, ventanaDe: (spot: number) => number): P4Segmento[] {
  const segs: P4Segmento[] = [];
  const abiertos: { pos: P4Segmento | null; neg: P4Segmento | null } = { pos: null, neg: null };
  let last: number | null = null;
  for (let t = inp.sessionOpen + 60; t <= toT; t += 60) {
    const s: number | null = spotAt(t) ?? last;
    if (s == null) continue;
    last = s;
    const im = imanesP4(perfilP4(inp, s, t), s, ventanaDe(s));
    for (const kind of ["pos", "neg"] as const) {
      const cur = im[kind];
      const open = abiertos[kind];
      if (cur && open && open.strike === cur.strike) { open.end = t; open.fuerza = Math.max(open.fuerza, Math.abs(cur.gamma)); continue; }
      if (open) { segs.push(open); abiertos[kind] = null; }
      if (cur) abiertos[kind] = { kind, strike: cur.strike, start: t - 60, end: t, fuerza: Math.abs(cur.gamma) };
    }
  }
  if (abiertos.pos) segs.push(abiertos.pos);
  if (abiertos.neg) segs.push(abiertos.neg);
  return segs;
}

/** Hora del vencimiento: 16:00 NY del día `exp` (AAAA-MM-DD), en segundos. */
export function expirySec(exp: string): number {
  for (const off of [4, 5]) {
    const t = Date.parse(`${exp}T${String(16 + off).padStart(2, "0")}:00:00Z`) / 1000;
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hour12: false }).format(new Date(t * 1000)));
    if (h === 16) return t;
  }
  return Date.parse(`${exp}T21:00:00Z`) / 1000;
}

/** Respuesta de /api/vision-futura/prueba4. */
export interface Prueba4Response {
  inst: string;
  expiration: string;
  fecha: string;
  sessionOpen: number;
  asOfT: number;
  /** [t, cA, cB, cV, pA, pB, pV] por strike. */
  strikes: Record<string, number[][]>;
  /** IV por strike: [call, put]. */
  iv: Record<string, [number | null, number | null]>;
  source?: string;
  resolutionSec?: number;
  /** IV por strike a lo largo del día ([t, call, put] por tramo), cuando el día se armó con MarketSnack. */
  ivSerie?: Record<string, [number, number | null, number | null][]>;
  ivFuente: "marketsnack" | "guardada" | "ninguna";
  grabado: boolean;
  /** NQ: NDX ÷ QQQ usado para sumar las opciones de QQQ (contratos equivalentes de NDX). */
  etfRatio?: number;
}

/** IV por strike vigente en `t`: la del último tramo ≤ t de `ivSerie` (si no hay, la fija). */
export function ivEn(r: Pick<Prueba4Response, "iv" | "ivSerie">, t: number): Map<number, P4Iv> {
  const out = new Map<number, P4Iv>();
  for (const [k, [c, p]] of Object.entries(r.iv)) out.set(Number(k), { c, p });
  if (!r.ivSerie) return out;
  for (const [k, serie] of Object.entries(r.ivSerie)) {
    let c: number | null = null, p: number | null = null;
    for (const [tt, ic, ip] of serie) {
      if (tt > t) break;
      if (ic != null) c = ic;
      if (ip != null) p = ip;
    }
    // Antes del primer tramo con precio: el primero que haya.
    if (c == null) c = serie.find((x) => x[1] != null)?.[1] ?? null;
    if (p == null) p = serie.find((x) => x[2] != null)?.[2] ?? null;
    out.set(Number(k), { c, p });
  }
  return out;
}
