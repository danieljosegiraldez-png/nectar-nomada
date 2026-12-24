/**
 * La ficha y el informe de un lote autorizan **cada lote relacionado por separado** (Daniel, 2026-12-23): de uno que
 * quien mira no puede ver no sale nada —ni código, ni datos, ni procedencia— y se dice que hay algo que no se ve.
 *
 * Cada caso lleva dos cuentas sobre el mismo lote: la que ve el lote pero no el otro, y una que ve ambos. La segunda
 * es el control: sin ella, «no aparece» pasaría también con una lectura que nunca lo trae.
 *
 * Con base: grupo `base-sembrada` de `scripts/pruebas-por-compuerta.txt`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prerenderToNodeStream } from "react-dom/static";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { prisma } from "../../lib/db";
import { createLot, getLotDetail, recordTransformation, TraceabilityAccessError } from "../../lib/traceability/lots";
import { getLotReport } from "../../lib/traceability/reports";
import { recordHarvestEvent } from "../../lib/traceability/harvest";
import { startFermentationRun, recordFermentationIntervention, endFermentationRun } from "../../lib/traceability/fermentation";
import { recordLabourEntry, recordMaterialConsumptionEntry } from "../../lib/traceability/operations";
import { recordMeasurement } from "../../lib/traceability/measurements";
import { codigosYaDerivadosDe, getSelectionOutturn } from "../../lib/traceability/selection";
import { veredictoDeCalidadDelLote } from "../../lib/traceability/veredictoDelLote";
import { clasificacionDeLote } from "../../lib/traceability/clasificacionVerde";
import { recepcionesALaVista } from "../../lib/traceability/lotesDeBeneficio";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";
import { borrarVinculosDeLote } from "../helpers/borrarVinculosDeLote";
import { abrirProcesoDePrueba, borrarProcesosDeLotesDonde } from "../helpers/procesoDePrueba";
import { ambitoDePlataforma } from "../helpers/ambitoDePlataforma";

/**
 * Las dos páginas se pintan de verdad, contra la base. Sólo se simulan los bordes: quién hay en sesión, los textos
 * (cada uno sale como su clave y sus valores), la navegación y la firma de una foto.
 */
const doble = vi.hoisted(() => {
  const t = Object.assign((clave: string, valores?: Record<string, unknown>) => (valores ? `${clave} ${JSON.stringify(valores)}` : clave), {
    has: () => false,
    rich: (clave: string) => clave,
    raw: (clave: string) => clave,
  });
  return { usuario: "", t };
});
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: async () => ({ userAccountId: doble.usuario }) }));
vi.mock("next-intl", () => ({ useTranslations: () => doble.t, useLocale: () => "es" }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => doble.t, getLocale: async () => "es" }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: () => {
    throw new Error("redirect");
  },
  useRouter: () => ({ push() {}, refresh() {}, replace() {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../../lib/traceability/media", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/media")>()),
  getSignedUrlForAsset: async (clave: string) => `firmada:${clave}`,
}));

const { default: paginaDeFicha } = await import("../../app/lots/[id]/page");
const { default: paginaDeInforme } = await import("../../app/lots/[id]/report/page");

/** El HTML completo de una página para una cuenta. Un error a medio pintar tumba la prueba. */
async function pintar(pagina: "ficha" | "informe", quien: string, id: string): Promise<string> {
  doble.usuario = quien;
  const params = Promise.resolve({ id });
  const arbol = pagina === "ficha" ? await paginaDeFicha({ params, searchParams: Promise.resolve({}) }) : await paginaDeInforme({ params });
  const errores: unknown[] = [];
  const { prelude } = await prerenderToNodeStream(arbol, { onError: (e) => void errores.push(e) });
  let html = "";
  for await (const trozo of prelude) html += String(trozo);
  expect(errores).toEqual([]);
  return html;
}

const R = `porlote-${Date.now()}`;
const HOY = new Date("2026-03-01T12:00:00Z");

