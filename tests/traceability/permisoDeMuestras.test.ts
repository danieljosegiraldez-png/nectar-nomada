/**
 * Las muestras de un lote exigen el permiso de MUESTRAS, no sólo el del lote.
 * Decisión de Daniel del 2026-10-12, `PENDING_IMPLEMENTATIONS/005` (dominio `sample`).
 *
 * Cinco operaciones leían o escribían muestras sólo con el permiso del lote. La regla:
 * - **leer** exige `sample:view` **o** `sample:manage`. Aquí `manage` no implica `view`
 *   (`lib/rbac/catalog.ts`), y Farm Manager y Farm Operator sólo tienen `sample:manage`: exigir
 *   `view` les quitaría ver las muestras que toman ellos mismos. Quien no tenga ninguno ve la
 *   ficha del lote SIN muestras.
 * - **escribir** exige `sample:manage`.
 *
 * Las cuentas, y por qué cada una:
 * - `gerente` (Farm Manager) y `operario` (Farm Operator): `sample:manage`. Lo ven y lo hacen todo.
 * - `visor` (Project Viewer): `lot:view` y ningún permiso de muestras. Es el único perfil del
 *   catálogo que pierde algo con esta regla: ve el lote, no sus muestras.
 * - `sinMuestras`: un Farm Operator con un override que le QUITA `sample:manage`. Ningún perfil del
 *   catálogo tiene `lot:manage` sin `sample:manage`, y es la única forma de probar las escrituras.
 *
 * Los controles de las escrituras no esperan éxito, esperan OTRO error: con el permiso, el tueste
 * cae más adelante (la muestra no tiene masa en kg). Así se ve que el guardia no rechaza a todos.
 *
 * Las dos mitades que la primera versión dejó sin cerrar, halladas por una revisión que leyó el
 * código y que aquí se midieron:
 * - **La ficha decía «Aún no se han tomado muestras» a quien no puede verlas.** Filtrar la lista
 *   la deja vacía, y la ficha leía la lista vacía como «no hay». `getLotDetail` devuelve ahora
 *   `puedeVerMuestras`, y la ficha y el informe no pintan la sección cuando es falso.
 * - **«Muestras pendientes de cata» seguía enseñando los códigos con sólo `lot:view`.**
 *   `getActiveOperations` filtra ahora por el mismo permiso, y lo hace en la consulta, antes del
 *   tope de 50: filtrar después dejaría a quien ve un proyecto como visor y otro como gestor sin
 *   las del segundo, tapadas por las 50 más nuevas del primero.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../../lib/db";
import { getActiveOperations, getLotDetail, TraceabilityAccessError } from "../../lib/traceability/lots";
import { correctMeasurement, inspeccionesParaMedicion, recordMeasurement } from "../../lib/traceability/measurements";
import { listGreenSamplesForRoast, recordRoastSession } from "../../lib/traceability/roasting";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";
import { createTestOrganization, deleteTestOrganizations } from "../helpers/testOrganization";

const RUN_ID = `permmuestra-${Date.now()}`;
const MARCA = `TEST ${RUN_ID}`;

let projectId: string;
let gerente: string;
let operario: string;
let visor: string;
let sinMuestras: string;
let lote: string;
let muestra: string;
let medicion: string;
/** La del control de la corrección, aparte: si compartiera `medicion`, el orden de las pruebas decidiría el resultado. */
let medicionDelControl: string;
let secado: string;
let inspeccion: string;
/** Un lote sin ninguna muestra: lo único que la ficha puede decirle de verdad a quien las ve es «no hay». */
let loteSinMuestras: string;
/** Un lote cuya única muestra es confidencial: la ven pocos, aunque el lote lo vea cualquiera de su proyecto. */
let loteConMuestraConfidencial: string;
let muestraConfidencial: string;
/** Farm Operator con la autorización `clear_confidential` añadida a mano: el control de la clasificación. */
let operarioConfidencial: string;
/** Visor de un proyecto (V) y gestor de otro (M): el caso en que filtrar DESPUÉS del tope pierde muestras. */
let mixto: string;
let muestraDelGestor: string;
const proyectosExtra: string[] = [];
const MUESTRAS_DEL_VISOR = 51;

