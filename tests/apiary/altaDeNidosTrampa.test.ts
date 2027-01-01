/**
 * ADR-202 — registrar nidos trampa, corregirlos, y lo que un nido trampa rechaza. Contra Postgres.
 *
 * **Cada rechazo lleva al lado su control**: el mismo acto sobre una caja normal, que pasa. Sin él, un
 * servicio que rechazara todo daría esta prueba en verde.
 *
 * Grupo `base-sembrada`.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/db";
import { altaDeColmenasEnLote } from "../../lib/apiary/altaEnLote";
import { AltaEnLoteInvalida } from "../../lib/apiary/identificadoresDeLote";
import { ArtefactoInvalido, instalarArtefacto } from "../../lib/apiary/artefactos";
import { actualizarConfiguracionDeCaja, ConfiguracionInvalida } from "../../lib/apiary/configuracionDeCaja";
import { registrarConsultaAVecinos, vecinosOfrecidos } from "../../lib/apiary/consultaAVecinos";
import { dividirColonia, GenealogiaInvalida } from "../../lib/apiary/genealogia";
import { ApiaryAccessError, ColoniaInvalida, ColonyEndError, createColony, esNidoTrampaEn, getApiaryList, registrarFinDeColonia } from "../../lib/apiary/hives";
import { contarNidosTrampa, corregirFechaDeNidoTrampa, corregirSistemaDeCaja } from "../../lib/apiary/manejoDeNidosTrampa";
import { TrasladoInvalido } from "../../lib/apiary/motivoDeTraslado";
import { NidoTrampaInvalido } from "../../lib/apiary/reglasDeNidosTrampa";
import { trasladarColmenas } from "../../lib/apiary/traslado";
import { desmontarMeliponario, montarMeliponario, type MeliponarioDePrueba } from "../helpers/meliponarioDePrueba";

const RUN = `nidos-alta-${Date.now()}`;
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
let m: MeliponarioDePrueba;
let serie = 0;

/** Da de alta cajas con un prefijo propio de cada llamada, para que las pruebas no se estorben. */
async function alta(system: "nido_trampa" | null, cuantas = 1, extra: { locationId?: string; installedAt?: Date | null; projectId?: string | null } = {}) {
  serie += 1;
  return altaDeColmenasEnLote(m.admin, {
    locationId: m.meliponarioId,
    prefijo: `${system ? "NT" : "C"}${serie}-`,
    desde: 1,
    cuantas,
    projectId: m.projectId,
    installedAt: dia("2026-01-10"),
    system,
    ...extra,
  });
}
const colonia = (hiveId: string) =>
  createColony(m.admin, { hiveId, startedAt: dia("2026-02-01"), originType: "captured", provenanceClass: "direct_observation" });
const rechaza = (acto: Promise<unknown>, clase: new (...a: never[]) => Error, codigo: string) =>
  expect(acto).rejects.toSatisfy((e: unknown) => e instanceof clase && (e as Error).message === codigo, `se esperaba ${clase.name}: ${codigo}`);

beforeAll(async () => {
  m = await montarMeliponario(RUN);
}, 60_000);
afterAll(() => desmontarMeliponario(RUN), 60_000);

