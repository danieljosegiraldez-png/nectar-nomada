/**
 * Las pantallas de los nidos trampa (ADR-202), con las PÁGINAS de verdad pintadas a HTML.
 *
 * Los servicios ya tienen sus pruebas; aquí se mira lo que el servicio no puede ver: una pantalla que
 * cuenta `hives.length` por su cuenta, o que ofrece para una trampa un formulario que el servicio rechaza.
 *
 * Quien mira es un operario de ESTOS sitios, no un admin: así la lista trae sólo lo de esta prueba y sus
 * totales pueden ser exactos. Se le da ámbito de lugar además del de proyecto porque la ficha del sitio da
 * página de error a quien sólo tiene el de proyecto (alzas y cera autorizan sólo por lugar): es un defecto
 * anterior a los nidos trampa, visto aquí el 2026-12-30, y va en su propio cambio.
 *
 * Grupo `base-sembrada`.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const dep = vi.hoisted(() => ({
  userAccountId: "",
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion", false] };
});
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: async () => ({ userAccountId: dep.userAccountId }) }));
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio), useLocale: () => "es" };
});
vi.mock("next-intl/server", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { getTranslations: async (espacio: string) => traductorDePrueba(espacio), getLocale: async () => "es" };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
  useRouter: () => ({ refresh: () => {} }),
}));
// Un componente de servidor asíncrono no lo pinta `renderToStaticMarkup`, y el botiquín no es de esta prueba.
vi.mock("../../app/components/inventario/AvisosDeBotiquin", () => ({ AvisosDeBotiquin: () => null }));

import { prisma } from "../../lib/db";
import { altaDeColmenasEnLote } from "../../lib/apiary/altaEnLote";
import { createColony } from "../../lib/apiary/hives";
import { altaDeNidosTrampaAction, corregirFechaDeNidoTrampaAction, corregirSistemaDeCajaAction } from "../../app/actions/nidosTrampa";
import ApiariesPage from "../../app/apiaries/page";
import ApiaryDetailPage from "../../app/apiaries/[id]/page";
import HiveDetailPage from "../../app/apiaries/[id]/hives/[hiveId]/page";
import NidosTrampaPage from "../../app/apiaries/[id]/nidos-trampa/page";
import FieldSessionPage from "../../app/field-sessions/[id]/page";
import { aTexto, campos, formDataDeHtml, opciones } from "../helpers/htmlDePrueba";
import { traductorDePrueba } from "../helpers/traductorDePrueba";
import { cuenta, desmontarMeliponario, montarMeliponario, type MeliponarioDePrueba } from "../helpers/meliponarioDePrueba";

const RUN = `pantnido-${Date.now()}`;
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

let m: MeliponarioDePrueba;
let colmena = "";
let colmenaVacia = "";
let nidoSinFecha = "";
let nidoConFecha = "";

const alta = (sitio: string, prefijo: string, cuantas: number, mas: Partial<Parameters<typeof altaDeColmenasEnLote>[1]> = {}) =>
  altaDeColmenasEnLote(m.operario, { locationId: sitio, projectId: m.projectId, prefijo, desde: 1, cuantas, ...mas });

/** Una página de verdad, pintada para quien mira. */
async function pinta(pagina: Promise<ReactNode> | ReactNode, quien = m.operario): Promise<string> {
  dep.userAccountId = quien;
  return renderToStaticMarkup(await pagina);
}
const con = <T,>(quien: string, f: () => T): T => {
  dep.userAccountId = quien;
  return f();
};
const sitio = (id: string, quien = m.operario) => con(quien, () => pinta(ApiaryDetailPage({ params: Promise.resolve({ id }) }), quien));
const nidos = (id: string, quien = m.operario) => con(quien, () => pinta(NidosTrampaPage({ params: Promise.resolve({ id }) }), quien));
const caja = (hiveId: string, quien = m.operario) =>
  con(quien, () => pinta(HiveDetailPage({ params: Promise.resolve({ id: m.meliponarioId, hiveId }), searchParams: Promise.resolve({}) }), quien));
const visita = (id: string) => con(m.operario, () => pinta(FieldSessionPage({ params: Promise.resolve({ id }) })));

