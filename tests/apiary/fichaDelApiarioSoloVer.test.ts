/**
 * **La ficha del apiario se abre para quien puede VERLA y no gestionarla.**
 *
 * El perfil existe y es de los que más la usan: «Apiary Colony Event Recorder» (`lib/rbac/catalog.ts`),
 * el aprendiz que anota la alimentación y las observaciones al paso y todavía no registra
 * inspecciones. Tiene `apiary:view` y `colony_event:manage`, y a propósito NO `apiary:manage`.
 *
 * **El defecto.** La ficha pide a quién se puede consultar en la consulta a vecinos con
 * `vecinosOfrecidos`, y eso exigía `apiary:manage` LANZANDO `ApiaryAccessError`, dentro de un
 * `Promise.all` sin `catch`. Así que a ese perfil la ficha entera le daba la página de error en vez
 * de enseñarle el apiario sin los formularios que no puede usar. Lo encontró la revisión del paso 12
 * del plan del Apiario (2026-11-14), y era anterior a él.
 *
 * Con base: se llama a la PÁGINA con usuarios reales, así que cualquier otra lectura de la ficha que
 * exija más que `view` también saldría aquí, no sólo ésta. El control es la misma ficha para un Farm
 * Operator, que sí gestiona el sitio y sí recibe la lista.
 *
 * Grupo `base-sembrada`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const sesion = vi.hoisted(() => ({ userAccountId: "" }));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: async () => ({ userAccountId: sesion.userAccountId }) }));
vi.mock("next-intl/server", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { getTranslations: async (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

import { prisma } from "../../lib/db";
import { createColony, createHive } from "../../lib/apiary/hives";
import { vecinosOfrecidos } from "../../lib/apiary/consultaAVecinos";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";
import ApiaryDetailPage from "../../app/apiaries/[id]/page";
import HiveDetailPage from "../../app/apiaries/[id]/hives/[hiveId]/page";

const RUN_ID = `solover-${Date.now()}`;

describe("la ficha del apiario para quien sólo puede verla", () => {
  let organizationId: string;
  let locationId: string;
  let scopeId: string;
  const cuentas: string[] = [];
  const personas: string[] = [];
  let aprendiz: string;
  let operario: string;
  let cajaId: string;

  async function cuentaCon(perfil: string, etiqueta: string) {
    const persona = await prisma.person.create({
      data: { givenName: "TEST", familyName: etiqueta, displayName: `TEST ${etiqueta} (${RUN_ID})`, locale: "es" },
    });
    personas.push(persona.id);
    const cuenta = await prisma.userAccount.create({ data: { personId: persona.id, authProvider: "credentials", status: "active" } });
    cuentas.push(cuenta.id);
    const rol = await prisma.roleProfile.findUniqueOrThrow({ where: { name: perfil } });
    await prisma.assignment.create({ data: { userAccountId: cuenta.id, roleProfileId: rol.id, scopeId } });
    return cuenta.id;
  }

  beforeAll(async () => {
    organizationId = (
      await prisma.organization.create({
        data: { organizationType: "farm", name: `TEST Farm (${RUN_ID})`, status: "approved", classification: "internal" },
      })
    ).id;
    locationId = (
      await prisma.location.create({
        data: { locationType: "apiary_site", name: `TEST Apiario (${RUN_ID})`, organizationId, status: "approved", classification: "internal" },
      })
    ).id;
    scopeId = (await prisma.scope.create({ data: { scopeType: "location", scopeRefId: locationId } })).id;

    aprendiz = await cuentaCon("Apiary Colony Event Recorder", "Aprendiz");
    operario = await cuentaCon("Farm Operator", "Operario");

    // Una caja con colonia, abierta por quien sí puede: la ficha tiene algo que enseñar.
    const caja = await createHive(operario, { identifier: `${RUN_ID}-01`, locationId });
    cajaId = caja.id;
    await createColony(operario, {
      hiveId: caja.id,
      originType: "purchased",
      startedAt: new Date("2026-01-01T00:00:00Z"),
      provenanceClass: "direct_observation",
    });
  });

  afterAll(async () => {
    // Descubre lo que creó por el sitio y por sus cuentas, en vez de heredar variables del fixture.
    const colonias = await prisma.colony.findMany({ where: assertDefinedWhere({ hive: { locationId } }), select: { id: true } });
    const cajas = await prisma.hive.findMany({ where: assertDefinedWhere({ locationId }), select: { id: true } });
    await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ actorUserAccountId: { in: cuentas } }) });
    await prisma.colony.deleteMany({ where: assertDefinedWhere({ id: { in: colonias.map((c) => c.id) } }) });
    await prisma.hivePlacement.deleteMany({ where: assertDefinedWhere({ hiveId: { in: cajas.map((c) => c.id) } }) });
    await prisma.hive.deleteMany({ where: assertDefinedWhere({ locationId }) });
    await prisma.assignment.deleteMany({ where: assertDefinedWhere({ userAccountId: { in: cuentas } }) });
    await prisma.scope.deleteMany({ where: assertDefinedWhere({ id: scopeId }) });
    await prisma.location.deleteMany({ where: assertDefinedWhere({ id: locationId }) });
    await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: { in: cuentas } }) });
    await prisma.person.deleteMany({ where: assertDefinedWhere({ id: { in: personas } }) });
    await prisma.organization.deleteMany({ where: assertDefinedWhere({ id: organizationId }) });
  });

  it("CONTROL: el operario abre la ficha y recibe la lista de vecinos", async () => {
    sesion.userAccountId = operario;
    await expect(ApiaryDetailPage({ params: Promise.resolve({ id: locationId }) })).resolves.toBeTruthy();
    expect((await vecinosOfrecidos(operario, locationId)).length).toBeGreaterThan(0);
  });

  it("el aprendiz abre la ficha: no le sale la página de error", async () => {
    sesion.userAccountId = aprendiz;
    await expect(ApiaryDetailPage({ params: Promise.resolve({ id: locationId }) })).resolves.toBeTruthy();
  });

  it("y la lista de vecinos le llega VACÍA, así que la ficha no le ofrece formularios que no puede usar", async () => {
    // La consulta a vecinos y la meta de polinización sólo se pintan con `vecinos.length > 0`.
    expect(await vecinosOfrecidos(aprendiz, locationId)).toEqual([]);
  });

  it("y la ficha de cada CAJA también se le abre, que es donde anota lo suyo", async () => {
    // La hermana del mismo defecto, en el mismo ámbito: el aprendiz trabaja sobre todo aquí, con la
    // entrada rápida de eventos de colonia. Control: el operario también la abre.
    //
    // **Esta pasaba ya antes del arreglo** (medido el 2026-12-09): la ficha de la caja no llama a
    // `vecinosOfrecidos`. No es el guardia de este defecto —lo son las dos de arriba—; es la red para
    // el día que esta ficha gane una lectura que exija `apiary:manage` sin atraparla.
    sesion.userAccountId = operario;
    await expect(HiveDetailPage({ params: Promise.resolve({ id: locationId, hiveId: cajaId }), searchParams: Promise.resolve({}) })).resolves.toBeTruthy();
    sesion.userAccountId = aprendiz;
    await expect(HiveDetailPage({ params: Promise.resolve({ id: locationId, hiveId: cajaId }), searchParams: Promise.resolve({}) })).resolves.toBeTruthy();
  });

  it("quien no tiene NINGÚN acceso al sitio sigue sin ver la ficha", async () => {
    // Control del otro lado: la ficha no se abre de más. Una cuenta sin asignación recibe el 404 de
    // `getApiaryDetail`, como antes del arreglo.
    const persona = await prisma.person.create({
      data: { givenName: "TEST", familyName: "Ajena", displayName: `TEST Ajena (${RUN_ID})`, locale: "es" },
    });
    personas.push(persona.id);
    const ajena = await prisma.userAccount.create({ data: { personId: persona.id, authProvider: "credentials", status: "active" } });
    cuentas.push(ajena.id);
    sesion.userAccountId = ajena.id;
    await expect(ApiaryDetailPage({ params: Promise.resolve({ id: locationId }) })).rejects.toThrow("notFound");
  });
});
