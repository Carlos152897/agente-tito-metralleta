"use client";

// Prueba 3 (Carlos, 9-dic-2026: "solo las posiciones de los market makers… ver en dónde va en realidad el dinero").
// Posición de los MM por strike = contraparte del dinero grande filtrado (lib/visionFuturaPrueba3.ts), y cuánto
// ruido se quitó. Se dibuja arriba de "Cambios de posicionamiento de hoy", solo en Prueba 3.

import type { PosicionMM, Prueba3Conteo, Prueba3Filtros } from "@/lib/visionFuturaPrueba3";
import type { PruebaUnit } from "@/lib/visionFuturaPrueba";

const ROL: Record<NonNullable<PosicionMM["rol"]>, { txt: string; color: string }> = {
  resistencia: { txt: "Techo MM", color: "#12b76a" },
  piso: { txt: "Piso MM", color: "#a78bfa" },
  acelera_arriba: { txt: "Empuja ↑", color: "#7aa2ff" },
  acelera_abajo: { txt: "Empuja ↓", color: "#f97066" },
};

export default function VisionFuturaMarketMakers({ info, unit }: {
  info: { filtros: Prueba3Filtros; conteo: Prueba3Conteo; mm: PosicionMM[]; spot: number };
  unit: PruebaUnit;
}) {
  const { conteo: c, filtros: f, mm, spot } = info;
  const fmt = (v: number) => {
    if (v === 0) return "—";
    const a = Math.abs(v);
    const s = unit === "delta" ? (a >= 1e9 ? `$${(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : `$${(a / 1e3).toFixed(0)}K`) : a.toLocaleString("en-US", { maximumFractionDigits: 0 });
    return `${v > 0 ? "largo " : "corto "}${s}`;
  };
  const peso = (x: PosicionMM) => (x.strike >= spot ? Math.abs(x.calls) : Math.abs(x.puts));
  const cerca = mm.filter((x) => Math.abs(x.strike - spot) <= 60 && x.rol);
  const mayor = (rol: PosicionMM["rol"]) => cerca.filter((x) => x.rol === rol).sort((a, b) => peso(b) - peso(a))[0];
  const techo = mayor("resistencia"), piso = mayor("piso"), arriba = mayor("acelera_arriba"), abajo = mayor("acelera_abajo");
  const top = [...cerca].sort((a, b) => peso(b) - peso(a)).slice(0, 12).sort((a, b) => b.strike - a.strike);
  const pct = c.total > 0 ? Math.round((c.quedan / c.total) * 100) : 0;
  const cell: React.CSSProperties = { padding: "3px 8px", whiteSpace: "nowrap", textAlign: "right" };
  const head: React.CSSProperties = { ...cell, color: "var(--faint)", fontWeight: 600, borderBottom: "1px solid var(--border)" };
  const nf = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 1 });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 12, border: "1px solid var(--border)", borderRadius: 10, padding: 12, background: "var(--surface)" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
        <b style={{ fontSize: 13 }}>Posición de los market makers · solo dinero grande</b>
        <span style={{ color: "var(--muted)" }}>
          quedan <b>{c.quedan.toLocaleString("en-US")}</b> de {c.total.toLocaleString("en-US")} operaciones ({pct}%) · fuera: {c.porPrima.toLocaleString("en-US")} por prima &lt; ${f.minPremium / 1000}K
          {f.minContratos > 0 ? ` · ${c.porContratos.toLocaleString("en-US")} por < ${f.minContratos} contratos` : ""}
          {f.soloAperturas ? ` · ${c.porCierre.toLocaleString("en-US")} cierres` : ""}
          {f.sinSpreads ? ` · ${c.porSpread.toLocaleString("en-US")} patas de spreads` : ""}
        </span>
      </div>

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        {[
          { l: "Techo de los MM", x: techo, v: techo?.calls },
          { l: "Piso de los MM", x: piso, v: piso?.puts },
          { l: "Donde empujan ↑", x: arriba, v: arriba?.calls },
          { l: "Donde empujan ↓", x: abajo, v: abajo?.puts },
        ].map(({ l, x, v }) => (
          <div key={l} style={{ minWidth: 150 }}>
            <div style={{ color: "var(--faint)" }}>{l}</div>
            {x ? <div><b style={{ color: ROL[x.rol!].color, fontSize: 14 }}>{nf(x.strike)}</b> <span style={{ color: "var(--muted)" }}>{fmt(v ?? 0)} {x.strike >= spot ? "calls" : "puts"}</span></div>
              : <div style={{ color: "var(--faint)" }}>—</div>}
          </div>
        ))}
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", fontVariantNumeric: "tabular-nums", minWidth: 620 }}>
          <thead>
            <tr>{["Strike", "MM en calls", "MM en puts", "Qué hacen", ""].map((h, i) => <th key={i} style={{ ...head, textAlign: i >= 3 ? "left" : "right" }}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {top.length === 0 ? (
              <tr><td colSpan={5} style={{ ...cell, textAlign: "left", color: "var(--faint)" }}>Sin posiciones grandes a ±60 pts con estos filtros.</td></tr>
            ) : top.map((x) => (
              <tr key={x.strike} style={{ background: Math.abs(x.strike - spot) < 2.5 ? "rgba(45,212,191,0.08)" : undefined }}>
                <td style={{ ...cell, fontWeight: 700 }}>{nf(x.strike)}{x.strike >= spot ? " ↑" : " ↓"}</td>
                <td style={{ ...cell, color: x.calls > 0 ? "#12b76a" : x.calls < 0 ? "#f97066" : "var(--faint)" }}>{fmt(x.calls)}</td>
                <td style={{ ...cell, color: x.puts > 0 ? "#12b76a" : x.puts < 0 ? "#f97066" : "var(--faint)" }}>{fmt(x.puts)}</td>
                <td style={{ ...cell, textAlign: "left", color: ROL[x.rol!].color, fontWeight: 700 }}>{ROL[x.rol!].txt}</td>
                <td style={{ ...cell, textAlign: "left", color: "var(--muted)" }}>{x.texto}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ color: "var(--faint)" }}>
        Nadie publica la posición real de los market makers: es la contraparte del dinero grande (cliente compra calls → MM corto calls).
        Arriba del precio cuentan sus calls, abajo sus puts. Largos = frenan (venden subidas / compran caídas); cortos = empujan el precio hacia ese strike.
        Las barras de la escalera son ese mismo dinero grande: verde = calls compradas + puts vendidas, morado = puts compradas + calls vendidas. Precio de referencia {nf(spot)}.
      </div>
    </div>
  );
}
