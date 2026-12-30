// "Compras grandes por strike" (Carlos, 29-dic-2026: "direccionales... que se ejecuten más de 2000 contratos").
// PURO. Recibe el Time & Sales de MarketSnack ya filtrado por tamaño (TODOS los lados, para poder ver la otra
// pata de un spread) y deja solo compras direccionales:
//  · UNA operación (no el acumulado del strike) de más de 2,000 contratos; en índices, 200 o más: un contrato
//    de SPX vale ~10 de SPY y en 0-1 DTE casi nunca pasa de 500 (Carlos eligió 200, 29-dic),
//  · comprada al ask o por encima (bid y medio fuera: es venta o no se sabe),
//  · una sola pata: fuera las condiciones OPRA de spread, las atadas a acciones (cobertura con el subyacente)
//    y las que salieron con otro contrato del mismo activo en ≤ 2 s.
//  · fuera lo muy dentro del dinero (|delta| ≥ 0.90): se mueve como la acción; suele ser arbitraje o cierre.
//  · vencimiento corto (Carlos, 29-dic): índices 0 o 1 DTE; ETFs y acciones, semanal (≤ 7 días). Se cuenta
//    desde el día de la operación, no desde hoy.
// El feed no dice si es cobertura o cierre de un corto: `apertura` solo compara contra el OI.

import { classifyFlow, type FlowRow, type RawTrade } from "./flow";
import { marketDateStr } from "./occ";

/** "Más de 2,000": 2,000 exactos NO entran. */
export const MIN_CONTRATOS = 2_000;
/** Índices: 200 o más. */
export const MIN_CONTRATOS_INDICE = 200;
export const VENTANA_SPREAD_MS = 2_000;
export const DELTA_MUY_ITM = 0.9;

/** Pata de una orden compleja que se cruzó contra órdenes simples: también es spread. */
const CONTRA_SIMPLES = new Set(["MESL", "MASL", "MFSL"]);
/** Opciones ejecutadas junto con acciones: compra cubierta, no direccional. */
const CON_ACCIONES = new Set(["TLAT", "TLET", "TLCT", "TLFT", "TESL", "TASL", "TFSL"]);

/** Raíces OCC semanales → el activo que Carlos busca. */
const RAIZ: Record<string, string> = { SPXW: "SPX", NDXP: "NDX", RUTW: "RUT", VIXW: "VIX", XSPW: "XSP" };
export const activoDe = (raiz: string): string => RAIZ[raiz] ?? raiz;

export const DIAS_SEMANAL = 7;
const INDICES = new Set(["SPX", "XSP", "NDX", "XND", "RUT", "MRUT", "VIX", "DJX", "OEX", "XEO"]);
/** Con todo el mercado, los índices se piden aparte por su mínimo más bajo. */
export const INDICES_MERCADO = ["SPX", "NDX", "RUT", "XSP", "VIX"];
export const esIndice = (activo: string): boolean => INDICES.has(activo);

/** Tamaño mínimo (inclusive) que cuenta para ese activo. */
export const minimoDe = (activo: string): number => (esIndice(activo) ? MIN_CONTRATOS_INDICE : MIN_CONTRATOS + 1);

/** Días hábiles (lun-vie) entre la operación y el vencimiento: viernes → lunes = 1 DTE. */
function diasHabiles(desde: string, hasta: string): number {
  let n = 0;
  for (let t = Date.parse(`${desde}T12:00:00Z`) + 86_400_000; t <= Date.parse(`${hasta}T12:00:00Z`) && n <= 1; t += 86_400_000) {
    const d = new Date(t).getUTCDay();
    if (d !== 0 && d !== 6) n++;
  }
  return n;
}

/** Índices: 0 o 1 DTE. ETFs y acciones: 7 días de calendario o menos. */
export function venceCorto(r: Pick<FlowRow, "underlying" | "expiration" | "timestamp">): boolean {
  if (!r.expiration) return false;
  const dia = marketDateStr(new Date(r.timestamp));
  if (esIndice(activoDe(r.underlying))) return diasHabiles(dia, r.expiration) <= 1;
  return Date.parse(`${r.expiration}T12:00:00Z`) - Date.parse(`${dia}T12:00:00Z`) <= DIAS_SEMANAL * 86_400_000;
}

export type Apertura = "nueva" | "probable" | "no_se_sabe";

