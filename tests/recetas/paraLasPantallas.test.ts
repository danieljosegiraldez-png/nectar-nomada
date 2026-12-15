/**
 * Parte 2a, tarea 13 — lo que las pantallas operativas leen para ofrecer los pasos de la receta (`pasosParaElegir`), los
 * vocabularios de la receta Libre (`opcionesParaPlanear`) y las lecturas que se pueden marcar al cerrar (`lecturasParaMarcar`).
 * docs/superpowers/specs/2026-10-02-parte-2a-la-receta-con-pasos-design.md §4.1 (qué registro cumple qué tipo), §4.3 (el avance),
 * §5.2 (la Libre) y §5.3 (las lecturas de cierre). Los avisos de recepción (`avisosParaLaPagina`) tienen su propio archivo: arman
 * recepciones, lotes y una finca con beneficio, y no comparten fixture con éste.
 *
 * Los procesos se abren con el ayudante de la tarea 5 y las recetas se insertan CRUDAS, en borrador y publicadas después, como en
 * `tests/recetas/avance.test.ts`: su autoría por pasos es de la tarea 3. Los registros que cumplen un paso van crudos y sin
 * transformaciones (no tocan el libro de masa ni el linaje), salvo las corridas de las pruebas de lecturas: `lecturasParaMarcar` toma de la corrida el
 * lote que ENTRÓ en ella (R21), que es la entrada de su primera transformación, así que esas corridas nacen con la suya (`fermentacion` y `secado`,
 * con `lote`). El catálogo `tipo_paso` es el REAL de la base sembrada (tarea 2).
 *
 * Usuarios con ámbito acotado, no Platform Admin: nada de aquí cuenta filas de toda la base (CLAUDE.md del repositorio, «Un admin de
 * plataforma ve la base compartida entera»). `soloB` ve la parcela B y NO la A: es quien prueba que un proceso que vive en un lote
 * ajeno no enseña sus pasos ni sus lecturas; `gestor` ve la A y NO la B: es quien prueba que de un descendiente que no ve no se ofrece
 * ninguna lectura, y —revisión del 2026-10-05, R16 y R21— que con el ID de una corrida cuyo lote de entrada no ve tampoco: lo quita la pregunta de si
 * quien mira ve el lote de cada lectura (`seVe`), y ésa sólo trabaja si el lote de entrada se toma de la corrida (con el de la ficha de `gestor`, el
 * filtro por lote de la definición de la tarea 11 ya lo habría dejado fuera y `seVe` sería letra muerta). Antes de R21 sólo lo ejercía el descendiente de un manejo.
 * `ambos` ve las dos: es el control de lo que `soloB` no recibe.
 *
 * **Lo que añade el Ruling T06-INV** (controlador, 2026-10-12): `avanceDelProceso(tx, lotId)` no recibe principal y no autoriza, así que la
 * autorización es de quien la llama. Dos pruebas lo fijan. Una mira el ORDEN: `avanceDelProceso` no se llama para quien no puede ver el lote (`intruso`) ni
 * para quien ve el lote pero no el lote donde vive el proceso (`soloB`); la envoltura de abajo (`vi.mock` con `importOriginal`) deja pasar la llamada
 * real y sólo la cuenta. La otra mira el HILO: el proceso de una parte dividida deriva del proceso del lote dividido, que vive en una parcela que
 * quien mira no ve; lo hecho allí cuenta (el recuento y la propuesta), pero ningún id ni ninguna fecha de esos registros sale.
 *
 * **Lo que añade la ronda de arreglo de la T13A** (2026-10-17): el campo `opcional` de cada paso, que el lote de entrada de una corrida es el de su PRIMERA
 * transformación por fecha, y los dos errores que la puerta no se traga —un catálogo `tipo_paso` sin uno de sus tipos, y un fallo de la base al preguntar si
 * quien mira ve un lote—. Los dos últimos se prueban sin tocar la base: una espía sobre `variableCatalogValue.findMany` que quita un tipo del catálogo REAL
 * al leerlo, y una envoltura de `requireLotAccess` (`vi.mock` con `importOriginal`, como la de `avanceDelProceso`) que lanza un error que no es de acceso
 * para los lotes de una ubicación mientras `acceso.fallaEn` la nombra y deja pasar todo lo demás.
 *
 * **La limpieza descubre lo que borra** (regla 3 del contexto del PR-B): por el RUN y por las organizaciones de la corrida, no por variables que el
 * `beforeAll` asigna; cuenta lo que queda y falla si sobra algo; y su control `> 0` vale para cualquier subconjunto (`-t`).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/db";
import { TraceabilityAccessError } from "../../lib/traceability/lots";
import { LotProcessError } from "../../lib/traceability/errorDeProceso";
import { procesoQueCubre } from "../../lib/traceability/procesoDelLinaje";
import { avanceDelProceso } from "../../lib/recetas/avance";
import { lecturasCandidatasDeCierre } from "../../lib/recetas/lecturasDeCierre";
import { lecturasParaMarcar, MAX_LECTURAS_PARA_MARCAR, opcionesParaPlanear, pasosParaElegir } from "../../lib/recetas/paraLasPantallas";
import { propuestoEntre } from "../../lib/recetas/pasosDelFormulario";
import { TIPOS_DE_PASO, TIPOS_POR_REGISTRO } from "../../lib/recetas/vocabulario";
import { abrirProcesoDePrueba, borrarProcesosDeLotesDonde } from "../helpers/procesoDePrueba";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";

/**
 * Las llamadas a `avanceDelProceso`, sin cambiar lo que hace: la función real corre y devuelve lo suyo, y esto sólo apunta con qué lote se la llamó.
 * Es lo que permite afirmar el orden del Ruling T06-INV (autorizar ANTES de llamarla) en vez de suponerlo.
 */
const avance = vi.hoisted(() => ({ llamadas: [] as string[] }));
vi.mock("../../lib/recetas/avance", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/recetas/avance")>();
  return {
    ...real,
    avanceDelProceso: (...args: Parameters<typeof real.avanceDelProceso>) => {
      avance.llamadas.push(args[1]);
      return real.avanceDelProceso(...args);
    },
  };
});

/**
 * `requireLotAccess` con un interruptor: mientras `fallaEn` nombra una ubicación, preguntar por un lote de ella lanza un error que NO es de acceso (una base
 * que no contesta); con `null`, la función real corre tal cual. Es lo que permite fijar que `puedeVer` sólo se traga la negativa.
 */
const acceso = vi.hoisted(() => ({ fallaEn: null as string | null }));
vi.mock("../../lib/traceability/lots", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/traceability/lots")>();
  return {
    ...real,
    requireLotAccess: async (...args: Parameters<typeof real.requireLotAccess>) => {
      if (acceso.fallaEn !== null && args[2].some((c) => c.locationId === acceso.fallaEn)) throw new Error("la base de permisos no contestó (TEST)");
      return real.requireLotAccess(...args);
    },
  };
});

const RUN = `pantallas-${Date.now()}`;
let orgId: string, plotA: string, plotB: string, scopeA: string, scopeB: string;
let gestor: string, soloB: string, ambos: string, intruso: string;
let gradoId: string, cerezaId: string;
/** `true` cuando el `beforeAll` terminó: el control del `afterAll` (descubrió lo que el `beforeAll` creó) sólo vale entonces. */
let armado = false;
/** `value` → `id` del catálogo `tipo_paso`. */
const tipoDePaso = new Map<string, string>();
const lotes: string[] = [];
const transformaciones: string[] = [];
/** Corridas crudas. Su `recipe_step_id` es RESTRICT (tarea 1): se borran ANTES que las recetas. */
const fermentaciones: string[] = [];
const secados: string[] = [];

