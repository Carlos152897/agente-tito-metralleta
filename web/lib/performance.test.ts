import { describe, it, expect } from "vitest";
import { aplicarAccion, calcularFondeo, calcularSemana, hoyNy, limiteDe, lunesDe, parseMonto, storeVacio, type AccionPerf, type PerformanceStore } from "./performance";

const LUN = "2026-12-14", MIE = "2026-12-16";
let n = 0;
const id = () => `t${++n}`;
const hacer = (s: PerformanceStore, a: AccionPerf, hoy = MIE) => {
  const r = aplicarAccion(s, a, hoy, id);
  if (!r.ok) throw new Error(r.error);
  return r.store;
};
const trade = (fecha: string, pnl: number, x: { id?: string } = {}): AccionPerf =>
  ({ accion: "trade", trade: { fecha, pnl, instrumento: "nq", direccion: "long", contratos: 1, nota: "", ...x } });

describe("fechas y montos", () => {
  it("lunes de la semana, también en fin de semana y cruzando el año", () => {
    expect(lunesDe(MIE)).toBe(LUN);
    expect(lunesDe("2026-12-20")).toBe(LUN);
    expect(lunesDe("2027-01-01")).toBe("2026-12-28");
  });
  it("hoy es el día de Nueva York", () => {
    expect(hoyNy(new Date("2026-12-17T04:30:00Z"))).toBe(MIE);
  });
  it("parseMonto", () => {
    expect(parseMonto("$1,250.50")).toBe(1250.5);
    expect(parseMonto("250,50")).toBe(250.5);
    expect(parseMonto("50,000")).toBe(50000);
    expect(parseMonto("-250")).toBe(-250);
    expect(parseMonto("")).toBeNull();
    expect(parseMonto("12a")).toBeNull();
    expect(parseMonto("1,2,3")).toBeNull();
  });
});

describe("balance por día", () => {
  it("el balance final de un día es el inicial del siguiente", () => {
    let s = hacer(storeVacio(), { accion: "balance", lunes: LUN, monto: 50000 });
    s = hacer(s, trade("2026-12-15", 500));
    s = hacer(s, trade("2026-12-15", -100));
    s = hacer(s, trade(MIE, -250));
    const w = calcularSemana(s, LUN, MIE);
    expect(w.dias.map((d) => [d.balanceInicial, d.balanceFinal])).toEqual([[50000, 50000], [50000, 50400], [50400, 50150], [50150, 50150], [50150, 50150]]);
    expect([w.ganancias, w.perdidas, w.pnl, w.ganadores, w.perdedores]).toEqual([500, 350, 150, 1, 2]);
    expect(w.winRate).toBeCloseTo(1 / 3);
    expect(w.dias[2].limiteAlcanzado).toBe(true);
    expect(w.dias[2].riesgoRestante).toBe(0);
    expect(w.dias[3].futuro).toBe(true);
  });
  it("la semana siguiente arrastra el balance, salvo que se ponga a mano (retiro)", () => {
    let s = hacer(storeVacio(), { accion: "balance", lunes: LUN, monto: 50000 });
    s = hacer(s, trade("2026-12-15", 400));
    expect(calcularSemana(s, "2026-12-21", MIE).balanceInicial).toBe(50400);
    s = hacer(s, { accion: "balance", lunes: "2026-12-21", monto: 49000 });
    expect(calcularSemana(s, "2026-12-28", MIE).balanceInicial).toBe(49000);
    s = hacer(s, { accion: "balance", lunes: "2026-12-21", monto: null });
    expect(calcularSemana(s, "2026-12-21", MIE).balanceInicial).toBe(50400);
  });
  it("sin balance no inventa uno, pero sí suma el P&L", () => {
    const w = calcularSemana(hacer(storeVacio(), trade(LUN, 120)), LUN, MIE);
    expect(w.balanceFinal).toBeNull();
    expect(w.pnl).toBe(120);
  });
});

describe("prueba de fondeo", () => {
  const con = (...dias: [string, number][]) => dias.reduce((s, [f, p]) => hacer(s, trade(f, p)), hacer(storeVacio(), { accion: "balance", lunes: LUN, monto: 50000 }));
  it("un día de +352: los números de la hoja de Carlos", () => {
    const f = calcularFondeo(con([LUN, 352]), MIE)!;
    expect([f.profit, f.balance, f.consistencia, f.necesario, f.falta, f.maximoDia, f.diasMinimos, f.pisoCuenta]).toEqual([352, 50352, 1, 3000, 2648, 1500, 2, 48352]);
    expect(f.minimoDia).toBe(1324);
  });
  it("con pérdidas acumuladas no hay consistencia y faltan más días", () => {
    const f = calcularFondeo(con([LUN, 352], ["2026-12-15", -1203], [MIE, 373.5]), MIE)!;
    expect([f.profit, f.consistencia, f.falta, f.diasMinimos, f.maximoHoy, f.margen]).toEqual([-477.5, null, 3477.5, 3, 1126.5, 1170.5]);
  });
  it("un día de más de 1,500 sube lo necesario", () => {
    const f = calcularFondeo(con([LUN, 2000]), MIE)!;
    expect([f.necesario, f.falta, f.maximoDia, f.paso]).toEqual([4000, 2000, 2000, false]);
  });
  it("pasa con 1,500 + 1,500 y sin balance no calcula", () => {
    expect(calcularFondeo(con([LUN, 1500], ["2026-12-15", 1500]), MIE)!.paso).toBe(true);
    expect(calcularFondeo(storeVacio(), MIE)).toBeNull();
  });
});

describe("reglas", () => {
  it("máximo 2 trades por día; editar uno existente sí se puede", () => {
    let s = hacer(hacer(storeVacio(), trade(MIE, 100)), trade(MIE, -50));
    expect(aplicarAccion(s, trade(MIE, 10), MIE, id)).toEqual({ ok: false, error: "Máximo 2 trades por día." });
    s = hacer(s, trade(MIE, 300, { id: s.trades[0].id }));
    expect(s.trades.map((t) => t.pnl)).toEqual([300, -50]);
    // Mover un trade de otro día a uno lleno también se rechaza.
    s = hacer(s, trade(LUN, 5));
    expect(aplicarAccion(s, trade(MIE, 5, { id: s.trades[2].id }), MIE, id).ok).toBe(false);
  });
  it("rechaza fin de semana, futuro y números raros", () => {
    for (const a of [trade("2026-12-13", 1), trade("2026-12-17", 1), trade(MIE, NaN), trade("2026-02-30", 1)]) expect(aplicarAccion(storeVacio(), a, MIE, id).ok).toBe(false);
  });
  it("el límite es 250 y cambiarlo no reescribe días pasados", () => {
    expect(limiteDe(storeVacio(), MIE)).toBe(250);
    const s = hacer(storeVacio(), { accion: "limite", monto: 400 });
    expect(limiteDe(s, "2026-12-15")).toBe(250);
    expect(limiteDe(s, MIE)).toBe(400);
    expect(limiteDe(s, "2026-12-30")).toBe(400);
    expect(aplicarAccion(s, { accion: "limite", monto: 0 }, MIE, id).ok).toBe(false);
  });
  it("las ganancias no agrandan el riesgo restante", () => {
    const d = calcularSemana(hacer(storeVacio(), trade(MIE, 800)), LUN, MIE).dias[2];
    expect(d.riesgoRestante).toBe(250);
  });
});
