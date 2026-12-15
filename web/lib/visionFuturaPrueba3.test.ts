import { describe, expect, it } from "vitest";
import { esApertura, filtrarPrueba3, filtrarPrueba3ConRespaldo, filtrosDeUrl, minutosPrueba3, posicionesMM, PRUEBA3_DEFAULT } from "./visionFuturaPrueba3";
import type { PruebaTrade } from "./visionFuturaPrueba";

let nid = 1;
const tr = (o: Partial<PruebaTrade>): PruebaTrade => ({
  id: nid++, t: 1_000_000, sym: "X", strike: 7250, cp: "C", exp: "2026-12-09", price: 5, bid: 4.9, ask: 5, size: 200,
  premium: 100_000, spot: 7250, delta: 0.5, iv: 0.1, oi: 100, vol: 500, ...o,
});

describe("Prueba 3 · filtros", () => {
  it("quita por prima, contratos y cierres", () => {
    const f = { ...PRUEBA3_DEFAULT, minContratos: 100, sinSpreads: false };
    const { trades, conteo } = filtrarPrueba3([
      tr({ premium: 20_000 }),
      tr({ size: 50 }),
      tr({ oi: 5_000, vol: 1_000, size: 200 }),
      tr({}),
    ], f);
    expect(trades).toHaveLength(1);
    expect(conteo).toMatchObject({ total: 4, quedan: 1, porPrima: 1, porContratos: 1, porCierre: 1, porSpread: 0 });
  });

  it("quita las dos patas de un vertical aunque una sea chica", () => {
    // Vertical de crédito put: vende 7250 al bid y compra 7240 al ask, mismo tamaño y mismo segundo.
    const a = tr({ cp: "P", strike: 7250, price: 4.9, bid: 4.9, ask: 5, size: 300, premium: 147_000 });
    const b = tr({ cp: "P", strike: 7240, price: 3, bid: 2.9, ask: 3, size: 300, premium: 90_000, t: 1_000_500 });
    const solo = tr({ cp: "C", strike: 7300, size: 150, t: 2_000_000 });
    const { trades, conteo } = filtrarPrueba3([a, b, solo], PRUEBA3_DEFAULT);
    expect(trades.map((x) => x.id)).toEqual([solo.id]);
    expect(conteo.porSpread).toBe(2);
  });

  it("apertura: tamaño > OI o volumen > OI", () => {
    expect(esApertura({ size: 200, oi: 100, vol: 10 })).toBe(true);
    expect(esApertura({ size: 50, oi: 100, vol: 150 })).toBe(true);
    expect(esApertura({ size: 50, oi: 1_000, vol: 300 })).toBe(false);
    expect(esApertura({ size: 50, oi: 0, vol: 0 })).toBe(true);
  });

  it("filtros desde la URL", () => {
    expect(filtrosDeUrl(new URLSearchParams(""))).toEqual(PRUEBA3_DEFAULT);
    expect(filtrosDeUrl(new URLSearchParams("min=250000&ctos=100&ap=0&sp=1"))).toEqual({ minPremium: 250_000, minContratos: 100, soloAperturas: false, sinSpreads: true });
  });
});

describe("Prueba 3 · posición de los market makers", () => {
  const b = (o: Record<string, number>) => ({ largoCall: 0, cortoCall: 0, largoPut: 0, cortoPut: 0, ...o }) as never;
  it("es la contraparte del cliente, con su rol según el lado del precio", () => {
    const mm = posicionesMM([
      { strike: 7300, buckets: b({ largoCall: 500, cortoCall: 100 }) }, // clientes compran calls → MM corto
      { strike: 7280, buckets: b({ cortoCall: 400 }) }, // clientes venden calls → MM largo = resistencia
      { strike: 7200, buckets: b({ cortoPut: 300 }) }, // clientes venden puts → MM largo puts = piso
      { strike: 7180, buckets: b({ largoPut: 700 }) }, // clientes compran puts → MM corto puts = acelera abajo
      { strike: 7150, buckets: b({}) },
    ], 7250);
    expect(mm.map((x) => [x.strike, x.calls, x.puts, x.rol])).toEqual([
      [7300, -400, 0, "acelera_arriba"],
      [7280, 400, 0, "resistencia"],
      [7200, 0, 300, "piso"],
      [7180, 0, -700, "acelera_abajo"],
    ]);
  });
});

describe("Prueba 3 · minutos para Ventas/Compras", () => {
  it("agrupa por strike y minuto con el agresor estricto", () => {
    const m = minutosPrueba3([
      tr({ t: 60_000 * 10 + 5_000, cp: "C", price: 5, bid: 4.9, ask: 5, size: 200 }),
      tr({ t: 60_000 * 10 + 30_000, cp: "P", price: 4.9, bid: 4.9, ask: 5, size: 300 }),
      tr({ t: 60_000 * 11, cp: "C", price: 4.95, bid: 4.9, ask: 5, size: 50 }),
    ]);
    expect(m).toEqual([[7250, [
      { t: 600, cA: 200, cB: 0, cV: 200, pA: 0, pB: 300, pV: 300 },
      { t: 660, cA: 0, cB: 0, cV: 50, pA: 0, pB: 0, pV: 0 },
    ]]]);
  });
});

describe("Prueba 3 · respaldo", () => {
  // Trades sueltos en strikes y segundos distintos para que no formen spreads.
  const muchos = (n: number, o: Partial<PruebaTrade>) => Array.from({ length: n }, (_, i) => tr({ strike: 7000 + i * 5, t: 1_000_000 + i * 60_000, ...o }));

  it("no toca los filtros si alcanza", () => {
    const r = filtrarPrueba3ConRespaldo(muchos(30, { premium: 60_000 }), PRUEBA3_DEFAULT);
    expect(r.respaldo).toBe(false);
    expect(r.usados.minPremium).toBe(50_000);
    expect(r.trades).toHaveLength(30);
  });

  it("baja la prima a $10K al abrir, cuando no entra dinero grande", () => {
    const r = filtrarPrueba3ConRespaldo([...muchos(3, { premium: 60_000 }), ...muchos(30, { premium: 20_000, t: 9_000_000 })], PRUEBA3_DEFAULT);
    expect(r.respaldo).toBe(true);
    expect(r.usados.minPremium).toBe(10_000);
    expect(r.usados.soloAperturas).toBe(true);
    expect(r.trades.length).toBeGreaterThanOrEqual(25);
  });

  it("si ni con $10K alcanza, quita solo aperturas", () => {
    const r = filtrarPrueba3ConRespaldo(muchos(30, { premium: 20_000, oi: 5_000, vol: 1_000 }), PRUEBA3_DEFAULT);
    expect(r.usados).toMatchObject({ minPremium: 10_000, soloAperturas: false });
    expect(r.trades).toHaveLength(30);
  });
});
