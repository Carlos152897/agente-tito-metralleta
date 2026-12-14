import { describe, expect, it } from "vitest";
import { accionP4, charmP4, expirySec, imanesP4, netGexBn, perfilP4, ventanaImanP4, type P4Input, type P4Strike } from "./visionFuturaPrueba4";
import { bsGamma } from "./blackScholes";
import type { StrikeMinute } from "./visionFuturaVolumeDelta";

const OPEN = expirySec("2026-12-11") - 390 * 60;
const m = (t: number, x: Partial<StrikeMinute>): StrikeMinute => ({ t, cA: 0, cB: 0, cV: 0, pA: 0, pB: 0, pV: 0, ...x });
const s = (strike: number, gamma: number, extra: Partial<P4Strike> = {}): P4Strike => ({
  strike, gamma, delta: 0, charm: 0, gex: 0, netCalls: 0, netPuts: 0, compraCall: 0, ventaCall: 0, compraPut: 0, ventaPut: 0, ...extra,
});

describe("Prueba 4 (réplica de Sofía)", () => {
  it("ventana del imán: SPX ±50 pts, acciones ±5 %", () => {
    expect(ventanaImanP4("spx", 7000)).toBe(50);
    expect(ventanaImanP4("accion", 400)).toBeCloseTo(20);
    expect(ventanaImanP4("vix", 16)).toBeCloseTo(4);
  });

  it("imanes: máximo y mínimo de gamma dentro de ±50; fuera de la ventana no cuenta", () => {
    const p = [s(7100, 999), s(7045, 217), s(7035, 76), s(7060, -95.1), s(7050, -94.75), s(7010, -78.69)];
    const im = imanesP4(p, 7035.51, 50);
    expect(im.pos?.strike).toBe(7045);
    expect(im.neg?.strike).toBe(7060);
  });

  it("empate: gana el más cercano al spot y luego el strike menor", () => {
    expect(imanesP4([s(7050, 10), s(7030, 10)], 7035, 50).pos?.strike).toBe(7030);
    expect(imanesP4([s(7040, -10), s(7030, -10)], 7035, 50).neg?.strike).toBe(7030);
  });

  it("perfil gamma ÷ gamma de 1 contrato = contratos netos (calls + puts)", () => {
    const inp: P4Input = {
      minutes: new Map([[7000, [m(OPEN, { cA: 300, cB: 100, cV: 400, pA: 50, pB: 150, pV: 200 })]]]),
      iv: new Map([[7000, { c: 0.12, p: 0.13 }]]),
      sessionOpen: OPEN, expiry: expirySec("2026-12-11"),
    };
    const toT = OPEN + 1800;
    const [row] = perfilP4(inp, 7000, toT);
    const T = (inp.expiry - toT) / (365 * 86400);
    const g = bsGamma(7000, 7000, T, 0.12);
    expect(Math.round((row.gamma * 1e6) / (7000 * 7000) / g)).toBe(100); // (300−100) + (50−150)
    expect(row.netCalls).toBe(200);
    expect(row.netPuts).toBe(-100);
    expect(row.gex).toBeGreaterThan(0); // más volumen de calls que de puts
    expect(netGexBn([row])).toBeCloseTo(row.gex / 1e9);
  });

  it("minutos posteriores al corte no entran (nunca datos del futuro)", () => {
    const inp: P4Input = {
      minutes: new Map([[7000, [m(OPEN, { cA: 10 }), m(OPEN + 600, { cA: 1000 })]]]),
      iv: new Map(), sessionOpen: OPEN, expiry: expirySec("2026-12-11"),
    };
    expect(perfilP4(inp, 7000, OPEN + 300)[0].netCalls).toBe(10);
  });

  it("etiqueta con la tabla de Sofía", () => {
    expect(accionP4(s(1, 5, { delta: 1, netCalls: 40 })).accion).toBe("Compra call");
    expect(accionP4(s(1, -5, { delta: 1, netPuts: -30 }))).toEqual({ accion: "Venta put", n: 30 });
    expect(accionP4(s(1, 5, { delta: -1, netPuts: 20 })).accion).toBe("Compra put");
    expect(accionP4(s(1, -5, { delta: -1, netCalls: -9 }))).toEqual({ accion: "Venta call", n: 9 });
  });

  it("charm: pisos positivos abajo, techos negativos arriba, 2 por lado", () => {
    const p = [s(7060, 0, { charm: 2.82 }), s(7045, 0, { charm: -2.59 }), s(7010, 0, { charm: -2.33 }), s(7020, 0, { charm: 1 }), s(7015, 0, { charm: 3 }), s(7005, 0, { charm: 0.5 })];
    const c = charmP4(p, 7035.51, 40);
    expect(c.techos.map((x) => x.strike)).toEqual([7045]);
    expect(c.pisos.map((x) => x.strike)).toEqual([7015, 7020]);
  });
});
