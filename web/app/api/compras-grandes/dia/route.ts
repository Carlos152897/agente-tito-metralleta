// GET /api/compras-grandes/dia?date=2026-12-29 — compras direccionales grandes de un día entero, para los avisos en
// la repetición de VisionFutura. Lectura y guardado en lib/comprasGrandesDia.ts.

import { comprasDelDia } from "@/lib/comprasGrandesDia";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const date = new URL(req.url).searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Response.json({ error: "Fecha inválida" }, { status: 400 });
  try {
    return Response.json(await comprasDelDia(date));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