export interface CompraGrande {
  symbol: string;
  activo: string;
  tipo: "call" | "put";
  strike: number;
  exp: string;
  dte: number | null;
  /** Operaciones de más de 2,000 contratos en este contrato. */
  operaciones: number;
  contratos: number;
  prima: number;
  precioProm: number;
  mayor: number;
  /** Última operación (ISO). */
  ultima: string;
  /** Precio del activo en la última operación. */
  spot: number;
  /** Lo que falta para llegar al strike, en % (+ arriba / − abajo). */
  distPct: number | null;
  delta: number;
  volumen: number;
  oi: number;
  apertura: Apertura;
}

export interface ComprasConteo {
  revisadas: number;
  quedan: number;
  porLado: number;
  porSpread: number;
  porAcciones: number;
  porMuyItm: number;
  porVencimiento: number;
}

export interface ComprasGrandes {
  filas: CompraGrande[];
  conteo: ComprasConteo;
  calls: { contratos: number; prima: number };
  puts: { contratos: number; prima: number };
}

/** Días de mercado (NY) presentes en el flujo, del más nuevo al más viejo. */
export function sesiones(raw: Pick<RawTrade, "timestamp">[]): string[] {
  return [...new Set(raw.map((t) => marketDateStr(new Date(t.timestamp))))].sort().reverse();
}

/**
 * Trades con otro contrato del mismo activo a ≤ 2 s: patas de la misma idea (spread o roll). En índices, además,
 * del mismo tamaño: con 200 contratos SPX imprime tanto que dos operaciones ajenas coinciden en 2 s.
 */
function conOtraPata(rows: FlowRow[]): Set<number> {
  const out = new Set<number>();
  const porActivo = new Map<string, FlowRow[]>();
  for (const r of rows) {
    const k = activoDe(r.underlying);
    const g = porActivo.get(k);
    if (g) g.push(r); else porActivo.set(k, [r]);
  }
  for (const [activo, g] of porActivo) {
    const indice = esIndice(activo);
    const s = g.map((r) => ({ r, t: Date.parse(r.timestamp) })).sort((a, b) => a.t - b.t);
    for (let i = 0; i < s.length; i++) {
      for (let j = i + 1; j < s.length && s[j].t - s[i].t <= VENTANA_SPREAD_MS; j++) {
        if (s[i].r.symbol !== s[j].r.symbol && (!indice || s[i].r.size === s[j].r.size)) { out.add(s[i].r.id); out.add(s[j].r.id); }
      }
    }
  }
  return out;
}

/** Dentro del dinero con delta ≥ 0.90; MarketSnack manda delta 0 cuando no la puede calcular (también muy ITM). */
function muyItm(r: FlowRow): boolean {
  if (!(r.assetPrice > 0) || r.strike == null) return false;
  const itm = r.type === "call" ? r.strike < r.assetPrice : r.strike > r.assetPrice;
  return itm && (Math.abs(r.delta) >= DELTA_MUY_ITM || r.delta === 0);
}

/** Las operaciones que pasan todos los filtros, una por una. */
export function filtrarCompras(raw: RawTrade[], now: Date): { ops: FlowRow[]; conteo: ComprasConteo } {
  // La paginación puede repetir un trade entre páginas.
  const unicos = [...new Map(raw.map((t) => [t.id, t])).values()];
  const rows = classifyFlow(unicos, now).rows.filter((r) => r.size >= minimoDe(activoDe(r.underlying)));
  const patas = conOtraPata(rows);
  const conteo: ComprasConteo = { revisadas: rows.length, quedan: 0, porLado: 0, porSpread: 0, porAcciones: 0, porMuyItm: 0, porVencimiento: 0 };
  const ops: FlowRow[] = [];
  for (const r of rows) {
    if (r.type === "unknown" || r.strike == null || r.expiration == null) continue;
    if (r.aggression !== "ask") { conteo.porLado++; continue; }
    const code = r.conditionCode ?? "";
    if (CON_ACCIONES.has(code)) { conteo.porAcciones++; continue; }
    if (r.flags.multileg || CONTRA_SIMPLES.has(code) || patas.has(r.id)) { conteo.porSpread++; continue; }
    if (muyItm(r)) { conteo.porMuyItm++; continue; }
    if (!venceCorto(r)) { conteo.porVencimiento++; continue; }
    conteo.quedan++;
    ops.push(r);
  }
  return { ops, conteo };
}

