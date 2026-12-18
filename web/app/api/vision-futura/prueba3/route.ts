// GET /api/vision-futura/prueba3?inst=SPX&w=…[&min=50000&ctos=0&ap=1&sp=1][&date=YYYY-MM-DD&at=ms]
// Vista "Prueba 3" (Carlos, 9-dic-2026: "solo las posiciones de los market makers… ver en dónde va en realidad
// el dinero"): la MISMA respuesta y reglas que /prueba2, pero el flujo pasa antes por los filtros de
// lib/visionFuturaPrueba3.ts (prima mínima, contratos mínimos, solo aperturas, sin spreads). Agrega
// `prueba3` = filtros, conteo de lo que se quitó y la posición de los market makers por strike.

import { NextResponse } from "next/server";
import { instrumentOf, pruebaSupported } from "@/lib/visionFuturaInstruments";
import { loadPruebaFeed, loadSavedPruebaFeed, PRUEBA_DATA_TUNING } from "@/lib/visionFuturaPruebaData";
import {
  cumulativeBounds, hasAggressor, PRUEBA_WINDOWS, windowBounds, type PruebaResponse, type PruebaUnit, type StructureKind,
} from "@/lib/visionFuturaPrueba";
import { agresorPrueba2, ladoEstricto, netContratos2, posicionPrueba2 } from "@/lib/visionFuturaPrueba2";
import { filtrarPrueba3ConRespaldo, filtrosDeUrl, minutosPrueba3, posicionesMM } from "@/lib/visionFuturaPrueba3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ceros = (): Record<StructureKind, number> => ({ suelta: 0, credit_put: 0, credit_call: 0, iron_condor: 0, debit_call: 0, debit_put: 0 });

export async function GET(req: Request) {
  const url = new URL(req.url);
  const inst = (url.searchParams.get("inst") ?? "SPX").toUpperCase();
  if (!pruebaSupported(inst)) return NextResponse.json({ error: "Visión Ballenas no está disponible en modo noche (MarketSnack no trae las opciones de CME)." }, { status: 400 });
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
    // Prueba 3: fuera el ruido antes de todo lo demás.
    const filtros = filtrosDeUrl(url.searchParams);
    const spot = feed.trades.at(-1)?.spot ?? 0; // del flujo completo (el filtrado puede venir de hace rato)
    // Respaldo: si casi no queda nada (al abrir), baja el umbral solo y lo avisa (usados/respaldo).
    const filtrado = filtrarPrueba3ConRespaldo(feed.trades, filtros);
    feed = { ...feed, trades: filtrado.trades };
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
      // Prueba 3: con solo dinero grande, 5 min casi siempre viene vacío → lado del Imán GEX × lado en 15 min.
      agg, aggAsOf, sides5m: netContratos2(feed.trades, feed.asOf, 15 * 60_000),
      bounds, coveredFrom: feed.coveredFrom, segmentsDone: feed.segmentsDone, segmentsTotal: feed.segmentsTotal,
      tradesTotal: feed.trades.length, lastTradeT: feed.lastTradeT, minPremium: PRUEBA_DATA_TUNING.minPremium,
      cookieExpired: feed.cookieExpired, error: feed.error,
    };
    return NextResponse.json({
      ...body,
      minPremium: filtros.minPremium,
      prueba3: { filtros, usados: filtrado.usados, respaldo: filtrado.respaldo, conteo: filtrado.conteo, sidesDia: netContratos2(feed.trades, feed.asOf, 24 * 3_600_000), minutos: minutosPrueba3(feed.trades), mm: spot > 0 ? posicionesMM([...cur.byStrike.values()], spot) : [], spot },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const cookieExpired = msg.includes("Cookie de MarketSnack expirada");
    return NextResponse.json({ error: msg, cookieExpired }, { status: cookieExpired ? 401 : 500 });
  }
}
