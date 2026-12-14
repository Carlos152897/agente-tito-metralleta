// Datos de Prueba 4 en disco (solo servidor; imports relativos para la tarea diaria con tsx).
//
// Carlos, 13-dic: "estoy viendo repetición en Prueba 4 y no veo los imanes" → la repetición solo tenía los días
// grabados con Prueba 4 abierta (ninguno todavía). Ahora un día sin grabación se ARMA con MarketSnack:
//  · `trade_summaries` de cada contrato (volumen al ask / al bid / al medio en tramos de 5 min). MarketSnack
//    solo guarda el ÚLTIMO día → hay que armarlo antes de la apertura siguiente (lo hace la tarea diaria
//    scripts/vision-futura-replay/run.ts después del cierre, y la ruta cuando se abre la repetición).
//  · IV real por strike y por tramo: precio promedio pagado ((prima ask + bid + medio) ÷ contratos ÷ 100)
//    invertido con Black-Scholes al precio del SPX de ese tramo (priceSeries de la repetición guardada).
// Formato igual al de la grabación en vivo (Prueba4Response), con `ivSerie` para que la IV cambie en el día.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fetchAssetPriceChart, fetchContractTradeSummary } from "./marketsnack";
import { impliedVol } from "./blackScholes";
import { instrumentOf } from "./visionFuturaInstruments";
import { expirySec, type Prueba4Response } from "./visionFuturaPrueba4";

const DIR = join(process.cwd(), "data", "vision-futura", "prueba4");
const fileOf = (inst: string, fecha: string) => join(DIR, `${inst}-${fecha}.json`);

export function leerDiaPrueba4(inst: string, fecha: string): Prueba4Response | null {
  try {
    const f = fileOf(inst, fecha);
    return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Prueba4Response) : null;
  } catch { return null; }
}
export function guardarDiaPrueba4(r: Prueba4Response): void {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(fileOf(r.inst, r.fecha), JSON.stringify(r));
}

/** Símbolo OCC: SPXW261211C07050000. */
export function occDe(root: string, exp: string, cp: "C" | "P", strike: number): string {
  const yymmdd = exp.slice(2, 4) + exp.slice(5, 7) + exp.slice(8, 10);
  return `${root}${yymmdd}${cp}${String(Math.round(strike * 1000)).padStart(8, "0")}`;
}

const BUCKET = 300;

/**
 * Arma el día `fecha` de `inst` (vencimiento `exp`) con MarketSnack. `precio` = serie de precio del día
 * (segundos, valor), p. ej. `priceSeries` de data/vision-futura/replay-{fecha}.json. `paso` = distancia entre strikes.
 */
