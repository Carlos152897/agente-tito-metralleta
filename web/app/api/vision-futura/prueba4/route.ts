// GET /api/vision-futura/prueba4?inst=SPX&exp=YYYY-MM-DD&spot=7035[&date=YYYY-MM-DD]
// Vista "Prueba 4" (réplica de Sof.IA Agent, ver lib/visionFuturaPrueba4.ts). Devuelve lo crudo para que el
// navegador corte en el minuto que quiera (en vivo o con el cursor de la repetición):
//  · minutos por strike: volumen al ask / al bid de cada call y put (velas de 1 min de tastytrade; respaldo
//    MarketSnack en tramos de 5 min) de TODA la sesión;
//  · IV por strike (cadena de MarketSnack del vencimiento, caché 5 min; respaldo: la última guardada).
// Cada respuesta en vivo se graba en data/vision-futura/prueba4/{inst}-{fecha}.json (máx. 1 vez por minuto):
// con eso la repetición de días pasados funciona (solo de los días en que Prueba 4 estuvo abierta).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { instrumentOf, pruebaSupported } from "@/lib/visionFuturaInstruments";
import { loadVolumeDelta } from "@/lib/visionFuturaVolumeDeltaData";
import { fetchOptionChainExtended } from "@/lib/marketsnack";
import type { Prueba4Response } from "@/lib/visionFuturaPrueba4";
import { armarDiaPrueba4Ms, guardarDiaPrueba4, leerDiaPrueba4, precioDeRepeticion } from "@/lib/visionFuturaPrueba4Data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DIR = join(process.cwd(), "data", "vision-futura", "prueba4");


const ivCache = new Map<string, { at: number; iv: Record<string, [number | null, number | null]> }>();
const IV_TTL = 5 * 60_000;
/** Si MarketSnack no contesta la cadena en este tiempo, se usa la IV anterior o la guardada. */
const IV_WAIT_MS = 12_000;
async function ivDe(msTicker: string, exp: string): Promise<Record<string, [number | null, number | null]> | null> {
  const key = `${msTicker}|${exp}`;
  const c = ivCache.get(key);
  if (c && Date.now() - c.at < IV_TTL) return c.iv;
  const chain = await Promise.race([
    fetchOptionChainExtended(msTicker, exp).catch(() => []),
    new Promise<never[]>((r) => setTimeout(() => r([]), IV_WAIT_MS)),
  ]);
  if (!chain.length) return c?.iv ?? null;
  const iv: Record<string, [number | null, number | null]> = {};
  for (const k of chain) {
    const v = k.implied_volatility != null && k.implied_volatility > 0 ? k.implied_volatility : null;
    const row = iv[String(k.strike)] ?? [null, null];
    if (k.type === "call") row[0] = v; else row[1] = v;
    iv[String(k.strike)] = row;
  }
  ivCache.set(key, { at: Date.now(), iv });
  return iv;
}

const fileOf = (inst: string, fecha: string) => join(DIR, `${inst}-${fecha}.json`);
function leer(inst: string, fecha: string): Prueba4Response | null {
  try {
    const f = fileOf(inst, fecha);
    return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Prueba4Response) : null;
  } catch { return null; }
}
const ultimaGrabacion = new Map<string, number>();
function grabar(r: Prueba4Response): boolean {
  const key = `${r.inst}|${r.fecha}`;
  if (Date.now() - (ultimaGrabacion.get(key) ?? 0) < 60_000) return false;
  try {
    mkdirSync(DIR, { recursive: true });
    // Junta con lo ya grabado: un strike que hoy salió del radio conserva su historia.
    const old = leer(r.inst, r.fecha);
    const strikes = { ...(old?.expiration === r.expiration ? old.strikes : {}), ...r.strikes };
    const iv = { ...(old?.expiration === r.expiration ? old.iv : {}), ...r.iv };
    writeFileSync(fileOf(r.inst, r.fecha), JSON.stringify({ ...r, strikes, iv, grabado: true }));
    ultimaGrabacion.set(key, Date.now());
    return true;
  } catch { return false; }
}

