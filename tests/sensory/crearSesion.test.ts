/**
 * Crear una sesión de cata — la puerta que no existía.
 *
 * **Medido el 2026-09-06:** `sensorySession.create` aparecía sólo en
 * `prisma/seed.ts` y en pruebas, nunca en `lib/` ni en `app/`. Se podía juzgar
 * una sesión y nadie podía crearla, así que producción tiene cero valoraciones
 * con el módulo sensorial entero por dentro.
 *
 * Una sesión no es una fila: es sesión → vuelo → muestras ciegas → mapeo. Las
 * pruebas de abajo comprueban las cuatro, porque una sesión a medias es peor que
 * ninguna — un juez la abre y no puede catar, o un puntaje queda sin poder
 * atribuirse a ningún café.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/db";
import {
  buscarMuestrasParaCata,
  crearSesionDeCata,
  LIMITE_BUSQUEDA_MUESTRAS,
  listarMuestrasParaCata,
  SesionDeCataError,
} from "../../lib/sensory/sessions";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";
import { retirarMuestra } from "../../lib/traceability/samples";

const RUN = `cata-${Date.now()}`;
let orgId: string, plotId: string, scopeId: string;
let gestor: string, sinPermiso: string, acotado: string;
let versionOk: string, versionSinAtributos: string, versionArchivada: string;
let m1: string, m2: string, m3: string, m3Code: string;
let roast1: string, roast2: string;
const tuestesDePrueba: string[] = [];

async function cuenta(label: string) {
  const p = await prisma.person.create({
    data: { givenName: "TEST", familyName: label, displayName: `TEST ${label} (${RUN})`, locale: "es" },
  });
  return (await prisma.userAccount.create({
    data: { personId: p.id, authProvider: "credentials", status: "active" },
  })).id;
}

async function protocolo(nombre: string, atributos: number, estado: "active" | "archived") {
  const p = await prisma.sensoryProtocol.create({
    data: { domain: "coffee", name: `TEST ${nombre} ${RUN}`, status: estado, standardLicenseStatus: "adapted_original" },
  });
  const v = await prisma.sensoryProtocolVersion.create({
    data: { protocolId: p.id, version: 1, scoreMin: 0, scoreMax: 10, status: "active" },
  });
  for (let i = 0; i < atributos; i++) {
    await prisma.sensoryAttribute.create({
      data: { protocolVersionId: v.id, name: `Attr${i}`, displayOrder: i, scaleMin: 0, scaleMax: 10, section: "descriptive" },
    });
  }
  return v.id;
}

beforeAll(async () => {
  orgId = (await prisma.organization.create({
    data: { organizationType: "farm", name: `TEST ${RUN}`, status: "approved", classification: "internal" },
  })).id;
  plotId = (await prisma.location.create({
    data: { locationType: "plot", name: `TEST plot ${RUN}`, organizationId: orgId, status: "approved", classification: "internal" },
  })).id;

  gestor = await cuenta("Gestor");
  sinPermiso = await cuenta("SinPermiso");
  // Junto a las otras dos, no donde se le asigna: el `afterAll` borra por `ids`, y un `undefined` ahí lo aborta entero.
  acotado = await cuenta("Acotado");
  scopeId =(await prisma.scope.create({ data: { scopeType: "location", scopeRefId: plotId } })).id;
  const farm = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Farm Operator" } });
  await prisma.assignment.create({ data: { userAccountId: gestor, roleProfileId: farm.id, scopeId } });
  await prisma.assignment.create({ data: { userAccountId: sinPermiso, roleProfileId: farm.id, scopeId } });

  // `sensory:manage_session` se pide a nivel PLATAFORMA, así que hace falta una
  // asignación de plataforma que lo conceda. Platform Admin la tiene.
  const admin = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Platform Admin" } });
  const plataforma =
    (await prisma.scope.findFirst({ where: { scopeType: "platform" } })) ??
    (await prisma.scope.create({ data: { scopeType: "platform", scopeRefId: null } }));
  await prisma.assignment.create({ data: { userAccountId: gestor, roleProfileId: admin.id, scopeId: plataforma.id } });

  // **Para leer la lista SIN filtro, una cuenta que sólo ve SU parcela, nunca el admin** (2026-10-10, P2025 en el carril
  // con base del PR #699). La lista del admin recorre las muestras de TODA la base compartida y pide el grado del proceso
  // de cada una: si otro archivo que corre en paralelo borra ese proceso entre las dos lecturas de
  // `procesosParaEntrada`, salta P2025. Reproducido con un archivo vecino que crea y borra procesos en bucle: con el admin
  // caían esta lista y la de los tapones; con esta cuenta, ninguna. Monta catas (Head Judge, en plataforma) y ve muestras
  // por Farm Operator de la parcela, la misma combinación que `juez` más abajo.
  const juezJefe = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Sensory Head Judge" } });
  await prisma.assignment.create({ data: { userAccountId: acotado, roleProfileId: juezJefe.id, scopeId: plataforma.id } });
  await prisma.assignment.create({ data: { userAccountId: acotado, roleProfileId: farm.id, scopeId } });

  versionOk =await protocolo("protocolo bueno", 3, "active");
  versionSinAtributos = await protocolo("protocolo vacío", 0, "active");
  versionArchivada = await protocolo("protocolo retirado", 3, "archived");

  const muestra = async (codigo: string) =>
    (await prisma.sample.create({
      data: {
        sampleCode: `${codigo}-${RUN}`,
        sampleType: "green",
        organizationId: orgId,
        locationId: plotId,
        status: "approved",
        classification: "internal",
        createdBy: gestor,
      },
    })).id;
  m1 = await muestra("M1");
  m2 = await muestra("M2");
  roast1 = (await prisma.roastSession.create({
    data: { purpose: "sample", sourceSampleId: m1, startedAt: new Date(), createdBy: gestor },
  })).id;
  roast2 = (await prisma.roastSession.create({
    data: { purpose: "sample", sourceSampleId: m2, startedAt: new Date(), createdBy: gestor },
  })).id;
  tuestesDePrueba.push(roast1, roast2);

  m3Code = `M3-${RUN}`;
  m3 = (await prisma.sample.create({
    data: {
      sampleCode: m3Code,
      sampleType: "green",
      organizationId: orgId,
      locationId: plotId,
      status: "approved",
      classification: "internal",
      createdBy: gestor,
    },
  })).id;
  await retirarMuestra(gestor, m3, new Date(), "TEST: retirada para la prueba de exclusión");
});

afterAll(async () => {
  const ids = [gestor, sinPermiso, acotado];
  const sesiones = await prisma.sensorySession.findMany({ where: assertDefinedWhere({ createdBy: { in: ids } }), select: { id: true } });
  await prisma.sensorySession.deleteMany({ where: assertDefinedWhere({ id: { in: sesiones.map((s) => s.id) } }) });
  await prisma.roastSession.deleteMany({ where: assertDefinedWhere({ id: { in: tuestesDePrueba } }) });
  await prisma.sample.deleteMany({ where: assertDefinedWhere({ createdBy: { in: ids } }) });
  for (const v of [versionOk, versionSinAtributos, versionArchivada]) {
    const ver = await prisma.sensoryProtocolVersion.findUnique({ where: { id: v } });
    if (!ver) continue;
    await prisma.sensoryAttribute.deleteMany({ where: assertDefinedWhere({ protocolVersionId: v }) });
    await prisma.sensoryProtocolVersion.deleteMany({ where: assertDefinedWhere({ id: v }) });
    await prisma.sensoryProtocol.deleteMany({ where: assertDefinedWhere({ id: ver.protocolId }) });
  }
  await prisma.assignment.deleteMany({ where: assertDefinedWhere({ userAccountId: { in: ids } }) });
  await prisma.scope.deleteMany({ where: assertDefinedWhere({ id: scopeId }) });
  // Lo que escribieron los servicios lo firmó la cuenta de la corrida. Sin esto,
  // borrar la cuenta deja esas filas con el actor a NULL (`ON DELETE SET NULL`):
  // medido el 2026-10-13, 4 por corrida. Las cuentas se DESCUBREN por el RUN
  // (las personas llevan el RUN en el nombre), no se heredan del `beforeAll`.
  const personas = await prisma.person.findMany({ where: { displayName: { contains: RUN } }, select: { id: true } });
  const cuentas = await prisma.userAccount.findMany({
    where: { personId: { in: personas.map((p) => p.id) } }, select: { id: true },
  });
  await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ actorUserAccountId: { in: cuentas.map((c) => c.id) } }) });
  await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: { in: ids } }) });
  await prisma.person.deleteMany({ where: assertDefinedWhere({ displayName: { contains: RUN } }) });
  await prisma.location.deleteMany({ where: assertDefinedWhere({ id: plotId }) });
  await prisma.organization.deleteMany({ where: assertDefinedWhere({ id: orgId }) });
});

describe("crear una sesión de cata", () => {
  it("permite catar dos tuestes distintos de la misma muestra y conserva cuál se sirvió", async () => {
    const [a, b] = await Promise.all([
      prisma.roastSession.create({ data: { purpose: "sample", sourceSampleId: m1, startedAt: new Date(), createdBy: gestor } }),
      prisma.roastSession.create({ data: { purpose: "sample", sourceSampleId: m1, startedAt: new Date(), createdBy: gestor } }),
    ]);
    tuestesDePrueba.push(a.id, b.id);

    const sesion = await crearSesionDeCata(gestor, {
      name: `Dos tuestes ${RUN}`,
      protocolVersionId: versionOk,
      muestras: [m1, m1],
      roastSessions: [a.id, b.id],
    });
    const mapeos = await prisma.sensoryBlindMapping.findMany({
      where: { blindSample: { flight: { sessionId: sesion.id } } },
      orderBy: { blindSample: { blindCode: "asc" } },
    });
    expect(mapeos.map((m) => m.sampleId)).toEqual([m1, m1]);
    expect(mapeos.map((m) => m.roastSessionId)).toEqual([a.id, b.id]);

    const ofrecida = (await buscarMuestrasParaCata(gestor, RUN)).muestras.find((m) => m.id === m1);
    expect(ofrecida?.roastSessions.map((r) => r.id)).toEqual(expect.arrayContaining([a.id, b.id]));
  });

  it("crea sesión, vuelo, muestras ciegas Y su mapeo — las cuatro cosas", async () => {
    const s = await crearSesionDeCata(gestor, {
      name: `Cata ${RUN}`,
      protocolVersionId: versionOk,
      muestras: [m1, m2],
      roastSessions: [roast1, roast2],
    });

    const completa = await prisma.sensorySession.findUniqueOrThrow({
      where: { id: s.id },
      include: { flights: { include: { blindSamples: { include: { blindMapping: true } } } } },
    });
    expect(completa.flights).toHaveLength(1);
    const ciegas = completa.flights[0]!.blindSamples;
    expect(ciegas).toHaveLength(2);
    expect(ciegas.map((c) => c.blindCode).sort()).toEqual(["A", "B"]);
    expect(
      ciegas.map((c) => c.blindMapping?.sampleId).filter(Boolean).sort(),
      "una muestra ciega sin mapeo es un puntaje que después no se atribuye a nada",
    ).toEqual([m1, m2].sort());
  });

  /**
   * El guardia. Sin esto, cualquiera con acceso a un lote podría montar una cata
   * — y `sensory:manage_session` existiría sin proteger nada.
   */
  it("sin `sensory:manage_session` no se puede crear", async () => {
    await expect(
      crearSesionDeCata(sinPermiso, { name: "No", protocolVersionId: versionOk, muestras: [m1] }),
    ).rejects.toBeInstanceOf(SesionDeCataError);
  });

  it("rechaza una muestra verde sin el tueste concreto que llegará a la taza", async () => {
    await expect(
      crearSesionDeCata(gestor, { name: `Sin tueste ${RUN}`, protocolVersionId: versionOk, muestras: [m1] }),
    ).rejects.toThrow(/roast_preparation_required/);
  });

  it("rechaza el tueste de OTRA muestra puesto en esta posición", async () => {
    // Revisión adversarial del 2026-09-25: esta rama (`roast_preparation_not_available`) no tenía
    // ninguna prueba. Es el caso de manipulación: el formulario manda pares alineados, pero un envío
    // a mano puede cruzarlos, y ahí se decide qué café representa cada código ciego.
    await expect(
      crearSesionDeCata(gestor, {
        name: `Cruzado ${RUN}`,
        protocolVersionId: versionOk,
        muestras: [m1],
        roastSessions: [roast2],
      }),
    ).rejects.toThrow(/roast_preparation_not_available/);
  });

  it("rechaza una lista de tuestes que no cuadra con la de muestras", async () => {
    await expect(
      crearSesionDeCata(gestor, {
        name: `Desalineado ${RUN}`,
        protocolVersionId: versionOk,
        muestras: [m1, m2],
        roastSessions: [roast1],
      }),
    ).rejects.toThrow(/roast_preparations_mismatch/);
  });

  it("rechaza un protocolo sin atributos: el juez no tendría nada que puntuar", async () => {
    await expect(
      crearSesionDeCata(gestor, { name: "Vacío", protocolVersionId: versionSinAtributos, muestras: [m1] }),
    ).rejects.toThrow(/no_attributes/);
  });

  it("rechaza un protocolo retirado", async () => {
    await expect(
      crearSesionDeCata(gestor, { name: "Retirado", protocolVersionId: versionArchivada, muestras: [m1] }),
    ).rejects.toThrow(/archived/);
  });

  it("rechaza una sesión sin muestras y una con la misma dos veces", async () => {
    await expect(
      crearSesionDeCata(gestor, { name: "Sin", protocolVersionId: versionOk, muestras: [] }),
    ).rejects.toThrow(/samples_required/);
    await expect(
      crearSesionDeCata(gestor, { name: "Dup", protocolVersionId: versionOk, muestras: [m1, m1] }),
    ).rejects.toThrow(/duplicate/);
  });

  /**
   * Control positivo del guardia de muestras: el gestor SÍ alcanza las suyas.
   * Sin esto, «rechaza una muestra ajena» pasaría también si el servicio
   * rechazara todas.
   */
  it("lista las muestras que alcanza, y son las suyas", async () => {
    // Buscando por el RUN y no leyendo la lista: la lista corta en 200 y el admin
    // la ve entera, así que lo propio saldría el día que otros dejen 200 delante.
    const suyas = (await buscarMuestrasParaCata(gestor, RUN)).muestras.map((m) => m.id);
    expect(suyas, "control positivo: alcanza las dos que creó").toEqual(expect.arrayContaining([m1, m2]));
  });

  /**
   * **Quién llega a la comprobación de alcance, y dónde se prueba.** El servicio
   * comprueba cada muestra por su id contra las que el llamador alcanza
   * (`puedeVerMuestra`) y rechaza con `sample_not_accessible`. Para llegar ahí
   * hace falta `sensory:manage_session` en plataforma, y en `lib/rbac/catalog.ts`
   * lo dan tres perfiles:
   *
   * - `Platform Admin` lo tiene todo, también cada `clear_*`: ninguna muestra le
   *   es ajena y contra él la comprobación no puede fallar. Es el `gestor` de
   *   este archivo, así que sus pruebas no la ejercen.
   * - `Cupping Host` trae `sample:view`. Es como resolvió el dueño, el mismo
   *   2026-09-06, que dirigir una cata no exigiera ser admin; se prueba en
   *   `anfitrionDeCata.test.ts`, asignado en plataforma —«alcanza las muestras
   *   con `sample:view`, sin poder cambiarlas» y «crea la sesión con su propósito
   *   y su tipo»—. En plataforma alcanza cualquier ubicación, así que tampoco
   *   ejerce el rechazo.
   * - `Sensory Head Judge` no trae ningún permiso de `sample`: solo, no alcanza
   *   ninguna muestra. Con `Farm Operator` de una parcela alcanza sólo esa, y es
   *   la cuenta `juez` del bloque «buscarMuestrasParaCata», más abajo. **Ahí se
   *   ejerce la comprobación:** «y la cata rechaza esa muestra aunque llegue en
   *   el formulario» cae con `sample_not_accessible`, y su control positivo es
   *   «nunca devuelve una muestra que la cuenta no ve», donde la misma
   *   `puedeVerMuestra` sí le da la de su parcela. Y la misma combinación monta
   *   una cata entera: es la cuenta `acotado` de este archivo, que en «y aun así
   *   la cata la acepta» pasa esa comprobación con una muestra de su parcela.
   *
   * **Corregido el 2026-10-10.** Este bloque decía desde el 2026-09-06 que sólo un
   * Platform Admin podía montar una cata y que esta comprobación no se podía
   * probar sin fabricar una combinación que el catálogo no produce. `Cupping Host`
   * entró ese mismo día, y la cuenta `juez`, con perfiles del catálogo, el
   * 2026-09-18.
   */

  it("no ofrece una muestra retirada en el listado para cata", async () => {
    const ids = (await listarMuestrasParaCata(acotado)).map((m) => m.id);
    // Exacta y no sólo «no contiene m3»: una lista vacía, o cortada en 200 antes de llegar a `M3-`, tampoco la contiene.
    // Y exacta también afirma el aislamiento: si la cuenta vuelve a ver la base entera, entran las muestras sembradas.
    expect(ids, "las dos sin retirar de su parcela, y nada más").toEqual([m1, m2]);
    expect(ids).not.toContain(m3);
  });

  it("no la encuentra tampoco por búsqueda", async () => {
    const resultado = await buscarMuestrasParaCata(gestor, m3Code);
    expect(resultado.muestras.map((m) => m.id)).not.toContain(m3);
  });

  it("rechaza crear una sesión que incluya una muestra retirada, aunque se pida por id", async () => {
    await expect(
      crearSesionDeCata(gestor, { name: `Cata retirada ${RUN}`, protocolVersionId: versionOk, muestras: [m1, m3] }),
    ).rejects.toThrow(SesionDeCataError);
  });
});

