"use client";

import { useEffect, useState } from "react";
import BrandMark from "@/app/components/BrandMark";
import NavTabs from "@/app/components/NavTabs";
import TickerLiveTab from "./TickerLiveTab";
import SpxVecinosTab from "./SpxVecinosTab";
import AgenteOdteTab from "./AgenteOdteTab";
import ContratosVecinos2Tab from "./ContratosVecinos2Tab";
import ContratosVecinos3Tab from "./ContratosVecinos3Tab";
import ContractSearchTab from "./ContractSearchTab";
import GrandesEmpresasTab from "./GrandesEmpresasTab";
import GrandesEmpresas2Tab from "./GrandesEmpresas2Tab";
import OdteStandaloneTab from "./OdteStandaloneTab";
import BtcTab from "./BtcTab";
import VisionFuturaTab from "./VisionFuturaTab";
import PerformanceTab from "./PerformanceTab";
import perf from "./Performance.module.css";
import { migrateLegacyKey } from "@/lib/legacyStorage";

const KEY_TAB = "visionary.pruebaDeFuego.tab";

type Tab = "TSLA" | "SPX" | "SPX_VECINOS" | "SPX_0DTE" | "VECINOS_2" | "VECINOS_3" | "buscar" | "GRANDES" | "ODTE_STANDALONE" | "GRANDES_2" | "BTC" | "VISION_FUTURA" | "PERFORMANCE";

// TSLA/SPX/SPX_VECINOS/SPX_0DTE/VECINOS_2/VECINOS_3: pedido explícito de Carlos (ago 2026) —
// sacadas de la navegación visible, NO borradas. El componente, la ruta y el
// `case` de render siguen intactos más abajo a propósito, por si hace falta
// traerlas de vuelta: para eso alcanza con volver a agregar el `<button>`
// correspondiente al array de abajo.
// 0DTE, Grandes empresas y Grandes empresas 2.0: igual, sacadas de la navegación (Carlos, 13-dic: "consume
// espacio y no la utilizo... solo déjame búsqueda de contratos, BTC y VisionFutura"). Siguen intactas abajo.
const VISIBLE_TABS: Tab[] = ["buscar", "BTC", "VISION_FUTURA", "PERFORMANCE"];
const DEFAULT_TAB: Tab = "VISION_FUTURA";

export default function PruebaDeFuegoPage() {
  const [tab, setTab] = useState<Tab>(DEFAULT_TAB);

  useEffect(() => {
    migrateLegacyKey("tito.pruebaDeFuego.tab", KEY_TAB);
    // Link con ?vf=SPY (VisionFutura con su instrumento): esa pestaña del navegador abre VisionFutura,
    // sin importar lo que se eligió en otra pestaña (Carlos, 10-nov: SPX y SPY a la vez).
    const params = new URLSearchParams(window.location.search);
    // Performance se abre en su propia pestaña del navegador (Carlos, 17-dic) con ?tab=performance.
    if (params.get("tab") === "performance") {
      setTab("PERFORMANCE");
      return;
    }
    if (params.get("vf")) {
      setTab("VISION_FUTURA");
      return;
    }
    const saved = window.localStorage.getItem(KEY_TAB);
    // PERFORMANCE no se restaura: vive en su propia pestaña del navegador.
    if (VISIBLE_TABS.includes(saved as Tab) && saved !== "PERFORMANCE") {
      setTab(saved as Tab);
    }
  }, []);

  const pickTab = (t: Tab) => {
    // Performance: se abre en otra pestaña del navegador; esta se queda donde estaba.
    if (t === "PERFORMANCE") {
      if (tab !== "PERFORMANCE") window.open("/prueba-de-fuego?tab=performance", "_blank");
      return;
    }
    setTab(t);
    window.localStorage.setItem(KEY_TAB, t);
    // Si esta pestaña era la de Performance, se quita ?tab= para no volver ahí al recargar.
    {
      const u = new URL(window.location.href);
      if (u.searchParams.has("tab")) { u.searchParams.delete("tab"); window.history.replaceState(null, "", u); }
    }
    // Al salir de VisionFutura se quita ?vf= del link (si no, al recargar volvería a VisionFutura).
    if (t !== "VISION_FUTURA") {
      const u = new URL(window.location.href);
      if (u.searchParams.has("vf") || u.searchParams.has("vista")) { u.searchParams.delete("vf"); u.searchParams.delete("vista"); window.history.replaceState(null, "", u); }
    }
  };

  return (
    <main className="ideas-page">
      <div className="hb">
        <BrandMark subtitle="🔥 Prueba de Fuego · day-trading en vivo" />
        <NavTabs />
      </div>

      <div className="ideas-body" style={tab === "VISION_FUTURA" ? { maxWidth: "none" } : undefined}>
        <div className="view-toggle-row">
          <div className={`view-toggle ${perf.pestanas}`}>
            <button className={tab === "buscar" ? "active" : ""} onClick={() => pickTab("buscar")}>
              Búsqueda de contratos
            </button>
            <button className={tab === "BTC" ? "active" : ""} onClick={() => pickTab("BTC")}>
              BTC
            </button>
            <button className={tab === "VISION_FUTURA" ? "active" : ""} onClick={() => pickTab("VISION_FUTURA")}>
              VisionFutura
            </button>
            <button className={tab === "PERFORMANCE" ? "active" : ""} onClick={() => pickTab("PERFORMANCE")}>
              Performance
            </button>
          </div>
        </div>

        {tab === "TSLA" && <SpxVecinosTab ticker="TSLA" />}
        {tab === "SPX" && <TickerLiveTab ticker="SPX" />}
        {tab === "SPX_VECINOS" && <SpxVecinosTab ticker="SPX" />}
        {tab === "SPX_0DTE" && <AgenteOdteTab />}
        {tab === "ODTE_STANDALONE" && <OdteStandaloneTab />}
        {tab === "VECINOS_2" && <ContratosVecinos2Tab />}
        {tab === "VECINOS_3" && <ContratosVecinos3Tab />}
        {tab === "buscar" && <ContractSearchTab />}
        {tab === "GRANDES" && <GrandesEmpresasTab />}
        {tab === "GRANDES_2" && <GrandesEmpresas2Tab />}
        {tab === "BTC" && <BtcTab />}
        {tab === "VISION_FUTURA" && <VisionFuturaTab />}
        {tab === "PERFORMANCE" && <PerformanceTab />}
      </div>
    </main>
  );
}
