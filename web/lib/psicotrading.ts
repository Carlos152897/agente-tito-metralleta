// Psicotrading (Carlos, 16-dic-2026): "al final de cada semana me des un resumen de nota… que me ayudes a mejorar
// mi trading… la forma psicotrading". Motor puro: lee los trades de la semana (resultado, emoción, si siguió el plan y
// la nota libre) y arma la nota semanal: calificación de disciplina (no de dinero), patrones, lo que costó dinero,
// fortalezas y máximo 3 reglas para la semana siguiente. Sin fetch, sin disco, sin IA externa.

import type { SemanaPerf, TradePerf } from "./performance";

/** Emociones que se eligen al anotar un trade. `buena` = estado que ayuda a operar. */
export const EMOCIONES = [
  { id: "tranquilo", label: "Tranquilo", buena: true },
  { id: "confiado", label: "Confiado", buena: true },
  { id: "ansioso", label: "Ansioso", buena: false },
  { id: "miedo", label: "Miedo", buena: false },
  { id: "fomo", label: "FOMO", buena: false },
  { id: "revancha", label: "Revancha", buena: false },
  { id: "impaciente", label: "Impaciente", buena: false },
  { id: "frustrado", label: "Frustrado", buena: false },
  { id: "euforico", label: "Eufórico", buena: false },
] as const;
export type EmocionId = (typeof EMOCIONES)[number]["id"];
export const esEmocion = (x: unknown): x is EmocionId => EMOCIONES.some((e) => e.id === x);

/** Patrones que se buscan en la nota libre. `bueno` = conducta a repetir. */
const PATRONES: { id: string; nombre: string; bueno: boolean; re: RegExp; consejo: string }[] = [
  { id: "emocional", nombre: "Operaste con la emoción", bueno: false, re: /emocion|emotiv|caliente|enojad|tilt/, consejo: "Si sientes la emoción subir, cierra la plataforma 15 minutos antes de volver a mirar el gráfico." },
  { id: "overtrading", nombre: "Overtrading", bueno: false, re: /over ?trad|sobre ?oper|demasiad\w* trade|muchos trades/, consejo: "Respeta el máximo de 2 trades por día: el segundo solo si el primero fue según tu plan." },
  { id: "anticipacion", nombre: "Te anticipaste al movimiento", bueno: false, re: /anti?cip|adelant|precipit|entre antes|entré antes|sin confirm/, consejo: "Entra solo con la vela de confirmación cerrada en tu nivel, nunca antes de que el precio llegue." },
  { id: "miedo", nombre: "Miedo / dudas", bueno: false, re: /miedo|temor|nervios|dud[eéo]|no me atrevi/, consejo: "Define el riesgo en dólares antes de entrar: si ya aceptaste perder esa cantidad, el miedo baja." },
  { id: "fomo", nombre: "FOMO (perseguir el precio)", bueno: false, re: /fomo|persegu|me subi tarde|entre tarde|entré tarde|se me iba/, consejo: "Si el precio ya se fue de tu nivel, déjalo ir: siempre hay otra entrada." },
  { id: "revancha", nombre: "Querer recuperar (revancha)", bueno: false, re: /revancha|venganza|recuperar|desquit/, consejo: "Después de una pérdida, el siguiente trade necesita la misma confirmación que el primero, no más tamaño." },
  { id: "stop", nombre: "No respetaste el stop", bueno: false, re: /no respete|no respeté|movi el stop|moví el stop|sin stop|quite el stop|quité el stop|no puse stop/, consejo: "Pon el stop en la orden al entrar y no lo muevas en contra." },
  { id: "limite", nombre: "Pasaste tu límite de pérdida", bueno: false, re: /(pas|romp|super)\w* (mi |el )?limite|limite era|limite de perdida/, consejo: "Al tocar tu límite del día se acaba el día: anótalo y apaga la plataforma." },
  { id: "codicia", nombre: "Codicia (no tomaste ganancia)", bueno: false, re: /codicia|avaric|no tome ganancia|no tomé ganancia|se me regreso|se me regresó|devolvi|devolví/, consejo: "Toma una parte en el primer objetivo y mueve el stop a la entrada." },
  { id: "cansancio", nombre: "Cansancio o distracción", bueno: false, re: /cansad|desvel|dormi mal|dormí mal|distraid|sin dormir/, consejo: "Si no dormiste bien o estás distraído, ese día opera la mitad del tamaño o no operes." },
  { id: "plan", nombre: "Seguiste tu plan", bueno: true, re: /(?<!no )(segui|seguí|respete|respeté) (mi |el )?(plan|stop|regla|limite)|segun (mi |el )?plan/, consejo: "" },
  { id: "paciencia", nombre: "Tuviste paciencia", bueno: true, re: /(?<!no )(esper[eé]|paciencia|aguant[eé] el trade|sin prisa)/, consejo: "" },
  { id: "disciplina", nombre: "Disciplina", bueno: true, re: /(?<!sin )disciplin|me detuve|pare a tiempo|paré a tiempo|cerre a tiempo|cerré a tiempo/, consejo: "" },
];