/**
 * **De qué café es cada muestra.** Daniel, probando la pantalla el 2026-09-11:
 * «says 111 - green coffee» y «i think there is a mistake trying to select which
 * coffee». La lista devolvía código y tipo, y con eso nadie sabe cuál de sus
 * cafés va a catar. `Sample.sourceLotId` lo sabía; la consulta no lo leía.
 *
 * La limpieza va en el `afterAll` de ESTE describe y borra en orden hijo→padre.
 * Escribirla debajo de las aserciones es lo que dejó 15 filas TEST en la base
 * compartida el 2026-09-08: una aserción que falla se salta ese borrado.
 */
describe("listarMuestrasParaCata — el batch de origen", () => {
  let loteId: string, muestraConLote: string;

  beforeAll(async () => {
    const lote = await prisma.lot.create({
      data: {
        lotCode: `PE-TEST-${RUN}`,
        lotType: "cherry",
        organizationId: orgId,
        locationId: plotId,
        status: "approved",
        classification: "internal",
        createdBy: gestor,
      },
    });
    loteId = lote.id;
    const m = await prisma.sample.create({
      data: {
        sampleCode: `CON-LOTE-${RUN}`,
        sampleType: "green",
        organizationId: orgId,
        locationId: plotId,
        sourceLotId: lote.id,
        status: "approved",
        classification: "internal",
        createdBy: gestor,
      },
    });
    muestraConLote = m.id;
  });

  afterAll(async () => {
    await prisma.sample.deleteMany({ where: assertDefinedWhere({ id: muestraConLote }) });
    await prisma.lot.deleteMany({ where: assertDefinedWhere({ id: loteId }) });
  });

  it("trae el código del batch y la finca de la muestra que sí viene de un lote", async () => {
    const todas = (await buscarMuestrasParaCata(gestor, RUN)).muestras;
    const mia = todas.find((m) => m.id === muestraConLote);
    expect(mia, "control positivo: la muestra está en la lista").toBeDefined();
    expect(mia!.lotCode).toBe(`PE-TEST-${RUN}`);
    expect(mia!.organizationName).toBeTruthy();
  });

  /**
   * El control que hace que el de arriba signifique algo: si `lotCode` saliera
   * siempre relleno, la primera aserción pasaría sin demostrar que lee el lote.
   * `m1` se crea sin `sourceLotId` —como una muestra externa— y tiene que salir
   * en null, no en cadena vacía: «no viene de un batch» es un hecho, no un hueco.
   */
  it("deja el batch en null cuando la muestra no viene de ninguno", async () => {
    const todas = (await buscarMuestrasParaCata(gestor, RUN)).muestras;
    const sinLote = todas.find((m) => m.id === m1);
    expect(sinLote, "control positivo: la muestra sin lote también se lista").toBeDefined();
    expect(sinLote!.lotCode).toBeNull();
    expect(sinLote!.organizationName).toBeNull();
    expect(sinLote!.processGrade).toBeNull();
  });
});