export function comprasGrandes(raw: RawTrade[], now: Date): ComprasGrandes {
  const { ops, conteo } = filtrarCompras(raw, now);
  const grupos = new Map<string, FlowRow[]>();
  for (const r of ops) {
    const g = grupos.get(r.symbol);
    if (g) g.push(r); else grupos.set(r.symbol, [r]);
  }

  const filas: CompraGrande[] = [];
  for (const g of grupos.values()) {
    g.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    const u = g[0];
    const contratos = g.reduce((s, r) => s + r.size, 0);
    const volumen = Math.max(...g.map((r) => r.volume));
    const apertura: Apertura = g.some((r) => r.size > r.openInterest) ? "nueva"
      : g.some((r) => r.volume > r.openInterest) ? "probable" : "no_se_sabe";
    filas.push({
      symbol: u.symbol, activo: activoDe(u.underlying), tipo: u.type as "call" | "put", strike: u.strike!, exp: u.expiration!, dte: u.dte,
      operaciones: g.length, contratos, prima: g.reduce((s, r) => s + r.premium, 0),
      precioProm: g.reduce((s, r) => s + r.price * r.size, 0) / contratos,
      mayor: Math.max(...g.map((r) => r.size)), ultima: u.timestamp, spot: u.assetPrice,
      distPct: u.assetPrice > 0 ? (u.strike! / u.assetPrice - 1) * 100 : null,
      delta: u.delta, volumen, oi: u.openInterest, apertura,
    });
  }
  filas.sort((a, b) => b.prima - a.prima);
  const suma = (tipo: "call" | "put") => filas.filter((f) => f.tipo === tipo)
    .reduce((s, f) => ({ contratos: s.contratos + f.contratos, prima: s.prima + f.prima }), { contratos: 0, prima: 0 });
  return { filas, conteo, calls: suma("call"), puts: suma("put") };
}

// ───────────────────────── Avisos en VisionFutura ─────────────────────────

/** Se espera esto antes de avisar: la otra pata de un spread puede llegar un poco después. */
export const ESPERA_AVISO_MS = 3_000;

export interface OperacionReciente {
  id: number;
  symbol: string;
  activo: string;
  tipo: "call" | "put";
  strike: number;
  exp: string;
  contratos: number;
  prima: number;
  /** ms */
  t: number;
}

/** Compras grandes ya reposadas, de la más vieja a la más nueva. */
export function comprasRecientes(raw: RawTrade[], now: Date): OperacionReciente[] {
  return filtrarCompras(raw, now).ops
    .map((r) => ({ id: r.id, symbol: r.symbol, activo: activoDe(r.underlying), tipo: r.type as "call" | "put", strike: r.strike!, exp: r.expiration!, contratos: r.size, prima: r.premium, t: Date.parse(r.timestamp) }))
    .filter((o) => now.getTime() - o.t >= ESPERA_AVISO_MS)
    .sort((a, b) => a.t - b.t);
}

export interface Aviso {
  symbol: string;
  activo: string;
  tipo: "call" | "put";
  strike: number;
  exp: string;
  contratos: number;
  prima: number;
  operaciones: number;
  /** Hora de la primera y la última operación (ms). */
  desde: number;
  t: number;
  /** Cuándo se mostró o se actualizó en pantalla (ms). */
  visto: number;
}

export const JUNTAR_MS = 60_000;

/** Suma las operaciones nuevas a los avisos: el mismo contrato dentro de 1 minuto es un solo aviso que crece. */
export function juntarAvisos(avisos: Aviso[], nuevas: OperacionReciente[], ahora: number): Aviso[] {
  const out = avisos.map((a) => ({ ...a }));
  for (const o of nuevas) {
    const a = out.find((x) => x.symbol === o.symbol && o.t - x.desde <= JUNTAR_MS && x.desde - o.t <= JUNTAR_MS);
    if (a) {
      a.contratos += o.contratos; a.prima += o.prima; a.operaciones++;
      a.desde = Math.min(a.desde, o.t); a.t = Math.max(a.t, o.t); a.visto = ahora;
    } else out.push({ symbol: o.symbol, activo: o.activo, tipo: o.tipo, strike: o.strike, exp: o.exp, contratos: o.contratos, prima: o.prima, operaciones: 1, desde: o.t, t: o.t, visto: ahora });
  }
  return out;
}

/** En la repetición un paso es 1 minuto: cada aviso se queda 3 minutos de sesión para alcanzar a leerlo. */
export const REPETICION_MS = 180_000;

/** Avisos visibles con el cursor en `cursor` (ms). Sale solo de la hora: igual al avanzar, retroceder o saltar. */
export function avisosRepeticion(ops: OperacionReciente[], cursor: number): Aviso[] {
  // Se juntan desde más atrás para que un aviso no cambie de tamaño al ir saliendo de la ventana.
  let out: Aviso[] = [];
  for (const o of ops) if (o.t <= cursor && o.t > cursor - REPETICION_MS - 10 * JUNTAR_MS) out = juntarAvisos(out, [o], o.t);
  return out.filter((a) => a.t > cursor - REPETICION_MS);
}
