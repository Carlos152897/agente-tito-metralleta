import { describe, it, expect } from 'vitest';
import { normCdf, probToque, sigmaPuntos, calcularZonas, brier } from './visionFuturaZonas';

const ahora = Date.UTC(2026, 11, 14, 17, 0); // 12:00 NY
const venc = Date.UTC(2026, 11, 14, 21, 0);  // 16:00 NY

describe('normCdf', () => {
  it('valores conocidos', () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 6);
    expect(normCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normCdf(-1)).toBeCloseTo(0.1587, 3);
  });
});

describe('probToque', () => {
  it('a 1σ ≈ 31.7%, a 0 = 100%, tope 99%', () => {
    expect(probToque(10, 10)).toBeCloseTo(0.3173, 3);
    expect(probToque(0, 10)).toBe(1);
    expect(probToque(0.001, 10)).toBe(0.99);
  });
  it('más lejos = menos probable', () => {
    expect(probToque(30, 20)).toBeLessThan(probToque(10, 20));
  });
});

describe('sigmaPuntos con respaldo', () => {
  const base = { spot: 7000, ahoraMs: ahora, vencimientoMs: venc };
  it('straddle primero', () => {
    expect(sigmaPuntos({ ...base, straddleAtm: 24, ivAtm: 0.2 })).toEqual({ sigma: 30, fuente: 'straddle' });
  });
  it('IV si no hay straddle', () => {
    const r = sigmaPuntos({ ...base, ivAtm: 0.15 });
    expect(r.fuente).toBe('iv');
    expect(r.sigma!).toBeCloseTo(7000 * 0.15 * Math.sqrt(4 / 24 / 365), 4);
  });
  it('VIX al final, y ninguna', () => {
    expect(sigmaPuntos({ ...base, vix: 16 }).fuente).toBe('vix');
    expect(sigmaPuntos(base)).toEqual({ sigma: null, fuente: 'ninguna' });
  });
});

describe('calcularZonas', () => {
  const niveles = [
    { strike: 7050, fuente: 'techo' as const },
    { strike: 7050, fuente: 'imanMas' as const },
    { strike: 7020, fuente: 'charmMenos' as const },
    { strike: 6980, fuente: 'magneto' as const },
    { strike: 6950, fuente: 'piso' as const },
    { strike: 6500, fuente: 'piso' as const }, // fuera de rango
  ];
  it('confluencia, rango y orden', () => {
    const r = calcularZonas({ spot: 7000, ahoraMs: ahora, vencimientoMs: venc, straddleAtm: 24, niveles });
    expect(r.sigmaPts).toBe(30);
    expect(r.zonas.map(z => z.strike)).toEqual([7020, 6980]); // 7050/6950 > 1.5σ = 45
    const r2 = calcularZonas({ spot: 7000, ahoraMs: ahora, vencimientoMs: venc, straddleAtm: 24, niveles, rangoSigma: 2 });
    expect(r2.zonas.map(z => z.strike)).toEqual([7050, 7020, 6980, 6950]);
    const z7050 = r2.zonas.find(z => z.strike === 7050)!;
    expect(z7050.fuentes.sort()).toEqual(['imanMas', 'techo']);
    expect(z7050.puntaje).toBeCloseTo((2.5 + 2) * 1.25, 6);
    expect(z7050.etiqueta).toBe(`7,050 · ${Math.round(probToque(50, 30) * 100)}%`);
  });
  it('tocado no fija el % en 100: sigue siendo el de ahora desde el spot', () => {
    const velas = [{ t: ahora - 60_000, h: 7021, l: 7015 }];
    const antes = calcularZonas({ spot: 7000, ahoraMs: ahora, vencimientoMs: venc, straddleAtm: 24, niveles, velas, primeraMarca: { 7020: ahora - 120_000 } });
    const z = antes.zonas.find(q => q.strike === 7020)!;
    expect(z.tocado).toBe(true);
    expect(z.probAjustada).toBeCloseTo(probToque(20, 30), 6);
    // Se acerca el precio → sube; está parado en el nivel → 1.
    const p = (spot: number) => calcularZonas({ spot, ahoraMs: ahora, vencimientoMs: venc, straddleAtm: 24, niveles, velas, primeraMarca: { 7020: ahora - 120_000 } }).zonas.find(q => q.strike === 7020)!.probAjustada!;
    expect(p(7010)).toBeGreaterThan(p(7000));
    expect(p(7010)).toBeLessThan(1);
    expect(p(7020)).toBe(1);
    const despues = calcularZonas({ spot: 7000, ahoraMs: ahora, vencimientoMs: venc, straddleAtm: 24, niveles, velas, primeraMarca: { 7020: ahora } });
    expect(despues.zonas.find(z => z.strike === 7020)!.tocado).toBe(false);
  });
  it('sesgo de flujo mueve máx ±10 pp', () => {
    const neutro = calcularZonas({ spot: 7000, ahoraMs: ahora, vencimientoMs: venc, straddleAtm: 24, niveles });
    const compras = calcularZonas({ spot: 7000, ahoraMs: ahora, vencimientoMs: venc, straddleAtm: 24, niveles, sesgoFlujo: 1 });
    const a = (r: typeof neutro, k: number) => r.zonas.find(z => z.strike === k)!.probAjustada!;
    expect(a(compras, 7020) - a(neutro, 7020)).toBeCloseTo(0.10, 6);
    expect(a(compras, 6980) - a(neutro, 6980)).toBeCloseTo(-0.10, 6);
  });
  it('sin σ: zonas sin % y aviso', () => {
    const r = calcularZonas({ spot: 7000, ahoraMs: ahora, vencimientoMs: venc, niveles });
    expect(r.aviso).toMatch(/sin probabilidad/);
    expect(r.zonas.every(z => z.probAjustada === null)).toBe(true);
    expect(r.zonas.length).toBeGreaterThan(0);
  });
});

describe('brier', () => {
  it('calibración', () => {
    expect(brier([])).toBeNull();
    expect(brier([{ prob: 1, tocado: true }, { prob: 0, tocado: false }])).toBe(0);
    expect(brier([{ prob: 0.5, tocado: true }])).toBe(0.25);
  });
});
