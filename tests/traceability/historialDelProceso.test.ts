/**
 * El «Historial» del lote incluye el PROCESO QUE LO CUBRE, y NO incluye sus ENSAYOS.
 * `PENDING_IMPLEMENTATIONS/023`.
 *
 * - `lot_process` (y `lot_process_intervention`, `lot_process_return`): el proceso se abre sobre la cereza y
 *   CUBRE a los lotes que salen de ella. Decisión de Daniel del 2026-10-12: entra **toda la cadena** que
 *   devuelve `procesoQueCubre`, aunque se abriera en un lote de origen. Preguntarlo por `lotId` perdería la
 *   primera generación, que es lo que `tests/arquitectura/proceso-por-el-resolvedor.test.ts` prohíbe.
 * - `treatment_batch` (y sus etapas, `processing_stage`): la historia de un ensayo sobre el lote. Decisión de
 *   Daniel del 2026-10-14: **no va aquí** («No, en su pantalla»), tampoco para quien puede ver investigación.
 *
 * **El montaje imita `bodegaConProceso.test.ts`:** el proceso se abre sobre la cereza A con una fecha
 * anterior a la transformación que saca B, así que lo que se pide es la ficha de B y el proceso es de A.
 *
 * **Dos límites de «toda la cadena»**, cada uno con su caso al final:
 * - de un proceso que vive en un lote que quien mira no puede ver no entra nada, y la ficha avisa: la regla de
 *   `coberturaDelLote`;
 * - de las devoluciones a secado entran las que abrieron un proceso que cubre a ESTE lote, no las de sus
 *   hermanas, aunque partieran del mismo proceso cerrado.
 *
 * **Las filas, y ninguna sobra:**
 * - el gerente y el operario ven en B el proceso de A y su intervención;
 * - el ensayo de B y su etapa **no** aparecen ni para el gerente, que sí puede ver investigación: así la
 *   ausencia no es un permiso que falta. En el mismo caso, el proceso SÍ aparece;
 * - *control negativo*: un proceso de un lote ajeno, sin parentesco, no aparece en B;
 * - *control positivo*: las filas existen en la tabla, para que un «no aparece» no se lea como «no se escribió».
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../../lib/db";
import { requireResearchAccess } from "../../lib/research/access";
import { createLot, getLotDetail, recordTransformation, TraceabilityAccessError } from "../../lib/traceability/lots";
import { cerrarProceso, devolverASecado, registrarIntervencion, CATALOGO_MOTIVO_DEVOLUCION } from "../../lib/traceability/lotProcess";
import { recordMeasurement } from "../../lib/traceability/measurements";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";
import { abrirProcesoDePrueba, borrarProcesosDeLotesDonde } from "../helpers/procesoDePrueba";
import { createTestOrganization, deleteTestOrganizations } from "../helpers/testOrganization";

const RUN_ID = `histpr-${Date.now()}`;
const MARCA = `TEST ${RUN_ID}`;

let organizationId: string;
let projectId: string;
let gerente: string;
let operario: string;
let loteB: string;
let procesoDeA: string;
let intervencion: string;
let ensayo: string;
let etapa: string;
let procesoAjeno: string;

async function cuenta(nombre: string, perfil: string, scopeId: string) {
  const persona = await prisma.person.create({
    data: { givenName: "TEST", familyName: nombre, displayName: `${MARCA} ${nombre}`, locale: "es" },
  });
  const id = (await prisma.userAccount.create({ data: { personId: persona.id, authProvider: "credentials", status: "active" } })).id;
  const rol = await prisma.roleProfile.findUniqueOrThrow({ where: { name: perfil } });
  await prisma.assignment.create({ data: { userAccountId: id, roleProfileId: rol.id, scopeId } });
  return id;
}

const tipos = async (quien: string) => new Set((await getLotDetail(quien, loteB)).auditEvents.map((e) => `${e.entityType}:${e.entityId}`));

/** La ficha de `lote` como la ve `quien`: los sujetos de su historial y si avisa de que falta un proceso. */
async function historial(quien: string, lote: string) {
  const detalle = await getLotDetail(quien, lote);
  return {
    vistos: new Set(detalle.auditEvents.map((e) => `${e.entityType}:${e.entityId}`)),
    conProcesoOculto: detalle.historialConProcesoOculto,
  };
}

