"use client";

// Pestaña VisionFutura (Prueba de Fuego, pedido explícito de Carlos, oct 2026):
// SPX con conversión a SPY y /ES — Magneto, imán positivo/negativo, pisos,
// resistencias, gamma flip, VIX con rango esperado, y dónde están
// posicionados los dealers según el flujo de MarketSnack. Datos de
// /api/vision-futura (cálculo puro en lib/visionFutura.ts).

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import VisionFuturaAlerts from "./VisionFuturaAlerts";
import ComprasGrandesAvisos from "./ComprasGrandesAvisos";
import VisionFuturaSpreads from "./VisionFuturaSpreads";
import VisionFuturaAmiga from "./VisionFuturaAmiga";
import VisionFuturaLottos from "./VisionFuturaLottos";
import VisionFuturaMoney from "./VisionFuturaMoney";
import VisionFuturaReplayBar, { ReplayMiniControls } from "./VisionFuturaReplayBar";
import VisionFuturaPremarket from "./VisionFuturaPremarket";
import VisionFuturaPositionLog from "./VisionFuturaPositionLog";
import VisionFuturaPisoBreak from "./VisionFuturaPisoBreak";
import VisionFuturaMarketMakers from "./VisionFuturaMarketMakers";
import { PRUEBA3_CONTRATOS, PRUEBA3_DEFAULT, PRUEBA3_PREMIUMS, type Prueba3Filtros, type Prueba3Conteo, type PosicionMM } from "@/lib/visionFuturaPrueba3";
import type { PisoBreakView } from "@/lib/visionFuturaPisoBreakStore";
import VisionFuturaInstrumentPicker, { PICKER_IDS } from "./VisionFuturaInstrumentPicker";
import VisionFuturaTickerSearch from "./VisionFuturaTickerSearch";
import VisionFuturaHybrid from "./VisionFuturaHybrid";
import VisionFuturaRetest from "./VisionFuturaRetest";
import { retestAlertFrom, runRetestDay, screenLevels, type RetestAlertIn } from "@/lib/visionFuturaRetest";
import type { RetestLive } from "@/lib/visionFuturaAlertStore";
import { orderResultsFromPrices } from "@/lib/visionFuturaAlertOutcome";
import { hybridFromReplay, type HybridDay } from "@/lib/visionFuturaHybrid";
import { instrumentOf, isEquityTicker, pruebaSupported } from "@/lib/visionFuturaInstruments";
import {
  accionP4, charmP4, expirySec, historiaImanesP4, ivEn, imanesP4, netGexBn, perfilP4, ventanaCharmP4, ventanaImanP4,
  type P4Clase, type P4Input, type P4Iv, type P4Strike, type Prueba4Response,
} from "@/lib/visionFuturaPrueba4";
import { historyAt, positionsFromTicks, type PosHistory } from "@/lib/visionFuturaPositioning";
import { DEFAULT_LABELS, FutureFirstContext, VisionLabelsContext, useVisionLabels } from "./visionLabels";
import type { InstrumentId, InstrumentLabels } from "@/lib/visionFuturaInstruments";
import type { AlertView, LottoLive, MoneyLive } from "@/lib/visionFuturaAlertStore";
import type { ReplayPayload } from "@/lib/visionFuturaReplay";
import type { ReplayDay } from "./VisionFuturaReplayBar";
import VisionFuturaLiveTimeline, { todayNy, sessionOpenSec } from "./VisionFuturaLiveTimeline";
import type { VisionAlert } from "@/lib/visionFuturaAlerts";
import type { SpreadsReport } from "@/lib/visionFuturaSpreads";
import type { MsPremiumMinute, MsUnusualTrade } from "@/lib/marketsnack";
import type { DotExit } from "@/lib/visionFuturaUnusualExit";
import { detectUnusual, mergeUnusual, snapshotOf, UNUSUAL_TUNING, type FlowSnapshot, type UnusualHit } from "@/lib/visionFuturaFlowChanges";
import VisionFuturaContextPanel from "./VisionFuturaContextPanel";
import VisionFuturaPremarketZones, { usePremarketZones } from "./VisionFuturaPremarketZones";
import { useVolumeDelta, VOL_WINDOWS } from "./useVolumeDelta";
import { detectVolumeSpikes, volDeltaRows, type StrikeMinute } from "@/lib/visionFuturaVolumeDelta";
import { gridRows, gridStepFor, nativeStep } from "@/lib/visionFuturaGrid";
import { OPEN_MAGNET_TUNING, openMagnets } from "@/lib/visionFuturaOpenMagnets";
import { CUMULATIVE_MAGNET_TUNING, FLOW_MAGNET_TUNING, GEX_SIDE_MAGNET_TUNING, SOFIA_MAGNET_TUNING, aggressorSides, flowMagnetHistory, flowMagnetsAt, gexSideMagnets, withMagnetTrend } from "@/lib/visionFuturaFlowMagnets";
import { NET_PERIODS, netBars, pickBase, snapOf, type NetPeriod, type NetSnap } from "@/lib/visionFuturaNetPeriod";
import { backupPositions, buildLadder, fmtPrueba, hasAggressor, keepPrevious, PRUEBA_WINDOWS, windowLabel, type PruebaLadder, type PruebaResponse, type PruebaUnit, type PruebaWindow } from "@/lib/visionFuturaPrueba";
import VisionFuturaPruebaPanel from "./VisionFuturaPruebaPanel";
import { analyzePremarket } from "@/lib/visionFuturaPremarketChart";
import { unusualDots } from "@/lib/visionFuturaMultiExp";
import VisionFuturaSofiaView, { type Accion, type SofiaStrikeData, type ZonaVista } from "./VisionFuturaSofiaView";
import { calcularZonas, type FuenteNivel, type NivelEntrada } from "@/lib/visionFuturaZonas";
import { pesarPorDelta } from "@/lib/visionFuturaPrueba2";
import VisionFuturaChart, { DEFAULT_LAYERS, LAYERS, type CandleBar, type HistoryPoint, type LayerKey, type PruebaChart, type VixStrip } from "./VisionFuturaChart";
import type { ConvertedLevel, DealerLevel, KeyLevel, KeyLevelKind, VisionFuturaReport, VisionStrikeRow } from "@/lib/visionFutura";

/** Niveles (MarketSnack, pesado). */
const REFRESH_MS = 15_000;
/** Precio en vivo (tastytrade, liviano): rápido con el mercado abierto; de noche solo se mueve el /ES. */
const LIVE_MS_OPEN = 3_000;
const CANDLES_MS = 15_000;
const LIVE_MS_CLOSED = 15_000;
/** Niveles que se vigilan para el aviso de "niveles que se movieron". */
const TRACKED_LEVELS = ["Magneto", "Imán positivo", "Imán negativo", "Resistencia (Call Wall)", "Piso (Put Wall)", "Gamma flip", "Max pain", "Charm +", "Charm −"];

interface LiveQuote {
  asOf: string;
  spx: number;
  spy: number | null;
  es: number | null;
  esSymbol: string | null;
  vix: { last: number; prevClose: number | null } | null;
  /** VIX real para la mini gráfica (aunque el instrumento sea NQ/TSLA). */
  vixMarket?: { last: number; prevClose: number | null } | null;
}

interface LevelChange { at: number; label: string; from: number; to: number }

/** Velocidades de "Repetir sesión": ms por cada MINUTO (Carlos, 29-oct: "minuto a minuto"). */
const REPLAY_SPEEDS = [
  { label: "1x", ms: 1000 },
  { label: "2x", ms: 500 },
  { label: "5x", ms: 200 },
  { label: "10x", ms: 100 },
];

/** Minutos de la repetición: del primer paso (apertura) al último. */
const replayLastMin = (r: { ticks: { time: number }[] } | null) =>
  r && r.ticks.length > 1 ? Math.round((r.ticks[r.ticks.length - 1].time - r.ticks[0].time) / 60) : 0;

function levelMap(keyLevels: { label: string; spx: number }[], vixMagnet: number | null) {
  const m = new Map<string, number>();
  for (const k of keyLevels) if (TRACKED_LEVELS.includes(k.label)) m.set(k.label, k.spx);
  if (vixMagnet != null) m.set("Magneto VIX", vixMagnet);
  return m;
}
const RADII = [30, 60, 120] as const;
const KEY_RADIUS = "visionary.visionFutura.radius";
const KEY_LAYERS = "visionary.visionFutura.layers";
const KEY_ZOOM = "visionary.visionFutura.zoom";
const KEY_FIT = "visionary.visionFutura.fitHeight";
/** Vista de la escalera (Carlos, 10-nov): "Long/Short" = barras de posicionamiento siempre prendidas;
 *  "Gamma" = barras de GEX neto por strike en su lugar, con todo lo demás pero sin el posicionamiento. */
type LadderMode = "longshort" | "gamma" | "neto" | "prueba" | "prueba2" | "prueba3" | "prueba4";
const KEY_P3_FILTROS = "visionary.visionFutura.prueba3Filtros";
const KEY_PRUEBA_WIN = "visionary.visionFutura.pruebaWin";
const KEY_PRUEBA_UNIT = "visionary.visionFutura.pruebaUnit";
/** Vista Prueba: la escalera se amplía hasta ±N pts de SPX (× escala) para mostrar posicionamiento lejano. */
const PRUEBA_EXTRA_PTS = 150;
/**
 * Vista Long/Short de la escalera: OCULTA (Carlos, 20-nov: "ya no la necesito, pero guárdala de forma
 * interna"). Todo su código sigue; poner true para que vuelva el botón (y sea la vista por defecto).
 */
const SHOW_LONGSHORT = false;
/**
 * Vista Prueba (Carlos, 2-dic: "ocúltame esto"): sin la fila "Niveles que se movieron" ni el panel de texto
 * de Prueba (1. ¿Dónde hay más posicionamiento? … 5. Conflictos). El código sigue; true = vuelven.
 */
const SHOW_PRUEBA_TEXTO = true;
/**
 * Vista Prueba con TODO lo del 2-dic (Carlos, 2-dic 13:05: "para Prueba regrésame donde estaba todo antes
 * de que cambiara todo lo de hoy"): escalera nueva estilo SofIA, Magneto amarillo + Γ total, panel
 * VIX · SPY · QQQ claro pegado a la escalera, sin Vigía, etiqueta en la ventana del agresor y botón 1m.
 * false = Prueba como estaba el 1-dic (gráfica de siempre). El código queda guardado; true = vuelve.
 * Prueba 2 no depende de esto.
 */
// 2-dic 14:35 (Carlos: "todo lo que tengo en Prueba 2 ponlo en Prueba, pero OJO solo diseño y colores… nada de
// cambios de funcionamiento"): encendido otra vez, ahora SOLO como diseño. Prueba conserva sus cálculos (barras,
// agresor en $ de su ventana, Imán GEX × lado, pisos/techos) y sus botones (sin 1m).
const PRUEBA_DISENO_NUEVO = true;
/** Vista Prueba (Carlos, 20-nov): solo estas capas (el resto se apaga en esa vista sin tocar lo guardado). */
const PRUEBA_LAYERS = new Set<LayerKey>(["precio", "agresor", "iman_gex", "poc", "inusuales_ms", "volumen_delta"]);
/** Prueba 2: capas de Prueba + Imán Referencia. En Prueba 2 el Imán Referencia es el neto del ÚLTIMO MINUTO
 *  (regla del video de SofIA), no el acumulado del día que se quedaba pegado (Carlos, 2-dic). */
const PRUEBA2_LAYERS = new Set<LayerKey>([...PRUEBA_LAYERS, "imanes_sofia"]);
/** Prueba 4 (réplica de Sofía): sus interruptores = precio, muros (agresor), imán y charm. */
// Inusuales (Carlos, 18-dic: "agrega inusuales para prueba 4 y ponlo para activarlo cuando yo quiera así como
// prueba 3"): puntos de MarketSnack + ◆ de volumen delta, cada uno con su interruptor.
const PRUEBA4_LAYERS = new Set<LayerKey>(["precio", "agresor", "imanes_sofia", "charm", "inusuales_ms", "volumen_delta"]);
const PRUEBA4_NOTA = "Visión Pro · réplica de Sof.IA Agent con todo el volumen al ask / al bid de tastytrade (velas de 1 min) y griegas Black-Scholes con la IV de cada strike. GEX (izquierda) = GEX por volumen, calls + / puts −; Γ total = Net GEX. Barras = posicionamiento long/short (delta neto de los tomadores). Ventas / Compras = contratos netos de la sesión (calls + puts, al ask − al bid), ▲▼ vs 1 min. Imán + / Imán − = mayor / menor flujo neto de gamma a ±50 pts (empate: el más cercano). Piso / Techo = charm (+ abajo / − arriba, ±40 pts).";
/** Vista Prueba: refresco del flujo trade por trade. */
const PRUEBA_REFRESH_MS = 15_000;
/** Un piso/techo que deja de ser clave se desvanece en este tiempo en vez de desaparecer de golpe. */
const PRUEBA_FADE_MS = 60_000;
const KEY_LADDER = "visionary.visionFutura.ladderMode";
/** Periodo de la vista "Neto" (Carlos, 17-nov: como la versión v3 — barra neta 5/15/30 min/día, tenue = poco dinero). */
const KEY_NET_PERIOD = "visionary.visionFutura.netPeriod";
/** Zoom de la gráfica: minutos visibles (null = todo el día / toda la noche). */
const ZOOMS: { min: number | null; label: string }[] = [
  { min: 60, label: "Última hora" },
  { min: 120, label: "2 horas" },
  { min: null, label: "Todo el día" },
];

interface VisionData extends VisionFuturaReport {
  instrument?: InstrumentId;
  /** Straddle ATM del vencimiento (σ de las Zonas de Prueba 2). Solo en vivo. */
  straddleAtm?: { strike: number; price: number } | null;
  /** Solo NQ: GEX de QQQ pasado a strikes del NDX (Imán GEX × lado). */
  etfGex?: { strike: number; netGex: number }[];
  labels?: InstrumentLabels;
  scale?: number;
  strikeStep?: number;
  expirations?: { date: string; dte: number }[];
  priceSeriesApprox?: boolean;
  asOf: string;
  gexAsOf: string | null;
  marketOpen: boolean;
  expiration: string;
  esSymbol: string | null;
  radius: number;
  priceSeries: { time: number; value: number }[];
  history: HistoryPoint[];
  vixMagnet: number | null;
  vixSeries?: { time: number; value: number }[];
  vixPrevClose?: number | null;
  vixMagnetSeries?: { time: number; value: number }[];
  /** Terminal de MarketSnack (lib/visionFuturaMsStore.ts): prima por minuto, presión, inusuales. */
  marketSnack?: { premium: MsPremiumMinute[]; unusual: MsUnusualTrade[]; unusualExits?: Record<number, DotExit> } | null;
  spreads?: SpreadsReport | null;
  spreadsError?: string | null;
  /** Respaldos en uso (fuente normal caída). */
  backups?: string[];
  alerts: AlertView[];
  watch: VisionAlert[];
  lottos?: LottoLive;
  money?: MoneyLive;
  /** Historial Long/Short del día (solo en vivo; en la repetición se calcula de los pasos). */
  positions?: Pick<PosHistory, "segments" | "events">;
  /** Motor híbrido del día (solo en vivo; en la repetición se calcula de la repetición). */
  hybrid?: HybridDay;
  /** Motores Retest y v3 (solo en vivo; en la repetición se calculan con las velas de 1 min). */
  retest?: RetestLive | null;
  /** Ruptura de piso simple (corto /MES): solo SPX en vivo. */
  pisoBreak?: PisoBreakView | null;
}

const KIND_COLOR: Record<KeyLevelKind, string> = {
  magneto: "#a78bfa",
  iman_positivo: "var(--green)",
  iman_negativo: "var(--red-soft)",
  resistencia: "var(--amber-text)",
  piso: "#38bdf8",
  gamma_flip: "#f472b6",
  max_pain: "var(--muted)",
  charm: "#facc15",
};

const KIND_SHORT: Record<KeyLevelKind, string> = {
  magneto: "Magneto",
  iman_positivo: "Imán +",
  iman_negativo: "Imán −",
  resistencia: "Resistencia",
  piso: "Piso",
  gamma_flip: "Flip",
  max_pain: "Max pain",
  charm: "Charm",
};

const ROLE_LABEL: Record<DealerLevel["role"], { text: string; color: string }> = {
  resistencia: { text: "Resistencia (dealers venden subidas)", color: "var(--amber-text)" },
  piso: { text: "Piso (dealers compran caídas)", color: "#38bdf8" },
  acelera_arriba: { text: "Acelera ↑ (dealers cortos en calls)", color: "var(--green)" },
  acelera_abajo: { text: "Acelera ↓ (dealers cortos en puts)", color: "var(--red-soft)" },
};

const fmt = (n: number | null | undefined, d = 2) =>
  n == null || !Number.isFinite(n) ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

const fmtMoney = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(0)}K` : a.toFixed(0);
  return `${n < 0 ? "−" : n > 0 ? "+" : ""}$${s}`;
};

const fmtGex = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e9 ? `${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : `${(a / 1e3).toFixed(0)}K`;
  return `${n < 0 ? "−" : ""}${s}`;
};

const timeNy = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("es-MX", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—";

const th: CSSProperties = { textAlign: "left", padding: "6px 8px", color: "var(--muted)", fontWeight: 500, fontSize: 12, borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
const td: CSSProperties = { padding: "5px 8px", fontSize: 13, borderBottom: "1px solid var(--border-soft)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };

function Tile({ label, value, sub, extra, color }: { label: string; value: string; sub?: string; extra?: React.ReactNode; color?: string }) {
  return (
    <div style={{ background: "var(--panel-2)", border: "1px solid var(--border)", borderRadius: 12, padding: "12px 16px", minWidth: 150, flex: "1 1 150px" }}>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 600, color: color ?? "var(--text)", fontVariantNumeric: "tabular-nums" }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "var(--faint)", marginTop: 2 }}>{sub}</div>}
      {extra}
    </div>
  );
}

function Triple({ l }: { l: ConvertedLevel }) {
  const lb = useVisionLabels();
  return (
    <>
      <td style={{ ...td, fontWeight: 600 }}>{fmt(l.spx, 2)}</td>
      {lb.etf && <td style={td}>{fmt(l.spy, 2)}</td>}
      {lb.future && <td style={td}>{fmt(l.es, 2)}</td>}
    </>
  );
}

/** Encabezados de las columnas de precio del instrumento (principal · ETF · futuro). */
function PriceHeads() {
  const lb = useVisionLabels();
  return (
    <>
      <th style={th}>{lb.main}</th>
      {lb.etf && <th style={th}>{lb.etf}</th>}
      {lb.future && <th style={th}>{lb.future}</th>}
    </>
  );
}

