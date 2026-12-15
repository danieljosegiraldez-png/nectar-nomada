/**
 * Los dos mapas de clave de error que la ficha del lote usa para los errores de la receta con pasos que llegan por
 * `?error=<clave>` — Parte 2a, tarea 13 (2026-10-03).
 *
 * **Por qué existen.** Terminar un secado se hace desde un formulario de servidor de `app/lots/[id]/page.tsx` (su texto está fijado por
 * `tests/traceability/cierreDeSecadoUI.test.ts`), y una acción de formulario sin estado sólo puede devolver lo que cabe en una URL.
 * Ya redirigía con el código de una `BandejaError`; esto añade el de los errores del proceso y de la receta que la 2a le puede lanzar
 * (las lecturas de cierre, tarea 11).
 *
 * **Y por qué la ficha NO pinta lo que venga en la URL.** Un parámetro lo escribe cualquiera: `claveValidaDeLaFicha` sólo deja pasar
 * una clave que corresponde a un código de las listas con texto propio (`CODIGOS_DE_PROCESO_TRADUCIDOS` y
 * `CODIGOS_DE_RECETA_TRADUCIDOS`), y la ficha traduce esa clave. Un código inventado, o de otra familia, no pinta nada.
 *
 * Vive en `lib/` y es puro, como `claveDeErrorDeProceso`: la acción es `"use server"` y no se puede importar para probarla.
 */
import { CODIGOS_DE_PROCESO_TRADUCIDOS, claveDeErrorDeProceso } from "../traceability/errorDeProceso";
import { CODIGOS_DE_RECETA_TRADUCIDOS, claveDeErrorDeReceta } from "./errorDeReceta";

/** La clave de `Traceability` del texto de un error del proceso o de la receta, o `null` si ese error no tiene texto propio. */
export function claveDeErrorParaLaFicha(error: unknown): string | null {
  return claveDeErrorDeProceso(error) ?? claveDeErrorDeReceta(error);
}

/** La clave que vino en `?error=`, si es la de un código con texto propio; si no, `null`. */
export function claveValidaDeLaFicha(valor: string | null | undefined): string | null {
  const m = /^error_(proceso|receta)_(.+)$/.exec(valor ?? "");
  if (m === null) return null;
  const codigos: readonly string[] = m[1] === "proceso" ? CODIGOS_DE_PROCESO_TRADUCIDOS : CODIGOS_DE_RECETA_TRADUCIDOS;
  return codigos.includes(m[2]!) ? m[0] : null;
}
