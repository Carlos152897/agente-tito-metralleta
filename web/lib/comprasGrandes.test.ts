import { describe, expect, it } from "vitest";
import type { RawTrade } from "./flow";
import { avisosRepeticion, comprasGrandes, comprasRecientes, juntarAvisos, sesiones, venceCorto } from "./comprasGrandes";

const NOW = new Date("2026-12-29T21:00:00Z");
let id = 0;
const t = (o: Partial<RawTrade> = {}): RawTrade => ({
  id: ++id, symbol: "NVDA270104C00200000", price: 2, size: 2500, side: "ASKSIDE", bid_price: 1.9, ask_price: 2, premium: 500_000,
  delta: 0.4, implied_volatility: 0.4, open_interest: 10_000, volume: 5_000, score: 0, sentiment: "bullish",
  timestamp: "2026-12-29T15:00:00Z", asset_price: 190, trade_condition_id: undefined, ...o,
});

describe("comprasGrandes", () => {
  it("2,000 exactos no entran; 2,001 sí", () => {
    expect(comprasGrandes([t({ size: 2000 })], NOW).filas).toHaveLength(0);
    expect(comprasGrandes([t({ size: 2001 })], NOW).filas).toHaveLength(1);
  });
  it("índices desde 200; ahí la otra pata debe ser del mismo tamaño", () => {
    const spx = (o: Partial<RawTrade> = {}) => t({ symbol: "SPXW261229P07380000", size: 200, asset_price: 7400, ...o });
    expect(comprasGrandes([spx({ size: 199 })], NOW).filas).toHaveLength(0);
    expect(comprasGrandes([spx()], NOW).filas).toHaveLength(1);
    expect(comprasGrandes([t({ size: 200 })], NOW).filas).toHaveLength(0);
    const otra = { symbol: "SPXW261229P07300000", side: "BIDSIDE" };
    expect(comprasGrandes([spx(), spx(otra)], NOW).filas).toHaveLength(0);
    expect(comprasGrandes([spx(), spx({ ...otra, size: 350 })], NOW).filas).toHaveLength(1);
  });
  it("avisos: espera 3 s y junta el mismo contrato dentro de 1 minuto", () => {
    const spx = (iso: string, size: number) => t({ symbol: "SPXW261229P07380000", size, premium: size * 100, asset_price: 7400, timestamp: iso });
    const raw = [spx("2026-12-29T20:59:00Z", 600), spx("2026-12-29T20:59:40Z", 400), spx("2026-12-29T20:59:59Z", 300)];
    const ops = comprasRecientes(raw, NOW);
    expect(ops.map((o) => o.contratos)).toEqual([600, 400]);
    const a = juntarAvisos([], ops, 1);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ activo: "SPX", tipo: "put", strike: 7380, contratos: 1000, operaciones: 2 });
    expect(juntarAvisos(a, [{ ...ops[0], id: 99, t: ops[0].t + 120_000 }], 2)).toHaveLength(2);
  });
  it("repetición: el aviso sale al llegar el cursor, junta el minuto y se va a los 3 minutos", () => {
    const T = Date.parse("2026-12-29T15:00:00Z");
    const op = (seg: number, contratos: number) => ({ id: seg, symbol: "SPXW261229P07380000", activo: "SPX", tipo: "put" as const, strike: 7380, exp: "2026-12-29", contratos, prima: 1000, t: T + seg * 1000 });
    const ops = [op(10, 600), op(50, 400), op(300, 250)];
    expect(avisosRepeticion(ops, T)).toHaveLength(0);
    expect(avisosRepeticion(ops, T + 60_000)).toMatchObject([{ contratos: 1000, operaciones: 2 }]);
    expect(avisosRepeticion(ops, T + 240_000)).toHaveLength(0);
    expect(avisosRepeticion(ops, T + 300_000)).toMatchObject([{ contratos: 250 }]);
  });
  it("operaciones chicas no se suman para llegar a 2,000", () => {
    expect(comprasGrandes([t({ size: 1500 }), t({ size: 1500 })], NOW).filas).toHaveLength(0);
  });
  it("solo compras: bid y medio fuera", () => {
    const r = comprasGrandes([t({ side: "AT_BID" }), t({ side: "MIDMKT" }), t({ side: "ABOVE_ASK" })], NOW);
    expect(r.conteo.porLado).toBe(2);
    expect(r.filas).toHaveLength(1);
  });
  it("fuera spreads por condición, contra simples y atadas a acciones", () => {
    const r = comprasGrandes([
      t({ trade_condition_id: 234, timestamp: "2026-12-29T15:00:00Z" }),
      t({ trade_condition_id: 236, timestamp: "2026-12-29T15:10:00Z" }),
      t({ trade_condition_id: 240, timestamp: "2026-12-29T15:20:00Z" }),
    ], NOW);
    expect(r.filas).toHaveLength(0);
    expect(r.conteo).toMatchObject({ porSpread: 2, porAcciones: 1 });
  });
  it("otra pata del mismo activo en ≤ 2 s = spread, aunque esa pata sea una venta", () => {
    const pata = { symbol: "NVDA270104C00210000", side: "BIDSIDE" };
    expect(comprasGrandes([t(), t({ ...pata, timestamp: "2026-12-29T15:00:01.500Z" })], NOW).filas).toHaveLength(0);
    expect(comprasGrandes([t(), t({ ...pata, timestamp: "2026-12-29T15:00:05Z" })], NOW).filas).toHaveLength(1);
    expect(comprasGrandes([t(), t({ symbol: "TSLA270104C00400000", side: "BIDSIDE" })], NOW).filas).toHaveLength(1);
  });
  it("junta el mismo contrato, no repite ids y separa calls de puts", () => {
    const a = t({ size: 3000, price: 2, premium: 600_000 });
    const r = comprasGrandes([a, a, t({ size: 6000, price: 3, premium: 1_800_000, timestamp: "2026-12-29T16:00:00Z" }),
      t({ symbol: "SPXW261229P06900000", timestamp: "2026-12-29T17:00:00Z" })], NOW);
    expect(r.filas[0]).toMatchObject({ operaciones: 2, contratos: 9000, prima: 2_400_000, mayor: 6000, ultima: "2026-12-29T16:00:00Z" });
    expect(r.filas[0].precioProm).toBeCloseTo(2.667, 2);
    expect(r.filas[1]).toMatchObject({ activo: "SPX", tipo: "put", strike: 6900 });
    expect(r.puts.contratos).toBe(2500);
  });
  it("fuera lo muy dentro del dinero; lo OTM con delta 0 se queda", () => {
    const put = "NVDA270104P00250000";
    const r = comprasGrandes([t({ symbol: put, delta: -0.98 }), t({ symbol: put, delta: 0 }), t({ delta: 0, timestamp: "2026-12-29T16:00:00Z" })], NOW);
    expect(r.conteo.porMuyItm).toBe(2);
    expect(r.filas.map((f) => f.symbol)).toEqual(["NVDA270104C00200000"]);
  });
  it("índices 0 o 1 DTE (viernes → lunes = 1); acciones y ETFs hasta 7 días desde la operación", () => {
    const v = (underlying: string, expiration: string, timestamp = "2026-12-29T15:00:00Z") => venceCorto({ underlying, expiration, timestamp });
    expect(v("SPXW", "2026-12-29")).toBe(true);
    expect(v("SPXW", "2026-12-30")).toBe(true);
    expect(v("SPXW", "2026-12-31")).toBe(false);
    expect(v("SPXW", "2026-12-21", "2026-12-18T15:00:00Z")).toBe(true);
    expect(v("SPXW", "2026-12-22", "2026-12-18T15:00:00Z")).toBe(false);
    expect(v("SPY", "2027-01-05")).toBe(true);
    expect(v("GLD", "2027-01-06")).toBe(false);
    expect(v("NVDA", "2026-12-24", "2026-12-21T15:00:00Z")).toBe(true);
    expect(comprasGrandes([t({ symbol: "NVDA270115C00200000" })], NOW).conteo.porVencimiento).toBe(1);
  });
  it("apertura contra el OI", () => {
    const ap = (o: Partial<RawTrade>) => comprasGrandes([t(o)], NOW).filas[0].apertura;
    expect(ap({ open_interest: 100 })).toBe("nueva");
    expect(ap({ open_interest: 4000, volume: 5000 })).toBe("probable");
    expect(ap({ open_interest: 90_000 })).toBe("no_se_sabe");
  });
  it("sesiones en hora de NY, la más nueva primero", () => {
    expect(sesiones([t({ timestamp: "2026-12-28T20:00:00Z" }), t({ timestamp: "2026-12-30T01:00:00Z" })])).toEqual(["2026-12-29", "2026-12-28"]);
  });
});