function Ladder({ rows, spot, maxGex }: { rows: VisionStrikeRow[]; spot: number; maxGex: number }) {
  const spotIdx = rows.findIndex((r) => r.spx < spot); // filas de mayor a menor
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            <PriceHeads />
            <th style={{ ...th, textAlign: "center" }}>GEX puts ◀ ▶ GEX calls</th>
            <th style={th}>GEX neto</th>
            <th style={th}>Flujo calls</th>
            <th style={th}>Flujo puts</th>
            <th style={th}>Dealers</th>
            <th style={th}>Nivel</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const putW = maxGex > 0 ? (r.putGex / maxGex) * 100 : 0;
            const callW = maxGex > 0 ? (r.callGex / maxGex) * 100 : 0;
            const role = r.dealerRole;
            const roleInfo = role ? ROLE_LABEL[role] : null;
            const rowBg = r.tags.length > 0 ? "rgba(167,139,250,0.08)" : undefined;
            return (
              <FragmentRow key={r.spx} showSpot={i === spotIdx} spot={spot}>
                <tr style={{ background: rowBg }}>
                  <Triple l={r} />
                  <td style={{ ...td, width: 220 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                      <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>
                        <div style={{ width: `${putW}%`, height: 10, background: "var(--put)", borderRadius: "3px 0 0 3px" }} />
                      </div>
                      <div style={{ width: 1, height: 14, background: "var(--border)" }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ width: `${callW}%`, height: 10, background: "var(--call)", borderRadius: "0 3px 3px 0" }} />
                      </div>
                    </div>
                  </td>
                  <td style={{ ...td, color: r.netGex > 0 ? "var(--green)" : r.netGex < 0 ? "var(--red-soft)" : "var(--faint)" }}>{fmtGex(r.netGex)}</td>
                  <td style={{ ...td, color: r.callFlow > 0 ? "var(--green)" : r.callFlow < 0 ? "var(--red-soft)" : "var(--faint)" }}>
                    {r.callFlow !== 0 ? fmtMoney(r.callFlow) : "—"}
                  </td>
                  <td style={{ ...td, color: r.putFlow > 0 ? "var(--red-soft)" : r.putFlow < 0 ? "var(--green)" : "var(--faint)" }}>
                    {r.putFlow !== 0 ? fmtMoney(r.putFlow) : "—"}
                  </td>
                  <td style={{ ...td, color: roleInfo?.color ?? "var(--faint)", fontWeight: r.strongFlow ? 700 : 400 }}>
                    {roleInfo ? `${r.strongFlow ? "● " : ""}${roleInfo.text.split(" (")[0]}` : "—"}
                  </td>
                  <td style={td}>
                    {r.tags.map((t) => (
                      <span key={t} style={{ display: "inline-block", marginRight: 4, padding: "1px 6px", borderRadius: 6, fontSize: 11, border: `1px solid ${KIND_COLOR[t]}`, color: KIND_COLOR[t] }}>
                        {KIND_SHORT[t]}
                      </span>
                    ))}
                  </td>
                </tr>
              </FragmentRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FragmentRow({ showSpot, spot, children }: { showSpot: boolean; spot: number; children: React.ReactNode }) {
  const lb = useVisionLabels();
  return (
    <>
      {showSpot && (
        <tr>
          <td colSpan={9} style={{ padding: "4px 8px", fontSize: 12, color: "var(--accent)", borderTop: "2px solid var(--accent)", borderBottom: "1px solid var(--border-soft)" }}>
            ▶ spot {lb.main} {fmt(spot, 2)}
          </td>
        </tr>
      )}
      {children}
    </>
  );
}

// Instrumentos: lista desplegable por grupos (VisionFuturaInstrumentPicker). Los modos noche /ES y /NQ ya no
// se ofrecen (Carlos, 13-dic: "ya no quiero nada de ES y NQ modo noche"); su código queda, sin botón.
const NIGHT_IDS: InstrumentId[] = ["ESN", "NQN"];
const KEY_INST = "visionary.visionFutura.inst";
/** Deja el instrumento en el link (?vf=SPY) de ESTA pestaña del navegador, sin recargar. */
function setUrlInst(id: string) {
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.get("vf") === id) return;
    u.searchParams.set("vf", id);
    window.history.replaceState(null, "", u);
  } catch { /* ignorar */ }
}
/** Prueba 2 / SofIA: volumen por minuto con pA y pB intercambiados (ver sofiaMagnets). Caché por mapa. */
const swapCache = new WeakMap<Map<number, StrikeMinute[]>, Map<number, StrikeMinute[]>>();
function swapPutSides(by: Map<number, StrikeMinute[]>): Map<number, StrikeMinute[]> {
  let m = swapCache.get(by);
  if (!m) {
    m = new Map();
    for (const [k, mins] of by) m.set(k, mins.map((x) => ({ ...x, pA: x.pB, pB: x.pA })));
    swapCache.set(by, m);
  }
  return m;
}
/** Prueba 2: volumen pesado por delta, recalculado solo si cambia el volumen o llega otra vela. */
const deltaCache = new WeakMap<Map<number, StrikeMinute[]>, { key: string; out: Map<number, StrikeMinute[]> }>();
function pesoDeltaCached(by: Map<number, StrikeMinute[]>, exp: string, candles: CandleBar[], spot: number): Map<number, StrikeMinute[]> {
  const key = `${exp}|${candles.length}|${candles.at(-1)?.time ?? 0}`;
  const hit = deltaCache.get(by);
  if (hit && hit.key === key) return hit.out;
  const closes = new Map(candles.map((c) => [c.time, c.close] as [number, number]));
  let last: number | null = null;
  const out = pesarPorDelta(by, exp, (t) => {
    const c = closes.get(t) ?? closes.get(t - 60);
    if (c != null) last = c;
    return last;
  }, spot);
  deltaCache.set(by, { key, out });
  return out;
}
/** Strike de la escalera donde cae el Magneto (el más cercano al nivel "magneto"). */
function magnetoStrike(levels: { kind: string; spx: number }[] | undefined, strikes: number[]): number | null {
  const m = levels?.find((k) => k.kind === "magneto")?.spx;
  if (m == null || !strikes.length) return null;
  const k = strikes.reduce((b, x) => (Math.abs(x - m) < Math.abs(b - m) ? x : b), strikes[0]);
  // Fuera de la escalera no se pinta la fila de la orilla (la etiqueta "↑/↓ Magneto" lo avisa).
  const step = strikes.length > 1 ? Math.abs(strikes[1] - strikes[0]) : 5;
  return Math.abs(k - m) <= step / 2 + 1e-9 ? k : null;
}
/** Acciones abiertas con el buscador (las más recientes primero). */
const KEY_RECENT = "visionary.visionFutura.recientes";
const isFixedInst = (id: string) => PICKER_IDS.includes(id);

/** "Hoy" / "lun 26" para los botones de vencimiento. */
function expLabel(date: string, dte: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  if (dte === 0 && date === today) return "Hoy";
  const d = new Date(`${date}T12:00:00Z`);
  return `${d.toLocaleDateString("es-MX", { weekday: "short", timeZone: "UTC" }).replace(".", "")} ${d.getUTCDate()}`;
}

/** Clase de activo de Prueba 4 para la ventana del imán (como Sofía). */
function claseP4(inst: string): P4Clase {
  if (inst === "SPX") return "spx";
  if (inst === "VIX") return "vix";
  if (inst === "NQ" || inst === "NDX") return "indice";
  if (inst === "SPY" || inst === "QQQ" || inst === "IWM" || inst === "GLD" || inst === "USO") return "etf";
  return "accion";
}
// ── Zonas de interés (Prueba 2, 16-dic-2026): primera marca de cada strike por día, en localStorage ──
const ZONAS_LS = "visionary.visionFutura.zonasMarcas";
function marcasZonas(inst: string, fecha: string): Record<number, number> {
  try {
    const all = JSON.parse(localStorage.getItem(ZONAS_LS) ?? "{}") as Record<string, Record<number, number>>;
    return all[`${inst}|${fecha}`] ?? {};
  } catch { return {}; }
}
function guardarMarcasZonas(inst: string, fecha: string, marcas: Record<number, number>) {
  try {
    const all = JSON.parse(localStorage.getItem(ZONAS_LS) ?? "{}") as Record<string, Record<number, number>>;
    // Solo los últimos 5 días (no crece sin fin).
    const keep = Object.keys(all).filter((k) => k.split("|")[1] >= new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10));
    const out: Record<string, Record<number, number>> = Object.fromEntries(keep.map((k) => [k, all[k]]));
    out[`${inst}|${fecha}`] = marcas;
    localStorage.setItem(ZONAS_LS, JSON.stringify(out));
  } catch { /* sin localStorage: las zonas siguen, solo sin "tocado" desde la marca */ }
}
const NOMBRE_FUENTE: Record<FuenteNivel, string> = {
  magneto: "Magneto", imanMas: "Imán +", imanMenos: "Imán −", techo: "Techo", piso: "Piso", flip: "Gamma flip",
  maxPain: "Max pain", charmMas: "Charm +", charmMenos: "Charm −", dealerTecho: "Dealers techo", dealerPiso: "Dealers piso",
  poc: "POC", flujo: "Imán GEX × lado",
};

const p4InputCache = new WeakMap<Prueba4Response, P4Input>();
function p4Input(r: Prueba4Response): P4Input {
  const c = p4InputCache.get(r);
  if (c) return c;
  const minutes = new Map<number, StrikeMinute[]>();
  for (const [k, rows] of Object.entries(r.strikes)) {
    minutes.set(Number(k), rows.map(([t, cA, cB, cV, pA, pB, pV]) => ({ t, cA, cB, cV, pA, pB, pV })));
  }
  const iv = new Map<number, P4Iv>(Object.entries(r.iv).map(([k, [c, p]]) => [Number(k), { c, p }] as [number, P4Iv]));
  const out: P4Input = { minutes, iv, sessionOpen: r.sessionOpen, expiry: expirySec(r.expiration) };
  p4InputCache.set(r, out);
  return out;
}
/** Historia de imanes: se recalcula solo cuando cambia el minuto o llegan datos nuevos. */
const p4HistCache = new Map<string, ReturnType<typeof historiaImanesP4>>();
function prueba4Calc(r: Prueba4Response, inst: string, spot: number, toT: number, candles: CandleBar[]) {
  // IV del momento (días armados con MarketSnack traen la IV de cada tramo de 5 min).
  const inp = r.ivSerie ? { ...p4Input(r), iv: ivEn(r, toT) } : p4Input(r);
  const clase = claseP4(inst);
  const perfil = perfilP4(inp, spot, toT);
  const prev = new Map(perfilP4(inp, spot, toT - 60).map((o) => [o.strike, o] as [number, P4Strike]));
  const im = imanesP4(perfil, spot, ventanaImanP4(clase, spot));
  const charm = charmP4(perfil, spot, ventanaCharmP4(clase, spot));
  const override = new Map<number, SofiaStrikeData>();
  for (const o of perfil) {
    const a = accionP4(o);
    const pv = prev.get(o.strike);
    override.set(o.strike, {
      bar: o.delta, accion: a.accion, accionN: a.n,
      neto: o.netCalls + o.netPuts, netoPrev: pv ? pv.netCalls + pv.netPuts : 0,
      // Dirección de lo que entró en el último minuto: calls netas que suben empujan arriba, puts abajo.
      empuje: (o.netCalls - (pv?.netCalls ?? 0)) - (o.netPuts - (pv?.netPuts ?? 0)),
    });
  }
  // Última hora (desde 15:00 NY): empuje acumulado por strike = (calls − puts netas) ahora − a las 15:00.
  const desde = r.sessionOpen + 330 * 60;
  const empujeHora = new Map<number, number>();
  if (toT >= desde) {
    const p15 = new Map(perfilP4(inp, spot, desde).map((o) => [o.strike, o] as [number, P4Strike]));
    for (const o of perfil) {
      const b = p15.get(o.strike);
      empujeHora.set(o.strike, (o.netCalls - o.netPuts) - (b ? b.netCalls - b.netPuts : 0));
    }
  }
  const hKey = `${r.inst}|${r.fecha}|${r.asOfT}|${toT}`;
  let historia = p4HistCache.get(hKey);
  if (!historia) {
    const closes = new Map(candles.map((b) => [b.time, b.close]));
    historia = historiaImanesP4(inp, toT, (t) => closes.get(t - 60) ?? null, (s) => ventanaImanP4(clase, s));
    if (p4HistCache.size > 40) p4HistCache.clear();
    p4HistCache.set(hKey, historia);
  }
  const ng = (t: number) => netGexBn(perfilP4(inp, spot, t));
  const net = netGexBn(perfil);
  return {
    perfil, charm, override, empujeHora,
    imanes: {
      pos: im.pos ? { strike: im.pos.strike, fuerza: Math.round(im.pos.netCalls + im.pos.netPuts) } : null,
      neg: im.neg ? { strike: im.neg.strike, fuerza: Math.round(-(im.neg.netCalls + im.neg.netPuts)) } : null,
    },
    historia: historia.map((h) => ({ kind: h.kind, strike: h.strike, start: h.start, end: h.end, fuerza: h.fuerza })),
    netGex: net * 1e9,
    netGexBn: net, netGex5: net - ng(toT - 300), netGex15: net - ng(toT - 900),
    imanPos: im.pos, imanNeg: im.neg,
  };
}

