// Compras direccionales grandes de UN día entero (todo el mercado), para la repetición de VisionFutura. Servidor.
// MarketSnack quita del Time & Sales los contratos vencidos: el 0DTE solo se puede bajar el MISMO día. Por eso se
// guarda en data/compras-grandes/dias/{fecha}.json (al abrir la repetición de hoy ya cerrado y en la tarea diaria).
// Días anteriores sin guardar: respaldo con el flujo de las vistas Prueba (data/vision-futura/prueba/), que no
// trae la condición OPRA → los spreads solo se detectan por la otra pata, y solo cubre los activos que se abrieron.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import { join } from "path";
import { comprasRecientes, INDICES_MERCADO, minimoDe, type OperacionReciente } from "./comprasGrandes";
import type { RawTrade } from "./flow";
import { fetchFlow, fetchMarketFlow } from "./marketsnack";
import { etTimeToUnix, marketDateStr } from "./occ";
import type { PruebaTrade } from "./visionFuturaPrueba";

const DIR = join(process.cwd(), "data", "compras-grandes", "dias");
const DIR_PRUEBA = join(process.cwd(), "data", "vision-futura", "prueba");
const ACTIVOS_RESPALDO = ["SPX", "NDX", "SPY", "QQQ"];

export interface ComprasDelDia {
  date: string;
  ops: OperacionReciente[];
  /** guardado = día completo · en_curso = la sesión sigue · respaldo = reconstruido · nada = no quedó nada */
  fuente: "guardado" | "en_curso" | "respaldo" | "nada";
  /** Solo en respaldo: activos cubiertos y hasta qué hora (ms) hay flujo de cada uno. */
  cubre?: { activo: string; hasta: number }[];
}

const fileOf = (date: string) => join(DIR, `${date}.json`);

function leerGuardado(date: string): ComprasDelDia | null {
  try { return JSON.parse(readFileSync(fileOf(date), "utf8")) as ComprasDelDia; } catch { return null; }
}

/** Trade de la vista Prueba con la forma del crudo de MarketSnack (sin condición OPRA: no se guardó). */
export function crudoDePrueba(t: PruebaTrade): RawTrade {
  const side = !(t.ask > 0) || t.ask < t.bid ? "UNKNOWN" : t.price > t.ask ? "ABOVE_ASK" : t.price === t.ask ? "AT_ASK"
    : t.price < t.bid ? "BELOW_BID" : t.price === t.bid ? "AT_BID"
    : t.price > (t.ask + t.bid) / 2 ? "ASKSIDE" : t.price < (t.ask + t.bid) / 2 ? "BIDSIDE" : "MIDMKT";
  return {
    id: t.id, symbol: t.sym, price: t.price, size: t.size, side, bid_price: t.bid, ask_price: t.ask, premium: t.premium,
    delta: t.delta, implied_volatility: t.iv, open_interest: t.oi, volume: t.vol, score: 0, sentiment: "",
    timestamp: new Date(t.t).toISOString(), asset_price: t.spot,
  };
}

export function respaldoDelDia(date: string): ComprasDelDia {
  const raw: RawTrade[] = [];
  const cubre: { activo: string; hasta: number }[] = [];
  for (const activo of ACTIVOS_RESPALDO) {
    const f = join(DIR_PRUEBA, `${activo}-${date}.json`);
    if (!existsSync(f)) continue;
    try {
      const trades = (JSON.parse(readFileSync(f, "utf8")) as { trades: PruebaTrade[] }).trades;
      if (!trades.length) continue;
      let hasta = 0;
      for (const t of trades) {
        if (t.t > hasta) hasta = t.t;
        if (t.size >= minimoDe(activo)) raw.push(crudoDePrueba(t));
      }
      cubre.push({ activo, hasta });
    } catch { /* archivo dañado: ese activo queda fuera */ }
  }
  return { date, ops: comprasRecientes(raw, new Date()), fuente: cubre.length ? "respaldo" : "nada", cubre };
}

async function bajar(date: string): Promise<OperacionReciente[]> {
  const base = { period: "5d", maxPages: 100, dateGte: date, dateLte: date };
  const rs = await Promise.all([
    fetchMarketFlow({ ...base, minSize: minimoDe("") }),
    ...INDICES_MERCADO.map((i) => fetchFlow(i, { ...base, minSize: minimoDe(i) })),
  ]);
  return comprasRecientes(rs.flatMap((r) => r.trades), new Date());
}

const enVuelo = new Map<string, Promise<ComprasDelDia>>();

async function leer(date: string): Promise<ComprasDelDia> {
  const ya = leerGuardado(date);
  if (ya) return ya;
  const now = new Date();
  if (date !== marketDateStr(now)) return respaldoDelDia(date);
  // 16:20: SPX, SPY y QQQ operan hasta 16:15 y MarketSnack publica con retraso.
  const cerro = now.getTime() >= etTimeToUnix(date, 16, 20) * 1000;
  const d: ComprasDelDia = { date, ops: await bajar(date), fuente: cerro ? "guardado" : "en_curso" };
  if (cerro && d.ops.length) {
    mkdirSync(DIR, { recursive: true });
    const tmp = `${fileOf(date)}.tmp`;
    writeFileSync(tmp, JSON.stringify(d));
    renameSync(tmp, fileOf(date));
  }
  return d;
}

export function comprasDelDia(date: string): Promise<ComprasDelDia> {
  let p = enVuelo.get(date);
  if (!p) {
    p = leer(date).finally(() => enVuelo.delete(date));
    enVuelo.set(date, p);
  }
  return p;
}