/** Lo que identifica a cada lote que alguna cuenta no puede ver. Textos propios de esta corrida. */
const M = {
  origen: {
    codigo: `${R}-ORIGEN`,
    tanque: `${R}-tanque`,
    intervencion: `${R}-intervencion`,
    jornal: `${R}-jornal`,
    material: `${R}-material`,
    foto: `${R}/foto.jpg`,
    proveedor: `${R} entrega-origen`,
  },
  proveedorB: `${R} entrega-B`,
  cierre: { nota: `${R}-nota-de-cierre` },
  hermana: { codigo: `${R}-S2`, cantidad: "37.25" },
  seleccion: { nota: `${R}-nota-de-seleccion` },
  rama: { codigo: `${R}-RAMA-A`, cantidad: "23.75", brix: "21.37", parcela: `${R} parcela A`, proveedor: `${R} entrega-A` },
  mezcla: { nota: `${R}-nota-de-mezcla` },
  miel: { codigo: `${R}-MIEL`, caja: `${R}-caja`, apiario: `${R} apiario` },
};

const ids = {
  hijo: "", origen: "", corrida: "",
  s: "", s1: "", s2: "", seleccion: "",
  ramaA: "", ramaB: "", mezcla: "",
  miel: "", frasco: "",
};

/** `parte` ve el lote mirado y no el otro; `todo` ve ambos. */
const cuentas = { parte: "", todo: "", parteB: "", todoAB: "" };

async function cuenta(nombre: string, asignaciones: Array<{ perfil: string; scopeType: "project" | "location" | "platform"; ref?: string }>) {
  const persona = await prisma.person.create({
    data: { givenName: "TEST", familyName: nombre, displayName: `TEST ${R} ${nombre}`, locale: "es" },
  });
  const id = (await prisma.userAccount.create({ data: { personId: persona.id, authProvider: "credentials", status: "active" } })).id;
  for (const a of asignaciones) {
    const rol = await prisma.roleProfile.findUniqueOrThrow({ where: { name: a.perfil } });
    let scopeId: string;
    if (a.scopeType === "platform") scopeId = await ambitoDePlataforma();
    else {
      const donde = { scopeType: a.scopeType, scopeRefId: a.ref! };
      scopeId = ((await prisma.scope.findFirst({ where: donde })) ?? (await prisma.scope.create({ data: donde }))).id;
    }
    await prisma.assignment.create({ data: { userAccountId: id, roleProfileId: rol.id, scopeId } });
  }
  return id;
}

