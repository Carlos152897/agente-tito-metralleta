// "Ruptura de piso simple" — alerta de day trading en CORTO del /MES (reglas vigentes desde el 8-dic-2026,
// prompt `Downloads/VisionFutura - Prompt Ruptura de piso (8 dic).md`). Solo avisa: no manda órdenes.
// Va separada de las alertas de scalp (no las reemplaza ni las cierra).
//
// Motor PURO: recibe el estado del día + la lectura de ahora y devuelve el estado nuevo. El guardado vive
// aparte (lib/visionFuturaPisoBreakStore.ts).
//
// Señal (las tres): venía de arriba (algún precio > piso en los últimos 15 min) · lo rompió y se sostiene
// abajo (≥ 2 pts abajo, ≤ 8 pts abajo, ≥ 1 min seguido abajo) · gamma NEGATIVA.
// Entrada: 1 min después de la señal, al precio de ese momento. Una por piso cada 20 min. Nada nuevo
// después de las 15:30 NY. Salida: stop +12 por CIERRE de vela de 1 min (sale al cierre), objetivo −20
// por TOQUE (límite), misma vela = objetivo; lo abierto sale a las 15:59.

export const PISO_TUNING = {
  /** Pisos a esta distancia del precio o menos. */
  maxDistPts: 40,
  /** "Venía de arriba": algún precio arriba del piso en esta ventana. */
  lookbackMs: 15 * 60_000,
  /** Abajo del piso por lo menos esto… */
  breakPts: 2,
  /** …y no más que esto (no perseguir una caída que ya pasó). */
  maxBelowPts: 8,
  /** Tiempo seguido abajo del piso. */
  holdMs: 60_000,
  /** Se entra este tiempo después de la señal. */
  entryDelayMs: 60_000,
  /** Una entrada por piso cada… */
  cooldownMs: 20 * 60_000,
  /** Sin señales nuevas desde esta hora NY (min desde medianoche). */
  lastSignalMin: 15 * 60 + 30,
  /** Lo abierto sale a esta hora NY. */
  closeMin: 15 * 60 + 59,
  stopPts: 12,
  targetPts: 20,
  /** /MES: $ por punto, comisión ida y vuelta, deslizamiento por lado. */
  usdPerPt: 5,
  commission: 1.5,
  slipPts: 0.25,
  /** Muestras de precio que se guardan (un poco más que la ventana de 15 min). */
  keepMs: 20 * 60_000,
} as const;

export interface PisoLevel {
  spx: number;
  /** De dónde sale: "Piso (Put Wall)", "Dealers: piso"… */
  fuentes: string[];
}

export interface PisoSample { t: number; v: number }

/** Vela de 1 min (time = inicio, en segundos). */
export interface PisoBar { time: number; high: number; low: number; close: number }

export type PisoStatus = "esperando" | "abierta" | "objetivo" | "stop" | "cierre" | "cancelada";

export interface PisoTrade {
  /** `${piso}@${minuto de la señal}` — estable aunque dos procesos lo calculen. */
  id: string;
  piso: number;
  fuentes: string[];
  signalAt: number;
  /** Última vez que se vio la señal del mismo piso (dentro de los 20 min no hay otra entrada). */
  lastSeenAt: number;
  signalPrice: number;
  /** Hora programada de la entrada (señal + 1 min). */
  entryAt: number;
  entry: number | null;
  /** /ES − SPX al entrar (/MES = SPX + base). */
  esBasis: number | null;
  stop: number | null;
  target: number | null;
  status: PisoStatus;
  exit: number | null;
  exitAt: number | null;
  points: number | null;
  usd: number | null;
  /** Hasta dónde (ms, fin de vela) ya se revisaron las velas. */
  checkedTo?: number;
  /** Motivo si se canceló (mercado cerrado antes de entrar). */
  note?: string;
}

export interface PisoState {
  date: string;
  prices: PisoSample[];
  trades: PisoTrade[];
  /** Día archivado al cierre. */
  archived?: boolean;
}

