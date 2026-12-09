"use client";

// "Ruptura de piso simple" (corto /MES, reglas del 8-dic-2026) en Prueba y Prueba 2, debajo de
// "Cambios de posicionamiento de hoy". Motor: lib/visionFuturaPisoBreak.ts (corre en el servidor).
// Avisos: en pantalla, sonido que se repite cada 15 s hasta "✓ Visto" y notificación de Windows si la
// pestaña no está a la vista. Cada aviso sale una sola vez (localStorage), y al abrir no salen los de
// más de 10 minutos atrás.

import { useEffect, useMemo, useRef, useState } from "react";
import type { PisoBreakView } from "@/lib/visionFuturaPisoBreakStore";
import type { PisoTrade } from "@/lib/visionFuturaPisoBreak";

const SEEN_KEY = "visionary.visionFutura.pisoAvisos";
const MAX_AGE_MS = 10 * 60_000;
const REPEAT_MS = 15_000;

type AvisoKind = "entrada" | "objetivo" | "stop" | "cierre";
interface Aviso { id: string; kind: AvisoKind; at: number; title: string; lines: string[] }

const hm = (ms: number | null) => (ms == null ? "—" : new Date(ms).toLocaleTimeString("es-MX", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }));
const n2 = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const n0 = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 1 });
const usd = (v: number | null) => (v == null ? "—" : `${v < 0 ? "−" : "+"}$${Math.abs(v).toFixed(2)}`);
const pts = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}`);
/** /MES = SPX + base guardada al entrar. */
const mes = (tr: PisoTrade, spx: number | null) => (spx == null ? null : tr.esBasis != null ? spx + tr.esBasis : null);
const mesTxt = (tr: PisoTrade, spx: number | null) => {
  const m = mes(tr, spx);
  return m != null ? n2(m) : `${n2(spx)} SPX`;
};

function readSeen(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[]); } catch { return new Set(); }
}
function writeSeen(s: Set<string>) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...s].slice(-300))); } catch { /* sin almacenamiento */ }
}

function avisosOf(trades: PisoTrade[]): Aviso[] {
  const out: Aviso[] = [];
  for (const tr of trades) {
    if (tr.entry != null && tr.status !== "esperando" && tr.status !== "cancelada") {
      out.push({
        id: `${tr.id}:entrada`, kind: "entrada", at: tr.entryAt,
        title: `⏰ ENTRA AHORA · vender 1 /MES a ${mesTxt(tr, tr.entry)}`,
        lines: [
          `Piso ${n0(tr.piso)} se rompió a las ${hm(tr.signalAt)} (ya pasó el minuto de espera).`,
          `Stop ${mesTxt(tr, tr.stop)} (+12) · Objetivo ${mesTxt(tr, tr.target)} (−20) en precio del /MES.`,
          `Gamma negativa · ${tr.fuentes.join(", ")}`,
          "Si no toca ninguno, sale a las 15:59.",
        ],
      });
    }
    if (tr.status === "objetivo" || tr.status === "stop" || tr.status === "cierre") {
      const title = tr.status === "objetivo" ? "llegó al objetivo" : tr.status === "stop" ? "tocó el stop" : "cierre del día";
      out.push({
        id: `${tr.id}:${tr.status}`, kind: tr.status, at: tr.exitAt ?? Date.now(),
        title: `Piso ${n0(tr.piso)} · ${title}`,
        lines: [`Salida ${mesTxt(tr, tr.exit)} · ${pts(tr.points)} pts · ${usd(tr.usd)} por 1 /MES`],
      });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// ── Sonidos (WebAudio): tres pitidos = entrada, uno agudo = objetivo, dos graves = stop ──
let audioCtx: AudioContext | null = null;
function beep(freq: number, startS: number, durS: number) {
  try {
    audioCtx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = "sine";
    o.frequency.value = freq;
    const t0 = audioCtx.currentTime + startS;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durS);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0);
    o.stop(t0 + durS + 0.05);
  } catch { /* sin audio */ }
}
function playFor(kind: AvisoKind) {
  if (kind === "entrada") [0, 0.3, 0.6].forEach((s) => beep(880, s, 0.2));
  else if (kind === "objetivo") beep(1320, 0, 0.45);
  else if (kind === "stop") [0, 0.4].forEach((s) => beep(330, s, 0.3));
  else beep(660, 0, 0.35);
}

const STATUS: Record<PisoTrade["status"], { txt: string; color: string }> = {
  esperando: { txt: "esperando su minuto", color: "var(--amber-text)" },
  abierta: { txt: "abierta", color: "#7aa2ff" },
  objetivo: { txt: "objetivo ✓", color: "var(--green)" },
  stop: { txt: "stop", color: "var(--red-soft)" },
  cierre: { txt: "cierre 15:59", color: "var(--muted)" },
  cancelada: { txt: "cancelada", color: "var(--faint)" },
};

export default function VisionFuturaPisoBreak({ data }: { data: PisoBreakView }) {
  const avisos = useMemo(() => avisosOf(data.trades), [data.trades]);
  const [queue, setQueue] = useState<Aviso[]>([]);
  const seenRef = useRef<Set<string> | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | "none">("none");

  useEffect(() => {
    try { setPerm(typeof Notification === "undefined" ? "none" : Notification.permission); } catch { setPerm("none"); }
  }, []);

  // Avisos nuevos: una sola vez (aunque se recargue); los de más de 10 min se marcan vistos sin sonar.
  useEffect(() => {
    seenRef.current ??= readSeen();
    const seen = seenRef.current;
    const now = Date.now();
    const fresh: Aviso[] = [];
    for (const a of avisos) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      if (now - a.at > MAX_AGE_MS) continue;
      fresh.push(a);
    }
    if (fresh.length === 0) return;
    writeSeen(seen);
    setQueue((q) => [...q, ...fresh.filter((f) => !q.some((x) => x.id === f.id))]);
    const last = fresh[fresh.length - 1];
    playFor(last.kind);
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
        for (const a of fresh) new Notification(a.title, { body: a.lines.join("\n"), tag: a.id, requireInteraction: true });
      }
    } catch { /* sin notificaciones */ }
  }, [avisos]);

  // Sonido que se repite cada 15 s hasta tocar "✓ Visto".
  useEffect(() => {
    if (queue.length === 0) return;
    const id = window.setInterval(() => playFor(queue[queue.length - 1].kind), REPEAT_MS);
    return () => window.clearInterval(id);
  }, [queue]);

  const pending = data.trades.filter((t) => t.status === "esperando");
  const s = data.summary;
  const gammaNeg = data.regime === "negativo";
  const cell: React.CSSProperties = { padding: "3px 8px", whiteSpace: "nowrap", textAlign: "right" };
  const head: React.CSSProperties = { ...cell, color: "var(--faint)", fontWeight: 600, borderBottom: "1px solid var(--border)" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 12, border: "1px solid var(--border)", borderRadius: 10, padding: 12, background: "var(--surface)" }}>
      {queue.map((a) => (
        <div key={a.id} role="alert" style={{
          display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 12px", borderRadius: 8,
          background: a.kind === "entrada" ? "rgba(249,112,102,0.16)" : a.kind === "objetivo" ? "rgba(18,183,106,0.16)" : "rgba(154,165,192,0.14)",
          border: `1px solid ${a.kind === "entrada" ? "#f97066" : a.kind === "objetivo" ? "#12b76a" : a.kind === "stop" ? "#f97066" : "#9aa5c0"}`,
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{a.title}</div>
            {a.lines.map((l, i) => <div key={i} style={{ color: "var(--muted)", marginTop: 2 }}>{l}</div>)}
          </div>
          <button onClick={() => setQueue((q) => q.filter((x) => x.id !== a.id))}
            style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface-2, #1c2538)", color: "inherit", cursor: "pointer", fontWeight: 700 }}>
            ✓ Visto
          </button>
        </div>
      ))}

      <div style={{ display: "flex", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
        <b style={{ fontSize: 13 }}>Ruptura de piso simple · corto /MES</b>
        <span style={{ color: gammaNeg ? "var(--red-soft)" : "var(--muted)", fontWeight: 700 }}>
          Gamma {data.regime === "negativo" ? "negativa ✓" : data.regime === "positivo" ? "positiva · no opera" : "sin dato · no opera"}
        </span>
        <span style={{ color: "var(--muted)" }}>
          Hoy: {s.entradas} entradas · <span style={{ color: "var(--green)" }}>{s.ganadas} ganadas</span> · <span style={{ color: "var(--red-soft)" }}>{s.perdidas} perdidas</span> · <b style={{ color: s.usdCerrado >= 0 ? "var(--green)" : "var(--red-soft)" }}>{usd(s.usdCerrado)}</b> cerrados
        </span>
        {perm === "default" && (
          <button onClick={() => { try { void Notification.requestPermission().then(setPerm); } catch { /* sin notificaciones */ } }}
            style={{ fontSize: 12, background: "none", border: "none", color: "var(--accent)", cursor: "pointer", padding: 0 }}>
            Activar notificaciones de Windows
          </button>
        )}
        {perm === "denied" && <span style={{ color: "var(--faint)" }}>Notificaciones bloqueadas en el navegador</span>}
      </div>

      {pending.map((p) => (
        <div key={p.id} style={{ color: "var(--amber-text)", fontWeight: 700 }}>
          ⏳ Piso {n0(p.piso)} roto a las {hm(p.signalAt)} — espera su minuto: entra a las {hm(p.entryAt)}
        </div>
      ))}

      <div>
        <div style={{ color: "var(--faint)", marginBottom: 2 }}>Pisos más cerca de dar señal</div>
        {data.watch.length === 0 ? (
          <div style={{ color: "var(--faint)" }}>Sin pisos a 40 pts o menos del precio.</div>
        ) : (
          <div style={{ display: "grid", gap: 2, fontVariantNumeric: "tabular-nums" }}>
            {data.watch.map((w) => (
              <div key={w.piso} style={{ display: "grid", gridTemplateColumns: "64px 84px 230px 1fr", gap: 8 }}>
                <b>{n0(w.piso)}</b>
                <span style={{ color: "var(--muted)" }}>{w.dist >= 0 ? "+" : "−"}{Math.abs(w.dist).toFixed(1)} pts</span>
                <span>
                  <span style={{ color: w.fromAbove ? "var(--green)" : "var(--red-soft)" }}>{w.fromAbove ? "✓" : "✗"}</span> venía de arriba{" "}
                  <span style={{ color: w.holdsBelow ? "var(--green)" : "var(--red-soft)" }}>{w.holdsBelow ? "✓" : "✗"}</span> se sostiene
                </span>
                <span style={{ color: "var(--faint)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{w.why} · {w.fuentes.join(", ")}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", fontVariantNumeric: "tabular-nums", minWidth: 760 }}>
          <thead>
            <tr>
              {["Señal", "Entrada", "Piso", "Entrada /MES", "Stop", "Objetivo", "Estado", "Salida", "Puntos", "$ 1 /MES"].map((h) => <th key={h} style={head}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.trades.length === 0 ? (
              <tr><td colSpan={10} style={{ ...cell, textAlign: "left", color: "var(--faint)" }}>Sin entradas hoy.</td></tr>
            ) : [...data.trades].reverse().map((tr) => (
              <tr key={tr.id}>
                <td style={cell}>{hm(tr.signalAt)}</td>
                <td style={cell}>{hm(tr.entryAt)}</td>
                <td style={cell} title={tr.fuentes.join(", ")}>{n0(tr.piso)}</td>
                <td style={cell}>{tr.entry == null ? "—" : mesTxt(tr, tr.entry)}</td>
                <td style={cell}>{tr.stop == null ? "—" : mesTxt(tr, tr.stop)}</td>
                <td style={cell}>{tr.target == null ? "—" : mesTxt(tr, tr.target)}</td>
                <td style={{ ...cell, color: STATUS[tr.status].color, fontWeight: 700 }}>{STATUS[tr.status].txt}</td>
                <td style={cell}>{tr.exit == null ? "—" : `${mesTxt(tr, tr.exit)} · ${hm(tr.exitAt)}`}</td>
                <td style={{ ...cell, color: (tr.points ?? 0) > 0 ? "var(--green)" : (tr.points ?? 0) < 0 ? "var(--red-soft)" : undefined }}>{pts(tr.points)}</td>
                <td style={{ ...cell, fontWeight: 700, color: (tr.usd ?? 0) > 0 ? "var(--green)" : (tr.usd ?? 0) < 0 ? "var(--red-soft)" : undefined }}>{usd(tr.usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ color: "var(--faint)" }}>
        Solo avisa, no manda órdenes; va aparte de las alertas de scalp. Señal: venía de arriba (15 min) · ≥ 2 y ≤ 8 pts abajo del piso por ≥ 1 min · gamma negativa.
        Entra 1 min después · stop +12 por cierre de vela de 1 min · objetivo −20 por toque · sale a las 15:59 · una por piso cada 20 min · nada nuevo después de 15:30.
        $ con $5/pt, comisión $1.50 y 1 tick de deslizamiento por lado (sin deslizamiento en el objetivo).
        {data.barsSource == null && data.trades.some((t) => t.status === "abierta") ?" · Sin velas de 1 min ahora: el stop se revisa con cada lectura." : ""}
      </div>
    </div>
  );
}
