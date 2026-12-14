import { describe, expect, it } from "vitest";
import { bearFlow, GN_TUNING, gnDay, pickTarget, regimeOpen, type Contract, type GnTick, type SpxBar } from "./gammaNegativa";

const open = 1_000_000 * 60; // inicio de la sesión (s)
const tick = (min: number, netGex: number, spot = 7000, flip: number | null = 7100, rows: GnTick["rows"] = []): GnTick =>
  ({ time: open + min * 60, spot: { spx: spot }, netGex, flip, rows });

describe("gamma negativa · puerta", () => {
  it("solo con GEX negativo, debajo del flip y sin que la gamma negativa se vaya", () => {
    expect(regimeOpen([tick(0, -5e9)], open + 60 * 60)).toBe(true);
    expect(regimeOpen([tick(0, 2e9)], open + 60 * 60)).toBe(false);
    expect(regimeOpen([tick(0, -5e9, 7150, 7100)], open + 60 * 60)).toBe(false);
    // de −10B a −5B en 30 min: se está yendo
    expect(regimeOpen([tick(0, -10e9), tick(30, -5e9)], open + 31 * 60)).toBe(false);
    expect(regimeOpen([tick(0, -10e9), tick(30, -9e9)], open + 31 * 60)).toBe(true);
  });
});

describe("gamma negativa · objetivo y flujo", () => {
  it("objetivo = strike con GEX más negativo a 10–60 pts en la dirección", () => {
    const tk = tick(0, -5e9, 7000, 7100, [{ spx: 6995, netGex: -9e9 }, { spx: 6980, netGex: -2e9 }, { spx: 6960, netGex: -4e9 }, { spx: 7020, netGex: -8e9 }]);
    expect(pickTarget(tk, 7000, "bajista").target).toBe(6960);
    expect(pickTarget(tk, 7000, "alcista").target).toBe(7020);
    expect(pickTarget(tick(0, -5e9), 7000, "bajista")).toEqual({ target: 6975, gex: null });
  });
  it("flujo bajista = puts compradas − calls compradas", () => {
    const cs: Contract[] = [
      { type: "put", strike: 7000, bars: [{ time: open, open: 1, high: 1, low: 1, close: 1, askVolume: 50, bidVolume: 10 }] },
      { type: "call", strike: 7005, bars: [{ time: open, open: 1, high: 1, low: 1, close: 1, askVolume: 5, bidVolume: 20 }] },
    ];
    expect(bearFlow(cs, 7000, open, open + 60, 25)).toBe(40 + 15);
  });
});

describe("gamma negativa · día completo", () => {
  it("ruptura bajista → compra puts, uno sale al llegar al objetivo y el otro en 3×", () => {
    // SPX plano en 7000 los primeros 60 min y luego cae 3 pts por minuto.
    const spx: SpxBar[] = [];
    for (let m = 0; m < 390; m++) {
      const p = m < 60 ? 7000 : Math.max(6900, 7000 - 3 * (m - 60));
      spx.push({ time: open + m * 60, high: p + 0.5, low: p - 0.5, close: p });
    }
    const ticks = [tick(0, -5e9, 7000, 7100, [{ spx: 6950, netGex: -6e9 }])];
    // Put 6990: $1 hasta el min 70, luego sube $0.30 por minuto. Compras al ask en la caída.
    const bars = [];
    for (let m = 0; m < 390; m++) {
      const px = m <= 70 ? 1 : 1 + (m - 70) * 0.3;
      bars.push({ time: open + m * 60, open: px, high: px, low: px, close: px, askVolume: m >= 60 ? 30 : 0, bidVolume: 0 });
    }
    const contracts: Contract[] = [{ type: "put", strike: 6990, bars }];
    const { trades } = gnDay("2026-12-10", open, ticks, spx, contracts, { ...GN_TUNING, pick: "precio" });
    expect(trades).toHaveLength(1);
    const tr = trades[0];
    expect(tr.dir).toBe("bajista");
    expect(tr.strike).toBe(6990);
    expect(tr.target).toBe(6950);
    expect(tr.legs.map((l) => l.why).sort()).toEqual(["llegó al objetivo", "límite 3×"]);
    expect(tr.pnlUsd).toBeGreaterThan(0);
  });
});