/** Las tarjetas de caja de la ficha del sitio: el `<h3>` de cada una. */
const tarjetas = (html: string) => [...html.matchAll(/<h3>([^<]*)<\/h3>/g)].map((x) => x[1]!);
/** El trozo entre un `<summary>` con ese texto y su `</details>`. */
function plegado(html: string, titulo: string): string {
  const i = html.indexOf(`<summary>${titulo}`);
  if (i < 0) return "";
  return html.slice(i, html.indexOf("</details>", i));
}

beforeAll(async () => {
  m = await montarMeliponario(RUN);
  for (const scopeRefId of [m.meliponarioId, m.otroId, m.apiarioId]) {
    const { id: scopeId } = await prisma.scope.create({ data: { scopeType: "location", scopeRefId } });
    for (const [userAccountId, name] of [
      [m.operario, "Farm Operator"],
      [m.aprendiz, "Apiary Colony Event Recorder"],
    ] as const) {
      const { id: roleProfileId } = await prisma.roleProfile.findUniqueOrThrow({ where: { name } });
      await prisma.assignment.create({ data: { userAccountId, roleProfileId, scopeId } });
    }
  }
  const [a, b] = await alta(m.meliponarioId, "ME-", 2);
  colmena = a!.id;
  colmenaVacia = b!.id;
  await createColony(m.operario, { hiveId: colmena, originType: "purchased", startedAt: dia("2026-01-01"), provenanceClass: "direct_observation" });
  await alta(m.apiarioId, "AP-", 1);
  // Un segundo meliponario del mismo dueño con una caja, para que el traslado tenga a dónde ir.
  await alta(m.otroId, "OT-", 1);
  const [n1] = await alta(m.meliponarioId, "NT-", 3, { system: "nido_trampa" });
  nidoSinFecha = n1!.id;
  const [n4] = await alta(m.meliponarioId, "NF-", 1, { system: "nido_trampa", installedAt: dia("2026-11-03") });
  nidoConFecha = n4!.id;
});
afterAll(() => desmontarMeliponario(RUN));
beforeEach(() => {
  dep.estado = undefined;
});

describe("la lista de sitios", () => {
  it("cuenta 2 colmenas en el meliponario, dice sus 4 nidos trampa aparte, y el total del grupo no los suma", async () => {
    dep.userAccountId = m.operario;
    const html = await pinta(ApiariesPage());
    const texto = aTexto(html);
    // Dos del meliponario, una del apiario y una del otro.
    expect(texto).toContain("3 apiario(s) · 1 colonias en 4 cajas");
    const tarjeta = aTexto(html.slice(html.indexOf(`/apiaries/${m.meliponarioId}"`), html.indexOf("</a>", html.indexOf(`/apiaries/${m.meliponarioId}"`))));
    expect(tarjeta).toContain("2 colmenas");
    expect(tarjeta).toContain("4 nidos trampa");
    // Sólo ese sitio tiene, así que sólo se dice una vez.
    expect(texto.match(/nidos? trampa/g)).toHaveLength(1);
  });
});

describe("la ficha del sitio", () => {
  it("no pinta ninguna trampa entre las colmenas, y dice cuántas hay con su enlace", async () => {
    const html = await sitio(m.meliponarioId);
    expect(tarjetas(html).filter((x) => /^(ME|NT|NF)-/.test(x))).toEqual(["ME-01", "ME-02"]);
    expect(html).toContain(`href="/apiaries/${m.meliponarioId}/nidos-trampa"`);
    expect(aTexto(html)).toContain("4 nidos trampa");
  });

  it("ni las ofrece en el manejo en lote ni en el traslado", async () => {
    const html = await sitio(m.meliponarioId);
    for (const titulo of ["loteHeading", "trasladoHeading"]) {
      const trozo = plegado(html, traductorDePrueba("Apiary")(titulo));
      expect(trozo, titulo).toContain("ME-01");
      expect(trozo, titulo).not.toMatch(/N[TF]-0/);
    }
    // Y el conteo que se confirma antes de mover dice 2 en origen, no 6.
    expect(aTexto(html)).toContain(`TEST Meliponario (${RUN}): 2 → 2`);
  });

  it("CONTROL: un apiario de Apis no dice nada de nidos trampa", async () => {
    const html = await sitio(m.apiarioId);
    expect(tarjetas(html)).toContain("AP-01");
    expect(aTexto(html)).not.toMatch(/nidos? trampa/i);
  });

  it("sin ninguno, el enlace para registrarlos sale sólo a quien puede", async () => {
    const html = await sitio(m.otroId);
    expect(html).toContain(`href="/apiaries/${m.otroId}/nidos-trampa"`);
    expect(aTexto(html)).toContain("Registrar nidos trampa");
    expect(await sitio(m.otroId, m.aprendiz)).not.toContain("/nidos-trampa");
  });
});

