/**
 * **La ficha del apiario y la de la caja se abren para quien llega por el PROYECTO de una caja.**
 *
 * A un apiario se llega por dos caminos: una asignación sobre el lugar, o una sobre el proyecto de
 * cualquiera de sus cajas. `/apiaries` lista el sitio por los dos y `getApiaryDetail` acepta los dos,
 * pero tres lecturas que la ficha hace después —`alzasDelApiario`, `leyendaDeCera` y
 * `marcosNegrosDelApiario`— sólo probaban el lugar y LANZABAN: página de error en vez de ficha. Visto
 * el 2026-12-30. `fichaDelApiarioSoloVer.test.ts` no lo ve porque su ámbito es de lugar.
 *
 * Se llama a las PÁGINAS con cuentas reales, así que la próxima lectura que olvide el proyecto cae aquí
 * sin que nadie la apunte en una lista. Las cajas son de DOS proyectos, y la primera no es la del
 * operario: mirar una caja cualquiera no basta.
 *
 * Grupo `base-sembrada`.
 */
import { isValidElement, type ReactNode } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const sesion = vi.hoisted(() => ({ userAccountId: "" }));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: async () => ({ userAccountId: sesion.userAccountId }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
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
import { alzasDelApiario } from "../../lib/apiary/alzas";
import { leyendaDeCera, marcosNegrosDelApiario } from "../../lib/apiary/cera";
import { ceraDeExtraccionDelApiario } from "../../lib/apiary/ceraDeExtraccion";
import {
  anotarCeraDeExtraccionFormAction,
  darDeBajaAlzaFormAction,
  ponerAlzaFormAction,
  registrarAlzaFormAction,
  registrarCeraNuevaFormAction,
  registrarSalidaDeMarcosFormAction,
} from "../../app/actions/apiary";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";
import ApiaryDetailPage from "../../app/apiaries/[id]/page";
import HiveDetailPage from "../../app/apiaries/[id]/hives/[hiveId]/page";

const RUN_ID = `ambproy-${Date.now()}`;

/** Las acciones de los `<form action={…}>` que una página pinta por sí misma, sin entrar en sus componentes. */
function accionesQueOfrece(nodo: ReactNode, vistas = new Set<unknown>()): Set<unknown> {
  if (Array.isArray(nodo)) for (const n of nodo) accionesQueOfrece(n, vistas);
  else if (isValidElement<{ action?: unknown; children?: ReactNode }>(nodo)) {
    if (nodo.type === "form") vistas.add(nodo.props.action);
    accionesQueOfrece(nodo.props.children, vistas);
  }
  return vistas;
}

const formulario = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};

