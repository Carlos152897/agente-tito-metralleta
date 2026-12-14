// GAMMA NEGATIVA (Carlos, 10-dic-2026: "algo mucho mejor... que solo sea para gamma negativa", solo SPX,
// todo el día, primero backtest). APARTE de la app (nada la importa). PURO.
//
// Idea: con GEX neto negativo los dealers persiguen el precio (venden cuando baja, compran cuando sube) y el
// movimiento se acelera. No se adivina el squeeze: se espera el régimen y se entra con la RUPTURA.
//
//  1. Puerta (régimen), con la lectura de GEX de 5 min más reciente:
//       GEX neto < 0 · precio debajo del gamma flip · la gamma negativa no se está yendo
//       (|GEX ahora| ≥ `keepFrac` × |GEX de hace 30 min|).
//  2. Gatillo (cada minuto de 10:00 a 15:30): el cierre de 1 min del SPX rompe el mínimo (o máximo) de los
//     últimos `rangeMin` min por ≥ `breakPts`, con ≥ `momentumPts` en esa dirección en 15 min, y el flujo de
//     los contratos cercanos (±`flowRadius` pts, últimos 5 min) va del mismo lado:
//       bajista: (puts al ask − al bid) − (calls al ask − al bid) > 0 ; alcista: al revés.
//  3. Objetivo: el strike con GEX más negativo a `targetMin`–`targetMax` pts en esa dirección (si no hay
//     GEX negativo ahí, precio ∓ `targetFallback`).
//  4. Contrato 0DTE en esa dirección: el strike más cercano al precio, entre el precio y el objetivo
//     (+`beyondTarget`), cuyo último precio está entre `minPrice` y `maxPrice`. Entrada = apertura de la
//     siguiente vela del contrato + `slippage`. 2 contratos.
//  5. Salida: 1 contrato con orden límite a `halfMult`×; el resto corre hasta: el SPX llega al objetivo, el
//     régimen se apaga (GEX ≥ 0 o el precio cruza el flip), la opción cae `trailFrac` desde su máximo
//     (también es el stop desde la entrada) o las 15:55. Lo que siga abierto al final vale lo intrínseco.
//  Máx. `maxPerDay` operaciones por día, una a la vez, una por dirección.

export const GN_TUNING = {
  /** Minutos desde las 9:30: lecturas de 10:00 (30) a 15:30 (360). */
  firstMin: 30,
  lastMin: 360,
  keepFrac: 0.8,
  keepLookbackMin: 30,
  rangeMin: 30,
  breakPts: 2,
  momentumMin: 15,
  momentumPts: 8,
  flowRadius: 25,
  flowMin: 5,
  targetMin: 10,
  targetMax: 60,
  targetFallback: 25,
  beyondTarget: 10,
  /** Cómo se elige el contrato: "precio" = el más cercano con precio minPrice–maxPrice entre el precio y el
   *  objetivo; "distancia" = el primero a ≥ otmPts fuera del dinero, si cuesta ≤ maxPriceDist. */
  pick: "distancia" as "precio" | "distancia",
  minPrice: 0.5,
  maxPrice: 2.0,
  otmPts: 15,
  maxPriceDist: 8,
  slippage: 0.05,
  entryWithinMin: 3,
  lastTradeMaxAgeMin: 5,
  contracts: 2,
  halfMult: 3,
  trailFrac: 0.5,
  /** Minuto (desde 9:30) en que se cierra lo que quede: 385 = 15:55. */
  flatMin: 385,
  maxPerDay: 2,
};
export type GnTuning = typeof GN_TUNING;

export interface OptBar { time: number; open: number; high: number; low: number; close: number; volume?: number; bidVolume?: number; askVolume?: number }
export interface SpxBar { time: number; high: number; low: number; close: number }
export interface GnTick { time: number; spot: { spx: number }; netGex: number; flip: number | null; rows: { spx: number; netGex: number }[] }
export interface Contract { type: "call" | "put"; strike: number; bars: OptBar[] }

export type Dir = "bajista" | "alcista";

export interface GnSignal {
  t: number; // cierre del minuto de la señal (s)
  dir: Dir;
  spot: number;
  netGex: number;
  flip: number | null;
  rangeEdge: number;
  momentum: number;
  flow: number;
  target: number;
  targetGex: number | null;
}

export interface GnLeg { qty: number; exitT: number; exitPrice: number; why: string }

export interface GnTrade extends GnSignal {
  date: string;
  type: "call" | "put";
  strike: number;
  entryT: number;
  entry: number;
  maxPrice: number;
  maxMult: number;
  legs: GnLeg[];
  pnlUsd: number;
  /** Lo que habría dado sostener los 2 contratos al vencimiento (para comparar). */
  holdUsd: number;
}

