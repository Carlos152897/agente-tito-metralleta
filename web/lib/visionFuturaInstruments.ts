// Instrumentos de VisionFutura (Carlos, oct 2026: "algo así como el selector de
// Agente 0DTE: SPX con SPY y /ES, NQ con QQQ y /NQ transformado, y TSLA solo con
// el valor de la acción"). Todo lo que antes estaba fijo a SPX sale de acá.
//
// Escala: los umbrales del motor (toque 3 pts, scalp 3/3, ventana ±60, etc.) están
// calibrados para SPX. Para otro instrumento se multiplican por
//   escala = movimiento diario esperado del instrumento / movimiento diario de referencia de SPX
// (movimiento diario = precio × IV ATM / √252; referencia SPX = 80 pts). SPX usa
// escala 1 fija para no cambiar nada de lo ya calibrado y backtesteado.

/** Instrumentos con botón propio. */
export type FixedInstrumentId = "SPX" | "SPY" | "NQ" | "QQQ" | "TSLA" | "ESN" | "NQN";
/**
 * Un instrumento fijo o el ticker de cualquier acción/ETF con opciones abierta con el buscador
 * (AAPL, NVDA…): se trata igual que TSLA (solo la acción, umbrales escalados por su IV).
 */
export type InstrumentId = FixedInstrumentId | (string & {});

export interface InstrumentConfig {
  id: InstrumentId;
  /** Nombre en el selector. */
  label: string;
  /** Subyacente de las opciones (precio principal). */
  main: string;
  /** Ticker en MarketSnack (GEX, cadena, flujo, gráfica). */
  msTicker: string;
  /** Raíz OCC de las opciones diarias (para el flujo por contrato). */
  occRoot: string;
  /** Símbolo de la cadena anidada en tastytrade. */
  tastyChain: string;
  /** El subyacente en tastytrade: índice o acción. */
  tastyMain: { index?: string; equity?: string };
  /** Conversión 1: ETF equivalente (ratio). */
  etf: string | null;
  /** Conversión 2: futuro equivalente (base). Código de producto de CME. */
  future: string | null;
  /** Índice de volatilidad propio (VIX para SPX); null → IV ATM de su cadena. */
  volIndex: string | null;
  /** MarketSnack no tiene gráfica intradía del índice: se arma con el ETF × ratio. */
  chartFromEtf: boolean;
  /** ETF que se usa SOLO por dentro para esa gráfica (no se muestra; NQ → QQQ). Si falta, se usa `etf`. */
  chartEtf?: string | null;
  /** Tiene opciones que vencen TODOS los días (0DTE diario). */
  dailyExpirations: boolean;
  /**
   * Modo noche 🌙: el instrumento ES el futuro (/ES, /NQ) y los niveles salen de sus
   * opciones de CME en tastytrade (operan casi 24 h), no de MarketSnack.
   * `mult` = $ por punto de la opción sobre el futuro (/ES $50, /NQ $20).
   */
  night?: { product: "ES" | "NQ"; mult: number; micro: string };
}

export const INSTRUMENTS: Record<FixedInstrumentId, InstrumentConfig> = {
  SPX: {
    id: "SPX", label: "SPX", main: "SPX", msTicker: "SPX", occRoot: "SPXW", tastyChain: "SPX",
    // SPY de regreso en SPX (Carlos, 9-nov-2026: "ponme el valor del SPY ahí y en la escalera como estaba antes").
    tastyMain: { index: "SPX" }, etf: "SPY", future: "ES", volIndex: "VIX", chartFromEtf: false, dailyExpirations: true,
  },
  // SPY con botón propio (Carlos, 3-nov-2026: "no quiero el valor del SPY [en SPX], hazme un botón aparte
  // SPY y ponme todo lo que tengo en SPX"): su propia cadena 0DTE diaria, mismos motores. Se trata
  // como acción (umbrales escalados por su IV, ~0.1 de SPX), $ por 100 acciones.
  SPY: {
    id: "SPY", label: "SPY", main: "SPY", msTicker: "SPY", occRoot: "SPY", tastyChain: "SPY",
    tastyMain: { equity: "SPY" }, etf: null, future: null, volIndex: null, chartFromEtf: false, dailyExpirations: true,
  },
  NQ: {
    id: "NQ", label: "NQ", main: "NDX", msTicker: "NDX", occRoot: "NDXP", tastyChain: "NDX",
    tastyMain: { index: "NDX" }, etf: null, chartEtf: "QQQ", future: "NQ", volIndex: null, chartFromEtf: true, dailyExpirations: true,
  },
  // QQQ con botón propio (Carlos, 3-nov-2026: "así mismo para NQ, deja el NDX y /NQ y hazme otro botón
  // para QQQ"). Igual que SPY: su cadena 0DTE diaria, mismos motores, $ por 100 acciones.
  QQQ: {
    id: "QQQ", label: "QQQ", main: "QQQ", msTicker: "QQQ", occRoot: "QQQ", tastyChain: "QQQ",
    tastyMain: { equity: "QQQ" }, etf: null, future: null, volIndex: null, chartFromEtf: false, dailyExpirations: true,
  },
  TSLA: {
    id: "TSLA", label: "TSLA", main: "TSLA", msTicker: "TSLA", occRoot: "TSLA", tastyChain: "TSLA",
    tastyMain: { equity: "TSLA" }, etf: null, future: null, volIndex: null, chartFromEtf: false, dailyExpirations: false,
  },
  ESN: {
    id: "ESN", label: "🌙 /ES noche", main: "/ES", msTicker: "", occRoot: "", tastyChain: "ES",
    tastyMain: {}, etf: null, future: null, volIndex: null, chartFromEtf: false, dailyExpirations: true,
    night: { product: "ES", mult: 50, micro: "/MES" },
  },
  NQN: {
    id: "NQN", label: "🌙 /NQ noche", main: "/NQ", msTicker: "", occRoot: "", tastyChain: "NQ",
    tastyMain: {}, etf: null, future: null, volIndex: null, chartFromEtf: false, dailyExpirations: true,
    night: { product: "NQ", mult: 20, micro: "/MNQ" },
  },
};

