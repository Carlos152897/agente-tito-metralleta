// GET /api/compras-grandes/recientes — compras direccionales grandes de los últimos minutos en todo el mercado,
// operación por operación, para los avisos en pantalla de VisionFutura. Mismos filtros que la tabla.
// `en` (ISO) = como si fuera esa hora: sirve para probar con el mercado cerrado.

import { comprasRecientes, minimoDe, type OperacionReciente } from "@/lib/comprasGrandes";
import { isMarketOpen } from "@/lib/marketHours";
import { fetchFlow, fetchMarketFlow } from "@/lib/marketsnack";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** MarketSnack publica con ~30 s de retraso: se miran 3 minutos y la pantalla descarta lo ya avisado. */
const VENTANA_MS = 180_000;
const CACHE_MS = 8_000;
const INDICES = ["SPX", "NDX", "RUT", "XSP", "VIX"];

export interface ComprasRecientesResponse { abierto: boolean; ops: OperacionReciente[]; ahora: number }

let cache: { at: number; p: Promise<ComprasRecientesResponse> } | null = null;

async function leer(now: Date): Promise<ComprasRecientesResponse> {
  const base = { period: "1d", maxPages: 20, tsGte: new Date(now.getTime() - VENTANA_MS).toISOString(), tsLte: now.toISOString() };
  const rs = await Promise.all([
    fetchMarketFlow({ ...base, minSize: minimoDe("") }),
    ...INDICES.map((i) => fetchFlow(i, { ...base, minSize: minimoDe(i) })),
  ]);
  return { abierto: true, ops: comprasRecientes(rs.flatMap((r) => r.trades), now), ahora: now.getTime() };
}

export async function GET(req: Request) {
  const en = new URL(req.url).searchParams.get("en");
  const now = en ? new Date(en) : new Date();
  if (Number.isNaN(now.getTime())) return Response.json({ error: "Hora inválida" }, { status: 400 });
  // Hasta 16:16 NY: SPX, SPY y QQQ siguen operando hasta las 16:15.
  const abierto = isMarketOpen(now) || isMarketOpen(new Date(now.getTime() - 16 * 60_000));
  if (!en && !abierto) return Response.json({ abierto: false, ops: [], ahora: now.getTime() } satisfies ComprasRecientesResponse);
  try {
    if (en) return Response.json(await leer(now));
    if (!cache || Date.now() - cache.at > CACHE_MS) {
      const c = { at: Date.now(), p: leer(now) };
      cache = c;
      c.p.catch(() => { if (cache === c) cache = null; });
    }
    return Response.json(await cache.p);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