/** El 2026-03-`d`, a mediodía UTC. */
const dia = (d: number) => new Date(Date.UTC(2026, 2, d, 12));
const HORA = 3_600_000;

async function cuenta(label: string) {
  const p = await prisma.person.create({ data: { givenName: "TEST", familyName: label, displayName: `TEST ${label} (${RUN})`, locale: "es" } });
  return (await prisma.userAccount.create({ data: { personId: p.id, authProvider: "credentials", status: "active" } })).id;
}
async function valor(catalogo: string, v: string): Promise<string> {
  return (await prisma.variableCatalogValue.findFirstOrThrow({ where: { value: v, catalog: { key: catalogo } }, select: { id: true } })).id;
}
function idDelTipo(tipo: string): string {
  const id = tipoDePaso.get(tipo);
  if (id === undefined) throw new Error(`el catálogo tipo_paso no tiene «${tipo}»: ¿se resembró la base propia después de la tarea 2?`);
  return id;
}
async function lote(codigo: string, locationId: string = plotA) {
  const id = (await prisma.lot.create({ data: {
    lotCode: `${codigo}-${RUN}`, lotType: "cherry", organizationId: orgId, locationId, status: "approved", classification: "internal", createdBy: gestor,
  } })).id;
  lotes.push(id);
  return id;
}
/** Une dos lotes por una transformación cruda: el resolvedor sube de `hijo` a `padre`. */
async function enlazar(padres: string[], hijos: string[]) {
  const t = await prisma.lotTransformation.create({ data: {
    transformationType: "stage_change", occurredAt: dia(5), provenanceClass: "original_record", createdBy: gestor,
    inputs: { create: padres.map((lotId) => ({ lotId })) }, outputs: { create: hijos.map((lotId) => ({ lotId })) },
  } });
  transformaciones.push(t.id);
}

/**
 * Una versión PUBLICADA de una receta de la organización, con un paso por tipo en ese orden (`seq` desde 1); los `seq` de
 * `opcionales` van marcados y `intenciones` da el texto de algunos pasos. Devuelve el id de la versión y los ids de sus pasos.
 */
async function version(nombre: string, tipos: readonly string[], opcionales: readonly number[] = [], intenciones: Record<number, string> = {}) {
  const receta = await prisma.processRecipe.create({ data: { name: `TEST ${nombre} ${RUN}`, organizationId: orgId, status: "approved", createdBy: gestor } });
  const v = await prisma.processRecipeVersion.create({ data: { recipeId: receta.id, version: 1, status: "draft", createdBy: gestor } });
  const pasos: string[] = [];
  for (const [i, tipo] of tipos.entries()) {
    pasos.push((await prisma.processRecipeStep.create({ data: {
      recipeVersionId: v.id, seq: i + 1, stepTypeValueId: idDelTipo(tipo), opcional: opcionales.includes(i + 1), intencion: intenciones[i + 1] ?? null,
    } })).id);
  }
  await prisma.processRecipeVersion.update({ where: { id: v.id }, data: { status: "approved" } });
  return { id: v.id, pasos };
}
async function tipoDelPaso(stepId: string): Promise<string> {
  return (await prisma.processRecipeStep.findUniqueOrThrow({ where: { id: stepId }, select: { stepTypeValueId: true } })).stepTypeValueId;
}
/** Una intervención del proceso que cumple `stepId`. Se borra con su proceso (`lot_process_id` es CASCADE). Devuelve su id. */
async function intervencion(lotProcessId: string, stepId: string, occurredAt: Date): Promise<string> {
  return (await prisma.lotProcessIntervention.create({ data: {
    lotProcessId, occurredAt, recipeStepId: stepId, stepTypeValueId: await tipoDelPaso(stepId), notes: `TEST ${RUN}`,
  } })).id;
}
/**
 * Un proceso CRUDO que deriva de otro, como lo deja la división (`derivedFromLotProcessId`: el resolvedor lo lee como «parte de una división»). Va crudo y
 * no por el servicio de dividir porque ése deja la parte en la parcela del lote dividido, y aquí hace falta una parte en una parcela y el proceso del
 * que deriva en otra.
 */
async function parteDe(proceso: string, lotId: string, versionId: string, startedAt: Date): Promise<string> {
  return (await prisma.lotProcess.create({ data: {
    lotId, sequenceOrder: 1, intent: `TEST ${RUN}`, targetMoisturePct: 11.5, startedAt, provenanceClass: "original_record",
    processGradeValueId: gradoId, cherryStateValueId: cerezaId, processRecipeVersionId: versionId, derivedFromLotProcessId: proceso,
  } })).id;
}
/**
 * La transformación de una corrida: lleva el id de la corrida, su entrada es el lote que ENTRÓ en ella (lo que leen `resolveRunSourceLot` y
 * `lecturasParaMarcar`) y, si se dice, su salida es el lote que nace de ella, como en la transformación de su fin. Se borra con los lotes.
 */
async function abrirCorrida(donde: { fermentationRunId: string } | { dryingRunId: string }, occurredAt: Date, lote: { entrada: string; salida?: string }) {
  const t = await prisma.lotTransformation.create({ data: {
    transformationType: "stage_change", occurredAt, provenanceClass: "original_record", createdBy: gestor, ...donde,
    inputs: { create: [{ lotId: lote.entrada }] },
    ...(lote.salida === undefined ? {} : { outputs: { create: [{ lotId: lote.salida }] } }),
  } });
  transformaciones.push(t.id);
}
/**
 * Una fermentación TERMINADA (dos días) que cumple `stepId`. Devuelve su id. Con `lote` nace también la transformación que la abre (R21): sin ella la
 * corrida va CRUDA, sin lote de entrada, que es lo que necesitan las pruebas de `pasosParaElegir`.
 */
async function fermentacion(lotProcessId: string, stepId: string, startedAt: Date, lote?: { entrada: string; salida?: string }): Promise<string> {
  const id = (await prisma.fermentationRun.create({ data: {
    lotProcessId, startedAt, endedAt: new Date(startedAt.getTime() + 48 * HORA), recipeStepId: stepId, stepTypeValueId: await tipoDelPaso(stepId), vesselNote: `TEST ${RUN}`,
  } })).id;
  fermentaciones.push(id);
  if (lote !== undefined) await abrirCorrida({ fermentationRunId: id }, startedAt, lote);
  return id;
}
async function secado(lotProcessId: string, stepId: string, startedAt: Date, lote?: { entrada: string; salida?: string }): Promise<string> {
  const id = (await prisma.dryingRun.create({ data: {
    lotProcessId, startedAt, endedAt: new Date(startedAt.getTime() + 24 * HORA), recipeStepId: stepId, stepTypeValueId: await tipoDelPaso(stepId), method: `TEST ${RUN}`,
  } })).id;
  secados.push(id);
  if (lote !== undefined) await abrirCorrida({ dryingRunId: id }, startedAt, lote);
  return id;
}
/**
 * Una lectura de humedad CRUDA del lote, a la hora dada, de una corrida o corrección de otra si se dice. Se borra con los lotes de la prueba
 * (`afterAll`, antes que las corridas). Una corrección real (`correctMeasurement`) copia el lote y NO la corrida: por eso la corrección de aquí
 * no lleva `fermentationRunId` ni `dryingRunId`.
 */
