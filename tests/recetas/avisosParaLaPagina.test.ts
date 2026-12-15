/**
 * Parte 2a, tarea 13 — `avisosParaLaPagina`: los avisos de recepción que la página del proceso pinta (diseño §4.5, adjudicación I1 del cruce, y el
 * Ruling T12-INV del controlador, 2026-10-16). docs/superpowers/specs/2026-10-02-parte-2a-la-receta-con-pasos-design.md.
 *
 * Lo que mide esta prueba es lo que la función añade a `avisosDeRecepcion` (tarea 12, que calcula y no autoriza): que pida `view` sobre el lote, que
 * un proceso que vive en un lote que quien mira no ve no dé nada (R7), y —lo que añade el Ruling T12-INV— que **de una recepción cuyos lotes quien mira
 * no ve no salga ni su id, ni su fecha, ni su Brix**: el aviso se reduce a su tipo y su banda y los reducidos iguales se agrupan en uno. Cuáles son los
 * avisos y por qué (la banda, el Brix, la ascendencia) lo prueba `tests/recetas/recepcion.test.ts`.
 *
 * Las recepciones y los lotes de nivel 1 se hacen por los SERVICIOS (`recibirCereza`, `armarLote`), como en la prueba de la tarea 12: son de un
 * PROVEEDOR (organización `producer`), así que no necesitan jornada ni recolector, y nombrar la recepción da el nombre del proveedor. El lote donde vive
 * el proceso y sus descendientes van crudos, y la receta, cruda y publicada después. Cuentas con ámbito acotado, no Platform Admin: `gestor` es
 * Farm Manager de la finca y ve el beneficio y la parcela; `soloParcela` es Farm Operator de la parcela y NO ve el beneficio (un hermano sigue fuera).
 *
 * Cada caso lleva su control: la misma llamada con la respuesta contraria (nombrada contra reducida, con proceso visible contra oculto).
 *
 * **La limpieza descubre lo que borra** (regla 3 del contexto del PR-B): por el RUN y por las organizaciones de la corrida; cuenta lo que queda y falla si
 * sobra algo; y su control `> 0` vale para cualquier subconjunto (`-t`).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/db";
import { TraceabilityAccessError } from "../../lib/traceability/lots";
import { LotProcessError } from "../../lib/traceability/errorDeProceso";
import { TOPE_DE_LINAJE } from "../../lib/traceability/topeDeLinaje";
import { recibirCereza } from "../../lib/traceability/recepcionesDeCereza";
import { armarLote } from "../../lib/traceability/lotesDeBeneficio";
import { avisosParaLaPagina } from "../../lib/recetas/paraLasPantallas";
import { TIPOS_DE_AVISO_DE_RECEPCION } from "../../lib/recetas/recepcion";
import { abrirProcesoDePrueba, borrarProcesosDeLotesDonde } from "../helpers/procesoDePrueba";
import { borrarVinculosDeLote } from "../helpers/borrarVinculosDeLote";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";

const RUN = `avisos-${Date.now()}`;
let orgId: string, proveedorId: string, fincaId: string, beneficioId: string, parcelaId: string;
let scopeFinca: string, scopeParcela: string;
let gestor: string, soloParcela: string, intruso: string;
let versionId: string;
/** `true` cuando el `beforeAll` terminó: el control del `afterAll` (descubrió lo que el `beforeAll` creó) sólo vale entonces. */
let armado = false;
/** `value` → `id` del catálogo `tipo_paso`. */
const tipoDePaso = new Map<string, string>();
const recepciones: string[] = [];
const lotes: string[] = [];
const transformaciones: string[] = [];

/** El 2026-03-`d`, a mediodía UTC. */
const dia = (d: number) => new Date(Date.UTC(2026, 2, d, 12));
let n = 0;
const codigo = () => `TEST-${RUN}-${++n}`;