/**
 * **La comprobación de la cata no puede depender de la lista que se enseña.**
 * Hasta el 2026-09-18 `crearSesionDeCata` aceptaba sólo muestras que salieran en
 * `listarMuestrasParaCata`, que corta en 200. Pasadas las 200, una muestra
 * propia se rechazaba con `sample_not_accessible`. Aquí se crean 201 muestras que
 * ordenan ANTES que la de la prueba, así que la lista no la enseña — y la cata
 * tiene que aceptarla igual.
 */
describe("crear una cata con una muestra que la lista no enseña", () => {
  let tapon: string[] = [];
  let lejana: string;
  let tuesteLejana: string;

  beforeAll(async () => {
    await prisma.sample.createMany({
      data: Array.from({ length: 201 }, (_, i) => ({
        sampleCode: `0000-TAPON-${RUN}-${String(i).padStart(3, "0")}`,
        sampleType: "green",
        organizationId: orgId,
        locationId: plotId,
        status: "approved" as const,
        classification: "internal" as const,
        createdBy: gestor,
      })),
    });
    tapon = (
      await prisma.sample.findMany({
        where: { sampleCode: { startsWith: `0000-TAPON-${RUN}` } },
        select: { id: true },
      })
    ).map((m) => m.id);
    lejana = (
      await prisma.sample.create({
        data: {
          sampleCode: `ZZZZ-LEJANA-${RUN}`,
          sampleType: "green",
          organizationId: orgId,
          locationId: plotId,
          status: "approved",
          classification: "internal",
          createdBy: gestor,
        },
      })
    ).id;
    tuesteLejana = (await prisma.roastSession.create({
      data: { purpose: "sample", sourceSampleId: lejana, startedAt: new Date(), createdBy: gestor },
    })).id;
  });

  afterAll(async () => {
    const sesiones = await prisma.sensoryBlindMapping.findMany({
      where: assertDefinedWhere({ sampleId: lejana }),
      select: { blindSample: { select: { flight: { select: { sessionId: true } } } } },
    });
    await prisma.sensorySession.deleteMany({
      where: assertDefinedWhere({ id: { in: sesiones.map((m) => m.blindSample.flight.sessionId) } }),
    });
    await prisma.roastSession.deleteMany({ where: assertDefinedWhere({ id: tuesteLejana }) });
    await prisma.sample.deleteMany({ where: assertDefinedWhere({ id: { in: [...tapon, lejana] } }) });
  });

  it("control: la lista inicial NO la enseña", async () => {
    expect(tapon, "fila patrón: se crearon las 201").toHaveLength(201);
    const ids = (await listarMuestrasParaCata(acotado)).map((m) => m.id);
    // `acotado` sólo ve esta parcela, así que la lista son los tapones: es el tope lo que esconde a la lejana, y no que
    // la cuenta no vea nada.
    expect(ids, "control positivo: la lista se llenó, y con tapones").toHaveLength(200);
    expect(ids.every((id) => tapon.includes(id))).toBe(true);
    expect(ids).not.toContain(lejana);
  });

  it("y aun así la cata la acepta", async () => {
    const s = await crearSesionDeCata(acotado, {
      name: `Lejana ${RUN}`,
      protocolVersionId: versionOk,
      muestras: [lejana],
      roastSessions: [tuesteLejana],
    });
    expect(s.id).toBeTruthy();
  });

  it("y la búsqueda la encuentra por su código", async () => {
    const { muestras } = await buscarMuestrasParaCata(gestor, `LEJANA-${RUN}`);
    expect(muestras.map((m) => m.id)).toEqual([lejana]);
  });

  it("una búsqueda con más resultados que el límite lo dice", async () => {
    const r = await buscarMuestrasParaCata(gestor, `TAPON-${RUN}`);
    expect(r.muestras).toHaveLength(LIMITE_BUSQUEDA_MUESTRAS);
    expect(r.hayMas).toBe(true);
  });
});