beforeAll(async () => {
  const escritor = await cuenta("escritor", [{ perfil: "Platform Admin", scopeType: "platform" }]);

  const organizationId = (await prisma.organization.create({ data: { name: `TEST ${R} finca`, organizationType: "farm", status: "approved" } })).id;
  const lugar = async (name: string, locationType: "site" | "plot" | "apiary_site", parentLocationId?: string) =>
    (await prisma.location.create({ data: { name, locationType, organizationId, parentLocationId, status: "approved" } })).id;
  const finca = await lugar(`TEST ${R} finca`, "site");
  const parcela = await lugar(`TEST ${R} parcela`, "plot", finca);
  const projectId = (await prisma.project.create({ data: { name: `TEST ${R}`, status: "approved", classification: "internal" } })).id;
  cuentas.parte = await cuenta("parte", [{ perfil: "Farm Operator", scopeType: "project", ref: projectId }]);
  cuentas.todo = await cuenta("todo", [{ perfil: "Platform Admin", scopeType: "project", ref: projectId }]);

  // 1. El origen queda oculto por CLASIFICACIÓN: la salida de su fermentación nace `internal`.
  const cosecha = await recordHarvestEvent(escritor, {
    lotCode: M.origen.codigo, locationId: parcela, organizationId, projectId, harvestedAt: HOY, cherryWeightKg: 100, provenanceClass: "measured_fact",
  });
  ids.origen = cosecha.lot.id;
  await abrirProcesoDePrueba(escritor, ids.origen);
  const { run } = await startFermentationRun(escritor, { lotId: ids.origen, vesselNote: M.origen.tanque, startedAt: HOY, provenanceClass: "original_record" });
  ids.corrida = run.id;
  await recordFermentationIntervention(escritor, { fermentationRunId: run.id, interventionType: "agitation", occurredAt: HOY, notes: M.origen.intervencion });
  const enLaCorrida = { lotId: ids.origen, parent: { kind: "fermentationRun" as const, fermentationRunId: run.id }, occurredAt: HOY, provenanceClass: "direct_observation" as const };
  await recordLabourEntry(escritor, { ...enLaCorrida, workerCount: 2, hours: 3, taskNote: M.origen.jornal });
  await recordMaterialConsumptionEntry(escritor, { ...enLaCorrida, materialName: M.origen.material, batchLabel: "b1" });
  await recordMeasurement(escritor, { lotId: ids.origen, fermentationRunId: run.id, variable: "ph", value: 4.11, unit: "pH", occurredAt: HOY, provenanceClass: "measured_fact" });
  await prisma.asset.create({
    data: { assetType: "photo", storageKey: M.origen.foto, storageBucket: "x", mimeType: "image/jpeg", sizeBytes: 1, fermentationRunId: run.id, provenanceClass: "direct_observation" },
  });
  const { outputLot } = await endFermentationRun(escritor, {
    fermentationRunId: run.id, endedAt: new Date("2026-03-03T12:00:00Z"), outputLotCode: `${R}-HIJO`, outputLotType: "processing",
    quantity: 61.5, unit: "kg", notes: M.cierre.nota, provenanceClass: "original_record",
  });
  ids.hijo = outputLot.id;
  await prisma.lot.update({ where: { id: ids.origen }, data: { classification: "confidential" } });

  // 2. Hermanas: S se separa en S1 y S2, y S2 queda confidencial.
  ids.s = (await createLot(escritor, { lotCode: `${R}-S`, lotType: "green", organizationId, projectId })).id;
  const division = await recordTransformation(escritor, {
    transformationType: "selection", occurredAt: HOY, provenanceClass: "original_record", notes: M.seleccion.nota,
    inputs: [{ lotId: ids.s, quantity: 100, unit: "kg" }],
    outputs: [
      { lotCode: `${R}-S1`, lotType: "green", quantity: 62, unit: "kg" },
      { lotCode: M.hermana.codigo, lotType: "green", quantity: 37.25, unit: "kg" },
    ],
    acceptUnexplained: { reason: "prueba" },
  });
  ids.seleccion = division.transformation.id;
  ids.s1 = division.outputLots[0]!.id;
  ids.s2 = division.outputLots[1]!.id;
  // Con malla declarada, la misma selección es también una clasificación de verde.
  await prisma.lot.updateMany({ where: { id: { in: [ids.s1, ids.s2] } }, data: { greenScreenStatus: "measured", greenScreenSystem: "redonda_internacional", greenScreenMin: 17, greenScreenMax: 18 } });
  await prisma.lot.update({ where: { id: ids.s2 }, data: { classification: "confidential" } });

  // El veredicto de S resume las salidas de su selección: aquí, con los kilos de la hermana como flotes.
  await prisma.veredictoDeCalidadDePedido.create({
    data: { lotId: ids.s, selecciones: 1, insumoKg: 100, aceptadoKg: 62, verdeKg: 0, flotesKg: 37.25, juicio: "NO_CUMPLE", motivo: `${R}-motivo`, actualizadoAt: HOY },
  });
  // Dos códigos con la forma de una sugerencia (`<padre>-<letras>`) y uno escrito a mano.
  for (const sufijo of ["A", "AB", "COMPRADOR"]) await createLot(escritor, { lotCode: `${R}-S-${sufijo}`, lotType: "green", organizationId, projectId });

  // 3. Mezcla de dos parcelas, sin proyecto: una queda oculta por ÁMBITO.
  const parcelaA = await lugar(M.rama.parcela, "plot", finca);
  const parcelaB = await lugar(`${R} parcela B`, "plot", finca);
  cuentas.parteB = await cuenta("parteB", [{ perfil: "Farm Operator", scopeType: "location", ref: parcelaB }]);
  cuentas.todoAB = await cuenta("todoAB", [
    { perfil: "Farm Operator", scopeType: "location", ref: parcelaA },
    { perfil: "Farm Operator", scopeType: "location", ref: parcelaB },
  ]);
  const cosechar = async (codigo: string, locationId: string, cherryWeightKg: number) =>
    (await recordHarvestEvent(escritor, { lotCode: codigo, locationId, organizationId, harvestedAt: HOY, cherryWeightKg, provenanceClass: "measured_fact" })).lot.id;
  ids.ramaA = await cosechar(M.rama.codigo, parcelaA, 40);
  ids.ramaB = await cosechar(`${R}-RAMA-B`, parcelaB, 30);
  await recordMeasurement(escritor, { lotId: ids.ramaA, variable: "brix", value: 21.37, unit: "Bx", occurredAt: HOY, provenanceClass: "measured_fact" });
  // Recepciones, lo que la ficha pinta en «de dónde viene»: una de la rama A y otra de la B —la mezcla tiene a la
  // vez una a la vista y otra no—, y una del origen oculto, que deja a su salida sin ninguna a la vista.
  const recibir = async (lotId: string, proveedor: string, kg: number, clave: string) => {
    const proveedorId = (await prisma.organization.create({ data: { name: proveedor, organizationType: "farm", status: "approved" } })).id;
    const recepcion = await prisma.recepcionDeCereza.create({
      data: { claveDeEnvio: `${R}-${clave}`, beneficioId: finca, proveedorId, recibidaPor: escritor, recibidaAt: HOY, brutoKg: 41, recipientes: 1, taraPorRecipienteKg: 1, netoKg: 40 },
    });
    await prisma.loteDesdeRecepcion.create({ data: { lotId, recepcionId: recepcion.id, kg } });
  };
  await recibir(ids.ramaA, M.rama.proveedor, 17.125, "recepcion-a");
  await recibir(ids.ramaB, M.proveedorB, 11.375, "recepcion-b");
  await recibir(ids.origen, M.origen.proveedor, 33.875, "recepcion-origen");
  // La salida hereda proyecto y lugar de la PRIMERA entrada: por eso B va delante.
  const mezcla = await recordTransformation(escritor, {
    transformationType: "blend", occurredAt: HOY, provenanceClass: "original_record", notes: M.mezcla.nota,
    inputs: [{ lotId: ids.ramaB, quantity: 20, unit: "kg" }, { lotId: ids.ramaA, quantity: 23.75, unit: "kg" }],
    outputs: [{ lotCode: `${R}-MEZCLA`, lotType: "cherry", quantity: 43.75, unit: "kg" }],
  });
  ids.mezcla = mezcla.outputLots[0]!.id;

  // 4. Miel: el lote de la cosecha queda oculto y el frasco no.
  const apiario = await lugar(M.miel.apiario, "apiary_site");
  const caja = await prisma.hive.create({ data: { identifier: M.miel.caja, locationId: apiario, projectId } });
  const colonia = await prisma.colony.create({ data: { hiveId: caja.id, startedAt: HOY, originType: "purchased", provenanceClass: "direct_observation" } });
  ids.miel = (await createLot(escritor, { lotCode: M.miel.codigo, lotType: "honey", organizationId, projectId })).id;
  await prisma.apiaryHarvestEvent.create({ data: { colonyId: colonia.id, occurredAt: HOY, resultingLotId: ids.miel, provenanceClass: "measured_fact" } });
  const frasco = await recordTransformation(escritor, {
    transformationType: "split", occurredAt: HOY, provenanceClass: "original_record",
    inputs: [{ lotId: ids.miel }], outputs: [{ lotCode: `${R}-FRASCO`, lotType: "honey" }],
  });
  ids.frasco = frasco.outputLots[0]!.id;
  await prisma.lot.update({ where: { id: ids.miel }, data: { classification: "confidential" } });
}, 120_000);