describe("dar de alta nidos trampa", () => {
  it("tres de una vez, sin fecha: queda «sin registrar» y cada uno nace con su colocación", async () => {
    const nidos = await alta("nido_trampa", 3, { installedAt: null });
    expect(nidos.map((n) => [n.system, n.installedAt])).toEqual(Array(3).fill(["nido_trampa", null]));
    expect(await prisma.hivePlacement.count({ where: { hiveId: { in: nidos.map((n) => n.id) }, endedAt: null } })).toBe(3);
  });

  it("sin decir el sistema, la caja queda sin registrar y cuenta como colmena", async () => {
    const [normal] = await alta(null);
    expect(normal!.system).toBeNull();
  });

  it("no en un apiario de Apis, y no deja ninguna fila; una colmena normal ahí sí", async () => {
    await rechaza(alta("nido_trampa", 2, { locationId: m.apiarioId }), NidoTrampaInvalido, "solo_en_meliponario");
    expect(await prisma.hive.count({ where: { locationId: m.apiarioId } })).toBe(0);
    await expect(alta(null, 1, { locationId: m.apiarioId })).resolves.toHaveLength(1);
  });

  it("no con una colonia ya dentro: ésa la dice una revisión", async () => {
    const con = (system: "nido_trampa" | null, prefijo: string) =>
      altaDeColmenasEnLote(m.admin, {
        locationId: m.meliponarioId,
        prefijo,
        desde: 1,
        cuantas: 1,
        system,
        colonia: { originType: "captured", startedAt: dia("2026-02-01"), provenanceClass: "direct_observation" },
      });
    await rechaza(con("nido_trampa", "CONA-"), NidoTrampaInvalido, "alta_con_colonia");
    await expect(con(null, "CONB-")).resolves.toHaveLength(1);
  });

  it("no con fecha de mañana; con la de hoy sí", async () => {
    const ahora = new Date("2026-03-10T15:00:00Z");
    const con = (installedAt: Date, prefijo: string) =>
      altaDeColmenasEnLote(m.admin, { locationId: m.meliponarioId, prefijo, desde: 1, cuantas: 1, system: "nido_trampa", installedAt }, ahora);
    await rechaza(con(dia("2026-03-11"), "FA-"), NidoTrampaInvalido, "fecha_futura");
    await expect(con(dia("2026-03-10"), "FB-")).resolves.toHaveLength(1);
  });
});

describe("corregir la fecha en que se puso", () => {
  it("mueve `installedAt` y el inicio de su colocación, y queda auditado con lo de antes", async () => {
    const [nido] = await alta("nido_trampa", 1, { installedAt: null });
    await corregirFechaDeNidoTrampa(m.admin, { hiveId: nido!.id, installedAt: dia("2025-11-03") });
    const despues = await prisma.hive.findUniqueOrThrow({ where: { id: nido!.id }, include: { placements: true } });
    expect(despues.installedAt).toEqual(dia("2025-11-03"));
    expect(despues.placements.map((p) => p.startedAt)).toEqual([dia("2025-11-03")]);
    const rastro = await prisma.auditEvent.findMany({ where: { entityId: nido!.id, operation: "hive.correct_installed_at" } });
    expect(rastro).toHaveLength(1);
    expect(rastro[0]!.before).toMatchObject({ installedAt: null });
  });

  it("no al futuro, ni en una caja que no es un nido trampa, ni sin permiso", async () => {
    const [nido] = await alta("nido_trampa");
    const [normal] = await alta(null);
    const manana = new Date(Date.now() + 2 * 86_400_000);
    await rechaza(corregirFechaDeNidoTrampa(m.admin, { hiveId: nido!.id, installedAt: manana }), NidoTrampaInvalido, "fecha_futura");
    await rechaza(corregirFechaDeNidoTrampa(m.admin, { hiveId: normal!.id, installedAt: dia("2025-11-03") }), NidoTrampaInvalido, "no_es_nido_trampa");
    // El operario es del proyecto; esta caja no tiene, así que no le alcanza.
    const [ajeno] = await alta("nido_trampa", 1, { projectId: null });
    await rechaza(corregirFechaDeNidoTrampa(m.operario, { hiveId: ajeno!.id, installedAt: dia("2025-11-03") }), ApiaryAccessError, "no_apiary_access");
    await expect(corregirFechaDeNidoTrampa(m.operario, { hiveId: nido!.id, installedAt: dia("2025-11-03") })).resolves.toBeTruthy();
  });

  it("no después del día en que la caja se trasladó: su primera estancia quedaría al revés", async () => {
    const [caja] = await alta(null, 1, { locationId: m.otroId });
    await trasladarColmenas(m.admin, { hiveIds: [caja!.id], destinationLocationId: m.meliponarioId, occurredAt: dia("2026-02-10"), reason: "consolidacion" });
    await corregirSistemaDeCaja(m.admin, { hiveId: caja!.id, nidoTrampa: true });
    await rechaza(corregirFechaDeNidoTrampa(m.admin, { hiveId: caja!.id, installedAt: dia("2026-02-10") }), NidoTrampaInvalido, "fecha_posterior_al_traslado");
    await expect(corregirFechaDeNidoTrampa(m.admin, { hiveId: caja!.id, installedAt: dia("2026-02-09") })).resolves.toBeTruthy();
  });
});

