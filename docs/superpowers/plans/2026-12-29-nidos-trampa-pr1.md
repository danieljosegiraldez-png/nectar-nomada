# Nidos trampa, PR 1: existen y no mueven ninguna cifra — plan de implementación

> **Para quien lo ejecute (agente):** SUB-SKILL OBLIGATORIA: `superpowers:executing-plans` o
> `superpowers:subagent-driven-development`, tarea a tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** registrar nidos trampa en un meliponario sin que cambie ni una cuenta de colmenas o colonias.

**Arquitectura:** una trampa es una fila de `Hive` con `system = 'nido_trampa'`. Un módulo puro dice qué es una
trampa y da el filtro `SOLO_COLMENAS`; lo usa cada lector que imprime un número. Un guardia descubre las
lecturas y exige que cada una filtre o diga por qué no. El alta amplía `altaDeColmenasEnLote`.

**Stack:** Next.js 16 (App Router), React 19, next-intl (es/en), Prisma 7, PostgreSQL, vitest 4.

**Especificación:** `docs/superpowers/specs/2026-12-26-nidos-trampa-design.md`, aprobada el 2026-12-29. Este plan
cubre su «PR 1»; el PR 2 (la revisión) lleva su propio plan, escrito sobre el código de éste.

## Restricciones globales

- Antes de `npm`/`npx`: `export PATH="$HOME/.nvm/versions/node/v24.19.0/bin:$PATH"`. Después de tocar
  `schema.prisma`, `npx prisma generate`.
- **Sólo la base `nectar_ci_nidos1` en `127.0.0.1:55433`** (y otra nueva `nectar_ci_*` por corrida del carril).
  Nunca `nectar_test`, `npm run test:db`, `prisma migrate reset`, `db push --force-reset`, ni fijar
  `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`. Ninguna escritura en producción.
- Nunca `git add -A`; `git commit -F <archivo>`; commit antes de cada flip-test; la compuerta no se canaliza.
- En código, tablas y textos: `nido_trampa` / «nido trampa». Nunca «trampa» a secas: ésa es la de broca.
- `system = null` significa «sistema sin registrar» y cuenta como colmena normal. Sin valor por omisión.
- Textos en `messages/es.json` y `messages/en.json`, espacio `Apiary` (los de la visita, `Traceability`).
- Los bloques marcados `<!-- archivo: ruta -->` son el archivo entero.

## Mapa de archivos

| archivo | qué hace |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261229120000_sistema_de_caja/` | el enum y la columna |
| `lib/apiary/nidosTrampa.ts` (nuevo, puro) | qué es una trampa, el filtro, el día no futuro, la clase de error |
| `lib/apiary/sitioDeAbejas.ts` | `admiteNidosTrampa` |
| `lib/apiary/manejoDeNidosTrampa.ts` (nuevo) | corregir la fecha, corregir el sistema, contar los de un sitio |
| `lib/apiary/altaEnLote.ts` | `system`, con las reglas de las trampas |
| los lectores de la especificación | filtran |
| `app/actions/nidosTrampa.ts`, `app/components/apiary/NidosTrampaForms.tsx`, `app/apiaries/[id]/nidos-trampa/page.tsx` (nuevos) | la pantalla |
| `tests/helpers/meliponarioDePrueba.ts` (nuevo) | monta y desmonta un meliponario; lo reusa el PR 2 |

---

### Tarea 1: el dato y la regla, escrita una sola vez

**Archivos:** los de esquema; crear `lib/apiary/nidosTrampa.ts`; modificar `lib/apiary/sitioDeAbejas.ts`;
prueba `tests/apiary/nidosTrampa.test.ts` (hermética).

**Produce:** `esNidoTrampa(caja: { system: HiveSystem | null }): boolean`, `SOLO_COLMENAS: Prisma.HiveWhereInput`,
`exigeDiaNoFuturo(dia: Date, zona: string | null | undefined, ahora: Date): void`, `class NidoTrampaInvalido`,
`admiteNidosTrampa(tipo): boolean`.

- [ ] **Paso 1: la prueba**

<!-- archivo: tests/apiary/nidosTrampa.test.ts -->
```ts
/**
 * ADR-202 — qué caja es un nido trampa, y el filtro que la deja fuera de las cuentas. Hermética.
 *
 * Las dos trampas del filtro están probadas por su FORMA, porque contra la base ya las prueba
 * `nidosTrampaNoCuentan.test.ts`: `{ not: "nido_trampa" }` a secas descarta las filas con `null` —todas
 * las cajas de hoy—, y un `OR` de primer nivel pisa el `OR` de quien lo mezcle con `...`.
 */
import { describe, expect, it } from "vitest";
import { exigeDiaNoFuturo, esNidoTrampa, NidoTrampaInvalido, SOLO_COLMENAS } from "../../lib/apiary/nidosTrampa";
import { admiteNidosTrampa } from "../../lib/apiary/sitioDeAbejas";

describe("qué es un nido trampa", () => {
  it("sólo `nido_trampa`: una caja sin sistema registrado es una colmena normal", () => {
    expect(esNidoTrampa({ system: "nido_trampa" })).toBe(true);
    expect(esNidoTrampa({ system: null })).toBe(false);
    expect(esNidoTrampa({ system: "langstroth" })).toBe(false);
  });

  it("el filtro nombra el `null` y va envuelto en AND, para no pisar el OR de quien lo mezcle", () => {
    expect(Object.keys(SOLO_COLMENAS)).toEqual(["AND"]);
    expect(JSON.stringify(SOLO_COLMENAS)).toContain('{"system":null}');
    const mezclado = { ...SOLO_COLMENAS, OR: [{ locationId: "a" }] };
    expect(mezclado).toHaveProperty("AND");
    expect(mezclado.OR).toEqual([{ locationId: "a" }]);
  });

  it("los nidos trampa van en un meliponario, nunca en un apiario de Apis ni en otro lugar", () => {
    expect(admiteNidosTrampa("meliponary")).toBe(true);
    expect(admiteNidosTrampa("apiary_site")).toBe(false);
    expect(admiteNidosTrampa("plot")).toBe(false);
    expect(admiteNidosTrampa(null)).toBe(false);
  });
});

