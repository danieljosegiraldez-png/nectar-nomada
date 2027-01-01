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
import { esNidoTrampa } from "./nidosTrampa";
import { exigeDiaNoFuturo, NidoTrampaInvalido } from "./reglasDeNidosTrampa";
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
 *
 * **Un recuento de cajas ya escrito no la impide**, y puede dejar de cuadrar: quien contó tres con la trampa
 * contó bien, y ahora el sistema dice dos. El aviso se va con el siguiente recuento, y la ayuda lo dice.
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