async function cuenta(nombre: string, perfil: string, scopeId: string) {
  const persona = await prisma.person.create({
    data: { givenName: "TEST", familyName: nombre, displayName: `${MARCA} ${nombre}`, locale: "es" },
  });
  const id = (await prisma.userAccount.create({ data: { personId: persona.id, authProvider: "credentials", status: "active" } })).id;
  const rol = await prisma.roleProfile.findUniqueOrThrow({ where: { name: perfil } });
  const asignacion = await prisma.assignment.create({ data: { userAccountId: id, roleProfileId: rol.id, scopeId } });
  return { id, asignacion: asignacion.id };
}

const noAccesoAMuestras = async (p: Promise<unknown>) => {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(TraceabilityAccessError);
  expect((e as Error).message).toBe("no_sample_access");
};

beforeAll(async () => {
  const organizationId = await createTestOrganization(RUN_ID);
  projectId = (await prisma.project.create({ data: { name: `${MARCA} proyecto`, status: "approved", classification: "internal" } })).id;
  const scope = await prisma.scope.create({ data: { scopeType: "project", scopeRefId: projectId } });
  gerente = (await cuenta("Gerente", "Farm Manager", scope.id)).id;
  operario = (await cuenta("Operario", "Farm Operator", scope.id)).id;
  visor = (await cuenta("Visor", "Project Viewer", scope.id)).id;
  const sin = await cuenta("SinMuestras", "Farm Operator", scope.id);
  sinMuestras = sin.id;
  const samplePermiso = await prisma.permission.findFirstOrThrow({ where: { resourceType: "sample", action: "manage" } });
  await prisma.assignmentPermissionOverride.create({ data: { assignmentId: sin.asignacion, permissionId: samplePermiso.id, effect: "deny" } });

  lote = (await prisma.lot.create({ data: { lotCode: `${RUN_ID}-L`, lotType: "green", organizationId, projectId } })).id;
  muestra = (await prisma.sample.create({
    data: { sampleCode: `${RUN_ID}-S`, sampleType: "green", sourceLotId: lote, projectId, materialState: "GREEN" },
  })).id;
  medicion = (await recordMeasurement(gerente, {
    lotId: lote, sampleId: muestra, variable: "temperature" as never, value: 21, unit: "C", occurredAt: new Date("2026-09-01T09:00:00Z"), provenanceClass: "measured_fact",
  })).id;

  medicionDelControl = (await recordMeasurement(gerente, {
    lotId: lote, sampleId: muestra, variable: "temperature" as never, value: 20, unit: "C", occurredAt: new Date("2026-09-01T08:00:00Z"), provenanceClass: "measured_fact",
  })).id;

  secado = (await prisma.dryingRun.create({ data: { startedAt: new Date("2026-09-02T09:00:00Z"), method: MARCA } })).id;
  await prisma.lotTransformation.create({
    data: { transformationType: "stage_change", occurredAt: new Date("2026-09-02T09:00:00Z"), provenanceClass: "original_record", dryingRunId: secado, inputs: { create: [{ lotId: lote }] } },
  });
  inspeccion = (await prisma.samplingEvent.create({ data: { occurredAt: new Date("2026-09-03T09:00:00Z"), dryingRunId: secado } })).id;

  loteSinMuestras = (await prisma.lot.create({ data: { lotCode: `${RUN_ID}-L0`, lotType: "green", organizationId, projectId } })).id;

  // Su muestra es `confidential` y el lote `internal`: `samples.ts` copia el proyecto y la ubicación del lote
  // a la muestra, pero NO su clasificación, así que las dos pueden divergir.
  loteConMuestraConfidencial = (await prisma.lot.create({ data: { lotCode: `${RUN_ID}-LC`, lotType: "green", organizationId, projectId } })).id;
  muestraConfidencial = (await prisma.sample.create({
    data: { sampleCode: `${RUN_ID}-SC`, sampleType: "green", sourceLotId: loteConMuestraConfidencial, projectId, materialState: "GREEN", classification: "confidential" },
  })).id;
  const conAutorizacion = await cuenta("OperarioConfidencial", "Farm Operator", scope.id);
  operarioConfidencial = conAutorizacion.id;
  const confidencial = await prisma.permission.findFirstOrThrow({ where: { resourceType: "classification", action: "clear_confidential" } });
  await prisma.assignmentPermissionOverride.create({
    data: { assignmentId: conAutorizacion.asignacion, permissionId: confidencial.id, effect: "grant", reason: `${MARCA}: control de la clasificación` },
  });

  // El visor de V y gestor de M. Las 51 muestras de V son MÁS NUEVAS que la de M: con el tope de 50 de la
  // lista, filtrar después de cortar deja a M sin ninguna.
  const proyectoM = (await prisma.project.create({ data: { name: `${MARCA} proyecto M`, status: "approved", classification: "internal" } })).id;
  const proyectoV = (await prisma.project.create({ data: { name: `${MARCA} proyecto V`, status: "approved", classification: "internal" } })).id;
  proyectosExtra.push(proyectoM, proyectoV);
  const ambitoM = await prisma.scope.create({ data: { scopeType: "project", scopeRefId: proyectoM } });
  const ambitoV = await prisma.scope.create({ data: { scopeType: "project", scopeRefId: proyectoV } });
  const visorDeV = await cuenta("Mixto", "Project Viewer", ambitoV.id);
  mixto = visorDeV.id;
  const rolGestor = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Farm Manager" } });
  await prisma.assignment.create({ data: { userAccountId: mixto, roleProfileId: rolGestor.id, scopeId: ambitoM.id } });
  const loteM = (await prisma.lot.create({ data: { lotCode: `${RUN_ID}-LM`, lotType: "green", organizationId, projectId: proyectoM } })).id;
  const loteV = (await prisma.lot.create({ data: { lotCode: `${RUN_ID}-LV`, lotType: "green", organizationId, projectId: proyectoV } })).id;
  muestraDelGestor = (await prisma.sample.create({
    data: { sampleCode: `${RUN_ID}-SM`, sampleType: "green", sourceLotId: loteM, projectId: proyectoM, materialState: "GREEN" },
  })).id;
  await prisma.sample.createMany({
    data: Array.from({ length: MUESTRAS_DEL_VISOR }, (_, i) => ({
      sampleCode: `${RUN_ID}-SV${i}`, sampleType: "green", sourceLotId: loteV, projectId: proyectoV, materialState: "GREEN" as const,
    })),
  });
}, 60000);

