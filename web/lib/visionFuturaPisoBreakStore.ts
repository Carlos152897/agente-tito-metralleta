// Guardado de "Ruptura de piso simple" (motor puro en lib/visionFuturaPisoBreak.ts). Solo servidor.
// Un archivo por día en data/vision-futura/piso/{inst}-{fecha}.json (gitignored): incluye las señales que
// esperan su minuto, así nada se pierde si el servidor reinicia. Al cierre el día queda archivado (archived).
// Corre dentro de runVisionFuturaCycle: con la pestaña abierta y con la vigilancia de fondo (poll.ts).

import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "fs";
import { join } from "path";
import { emptyPisoState, nyMinute, pisoLevelsFrom, pisoSummary, stepPisoBreak, type PisoState, type PisoSummary, type PisoTrade, type PisoWatch } from "./visionFuturaPisoBreak";
import { liveSessionBars } from "./visionFuturaRetestStore";
import type { VisionFuturaPayload } from "./visionFuturaData";

const DIR = join(process.cwd(), "data", "vision-futura", "piso");
const fileOf = (inst: string, date: string) => join(DIR, `${inst}-${date}.json`);

export interface PisoBreakView {
  date: string;
  regime: "positivo" | "negativo" | null;
  watch: PisoWatch[];
  trades: PisoTrade[];
  summary: PisoSummary;
  /** De dónde salieron las velas de 1 min (null = sin velas: stop con cada lectura). */
  barsSource: string | null;
  archived: boolean;
}

function load(inst: string, date: string): PisoState {
  const f = fileOf(inst, date);
  if (!existsSync(f)) return emptyPisoState(date);
  for (let i = 0; i < 5; i++) {
    try {
      const s = JSON.parse(readFileSync(f, "utf8")) as PisoState;
      if (s.date === date) return { ...emptyPisoState(date), ...s };
      return emptyPisoState(date);
    } catch {
      const until = Date.now() + 40;
      while (Date.now() < until) { /* otro proceso está escribiendo */ }
    }
  }
  // Nunca empezar vacío encima de un archivo bueno.
  throw new Error("no se pudo leer el estado de Ruptura de piso");
}

function save(inst: string, s: PisoState) {
  try {
    mkdirSync(DIR, { recursive: true });
    const f = fileOf(inst, s.date);
    const tmp = `${f}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(s), "utf8");
    try { renameSync(tmp, f); } catch {
      writeFileSync(f, JSON.stringify(s), "utf8");
      try { unlinkSync(tmp); } catch { /* ya no está */ }
    }
  } catch { /* sin disco: solo se pierde la memoria entre refrescos */ }
}

/** Solo SPX de día (el /MES sigue al S&P). Nunca lanza: si algo falla devuelve null y el resto del ciclo sigue. */
export async function runPisoBreak(payload: VisionFuturaPayload, now: Date, date: string): Promise<PisoBreakView | null> {
  if (payload.instrument !== "SPX") return null;
  try {
    const t = now.getTime();
    const prev = load("SPX", date);
    const nyMin = nyMinute(t);
    const hasOpen = prev.trades.some((x) => x.status === "esperando" || x.status === "abierta");
    // Después del cierre solo se trabaja si quedó algo abierto o falta archivar.
    if (!payload.marketOpen && prev.archived && !hasOpen) {
      return view(prev, payload, [], null);
    }
    let bars: { time: number; high: number; low: number; close: number }[] = [];
    let source: string | null = null;
    if (payload.marketOpen || hasOpen) {
      const got = await liveSessionBars("SPX", date, t);
      bars = got.bars;
      source = got.source;
    }
    const { state, watch } = stepPisoBreak(prev, {
      now: t,
      spot: payload.spot.spx,
      esBasis: payload.conversion.esBasis,
      regime: payload.regime,
      levels: pisoLevelsFrom(payload.keyLevels, payload.dealerLevels),
      bars,
      marketOpen: payload.marketOpen,
    });
    if (!payload.marketOpen && nyMin >= 16 * 60 && !state.trades.some((x) => x.status === "esperando" || x.status === "abierta")) {
      state.archived = true;
    }
    save("SPX", state);
    return view(state, payload, watch, source);
  } catch {
    return null;
  }
}

function view(s: PisoState, payload: VisionFuturaPayload, watch: PisoWatch[], barsSource: string | null): PisoBreakView {
  return { date: s.date, regime: payload.regime, watch, trades: s.trades, summary: pisoSummary(s.trades), barsSource, archived: !!s.archived };
}