async function cuenta(label: string) {
  const p = await prisma.person.create({ data: { givenName: "TEST", familyName: label, displayName: `TEST ${label} (${RUN})`, locale: "es" } });
  return (await prisma.userAccount.create({ data: { personId: p.id, authProvider: "credentials", status: "active" } })).id;
}
function idDelTipo(tipo: string): string {
  const id = tipoDePaso.get(tipo);
  if (id === undefined) throw new Error(`el catálogo tipo_paso no tiene «${tipo}»: ¿se resembró la base propia después de la tarea 2?`);
  return id;
}

/** Una recepción de `kg` netos (bruto = kg + 1, con 2 recipientes de 0,5) del proveedor, con su Brix, o sin él si es `null`. */
async function recibir(kg: number, brix: number | null, recibidaAt: Date) {
  const r = await recibirCereza(gestor, {
    claveDeEnvio: randomUUID(), beneficioId, origen: { proveedorId }, recibidaAt,
    brutoKg: kg + 1, recipientes: 2, taraPorRecipienteKg: 0.5,
    brix: brix === null ? null : { valor: brix, puntoDeMuestreo: "CHERRY_PULP" },
  });
  recepciones.push(r.id);
  return r;
}
/** Un lote de nivel 1 en el beneficio, armado por el servicio con kilos de esas recepciones. */
async function loteDeBeneficio(partes: ReadonlyArray<{ recepcionId: string; kg: number }>) {
  const lote = await armarLote(gestor, { beneficioId, codigo: codigo(), recepciones: partes });
  lotes.push(lote.id);
  return lote.id;
}
/** Un lote crudo en la parcela: sin vínculo a ninguna recepción. */
async function loteEnLaParcela() {
  const id = (await prisma.lot.create({ data: {
    lotCode: codigo(), lotType: "cherry", organizationId: orgId, locationId: parcelaId, status: "approved", classification: "internal", createdBy: gestor,
  } })).id;
  lotes.push(id);
  return id;
}
/** Une dos lotes por una transformación cruda: el resolvedor sube de `hijo` a `padre`. */
async function enlazar(padre: string, hijo: string) {
  const t = await prisma.lotTransformation.create({ data: {
    transformationType: "stage_change", occurredAt: dia(5), provenanceClass: "original_record", createdBy: gestor,
    inputs: { create: [{ lotId: padre }] }, outputs: { create: [{ lotId: hijo }] },
  } });
  transformaciones.push(t.id);
}
interface PasoDePrueba { tipo: string; banda?: { min?: number; max?: number } }
/**
 * Una versión PUBLICADA de una receta de la organización con un paso por elemento de `pasos`, en ese orden (`seq` desde 1); un paso con `banda` lleva su
 * meta de Brix INICIAL con esos límites. Se crea en borrador, se le ponen los pasos y las metas, y se publica después, como en `avance.test.ts`: la
 * autoría por pasos es de la tarea 3. Devuelve el id de la versión y los ids de sus pasos.
 */
async function version(nombre: string, pasos: readonly PasoDePrueba[]) {
  const receta = await prisma.processRecipe.create({ data: { name: `TEST ${nombre} ${RUN}`, organizationId: orgId, status: "approved", createdBy: gestor } });
  const v = await prisma.processRecipeVersion.create({ data: { recipeId: receta.id, version: 1, status: "draft", createdBy: gestor } });
  const idsDePasos: string[] = [];
  for (const [i, p] of pasos.entries()) {
    const paso = await prisma.processRecipeStep.create({ data: { recipeVersionId: v.id, seq: i + 1, stepTypeValueId: idDelTipo(p.tipo) } });
    idsDePasos.push(paso.id);
    if (p.banda !== undefined) {
      await prisma.processTarget.create({ data: {
        recipeVersionId: v.id, recipeStepId: paso.id, phase: null, variable: "brix", moment: "initial", unit: "Bx",
        minValue: p.banda.min ?? null, maxValue: p.banda.max ?? null, targetValue: null,
      } });
    }
  }
  await prisma.processRecipeVersion.update({ where: { id: v.id }, data: { status: "approved" } });
  return { id: v.id, pasos: idsDePasos };
}
const abrir = (lotId: string, v: { id: string } = { id: versionId }) => abrirProcesoDePrueba(gestor, lotId, { processRecipeVersionId: v.id });
/** Las claves de un aviso, ordenadas: lo que el aviso LLEVA, para afirmar lo que NO lleva. */
const clavesDe = (aviso: object) => Object.keys(aviso).sort();