/**
 * Todo lo que una lectura devolvió, en una sola cadena: ids, textos, cantidades. `Map` y `Set` no salen en
 * `JSON.stringify`, así que se abren.
 */
const volcar = (valor: unknown) => JSON.stringify(valor, (_k, v) => (v instanceof Map || v instanceof Set ? [...v] : v));

/** Las marcas que aparecen en `valor`. */
const presentes = (valor: unknown, marcas: string[]) => {
  const texto = volcar(valor);
  return marcas.filter((m) => texto.includes(m));
};

describe("el origen que quien mira no puede ver", () => {
  // El proveedor de la recepción no está en estas dos lecturas: lo pinta la ficha, y se prueba abajo.
  const { proveedor: _deLaRecepcion, ...delOrigen } = M.origen;
  const marcas = () => [...Object.values(delOrigen), M.cierre.nota, ids.origen, ids.corrida];

  it("la puerta: la cuenta de la parte no entra al origen y la otra sí", async () => {
    await expect(getLotDetail(cuentas.parte, ids.origen)).rejects.toThrow(TraceabilityAccessError);
    await expect(getLotDetail(cuentas.todo, ids.origen)).resolves.toBeDefined();
  });

  it("control: quien ve ambos lo recibe todo en la ficha y en el informe", async () => {
    expect(presentes(await getLotDetail(cuentas.todo, ids.hijo), marcas())).toEqual(marcas());
    const informe = await getLotReport(cuentas.todo, ids.hijo);
    expect(presentes(informe, marcas())).toEqual(marcas());
    expect(informe.measurements.map((m) => m.value.toString())).toContain("4.11");
    expect(informe.ancestorLots.map((l) => l.id)).toEqual([ids.origen]);
    expect(informe.hayLotesOcultos).toBe(false);
  });

  it("quien ve sólo la salida no recibe nada del origen, y sabe que existe", async () => {
    const ficha = await getLotDetail(cuentas.parte, ids.hijo);
    expect(presentes(ficha, marcas())).toEqual([]);
    expect(ficha.lineage.ancestorLotIds).toEqual([]);
    expect(ficha.lineage.ancestrosOcultos).toBe(1);
    expect(ficha.hayLotesOcultos).toBe(true);
    // La operación que creó el lote sigue en su historia, con su salida y sin la entrada ajena.
    expect(ficha.transformations.map((t) => [t.transformationType, t.lotesOcultos, t.inputs.length, t.outputs.length])).toEqual([
      ["stage_change", 1, 0, 1],
    ]);

    const informe = await getLotReport(cuentas.parte, ids.hijo);
    expect(presentes(informe, marcas())).toEqual([]);
    expect(informe.measurements).toEqual([]);
    expect(informe.fermentationRuns).toEqual([]);
    expect(informe.ancestorLots).toEqual([]);
    expect(informe.origins.harvestEvents).toEqual([]);
  });
});

