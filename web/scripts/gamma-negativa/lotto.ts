// GAMMA NEGATIVA · LOTTO DE CIERRE (Carlos, 10-dic-2026: "los últimos 30 minutos buscar el lotto con el gamma
// squeeze, contratos menores a $150 que se revaloricen súper rápido"). Solo papel, aparte de la app.
// Usa la caché del backtest de gamma negativa (velas de 1 min de los contratos del día completo).
//
// Regla: cada minuto de 15:30 a 15:50, con la puerta de gamma negativa abierta (lib/gammaNegativa.ts):
//   dirección = el SPX se movió ≥ MOM pts en los últimos 10 min, y el flujo de los contratos cercanos
//   (5 min) va del mismo lado. Contrato = el más cercano al precio, fuera del dinero, que cueste
//   $MIN–$MAX. Entrada = apertura de la siguiente vela + $0.05. Una operación por día (la primera señal).
// Salidas comparadas: todo en 2×, 3×, 5×, mitad en 3× + mitad al vencimiento, y sostener al vencimiento.
//
// Uso (cwd = web): npx tsx scripts/gamma-negativa/lotto.ts

import { existsSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";

const WEB = process.cwd();
const DATA = join(WEB, "data", "vision-futura");
const OUT = join(WEB, "data", "gamma-negativa");
const L = { fromMin: 360, toMin: 380, mom: 5, momMin: 10, minPrice: 0.2, maxPrice: 1.5, slip: 0.05 };

async function main() {
  const { dayOpenMs } = await import("../../lib/visionFuturaRetestStore");
  const G = await import("../../lib/gammaNegativa");
  const velas: Record<string, { time: number; high: number; low: number; close: number }[]> =
    JSON.parse(readFileSync(join(DATA, "imanes-prueba", "velas-SPX.json"), "utf8"));
  const days = readdirSync(OUT).map((f) => f.match(/^opciones-dia-SPX-(\d{4}-\d{2}-\d{2})\.json$/)?.[1]).filter((d): d is string => !!d).sort();
  const hm = (t: number) => new Intl.DateTimeFormat("es-MX", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(t * 1000));
  type Row = Record<string, string | number>;
  const rows: Row[] = [];
  const exits = { "todo 2×": 2, "todo 3×": 3, "todo 5×": 5 } as const;
  const tot: Record<string, number> = { "todo 2×": 0, "todo 3×": 0, "todo 5×": 0, "mitad 3× + vencimiento": 0, "sostener": 0 };
  let cost = 0;
  for (const d of days) {
    const rp = JSON.parse(readFileSync(join(DATA, `replay-${d}.json`), "utf8"));
    const spx = velas[d];
    if (!spx || rp.expiration !== d) continue;
    const open = dayOpenMs(d) / 1000;
    const ticks = rp.ticks.map((t: { time: number; spot: { spx: number }; netGex: number; keyLevels: { kind: string; spx: number }[]; rows: { spx: number; netGex: number }[] }) =>
      ({ time: t.time, spot: t.spot, netGex: t.netGex, flip: t.keyLevels.find((k) => k.kind === "gamma_flip")?.spx ?? null, rows: t.rows })).sort((a: { time: number }, b: { time: number }) => a.time - b.time);
    const raw = JSON.parse(readFileSync(join(OUT, `opciones-dia-SPX-${d}.json`), "utf8")) as Record<string, import("../../lib/gammaNegativa").OptBar[]>;
    const contracts = Object.entries(raw).map(([s, bars]) => { const m = s.match(/([CP])(\d+)$/)!; return { type: m[1] === "C" ? "call" as const : "put" as const, strike: +m[2], bars }; });
    const settle = spx.filter((b) => b.time < open + 390 * 60).at(-1)!.close;
    const gnMin = Array.from({ length: L.toMin - L.fromMin + 1 }, (_, i) => G.regimeOpen(ticks, open + (L.fromMin + i) * 60)).filter(Boolean).length;
    let done = false;
    for (let m = L.fromMin; m <= L.toMin && !done; m++) {
      const t = open + m * 60;
      if (!G.regimeOpen(ticks, t)) continue;
      const cur = spx.find((b) => b.time + 60 === t), back = spx.find((b) => b.time + 60 === t - L.momMin * 60);
      if (!cur || !back) continue;
      const mom = cur.close - back.close;
      const dir = mom <= -L.mom ? "put" : mom >= L.mom ? "call" : null;
      if (!dir) continue;
      const flow = G.bearFlow(contracts, cur.close, t - 300, t, 25);
      if (dir === "put" ? !(flow > 0) : !(flow < 0)) continue;
      const s = dir === "put" ? -1 : 1;
      const pool = contracts.filter((c) => c.type === dir && (c.strike - cur.close) * s > 0).sort((a, b) => Math.abs(a.strike - cur.close) - Math.abs(b.strike - cur.close));
      for (const c of pool) {
        let last: import("../../lib/gammaNegativa").OptBar | null = null;
        for (const b of c.bars) { if (b.time + 60 <= t) last = b; else break; }
        if (!last || t - (last.time + 60) > 300 || last.close < L.minPrice || last.close > L.maxPrice) continue;
        const eb = c.bars.find((b) => b.time >= t && b.time < t + 180);
        if (!eb) break;
        const entry = eb.open + L.slip;
        const after = c.bars.filter((b) => b.time >= eb.time && b.time < open + 390 * 60);
        const maxP = Math.max(...after.map((b) => b.high));
        const exp = Math.max(0, s * (settle - c.strike));
        const res: Record<string, number> = {};
        for (const [k, x] of Object.entries(exits)) res[k] = (maxP >= entry * x ? entry * x : exp) - entry;
        res["mitad 3× + vencimiento"] = ((maxP >= entry * 3 ? entry * 3 : exp) + exp) / 2 - entry;
        res["sostener"] = exp - entry;
        for (const k of Object.keys(tot)) tot[k] += res[k] * 100;
        cost += entry * 100;
        rows.push({ dia: d, señal: hm(t), dir, spx: Math.round(cur.close * 100) / 100, mom: Math.round(mom * 10) / 10, gex: Math.round(ticks.find(() => true) && G.tickAt(ticks, t)!.netGex / 1e8) / 10,
          contrato: `${dir} ${c.strike}`, dist: Math.round(Math.abs(c.strike - cur.close)), entrada: Math.round(entry * 100) / 100, max: maxP, maxX: Math.round(maxP / entry * 10) / 10,
          vence: Math.round(exp * 100) / 100, ...Object.fromEntries(Object.entries(res).map(([k, v]) => [k, Math.round(v * 100)])) });
        done = true;
        break;
      }
    }
    if (!done) rows.push({ dia: d, señal: gnMin ? "sin señal" : "sin gamma negativa al cierre" });
  }
  writeFileSync(join(OUT, "lotto-SPX.json"), JSON.stringify({ tuning: L, rows, tot, cost }, null, 1));
  for (const r of rows) console.log(JSON.stringify(r));
  console.log("COSTO", Math.round(cost), "TOTALES", JSON.stringify(Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, Math.round(v)]))));
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
