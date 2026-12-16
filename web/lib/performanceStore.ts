// Persistencia de Performance: web/data/performance.json (gitignored). En disco y no en localStorage para que
// el teléfono y la computadora vean lo mismo. Solo servidor; la lógica pura vive en lib/performance.ts.

import { promises as fs } from "fs";
import path from "path";
import { storeVacio, type PerformanceStore } from "./performance";

const DATA_DIR = path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "performance.json");

export async function loadPerformance(): Promise<PerformanceStore> {
  let raw: string;
  try {
    raw = await fs.readFile(FILE, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return storeVacio(); // primera vez
    throw e;
  }
  // Un archivo dañado da error en vez de tratarse como vacío: si no, el siguiente guardado borraría el historial.
  const p = JSON.parse(raw) as PerformanceStore;
  if (!Array.isArray(p.trades) || !p.limites || !p.balances) throw new Error("performance.json no tiene el formato esperado.");
  return p;
}

let cola: Promise<unknown> = Promise.resolve();

/** Lee, cambia y guarda en fila (dos guardados a la vez no se pisan). `cambiar` devuelve null para no guardar. */
export function actualizarPerformance(cambiar: (s: PerformanceStore) => PerformanceStore | null): Promise<PerformanceStore> {
  const tarea = cola.then(async () => {
    const actual = await loadPerformance();
    const nuevo = cambiar(actual);
    if (!nuevo) return actual;
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(`${FILE}.tmp`, JSON.stringify(nuevo, null, 2), "utf8");
    await fs.rename(`${FILE}.tmp`, FILE);
    return nuevo;
  });
  cola = tarea.catch(() => null);
  return tarea;
}
