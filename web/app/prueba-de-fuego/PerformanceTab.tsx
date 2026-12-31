"use client";

// Performance (Carlos, 16-dic-2026): los trades de la semana (lunes a viernes, máx. 2 por día), límite de pérdida
// diario editable, balance inicial / final por día y gráficos de ganancias vs. pérdidas.
// Motor: lib/performance.ts · datos: /api/performance → data/performance.json.

import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  calcularFondeo, calcularSemana, FONDEO, hoyNy, lunesDe, MAX_TRADES_DIA, parseMonto, sumarDias,
  type AccionPerf, type DiaPerf, type FondeoPerf, type PerformanceStore, type SemanaPerf, type TradePerf,
} from "@/lib/performance";
import { EMOCIONES, notaSemanal, semanaCerrada, type NotaSemanal } from "@/lib/psicotrading";
import s from "./Performance.module.css";

const VERDE = "#12b76a", ROJO = "#f04438";

const usd = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const usdSigno = (n: number) => (n > 0 ? "+" : "") + usd(n);
const tono = (n: number) => (n > 0 ? s.pos : n < 0 ? s.neg : "");
const fechaCorta = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString("es", { day: "numeric", month: "short", timeZone: "UTC" });

type Modal =
  | { tipo: "trade"; fecha: string; trade?: TradePerf }
  | { tipo: "limite" }
  | { tipo: "balance" };

