// GET /api/compras-grandes?ticker=NVDA&dias=1|5 — compras direccionales grandes en una sola operación (más de
// 2,000 contratos; índices 200 o más), por strike (índices 0-1 DTE; ETFs y acciones semanales). Sin ticker = todo el mercado (solo la última sesión).
// Cálculo puro en lib/comprasGrandes.ts. Respaldo: si MarketSnack falla se devuelve la última lectura buena
// (data/compras-grandes/), con su hora y el motivo.

import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { comprasGrandes, minimoDe, sesiones, type ComprasGrandes } from "@/lib/comprasGrandes";
import type { RawTrade } from "@/lib/flow";
import { fetchFlow, fetchMarketFlow } from "@/lib/marketsnack";
import { marketDateStr } from "@/lib/occ";
import { isEquityTicker } from "@/lib/visionFuturaInstruments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DIR = join(process.cwd(), "data", "compras-grandes");
const CACHE_MS = 20_000;
const TIMEOUT_MS = 40_000;
const MAX_PAGES = 100;
/** Con todo el mercado se piden aparte, por su mínimo más bajo. */
const INDICES_MERCADO = ["SPX", "NDX", "RUT", "XSP", "VIX"];

export interface ComprasGrandesResponse extends ComprasGrandes {
  ticker: string | null;
  /** Sesiones incluidas (NY), de la más nueva a la más vieja. */
  sesiones: string[];
  /** true = había más páginas: faltan las operaciones más viejas. */
  truncado: boolean;
  actualizado: string;
  /** Motivo por el que se muestra una lectura guardada (null = en vivo). */
  respaldo: string | null;
}

const cache = new Map<string, { at: number; p: Promise<ComprasGrandesResponse> }>();

async function leer(ticker: string | null, dias: number): Promise<ComprasGrandesResponse> {
  const now = new Date();
  // MarketSnack ignora `period` cuando se filtra por tamaño (devuelve meses): se acota por fecha. El margen
  // cubre fines de semana y feriados para tener siempre la última sesión.
  const atras = dias > 1 ? 9 : 4;
  const hoy = marketDateStr(now);
  const pedir = async (dateGte: string, dateLte?: string) => {
    const opts = (activo: string) => ({ period: "5d", minSize: minimoDe(activo), maxPages: MAX_PAGES, dateGte, dateLte });
    if (ticker) return fetchFlow(ticker, opts(ticker));
    const rs = await Promise.all([fetchMarketFlow(opts("")), ...INDICES_MERCADO.map((i) => fetchFlow(i, opts(i)))]);
    return { trades: rs.flatMap((x) => x.trades), truncated: rs.some((x) => x.truncated) };
  };
  let r: { trades: RawTrade[]; truncated: boolean };
  if (dias > 1) {
    // Un pedido por día hábil, a la vez: de corrido, SPX tardaba ~40 s.
    const fechas = Array.from({ length: atras }, (_, i) => new Date(Date.parse(`${hoy}T12:00:00Z`) - i * 86_400_000))
      .filter((d) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6).map((d) => d.toISOString().slice(0, 10));
    const rs = await Promise.all(fechas.map((f) => pedir(f, f)));
    r = { trades: rs.flatMap((x) => x.trades), truncated: rs.some((x) => x.truncated) };
  } else r = await pedir(hoy);
  if (dias === 1 && r.trades.length === 0) r = await pedir(marketDateStr(new Date(now.getTime() - atras * 86_400_000)));
  const ses = sesiones(r.trades).slice(0, dias);
  const dentro = new Set(ses);
  const trades = r.trades.filter((t) => dentro.has(marketDateStr(new Date(t.timestamp))));
  return { ...comprasGrandes(trades, now), ticker, sesiones: ses, truncado: r.truncated, actualizado: now.toISOString(), respaldo: null };
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const pedido = (q.get("ticker") ?? "").trim().toUpperCase();
  if (pedido && !isEquityTicker(pedido)) return Response.json({ error: "Ticker inválido" }, { status: 400 });
  // En VisionFutura el Nasdaq se llama NQ; sus opciones en MarketSnack son NDX.
  const ticker = pedido === "NQ" ? "NDX" : pedido || null;
  const dias = ticker && q.get("dias") === "5" ? 5 : 1;
  const key = `${ticker ?? "_MERCADO"}-${dias}`;
  const file = join(DIR, `${key}.json`);

  let c = cache.get(key);
  if (!c || Date.now() - c.at > CACHE_MS) {
    c = { at: Date.now(), p: leer(ticker, dias) };
    cache.set(key, c);
    c.p.then((d) => {
      try { mkdirSync(DIR, { recursive: true }); writeFileSync(file, JSON.stringify(d)); } catch { /* disco: se reintenta en la próxima lectura */ }
    }).catch(() => cache.delete(key));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const tope = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("MarketSnack no respondió a tiempo")), TIMEOUT_MS); });
    return Response.json(await Promise.race([c.p, tope]));
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e);
    try {
      return Response.json({ ...(JSON.parse(readFileSync(file, "utf8")) as ComprasGrandesResponse), respaldo: motivo });
    } catch {
      return Response.json({ error: motivo }, { status: 502 });
    }
  } finally {
    clearTimeout(timer);
  }
}