beforeAll(async () => {
  orgId = (await prisma.organization.create({ data: { organizationType: "farm", name: `TEST Finca (${RUN})`, status: "approved", classification: "internal" } })).id;
  proveedorId = (await prisma.organization.create({ data: { organizationType: "producer", name: `TEST Proveedor (${RUN})`, status: "approved", classification: "internal" } })).id;
  fincaId = (await prisma.location.create({ data: { name: `TEST Finca (${RUN})`, locationType: "site", classification: "internal", organizationId: orgId } })).id;
  beneficioId = (await prisma.location.create({ data: { name: `TEST Beneficio (${RUN})`, locationType: "beneficio", classification: "internal", parentLocationId: fincaId } })).id;
  parcelaId = (await prisma.location.create({ data: { name: `TEST Parcela (${RUN})`, locationType: "plot", classification: "internal", organizationId: orgId, parentLocationId: fincaId } })).id;
  gestor = await cuenta("Gestor");
  soloParcela = await cuenta("SoloParcela");
  intruso = await cuenta("Intruso");
  scopeFinca = (await prisma.scope.create({ data: { scopeType: "location", scopeRefId: fincaId } })).id;
  scopeParcela = (await prisma.scope.create({ data: { scopeType: "location", scopeRefId: parcelaId } })).id;
  const manager = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Farm Manager" } });
  const operator = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Farm Operator" } });
  await prisma.assignment.create({ data: { userAccountId: gestor, roleProfileId: manager.id, scopeId: scopeFinca } });
  await prisma.assignment.create({ data: { userAccountId: soloParcela, roleProfileId: operator.id, scopeId: scopeParcela } });
  for (const v of await prisma.variableCatalogValue.findMany({ where: { catalog: { key: "tipo_paso" } }, select: { id: true, value: true } })) {
    tipoDePaso.set(v.value, v.id);
  }
  // Una versión PUBLICADA con un paso `reception` y la banda del ejemplo del diseño (§4.5): Brix 18–24, como meta INICIAL.
  versionId = (await version("Recepción", [{ tipo: "reception", banda: { min: 18, max: 24 } }])).id;
  armado = true;
}, 60000);

