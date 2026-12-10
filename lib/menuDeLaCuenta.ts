/**
 * El menú principal de una cuenta, con lo que la base tiene que contestar — lo que `buildNavigation` (`./navigation`, pura) no puede.
 *
 * **Por qué existe (Daniel, 2026-12-10).** La entrada «Recetas» es de quien puede escribir recetas, y eso no lo dice una clave: lo dice
 * `puedeCrearRecetaEnAlguna` (`lib/traceability/processTargets.ts`), el MISMO predicado con el que `/recipes` pinta «Nueva receta».
 * Se usa ése y no una copia de la regla, para que el menú no pueda ofrecer lo que la pantalla niega.
 *
 * **Y es caro, así que se pregunta sólo a quien puede contestar que sí.** Medido el 2026-12-10 sobre la base sembrada de CI (2
 * organizaciones con lotes, 10 ubicaciones), en consultas SQL por llamada: el predicado cuesta **94** para un visor o un operario (y
 * contesta que no), **89** para un Coffee Process Manager de finca y **7** para uno de plataforma; la resolución de claves que la cabecera
 * ya pagaba cuesta **7**. Crece con las organizaciones y las ubicaciones, y la cabecera se pinta en cada página. Sin la clave
 * `lot:approve_exception` en ninguna asignación el predicado es falso seguro —`CLAVE_DE_AUTORIA_DE_RECETAS` dice por qué—, así que a esa
 * cuenta no se le pregunta y no paga nada de más. A quien la tiene se le pregunta el predicado entero: la clave nunca decide sola, y la
 * prueba de paridad (`tests/recetas/entradaDelMenu.test.ts`) lleva a quien la tiene y no puede escribir en ninguna parte.
 */
import { buildNavigation, CLAVE_DE_AUTORIA_DE_RECETAS, type NavEntry } from "./navigation";
import { permissionKeysAnywhere } from "./rbac/service";
import { puedeCrearRecetaEnAlguna } from "./traceability/processTargets";

export async function menuDeLaCuenta(userAccountId: string): Promise<NavEntry[]> {
  const granted = await permissionKeysAnywhere(userAccountId);
  const escribeRecetas = granted.has(CLAVE_DE_AUTORIA_DE_RECETAS) && (await puedeCrearRecetaEnAlguna(userAccountId));
  return buildNavigation(granted, escribeRecetas);
}