/**
 * La búsqueda que usa la pantalla para elegir muestras de sitios distintos.
 * Encuentra por código de muestra, código de batch y nombre de finca — y nunca
 * devuelve una muestra que la cuenta no puede ver.
 */
describe("buscarMuestrasParaCata", () => {
  let loteId: string, conLote: string, otroPlot: string, ajena: string;
  let juez: string;

  beforeAll(async () => {
    loteId = (
      await prisma.lot.create({
        data: {
          lotCode: `BUSCA-LOTE-${RUN}`,
          lotType: "cherry",
          organizationId: orgId,
          locationId: plotId,
          status: "approved",
          classification: "internal",
          createdBy: gestor,
        },
      })
    ).id;
    conLote = (
      await prisma.sample.create({
        data: {
          sampleCode: `BUSCA-M-${RUN}`,
          sampleType: "green",
          organizationId: orgId,
          locationId: plotId,
          sourceLotId: loteId,
          status: "approved",
          classification: "internal",
          createdBy: gestor,
        },
      })
    ).id;
    // Otra parcela, que el juez NO alcanza.
    otroPlot = (
      await prisma.location.create({
        data: { locationType: "plot", name: `TEST plot ajeno ${RUN}`, organizationId: orgId, status: "approved", classification: "internal" },
      })
    ).id;
    ajena = (
      await prisma.sample.create({
        data: {
          sampleCode: `BUSCA-AJENA-${RUN}`,
          sampleType: "green",
          organizationId: orgId,
          locationId: otroPlot,
          status: "approved",
          classification: "internal",
          createdBy: gestor,
        },
      })
    ).id;

    // Un juez: puede montar catas (Head Judge, en plataforma) y sólo ve las
    // muestras de SU parcela (Farm Operator sobre `plotId`).
    juez = await cuenta("Juez");
    const juezJefe = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Sensory Head Judge" } });
    const farm = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Farm Operator" } });
    const plataforma = (await prisma.scope.findFirst({ where: { scopeType: "platform" } }))!;
    await prisma.assignment.create({ data: { userAccountId: juez, roleProfileId: juezJefe.id, scopeId: plataforma.id } });
    // El ámbito de la parcela ya lo creó el fixture de arriba (`scopeId`): es único por sitio.
    await prisma.assignment.create({ data: { userAccountId: juez, roleProfileId: farm.id, scopeId } });
  });

  afterAll(async () => {
    await prisma.sample.deleteMany({ where: assertDefinedWhere({ id: { in: [conLote, ajena] } }) });
    await prisma.lot.deleteMany({ where: assertDefinedWhere({ id: loteId }) });
    await prisma.location.deleteMany({ where: assertDefinedWhere({ id: otroPlot }) });
    await prisma.assignment.deleteMany({ where: assertDefinedWhere({ userAccountId: juez }) });
    // Este describe borra su cuenta ANTES que el `afterAll` de arriba, que ya no la
    // encontraría por el RUN: lo que `juez` firmó se va con ella, o queda a NULL.
    await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ actorUserAccountId: juez }) });
    await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: juez }) });
  });

  it("encuentra por código de batch", async () => {
    const { muestras } = await buscarMuestrasParaCata(gestor, `busca-lote-${RUN}`);
    expect(muestras.map((m) => m.id)).toEqual([conLote]);
  });

  it("encuentra por nombre de finca, sin distinguir mayúsculas", async () => {
    const ids = (await buscarMuestrasParaCata(gestor, `test ${RUN}`.toUpperCase())).muestras.map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining([m1, m2, conLote, ajena]));
  });

  it("control: el admin sí ve la muestra de la otra parcela", async () => {
    const ids = (await buscarMuestrasParaCata(gestor, `BUSCA-`)).muestras.map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining([conLote, ajena]));
  });

  it("nunca devuelve una muestra que la cuenta no ve", async () => {
    const ids = (await buscarMuestrasParaCata(juez, `BUSCA-`)).muestras.map((m) => m.id);
    expect(ids, "control positivo: ve la de su parcela").toContain(conLote);
    expect(ids).not.toContain(ajena);
  });

  it("y la cata rechaza esa muestra aunque llegue en el formulario", async () => {
    await expect(
      crearSesionDeCata(juez, { name: `Ajena ${RUN}`, protocolVersionId: versionOk, muestras: [ajena] }),
    ).rejects.toThrow(/sample_not_accessible/);
  });

  it("sin permiso para montar catas, no busca", async () => {
    await expect(buscarMuestrasParaCata(sinPermiso, RUN)).rejects.toBeInstanceOf(SesionDeCataError);
  });
});