afterAll(async () => {
  // La limpieza DESCUBRE lo que borra, no lo hereda del `beforeAll`: si éste muere antes de asignar `orgId`, `fincaId`, `gestor`… esas variables siguen
  // `undefined`, `assertDefinedWhere` lanza y abandona las filas que quedan. Todo sale de la marca del RUN: las organizaciones por su nombre, de ellas sus
  // ubicaciones y sus lotes; las personas por su `displayName` y de ellas las cuentas; de las ubicaciones, los ámbitos y las recepciones. Las listas que
  // llenan las pruebas se suman a lo descubierto. (CLAUDE.md del repositorio, «Una limpieza que se apoya en una variable del fixture no corre si el
  // `beforeAll` muere antes».)
  const ids = <T extends { id: string }>(filas: T[]) => filas.map((f) => f.id);
  const organizaciones = ids(await prisma.organization.findMany({ where: assertDefinedWhere({ name: { contains: RUN } }), select: { id: true } }));
  const ubicaciones = ids(await prisma.location.findMany({
    where: assertDefinedWhere({ OR: [{ organizationId: { in: organizaciones } }, { name: { contains: RUN } }] }), select: { id: true },
  }));
  const personas = ids(await prisma.person.findMany({ where: assertDefinedWhere({ displayName: { contains: RUN } }), select: { id: true } }));
  const cuentas = ids(await prisma.userAccount.findMany({ where: assertDefinedWhere({ personId: { in: personas } }), select: { id: true } }));
  const ambitos = ids(await prisma.scope.findMany({
    where: assertDefinedWhere({ scopeType: "location" as const, scopeRefId: { in: ubicaciones } }), select: { id: true },
  }));
  // Todo lo de la organización, no sólo lo apuntado: una prueba que cae a medias deja lotes que ninguna lista conoce, y `lot_organization_id_fkey` es RESTRICT.
  const deLaOrganizacion = ids(await prisma.lot.findMany({
    where: assertDefinedWhere({ OR: [{ organizationId: { in: organizaciones } }, { lotCode: { contains: RUN } }] }), select: { id: true },
  }));
  const todos = [...new Set([...lotes, ...deLaOrganizacion])];
  const ts = await prisma.lotTransformation.findMany({
    where: assertDefinedWhere({ OR: [{ inputs: { some: { lotId: { in: todos } } } }, { outputs: { some: { lotId: { in: todos } } } }] }),
    select: { id: true },
  });
  const idsT = [...new Set([...transformaciones, ...ts.map((t) => t.id)])];
  const delBeneficio = ids(await prisma.recepcionDeCereza.findMany({
    where: assertDefinedWhere({ OR: [{ beneficioId: { in: ubicaciones } }, { proveedorId: { in: organizaciones } }] }), select: { id: true },
  }));
  const idsR = [...new Set([...recepciones, ...delBeneficio])];
  const recetas = ids(await prisma.processRecipe.findMany({
    where: assertDefinedWhere({ OR: [{ organizationId: { in: organizaciones } }, { name: { contains: RUN } }] }), select: { id: true },
  }));
  const idsV = ids(await prisma.processRecipeVersion.findMany({ where: assertDefinedWhere({ recipeId: { in: recetas } }), select: { id: true } }));
  const idsP = ids(await prisma.processRecipeStep.findMany({ where: assertDefinedWhere({ recipeVersionId: { in: idsV } }), select: { id: true } }));
  const idsDeProcesos = ids(await prisma.lotProcess.findMany({ where: assertDefinedWhere({ lotId: { in: todos } }), select: { id: true } }));

  // 1. La auditoría, que cuelga de ids y no de una clave ajena, y todo lo que firmó el gestor: antes que su cuenta (el actor es SET NULL y después ya no
  //    se encontraría).
  const auditoria = () => assertDefinedWhere({
    OR: [{ entityId: { in: [...idsR, ...todos, ...idsT, ...idsV, ...idsP, ...recetas] } }, { actorUserAccountId: { in: cuentas } }],
  });
  await prisma.auditEvent.deleteMany({ where: auditoria() });
  // 2. Los procesos, con su auditoría: antes que las transformaciones y las recetas (RESTRICT).
  await borrarProcesosDeLotesDonde({ id: { in: todos } });
  // 3. El libro de masa y las transformaciones, antes que los lotes.
  await prisma.quantityEvent.deleteMany({ where: assertDefinedWhere({ lotId: { in: todos } }) });
  await prisma.lotTransformationInput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: idsT } }) });
  await prisma.lotTransformationOutput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: idsT } }) });
  await prisma.lotTransformation.deleteMany({ where: assertDefinedWhere({ id: { in: idsT } }) });
  // 4. Los vínculos lote↔recepción son inmutables: el ayudante los borra con el disparador apagado sólo dentro de su transacción. Después las
  //    recepciones, y por fin los lotes.
  await borrarVinculosDeLote(idsR);
  await prisma.recepcionDeCereza.deleteMany({ where: assertDefinedWhere({ id: { in: idsR } }) });
  await prisma.lot.deleteMany({ where: assertDefinedWhere({ id: { in: todos } }) });
  // 5. La receta, en orden de claves ajenas: metas, pasos, versiones, receta (las tres últimas se van con la receta: CASCADE). Por organización y ANTES de
  //    borrarla: `process_recipe.organization_id` es RESTRICT desde la tarea 1 (Ruling FK-ORG), así que borrarla con una receta viva falla y el `afterAll`
  //    abandonaría lo de abajo.
  await prisma.processTarget.deleteMany({ where: assertDefinedWhere({ recipeVersionId: { in: idsV } }) });
  await prisma.processRecipe.deleteMany({ where: assertDefinedWhere({ id: { in: recetas } }) });
  // 6. Las cuentas, las personas, las ubicaciones —el beneficio y la parcela cuelgan de la finca— y las dos organizaciones.
  await prisma.assignment.deleteMany({ where: assertDefinedWhere({ OR: [{ userAccountId: { in: cuentas } }, { scopeId: { in: ambitos } }] }) });
  await prisma.scope.deleteMany({ where: assertDefinedWhere({ id: { in: ambitos } }) });
  await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: { in: cuentas } }) });
  await prisma.person.deleteMany({ where: assertDefinedWhere({ id: { in: personas } }) });
  await prisma.location.deleteMany({ where: assertDefinedWhere({ id: { in: ubicaciones }, parentLocationId: { not: null } }) });
  await prisma.location.deleteMany({ where: assertDefinedWhere({ id: { in: ubicaciones } }) });
  await prisma.organization.deleteMany({ where: assertDefinedWhere({ id: { in: organizaciones } }) });

  // 7. Contar lo que queda del RUN: «limpió» y «pasó» no son lo mismo, y un borrado que no llegó se leería como un verde. Si algo sobra, el archivo FALLA
  //    aquí, con la tabla y la cuenta.
  const restos: [string, number][] = [
    ["organization", await prisma.organization.count({ where: { OR: [{ id: { in: organizaciones } }, { name: { contains: RUN } }] } })],
    ["location", await prisma.location.count({ where: { OR: [{ id: { in: ubicaciones } }, { name: { contains: RUN } }] } })],
    ["scope", await prisma.scope.count({ where: { id: { in: ambitos } } })],
    ["person", await prisma.person.count({ where: { OR: [{ id: { in: personas } }, { displayName: { contains: RUN } }] } })],
    ["userAccount", await prisma.userAccount.count({ where: { id: { in: cuentas } } })],
    ["assignment", await prisma.assignment.count({ where: { OR: [{ userAccountId: { in: cuentas } }, { scopeId: { in: ambitos } }] } })],
    ["lot", await prisma.lot.count({ where: { OR: [{ id: { in: todos } }, { lotCode: { contains: RUN } }] } })],
    ["lotProcess", await prisma.lotProcess.count({ where: { lotId: { in: todos } } })],
    ["recepcionDeCereza", await prisma.recepcionDeCereza.count({ where: { id: { in: idsR } } })],
    ["loteDesdeRecepcion", await prisma.loteDesdeRecepcion.count({ where: { OR: [{ recepcionId: { in: idsR } }, { lotId: { in: todos } }] } })],
    ["quantityEvent", await prisma.quantityEvent.count({ where: { lotId: { in: todos } } })],
    ["lotTransformation", await prisma.lotTransformation.count({ where: { id: { in: idsT } } })],
    ["processRecipe", await prisma.processRecipe.count({ where: { OR: [{ id: { in: recetas } }, { name: { contains: RUN } }] } })],
    ["processRecipeStep", await prisma.processRecipeStep.count({ where: { recipeVersionId: { in: idsV } } })],
    ["processTarget", await prisma.processTarget.count({ where: { recipeVersionId: { in: idsV } } })],
    ["auditEvent", await prisma.auditEvent.count({ where: auditoria() })],
    ["auditEvent (procesos)", await prisma.auditEvent.count({ where: { entityType: "lot_process", entityId: { in: idsDeProcesos } } })],
  ];
  const sobran = restos.filter(([, cuantas]) => cuantas > 0);
  if (sobran.length > 0) throw new Error(`avisosParaLaPagina.test: la limpieza dejó filas del RUN ${RUN}: ${sobran.map(([tabla, cuantas]) => `${tabla}=${cuantas}`).join(", ")}`);
  // Control del descubrimiento, que vale para cualquier subconjunto de pruebas: si el `beforeAll` terminó, creó dos organizaciones con la marca del RUN
  // (la finca y el proveedor), y la limpieza tuvo que encontrarlas. Sin él, un descubrimiento roto que no encuentra nada «limpia» con un cero.
  if (armado) expect(organizaciones.length, "el afterAll no encontró las organizaciones que el beforeAll creó: el descubrimiento está roto").toBe(2);
}, 60000);