describe("un día futuro se mide en la zona del sitio", () => {
  const dia = (d: string) => new Date(`${d}T00:00:00Z`);
  // 2027-01-05T02:00Z son las 21:00 del 4 en Panamá.
  const nocheDelCuatro = new Date("2027-01-05T02:00:00Z");

  it("hoy se acepta, mañana no — y «hoy» es el del sitio, aunque en UTC ya sea mañana", () => {
    expect(() => exigeDiaNoFuturo(dia("2027-01-04"), "America/Panama", nocheDelCuatro)).not.toThrow();
    expect(() => exigeDiaNoFuturo(dia("2027-01-05"), "America/Panama", nocheDelCuatro)).toThrow(NidoTrampaInvalido);
  });

  it("sin zona declarada se usa la de la casa: ningún meliponario creado desde la aplicación la tiene", () => {
    expect(() => exigeDiaNoFuturo(dia("2027-01-05"), null, nocheDelCuatro)).toThrow("fecha_futura");
    // Control: con otra zona, el mismo instante ya es día 5 y se acepta. Sin él, un `throw` fijo pasaría.
    expect(() => exigeDiaNoFuturo(dia("2027-01-05"), "UTC", nocheDelCuatro)).not.toThrow();
  });
});
```

- [ ] **Paso 2:** `npx vitest run tests/apiary/nidosTrampa.test.ts` → falla: no existe el módulo.

- [ ] **Paso 3: el esquema.** Encima de `model Hive`, y la columna junto a `status`:

```prisma
/// Qué clase de caja es (ADR-200 §4, ADR-202). `null` es «sistema sin registrar» y cuenta como una
/// colmena normal, que es lo que son todas las filas anteriores a esta columna. «Vertical de módulos»
/// y «otro» están decididos y no entran hasta que haya colonias que los usen.
enum HiveSystem {
  langstroth
  /// El recipiente que se cuelga para que un enjambre lo ocupe. **No es la trampa de broca**
  /// (`TrapRule`, `trap_check`). No cuenta como colmena: ver `lib/apiary/nidosTrampa.ts`.
  nido_trampa

  @@schema("apiary")
}
```

```prisma
  /// Sin valor por omisión a propósito: nadie declaró el sistema de las cajas que ya existen (ADR-080).
  system      HiveSystem?
```

<!-- archivo: prisma/migrations/20261229120000_sistema_de_caja/migration.sql -->
```sql
-- ADR-202 (2026-12-29): el sistema de la caja, para poder registrar nidos trampa.
-- docs/superpowers/specs/2026-12-26-nidos-trampa-design.md
--
-- Sin valor por omisión y sin rellenar lo existente: `null` es «sistema sin registrar», y esas cajas
-- siguen contando como colmenas normales. Ninguna fila de hoy cambia.

-- CreateEnum
CREATE TYPE "apiary"."HiveSystem" AS ENUM ('langstroth', 'nido_trampa');

-- AlterTable
ALTER TABLE "apiary"."hive" ADD COLUMN     "system" "apiary"."HiveSystem";
```

- [ ] **Paso 4: el módulo puro y el predicado**

<!-- archivo: lib/apiary/nidosTrampa.ts -->
```ts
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
```

En `lib/apiary/sitioDeAbejas.ts`, al final:

```ts
/**
 * Dónde se cuelgan nidos trampa. Daniel, 2026-12-26: «in their own meliponary, they're for stingless
 * bees». Además mantiene las trampas fuera de los sitios de Apis, donde están los conteos que ve un
 * cliente. `Record` total, como `SE_MANEJA_EN_CUADROS`: un tipo nuevo obliga a decidirlo aquí.
 */
const ADMITE_NIDOS_TRAMPA: Record<TipoDeSitioDeAbejas, boolean> = { apiary_site: false, meliponary: true };

