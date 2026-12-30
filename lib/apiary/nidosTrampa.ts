/**
 * Qué caja es un **nido trampa**, y el filtro que la deja fuera de las cuentas (ADR-202).
 *
 * Un nido trampa es el recipiente que se cuelga para que un enjambre lo ocupe. **No es la trampa de
 * broca** (`TrapRule`, `trap_check`). Es una fila de `Hive`, y el código daba por hecho que toda caja es
 * una colmena: cuatro trampas vacías harían decir a la aplicación «0 colonias de 4 cajas». Daniel,
 * 2026-12-26: una colonia que vive en la trampa **no cuenta** hasta pasar a su caja definitiva.
 *
 * **El criterio: si la pantalla imprime un NÚMERO de cajas o de colonias, filtra. Si imprime una fila
 * por caja, con su número, no.** `tests/arquitectura/nidos-trampa-en-cada-lectura.test.ts` descubre las
 * lecturas y exige que cada una filtre o diga por qué no.
 *
 * Puro, sin `prisma` detrás: lo usan también formularios de cliente.
 */
import type { HiveSystem, Prisma } from "../../generated/prisma/client";
import { diaDelSitio } from "./sitioDeLaCaja";

/** Lo que un nido trampa no admite. El mensaje es un código; la frase la pone la acción. */
export class NidoTrampaInvalido extends Error {}

export function esNidoTrampa(caja: { system: HiveSystem | null }): boolean {
  return caja.system === "nido_trampa";
}

/**
 * El `where` de `Hive` que deja sólo las colmenas. Para `HivePlacement` y `Colony` va en `hive:`.
 *
 * - `{ not: "nido_trampa" }` a secas descarta las filas con `null`, o sea **todas las cajas de hoy**: en
 *   SQL, `null <> 'x'` no es verdadero.
 * - Va envuelto en `AND` porque un `OR` de primer nivel, mezclado con `...`, pisaría el `OR` que ya tenga
 *   la consulta (`vitalesDelSitio.ts` tiene uno).
 */
export const SOLO_COLMENAS = {
  AND: [{ OR: [{ system: null }, { system: { not: "nido_trampa" } }] }],
} satisfies Prisma.HiveWhereInput;

/**
 * Un día futuro no es una observación. «Hoy» es el del SITIO, con el respaldo de la casa si no declara
 * zona: desde las siete de la noche en Panamá, en UTC ya es mañana.
 */
export function exigeDiaNoFuturo(dia: Date, zona: string | null | undefined, ahora: Date): void {
  if (dia > diaDelSitio(ahora, zona)) throw new NidoTrampaInvalido("fecha_futura");
}