describe("Parte 2a, tarea 13 — avisosParaLaPagina: los avisos de recepción, y qué se enseña de cada recepción según el lote que quien mira ve", () => {
  it("a quien ve el lote que armó la recepción se le da el aviso entero y la recepción nombrada; a quien no lo ve, el mismo aviso reducido a su tipo y su banda: ni id, ni fecha, ni Brix (T12-INV)", async () => {
    const alta = await recibir(20, 26, dia(1)); //   Brix 26: por encima de la banda 18–24
    const sinBrix = await recibir(20, null, dia(2)); // llegó sin medir
    const buena = await recibir(20, 21, dia(3)); //   dentro de la banda: no avisa (el control del cálculo)
    const nivel1 = await loteDeBeneficio([
      { recepcionId: alta.id, kg: 20 },
      { recepcionId: sinBrix.id, kg: 20 },
      { recepcionId: buena.id, kg: 20 },
    ]);
    const p = await loteEnLaParcela();
    await enlazar(nivel1, p);
    await abrir(p);

    const quienVeTodo = await avisosParaLaPagina(gestor, p);
    expect(quienVeTodo.map((a) => a.aviso.tipo)).toEqual(["brix_fuera_de_la_banda", "recepcion_sin_brix"]);
    expect(quienVeTodo[0]!.aviso).toMatchObject({ tipo: "brix_fuera_de_la_banda", recepcionId: alta.id, brix: 26, lado: "alto", banda: { min: 18, max: 24 } });
    expect(quienVeTodo[1]!.aviso).toMatchObject({ tipo: "recepcion_sin_brix", recepcionId: sinBrix.id, banda: { min: 18, max: 24 } });
    // Quien ve el beneficio, donde nació la recepción, la ve nombrada: es del proveedor.
    for (const a of quienVeTodo) expect(a.recepcion).toEqual({ origen: `TEST Proveedor (${RUN})`, detalle: null });
    for (const a of quienVeTodo) expect(TIPOS_DE_AVISO_DE_RECEPCION).toContain(a.aviso.tipo);
    // Las fechas con las que se compara lo que NO debe salir: las que la recepción guardó, que no tienen por qué ser las pedidas.
    const fechas = quienVeTodo.map((a) => ("recibidaAt" in a.aviso ? a.aviso.recibidaAt.toISOString() : ""));
    expect(fechas.every((f) => f.length > 0)).toBe(true);
    const completo = JSON.stringify(quienVeTodo);
    for (const dato of [alta.id, sinBrix.id, ...fechas]) expect(completo, `quien ve todo debe recibir ${dato}`).toContain(dato);

    // La respuesta contraria: `soloParcela` ve la parcela y el proceso que vive en ella, pero NO el beneficio donde se armó el lote de la recepción.
    // Los mismos dos avisos, por su tipo y su banda, y NADA de la recepción: ni su id, ni su fecha, ni su Brix, ni de dónde viene.
    const quienNoVeElBeneficio = await avisosParaLaPagina(soloParcela, p);
    expect(quienNoVeElBeneficio.map((a) => a.aviso.tipo)).toEqual(["brix_fuera_de_la_banda", "recepcion_sin_brix"]);
    for (const a of quienNoVeElBeneficio) {
      expect(a.recepcion).toBeNull();
      expect(clavesDe(a.aviso), `el aviso reducido ${a.aviso.tipo} lleva sólo su tipo y su banda`).toEqual(["banda", "tipo"]);
      expect("banda" in a.aviso && a.aviso.banda).toMatchObject({ min: 18, max: 24 });
    }
    const reducido = JSON.stringify(quienNoVeElBeneficio);
    for (const dato of [alta.id, sinBrix.id, buena.id, ...fechas]) expect(reducido, `quien no ve el lote no debe recibir ${dato}`).not.toContain(dato);
    for (const campo of ["recepcionId", "recibidaAt", "brix", "lado"]) expect(reducido, `quien no ve el lote no debe recibir el campo ${campo}`).not.toContain(`"${campo}"`);
    expect(reducido).not.toContain(`TEST Proveedor (${RUN})`);
  });

  it("varias recepciones fuera de la banda que quien mira no ve dan UN aviso reducido por tipo y banda, y quien las ve recibe una por recepción", async () => {
    const alta1 = await recibir(20, 26, dia(1));
    const alta2 = await recibir(20, 28, dia(2));
    const sinBrix = await recibir(20, null, dia(3));
    const nivel1 = await loteDeBeneficio([
      { recepcionId: alta1.id, kg: 20 },
      { recepcionId: alta2.id, kg: 20 },
      { recepcionId: sinBrix.id, kg: 20 },
    ]);
    const p = await loteEnLaParcela();
    await enlazar(nivel1, p);
    await abrir(p);
    // Control: quien ve el beneficio recibe una por recepción —son tres—, cada una con su id.
    const entera = await avisosParaLaPagina(gestor, p);
    expect(entera.map((a) => a.aviso.tipo)).toEqual(["brix_fuera_de_la_banda", "brix_fuera_de_la_banda", "recepcion_sin_brix"]);
    expect(new Set(entera.map((a) => ("recepcionId" in a.aviso ? a.aviso.recepcionId : null))).size).toBe(3);
    // Quien no lo ve: un aviso por tipo (y banda) —«hay recepciones fuera de la banda»—, no una por cada una que no puede ver ni cuántas son.
    const reducidos = await avisosParaLaPagina(soloParcela, p);
    expect(reducidos.map((a) => a.aviso.tipo)).toEqual(["brix_fuera_de_la_banda", "recepcion_sin_brix"]);
    expect(reducidos.every((a) => a.recepcion === null)).toBe(true);
  });

  it("los avisos reducidos se agrupan por tipo y por paso de la receta: dos pasos de recepción dan dos avisos reducidos aunque las recepciones sean varias", async () => {
    const dosBandas = await version("DOS-BANDAS", [
      { tipo: "reception", banda: { min: 18, max: 24 } },
      { tipo: "reception", banda: { min: 10, max: 12 } },
    ]);
    const r1 = await recibir(20, 26, dia(1)); //   fuera de las dos bandas
    const r2 = await recibir(20, 28, dia(2)); //   también
    const nivel1 = await loteDeBeneficio([
      { recepcionId: r1.id, kg: 20 },
      { recepcionId: r2.id, kg: 20 },
    ]);
    const p = await loteEnLaParcela();
    await enlazar(nivel1, p);
    await abrir(p, dosBandas);
    const seqDe = (a: { aviso: object }) => ("banda" in a.aviso ? (a.aviso.banda as { seq: number }).seq : null);
    // Control: quien ve el beneficio recibe un aviso por recepción y por banda: cada recepción contra la banda del paso 1 y contra la del 2.
    const entera = await avisosParaLaPagina(gestor, p);
    expect(entera.map(seqDe)).toEqual([1, 2, 1, 2]);
    // Quien no lo ve: uno por paso —lo que la receta pidió—, no uno por recepción ni uno solo por tipo.
    const reducidos = await avisosParaLaPagina(soloParcela, p);
    expect(reducidos.map((a) => [a.aviso.tipo, seqDe(a)])).toEqual([["brix_fuera_de_la_banda", 1], ["brix_fuera_de_la_banda", 2]]);
  });

  it("un proceso que vive en un lote que quien mira no ve no da avisos (R7), y quien ve ese lote los recibe", async () => {
    const alta = await recibir(20, 27, dia(4));
    const nivel1 = await loteDeBeneficio([{ recepcionId: alta.id, kg: 20 }]);
    await abrir(nivel1); //                     el proceso vive en el beneficio
    const q = await loteEnLaParcela();
    await enlazar(nivel1, q); //                y la parcela lo hereda
    expect(await avisosParaLaPagina(soloParcela, q)).toEqual([]);
    // Control: quien ve el beneficio, donde vive el proceso, recibe el aviso.
    const delGestor = await avisosParaLaPagina(gestor, q);
    expect(delGestor).toHaveLength(1);
    expect(delGestor[0]!.aviso).toMatchObject({ tipo: "brix_fuera_de_la_banda", recepcionId: alta.id, brix: 27, lado: "alto" });
  });

  it("un lote que no viene de ninguna recepción registrada tiene su aviso propio, sin recepción que nombrar y para quien sea; sin proceso no hay avisos", async () => {
    const d = await loteEnLaParcela();
    await abrir(d);
    for (const quien of [gestor, soloParcela]) {
      expect(await avisosParaLaPagina(quien, d)).toEqual([{ aviso: { tipo: "sin_recepcion" }, recepcion: null }]);
    }
    // Control: el mismo lote sin proceso —otro lote, sin abrir— no tiene a qué compararse.
    expect(await avisosParaLaPagina(gestor, await loteEnLaParcela())).toEqual([]);
  });

  it("si la receta no declara la recepción, o la declara sin banda, el aviso lo dice —sin recepción que nombrar— a quien mire (PE-77/78)", async () => {
    // Una receta SIN paso `reception`: la receta no declara lo que se iba a comparar.
    const sinPaso = await version("SIN-PASO", [{ tipo: "fermentation" }]);
    const a = await loteEnLaParcela();
    await abrir(a, sinPaso);
    // Una receta con el paso `reception` y SIN banda (ni mínimo ni máximo): el paso existe y no trae con qué comparar.
    const sinBanda = await version("SIN-BANDA", [{ tipo: "reception" }]);
    const b = await loteEnLaParcela();
    await abrir(b, sinBanda);
    for (const quien of [gestor, soloParcela]) {
      expect(await avisosParaLaPagina(quien, a)).toEqual([{ aviso: { tipo: "receta_sin_paso_de_recepcion" }, recepcion: null }]);
      // El aviso del paso va primero, y después que el lote no viene de ninguna recepción.
      expect(await avisosParaLaPagina(quien, b)).toEqual([
        { aviso: { tipo: "paso_de_recepcion_sin_banda", stepId: sinBanda.pasos[0], seq: 1 }, recepcion: null },
        { aviso: { tipo: "sin_recepcion" }, recepcion: null },
      ]);
    }
    // Control: con la banda declarada no hay ni uno ni otro de esos dos avisos.
    const c = await loteEnLaParcela();
    await abrir(c);
    const tipos = (await avisosParaLaPagina(gestor, c)).map((x) => x.aviso.tipo);
    expect(tipos).not.toContain("receta_sin_paso_de_recepcion");
    expect(tipos).not.toContain("paso_de_recepcion_sin_banda");
  });

  it("un linaje más hondo que el tope sale como lineage_too_deep, no como una lista vacía que se leería «sin avisos»", { timeout: 120000 }, async () => {
    // El proceso se abre ANTES de armar la cadena: `abrirProceso` bloquea el linaje y rechazaría uno ya demasiado hondo.
    const abajo = await loteEnLaParcela();
    await abrir(abajo);
    // Control, antes de hondar: con el linaje de un solo lote la función contesta.
    expect((await avisosParaLaPagina(gestor, abajo)).map((a) => a.aviso.tipo)).toEqual(["sin_recepcion"]);
    let hijo = abajo;
    for (let i = 0; i <= TOPE_DE_LINAJE + 1; i++) {
      const padre = await loteEnLaParcela();
      await enlazar(padre, hijo);
      hijo = padre;
    }
    await expect(avisosParaLaPagina(gestor, abajo)).rejects.toThrow(new LotProcessError("lineage_too_deep"));
    await expect(avisosParaLaPagina(gestor, abajo)).rejects.toBeInstanceOf(LotProcessError);
  });

  it("sin permiso para VER el lote no se lee nada, y un lote que no existe es un error del proceso", async () => {
    const d = await loteEnLaParcela();
    await abrir(d);
    await expect(avisosParaLaPagina(intruso, d)).rejects.toBeInstanceOf(TraceabilityAccessError);
    await expect(avisosParaLaPagina(gestor, "00000000-0000-4000-8000-000000000000")).rejects.toThrow(new LotProcessError("lot_not_found"));
    // Control: con permiso, lee.
    expect(await avisosParaLaPagina(gestor, d)).toHaveLength(1);
  });
});