export interface PisoWatch {
  piso: number;
  fuentes: string[];
  /** Puntos del precio al piso (positivo = el precio está arriba). */
  dist: number;
  fromAbove: boolean;
  holdsBelow: boolean;
  /** Segundos seguidos abajo del piso (null = está arriba). */
  belowSec: number | null;
  /** Detalle de "se sostiene abajo" cuando falla. */
  why: string;
}

export interface PisoInput {
  now: number;
  spot: number;
  esBasis: number | null;
  regime: "positivo" | "negativo" | null;
  levels: PisoLevel[];
  /** Velas de 1 min del día (pueden incluir la que se está formando: se ignora). */
  bars: PisoBar[];
  marketOpen: boolean;
}

export interface PisoStepResult {
  state: PisoState;
  /** Los 3 pisos más cerca de dar señal. */
  watch: PisoWatch[];
}

export const emptyPisoState = (date: string): PisoState => ({ date, prices: [], trades: [] });

/** Minuto del día en Nueva York. */
export function nyMinute(ms: number): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(ms));
  const h = Number(p.find((x) => x.type === "hour")?.value ?? 0) % 24;
  const m = Number(p.find((x) => x.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** $ por 1 /MES: `(puntos − 0.25 − (gano ? 0 : 0.25)) × 5 − 1.50`, puntos = entrada − salida. */
export function pisoUsd(points: number, won: boolean): number {
  const T = PISO_TUNING;
  return r2((points - T.slipPts - (won ? 0 : T.slipPts)) * T.usdPerPt - T.commission);
}

function closeTrade(tr: PisoTrade, status: "objetivo" | "stop" | "cierre", exit: number, at: number): PisoTrade {
  const points = r2(tr.entry! - exit);
  return { ...tr, status, exit: r2(exit), exitAt: at, points, usd: pisoUsd(points, status === "objetivo") };
}

/** Une niveles repetidos (mismo strike de varias fuentes). */
export function mergeLevels(levels: PisoLevel[]): PisoLevel[] {
  const by = new Map<number, Set<string>>();
  for (const l of levels) {
    if (!Number.isFinite(l.spx)) continue;
    const s = by.get(l.spx) ?? new Set<string>();
    for (const f of l.fuentes) s.add(f);
    by.set(l.spx, s);
  }
  return [...by.entries()].map(([spx, f]) => ({ spx, fuentes: [...f] }));
}

/** Precio en (o justo después de) `at` según las muestras + cierres de vela; null si no hay. */
function priceAtOrAfter(history: PisoSample[], at: number): number | null {
  return history.find((s) => s.t >= at)?.v ?? null;
}

/** Revisa una entrada abierta con las velas completas que siguen; si no hay velas, con la lectura de ahora. */
function stepOpen(tr: PisoTrade, bars: PisoBar[], now: number, spot: number, useBars: boolean): PisoTrade {
  if (tr.status !== "abierta" || tr.entry == null || tr.stop == null || tr.target == null) return tr;
  const T = PISO_TUNING;
  let cur = tr;
  if (useBars) {
    const entryMinute = Math.floor(tr.entryAt / 60_000) * 60_000;
    for (const b of bars) {
      const start = b.time * 1000;
      const end = start + 60_000;
      if (end > now) break; // la vela que se forma no cuenta
      if (start < entryMinute || end <= (cur.checkedTo ?? 0)) continue;
      if (nyMinute(start) >= T.closeMin) break; // desde las 15:59 manda la salida del cierre
      // En la vela de la entrada solo cuenta el cierre (el mínimo pudo ser antes de entrar).
      const inEntryBar = start === entryMinute;
      if (!inEntryBar && b.low <= cur.target!) return closeTrade(cur, "objetivo", cur.target!, end);
      if (b.close >= cur.stop!) return closeTrade(cur, "stop", b.close, end);
      cur = { ...cur, checkedTo: end };
    }
    return cur;
  }
  // Sin velas: el stop se revisa con el precio de cada lectura.
  if (spot <= cur.target!) return closeTrade(cur, "objetivo", cur.target!, now);
  if (spot >= cur.stop!) return closeTrade(cur, "stop", spot, now);
  return cur;
}

export function stepPisoBreak(prev: PisoState, input: PisoInput): PisoStepResult {
  const T = PISO_TUNING;
  const { now, spot } = input;
  const nyMin = nyMinute(now);
  const state: PisoState = { ...prev, prices: [...prev.prices], trades: prev.trades.map((x) => ({ ...x })) };

  // Velas completas (para "venía de arriba" tras un reinicio y para las salidas).
  const doneBars = input.bars.filter((b) => b.time * 1000 + 60_000 <= now).sort((a, b) => a.time - b.time);

  if (input.marketOpen && Number.isFinite(spot)) {
    const last = state.prices.at(-1);
    if (!last || now > last.t) state.prices.push({ t: now, v: spot });
    state.prices = state.prices.filter((s) => s.t >= now - T.keepMs);
  }
  // Historia de precio: cierres de vela (al final del minuto) + lecturas propias.
  const history: PisoSample[] = [
    ...doneBars.filter((b) => b.time * 1000 + 60_000 >= now - T.keepMs).map((b) => ({ t: b.time * 1000 + 59_999, v: b.close })),
    ...state.prices,
  ].sort((a, b) => a.t - b.t);

  // ── 1. Entradas que esperan su minuto ──
  for (let i = 0; i < state.trades.length; i++) {
    const tr = state.trades[i];
    if (tr.status !== "esperando" || now < tr.entryAt) continue;
    if (!input.marketOpen || nyMinute(tr.entryAt) >= T.closeMin) {
      state.trades[i] = { ...tr, status: "cancelada", note: "mercado cerrado antes del minuto de espera" };
      continue;
    }
    // Precio de ese momento: la lectura de ahora si llega a tiempo; si el ciclo se atrasó, la primera después de la hora.
    const entry = now - tr.entryAt <= 90_000 ? spot : priceAtOrAfter(history, tr.entryAt) ?? spot;
    state.trades[i] = {
      ...tr, entry: r2(entry), esBasis: input.esBasis, stop: r2(entry + T.stopPts), target: r2(entry - T.targetPts),
      status: "abierta", checkedTo: Math.floor(tr.entryAt / 60_000) * 60_000,
    };
  }

  // ── 2. Abiertas: stop por cierre de vela / objetivo por toque; 15:59 cierre ──
  // Si las velas se atrasan más de 3 min, el stop se revisa con las lecturas.
  const lastBar = doneBars.at(-1);
  const useBars = !!lastBar && lastBar.time * 1000 + 60_000 >= now - 3 * 60_000;
  for (let i = 0; i < state.trades.length; i++) {
    let tr = state.trades[i];
    if (tr.status !== "abierta") continue;
    tr = stepOpen(tr, doneBars, now, spot, useBars);
    if (tr.status === "abierta" && (nyMin >= T.closeMin || (!input.marketOpen && nyMin >= 16 * 60))) {
      const closeMs = now - ((nyMin - T.closeMin) * 60_000);
      const px = nyMin === T.closeMin || !useBars ? spot : priceAtOrAfter(history, closeMs) ?? spot;
      tr = closeTrade(tr, "cierre", px, nyMin === T.closeMin ? now : closeMs);
    }
    state.trades[i] = tr;
  }

  // ── 3. Señal ──
  const levels = mergeLevels(input.levels).filter((l) => Math.abs(spot - l.spx) <= T.maxDistPts);
  const recent = history.filter((s) => s.t >= now - T.lookbackMs && s.t < now);
  const watch: (PisoWatch & { fires: boolean; score: number })[] = levels.map((l) => {
    const dist = r2(spot - l.spx);
    const fromAbove = recent.some((s) => s.v > l.spx);
    // Seguido abajo desde la primera lectura después de la última que estuvo en el piso o arriba.
    const lastAbove = [...history].reverse().find((s) => s.v >= l.spx);
    const firstBelow = history.find((s) => s.v < l.spx && (!lastAbove || s.t > lastAbove.t));
    const belowSec = spot < l.spx && firstBelow ? Math.round((now - firstBelow.t) / 1000) : null;
    const below = l.spx - spot;
    const deep = below >= T.breakPts;
    const notFar = below <= T.maxBelowPts;
    const held = belowSec != null && belowSec * 1000 >= T.holdMs;
    const holdsBelow = deep && notFar && held;
    const why = spot >= l.spx ? "está arriba del piso"
      : !deep ? `solo ${r2(below)} pts abajo (pide ≥ ${T.breakPts})`
      : !notFar ? `${r2(below)} pts abajo (más de ${T.maxBelowPts}: ya pasó)`
      : !held ? `lleva ${belowSec ?? 0} s abajo (pide 60 s)` : "se sostiene abajo";
    const score = (fromAbove ? 1 : 0) + (holdsBelow ? 1 : 0);
    return { piso: l.spx, fuentes: l.fuentes, dist, fromAbove, holdsBelow, belowSec, why, fires: fromAbove && holdsBelow, score };
  });

  const canSignal = input.marketOpen && input.regime === "negativo" && nyMin >= 9 * 60 + 30 && nyMin < T.lastSignalMin;
  const firing = watch.filter((w) => w.fires).sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist));
  if (canSignal && firing.length > 0) {
    // Dos pisos vecinos rotos a la vez = una sola entrada: la del más cercano al precio.
    const w = firing[0];
    const lastSame = [...state.trades].reverse().find((x) => x.piso === w.piso && x.status !== "cancelada");
    if (lastSame && now - lastSame.signalAt < T.cooldownMs) {
      const idx = state.trades.indexOf(lastSame);
      state.trades[idx] = { ...lastSame, lastSeenAt: now };
    } else {
      state.trades.push({
        id: `${w.piso}@${Math.floor(now / 60_000)}`, piso: w.piso, fuentes: w.fuentes,
        signalAt: now, lastSeenAt: now, signalPrice: r2(spot), entryAt: now + T.entryDelayMs,
        entry: null, esBasis: null, stop: null, target: null, status: "esperando",
        exit: null, exitAt: null, points: null, usd: null,
      });
    }
  }

  const top = watch
    .sort((a, b) => b.score - a.score || Math.abs(a.dist) - Math.abs(b.dist))
    .slice(0, 3)
    .map(({ fires: _f, score: _s, ...rest }) => rest);
  return { state, watch: top };
}

export interface PisoSummary { entradas: number; ganadas: number; perdidas: number; usdCerrado: number }

export function pisoSummary(trades: PisoTrade[]): PisoSummary {
  const done = trades.filter((t) => t.usd != null);
  return {
    entradas: trades.filter((t) => t.entry != null).length,
    ganadas: done.filter((t) => (t.usd ?? 0) > 0).length,
    perdidas: done.filter((t) => (t.usd ?? 0) <= 0).length,
    usdCerrado: r2(done.reduce((a, t) => a + (t.usd ?? 0), 0)),
  };
}

/** Niveles "piso" de la pantalla: niveles clave tipo piso + dealers con rol piso. */
export function pisoLevelsFrom(keyLevels: { kind: string; label: string; spx: number }[], dealerLevels: { role: string; spx: number }[]): PisoLevel[] {
  return mergeLevels([
    ...keyLevels.filter((k) => k.kind === "piso").map((k) => ({ spx: k.spx, fuentes: [k.label] })),
    ...dealerLevels.filter((d) => d.role === "piso").map((d) => ({ spx: d.spx, fuentes: ["Dealers: piso"] })),
  ]);
}
