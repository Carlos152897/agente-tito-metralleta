import { describe, expect, it } from "vitest";
import { emptyPisoState, pisoLevelsFrom, pisoSummary, pisoUsd, stepPisoBreak, type PisoBar, type PisoState } from "./visionFuturaPisoBreak";

// 7-dic-2026 (horario de invierno): 9:30 NY = 14:30 UTC.
const T0 = Date.parse("2026-12-07T14:30:00Z");
const at = (min: number, sec = 0) => T0 + min * 60_000 + sec * 1000;

/** Velas por minuto desde las 9:30: [high, low, close]. Las lecturas cada 30 s ven el cierre de su minuto. */
type Path = (min: number) => [number, number, number];

function run(path: Path, opts: { regime?: "positivo" | "negativo"; until: number; piso?: number[]; noBars?: boolean; reading?: (min: number, sec: number) => number }) {
  let state: PisoState = emptyPisoState("2026-12-07");
  const levels = (opts.piso ?? [7250]).map((spx) => ({ spx, fuentes: ["Piso (Put Wall)"] }));
  const bars: PisoBar[] = [];
  for (let m = 0; m <= opts.until; m++) {
    for (const s of [0, 30]) {
      const now = at(m, s);
      const spot = opts.reading ? opts.reading(m, s) : path(m)[2];
      const r = stepPisoBreak(state, { now, spot, esBasis: 30, regime: opts.regime ?? "negativo", levels, bars: opts.noBars ? [] : bars, marketOpen: true });
      state = r.state;
    }
    const [high, low, close] = path(m);
    bars.push({ time: at(m) / 1000, high, low, close });
  }
  return state;
}

// Arriba 7,260 los primeros 5 min; desde las 9:35 a 7,247 (3 pts abajo del piso 7,250).
const breakAt5 = (after: (m: number) => [number, number, number] | null): Path => (m) => {
  if (m < 5) return [7261, 7259, 7260];
  return after(m) ?? [7248, 7246, 7247];
};