const fechaNy = (sec: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(sec * 1000));

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const inst = (q.get("inst") ?? "SPX").toUpperCase();
  if (!pruebaSupported(inst)) return NextResponse.json({ error: "Visión Pro no está disponible en modo noche." }, { status: 400 });
  const date = q.get("date");
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const saved = leerDiaPrueba4(inst, date);
    // Una grabación en vivo que se cortó a media sesión se completa con MarketSnack si todavía lo tiene.
    const rep = precioDeRepeticion(inst, date);
    // Mismo vencimiento que la repetición (una grabación de otro vencimiento no sirve).
    const mismoVenc = !saved || !rep || saved.expiration === rep.exp;
    const completa = saved && mismoVenc && (saved.ivSerie || saved.asOfT >= saved.sessionOpen + 385 * 60);
    if (saved && completa) return NextResponse.json(saved);
    if (rep) {
      try {
        const armado = await armarDiaPrueba4Ms(inst, date, rep.exp, rep.serie, rep.paso);
        guardarDiaPrueba4(armado);
        return NextResponse.json(armado);
      } catch (e) {
        if (saved && mismoVenc) return NextResponse.json(saved);
        return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 404 });
      }
    }
    if (saved) return NextResponse.json(saved);
    return NextResponse.json({ error: `No hay datos de Prueba 4 del ${date}: ni grabación ni repetición guardada para armarla.` }, { status: 404 });
  }
  const exp = q.get("exp") ?? "";
  const spot = Number(q.get("spot"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exp) || !(spot > 0)) return NextResponse.json({ error: "Faltan exp o spot." }, { status: 400 });
  const cfg = instrumentOf(inst);
  // Radio: lo que cabe en "Todos" de Sofía sin pedir cientos de contratos (SPX ±100 pts; resto ±8 %).
  // NQ (NDX, 13-dic): ±1.5 % (~400 pts) — con ±8 % eran miles de contratos (NDX + QQQ) y DXLink se ahoga.
  const radius = inst === "SPX" ? 100 : inst === "NQ" ? spot * 0.015 : Math.max(5, spot * 0.08);
  try {
    const [vol, ivNuevo] = await Promise.all([
      loadVolumeDelta(inst, exp, spot, radius, null),
      ivDe(cfg.msTicker, exp).catch(() => null),
    ]);
    const fecha = fechaNy(vol.sessionOpen);
    // Sin volumen de ninguna fuente (31-dic): una respuesta vacía borraba la escalera. Se da lo último grabado
    // de hoy; si no hay, un error, y la pantalla conserva lo que tenía y reintenta.
    if (Object.keys(vol.strikes).length === 0) {
      const ultima = leer(inst, fecha);
      if (ultima?.expiration === exp && Object.keys(ultima.strikes).length > 0) return NextResponse.json(ultima);
      return NextResponse.json({ error: "tastytrade y MarketSnack no dieron volumen todavía" }, { status: 503 });
    }
    const guardada = ivNuevo ? null : leer(inst, fecha);
    const iv = ivNuevo ?? (guardada?.expiration === exp ? guardada.iv : null) ?? {};
    const r: Prueba4Response = {
      inst, expiration: exp, fecha, sessionOpen: vol.sessionOpen, asOfT: vol.asOfT, strikes: vol.strikes, iv,
      source: vol.source, resolutionSec: vol.resolutionSec,
      ivFuente: ivNuevo ? "marketsnack" : Object.keys(iv).length ? "guardada" : "ninguna",
      grabado: false,
    };
    // Solo se graba la sesión de su propio vencimiento (SPX: el 0DTE del día; otros: un vencimiento que aún no
    // pasó). Con el mercado cerrado la pestaña pide el vencimiento siguiente sobre la sesión anterior: eso no se graba.
    const propio = cfg.dailyExpirations ? exp === fecha : exp >= fecha;
    r.grabado = propio ? grabar(r) : false;
    return NextResponse.json(r);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
