// Motor puro de la pestaña Performance (Prueba de Fuego): trades de la semana (lunes a viernes, máx. 2 por día),
// límite de pérdida diario editable y balance inicial / final por día. Sin fetch, sin disco.

export const MAX_TRADES_DIA = 2;
export const LIMITE_DEFAULT = 250;
export const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"] as const;

export interface TradePerf {
  id: string;
  /** Día del trade, YYYY-MM-DD (lunes a viernes). */
  fecha: string;
  instrumento: string;
  direccion: "long" | "short";
  contratos: number;
  /** Resultado neto en dólares (negativo = pérdida). */
  pnl: number;
  nota: string;
  /** Psicotrading: cómo te sentías al entrar (lib/psicotrading EMOCIONES). Opcional. */
  emocion?: string | null;
  /** Psicotrading: ¿el trade estaba en tu plan? null = sin marcar. */
  plan?: boolean | null;
}

export interface PerformanceStore {
  version: 1;
  trades: TradePerf[];
  /** Límite de pérdida diario por fecha de inicio: cambiarlo hoy no reescribe los días pasados. */
  limites: Record<string, number>;
  /** Balance inicial puesto a mano, por lunes. Las semanas sin valor arrastran el de la anterior. */
  balances: Record<string, number>;
}

export interface DiaPerf {
  fecha: string;
  nombre: string;
  trades: TradePerf[];
  pnl: number;
  limite: number;
  balanceInicial: number | null;
  balanceFinal: number | null;
  esHoy: boolean;
  futuro: boolean;
  limiteAlcanzado: boolean;
  /** Pérdida que todavía cabe hoy antes del límite (las ganancias del día no lo agrandan). */
  riesgoRestante: number;
}

export interface SemanaPerf {
  lunes: string;
  dias: DiaPerf[];
  balanceInicial: number | null;
  balanceFinal: number | null;
  balanceManual: boolean;
  pnl: number;
  ganancias: number;
  perdidas: number;
  nTrades: number;
  ganadores: number;
  perdedores: number;
  /** % de trades ganadores sobre ganadores + perdedores (los de $0 no cuentan). */
  winRate: number | null;
}

export function storeVacio(): PerformanceStore {
  return { version: 1, trades: [], limites: {}, balances: {} };
}

const cent = (n: number) => Math.round(n * 100) / 100;

