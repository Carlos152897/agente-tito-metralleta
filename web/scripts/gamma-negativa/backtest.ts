// GAMMA NEGATIVA · BACKTEST SPX (Carlos, 10-dic-2026). Aparte de la app: lee las repeticiones guardadas
// (GEX por strike cada 5 min, gamma flip), las velas de 1 min del SPX y baja por DXLink las velas de 1 min
// de los contratos 0DTE del DÍA COMPLETO (caché en data/gamma-negativa). Califica lib/gammaNegativa.ts.
// No toca la app ni manda nada. Solo papel.
//
// Uso (cwd = web): npx tsx scripts/gamma-negativa/backtest.ts [--dia AAAA-MM-DD]

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import ExcelJS from "exceljs";
import { pullOhlc, type Bar } from "../gamma-squeeze-prueba/dx";

const WEB = process.cwd();
try {
  for (const raw of readFileSync(join(WEB, ".env.local"), "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[line.slice(0, i).trim()] = v;
  }
} catch { /* sin .env.local */ }

const DATA = join(WEB, "data", "vision-futura");
const OUT = join(WEB, "data", "gamma-negativa");

async function main() {
  const { fetchFutureCandles } = await import("../../lib/futuresCandles");
  const { fetchYahooCandles } = await import("../../lib/yahooCandles");
  const { dayOpenMs } = await import("../../lib/visionFuturaRetestStore");
  const G = await import("../../lib/gammaNegativa");
  mkdirSync(OUT, { recursive: true });

  const argi = process.argv.indexOf("--dia");
  const solo = argi > 0 ? process.argv[argi + 1] : null;
  const days = readdirSync(DATA).map((f) => f.match(/^replay-(\d{4}-\d{2}-\d{2})\.json$/)?.[1]).filter((d): d is string => !!d).sort()
    .filter((d) => !solo || d === solo);

  type SB = { time: number; high: number; low: number; close: number };
  const velasFile = join(DATA, "imanes-prueba", "velas-SPX.json");
  const velas: Record<string, SB[]> = existsSync(velasFile) ? JSON.parse(readFileSync(velasFile, "utf8")) : {};
  let velasChanged = false;
  async function spxOf(d: string): Promise<SB[]> {
    if (velas[d]?.length >= 385 && velas[d][0].close != null) return velas[d];
    const o = dayOpenMs(d);
    const inDay = (b: { time: number }) => b.time * 1000 >= o && b.time * 1000 < o + 390 * 60_000;
    let bars: SB[] = (await fetchFutureCandles("SPX", o, "1m", 30_000, 0).catch(() => [])).filter(inDay);
    if (bars.length < 385) {
      const y = (await fetchYahooCandles("SPX", o, o + 390 * 60_000, 0).catch(() => [])).filter(inDay);
      if (y.length > bars.length) bars = y;
    }
    bars = bars.map((b) => ({ time: b.time, high: b.high, low: b.low, close: b.close }));
    if (bars.length >= 385) { velas[d] = bars; velasChanged = true; }
    return bars;
  }

  type DayRow = { date: string; rango: number; minNeg: number; senales: number; ops: number; pnl: number; hold: number; nota: string };
  const dayRows: DayRow[] = [];
  const trades: import("../../lib/gammaNegativa").GnTrade[] = [];
  for (const d of days) {
    const rp = JSON.parse(readFileSync(join(DATA, `replay-${d}.json`), "utf8"));
    const row: DayRow = { date: d, rango: 0, minNeg: 0, senales: 0, ops: 0, pnl: 0, hold: 0, nota: "" };
    dayRows.push(row);
    if (rp.partial) { row.nota = "repetición incompleta"; continue; }
    if (rp.expiration !== d) { row.nota = "sin 0DTE"; continue; }
    const spx = await spxOf(d);
    if (spx.length < 385) { row.nota = "faltan velas SPX"; continue; }
    const open = dayOpenMs(d) / 1000;
    const ticks = (rp.ticks as { time: number; spot: { spx: number }; netGex: number; keyLevels: { kind: string; spx: number }[]; rows: { spx: number; netGex: number }[] }[])
      .map((t) => ({ time: t.time, spot: t.spot, netGex: t.netGex, flip: t.keyLevels.find((k) => k.kind === "gamma_flip")?.spx ?? null, rows: t.rows.map((r) => ({ spx: r.spx, netGex: r.netGex })) }))
      .sort((a, b) => a.time - b.time);
    const lo = Math.floor((Math.min(...spx.map((b) => b.low)) - 70) / 5) * 5;
    const hi = Math.ceil((Math.max(...spx.map((b) => b.high)) + 70) / 5) * 5;
    row.rango = Math.round(Math.max(...spx.map((b) => b.high)) - Math.min(...spx.map((b) => b.low)));
    const yymmdd = d.slice(2).replace(/-/g, "");
    const file = join(OUT, `opciones-dia-SPX-${d}.json`);
    const raw: Record<string, Bar[]> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
    const want: string[] = [];
    for (let k = lo; k <= hi; k += 5) for (const ty of ["C", "P"]) want.push(`.SPXW${yymmdd}${ty}${k}`);
    const missing = want.filter((s) => !(s in raw));
    if (missing.length) {
      const got = await pullOhlc(missing, open * 1000, 120_000);
      const withBars = missing.filter((s) => (got.get(s) ?? []).length > 0).length;
      console.log(`${d}: ${missing.length} contratos pedidos, ${withBars} con velas`);
      if (withBars === 0) { row.nota = "DXLink no dio velas de opciones"; continue; }
      for (const s of missing) raw[s] = (got.get(s) ?? []).filter((b) => b.time < open + 390 * 60);
      writeFileSync(file, JSON.stringify(raw));
    }
    const contracts = Object.entries(raw).map(([s, bars]) => {
      const m = s.match(/([CP])(\d+(?:\.\d+)?)$/)!;
      return { type: m[1] === "C" ? "call" as const : "put" as const, strike: Number(m[2]), bars };
    });
    // minutos con la puerta abierta (10:00–15:30)
    for (let m = G.GN_TUNING.firstMin; m <= G.GN_TUNING.lastMin; m++) if (G.regimeOpen(ticks, open + m * 60)) row.minNeg++;
    const r = G.gnDay(d, open, ticks, spx, contracts);
    row.senales = r.signals.length;
    row.ops = r.trades.length;
    row.pnl = r.trades.reduce((a, t) => a + t.pnlUsd, 0);
    row.hold = r.trades.reduce((a, t) => a + t.holdUsd, 0);
    if (!row.minNeg) row.nota = "sin gamma negativa";
    else if (!r.signals.length) row.nota = "gamma negativa sin ruptura";
    else if (!r.trades.length) row.nota = "rupturas sin contrato de $0.50–2.00";
    trades.push(...r.trades);
  }
  if (velasChanged) writeFileSync(velasFile, JSON.stringify(velas));
  writeFileSync(join(OUT, solo ? `backtest-SPX-${solo}.json` : "backtest-SPX.json"), JSON.stringify({ builtAt: new Date().toISOString(), tuning: G.GN_TUNING, days: dayRows, trades }, null, 1));

  const hm = (t: number) => new Intl.DateTimeFormat("es-MX", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(t * 1000));
  for (const t of trades) {
    console.log(`${t.date} ${hm(t.t)} ${t.dir} SPX ${t.spot.toFixed(2)} (GEX ${(t.netGex / 1e9).toFixed(1)}B, flip ${t.flip?.toFixed(0)}) → ${t.type} ${t.strike} entrada ${t.entry.toFixed(2)} ${hm(t.entryT)} · objetivo ${t.target} · máx ${t.maxPrice.toFixed(2)} (${t.maxMult.toFixed(1)}×) · `
      + t.legs.map((l) => `${l.qty}× ${l.exitPrice.toFixed(2)} ${hm(l.exitT)} (${l.why})`).join(" + ") + ` = ${t.pnlUsd >= 0 ? "+" : "−"}$${Math.abs(t.pnlUsd).toFixed(0)} · sostener ${t.holdUsd >= 0 ? "+" : "−"}$${Math.abs(t.holdUsd).toFixed(0)}`);
  }
  const tot = trades.reduce((a, t) => a + t.pnlUsd, 0);
  const cost = trades.reduce((a, t) => a + t.entry * 100 * G.GN_TUNING.contracts, 0);
  console.log(`TOTAL ${days.length} días · ${dayRows.filter((r) => r.minNeg > 0).length} con gamma negativa · ${trades.length} operaciones · ganadoras ${trades.filter((t) => t.pnlUsd > 0).length} · ${tot >= 0 ? "+" : "−"}$${Math.abs(tot).toFixed(0)} (costo $${cost.toFixed(0)}) · sostener ${trades.reduce((a, t) => a + t.holdUsd, 0).toFixed(0)}`);
  for (const r of dayRows) console.log(`  ${r.date} rango ${r.rango} · min. gamma neg ${r.minNeg} · señales ${r.senales} · ops ${r.ops} · ${r.pnl.toFixed(0)} ${r.nota}`);

  if (solo) process.exit(0);
  // ── Excel
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Resumen");
  ws.addRow(["GAMMA NEGATIVA · BACKTEST SPX 0DTE · solo papel"]).font = { bold: true, size: 13 };
  ws.addRow(["Puerta: GEX neto < 0, precio bajo el gamma flip, la gamma negativa no se va (≥80% de hace 30 min). Gatillo: ruptura del rango de 30 min ≥2 pts + ≥8 pts en 15 min + flujo del mismo lado. 2 contratos $0.50–2.00: 1 en 3×, el otro al objetivo / régimen apagado / −50% desde su máximo / 15:55."]);
  ws.addRow([]);
  ws.addRow(["Días", "Con gamma negativa", "Operaciones", "Ganadoras", "Costo $", "Resultado $", "Por $1", "Sostener al vencimiento $"]).font = { bold: true };
  const sr = ws.addRow([dayRows.length, dayRows.filter((r) => r.minNeg > 0).length, trades.length, trades.filter((t) => t.pnlUsd > 0).length, cost, tot, cost ? tot / cost : 0, trades.reduce((a, t) => a + t.holdUsd, 0)]);
  sr.getCell(5).numFmt = "$#,##0"; sr.getCell(6).numFmt = "+$#,##0;-$#,##0"; sr.getCell(7).numFmt = "+0.00;-0.00"; sr.getCell(8).numFmt = "+$#,##0;-$#,##0";
  ws.addRow([]);
  ws.addRow(["Día", "Rango SPX (pts)", "Min. con gamma negativa", "Señales", "Operaciones", "Resultado $", "Sostener $", "Nota"]).font = { bold: true };
  for (const r of dayRows) {
    const x = ws.addRow([r.date, r.rango, r.minNeg, r.senales, r.ops, Math.round(r.pnl), Math.round(r.hold), r.nota]);
    x.getCell(6).numFmt = "+$#,##0;-$#,##0"; x.getCell(7).numFmt = "+$#,##0;-$#,##0";
    if (r.ops) x.getCell(6).font = { bold: true, color: { argb: r.pnl >= 0 ? "FF067647" : "FFB42318" } };
  }
  ws.columns.forEach((c, i) => { c.width = i === 7 ? 36 : 16; });
  const wo = wb.addWorksheet("Operaciones");
  wo.addRow(["Día", "Señal NY", "Dirección", "SPX", "GEX neto (B)", "Gamma flip", "Objetivo", "Contrato", "Entrada NY", "Entrada $", "Máximo $", "Máx ×", "Salidas", "Resultado $ (2 contratos)", "Sostener $"]).font = { bold: true };
  for (const t of trades) {
    const x = wo.addRow([t.date, hm(t.t), t.dir, Math.round(t.spot * 100) / 100, Math.round(t.netGex / 1e8) / 10, t.flip != null ? Math.round(t.flip) : "", t.target, `${t.type === "put" ? "Put" : "Call"} ${t.strike}`,
      hm(t.entryT), Math.round(t.entry * 100) / 100, t.maxPrice, Math.round(t.maxMult * 10) / 10,
      t.legs.map((l) => `${l.qty} a $${l.exitPrice.toFixed(2)} ${hm(l.exitT)} (${l.why})`).join(" · "), Math.round(t.pnlUsd), Math.round(t.holdUsd)]);
    x.getCell(14).font = { bold: true, color: { argb: t.pnlUsd >= 0 ? "FF067647" : "FFB42318" } };
  }
  wo.columns.forEach((c, i) => { c.width = i === 12 ? 70 : 13; });
  const deskDir = join(process.env.USERPROFILE ?? "C:\\Users\\carlo", "OneDrive", "Desktop", "VisionFutura Backtest");
  mkdirSync(deskDir, { recursive: true });
  const xlsx = join(deskDir, "Gamma Negativa - Backtest SPX.xlsx");
  try { await wb.xlsx.writeFile(xlsx); console.log(`Excel: ${xlsx}`); }
  catch (e) { console.log(`No se pudo escribir el Excel (¿está abierto?): ${(e as Error).message}`); }
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