describe("la hermana que quien mira no puede ver", () => {
  const marcas = () => [M.hermana.codigo, M.hermana.cantidad, M.seleccion.nota, ids.s2];

  it("control: quien ve ambas la recibe, desde la hermana visible y desde la madre", async () => {
    // Desde S1, la hermana no está en la genealogía: su código sólo llega desde la madre.
    expect(presentes(await getLotDetail(cuentas.todo, ids.s1), marcas())).toEqual([M.hermana.cantidad, M.seleccion.nota, ids.s2]);
    expect(presentes(await getLotDetail(cuentas.todo, ids.s), marcas())).toEqual(marcas());
  });

  it("quien no la ve no la recibe: ni código, ni kilos, ni la nota compartida", async () => {
    for (const lote of [ids.s1, ids.s]) {
      const ficha = await getLotDetail(cuentas.parte, lote);
      expect(presentes(ficha, marcas())).toEqual([]);
      expect(ficha.hayLotesOcultos).toBe(true);
      expect(presentes(await getLotReport(cuentas.parte, lote), marcas())).toEqual([]);
    }
    const desdeLaMadre = await getLotDetail(cuentas.parte, ids.s);
    expect(desdeLaMadre.lineage.derivadosOcultos).toBe(1);
    expect(desdeLaMadre.lineage.descendantLotIds).toEqual([ids.s1]);
  });

  it("el cuajado enseña lo suyo y cuenta lo demás", async () => {
    const completo = await getSelectionOutturn(ids.seleccion, (await getLotDetail(cuentas.todo, ids.s1)).lotesVisibles);
    expect(completo.accepted.map((s) => s.lotId).sort()).toEqual([ids.s1, ids.s2].sort());
    expect(completo.otrosLotes).toBe(0);

    const parte = await getSelectionOutturn(ids.seleccion, (await getLotDetail(cuentas.parte, ids.s1)).lotesVisibles);
    expect(presentes(parte, marcas())).toEqual([]);
    expect(parte.accepted.map((s) => [s.lotId, s.quantity, s.sharePct])).toEqual([[ids.s1, 62, 62]]);
    expect(parte.otrosLotes).toBe(1);
    expect(parte.unexplainedQuantity).toBeNull();
    expect(parte.declaredLossQuantity).toBeNull();
  });

  it("sin la madre a la vista tampoco sale el porcentaje, que diría su total", async () => {
    const sinMadre = await getSelectionOutturn(ids.seleccion, new Set([ids.s1]));
    expect(sinMadre.accepted.map((s) => [s.quantity, s.sharePct])).toEqual([[62, null]]);
  });

  it("la clasificación por malla tampoco la enseña", async () => {
    const completo = await clasificacionDeLote(cuentas.todo, ids.s);
    expect(completo?.mallas.map((m) => m.lotId).sort()).toEqual([ids.s1, ids.s2].sort());
    expect(completo?.salidasOcultas).toBe(0);

    const parte = await clasificacionDeLote(cuentas.parte, ids.s);
    expect(presentes(parte, marcas())).toEqual([]);
    expect(parte?.mallas.map((m) => [m.lotId, m.kg, m.pct])).toEqual([[ids.s1, 62, 62]]);
    expect(parte?.salidasOcultas).toBe(1);
    expect(parte?.noExplicadoKg).toBeNull();
  });
});

