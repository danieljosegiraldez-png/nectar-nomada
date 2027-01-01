/**
 * ADR-202 — registrar nidos trampa no mueve NINGUNA cifra de su meliponario.
 *
 * Se mide todo lo que la aplicación cuenta de un sitio con dos colmenas, se añaden cuatro nidos trampa
 * —uno de ellos ocupado y con historia propia— y se vuelve a medir. **Una clave por lector y un `it` por
 * clave**, para que al quitar un filtro caiga el suyo, por su nombre.
 *
 * Una colmena tiene `system: null`, que es como están TODAS las cajas de hoy, y la otra `langstroth`: un
 * filtro al que le falte cualquiera de sus dos mitades pierde una, y aquí cae el control de abajo.
 *
 * La colonia de la trampa se escribe directamente: ningún servicio la crea todavía.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { HiveSystem } from "../../generated/prisma/client";
import { prisma } from "../../lib/db";
import { colmenasDeLaVentana } from "../../lib/apiary/emplazamiento";
import { coloniasPorIrregularidad, irregularidadesOfrecidas } from "../../lib/apiary/irregularidades";
import { tratamientosPorObjetivo } from "../../lib/apiary/objetivoDelTratamiento";
import { pendientesDeLaVisita } from "../../lib/apiary/pendienteDeLaVisita";
import { densidadDePolinizacion } from "../../lib/apiary/polinizacion";
import { conteosDeTraslado, destinosCandidatos } from "../../lib/apiary/traslado";
import { vitalesDeSitios } from "../../lib/apiary/vitalesDelSitio";
import { registrarVitalesEnSitio } from "../../lib/apiary/vitalesEnSitio";
import { desmontarMeliponario, montarMeliponario, type MeliponarioDePrueba } from "../helpers/meliponarioDePrueba";

const RUN = `nidos-cifras-${Date.now()}`;
const AHORA = new Date();
const hace = (dias: number) => new Date(AHORA.getTime() - dias * 86_400_000);

let m: MeliponarioDePrueba;
let fieldSessionId = "";
let compromisoId = "";
let irregularidades: string[] = [];

interface Historia {
  alimentada: Date;
  cubreHasta: Date;
  tratada: Date;
  carencia: number;
  objetivo: "varroa" | "hormigas";
  irregularidad: string;
}

async function caja(identifier: string, system: HiveSystem | null, historia: Historia | null) {
  const { id: hiveId } = await prisma.hive.create({
    data: { identifier, locationId: m.meliponarioId, projectId: m.projectId, system, installedAt: hace(60) },
  });
  await prisma.hivePlacement.create({ data: { hiveId, locationId: m.meliponarioId, startedAt: hace(60) } });
  if (!historia) return;
  const { id: colonyId } = await prisma.colony.create({
    data: { hiveId, startedAt: hace(50), originType: "captured", provenanceClass: "direct_observation" },
  });
  await prisma.colonyEvent.create({
    data: {
      colonyId,
      eventType: "feeding",
      occurredAt: historia.alimentada,
      feedingMaterial: "TEST jarabe",
      coverageUntil: historia.cubreHasta,
      provenanceClass: "direct_observation",
    },
  });
  await prisma.colonyEvent.create({
    data: {
      colonyId,
      eventType: "treatment",
      occurredAt: historia.tratada,
      treatmentProduct: "TEST producto",
      treatmentTarget: historia.objetivo,
      treatmentWithdrawalDays: historia.carencia,
      provenanceClass: "direct_observation",
    },
  });
  await prisma.inspection.create({
    data: {
      colonyId,
      occurredAt: hace(5),
      outcome: "issue_observed",
      provenanceClass: "direct_observation",
      irregularities: { create: { valueId: historia.irregularidad } },
    },
  });
}

/** Una clave por lector. Lo que cuelga de un reloj se mide con el mismo `AHORA` las dos veces. */
async function medir() {
  const desde = hace(90);
  const hasta = new Date(AHORA.getTime() + 86_400_000);
  const vitales = (await vitalesDeSitios([m.meliponarioId], AHORA)).get(m.meliponarioId)!;
  const pendiente = (await pendientesDeLaVisita(fieldSessionId, AHORA))!;
  const destino = (await destinosCandidatos(m.organizationId, m.otroId, AHORA)).find((d) => d.locationId === m.meliponarioId)!;
  return {
    vitalesDelSitio: vitales,
    // `retiros` queda fuera a propósito: es una fila por caja con su número, no una cuenta.
    pendienteDeLaVisita: { ...pendiente, retiros: null },
    cajasPresentesEnLaVisita: (
      await registrarVitalesEnSitio(m.admin, { fieldSessionId, hivesPresentCount: 2 }, AHORA)
    ).cajas,
    densidadDePolinizacion: await densidadDePolinizacion(m.meliponarioId, AHORA),
    colmenasDeLaVentana: await colmenasDeLaVentana(compromisoId, AHORA),
    coloniasPorIrregularidad: await coloniasPorIrregularidad(m.meliponarioId, desde, hasta),
    tratamientosPorObjetivo: await tratamientosPorObjetivo(m.meliponarioId, desde, hasta),
    trasladoDesdeAqui: (await conteosDeTraslado(m.meliponarioId, m.otroId)).origen.colmenas,
    trasladoHaciaAqui: (await conteosDeTraslado(m.otroId, m.meliponarioId)).destino.colmenas,
    destinoColmenas: destino.colmenas,
    destinoCarencia: { colonias: destino.coloniasConCarencia, dias: destino.diasDeCarenciaMasLarga },
  };
}