async function lectura(lotId: string, value: number, occurredAt: Date, extra: { fermentationRunId?: string; dryingRunId?: string; correctsId?: string } = {}): Promise<string> {
  return (await prisma.measurement.create({ data: { variable: "moisture", value, unit: "%", occurredAt, lotId, provenanceClass: "measured_fact", createdBy: gestor, ...extra } })).id;
}
const ids = (ls: readonly { id: string }[]) => ls.map((l) => l.id);

beforeAll(async () => {
  orgId = (await prisma.organization.create({ data: { organizationType: "farm", name: `TEST ${RUN}`, status: "approved", classification: "internal" } })).id;
  plotA = (await prisma.location.create({ data: { locationType: "plot", name: `TEST plot A ${RUN}`, organizationId: orgId, status: "approved", classification: "internal" } })).id;
  plotB = (await prisma.location.create({ data: { locationType: "plot", name: `TEST plot B ${RUN}`, organizationId: orgId, status: "approved", classification: "internal" } })).id;
  gestor = await cuenta("Gestor");
  soloB = await cuenta("SoloB");
  ambos = await cuenta("Ambos");
  intruso = await cuenta("Intruso");
  scopeA = (await prisma.scope.create({ data: { scopeType: "location", scopeRefId: plotA } })).id;
  scopeB = (await prisma.scope.create({ data: { scopeType: "location", scopeRefId: plotB } })).id;
  const farm = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Farm Operator" } });
  await prisma.assignment.create({ data: { userAccountId: gestor, roleProfileId: farm.id, scopeId: scopeA } });
  await prisma.assignment.create({ data: { userAccountId: soloB, roleProfileId: farm.id, scopeId: scopeB } });
  await prisma.assignment.create({ data: { userAccountId: ambos, roleProfileId: farm.id, scopeId: scopeA } });
  await prisma.assignment.create({ data: { userAccountId: ambos, roleProfileId: farm.id, scopeId: scopeB } });
  gradoId = await valor("grado_proceso", "Washed");
  cerezaId = await valor("estado_cereza", "despulpada");
  for (const v of await prisma.variableCatalogValue.findMany({ where: { catalog: { key: "tipo_paso" } }, select: { id: true, value: true } })) {
    tipoDePaso.set(v.value, v.id);
  }
  armado = true;
}, 60000);

afterAll(async () => {
  // La limpieza DESCUBRE lo que borra, no lo hereda del `beforeAll`: si éste muere antes de asignar `orgId`, `plotA`, `gestor`… esas variables siguen
  // `undefined`, `assertDefinedWhere` lanza y abandona las filas que quedan. Todo sale de la marca del RUN: la organización por su nombre, de ella sus
  // ubicaciones y sus lotes; las personas por su `displayName` y de ellas las cuentas; de las ubicaciones, los ámbitos. Las listas que llenan las
  // pruebas (`lotes`, `fermentaciones`…) se suman a lo descubierto; ésas nunca están sin definir. (CLAUDE.md del repositorio, «Una limpieza que se
  // apoya en una variable del fixture no corre si el `beforeAll` muere antes».)
  const ids = <T extends { id: string }>(filas: T[]) => filas.map((f) => f.id);
  const organizaciones = ids(await prisma.organization.findMany({ where: assertDefinedWhere({ name: { startsWith: `TEST ${RUN}` } }), select: { id: true } }));
  const ubicaciones = ids(await prisma.location.findMany({
    where: assertDefinedWhere({ OR: [{ organizationId: { in: organizaciones } }, { name: { contains: RUN } }] }), select: { id: true },
  }));
  const personas = ids(await prisma.person.findMany({ where: assertDefinedWhere({ displayName: { contains: RUN } }), select: { id: true } }));
  const cuentas = ids(await prisma.userAccount.findMany({ where: assertDefinedWhere({ personId: { in: personas } }), select: { id: true } }));
  const ambitos = ids(await prisma.scope.findMany({
    where: assertDefinedWhere({ scopeType: "location" as const, scopeRefId: { in: ubicaciones } }), select: { id: true },
  }));
  // Todos los lotes de la organización, no sólo los apuntados (`lot_organization_id_fkey` es RESTRICT).
  const deLaOrganizacion = ids(await prisma.lot.findMany({
    where: assertDefinedWhere({ OR: [{ organizationId: { in: organizaciones } }, { lotCode: { contains: RUN } }] }), select: { id: true },
  }));
  const todos = [...new Set([...lotes, ...deLaOrganizacion])];
  const ts = await prisma.lotTransformation.findMany({
    where: assertDefinedWhere({ OR: [{ inputs: { some: { lotId: { in: todos } } } }, { outputs: { some: { lotId: { in: todos } } } }] }),
    select: { id: true },
  });
  const idsT = [...new Set([...transformaciones, ...ts.map((t) => t.id)])];
  const idsDeProcesos = ids(await prisma.lotProcess.findMany({ where: assertDefinedWhere({ lotId: { in: todos } }), select: { id: true } }));
  // 1. Los procesos, con su auditoría; sus intervenciones se van con ellos (CASCADE).
  await borrarProcesosDeLotesDonde({ id: { in: todos } });
  // 2. Las lecturas crudas, y las corridas crudas, antes que las recetas (`recipe_step_id` es RESTRICT).
  await prisma.measurement.deleteMany({ where: assertDefinedWhere({ lotId: { in: todos } }) });
  await prisma.fermentationRun.deleteMany({ where: assertDefinedWhere({ OR: [{ id: { in: fermentaciones } }, { vesselNote: { contains: RUN } }] }) });
  await prisma.dryingRun.deleteMany({ where: assertDefinedWhere({ OR: [{ id: { in: secados } }, { method: { contains: RUN } }] }) });
  await prisma.lotTransformationInput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: idsT } }) });
  await prisma.lotTransformationOutput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: idsT } }) });
  await prisma.lotTransformation.deleteMany({ where: assertDefinedWhere({ id: { in: idsT } }) });
  await prisma.lot.deleteMany({ where: assertDefinedWhere({ id: { in: todos } }) });
  // 3. Las recetas de la organización, con sus versiones y sus pasos (CASCADE). Por organización y no por nombre, y ANTES de borrar la
  //    organización: `process_recipe.organization_id` es RESTRICT desde la tarea 1 (Ruling FK-ORG), así que borrarla con una receta viva
  //    FALLA y el `afterAll` abandonaría los borrados de abajo.
  await prisma.processRecipe.deleteMany({ where: assertDefinedWhere({ OR: [{ organizationId: { in: organizaciones } }, { name: { contains: RUN } }] }) });
  // 4. Lo que firmaron las cuentas, antes que ellas (el actor es SET NULL y después ya no se encontraría).
  await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ actorUserAccountId: { in: cuentas } }) });
  await prisma.assignment.deleteMany({ where: assertDefinedWhere({ OR: [{ userAccountId: { in: cuentas } }, { scopeId: { in: ambitos } }] }) });
  await prisma.scope.deleteMany({ where: assertDefinedWhere({ id: { in: ambitos } }) });
  await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: { in: cuentas } }) });
  await prisma.person.deleteMany({ where: assertDefinedWhere({ id: { in: personas } }) });
  await prisma.location.deleteMany({ where: assertDefinedWhere({ id: { in: ubicaciones } }) });
  await prisma.organization.deleteMany({ where: assertDefinedWhere({ id: { in: organizaciones } }) });
  // 5. Contar lo que queda del RUN: «limpió» y «pasó» no son lo mismo, y un borrado que no llegó se leería como un verde. Si algo sobra, el archivo
  //    FALLA aquí, con la tabla y la cuenta.
  const restos: [string, number][] = [
    ["organization", await prisma.organization.count({ where: { OR: [{ id: { in: organizaciones } }, { name: { startsWith: `TEST ${RUN}` } }] } })],
    ["location", await prisma.location.count({ where: { OR: [{ id: { in: ubicaciones } }, { name: { contains: RUN } }] } })],
    ["scope", await prisma.scope.count({ where: { id: { in: ambitos } } })],
    ["person", await prisma.person.count({ where: { OR: [{ id: { in: personas } }, { displayName: { contains: RUN } }] } })],
    ["userAccount", await prisma.userAccount.count({ where: { id: { in: cuentas } } })],
    ["assignment", await prisma.assignment.count({ where: { OR: [{ userAccountId: { in: cuentas } }, { scopeId: { in: ambitos } }] } })],
    ["lot", await prisma.lot.count({ where: { OR: [{ id: { in: todos } }, { lotCode: { contains: RUN } }] } })],
    ["lotProcess", await prisma.lotProcess.count({ where: { lotId: { in: todos } } })],
    ["lotProcessIntervention", await prisma.lotProcessIntervention.count({ where: { notes: { contains: RUN } } })],
    ["fermentationRun", await prisma.fermentationRun.count({ where: { OR: [{ id: { in: fermentaciones } }, { vesselNote: { contains: RUN } }] } })],
    ["dryingRun", await prisma.dryingRun.count({ where: { OR: [{ id: { in: secados } }, { method: { contains: RUN } }] } })],
    ["measurement", await prisma.measurement.count({ where: { lotId: { in: todos } } })],
    ["lotTransformation", await prisma.lotTransformation.count({ where: { id: { in: idsT } } })],
    ["processRecipe", await prisma.processRecipe.count({ where: { OR: [{ organizationId: { in: organizaciones } }, { name: { contains: RUN } }] } })],
    ["auditEvent (procesos)", await prisma.auditEvent.count({ where: { entityType: "lot_process", entityId: { in: idsDeProcesos } } })],
  ];
  const sobran = restos.filter(([, n]) => n > 0);
  if (sobran.length > 0) throw new Error(`paraLasPantallas.test: la limpieza dejó filas del RUN ${RUN}: ${sobran.map(([tabla, n]) => `${tabla}=${n}`).join(", ")}`);
  // Control del descubrimiento, que vale para cualquier subconjunto de pruebas: si el `beforeAll` terminó, creó UNA organización con la marca del RUN, y la
  // limpieza tuvo que encontrarla. Sin él, un descubrimiento roto que no encuentra nada «limpia» con un cero.
  if (armado) expect(organizaciones.length, "el afterAll no encontró la organización que el beforeAll creó: el descubrimiento está roto").toBe(1);
}, 60000);