export function admiteNidosTrampa(tipo: LocationType | string | null | undefined): boolean {
  return esSitioDeAbejas(tipo) && ADMITE_NIDOS_TRAMPA[tipo as TipoDeSitioDeAbejas];
}
```

- [ ] **Paso 5:** `npx prisma generate`, la prueba en verde, `npx tsc --noEmit` limpio. Crear
  `nectar_ci_nidos1` con el locale de la casa, `npx prisma migrate deploy` y `npm run db:seed` contra ella.
- [ ] **Paso 6:** commit.

---

### Tarea 2: ningún lector cuenta una trampa

**Archivos:** los lectores de abajo; crear `tests/helpers/meliponarioDePrueba.ts`,
`tests/apiary/nidosTrampaNoCuentan.test.ts` (grupo `base-sembrada`),
`tests/arquitectura/nidos-trampa-en-cada-lectura.test.ts` (hermética).

**Consume:** `SOLO_COLMENAS`, `esNidoTrampa`.
**Produce:** `montarMeliponario(run)` → `{ organizationId, projectId, meliponarioId, otroId, admin, operario }` y
`desmontarMeliponario(run)`.

- [ ] **Paso 1: la prueba de las cifras.** Dos colmenas con `system: null`, con colonia, alimento **vencido**,
  tratamiento e inspección con irregularidad; una visita abierta y un compromiso de polinización. Se mide un
  objeto con **una clave por lector**; se añaden cuatro trampas, una de ellas con colonia, alimento vigente,
  tratamiento en carencia e irregularidad (escrita directamente: el servicio no lo permite hasta el PR 2); se
  vuelve a medir y se exige lo mismo, **un `it` por clave**, para que al quitar un filtro caiga el suyo.
  Controles: las cifras de antes no son cero, y las cuatro trampas están en la base.
- [ ] **Paso 2:** correrla → caen todas las claves.
- [ ] **Paso 3: los filtros.** `...SOLO_COLMENAS` en el `where` de `Hive`; `hive: SOLO_COLMENAS` en
  `HivePlacement`; `hive: { locationId, ...SOLO_COLMENAS }` en `Colony`:

| sitio | cambio |
|---|---|
| `vitalesDelSitio.ts` `prisma.hive.findMany` | `where: { ...SOLO_COLMENAS, OR: [...] }` |
| `vitalesEnSitio.ts` `prisma.hive.count` | `{ locationId: sesion.locationId, ...SOLO_COLMENAS }` |
| `pendienteDeLaVisita.ts` las dos de `candidatas` | `{ locationId, ...delDia, hive: SOLO_COLMENAS }` y `{ locationId, ...SOLO_COLMENAS }` |
| `polinizacion.ts` `colony.count` | `hive: { locationId, ...SOLO_COLMENAS }` |
| `emplazamiento.ts` `hivePlacement.findMany` | `hive: SOLO_COLMENAS` |
| `irregularidades.ts`, `objetivoDelTratamiento.ts` | `colony: { hive: { locationId, ...SOLO_COLMENAS } }` |
| `traslado.ts` los dos `count`, el `groupBy` y los tratamientos de `destinosCandidatos` | `...SOLO_COLMENAS` |

- [ ] **Paso 4: el guardia.** Una función exportada, `lecturasDeCajas(fuente)`, que devuelve por cada lectura su
  clave `función › modelo.método` y si filtra. Es lectura de cajas: `prisma`/`tx` `.hive`, `.hivePlacement` o
  `.colony` con `findMany`, `findFirst`, `count`, `groupBy` o `aggregate`; y cualquier otra consulta cuyo
  argumento llegue a las cajas por una relación (`hive: {`, `hives: {`, `hives: true`, `placements: {`). El
  argumento se corta contando paréntesis fuera de cadenas. El guardia exige que las que no filtran estén en
  `SIN_FILTRO`, cada una con su razón, y que toda entrada de `SIN_FILTRO` siga existiendo.
  Entradas hostiles a mano: un `)` dentro de una cadena; `SOLO_COLMENAS` en un comentario; el filtro en la
  consulta de al lado; una lectura con `tx`; una anidada dentro de `location.findUnique`; una plantilla.
  Control: encuentra más de 25 lecturas en `lib` y `app`, y `quantity.ts` da cero.
- [ ] **Paso 5:** las dos en verde; `npx tsc --noEmit`; añadir la prueba con base a
  `scripts/pruebas-por-compuerta.txt`; commit.
- [ ] **Paso 6: flip-test.** Quitar cada filtro, uno por uno (diez), y anotar qué clave cae por su nombre y que
  el guardia también cae. Un filtro cuya clave no cae es una prueba que no mide: se arregla la prueba.

---

### Tarea 3: el alta, las correcciones y lo que una trampa rechaza

**Archivos:** `lib/apiary/altaEnLote.ts`, `hives.ts`, `genealogia.ts`, `traslado.ts`, `configuracionDeCaja.ts`,
`artefactos.ts`, `consultaAVecinos.ts`; crear `lib/apiary/manejoDeNidosTrampa.ts`; prueba
`tests/apiary/altaDeNidosTrampa.test.ts` (grupo `base-sembrada`).

**Produce:**
- `AltaEnLoteInput.system?: HiveSystem | null`; `altaDeColmenasEnLote(userAccountId, input, ahora = new Date())`
- `esNidoTrampaEn(tx, hiveId): Promise<boolean>` en `hives.ts` (bloquea la fila con `FOR SHARE`)
- `corregirFechaDeNidoTrampa(userAccountId, { hiveId, installedAt }, ahora?)`
- `corregirSistemaDeCaja(userAccountId, { hiveId, nidoTrampa })`
- `contarNidosTrampa(locationId): Promise<number>`

- [ ] **Paso 1: la prueba**, un `it` por regla: tres trampas con prefijo, y sin fecha `installedAt` queda `null`;
  en un apiario, `solo_en_meliponario` y ninguna fila; con colonia, `alta_con_colonia`; con fecha de mañana,
  `fecha_futura`; corregir la fecha mueve `installedAt` y la primera colocación y deja su auditoría; corregir el
  sistema en los dos sentidos, y se niega si hubo colonia o en un apiario; `createColony`, `dividirColonia`,
  `unirColonias`, `trasladarColmenas`, `actualizarConfiguracionDeCaja` e `instalarArtefacto` rechazan una trampa,
  **cada uno con su control: lo mismo sobre una caja normal pasa**; quien tiene permiso sólo de proyecto ve un
  meliponario que sólo tiene trampas; y en uno mixto conserva la consulta a vecinos aunque la primera caja sea una
  trampa sin proyecto.
- [ ] **Paso 2:** correrla → falla.
- [ ] **Paso 3: el servicio nuevo**

<!-- archivo: lib/apiary/manejoDeNidosTrampa.ts -->
```ts
/**
 * Corregir un nido trampa: la fecha en que se puso y el sistema de la caja (ADR-202).
 *
 * El alta vive en `altaEnLote.ts`, que ya sabe crear varias cajas de una vez, cada una con su colocación.
 *
 * **Las dos correcciones bloquean la fila de la caja** (`FOR UPDATE`): lo que miran —si la caja tuvo
 * colonia, cuál es su primera colocación— tiene que seguir siendo cierto al escribir.
 */
import { prisma } from "../db";
import { recordAuditEvent } from "../audit";
import { UUID } from "../validation/uuid";
import { ApiaryAccessError, requireApiaryAccess } from "./hives";
import { esNidoTrampa, exigeDiaNoFuturo, NidoTrampaInvalido } from "./nidosTrampa";
import { admiteNidosTrampa } from "./sitioDeAbejas";

async function cajaAutorizada(userAccountId: string, hiveId: string) {
  if (!UUID.test(hiveId)) throw new ApiaryAccessError("hive_not_found");
  const caja = await prisma.hive.findUnique({
    where: { id: hiveId },
    include: { location: { select: { locationType: true, timezone: true } } },
  });
  if (!caja) throw new ApiaryAccessError("hive_not_found");
  await requireApiaryAccess(userAccountId, "manage", [{ projectId: caja.projectId, locationId: caja.locationId }]);
  return caja;
}

/**
 * La fecha en que se puso, cuando se recuerda o cuando estaba mal. Mueve con ella el inicio de su primera
 * colocación, que sin fecha nació el día en que se tecleó. `installedAt` nulo sigue siendo lo que dice
 * «fecha sin registrar»: la colocación nunca se enseña como si fuera esa fecha.
 */
export async function corregirFechaDeNidoTrampa(
  userAccountId: string,
  input: { readonly hiveId: string; readonly installedAt: Date },
  ahora = new Date(),
) {
  const caja = await cajaAutorizada(userAccountId, input.hiveId);
  exigeDiaNoFuturo(input.installedAt, caja.location.timezone, ahora);

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM apiary.hive WHERE id = ${input.hiveId}::uuid FOR UPDATE`;
    const antes = await tx.hive.findUniqueOrThrow({ where: { id: input.hiveId } });
    if (!esNidoTrampa(antes)) throw new NidoTrampaInvalido("no_es_nido_trampa");

    const primera = await tx.hivePlacement.findFirst({
      where: { hiveId: input.hiveId },
      orderBy: [{ startedAt: "asc" }, { id: "asc" }],
    });
    // Una caja que se trasladó antes de corregirse a nido trampa tiene más de una colocación: empezar la
    // primera después de que terminara daría una estancia al revés.
    if (primera?.endedAt && input.installedAt >= primera.endedAt) {
      throw new NidoTrampaInvalido("fecha_posterior_al_traslado");
    }

    const despues = await tx.hive.update({ where: { id: input.hiveId }, data: { installedAt: input.installedAt } });
    if (primera) {
      await tx.hivePlacement.update({ where: { id: primera.id }, data: { startedAt: input.installedAt } });
    }
    await recordAuditEvent(
      {
        actorUserAccountId: userAccountId,
        operation: "hive.correct_installed_at",
        entityType: "hive",
        entityId: input.hiveId,
        before: { ...antes, primeraColocacionDesde: primera?.startedAt ?? null },
        after: { ...despues, primeraColocacionDesde: primera ? input.installedAt : null },
        sourceInterface: "apiary.service",
      },
      tx,
    );
    return despues;
  });
}

/**
 * Una caja normal que era un nido trampa, o al revés. **Sólo mientras no tenga historia**: con una
 * colonia dentro, cambiar el sistema la metería o la sacaría de las cuentas hacia atrás. Es la única
 * salida de un alta equivocada, porque hoy ninguna caja se puede retirar.
 */
export async function corregirSistemaDeCaja(
  userAccountId: string,
  input: { readonly hiveId: string; readonly nidoTrampa: boolean },
) {
  const caja = await cajaAutorizada(userAccountId, input.hiveId);
  if (!admiteNidosTrampa(caja.location.locationType)) throw new NidoTrampaInvalido("solo_en_meliponario");

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM apiary.hive WHERE id = ${input.hiveId}::uuid FOR UPDATE`;
    const antes = await tx.hive.findUniqueOrThrow({ where: { id: input.hiveId } });
    if (esNidoTrampa(antes) === input.nidoTrampa) throw new NidoTrampaInvalido("sistema_sin_cambio");
    if ((await tx.colony.count({ where: { hiveId: input.hiveId } })) > 0) {
      throw new NidoTrampaInvalido("caja_con_historia");
    }
    // Al volver, «sin registrar» y no `langstroth`: nadie ha declarado qué caja es.
    const despues = await tx.hive.update({
      where: { id: input.hiveId },
      data: { system: input.nidoTrampa ? "nido_trampa" : null },
    });
    await recordAuditEvent(
      {
        actorUserAccountId: userAccountId,
        operation: "hive.correct_system",
        entityType: "hive",
        entityId: input.hiveId,
        before: antes,
        after: despues,
        sourceInterface: "apiary.service",
      },
      tx,
    );
    return despues;
  });
}