describe("la página de nidos trampa", () => {
  it("una fila por trampa, con su fecha o «fecha sin registrar», y ninguna colmena", async () => {
    const html = await nidos(m.meliponarioId);
    const texto = aTexto(html);
    for (const x of ["NT-01", "NT-02", "NT-03", "NF-01"]) expect(texto).toContain(x);
    expect(texto).not.toContain("ME-0");
    expect(texto.match(/Fecha sin registrar/g)).toHaveLength(3);
    expect(texto).toContain("2026-11-03");
  });

  it("no existe en un apiario de Apis", async () => {
    await expect(nidos(m.apiarioId)).rejects.toThrow("notFound");
  });

  it("quien sólo puede ver la ve sin ningún formulario", async () => {
    const html = await nidos(m.meliponarioId, m.aprendiz);
    expect(aTexto(html)).toContain("NT-01");
    expect(html).not.toContain("<form");
    // CONTROL: a quien gestiona sí le salen.
    expect(await nidos(m.meliponarioId)).toContain("<form");
  });
});

describe("la ficha de la caja", () => {
  it("la de una trampa es corta: qué es, desde cuándo y a dónde volver", async () => {
    const texto = aTexto(await caja(nidoConFecha));
    expect(texto).toContain("Nido trampa");
    expect(texto).toContain("2026-11-03");
    expect(aTexto(await caja(nidoSinFecha))).toContain("Fecha sin registrar");
    expect(await caja(nidoSinFecha)).toContain(`href="/apiaries/${m.meliponarioId}/nidos-trampa"`);
  });

  it("ofrece subir una foto sólo a quien el servicio se la acepta", async () => {
    expect(await caja(nidoSinFecha)).toContain('type="file"');
    expect(await caja(nidoSinFecha, m.aprendiz)).not.toContain('type="file"');
  });

  it("y no ofrece nada de una colmena", async () => {
    const html = await caja(nidoSinFecha);
    expect(campos(html, "originType")).toEqual([]);
    expect(campos(html, "broodBoxes")).toEqual([]);
    expect(aTexto(html)).not.toContain("Todavía no tiene colonia");
    // CONTROL: la caja vacía ofrece su colonia, y la habitada su configuración.
    expect(campos(await caja(colmenaVacia), "originType")).toHaveLength(1);
    expect(campos(await caja(colmena), "broodBoxes")).toHaveLength(1);
  });

  it("una trampa no sale como destino de una división", async () => {
    const html = await caja(colmena);
    const destinos = [...html.matchAll(/<option\b[^>]*>([^<]*)<\/option>/g)].map((x) => x[1]!);
    expect(destinos.some((x) => x.includes("ME-02"))).toBe(true);
    expect(destinos.filter((x) => /N[TF]-0/.test(x))).toEqual([]);
  });

  it("ofrece corregir el sistema sólo en un meliponario, sin colonias y a quien gestiona", async () => {
    const ofrece = (html: string) => campos(html, "nidoTrampa").length;
    expect(ofrece(await caja(colmenaVacia))).toBe(1);
    expect(ofrece(await caja(nidoSinFecha))).toBe(1);
    expect(ofrece(await caja(colmena))).toBe(0);
    expect(ofrece(await caja(colmenaVacia, m.aprendiz))).toBe(0);
    expect(ofrece(await caja(nidoSinFecha, m.aprendiz))).toBe(0);
    const deApis = await prisma.hive.findFirstOrThrow({ where: { locationId: m.apiarioId }, select: { id: true } });
    expect(ofrece(await caja(deApis.id))).toBe(0);
  });
});