describe("corregir el sistema de una caja", () => {
  it("en los dos sentidos mientras no haya tenido colonia, y queda auditado", async () => {
    const [caja] = await alta(null);
    expect((await corregirSistemaDeCaja(m.admin, { hiveId: caja!.id, nidoTrampa: true })).system).toBe("nido_trampa");
    await rechaza(corregirSistemaDeCaja(m.admin, { hiveId: caja!.id, nidoTrampa: true }), NidoTrampaInvalido, "sistema_sin_cambio");
    expect((await corregirSistemaDeCaja(m.admin, { hiveId: caja!.id, nidoTrampa: false })).system).toBeNull();
    expect(await prisma.auditEvent.count({ where: { entityId: caja!.id, operation: "hive.correct_system" } })).toBe(2);
  });

  it("no si ya tuvo una colonia, aunque terminara", async () => {
    const [caja] = await alta(null);
    const c = await colonia(caja!.id);
    await prisma.colony.update({ where: { id: c.id }, data: { status: "dead", endedAt: dia("2026-03-01") } });
    await rechaza(corregirSistemaDeCaja(m.admin, { hiveId: caja!.id, nidoTrampa: true }), NidoTrampaInvalido, "caja_con_historia");
  });

  it("no en un apiario de Apis", async () => {
    const [caja] = await alta(null, 1, { locationId: m.apiarioId });
    await rechaza(corregirSistemaDeCaja(m.admin, { hiveId: caja!.id, nidoTrampa: true }), NidoTrampaInvalido, "solo_en_meliponario");
  });
});

describe("lo que un nido trampa rechaza, y una colmena normal acepta", () => {
  const par = async () => {
    const [nido] = await alta("nido_trampa");
    const [normal] = await alta(null);
    return { nido: nido!.id, normal: normal!.id };
  };

  it("una colonia escrita a mano", async () => {
    const { nido, normal } = await par();
    await rechaza(colonia(nido), ColoniaInvalida, "nido_trampa");
    await expect(colonia(normal)).resolves.toBeTruthy();
  });

  it("ser el destino de una división", async () => {
    const { nido, normal } = await par();
    const [cajaMadre] = await alta(null);
    const madre = await colonia(cajaMadre!.id);
    const dividir = (destinoHiveId: string) => dividirColonia(m.admin, { madreColonyId: madre.id, destinoHiveId, occurredAt: dia("2026-03-01") });
    await rechaza(dividir(nido), GenealogiaInvalida, "destino_nido_trampa");
    await expect(dividir(normal)).resolves.toBeTruthy();
  });

  it("recibir una unión", async () => {
    const { nido, normal } = await par();
    const [cajaDebil] = await alta(null);
    const debil = await colonia(cajaDebil!.id);
    const receptoraNormal = await colonia(normal);
    // La de la trampa se escribe directamente: ningún servicio la crea todavía.
    const enLaTrampa = await prisma.colony.create({
      data: { hiveId: nido, startedAt: dia("2026-02-01"), originType: "captured", provenanceClass: "direct_observation" },
    });
    const unir = (combinedIntoColonyId: string) =>
      registrarFinDeColonia(m.admin, { colonyId: debil.id, status: "combined", endedAt: dia("2026-03-01"), combinedIntoColonyId });
    await rechaza(unir(enLaTrampa.id), ColonyEndError, "receptora_en_nido_trampa");
    await expect(unir(receptoraNormal.id)).resolves.toBeTruthy();
  });

  it("trasladarse con las colmenas", async () => {
    const { nido, normal } = await par();
    const mover = (hiveIds: string[]) =>
      trasladarColmenas(m.admin, { hiveIds, destinationLocationId: m.otroId, occurredAt: dia("2026-03-01"), reason: "consolidacion" });
    await rechaza(mover([normal, nido]), TrasladoInvalido, "nido_trampa_no_se_traslada");
    await expect(mover([normal])).resolves.toMatchObject({ trasladadas: 1 });
  });

  it("la configuración de una colmena y sus artefactos", async () => {
    const { nido, normal } = await par();
    const configurar = (hiveId: string) => actualizarConfiguracionDeCaja(m.admin, { hiveId, broodBoxes: 1 });
    await rechaza(configurar(nido), ConfiguracionInvalida, "nido_trampa");
    await expect(configurar(normal)).resolves.toMatchObject({ broodBoxes: 1 });

    const instalar = (hiveId: string) =>
      instalarArtefacto(m.admin, { hiveId, kind: "excluidor", installedAt: dia("2026-03-01"), provenanceClass: "direct_observation" });
    await rechaza(instalar(nido), ArtefactoInvalido, "nido_trampa");
    await expect(instalar(normal)).resolves.toBeTruthy();
  });
});