/**
 * Cuántos nidos trampa hay en un sitio, para avisar al contar: la cifra que escribe la persona manda
 * sobre la del sistema (`coloniasDelCociente`), y el filtro no puede corregir lo tecleado. **No autoriza**,
 * como `vitalesDeSitios`: quien llama ya obtuvo el sitio de una lectura que sí.
 */
export async function contarNidosTrampa(locationId: string): Promise<number> {
  return prisma.hive.count({ where: { locationId, system: "nido_trampa" } });
}
```

- [ ] **Paso 4: el alta.** En `AltaEnLoteInput`, `system?: HiveSystem | null`; `system: input.system ?? null` en
  el `create`; y después del permiso:

```ts
  if (input.system === "nido_trampa") await exigeAltaDeNidosTrampa(input, ahora);
```

```ts
/** Lo que un nido trampa añade a un alta (ADR-202): va en un meliponario, nace sin colonia y no se pone mañana. */
async function exigeAltaDeNidosTrampa(input: AltaEnLoteInput, ahora: Date): Promise<void> {
  // En una trampa la colonia nace de una REVISIÓN que la vio dentro, no de un formulario.
  if (input.colonia) throw new NidoTrampaInvalido("alta_con_colonia");
  const sitio = await prisma.location.findUnique({
    where: { id: input.locationId },
    select: { locationType: true, timezone: true },
  });
  if (!admiteNidosTrampa(sitio?.locationType)) throw new NidoTrampaInvalido("solo_en_meliponario");
  if (input.installedAt) exigeDiaNoFuturo(input.installedAt, sitio?.timezone, ahora);
}
```

- [ ] **Paso 5: los rechazos.**

```ts
// hives.ts — dentro de la transacción de createColony, antes del create
    if (await esNidoTrampaEn(tx, input.hiveId)) throw new ColoniaInvalida("nido_trampa");

