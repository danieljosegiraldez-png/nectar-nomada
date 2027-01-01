import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/db";

/**
 * Un cliente que, a una lectura que NO pide orden, le contesta en el orden contrario al que la pantalla necesita: los pasos por `seq`
 * descendente y las intervenciones por `id` descendente. A la que sí lo pide no la toca. Sigue siendo la base de verdad: lo único que
 * cambia es que el orden que nadie pidió deja de elegirlo el planificador.
 *
 * **Para qué.** Una prueba de «salen por seq» sólo vale si la base, sin `orderBy`, los devolvería en otro orden. Y eso no se consigue dando
 * de alta las filas al revés: sin `ORDER BY` el orden lo decide el plan. Medido el 2026-12-31 sobre `process_recipe_step`, con los pasos
 * dados de alta 4, 3, 2, 1: con la tabla sin analizar salen 4, 3, 2, 1; con ~400 versiones y un `ANALYZE` —que el autovacuum puede lanzar a
 * mitad del carril— salen 1, 2, 3, 4, por el índice (recipe_version_id, seq). Ahí un control que espera el orden físico cae sin que nadie
 * haya roto nada, y una prueba sin ese control pasa con el `orderBy` quitado. Mirar el `ctid` tampoco lo arregla: dice dónde está la fila y no
 * cómo se leyó, y tras un `VACUUM` una fila nueva puede caer en una página anterior (1 de 300 versiones).
 *
 * `leidas` cuenta las lecturas que pasaron por aquí. Quien lo use afirma que el módulo leyó por este cliente: si un día lee los pasos por una
 * relación anidada o por SQL crudo, esto no lo ve, y la prueba tiene que decirlo en vez de pasar sin medir nada.
 */
export function baseQueContestaAlReves() {
  const leidas = { pasos: 0, intervenciones: 0 };
  const cliente = prisma.$extends({
    query: {
      processRecipeStep: {
        findMany({ args, query }) {
          leidas.pasos++;
          return query(args.orderBy === undefined ? { ...args, orderBy: { seq: "desc" } } : args);
        },
      },
      lotProcessIntervention: {
        findMany({ args, query }) {
          leidas.intervenciones++;
          return query(args.orderBy === undefined ? { ...args, orderBy: { id: "desc" } } : args);
        },
      },
    },
  });
  // El tipo de un cliente extendido no es asignable a `TransactionClient`, aunque en ejecución tiene los mismos modelos y métodos.
  return { cliente: cliente as unknown as Prisma.TransactionClient, leidas };
}
