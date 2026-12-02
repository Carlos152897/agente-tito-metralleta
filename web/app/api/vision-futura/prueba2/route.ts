// GET /api/vision-futura/prueba2?inst=SPX&w=5|15|30|60|1D[&u=delta][&exp=…][&date=YYYY-MM-DD&at=ms]
// Vista "Prueba 2": misma respuesta que /api/vision-futura/prueba (la escalera la pinta igual: velas,
// Magneto, pisos/techos, imanes), pero barras y agresor con las reglas de lib/visionFuturaPrueba2.ts
// (agresor estricto ask/bid, contratos netos sueltos). Usa el MISMO colector de MarketSnack que Prueba.

import { NextResponse } from "next/server";
import { instrumentOf, pruebaSupported } from "@/lib/visionFuturaInstruments";
import { loadPruebaFeed, loadSavedPruebaFeed, PRUEBA_DATA_TUNING } from "@/lib/visionFuturaPruebaData";
import {
  cumulativeBounds, hasAggressor, PRUEBA_WINDOWS, windowBounds, type PruebaResponse, type PruebaUnit, type StructureKind,
} from "@/lib/visionFuturaPrueba";
import { agresorPrueba2, ladoEstricto, netContratos2, posicionPrueba2 } from "@/lib/visionFuturaPrueba2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ceros = (): Record<StructureKind, number> => ({ suelta: 0, credit_put: 0, credit_call: 0, iron_condor: 0, debit_call: 0, debit_put: 0 });

export async function GET(req: Request) {
  const url = new URL(req.url);
  const inst = (url.searchParams.get("inst") ?? "SPX").toUpperCase();
  if (!pruebaSupported(inst)) return NextResponse.json({ error: "Prueba 2 no está disponible en modo noche (MarketSnack no trae las opciones de CME)." }, { status: 400 });
  const msSym = instrumentOf(inst).msTicker;
  const expQ = url.searchParams.get("exp");
  const exp = expQ && /^\d{4}-\d{2}-\d{2}$/.test(expQ) ? expQ : null;
  const wRaw = url.searchParams.get("w") ?? "15";
  const w = PRUEBA_WINDOWS.find((x) => String(x) === wRaw) ?? 15;
  try {
    const rDate = url.searchParams.get("date");
    const rAt = Number(url.searchParams.get("at"));
    let feed;
    if (rDate && /^\d{4}-\d{2}-\d{2}$/.test(rDate) && rAt > 0) {
      const saved = loadSavedPruebaFeed(msSym, rDate, inst !== "SPX" && exp && exp >= rDate ? exp : rDate);
      if (!saved) return NextResponse.json({ error: `No hay flujo trade por trade guardado del ${rDate} (solo existe de los días en que la vista Prueba corrió).` }, { status: 404 });
      const asOf = Math.max(saved.open, Math.min(saved.close, rAt));
      feed = { ...saved, asOf, trades: saved.trades.filter((t) => t.t <= asOf) };
      feed.lastTradeT = feed.trades.at(-1)?.t ?? null;
    } else {
      // SPX: su 0DTE del día, igual que Prueba.
      feed = await loadPruebaFeed(msSym, Date.now(), inst === "SPX" ? null : exp);
    }
    const unit: PruebaUnit = url.searchParams.get("u") === "delta" ? "delta" : "contratos";
    const bounds = windowBounds(w, feed.asOf, feed.open);
    const pb = cumulativeBounds(w, feed.asOf, feed.open);
    const cur = posicionPrueba2(feed.trades, pb.cur[0], pb.cur[1], unit);
    const prev = posicionPrueba2(feed.trades, pb.prev[0], pb.prev[1], unit);
    // Agresor: si la ventana quedó vacía (MarketSnack atrasado), la última ventana con trades, con su hora.
    let agg = agresorPrueba2(feed.trades, bounds.cur, bounds.prev);
    let aggAsOf = feed.asOf;
    if (!hasAggressor(agg)) {
      for (let i = feed.trades.length - 1; i >= 0; i--) {
        const t = feed.trades[i];
        if (t.t > feed.asOf || !ladoEstricto(t.price, t.bid, t.ask)) continue;
        const b = windowBounds(w, t.t, feed.open);
        agg = agresorPrueba2(feed.trades, b.cur, b.prev);
        aggAsOf = t.t;
        break;
      }
    }
    const body: PruebaResponse = {
      inst, date: feed.date, window: w, unit, cumulative: true, asOf: feed.asOf,
      cur: [...cur.byStrike.values()], prev: [...prev.byStrike.values()],
      unclassified: cur.ignorados, classified: cur.contados,
      bySubagent: { ...ceros(), suelta: [...cur.byStrike.values()].reduce((s, p) => s + p.net, 0) },
      prevBySubagent: { ...ceros(), suelta: [...prev.byStrike.values()].reduce((s, p) => s + p.net, 0) },
      structures: { ...ceros(), suelta: cur.contados },
      agg, aggAsOf, sides5m: netContratos2(feed.trades, feed.asOf, 5 * 60_000),
      bounds, coveredFrom: feed.coveredFrom, segmentsDone: feed.segmentsDone, segmentsTotal: feed.segmentsTotal,
      tradesTotal: feed.trades.length, lastTradeT: feed.lastTradeT, minPremium: PRUEBA_DATA_TUNING.minPremium,
      cookieExpired: feed.cookieExpired, error: feed.error,
    };
    return NextResponse.json(body);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const cookieExpired = msg.includes("Cookie de MarketSnack expirada");
    return NextResponse.json({ error: msg, cookieExpired }, { status: cookieExpired ? 401 : 500 });
  }
}
