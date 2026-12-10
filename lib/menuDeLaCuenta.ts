/**
 * El menú principal de una cuenta, con lo que la base tiene que contestar — lo que `buildNavigation` (`./navigation`, pura) no puede.
 *
 * **Por qué existe (Daniel, 2026-12-10).** La entrada «Recetas» es de quien puede escribir recetas, y eso no lo dice una clave: lo dice
 * `escribeRecetasEnAlguna` (`lib/traceability/processTargets.ts`), que pregunta la regla real de autoría (`puedeAutoriaDeReceta`) en las
 * organizaciones donde esa cuenta puede tenerla. Se usa la regla y no una copia, para que el menú no pueda ofrecer lo que la pantalla niega.
 *
 * **Y la cabecera se pinta en cada página, así que lo que cuesta se mide.** Con el log de Prisma, en consultas SQL por página
 * (2026-12-10): la resolución de claves cuesta **7**, y es lo único que paga quien no lleva la clave `lot:approve_exception` en ninguna
 * asignación —sin ella el sí es imposible, `CLAVE_DE_AUTORIA_DE_RECETAS` dice por qué—, como el visor o el operario. Quien la lleva paga
 * además `escribeRecetasEnAlguna`, cuyo coste depende de SUS asignaciones y no de cuántas organizaciones haya en la plataforma: hasta este
 * cambio el Coffee Process Manager de una finca pagaba 130 con 3 organizaciones con lotes y 364 con 12. Las cifras de hoy y la prueba que
 * fija que no crecen están en `tests/recetas/entradaDelMenu.test.ts`.
 */
import { buildNavigation, type NavEntry } from "./navigation";
import { permissionKeysAnywhere } from "./rbac/service";
import { CLAVE_DE_AUTORIA_DE_RECETAS } from "./recetas/claveDeAutoria";
import { escribeRecetasEnAlguna } from "./traceability/processTargets";

export async function menuDeLaCuenta(userAccountId: string): Promise<NavEntry[]> {
  const granted = await permissionKeysAnywhere(userAccountId);
  const escribeRecetas = granted.has(CLAVE_DE_AUTORIA_DE_RECETAS) && (await escribeRecetasEnAlguna(userAccountId));
  return buildNavigation(granted, escribeRecetas);
}