const quitarAcentos = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Patrones encontrados en una nota (sin acentos, minúsculas). */
export function patronesDeNota(nota: string): string[] {
  const n = quitarAcentos(nota);
  const o = nota.toLowerCase();
  return PATRONES.filter((p) => p.re.test(n) || p.re.test(o)).map((p) => p.id);
}

export interface PatronSemana { id: string; nombre: string; bueno: boolean; veces: number; pnl: number; consejo: string }

export interface NotaSemanal {
  /** "A" … "F": disciplina, no dinero. */
  calificacion: "A" | "B" | "C" | "D" | "F";
  puntos: number;
  /** La semana ya terminó (viernes después del cierre o una semana pasada). */
  cerrada: boolean;
  titular: string;
  /** Lo que te costó dinero, de mayor a menor costo. */
  corregir: { texto: string; costo: number | null }[];
  fortalezas: string[];
  reglas: string[];
  patrones: PatronSemana[];
  emociones: { id: EmocionId; label: string; buena: boolean; veces: number; pnl: number }[];
  plan: { si: number; no: number; pnlSi: number; pnlNo: number; sinMarcar: number };
  /** Dinero perdido en trades con emoción mala o fuera de plan. */
  costoEmocional: number;
  sinNota: number;
  pregunta: string;
  nTrades: number;
}

const cent = (n: number) => Math.round(n * 100) / 100;
const usd = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
const suma = (ts: TradePerf[]) => cent(ts.reduce((s, t) => s + t.pnl, 0));
const emocionMala = (t: TradePerf) => t.emocion != null && EMOCIONES.find((e) => e.id === t.emocion)?.buena === false;

