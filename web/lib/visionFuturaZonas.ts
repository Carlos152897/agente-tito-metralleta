// Motor puro: Zonas de interés con probabilidad de toque.
// Sin fetch, sin disco. Imports relativos solamente.

export type FuenteNivel =
  | 'magneto' | 'imanMas' | 'imanMenos' | 'techo' | 'piso'
  | 'flip' | 'maxPain' | 'charmMas' | 'charmMenos'
  | 'dealerTecho' | 'dealerPiso' | 'poc' | 'flujo';

export const PESOS: Record<FuenteNivel, number> = {
  magneto: 3, techo: 2.5, piso: 2.5, imanMas: 2, imanMenos: 2,
  flip: 1.5, charmMas: 1.5, charmMenos: 1.5, dealerTecho: 1.5, dealerPiso: 1.5,
  maxPain: 1, poc: 1, flujo: 1,
};

export interface NivelEntrada {
  strike: number;
  fuente: FuenteNivel;
  /** Fuerza relativa 0..1 (ej. |GEX| ÷ mayor |GEX|). Default 1. */
  fuerza?: number;
}

export interface Vela { t: number; h: number; l: number }

export interface ZonasInput {
  spot: number;
  ahoraMs: number;
  vencimientoMs: number;
  straddleAtm?: number | null;   // precio del straddle ATM (pts)
  ivAtm?: number | null;         // decimal, ej. 0.14
  vix?: number | null;           // ej. 16.2
  niveles: NivelEntrada[];
  velas?: Vela[];                // velas 1 min del día
  /** ms en que cada strike se marcó por primera vez hoy */
  primeraMarca?: Record<number, number>;
  /** Sesgo del agresor 15 min, −1 (ventas) … 1 (compras). */
  sesgoFlujo?: number | null;
  paso?: number;                 // cuadrícula de strikes (SPX 5, NDX 20)
  porLado?: number;              // default 3
  rangoSigma?: number;           // default 1.5
}

export interface Zona {
  strike: number;
  lado: 'arriba' | 'abajo';
  distancia: number;
  fuentes: FuenteNivel[];
  puntaje: number;
  probBase: number | null;      // 0..1, del modelo de toque desde el spot ACTUAL (1 = el precio está en el nivel)
  probAjustada: number | null;  // con sesgo de flujo (máx ±10 pp)
  tocado: boolean;              // ya se tocó hoy desde que se marcó (no cambia la probabilidad)
  tocadoMs: number | null;      // primer toque
  etiqueta: string;             // "7,200 · 44%"
}

export interface ZonasResultado {
  zonas: Zona[];
  sigmaPts: number | null;
  fuenteSigma: 'straddle' | 'iv' | 'vix' | 'ninguna';
  aviso: string | null;
}

const ANIO_S = 365 * 24 * 3600;
const MIN_S = 60;

/** CDF normal estándar (Zelen & Severo / A&S 26.2.17, error < 7.5e-8). */
export function normCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp(-x * x / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}

/** Movimiento esperado (1σ, en puntos) hasta el vencimiento, con respaldo. */
export function sigmaPuntos(i: Pick<ZonasInput, 'spot' | 'ahoraMs' | 'vencimientoMs' | 'straddleAtm' | 'ivAtm' | 'vix'>): { sigma: number | null; fuente: ZonasResultado['fuenteSigma'] } {
  if (i.straddleAtm && i.straddleAtm > 0) return { sigma: i.straddleAtm / 0.8, fuente: 'straddle' };
  const tAnios = Math.max(MIN_S, (i.vencimientoMs - i.ahoraMs) / 1000) / ANIO_S;
  if (i.ivAtm && i.ivAtm > 0) return { sigma: i.spot * i.ivAtm * Math.sqrt(tAnios), fuente: 'iv' };
  if (i.vix && i.vix > 0) return { sigma: i.spot * (i.vix / 100) * Math.sqrt(tAnios), fuente: 'vix' };
  return { sigma: null, fuente: 'ninguna' };
}

/** Probabilidad de TOCAR un nivel antes del vencimiento (principio de reflexión, sin deriva). */
export function probToque(distancia: number, sigma: number): number {
  if (distancia <= 0) return 1;
  if (!(sigma > 0)) return 0;
  return Math.min(0.99, 2 * (1 - normCdf(Math.abs(distancia) / sigma)));
}