/** Una cereza con su propio proceso, abierto el 1 de marzo. Los dos casos del final parten de una. */
async function cerezaConProceso(codigo: string) {
  const id = (await createLot(gerente, { lotCode: `${RUN_ID}-${codigo}`, lotType: "cherry", organizationId, projectId })).id;
  const proceso = (await abrirProcesoDePrueba(gerente, id, { startedAt: new Date("2026-03-01T12:00:00Z") })).id;
  return { id, proceso };
}

/** Cierra por humedad en el objetivo: el único cierre desde el que se puede devolver a secado. La lectura es del día antes. */
async function cerrarPorHumedad(lotId: string, lotProcessId: string, cierre = new Date("2026-03-10T12:00:00Z")) {
  const medicion = await recordMeasurement(gerente, {
    lotId, variable: "moisture", value: 11, unit: "%", occurredAt: new Date(cierre.getTime() - 24 * 60 * 60 * 1000), provenanceClass: "measured_fact",
  });
  await cerrarProceso(gerente, { lotProcessId, endedAt: cierre, closingMoistureMeasurementId: medicion.id });
}

async function devolver(lotId: string, ocurrioEn = new Date("2026-03-12T12:00:00Z")) {
  const motivo = await prisma.variableCatalogValue.findFirstOrThrow({
    where: { value: "error_de_medicion", catalog: { key: CATALOGO_MOTIVO_DEVOLUCION } },
    select: { id: true },
  });
  return devolverASecado(gerente, { lotId, motivoValueId: motivo.id, ocurrioEn });
}

/**
 * Mueve `lote` a una parcela nueva y devuelve una cuenta asignada a esa parcela y a nada más: ve ese lote y ninguno de
 * sus orígenes. La única escritura cruda del archivo sobre un lote: la salida hereda el proyecto y la parcela de su
 * entrada, y ningún servicio mueve un lote de parcela.
 */
async function quienSoloVe(lote: string, nombre: string) {
  const parcela = (await prisma.location.create({
    data: { locationType: "plot", name: `${MARCA} parcela ${nombre}`, organizationId, status: "approved", classification: "internal" },
  })).id;
  await prisma.lot.update({ where: { id: lote }, data: { locationId: parcela } });
  const scope = await prisma.scope.create({ data: { scopeType: "location", scopeRefId: parcela } });
  return cuenta(nombre, "Farm Operator", scope.id);
}

beforeAll(async () => {
  organizationId = await createTestOrganization(RUN_ID);
  projectId = (await prisma.project.create({ data: { name: `${MARCA} proyecto`, status: "approved", classification: "internal" } })).id;
  const scope = await prisma.scope.create({ data: { scopeType: "project", scopeRefId: projectId } });
  gerente = await cuenta("Gerente", "Farm Manager", scope.id);
  operario = await cuenta("Operario", "Farm Operator", scope.id);

  const loteA = (await createLot(gerente, { lotCode: `${RUN_ID}-A`, lotType: "cherry", organizationId, projectId })).id;
  const paso = await recordTransformation(gerente, {
    transformationType: "stage_change", occurredAt: new Date("2026-03-02T12:00:00Z"), provenanceClass: "original_record",
    inputs: [{ lotId: loteA, quantity: null, unit: null }],
    outputs: [{ lotCode: `${RUN_ID}-B`, lotType: "processing", quantity: null, unit: null }],
  });
  loteB = paso.outputLots[0]!.id;
  procesoDeA = (await abrirProcesoDePrueba(gerente, loteA, { startedAt: new Date("2026-03-01T12:00:00Z") })).id;

  const valor = await prisma.variableCatalogValue.findFirstOrThrow({ where: { catalog: { key: "condicion_oxigeno" } }, select: { id: true } });
  intervencion = (await registrarIntervencion(gerente, { lotProcessId: procesoDeA, catalogValueId: valor.id, occurredAt: new Date("2026-03-01T18:00:00Z") })).id;

  // El ensayo sobre B: protocolo, versión, ensayo y una etapa. Su auditoría se escribe aquí porque lo
  // que se prueba es la LECTURA; las escrituras de investigación tienen sus propias pruebas.
  const protocolo = await prisma.protocol.create({ data: { name: `${MARCA} protocolo` } });
  const version = await prisma.protocolVersion.create({ data: { protocolId: protocolo.id, version: 1 } });
  ensayo = (await prisma.treatmentBatch.create({
    data: { protocolVersionId: version.id, lotId: loteB, projectId, batchLabel: `${RUN_ID}-T1`, startedAt: new Date("2026-03-03"), provenanceClass: "original_record" },
  })).id;
  etapa = (await prisma.processingStage.create({ data: { treatmentBatchId: ensayo, name: "fermentación", sequenceOrder: 1, startedAt: new Date("2026-03-03") } })).id;
  await prisma.auditEvent.createMany({
    data: [
      { actorUserAccountId: gerente, operation: "treatment_batch.create", entityType: "treatment_batch", entityId: ensayo, sourceInterface: RUN_ID },
      { actorUserAccountId: gerente, operation: "processing_stage.create", entityType: "processing_stage", entityId: etapa, sourceInterface: RUN_ID },
    ],
  });

  // El control negativo: un proceso abierto en un lote SIN parentesco con B.
  const loteAjeno = (await createLot(gerente, { lotCode: `${RUN_ID}-ajeno`, lotType: "cherry", organizationId, projectId })).id;
  procesoAjeno = (await abrirProcesoDePrueba(gerente, loteAjeno)).id;
}, 60000);