describe("el veredicto de calidad de un lote con una salida que quien mira no puede ver", () => {
  const pintado = async (quien: string) => veredictoDeCalidadDelLote(ids.s, (await getLotDetail(quien, ids.s)).lotesVisibles);

  it("control: quien ve todas las salidas recibe juicio, motivo y masas", async () => {
    const v = await pintado(cuentas.todo);
    expect(v?.motivo).toBe(`${R}-motivo`);
    expect(Number(v?.masas?.flotesKg)).toBe(37.25);
  });

  it("quien no ve una recibe sólo el juicio", async () => {
    expect(await pintado(cuentas.parte)).toEqual({ juicio: "NO_CUMPLE", motivo: null, masas: null });
  });
});

describe("los códigos usados que la ficha manda al formulario de selección", () => {
  it("son sólo los que pueden chocar con una sugerencia", async () => {
    expect((await codigosYaDerivadosDe(ids.s)).sort()).toEqual([`${R}-S-A`, `${R}-S-AB`]);
  });
});

describe("la rama de una mezcla que quien mira no puede ver", () => {
  const marcas = () => [M.rama.codigo, M.rama.cantidad, M.mezcla.nota, ids.ramaA];

  it("control: quien ve las dos parcelas la recibe, con su lectura y su parcela", async () => {
    expect(presentes(await getLotDetail(cuentas.todoAB, ids.mezcla), marcas())).toEqual(marcas());
    const informe = await getLotReport(cuentas.todoAB, ids.mezcla);
    expect(presentes(informe, [...marcas(), M.rama.parcela])).toEqual([...marcas(), M.rama.parcela]);
    expect(informe.measurements.map((m) => m.value.toString())).toContain("21.37");
  });

  it("quien ve una parcela no recibe nada de la otra", async () => {
    const ficha = await getLotDetail(cuentas.parteB, ids.mezcla);
    expect(presentes(ficha, marcas())).toEqual([]);
    expect(ficha.lineage.ancestorLotIds).toEqual([ids.ramaB]);
    expect(ficha.lineage.ancestrosOcultos).toBe(1);
    expect([...ficha.lotesVisibles].sort()).toEqual([ids.mezcla, ids.ramaB].sort());

    const informe = await getLotReport(cuentas.parteB, ids.mezcla);
    expect(presentes(informe, [...marcas(), M.rama.parcela])).toEqual([]);
    expect(informe.measurements).toEqual([]);
    expect(informe.origins.harvestEvents.map((h) => h.resultingLotId)).toEqual([ids.ramaB]);
  });
});

