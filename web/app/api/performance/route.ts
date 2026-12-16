// GET  /api/performance — trades, límites y balances de la pestaña Performance.
// POST /api/performance — un cambio (AccionPerf): trade, borrarTrade, limite o balance.

import { randomUUID } from "crypto";
import { aplicarAccion, hoyNy, type AccionPerf } from "@/lib/performance";
import { actualizarPerformance, loadPerformance } from "@/lib/performanceStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_LEE = "No se pudo leer o guardar web/data/performance.json.";

export async function GET() {
  try {
    return Response.json({ store: await loadPerformance() });
  } catch {
    return Response.json({ error: NO_LEE }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let accion: AccionPerf;
  try {
    accion = await request.json();
  } catch {
    return Response.json({ error: "Body JSON inválido." }, { status: 400 });
  }
  let error: string | null = null;
  try {
    const store = await actualizarPerformance((s) => {
      const r = aplicarAccion(s, accion, hoyNy(), randomUUID);
      if (r.ok) return r.store;
      error = r.error;
      return null;
    });
    return error ? Response.json({ error }, { status: 400 }) : Response.json({ store });
  } catch {
    return Response.json({ error: NO_LEE }, { status: 500 });
  }
}