/**
 * Tarea 9, ronda de arreglo 1 (2026-10-02). Diseño R1: «las pantallas atrapan lineage_too_deep y lo dicen». La lista de catas
 * pide el grado del proceso que cubre al lote de origen de cada muestra, fila por fila, y una sola muestra cuyo lote tenía más
 * de 64 generaciones tumbaba la lista ENTERA (un 500 en «nueva cata» y en la búsqueda). Ahora esa fila sale marcada, sin grado,
 * y las demás salen con el suyo.
 *
 * Las dos muestras llevan un código que sólo ellas casan (`${RUN}-LH-…`), para que la búsqueda devuelva exactamente esas dos.
 */
describe("la lista de catas con un lote de linaje demasiado hondo", () => {
  const lotesHondos: string[] = [];
  const enlaces: string[] = [];
  const muestrasHondas: string[] = [];
  let procesoNormal: string | undefined;

  afterAll(async () => {
    // Orden de FK: las muestras apuntan a sus lotes; el proceso, a su lote; las transformaciones, a los lotes que enlazan.
    await prisma.sample.deleteMany({ where: assertDefinedWhere({ id: { in: muestrasHondas } }) });
    if (procesoNormal) await prisma.lotProcess.deleteMany({ where: assertDefinedWhere({ id: procesoNormal }) });
    await prisma.lotTransformationInput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: enlaces } }) });
    await prisma.lotTransformationOutput.deleteMany({ where: assertDefinedWhere({ transformationId: { in: enlaces } }) });
    await prisma.lotTransformation.deleteMany({ where: assertDefinedWhere({ id: { in: enlaces } }) });
    await prisma.lot.deleteMany({ where: assertDefinedWhere({ id: { in: lotesHondos } }) });
  }, 60000);

  async function loteDeCata(codigo: string) {
    const id = (await prisma.lot.create({ data: {
      lotCode: `${codigo}-${RUN}`, lotType: "green", organizationId: orgId, locationId: plotId, status: "approved", classification: "internal", createdBy: gestor,
    } })).id;
    lotesHondos.push(id);
    return id;
  }
  async function muestraDe(lotId: string, codigo: string) {
    const id = (await prisma.sample.create({ data: {
      sampleCode: `${RUN}-LH-${codigo}`, sampleType: "green", organizationId: orgId, locationId: plotId, sourceLotId: lotId,
      status: "approved", classification: "internal", createdBy: gestor,
    } })).id;
    muestrasHondas.push(id);
    return id;
  }

  it("la fila honda sale marcada y sin grado, y la normal sale con el suyo", async () => {
    // La normal: un lote con su proceso abierto, para que su grado salga y se vea que la lista no lo pierde.
    const normal = await loteDeCata("LH-NORMAL");
    const [grado, cereza] = await Promise.all([
      prisma.variableCatalogValue.findFirstOrThrow({ where: { value: "Washed", catalog: { key: "grado_proceso" } } }),
      prisma.variableCatalogValue.findFirstOrThrow({ where: { value: "despulpada", catalog: { key: "estado_cereza" } } }),
    ]);
    procesoNormal = (await prisma.lotProcess.create({ data: {
      lotId: normal, sequenceOrder: 1, intent: `TEST ${RUN}`, targetMoisturePct: 11, startedAt: new Date("2026-03-01T12:00:00Z"),
      provenanceClass: "original_record", processGradeValueId: grado.id, cherryStateValueId: cereza.id,
    } })).id;
    const deNormal = await muestraDe(normal, "NORMAL");
    // La honda: 66 lotes, cada uno hijo del anterior y ninguno con proceso.
    const ids: string[] = [];
    for (let i = 0; i < 66; i++) ids.push(await loteDeCata(`LH${i}`));
    for (let i = 1; i < ids.length; i++) {
      enlaces.push((await prisma.lotTransformation.create({ data: {
        transformationType: "stage_change", occurredAt: new Date("2026-03-05T12:00:00Z"), provenanceClass: "original_record", createdBy: gestor,
        inputs: { create: [{ lotId: ids[i - 1]! }] }, outputs: { create: [{ lotId: ids[i]! }] },
      } })).id);
    }
    const deHonda = await muestraDe(ids[ids.length - 1]!, "HONDA");

    const r = await buscarMuestrasParaCata(gestor, `${RUN}-LH-`);
    expect(r.muestras.map((m) => m.id).sort(), "la lista no salió entera").toEqual([deNormal, deHonda].sort());
    const honda = r.muestras.find((m) => m.id === deHonda)!;
    expect(honda.linajeDemasiadoHondo).toBe(true);
    expect(honda.processGrade).toBeNull();
    const conGrado = r.muestras.find((m) => m.id === deNormal)!;
    expect(conGrado.linajeDemasiadoHondo).toBe(false);
    expect(conGrado.processGrade).toBe("Washed");
  }, 120000);
});