function fmt(n: number): string {
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function calcularZonas(i: ZonasInput): ZonasResultado {
  const paso = i.paso ?? 5;
  const porLado = i.porLado ?? 3;
  const rango = i.rangoSigma ?? 1.5;
  const { sigma, fuente } = sigmaPuntos(i);

  // 1. Agrupar niveles por strike de la cuadrícula (confluencia).
  const grupos = new Map<number, { fuentes: Set<FuenteNivel>; puntaje: number }>();
  for (const n of i.niveles) {
    if (!Number.isFinite(n.strike)) continue;
    const k = Math.round(n.strike / paso) * paso;
    const g = grupos.get(k) ?? { fuentes: new Set<FuenteNivel>(), puntaje: 0 };
    if (!g.fuentes.has(n.fuente)) {
      g.fuentes.add(n.fuente);
      g.puntaje += PESOS[n.fuente] * Math.max(0, Math.min(1, n.fuerza ?? 1));
    }
    grupos.set(k, g);
  }

  // 2. Candidatos dentro del rango (±rango·σ; sin σ, ±3% del spot).
  const limite = sigma ? rango * sigma : i.spot * 0.03;
  const candidatos: Zona[] = [];
  for (const [strike, g] of grupos) {
    const distancia = Math.abs(strike - i.spot);
    if (distancia > limite) continue;
    const n = g.fuentes.size;
    const puntaje = g.puntaje * (1 + 0.25 * (n - 1));
    const lado: Zona['lado'] = strike >= i.spot ? 'arriba' : 'abajo';

    // 3. ¿Ya se tocó desde que se marcó?
    const desde = i.primeraMarca?.[strike] ?? i.ahoraMs;
    let tocadoMs: number | null = null;
    for (const v of i.velas ?? []) {
      if (v.t >= desde && v.l <= strike && strike <= v.h) { tocadoMs = v.t; break; }
    }
    if (tocadoMs === null && distancia <= 0.5) tocadoMs = i.ahoraMs;
    const tocado = tocadoMs !== null;

    let probBase: number | null = null;
    let probAjustada: number | null = null;
    // El % es SIEMPRE el de ahora, desde el spot actual: haberlo tocado antes no lo deja fijo en 100 %
    // (`tocado` queda como dato aparte). Solo vale 1 mientras el precio está parado en el nivel.
    if (distancia <= 0.5) { probBase = 1; probAjustada = 1; }
    else if (sigma) {
      probBase = probToque(distancia, sigma);
      const s = Math.max(-1, Math.min(1, i.sesgoFlujo ?? 0));
      const haciaZona = lado === 'arriba' ? s : -s;
      probAjustada = Math.min(0.99, Math.max(0.01, probBase + 0.10 * haciaZona));
    }
    const pct = probAjustada === null ? '' : ` · ${Math.round(probAjustada * 100)}%`;
    candidatos.push({
      strike, lado, distancia, fuentes: [...g.fuentes], puntaje,
      probBase, probAjustada, tocado, tocadoMs,
      etiqueta: `${fmt(strike)}${pct}`,
    });
  }

  // 4. Top N por lado según puntaje (desempate: más cerca, luego strike más bajo).
  const orden = (a: Zona, b: Zona) =>
    b.puntaje - a.puntaje || a.distancia - b.distancia || a.strike - b.strike;
  const arriba = candidatos.filter(z => z.lado === 'arriba').sort(orden).slice(0, porLado);
  const abajo = candidatos.filter(z => z.lado === 'abajo').sort(orden).slice(0, porLado);
  const zonas = [...arriba, ...abajo].sort((a, b) => b.strike - a.strike);

  const aviso = sigma
    ? null
    : 'Sin straddle, IV ni VIX: se muestran las zonas sin probabilidad.';
  return { zonas, sigmaPts: sigma, fuenteSigma: fuente, aviso };
}

/** Calibración: Brier score de las lecturas guardadas (0 = perfecto, 0.25 = moneda). */
export function brier(lecturas: { prob: number; tocado: boolean }[]): number | null {
  if (!lecturas.length) return null;
  return lecturas.reduce((s, l) => s + (l.prob - (l.tocado ? 1 : 0)) ** 2, 0) / lecturas.length;
}