// hives.ts — exportada
/**
 * ¿Es un nido trampa? Con la fila bloqueada para lectura: quien va a crear una colonia en la caja no puede
 * cruzarse con `corregirSistemaDeCaja`, que la bloquea para escribir y comprueba que no haya ninguna.
 */
export async function esNidoTrampaEn(tx: Prisma.TransactionClient, hiveId: string): Promise<boolean> {
  await tx.$queryRaw`SELECT id FROM apiary.hive WHERE id = ${hiveId}::uuid FOR SHARE`;
  return esNidoTrampa(await tx.hive.findUniqueOrThrow({ where: { id: hiveId }, select: { system: true } }));
}

// hives.ts — registrarFinDeColonia, tras cargar la receptora y autorizar
    if (esNidoTrampa(receptora.hive)) throw new ColonyEndError("receptora_en_nido_trampa");

// genealogia.ts — dentro de la transacción de dividirColonia, antes de contar
    if (await esNidoTrampaEn(tx, destino.id)) throw new GenealogiaInvalida("destino_nido_trampa");

// traslado.ts — `system: true` en el select, y después de los dos permisos
  if (colmenas.some(esNidoTrampa)) throw new TrasladoInvalido("nido_trampa_no_se_traslada");

// configuracionDeCaja.ts — después del permiso
  if (esNidoTrampa(hive)) throw new ConfiguracionInvalida("nido_trampa");

// artefactos.ts — en abrirIntervaloEn, antes del create. Sin bloqueo: `refrescarFotoEn` escribe después la
// misma fila, y dos instalaciones a la vez con FOR SHARE se esperarían la una a la otra.
  const caja = await tx.hive.findUniqueOrThrow({ where: { id: d.hiveId }, select: { system: true } });
  if (esNidoTrampa(caja)) throw new ArtefactoInvalido("nido_trampa");
```

  `consultaAVecinos.ts`, en las dos lecturas: `hives: { select: { projectId: true }, distinct: ["projectId"] }` y

```ts
/** El sitio y cada proyecto con cajas en él. Con una sola caja cualquiera, una trampa sin proyecto decidía el permiso. */
const candidatosDelSitio = (sitio: { id: string; hives: readonly { projectId: string | null }[] }) => [
  { locationId: sitio.id },
  ...sitio.hives.map((h) => ({ projectId: h.projectId, locationId: sitio.id })),
];
```

- [ ] **Paso 6:** la prueba en verde, `npx tsc --noEmit`, las pruebas de los servicios tocados
  (`altaEnLote`, `hives`, `genealogia`, `traslado`, `configuracionDeCaja`, `artefactos`, `consultaAVecinos`,
  `finDeColonia`) contra la base desechable; commit; flip-test de cada rechazo.

---

### Tarea 4: las pantallas

**Archivos:** crear `app/actions/nidosTrampa.ts`, `app/components/apiary/NidosTrampaForms.tsx`,
`app/apiaries/[id]/nidos-trampa/page.tsx`; modificar las dos fichas, la lista, los formularios de visita y su
página, `messages/*.json`; prueba `tests/apiary/pantallasDeNidosTrampa.test.ts` (grupo `base-sembrada`).

- [ ] **Paso 1: la prueba**, con las páginas de verdad renderizadas a HTML para un operario:
  - lista: el sitio dice «2 colmenas» y «4 nidos trampa»; el total del grupo no cuenta las trampas;
  - ficha del sitio: la línea «4 nidos trampa» con su enlace; ninguna trampa en las tarjetas, en el manejo en lote
    ni en el traslado, cuyo origen dice 2; en un apiario de Apis no hay línea;
  - página de nidos trampa: una fila por trampa, «fecha sin registrar» o su fecha; 404 en un apiario; el
    aprendiz la ve sin formularios;
  - ficha de una trampa: «Nido trampa», su fecha y el enlace; ni «Nueva colonia» ni configuración ni limpieza;
    control: la ficha de una caja normal sí los tiene, y no ofrece una trampa como destino de división;
  - visita abierta en el meliponario: «sin contar nidos trampa» en los dos recuentos; sin trampas, no;
  - ida y vuelta del alta: lo que el formulario pinta, enviado a la acción, crea las trampas; un rechazo devuelve
    lo escrito y su frase.
- [ ] **Paso 2: las acciones**

<!-- archivo: app/actions/nidosTrampa.ts -->
```ts
"use server";

/**
 * Las acciones de los nidos trampa (ADR-202). Devuelven su error en vez de lanzarlo: una fecha de mañana o
 * un número repetido son equivocaciones normales, y un rechazo vuelve con lo que se escribió
 * (`lib/formularios/loEnviado.ts`).
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "../../lib/auth/session";
import { ApiaryAccessError } from "../../lib/apiary/hives";
import { altaDeColmenasEnLote } from "../../lib/apiary/altaEnLote";
import { AltaEnLoteInvalida } from "../../lib/apiary/identificadoresDeLote";
import { corregirFechaDeNidoTrampa, corregirSistemaDeCaja } from "../../lib/apiary/manejoDeNidosTrampa";
import { NidoTrampaInvalido } from "../../lib/apiary/nidosTrampa";
import { FechaDeDiaInvalida, fechaDeDia } from "../../lib/time/localDateTime";
import { loEnviado, type LoEnviado } from "../../lib/formularios/loEnviado";

export interface EstadoDeNidosTrampa {
  error?: string;
  ok?: string;
  enviado?: LoEnviado;
}

const texto = (formData: FormData, clave: string) => String(formData.get(clave) ?? "").trim();
/** Vacío es `NaN` y no 0: `Number("")` es 0, y se leería como «empieza en cero» en vez de «sin llenar». */
const entero = (formData: FormData, clave: string) => (texto(formData, clave) === "" ? Number.NaN : Number(texto(formData, clave)));