/** Todo se descubre por la marca. La auditoría va antes que las cuentas: su actor es `SET NULL`. */
afterAll(async () => {
  const lotes = await prisma.lot.findMany({ where: { lotCode: { startsWith: RUN_ID } }, select: { id: true } });
  const loteIds = lotes.map((l) => l.id);
  const medidas = loteIds.length ? await prisma.measurement.findMany({ where: { lotId: { in: loteIds } }, select: { id: true } }) : [];
  if (medidas.length) {
    await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ entityId: { in: medidas.map((m) => m.id) } }) });
    await prisma.measurement.updateMany({ where: assertDefinedWhere({ id: { in: medidas.map((m) => m.id) } }), data: { correctsId: null } });
    await prisma.measurement.deleteMany({ where: assertDefinedWhere({ id: { in: medidas.map((m) => m.id) } }) });
  }
  const secados = await prisma.dryingRun.findMany({ where: { method: MARCA }, select: { id: true } });
  const secadoIds = secados.map((s) => s.id);
  if (secadoIds.length) {
    await prisma.samplingEvent.deleteMany({ where: assertDefinedWhere({ dryingRunId: { in: secadoIds } }) });
    const ts = await prisma.lotTransformation.findMany({ where: { dryingRunId: { in: secadoIds } }, select: { id: true } });
    if (ts.length) {
      await prisma.lotTransformationInput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: ts.map((t) => t.id) } }) });
      await prisma.lotTransformation.deleteMany({ where: assertDefinedWhere({ id: { in: ts.map((t) => t.id) } }) });
    }
    await prisma.dryingRun.deleteMany({ where: assertDefinedWhere({ id: { in: secadoIds } }) });
  }
  await prisma.sample.deleteMany({ where: assertDefinedWhere({ sampleCode: { startsWith: RUN_ID } }) });
  if (loteIds.length) await prisma.lot.deleteMany({ where: assertDefinedWhere({ id: { in: loteIds } }) });
  const personas = await prisma.person.findMany({ where: { displayName: { startsWith: MARCA } }, select: { userAccount: { select: { id: true } } } });
  const cuentas = personas.flatMap((p) => (p.userAccount ? [p.userAccount.id] : []));
  if (cuentas.length) {
    // El override cuelga de la asignación con `onDelete: Cascade`.
    await prisma.assignment.deleteMany({ where: assertDefinedWhere({ userAccountId: { in: cuentas } }) });
    await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: { in: cuentas } }) });
  }
  await prisma.person.deleteMany({ where: assertDefinedWhere({ displayName: { startsWith: MARCA } }) });
  for (const id of [projectId, ...proyectosExtra].filter((p): p is string => Boolean(p))) {
    await prisma.scope.deleteMany({ where: assertDefinedWhere({ scopeType: "project" as const, scopeRefId: id }) });
    await prisma.project.deleteMany({ where: assertDefinedWhere({ id }) });
  }
  await deleteTestOrganizations(RUN_ID);
}, 60000);

