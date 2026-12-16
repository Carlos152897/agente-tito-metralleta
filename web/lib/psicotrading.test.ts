import { describe, expect, it } from "vitest";
import { calcularSemana, storeVacio, type PerformanceStore, type TradePerf } from "./performance";
import { notaSemanal, patronesDeNota, semanaCerrada } from "./psicotrading";

const LUNES = "2026-12-14";
let n = 0;
const t = (fecha: string, pnl: number, x: Partial<TradePerf> = {}): TradePerf =>
  ({ id: `t${n++}`, fecha, instrumento: "MES", direccion: "short", contratos: 1, pnl, nota: "", ...x });
const semana = (trades: TradePerf[], limites: Record<string, number> = {}) => {
  const st: PerformanceStore = { ...storeVacio(), trades, limites, balances: { [LUNES]: 50000 } };
  return calcularSemana(st, LUNES, "2026-12-18");
};

describe("patronesDeNota", () => {
  it("lee la nota real de Carlos (16-dic) sin importar acentos ni faltas", () => {
    const p = patronesDeNota("Me antcipe el movimiento he hice over trading.... todo fue emocional porque mi limite era 500 dolares de perdida");
    expect(p).toEqual(expect.arrayContaining(["emocional", "overtrading", "anticipacion", "limite"]));
  });
  it("distingue 'seguí mi plan' de 'no seguí mi plan'", () => {
    expect(patronesDeNota("Seguí mi plan y esperé la confirmación")).toEqual(expect.arrayContaining(["plan", "paciencia"]));
    expect(patronesDeNota("no seguí mi plan")).not.toContain("plan");
  });
});

describe("notaSemanal", () => {
  it("sin trades no hay nota", () => {
    expect(notaSemanal(semana([]), true)).toBeNull();
  });

  it("romper el límite baja la calificación y es lo primero a corregir", () => {
    const nota = notaSemanal(semana([t("2026-12-16", -1214, { nota: "todo fue emocional, over trading" })], { [LUNES]: 500 }), true)!;
    expect(["D", "F"]).toContain(nota.calificacion);
    expect(nota.corregir[0].texto).toMatch(/Miércoles.*\$1,214.*\$500.*\$714/);
    expect(nota.costoEmocional).toBe(1214);
    expect(nota.reglas.length).toBeGreaterThan(0);
    expect(nota.reglas.length).toBeLessThanOrEqual(3);
    expect(nota.pregunta).toMatch(/límite/);
  });

  it("una semana disciplinada saca A aunque tenga una pérdida chica", () => {
    const nota = notaSemanal(semana([
      t("2026-12-14", 300, { plan: true, emocion: "tranquilo", nota: "seguí mi plan" }),
      t("2026-12-15", -120, { plan: true, emocion: "tranquilo", nota: "stop respetado, esperé la vela" }),
      t("2026-12-16", 250, { plan: true, emocion: "confiado", nota: "paciencia" }),
    ], { [LUNES]: 500 }), true)!;
    expect(nota.calificacion).toBe("A");
    expect(nota.corregir).toHaveLength(0);
    expect(nota.fortalezas.join(" ")).toMatch(/límite/);
    expect(nota.plan).toMatchObject({ si: 3, no: 0, pnlSi: 430 });
  });

  it("detecta revancha: segundo trade más grande después de perder", () => {
    const nota = notaSemanal(semana([
      t("2026-12-15", -200, { contratos: 1 }),
      t("2026-12-15", -300, { contratos: 3, emocion: "revancha" }),
    ], { [LUNES]: 1000 }), false)!;
    expect(nota.corregir.some((c) => /más contratos/.test(c.texto))).toBe(true);
    expect(nota.emociones[0]).toMatchObject({ id: "revancha", veces: 1, pnl: -300 });
  });

  it("cuenta lo perdido fuera de plan", () => {
    const nota = notaSemanal(semana([t("2026-12-17", -180, { plan: false }), t("2026-12-18", 200, { plan: true })], { [LUNES]: 500 }), true)!;
    expect(nota.plan).toMatchObject({ no: 1, pnlNo: -180 });
    expect(nota.costoEmocional).toBe(180);
  });
});

describe("semanaCerrada", () => {
  it("cierra el viernes a las 4 pm de Nueva York", () => {
    expect(semanaCerrada(LUNES, new Date("2026-12-18T20:59:00Z"))).toBe(false); // 15:59 NY
    expect(semanaCerrada(LUNES, new Date("2026-12-18T21:00:00Z"))).toBe(true); // 16:00 NY
    expect(semanaCerrada(LUNES, new Date("2026-12-16T15:00:00Z"))).toBe(false);
    expect(semanaCerrada("2026-12-07", new Date("2026-12-16T15:00:00Z"))).toBe(true);
  });
});