/** La frase de un rechazo, o el error de vuelta si no es uno que la persona pueda corregir. */
async function rechazo(error: unknown, formData: FormData, campos: readonly string[]): Promise<EstadoDeNidosTrampa> {
  const t = await getTranslations("Apiary");
  const enviado = loEnviado(formData, campos);
  if (error instanceof NidoTrampaInvalido || error instanceof AltaEnLoteInvalida) {
    // `identificadores_ya_usados: NT-01, NT-02` trae cuáles detrás de los dos puntos.
    const [codigo, ...resto] = error.message.split(":");
    return { error: t(`nidoTrampaError_${codigo!.trim()}` as "nidoTrampaError_fecha_futura", { valor: resto.join(":").trim() }), enviado };
  }
  if (error instanceof FechaDeDiaInvalida) return { error: t("nidoTrampaError_fecha_invalida"), enviado };
  if (error instanceof ApiaryAccessError) return { error: t("nidoTrampaError_sin_permiso"), enviado };
  throw error;
}

function refrescar(locationId: string, hiveId?: string) {
  revalidatePath("/apiaries");
  revalidatePath(`/apiaries/${locationId}`);
  revalidatePath(`/apiaries/${locationId}/nidos-trampa`);
  if (hiveId) revalidatePath(`/apiaries/${locationId}/hives/${hiveId}`);
}

export async function altaDeNidosTrampaAction(_prev: EstadoDeNidosTrampa, formData: FormData): Promise<EstadoDeNidosTrampa> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const locationId = texto(formData, "locationId");
  let creados;
  try {
    creados = await altaDeColmenasEnLote(user.userAccountId, {
      locationId,
      system: "nido_trampa",
      prefijo: String(formData.get("prefijo") ?? ""),
      desde: entero(formData, "desde"),
      cuantas: entero(formData, "cuantas"),
      projectId: texto(formData, "projectId") || null,
      installedAt: fechaDeDia(texto(formData, "installedAt"), "installedAt"),
    });
  } catch (error) {
    return rechazo(error, formData, ["prefijo", "desde", "cuantas", "projectId", "installedAt"]);
  }
  refrescar(locationId);
  return { ok: creados.map((h) => h.identifier).join(", ") };
}

export async function corregirFechaDeNidoTrampaAction(_prev: EstadoDeNidosTrampa, formData: FormData): Promise<EstadoDeNidosTrampa> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const hiveId = texto(formData, "hiveId");
  try {
    const installedAt = fechaDeDia(texto(formData, "installedAt"), "installedAt");
    if (!installedAt) throw new NidoTrampaInvalido("falta_la_fecha");
    const caja = await corregirFechaDeNidoTrampa(user.userAccountId, { hiveId, installedAt });
    refrescar(caja.locationId, hiveId);
  } catch (error) {
    return rechazo(error, formData, ["installedAt"]);
  }
  return { ok: "si" };
}

export async function corregirSistemaDeCajaAction(_prev: EstadoDeNidosTrampa, formData: FormData): Promise<EstadoDeNidosTrampa> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const hiveId = texto(formData, "hiveId");
  try {
    const caja = await corregirSistemaDeCaja(user.userAccountId, { hiveId, nidoTrampa: texto(formData, "nidoTrampa") === "si" });
    refrescar(caja.locationId, hiveId);
  } catch (error) {
    return rechazo(error, formData, []);
  }
  return { ok: "si" };
}
```

- [ ] **Paso 3: los formularios**

<!-- archivo: app/components/apiary/NidosTrampaForms.tsx -->
```tsx
"use client";

/**
 * Los tres formularios de los nidos trampa (ADR-202): registrarlos, decir cuándo se pusieron y corregir el
 * sistema de una caja mal dada de alta. Un rechazo vuelve con lo escrito (`useVueltaDeLaAccion`).
 */
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  altaDeNidosTrampaAction,
  corregirFechaDeNidoTrampaAction,
  corregirSistemaDeCajaAction,
  type EstadoDeNidosTrampa,
} from "../../actions/nidosTrampa";
import { AltaEnLoteInvalida, identificadoresDelLote, MAXIMO_POR_LOTE } from "../../../lib/apiary/identificadoresDeLote";
import type { LoEnviado } from "../../../lib/formularios/loEnviado";
import { CampoNumerico } from "../CampoNumerico";
import { useVueltaDeLaAccion } from "../useVueltaDeLaAccion";

const inicial: EstadoDeNidosTrampa = {};

/** Los números que se van a crear, con la MISMA función que valida el servidor. Aparte para renacer con lo enviado. */
function NumerosDelAlta({ enviado }: { enviado: LoEnviado | undefined }) {
  const t = useTranslations("Apiary");
  const [prefijo, setPrefijo] = useState(enviado?.prefijo ?? "");
  const [desde, setDesde] = useState(enviado?.desde ?? "1");
  const [cuantas, setCuantas] = useState(enviado?.cuantas ?? "1");

  let previa: string[] = [];
  let error: string | null = null;
  try {
    previa = identificadoresDelLote(prefijo, Number(desde), Number(cuantas));
  } catch (e) {
    error = e instanceof AltaEnLoteInvalida ? e.message : null;
  }

  return (
    <>
      <div className="nn-field">
        <label htmlFor="nido-prefijo">{t("lotePrefijoLabel")}</label>
        <input id="nido-prefijo" name="prefijo" type="text" value={prefijo} onChange={(e) => setPrefijo(e.target.value)} placeholder="NT-" required />
        <p className="nn-muted">{t("nidoTrampaPrefijoAyuda")}</p>
      </div>
      <div style={{ display: "flex", gap: "0.5rem" }}>
        <div className="nn-field" style={{ flex: 1 }}>
          <label htmlFor="nido-desde">{t("loteDesdeLabel")}</label>
          <CampoNumerico id="nido-desde" name="desde" min="1" inputMode="numeric" value={desde} onChange={(e) => setDesde(e.target.value)} required />
        </div>
        <div className="nn-field" style={{ flex: 1 }}>
          <label htmlFor="nido-cuantas">{t("loteCuantasLabel")}</label>
          <CampoNumerico id="nido-cuantas" name="cuantas" min="1" max={MAXIMO_POR_LOTE} inputMode="numeric" value={cuantas} onChange={(e) => setCuantas(e.target.value)} required />
        </div>
      </div>
      <p className="nn-muted">
        {previa.length > 0 ? (
          <>
            {t("lotePreviaLabel")} <strong>{previa.join(", ")}</strong>
          </>
        ) : error && prefijo ? (
          t(`loteError_${error.split(":")[0]}`)
        ) : null}
      </p>
    </>
  );
}