describe("leer muestras exige sample:view o sample:manage", () => {
  it("la ficha del lote enseña la muestra a quien tiene sample:manage", async () => {
    expect((await getLotDetail(gerente, lote)).samples.map((s) => s.id)).toContain(muestra);
    expect((await getLotDetail(operario, lote)).samples.map((s) => s.id)).toContain(muestra);
  });

  it("y al visor, que sólo tiene lot:view, le enseña el lote SIN muestras", async () => {
    const ficha = await getLotDetail(visor, lote);
    expect(ficha.lot.id).toBe(lote);
    expect(ficha.samples).toEqual([]);
  });

  it("las muestras verdes para tostar: sí con sample:manage, ninguna al visor", async () => {
    expect((await listGreenSamplesForRoast(gerente, lote)).map((m) => m.id)).toContain(muestra);
    expect(await listGreenSamplesForRoast(visor, lote)).toEqual([]);
  });

  it("las inspecciones de un secado: sí con sample:manage, ninguna sin permiso de muestras", async () => {
    expect((await inspeccionesParaMedicion(operario, lote, secado)).map((i) => i.id)).toContain(inspeccion);
    expect(await inspeccionesParaMedicion(sinMuestras, lote, secado)).toEqual([]);
  });
});

describe("escribir sobre una muestra exige sample:manage", () => {
  const tueste = (quien: string) =>
    recordRoastSession(quien, {
      lotId: lote, sourceSampleId: muestra, purpose: "sample", outputLotCode: `${RUN_ID}-tostado-${quien.slice(0, 6)}`,
      startedAt: new Date("2026-09-04T09:00:00Z"), chargeWeightKg: 0.2, provenanceClass: "original_record",
    });

  it("tostar desde una muestra sin sample:manage se rechaza", async () => {
    await noAccesoAMuestras(tueste(sinMuestras));
  });

  it("control: con sample:manage el tueste llega más lejos y cae por otra razón (la muestra no tiene masa en kg)", async () => {
    const e = await tueste(operario).then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).not.toBe("no_sample_access");
    expect((e as Error).message).toBe("sample_mass_in_kg_required");
  });

  const correccion = { value: 22, unit: "C", occurredAt: new Date("2026-09-01T10:00:00Z"), reason: "TEST corrección", provenanceClass: "measured_fact" as const };

  it("corregir la medición de una muestra sin sample:manage se rechaza", async () => {
    await noAccesoAMuestras(correctMeasurement(sinMuestras, { measurementId: medicion, ...correccion }));
  });

  it("control: con sample:manage la corrección se guarda", async () => {
    const corregida = await correctMeasurement(gerente, { measurementId: medicionDelControl, ...correccion });
    expect(corregida.sampleId).toBe(muestra);
  });
});