describe("Parte 2a, tarea 13 — pasosParaElegir: lo que sigue en la receta, para cada registro", () => {
  it("propone el primer paso posterior al último cumplido, y sólo entre los pasos que ese registro puede cumplir", async () => {
    // reception (1) no la cumple ningún registro (§4.5); prefermentacion (3) y fermentation (4) las cumple una fermentación. La prefermentación es
    // OPCIONAL (3) y la fermentación no: el campo llega como la receta lo declaró.
    const v = await version("PROPONE", ["reception", "pulping", "prefermentacion", "fermentation", "drying"], [3], { 3: "fiebre de 18 h" });
    const a = await lote("P1");
    const p = await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    const de = (registro: Parameters<typeof pasosParaElegir>[2]) => pasosParaElegir(gestor, a, registro);

    // Recién abierto: nada hecho, todo pendiente, y cada formulario ve sólo lo suyo.
    const ferm0 = await de("fermentationRun");
    expect(ferm0).toMatchObject({ visible: true, recetaTienePasos: true });
    expect(ferm0.pasos.map((x) => [x.seq, x.tipo, x.hechos, x.pendiente])).toEqual([[3, "prefermentacion", 0, true], [4, "fermentation", 0, true]]);
    expect(ferm0.pasos[0]?.intencion).toBe("fiebre de 18 h");
    expect(ferm0.pasos[1]?.intencion).toBeNull();
    expect(ferm0.pasos.map((x) => [x.seq, x.opcional])).toEqual([[3, true], [4, false]]);
    // Control: el secado (5) no lo es, y el mismo campo sale de los otros formularios.
    expect((await de("dryingRun")).pasos.map((x) => [x.seq, x.opcional])).toEqual([[5, false]]);
    expect(propuestoEntre(ferm0.pasos)).toBe(v.pasos[2]);
    expect((await de("dryingRun")).pasos.map((x) => x.seq)).toEqual([5]);
    expect((await de("lotProcessIntervention")).pasos.map((x) => x.seq)).toEqual([2]);
    expect((await de("fermentationIntervention")).pasos).toEqual([]);

    // Con el despulpado (2) y la fermentación (4) hechos: nada propone otra fermentación (la prefermentación saltada no vuelve), pero
    // el secado sí propone su paso.
    await intervencion(p.id, v.pasos[1]!, dia(2));
    await fermentacion(p.id, v.pasos[3]!, dia(3));
    const ferm1 = await de("fermentationRun");
    expect(ferm1.pasos.map((x) => [x.seq, x.hechos, x.pendiente])).toEqual([[3, 0, false], [4, 1, false]]);
    expect(propuestoEntre(ferm1.pasos)).toBeNull();
    const sec1 = await de("dryingRun");
    expect(propuestoEntre(sec1.pasos)).toBe(v.pasos[4]);
    // Control: donde el siguiente del avance (tarea 6) lo cumple el registro, la propuesta ES ese siguiente.
    expect((await avanceDelProceso(prisma, a))?.siguiente?.stepId).toBe(propuestoEntre(sec1.pasos));
  });

  it("sólo una fermentación trae tipos para declarar —los suyos, con los ids reales y en el orden de la tabla—; los demás registros, ninguno", async () => {
    const v = await version("TIPOS", ["fermentation"]);
    const a = await lote("T1");
    await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    for (const registro of Object.keys(TIPOS_POR_REGISTRO) as (keyof typeof TIPOS_POR_REGISTRO)[]) {
      const r = await pasosParaElegir(gestor, a, registro);
      const esperados = registro === "fermentationRun" ? TIPOS_POR_REGISTRO.fermentationRun : [];
      expect(r.tipos.map((t) => t.tipo), registro).toEqual([...esperados]);
      for (const t of r.tipos) expect(t.id, `${registro}/${t.tipo}`).toBe(idDelTipo(t.tipo));
    }
    // Control: la fermentación SÍ trae los suyos, y no son pocos: el `[]` de los demás no es una función que no leyó nada.
    expect((await pasosParaElegir(gestor, a, "fermentationRun")).tipos).toHaveLength(TIPOS_POR_REGISTRO.fermentationRun.length);
    expect(TIPOS_POR_REGISTRO.fermentationRun.length).toBeGreaterThan(1);
  });

  it("sin proceso, con un proceso viejo sin receta y con una receta sin pasos no hay qué elegir ni desviación posible, y la fermentación ofrece declarar su tipo (D6)", async () => {
    const sinProceso = await pasosParaElegir(gestor, await lote("N1"), "fermentationRun");
    // R9: un proceso de antes de la receta obligatoria, crudo (desde la tarea 5, `abrirProceso` ya no abre sin receta).
    const viejo = await lote("N2");
    await prisma.lotProcess.create({ data: {
      lotId: viejo, sequenceOrder: 1, intent: `TEST ${RUN}`, targetMoisturePct: 11.5, startedAt: dia(1),
      provenanceClass: "original_record", processGradeValueId: gradoId, cherryStateValueId: cerezaId,
    } });
    const sinReceta = await pasosParaElegir(gestor, viejo, "fermentationRun");
    const vacia = await version("SIN-PASOS", []);
    const l = await lote("N3");
    await abrirProcesoDePrueba(gestor, l, { processRecipeVersionId: vacia.id });
    const sinPasos = await pasosParaElegir(gestor, l, "fermentationRun");
    for (const r of [sinProceso, sinReceta, sinPasos]) {
      expect(r).toMatchObject({ visible: true, recetaTienePasos: false, pasos: [] });
      // D6, y control de que la función corrió entera: sin receta que mande, el formulario de una fermentación puede declarar su tipo, y los
      // tipos llegaron.
      expect(r.tipos.map((t) => t.tipo)).toEqual([...TIPOS_POR_REGISTRO.fermentationRun]);
    }
  });

  it("una receta con pasos pero ninguno que este registro cumpla: la receta SÍ tiene pasos, y no hay cuál elegir", async () => {
    const v = await version("SIN-SECADO", ["pulping", "fermentation"]);
    const a = await lote("S1");
    await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    expect(await pasosParaElegir(gestor, a, "dryingRun")).toMatchObject({ visible: true, recetaTienePasos: true, pasos: [] });
    // Control: la misma receta le ofrece su fermentación a la fermentación.
    expect((await pasosParaElegir(gestor, a, "fermentationRun")).pasos.map((x) => x.tipo)).toEqual(["fermentation"]);
  });

  it("un proceso que vive en un lote que quien mira no puede ver no enseña sus pasos, dice que la receta los tiene, y avanceDelProceso ni se llama (T06-INV)", async () => {
    const v = await version("OCULTO", ["pulping", "fermentation", "drying"]);
    const a = await lote("H1"); //            parcela A: la ve `gestor`
    const b = await lote("H2", plotB); //     parcela B: la ve `soloB`
    await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    await enlazar([a], [b]);
    // Control: quien ve el lote donde vive el proceso, lo ve entero, y para él SÍ se llamó a `avanceDelProceso` (con el lote que mira).
    avance.llamadas.length = 0;
    const entero = await pasosParaElegir(gestor, a, "fermentationRun");
    expect(entero).toMatchObject({ visible: true, recetaTienePasos: true });
    expect(entero.pasos).toHaveLength(1);
    expect(avance.llamadas).toEqual([a]);
    // `soloB` ve el hijo, pero el proceso que lo cubre vive en la parcela A: ni sus pasos, ni una llamada que traiga ids de sus registros.
    avance.llamadas.length = 0;
    const oculto = await pasosParaElegir(soloB, b, "fermentationRun");
    expect(oculto).toMatchObject({ visible: false, recetaTienePasos: true, pasos: [] });
    expect(oculto.tipos.length).toBeGreaterThan(0);
    expect(avance.llamadas, "avanceDelProceso no autoriza: no se la llama para quien no ve el lote donde vive el proceso").toEqual([]);
    // La receta sin pasos de un proceso oculto sigue diciendo que no los tiene (el booleano sale de la versión, no de una invención).
    const vacia = await version("OCULTO-VACIA", []);
    const c = await lote("H3");
    const d = await lote("H4", plotB);
    await abrirProcesoDePrueba(gestor, c, { processRecipeVersionId: vacia.id });
    await enlazar([c], [d]);
    expect(await pasosParaElegir(soloB, d, "fermentationRun")).toMatchObject({ visible: false, recetaTienePasos: false, pasos: [] });
  });

  it("sin permiso para VER el lote no se lee nada, y con él sí; y avanceDelProceso no se llama antes de autorizar (T06-INV)", async () => {
    const v = await version("PERMISO", ["drying"]);
    const a = await lote("A1");
    await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    avance.llamadas.length = 0;
    await expect(pasosParaElegir(intruso, a, "dryingRun")).rejects.toBeInstanceOf(TraceabilityAccessError);
    await expect(opcionesParaPlanear(intruso, a)).rejects.toBeInstanceOf(TraceabilityAccessError);
    expect(avance.llamadas, "el rechazo de acceso llega antes de calcular el avance").toEqual([]);
    // Y un lote que no existe es un error del proceso, no un acceso.
    await expect(pasosParaElegir(gestor, "00000000-0000-4000-8000-000000000000", "dryingRun")).rejects.toThrow(new LotProcessError("lot_not_found"));
    // Control: con permiso, las dos leen.
    expect((await pasosParaElegir(gestor, a, "dryingRun")).pasos).toHaveLength(1);
    expect((await opcionesParaPlanear(gestor, a)).tipos).toHaveLength(TIPOS_DE_PASO.length);
  });

  it("el hilo de un proceso dividido pasa por un lote ancestro que quien mira no ve: lo hecho allí cuenta, pero ningún id ni ninguna fecha de esos registros sale (T06-INV)", async () => {
    const v = await version("HILO", ["pulping", "fermentation", "drying"]);
    const a = await lote("HI1"); //           parcela A, donde vive el proceso de origen: la ven `gestor` y `ambos`; `soloB` NO
    const b = await lote("HI2", plotB); //    parcela B, donde vive la parte: la ven `soloB` y `ambos`; `gestor` NO
    const p0 = await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    const despulpado = await intervencion(p0.id, v.pasos[0]!, dia(2));
    const ferm = await fermentacion(p0.id, v.pasos[1]!, dia(3));
    await enlazar([a], [b]);
    const p1 = await parteDe(p0.id, b, v.id, dia(8));

    // Controles de la fuente, ANTES de preguntar: el proceso que cubre a `b` es la parte, deriva del de `a`, y el avance SÍ trae los ids y las fechas
    // de los registros del ancestro. Sin esto, «no salen» podría ser «nunca estuvieron».
    const cobertura = await procesoQueCubre(prisma, b);
    expect(cobertura.vigente).toMatchObject({ id: p1, lotId: b, derivedFromLotProcessId: p0.id, origen: "parte_de_division" });
    const delAvance = JSON.stringify(await avanceDelProceso(prisma, b));
    const delAncestro = [despulpado, ferm, dia(2).toISOString(), dia(3).toISOString()];
    for (const dato of delAncestro) expect(delAvance, dato).toContain(dato);
    // Los permisos: `soloB` ve la parte y NO el lote del ancestro.
    await expect(pasosParaElegir(soloB, a, "fermentationRun")).rejects.toBeInstanceOf(TraceabilityAccessError);

    const deSoloB = await pasosParaElegir(soloB, b, "fermentationRun");
    // Lo hecho en el ancestro cuenta —la fermentación ya está cumplida: recuento 1, y no pendiente—...
    expect(deSoloB).toMatchObject({ visible: true, recetaTienePasos: true });
    expect(deSoloB.pasos.map((x) => [x.seq, x.hechos, x.pendiente])).toEqual([[2, 1, false]]);
    // ...y la propuesta de secado es la que corresponde a un hilo que ya despulpó y fermentó, aunque `soloB` no vea dónde.
    expect(propuestoEntre((await pasosParaElegir(soloB, b, "dryingRun")).pasos)).toBe(v.pasos[2]);
    // Pero NADA que identifique esos registros: ni sus ids ni sus fechas de inicio.
    const queRecibe = JSON.stringify([deSoloB, await pasosParaElegir(soloB, b, "dryingRun"), await pasosParaElegir(soloB, b, "lotProcessIntervention")]);
    for (const dato of delAncestro) expect(queRecibe, dato).not.toContain(dato);
    // Control: quien ve las dos parcelas recibe lo mismo —el filtro no le quita nada a quien sí ve, ni le da más a quien no—.
    expect(await pasosParaElegir(ambos, b, "fermentationRun")).toEqual(deSoloB);
  });
});