export const isNight = (cfg: InstrumentConfig | InstrumentId | string | null | undefined): boolean =>
  !!(typeof cfg === "object" && cfg ? cfg.night : instrumentOf(cfg as string).night);

/** Ticker válido para el buscador: letras, números y punto, hasta 6 (sin "/", sin espacios). */
export const isEquityTicker = (x: string | null | undefined): x is string => !!x && /^[A-Z][A-Z0-9.]{0,5}$/.test(x);

/**
 * Vista "Prueba" (flujo trade por trade de MarketSnack): todo lo que tenga opciones en MarketSnack — SPX,
 * SPY, NQ (NDX), QQQ, TSLA y acciones del buscador. Los modos noche (/ES, /NQ) no: son opciones de CME
 * que MarketSnack no trae.
 */
export const pruebaSupported = (x: string): boolean =>
  (x in INSTRUMENTS || isEquityTicker(x)) && instrumentOf(x).msTicker !== "";

/** Configuración de una acción cualquiera: igual que TSLA con su propio ticker. */
export function equityInstrument(ticker: string): InstrumentConfig {
  const t = ticker.toUpperCase();
  return { ...INSTRUMENTS.TSLA, id: t, label: t, main: t, msTicker: t, occRoot: t, tastyChain: t, tastyMain: { equity: t } };
}

export function instrumentOf(id: string | null | undefined): InstrumentConfig {
  const key = (id ?? "SPX").toUpperCase();
  const fixed = INSTRUMENTS[key as FixedInstrumentId];
  if (fixed) return fixed;
  return isEquityTicker(key) ? equityInstrument(key) : INSTRUMENTS.SPX;
}

/** Nombres que muestra la pantalla para cada instrumento. */
export interface InstrumentLabels {
  main: string;
  etf: string | null;
  future: string | null;
  vol: string;
}

export function labelsOf(cfg: InstrumentConfig, futureSymbol?: string | null): InstrumentLabels {
  if (cfg.night) return { main: futureSymbol ?? cfg.main, etf: null, future: null, vol: "IV ATM" };
  return {
    main: cfg.main,
    etf: cfg.etf,
    future: cfg.future ? futureSymbol ?? `/${cfg.future}` : null,
    vol: cfg.volIndex ?? "IV ATM",
  };
}

/**
 * Volatilidad relativa a SPX cuando el instrumento no tiene una IV confiable propia:
 * el Nasdaq 100 se mueve típicamente ~20% más que el S&P 500.
 */
export const REL_VOL: Partial<Record<InstrumentId, number>> = { NQ: 1.2, NQN: 1.2 };

/**
 * Escala de los umbrales = cuánto se mueve el instrumento en un día comparado con SPX.
 *   SPX: 1 (fijo, no cambia nada de lo calibrado).
 *   /ES noche: 1 (mismo índice, distinta base).
 *   NQ:  (NDX ÷ SPX) × 1.2 (de noche: /NQ ÷ /ES × 1.2) — estable; la IV de las opciones de NDX de corto plazo sale
 *        inflada fuera de horario (vista en 37% el 2026-10-22 de noche).
 *   TSLA (y acciones): (precio × IV ATM) ÷ (SPX × VIX/100).
 */
export function scaleFor(
  cfg: InstrumentConfig,
  spot: number,
  ref: { spxSpot: number | null; vix: number | null; atmIv: number | null },
): number {
  // /ES de noche se mueve igual que SPX (solo cambia la base): mismos umbrales.
  if (cfg.id === "SPX" || cfg.id === "ESN") return 1;
  const spx = ref.spxSpot && ref.spxSpot > 0 ? ref.spxSpot : 7000;
  const rel = REL_VOL[cfg.id];
  let scale: number;
  if (rel) scale = (spot / spx) * rel;
  else {
    const iv = ref.atmIv && ref.atmIv > 0.05 && ref.atmIv < 3 ? ref.atmIv : 0.45;
    const vix = ref.vix && ref.vix > 5 ? ref.vix / 100 : 0.18;
    scale = (spot * iv) / (spx * vix);
  }
  return Math.round(scale * 1000) / 1000;
}

/** Paso más común entre strikes cerca del precio (5 en SPX, 10 en NDX, 2.5/5 en TSLA…). */
export function strikeStepNear(strikes: number[], spot: number): number {
  const near = [...new Set(strikes)].filter((k) => Math.abs(k - spot) <= spot * 0.03).sort((a, b) => a - b);
  const counts = new Map<number, number>();
  for (let i = 1; i < near.length; i++) {
    const d = Math.round((near[i] - near[i - 1]) * 100) / 100;
    if (d > 0) counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  let best = 5, n = 0;
  for (const [d, c] of counts) if (c > n || (c === n && d < best)) { best = d; n = c; }
  return best;
}