/** Todo se descubre por la marca. La auditoría va antes que las cuentas: su actor es `SET NULL`. */
afterAll(async () => {
  const lotes = await prisma.lot.findMany({ where: { lotCode: { startsWith: RUN_ID } }, select: { id: true } });
  const loteIds = lotes.map((l) => l.id);
  const procesos = loteIds.length ? await prisma.lotProcess.findMany({ where: { lotId: { in: loteIds } }, select: { id: true } }) : [];
  const intervenciones = procesos.length
    ? await prisma.lotProcessIntervention.findMany({ where: { lotProcessId: { in: procesos.map((p) => p.id) } }, select: { id: true } })
    : [];
  const ensayos = loteIds.length ? await prisma.treatmentBatch.findMany({ where: { lotId: { in: loteIds } }, select: { id: true, protocolVersionId: true } }) : [];
  const etapas = ensayos.length ? await prisma.processingStage.findMany({ where: { treatmentBatchId: { in: ensayos.map((e) => e.id) } }, select: { id: true } }) : [];
  const auditables = [...intervenciones, ...ensayos, ...etapas].map((x) => x.id);
  if (auditables.length) await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ entityId: { in: auditables } }) });
  if (etapas.length) await prisma.processingStage.deleteMany({ where: assertDefinedWhere({ id: { in: etapas.map((e) => e.id) } }) });
  if (ensayos.length) {
    await prisma.treatmentBatch.deleteMany({ where: assertDefinedWhere({ id: { in: ensayos.map((e) => e.id) } }) });
    await prisma.protocolVersion.deleteMany({ where: assertDefinedWhere({ id: { in: ensayos.map((e) => e.protocolVersionId) } }) });
  }
  await prisma.protocol.deleteMany({ where: assertDefinedWhere({ name: `${MARCA} protocolo` }) });
  if (loteIds.length) await borrarProcesosDeLotesDonde({ id: { in: loteIds } });
  // Después de los procesos: la medición que cierra uno está referenciada con RESTRICT.
  if (loteIds.length) await prisma.measurement.deleteMany({ where: assertDefinedWhere({ lotId: { in: loteIds } }) });
  const transformaciones = loteIds.length
    ? await prisma.lotTransformation.findMany({ where: { OR: [{ inputs: { some: { lotId: { in: loteIds } } } }, { outputs: { some: { lotId: { in: loteIds } } } }] }, select: { id: true } })
    : [];
  const tIds = transformaciones.map((t) => t.id);
  if (tIds.length) {
    await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ entityType: "lot_transformation", entityId: { in: tIds } }) });
    await prisma.lotTransformationInput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: tIds } }) });
    await prisma.lotTransformationOutput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: tIds } }) });
    await prisma.lotTransformation.deleteMany({ where: assertDefinedWhere({ id: { in: tIds } }) });
  }
  if (loteIds.length) {
    await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ entityType: "lot", entityId: { in: loteIds } }) });
    await prisma.quantityEvent.deleteMany({ where: assertDefinedWhere({ lotId: { in: loteIds } }) });
    await prisma.lot.deleteMany({ where: assertDefinedWhere({ id: { in: loteIds } }) });
  }
  const personas = await prisma.person.findMany({ where: { displayName: { startsWith: MARCA } }, select: { userAccount: { select: { id: true } } } });
  const cuentas = personas.flatMap((p) => (p.userAccount ? [p.userAccount.id] : []));
  if (cuentas.length) {
    await prisma.assignment.deleteMany({ where: assertDefinedWhere({ userAccountId: { in: cuentas } }) });
    // Lo demás que firmaron (mediciones, cierres): borrar la cuenta antes lo dejaría sin actor.
    await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ actorUserAccountId: { in: cuentas } }) });
    await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: { in: cuentas } }) });
  }
  await prisma.person.deleteMany({ where: assertDefinedWhere({ displayName: { startsWith: MARCA } }) });
  const parcelas = (await prisma.location.findMany({ where: { name: { startsWith: MARCA } }, select: { id: true } })).map((p) => p.id);
  if (parcelas.length) {
    await prisma.scope.deleteMany({ where: assertDefinedWhere({ scopeType: "location" as const, scopeRefId: { in: parcelas } }) });
    await prisma.location.deleteMany({ where: assertDefinedWhere({ id: { in: parcelas } }) });
  }
  if (projectId) {
    await prisma.scope.deleteMany({ where: assertDefinedWhere({ scopeType: "project" as const, scopeRefId: projectId }) });
    await prisma.project.deleteMany({ where: assertDefinedWhere({ id: projectId }) });
  }
  await deleteTestOrganizations(RUN_ID);
}, 60000);

