"use client";

// Compras direccionales grandes en una sola operación (más de 2,000 contratos; índices 200 o más), por strike: índices 0-1 DTE,
// ETFs y acciones semanales (Carlos, 29-dic-2026). Datos: /api/compras-grandes · cálculo: lib/comprasGrandes.ts.

import { useEffect, useState } from "react";
import type { ComprasGrandesResponse } from "@/app/api/compras-grandes/route";
import type { Apertura } from "@/lib/comprasGrandes";
import VisionFuturaTickerSearch from "./VisionFuturaTickerSearch";

/** Directos: el buscador solo trae acciones y ETFs, no índices. */
const RAPIDOS = ["SPX", "NDX", "SPY", "QQQ", "GLD"];
const VERDE = "#12b76a";
const ROJO = "#f04438";
const n0 = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${n0(n / 1e3)}K`);
const hora = (iso: string) => new Date(iso).toLocaleString("es", { timeZone: "America/New_York", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const APERTURA: Record<Apertura, { t: string; d: string }> = {
  nueva: { t: "Nueva", d: "Una sola operación fue más grande que todo el OI: no puede ser solo cierre" },
  probable: { t: "Probable", d: "El volumen del día ya pasó el OI" },
  no_se_sabe: { t: "No se sabe", d: "El OI es mayor que el volumen: puede ser apertura o cierre. Se confirma con el OI de mañana" },
};

export default function ComprasGrandes() {
  const [ticker, setTicker] = useState("");
  const [dias, setDias] = useState<1 | 5>(1);
  const [tipo, setTipo] = useState<"todo" | "call" | "put">("todo");
  const [data, setData] = useState<ComprasGrandesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    setData(null);
    setError(null);
    const load = async () => {
      try {
        const res = await fetch(`/api/compras-grandes?ticker=${encodeURIComponent(ticker)}&dias=${dias}`, { cache: "no-store", signal: AbortSignal.timeout(50_000) });
        const j = await res.json();
        if (stop) return;
        if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
        setData(j);
        setError(null);
      } catch (e) {
        // Se conserva la última tabla en pantalla.
        if (!stop) setError(e instanceof Error ? e.message : String(e));
      }
      if (!stop) timer = setTimeout(load, 30_000);
    };
    load();
    return () => { stop = true; clearTimeout(timer); };
  }, [ticker, dias]);

  const filas = data?.filas.filter((f) => tipo === "todo" || f.tipo === tipo) ?? [];
  const c = data?.conteo;

  return (
    <div className="card" style={{ gap: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 16 }}>Compras direccionales grandes</div>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>Índices (SPX, NDX…): 200 contratos o más, 0 o 1 DTE · ETFs y acciones: más de 2,000 contratos, vencimiento semanal (7 días o menos) · en una sola operación</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <VisionFuturaTickerSearch onPick={setTicker} />
        <div className="view-toggle">
          <button className={!ticker ? "active" : ""} onClick={() => { setTicker(""); setDias(1); }}>Todo el mercado</button>
          {(ticker && !RAPIDOS.includes(ticker) ? [...RAPIDOS, ticker] : RAPIDOS).map((t) => (
            <button key={t} className={ticker === t ? "active" : ""} onClick={() => setTicker(t)}>{t}</button>
          ))}
        </div>
        {ticker && (
          <div className="view-toggle">
            <button className={dias === 1 ? "active" : ""} onClick={() => setDias(1)}>Última sesión</button>
            <button className={dias === 5 ? "active" : ""} onClick={() => setDias(5)}>5 sesiones</button>
          </div>
        )}
        <div className="view-toggle">
          {(["todo", "call", "put"] as const).map((t) => (
            <button key={t} className={tipo === t ? "active" : ""} onClick={() => setTipo(t)}>{t === "todo" ? "Calls y puts" : t === "call" ? "Calls" : "Puts"}</button>
          ))}
        </div>
      </div>

      {data?.respaldo && <div style={{ fontSize: 12, color: "#f5b83d" }}>Respaldo: lectura guardada del {hora(data.actualizado)} NY · {data.respaldo}</div>}
      {error && <div className="error">⚠ {error} · reintentando cada 30 s</div>}
      {!data && !error && <div className="wheel-empty">Leyendo el flujo de {ticker || "todo el mercado"}…</div>}

      {data && c && (
        <>
          <div style={{ fontSize: 13 }}>
            <b style={{ color: VERDE }}>Calls: {n0(data.calls.contratos)} contratos · {usd(data.calls.prima)}</b>
            {"  |  "}
            <b style={{ color: ROJO }}>Puts: {n0(data.puts.contratos)} contratos · {usd(data.puts.prima)}</b>
            <span style={{ color: "var(--muted)" }}> · {data.sesiones.length > 1 ? `del ${data.sesiones[data.sesiones.length - 1]} al ${data.sesiones[0]}` : data.sesiones[0] ?? "sin sesión"}</span>
          </div>
          {data.sesiones.length > 1 && <div style={{ fontSize: 12, color: "#f5b83d" }}>MarketSnack borra los contratos ya vencidos: de los días anteriores solo salen los que siguen vivos.</div>}
          {filas.length === 0 ? (
            <div className="wheel-empty">Ninguna compra direccional de ese tamaño{ticker ? ` en ${ticker}` : ""}. Se revisaron {n0(c.revisadas)} operaciones grandes.</div>
          ) : (
            <div className="tablewrap tall">
              <table className="ideas-table">
                <thead>
                  <tr>
                    <th>Activo</th><th className="num">Strike</th><th>Tipo</th><th>Vence</th><th className="num">Contratos</th><th className="num">Operaciones</th>
                    <th className="num">Prima</th><th className="num">Precio</th><th className="num">Activo a</th><th className="num">Falta</th><th className="num">Volumen / OI</th><th>¿Posición nueva?</th><th>Última (NY)</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.symbol}>
                      <td><b>{f.activo}</b></td>
                      <td className="num strong">{f.strike}</td>
                      <td style={{ color: f.tipo === "call" ? VERDE : ROJO, fontWeight: 700 }}>{f.tipo === "call" ? "Call" : "Put"}</td>
                      <td>{f.exp}{f.dte != null ? ` (${f.dte}d)` : ""}</td>
                      <td className="num"><b>{n0(f.contratos)}</b></td>
                      <td className="num">{f.operaciones}</td>
                      <td className="num">{usd(f.prima)}</td>
                      <td className="num">${f.precioProm.toFixed(2)}</td>
                      <td className="num">{f.spot > 0 ? f.spot.toFixed(2) : "—"}</td>
                      <td className="num">{f.distPct != null ? `${f.distPct >= 0 ? "+" : ""}${f.distPct.toFixed(1)}%` : "—"}</td>
                      <td className="num">{n0(f.volumen)} / {n0(f.oi)}</td>
                      <td title={APERTURA[f.apertura].d}>{APERTURA[f.apertura].t}</td>
                      <td>{hora(f.ultima)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.5 }}>
            De {n0(c.revisadas)} operaciones grandes quedan {n0(c.quedan)}. Fuera: {n0(c.porLado)} vendidas al bid o en el medio, {n0(c.porSpread)} de spreads, {n0(c.porAcciones)} atadas a acciones, {n0(c.porMuyItm)} muy dentro del dinero y {n0(c.porVencimiento)} con vencimiento más largo.
            {data.truncado ? " Hay más operaciones de las que se pudieron leer: faltan las más viejas." : ""} Comprar al ask no garantiza que sea una apuesta: puede ser cobertura o cierre de un corto.
          </div>
        </>
      )}
    </div>
  );
}
