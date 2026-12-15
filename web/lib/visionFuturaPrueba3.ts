// Vista "Prueba 3" de VisionFutura (Carlos, 9-dic-2026: "solo las posiciones de los market makers… quiero ver
// en dónde va en realidad el dinero"). Misma escalera y reglas que Prueba 2 (agresor estricto ask/bid, contratos
// netos), pero ANTES se quita el ruido del flujo trade por trade de MarketSnack:
//  · tamaño mínimo de prima ($50K por omisión; el colector ya trae solo ≥ $10K),
//  · contratos mínimos por operación,
//  · solo aperturas (tamaño > OI del contrato, o el volumen del día ya pasó el OI),
//  · sin spreads (patas de verticales / iron condors se cancelan entre sí: fuera).
// La posición del market maker es la CONTRAPARTE del cliente: cliente compra calls → MM corto calls, etc.
// Nadie publica la posición real de los MM: esto es la mejor lectura con el flujo que sí vemos.

import { groupStructures, type Leg, type PruebaTrade, type StrikePos } from "./visionFuturaPrueba";
import type { StrikeMinute } from "./visionFuturaVolumeDelta";

/** Misma regla estricta de Prueba 2: precio ≥ ask = compra, ≤ bid = venta, lo del medio se ignora. */
function ladoEstricto(price: number, bid: number, ask: number): "compra" | "venta" | null {
  if (!(price > 0) || !(ask > 0) || !(bid >= 0) || ask < bid) return null;
  if (price >= ask) return "compra";
  if (price <= bid) return "venta";
  return null;
}

export interface Prueba3Filtros {
  /** Prima mínima por operación ($). */
  minPremium: number;
  /** Contratos mínimos por operación (0 = cualquiera). */
  minContratos: number;
  soloAperturas: boolean;
  sinSpreads: boolean;
}

export const PRUEBA3_DEFAULT: Prueba3Filtros = { minPremium: 50_000, minContratos: 0, soloAperturas: true, sinSpreads: true };
export const PRUEBA3_PREMIUMS = [10_000, 50_000, 100_000, 250_000] as const;
export const PRUEBA3_CONTRATOS = [0, 50, 100, 250] as const;

/** Lee los filtros de la URL (?min=&ctos=&ap=0|1&sp=0|1), con los de omisión si faltan. */
export function filtrosDeUrl(q: URLSearchParams): Prueba3Filtros {
  const n = (k: string, d: number) => { const v = Number(q.get(k)); return Number.isFinite(v) && v >= 0 && q.get(k) != null ? v : d; };
  const b = (k: string, d: boolean) => (q.get(k) == null ? d : q.get(k) === "1");
  return {
    minPremium: n("min", PRUEBA3_DEFAULT.minPremium),
    minContratos: n("ctos", PRUEBA3_DEFAULT.minContratos),
    soloAperturas: b("ap", PRUEBA3_DEFAULT.soloAperturas),
    sinSpreads: b("sp", PRUEBA3_DEFAULT.sinSpreads),
  };
}

/** Apertura: la operación es más grande que el OI, o el volumen del día ya superó el OI (no puede ser todo cierre). */
export function esApertura(t: Pick<PruebaTrade, "size" | "oi" | "vol">): boolean {
  if (!(t.oi > 0)) return true;
  return t.size > t.oi || t.vol > t.oi;
}

export interface Prueba3Conteo {
  total: number;
  quedan: number;
  porPrima: number;
  porContratos: number;
  porCierre: number;
  porSpread: number;
}

/** Filtra el flujo. Los spreads se buscan con TODO el flujo (las dos patas), antes de cortar por tamaño. */
export function filtrarPrueba3(trades: PruebaTrade[], f: Prueba3Filtros): { trades: PruebaTrade[]; conteo: Prueba3Conteo } {
  let spreadIds: Set<number> | null = null;
  if (f.sinSpreads) {
    const legs: Leg[] = [];
    for (const tr of trades) {
      const side = ladoEstricto(tr.price, tr.bid, tr.ask);
      if (side) legs.push({ tr, side });
    }
    spreadIds = new Set();
    for (const s of groupStructures(legs)) if (s.kind !== "suelta") for (const l of s.legs) spreadIds.add(l.tr.id);
  }
  const c: Prueba3Conteo = { total: trades.length, quedan: 0, porPrima: 0, porContratos: 0, porCierre: 0, porSpread: 0 };
  const out: PruebaTrade[] = [];
  for (const t of trades) {
    if (spreadIds?.has(t.id)) { c.porSpread++; continue; }
    if (t.premium < f.minPremium) { c.porPrima++; continue; }
    if (t.size < f.minContratos) { c.porContratos++; continue; }
    if (f.soloAperturas && !esApertura(t)) { c.porCierre++; continue; }
    out.push(t);
  }
  c.quedan = out.length;
  return { trades: out, conteo: c };
}

/** Con menos operaciones que esto la escalera queda en blanco (Carlos, 15-dic 9:35: "no salen compras y ventas ni imanes"). */
export const PRUEBA3_MIN_QUEDAN = 25;