const barEndingBy = <T extends { time: number }>(bars: T[], t: number): T | null => {
  let r: T | null = null;
  for (const b of bars) { if (b.time + 60 <= t) r = b; else break; }
  return r;
};

/** Lectura de GEX vigente en t (la última con time ≤ t). */
export function tickAt(ticks: GnTick[], t: number): GnTick | null {
  let r: GnTick | null = null;
  for (const k of ticks) { if (k.time <= t) r = k; else break; }
  return r;
}

/** ¿Está abierta la puerta de gamma negativa en t? */
export function regimeOpen(ticks: GnTick[], t: number, T: GnTuning = GN_TUNING): boolean {
  const now = tickAt(ticks, t);
  if (!now || !(now.netGex < 0)) return false;
  if (now.flip != null && !(now.spot.spx < now.flip)) return false;
  const before = tickAt(ticks, t - T.keepLookbackMin * 60);
  if (before && before.netGex < 0 && Math.abs(now.netGex) < T.keepFrac * Math.abs(before.netGex)) return false;
  return true;
}

/** Flujo neto de los contratos a ±radius del precio en [from, to): + = compran puts / venden calls (bajista). */
export function bearFlow(contracts: Contract[], spot: number, from: number, to: number, radius: number): number {
  let f = 0;
  for (const c of contracts) {
    if (Math.abs(c.strike - spot) > radius) continue;
    let net = 0;
    for (const b of c.bars) if (b.time >= from && b.time + 60 <= to) net += (b.askVolume ?? 0) - (b.bidVolume ?? 0);
    f += c.type === "put" ? net : -net;
  }
  return f;
}

/** Objetivo: el strike con GEX más negativo a targetMin–targetMax pts en la dirección. */
export function pickTarget(tick: GnTick, spot: number, dir: Dir, T: GnTuning = GN_TUNING): { target: number; gex: number | null } {
  const s = dir === "bajista" ? -1 : 1;
  const cand = tick.rows.filter((r) => {
    const d = (r.spx - spot) * s;
    return d >= T.targetMin && d <= T.targetMax && r.netGex < 0;
  }).sort((a, b) => a.netGex - b.netGex)[0];
  return cand ? { target: cand.spx, gex: cand.netGex } : { target: spot + s * T.targetFallback, gex: null };
}

/** Señales del día (sin contrato todavía), una por minuto donde se cumplen puerta + gatillo. */
export function gnSignals(open: number, ticks: GnTick[], spx: SpxBar[], contracts: Contract[], T: GnTuning = GN_TUNING): GnSignal[] {
  const out: GnSignal[] = [];
  const bars = [...spx].sort((a, b) => a.time - b.time);
  for (let m = T.firstMin; m <= T.lastMin; m++) {
    const t = open + m * 60;
    const i = bars.findIndex((b) => b.time + 60 === t);
    if (i < T.rangeMin) continue;
    if (!regimeOpen(ticks, t, T)) continue;
    const cur = bars[i];
    const prev = bars.slice(i - T.rangeMin, i);
    const lo = Math.min(...prev.map((b) => b.low));
    const hi = Math.max(...prev.map((b) => b.high));
    const back = bars[i - T.momentumMin];
    const mom = back ? cur.close - back.close : 0;
    let dir: Dir | null = null;
    if (cur.close <= lo - T.breakPts && mom <= -T.momentumPts) dir = "bajista";
    else if (cur.close >= hi + T.breakPts && mom >= T.momentumPts) dir = "alcista";
    if (!dir) continue;
    const flow = bearFlow(contracts, cur.close, t - T.flowMin * 60, t, T.flowRadius);
    if (dir === "bajista" ? !(flow > 0) : !(flow < 0)) continue;
    const tick = tickAt(ticks, t)!;
    const { target, gex } = pickTarget(tick, cur.close, dir, T);
    out.push({ t, dir, spot: cur.close, netGex: tick.netGex, flip: tick.flip, rangeEdge: dir === "bajista" ? lo : hi, momentum: mom, flow, target, targetGex: gex });
  }
  return out;
}

