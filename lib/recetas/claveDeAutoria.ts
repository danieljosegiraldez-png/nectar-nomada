/**
 * La clave sin la cual nadie escribe recetas: `exigeAutoriaDeReceta` (`./autoria`) sólo dice que sí con un `can()` de
 * `lot:approve_exception`, y `can()` exige esa clave exacta en alguna asignación activa (`lib/rbac/resolve.ts`). Por eso tenerla es
 * condición NECESARIA del sí del servidor —nunca suficiente— y sirve para no preguntarlo.
 *
 * **Vive en el dominio de recetas y no en el menú (ronda 2 de la revisión de la entrada «Recetas», 2026-12-10).** La usan
 * `escribeRecetasEnAlguna` (`lib/traceability/processTargets.ts`), `lib/menuDeLaCuenta.ts` y la entrada «Recetas» de `lib/navigation.ts`.
 * Mientras se definía en `lib/navigation.ts`, un servicio de dominio dependía del módulo del menú. Y no se define en `./autoria` porque
 * ese módulo trae la base (`can()`, las ubicaciones de la organización), y `lib/navigation.ts` es puro —sin E/S ni Prisma— para que sus
 * pruebas corran sin base. Este archivo no importa nada.
 *
 * `./autoria` sigue escribiendo el permiso LITERAL en sus dos `can()`, a propósito: así el escáner de ADR-091
 * (`tests/helpers/permissionUsage.ts`) lo ve con su clave exacta.
 */
export const CLAVE_DE_AUTORIA_DE_RECETAS = "lot:approve_exception";
