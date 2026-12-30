"use client";

// Avisos dentro de VisionFutura cuando entra una compra direccional grande (Carlos, 29-dic-2026: "SPX hubo una
// compra de put en el strike 7380 de 1000 contratos… en el último minuto"). Salen debajo del panel VIX · SPY · QQQ.
// Mismos filtros que la tabla de Búsqueda de contratos. Cálculo: lib/comprasGrandes.ts.
//  · En vivo: /api/compras-grandes/recientes cada 10 s.
//  · Repetición: /api/compras-grandes/dia (el día entero, una vez) y salen al llegar el cursor a esa hora.
// Prueba con el mercado cerrado: ?avisosEn=2026-12-29T14:58:30Z hace como si fuera esa hora y sigue corriendo.

import { useEffect, useRef, useState } from "react";
import type { ComprasRecientesResponse } from "@/app/api/compras-grandes/recientes/route";
import { avisosRepeticion, juntarAvisos, type Aviso } from "@/lib/comprasGrandes";
import type { ComprasDelDia } from "@/lib/comprasGrandesDia";

type Modo = "todo" | "activo" | "no";
const KEY = "visionary.visionFutura.avisosCompras";
const CADA_MS = 10_000;
const DURA_MS = 25_000;
/** Al abrir la página no se avisa lo que ya pasó hace rato. */
const AL_ABRIR_MS = 90_000;
const MAX = 4;
const VERDE = "#12b76a";
const ROJO = "#f04438";
const n0 = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${n0(n / 1e3)}K`);
const hace = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `hace ${s} s` : `hace ${Math.floor(s / 60)} min ${s % 60} s`;
};
const diaNY = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const horaNY = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" });

interface Props {
  /** Ticker en MarketSnack del activo abierto (NQ → NDX). */
  activo: string;
  label: string;
  repeticion: boolean;
  /** Día y hora (ms) del cursor; null mientras carga la repetición. */
  replayDate: string | null;
  replayMs: number | null;
}

export default function ComprasGrandesAvisos({ activo, label, repeticion, replayDate, replayMs }: Props) {
  const [modo, setModo] = useState<Modo>("todo");
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<boolean | null>(null);
  const [ahora, setAhora] = useState(0);
  const [dia, setDia] = useState<ComprasDelDia | null>(null);
  const [cerrados, setCerrados] = useState<Set<string>>(new Set());
  const vistos = useRef<Set<number>>(new Set());
  const corrido = useRef(0);

  useEffect(() => {
    try {
      const m = localStorage.getItem(KEY);
      if (m === "todo" || m === "activo" || m === "no") setModo(m);
    } catch { /* sin storage */ }
  }, []);
  const elegir = (m: Modo) => {
    setModo(m);
    try { localStorage.setItem(KEY, m); } catch { /* sin storage */ }
  };

  // ── En vivo ──
  const vivo = modo !== "no" && !repeticion;
  useEffect(() => {
    if (!vivo) return;
    let stop = false;
    let primera = true;
    let timer: ReturnType<typeof setTimeout>;
    const en = Date.parse(new URLSearchParams(window.location.search).get("avisosEn") ?? "");
    if (Number.isFinite(en) && corrido.current === 0) corrido.current = en - Date.now();
    setError(null);
    const load = async () => {
      try {
        const qs = corrido.current ? `?en=${new Date(Date.now() + corrido.current).toISOString()}` : "";
        const res = await fetch(`/api/compras-grandes/recientes${qs}`, { cache: "no-store", signal: AbortSignal.timeout(25_000) });
        const j = (await res.json()) as ComprasRecientesResponse & { error?: string };
        if (stop) return;
        if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
        const alAbrir = primera;
        const nuevas = j.ops.filter((o) => !vistos.current.has(o.id) && (!alAbrir || j.ahora - o.t <= AL_ABRIR_MS));
        for (const o of j.ops) vistos.current.add(o.id);
        primera = false;
        setAbierto(j.abierto);
        setError(null);
        if (nuevas.length) setAvisos((a) => juntarAvisos(a, nuevas, Date.now()));
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : String(e));
      }
      if (!stop) timer = setTimeout(load, CADA_MS);
    };
    load();
    const reloj = setInterval(() => {
      setAhora(Date.now());
      setAvisos((a) => (a.some((x) => Date.now() - x.visto > DURA_MS) ? a.filter((x) => Date.now() - x.visto <= DURA_MS) : a));
    }, 1_000);
    return () => { stop = true; clearTimeout(timer); clearInterval(reloj); setAvisos([]); };
  }, [vivo]);

  // ── Repetición: el día entero una sola vez; lo que se ve sale del cursor ──
  const fechaRep = modo !== "no" && repeticion ? replayDate : null;
  useEffect(() => {
    setDia(null);
    setCerrados(new Set());
    if (!fechaRep) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    setError(null);
    const load = async () => {
      try {
        const res = await fetch(`/api/compras-grandes/dia?date=${fechaRep}`, { cache: "no-store", signal: AbortSignal.timeout(60_000) });
        const j = (await res.json()) as ComprasDelDia & { error?: string };
        if (stop) return;
        if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
        setDia(j);
        setError(null);
      } catch (e) {
        if (stop) return;
        setError(e instanceof Error ? e.message : String(e));
        timer = setTimeout(load, CADA_MS);
      }
    };
    load();
    return () => { stop = true; clearTimeout(timer); };
  }, [fechaRep]);

  const clave = (a: Aviso) => `${a.symbol}-${a.desde}`;
  const deRepeticion = dia && replayMs != null ? avisosRepeticion(dia.ops, replayMs) : [];
  const enPantalla = (repeticion ? deRepeticion : avisos)
    .filter((a) => modo !== "no" && (modo === "todo" || a.activo === activo) && !cerrados.has(clave(a)))
    .sort((a, b) => b.visto - a.visto || b.t - a.t);
  const reloj = repeticion ? replayMs ?? 0 : Math.max(ahora, ...avisos.map((a) => a.visto)) + corrido.current;

  const cubre = dia?.cubre?.map((c) => `${c.activo} hasta ${horaNY(c.hasta)}`).join(", ");
  const estado = modo === "no" ? "apagado"
    : error ? `⚠ sin lectura: ${error} · reintentando`
    : repeticion
      ? !dia ? "cargando las compras de ese día…"
        : dia.fuente === "nada" ? "⚠ de este día no quedaron guardadas las compras (MarketSnack borra los contratos vencidos)"
        : dia.fuente === "respaldo" ? `⚠ Respaldo: solo ${cubre}; puede colarse algún spread`
        : `${n0(dia.ops.length)} compras grandes ese día`
    : abierto === false ? "mercado cerrado"
    : abierto ? "vigilando · sin compras nuevas" : "conectando…";
  const ambar = modo !== "no" && estado.startsWith("⚠");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
        <b>🔔 Compras grandes</b>
        <div className="view-toggle" style={{ fontSize: 12 }}>
          {([["todo", "Todo"], ["activo", label], ["no", "No"]] as const).map(([m, t]) => (
            <button key={m} className={modo === m ? "active" : ""} onClick={() => elegir(m)} style={{ padding: "4px 10px", fontSize: 12 }}
              title={m === "todo" ? "Avisar de todo el mercado" : m === "activo" ? `Avisar solo de ${label}` : "Apagar los avisos"}>{t}</button>
          ))}
        </div>
      </div>
      {(enPantalla.length === 0 || ambar) && <div style={{ fontSize: 12, color: ambar ? "var(--amber-text)" : "var(--muted)" }}>{estado}</div>}

      <div role="status" aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {enPantalla.slice(0, MAX).map((a) => {
          const color = a.tipo === "call" ? VERDE : ROJO;
          return (
            <div key={clave(a)} style={{ background: "#0f1522", border: `1px solid ${color}`, borderLeft: `5px solid ${color}`, borderRadius: 10, padding: "10px 12px", color: "#e6eaf4" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14, fontWeight: 700 }}>
                <span>{a.activo} · <span style={{ color }}>compra de {a.tipo === "call" ? "CALL" : "PUT"}</span> en {a.strike}</span>
                <button aria-label="Cerrar aviso" onClick={() => setCerrados((c) => new Set(c).add(clave(a)))} style={{ background: "none", border: "none", color: "#8f9ab3", cursor: "pointer", fontSize: 14, padding: 0 }}>✕</button>
              </div>
              <div style={{ fontSize: 13, marginTop: 4 }}><b>{n0(a.contratos)} contratos</b> · {usd(a.prima)}{a.operaciones > 1 ? ` · ${a.operaciones} operaciones` : ""}</div>
              <div style={{ fontSize: 12, marginTop: 4, color: "#8f9ab3" }}>{repeticion ? horaNY(a.t) : hace(reloj - a.t)} · {a.exp === diaNY(a.t) ? "vence hoy" : `vence ${a.exp}`}</div>
            </div>
          );
        })}
        {enPantalla.length > MAX && <div style={{ fontSize: 12, color: "#8f9ab3" }}>+{enPantalla.length - MAX} más</div>}
      </div>
    </div>
  );
}