describe("el historial del lote incluye el proceso que lo cubre, y no sus ensayos", () => {
  it("control positivo: las filas existen en la tabla", async () => {
    const filas = await prisma.auditEvent.findMany({
      where: { entityId: { in: [procesoDeA, intervencion, ensayo, etapa, procesoAjeno] } },
      select: { entityType: true, entityId: true },
    });
    const vistas = new Set(filas.map((f) => `${f.entityType}:${f.entityId}`));
    for (const k of [`lot_process:${procesoDeA}`, `lot_process_intervention:${intervencion}`, `treatment_batch:${ensayo}`, `processing_stage:${etapa}`, `lot_process:${procesoAjeno}`]) {
      expect(vistas, k).toContain(k);
    }
  });

  it("el gerente y el operario ven en B el proceso de A y su intervención", async () => {
    for (const quien of [gerente, operario]) {
      const vistos = await tipos(quien);
      expect(vistos).toContain(`lot_process:${procesoDeA}`);
      expect(vistos).toContain(`lot_process_intervention:${intervencion}`);
    }
  });

  it("un ensayo no aparece en el historial del lote, ni para quien puede ver investigación", async () => {
    // Sin este control, «no aparece» podría ser sólo que a quien mira le falta el permiso.
    await expect(requireResearchAccess(gerente, "view", [{ projectId }])).resolves.toBeUndefined();

    const vistos = await tipos(gerente);
    // Y éste: la lectura sí trae historial, así que la ausencia de abajo no es un historial vacío.
    expect(vistos).toContain(`lot_process:${procesoDeA}`);
    expect(vistos).toContain(`lot_process_intervention:${intervencion}`);
    expect(vistos).not.toContain(`treatment_batch:${ensayo}`);
    expect(vistos).not.toContain(`processing_stage:${etapa}`);
  });

  it("control negativo: el proceso de un lote sin parentesco no aparece", async () => {
    expect(await tipos(gerente)).not.toContain(`lot_process:${procesoAjeno}`);
  });

  it("quien ve la parte y no el lote de origen no recibe nada del proceso de origen, sí lo suyo, y la ficha avisa", async () => {
    const origen = await cerezaConProceso("D");
    const valor = await prisma.variableCatalogValue.findFirstOrThrow({ where: { catalog: { key: "condicion_oxigeno" } }, select: { id: true } });
    const delOrigen = (await registrarIntervencion(gerente, { lotProcessId: origen.proceso, catalogValueId: valor.id, occurredAt: new Date("2026-03-01T18:00:00Z") })).id;
    const paso = await recordTransformation(gerente, {
      transformationType: "stage_change", occurredAt: new Date("2026-03-02T12:00:00Z"), provenanceClass: "original_record",
      inputs: [{ lotId: origen.id, quantity: null, unit: null }],
      outputs: [{ lotCode: `${RUN_ID}-E`, lotType: "processing", quantity: null, unit: null }],
    });
    const parte = paso.outputLots[0]!.id;
    await cerrarPorHumedad(origen.id, origen.proceso);

    const soloParte = await quienSoloVe(parte, "SoloParte");
    // La continuación vive en la parte: ése es el proceso que `soloParte` sí puede ver.
    const { continuacion, devolucion } = await devolver(parte);

    // Control de los permisos: sin éste, «no recibe» podría ser que ve los dos lotes, o ninguno.
    await expect(getLotDetail(soloParte, origen.id)).rejects.toThrow(TraceabilityAccessError);
    const recortado = await historial(soloParte, parte);
    expect(recortado.vistos).toContain(`lot_process:${continuacion.id}`);
    expect(recortado.vistos).toContain(`lot_process_return:${devolucion.id}`);
    expect(recortado.vistos).not.toContain(`lot_process:${origen.proceso}`);
    expect(recortado.vistos).not.toContain(`lot_process_intervention:${delOrigen}`);
    expect(recortado.conProcesoOculto).toBe(true);

    // Control: quien ve los dos lotes recibe las cuatro, y sin aviso.
    const entero = await historial(gerente, parte);
    for (const k of [`lot_process:${origen.proceso}`, `lot_process_intervention:${delOrigen}`, `lot_process:${continuacion.id}`, `lot_process_return:${devolucion.id}`]) {
      expect(entero.vistos, k).toContain(k);
    }
    expect(entero.conProcesoOculto).toBe(false);
  }, 30000);

  it("de una devolución hecha en un lote que no se ve no sale nada, tampoco cuando la parte tiene la suya", async () => {
    // El origen se devuelve a secado y se vuelve a cerrar; la parte que sale de él se devuelve por su cuenta. Sin la
    // segunda devolución no habría proceso visible y la consulta de devoluciones ni se haría.
    const origen = await cerezaConProceso("H");
    await cerrarPorHumedad(origen.id, origen.proceso);
    const enElOrigen = await devolver(origen.id);
    await cerrarPorHumedad(origen.id, enElOrigen.continuacion.id, new Date("2026-03-14T12:00:00Z"));
    const paso = await recordTransformation(gerente, {
      transformationType: "stage_change", occurredAt: new Date("2026-03-15T12:00:00Z"), provenanceClass: "original_record",
      inputs: [{ lotId: origen.id, quantity: null, unit: null }],
      outputs: [{ lotCode: `${RUN_ID}-I`, lotType: "processing", quantity: null, unit: null }],
    });
    const parte = paso.outputLots[0]!.id;
    const soloParte = await quienSoloVe(parte, "SoloParteDevuelta");
    const enLaParte = await devolver(parte, new Date("2026-03-16T12:00:00Z"));

    await expect(getLotDetail(soloParte, origen.id)).rejects.toThrow(TraceabilityAccessError);
    const recortado = await historial(soloParte, parte);
    // Control: la suya sí sale, así que la consulta de devoluciones se hizo.
    expect(recortado.vistos).toContain(`lot_process_return:${enLaParte.devolucion.id}`);
    expect(recortado.vistos).not.toContain(`lot_process_return:${enElOrigen.devolucion.id}`);
    expect(recortado.vistos).not.toContain(`lot_process:${enElOrigen.continuacion.id}`);
    expect(recortado.conProcesoOculto).toBe(true);

    // Control: quien ve los dos lotes recibe las dos devoluciones.
    const entero = await historial(gerente, parte);
    expect(entero.vistos).toContain(`lot_process_return:${enElOrigen.devolucion.id}`);
    expect(entero.vistos).toContain(`lot_process_return:${enLaParte.devolucion.id}`);
  }, 30000);

  it("la devolución a secado de una parte sale en ella y no en su hermana", async () => {
    const origen = await cerezaConProceso("F");
    await cerrarPorHumedad(origen.id, origen.proceso);
    const division = await recordTransformation(gerente, {
      transformationType: "split", occurredAt: new Date("2026-03-11T12:00:00Z"), provenanceClass: "original_record",
      inputs: [{ lotId: origen.id, quantity: null, unit: null }],
      outputs: ["G1", "G2"].map((s) => ({ lotCode: `${RUN_ID}-${s}`, lotType: "processing" as const, quantity: null, unit: null })),
    });
    const [devuelta, hermana] = division.outputLots.map((l) => l.id);
    const { continuacion, devolucion } = await devolver(devuelta!);

    const enLaDevuelta = await historial(gerente, devuelta!);
    expect(enLaDevuelta.vistos).toContain(`lot_process_return:${devolucion.id}`);
    expect(enLaDevuelta.vistos).toContain(`lot_process:${continuacion.id}`);

    const enLaHermana = await historial(gerente, hermana!);
    // Control: la hermana sí lee el proceso de origen, así que la ausencia de abajo no es un historial sin proceso.
    expect(enLaHermana.vistos).toContain(`lot_process:${origen.proceso}`);
    expect(enLaHermana.vistos).not.toContain(`lot_process_return:${devolucion.id}`);
    expect(enLaHermana.vistos).not.toContain(`lot_process:${continuacion.id}`);
  }, 30000);
});