/** `cerrada`: la llama la pantalla (viernes ≥ 16:00 NY o semana pasada). */
export function notaSemanal(sem: SemanaPerf, cerrada: boolean): NotaSemanal | null {
  const trades = sem.dias.flatMap((d) => d.trades);
  if (!trades.length) return null;

  // ── Conductas medibles ──
  const corregir: { texto: string; costo: number | null; peso: number }[] = [];
  const fortalezas: string[] = [];
  const reglas: string[] = [];
  let puntos = 100;

  const rompioLimite = sem.dias.filter((d) => d.trades.length && -d.pnl > d.limite);
  for (const d of rompioLimite) {
    const exceso = cent(-d.pnl - d.limite);
    puntos -= Math.min(35, 15 + Math.round((exceso / d.limite) * 10));
    corregir.push({ texto: `${d.nombre}: perdiste ${usd(-d.pnl)} con un límite de ${usd(d.limite)} (te pasaste ${usd(exceso)}).`, costo: exceso, peso: 3 });
  }
  if (rompioLimite.length) reglas.push(`Al perder ${usd(rompioLimite[0].limite)} en el día se acaba el día: cierra la plataforma, sin excepciones.`);
  else if (sem.dias.some((d) => d.trades.length)) fortalezas.push("Respetaste tu límite de pérdida todos los días.");

  // Un solo trade que perdió más que el límite entero = sin stop o stop demasiado lejos.
  const sinStop = trades.filter((t) => t.pnl < 0 && -t.pnl > (sem.dias.find((d) => d.fecha === t.fecha)?.limite ?? Infinity));
  if (sinStop.length) {
    puntos -= 10;
    corregir.push({ texto: `${sinStop.length === 1 ? "Un trade perdió" : `${sinStop.length} trades perdieron`} más que tu límite del día completo: el stop estaba muy lejos o no estaba.`, costo: null, peso: 2 });
    reglas.push("Antes de entrar, el stop en dólares debe ser como máximo la mitad de tu límite diario.");
  }

  // Segundo trade después de perder el primero el mismo día: posible revancha.
  const tras: TradePerf[] = [];
  for (const d of sem.dias) if (d.trades.length >= 2 && d.trades[0].pnl < 0) tras.push(...d.trades.slice(1));
  if (tras.length) {
    const r = suma(tras);
    const masGrande = tras.some((t) => t.contratos > (sem.dias.find((d) => d.fecha === t.fecha)?.trades[0].contratos ?? t.contratos));
    if (r < 0 || masGrande) {
      puntos -= masGrande ? 15 : 10;
      corregir.push({ texto: `Después de perder el primer trade del día volviste a entrar${masGrande ? " con más contratos" : ""}: ese segundo trade dio ${usd(r)}.`, costo: r < 0 ? -r : null, peso: 2 });
      reglas.push("Si el primer trade del día es pérdida, el segundo solo con el mismo tamaño y una entrada de tu plan; si dudas, no hay segundo.");
    } else fortalezas.push("Después de una pérdida supiste recuperar sin subir el tamaño.");
  }

  // Asimetría: pérdida promedio más grande que ganancia promedio.
  const g = trades.filter((t) => t.pnl > 0), p = trades.filter((t) => t.pnl < 0);
  if (g.length && p.length) {
    const pg = suma(g) / g.length, pp = -suma(p) / p.length;
    if (pp > pg * 1.5) {
      puntos -= 8;
      corregir.push({ texto: `Tu pérdida promedio (${usd(pp)}) es ${(pp / pg).toFixed(1)}× tu ganancia promedio (${usd(pg)}): cortas rápido las ganancias o dejas correr las pérdidas.`, costo: null, peso: 1 });
    } else if (pg >= pp) fortalezas.push(`Tus ganancias promedio (${usd(pg)}) son mayores que tus pérdidas promedio (${usd(pp)}).`);
  }

  // Más contratos en los perdedores que en los ganadores.
  if (g.length && p.length) {
    const cg = g.reduce((s, t) => s + t.contratos, 0) / g.length, cp = p.reduce((s, t) => s + t.contratos, 0) / p.length;
    if (cp > cg * 1.3) { puntos -= 5; corregir.push({ texto: `En los trades perdedores usaste más contratos (${cp.toFixed(1)}) que en los ganadores (${cg.toFixed(1)}).`, costo: null, peso: 1 }); }
  }

  // Dirección.
  const longs = trades.filter((t) => t.direccion === "long"), shorts = trades.filter((t) => t.direccion === "short");
  if (longs.length && shorts.length) {
    const pl = suma(longs), ps = suma(shorts);
    if (Math.sign(pl) !== Math.sign(ps)) fortalezas.push(`Te fue mejor en ${pl > ps ? "long" : "short"} (${usd(Math.max(pl, ps))}) que en ${pl > ps ? "short" : "long"} (${usd(Math.min(pl, ps))}).`);
  }

  // ── Plan ──
  const si = trades.filter((t) => t.plan === true), no = trades.filter((t) => t.plan === false);
  const plan = { si: si.length, no: no.length, pnlSi: suma(si), pnlNo: suma(no), sinMarcar: trades.length - si.length - no.length };
  if (no.length) {
    puntos -= Math.min(25, no.length * 10);
    corregir.push({ texto: `${no.length === 1 ? "Un trade" : `${no.length} trades`} fuera de tu plan: ${usd(plan.pnlNo)}.`, costo: plan.pnlNo < 0 ? -plan.pnlNo : null, peso: 2 });
  }
  if (si.length) fortalezas.push(`${si.length === 1 ? "Un trade" : `${si.length} trades`} siguiendo tu plan: ${usd(plan.pnlSi)}.`);

  // ── Emociones ──
  const emociones = EMOCIONES.map((e) => {
    const ts = trades.filter((t) => t.emocion === e.id);
    return { id: e.id, label: e.label, buena: e.buena, veces: ts.length, pnl: suma(ts) };
  }).filter((e) => e.veces).sort((a, b) => b.veces - a.veces);
  const malas = trades.filter(emocionMala);
  if (malas.length) puntos -= Math.min(15, malas.length * 5);

  // ── Notas ──
  const conteo = new Map<string, TradePerf[]>();
  for (const t of trades) for (const id of patronesDeNota(t.nota ?? "")) conteo.set(id, [...(conteo.get(id) ?? []), t]);
  const patrones: PatronSemana[] = PATRONES.filter((pt) => conteo.has(pt.id)).map((pt) => {
    const ts = conteo.get(pt.id)!;
    return { id: pt.id, nombre: pt.nombre, bueno: pt.bueno, veces: ts.length, pnl: suma(ts), consejo: pt.consejo };
  }).sort((a, b) => a.pnl - b.pnl)
    .filter((pt) => !(pt.id === "limite" && rompioLimite.length)); // ya está en "A corregir" con los dólares exactos
  for (const pt of patrones) {
    if (pt.bueno) { fortalezas.push(`En tus notas: ${pt.nombre.toLowerCase()} (${pt.veces}×).`); puntos += 3; continue; }
    puntos -= 6;
    if (pt.consejo && reglas.length < 3 && !reglas.includes(pt.consejo)) reglas.push(pt.consejo);
  }

  const fuera = trades.filter((t) => emocionMala(t) || t.plan === false || patronesDeNota(t.nota ?? "").some((id) => PATRONES.find((x) => x.id === id)?.bueno === false));
  const costoEmocional = cent(Math.max(0, -suma(fuera.filter((t) => t.pnl < 0))));
  const sinNota = trades.filter((t) => !(t.nota ?? "").trim()).length;
  if (sinNota) puntos -= Math.min(10, sinNota * 3);

  if (!reglas.length) reglas.push("Repite lo de esta semana: mismo tamaño, mismas entradas, mismo límite.");
  puntos = Math.max(0, Math.min(100, Math.round(puntos)));
  const calificacion = puntos >= 90 ? "A" : puntos >= 75 ? "B" : puntos >= 60 ? "C" : puntos >= 45 ? "D" : "F";

  const peor = patrones.find((x) => !x.bueno);
  const titular =
    calificacion === "A" ? "Semana disciplinada: el proceso está bien, sigue igual."
    : calificacion === "B" ? "Buena semana de disciplina con un detalle por corregir."
    : rompioLimite.length ? "El límite de pérdida no se respetó: esa es la prioridad de la próxima semana."
    : peor ? `La emoción decidió por ti: ${peor.nombre.toLowerCase()}.`
    : "Hubo trades fuera de tu proceso: revisa la lista de abajo.";

  const pregunta =
    rompioLimite.length ? "¿Qué sentiste justo antes del trade que te hizo pasar el límite, y qué vas a hacer distinto cuando lo vuelvas a sentir?"
    : peor?.id === "anticipacion" ? "¿Qué señal exacta vas a esperar la próxima vez antes de entrar?"
    : peor?.id === "fomo" ? "¿Cuántas entradas buenas te perdiste por esperar, y cuántas malas tomaste por no esperar?"
    : peor ? "Si volvieras a ese trade, ¿qué harías diferente en los 10 segundos antes de entrar?"
    : "¿Qué hiciste esta semana que quieres repetir la que viene?";

  return {
    calificacion, puntos, cerrada, titular,
    corregir: corregir.sort((a, b) => b.peso - a.peso || (b.costo ?? 0) - (a.costo ?? 0)).map(({ texto, costo }) => ({ texto, costo })),
    fortalezas, reglas: reglas.slice(0, 3), patrones, emociones, plan, costoEmocional, sinNota, pregunta, nTrades: trades.length,
  };
}

/** La semana terminó: es pasada, o es viernes (o fin de semana) después de las 16:00 NY. */
export function semanaCerrada(lunes: string, ahora = new Date()): boolean {
  const ny = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(ahora);
  const v = (k: string) => ny.find((x) => x.type === k)?.value ?? "";
  const fecha = `${v("year")}-${v("month")}-${v("day")}`;
  const hora = Number(v("hour")) % 24;
  const d = new Date(`${lunes}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4);
  const viernes = d.toISOString().slice(0, 10);
  return fecha > viernes || (fecha === viernes && hora >= 16);
}