describe("la ficha del apiario para quien llega por el proyecto de una caja", () => {
  let sitioId: string;
  let cajaId: string;
  let alzaId: string;
  let porProyecto: string;
  let porLugar: string;
  let aprendizPorProyecto: string;
  let deOtroProyecto: string;

  async function cuentaCon(perfil: string, etiqueta: string, scopeType: "project" | "location", scopeRefId: string) {
    const persona = await prisma.person.create({
      data: { givenName: "TEST", familyName: etiqueta, displayName: `TEST ${etiqueta} (${RUN_ID})`, locale: "es" },
    });
    const cuenta = await prisma.userAccount.create({ data: { personId: persona.id, authProvider: "credentials", status: "active" } });
    const rol = await prisma.roleProfile.findUniqueOrThrow({ where: { name: perfil } });
    const ambito =
      (await prisma.scope.findFirst({ where: { scopeType, scopeRefId } })) ?? (await prisma.scope.create({ data: { scopeType, scopeRefId } }));
    await prisma.assignment.create({ data: { userAccountId: cuenta.id, roleProfileId: rol.id, scopeId: ambito.id } });
    return cuenta.id;
  }

  const ficha = (cuenta: string) => {
    sesion.userAccountId = cuenta;
    return ApiaryDetailPage({ params: Promise.resolve({ id: sitioId }) });
  };
  const fichaDeCaja = (cuenta: string) => {
    sesion.userAccountId = cuenta;
    return HiveDetailPage({ params: Promise.resolve({ id: sitioId, hiveId: cajaId }), searchParams: Promise.resolve({}) });
  };

  beforeAll(async () => {
    const organizationId = (
      await prisma.organization.create({
        data: { organizationType: "farm", name: `TEST Farm (${RUN_ID})`, status: "approved", classification: "internal" },
      })
    ).id;
    const proyecto = async (etiqueta: string) =>
      (
        await prisma.project.create({
          data: { name: `TEST ${etiqueta} (${RUN_ID})`, organizationId, status: "approved", classification: "internal" },
        })
      ).id;
    const [mio, vecino, sinCajas] = [await proyecto("Mio"), await proyecto("Vecino"), await proyecto("SinCajas")];
    sitioId = (
      await prisma.location.create({
        data: { locationType: "apiary_site", name: `TEST Apiario (${RUN_ID})`, organizationId, status: "approved", classification: "internal" },
      })
    ).id;

    await prisma.hive.create({ data: { identifier: `${RUN_ID}-00`, locationId: sitioId, projectId: vecino } });
    cajaId = (await prisma.hive.create({ data: { identifier: `${RUN_ID}-01`, locationId: sitioId, projectId: mio } })).id;
    const colonia = await prisma.colony.create({
      data: { hiveId: cajaId, startedAt: new Date("2026-01-01T00:00:00Z"), originType: "purchased", provenanceClass: "direct_observation" },
    });
    // Algo que enseñar en cada lectura: sin filas, «se abre» no diría que se leyó lo de este sitio.
    await prisma.inspection.create({
      data: { colonyId: colonia.id, occurredAt: new Date("2026-06-01T12:00:00Z"), darkFrames: 3, outcome: "nothing_unusual", provenanceClass: "direct_observation" },
    });
    alzaId = (await prisma.hiveSuper.create({ data: { organizationId, code: `T${Date.now() % 1_000_000}` } })).id;
    await prisma.newWaxEntry.create({
      data: { organizationId, enteredAt: new Date("2025-03-01T00:00:00Z"), frameCount: 7, waxKind: "lamina_comprada", provenanceClass: "direct_observation" },
    });

    porProyecto = await cuentaCon("Farm Operator", "PorProyecto", "project", mio);
    porLugar = await cuentaCon("Farm Operator", "PorLugar", "location", sitioId);
    aprendizPorProyecto = await cuentaCon("Apiary Colony Event Recorder", "Aprendiz", "project", mio);
    deOtroProyecto = await cuentaCon("Farm Operator", "OtroProyecto", "project", sinCajas);
  });

  afterAll(async () => {
    // Descubre lo suyo por el RUN_ID: si el `beforeAll` muere a mitad, esto limpia igual.
    const conRun = { contains: RUN_ID };
    const ids = (filas: { id: string }[]) => filas.map((f) => f.id);
    const orgs = ids(await prisma.organization.findMany({ where: { name: conRun }, select: { id: true } }));
    const sitios = ids(await prisma.location.findMany({ where: { name: conRun }, select: { id: true } }));
    const proyectos = ids(await prisma.project.findMany({ where: { name: conRun }, select: { id: true } }));
    const personas = ids(await prisma.person.findMany({ where: { displayName: conRun }, select: { id: true } }));
    const cuentas = ids(await prisma.userAccount.findMany({ where: { personId: { in: personas } }, select: { id: true } }));
    const colonias = ids(await prisma.colony.findMany({ where: { hive: { locationId: { in: sitios } } }, select: { id: true } }));

    await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ actorUserAccountId: { in: cuentas } }) });
    await prisma.byproductBatch.deleteMany({ where: assertDefinedWhere({ organizationId: { in: orgs } }) });
    await prisma.newWaxEntry.deleteMany({ where: assertDefinedWhere({ organizationId: { in: orgs } }) });
    await prisma.frameRemoval.deleteMany({ where: assertDefinedWhere({ organizationId: { in: orgs } }) });
    await prisma.hiveFitting.deleteMany({ where: assertDefinedWhere({ hive: { locationId: { in: sitios } } }) });
    await prisma.hiveSuper.deleteMany({ where: assertDefinedWhere({ organizationId: { in: orgs } }) });
    await prisma.inspection.deleteMany({ where: assertDefinedWhere({ colonyId: { in: colonias } }) });
    await prisma.colony.deleteMany({ where: assertDefinedWhere({ id: { in: colonias } }) });
    await prisma.hive.deleteMany({ where: assertDefinedWhere({ locationId: { in: sitios } }) });
    await prisma.assignment.deleteMany({ where: assertDefinedWhere({ userAccountId: { in: cuentas } }) });
    await prisma.scope.deleteMany({ where: assertDefinedWhere({ scopeRefId: { in: [...sitios, ...proyectos] } }) });
    await prisma.location.deleteMany({ where: assertDefinedWhere({ id: { in: sitios } }) });
    await prisma.project.deleteMany({ where: assertDefinedWhere({ id: { in: proyectos } }) });
    await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: { in: cuentas } }) });
    await prisma.person.deleteMany({ where: assertDefinedWhere({ id: { in: personas } }) });
    await prisma.organization.deleteMany({ where: assertDefinedWhere({ id: { in: orgs } }) });
  });

  it("CONTROL: con ámbito de lugar, las dos fichas se abren", async () => {
    await expect(ficha(porLugar)).resolves.toBeTruthy();
    await expect(fichaDeCaja(porLugar)).resolves.toBeTruthy();
  });

  it("con ámbito de proyecto, la ficha del apiario se abre", async () => {
    await expect(ficha(porProyecto)).resolves.toBeTruthy();
  });

  it("con ámbito de proyecto, la ficha de la caja se abre", async () => {
    await expect(fichaDeCaja(porProyecto)).resolves.toBeTruthy();
  });

  it("también para el aprendiz, que sólo mira y anota eventos", async () => {
    await expect(ficha(aprendizPorProyecto)).resolves.toBeTruthy();
    await expect(fichaDeCaja(aprendizPorProyecto)).resolves.toBeTruthy();
  });

  it("y lee lo mismo que quien llega por el lugar, no una lista vacía", async () => {
    for (const cuenta of [porLugar, porProyecto]) {
      expect((await alzasDelApiario(cuenta, sitioId)).map((a) => a.id)).toEqual([alzaId]);
      expect((await leyendaDeCera(cuenta, sitioId)).find((f) => f.año === 2025)?.entraron).toBe(7);
      expect((await marcosNegrosDelApiario(cuenta, sitioId)).map((m) => [m.hiveId, m.marcos])).toEqual([[cajaId, 3]]);
      expect(await ceraDeExtraccionDelApiario(cuenta, sitioId)).toEqual([]);
    }
  });

  it("quien tiene el permiso en un proyecto SIN cajas aquí sigue fuera, en la ficha y en cada lectura", async () => {
    await expect(ficha(deOtroProyecto)).rejects.toThrow("notFound");
    await expect(fichaDeCaja(deOtroProyecto)).rejects.toThrow("notFound");
    for (const leer of [alzasDelApiario, leyendaDeCera, marcosNegrosDelApiario, ceraDeExtraccionDelApiario]) {
      await expect(leer(deOtroProyecto, sitioId)).rejects.toThrow(/no_apiary_access/);
    }
  });

  // Estas acciones no atrapan el rechazo: ofrecer un formulario que el servicio niega es la página de error.
  it("la ficha ofrece los formularios que el servicio le acepta, y sólo ésos", async () => {
    const escrituras: [string, (f: FormData) => Promise<void>, Record<string, string>][] = [
      ["registrar alza", registrarAlzaFormAction, { code: `R${Date.now() % 1_000_000}` }],
      ["dar de baja un alza", darDeBajaAlzaFormAction, { hiveSuperId: alzaId, reason: "madera podrida" }],
      ["cera nueva", registrarCeraNuevaFormAction, { frameCount: "2", waxKind: "lamina_comprada" }],
      ["salida de marcos", registrarSalidaDeMarcosFormAction, { waxYear: "2025", frameCount: "1", reason: "danado" }],
      [
        "cera de extracción",
        anotarCeraDeExtraccionFormAction,
        { massKg: "1", destination: "GUARDADA", windowStart: "2026-05-01", windowEnd: "2026-05-02" },
      ],
    ];
    // El de proyecto va primero: el de lugar da de baja el alza de verdad, y después ya no se ofrece.
    const resultado: Record<string, { ofrecidos: string[]; aceptados: string[] }> = {};
    for (const [quien, cuenta] of [["proyecto", porProyecto], ["lugar", porLugar]] as const) {
      const acciones = accionesQueOfrece(await ficha(cuenta));
      const aceptados: string[] = [];
      for (const [nombre, accion, campos] of escrituras) {
        if (await accion(formulario({ apiaryId: sitioId, ...campos })).then(() => true, () => false)) aceptados.push(nombre);
      }
      resultado[quien] = { ofrecidos: escrituras.filter(([, accion]) => acciones.has(accion)).map(([nombre]) => nombre), aceptados };
    }
    // Quién escribe NO cambia aquí: con ámbito de proyecto, sólo la cera de extracción (ADR-178).
    expect(resultado.proyecto).toEqual({ ofrecidos: ["cera de extracción"], aceptados: ["cera de extracción"] });
    const todos = escrituras.map(([nombre]) => nombre);
    expect(resultado.lugar).toEqual({ ofrecidos: todos, aceptados: todos });
  });

  it("y en la ficha de la caja puede poner un alza libre, que el servicio ya le aceptaba", async () => {
    const organizationId = (await prisma.location.findUniqueOrThrow({ where: { id: sitioId } })).organizationId!;
    const libre = await prisma.hiveSuper.create({ data: { organizationId, code: `L${Date.now() % 1_000_000}` } });
    expect(accionesQueOfrece(await fichaDeCaja(porProyecto)).has(ponerAlzaFormAction)).toBe(true);
    await ponerAlzaFormAction(formulario({ apiaryId: sitioId, hiveId: cajaId, hiveSuperId: libre.id }));
    expect(await prisma.hiveFitting.count({ where: { hiveSuperId: libre.id, hiveId: cajaId } })).toBe(1);
  });
});
