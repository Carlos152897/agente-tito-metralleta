// Fallas de la vista Prueba (1-dic, Carlos: "quiero que siempre se muestre"). Sin red ni disco reales.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./marketsnackCookie", () => ({ loadCookie: async () => "prueba=1" }));
vi.mock("fs", async (orig) => {
  const real = await orig<typeof import("fs")>();
  const fake = { ...real, existsSync: () => false, mkdirSync: () => undefined, writeFileSync: () => undefined, renameSync: () => undefined };
  return { ...fake, default: fake };
});

import { backupPositions, buildLadder, hasAggressor, keepPrevious, netContractsBy, type PruebaTrade } from "./visionFuturaPrueba";

const NOW = Date.parse("2026-12-01T15:30:00Z"); // 10:30 NY
const raw = (id: number, ms: number) => ({
  id, symbol: "SPXW261201C07350000", price: 1.1, size: 100, bid_price: 1, ask_price: 1.1, premium: 11_000,
  delta: 0.5, implied_volatility: 0.15, open_interest: 0, volume: 100, timestamp: new Date(ms).toISOString(), asset_price: 7345,
});
const page = (list: unknown[]) => new Response(JSON.stringify({ list, meta: {} }), { status: 200 });

describe("colector: fallas de MarketSnack", () => {
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("una consulta colgada no detiene la respuesta: devuelve lo que haya en ~8 s", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    const { loadPruebaFeed, PRUEBA_DATA_TUNING } = await import("./visionFuturaPruebaData");
    const p = loadPruebaFeed("SPX", NOW);
    await vi.advanceTimersByTimeAsync(PRUEBA_DATA_TUNING.tailWaitMs + 100);
    expect((await p).trades).toEqual([]);
  });

  it("dos pantallas a la vez comparten la misma cola", async () => {
    const f = vi.fn((_url: string) => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", f);
    const { loadPruebaFeed, PRUEBA_DATA_TUNING } = await import("./visionFuturaPruebaData");
    const ps = [loadPruebaFeed("SPX", NOW), loadPruebaFeed("SPX", NOW)];
    await vi.advanceTimersByTimeAsync(100);
    expect(f.mock.calls.filter(([u]) => !decodeURIComponent(u).includes("[lte]=2026")).length).toBe(1);
    await vi.advanceTimersByTimeAsync(PRUEBA_DATA_TUNING.tailWaitMs + 100);
    await Promise.all(ps);
  });

  it("si falla la red, conserva los trades y se recupera solo", async () => {
    let mode: "ok" | "red" = "ok";
    let id = 1;
    vi.stubGlobal("fetch", vi.fn(async () => {
      if (mode === "red") throw new TypeError("fetch failed");
      return page([raw(id++, Date.now() - 60_000)]);
    }));
    const { loadPruebaFeed } = await import("./visionFuturaPruebaData");
    const n1 = (await loadPruebaFeed("SPX", NOW)).trades.length;
    expect(n1).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(15_000);
    mode = "red";
    const p = loadPruebaFeed("SPX", Date.now());
    await vi.advanceTimersByTimeAsync(9_000);
    const bad = await p;
    expect(bad.trades.length).toBeGreaterThanOrEqual(n1);
    expect(bad.error).toContain("no respondió");
    mode = "ok";
    const before = bad.trades.length;
    await vi.advanceTimersByTimeAsync(15_000);
    const good = await loadPruebaFeed("SPX", Date.now());
    expect(good.error).toBeNull();
    expect(good.trades.length).toBeGreaterThan(before);
  });

  it("cookie rechazada y luego renovada: vuelve a llenar sin reiniciar", async () => {
    let ok = false;
    let id = 1;
    vi.stubGlobal("fetch", vi.fn(async () => (ok ? page([raw(id++, Date.now() - 60_000)]) : new Response("", { status: 401 }))));
    const { loadPruebaFeed } = await import("./visionFuturaPruebaData");
    expect((await loadPruebaFeed("SPX", NOW)).cookieExpired).toBe(true);
    ok = true;
    await vi.advanceTimersByTimeAsync(31_000);
    await loadPruebaFeed("SPX", Date.now());
    await vi.advanceTimersByTimeAsync(1_000);
    const f = await loadPruebaFeed("SPX", Date.now());
    expect(f.cookieExpired).toBe(false);
    expect(f.trades.length).toBeGreaterThan(0);
    expect(f.segmentsDone).toBe(f.segmentsTotal);
  });
});

describe("respaldos de la pantalla", () => {
  it("las barras de respaldo llevan el neto y no inventan pisos, techos ni imanes", () => {
    const pos = backupPositions([{ strike: 7350, delta: 120 }, { strike: 7340, delta: -80 }, { strike: 7345, delta: 0 }]);
    const m = new Map(pos.map((p) => [p.strike, p]));
    const l = buildLadder(m, m, [7350, 7345, 7340], new Map(), 7345);
    expect(l.bars.map((b) => [b.strike, b.net])).toEqual([[7350, 120], [7340, -80]]);
    expect([l.techos, l.pisos, l.magnetPos, l.magnetNeg]).toEqual([[], [], null, null]);
  });

  it("una respuesta vacía no borra la del mismo día, pero sí cambia de día o de activo", () => {
    const a = { inst: "SPX", date: "2026-12-01", tradesTotal: 50 };
    expect(keepPrevious(a, { ...a, tradesTotal: 0 })).toBe(true);
    expect(keepPrevious(a, { ...a, tradesTotal: 60 })).toBe(false);
    expect(keepPrevious(a, { ...a, date: "2026-12-02", tradesTotal: 0 })).toBe(false);
    expect(keepPrevious(a, { ...a, inst: "TSLA", tradesTotal: 0 })).toBe(false);
  });

  it("solo cuenta como agresor la ventana actual", () => {
    expect(hasAggressor([{ strike: 1, buy: 0, sell: 0, prevBuy: 9, prevSell: 9 }])).toBe(false);
    expect(hasAggressor([{ strike: 1, buy: 0, sell: 1, prevBuy: 0, prevSell: 0 }])).toBe(true);
  });

  it("lado de respaldo del Imán GEX: compras − ventas de la ventana, sin los trades al mid", () => {
    const t = (over: Partial<PruebaTrade>) => ({ t: NOW, strike: 7350, price: 1.2, bid: 1, ask: 1.2, size: 10, ...over }) as PruebaTrade;
    const r = new Map(netContractsBy([
      t({}), t({ price: 1, size: 4 }), t({ price: 1.1, size: 99 }), t({ t: NOW - 300_000, size: 50 }), t({ t: NOW + 1, size: 50 }),
    ], NOW, 300_000));
    expect(r.get(7350)).toBe(6);
  });
});