export function AltaDeNidosTrampaForm({ locationId, projects }: { locationId: string; projects: readonly { id: string; name: string }[] }) {
  const t = useTranslations("Apiary");
  const [estado, accion, pending] = useActionState(altaDeNidosTrampaAction, inicial);
  const vuelta = useVueltaDeLaAccion(estado);
  const enviado = estado.enviado;
  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 480 }}>
      <input type="hidden" name="locationId" value={locationId} />
      <NumerosDelAlta enviado={enviado} />
      <div className="nn-field">
        <label htmlFor="nido-puesta">{t("nidoTrampaPuestaLabel")}</label>
        {/* Opcional y vacía: Daniel, 2026-12-26, «leave it blank, show date not recorded». */}
        <input id="nido-puesta" name="installedAt" type="date" defaultValue={enviado?.installedAt} />
        <p className="nn-muted">{t("nidoTrampaPuestaAyuda")}</p>
      </div>
      {projects.length > 0 ? (
        <div className="nn-field">
          <label htmlFor="nido-proyecto">{t("projectLabel")}</label>
          <select id="nido-proyecto" name="projectId" defaultValue={enviado?.projectId ?? ""}>
            <option value="">{t("noProjectOption")}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {estado.error ? <p className="nn-error" role="alert">{estado.error}</p> : null}
      {estado.ok ? <p role="status">{t("nidoTrampaRegistrados", { cuales: estado.ok })}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>{t("nidoTrampaAltaBoton")}</button>
    </form>
  );
}

/** `installedAt` como `YYYY-MM-DD`, o `null` si consta «fecha sin registrar». */
export function FechaDeNidoTrampaForm({ hiveId, installedAt }: { hiveId: string; installedAt: string | null }) {
  const t = useTranslations("Apiary");
  const [estado, accion, pending] = useActionState(corregirFechaDeNidoTrampaAction, inicial);
  const vuelta = useVueltaDeLaAccion(estado);
  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 320 }}>
      <input type="hidden" name="hiveId" value={hiveId} />
      <div className="nn-field">
        <label htmlFor={`nido-fecha-${hiveId}`}>{t("nidoTrampaPuestaLabel")}</label>
        <input id={`nido-fecha-${hiveId}`} name="installedAt" type="date" required defaultValue={estado.enviado?.installedAt ?? installedAt ?? ""} />
      </div>
      {estado.error ? <p className="nn-error" role="alert">{estado.error}</p> : null}
      {estado.ok ? <p role="status">{t("nidoTrampaFechaGuardada")}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>{t("nidoTrampaFechaBoton")}</button>
    </form>
  );
}