/** Elige el contrato y simula la operación. null si no hay contrato con precio en el rango o sin vela de entrada. */
export function simulate(date: string, open: number, sig: GnSignal, ticks: GnTick[], spx: SpxBar[], contracts: Contract[], T: GnTuning = GN_TUNING): GnTrade | null {
  const type = sig.dir === "bajista" ? "put" : "call";
  const s = sig.dir === "bajista" ? -1 : 1;
  const far = sig.target + s * T.beyondTarget;
  const minOtm = T.pick === "distancia" ? T.otmPts : 0;
  const pool = contracts
    .filter((c) => c.type === type && (c.strike - sig.spot) * s >= minOtm && (T.pick === "distancia" || (far - c.strike) * s >= 0))
    .sort((a, b) => Math.abs(a.strike - sig.spot) - Math.abs(b.strike - sig.spot));
  let pick: Contract | null = null;
  for (const c of pool) {
    const last = barEndingBy(c.bars, sig.t);
    if (!last || sig.t - (last.time + 60) > T.lastTradeMaxAgeMin * 60) continue;
    if (T.pick === "distancia") { if (last.close <= T.maxPriceDist) { pick = c; break; } continue; }
    if (last.close >= T.minPrice && last.close <= T.maxPrice) { pick = c; break; }
  }
  if (!pick) return null;
  const eb = pick.bars.find((b) => b.time >= sig.t && b.time < sig.t + T.entryWithinMin * 60);
  if (!eb) return null;
  const entry = eb.open + T.slippage;
  const flatT = open + T.flatMin * 60;
  const settleBar = barEndingBy([...spx].sort((a, b) => a.time - b.time), open + 390 * 60);
  const settle = settleBar?.close ?? sig.spot;
  const intrinsic = Math.max(0, type === "call" ? settle - pick.strike : pick.strike - settle);

  const legs: GnLeg[] = [];
  let open1 = true; // el contrato del límite
  let restQty = T.contracts - 1;
  let maxP = entry;
  const spxBy = new Map(spx.map((b) => [b.time, b]));
  for (const b of pick.bars) {
    if (b.time < eb.time) continue;
    if (b.time >= flatT) break;
    const end = b.time + 60;
    // 1) límite del primer contrato
    if (open1 && b.high >= entry * T.halfMult) { legs.push({ qty: 1, exitT: end, exitPrice: entry * T.halfMult, why: `límite ${T.halfMult}×` }); open1 = false; }
    maxP = Math.max(maxP, b.high);
    // 2) stop / trailing para lo que siga abierto
    const qty = (open1 ? 1 : 0) + restQty;
    if (qty > 0 && b.time > eb.time && b.close <= maxP * (1 - T.trailFrac)) {
      legs.push({ qty, exitT: end, exitPrice: Math.max(0, b.close - T.slippage), why: maxP > entry ? `cayó ${Math.round(T.trailFrac * 100)}% desde su máximo` : `stop ${Math.round(T.trailFrac * 100)}%` });
      open1 = false; restQty = 0; break;
    }
    // 3) el resto: objetivo o régimen apagado
    if (restQty > 0) {
      const sb = spxBy.get(b.time);
      const hit = sb && (s < 0 ? sb.low <= sig.target : sb.high >= sig.target);
      const tk = tickAt(ticks, end);
      const off = tk && (tk.netGex >= 0 || (tk.flip != null && tk.spot.spx >= tk.flip));
      if (hit || off) {
        legs.push({ qty: restQty, exitT: end, exitPrice: Math.max(0, b.close - T.slippage), why: hit ? "llegó al objetivo" : "se apagó la gamma negativa" });
        restQty = 0;
        if (!open1) break;
      }
    }
  }
  // lo que quede: se cierra a las 15:55 con el último precio (o, si no hay vela, vale lo intrínseco)
  const left = (open1 ? 1 : 0) + restQty;
  if (left > 0) {
    const lb = barEndingBy(pick.bars, flatT);
    const px = lb && lb.time >= eb.time ? Math.max(0, lb.close - T.slippage) : intrinsic;
    legs.push({ qty: left, exitT: flatT, exitPrice: px, why: "15:55" });
  }
  const pnlUsd = legs.reduce((a, l) => a + (l.exitPrice - entry) * l.qty * 100, 0);
  return {
    ...sig, date, type, strike: pick.strike, entryT: eb.time, entry, maxPrice: maxP, maxMult: maxP / entry, legs, pnlUsd,
    holdUsd: (intrinsic - entry) * T.contracts * 100,
  };
}

/** Día completo: señales → operaciones (una a la vez, una por dirección, máx. maxPerDay). */
export function gnDay(date: string, open: number, ticks: GnTick[], spx: SpxBar[], contracts: Contract[], T: GnTuning = GN_TUNING): { signals: GnSignal[]; trades: GnTrade[] } {
  const signals = gnSignals(open, ticks, spx, contracts, T);
  const trades: GnTrade[] = [];
  let busyUntil = 0;
  const used = new Set<Dir>();
  for (const sig of signals) {
    if (trades.length >= T.maxPerDay) break;
    if (sig.t < busyUntil || used.has(sig.dir)) continue;
    const tr = simulate(date, open, sig, ticks, spx, contracts, T);
    if (!tr) continue;
    trades.push(tr);
    used.add(sig.dir);
    busyUntil = Math.max(...tr.legs.map((l) => l.exitT));
  }
  return { signals, trades };
}
