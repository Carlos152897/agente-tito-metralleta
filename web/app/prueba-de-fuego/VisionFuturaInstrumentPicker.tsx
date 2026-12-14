"use client";

// Lista desplegable de instrumentos (Carlos, 13-dic: "como la tiene Sofía en ticker"): Índices, ETF y
// Acciones. Reemplaza los botones sueltos; los modos noche (/ES, /NQ) ya no se ofrecen.

import { useEffect, useRef, useState } from "react";

export interface InstrumentGroup {
  title: string;
  items: { id: string; label: string; sub: string }[];
}

export const INSTRUMENT_GROUPS: InstrumentGroup[] = [
  {
    title: "Índices",
    items: [
      { id: "SPX", label: "SPX", sub: "S&P 500" },
      { id: "NQ", label: "NDX", sub: "Nasdaq 100" },
    ],
  },
  {
    title: "ETF",
    items: [
      { id: "SPY", label: "SPY", sub: "S&P 500 ETF" },
      { id: "QQQ", label: "QQQ", sub: "Nasdaq 100 ETF" },
      { id: "GLD", label: "GLD", sub: "Oro" },
    ],
  },
  {
    title: "Acciones",
    items: [
      { id: "AMZN", label: "AMZN", sub: "Amazon" },
      { id: "TSLA", label: "TSLA", sub: "Tesla" },
      { id: "AMD", label: "AMD", sub: "AMD" },
      { id: "MSFT", label: "MSFT", sub: "Microsoft" },
      { id: "GOOGL", label: "GOOGL", sub: "Alphabet" },
      { id: "NVDA", label: "NVDA", sub: "Nvidia" },
    ],
  },
];

export const PICKER_IDS: string[] = INSTRUMENT_GROUPS.flatMap((g) => g.items.map((i) => i.id));

export default function VisionFuturaInstrumentPicker({ value, onPick }: { value: string; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const cur = INSTRUMENT_GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g.title }))).find((i) => i.id === value);

  return (
    <div ref={boxRef} style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Elegir instrumento"
        style={{
          display: "flex", alignItems: "center", gap: 10, padding: "6px 12px", borderRadius: 10, cursor: "pointer", minWidth: 170,
          border: `1px solid ${open ? "var(--accent)" : "var(--border)"}`, background: "var(--panel-2)", color: "var(--text)",
        }}
      >
        <span style={{ textAlign: "left", flex: 1 }}>
          <span style={{ display: "block", fontWeight: 700, fontSize: 15 }}>{cur?.label ?? value}</span>
          <span style={{ display: "block", fontSize: 10, color: "var(--faint)" }}>{cur ? `${cur.group} · ${cur.sub}` : "Acción · buscada"}</span>
        </span>
        <span style={{ fontSize: 11, color: "var(--muted)" }}>{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div
          role="listbox"
          style={{
            position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 50, minWidth: 220, maxHeight: 420, overflowY: "auto",
            padding: 6, borderRadius: 12, border: "1px solid var(--border)", background: "var(--panel)", boxShadow: "0 10px 30px rgba(0,0,0,.45)",
          }}
        >
          {INSTRUMENT_GROUPS.map((g) => (
            <div key={g.title} style={{ marginBottom: 4 }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.8, color: "var(--muted)", padding: "6px 8px 4px", textTransform: "uppercase" }}>{g.title}</div>
              {g.items.map((i) => {
                const sel = i.id === value;
                return (
                  <button
                    key={i.id}
                    role="option"
                    aria-selected={sel}
                    onClick={() => { setOpen(false); onPick(i.id); }}
                    style={{
                      display: "flex", width: "100%", alignItems: "baseline", gap: 10, padding: "6px 8px", borderRadius: 8, cursor: "pointer", textAlign: "left",
                      border: "none", background: sel ? "var(--accent-dim)" : "transparent", color: "var(--text)",
                    }}
                    onMouseEnter={(e) => { if (!sel) e.currentTarget.style.background = "var(--panel-2)"; }}
                    onMouseLeave={(e) => { if (!sel) e.currentTarget.style.background = "transparent"; }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 14, minWidth: 62 }}>{i.label}</span>
                    <span style={{ fontSize: 11, color: sel ? "var(--accent)" : "var(--faint)" }}>{i.sub}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