/** `esTrampa`: lo que la caja es HOY. El botón propone lo contrario. */
export function CorregirSistemaForm({ hiveId, esTrampa }: { hiveId: string; esTrampa: boolean }) {
  const t = useTranslations("Apiary");
  const [estado, accion, pending] = useActionState(corregirSistemaDeCajaAction, inicial);
  return (
    <form action={accion} className="nn-form">
      <input type="hidden" name="hiveId" value={hiveId} />
      <input type="hidden" name="nidoTrampa" value={esTrampa ? "no" : "si"} />
      <p className="nn-muted">{t(esTrampa ? "sistemaAColmenaAyuda" : "sistemaANidoTrampaAyuda")}</p>
      {estado.error ? <p className="nn-error" role="alert">{estado.error}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>{t(esTrampa ? "sistemaAColmenaBoton" : "sistemaANidoTrampaBoton")}</button>
    </form>
  );
}
```

- [ ] **Paso 4: la página**

<!-- archivo: app/apiaries/[id]/nidos-trampa/page.tsx -->
```tsx
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "../../../../lib/auth/session";
import { ApiaryAccessError, getApiaryDetail, getManageableApiaryProjects } from "../../../../lib/apiary/hives";
import { esNidoTrampa } from "../../../../lib/apiary/nidosTrampa";
import { admiteNidosTrampa } from "../../../../lib/apiary/sitioDeAbejas";
import { permissionKeysAnywhere } from "../../../../lib/rbac/service";
import { AltaDeNidosTrampaForm, FechaDeNidoTrampaForm } from "../../../components/apiary/NidosTrampaForms";

export const dynamic = "force-dynamic";

/**
 * Los nidos trampa de un meliponario (ADR-202): cuáles hay, desde cuándo, y registrar los que falten.
 *
 * Tienen página propia porque no son colmenas: en la ficha del sitio cuentan aparte, con su línea.
 */
export default async function NidosTrampaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const t = await getTranslations("Apiary");

  let sitio;
  try {
    sitio = await getApiaryDetail(user.userAccountId, id);
  } catch (error) {
    if (error instanceof ApiaryAccessError) notFound();
    throw error;
  }
  // En un apiario de Apis no hay nidos trampa, y el servicio los rechaza: la página no existe ahí.
  if (!admiteNidosTrampa(sitio.locationType)) notFound();

  const nidos = sitio.hives.filter(esNidoTrampa);
  const puedeGestionar = (await permissionKeysAnywhere(user.userAccountId)).has("apiary:manage");
  const projects = puedeGestionar ? await getManageableApiaryProjects(user.userAccountId) : [];

  return (
    <div className="nn-apiary-page">
      <header className="nn-apiary-header">
        <div>
          <Link href={`/apiaries/${sitio.id}`}>← {sitio.name}</Link>
          <span className="nn-badge">{t("badge")}</span>
          <h1>{t("nidosTrampaHeading")}</h1>
          <p>{t("nidosTrampaIntro")}</p>
        </div>
      </header>

      <section className="nn-section">
        <h2>{t("nidosTrampaCount", { count: nidos.length })}</h2>
        {nidos.length > 0 ? (
          <div className="nn-grid">
            {nidos.map((nido) => {
              const puesta = nido.installedAt?.toISOString().slice(0, 10) ?? null;
              return (
                <article key={nido.id} className="nn-card">
                  <h3>
                    <Link href={`/apiaries/${sitio.id}/hives/${nido.id}`}>{nido.identifier}</Link>
                  </h3>
                  <p className={puesta ? "nn-detail-meta" : "nn-vital-sin-registro"}>
                    {puesta ? t("nidoTrampaPuestaEl", { fecha: puesta }) : t("nidoTrampaSinFecha")}
                  </p>
                  {puedeGestionar ? (
                    <details>
                      <summary>{t(puesta ? "nidoTrampaCorregirFecha" : "nidoTrampaAnadirFecha")}</summary>
                      <FechaDeNidoTrampaForm hiveId={nido.id} installedAt={puesta} />
                    </details>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : null}
      </section>

      {puedeGestionar ? (
        <section className="nn-section">
          <h2>{t("nidoTrampaAltaHeading")}</h2>
          <AltaDeNidosTrampaForm locationId={sitio.id} projects={projects} />
        </section>
      ) : null}
    </div>
  );
}
```

- [ ] **Paso 5: las pantallas que ya existen.** Ficha del sitio: `const colmenas = apiary.hives.filter((h) => !esNidoTrampa(h))`
  y usarla en lugar de `apiary.hives` en los vitales, las tarjetas, el manejo en lote y el traslado; tras las
  tarjetas, si el sitio admite nidos trampa, la línea con su número y su enlace. Lista: filtrar en `cajas` y en
  `hiveCount`, y decir los nidos trampa si los hay. Ficha de la caja: `esNidoTrampa(hive)` devuelve pronto la
  ficha corta, antes de las lecturas de la colonia; `cajasDelApiario` sin trampas; y en una caja normal sin
  ninguna colonia de un meliponario, «Corregir el sistema». Visita: `sinNidosTrampa` en los dos formularios.
- [ ] **Paso 6: los textos**, en español e inglés.
- [ ] **Paso 7:** las pruebas, `npx tsc --noEmit`, `npm run build`; commit; flip-test (el filtro de cada pantalla,
  la rama de la ficha, el aviso de la visita).

---

### Tarea 5: inventarios, ADR, compuerta, navegador y PR

- [ ] `scripts/rutas-declaradas.mjs`, el número fijado en `tests/inventario-de-rutas.test.ts` y las cifras de
  `docs/arquitectura/inventario-de-acceso.md`, **con lo que midan los guiones**, no a mano.
- [ ] ADR-202 al final de `docs/architecture/DECISIONS.md`, tras comprobar que sigue libre en `origin/main`.
- [ ] Compuerta entera, sin canalizar, cada paso con su código: `npm run verify`; carril hermético; carril con
  base sobre una `nectar_ci_*` nueva; `npm run build`. Leer la línea `Test Files`.
- [ ] En el navegador, contra una base desechable sembrada: crear un meliponario, tres nidos trampa sin fecha,
  añadir una fecha, un rechazo que conserva lo escrito, la ficha de una trampa y los números del sitio intactos.
- [ ] Revisión adversaria del diff, con la compuerta ya terminada. Arreglar, repetir compuerta.
- [ ] Contar el stat, empujar, comparar `HEAD` con `@{u}`, abrir el PR y seguir su CI. **No fusionar.**

## Lo que cambió al construirlo

Los bloques de arriba son el plan tal como se escribió; donde difieren, manda el código.

- `NidoTrampaInvalido` y `exigeDiaNoFuturo` viven en `lib/apiary/reglasDeNidosTrampa.ts`, no en `nidosTrampa.ts`: la
  regla la importan los lectores, y `acciones-traducen-sus-errores` exigía entonces una frase a acciones que no la lanzan.
- El ayudante de la consulta a vecinos se llama `ambitosDelSitio`, y su prueba usa las dos órdenes de alta: con una
  sola, que cayera dependía de qué fila devolviera antes Postgres.
- `corregirSistemaDeCaja` y `createColony` bloquean la fila de la caja (`FOR UPDATE` y `FOR SHARE`), con una prueba de
  carrera en cada sentido.
- La ficha del sitio enlaza la página también sin ningún nido, si el sitio los admite y quien mira gestiona.
- Se añadió `tests/arquitectura/codigos-de-nido-trampa-tienen-frase.test.ts`.
- **Visto de camino y fuera de este PR:** la ficha del sitio da página de error a quien sólo tiene ámbito de proyecto
  (`alzas.ts:145`, `cera.ts:28` y `:166` autorizan sólo por lugar). Es anterior y no depende de los nidos trampa.

## Autorrevisión contra la especificación

| sección de la especificación (PR 1) | tarea |
|---|---|
| Datos; la regla escrita una vez | 1 |
| Qué lectores cambian; los que no | 2 (servicios y guardia), 4 (pantallas) |
| Consulta a vecinos con todos los proyectos | 3 |
| Dar de alta; fecha opcional y corregible; corregir el sistema | 3 y 4 |
| La ficha de una trampa | 4 |
| Lo que una trampa rechaza | 3 |
| El aviso al contar | 4 |
| Pruebas que mandan (PR 1) | 2, 3 y 4 |
