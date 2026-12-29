"use client";

// Avisos en pantalla dentro de VisionFutura cuando entra una compra direccional grande (Carlos, 29-dic-2026:
// "SPX hubo una compra de put en el strike 7380 de 1000 contratos… en el último minuto"). Mismos filtros que la
// tabla de Búsqueda de contratos. Datos: /api/compras-grandes/recientes · cálculo: lib/comprasGrandes.ts.
// Prueba con el mercado cerrado: ?avisosEn=2026-12-29T14:58:30Z hace como si fuera esa hora y sigue corriendo.

import { useEffect, useRef, useState } from "react";
import type { ComprasRecientesResponse } from "@/app/api/compras-grandes/recientes/route";
import { juntarAvisos, type Aviso } from "@/lib/comprasGrandes";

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

export default function ComprasGrandesAvisos({ activo, label, pausado }: { activo: string; label: string; pausado: boolean }) {
  const [modo, setModo] = useState<Modo>("todo");
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<boolean | null>(null);
  const [ahora, setAhora] = useState(0);
  const vistos = useRef<Set<number>>(new Set());
  const primera = useRef(true);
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

  const activa = modo !== "no" && !pausado;
  useEffect(() => {
    if (!activa) { setAvisos([]); return; }
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const en = Date.parse(new URLSearchParams(window.location.search).get("avisosEn") ?? "");
    if (Number.isFinite(en) && corrido.current === 0) corrido.current = en - Date.now();
    primera.current = true;
    const load = async () => {
      try {
        const qs = corrido.current ? `?en=${new Date(Date.now() + corrido.current).toISOString()}` : "";
        const res = await fetch(`/api/compras-grandes/recientes${qs}`, { cache: "no-store", signal: AbortSignal.timeout(25_000) });
        const j = (await res.json()) as ComprasRecientesResponse & { error?: string };
        if (stop) return;
        if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
        const nuevas = j.ops.filter((o) => !vistos.current.has(o.id) && (!primera.current || j.ahora - o.t <= AL_ABRIR_MS));
        for (const o of j.ops) vistos.current.add(o.id);
        primera.current = false;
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
    return () => { stop = true; clearTimeout(timer); clearInterval(reloj); };
  }, [activa]);

  const enPantalla = avisos.filter((a) => modo === "todo" || a.activo === activo).sort((a, b) => b.visto - a.visto || b.t - a.t);
  const reloj = Math.max(ahora, ...avisos.map((a) => a.visto)) + corrido.current;
  const estado = pausado ? "en pausa durante la repetición"
    : modo === "no" ? ""
    : error ? `⚠ sin lectura: ${error} · reintentando`
    : abierto === false ? "mercado cerrado"
    : abierto ? "vigilando" : "conectando…";

  return (
    <>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
        <span>🔔 Avisos de compras grandes</span>
        <div className="view-toggle">
          <button className={modo === "todo" ? "active" : ""} onClick={() => elegir("todo")}>Todo el mercado</button>
          <button className={modo === "activo" ? "active" : ""} onClick={() => elegir("activo")}>Solo {label}</button>
          <button className={modo === "no" ? "active" : ""} onClick={() => elegir("no")}>Apagado</button>
        </div>
        <span style={{ color: error && activa ? "var(--amber-text)" : "var(--muted)", fontSize: 12 }}>{estado}</span>
      </div>

      <div role="status" aria-live="polite" style={{ position: "fixed", right: 20, bottom: 20, zIndex: 60, width: 340, maxWidth: "calc(100vw - 40px)", display: "flex", flexDirection: "column", gap: 10 }}>
        {enPantalla.slice(0, MAX).map((a) => {
          const color = a.tipo === "call" ? VERDE : ROJO;
          return (
            <div key={`${a.symbol}-${a.desde}`} style={{ background: "#0f1522", border: `1px solid ${color}`, borderLeft: `5px solid ${color}`, borderRadius: 10, padding: "12px 14px", boxShadow: "0 8px 24px rgba(0,0,0,0.5)", color: "#e6eaf4" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 15, fontWeight: 700 }}>
                <span>{a.activo} · <span style={{ color }}>compra de {a.tipo === "call" ? "CALL" : "PUT"}</span> en {a.strike}</span>
                <button aria-label="Cerrar aviso" onClick={() => setAvisos((l) => l.filter((x) => x !== a))} style={{ background: "none", border: "none", color: "#8f9ab3", cursor: "pointer", fontSize: 15, padding: 0 }}>✕</button>
              </div>
              <div style={{ fontSize: 14, marginTop: 4 }}><b>{n0(a.contratos)} contratos</b> · {usd(a.prima)}{a.operaciones > 1 ? ` · ${a.operaciones} operaciones` : ""}</div>
              <div style={{ fontSize: 12, marginTop: 4, color: "#8f9ab3" }}>{hace(reloj - a.t)} · {a.exp === diaNY(a.t) ? "vence hoy" : `vence ${a.exp}`}</div>
            </div>
          );
        })}
        {enPantalla.length > MAX && <div style={{ fontSize: 12, color: "#8f9ab3", textAlign: "right" }}>+{enPantalla.length - MAX} más en Búsqueda de contratos</div>}
      </div>
    </>
  );
}