export async function armarDiaPrueba4Ms(inst: string, fecha: string, exp: string, precio: { time: number; value: number }[], paso: number): Promise<Prueba4Response> {
  const cfg = instrumentOf(inst);
  if (!precio.length) throw new Error(`Sin precio del ${fecha} para armar Prueba 4.`);
  const lo = Math.min(...precio.map((p) => p.value)), hi = Math.max(...precio.map((p) => p.value));
  const margen = inst === "SPX" ? 100 : inst === "NQ" ? hi * 0.012 : Math.max(paso * 4, hi * 0.08);
  const strikes: number[] = [];
  for (let k = Math.floor((lo - margen) / paso) * paso; k <= hi + margen; k += paso) strikes.push(Math.round(k * 100) / 100);
  const sessionOpen = expirySec(fecha) - 390 * 60;
  const expiry = expirySec(exp);
  const spotAt = (t: number) => {
    let v = precio[0].value;
    for (const p of precio) { if (p.time <= t) v = p.value; else break; }
    return v;
  };
  const out: Prueba4Response = {
    inst, expiration: exp, fecha, sessionOpen, asOfT: sessionOpen + 390 * 60, strikes: {}, iv: {}, ivSerie: {},
    source: "marketsnack", resolutionSec: BUCKET, ivFuente: "marketsnack", grabado: true,
  };
  type B = { t: number; a: number; b: number; m: number; prem: number };
  const bars = async (cp: "C" | "P", k: number): Promise<B[]> => {
    const rows = await fetchContractTradeSummary(occDe(cfg.occRoot, exp, cp, k)).catch(() => []);
    return rows
      .map((x) => ({ t: Math.floor(Date.parse(x.t) / 1000), a: x.ask_volume ?? 0, b: x.bid_volume ?? 0, m: x.mid_volume ?? 0, prem: (x.ask_premium ?? 0) + (x.bid_premium ?? 0) + (x.mid_premium ?? 0) }))
      .filter((x) => Number.isFinite(x.t) && x.t >= sessionOpen && x.t < sessionOpen + 390 * 60);
  };
  let conDatos = 0;
  const CONC = 8;
  for (let i = 0; i < strikes.length; i += CONC) {
    await Promise.all(strikes.slice(i, i + CONC).map(async (k) => {
      const [c, p] = await Promise.all([bars("C", k), bars("P", k)]);
      if (!c.length && !p.length) return;
      conDatos++;
      const ts = [...new Set([...c.map((x) => x.t), ...p.map((x) => x.t)])].sort((a, b) => a - b);
      const cBy = new Map(c.map((x) => [x.t, x])), pBy = new Map(p.map((x) => [x.t, x]));
      const rows: number[][] = [];
      const serie: [number, number | null, number | null][] = [];
      for (const t of ts) {
        const cc = cBy.get(t), pp = pBy.get(t);
        rows.push([t, cc?.a ?? 0, cc?.b ?? 0, (cc?.a ?? 0) + (cc?.b ?? 0) + (cc?.m ?? 0), pp?.a ?? 0, pp?.b ?? 0, (pp?.a ?? 0) + (pp?.b ?? 0) + (pp?.m ?? 0)]);
        // IV del tramo: con el precio promedio pagado, al precio del subyacente a mitad del tramo.
        const mid = t + BUCKET / 2;
        const S = spotAt(mid);
        const T = Math.max(expiry - mid, 60) / (365 * 86_400);
        const ivOf = (x: B | undefined, type: "call" | "put") => {
          const n = x ? x.a + x.b + x.m : 0;
          if (!x || n < 5 || !(x.prem > 0)) return null;
          const v = impliedVol(x.prem / n / 100, S, k, T, type);
          return v != null && v > 0.02 && v < 3 ? Math.round(v * 10_000) / 10_000 : null;
        };
        const ic = ivOf(cc, "call"), ip = ivOf(pp, "put");
        if (ic != null || ip != null) serie.push([t, ic, ip]);
      }
      out.strikes[String(k)] = rows;
      if (serie.length) {
        out.ivSerie![String(k)] = serie;
        const last = (i: 1 | 2) => [...serie].reverse().find((x) => x[i] != null)?.[i] ?? null;
        out.iv[String(k)] = [last(1), last(2)];
      }
    }));
  }
  // NQ: el NDX 0DTE casi no se opera → se suman las opciones de QQQ del mismo vencimiento (igual que en vivo,
  // visionFuturaVolumeDeltaData.ts): strike QQQ × (NDX ÷ QQQ) a la fila del NDX más cercana, contratos ÷ ratio
  // (equivalentes por nocional). Ratio = mediana de NDX ÷ QQQ del día (la gráfica de QQQ de MarketSnack, solo el
  // último día — igual que el volumen por contrato).
  if (inst === "NQ" && cfg.chartEtf) {
    const qqq = (await fetchAssetPriceChart(cfg.chartEtf).catch(() => []))
      .map((x) => ({ t: Math.floor(Date.parse(x.t) / 1000), v: x.v }))
      .filter((x) => x.t >= sessionOpen && x.t <= sessionOpen + 390 * 60 && x.v > 0);
    const ratios = qqq.map((x) => spotAt(x.t) / x.v).filter((r) => r > 0).sort((a, b) => a - b);
    const ratio = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
    if (ratio) {
      const etfOcc = cfg.chartEtf;
      const ks: number[] = [];
      for (let k = Math.floor((lo - margen) / ratio); k <= Math.ceil((hi + margen) / ratio); k += 1) ks.push(k);
      const filas = Object.keys(out.strikes).length ? Object.keys(out.strikes).map(Number) : strikes;
      const nearest = (x: number) => filas.reduce((b, k) => (Math.abs(k - x) < Math.abs(b - x) ? k : b), filas[0]);
      for (let i = 0; i < ks.length; i += CONC) {
        await Promise.all(ks.slice(i, i + CONC).map(async (kq) => {
          const get = async (cp: "C" | "P") => (await fetchContractTradeSummary(occDe(etfOcc, exp, cp, kq)).catch(() => []))
            .map((x) => ({ t: Math.floor(Date.parse(x.t) / 1000), a: x.ask_volume ?? 0, b: x.bid_volume ?? 0, m: x.mid_volume ?? 0 }))
            .filter((x) => Number.isFinite(x.t) && x.t >= sessionOpen && x.t < sessionOpen + 390 * 60);
          const [c, p] = await Promise.all([get("C"), get("P")]);
          if (!c.length && !p.length) return;
          conDatos++;
          const key = String(nearest(kq * ratio));
          const rows = new Map<number, number[]>((out.strikes[key] ?? []).map((r) => [r[0], [...r]]));
          const add = (t: number, idx: number[], vals: number[]) => {
            const r = rows.get(t) ?? [t, 0, 0, 0, 0, 0, 0];
            idx.forEach((ix, j) => { r[ix] += vals[j] / ratio; });
            rows.set(t, r);
          };
          for (const x of c) add(x.t, [1, 2, 3], [x.a, x.b, x.a + x.b + x.m]);
          for (const x of p) add(x.t, [4, 5, 6], [x.a, x.b, x.a + x.b + x.m]);
          out.strikes[key] = [...rows.values()].sort((a, b) => a[0] - b[0]);
        }));
      }
      out.etfRatio = Math.round(ratio * 1000) / 1000;
    }
  }
  if (conDatos === 0) throw new Error(`MarketSnack ya no tiene el volumen por contrato del ${fecha} (solo guarda el último día).`);
  return out;
}

/** Serie de precio del día desde la repetición guardada (data/vision-futura/replay-{fecha}.json o {inst}-replay). */
export function precioDeRepeticion(inst: string, fecha: string): { serie: { time: number; value: number }[]; paso: number; exp: string } | null {
  const base = join(process.cwd(), "data", "vision-futura");
  for (const f of [inst === "SPX" ? `replay-${fecha}.json` : `replay-${inst}-${fecha}.json`, `replay-${inst}-${fecha}.json`]) {
    try {
      const p = join(base, f);
      if (!existsSync(p)) continue;
      const r = JSON.parse(readFileSync(p, "utf8")) as { priceSeries?: { time: number; value: number }[]; strikeStep?: number; expiration?: string; instrument?: string };
      if (r.instrument && r.instrument !== inst) continue;
      if (r.priceSeries?.length) return { serie: r.priceSeries, paso: r.strikeStep ?? 5, exp: r.expiration || fecha };
    } catch { /* siguiente */ }
  }
  return null;
}