/**
 * La ficha del lote filtra las muestras y, si sólo mirara la lista, un visor leería la lista vacía como
 * «Aún no se han tomado muestras de este lote»: una afirmación sobre la finca que no puede sostener.
 * `puedeVerMuestras` le dice a la página (y al informe) si puede hablar de ellas.
 */
describe("la ficha dice si quien mira puede hablar de las muestras del lote", () => {
  const puede = async (quien: string, lot: string) => (await getLotDetail(quien, lot)).puedeVerMuestras;

  it("con muestras en el lote: quien tiene sample:manage puede, y el visor y quien tiene el permiso quitado no", async () => {
    expect(await puede(gerente, lote)).toBe(true);
    expect(await puede(operario, lote)).toBe(true);
    expect(await puede(visor, lote)).toBe(false);
    expect(await puede(sinMuestras, lote)).toBe(false);
  });

  it("con el lote SIN muestras: al gestor se le puede decir «no hay», al visor no", async () => {
    // Es el caso del hallazgo: el visor tampoco ve muestras donde no las hay, y para él la lista vacía no
    // significa «no hay». Si la respuesta dependiera de si existen muestras, la presencia de la sección
    // le diría al visor cuáles lotes las tienen.
    expect((await getLotDetail(gerente, loteSinMuestras)).samples).toEqual([]);
    expect(await puede(gerente, loteSinMuestras)).toBe(true);
    expect((await getLotDetail(visor, loteSinMuestras)).samples).toEqual([]);
    expect(await puede(visor, loteSinMuestras)).toBe(false);
  });

  it("si existen muestras y ninguna es visible por su clasificación, tampoco se dice «no hay»", async () => {
    const sinClave = await getLotDetail(operario, loteConMuestraConfidencial);
    expect(sinClave.samples).toEqual([]);
    expect(sinClave.puedeVerMuestras).toBe(false);
  });

  it("control: con la autorización de clasificación añadida a mano la ve, y la sección se pinta", async () => {
    const conClave = await getLotDetail(operarioConfidencial, loteConMuestraConfidencial);
    expect(conClave.samples.map((s) => s.id)).toEqual([muestraConfidencial]);
    expect(conClave.puedeVerMuestras).toBe(true);
  });
});

/**
 * «Muestras pendientes de cata» de `/lots`: leía las muestras con la visibilidad de `lot:view`, así que
 * el visor veía los códigos de las muestras que la ficha ya le oculta.
 */
describe("las muestras pendientes de cata exigen sample:view o sample:manage", () => {
  const pendientes = async (quien: string) => (await getActiveOperations(quien)).samplesAwaitingSensory.map((s) => s.id);

  it("las ve quien tiene sample:manage", async () => {
    expect(await pendientes(gerente)).toContain(muestra);
    expect(await pendientes(operario)).toContain(muestra);
  });

  it("no las ve el visor, que sólo tiene lot:view, ni quien tiene sample:manage quitado", async () => {
    expect(await pendientes(visor)).toEqual([]);
    expect(await pendientes(sinMuestras)).not.toContain(muestra);
  });

  it("filtra por la clasificación de la MUESTRA: la confidencial no sale sin la autorización, y con ella sí", async () => {
    expect(await pendientes(operario)).not.toContain(muestraConfidencial);
    expect(await pendientes(operarioConfidencial)).toContain(muestraConfidencial);
  });

  it("el permiso se aplica ANTES del tope de 50: el visor de un proyecto y gestor de otro ve las del segundo", async () => {
    // Las 51 muestras de V son más nuevas que la de M. Filtrar después de cortar en 50 dejaría la lista vacía.
    const ids = await pendientes(mixto);
    expect(ids).toContain(muestraDelGestor);
    expect(ids).toEqual([muestraDelGestor]);
  });
});