describe("Parte 2a, tarea 13 — opcionesParaPlanear: los vocabularios de la receta Libre", () => {
  it("ofrece los 24 tipos de paso, en el orden del vocabulario, y los seis catálogos de ejes con valores", async () => {
    const a = await lote("O1");
    const o = await opcionesParaPlanear(gestor, a);
    expect(o.tipos.map((t) => t.tipo)).toEqual([...TIPOS_DE_PASO]);
    for (const t of o.tipos) expect(t.id, t.tipo).toBe(idDelTipo(t.tipo));
    for (const eje of ["estadoFruto", "oxigeno", "temperatura", "fuenteMicrobiana", "medio", "fisico"] as const) {
      expect(o.ejes[eje].length, eje).toBeGreaterThan(0);
    }
    // Cada eje trae SU catálogo y no el de al lado: un valor conocido de CADA uno de los seis (de la semilla; ninguno está en dos catálogos), presente
    // en el suyo con el id de esa fila y ausente en los otros cinco. Con `length > 0` y tres valores sueltos, un eje que leyera el catálogo de
    // al lado (fuenteMicrobiana ← medio, físico ← medio, oxígeno ← fuenteMicrobiana) pasaba: traía opciones, sólo que las de otro.
    const conocido = {
      estadoFruto: { catalogo: "estado_cereza", valor: "despulpada" },
      oxigeno: { catalogo: "condicion_oxigeno", valor: "anaerobico" },
      temperatura: { catalogo: "manejo_temperatura", valor: "cold_hold_prefermentativo" },
      fuenteMicrobiana: { catalogo: "fuente_microbiana", valor: "koji" },
      medio: { catalogo: "medio_lavado", valor: "mosto_propio" },
      fisico: { catalogo: "fisico", valor: "ultrasonido" },
    } as const;
    const ejes = Object.keys(conocido) as (keyof typeof conocido)[];
    expect(ejes, "los seis ejes del vocabulario").toHaveLength(6);
    for (const eje of ejes) {
      const { catalogo, valor: etiqueta } = conocido[eje];
      expect(o.ejes[eje].find((x) => x.label === etiqueta)?.id, `${eje} trae «${etiqueta}» con el id de la fila de ${catalogo}`).toBe(await valor(catalogo, etiqueta));
      for (const otro of ejes) {
        if (otro !== eje) expect(o.ejes[otro].map((x) => x.label), `${otro} no trae «${etiqueta}», que es de ${eje}`).not.toContain(etiqueta);
      }
    }
  });
});