export default function VisionFuturaTab() {
  const [radius, setRadius] = useState<number>(60);
  const [ladder, setLadder] = useState<LadderMode>(SHOW_LONGSHORT ? "longshort" : "prueba4");
  // "Prueba 2" (Carlos, 2-dic-2026): MISMA escalera que Prueba (velas, Magneto…), barras/agresor de /api/vision-futura/prueba2.
  const isPrueba = ladder === "prueba" || ladder === "prueba2" || ladder === "prueba3" || ladder === "prueba4";
  /** Prueba 3 (9-dic) es Prueba 2 con el flujo filtrado: misma escalera y reglas, solo cambia la fuente. */
  // Prueba 4 (13-dic) = réplica de Sof.IA Agent: misma escalera oscura que Prueba 2, con sus propios datos.
  const isP2 = ladder === "prueba2" || ladder === "prueba3" || ladder === "prueba4";
  // Filtros de Prueba 3 (se guardan en este navegador).
  const [p3, setP3] = useState<Prueba3Filtros>(PRUEBA3_DEFAULT);
  useEffect(() => {
    try { const v = JSON.parse(window.localStorage.getItem(KEY_P3_FILTROS) ?? "null"); if (v && typeof v === "object") setP3({ ...PRUEBA3_DEFAULT, ...v }); } catch { /* sin storage */ }
  }, []);
  const saveP3 = (f: Prueba3Filtros) => {
    setP3(f);
    try { window.localStorage.setItem(KEY_P3_FILTROS, JSON.stringify(f)); } catch { /* sin storage */ }
  };
  const p3Resumen = [
    "≥ $" + p3.minPremium / 1000 + "K",
    p3.minContratos ? "≥ " + p3.minContratos + " contratos" : "",
    p3.soloAperturas ? "solo aperturas" : "",
    p3.sinSpreads ? "sin spreads" : "",
  ].filter(Boolean).join(", ");
  const p3Qs = `&min=${p3.minPremium}&ctos=${p3.minContratos}&ap=${p3.soloAperturas ? 1 : 0}&sp=${p3.sinSpreads ? 1 : 0}`;
  const [inst, setInst] = useState<InstrumentId>("SPX");
  const [recientes, setRecientes] = useState<string[]>(["TSLA"]);
  const [expIdx, setExpIdx] = useState(0);
  // Lo elegido AHORA: una respuesta que llega tarde de otro instrumento/vencimiento se descarta.
  const paramsRef = useRef("");
  paramsRef.current = `${radius}|${inst}|${expIdx}`;
  const instRef = useRef(inst);
  instRef.current = inst;
  const [data, setData] = useState<VisionData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>(DEFAULT_LAYERS);
  const [showTable, setShowTable] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  // Ventana del volumen delta (panel derecho): 60 / 300 / 900 s, o null = todo el día.
  const [volWin, setVolWin] = useState<number | null>(60);
  useEffect(() => {
    try {
      const v = window.localStorage.getItem("visionary.visionFutura.volWin");
      if (v != null) setVolWin(v === "" ? null : Number(v));
    } catch { /* sin storage */ }
  }, []);
  const pickVolWin = (w: number | null) => {
    setVolWin(w);
    try { window.localStorage.setItem("visionary.visionFutura.volWin", w == null ? "" : String(w)); } catch { /* sin storage */ }
  };
  const [fitHeight, setFitHeight] = useState(false);
  // Compras/ventas del refresco anterior → flechas ▲▼ del panel del agresor.
  const [live, setLive] = useState<LiveQuote | null>(null);
  const [livePoints, setLivePoints] = useState<{ time: number; value: number }[]>([]);
  // Velas de 1 min (tastytrade): se piden cada CANDLES_MS y la última se mueve con el precio en vivo.
  const [candles, setCandles] = useState<{ key: string; bars: CandleBar[]; source?: string } | null>(null);
  const [levelChanges, setLevelChanges] = useState<LevelChange[]>([]);
  const prevLevelsRef = useRef<Map<string, number> | null>(null);
  const [, setTick] = useState(0); // para que "hace Xs" avance solo
  const prevAggRef = useRef<Map<number, FlowSnapshot> | null>(null);
  /** Fotos de las lecturas en vivo (máx. ~65 min) para la vista "Neto" por periodo. */
  const netSnapsRef = useRef<NetSnap[]>([]);
  const [netPeriod, setNetPeriod] = useState<NetPeriod>(15);
  // Vista "Prueba" (posicionamiento con la fórmula oficial sobre el flujo trade por trade).
  const [pruebaWin, setPruebaWin] = useState<PruebaWindow>(15);
  // Medida de las barras: contratos (default, como la columna de SofIA) o $ de delta.
  const [pruebaUnit, setPruebaUnit] = useState<PruebaUnit>("contratos");
  const [pruebaState, setPrueba] = useState<{ data: PruebaResponse; at: number; key: string } | null>(null);
  // Último lado por strike con datos (Imán GEX × lado en vivo): cubre los segundos sin velas al abrir.
  const gexSidesRef = useRef<{ key: string; at: number; sides: Map<number, number> } | null>(null);
  const [pruebaErr, setPruebaErr] = useState<string | null>(null);
  const [pruebaLoading, setPruebaLoading] = useState(false);
  /** Pisos/techos clave vistos: strike → último momento en que fueron clave (para desvanecerlos). */
  const pruebaMarksRef = useRef<Map<string, { strike: number; kind: "techo" | "piso"; rank: number; seen: number }>>(new Map());
  const [prevAgg, setPrevAgg] = useState<Map<number, FlowSnapshot> | null>(null);
  // Compras/ventas inusuales (salto grande en un strike): quedan encendidas 3 min.
  const [unusual, setUnusual] = useState<UnusualHit[]>([]);
  // "Repetir sesión": la última sesión reconstruida cada 5 min.
  const [mode, setMode] = useState<"vivo" | "repeticion">("vivo");
  const [replay, setReplay] = useState<ReplayPayload | null>(null);
  // Historial Long/Short de toda la repetición (una vez); cada paso ve lo que pasó hasta su hora.
  const replayPositions = useMemo(() => (replay ? positionsFromTicks(replay.ticks).history : null), [replay]);
  // Motor híbrido de la repetición (las mismas alertas/señales del día con sus filtros).
  const replayHybrid = useMemo(() => (replay ? hybridFromReplay(replay) : null), [replay]);
  const replayHybridPrices = useMemo(() => (replay ? replay.priceSeries.map((p) => ({ t: p.time * 1000, v: p.value })) : null), [replay]);
  // Cursor de la repetición en MINUTOS desde la apertura. Los niveles/flujo salen del último paso de
  // 5 min ≤ cursor (MarketSnack no da más fino); velas, precio, volumen delta y alertas van por minuto.
  const [replayMin, setReplayMin] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Barra de tiempo bajo la escalera: hora de HOY a la que se quiere ir cuando termine de cargar la repetición.
  const [pendingSec, setPendingSec] = useState<number | null>(null);
  const [speedMs, setSpeedMs] = useState(REPLAY_SPEEDS[0].ms);
  const [replayLoading, setReplayLoading] = useState(false);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [replayDays, setReplayDays] = useState<ReplayDay[]>([]);

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(KEY_RADIUS));
      if ((RADII as readonly number[]).includes(saved)) setRadius(saved);
      // El link (?vf=SPY) manda sobre lo guardado: así cada pestaña del navegador conserva su instrumento al recargar.
      const urlInst = new URLSearchParams(window.location.search).get("vf")?.toUpperCase() ?? null;
      const okInst = (x: string | null): x is string => !!x && !NIGHT_IDS.includes(x as InstrumentId) && (isFixedInst(x) || isEquityTicker(x));
      const savedInst = okInst(urlInst) ? urlInst : window.localStorage.getItem(KEY_INST);
      if (okInst(savedInst)) {
        setInst(savedInst as InstrumentId);
        setUrlInst(savedInst);
      }
      const savedRecent = JSON.parse(window.localStorage.getItem(KEY_RECENT) ?? "[]");
      // TSLA ya no tiene botón (Carlos, 3-nov-2026: "sácame TSLA, tenemos la barra de buscar acción"):
      // queda siempre entre los recientes para abrirla con un click.
      if (Array.isArray(savedRecent)) {
        // TSLA y las demás de la lista desplegable ya no hacen falta entre los recientes (13-dic).
        const rec = savedRecent.filter((x): x is string => typeof x === "string" && isEquityTicker(x) && !isFixedInst(x));
        setRecientes(rec.slice(0, 6));
      }
      const savedLayers = JSON.parse(window.localStorage.getItem(KEY_LAYERS) ?? "null");
      // Magneto siempre prendido: ya no tiene botón (Carlos, 13-nov; en SPX/SPY va en amarillo en la columna de precios).
      if (savedLayers && typeof savedLayers === "object") setLayers({ ...DEFAULT_LAYERS, ...savedLayers, magneto: true });
      const savedZoom = Number(window.localStorage.getItem(KEY_ZOOM));
      if (ZOOMS.some((z) => z.min === savedZoom)) setZoom(savedZoom);
      if (window.localStorage.getItem(KEY_FIT) === "1") setFitHeight(true);
      const savedLadder = window.localStorage.getItem(KEY_LADDER);
      // Prueba 2 vive en su propia pestaña del navegador (?vista=prueba2); no se restaura desde lo guardado.
      const vistaQ = new URLSearchParams(window.location.search).get("vista");
      // Solo quedan Visión Ballenas (prueba3) y Visión Pro (prueba4) (Carlos, 18-dic: fuera Prueba, Prueba 2,
      // Gamma y Neto). Orden: ?vista= del enlace, luego la última vista guardada, si no Visión Pro.
      // Un enlace viejo de Prueba 2 abre Visión Pro.
      const vistaInicial: LadderMode = vistaQ === "prueba3" ? "prueba3"
        : vistaQ === "prueba2" || vistaQ === "prueba4" ? "prueba4"
        : savedLadder === "prueba3" ? "prueba3" : "prueba4";
      setLadder(vistaInicial);
      // Imán GEX × lado e Imán Referencia prendidos de entrada; sus chips los apagan.
      setLayers((prev) => ({ ...prev, iman_gex: true, imanes_sofia: true }));
      const savedPw = window.localStorage.getItem(KEY_PRUEBA_WIN);
      const pw = PRUEBA_WINDOWS.find((x) => String(x) === savedPw);
      if (pw != null) setPruebaWin(pw);
      if (window.localStorage.getItem(KEY_PRUEBA_UNIT) === "delta") setPruebaUnit("delta");
      const savedNet = window.localStorage.getItem(KEY_NET_PERIOD);
      const np = NET_PERIODS.find((x) => String(x) === savedNet);
      if (np != null) setNetPeriod(np);
    } catch { /* sin storage: queda el default */ }
  }, []);

  // Vista Prueba: flujo trade por trade cada 15 s (solo SPX). En la repetición (20-nov) se usa el día
  // guardado por el colector, cortado en el minuto del cursor (redondeado a 1 min para no pedir de más).
  const pruebaReplayAt = mode === "repeticion" && replay?.ticks.length
    ? (replay.ticks[0].time + Math.min(replayMin, replayLastMin(replay)) * 60) * 1000 : null;
  const pruebaReplayDate = mode === "repeticion" ? replay?.date ?? null : null;
  const pruebaExp = mode === "repeticion" ? replay?.expiration || replay?.date || null : data?.expiration ?? null;
  // Los datos son de ESTE activo/vencimiento/modo; los de otro no se pintan mientras llega lo nuevo.
  const pruebaKey = `${ladder === "prueba3" ? `p3:${p3Qs}` : isP2 ? "p2" : "p1"}|${inst}|${mode}|${inst === "SPX" ? "" : pruebaExp ?? ""}|${pruebaReplayDate ?? ""}`;
  const prueba = pruebaState?.key === pruebaKey ? pruebaState : null;
  const p3Minutes = useMemo(() => {
    if (ladder !== "prueba3") return null;
    const mins = (prueba?.data as (PruebaResponse & { prueba3?: { minutos?: [number, StrikeMinute[]][] } }) | undefined)?.prueba3?.minutos;
    return mins ? new Map(mins) : null;
  }, [ladder, prueba]);
  useEffect(() => {
    if (!isPrueba || !pruebaSupported(inst)) return;
    if (mode !== "vivo" && (pruebaReplayAt == null || !pruebaReplayDate)) return;
    // El vencimiento que muestra la pestaña (TSLA no tiene 0DTE los martes; SPX/SPY/NQ/QQQ = hoy).
    if (!pruebaExp) return;
    let alive = true;
    const replayQs = mode === "vivo" ? "" : `&date=${pruebaReplayDate}&at=${pruebaReplayAt}`;
    const expQs = `&exp=${pruebaExp}`;
    let busy = false;
    const pull = async () => {
      if (busy) return; // una a la vez: una respuesta vieja no puede pisar a la nueva
      busy = true;
      setPruebaLoading(true);
      try {
        const res = await fetch(`/api/vision-futura/${ladder === "prueba3" ? "prueba3" : isP2 ? "prueba2" : "prueba"}?inst=${encodeURIComponent(inst)}&w=${pruebaWin}&u=${pruebaUnit}${replayQs}${expQs}${ladder === "prueba3" ? p3Qs : ""}`, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
        const json = await res.json();
        if (!alive) return;
        // Un 200 puede traer `error` (falló UN tramo en segundo plano) junto con datos buenos: esos se
        // pintan igual. Antes se tiraba toda la respuesta (1-dic).
        if (!res.ok || !Array.isArray(json.cur)) {
          setPruebaErr(json.cookieExpired ? "Cookie de MarketSnack expirada" : json.error ?? `Error ${res.status}`);
        } else {
          const next = { data: json as PruebaResponse, at: Date.now(), key: pruebaKey };
          setPrueba((old) => (mode === "vivo" && old?.key === pruebaKey && keepPrevious(old.data, next.data) ? old : next));
          setPruebaErr(null);
        }
      } catch (e) {
        if (alive) setPruebaErr(e instanceof Error ? e.message : String(e));
      } finally {
        busy = false;
        if (alive) setPruebaLoading(false);
      }
    };
    // Repetición: se pide al mover el cursor (con una pausa corta por si va en "play"), sin refresco.
    if (mode !== "vivo") {
      const t = window.setTimeout(pull, 250);
      return () => { alive = false; window.clearTimeout(t); };
    }
    pull();
    const id = window.setInterval(pull, PRUEBA_REFRESH_MS);
    return () => { alive = false; window.clearInterval(id); };
  }, [ladder, inst, mode, pruebaWin, pruebaUnit, pruebaReplayAt, pruebaReplayDate, pruebaExp, pruebaKey]);

  // Prueba 4 (Carlos, 13-dic: "haz lo mismo que Sofía… solo sesión"): volumen al ask/bid por minuto de cada
  // strike + IV por strike de /api/vision-futura/prueba4. En vivo cada 15 s; en la repetición, la grabación del
  // día (el corte por minuto lo hace el navegador). Motor: lib/visionFuturaPrueba4.ts.
  const [p4State, setP4State] = useState<{ key: string; data: Prueba4Response } | null>(null);
  const [p4Err, setP4Err] = useState<string | null>(null);
  const p4SpotRef = useRef(0);
  const p4Key = `${inst}|${mode}|${mode === "vivo" ? pruebaExp ?? "" : pruebaReplayDate ?? ""}`;
  const p4 = p4State?.key === p4Key ? p4State.data : null;
  useEffect(() => {
    if (ladder !== "prueba4" || !pruebaSupported(inst)) return;
    if (mode === "vivo" ? !pruebaExp : !pruebaReplayDate) return;
    let alive = true, busy = false, ok = false, lastOk = 0;
    // Repetición (Carlos, 14-dic: "en repetición de Prueba 4 no veo los imanes"): si la carga fallaba una vez
    // (servidor ocupado armando el día), se quedaba en 0 para siempre. Ahora reintenta cada 15 s hasta cargar y,
    // si es el día de HOY (barra "Viendo HH:MM"), se refresca cada minuto para que no falten los minutos nuevos.
    const esHoy = mode !== "vivo" && pruebaReplayDate === todayNy();
    const pull = async () => {
      const spot = p4SpotRef.current;
      if (busy || (mode === "vivo" && !(spot > 0))) return;
      if (mode !== "vivo" && ok && (!esHoy || Date.now() - lastOk < 60_000)) return;
      busy = true;
      try {
        const qs = mode === "vivo" ? `exp=${pruebaExp}&spot=${spot}` : `date=${pruebaReplayDate}`;
        const res = await fetch(`/api/vision-futura/prueba4?inst=${encodeURIComponent(inst)}&${qs}`, { cache: "no-store", signal: AbortSignal.timeout(45_000) });
        const json = await res.json();
        if (!alive) return;
        if (!res.ok || !json.strikes) setP4Err(json.error ?? `Error ${res.status}`);
        else { setP4State({ key: p4Key, data: json as Prueba4Response }); setP4Err(null); ok = true; lastOk = Date.now(); }
      } catch (e) {
        if (alive) setP4Err(e instanceof Error ? e.message : String(e));
      } finally { busy = false; }
    };
    const first = window.setTimeout(pull, 400);
    const id = window.setInterval(pull, PRUEBA_REFRESH_MS);
    return () => { alive = false; window.clearTimeout(first); window.clearInterval(id); };
  }, [ladder, inst, mode, pruebaExp, pruebaReplayDate, p4Key]);

  const load = useCallback(async () => {
    const key = `${radius}|${inst}|${expIdx}`;
    try {
      const res = await fetch(`/api/vision-futura?radius=${radius}&inst=${inst}&exp=${expIdx}`, { cache: "no-store" });
      const json = await res.json();
      if (paramsRef.current !== key) return; // ya se eligió otra cosa
      if (!res.ok || json.error) throw new Error(json.error ?? `Error ${res.status}`);
      const next = json as VisionData;
      const nowMs = Date.now();
      const fresh = detectUnusual(next.rows, prevAggRef.current, nowMs, undefined, !NIGHT_IDS.includes(inst));
      setUnusual((cur) => mergeUnusual(cur, fresh, nowMs));
      setPrevAgg(prevAggRef.current);
      prevAggRef.current = snapshotOf(next.rows);
      netSnapsRef.current = [...netSnapsRef.current.filter((x) => nowMs - x.t <= 65 * 60_000), snapOf(next.rows, nowMs)];
      // ¿Se movió algún nivel desde el refresco anterior? (Magneto, imanes, paredes, flip…)
      const levelsNow = levelMap(next.keyLevels, next.vixMagnet);
      const before = prevLevelsRef.current;
      if (before) {
        const moved: LevelChange[] = [];
        for (const [label, to] of levelsNow) {
          const from = before.get(label);
          if (from != null && Math.abs(from - to) >= 0.01) moved.push({ at: Date.now(), label, from, to });
        }
        if (moved.length > 0) setLevelChanges((prev) => [...moved, ...prev].slice(0, 12));
      }
      prevLevelsRef.current = levelsNow;
      setData(next);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error cargando VisionFutura.");
    } finally {
      setLoading(false);
    }
  }, [radius, inst, expIdx]);

  // Cambio de instrumento o vencimiento: se empieza de cero (niveles, agresor, precio en vivo).
  const pickInst = (id: InstrumentId) => {
    if (id === inst) return;
    setInst(id);
    setExpIdx(0);
    setData(null);
    setLive(null);
    setLivePoints([]);
    setCandles(null);
    setLevelChanges([]);
    prevLevelsRef.current = null;
    prevAggRef.current = null;
    netSnapsRef.current = [];
    setPrevAgg(null);
    setUnusual([]);
    // La repetición es por instrumento: se descarta la anterior y, si se estaba viendo, se arma la nueva.
    setReplay(null);
    setReplayDays([]);
    setReplayMin(0);
    setPlaying(false);
    setReplayError(null);
    instRef.current = id;
    // El modo noche no tiene repetición: vuelve a "en vivo".
    if (NIGHT_IDS.includes(id)) setMode("vivo");
    else if (mode === "repeticion") loadReplay(false);
    try { window.localStorage.setItem(KEY_INST, id); } catch { /* ignorar */ }
    setUrlInst(id);
    if (!isFixedInst(id)) {
      const next = [id, ...recientes.filter((x) => x !== id)].slice(0, 6);
      setRecientes(next);
      try { window.localStorage.setItem(KEY_RECENT, JSON.stringify(next)); } catch { /* ignorar */ }
    }
  };
  // Click en otro instrumento = pestaña NUEVA del navegador con su link (?vf=ID); esta se queda como está
  // (Carlos, 10-nov). Si el navegador bloquea la ventana, se cambia aquí mismo como antes.
  const openInst = (id: InstrumentId) => {
    if (id === inst) return;
    if (!isFixedInst(id)) {
      const next = [id, ...recientes.filter((x) => x !== id)].slice(0, 6);
      setRecientes(next);
      try { window.localStorage.setItem(KEY_RECENT, JSON.stringify(next)); } catch { /* ignorar */ }
    }
    let win: Window | null = null;
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("vf", id);
      win = window.open(u.toString(), "_blank");
    } catch { /* ignorar */ }
    if (!win) pickInst(id);
  };
  const pickExp = (i: number) => {
    if (i === expIdx) return;
    setExpIdx(i);
    setLevelChanges([]);
    prevLevelsRef.current = null;
    prevAggRef.current = null;
    netSnapsRef.current = [];
    setPrevAgg(null);
    setUnusual([]);
  };

  useEffect(() => {
    if (mode === "repeticion") {
      // En la repetición no se refresca lo en vivo, pero al cambiar de instrumento se borró: una
      // carga para que la pantalla no quede en blanco (antes pasaba de SPX a TSLA con la repetición abierta).
      if (!data) { setLoading(true); load(); }
      return;
    }
    setLoading(true);
    load();
    const id = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [load, mode]);

  const loadDays = useCallback(async () => {
    try {
      const res = await fetch(`/api/vision-futura/replay/days?inst=${instRef.current}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok && Array.isArray(json.days)) setReplayDays(json.days as ReplayDay[]);
    } catch { /* el selector queda con lo que tenía */ }
  }, []);

  const loadReplay = useCallback(async (force: boolean, date?: string) => {
    setReplayLoading(true);
    setReplayError(null);
    setPlaying(false);
    try {
      const forInst = instRef.current;
      const qs = new URLSearchParams({ inst: forInst });
      if (force) qs.set("force", "1");
      if (date) qs.set("date", date);
      const res = await fetch(`/api/vision-futura/replay?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (instRef.current !== forInst) return; // se cambió de instrumento mientras cargaba
      if (!res.ok || json.error) throw new Error(json.error ?? `Error ${res.status}`);
      setReplay(json as ReplayPayload);
      setReplayMin(0);
    } catch (e) {
      setReplayError(e instanceof Error ? e.message : "No se pudo reconstruir la sesión.");
    } finally {
      setReplayLoading(false);
      loadDays(); // el día recién armado (y su backtest) aparece en el selector
    }
  }, [loadDays]);

  const pickMode = (m: "vivo" | "repeticion") => {
    setReplayError(null);
    setMode(m);
    setPlaying(false);
    if (m === "repeticion" && !replay && !replayLoading) loadReplay(false);
  };

  // Barra de tiempo en vivo: ir a una hora de hoy (carga/refresca la repetición del día en curso si hace falta).
  const goBackTo = (sec: number) => {
    setPlaying(false);
    setReplayError(null);
    setMode("repeticion");
    setPendingSec(sec);
    const isToday = replay?.date === todayNy();
    const lastT = replay?.ticks.length ? replay.ticks[replay.ticks.length - 1].time : 0;
    if (!replayLoading && (!isToday || lastT < sec - 300)) loadReplay(false);
  };
  const goLive = () => { setPlaying(false); setPendingSec(null); setMode("vivo"); };
  useEffect(() => {
    if (pendingSec == null || replayLoading || !replay?.ticks.length || replay.date !== todayNy()) return;
    const m = Math.round((pendingSec - replay.ticks[0].time) / 60);
    setReplayMin(Math.max(0, Math.min(replayLastMin(replay), m)));
    setPendingSec(null);
  }, [pendingSec, replay, replayLoading]);

  // Reproducción: avanza UN MINUTO cada `speedMs`.
  useEffect(() => {
    if (!playing || !replay) return;
    const id = window.setInterval(() => setReplayMin((i) => Math.min(i + 1, replayLastMin(replay))), speedMs);
    return () => window.clearInterval(id);
  }, [playing, replay, speedMs]);
  useEffect(() => {
    if (playing && replay && replayMin >= replayLastMin(replay)) setPlaying(false);
  }, [playing, replay, replayMin]);

  // Precio en vivo (tastytrade). Se pausa con la pestaña del navegador oculta.
  const marketOpen = data?.marketOpen ?? false;
  useEffect(() => {
    if (mode === "repeticion") return;
    let stop = false;
    const pull = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/vision-futura/live?inst=${inst}`, { cache: "no-store" });
        const json = await res.json();
        if (stop || !res.ok || json.error) return;
        const q = json as LiveQuote & { instrument?: string };
        if (q.instrument && q.instrument !== instRef.current) return;
        setLive(q);
        const t = Math.floor(Date.parse(q.asOf) / 1000);
        setLivePoints((prev) => {
          const last = prev.at(-1);
          if (last && last.value === q.spx && t - last.time < 15) return prev;
          return [...prev, { time: t, value: q.spx }].slice(-3000);
        });
      } catch { /* el próximo intento lo reintenta */ }
    };
    pull();
    const id = window.setInterval(pull, marketOpen ? LIVE_MS_OPEN : LIVE_MS_CLOSED);
    const tick = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => { stop = true; window.clearInterval(id); window.clearInterval(tick); };
  }, [marketOpen, mode, inst]);

  // Velas japonesas de 1 min. En vivo: cada 15 s (la última vela además se mueve con cada precio
  // en vivo, ver liveCandles). En la repetición: las del día repetido, una sola vez.
  const replayDate = mode === "repeticion" ? replay?.date ?? null : null;
  useEffect(() => {
    if (mode === "repeticion" && !replayDate) return;
    const key = `${inst}|${replayDate ?? "vivo"}`;
    let stop = false;
    const pull = async (first = false) => {
      if (document.hidden && !first) return;
      try {
        const qs = new URLSearchParams({ inst });
        if (replayDate) qs.set("date", replayDate);
        const res = await fetch(`/api/vision-futura/candles?${qs}`, { cache: "no-store" });
        const json = await res.json();
        if (stop || !res.ok || json.error || !Array.isArray(json.candles)) return;
        setCandles({ key, bars: json.candles, source: json.source });
      } catch { /* el próximo intento lo reintenta */ }
    };
    pull(true);
    if (replayDate) return () => { stop = true; };
    const id = window.setInterval(pull, CANDLES_MS);
    return () => { stop = true; window.clearInterval(id); };
  }, [inst, mode, replayDate]);

  // Bolas de inusuales en la repetición: las guardadas de ese día (data/vision-futura/marketsnack/),
  // solo si son del mismo vencimiento que se repite.
  const replayExp = mode === "repeticion" ? replay?.expiration || replay?.date || null : null;
  const [replayMs, setReplayMs] = useState<{ key: string; unusual: MsUnusualTrade[]; exits: Record<number, DotExit> } | null>(null);
  useEffect(() => {
    if (!replayDate) return;
    const key = `${inst}|${replayDate}|${replayExp}`;
    let stop = false;
    (async () => {
      try {
        const res = await fetch(`/api/vision-futura/inusuales?${new URLSearchParams({ inst, date: replayDate })}`, { cache: "no-store" });
        const json = await res.json();
        if (stop || !res.ok || json.error) return;
        const same = !json.expiration || !replayExp || json.expiration === replayExp;
        setReplayMs({ key, unusual: same ? json.unusual ?? [] : [], exits: same ? json.unusualExits ?? {} : {} });
      } catch { /* sin bolas en esta repetición */ }
    })();
    return () => { stop = true; };
  }, [inst, replayDate, replayExp]);

  const pickRadius = (r: number) => {
    setRadius(r);
    try { window.localStorage.setItem(KEY_RADIUS, String(r)); } catch { /* ignorar */ }
  };

  const saveLayers = (next: Record<LayerKey, boolean>) => {
    setLayers(next);
    try { window.localStorage.setItem(KEY_LAYERS, JSON.stringify(next)); } catch { /* ignorar */ }
  };
  const pickLadder = (m: LadderMode) => {
    // Prueba 2 (Carlos, 2-dic): se abre en OTRA pestaña del navegador con el mismo instrumento; si el
    // navegador bloquea la ventana, se abre aquí. En esa pestaña, elegir otra vista quita ?vista=.
    // Visión Ballenas y Visión Pro (Carlos, 22-dic): la otra vista se abre en OTRA pestaña del navegador con
    // el mismo instrumento (?vf=, ?vista=); esta pestaña se queda como estaba. Si el navegador bloquea la
    // ventana, se cambia aquí mismo como antes.
    if (m === "prueba2" || m === "prueba3" || m === "prueba4") {
      if (ladder === m) return;
      try {
        const nu = new URL(window.location.href);
        nu.searchParams.set("vf", inst);
        nu.searchParams.set("vista", m);
        const w = window.open(nu.toString(), "_blank");
        if (w) return;
      } catch { /* ignorar: se cambia aquí */ }
      setLadder(m);
      try {
        window.localStorage.setItem(KEY_LADDER, m);
        const u = new URL(window.location.href);
        u.searchParams.set("vf", inst);
        u.searchParams.set("vista", m);
        window.history.replaceState(null, "", u);
      } catch { /* ignorar */ }
      return;
    }
    setLadder(m);
    try {
      window.localStorage.setItem(KEY_LADDER, m);
      const u = new URL(window.location.href);
      if (u.searchParams.has("vista")) { u.searchParams.delete("vista"); window.history.replaceState(null, "", u); }
    } catch { /* ignorar */ }
  };
  // Modo noche (/ES, /NQ): Visión Pro y Ballenas no tienen flujo de MarketSnack → la escalera pasa sola a Gamma
  // (ya sin botón, 18-dic) y al volver a un instrumento de día regresa a la última vista elegida.
  const diaLadderRef = useRef<LadderMode>("prueba4");
  useEffect(() => {
    const noche = NIGHT_IDS.includes(inst as InstrumentId);
    if (noche && (ladder === "prueba3" || ladder === "prueba4")) { diaLadderRef.current = ladder; setLadder("gamma"); }
    else if (!noche && ladder === "gamma") setLadder(diaLadderRef.current);
  }, [inst, ladder]);
  useEffect(() => {
    if (ladder === "prueba" && pruebaWin === 1) setPruebaWin(15);
  }, [ladder, pruebaWin]);
  const pickPruebaWin = (x: PruebaWindow) => {
    setPruebaWin(x);
    try { window.localStorage.setItem(KEY_PRUEBA_WIN, String(x)); } catch { /* ignorar */ }
  };
  const pickPruebaUnit = (u: PruebaUnit) => {
    setPruebaUnit(u);
    try { window.localStorage.setItem(KEY_PRUEBA_UNIT, u); } catch { /* ignorar */ }
  };
  const pickNetPeriod = (x: NetPeriod) => {
    setNetPeriod(x);
    try { window.localStorage.setItem(KEY_NET_PERIOD, String(x)); } catch { /* ignorar */ }
  };
  const pickZoom = (z: number | null) => {
    setZoom(z);
    try { window.localStorage.setItem(KEY_ZOOM, z == null ? "" : String(z)); } catch { /* ignorar */ }
  };
  const pickFit = (on: boolean) => {
    setFitHeight(on);
    try { window.localStorage.setItem(KEY_FIT, on ? "1" : "0"); } catch { /* ignorar */ }
  };
  const toggleLayer = (k: LayerKey) => saveLayers({ ...layers, [k]: !layers[k] });
  const setAllLayers = (on: boolean) =>
    saveLayers({ ...(Object.fromEntries(LAYERS.map((l) => [l.key, on])) as Record<LayerKey, boolean>), magneto: true, agresor_neto: layers.agresor_neto }); // el modo del agresor no es una capa: Todo/Nada no lo cambia

  const instrumentBar = (
    <div className="card" style={{ gap: 10, padding: 14 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600, letterSpacing: 0.5 }}>INSTRUMENTO</span>
        <VisionFuturaInstrumentPicker value={inst} onPick={(id) => openInst(id as InstrumentId)} />
        <VisionFuturaTickerSearch onPick={(t) => openInst(t)} recientes={recientes.filter((t) => t !== inst)} />
      </div>
      {data?.expirations && data.expirations.length > 0 && mode === "vivo" && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600, letterSpacing: 0.5 }}>VENCIMIENTO</span>
          {data.expirations.map((e) => (
            <button
              key={e.date}
              onClick={() => pickExp(e.dte)}
              title={e.date}
              style={{
                padding: "5px 12px", borderRadius: 10, cursor: "pointer", textAlign: "center", minWidth: 64,
                border: `1px solid ${expIdx === e.dte ? "var(--accent)" : "var(--border)"}`,
                background: expIdx === e.dte ? "var(--accent-dim)" : "var(--panel-2)", color: "var(--text)",
              }}
            >
              <div style={{ fontSize: 14, fontWeight: expIdx === e.dte ? 700 : 500 }}>{expLabel(e.date, e.dte)}</div>
              <div style={{ fontSize: 10, color: expIdx === e.dte ? "var(--accent)" : "var(--faint)" }}>{e.dte}DTE</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  // Zonas de pre-mercado del MISMO día que muestra la gráfica (en la repetición, el día repetido).
  const pmLastSec = candles?.bars.at(-1)?.time ?? data?.priceSeries.at(-1)?.time ?? null;
  const pmDate = NIGHT_IDS.includes(inst) ? null
    : mode === "repeticion" && replay ? replay.date
    : pmLastSec != null ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(pmLastSec * 1000))
    : null;
  const pmReport = usePremarketZones(inst, pmDate);
  // En "Repetir sesión" el volumen cubre TODOS los strikes que recorrió el día (20-nov: con ±60 del
  // cierre 6,910 solo llegaban 6,855–6,970 y a las 12:50, precio 7,014, el Imán GEX × lado y el agresor
  // no tenían lado en sus strikes → no salían).
  const replayVolRange = (() => {
    if (mode !== "repeticion" || !replay) return null;
    let lo = Infinity, hi = -Infinity;
    for (const t of replay.ticks) for (const r of t.rows) { if (r.spx < lo) lo = r.spx; if (r.spx > hi) hi = r.spx; }
    return hi >= lo ? { spot: (lo + hi) / 2, radius: (hi - lo) / 2 + (replay.strikeStep ?? 5) } : null;
  })();
  const vol = useVolumeDelta({
    // En "Repetir sesión": los contratos que vencían ese día (el 0DTE repetido), con el rango del día.
    inst,
    expiration: mode === "repeticion" && replay ? replay.expiration || replay.date : data?.expiration ?? null,
    spot: replayVolRange?.spot ?? data?.spot.spx ?? null,
    radius: mode === "repeticion" && replay ? replayVolRange?.radius ?? replay.radius : data?.radius ?? null,
    // Vista Prueba: siempre, es su respaldo de barras y agresor.
    enabled: (isPrueba || (layers.volumen_delta && layers.agresor) || layers.iman_flujo || layers.imanes_sofia || layers.iman_acumulado || layers.iman_gex) && !NIGHT_IDS.includes(inst),
  });
  // Frescura del volumen delta (Carlos, 19-nov: "nunca quiero retrasos, siempre respaldo y que siempre
  // salga"). En vivo con la sesión abierta, si la última vela tiene más de 3 min (10 con MarketSnack de
  // 5 min) el agresor cae al $ compras/ventas del refresco principal en vez de quedarse vacío.
  const volLagSec = (() => {
    if (!vol || mode === "repeticion") return 0;
    const nowS = Date.now() / 1000;
    if (nowS - vol.sessionOpen < 180 || nowS - vol.sessionOpen > 6.5 * 3600) return 0;
    const lag = vol.newestT > -Infinity ? nowS - vol.newestT : Infinity;
    return lag > (vol.resolutionSec > 60 ? 600 : 180) ? lag : 0;
  })();
  const volStale = volLagSec > 0;

  if (loading && !data) return <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-md)" }}>{instrumentBar}<div className="card wheel-empty">Cargando VisionFutura · {inst}…</div></div>;
  if (error && !data) return <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-md)" }}>{instrumentBar}<div className="card" style={{ color: "var(--red-soft)" }}>{error}</div></div>;
  if (!data) return null;

  // Vista en vivo: precio, SPY, /ES, VIX y conversiones de tastytrade (cada
  // pocos segundos) encima de los niveles de MarketSnack (cada 15 s).
  const liveView: VisionData = live
    ? {
        ...data,
        spot: { spx: live.spx, spy: live.spy, es: live.es },
        esSymbol: live.esSymbol ?? data.esSymbol,
        conversion: {
          spyRatio: live.spy != null ? live.spy / live.spx : data.conversion.spyRatio,
          esBasis: live.es != null ? live.es - live.spx : data.conversion.esBasis,
        },
        vix: live.vix && live.vix.prevClose
          ? { last: live.vix.last, prevClose: live.vix.prevClose, changePct: ((live.vix.last - live.vix.prevClose) / live.vix.prevClose) * 100 }
          : data.vix,
        priceSeries: data.marketOpen
          ? [...data.priceSeries.filter((p) => p.time < (livePoints[0]?.time ?? Infinity)), ...livePoints]
          : data.priceSeries,
      }
    : data;

  // Vista de la repetición: todo como estaba en el tick elegido.
  // Minuto elegido → paso de 5 min vigente (el último que ya pasó).
  const lastMin = replayLastMin(replay);
  const curMin = Math.min(replayMin, lastMin);
  const cursorSec = replay && replay.ticks.length ? replay.ticks[0].time + curMin * 60 : 0;
  let replayIdx = 0;
  if (replay) for (let i = 0; i < replay.ticks.length; i++) { if (replay.ticks[i].time <= cursorSec) replayIdx = i; else break; }
  const atReplayEnd = curMin >= lastMin;
  const tick = mode === "repeticion" && replay ? replay.ticks[replayIdx] ?? null : null;
  const tickMs = tick ? cursorSec * 1000 : 0;
  // Bolas hasta el minuto del cursor; una salida solo se ve si ya había pasado a esa hora.
  const replayMsOk = !!tick && !!replay && replayMs?.key === `${inst}|${replay.date}|${replay.expiration || replay.date}`;
  const replayUnusualMs = replayMsOk ? replayMs!.unusual.filter((u) => Date.parse(u.timestamp) <= tickMs) : null;
  const replayUnusualExits = replayMsOk
    ? Object.fromEntries(Object.entries(replayMs!.exits).filter(([, e]) => e.at <= cursorSec))
    : null;
  // Precio del minuto: cierre de la vela de 1 min de ese minuto (si ya llegaron las velas del día).
  const cursorClose = (() => {
    if (!tick || !replay || candles?.key !== `${inst}|${replay.date}`) return null;
    let c: number | null = null;
    for (const b of candles.bars) { if (b.time <= cursorSec) c = b.close; else break; }
    return c;
  })();
  const view: VisionData = tick && replay
    ? {
        ...tick,
        spot: cursorClose != null ? { ...tick.spot, spx: cursorClose } : tick.spot,
        lottos: undefined, // los candidatos del paso van aparte (tick.lottos); este campo es el de "en vivo"
        money: undefined, // idem: la lectura del paso es tick.money
        asOf: new Date(tickMs).toISOString(),
        marketOpen: true,
        expiration: replay.date,
        esSymbol: null,
        radius: replay.radius,
        priceSeries: replay.priceSeries.filter((p) => p.time <= cursorSec),
        history: replay.history.filter((h) => h.time <= cursorSec),
        alerts: (() => {
          // Resultado de cada orden con el precio hasta este momento: la vieja se cierra cuando sale la nueva.
          const shown = replay.alerts.filter((a) => a.firedAt <= tickMs);
          const results = orderResultsFromPrices(
            shown.map((a) => ({ at: a.firedAt, side: a.order.side, entry: a.order.entry.spx, stop: a.order.stop.spx, target: a.order.target?.spx ?? null })),
            replay.priceSeries.map((p) => ({ t: p.time * 1000, v: p.value })),
            tickMs,
            atReplayEnd && !replay.partial,
          );
          return shown
            .map((a, i) => ({ ...a, lastSeenAt: Math.min(a.lastSeenAt, tickMs), activa: tick.activeIds.includes(a.id), result: results[i] }))
            .sort((a, b) => b.firedAt - a.firedAt);
        })(),
      }
    : liveView;
  const replayPrevAgg = tick && replay && replayIdx > 0 ? snapshotOf(replay.ticks[replayIdx - 1].rows) : null;
  // Vista "Neto": se resta la foto de hace N min (en vivo, las lecturas guardadas; en la repetición, sus pasos).
  // Sin foto anterior todavía → la más vieja, o el día completo, marcado con "*".
  const netView = (() => {
    if (ladder !== "neto") return null;
    const nowMs = tick ? tick.time * 1000 : Date.now();
    const snaps = tick && replay
      ? replay.ticks.slice(0, replayIdx).map((tk) => snapOf(tk.rows, tk.time * 1000))
      : netSnapsRef.current.slice(0, -1);
    const base = pickBase(snaps, nowMs, netPeriod);
    return {
      period: netPeriod,
      bars: netBars(view.rows, base?.snap.rows ?? null, netPeriod),
      stale: netPeriod !== "dia" && (!base || base.stale),
    };
  })();
  // Vista "Prueba": escalera con la fórmula oficial; la gamma sale de las mismas filas (columna GEX).
  const pruebaUnavailable = !isPrueba ? null
    : !pruebaSupported(inst) ? "La vista Prueba no está disponible en modo noche: MarketSnack no trae el flujo trade por trade de las opciones de CME (/ES, /NQ)." : null;
  // En la repetición cada paso son 5 min: se compara contra el paso anterior, sin retener.
  const replayUnusual = tick && replayPrevAgg ? detectUnusual(tick.rows, replayPrevAgg, tick.time * 1000) : [];
  const liveUnusual = unusual.filter((h) => Date.now() - h.at <= UNUSUAL_TUNING.holdMs);
  const replayChanges: LevelChange[] = [];
  if (tick && replay) {
    for (let i = 1; i <= replayIdx; i++) {
      const before = levelMap(replay.ticks[i - 1].keyLevels, replay.ticks[i - 1].vixMagnet);
      const after = levelMap(replay.ticks[i].keyLevels, replay.ticks[i].vixMagnet);
      for (const [label, to] of after) {
        const from = before.get(label);
        if (from != null && Math.abs(from - to) >= 0.01) replayChanges.unshift({ at: replay.ticks[i].time * 1000, label, from, to });
      }
    }
  }
  const changesToShow = tick ? replayChanges : levelChanges;
  const positionsView = tick ? (replayPositions ? historyAt(replayPositions, tickMs) : null) : view.positions ?? null;

  // Mini VIX bajo el precio. Repetición: el VIX de cada paso de 5 min (sirve también con repeticiones viejas).
  let vixStrip: VixStrip | null = null;
  if (tick && replay) {
    const upTo = replay.ticks.slice(0, replayIdx + 1);
    vixStrip = {
      series: upTo.filter((t) => t.vix && t.vix.last > 0).map((t) => ({ time: t.time, value: t.vix!.last })),
      // En días viejos la repetición usa la apertura como "cierre anterior": así se marca como apertura.
      prevClose: tick.vix && Math.abs(tick.vix.prevClose - (replay.ticks[0].vix?.last ?? NaN)) > 0.001 ? tick.vix.prevClose : null,
      magnet: tick.vixMagnet,
      magnetSeries: upTo.filter((t) => t.vixMagnet != null).map((t) => ({ time: t.time, value: t.vixMagnet! })),
    };
  } else if (data.vixSeries) {
    const vm = live?.vixMarket;
    const liveSec = live ? Math.floor(Date.parse(live.asOf) / 1000) : 0;
    const base = data.vixSeries;
    vixStrip = {
      series: data.marketOpen && vm && vm.last > 0 && liveSec > (base.at(-1)?.time ?? 0)
        ? [...base, { time: liveSec, value: vm.last }]
        : base,
      prevClose: data.marketOpen ? vm?.prevClose ?? data.vixPrevClose ?? null : data.vixPrevClose ?? null,
      magnet: data.vixMagnet,
      magnetSeries: data.vixMagnetSeries ?? [],
    };
  }
  const liveAgo = live ? Math.max(0, Math.round((Date.now() - Date.parse(live.asOf)) / 1000)) : null;

  const maxGex = Math.max(1, ...view.rows.map((r) => Math.max(r.callGex, r.putGex)));
  const spyRatio = view.conversion.spyRatio;
  const esBasis = view.conversion.esBasis;
  const labels: InstrumentLabels = (tick ? replay?.labels : data.labels) ?? DEFAULT_LABELS;
  const scale = (tick ? replay?.scale : data.scale) ?? 1;
  const isSpx = labels.main === "SPX";
  const isNightInst = NIGHT_IDS.includes(inst);
  // Carlos, 15-dic: en NDX la etiqueta del spot de la gráfica muestra el futuro (/NQH7), no el índice.
  const spotFut = inst === "NQ" && view.spot.es != null ? `${view.esSymbol ?? labels.future ?? "/NQ"} ${fmt(view.spot.es)}` : null;
  // Filas parejas en la gráfica: NQ ≈ 20 pts por fila (como 5 pts de SPX); SPX/ES quedan en 5.
  const gridStep = gridStepFor(nativeStep(view.rows.map((r) => r.spx)), scale);

  // Velas para la gráfica. Repetición: hasta el paso elegido. En vivo: las de tastytrade + la
  // vela del minuto actual armada con cada precio en vivo (cada 3 s), sin esperar al próximo pedido.
  const candleKey = `${inst}|${tick && replay ? replay.date : "vivo"}`;
  const baseBars = candles?.key === candleKey ? candles.bars : [];
  // Motores Retest y v3: en vivo vienen del servidor; en la repetición, con las velas de 1 min hasta el cursor.
  const retestDay = (() => {
    if (!tick || !replay) return data.retest ?? null;
    if (baseBars.length === 0) return null;
    const levelsFor = (ms: number) => {
      let tk = replay.ticks[0];
      for (const x of replay.ticks) if (x.time * 1000 <= ms) tk = x;
      return tk ? screenLevels(tk) : [];
    };
    const ins = replay.alerts.map((a) => retestAlertFrom({ ...a, levelsAt: levelsFor(a.firedAt) })).filter((x): x is RetestAlertIn => !!x);
    if (ins.length === 0) return null;
    const r = runRetestDay({ alerts: ins, bars: baseBars, nowMs: (cursorSec + 60) * 1000, final: atReplayEnd && !replay.partial });
    return { ...r, source: candles?.source ?? null, asOf: tickMs };
  })();
  let chartCandles: CandleBar[] = baseBars;
  if (tick) {
    chartCandles = baseBars.filter((b) => b.time <= cursorSec);
  } else if (baseBars.length > 0 && (data.marketOpen || isNightInst)) {
    const out = baseBars.slice();
    for (const p of livePoints) {
      const last = out[out.length - 1];
      const m = Math.floor(p.time / 60) * 60;
      if (m < last.time) continue;
      if (m === last.time) out[out.length - 1] = { ...last, high: Math.max(last.high, p.value), low: Math.min(last.low, p.value), close: p.value };
      else out.push({ time: m, open: last.close, high: Math.max(last.close, p.value), low: Math.min(last.close, p.value), close: p.value });
    }
    chartCandles = out;
  }
  // ── Respaldos de la vista Prueba en vivo (Carlos, 1-dic: "quiero que siempre se muestre") ──
  // Barras: Prueba → contratos netos del día (tastytrade) → $ neto del día. Agresor: Prueba al día →
  // volumen delta → $ compras/ventas → la última ventana de Prueba con su hora. Solo datos de hoy.
  const pruebaLiveOn = isPrueba && !pruebaUnavailable && !tick;
  const volToT = vol ? vol.asOfT + (vol.resolutionSec > 60 ? 60 : 0) : 0;
  const volUsable = pruebaLiveOn && !!vol && vol.minutes.size > 0 && !volStale && vol.newestT >= vol.sessionOpen;
  // Desde la apertura de la sesión que trae el volumen. Antes de las 9:30 NY esa sesión es la ANTERIOR
  // (más la noche): se muestra, pero con su fecha, nunca como "del día"; al abrir no se mezcla con hoy.
  const volDaySec = vol ? volToT - vol.sessionOpen : null;
  const nyDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  const volSpan = !vol || nyDay(vol.sessionOpen * 1000) === nyDay(Date.now()) ? "del día" : `desde la apertura del ${nyDay(vol.sessionOpen * 1000)}`;
  const pruebaHasBars = !!prueba && prueba.data.cur.some((p) => p.net !== 0);
  const pruebaBackupPos = volUsable && !pruebaHasBars ? backupPositions(volDeltaRows(vol!.minutes, volToT, volDaySec)) : [];
  const pruebaNetBars = pruebaLiveOn && view.marketOpen && !pruebaHasBars && pruebaBackupPos.length === 0
    ? netBars(view.rows, null, "dia").filter((b) => b.net !== 0) : [];
  const pruebaBarSource: "prueba" | "vol" | "usd" = pruebaBackupPos.length ? "vol" : pruebaNetBars.length ? "usd" : "prueba";
  const pruebaVolWin = pruebaWin === "1D" ? volDaySec : Math.max(pruebaWin * 60, vol?.resolutionSec ?? 60);
  const pruebaMaxLag = (inst === "SPX" ? 3 : 10) * 60_000;
  const pruebaAggSource = ((): "prueba" | "vol" | "usd" | "anterior" => {
    if (!pruebaLiveOn) return "prueba";
    const has = !!prueba && hasAggressor(prueba.data.agg);
    const fresh = has && (!view.marketOpen
      || (Date.now() - prueba!.at < 60_000 && Date.now() - (prueba!.data.lastTradeT ?? 0) < pruebaMaxLag
        && (prueba!.data.aggAsOf ?? prueba!.data.asOf) >= prueba!.data.asOf));
    if (fresh) return "prueba";
    if (volUsable && volDeltaRows(vol!.minutes, volToT, pruebaVolWin).some((r) => r.cA + r.pA + r.cB + r.pB > 0)) return "vol";
    if (view.marketOpen && view.rows.some((r) => r.compras > 0 || r.ventas > 0)) return "usd";
    return has ? "anterior" : "prueba";
  })();
  const pruebaView = ((): { ladder: PruebaLadder; rows: typeof view.rows; chart: PruebaChart } | null => {
    if (!isPrueba || pruebaUnavailable || pruebaBarSource === "usd") return null;
    const backup = pruebaBarSource === "vol";
    if (!prueba && !backup) return null;
    const d = backup
      ? { cur: pruebaBackupPos, prev: pruebaBackupPos, agg: prueba?.data.agg ?? [], cumulative: true, window: pruebaWin, unit: "contratos" as PruebaUnit }
      : prueba!.data;
    // Las MISMAS filas que dibuja la escalera: cuadrícula + filas vacías hasta cubrir el rango del precio.
    const pxVals = (chartCandles.length ? chartCandles.flatMap((c) => [c.high, c.low]) : view.priceSeries.map((x) => x.value))
      .concat(view.spot.spx).filter((v) => Number.isFinite(v) && v > 0);
    const cover0 = pxVals.length ? { lo: Math.min(...pxVals), hi: Math.max(...pxVals) } : null;
    // Escalera AMPLIADA (Carlos, 20-nov: "amplifica la escalera"): también caben los strikes con
    // posicionamiento acumulado hasta ±PRUEBA_EXTRA_PTS del precio (ej. los puts 6,900 a 120 pts que
    // jalaron el precio), con filas vacías donde MarketSnack no trae GEX.
    const far = d.cur.filter((p) => p.net !== 0 && Math.abs(p.strike - view.spot.spx) <= PRUEBA_EXTRA_PTS * scale).map((p) => p.strike);
    const cover = cover0 || far.length
      ? {
          lo: Math.min(...(cover0 ? [cover0.lo] : []), ...far),
          hi: Math.max(...(cover0 ? [cover0.hi] : []), ...far),
          maxExtra: Math.ceil((PRUEBA_EXTRA_PTS * scale) / gridStep) + 2,
        }
      : null;
    const rows = gridRows(view.rows, gridStep, cover);
    const strikes = rows.map((r) => r.spx);
    const gexBy = new Map(view.rows.map((r) => [r.spx, r.netGex] as [number, number]));
    const lad = buildLadder(new Map(d.cur.map((p) => [p.strike, p])), new Map(d.prev.map((p) => [p.strike, p])), strikes, gexBy, view.spot.spx);
    // Desvanecido: lo que deja de ser clave se queda tenue PRUEBA_FADE_MS (se recalcula en cada refresco).
    const seenMap = pruebaMarksRef.current;
    const now = prueba?.at ?? Date.now();
    for (const k of [...lad.techos, ...lad.pisos]) seenMap.set(`${k.kind}|${k.strike}`, { strike: k.strike, kind: k.kind, rank: k.rank, seen: now });
    const marks: PruebaChart["marks"] = new Map();
    for (const [key, m] of seenMap) {
      const age = now - m.seen;
      if (age > PRUEBA_FADE_MS) { seenMap.delete(key); continue; }
      const opacity = age <= 0 ? 1 : Math.max(0.15, 1 - age / PRUEBA_FADE_MS);
      const cur = marks.get(m.strike) ?? {};
      cur[m.kind] = { rank: age <= 0 ? m.rank : Math.max(2, m.rank), opacity };
      marks.set(m.strike, cur);
    }
    return {
      ladder: lad,
      rows,
      chart: {
        ladder: lad,
        agg: pruebaAggSource === "vol" || pruebaAggSource === "usd" ? null : new Map(d.agg.map((a) => [a.strike, a])),
        backup,
        label: backup ? `volumen ${volSpan}` : d.cumulative ? `día · ▲ vs hace ${d.window === "1D" ? "15m" : windowLabel(d.window)}` : windowLabel(d.window),
        unit: d.unit ?? "delta",
        marks,
      },
    };
  })();
  // Vista Prueba con el diseño de SofIA (Carlos, 2-dic: "hazme el mismo diseño de Prueba 2 en Prueba… solo
  // diseño"): mismos números de Prueba — sus barras (o el respaldo), su agresor de la ventana elegida y sus
  // buckets (Compra/Venta call/put). Solo cambia cómo se dibuja.
  const pruebaSofia = ((): { data: Map<number, SofiaStrikeData>; aggUsd: boolean } | null => {
    if (ladder !== "prueba" || !PRUEBA_DISENO_NUEVO) return null;
    const out = new Map<number, SofiaStrikeData>();
    const get = (k: number) => {
      let d = out.get(k);
      if (!d) { d = { bar: 0, accion: null, accionN: 0, neto: 0, netoPrev: 0 }; out.set(k, d); }
      return d;
    };
    // Etiqueta con la MISMA regla que Prueba 2 (solo presentación): color de la barra + lado del agresor →
    // verde+compras = Compra call, verde+ventas = Venta put, morada+compras = Compra put, morada+ventas =
    // Venta call; sin agresor, el caso del día que va con el color. Contratos = ese caso del día de Prueba.
    const ACC: [Accion, "largoCall" | "largoPut" | "cortoCall" | "cortoPut"][] = [
      ["Compra call", "largoCall"], ["Compra put", "largoPut"], ["Venta call", "cortoCall"], ["Venta put", "cortoPut"],
    ];
    const bucketsBy = new Map<number, Record<string, number>>();
    if (pruebaView) {
      for (const b of pruebaView.ladder.bars) { get(b.strike).bar = b.net; bucketsBy.set(b.strike, b.buckets as unknown as Record<string, number>); }
    } else {
      for (const b of pruebaNetBars) get(b.strike).bar = b.net;
    }
    const agg = prueba && hasAggressor(prueba.data.agg) ? prueba.data.agg : null;
    if (agg) for (const a of agg) { const d = get(a.strike); d.neto = a.buy - a.sell; d.netoPrev = a.prevBuy - a.prevSell; }
    for (const [k, d] of out) {
      const bk = bucketsBy.get(k);
      const v = (key: string) => Math.abs(bk?.[key] ?? 0);
      if (d.bar > 0) d.accion = d.neto > 0 ? "Compra call" : d.neto < 0 ? "Venta put" : v("largoCall") >= v("cortoPut") ? "Compra call" : "Venta put";
      else if (d.bar < 0) d.accion = d.neto > 0 ? "Compra put" : d.neto < 0 ? "Venta call" : v("largoPut") >= v("cortoCall") ? "Compra put" : "Venta call";
      else d.accion = null;
      const key = ACC.find(([a]) => a === d.accion)?.[1];
      d.accionN = key ? v(key) : 0;
    }
    return { data: out, aggUsd: !!agg };
  })();
  // Ganada / perdida / abierta de cada alerta con las velas de 1 min (máximo y mínimo): en vivo
  // rellena las que no traen resultado del servidor (las de antes de este cambio); en la repetición
  // reemplaza el cálculo de 5 min, que no ve los stops que se tocan en 1–2 min.
  const alertsWithResults = (() => {
    const list = view.alerts ?? [];
    const bars = (tick ? chartCandles : baseBars).map((b) => ({ t: b.time * 1000, high: b.high, low: b.low, close: b.close }));
    if (list.length === 0 || bars.length === 0) return list;
    if (!tick && list.every((a) => a.result)) return list;
    const res = orderResultsFromPrices(
      list.map((a) => ({ at: a.firedAt, side: a.order.side, entry: a.order.entry.spx, stop: a.order.stop.spx, target: a.order.target?.spx ?? null })),
      bars,
      tick ? tickMs : Date.now(),
      tick ? atReplayEnd && !replay?.partial : !view.marketOpen,
    );
    return list.map((a, i) => (tick || !a.result ? { ...a, result: res[i] } : a));
  })();
  const levelsSrc = isNightInst ? "opciones de CME en tastytrade" : "MarketSnack";
  // Ventana real de cada botón (misma regla que el servidor: 10/20/30 strikes por lado fuera de SPX).
  const step = (tick ? replay?.strikeStep : data.strikeStep) ?? 5;
  const windowFor = (r: number) => (isSpx || inst === "ESN" ? r : (r <= 30 ? 10 : r <= 60 ? 20 : 30) * (inst === "NQ" ? 2 : 1) * step);

  // Imanes por FLUJO (últimos 15 min, ±70 pts × escala) y dónde estuvieron en el día. El mismo cálculo
  // con 1 min y ±75 pts = modelo "imanesSofia" (copia del imán de la app SofIA).
  const magnetsFor = (on: boolean, tune: { windowSec: number; radiusPts: number; minContracts: number }, windowLabel: string, minutesOver?: Map<number, StrikeMinute[]>) => {
    if (!vol || !on || isNightInst) return null;
    const mins = minutesOver ?? vol.minutes;
    const volDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(vol.sessionOpen * 1000));
    if (tick && replay?.date !== volDate) return null;
    const toT = tick ? Math.floor(cursorSec / 60) * 60 : vol.asOfT;
    const radius = tune.radiusPts * scale;
    const o = { radius, windowSec: tune.windowSec, minContracts: tune.minContracts };
    const closes = new Map(chartCandles.map((b) => [b.time, b.close]));
    let lastClose: number | null = null;
    const spotAt = (t: number) => {
      const c = closes.get(t - 60);
      if (c != null) lastClose = c;
      return lastClose ?? (closes.size === 0 ? view.spot.spx : null);
    };
    const history = flowMagnetHistory(mins, vol.sessionOpen, toT, spotAt, o);
    // Mismo precio que el último minuto del historial (cierre de la vela), para que no se contradigan.
    const spotNow = closes.get(toT - 60) ?? view.spot.spx;
    const now = flowMagnetsAt(mins, toT, spotNow, o);
    return {
      // El acumulado lleva además la tendencia de la fuerza y desde cuándo está fijo.
      now: tune === CUMULATIVE_MAGNET_TUNING ? withMagnetTrend(mins, now, history, toT) : now,
      history,
      windowLabel,
    };
  };
  const flowMagnets = magnetsFor(layers.iman_flujo, FLOW_MAGNET_TUNING, "15 min");
  // Imán Referencia = como Sofía (19-nov): neto call/put ACUMULADO del día con filtro de posiciones
  // abiertas (solo cuenta lo que pasa del OI de apertura). Motor: lib/visionFuturaOpenMagnets.ts.
  // Prueba 2 (Carlos, 2-dic: "prueba por delta"): compras/ventas pesadas por |delta| de cada minuto, como el
  // `perfil=delta` de SofIA. Se usan para el Imán Referencia y las columnas Ventas/Compras de la vista SofIA.
  const deltaMinutes = isP2 && vol && !isNightInst
    ? pesoDeltaCached(vol.minutes, data.expiration ?? "", chartCandles, view.spot.spx) : null;
  const sofiaMinutes = deltaMinutes ? swapPutSides(deltaMinutes) : null;
  const sofiaMagnets = (() => {
    // Prueba 2 (Carlos, 2-dic: "no me salen los imanes de referencia en Prueba 2"): neto del último minuto
    // (SOFIA_MAGNET_TUNING), que se mueve con el flujo; el resto de las vistas sigue con el acumulado.
    // Como SofIA (Zoom 2-dic 10:54: 7,380 "Compra put" con 608 compras = Imán + 7,380 · 608): neto =
    // compras al ask − ventas al bid (calls + puts). El motor suma cA + pB − cB − pA, así que se le pasa el
    // volumen con pA y pB intercambiados → cA + pA − cB − pB.
    // Zoom 10:59 → 11:01: su Imán + 7,380 (556 → 542) = su columna Compras de 7,380, que es el NETO DE LA
    // SESIÓN (no del último minuto; "▲▼ vs 1 min" solo es la flecha). Radio ±50: tomó 7,360 a 43 pts y dejó
    // fuera 7,350 a 53 pts con más ventas.
    // Prueba 3 (Carlos, 9-dic: "haz lo mismo con imanes + −"): neto compras − ventas del DÍA del dinero grande
    // filtrado (contratos, agresor estricto) a ±50 pts: Imán + = más compras netas, Imán − = más ventas netas.
    if (ladder === "prueba4") return null; // Prueba 4 usa p4Calc (abajo)
    if (ladder === "prueba3") {
      if (!layers.imanes_sofia) return null;
      const sd = (prueba?.data as (PruebaResponse & { prueba3?: { sidesDia?: [number, number][] } }) | undefined)?.prueba3?.sidesDia;
      if (!sd) return null;
      const spotNow = view.spot.spx;
      const near = sd.filter(([k]) => Math.abs(k - spotNow) <= 50 * scale);
      const best = (sign: 1 | -1) => near.filter(([, v]) => v * sign > 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
      const bp = best(1), bn = best(-1);
      return {
        now: { pos: bp ? { strike: bp[0], fuerza: Math.round(bp[1]) } : null, neg: bn ? { strike: bn[0], fuerza: Math.round(-bn[1]) } : null },
        history: [], windowLabel: "sesión · solo dinero grande",
      };
    }
    if (isP2) return magnetsFor(layers.imanes_sofia, { ...SOFIA_MAGNET_TUNING, windowSec: 86_400, radiusPts: 50 }, "sesión", sofiaMinutes ?? undefined);
    if (!vol || !layers.imanes_sofia || isNightInst) return null;
    const volDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(vol.sessionOpen * 1000));
    if (tick && replay?.date !== volDate) return null;
    const toT = tick ? Math.floor(cursorSec / 60) * 60 : vol.asOfT;
    const closes = new Map(chartCandles.map((b) => [b.time, b.close]));
    let lastClose: number | null = null;
    const spotAt = (t: number) => {
      const c = closes.get(t - 60);
      if (c != null) lastClose = c;
      return lastClose ?? (closes.size === 0 ? view.spot.spx : null);
    };
    const oi = new Map(view.rows.map((r) => [r.spx, { call: r.callOI ?? 0, put: r.putOI ?? 0 }] as [number, { call: number; put: number }]));
    const spotNow = closes.get(toT - 60) ?? view.spot.spx;
    const r = openMagnets(vol.minutes, oi, vol.sessionOpen, toT, spotNow, spotAt, { radius: OPEN_MAGNET_TUNING.radiusPts * scale });
    return { ...r, windowLabel: "día · abiertas" };
  })();
  // ── Prueba 4: réplica de Sofía (imanes, muro, long/short, GEX por volumen, charm) ──
  if (ladder === "prueba4") p4SpotRef.current = view.spot.spx;
  // Visión Pro, última hora (Carlos, 18-dic): desde las 15:00 NY (330 min después de la apertura) Piso / Techo
  // salen solos aunque el interruptor de charm esté apagado, con círculo, y ▲ / ▼ donde entran muchos contratos.
  const p4Calc = ladder === "prueba4" && p4
    ? prueba4Calc(p4, inst, view.spot.spx, tick ? Math.floor(cursorSec / 60) * 60 : p4.asOfT, chartCandles)
    : null;
  const p4UltimaHora = ladder === "prueba4" && !NIGHT_IDS.includes(inst) && !!p4Calc && p4Calc.empujeHora.size > 0;
  const cumMagnets = magnetsFor(layers.iman_acumulado, CUMULATIVE_MAGNET_TUNING, "día");
  // Imán GEX × lado (capturas de SofIA 12-nov): fuerza = |GEX neto| del strike, lado = agresor de 5 min.
  // Lado del Imán GEX × lado en vivo (1-dic, Carlos: "imán GEX × lado no sale"): al abrir, tastytrade pasa
  // unos segundos sin ninguna vela → ningún strike tenía lado. Cadena: velas de 5 min (igual que siempre)
  // → flujo trade por trade de Prueba → el último lado con datos (máx. 5 min).
  const gexSides = ((): { sides: Map<number, number>; source: "vol" | "prueba" | "anterior"; at: number } | null => {
    if (tick || isNightInst || !layers.iman_gex) return null;
    const some = (m: Map<number, number>) => [...m.values()].some((v) => v !== 0);
    const key = `${inst}|${data.expiration}`;
    const now = Date.now();
    const keep = (sides: Map<number, number>, source: "vol" | "prueba") => {
      gexSidesRef.current = { key, at: now, sides };
      return { sides, source, at: now };
    };
    // Prueba 2 (Carlos, 2-dic 10:21): el lado sale PRIMERO del flujo estricto ask/bid de 5 min de Prueba 2.
    // Comparado con SofIA (− 7,425 / + 7,405): con este lado coinciden los dos; con las velas de volumen
    // el + caía en 7,360.
    if (isP2 && prueba && now - prueba.at < 60_000) {
      const m = new Map(prueba.data.sides5m ?? []);
      if (some(m)) return keep(m, "prueba");
    }
    // Prueba 3: el lado solo puede salir del dinero grande filtrado (sin caer al volumen completo).
    if (ladder === "prueba3") {
      const last3 = gexSidesRef.current;
      return last3 && last3.key === key && now - last3.at < 5 * 60_000 ? { sides: last3.sides, source: "anterior", at: last3.at } : null;
    }
    const volSides = vol ? aggressorSides(vol.minutes, vol.asOfT, GEX_SIDE_MAGNET_TUNING.windowSec) : null;
    if (volSides && !volStale && some(volSides)) return keep(volSides, "vol");
    if (prueba && now - prueba.at < 60_000) {
      const m = new Map(prueba.data.sides5m ?? []);
      if (some(m)) return keep(m, "prueba");
    }
    const last = gexSidesRef.current;
    return last && last.key === key && now - last.at < 5 * 60_000 ? { sides: last.sides, source: "anterior", at: last.at } : null;
  })();
  const gexMagnets = (() => {
    if (!layers.iman_gex) return null;
    // Modo noche (/ES, /NQ): sin velas de opciones por minuto → el lado sale del $ comprado − vendido
    // de la sesión que trae cada fila (streamer de futuros). Si el streamer no corre, no hay lado → sin imán.
    if (isNightInst) {
      if (tick) return null;
      const sides = new Map(view.rows.map((r) => [r.spx, r.compras - r.ventas] as [number, number]));
      const r = gexSideMagnets(view.rows.map((x) => ({ strike: x.spx, netGex: x.netGex })), sides, view.spot.spx, {
        radius: GEX_SIDE_MAGNET_TUNING.radiusPts * scale,
        minSideContracts: GEX_SIDE_MAGNET_TUNING.minSideUsdNight,
      });
      return { ...r, ladoFuente: "sesion_usd" as const };
    }
    let sides: Map<number, number>;
    if (tick && ladder === "prueba3") {
      // Prueba 3 en repetición (Carlos, 10-dic: "solo me sale imán ± no me sale el del GEX × lado"): el
      // lado sale del dinero grande filtrado de /prueba3 en el minuto del cursor (sides5m, 15 min), no de
      // las velas de volumen de tastytrade (no hay del día repetido → no salía nada).
      const m = new Map(prueba?.data.sides5m ?? []);
      if (![...m.values()].some((v) => v !== 0)) return null;
      sides = m;
    } else if (tick) {
      if (!vol) return null;
      const volDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(vol.sessionOpen * 1000));
      if (replay?.date !== volDate) return null;
      sides = aggressorSides(vol.minutes, Math.floor(cursorSec / 60) * 60, GEX_SIDE_MAGNET_TUNING.windowSec);
    } else {
      if (!gexSides) return null;
      sides = gexSides.sides;
    }
    // NQ: GEX total del Nasdaq-100 = NDX propio + QQQ pasado a NDX (el servidor lo manda en vivo;
    // en repetición no hay → solo el propio). Los dos están en $ por 1 %, se suman.
    const etf = !tick && data?.etfGex?.length ? new Map(data.etfGex.map((g) => [g.strike, g.netGex])) : null;
    const gexRows = view.rows.map((r) => ({ strike: r.spx, netGex: r.netGex + (etf?.get(r.spx) ?? 0) }));
    // Escalado por instrumento (24-nov, Carlos: "no veo los imanes GEX × lado" en TSLA): el mínimo fijo de
    // $5M por strike y ±40 × escala (±5.6 pts en TSLA = 2 strikes) eran de SPX; en TSLA los strikes junto
    // al precio traen $2–4M y nunca pasaban. Fuera de SPX: mínimo = 5 % del mayor |GEX| de la escalera
    // (tope $5M) y radio de al menos 6 strikes.
    const isSpxLike = inst === "SPX" || inst === "ESN";
    const maxGexM = gexRows.reduce((m, r) => Math.max(m, Math.abs(r.netGex) / 1e6), 0);
    const stepPts = (tick ? replay?.strikeStep : data?.strikeStep) ?? 5;
    return gexSideMagnets(gexRows, sides, view.spot.spx, {
      radius: isSpxLike ? GEX_SIDE_MAGNET_TUNING.radiusPts * scale : Math.max(GEX_SIDE_MAGNET_TUNING.radiusPts * scale, 6 * stepPts),
      minGexM: isSpxLike ? undefined : Math.min(GEX_SIDE_MAGNET_TUNING.minGexM, maxGexM * 0.05),
      minSideContracts: inst === "NQ" ? GEX_SIDE_MAGNET_TUNING.minSideContractsThin : GEX_SIDE_MAGNET_TUNING.minSideContracts,
      // Prueba 2: empate a ≤10 % de GEX → el más cercano al precio (Carlos, 2-dic).
      tieFrac: isP2 ? 0.1 : undefined,
    });
  })();

  // ── Zonas de interés con probabilidad de toque (Carlos, 16-dic: "ponme este prompt en Prueba 2… el porcentaje
  // a un lado del strike, solo los strikes de mayor interés"). Motor: lib/visionFuturaZonas.ts. Solo Prueba 2.
  const zonasP2 = (() => {
    // Prueba 3 y 4 también (Carlos, 16-dic: "ponlo en prueba 3 y 4"), cada una con SUS niveles.
    if ((ladder !== "prueba2" && ladder !== "prueba3" && ladder !== "prueba4") || !layers.zonas) return null;
    const spot = view.spot.spx;
    const exp = pruebaExp ?? data?.expiration;
    if (!(spot > 0) || !exp) return null;
    const nowMs = tick ? cursorSec * 1000 : Date.now();
    const near = view.rows.filter((r) => Math.abs(r.spx - spot) <= 100 * scale);
    const maxGex = Math.max(1, ...near.map((r) => Math.abs(r.netGex)));
    const gexF = (k: number) => {
      const r = view.rows.find((x) => Math.abs(x.spx - k) < 1e-6);
      return r ? Math.min(1, Math.abs(r.netGex) / maxGex) : 0.5;
    };
    const niveles: NivelEntrada[] = [];
    const add = (strike: number | null | undefined, fuente: FuenteNivel, fuerza = 1) => {
      if (strike != null && Number.isFinite(strike)) niveles.push({ strike, fuente, fuerza });
    };
    for (const k of view.keyLevels) {
      if (k.kind === "magneto") add(k.spx, "magneto");
      else if (k.kind === "resistencia") add(k.spx, "techo", gexF(k.spx));
      else if (k.kind === "piso") add(k.spx, "piso", gexF(k.spx));
      else if (k.kind === "gamma_flip") add(k.spx, "flip");
      else if (k.kind === "max_pain") add(k.spx, "maxPain");
      else if (k.kind === "charm") add(k.spx, k.label.includes("+") ? "charmMas" : "charmMenos");
    }
    if (ladder === "prueba4") {
      // Prueba 4: Imán ± = perfil gamma; piso / techo = charm (los que pinta la vista).
      if (p4Calc) {
        add(p4Calc.imanPos?.strike, "imanMas");
        add(p4Calc.imanNeg?.strike, "imanMenos");
        for (const c of p4Calc.charm.pisos) add(c.strike, "charmMas");
        for (const c of p4Calc.charm.techos) add(c.strike, "charmMenos");
      }
    } else {
      // Techo / Piso que pinta la vista (celda verde / morada).
      add(pruebaView?.ladder.techos[0]?.strike, "techo");
      add(pruebaView?.ladder.pisos[0]?.strike, "piso");
      // Imán + / − de la vista (Prueba 2: Imán Referencia; Prueba 3: dinero grande) e Imán GEX × lado como imán de flujo.
      add(sofiaMagnets?.now.pos?.strike, "imanMas");
      add(sofiaMagnets?.now.neg?.strike, "imanMenos");
      add(gexMagnets?.pos?.strike, "flujo");
      add(gexMagnets?.neg?.strike, "flujo");
    }
    const maxPrem = Math.max(1, ...view.dealerLevels.map((d) => Math.abs(d.premium)));
    for (const d of view.dealerLevels) add(d.spx, d.role === "resistencia" ? "dealerTecho" : "dealerPiso", Math.abs(d.premium) / maxPrem);
    add(analyzePremarket(chartCandles.filter((c) => c.time < (tick ? cursorSec : Infinity))).poc, "poc");
    // Sesgo del agresor de 15 min (−1 ventas … +1 compras hacia arriba): calls compradas y puts vendidas empujan ↑.
    let sesgo: number | null = null;
    if (vol && !isNightInst) {
      const toT = tick ? Math.floor(cursorSec / 60) * 60 : vol.asOfT;
      let up = 0, tot = 0;
      for (const mins of vol.minutes.values()) for (const m of mins) {
        if (m.t < toT - 900 || m.t >= toT) continue;
        up += (m.cA - m.cB) - (m.pA - m.pB);
        tot += m.cA + m.cB + m.pA + m.pB;
      }
      sesgo = tot > 0 ? up / tot : null;
    }
    const fecha = tick ? null : todayNy();
    const marcas = fecha ? marcasZonas(inst, fecha) : {};
    const r = calcularZonas({
      spot, ahoraMs: nowMs, vencimientoMs: expirySec(exp) * 1000,
      straddleAtm: tick ? null : data?.straddleAtm?.price ?? null,
      vix: view.vix?.last ?? null,
      niveles,
      velas: chartCandles.map((c) => ({ t: c.time * 1000, h: c.high, l: c.low })),
      primeraMarca: marcas, sesgoFlujo: sesgo, paso: gridStep,
    });
    if (fecha) {
      const nuevas = r.zonas.filter((z) => marcas[z.strike] == null);
      if (nuevas.length) guardarMarcasZonas(inst, fecha, { ...marcas, ...Object.fromEntries(nuevas.map((z) => [z.strike, nowMs])) });
    }
    const pts = [...r.zonas].map((z) => z.puntaje).sort((a, b) => b - a);
    const fuenteSigma = r.fuenteSigma === "straddle" ? `straddle ATM ${data?.straddleAtm?.strike ?? ""} $${data?.straddleAtm?.price?.toFixed(2) ?? ""}` : r.fuenteSigma === "vix" ? `VIX ${view.vix?.last?.toFixed(2) ?? ""}` : r.fuenteSigma === "iv" ? "IV ATM" : "ninguna";
    const zonas: ZonaVista[] = r.zonas.map((z) => ({
      strike: z.strike, lado: z.lado, prob: z.probAjustada, tocado: z.tocado,
      nivel: z.puntaje >= (pts[1] ?? Infinity) ? 3 : z.puntaje >= (pts[3] ?? Infinity) ? 2 : 1,
      desde: (marcas[z.strike] ?? nowMs) / 1000,
      detalle: [
        `Zona ${z.strike.toLocaleString("en-US")} (${z.lado})${z.tocado ? " · ya tocada hoy ✓ (el % es el de volver a tocarla desde el precio actual)" : ""}`,
        `Fuentes: ${z.fuentes.map((f) => NOMBRE_FUENTE[f]).join(" + ")}`,
        `Puntaje: ${z.puntaje.toFixed(2)} · distancia ${z.distancia.toFixed(1)} pts`,
        r.sigmaPts != null ? `σ hasta el vencimiento: ${r.sigmaPts.toFixed(1)} pts (${fuenteSigma})` : "Sin σ",
        z.probBase != null ? `Prob. de TOCAR (no de cerrar): base ${Math.round(z.probBase * 100)}% · ajustada por flujo ${Math.round((z.probAjustada ?? 0) * 100)}%${sesgo != null ? ` (sesgo 15 min ${sesgo >= 0 ? "+" : ""}${sesgo.toFixed(2)})` : ""}` : "",
      ].filter(Boolean).join("\n"),
    }));
    return { zonas, aviso: r.aviso, sigma: r.sigmaPts, fuenteSigma };
  })();

  // Avisos de compras grandes debajo de VIX · SPY · QQQ (Carlos, 29-dic); de noche no hay flujo de MarketSnack.
  const avisosCompras = isNightInst ? null : (
    <ComprasGrandesAvisos
      activo={instrumentOf(inst).msTicker}
      label={instrumentOf(inst).msTicker}
      repeticion={mode === "repeticion"}
      replayDate={tick && replay ? replay.date : null}
      replayMs={tick ? tickMs : null}
    />
  );

  return (
    <VisionLabelsContext.Provider value={labels}>
    <FutureFirstContext.Provider value={{ on: inst === "NQ", label: labels.future, basis: tick ? null : view.conversion.esBasis ?? null }}>
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-md)" }}>
      {instrumentBar}
      {isNightInst && (
        <div className="card" style={{ gap: 6, padding: 14, borderColor: "var(--amber)", fontSize: 13 }}>
          <b>🌙 Modo noche · {labels.main}</b>
          <div style={{ color: "var(--muted)" }}>
            Niveles calculados con gamma × OI de las opciones de CME sobre el futuro (tastytrade), no con MarketSnack. De noche el OI es el del
            cierre anterior y hay poco volumen: <b style={{ color: "var(--amber-text)" }}>tómalos como referencia, menos confiables que de día</b>.
            Alertas de scalp (en puntos del futuro; 1 pt = ${inst === "ESN" ? "50 en /ES · $5 en /MES" : "20 en /NQ · $2 en /MNQ"}): como de noche no hay flujo de opciones ni VIX, las
            confirmaciones son <b>nivel con peso de opciones</b> (GEX grande por OI de CME), <b>agresor del futuro</b> (compras al ask vs ventas al bid en velas de 1 min, últimos 5 min) y <b>/VX</b> (VIX en futuros, 1 tick en 15 min).
            Mejor horario: apertura de Asia (8–10 pm NY) y Europa (3–5 am NY); evita la pausa de 5–6 pm.
          </div>
          <div style={{ color: "var(--faint)", fontSize: 12 }}>Gráfica: velas reales de 5 min del futuro desde la apertura de la sesión (6 pm NY, tastytrade) + el precio en vivo cada 3 s. Sin repetición ni backtest en este modo.</div>
        </div>
      )}
      {!isNightInst && <VisionFuturaReplayBar
        mode={mode}
        onMode={pickMode}
        replay={replay}
        idx={curMin}
        onIdx={setReplayMin}
        spotNow={tick ? view.spot.spx : null}
        playing={playing}
        onPlaying={setPlaying}
        speedMs={speedMs}
        onSpeed={setSpeedMs}
        speeds={REPLAY_SPEEDS}
        loading={replayLoading}
        error={replayError}
        onRebuild={() => loadReplay(true)}
        days={replayDays}
        onPickDay={(d) => loadReplay(false, d)}
      />}
      <div className="card" style={{ gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, alignItems: "baseline" }}>
          <h3 style={{ margin: 0 }}>VisionFutura · {labels.main}{!isSpx && <span style={{ fontSize: 13, color: "var(--muted)", fontWeight: 400 }}> · umbrales ×{scale.toFixed(2)} vs SPX</span>}</h3>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            {tick
              ? <><b style={{ color: "var(--amber-text)" }}>⏪ Repetición del {view.expiration}</b> · {timeNy(view.asOf)} NY{view.gexAsOf && <> · GEX {timeNy(view.gexAsOf)}</>}</>
              : <>{view.marketOpen ? "🟢 En vivo" : "⚪ Mercado cerrado"} · vencimiento {view.expiration} · actualizado {timeNy(view.asOf)} NY
                {view.gexAsOf && <> · GEX {timeNy(view.gexAsOf)}</>} · niveles cada 15 s</>}
          </div>
        </div>
        {error && !tick && <div style={{ fontSize: 12, color: "var(--amber-text)" }}>Último refresco falló: {error} (mostrando datos anteriores)</div>}
        {!tick && (() => {
          // Respaldos activos (Carlos, 2-nov-2026: "siempre que haya un fallo quiero que siempre haya respaldo").
          const list = [
            ...(view.backups ?? []),
            ...(gexSides?.source === "prueba" && !isP2 ? ["Lado del Imán GEX: flujo trade por trade de MarketSnack, 5 min (sin velas de volumen)"] : []),
            ...(gexSides?.source === "anterior" ? [`Lado del Imán GEX: último dato, de las ${timeNy(new Date(gexSides.at).toISOString())} NY`] : []),
            ...(pruebaBarSource === "vol" ? [`Barras de Prueba: contratos netos ${volSpan}, de ${vol?.source === "marketsnack" ? "MarketSnack (5 min)" : "tastytrade"} (sin flujo trade por trade; no marca pisos ni techos)`] : []),
            ...(pruebaBarSource === "usd" ? ["Barras de Prueba: $ neto del día (sin flujo trade por trade ni volumen por contrato)"] : []),
            ...(pruebaAggSource === "vol" ? [`Agresor de Prueba: volumen por contrato de ${vol?.source === "marketsnack" ? "MarketSnack (5 min)" : "tastytrade"}`] : []),
            ...(pruebaAggSource === "usd" ? ["Agresor de Prueba: $ compras/ventas"] : []),
            ...(pruebaAggSource === "anterior" && prueba ? [`Agresor de Prueba: último dato, de las ${timeNy(new Date(prueba.data.aggAsOf ?? prueba.data.asOf).toISOString())} NY`] : []),
            ...(pruebaLiveOn && view.marketOpen && pruebaHasBars && prueba && Date.now() - (prueba.data.lastTradeT ?? prueba.at) > pruebaMaxLag ? [`Barras de Prueba: último trade de las ${timeNy(new Date(prueba.data.lastTradeT ?? prueba.at).toISOString())} NY`] : []),
            ...(candles?.source === "yahoo" ? ["Velas 1 min: Yahoo (tastytrade DXLink no respondió)"] : []),
            ...(vol && vol.minutes.size === 0 && layers.volumen_delta ? ["Agresor: $ neto compras − ventas (sin volumen por contrato de tastytrade ni MarketSnack)"] : []),
            ...(vol && vol.minutes.size > 0 && vol.source === "marketsnack" && layers.volumen_delta && !volStale ? ["Volumen delta: MarketSnack en tramos de 5 min (tastytrade DXLink no respondió)"] : []),
            ...(vol && vol.minutes.size > 0 && volStale && layers.volumen_delta ? [`Agresor: $ compras/ventas (el volumen delta va ${Number.isFinite(volLagSec) ? `${Math.round(volLagSec / 60)} min` : "sin datos"} atrasado)`] : []),
            ...(!vol && layers.volumen_delta && layers.agresor && !NIGHT_IDS.includes(inst) ? ["Agresor: $ compras/ventas mientras carga el volumen delta"] : []),
          ];
          return list.length > 0 ? (
            <div style={{ fontSize: 12, color: "var(--amber-text)", border: "1px solid var(--amber)", borderRadius: 8, padding: "6px 10px" }}>
              🛟 Respaldo activo: {list.join(" · ")}
            </div>
          ) : null;
        })()}
        {!tick && <div style={{ fontSize: 12, color: "var(--muted)", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ width: 8, height: 8, borderRadius: 999, background: liveAgo != null && liveAgo <= 10 ? "var(--green)" : "var(--amber)" }} />
          Precio en vivo (tastytrade): {liveAgo == null ? "conectando…" : `hace ${liveAgo} s`} · cada {view.marketOpen ? "3" : "15"} s
          <span style={{ color: "var(--faint)" }}>· Niveles ({levelsSrc}): cada 15 s{isNightInst ? "" : ", GEX nuevo cada 5 min"}</span>
        </div>}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Tile label={labels.main} value={fmt(view.spot.spx)} sub={view.regime ? `GEX neto ${view.regime} (${fmtGex(view.netGex ?? 0)})` : "sin GEX"} color={view.regime === "negativo" ? "var(--red-soft)" : undefined} />
          {labels.etf && <Tile label={labels.etf} value={fmt(view.spot.spy)} sub={spyRatio != null ? `ratio ${spyRatio.toFixed(5)} × ${labels.main}` : "sin cotización"} />}
          {labels.future && <Tile label={view.esSymbol ?? labels.future} value={fmt(view.spot.es)} sub={esBasis != null ? `base ${esBasis >= 0 ? "+" : ""}${esBasis.toFixed(2)} pts vs ${labels.main}` : "sin cotización"} />}
          {/* Net GEX en su propia tarjeta (Carlos, 9-nov-2026). Positivo = dealers frenan; negativo = aceleran. */}
          <Tile
            label="Net GEX"
            value={view.netGex != null ? `${view.netGex >= 0 ? "+" : "−"}$${fmtGex(Math.abs(view.netGex)).replace(/(\d+\.\d)\d(B)$/, "$1$2")}` : "—"}
            color={view.netGex == null ? undefined : view.netGex >= 0 ? "var(--green)" : "var(--red-soft)"}
            sub={view.netGex == null ? "sin GEX" : view.netGex >= 0 ? "positivo: los dealers frenan el precio" : "negativo: los dealers aceleran el precio"}
          />
          <Tile
            label={labels.vol}
            value={view.vix ? `${fmt(view.vix.last)}${labels.vol === "VIX" ? "" : "%"}` : "—"}
            color={view.vix && labels.vol === "VIX" ? (view.vix.changePct > 0 ? "var(--red-soft)" : "var(--green)") : undefined}
            sub={view.vix && view.expectedMove
              ? labels.vol === "VIX"
                ? `${view.vix.changePct >= 0 ? "+" : ""}${view.vix.changePct.toFixed(2)}% · rango hoy ±${view.expectedMove.points.toFixed(1)} pts`
                : `de sus opciones · rango hoy ±${view.expectedMove.points.toFixed(1)} pts`
              : "sin cotización"}
            extra={view.vixMagnet != null && (
              <div style={{ fontSize: 12, marginTop: 4, color: KIND_COLOR.magneto, fontWeight: 600 }}>
                Magneto VIX {fmt(view.vixMagnet, 2)}
                {view.vix && (
                  <span style={{ color: "var(--faint)", fontWeight: 400 }}>
                    {" "}· {Math.abs(view.vixMagnet - view.vix.last).toFixed(2)} {view.vixMagnet >= view.vix.last ? "arriba" : "abajo"}
                  </span>
                )}
              </div>
            )}
          />
        </div>
        {view.resumen.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
            {view.resumen.map((s) => <li key={s}>{s}</li>)}
          </ul>
        )}
      </div>

      {/* Pre-mercado: rango probable del día y posiciones importantes (no en repetición ni de noche). */}
      {!tick && (inst === "SPX" || inst === "SPY" || inst === "NQ" || inst === "QQQ" || inst === "TSLA") && (
        <VisionFuturaPremarket inst={inst as "SPX" | "SPY" | "NQ" | "QQQ" | "TSLA"} livePrice={view.spot.spx} marketOpen={view.marketOpen} futLabel={labels.future}
          // Prueba 2 (Carlos, 2-dic 14:20: "solo quiero el pre-mercado rango… solo esto"): sin gráfica de la noche,
          // posiciones importantes, escenarios ni historial.
          soloRango={isP2 || (ladder === "prueba" && PRUEBA_DISENO_NUEVO)} />
      )}

      {/* Prueba 2 (Carlos, 2-dic: "no quiero esto"): sin "Niveles clave" ni "Dónde están los dealers". */}
      {!isP2 && !(ladder === "prueba" && PRUEBA_DISENO_NUEVO) && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 460px), 1fr))", gap: "var(--space-md)" }}>
        <div className="card" style={{ gap: 10 }}>
          <h4 style={{ margin: 0 }}>Niveles clave (GEX real de {levelsSrc})</h4>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr><th style={th}>Nivel</th><PriceHeads /><th style={th}>Dist.</th></tr>
              </thead>
              <tbody>
                {view.keyLevels.map((k: KeyLevel) => (
                  <tr key={`${k.label}-${k.spx}`} title={k.fuente}>
                    <td style={{ ...td, color: KIND_COLOR[k.kind], fontWeight: 600 }}>{k.label}</td>
                    <Triple l={k} />
                    <td style={{ ...td, color: "var(--muted)" }}>{k.distance >= 0 ? "+" : ""}{k.distance.toFixed(1)}</td>
                  </tr>
                ))}
                {view.expectedMove && (
                  <>
                    <tr title="Spot + VIX/√252">
                      <td style={{ ...td, color: "var(--muted)" }}>Rango {labels.vol} ↑</td>
                      <Triple l={view.expectedMove.high} />
                      <td style={{ ...td, color: "var(--muted)" }}>+{view.expectedMove.points.toFixed(1)}</td>
                    </tr>
                    <tr title="Spot − VIX/√252">
                      <td style={{ ...td, color: "var(--muted)" }}>Rango {labels.vol} ↓</td>
                      <Triple l={view.expectedMove.low} />
                      <td style={{ ...td, color: "var(--muted)" }}>−{view.expectedMove.points.toFixed(1)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 12, color: "var(--faint)" }}>Pasá el mouse por un nivel para ver de dónde sale.</div>
        </div>

        <div className="card" style={{ gap: 10 }}>
          <h4 style={{ margin: 0 }}>Dónde están los dealers (flujo de hoy)</h4>
          {view.dealerLevels.length === 0 ? (
            <div className="wheel-empty">Todavía no hay flujo suficiente en este vencimiento.</div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr><th style={th}>Lectura</th><PriceHeads /><th style={th}>Premium</th></tr>
                </thead>
                <tbody>
                  {view.dealerLevels.map((d) => (
                    <tr key={`${d.role}-${d.spx}`} title={d.texto}>
                      <td style={{ ...td, color: ROLE_LABEL[d.role].color, fontWeight: 600 }}>{ROLE_LABEL[d.role].text}</td>
                      <Triple l={d} />
                      <td style={td}>{fmtMoney(d.premium)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ fontSize: 12, color: "var(--faint)" }}>
            Cliente compra al ask → el dealer queda vendido; cliente vende al bid → el dealer queda comprado. Es una estimación con el flujo de hoy
            (el open interest viejo no dice de qué lado quedó cada quien).
          </div>
        </div>
      </div>}

      {/* Escalera a la izquierda + panel VIX · SPY · QQQ y Vigía tecnológico a la derecha (Carlos, 29-oct). */}
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div className="card" style={{ gap: 12, flex: "1 1 760px", minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <h4 style={{ margin: 0 }}>Escalera en vivo</h4>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div className="view-toggle">
            {SHOW_LONGSHORT && <button className={ladder === "longshort" ? "active" : ""} onClick={() => pickLadder("longshort")} title="Barras de posicionamiento: verde = apuestas arriba, morado = apuestas abajo">Long/Short</button>}
            <button className={ladder === "prueba3" ? "active" : ""} onClick={() => pickLadder("prueba3")} title="Visión Ballenas: solo el dinero grande y lo que queda en manos de los market makers. Escalera sin ruido: prima mínima, contratos mínimos, solo aperturas y sin spreads">Visión Ballenas</button>
            <button className={ladder === "prueba4" ? "active" : ""} onClick={() => pickLadder("prueba4")} title="Visión Pro: réplica de Sof.IA Agent. Imán + / Imán − = mayor / menor flujo neto de gamma a ±50 pts; muro de compras y ventas, long/short por delta, GEX por volumen y charm, con todo el volumen al ask/bid de tastytrade">Visión Pro</button>
          </div>
          {ladder === "prueba3" && (
            <div className="view-toggle" style={{ alignItems: "center" }}>
              <span style={{ fontSize: 12, color: "var(--muted)", padding: "0 6px" }} title="Prima mínima por operación">Mín:</span>
              {PRUEBA3_PREMIUMS.map((v) => (
                <button key={v} className={p3.minPremium === v ? "active" : ""} onClick={() => saveP3({ ...p3, minPremium: v })}>${v / 1000}K</button>
              ))}
              <span style={{ fontSize: 12, color: "var(--muted)", padding: "0 6px" }} title="Contratos mínimos por operación">Ctos:</span>
              {PRUEBA3_CONTRATOS.map((v) => (
                <button key={v} className={p3.minContratos === v ? "active" : ""} onClick={() => saveP3({ ...p3, minContratos: v })}>{v === 0 ? "Todos" : `≥${v}`}</button>
              ))}
              <button className={p3.soloAperturas ? "active" : ""} onClick={() => saveP3({ ...p3, soloAperturas: !p3.soloAperturas })} title="Solo operaciones que abren posición: tamaño > OI del contrato, o el volumen del día ya pasó el OI">Solo aperturas</button>
              <button className={p3.sinSpreads ? "active" : ""} onClick={() => saveP3({ ...p3, sinSpreads: !p3.sinSpreads })} title="Quita las patas de verticales e iron condors (se cancelan entre sí)">Sin spreads</button>
            </div>
          )}
          {ladder === "prueba3" && (() => {
            // Respaldo de /prueba3: con muy poco dinero grande (al abrir) la ruta bajó el umbral sola.
            const i = (prueba?.data as (PruebaResponse & { prueba3?: { respaldo?: boolean; usados?: Prueba3Filtros; conteo?: Prueba3Conteo } }) | undefined)?.prueba3;
            if (!i?.respaldo || !i.usados) return null;
            return (
              <div style={{ fontSize: 12, color: "#f5b942", padding: "4px 8px", border: "1px solid rgba(245,185,66,.4)", borderRadius: 6 }}>
                Respaldo: con ≥ ${p3.minPremium / 1000}K{p3.soloAperturas ? " y solo aperturas" : ""} casi no hay operaciones todavía → mostrando ≥ ${i.usados.minPremium / 1000}K{i.usados.soloAperturas ? " (solo aperturas)" : " con aperturas y cierres"} ({i.conteo?.quedan ?? 0} operaciones). Vuelve solo a tu filtro cuando entre más dinero grande.
              </div>
            );
          })()}
          {isPrueba && (
            <div className="view-toggle" style={{ alignItems: "center" }}>
              {/* Carlos, 20-nov: las barras siempre son del día; estos botones solo eligen la ventana del agresor (y del ▲). */}
              <span style={{ fontSize: 12, color: "var(--muted)", padding: "0 6px" }} title="Las barras de posicionamiento siempre son el acumulado del día">Agresor:</span>
              {PRUEBA_WINDOWS.filter((x) => x !== 1 || ladder !== "prueba").map((x) => (
                <button key={String(x)} className={pruebaWin === x ? "active" : ""} onClick={() => pickPruebaWin(x)} title={`Agresor de ${x === "1D" ? "todo el día" : `los últimos ${windowLabel(x)}`}. ▲ ENTRANDO / tenue = la barra creció o se cerró en ${x === "1D" ? "los últimos 15 min" : `los últimos ${windowLabel(x)}`}. Las barras siempre son el acumulado del día.`}>{x === "1D" ? "Día" : windowLabel(x)}</button>
              ))}
            </div>
          )}
          {isPrueba && (
            <div className="view-toggle">
              <button className={pruebaUnit === "contratos" ? "active" : ""} onClick={() => pickPruebaUnit("contratos")} title="Barras en contratos del agresor (como SofIA): las compras de puts lejanos pesan igual que cerca del precio">Contratos</button>
              <button className={pruebaUnit === "delta" ? "active" : ""} onClick={() => pickPruebaUnit("delta")} title="Barras en $ de delta (fórmula oficial): lo cercano al precio pesa más, lo muy OTM casi no se ve">Delta $</button>
            </div>
          )}
          {ladder === "neto" && (
            <div className="view-toggle">
              {NET_PERIODS.map((x) => (
                <button key={String(x)} className={netPeriod === x ? "active" : ""} onClick={() => pickNetPeriod(x)} title={x === "dia" ? "Todo lo acumulado desde la apertura" : `Solo lo que entró en los últimos ${x} min${x === 5 ? " (strikes con < 300 contratos nuevos no salen)" : ""}`}>{x === "dia" ? "Día" : `${x} min`}</button>
              ))}
            </div>
          )}
          {tick ? (
            <span style={{ fontSize: 12, color: "var(--muted)" }}>±{view.radius} pts (fijo en la repetición)</span>
          ) : <div className="view-toggle">
            {RADII.map((r) => (
              <button key={r} className={radius === r ? "active" : ""} onClick={() => pickRadius(r)}>±{windowFor(r)}</button>
            ))}
          </div>}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          {LAYERS.filter((l) => l.key !== "posicionamiento" && l.key !== "magneto" && l.key !== "agresor_neto" && (l.key === "zonas" ? ladder === "prueba2" || ladder === "prueba3" || ladder === "prueba4" : !isPrueba || (ladder === "prueba4" ? PRUEBA4_LAYERS : isP2 ? PRUEBA2_LAYERS : PRUEBA_LAYERS).has(l.key))).map((l) => {
            const on = layers[l.key];
            return (
              <button
                key={l.key}
                onClick={() => toggleLayer(l.key)}
                aria-pressed={on}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 999, fontSize: 12, cursor: "pointer",
                  border: `1px solid ${on ? l.color : "var(--border)"}`, background: on ? "var(--panel-2)" : "transparent",
                  color: on ? "var(--text)" : "var(--faint)",
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: 999, background: on ? l.color : "var(--border)" }} />
                {l.label}
              </button>
            );
          })}
          <button onClick={() => setAllLayers(true)} style={{ fontSize: 12, background: "none", border: "none", color: "var(--accent)", cursor: "pointer" }}>Todo</button>
          <button onClick={() => setAllLayers(false)} style={{ fontSize: 12, background: "none", border: "none", color: "var(--accent)", cursor: "pointer" }}>Nada</button>
          <button onClick={() => saveLayers(DEFAULT_LAYERS)} style={{ fontSize: 12, background: "none", border: "none", color: "var(--accent)", cursor: "pointer" }}>Restablecer</button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600, letterSpacing: 0.5 }}>ZOOM</span>
          {ZOOMS.map((z) => {
            const on = zoom === z.min;
            const label = z.min == null && isNightInst && !tick ? "Toda la noche" : z.label;
            return (
              <button
                key={z.label}
                onClick={() => pickZoom(z.min)}
                aria-pressed={on}
                style={{
                  padding: "4px 12px", borderRadius: 999, fontSize: 12, cursor: "pointer",
                  border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`,
                  background: on ? "var(--accent-dim)" : "transparent", color: on ? "var(--text)" : "var(--muted)", fontWeight: on ? 700 : 500,
                }}
              >
                {label}
              </button>
            );
          })}
          <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600, letterSpacing: 0.5, marginLeft: 14 }}>ALTURA</span>
          {([[false, "Normal"], [true, "Ajustada al precio"]] as const).map(([v, label]) => {
            const on = fitHeight === v;
            return (
              <button
                key={label}
                onClick={() => pickFit(v)}
                aria-pressed={on}
                title={v ? "Solo los strikes por donde anduvo el precio en el tiempo visible, con filas más altas" : "Todos los strikes del radio elegido"}
                style={{
                  padding: "4px 12px", borderRadius: 999, fontSize: 12, cursor: "pointer",
                  border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`,
                  background: on ? "var(--accent-dim)" : "transparent", color: on ? "var(--text)" : "var(--muted)", fontWeight: on ? 700 : 500,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
        {layers.agresor && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            {/* Interruptor del agresor junto al Δ volumen (Carlos, 16-nov: "ponlo a lado de volumen delta"). */}
            <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600, letterSpacing: 0.5 }}>AGRESOR</span>
            {([["Ask/Bid", false, "Derecha = todo lo llenado al ask · izquierda = todo lo llenado al bid (calls y puts juntas): quién tiene prisa"], ["Neto (SofIA)", true, "Neto por strike (calls compradas + puts vendidas − calls vendidas − puts compradas): la azul más grande = Imán +"]] as const).map(([label, net, tip]) => {
              const on = layers.agresor_neto === net;
              return (
                <button key={label} onClick={() => saveLayers({ ...layers, agresor_neto: net })} aria-pressed={on} title={tip}
                  style={{
                    padding: "4px 12px", borderRadius: 999, fontSize: 12, cursor: "pointer",
                    border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`,
                    background: on ? "var(--accent-dim)" : "transparent", color: on ? "var(--text)" : "var(--muted)", fontWeight: on ? 700 : 500,
                  }}>
                  {label}
                </button>
              );
            })}
            {layers.volumen_delta && !isNightInst && <>
            <span style={{ width: 1, height: 18, background: "var(--border)", margin: "0 6px" }} />
            <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600, letterSpacing: 0.5 }}>Δ VOLUMEN</span>
            {VOL_WINDOWS.map((w) => {
              const on = volWin === w.sec;
              return (
                <button key={w.label} onClick={() => pickVolWin(w.sec)} aria-pressed={on}
                  title={w.sec ? `Delta de los últimos ${w.label} cerrados (contratos reales al bid/ask)` : "Delta acumulado del día"}
                  style={{
                    padding: "4px 12px", borderRadius: 999, fontSize: 12, cursor: "pointer",
                    border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`,
                    background: on ? "var(--accent-dim)" : "transparent", color: on ? "var(--text)" : "var(--muted)", fontWeight: on ? 700 : 500,
                  }}>
                  {w.label}
                </button>
              );
            })}
            <span style={{ fontSize: 11, color: "var(--faint)" }}>
              {vol && vol.minutes.size === 0 ? "ni tastytrade ni MarketSnack están mandando el volumen de cada contrato ahora mismo — el panel derecho muestra el $ neto (compras − ventas) mientras tanto" : vol?.source === "marketsnack" ? "respaldo: volumen de cada contrato de MarketSnack en tramos de 5 min (tastytrade no responde) · Δ = (calls compradas − vendidas) − (puts compradas − vendidas) · ventanas menores a 5 min muestran el tramo en curso" : vol ? `panel derecho en contratos reales · ${layers.agresor_neto ? "Δ = (calls compradas − vendidas) − (puts compradas − vendidas)" : "contratos al ask → vs al bid ← (calls + puts)"} ·◆ naranja = volumen delta inusual en 1 min (se queda 3 min) · click en un strike = minuto a minuto` : "cargando el volumen de cada contrato (la primera vez tarda ~10 s)…"}
            </span>
            </>}
          </div>
        )}
        {changesToShow.length > 0 && (ladder !== "prueba" || SHOW_PRUEBA_TEXTO) && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", fontSize: 12 }}>
            <span style={{ color: "var(--muted)", fontWeight: 600 }}>Niveles que se movieron:</span>
            {changesToShow.slice(0, 6).map((c) => (
              <span key={`${c.at}-${c.label}`} style={{ padding: "2px 8px", borderRadius: 999, border: "1px solid var(--border)", background: "var(--panel-2)" }}>
                {new Date(c.at).toLocaleTimeString("es-MX", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false })}{" "}
                <b>{c.label}</b> {fmt(c.from, c.label.includes("VIX") ? 2 : 0)} → <b style={{ color: c.to > c.from ? "var(--green)" : "var(--red-soft)" }}>{fmt(c.to, c.label.includes("VIX") ? 2 : 0)}</b>
              </span>
            ))}
          </div>
        )}
        {layers.premarket && !isNightInst && <VisionFuturaPremarketZones report={pmReport} spot={view.spot.spx} date={pmDate} main={labels.main} />}
        {!tick && data.priceSeriesApprox && chartCandles.length === 0 && (
          <div style={{ fontSize: 12, color: "var(--amber-text)" }}>La línea de precio de hoy sale de {instrumentOf(inst).chartEtf ?? labels.etf} convertido a {labels.main} (MarketSnack no tiene la gráfica intradía del índice); el punto en vivo es el {labels.main} real.</div>
        )}
        {ladder === "prueba" && SHOW_PRUEBA_TEXTO && !PRUEBA_DISENO_NUEVO && (
          <VisionFuturaPruebaPanel
            data={prueba?.data ?? null}
            ladder={pruebaView && !pruebaView.chart.backup ? pruebaView.ladder : null}
            error={pruebaErr}
            loading={pruebaLoading}
            unavailable={pruebaUnavailable}
            receivedAt={prueba?.at ?? null}
            windowName={prueba ? windowLabel(prueba.data.window) : windowLabel(pruebaWin)}
          />
        )}
        {(isP2 || (ladder === "prueba" && PRUEBA_DISENO_NUEVO)) && view.rows.length > 0 ? (
          // Prueba 2 con el diseño de SofIA (Carlos, 2-dic: "así quiero que se vea Prueba 2"); Prueba con el
          // mismo diseño pero sus propios datos (pruebaSofia). En Prueba, el panel VIX · SPY · QQQ va pegado a
          // la derecha de la escalera, con su borde de arriba alineado al de la gráfica (Carlos, 2-dic:
          // "alinéame el VIX, SPY y QQQ con la gráfica del SPX, que siempre me salga de ese lado").
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 640px", minWidth: 0 }}>
          {/* Carlos, 13-dic: "en la repetición de Prueba 3 no me salen los imanes" → el día no tenía flujo guardado y
              la pantalla no lo decía (el aviso solo vivía en el panel de texto, oculto con el diseño nuevo). */}
          {ladder !== "prueba4" && pruebaErr && (
            <div style={{ fontSize: 13, color: "var(--amber-text)", margin: "0 0 8px" }}>
              {mode === "repeticion" ? `Sin imanes ni flujo en esta repetición: ${pruebaErr} Elige otro día en el selector (los que tienen flujo completo se guardan con la tarea diaria).` : `Flujo de Prueba: ${pruebaErr}`}
            </div>
          )}
          {ladder === "prueba4" && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", alignItems: "center", fontSize: 13, margin: "0 0 8px", color: "var(--muted)" }}>
              {p4Calc ? (<>
                <span><b style={{ color: "var(--text)" }}>{labels.main} · Posicionamiento</b></span>
                <span>Net GEX <b style={{ color: p4Calc.netGexBn < 0 ? "#f97066" : "#12b76a" }}>{p4Calc.netGexBn >= 0 ? "+" : ""}{p4Calc.netGexBn.toFixed(4)} Bn</b></span>
                <span>{p4Calc.netGex5 >= 0 ? "+" : ""}{p4Calc.netGex5.toFixed(4)} Bn en 5 min · {p4Calc.netGex15 >= 0 ? "+" : ""}{p4Calc.netGex15.toFixed(4)} Bn en 15 min</span>
                <span>Imán + <b style={{ color: "#7aa2ff" }}>{p4Calc.imanPos ? p4Calc.imanPos.strike.toLocaleString("en-US") : "—"}</b>{p4Calc.imanPos ? ` (${p4Calc.imanPos.gamma.toFixed(1)})` : ""}</span>
                <span>Imán − <b style={{ color: "#f97066" }}>{p4Calc.imanNeg ? p4Calc.imanNeg.strike.toLocaleString("en-US") : "—"}</b>{p4Calc.imanNeg ? ` (${p4Calc.imanNeg.gamma.toFixed(1)})` : ""}</span>
                <span>Charm: piso {p4Calc.charm.pisos.map((x) => x.strike.toLocaleString("en-US")).join(", ") || "—"} · techo {p4Calc.charm.techos.map((x) => x.strike.toLocaleString("en-US")).join(", ") || "—"}</span>
                <span style={{ fontSize: 12 }}>IV: {p4?.ivFuente === "marketsnack" ? "MarketSnack" : p4?.ivFuente === "guardada" ? "guardada" : "respaldo 15 %"} · volumen: {p4?.source === "marketsnack" ? "MarketSnack (5 min, respaldo)" : "tastytrade 1 min"}</span>
              </>) : (
                <span>{p4Err ? `Visión Pro: ${p4Err} · reintentando cada 15 s…` : "Visión Pro: cargando el volumen por minuto de toda la sesión…"}</span>
              )}
            </div>
          )}
          {zonasP2 && (
            <div style={{ fontSize: 12, margin: "0 0 6px", color: zonasP2.aviso ? "var(--amber-text)" : "var(--muted)" }}>
              {zonasP2.aviso ?? <>Zonas % = probabilidad de <b>tocar</b> el strike antes del vencimiento (no de cerrar ahí) desde el precio actual, ajustada por el flujo de 15 min · ✓ = ya se tocó hoy y el % es el de volver a tocarlo · σ {zonasP2.sigma?.toFixed(1)} pts ({zonasP2.fuenteSigma}) · {zonasP2.zonas.length} zonas de mayor interés · sin calibrar todavía. Pasa el mouse sobre el % para ver el detalle.</>}
            </div>
          )}
          <VisionFuturaSofiaView
            rows={(() => {
              const spot = view.spot.spx;
              const p4Gex = p4Calc ? new Map(p4Calc.perfil.map((o) => [o.strike, o.gex] as [number, number])) : null;
              const half = 75 * scale;
              const gexBy = new Map(view.rows.map((r) => [r.spx, r] as [number, VisionStrikeRow]));
              const hi = Math.ceil((spot + half) / gridStep) * gridStep;
              const lo = Math.floor((spot - half) / gridStep) * gridStep;
              const out: { strike: number; es: number | null; gex: number }[] = [];
              for (let k = hi; k >= lo - 1e-9; k = Math.round((k - gridStep) * 100) / 100) {
                const r = gexBy.get(k);
                const basis = view.conversion.esBasis;
                out.push({ strike: k, es: r?.es ?? (basis != null ? k + basis : null), gex: p4Gex ? p4Gex.get(k) ?? 0 : r?.netGex ?? 0 });
              }
              return out;
            })()}
            candles={chartCandles}
            spot={view.spot.spx}
            spotExtra={spotFut}
            futBasis={inst === "NQ" ? esBasis ?? null : null}
            toT={tick ? Math.floor(cursorSec / 60) * 60 : vol?.asOfT ?? Math.floor(Date.now() / 60_000) * 60}
            sessionOpen={vol?.sessionOpen ?? (chartCandles[0]?.time ?? Math.floor(Date.now() / 1000))}
            // Prueba 3 (Carlos, 9-dic: "si, haz eso"): Ventas/Compras y la etiqueta salen solo del dinero grande filtrado.
            minutes={ladder === "prueba4" ? null : ladder === "prueba3" ? p3Minutes : isP2 && vol && !isNightInst ? vol.minutes : null}
            aggMinutes={ladder === "prueba3" || ladder === "prueba4" ? null : isP2 ? deltaMinutes : null}
            magnets={ladder === "prueba4" ? (p4Calc && layers.imanes_sofia ? { now: p4Calc.imanes, history: p4Calc.historia } : null) : isP2 ? sofiaMagnets : gexMagnets ? { now: gexMagnets, history: [] } : null}
            override={ladder === "prueba4" ? p4Calc?.override ?? new Map() : pruebaSofia?.data ?? null}
            fmtAgg={ladder === "prueba" ? (v) => (v ? fmtPrueba(v, "delta").replace(/^[+−]/, "") : "0") : undefined}
            fmtCont={ladder === "prueba" ? (v) => fmtPrueba(v, prueba?.data.unit ?? pruebaUnit).replace(/^[+−]/, "") : undefined}
            vsLabel={ladder === "prueba" ? `▲▼ vs ${windowLabel(pruebaWin)} antes` : undefined}
            ariaLabel={ladder === "prueba" ? "Escalera Prueba estilo SofIA" : undefined}
            // Prueba 2 también (Carlos, 2-dic 14:20: "pondremos el Magneto del SPX amarillo y encima de la columna
            // del GEX el gamma total").
            magneto={ladder === "prueba" || isP2 ? magnetoStrike(view.keyLevels, view.rows.map((r) => r.spx)) : null}
            magnetoNivel={ladder === "prueba" || isP2 ? view.keyLevels.find((k) => k.kind === "magneto")?.spx ?? null : null}
            gammaTotal={ladder === "prueba4" ? p4Calc?.netGex ?? null : ladder === "prueba" || isP2 ? view.netGex ?? null : null}
            gexLado={ladder !== "prueba4" && isP2 && layers.iman_gex ? gexMagnets : null}
            nivelesEnCelda={isP2 || ladder === "prueba"}
            zonas={zonasP2?.zonas ?? null}
            // Prueba 2 (Carlos, 2-dic 13:57: "tenemos que mejorar los posicionamientos… 7,385, 7,380, 7,375,
            // 7,370 y 7,430 SofIA los tiene morados"): barras = flujo estricto de /prueba2 (contratos netos del
            // día). Contra SofIA 13:56 (15 strikes): estricto 10/15 vs volumen completo 7/15. Respaldo: volumen.
            barras={ladder !== "prueba4" && isP2 && prueba && prueba.data.cur.some((x) => x.net !== 0) ? new Map(prueba.data.cur.map((x) => [x.strike, x.net] as [number, number])) : null}
            // Contratos con el mismo flujo estricto (Carlos, 2-dic: "checa ventas, compras y contratos").
            contratosCaso={ladder !== "prueba4" && isP2 && prueba && prueba.data.cur.some((x) => x.net !== 0) ? new Map(prueba.data.cur.map((x) => [x.strike, x.buckets as unknown as Record<string, number>] as [number, Record<string, number>])) : null}
            capas={{
              precio: layers.precio,
              agresor: layers.agresor,
              imanes: isP2 ? layers.imanes_sofia : layers.iman_gex,
              poc: layers.poc,
              inusuales: layers.inusuales_ms && !isNightInst,
              volDelta: layers.volumen_delta,
            }}
            poc={layers.poc ? analyzePremarket(chartCandles.filter((c) => c.time < (tick ? cursorSec : Infinity))).poc : null}
            dots={layers.inusuales_ms ? unusualDots((tick ? replayUnusualMs : data.marketSnack?.unusual) ?? []) : []}
            spikes={layers.volumen_delta && vol && !isNightInst ? detectVolumeSpikes(vol.minutes, tick ? Math.floor(cursorSec / 60) * 60 : vol.asOfT, vol.sessionOpen) : []}
            footnote={ladder === "prueba4" ? PRUEBA4_NOTA : ladder === "prueba3" ? `Visión Ballenas · solo dinero grande (${p3Resumen}). Ventas / Compras = contratos netos de la sesión al ask − al bid (calls + puts), ▲▼ = contra hace 1 min. Barras, Contratos, Imán ± e Imán GEX × lado salen del mismo flujo filtrado.` : ladder === "prueba" ? `Mismos datos de Prueba con el diseño de SofIA. Ventas / Compras = agresor de Prueba en $ de prima (ventana ${windowLabel(pruebaWin)}; ▲▼ = contra la ventana anterior). Etiqueta = color de la barra + lado del agresor (verde+compras Compra call, verde+ventas Venta put, morada+compras Compra put, morada+ventas Venta call); Contratos = ese caso en el día. Barras = posicionamiento de Prueba acumulado del día (${(prueba?.data.unit ?? pruebaUnit) === "delta" ? "$ de delta" : "contratos"}). Imán + / Imán − = Imán GEX × lado; Piso / Techo = los clave de Prueba.` : undefined}
            ultimaHora={p4UltimaHora}
            empujeHora={p4UltimaHora ? p4Calc?.empujeHora ?? null : null}
            piso={ladder === "prueba4" ? (p4Calc?.charm.pisos[0] && (layers.charm || p4UltimaHora) ? { strike: p4Calc.charm.pisos[0].strike, score: Math.abs(p4Calc.charm.pisos[0].charm) } : null) : pruebaView?.ladder.pisos[0] ? { strike: pruebaView.ladder.pisos[0].strike, score: pruebaView.ladder.pisos[0].score } : null}
            techo={ladder === "prueba4" ? (p4Calc?.charm.techos[0] && (layers.charm || p4UltimaHora) ? { strike: p4Calc.charm.techos[0].strike, score: Math.abs(p4Calc.charm.techos[0].charm) } : null) : pruebaView?.ladder.techos[0] ? { strike: pruebaView.ladder.techos[0].strike, score: pruebaView.ladder.techos[0].score } : null}
            fallbackBars={pruebaView?.ladder.bars.map((b) => ({ strike: b.strike, net: b.net })) ?? []}
            esLabel={labels.future ?? "/ES"}
            mainLabel={labels.main}
          />
          </div>
          {(ladder === "prueba" || isP2) && (
            <VisionFuturaContextPanel
              // Alineado con la escalera: todo el día (9:30–16:00) y el mismo minuto que la escalera.
              zoomMinutes={null}
              replayDate={tick && replay ? replay.date : null}
              untilSec={tick ? cursorSec : vol ? vol.asOfT : null}
              hideTech
              compacto
              debajo={avisosCompras}
            />
          )}
          </div>
        ) : view.rows.length === 0 ? (
          <div className="wheel-empty">{levelsSrc} no devolvió contratos para {view.expiration}.</div>
        ) : (
          <VisionFuturaChart
            rows={pruebaView?.rows ?? view.rows}
            netGexTotal={view.netGex ?? null}
            spot={view.spot.spx}
            spotExtra={spotFut}
            priceSeries={view.priceSeries}
            candles={chartCandles}
            gridStep={gridStep}
            zoomMinutes={zoom}
            fitHeight={fitHeight}
            nightSession={isNightInst && !tick}
            history={view.history}
            keyLevels={view.keyLevels}
            dealerLevels={view.dealerLevels}
            expectedMove={view.expectedMove}
            conversion={view.conversion}
            layers={isPrueba
              // Vista Prueba: solo las capas de PRUEBA_LAYERS (con su interruptor); el resto apagado sin tocar lo guardado.
              ? { ...(Object.fromEntries(LAYERS.map((l) => [l.key, (ladder === "prueba4" ? PRUEBA4_LAYERS : isP2 ? PRUEBA2_LAYERS : PRUEBA_LAYERS).has(l.key) ? layers[l.key] : false])) as Record<LayerKey, boolean>), agresor_neto: layers.agresor_neto, ...(pruebaAggSource === "vol" ? { volumen_delta: true } : {}) }
              : { ...layers, posicionamiento: ladder === "longshort", historial_ls: ladder === "gamma" ? false : layers.historial_ls }}
            gexBars={ladder === "gamma"}
            netPos={netView ?? (pruebaBarSource === "usd" ? { period: "dia", bars: pruebaNetBars, stale: false } : null)}
            pruebaMode={isPrueba}
            prueba={pruebaView?.chart ?? null}
            prevAggressor={tick ? replayPrevAgg : prevAgg}
            unusual={tick ? replayUnusual : liveUnusual}
            vix={vixStrip}
            premium={tick ? null : data.marketSnack?.premium ?? null}
            unusualMs={tick ? replayUnusualMs : data.marketSnack?.unusual ?? null}
            unusualExits={tick ? replayUnusualExits : data.marketSnack?.unusualExits ?? null}
            positions={positionsView}
            flowMagnets={flowMagnets}
            sofiaMagnets={sofiaMagnets}
            cumMagnets={cumMagnets}
            gexMagnets={gexMagnets}
            volDelta={(() => {
              // Sin volumen por contrato (tastytrade no lo manda): el panel cae al $ neto compras − ventas.
              // Atrasado en vivo → null = el agresor usa el $ compras/ventas (respaldo, nunca vacío).
              // Vista Prueba: el agresor sale del mismo flujo trade por trade (regla del Paso 1), en $.
              // Si ese flujo está vacío o atrasado, el respaldo es el volumen por contrato, en la misma ventana.
              if (pruebaLiveOn) {
                if (pruebaAggSource !== "vol" || !vol) return null;
                return {
                  rows: volDeltaRows(vol.minutes, volToT, pruebaVolWin), minutes: vol.minutes, toT: volToT, spikes: [],
                  windowLabel: pruebaWin === "1D" || pruebaVolWin == null ? volSpan : `últ. ${pruebaVolWin / 60} min`,
                };
              }
              if (pruebaView) return null;
              if (!vol || vol.minutes.size === 0 || !layers.volumen_delta || (volStale && !tick)) return null;
              // Repetición: solo si es el mismo día que trae tastytrade; hasta el paso elegido.
              const volDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(vol.sessionOpen * 1000));
              if (tick && replay?.date !== volDate) return null;
              const res = vol.resolutionSec;
              if (res > 60) {
                // Respaldo MarketSnack (tramos de 5 min): ventana mínima = el tramo, incluido el que va en curso.
                const toT5 = (tick ? Math.floor(cursorSec / 60) * 60 : vol.asOfT) + 60;
                const win = volWin == null ? null : Math.max(volWin, res);
                const lbl = win == null ? "día" : win === res ? "tramo de 5 min (MarketSnack)" : `últ. ${VOL_WINDOWS.find((w) => w.sec === win)?.label ?? `${win / 60} min`} (MarketSnack)`;
                return { rows: volDeltaRows(vol.minutes, toT5, win), minutes: vol.minutes, windowLabel: lbl, toT: toT5, spikes: [] };
              }
              const toT = tick ? Math.floor(cursorSec / 60) * 60 : vol.asOfT;
              const label = VOL_WINDOWS.find((w) => w.sec === volWin)?.label ?? "1 min";
              return {
                rows: volDeltaRows(vol.minutes, toT, volWin), minutes: vol.minutes, windowLabel: volWin == null ? "día" : `últ. ${label}`, toT,
                spikes: detectVolumeSpikes(vol.minutes, toT, vol.sessionOpen),
              };
            })()}
            premarket={pmReport ? { low: pmReport.range.low, high: pmReport.range.high, extLow: pmReport.extended.low, extHigh: pmReport.extended.high } : null}
          />
        )}
        {(() => {
          // Solo hoy, entre semana, después de las 9:31 NY, y no en modo noche.
          const today = todayNy();
          const openSec = sessionOpenSec(today);
          const nowSec = Date.now() / 1000;
          const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
          const onToday = mode === "vivo" || replay?.date === today;
          if (isNightInst || wd === 0 || wd === 6 || nowSec < openSec + 60 || !onToday) return null;
          return (
            <VisionFuturaLiveTimeline
              openSec={openSec}
              nowSec={nowSec}
              cursorSec={mode === "vivo" ? null : pendingSec ?? (tick ? cursorSec : null)}
              loading={replayLoading}
              onPick={goBackTo}
              onLive={goLive}
            />
          );
        })()}
        {tick && replay && (
          <ReplayMiniControls
            replay={replay} idx={curMin} onIdx={setReplayMin} playing={playing} onPlaying={setPlaying} spotNow={view.spot.spx}
            speedMs={speedMs} onSpeed={setSpeedMs} speeds={REPLAY_SPEEDS}
          />
        )}
        {ladder === "prueba3" && (prueba?.data as (PruebaResponse & { prueba3?: { filtros: Prueba3Filtros; conteo: Prueba3Conteo; mm: PosicionMM[]; spot: number } }) | undefined)?.prueba3 && (
          <VisionFuturaMarketMakers info={(prueba!.data as PruebaResponse & { prueba3: { filtros: Prueba3Filtros; conteo: Prueba3Conteo; mm: PosicionMM[]; spot: number } }).prueba3} unit={pruebaUnit} />
        )}
        <VisionFuturaPositionLog positions={positionsView} />
        {/* Ruptura de piso simple (Carlos, 9-dic: "debajo de cambios de posicionamiento de hoy", solo Prueba y Prueba 2). */}
        {isPrueba && !tick && data?.pisoBreak && <VisionFuturaPisoBreak data={data.pisoBreak} />}
        <div style={{ fontSize: 12, color: "var(--faint)" }}>
          Posicionamiento (en medio de la gráfica, debajo de las velas): verde → se posicionan para arriba (compra de calls + venta de puts); morado ← para abajo (venta de calls + compra de puts).
          Agresor: ← lo vendido pegando al bid, compras → lo comprado pegando al ask; ▲▼ = cambio contra el refresco anterior.
          Cada barra de posicionamiento va partida: tono fuerte pegado al centro = CALLS (C), tono claro afuera = PUTS (P). Verde: C = calls compradas, P = puts vendidas. Morado: C = calls vendidas, P = puts compradas. Haz click en la fila de un strike (posicionamiento o agresor) para ver su detalle; otro click, Esc o click afuera la cierra.
          Posicionamiento: +$ en la orilla = cuánto creció ese lado desde el refresco anterior. Strike en amarillo = compra o venta inusual (salto grande de un refresco a otro; queda encendido 3 min).
        </div>
        <button onClick={() => setShowTable((v) => !v)} style={{ alignSelf: "flex-start", fontSize: 12, background: "none", border: "none", color: "var(--accent)", cursor: "pointer", padding: 0 }}>
          {showTable ? "Ocultar tabla detallada" : "Ver tabla detallada por strike"}
        </button>
        {showTable && view.rows.length > 0 && <Ladder rows={view.rows} spot={view.spot.spx} maxGex={maxGex} />}
      </div>
      {!((isP2 || (ladder === "prueba" && PRUEBA_DISENO_NUEVO)) && view.rows.length > 0) && (
        <VisionFuturaContextPanel
          zoomMinutes={zoom}
          replayDate={tick && replay ? replay.date : null}
          untilSec={tick ? cursorSec : null}
          debajo={avisosCompras}
        />
      )}
      </div>

      {/* Carlos 8-dic: en Prueba y Prueba 2 se ocultan Alertas con retest, Motor híbrido, Señal del dinero,
          Alertas y órdenes, Spreads, Lottos al cierre y Verticales amiga (código intacto; las demás vistas los conservan). */}
      {ladder !== "prueba" && !isP2 && (<>
      <VisionFuturaRetest
        day={retestDay}
        source={retestDay?.source ?? null}
        main={labels.main}
        night={isNightInst}
        replay={!!tick}
      />

      <VisionFuturaHybrid
        day={tick ? replayHybrid : view.hybrid ?? null}
        replayPrices={tick ? replayHybridPrices : null}
        nowMs={tick ? tickMs : Date.now()}
        conversion={view.conversion}
        instrument={inst}
        night={isNightInst}
      />

      <VisionFuturaMoney
        reading={tick ? tick.money ?? null : view.money?.reading ?? null}
        trades={tick ? replay?.moneyTrades ?? [] : view.money?.trades ?? []}
        replay={tick && replay ? { tickMs, spot: view.spot.spx, isLastTick: atReplayEnd, partial: replay.partial } : null}
        spot={view.spot.spx}
        marketOpen={view.marketOpen}
        night={isNightInst}
        main={labels.main}
        instrumentos={labels.etf || labels.future
          ? { largo: `calls de ${labels.main}${labels.etf ? `/${labels.etf}` : ""}${labels.future ? ` o comprar ${labels.future}` : ""}`, corto: `puts de ${labels.main}${labels.etf ? `/${labels.etf}` : ""}${labels.future ? ` o vender ${labels.future}` : ""}` }
          : { largo: `comprar ${labels.main} (acciones o calls)`, corto: `vender ${labels.main} (acciones o puts)` }}
        conv={(x) => ({ spy: spyRatio != null ? x * spyRatio : null, es: esBasis != null ? x + esBasis : null })}
        etfLabel={labels.etf}
        futLabel={labels.future}
        mult={inst === "NQ" ? { big: 20, bigLabel: "$ por 1 /NQ" } : inst === "SPX" || inst === "ESN" ? { big: 50, bigLabel: "$ por 1 /ES" } : { big: 100, bigLabel: "$ por 100 acciones" }}
      />

      <VisionFuturaAlerts alerts={alertsWithResults} watch={view.watch ?? []} marketOpen={view.marketOpen} />

      <VisionFuturaSpreads
        spreads={tick ? null : view.spreads}
        error={tick ? null : view.spreadsError}
        expiration={view.expiration}
        marketOpen={view.marketOpen}
        replay={!!tick}
        replayTrades={tick && replay?.spreadTrades ? {
          trades: replay.spreadTrades,
          tickMs,
          spot: view.spot.spx,
          isLastTick: atReplayEnd,
          partial: replay.partial,
          atClose: !!replay.expiration && replay.expiration !== replay.date,
        } : null}
      />

      {!isNightInst && (
        <VisionFuturaLottos
          live={tick ? null : view.lottos ?? null}
          marketOpen={view.marketOpen}
          replay={tick && replay ? {
            ideas: tick.lottos,
            trades: replay.lottoTrades ?? [],
            tickMs,
            spot: view.spot.spx,
            isLastTick: atReplayEnd,
            partial: replay.partial,
          } : null}
        />
      )}

      {isSpx && <VisionFuturaAmiga replayDate={tick && replay ? replay.date : null} replayTickMs={tick ? tickMs : null} />}
      </>)}
    </div>
    </FutureFirstContext.Provider>
    </VisionLabelsContext.Provider>
  );
}