describe("Ruptura de piso simple", () => {
  it("1. con gamma positiva no entra", () => {
    const s = run(breakAt5(() => null), { regime: "positivo", until: 20 });
    expect(s.trades).toHaveLength(0);
  });

  it("2. la entrada es 1 minuto después de la señal y no antes", () => {
    const s1 = run(breakAt5(() => null), { until: 6 });
    // Abajo desde 9:35:00 → 1 min seguido a las 9:36:00 = señal; a las 9:36:30 sigue esperando.
    expect(s1.trades).toHaveLength(1);
    expect(s1.trades[0].signalAt).toBe(at(6));
    expect(s1.trades[0].status).toBe("esperando");
    const s2 = run(breakAt5(() => null), { until: 7 });
    const tr = s2.trades[0];
    expect(tr.status).toBe("abierta");
    expect(tr.entry).toBe(7247);
    expect(tr.stop).toBe(7259);
    expect(tr.target).toBe(7227);
    expect(tr.esBasis).toBe(30);
  });

  it("3. un pico dentro del minuto arriba del stop no saca la entrada si la vela cierra abajo", () => {
    const s = run(breakAt5((m) => (m === 9 ? [7265, 7246, 7250] : null)), { until: 12 });
    expect(s.trades[0].status).toBe("abierta");
  });

  it("4. una vela que cierra en el stop o arriba sale al cierre de esa vela (puede ser más de 12)", () => {
    const s = run(breakAt5((m) => (m >= 9 ? [7263, 7250, 7262] : null)), { until: 11 });
    const tr = s.trades[0];
    expect(tr.status).toBe("stop");
    expect(tr.exit).toBe(7262);
    expect(tr.points).toBe(-15);
    expect(tr.exitAt).toBe(at(10));
    expect(tr.usd).toBe(pisoUsd(-15, false));
  });

  it("5. un toque del objetivo dentro de la vela gana al precio del objetivo (aunque cierre en el stop)", () => {
    const s = run(breakAt5((m) => (m === 9 ? [7262, 7226, 7260] : null)), { until: 11 });
    const tr = s.trades[0];
    expect(tr.status).toBe("objetivo");
    expect(tr.exit).toBe(7227);
    expect(tr.points).toBe(20);
    expect(tr.usd).toBe(97.25); // (20 − 0.25) × 5 − 1.50
  });

  it("6. no entra dos veces en el mismo piso antes de 20 minutos", () => {
    // Stop a las 9:39; vuelve arriba y rompe otra vez a los 9:45 → mismo piso, solo actualiza la hora.
    const path: Path = (m) => {
      if (m < 5) return [7261, 7259, 7260];
      if (m < 9) return [7248, 7246, 7247];
      if (m < 12) return [7262, 7259, 7260];
      if (m < 30) return [7248, 7246, 7247];
      if (m < 33) return [7262, 7259, 7260];
      return [7248, 7246, 7247];
    };
    const s = run(path, { until: 40 });
    expect(s.trades).toHaveLength(2);
    expect(s.trades[0].lastSeenAt).toBeGreaterThan(at(12));
    expect(s.trades[1].signalAt - s.trades[0].signalAt).toBeGreaterThanOrEqual(20 * 60_000);
  });

  it("7. lo abierto sale a las 15:59 y no hay entradas nuevas después de las 15:30", () => {
    // Entrada a las 15:20 y se queda quieta; otra ruptura a las 15:40 ya no cuenta.
    const L = 350; // 15:20 = 9:30 + 350 min
    const path: Path = (m) => (m < L - 2 ? [7261, 7259, 7260] : m < L + 15 ? [7248, 7246, 7247] : m < L + 18 ? [7262, 7259, 7260] : [7248, 7246, 7247]);
    const s = run(path, { until: 389 });
    const real = s.trades.filter((t) => t.status !== "cancelada");
    expect(real).toHaveLength(1);
    // La de las 15:20 salió por stop al volver arriba (cierre 7,260 ≥ stop 7,259)…
    expect(real[0].status).toBe("stop");
    // …y sin señales después de las 15:30.
    expect(s.trades.every((t) => t.signalAt < at(360))).toBe(true);
  });

  it("7b. si sigue abierta a las 15:59 sale al precio de ese momento", () => {
    const L = 370; // 15:40
    const path: Path = (m) => (m < 355 ? [7261, 7259, 7260] : [7248, 7246, 7247]);
    const s = run(path, { until: 389 });
    expect(L).toBeGreaterThan(0);
    const tr = s.trades[0];
    expect(tr.status).toBe("cierre");
    expect(tr.exit).toBe(7247);
    expect(tr.exitAt).toBe(at(389));
  });

  it("dos pisos vecinos rotos a la vez = una sola entrada en el más cercano", () => {
    // Pisos 7,250 y 7,252: el precio a 7,247 rompe los dos (3 y 5 pts abajo).
    const s = run(breakAt5(() => null), { until: 8, piso: [7250, 7252] });
    expect(s.trades).toHaveLength(1);
    expect(s.trades[0].piso).toBe(7250);
  });

  it("sin velas el stop se revisa con cada lectura", () => {
    const reading = (m: number, sec: number) => (m < 5 ? 7260 : m === 9 && sec === 30 ? 7260 : 7247);
    const s = run(breakAt5(() => null), { until: 11, noBars: true, reading });
    expect(s.trades[0].status).toBe("stop");
    expect(s.trades[0].exit).toBe(7260);
  });

  it("no persigue: más de 8 pts abajo no da señal", () => {
    const s = run((m) => (m < 5 ? [7261, 7259, 7260] : [7241, 7239, 7240]), { until: 10 });
    expect(s.trades).toHaveLength(0);
  });

  it("$ por 1 /MES y resumen", () => {
    expect(pisoUsd(-12, false)).toBe(-64.0); // (−12 − 0.5) × 5 − 1.5
    expect(pisoUsd(20, true)).toBe(97.25);
    const sum = pisoSummary([
      { usd: 97.25, entry: 1 } as never, { usd: -64, entry: 1 } as never, { usd: null, entry: 1 } as never, { usd: null, entry: null } as never,
    ]);
    expect(sum).toEqual({ entradas: 3, ganadas: 1, perdidas: 1, usdCerrado: 33.25 });
  });

  it("fuentes: niveles clave piso + dealers piso en el mismo strike", () => {
    const lv = pisoLevelsFrom(
      [{ kind: "piso", label: "Piso (Put Wall)", spx: 7250 }, { kind: "resistencia", label: "Resistencia", spx: 7300 }],
      [{ role: "piso", spx: 7250 }, { role: "piso", spx: 7230 }],
    );
    expect(lv.find((l) => l.spx === 7250)?.fuentes).toEqual(["Piso (Put Wall)", "Dealers: piso"]);
    expect(lv).toHaveLength(2);
  });
});