/** Fecha de hoy en Nueva York (YYYY-MM-DD). */
export function hoyNy(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function sumarDias(fecha: string, n: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = lunes … 6 = domingo. */
export function diaSemana(fecha: string): number {
  return (new Date(`${fecha}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** Lunes de la semana de esa fecha (sábado y domingo pertenecen a la semana que terminó). */
export function lunesDe(fecha: string): string {
  return sumarDias(fecha, -diaSemana(fecha));
}

export function fechaValida(f: unknown): f is string {
  if (typeof f !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const d = new Date(`${f}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}

/** "1,250.50" → 1250.5 · "250,50" → 250.5 · "$250" → 250 · texto inválido → null. */
export function parseMonto(txt: string): number | null {
  let s = txt.replace(/[\s$]/g, "");
  if (!s.includes(".") && /^-?\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  return cent(Number(s));
}

function vigente(reg: Record<string, number>, fecha: string): string | null {
  return Object.keys(reg).filter((k) => k <= fecha).sort().pop() ?? null;
}

export function limiteDe(store: PerformanceStore, fecha: string): number {
  const k = vigente(store.limites, fecha);
  return k ? store.limites[k] : LIMITE_DEFAULT;
}

export function balanceInicialDe(store: PerformanceStore, lunes: string): number | null {
  const k = vigente(store.balances, lunes);
  if (!k) return null;
  return cent(store.trades.filter((t) => t.fecha >= k && t.fecha < lunes).reduce((s, t) => s + t.pnl, store.balances[k]));
}

export function calcularSemana(store: PerformanceStore, lunes: string, hoy: string): SemanaPerf {
  const balanceInicial = balanceInicialDe(store, lunes);
  let bal = balanceInicial;
  const dias = DIAS.map((nombre, i): DiaPerf => {
    const fecha = sumarDias(lunes, i);
    const trades = store.trades.filter((t) => t.fecha === fecha);
    const pnl = cent(trades.reduce((s, t) => s + t.pnl, 0));
    const limite = limiteDe(store, fecha);
    const ini = bal;
    bal = bal == null ? null : cent(bal + pnl);
    return {
      fecha, nombre, trades, pnl, limite,
      balanceInicial: ini, balanceFinal: bal,
      esHoy: fecha === hoy, futuro: fecha > hoy,
      limiteAlcanzado: pnl <= -limite,
      riesgoRestante: cent(Math.max(0, limite - Math.max(0, -pnl))),
    };
  });
  const todos = dias.flatMap((d) => d.trades);
  const g = todos.filter((t) => t.pnl > 0), p = todos.filter((t) => t.pnl < 0);
  return {
    lunes, dias, balanceInicial, balanceFinal: bal, balanceManual: store.balances[lunes] != null,
    pnl: cent(todos.reduce((s, t) => s + t.pnl, 0)),
    ganancias: cent(g.reduce((s, t) => s + t.pnl, 0)),
    perdidas: cent(p.reduce((s, t) => s - t.pnl, 0)),
    nTrades: todos.length, ganadores: g.length, perdedores: p.length,
    winRate: g.length + p.length ? g.length / (g.length + p.length) : null,
  };
}

// ── Prueba de fondeo: consistencia (Carlos, 31-dic: su hoja de reglas) ──

export const FONDEO = { meta: 3000, consistencia: 0.5, drawdown: 2000 } as const;

export interface FondeoPerf {
  /** Día desde el que cuenta la prueba: el primer balance puesto a mano. */
  desde: string;
  profit: number;
  balance: number;
  /** Mayor ganancia en un solo día (0 si ningún día fue ganador). */
  mejorDia: number;
  /** mejorDia ÷ profit; null si el profit no es positivo. */
  consistencia: number | null;
  /** Profit total para pasar: la meta, o más si el mejor día pesa más del 50 % de ella. */
  necesario: number;
  falta: number;
  paso: boolean;
  /** Lo más que se puede ganar en un día sin subir `necesario`. */
  maximoDia: number;
  /** Lo que todavía cabe hoy de ese máximo. */
  maximoHoy: number;
  /** Días que faltan como mínimo, y lo que hay que promediar para pasar en esos días. */
  diasMinimos: number;
  minimoDia: number;
  /** El drawdown sube con el mejor cierre (sin contar hoy, que no ha cerrado). */
  pisoCuenta: number;
  margen: number;
}

export function calcularFondeo(store: PerformanceStore, hoy: string): FondeoPerf | null {
  const desde = Object.keys(store.balances).sort()[0];
  if (!desde) return null;
  const inicial = store.balances[desde];
  const porDia = new Map<string, number>();
  for (const t of store.trades) if (t.fecha >= desde && t.fecha <= hoy) porDia.set(t.fecha, cent((porDia.get(t.fecha) ?? 0) + t.pnl));
  let profit = 0, pico = inicial;
  for (const f of [...porDia.keys()].sort()) {
    profit = cent(profit + porDia.get(f)!);
    if (f < hoy) pico = Math.max(pico, inicial + profit);
  }
  const { meta, consistencia: c, drawdown } = FONDEO;
  const mejorDia = Math.max(0, ...porDia.values());
  const necesario = cent(Math.max(meta, mejorDia / c));
  const falta = cent(Math.max(0, necesario - profit));
  const maximoDia = cent(necesario * c);
  const diasMinimos = Math.ceil(falta / maximoDia);
  const balance = cent(inicial + profit), pisoCuenta = cent(pico - drawdown);
  return {
    desde, profit, balance, mejorDia, necesario, falta, maximoDia, diasMinimos, pisoCuenta,
    consistencia: profit > 0 ? mejorDia / profit : null,
    paso: falta === 0,
    maximoHoy: cent(Math.max(0, maximoDia - (porDia.get(hoy) ?? 0))),
    minimoDia: diasMinimos ? Math.ceil((falta / diasMinimos) * 100) / 100 : 0,
    margen: cent(Math.max(0, balance - pisoCuenta)),
  };
}

// ── Cambios (los valida el servidor) ──

// Mismos ids que EMOCIONES en lib/psicotrading.ts (se repiten aquí para no crear un ciclo de imports).
const EMOCION_IDS = ["tranquilo", "confiado", "ansioso", "miedo", "fomo", "revancha", "impaciente", "frustrado", "euforico"];

export type AccionPerf =
  | { accion: "trade"; trade: Omit<TradePerf, "id"> & { id?: string } }
  | { accion: "borrarTrade"; id: string }
  | { accion: "limite"; monto: number }
  | { accion: "balance"; lunes: string; monto: number | null };

export type ResultadoAccion = { ok: true; store: PerformanceStore } | { ok: false; error: string };

const numero = (n: unknown, max = 100_000_000): n is number => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= max;

export function aplicarAccion(store: PerformanceStore, a: AccionPerf, hoy: string, nuevoId: () => string): ResultadoAccion {
  const mal = (error: string): ResultadoAccion => ({ ok: false, error });
  if (!a || typeof a !== "object") return mal("Pedido inválido.");

  if (a.accion === "limite") {
    if (!numero(a.monto, 1_000_000) || a.monto <= 0) return mal("El límite de pérdida debe ser mayor que 0.");
    return { ok: true, store: { ...store, limites: { ...store.limites, [hoy]: cent(a.monto) } } };
  }

  if (a.accion === "balance") {
    if (!fechaValida(a.lunes) || diaSemana(a.lunes) !== 0) return mal("La semana no es válida.");
    const balances = { ...store.balances };
    if (a.monto === null) delete balances[a.lunes];
    else if (numero(a.monto) && a.monto >= 0) balances[a.lunes] = cent(a.monto);
    else return mal("El balance no es válido.");
    return { ok: true, store: { ...store, balances } };
  }

  if (a.accion === "borrarTrade") {
    if (!store.trades.some((t) => t.id === a.id)) return mal("Ese trade ya no existe.");
    return { ok: true, store: { ...store, trades: store.trades.filter((t) => t.id !== a.id) } };
  }

  if (a.accion === "trade") {
    const t = a.trade;
    if (!t || !fechaValida(t.fecha) || diaSemana(t.fecha) > 4) return mal("El día debe ser de lunes a viernes.");
    if (t.fecha > hoy) return mal("No se puede anotar un trade en un día que todavía no llega.");
    if (!numero(t.pnl, 10_000_000)) return mal("Escribe el resultado en dólares.");
    if (t.direccion !== "long" && t.direccion !== "short") return mal("Elige long o short.");
    if (!Number.isInteger(t.contratos) || t.contratos < 1 || t.contratos > 1000) return mal("Los contratos deben ser un número entero desde 1.");
    const instrumento = typeof t.instrumento === "string" ? t.instrumento.trim().toUpperCase().slice(0, 12) : "";
    if (!instrumento) return mal("Escribe el instrumento.");
    const existe = t.id != null && store.trades.some((x) => x.id === t.id);
    if (t.id != null && !existe) return mal("Ese trade ya no existe.");
    if (store.trades.filter((x) => x.fecha === t.fecha && x.id !== t.id).length >= MAX_TRADES_DIA) return mal(`Máximo ${MAX_TRADES_DIA} trades por día.`);
    const limpio: TradePerf = {
      id: existe ? t.id! : nuevoId(), fecha: t.fecha, instrumento, direccion: t.direccion,
      contratos: t.contratos, pnl: cent(t.pnl), nota: typeof t.nota === "string" ? t.nota.trim().slice(0, 600) : "",
      emocion: typeof t.emocion === "string" && EMOCION_IDS.includes(t.emocion) ? t.emocion : null,
      plan: typeof t.plan === "boolean" ? t.plan : null,
    };
    return { ok: true, store: { ...store, trades: existe ? store.trades.map((x) => (x.id === limpio.id ? limpio : x)) : [...store.trades, limpio] } };
  }
  return mal("Acción desconocida.");
}