describe("Parte 2a, tarea 13 — lecturasParaMarcar: lo que se puede marcar como lo que motivó un cierre o un manejo", () => {
  it("de una fermentación y de un secado, sólo las que se tomaron en ESA corrida —no las de otra, ni las del lote sin corrida—", async () => {
    const v = await version("LECT-1", ["fermentation", "drying"]);
    const a = await lote("LM1");
    const p = await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    const f1 = await fermentacion(p.id, v.pasos[0]!, dia(2), { entrada: a });
    const f2 = await fermentacion(p.id, v.pasos[0]!, dia(3), { entrada: a });
    const s1 = await secado(p.id, v.pasos[1]!, dia(4), { entrada: a });
    const deF1 = await lectura(a, 5.1, dia(2), { fermentationRunId: f1 });
    await lectura(a, 4.9, dia(3), { fermentationRunId: f2 });
    const deS1 = await lectura(a, 11.2, dia(4), { dryingRunId: s1 });
    await lectura(a, 12, dia(4));
    const deLaFermentacion = await lecturasParaMarcar(gestor, a, { registro: "fermentationRun", registroId: f1 });
    expect(ids(deLaFermentacion)).toEqual([deF1]);
    expect(deLaFermentacion[0]).toMatchObject({ variable: "moisture", valor: 5.1, unidad: "%", occurredAt: dia(2) });
    expect(typeof deLaFermentacion[0]!.valor).toBe("number");
    expect(ids(await lecturasParaMarcar(gestor, a, { registro: "dryingRun", registroId: s1 }))).toEqual([deS1]);
    // Control: un secado con el id de una fermentación no ofrece las de ella —son tablas distintas: ninguna transformación de secado lleva ese id—.
    expect(await lecturasParaMarcar(gestor, a, { registro: "dryingRun", registroId: f1 })).toEqual([]);
  });

  it("para un manejo del proceso, las del lote donde vive y las de un descendiente que quien mira ve, desde que el proceso empezó (la del instante exacto cuenta)", async () => {
    const v = await version("LECT-2", ["pulping"]);
    const a = await lote("LM2");
    const c = await lote("LM2c"); //            parcela A, descendiente: `gestor` lo ve
    const b = await lote("LM2b", plotB); //     parcela B, descendiente: `gestor` NO lo ve
    await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id, startedAt: dia(5) });
    await enlazar([a], [c, b]);
    await lectura(a, 10, dia(4));
    const justo = await lectura(a, 11, dia(5));
    const delHijo = await lectura(c, 12, dia(6));
    const delHijoAjeno = await lectura(b, 13, dia(7));
    await lectura(await lote("LM2x"), 14, dia(6));
    const ofrecidas = await lecturasParaMarcar(gestor, a, { registro: "lotProcessIntervention" });
    // La anterior al proceso no, la del lote sin relación no, y la del descendiente que `gestor` no ve tampoco; más recientes primero.
    expect(ids(ofrecidas)).toEqual([delHijo, justo]);
    // Control: el servicio SÍ aceptaría la del descendiente ajeno —la define `lecturasCandidatasDeCierre`—: la quitó la autorización, no la fuente.
    const candidatas = await lecturasCandidatasDeCierre(prisma, { registro: "lotProcessIntervention", registroId: "", loteDelProceso: a, desde: dia(5) });
    expect(ids(candidatas.candidatas)).toContain(delHijoAjeno);
  });

  it("de una cadena de correcciones se ofrece la VIGENTE: la corrección sí y la reemplazada no, aunque la corrección no lleve la corrida", async () => {
    const v = await version("LECT-3", ["fermentation"]);
    const a = await lote("LM3");
    const p = await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    const f = await fermentacion(p.id, v.pasos[0]!, dia(2), { entrada: a });
    const original = await lectura(a, 8, dia(2), { fermentationRunId: f });
    const correccion = await lectura(a, 45, dia(2), { correctsId: original });
    expect(ids(await lecturasParaMarcar(gestor, a, { registro: "fermentationRun", registroId: f }))).toEqual([correccion]);
    // Control: sin corrección, la lectura original sí se ofrece.
    const g = await fermentacion(p.id, v.pasos[0]!, dia(3), { entrada: a });
    const sola = await lectura(a, 9, dia(3), { fermentationRunId: g });
    expect(ids(await lecturasParaMarcar(gestor, a, { registro: "fermentationRun", registroId: g }))).toEqual([sola]);
  });

  it("las más recientes primero, y como mucho MAX_LECTURAS_PARA_MARCAR", async () => {
    const v = await version("LECT-4", ["fermentation"]);
    const a = await lote("LM4");
    const p = await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    const f = await fermentacion(p.id, v.pasos[0]!, dia(2), { entrada: a });
    const total = MAX_LECTURAS_PARA_MARCAR + 5;
    await prisma.measurement.createMany({
      data: Array.from({ length: total }, (_, i) => ({
        variable: "moisture",
        value: 10 + i / 100,
        unit: "%",
        occurredAt: new Date(dia(2).getTime() + i * 60_000),
        lotId: a,
        fermentationRunId: f,
        provenanceClass: "measured_fact" as const,
        createdBy: gestor,
      })),
    });
    const ofrecidas = await lecturasParaMarcar(gestor, a, { registro: "fermentationRun", registroId: f });
    expect(ofrecidas).toHaveLength(MAX_LECTURAS_PARA_MARCAR);
    // La última que se escribió es la primera, y las cinco más viejas se quedaron fuera.
    expect(ofrecidas[0]!.valor).toBeCloseTo(10 + (total - 1) / 100, 2);
    expect(ofrecidas.at(-1)!.valor).toBeCloseTo(10 + 5 / 100, 2);
  });

  it("con el id de una corrida cuyo lote de entrada quien mira no ve no se ofrece ninguna lectura, aunque se pregunte desde un lote que sí ve: lo quita la autorización y no el filtro por lote (R16, R21, T11-INV)", async () => {
    const v = await version("LECT-7", ["fermentation"]);
    const a = await lote("LM7a"); //          parcela A: la ve `gestor`
    const b = await lote("LM7b", plotB); //   parcela B: la ve `soloB`, y `gestor` NO
    const p = await abrirProcesoDePrueba(soloB, b, { processRecipeVersionId: v.id });
    const fB = await fermentacion(p.id, v.pasos[0]!, dia(2), { entrada: b });
    const deB = await lectura(b, 7, dia(2), { fermentationRunId: fB });
    const candidatasDe = async (loteDeLaCorrida: string) =>
      ids((await lecturasCandidatasDeCierre(prisma, { registro: "fermentationRun", registroId: fB, loteDeLaCorrida })).candidatas);
    // Controles de la fuente, ANTES de preguntar. Con el lote que ENTRÓ en la corrida (`b`) la definición de la tarea 11 devuelve la lectura: el filtro
    // por lote no la quita, así que el `[]` de abajo sólo puede venir de la autorización. Con el lote de la ficha de `gestor` (`a`) sí la dejaría fuera:
    // por eso esta prueba no basta si el lote de entrada no sale de la corrida (la siguiente lo fija).
    expect(await candidatasDe(b)).toEqual([deB]);
    expect(await candidatasDe(a)).toEqual([]);
    // `gestor` pregunta desde SU lote (la ve) con el id de la corrida de otro lote, que no ve: nada.
    expect(await lecturasParaMarcar(gestor, a, { registro: "fermentationRun", registroId: fB })).toEqual([]);
    // Control: quien ve el lote de la corrida recibe esa misma lectura: la quitó la autorización, no la fuente.
    expect(ids(await lecturasParaMarcar(soloB, b, { registro: "fermentationRun", registroId: fB }))).toEqual([deB]);
  });

  it("el lote que entró en la corrida se toma de la corrida y no del lote que se mira: preguntando desde el lote de SALIDA de la corrida se ofrecen las lecturas del lote de entrada (R21)", async () => {
    const v = await version("LECT-8", ["fermentation"]);
    const a = await lote("LM8a"); //        entró en la corrida
    const salida = await lote("LM8s"); //   salió de ella: la transformación de su fin lo lleva como salida
    const p = await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    const f = await fermentacion(p.id, v.pasos[0]!, dia(2), { entrada: a, salida });
    const deLaEntrada = await lectura(a, 6, dia(2), { fermentationRunId: f });
    const deLaSalida = await lectura(salida, 5, dia(3), { fermentationRunId: f });
    const deLaCorrida = { registro: "fermentationRun", registroId: f } as const;
    // `gestor` ve los dos lotes: lo que decide cuál se ofrece es el lote que ENTRÓ —el que lee `resolveRunSourceLot` y el servicio acepta—, mire desde donde mire.
    expect(ids(await lecturasParaMarcar(gestor, salida, deLaCorrida))).toEqual([deLaEntrada]);
    expect(ids(await lecturasParaMarcar(gestor, a, deLaCorrida))).toEqual([deLaEntrada]);
    // Control: la lectura del lote de salida existe y lleva la corrida; la definición de la tarea 11 con ESE lote la devuelve, y con el de entrada no. Lo
    // que la deja fuera es que ese lote no entró en la corrida, no que no exista ni que `gestor` no la vea.
    const candidatasDe = async (loteDeLaCorrida: string) => ids((await lecturasCandidatasDeCierre(prisma, { ...deLaCorrida, loteDeLaCorrida })).candidatas);
    expect(await candidatasDe(salida)).toEqual([deLaSalida]);
    expect(await candidatasDe(a)).toEqual([deLaEntrada]);
  });

  it("con DOS transformaciones de la misma corrida, el lote que entró es el de la PRIMERA por fecha —ni la última por fecha ni la primera que se escribió— y sólo se ofrecen sus lecturas (R21)", async () => {
    const v = await version("LECT-9", ["fermentation"]);
    const a = await lote("LM9a"); //   entra en la primera transformación de la corrida (la del arranque)
    const b = await lote("LM9b"); //   entra en una POSTERIOR de la misma corrida; en la misma parcela, así que `gestor` ve los dos
    const p = await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    const f = await fermentacion(p.id, v.pasos[0]!, dia(2)); // cruda: las transformaciones se abren abajo
    // Se escriben en el orden CONTRARIO al de la fecha: la posterior primero. Así ni «la última por fecha» (orden descendente) ni «la primera que devuelva la
    // base» (sin orden) dan el lote de entrada; sólo «la primera por fecha» lo da.
    await abrirCorrida({ fermentationRunId: f }, dia(4), { entrada: b });
    await abrirCorrida({ fermentationRunId: f }, dia(2), { entrada: a });
    const deA = await lectura(a, 6, dia(2), { fermentationRunId: f });
    const deB = await lectura(b, 5, dia(4), { fermentationRunId: f });
    const deLaCorrida = { registro: "fermentationRun", registroId: f } as const;
    // Preguntando desde cualquiera de los dos lotes: lo que decide es el lote que ENTRÓ primero, no el que se mira.
    expect(ids(await lecturasParaMarcar(gestor, a, deLaCorrida))).toEqual([deA]);
    expect(ids(await lecturasParaMarcar(gestor, b, deLaCorrida))).toEqual([deA]);
    // Control: las dos lecturas existen, llevan la corrida y las ve `gestor`; la definición de la tarea 11 devuelve cada una con SU lote. La de `b` queda fuera
    // porque `b` no es el lote de entrada de la corrida, no porque no exista ni porque `gestor` no la vea.
    const candidatasDe = async (loteDeLaCorrida: string) => ids((await lecturasCandidatasDeCierre(prisma, { ...deLaCorrida, loteDeLaCorrida })).candidatas);
    expect(await candidatasDe(a)).toEqual([deA]);
    expect(await candidatasDe(b)).toEqual([deB]);
  });

  it("sin proceso abierto que cubra al lote, o con uno que vive en un lote que quien mira no ve, un manejo no ofrece nada", async () => {
    const sinProceso = await lote("LM5");
    await lectura(sinProceso, 11, dia(6));
    expect(await lecturasParaMarcar(gestor, sinProceso, { registro: "lotProcessIntervention" })).toEqual([]);

    const v = await version("LECT-5", ["pulping"]);
    const a = await lote("LM5a"); //          el proceso vive en la parcela A
    const b = await lote("LM5b", plotB); //   el descendiente, en la B
    await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id, startedAt: dia(5) });
    await enlazar([a], [b]);
    await lectura(a, 11, dia(6));
    await lectura(b, 12, dia(6));
    // `soloB` ve el descendiente, pero el proceso que lo cubre vive donde no ve: ni las lecturas de su propio lote se ofrecen.
    expect(await lecturasParaMarcar(soloB, b, { registro: "lotProcessIntervention" })).toEqual([]);
    // Control: quien ve el lote donde vive el proceso sí las recibe —las de ese lote—.
    expect(await lecturasParaMarcar(gestor, a, { registro: "lotProcessIntervention" })).toHaveLength(1);
  });

  it("sin permiso para VER el lote no se lee nada, y un lote que no existe es un error del proceso", async () => {
    const v = await version("LECT-6", ["fermentation"]);
    const a = await lote("LM6");
    const p = await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id });
    const f = await fermentacion(p.id, v.pasos[0]!, dia(2), { entrada: a });
    await lectura(a, 11, dia(2), { fermentationRunId: f });
    const de = (cuenta: string, lotId: string) => lecturasParaMarcar(cuenta, lotId, { registro: "fermentationRun", registroId: f });
    await expect(de(intruso, a)).rejects.toBeInstanceOf(TraceabilityAccessError);
    await expect(de(gestor, "00000000-0000-4000-8000-000000000000")).rejects.toThrow(new LotProcessError("lot_not_found"));
    // Control: con permiso, lee.
    expect(await de(gestor, a)).toHaveLength(1);
  });
});