describe("las recepciones de una rama que quien mira no puede ver", () => {
  const pintadas = async (quien: string) => recepcionesALaVista(ids.mezcla, (await getLotDetail(quien, ids.mezcla)).lotesVisibles);
  const marcas = () => [M.rama.proveedor, ids.ramaA, "17.125"];

  it("control: quien ve las dos parcelas sabe quién entregó y cuánto", async () => {
    const r = await pintadas(cuentas.todoAB);
    expect(presentes(r, marcas())).toEqual(marcas());
    expect(r.hayOcultas).toBe(false);
  });

  it("quien ve una parcela no, conserva la suya y sabe que hay más", async () => {
    const r = await pintadas(cuentas.parteB);
    expect(presentes(r, marcas())).toEqual([]);
    expect(r.origenes.map((o) => o.nivel1LotId)).toEqual([ids.ramaB]);
    expect(r.hayOcultas).toBe(true);
  });

  it("la ficha pide las recepciones sólo por aquí", () => {
    // Guardia de fuente: las dos de debajo no miran permisos, y la ficha no debe llamarlas directamente.
    const ficha = readFileSync(join(new URL("../..", import.meta.url).pathname, "app/lots/[id]/page.tsx"), "utf8");
    expect(ficha).toContain("recepcionesALaVista(lot.id, lotesVisibles)");
    expect(ficha).not.toMatch(/\b(origenDelLote|detalleDeRecepciones)\(/);
  });
});

describe("la miel cuya cosecha quien mira no puede ver", () => {
  const marcas = () => [M.miel.codigo, M.miel.caja, M.miel.apiario, ids.miel];

  it("control: quien ve ambos sabe de qué caja y de qué apiario viene", async () => {
    expect(presentes(await getLotDetail(cuentas.todo, ids.frasco), marcas())).toEqual(marcas());
  });

  it("quien ve sólo el frasco no", async () => {
    const ficha = await getLotDetail(cuentas.parte, ids.frasco);
    expect(presentes(ficha, marcas())).toEqual([]);
    expect(ficha.origenApicola).toEqual([]);
    expect(ficha.lineage.ancestrosOcultos).toBe(1);
    expect(presentes(await getLotReport(cuentas.parte, ids.frasco), marcas())).toEqual([]);
  });
});

describe("lo que se pinta", () => {
  /** `ve` tiene que salir para quien ve todo (el control) y ninguna de `nunca` para quien no. */
  async function comparar(pagina: "ficha" | "informe", lote: string, quien: { parte: string; todo: string }, ve: string[], nunca: string[]) {
    expect(presentes(await pintar(pagina, quien.todo, lote), ve)).toEqual(ve);
    const html = await pintar(pagina, quien.parte, lote);
    expect(presentes(html, [...ve, ...nunca])).toEqual([]);
    return html;
  }
  const porProyecto = () => ({ parte: cuentas.parte, todo: cuentas.todo });
  const porParcela = () => ({ parte: cuentas.parteB, todo: cuentas.todoAB });

  it("la salida de un origen oculto: ficha", async () => {
    const html = await comparar("ficha", ids.hijo, porProyecto(), [M.origen.codigo, M.origen.foto, M.origen.proveedor], [ids.origen, M.origen.tanque]);
    const avisos = ["lotesOcultosAviso", "origenesOcultos", "recepcionesOcultas"];
    expect(presentes(html, avisos)).toEqual(avisos);
  });

  it("la salida de un origen oculto: informe, sin decir que no hay nada", async () => {
    const html = await comparar("informe", ids.hijo, porProyecto(), [M.origen.codigo, M.origen.foto, "4.11"], [ids.origen, M.origen.tanque]);
    const avisos = ["lotesOcultosAviso", "origenEnLotesOcultos", "origenesOcultos", "sinDatosALaVista"];
    expect(presentes(html, avisos)).toEqual(avisos);
    expect(presentes(html, ["originUnknown", "lineageNone", "noMeasurements", "noProcessing"])).toEqual([]);
  });

  it("la madre de una hermana oculta: ficha", async () => {
    const html = await comparar("ficha", ids.s, porProyecto(), [M.hermana.codigo, M.hermana.cantidad], [ids.s2, M.seleccion.nota]);
    expect(presentes(html, ["lotesOcultosAviso", "otrosLotesOcultos"])).toEqual(["lotesOcultosAviso", "otrosLotesOcultos"]);
  });

  it("una mezcla con una rama oculta: ficha e informe", async () => {
    const ficha = await comparar("ficha", ids.mezcla, porParcela(), [M.rama.codigo, M.rama.proveedor], [ids.ramaA, M.mezcla.nota]);
    const avisos = ["lotesOcultosAviso", "recepcionesOcultas", M.proveedorB];
    expect(presentes(ficha, avisos)).toEqual(avisos);
    await comparar("informe", ids.mezcla, porParcela(), [M.rama.codigo, M.rama.parcela], [ids.ramaA, M.mezcla.nota]);
  });

  it("un frasco cuya miel está oculta: ficha e informe", async () => {
    // El informe nombra el apiario; la caja sólo la nombra la ficha.
    for (const [pagina, ve] of [["ficha", [M.miel.codigo, M.miel.caja, M.miel.apiario]], ["informe", [M.miel.codigo, M.miel.apiario]]] as const) {
      const html = await comparar(pagina, ids.frasco, porProyecto(), [...ve], [M.miel.caja, ids.miel].filter((m) => !(ve as readonly string[]).includes(m)));
      expect(html).toContain("origenEnLotesOcultos");
      expect(html).not.toContain("mielOrigenNinguno");
    }
  });
});

afterAll(async () => {
  // Todo se DESCUBRE por la marca de la corrida: un `beforeAll` que muera a medias se limpia igual.
  const personas = await prisma.person.findMany({ where: { displayName: { contains: R } }, select: { id: true } });
  const cuentasIds = (await prisma.userAccount.findMany({ where: { personId: { in: personas.map((p) => p.id) } }, select: { id: true } })).map((c) => c.id);
  const loteIds = (await prisma.lot.findMany({ where: { lotCode: { startsWith: R } }, select: { id: true } })).map((l) => l.id);
  const lugares = (await prisma.location.findMany({ where: { name: { contains: R } }, select: { id: true } })).map((l) => l.id);
  const proyectos = (await prisma.project.findMany({ where: { name: { contains: R } }, select: { id: true } })).map((p) => p.id);
  const transformaciones = await prisma.lotTransformation.findMany({
    where: { OR: [{ inputs: { some: { lotId: { in: loteIds } } } }, { outputs: { some: { lotId: { in: loteIds } } } }] },
    select: { id: true, fermentationRunId: true },
  });
  const trIds = transformaciones.map((t) => t.id);
  const corridas = [...new Set(transformaciones.flatMap((t) => (t.fermentationRunId ? [t.fermentationRunId] : [])))];

  await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ actorUserAccountId: { in: cuentasIds } }) });
  await prisma.asset.deleteMany({ where: assertDefinedWhere({ storageKey: { startsWith: R } }) });
  await prisma.materialConsumptionEntry.deleteMany({ where: assertDefinedWhere({ fermentationRunId: { in: corridas } }) });
  await prisma.labourEntry.deleteMany({ where: assertDefinedWhere({ fermentationRunId: { in: corridas } }) });
  await prisma.measurement.deleteMany({ where: assertDefinedWhere({ lotId: { in: loteIds } }) });
  await prisma.fermentationIntervention.deleteMany({ where: assertDefinedWhere({ fermentationRunId: { in: corridas } }) });
  const recepciones = (await prisma.recepcionDeCereza.findMany({ where: { claveDeEnvio: { startsWith: R } }, select: { id: true } })).map((r) => r.id);
  await borrarVinculosDeLote(recepciones);
  await prisma.recepcionDeCereza.deleteMany({ where: assertDefinedWhere({ id: { in: recepciones } }) });
  await prisma.apiaryHarvestEvent.deleteMany({ where: assertDefinedWhere({ resultingLotId: { in: loteIds } }) });
  await prisma.colony.deleteMany({ where: assertDefinedWhere({ hive: { identifier: { startsWith: R } } }) });
  await prisma.hive.deleteMany({ where: assertDefinedWhere({ identifier: { startsWith: R } }) });
  await prisma.veredictoDeCalidadDePedido.deleteMany({ where: assertDefinedWhere({ lotId: { in: loteIds } }) });
  if (loteIds.length) await borrarProcesosDeLotesDonde({ id: { in: loteIds } });
  await prisma.harvestEvent.deleteMany({ where: assertDefinedWhere({ resultingLotId: { in: loteIds } }) });
  await prisma.quantityEvent.deleteMany({ where: assertDefinedWhere({ lotId: { in: loteIds } }) });
  await prisma.lotTransformationInput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: trIds } }) });
  await prisma.lotTransformationOutput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: trIds } }) });
  await prisma.lotTransformation.deleteMany({ where: assertDefinedWhere({ id: { in: trIds } }) });
  await prisma.fermentationRun.deleteMany({ where: assertDefinedWhere({ id: { in: corridas } }) });
  await prisma.lot.deleteMany({ where: assertDefinedWhere({ id: { in: loteIds } }) });
  await prisma.assignment.deleteMany({ where: assertDefinedWhere({ userAccountId: { in: cuentasIds } }) });
  await prisma.scope.deleteMany({ where: assertDefinedWhere({ scopeRefId: { in: [...lugares, ...proyectos] } }) });
  await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: { in: cuentasIds } }) });
  await prisma.person.deleteMany({ where: assertDefinedWhere({ id: { in: personas.map((p) => p.id) } }) });
  await prisma.project.deleteMany({ where: assertDefinedWhere({ id: { in: proyectos } }) });
  // De las hijas a las madres: cada parcela cuelga de la finca.
  await prisma.location.deleteMany({ where: assertDefinedWhere({ id: { in: lugares }, parentLocationId: { not: null } }) });
  await prisma.location.deleteMany({ where: assertDefinedWhere({ id: { in: lugares } }) });
  await prisma.organization.deleteMany({ where: assertDefinedWhere({ name: { contains: R } }) });
}, 120_000);