/**
 * Respaldo (regla "nunca dejar paneles vacíos"): si con los filtros elegidos quedan menos de `minQuedan`
 * operaciones (típico al abrir, cuando todavía no entra dinero grande), baja la prima mínima por los
 * escalones de PRUEBA3_PREMIUMS hasta llenar; si ni con $10K alcanza, quita también "solo aperturas".
 * `usados` = los filtros con que salió de verdad; `respaldo` = true si no son los elegidos.
 */
export function filtrarPrueba3ConRespaldo(trades: PruebaTrade[], f: Prueba3Filtros, minQuedan = PRUEBA3_MIN_QUEDAN): { trades: PruebaTrade[]; conteo: Prueba3Conteo; usados: Prueba3Filtros; respaldo: boolean } {
  let usados = f;
  let r = filtrarPrueba3(trades, usados);
  if (r.conteo.quedan >= minQuedan) return { ...r, usados, respaldo: false };
  const escalones = [...PRUEBA3_PREMIUMS].filter((v) => v < f.minPremium).sort((a, b) => b - a);
  for (const minPremium of escalones) {
    usados = { ...usados, minPremium };
    r = filtrarPrueba3(trades, usados);
    if (r.conteo.quedan >= minQuedan) return { ...r, usados, respaldo: true };
  }
  if (usados.soloAperturas) {
    const sinAp = { ...usados, soloAperturas: false };
    const r2 = filtrarPrueba3(trades, sinAp);
    if (r2.conteo.quedan > r.conteo.quedan) return { ...r2, usados: sinAp, respaldo: true };
  }
  return { ...r, usados, respaldo: usados !== f };
}

export type RolMM ="resistencia" | "acelera_arriba" | "piso" | "acelera_abajo" | null;

export interface PosicionMM {
  strike: number;
  /** Contratos de calls del MM (+ largo / − corto). */
  calls: number;
  /** Contratos de puts del MM (+ largo / − corto). */
  puts: number;
  rol: RolMM;
  texto: string;
}

/**
 * Posición de los market makers por strike = contraparte de los clientes (buckets del día de Prueba 2/3):
 * cliente compra calls (largoCall) → MM corto calls; cliente vende calls (cortoCall) → MM largo calls; igual en puts.
 * Rol: arriba del precio, MM largo calls = resistencia (venden las subidas), corto calls = aceleran hacia arriba;
 * abajo, MM largo puts = piso (compran las caídas), corto puts = aceleran hacia abajo.
 */
export function posicionesMM(cur: Pick<StrikePos, "strike" | "buckets">[], spot: number): PosicionMM[] {
  return cur.map((p) => {
    const b = p.buckets;
    const calls = (b.cortoCall ?? 0) - (b.largoCall ?? 0);
    const puts = (b.cortoPut ?? 0) - (b.largoPut ?? 0);
    let rol: RolMM = null;
    if (p.strike >= spot && calls !== 0) rol = calls > 0 ? "resistencia" : "acelera_arriba";
    else if (p.strike < spot && puts !== 0) rol = puts > 0 ? "piso" : "acelera_abajo";
    const texto = rol === "resistencia" ? "MM largos en calls: venden si sube (frena)"
      : rol === "acelera_arriba" ? "MM cortos en calls: compran si sube (empuja arriba)"
      : rol === "piso" ? "MM largos en puts: compran si baja (sostiene)"
      : rol === "acelera_abajo" ? "MM cortos en puts: venden si baja (empuja abajo)"
      : "sin posición que pese de este lado";
    return { strike: p.strike, calls, puts, rol, texto };
  }).filter((x) => x.calls !== 0 || x.puts !== 0);
}

/**
 * Minutos por strike del dinero grande filtrado, en el formato del volumen por contrato (StrikeMinute,
 * t = inicio del minuto en segundos): asi las columnas Ventas/Compras de la escalera salen solo del dinero
 * grande (Carlos, 9-dic: "si, haz eso"). Agresor estricto; lo del medio solo suma al volumen.
 */
export function minutosPrueba3(trades: PruebaTrade[]): [number, StrikeMinute[]][] {
  const by = new Map<number, Map<number, StrikeMinute>>();
  for (const t of trades) {
    const lado = ladoEstricto(t.price, t.bid, t.ask);
    const min = Math.floor(t.t / 60_000) * 60;
    let ms = by.get(t.strike);
    if (!ms) { ms = new Map(); by.set(t.strike, ms); }
    let m = ms.get(min);
    if (!m) { m = { t: min, cA: 0, cB: 0, cV: 0, pA: 0, pB: 0, pV: 0 }; ms.set(min, m); }
    if (t.cp === "C") { m.cV += t.size; if (lado === "compra") m.cA += t.size; else if (lado === "venta") m.cB += t.size; }
    else { m.pV += t.size; if (lado === "compra") m.pA += t.size; else if (lado === "venta") m.pB += t.size; }
  }
  return [...by].map(([k, ms]) => [k, [...ms.values()].sort((a, b) => a.t - b.t)]);
}
