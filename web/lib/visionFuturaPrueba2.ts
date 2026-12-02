// Vista "Prueba 2" de VisionFutura (Carlos, 2-dic-2026; reglas de Downloads/servidor.pdf + index.pdf).
// Usa la MISMA escalera que Prueba (velas, Magneto, pisos/techos, imanes, respaldos); lo que cambia es el
// motor de las barras y del agresor, sobre el mismo flujo trade por trade de MarketSnack:
//  · Agresor ESTRICTO: precio ≥ ask = compra, ≤ bid = venta; lo del medio se ignora (Prueba usa "cerca de").
//  · Posicionamiento = contratos netos (ask − bid) por strike, cada trade suelto (sin agrupar spreads,
//    sin factor de apertura ni detección de cierres).
//    Verde/LARGO = calls compradas + puts vendidas; rojo/CORTO = puts compradas + calls vendidas.

import { bsDelta } from "@/lib/blackScholes";
import type { StrikeMinute } from "@/lib/visionFuturaVolumeDelta";
import {
  absDelta, BUCKETS, type Bucket, type PruebaAgg, type PruebaTrade, type PruebaUnit, type StrikePos,
} from "@/lib/visionFuturaPrueba";

export type Lado2 = "compra" | "venta";

/** Estricto: precio ≥ ask = compra, ≤ bid = venta; cualquier cosa entre medio = null (se ignora). */
export function ladoEstricto(price: number, bid: number, ask: number): Lado2 | null {
  if (!(price > 0) || !(ask > 0) || !(bid >= 0) || ask < bid) return null;
  if (price >= ask) return "compra";
  if (price <= bid) return "venta";
  return null;
}

const vacios = (): Record<Bucket, number> => Object.fromEntries(BUCKETS.map((b) => [b, 0])) as Record<Bucket, number>;

/** Posicionamiento por strike en (from, to]: contratos (o $ de delta) netos con el agresor estricto. */
export function posicionPrueba2(trades: PruebaTrade[], from: number, to: number, unit: PruebaUnit = "contratos"):
  { byStrike: Map<number, StrikePos>; ignorados: number; contados: number } {
  const by = new Map<number, StrikePos>();
  let ignorados = 0, contados = 0;
  for (const t of trades) {
    if (t.t <= from || t.t > to) continue;
    const lado = ladoEstricto(t.price, t.bid, t.ask);
    if (!lado) { ignorados++; continue; }
    contados++;
    const v = unit === "contratos" ? t.size : t.size * absDelta(t) * 100 * (t.spot > 0 ? t.spot : 0);
    const k: Bucket = t.cp === "C" ? (lado === "compra" ? "largoCall" : "cortoCall") : (lado === "compra" ? "largoPut" : "cortoPut");
    let p = by.get(t.strike);
    if (!p) { p = { strike: t.strike, net: 0, buckets: vacios(), trades: 0, openShare: 1, closes: 0 }; by.set(t.strike, p); }
    p.buckets[k] += v;
    p.net += k === "largoCall" || k === "cortoPut" ? v : -v;
    p.trades++;
  }
  return { byStrike: by, ignorados, contados };
}

/** Agresor estricto por strike en $ de prima, ventana actual y anterior. */
export function agresorPrueba2(trades: PruebaTrade[], cur: [number, number], prev: [number, number]): PruebaAgg[] {
  const by = new Map<number, PruebaAgg>();
  for (const t of trades) {
    const inCur = t.t > cur[0] && t.t <= cur[1];
    const inPrev = t.t > prev[0] && t.t <= prev[1];
    if (!inCur && !inPrev) continue;
    const lado = ladoEstricto(t.price, t.bid, t.ask);
    if (!lado) continue;
    let a = by.get(t.strike);
    if (!a) { a = { strike: t.strike, buy: 0, sell: 0, prevBuy: 0, prevSell: 0 }; by.set(t.strike, a); }
    if (inCur) { if (lado === "compra") a.buy += t.premium; else a.sell += t.premium; }
    if (inPrev) { if (lado === "compra") a.prevBuy += t.premium; else a.prevSell += t.premium; }
  }
  return [...by.values()];
}

/** [strike, contratos al ask − al bid] de los últimos `windowMs` (lado del Imán GEX × lado), estricto. */
export function netContratos2(trades: PruebaTrade[], to: number, windowMs: number): [number, number][] {
  const by = new Map<number, number>();
  for (const t of trades) {
    if (t.t <= to - windowMs || t.t > to) continue;
    const lado = ladoEstricto(t.price, t.bid, t.ask);
    if (lado) by.set(t.strike, (by.get(t.strike) ?? 0) + (lado === "compra" ? t.size : -t.size));
  }
  return [...by];
}

// ───────────────────────── Peso por delta (estilo SofIA, `perfil=delta`) ─────────────────────────


/**
 * IV fija para la delta del peso (Carlos, 2-dic: "prueba por delta"). Contra SofIA 11:06:38 (31 strikes,
 * neto compras − ventas de la sesión × delta): IV 10 % → lado 23/31, corr 0.37; 15 % → 20/31; 20 % → 17/31.
 */
export const PRUEBA2_DELTA_IV = 0.10;

/**
 * Volumen por minuto con cada contrato pesado por su |delta| en ESE minuto (precio de la vela): calls ×
 * delta del call, puts × |delta del put|. Un strike lejano del precio pesa poco, como el perfil "delta" de
 * SofIA. `spotAt(tSeg)` = precio de ese minuto (null → el último conocido / `spotFallback`).
 */
export function pesarPorDelta(
  by: Map<number, StrikeMinute[]>, exp: string, spotAt: (tSec: number) => number | null, spotFallback: number,
  iv = PRUEBA2_DELTA_IV,
): Map<number, StrikeMinute[]> {
  const close = Date.parse(`${exp}T21:00:00Z`) / 1000;
  const out = new Map<number, StrikeMinute[]>();
  for (const [k, mins] of by) {
    out.set(k, mins.map((m) => {
      const s = spotAt(m.t) ?? spotFallback;
      const T = Math.max(15 * 60, close - m.t) / (365 * 86_400);
      const dc = Math.abs(bsDelta(s, k, T, iv, "call"));
      const dp = Math.abs(bsDelta(s, k, T, iv, "put"));
      return { ...m, cA: m.cA * dc, cB: m.cB * dc, cV: m.cV * dc, pA: m.pA * dp, pB: m.pB * dp, pV: m.pV * dp };
    }));
  }
  return out;
}