describe("el aviso al contar en una visita", () => {
  const AVISO = "Sin contar los nidos trampa";
  const abrir = async (locationId: string, cerrada: boolean) =>
    (
      await prisma.fieldSession.create({
        data: {
          locationId,
          operatorPersonId: m.operarioPersonId,
          startedAt: new Date(Date.now() - 3_600_000),
          endedAt: cerrada ? new Date() : null,
          status: "draft",
          purposes: ["inspeccion"],
          provenanceClass: "direct_observation",
        },
      })
    ).id;

  it.each([
    ["abierta", false],
    ["por completar", true],
  ])("con la visita %s, sale en los dos recuentos", async (_, cerrada) => {
    const texto = aTexto(await visita(await abrir(m.meliponarioId, cerrada)));
    expect(texto.split(AVISO).length - 1).toBe(2);
  });

  it("donde no hay nidos trampa no se dice nada", async () => {
    const html = await visita(await abrir(m.otroId, false));
    // CONTROL: los dos recuentos están.
    expect(campos(html, "coloniesAliveCount")).toHaveLength(1);
    expect(campos(html, "hivesPresentCount")).toHaveLength(1);
    expect(aTexto(html)).not.toContain(AVISO);
  });
});

describe("del formulario a la base, y vuelta", () => {
  /** El `<form>` que lleva ese campo, con lo que la persona teclea. */
  const enviar = (html: string, campo: string, elige: Record<string, string> = {}) => {
    const formularios = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((x) => x[0]);
    const cual = formularios.findIndex((f) => campos(f, campo).length > 0);
    if (cual < 0) throw new Error(`ningún formulario lleva «${campo}»`);
    return formDataDeHtml(html, cual, elige);
  };

  it("registra tres sin fecha, con el proyecto elegido", async () => {
    const html = await nidos(m.otroId);
    const proyecto = opciones(html, "projectId").find((x) => x.includes(RUN))!;
    dep.userAccountId = m.operario;
    const estado = await altaDeNidosTrampaAction({}, enviar(html, "prefijo", { prefijo: "FO-", cuantas: "3", projectId: proyecto }));
    expect(estado).toEqual({ ok: "FO-01, FO-02, FO-03" });
    expect(
      await prisma.hive.findMany({
        where: { locationId: m.otroId, identifier: { startsWith: "FO-" } },
        orderBy: { identifier: "asc" },
        select: { identifier: true, system: true, installedAt: true, projectId: true },
      }),
    ).toEqual(["FO-01", "FO-02", "FO-03"].map((identifier) => ({ identifier, system: "nido_trampa", installedAt: null, projectId: m.projectId })));
  });

  it("un rechazo dice por qué y el formulario vuelve con TODO lo escrito", async () => {
    const html = await nidos(m.meliponarioId);
    const proyecto = opciones(html, "projectId").find((x) => x.includes(RUN))!;
    const escrito = { prefijo: "NT-", desde: "2", cuantas: "3", installedAt: "2026-11-20", projectId: proyecto };
    const datos = enviar(html, "prefijo", escrito);
    dep.userAccountId = m.operario;
    const estado = await altaDeNidosTrampaAction({}, datos);
    expect(estado.error).toContain("NT-02, NT-03");

    dep.estado = estado;
    const vuelto = await nidos(m.meliponarioId);
    // El estado de prueba lo reciben TODOS los formularios de la página: se mira cada uno, no la página, o
    // el error de uno taparía que otro dejó de enseñarlo.
    const conError = (html: string, campo: string) => {
      const suyos = html.match(/<form\b[\s\S]*?<\/form>/g)!.filter((f) => campos(f, campo).length > 0);
      return suyos.length > 0 && suyos.every((f) => aTexto(f).includes(estado.error!));
    };
    expect(conError(vuelto, "prefijo"), "el alta no enseña su rechazo").toBe(true);
    expect(conError(vuelto, "hiveId"), "la fecha no enseña su rechazo").toBe(true);
    dep.estado = estado;
    expect(conError(await caja(nidoSinFecha), "nidoTrampa"), "la corrección no enseña su rechazo").toBe(true);
    dep.estado = estado;
    expect(Object.fromEntries(enviar(vuelto, "prefijo"))).toEqual(Object.fromEntries(datos));
  });

  it("dice las equivocaciones normales con su frase", async () => {
    const html = await nidos(m.meliponarioId);
    dep.userAccountId = m.operario;
    const error = async (elige: Record<string, string>) => (await altaDeNidosTrampaAction({}, enviar(html, "prefijo", elige))).error;
    expect(await error({ prefijo: "FU-", installedAt: "2999-01-01" })).toContain("todavía no ha llegado");
    expect(await error({ prefijo: "" })).toContain("prefijo");
    expect(await error({ prefijo: "FU-", cuantas: "" })).toContain("Cuántos");
    expect(await prisma.hive.count({ where: { locationId: m.meliponarioId, identifier: { startsWith: "FU-" } } })).toBe(0);
  });

  it("añade la fecha de una y la página la enseña", async () => {
    const datos = new FormData();
    datos.set("hiveId", nidoSinFecha);
    datos.set("installedAt", "");
    dep.userAccountId = m.operario;
    expect((await corregirFechaDeNidoTrampaAction({}, datos)).error).toContain("fecha");
    datos.set("installedAt", "2026-10-15");
    expect(await corregirFechaDeNidoTrampaAction({}, datos)).toEqual({ ok: "si" });
    expect(aTexto(await nidos(m.meliponarioId))).toContain("2026-10-15");
  });

  it("corrige una caja mal dada de alta, y pasa de una cuenta a la otra", async () => {
    const [mal] = await alta(m.meliponarioId, "MAL-", 1);
    expect(tarjetas(await sitio(m.meliponarioId))).toContain("MAL-01");
    dep.userAccountId = m.operario;
    expect(await corregirSistemaDeCajaAction({}, enviar(await caja(mal!.id), "nidoTrampa"))).toEqual({ ok: "si" });
    expect(tarjetas(await sitio(m.meliponarioId))).not.toContain("MAL-01");
    expect(aTexto(await nidos(m.meliponarioId))).toContain("MAL-01");
    // Y el botón de vuelta propone lo contrario.
    dep.userAccountId = m.operario;
    expect(await corregirSistemaDeCajaAction({}, enviar(await caja(mal!.id), "nidoTrampa"))).toEqual({ ok: "si" });
    expect(tarjetas(await sitio(m.meliponarioId))).toContain("MAL-01");
  });

  it("sin elegir proyecto, a quien gestiona sólo por proyecto se le dice eso, y al elegirlo pasa", async () => {
    // El operario de esta prueba tiene también ámbito de lugar; aquí hace falta alguien que no.
    const { id: delProyecto } = await prisma.scope.findFirstOrThrow({ where: { scopeType: "project", scopeRefId: m.projectId } });
    const { userAccountId } = await cuenta(RUN, "Sólo proyecto", "Farm Operator", delProyecto);
    const html = await nidos(m.meliponarioId, userAccountId);
    const sinElegir = enviar(html, "prefijo", { prefijo: "PR-" });
    expect(sinElegir.get("projectId")).toBe("");
    dep.userAccountId = userAccountId;
    expect((await altaDeNidosTrampaAction({}, sinElegir)).error).toContain("Elige el proyecto");
    const proyecto = opciones(html, "projectId").find((x) => x.includes(RUN))!;
    expect(await altaDeNidosTrampaAction({}, enviar(html, "prefijo", { prefijo: "PR-", projectId: proyecto }))).toEqual({ ok: "PR-01" });
  });

  it("a quien sólo puede ver se le dice que no puede, sin página de error", async () => {
    const datos = enviar(await nidos(m.meliponarioId), "prefijo", { prefijo: "AJ-" });
    dep.userAccountId = m.aprendiz;
    expect((await altaDeNidosTrampaAction({}, datos)).error).toContain("No tienes permiso");
  });
});