export default function PerformanceTab() {
  const [store, setStore] = useState<PerformanceStore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hoy, setHoy] = useState(() => hoyNy());
  const [lunes, setLunes] = useState(() => lunesDe(hoyNy()));
  const [modal, setModal] = useState<Modal | null>(null);

  const cargar = useCallback(async () => {
    setHoy(hoyNy());
    try {
      const r = await fetch("/api/performance", { cache: "no-store" });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error);
      setStore(b.store);
      setError(null);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo cargar Performance.");
    }
  }, []);

  // Se vuelve a leer al regresar a la pantalla: lo anotado en el teléfono aparece en la computadora y al revés.
  useEffect(() => {
    cargar();
    const ver = () => { if (document.visibilityState === "visible") cargar(); };
    document.addEventListener("visibilitychange", ver);
    window.addEventListener("focus", ver);
    return () => { document.removeEventListener("visibilitychange", ver); window.removeEventListener("focus", ver); };
  }, [cargar]);

  /** Devuelve el error, o null si se guardó. */
  const enviar = useCallback(async (a: AccionPerf): Promise<string | null> => {
    try {
      const r = await fetch("/api/performance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(a) });
      const b = await r.json();
      if (!r.ok) return b.error ?? "No se pudo guardar.";
      setStore(b.store);
      setModal(null);
      return null;
    } catch {
      return "No se pudo guardar. Revisa la conexión con tu computadora.";
    }
  }, []);

  const sem = useMemo(() => (store ? calcularSemana(store, lunes, hoy) : null), [store, lunes, hoy]);
  const fondeo = useMemo(() => (store ? calcularFondeo(store, hoy) : null), [store, hoy]);
  const limiteHoy = useMemo(() => (store ? calcularSemana(store, lunesDe(hoy), hoy).dias.find((d) => d.esHoy) ?? null : null), [store, hoy]);

  if (!sem || !store) {
    return <div className={s.cargando}>{error ? <>{error} <button className={s.btn} onClick={cargar}>Reintentar</button></> : "Cargando Performance…"}</div>;
  }

  const actual = lunes === lunesDe(hoy);
  const limite = limiteHoy?.limite ?? sem.dias[4].limite;

  return (
    <div className={s.pagina}>
      {error && <div className={s.error} role="alert">{error}</div>}

      <div className={s.semanaNav}>
        <button className={s.flecha} onClick={() => setLunes(sumarDias(lunes, -7))} aria-label="Semana anterior">‹</button>
        <div className={s.semanaTxt}>
          <b>{actual ? "Esta semana" : "Semana"}</b>
          <span>{fechaCorta(lunes)} – {fechaCorta(sumarDias(lunes, 4))}</span>
        </div>
        <button className={s.flecha} onClick={() => setLunes(sumarDias(lunes, 7))} disabled={lunes >= lunesDe(hoy)} aria-label="Semana siguiente">›</button>
        {!actual && <button className={s.btn} onClick={() => setLunes(lunesDe(hoy))}>Ir a hoy</button>}
      </div>

      <section className={s.resumen}>
        <div className={`${s.caja} ${s.hero} ${sem.pnl < 0 ? s.heroNeg : ""}`}>
          <div className={s.etiqueta}>{actual ? "Balance actual" : "Balance al cerrar la semana"}</div>
          <div className={s.heroNum}>{sem.balanceFinal == null ? "—" : usd(sem.balanceFinal)}</div>
          <div className={s.heroPie}>
            <span className={`${s.pill} ${tono(sem.pnl)}`}>{sem.pnl > 0 ? "▲ " : sem.pnl < 0 ? "▼ " : ""}{usdSigno(sem.pnl)} en la semana</span>
            {sem.balanceInicial != null && sem.balanceInicial > 0 && <span className={s.suave}>{sem.pnl >= 0 ? "+" : "−"}{Math.abs((sem.pnl / sem.balanceInicial) * 100).toFixed(2)}%</span>}
          </div>
        </div>

        <div className={s.caja}>
          <div className={s.etiqueta}>Balance inicial de la semana</div>
          <div className={s.num}>{sem.balanceInicial == null ? "—" : usd(sem.balanceInicial)}</div>
          <div className={s.suave}>{sem.balanceInicial == null ? "Ponlo una vez y los demás se calculan solos." : sem.balanceManual ? "Puesto a mano" : "Viene de la semana anterior"}</div>
          <button className={sem.balanceInicial == null ? s.btnFuerte : s.btn} onClick={() => setModal({ tipo: "balance" })}>{sem.balanceInicial == null ? "Poner balance" : "Cambiar"}</button>
        </div>

        <div className={`${s.caja} ${s.cajaLimite}`}>
          <div className={s.etiqueta}>Límite de pérdida por día</div>
          <div className={s.num}>{usd(limite)}</div>
          <MedidorLimite dia={limiteHoy} limite={limite} />
          <button className={s.btn} onClick={() => setModal({ tipo: "limite" })}>Cambiar límite</button>
        </div>

        <div className={s.caja}>
          <div className={s.etiqueta}>Trades ganadores</div>
          <div className={s.num}>{sem.winRate == null ? "—" : `${Math.round(sem.winRate * 100)}%`}</div>
          <div className={s.suave}>{sem.ganadores} {sem.ganadores === 1 ? "ganador" : "ganadores"} · {sem.perdedores} {sem.perdedores === 1 ? "perdedor" : "perdedores"}</div>
          <div className={s.suave}>{sem.nTrades} {sem.nTrades === 1 ? "trade" : "trades"} en {sem.dias.filter((d) => d.trades.length).length} {sem.dias.filter((d) => d.trades.length).length === 1 ? "día" : "días"}</div>
        </div>
      </section>

      {fondeo && <PruebaFondeo f={fondeo} />}

      <section className={s.graficos}>
        <Tarjeta titulo="Ganancia o pérdida por día"><BarrasDia sem={sem} /></Tarjeta>
        <Tarjeta titulo="Ganancias vs. pérdidas"><GananciasPerdidas sem={sem} /></Tarjeta>
        <Tarjeta titulo="Balance durante la semana"><CurvaBalance sem={sem} /></Tarjeta>
      </section>

      <section className={s.dias}>
        {sem.dias.map((d) => <TarjetaDia key={d.fecha} d={d} abrir={(trade) => setModal({ tipo: "trade", fecha: d.fecha, trade })} />)}
      </section>

      <NotaPsico sem={sem} />

      {modal?.tipo === "trade" && <FormTrade fecha={modal.fecha} trade={modal.trade} dia={sem.dias.find((d) => d.fecha === modal.fecha)!} enviar={enviar} cerrar={() => setModal(null)} />}
      {modal?.tipo === "limite" && (
        <FormMonto titulo="Límite de pérdida por día" ayuda="Aplica desde hoy en adelante. Los días pasados conservan el límite que tenían." inicial={limite}
          guardar={(monto) => enviar({ accion: "limite", monto })} cerrar={() => setModal(null)} />
      )}
      {modal?.tipo === "balance" && (
        <FormMonto titulo="Balance inicial de la semana" ayuda="Es el balance con el que empiezas el lunes. Cámbialo también si hiciste un retiro o depósito." inicial={sem.balanceInicial}
          guardar={(monto) => enviar({ accion: "balance", lunes, monto })} cerrar={() => setModal(null)}
          extra={sem.balanceManual && Object.keys(store.balances).some((k) => k < lunes) ? { texto: "Usar el de la semana anterior", accion: () => enviar({ accion: "balance", lunes, monto: null }) } : undefined} />
      )}
    </div>
  );
}