type Cifras = Awaited<ReturnType<typeof medir>>;
let antes: Cifras;
let despues: Cifras;

const CLAVES: readonly (keyof Cifras)[] = [
  "vitalesDelSitio",
  "pendienteDeLaVisita",
  "cajasPresentesEnLaVisita",
  "densidadDePolinizacion",
  "colmenasDeLaVentana",
  "coloniasPorIrregularidad",
  "tratamientosPorObjetivo",
  "trasladoDesdeAqui",
  "trasladoHaciaAqui",
  "destinoColmenas",
  "destinoCarencia",
];

beforeAll(async () => {
  m = await montarMeliponario(RUN);
  irregularidades = (await irregularidadesOfrecidas()).map((v) => v.id);
  ({ id: fieldSessionId } = await prisma.fieldSession.create({
    data: {
      locationId: m.meliponarioId,
      operatorPersonId: m.operarioPersonId,
      startedAt: new Date(AHORA.getTime() - 3_600_000),
      purposes: ["inspeccion"],
      provenanceClass: "direct_observation",
    },
  }));
  ({ id: compromisoId } = await prisma.pollinationCommitment.create({
    data: {
      locationId: m.meliponarioId,
      clientOrganizationId: m.organizationId,
      committedHectares: 1,
      targetHivesPerHectareMin: 2,
      targetHivesPerHectareMax: 4,
      startsAt: hace(30),
      provenanceClass: "recommendation",
    },
  }));

  // Las colmenas: alimento VENCIDO y carencia CUMPLIDA. Las de la trampa, vigentes: si se colaran,
  // taparían el aviso del alimento y abrirían una carencia que las colmenas no tienen.
  for (const [n, system] of [["C-01", null], ["C-02", "langstroth"]] as const) {
    await caja(n, system, {
      alimentada: hace(20),
      cubreHasta: hace(10),
      tratada: hace(40),
      carencia: 5,
      objetivo: "varroa",
      irregularidad: irregularidades[0]!,
    });
  }
  // El recuento de la visita se escribe ANTES de medir: medir lo vuelve a escribir igual.
  await registrarVitalesEnSitio(m.admin, { fieldSessionId, hivesPresentCount: 2 }, AHORA);
  antes = await medir();

  await caja("NT-01", "nido_trampa", {
    alimentada: hace(1),
    cubreHasta: new Date(AHORA.getTime() + 10 * 86_400_000),
    tratada: hace(1),
    carencia: 30,
    objetivo: "hormigas",
    irregularidad: irregularidades[1]!,
  });
  for (const n of ["NT-02", "NT-03", "NT-04"]) await caja(n, "nido_trampa", null);
  despues = await medir();
}, 60_000);

afterAll(() => desmontarMeliponario(RUN), 60_000);

describe("cuatro nidos trampa, uno ocupado, no mueven ninguna cifra", () => {
  it("control: las cuatro trampas están, y lo medido antes no eran ceros", async () => {
    expect(await prisma.hive.count({ where: { locationId: m.meliponarioId, system: "nido_trampa" } })).toBe(4);
    expect(antes.vitalesDelSitio).toMatchObject({ coloniasActivas: 2 });
    expect(antes.pendienteDeLaVisita).toMatchObject({ total: 2, sinTocarPobladas: 2 });
    expect(antes.cajasPresentesEnLaVisita).toMatchObject({ enSistema: 2, estado: "coinciden" });
    expect(antes.densidadDePolinizacion).toHaveLength(1);
    expect(antes.colmenasDeLaVentana.map((c) => c.identifier).sort()).toEqual(["C-01", "C-02"]);
    expect(antes.coloniasPorIrregularidad.find((i) => i.valueId === irregularidades[0])!.colonias).toBe(2);
    expect(antes.tratamientosPorObjetivo.find((o) => o.target === "varroa")!.colonias).toBe(2);
    expect([antes.trasladoDesdeAqui, antes.trasladoHaciaAqui, antes.destinoColmenas]).toEqual([2, 2, 2]);
    // Cero porque la carencia de las colmenas ya se cumplió. La de la trampa sigue corriendo.
    expect(antes.destinoCarencia).toEqual({ colonias: 0, dias: null });
  });

  it("control: se miden todas las claves", () => {
    expect(Object.keys(antes).sort()).toEqual([...CLAVES].sort());
  });

  it.each(CLAVES)("%s da lo mismo", (clave) => {
    expect(despues[clave]).toEqual(antes[clave]);
  });
});
