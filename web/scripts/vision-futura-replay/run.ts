// Guardado diario automático de VisionFutura (Carlos, 23-oct-2026: "instala la tarea programada
// que arme las repeticiones de SPX, NQ y TSLA cada día hábil después del cierre").
//
// Hace lo mismo que abrir "⏪ Repetir sesión" en la app para cada instrumento: arma la repetición
// del día con MarketSnack (que solo guarda el flujo por contrato del último día — si no se arma
// antes de la apertura siguiente, ese día se pierde), y como la sesión ya cerró guarda su
// backtest (entradas, spreads, lottos, señal del dinero, comparación de stops) y, para SPX, la
// regla de la amiga. NO necesita el servidor de la app: importa los mismos módulos que la ruta
// /api/vision-futura/replay. Idempotente: si la repetición ya estaba armada, la reusa.
// También guarda el bloque "En vivo" (lib/visionFuturaLiveStore.ts): las alertas que salieron de
// verdad ese día, calificadas con velas de 1 min.
//
// Uso (cwd = web): npx tsx scripts/vision-futura-replay/run.ts
// Log: data/vision-futura/replay-task.log

import { appendFileSync, mkdirSync, readFileSync } from "fs";
import { join } from "path";

const WEB_DIR = process.cwd();
try {
  for (const rawLine of readFileSync(join(WEB_DIR, ".env.local"), "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    process.env[key] = val;
  }
} catch { /* sin .env.local: la cookie de MarketSnack puede venir de data/ igual */ }

const LOG_DIR = join(WEB_DIR, "data", "vision-futura");
const LOG = join(LOG_DIR, "replay-task.log");
function log(msg: string) {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  try { mkdirSync(LOG_DIR, { recursive: true }); appendFileSync(LOG, line + "\n", "utf8"); } catch { /* sin disco */ }
}

async function main() {
  const { buildReplay } = await import("../../lib/visionFuturaReplay");
  const { simulateDay, spreadsForBacktest } = await import("../../lib/visionFuturaBacktest");
  const { saveBacktestDay } = await import("../../lib/visionFuturaBacktestStore");
  const { processAmigaDay } = await import("../../lib/amigaStore");
  const { gradePremarketDay } = await import("../../lib/visionFuturaPremarketData");
  const { attachLiveDay } = await import("../../lib/visionFuturaLiveStore");
  const { positionsFromTicks } = await import("../../lib/visionFuturaPositioning");
  const { instrumentOf, pruebaSupported } = await import("../../lib/visionFuturaInstruments");
  const { settleLottoWithRule } = await import("../../lib/visionFuturaLottos");
  const { attachHybridDay } = await import("../../lib/visionFuturaHybridStore");
  const { hybridSummary } = await import("../../lib/visionFuturaHybrid");

  const now = new Date();
  let fallas = 0;
  // Terminal de MarketSnack (presión una pata/spreads, prima por minuto, inusuales): foto FINAL del
  // día antes de que MarketSnack la borre. Solo existe el día de hoy → si la PC no corre esto, se pierde.
  {
    const { captureMsDay, loadMsDay } = await import("../../lib/visionFuturaMsStore");
    const { nearestExpirationFrom } = await import("../../lib/visionFuturaData");
    const { fetchAssetPrice } = await import("../../lib/marketsnack");
    const { marketDateStr } = await import("../../lib/occ");
    const today = marketDateStr(now);
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
    if (dow >= 1 && dow <= 5) {
      for (const inst of ["SPX", "SPY", "NQ", "QQQ"]) { // TSLA fuera (14-dic)
        try {
          const cfg = instrumentOf(inst);
          const exp = loadMsDay(inst, today)?.expiration ?? (await nearestExpirationFrom(inst, today));
          const spot = await fetchAssetPrice(cfg.msTicker).catch(() => null);
          if (!exp || !spot) { log(`${inst} ${today}: MarketSnack terminal — sin vencimiento o sin precio, no se guardó.`); continue; }
          const d = await captureMsDay({ inst, msTicker: cfg.msTicker, expiration: exp, spot, now, force: true });
          log(d
            ? `${inst} ${today}: MarketSnack terminal guardada (venc. ${exp}) · prima ${d.premium.length} min · presión ${d.pressure.length} fotos · inusuales ${d.unusual.length}`
            : `${inst} ${today}: MarketSnack terminal sin datos (¿cookie vencida?).`);
        } catch (e) {
          log(`${inst} MarketSnack terminal: ${e instanceof Error ? e.message : e}`);
        }
      }
    }
  }

  // Compras direccionales grandes del día, para los avisos en la repetición (29-dic): MarketSnack borra los 0DTE.
  try {
    const { comprasDelDia } = await import("../../lib/comprasGrandesDia");
    const { marketDateStr } = await import("../../lib/occ");
    const c = await comprasDelDia(marketDateStr(now));
    log(`Compras grandes ${c.date}: ${c.ops.length} (${c.fuente}).`);
  } catch (e) { log(`Compras grandes: ${e instanceof Error ? e.message : e}`); }

  for (const inst of ["SPX", "SPY", "NQ", "QQQ"]) { // TSLA fuera (14-dic)
    try {
      const replay = await buildReplay(now, { inst });
      if (replay.partial) {
        log(`${inst} ${replay.date}: la sesión sigue abierta — no se guarda el backtest todavía.`);
        continue;
      }
      const bt = simulateDay({ date: replay.date, alerts: replay.alerts, priceSeries: replay.priceSeries });
      saveBacktestDay({
        ...bt,
        instrument: replay.instrument,
        spreads: spreadsForBacktest(replay.spreadTrades ?? []),
        lottos: (replay.lottoTrades ?? []).filter((t) => t.settle != null).map((t) => settleLottoWithRule(t)),
        money: (replay.moneyTrades ?? []).filter((t) => t.points != null),
        pressure: positionsFromTicks(replay.ticks, !!instrumentOf(replay.instrument).night).pressure,
      });
      // En vivo: lo que de verdad salió en la pantalla / tarea de fondo, calificado con velas de 1 min.
      const live = await attachLiveDay(replay.instrument, replay.date).catch((e) => { log(`${inst} en vivo: ${e instanceof Error ? e.message : e}`); return null; });
      if (live) {
        const hm = (ms: number | null) => (ms == null ? "—" : new Date(ms).toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" }));
        const lm = live.money.filter((m) => m.points != null);
        log(`${inst} ${replay.date}: EN VIVO vigilado ${hm(live.coverage.first)}–${hm(live.coverage.last)} (${live.coverage.minutesWatched} min con ciclos) · entradas ${live.trades.length} (${live.wins}/${live.losses}, ${live.points} pts, ${live.priceSource}) · señales del dinero ${lm.length} (${lm.reduce((a, m) => a + (m.points ?? 0), 0).toFixed(2)} pts)`);
      } else log(`${inst} ${replay.date}: sin alertas en vivo guardadas (nadie vigiló ese día).`);
      // Motor híbrido (después del vivo, que también guarda el estado del día): velas de 1 min.
      const hy = await attachHybridDay(replay.instrument, replay.date, replay).catch((e) => { log(`${inst} híbrido: ${e instanceof Error ? e.message : e}`); return null; });
      if (hy) {
        const a = hybridSummary(hy.alerts), m = hybridSummary(hy.money);
        log(`${inst} ${replay.date}: MOTOR HÍBRIDO (${hy.priceSource}) · alertas ${a.n} (${a.wins}/${a.losses}, ${a.points} pts) · señales ${m.n} (${m.wins}/${m.losses}, ${m.points} pts) · bloqueadas ${hy.blocked.length}`);
      }
      if (replay.instrument === "SPX") await processAmigaDay(replay.date, now).catch((e) => log(`SPX amiga: ${e instanceof Error ? e.message : e}`));
      // Prueba / Prueba 2 / Prueba 3 (13-dic, Carlos: "en la repetición de Prueba 3 no me salen los imanes"): su
      // repetición usa el flujo trade por trade del colector, que solo se llenaba con la vista abierta. Aquí se
      // completa el día entero. Tiene que ser el MISMO día: MarketSnack quita después los contratos vencidos.
      if (pruebaSupported(replay.instrument)) {
        try {
          const { rellenarDiaPrueba } = await import("../../lib/visionFuturaPruebaData");
          const expP = replay.instrument === "SPX" ? replay.date : replay.expiration || replay.date;
          const rp = await rellenarDiaPrueba(instrumentOf(replay.instrument).msTicker, replay.date, expP);
          log(`${inst} ${replay.date}: flujo trade por trade de Prueba ${rp ? `${rp.trades} trades${rp.completo ? "" : " (incompleto)"}` : "— MarketSnack ya no lo tiene"}.`);
        } catch (e) { log(`${inst} flujo de Prueba: ${e instanceof Error ? e.message : e}`); }
      }
      // Prueba 4 (réplica de Sofía, 13-dic): guarda el volumen al ask/bid por contrato del día con su IV por tramo.
      // MarketSnack solo lo tiene hasta la sesión siguiente; sin esto la repetición de Prueba 4 se queda sin imanes.
      try {
        const { armarDiaPrueba4Ms, guardarDiaPrueba4, leerDiaPrueba4 } = await import("../../lib/visionFuturaPrueba4Data");
        const ya = leerDiaPrueba4(replay.instrument, replay.date);
        if (ya?.ivSerie) log(`${inst} ${replay.date}: Prueba 4 ya estaba guardada.`);
        else {
          const p4 = await armarDiaPrueba4Ms(replay.instrument, replay.date, replay.expiration || replay.date, replay.priceSeries, replay.strikeStep ?? 5);
          guardarDiaPrueba4(p4);
          log(`${inst} ${replay.date}: Prueba 4 guardada (${Object.keys(p4.strikes).length} strikes, IV en ${Object.keys(p4.ivSerie ?? {}).length}).`);
        }
      } catch (e) { log(`${inst} Prueba 4: ${e instanceof Error ? e.message : e}`); }
      const money = (replay.moneyTrades ?? []).filter((t) => t.points != null);
      const strikesConGex = replay.ticks.at(-1)?.rows.filter((r) => r.netGex !== 0).length ?? 0;
      // Pre-mercado: compara el rango pronosticado con lo que hizo el día (si hubo lectura).
      const pg = await gradePremarketDay(inst, replay.date).catch(() => null);
      if (pg) log(`${inst} ${replay.date}: pre-mercado ${pg.insideRange ? "DENTRO del rango" : "salió del rango"} · real ${pg.low.toFixed(2)}–${pg.high.toFixed(2)} · ${pg.notes.join("; ")}`);
      log(`${inst} ${replay.date}: OK v${replay.version} · ${replay.ticks.length} pasos · entradas ${bt.trades.length} (${bt.points} pts) · señales del dinero ${money.length} (${money.reduce((a, t) => a + (t.points ?? 0), 0).toFixed(2)} pts) · lottos ${(replay.lottoTrades ?? []).length} · strikes con GEX ${strikesConGex}`);
    } catch (e) {
      fallas++;
      log(`${inst}: FALLÓ — ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  // Excel completo (Resumen + "En vivo · resultado" por motor + entradas en vivo + hojas por día),
  // guardado cada día en la carpeta del Escritorio (Carlos, 3-nov: "guárdame siempre las entradas en vivo").
  try {
    const { buildBacktestWorkbook } = await import("../../lib/visionFuturaBacktestStore");
    const { writeFileSync, existsSync } = await import("fs");
    const { homedir } = await import("os");
    const buf = await buildBacktestWorkbook();
    const desk = [join(homedir(), "OneDrive", "Desktop"), join(homedir(), "Desktop")].find((d) => existsSync(d));
    const outDir = desk ? join(desk, "VisionFutura Backtest") : LOG_DIR;
    mkdirSync(outDir, { recursive: true });
    const out = join(outDir, "VisionFutura Backtest - EN VIVO y todo.xlsx");
    try { writeFileSync(out, buf); } catch { writeFileSync(out.replace(/\.xlsx$/, ` ${new Date().toISOString().slice(0, 10)}.xlsx`), buf); } // abierto en Excel
    log(`Excel completo guardado: ${out}`);
  } catch (e) {
    log(`Excel completo: ${e instanceof Error ? e.message : e}`);
  }
  if (fallas > 0) process.exitCode = 1;
}

main().catch((e) => { log(`FALLÓ — ${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