describe("Parte 2a, tarea 13 — lo que la puerta no se traga: un catálogo incompleto y un fallo de la base", () => {
  it("si el catálogo tipo_paso no trae uno de los tipos, las pantallas fallan A VOZ ALTA y no ofrecen un id vacío (idsDeTipos)", async () => {
    const a = await lote("C1");
    type FindMany = typeof prisma.variableCatalogValue.findMany;
    const real = prisma.variableCatalogValue.findMany.bind(prisma.variableCatalogValue) as FindMany;
    // El catálogo REAL sin su «fermentation», sólo para quien pregunta por `tipo_paso` con su clave; lo demás —los seis catálogos de ejes, que preguntan con
    // `key: { in: … }`— pasa tal cual. No escribe nada.
    const sinFermentacion = vi.spyOn(prisma.variableCatalogValue, "findMany").mockImplementation(((args?: { where?: { catalog?: { key?: unknown } } }) =>
      real(args as never).then((filas) =>
        args?.where?.catalog?.key === "tipo_paso" ? (filas as unknown as { value: string }[]).filter((f) => f.value !== "fermentation") : filas,
      )) as never);
    try {
      await expect(pasosParaElegir(gestor, a, "fermentationRun")).rejects.toThrow("el catálogo tipo_paso no tiene «fermentation»");
      await expect(opcionesParaPlanear(gestor, a)).rejects.toThrow("el catálogo tipo_paso no tiene «fermentation»");
      // Control de que la espía vio las consultas: el rechazo viene de ESE catálogo incompleto y no de otro lado.
      expect(sinFermentacion).toHaveBeenCalled();
    } finally {
      sinFermentacion.mockRestore();
    }
    // Control: sin la espía las dos leen, y los tipos llegan con su id real.
    const tipos = (await pasosParaElegir(gestor, a, "fermentationRun")).tipos;
    expect(tipos.map((t) => t.tipo)).toEqual([...TIPOS_POR_REGISTRO.fermentationRun]);
    for (const t of tipos) expect(t.id, t.tipo).toBe(idDelTipo(t.tipo));
    expect((await opcionesParaPlanear(gestor, a)).tipos).toHaveLength(TIPOS_DE_PASO.length);
  });

  it("sólo la negativa de acceso se lee como «no lo ve»: si preguntarlo falla por otra cosa, el error sale y no se vuelve un «no» (puedeVer)", async () => {
    const v = await version("PUEDE-VER", ["fermentation"]);
    const a = await lote("PV1"); //          parcela A: el proceso vive aquí; la ven `gestor` y `ambos`, `soloB` NO
    const b = await lote("PV2", plotB); //   parcela B, descendiente: la ven `soloB` y `ambos`; `gestor` NO
    await abrirProcesoDePrueba(gestor, a, { processRecipeVersionId: v.id, startedAt: dia(5) });
    await enlazar([a], [b]);
    const deA = await lectura(a, 11, dia(6));
    const deB = await lectura(b, 12, dia(6));
    const unaVez = async <T>(fallaEn: string, que: () => Promise<T>): Promise<T> => {
      acceso.fallaEn = fallaEn;
      try {
        return await que();
      } finally {
        acceso.fallaEn = null;
      }
    };
    // Controles: sin el fallo, la negativa SÍ es un «no». `soloB` mira el hijo y no ve el lote donde vive el proceso; `gestor` mira el lote del proceso y
    // no ve la lectura del hijo. Y quien ve las dos cosas recibe todo (así el «no» de arriba es de los permisos y no de la fuente).
    expect(await pasosParaElegir(soloB, b, "fermentationRun")).toMatchObject({ visible: false, recetaTienePasos: true, pasos: [] });
    expect(ids(await lecturasParaMarcar(gestor, a, { registro: "lotProcessIntervention" }))).toEqual([deA]);
    expect(ids(await lecturasParaMarcar(ambos, a, { registro: "lotProcessIntervention" })).sort()).toEqual([deA, deB].sort());

    // Preguntar si `soloB` ve el lote del proceso (parcela A) falla por otra cosa: el error sale, no «visible: false». Se recoge el resultado sea cual sea,
    // y lo que se afirma es que es ESE error y que no es una negativa de acceso.
    const alMirarElProceso = await unaVez(plotA, () => pasosParaElegir(soloB, b, "fermentationRun")).catch((e: unknown) => e);
    expect(alMirarElProceso).toBeInstanceOf(Error);
    expect((alMirarElProceso as Error).message).toBe("la base de permisos no contestó (TEST)");
    expect(alMirarElProceso).not.toBeInstanceOf(TraceabilityAccessError);
    // Y preguntar si `gestor` ve la lectura del hijo (parcela B): el error sale, no una lista sin esa lectura.
    const alMirarLaLectura = await unaVez(plotB, () => lecturasParaMarcar(gestor, a, { registro: "lotProcessIntervention" })).catch((e: unknown) => e);
    expect(alMirarLaLectura).toBeInstanceOf(Error);
    expect((alMirarLaLectura as Error).message).toBe("la base de permisos no contestó (TEST)");
    // El interruptor volvió a su sitio: lo que pasaba antes, pasa ahora.
    expect(acceso.fallaEn).toBeNull();
    expect(await pasosParaElegir(soloB, b, "fermentationRun")).toMatchObject({ visible: false });
  });
});