function Tarjeta({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <div className={s.caja}><div className={s.titulo}>{titulo}</div>{children}</div>;
}

/** Regla de consistencia de la prueba de fondeo: ningún día puede pesar más del 50 % del profit total. */
function PruebaFondeo({ f }: { f: FondeoPerf }) {
  const pct = FONDEO.consistencia * 100;
  const cumple = f.consistencia != null && f.consistencia <= FONDEO.consistencia;
  const avance = Math.min(1, Math.max(0, f.profit / f.necesario));
  return (
    <section className={s.caja} aria-label="Prueba de fondeo">
      <div className={s.titulo}>🎯 Prueba de fondeo · consistencia {pct}%</div>
      <div className={s.suave}>Desde el {fechaCorta(f.desde)} · ningún día puede pesar más del {pct}% de tu ganancia total</div>
      <div className={s.fondeo}>
        <div>
          <div className={s.etiqueta}>Máximo a ganar por día</div>
          <div className={`${s.num} ${s.pos}`}>{usd(f.maximoDia)}</div>
          <div className={s.suave}>{f.maximoHoy > 0 ? `Hoy te caben ${usd(f.maximoHoy)} más` : "Hoy ya llegaste al máximo"}. Si te pasas, sube lo que necesitas para aprobar.</div>
        </div>
        <div>
          <div className={s.etiqueta}>Mínimo por día</div>
          <div className={s.num}>{f.paso ? "—" : usd(f.minimoDia)}</div>
          <div className={s.suave}>{f.paso ? "Ya no te falta nada." : `Para pasar en ${f.diasMinimos} ${f.diasMinimos === 1 ? "día" : "días"}, lo más rápido posible. Con menos también pasas, en más días.`}</div>
        </div>
        <div>
          <div className={s.etiqueta}>Te falta</div>
          <div className={s.num}>{usd(f.falta)}</div>
          <div className={s.medidor} role="meter" aria-valuemin={0} aria-valuemax={f.necesario} aria-valuenow={Math.min(f.necesario, Math.max(0, f.profit))} aria-label="Avance hacia la meta"><div style={{ width: `${avance * 100}%`, background: VERDE }} /></div>
          <div className={s.suave}>Llevas <b className={tono(f.profit)}>{usdSigno(f.profit)}</b> de {usd(f.necesario)}</div>
        </div>
        <div>
          <div className={s.etiqueta}>Consistencia actual</div>
          <div className={`${s.num} ${f.consistencia == null ? "" : cumple ? s.pos : s.neg}`}>{f.consistencia == null ? "—" : `${(f.consistencia * 100).toFixed(1)}%`}</div>
          <div className={s.suave}>{f.consistencia == null ? "Se calcula cuando estés en ganancia." : cumple ? "Cumples la regla." : `Tiene que bajar a ${pct}% o menos.`} Mejor día: {usd(f.mejorDia)}</div>
        </div>
        <div>
          <div className={s.etiqueta}>Margen antes del drawdown</div>
          <div className={`${s.num} ${f.margen === 0 ? s.neg : ""}`}>{usd(f.margen)}</div>
          <div className={s.suave}>No cierres debajo de {usd(f.pisoCuenta)}</div>
        </div>
      </div>
      {f.paso && <div className={s.pos}><b>✓ Meta y consistencia cumplidas</b></div>}
    </section>
  );
}

function MedidorLimite({ dia, limite }: { dia: DiaPerf | null; limite: number }) {
  if (!dia) return <div className={s.suave}>Hoy no hay sesión.</div>;
  const usado = Math.max(0, -dia.pnl);
  const f = Math.min(1, usado / limite);
  return (
    <>
      <div className={s.medidor} role="meter" aria-valuemin={0} aria-valuemax={limite} aria-valuenow={Math.min(usado, limite)} aria-label="Pérdida de hoy contra el límite">
        <div style={{ width: `${f * 100}%`, background: f >= 1 ? ROJO : f >= 0.6 ? "var(--amber)" : VERDE }} />
      </div>
      <div className={dia.limiteAlcanzado ? s.alto : s.suave}>
        {dia.limiteAlcanzado ? "⛔ Límite alcanzado: hoy ya no se opera" : `Hoy puedes perder hasta ${usd(dia.riesgoRestante)} más`}
      </div>
    </>
  );
}

function TarjetaDia({ d, abrir }: { d: DiaPerf; abrir: (t?: TradePerf) => void }) {
  const libres = MAX_TRADES_DIA - d.trades.length;
  return (
    <article className={`${s.dia} ${d.esHoy ? s.diaHoy : ""} ${d.futuro ? s.diaFuturo : ""} ${d.trades.length ? (d.pnl > 0 ? s.diaPos : d.pnl < 0 ? s.diaNeg : "") : ""}`}>
      <header>
        <div><b>{d.nombre}</b> <span className={s.suave}>{fechaCorta(d.fecha)}</span></div>
        {d.esHoy && <span className={s.hoy}>HOY</span>}
      </header>

      <div className={s.linea}><span>Balance inicial</span><b>{d.futuro || d.balanceInicial == null ? "—" : usd(d.balanceInicial)}</b></div>

      <div className={s.trades}>
        {d.trades.map((t, i) => (
          <button key={t.id} className={s.trade} onClick={() => abrir(t)} aria-label={`Editar trade ${i + 1} del ${d.nombre}`}>
            <span className={s.tradeInfo}>
              <b>{t.instrumento}</b> {t.direccion === "long" ? "↑ Long" : "↓ Short"} · {t.contratos} {t.contratos === 1 ? "contrato" : "contratos"}
              {t.nota && <em>{t.nota}</em>}
            </span>
            <b className={tono(t.pnl)}>{usdSigno(t.pnl)}</b>
          </button>
        ))}
        {!d.futuro && libres > 0 && (
          <button className={s.agregar} onClick={() => abrir()}>+ Trade {d.trades.length + 1} de {MAX_TRADES_DIA}</button>
        )}
        {d.futuro && <div className={s.vacio}>Todavía no llega</div>}
      </div>

      {d.limiteAlcanzado && <div className={s.alto}>⛔ Límite de {usd(d.limite)} alcanzado</div>}

      <div className={s.linea}><span>Resultado</span><b className={tono(d.pnl)}>{d.trades.length ? usdSigno(d.pnl) : d.futuro ? "—" : "Sin operar"}</b></div>
      <div className={`${s.linea} ${s.final}`}><span>Balance final</span><b>{d.futuro || d.balanceFinal == null ? "—" : usd(d.balanceFinal)}</b></div>
    </article>
  );
}

// ── Gráficos (SVG) ──

const W = 360, H = 210;

function BarrasDia({ sem }: { sem: SemanaPerf }) {
  const [sel, setSel] = useState<number | null>(null);
  const limMax = Math.max(...sem.dias.map((d) => d.limite));
  const arriba = Math.max(limMax * 0.5, ...sem.dias.map((d) => d.pnl)), abajo = Math.max(limMax, ...sem.dias.map((d) => -d.pnl));
  const top = 24, bot = H - 42, k = (bot - top) / (arriba + abajo);
  const y = (v: number) => top + (arriba - v) * k;
  const paso = W / 5, ancho = 34;
  const d = sel == null ? null : sem.dias[sel];
  return (
    <div className={s.graf} onPointerLeave={() => setSel(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Resultado por día: ${sem.dias.map((x) => `${x.nombre} ${usdSigno(x.pnl)}`).join(", ")}`}>
        {sem.dias.map((x, i) => (
          <line key={`l${i}`} x1={i * paso} x2={(i + 1) * paso} y1={y(-x.limite)} y2={y(-x.limite)} stroke={ROJO} strokeWidth={1.2} strokeDasharray="4 4" opacity={0.75} />
        ))}
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="#3a4566" />
        {sem.dias.map((x, i) => {
          const cx = i * paso + paso / 2, y0 = y(0), y1 = y(x.pnl), h = Math.abs(y1 - y0), r = Math.min(4, h), dir = x.pnl > 0 ? 1 : -1;
          return (
            <g key={x.fecha} onPointerEnter={() => setSel(i)} onClick={() => setSel(i)} opacity={sel == null || sel === i ? 1 : 0.5}>
              <rect x={i * paso} y={0} width={paso} height={H} fill="transparent" />
              {x.pnl !== 0 && (
                <>
                  <path d={`M${cx - ancho / 2},${y0} V${y1 + dir * r} Q${cx - ancho / 2},${y1} ${cx - ancho / 2 + r},${y1} H${cx + ancho / 2 - r} Q${cx + ancho / 2},${y1} ${cx + ancho / 2},${y1 + dir * r} V${y0} Z`} fill={x.pnl > 0 ? VERDE : ROJO} />
                  <text x={cx} y={x.pnl > 0 ? y1 - 6 : y1 + 14} textAnchor="middle" className={s.valor}>{usdSigno(x.pnl)}</text>
                </>
              )}
              <text x={cx} y={H - 4} textAnchor="middle" className={x.esHoy ? s.ejeHoy : s.eje}>{x.nombre.slice(0, 3)}</text>
            </g>
          );
        })}
      </svg>
      <div className={s.leyenda}>
        {d ? <><b>{d.nombre}</b> {d.trades.length ? d.trades.map((t) => `${t.instrumento} ${usdSigno(t.pnl)}`).join(" · ") : "sin trades"}</> : <><i className={s.raya} /> Límite de pérdida del día</>}
      </div>
    </div>
  );
}

function GananciasPerdidas({ sem }: { sem: SemanaPerf }) {
  const total = sem.ganancias + sem.perdidas;
  if (!total) return <div className={s.sinDatos}>Anota tu primer trade y aquí verás cuánto ganaste contra cuánto perdiste.</div>;
  const R = 62, C = 2 * Math.PI * R;
  const ambos = sem.ganancias > 0 && sem.perdidas > 0, hueco = ambos ? 3 : 0;
  const g = (sem.ganancias / total) * C;
  return (
    <div className={s.dona}>
      <svg viewBox="0 0 160 160" role="img" aria-label={`Ganancias ${usd(sem.ganancias)}, pérdidas ${usd(sem.perdidas)}`}>
        <g transform="rotate(-90 80 80)" fill="none" strokeWidth={18}>
          {sem.ganancias > 0 && <circle cx={80} cy={80} r={R} stroke={VERDE} strokeDasharray={`${Math.max(1, g - hueco)} ${C}`} />}
          {sem.perdidas > 0 && <circle cx={80} cy={80} r={R} stroke={ROJO} strokeDasharray={`${Math.max(1, C - g - hueco)} ${C}`} strokeDashoffset={-g} />}
        </g>
        <text x={80} y={76} textAnchor="middle" className={s.donaNum}>{usdSigno(sem.pnl)}</text>
        <text x={80} y={94} textAnchor="middle" className={s.eje}>neto</text>
      </svg>
      <div className={s.donaLeyenda}>
        <div><i style={{ background: VERDE }} /><span>Ganancias</span><b>{usd(sem.ganancias)}</b><small>{sem.ganadores} {sem.ganadores === 1 ? "trade" : "trades"}</small></div>
        <div><i style={{ background: ROJO }} /><span>Pérdidas</span><b>{usd(sem.perdidas)}</b><small>{sem.perdedores} {sem.perdedores === 1 ? "trade" : "trades"}</small></div>
      </div>
    </div>
  );
}

function CurvaBalance({ sem }: { sem: SemanaPerf }) {
  const [sel, setSel] = useState<number | null>(null);
  if (sem.balanceInicial == null) return <div className={s.sinDatos}>Pon tu balance inicial para ver la curva.</div>;
  const pts = [{ n: "Inicio", v: sem.balanceInicial }, ...sem.dias.filter((d) => !d.futuro).map((d) => ({ n: d.nombre, v: d.balanceFinal! }))];
  const min = Math.min(...pts.map((p) => p.v)), max = Math.max(...pts.map((p) => p.v));
  const margen = Math.max(50, (max - min) * 0.15), lo = min - margen, hi = max + margen;
  const x = (i: number) => 30 + i * ((W - 60) / 5), y = (v: number) => 26 + ((hi - v) / (hi - lo)) * (H - 70);
  const linea = pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.v)}`).join(" ");
  const ult = pts.length - 1, ver = sel ?? ult;
  const color = "#7aa2ff";
  return (
    <div className={s.graf} onPointerLeave={() => setSel(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Balance: ${pts.map((p) => `${p.n} ${usd(p.v)}`).join(", ")}`}>
        <line x1={x(0)} x2={x(5)} y1={y(sem.balanceInicial)} y2={y(sem.balanceInicial)} stroke="#3a4566" strokeDasharray="3 4" />
        <path d={`${linea} L${x(ult)},${H - 30} L${x(0)},${H - 30} Z`} fill={color} opacity={0.1} />
        <path d={linea} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {["Ini", ...sem.dias.map((d) => d.nombre.slice(0, 3))].map((n, i) => (
          <g key={n} onPointerEnter={() => i <= ult && setSel(i)} onClick={() => i <= ult && setSel(i)}>
            <rect x={x(i) - 30} y={0} width={60} height={H} fill="transparent" />
            {i <= ult && <circle cx={x(i)} cy={y(pts[i].v)} r={i === ver ? 6 : 4} fill={color} stroke="var(--panel)" strokeWidth={2} />}
            <text x={x(i)} y={H - 4} textAnchor="middle" className={s.eje}>{n}</text>
          </g>
        ))}
        <text x={Math.min(W - 34, Math.max(34, x(ver)))} y={y(pts[ver].v) + (ver > 0 && pts[ver - 1].v > pts[ver].v ? 22 : -12)} textAnchor="middle" className={s.valor}>{usd(pts[ver].v)}</text>
      </svg>
      <div className={s.leyenda}>Línea punteada: con lo que empezaste la semana</div>
    </div>
  );
}

// ── Formularios ──

function Ventana({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [cerrar]);
  return (
    <div className={s.fondo} onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className={s.ventana} role="dialog" aria-modal="true" aria-label={titulo}>
        <div className={s.ventanaTit}><b>{titulo}</b><button className={s.cerrar} onClick={cerrar} aria-label="Cerrar">×</button></div>
        {children}
      </div>
    </div>
  );
}

function FormMonto({ titulo, ayuda, inicial, guardar, cerrar, extra }: {
  titulo: string; ayuda: string; inicial: number | null; guardar: (n: number) => Promise<string | null>; cerrar: () => void;
  extra?: { texto: string; accion: () => Promise<string | null> };
}) {
  const [txt, setTxt] = useState(inicial == null ? "" : String(inicial));
  const [err, setErr] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const correr = async (f: () => Promise<string | null>) => { setOcupado(true); const e = await f(); if (e) { setErr(e); setOcupado(false); } };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const n = parseMonto(txt);
    if (n == null) return setErr("Escribe un monto, por ejemplo 250.");
    correr(() => guardar(n));
  };
  return (
    <Ventana titulo={titulo} cerrar={cerrar}>
      <form onSubmit={enviar} className={s.form}>
        <label>Monto en dólares<input autoFocus inputMode="decimal" value={txt} onChange={(e) => setTxt(e.target.value)} onFocus={(e) => e.target.select()} className={s.montoGrande} /></label>
        <p className={s.suave}>{ayuda}</p>
        {err && <div className={s.error} role="alert">{err}</div>}
        <button className={s.btnFuerte} disabled={ocupado}>Guardar</button>
        {extra && <button type="button" className={s.btn} disabled={ocupado} onClick={() => correr(extra.accion)}>{extra.texto}</button>}
      </form>
    </Ventana>
  );
}

// El primero es el que sale elegido en un trade nuevo (Carlos, 16-dic: "es para el MES, pero dame opción de MES y MNQ").
const INSTRUMENTOS = ["MES", "MNQ"];

function FormTrade({ fecha, trade, dia, enviar, cerrar }: { fecha: string; trade?: TradePerf; dia: DiaPerf; enviar: (a: AccionPerf) => Promise<string | null>; cerrar: () => void }) {
  const [gano, setGano] = useState<boolean | null>(trade ? trade.pnl >= 0 : null);
  const [monto, setMonto] = useState(trade ? String(Math.abs(trade.pnl)) : "");
  const [inst, setInst] = useState(trade?.instrumento ?? INSTRUMENTOS[0]);
  const [otro, setOtro] = useState(trade ? !INSTRUMENTOS.includes(trade.instrumento) : false);
  const [dir, setDir] = useState<"long" | "short" | null>(trade?.direccion ?? null);
  const [contratos, setContratos] = useState(String(trade?.contratos ?? 1));
  const [nota, setNota] = useState(trade?.nota ?? "");
  const [emocion, setEmocion] = useState<string | null>(trade?.emocion ?? null);
  const [plan, setPlan] = useState<boolean | null>(trade?.plan ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [borrar, setBorrar] = useState(false);

  const correr = async (a: AccionPerf) => { setOcupado(true); const e = await enviar(a); if (e) { setErr(e); setOcupado(false); } };
  const guardar = (e: FormEvent) => {
    e.preventDefault();
    const n = parseMonto(monto);
    if (n == null) return setErr("Escribe el resultado en dólares, por ejemplo 250.");
    if (gano == null && n > 0) return setErr("Elige si fue ganancia o pérdida.");
    if (dir == null) return setErr("Elige long o short.");
    // Un monto escrito con signo menos siempre es pérdida.
    const pnl = n < 0 ? n : gano === false ? -n : n;
    correr({ accion: "trade", trade: { id: trade?.id, fecha, instrumento: inst, direccion: dir, contratos: Number(contratos), pnl, nota, emocion, plan } });
  };

  return (
    <Ventana titulo={`${trade ? "Editar trade" : "Nuevo trade"} · ${dia.nombre} ${fechaCorta(fecha)}`} cerrar={cerrar}>
      <form onSubmit={guardar} className={s.form}>
        {!trade && dia.limiteAlcanzado && <div className={s.alto}>⛔ Ya llegaste a tu límite de {usd(dia.limite)} este día. Anótalo solo si ya lo hiciste.</div>}
        <div className={s.dos}>
          <button type="button" aria-pressed={gano === true} className={`${s.opcion} ${gano === true ? s.opVerde : ""}`} onClick={() => setGano(true)}>▲ Ganancia</button>
          <button type="button" aria-pressed={gano === false} className={`${s.opcion} ${gano === false ? s.opRojo : ""}`} onClick={() => setGano(false)}>▼ Pérdida</button>
        </div>
        <label>Resultado en dólares (ya con comisiones)<input autoFocus inputMode="decimal" placeholder="250" value={monto} onChange={(e) => setMonto(e.target.value)} className={s.montoGrande} /></label>
        <div className={s.campo}>Instrumento
          <div className={s.chips}>
            {INSTRUMENTOS.map((x) => <button type="button" key={x} aria-pressed={!otro && inst === x} className={`${s.opcion} ${!otro && inst === x ? s.opAzul : ""}`} onClick={() => { setOtro(false); setInst(x); }}>{x}</button>)}
            <button type="button" aria-pressed={otro} className={`${s.opcion} ${otro ? s.opAzul : ""}`} onClick={() => { setOtro(true); setInst(""); }}>Otro</button>
          </div>
          {otro && <input aria-label="Otro instrumento" placeholder="Ej. GC" maxLength={12} value={inst} onChange={(e) => setInst(e.target.value)} />}
        </div>
        <div className={s.dos}>
          <div className={s.campo}>Dirección
            <div className={s.dos}>
              <button type="button" aria-pressed={dir === "long"} className={`${s.opcion} ${dir === "long" ? s.opAzul : ""}`} onClick={() => setDir("long")}>Long</button>
              <button type="button" aria-pressed={dir === "short"} className={`${s.opcion} ${dir === "short" ? s.opAzul : ""}`} onClick={() => setDir("short")}>Short</button>
            </div>
          </div>
          <label>Contratos<input inputMode="numeric" value={contratos} onChange={(e) => setContratos(e.target.value)} /></label>
        </div>
        <div className={s.campo}>¿Cómo te sentías al entrar?
          <div className={s.chips}>
            {EMOCIONES.map((x) => <button type="button" key={x.id} aria-pressed={emocion === x.id} className={`${s.opcion} ${emocion === x.id ? (x.buena ? s.opVerde : s.opRojo) : ""}`} onClick={() => setEmocion(emocion === x.id ? null : x.id)}>{x.label}</button>)}
          </div>
        </div>
        <div className={s.campo}>¿Este trade estaba en tu plan?
          <div className={s.dos}>
            <button type="button" aria-pressed={plan === true} className={`${s.opcion} ${plan === true ? s.opVerde : ""}`} onClick={() => setPlan(plan === true ? null : true)}>Sí, seguí mi plan</button>
            <button type="button" aria-pressed={plan === false} className={`${s.opcion} ${plan === false ? s.opRojo : ""}`} onClick={() => setPlan(plan === false ? null : false)}>No, fue impulso</button>
          </div>
        </div>
        <label>Nota: qué pensaste y sentiste<textarea value={nota} maxLength={600} rows={3} onChange={(e) => setNota(e.target.value)} placeholder="Por qué entraste, qué sentiste, qué hiciste bien o mal. Con esto armo tu nota del viernes." /></label>
        {err && <div className={s.error} role="alert">{err}</div>}
        <button className={s.btnFuerte} disabled={ocupado}>{trade ? "Guardar cambios" : "Guardar trade"}</button>
        {trade && <button type="button" className={`${s.btn} ${s.btnBorrar}`} disabled={ocupado} onClick={() => (borrar ? correr({ accion: "borrarTrade", id: trade.id }) : setBorrar(true))}>{borrar ? "Toca otra vez para borrarlo" : "Borrar trade"}</button>}
      </form>
    </Ventana>
  );
}

// ── Nota de la semana (psicotrading) ──

const COLOR_CAL: Record<NotaSemanal["calificacion"], string> = { A: "#12b76a", B: "#7aa2ff", C: "#fdb022", D: "#f79009", F: "#f04438" };

function NotaPsico({ sem }: { sem: SemanaPerf }) {
  const cerrada = semanaCerrada(sem.lunes);
  const n = useMemo(() => notaSemanal(sem, cerrada), [sem, cerrada]);
  return (
    <section className={`${s.caja} ${s.psico}`} aria-label="Nota de la semana">
      <div className={s.psicoTit}>
        <div>
          <div className={s.titulo}>🧠 Nota de la semana · psicotrading</div>
          <div className={s.suave}>{cerrada ? "Semana cerrada: este es tu resumen para mejorar la que viene." : "Semana en curso: se va armando con cada trade y queda lista el viernes a las 4:00 pm."}</div>
        </div>
        {n && <div className={s.cal} style={{ borderColor: COLOR_CAL[n.calificacion], color: COLOR_CAL[n.calificacion] }} title={`Disciplina ${n.puntos}/100: mide tu proceso, no el dinero.`}>{n.calificacion}<small>{n.puntos}/100</small></div>}
      </div>
      {!n ? (
        <div className={s.sinDatos}>Cuando anotes trades con tu nota (y cómo te sentías), aquí te armo el resumen: qué patrón te costó dinero, qué hiciste bien y las reglas para la semana siguiente.</div>
      ) : (
        <>
          <p className={s.psicoTitular}>{n.titular}</p>
          <div className={s.psicoDatos}>
            <span>Costo emocional <b className={n.costoEmocional ? s.neg : ""}>{n.costoEmocional ? usd(-n.costoEmocional) : "$0"}</b></span>
            <span>En plan <b>{n.plan.si}</b> · fuera de plan <b>{n.plan.no}</b>{n.plan.sinMarcar ? <> · sin marcar {n.plan.sinMarcar}</> : null}</span>
            {n.emociones.length > 0 && <span>Emociones {n.emociones.map((e) => <b key={e.id} className={e.buena ? s.pos : s.neg}> {e.label} ×{e.veces}</b>)}</span>}
          </div>
          <div className={s.psicoCols}>
            <div>
              <h4>A corregir</h4>
              {n.corregir.length || n.patrones.some((p) => !p.bueno) ? (
                <ul>
                  {n.corregir.map((c, i) => <li key={i}>{c.texto}</li>)}
                  {n.patrones.filter((p) => !p.bueno).map((p) => <li key={p.id}><b>{p.nombre}</b> en {p.veces === 1 ? "1 nota" : `${p.veces} notas`} · {usdSigno(p.pnl)}</li>)}
                </ul>
              ) : <p className={s.suave}>Nada esta semana. 👏</p>}
            </div>
            <div>
              <h4>Lo que hiciste bien</h4>
              {n.fortalezas.length ? <ul>{n.fortalezas.map((f, i) => <li key={i}>{f}</li>)}</ul> : <p className={s.suave}>Anota también lo que haces bien: cuenta igual que los errores.</p>}
            </div>
            <div>
              <h4>Reglas para la próxima semana</h4>
              <ol>{n.reglas.map((r, i) => <li key={i}>{r}</li>)}</ol>
            </div>
          </div>
          <div className={s.pregunta}><b>Para pensar el fin de semana:</b> {n.pregunta}</div>
          {(n.sinNota > 0 || n.plan.sinMarcar > 0) && <p className={s.suave}>{n.sinNota ? `${n.sinNota} ${n.sinNota === 1 ? "trade sin nota" : "trades sin nota"}. ` : ""}Entre más escribas lo que sentiste, más precisa sale la nota.</p>}
        </>
      )}
    </section>
  );
}