describe("dos personas a la vez sobre la misma caja", () => {
  /** Corre `dentro` en una transacción que se queda abierta 300 ms, y `mientras` en cuanto `dentro` escribió. */
  async function cruzar(dentro: (tx: Prisma.TransactionClient) => Promise<unknown>, mientras: () => Promise<unknown>) {
    let escrito = () => {};
    const yaEscribio = new Promise<void>((r) => (escrito = r));
    const abierta = prisma.$transaction(async (tx) => {
      await dentro(tx);
      escrito();
      await new Promise((r) => setTimeout(r, 300));
    });
    await yaEscribio;
    await mientras();
    await abierta;
  }

  it("mientras una la corrige a nido trampa, la otra no le mete una colonia", async () => {
    const [caja] = await alta(null);
    await cruzar(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM apiary.hive WHERE id = ${caja!.id}::uuid FOR UPDATE`;
        await tx.hive.update({ where: { id: caja!.id }, data: { system: "nido_trampa" } });
      },
      () => rechaza(colonia(caja!.id), ColoniaInvalida, "nido_trampa"),
    );
    expect(await prisma.colony.count({ where: { hiveId: caja!.id } })).toBe(0);
  });

  it("mientras una le mete una colonia, la otra no la corrige a nido trampa", async () => {
    const [caja] = await alta(null);
    await cruzar(
      async (tx) => {
        await esNidoTrampaEn(tx, caja!.id);
        await tx.colony.create({ data: { hiveId: caja!.id, startedAt: dia("2026-02-01"), originType: "captured", provenanceClass: "direct_observation" } });
      },
      () => rechaza(corregirSistemaDeCaja(m.admin, { hiveId: caja!.id, nidoTrampa: true }), NidoTrampaInvalido, "caja_con_historia"),
    );
    expect((await prisma.hive.findUniqueOrThrow({ where: { id: caja!.id } })).system).toBeNull();
  });
});

describe("dos personas a la vez sobre la misma caja o los mismos números", () => {
  const abiertas: Promise<unknown>[] = [];
  /** Espera a que otra conexión esté parada en un bloqueo: así la prueba no depende de cuánto tarde. */
  async function hayAlguienEsperando(sobre: string) {
    for (let i = 0; i < 200; i++) {
      const [{ n }] = await prisma.$queryRaw<[{ n: bigint }]>`
        SELECT count(*) AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE ${`%${sobre}%`}`;
      if (n > 0n) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`nadie llegó a esperar por «${sobre}»: la prueba no cruzó nada`);
  }
  /** Deja `dentro` escrito y sin confirmar hasta que `mientras` se quede esperándolo. */
  async function hastaQueEspere(dentro: (tx: Prisma.TransactionClient) => Promise<unknown>, mientras: () => Promise<unknown>, sobre: string) {
    let escrito = () => {};
    let soltar = () => {};
    const yaEscribio = new Promise<void>((r) => (escrito = r));
    const yaSuelta = new Promise<void>((r) => (soltar = r));
    const abierta = prisma.$transaction(async (tx) => {
      await dentro(tx);
      escrito();
      await yaSuelta;
    }, { timeout: 20_000 });
    abiertas.push(abierta.catch(() => {}));
    await yaEscribio;
    const otra = mientras();
    abiertas.push(otra.catch(() => {}));
    try {
      await hayAlguienEsperando(sobre);
    } finally {
      soltar();
    }
    await abierta;
    await otra;
  }
  afterAll(() => Promise.all(abiertas));

  it("dos altas con los mismos números: la segunda oye cuáles, no una página de error", async () => {
    const lote = { locationId: m.meliponarioId, prefijo: "CARRERA-", desde: 1, cuantas: 2, projectId: m.projectId, system: "nido_trampa" as const };
    await hastaQueEspere(
      (tx) => tx.hive.create({ data: { identifier: "CARRERA-02", locationId: m.meliponarioId, projectId: m.projectId, system: "nido_trampa" } }),
      () => rechaza(altaDeColmenasEnLote(m.admin, lote), AltaEnLoteInvalida, "identificadores_ya_usados: CARRERA-01, CARRERA-02"),
      "INSERT INTO",
    );
    expect(await prisma.hive.count({ where: { identifier: { startsWith: "CARRERA-" }, locationId: m.meliponarioId } })).toBe(1);
  });

  it("dos divisiones hacia la misma caja: entra una", async () => {
    const [cajaMadre, destino] = await alta(null, 2);
    const madre = await colonia(cajaMadre!.id);
    await hastaQueEspere(
      async (tx) => {
        await esNidoTrampaEn(tx, destino!.id);
        await tx.colony.create({ data: { hiveId: destino!.id, startedAt: dia("2026-03-01"), originType: "captured", provenanceClass: "direct_observation" } });
      },
      () => rechaza(dividirColonia(m.admin, { madreColonyId: madre.id, destinoHiveId: destino!.id, occurredAt: dia("2026-03-01") }), GenealogiaInvalida, "caja_ocupada"),
      "FOR UPDATE",
    );
    expect(await prisma.colony.count({ where: { hiveId: destino!.id, status: "active" } })).toBe(1);
  });
});

describe("quién ve qué cuando hay nidos trampa", () => {
  it("quien está asignado por proyecto ve un meliponario que sólo tiene trampas de su proyecto", async () => {
    const { id: soloTrampas } = await prisma.location.create({
      data: { locationType: "meliponary", name: `TEST Sólo trampas (${RUN})`, organizationId: m.organizationId, status: "approved", classification: "internal" },
    });
    const ve = async () => (await getApiaryList(m.operario)).items.some((l) => l.id === soloTrampas);
    expect(await ve()).toBe(false);
    await alta("nido_trampa", 1, { locationId: soloTrampas });
    expect(await ve()).toBe(true);
    expect(await contarNidosTrampa(soloTrampas)).toBe(1);
  });

  // Las dos órdenes de alta: mirar UNA caja cualquiera acierta o falla según la que devuelva la base, y sin
  // `orderBy` eso no lo decide nadie. Con las dos, «una caja cualquiera» falla en al menos una.
  it.each(["la trampa primero", "la colmena primero"])(
    "en uno mixto, una trampa sin proyecto no le quita la consulta a vecinos: %s",
    async (orden) => {
      const { id: mixto } = await prisma.location.create({
        data: { locationType: "meliponary", name: `TEST Mixto, ${orden} (${RUN})`, organizationId: m.organizationId, status: "approved", classification: "internal" },
      });
      const trampa = () => alta("nido_trampa", 1, { locationId: mixto, projectId: null });
      const colmena = () => alta(null, 1, { locationId: mixto });
      expect(await vecinosOfrecidos(m.operario, mixto)).toEqual([]);
      for (const crear of orden === "la trampa primero" ? [trampa, colmena] : [colmena, trampa]) await crear();
      expect((await vecinosOfrecidos(m.operario, mixto)).map((o) => o.id)).toContain(m.organizationId);
      await expect(
        registrarConsultaAVecinos(m.operario, {
          locationId: mixto,
          neighbourOrganizationId: m.organizationId,
          occurredAt: dia("2026-03-01"),
          outcome: "sin_aplicacion_prevista",
          informantName: "TEST informante",
          provenanceClass: "direct_observation",
        }),
      ).resolves.toBeTruthy();
    },
  );
});
